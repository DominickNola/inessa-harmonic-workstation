import {
  encodeDynamicLevel,
  projectMelodyBarEvents,
  scaleVelocityByDynamic,
} from '../engine/melodyEngine';
import { durationRatioToSixteenths } from '../engine/satbRhythms';
import type { InessaSnapshot } from '../types/state';

const PPQ = 480;

function writeVarLen(value: number): number[] {
  let buffer = value & 0x7f;
  const out: number[] = [];
  let v = value;
  while ((v >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (v & 0x7f) | 0x80;
  }
  while (true) {
    out.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return out;
}

function uint32Bytes(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function uint16Bytes(n: number): number[] {
  return [(n >>> 8) & 0xff, n & 0xff];
}

function buildTrackChunk(events: number[]): number[] {
  return [
    0x4d, 0x54, 0x72, 0x6b, // "MTrk"
    ...uint32Bytes(events.length),
    ...events,
  ];
}

function encodeTrackName(name: string): number[] {
  const bytes = Array.from(name).map((c) => c.charCodeAt(0) & 0x7f);
  return [0x00, 0xff, 0x03, ...writeVarLen(bytes.length), ...bytes];
}

interface NoteSpan {
  onTick: number;
  offTick: number;
  midi: number;
  vel: number;
}

interface RawMidiEvent {
  tick: number;
  type: 0 | 1; // 0 = NoteOff, 1 = NoteOn (NoteOff sorts strictly before NoteOn at identical tick)
  note: number;
  vel: number;
}

const DEFAULT_SATB_CENTER = [43, 53, 60, 67] as const;

const SATB_COMBOS: Record<1 | 2 | 3, readonly (readonly number[])[]> = {
  1: [[0], [1], [2], [3]],
  2: [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ],
  3: [
    [0, 1, 2],
    [0, 1, 3],
    [0, 2, 3],
    [1, 2, 3],
  ],
};

function clampMidiNote(n: number): number {
  return Math.max(0, Math.min(127, Math.round(n)));
}

function clampMidiVelocity(v: number): number {
  return Math.max(1, Math.min(127, Math.round(v)));
}

/**
 * Resolves same-pitch overlaps on a polyphonic channel (e.g. Track 1 Full Harmony)
 * so two Note-Ons of the same pitch never overlap in time (R15 = 0) and no Note-Off
 * prematurely cuts off a re-struck note.
 */
function resolvePolyphonicSamePitchOverlaps(spans: NoteSpan[]): NoteSpan[] {
  const byPitch = new Map<number, NoteSpan[]>();
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (s.offTick <= s.onTick) continue;
    let list = byPitch.get(s.midi);
    if (!list) {
      list = [];
      byPitch.set(s.midi, list);
    }
    list.push({ ...s });
  }

  const clean: NoteSpan[] = [];
  for (const list of byPitch.values()) {
    list.sort((a, b) => (a.onTick !== b.onTick ? a.onTick - b.onTick : b.offTick - a.offTick));
    let cur: NoteSpan | null = null;
    for (let i = 0; i < list.length; i++) {
      const next = list[i];
      if (!cur) {
        cur = next;
        continue;
      }
      if (next.onTick === cur.onTick) {
        if (next.offTick > cur.offTick) cur.offTick = next.offTick;
        if (next.vel > cur.vel) cur.vel = next.vel;
        continue;
      }
      if (cur.offTick > next.onTick) {
        cur.offTick = next.onTick;
      }
      if (cur.offTick > cur.onTick) clean.push(cur);
      cur = next;
    }
    if (cur && cur.offTick > cur.onTick) clean.push(cur);
  }
  return clean;
}

/**
 * Enforces strict monophonic non-overlapping spans on a single-voice stem track:
 * any sustaining note is cleanly clipped at the next note's onset tick (with Note-Off
 * emitted before Note-On at identical ticks).
 */
function resolveMonophonicSpans(spans: NoteSpan[]): NoteSpan[] {
  const valid = spans.filter((s) => s.offTick > s.onTick).map((s) => ({ ...s }));
  valid.sort((a, b) =>
    a.onTick !== b.onTick ? a.onTick - b.onTick : a.midi !== b.midi ? a.midi - b.midi : b.offTick - a.offTick
  );
  const clean: NoteSpan[] = [];
  for (let i = 0; i < valid.length; i++) {
    const next = valid[i];
    if (clean.length > 0) {
      const prev = clean[clean.length - 1];
      if (next.onTick === prev.onTick) {
        if (next.offTick > prev.offTick) prev.offTick = next.offTick;
        if (next.vel > prev.vel) prev.vel = next.vel;
        continue;
      }
      if (prev.offTick > next.onTick) {
        prev.offTick = next.onTick;
      }
    }
    clean.push(next);
  }
  return clean.filter((s) => s.offTick > s.onTick);
}

/**
 * Voice-aware song-wide SATB stem allocator (Tracks 2–5: Bass, Tenor, Alto, Soprano).
 * - Handles full 4–6 voice chords (mapping bottom 4 pitch-sorted voices to B/T/A/S so
 *   Tracks 2–5 match Track 1's bottom-4 downbeat sonority) and clips any prior overlapping
 *   notes on each monophonic stem.
 * - Handles staggered / partial (< 4 voice) onsets (e.g. pedal points or cross-bar common-tone
 *   trims) by routing incoming notes to free or pitch-matching stems without duplicating notes
 *   across unrelated voices or cutting off sustaining voices.
 */
function allocateSatbStems(rawSpans: NoteSpan[]): [NoteSpan[], NoteSpan[], NoteSpan[], NoteSpan[]] {
  const stems: [NoteSpan[], NoteSpan[], NoteSpan[], NoteSpan[]] = [[], [], [], []];
  const byOnset = new Map<number, NoteSpan[]>();

  for (let i = 0; i < rawSpans.length; i++) {
    const s = rawSpans[i];
    if (s.offTick <= s.onTick) continue;
    let grp = byOnset.get(s.onTick);
    if (!grp) {
      grp = [];
      byOnset.set(s.onTick, grp);
    }
    grp.push(s);
  }

  const onsetTicks = Array.from(byOnset.keys()).sort((a, b) => a - b);
  const active: (NoteSpan | null)[] = [null, null, null, null];
  const lastPitch: (number | null)[] = [null, null, null, null];

  for (let t = 0; t < onsetTicks.length; t++) {
    const onTick = onsetTicks[t];
    const rawGrp = byOnset.get(onTick)!;

    // Deduplicate identical pitches at the same onset tick and sort ascending (B -> T -> A -> S)
    const dedup = new Map<number, NoteSpan>();
    for (let i = 0; i < rawGrp.length; i++) {
      const s = rawGrp[i];
      const ex = dedup.get(s.midi);
      if (!ex) {
        dedup.set(s.midi, { ...s });
      } else {
        if (s.offTick > ex.offTick) ex.offTick = s.offTick;
        if (s.vel > ex.vel) ex.vel = s.vel;
      }
    }
    const grp = Array.from(dedup.values()).sort((a, b) => a.midi - b.midi);
    if (grp.length === 0) continue;

    // Expire stems whose notes finished at or before this onset
    for (let v = 0; v < 4; v++) {
      const a = active[v];
      if (a && a.offTick <= onTick) active[v] = null;
    }

    const m = Math.min(4, grp.length);
    let assignedVoices: readonly number[];

    if (m === 4) {
      assignedVoices = [0, 1, 2, 3];
    } else {
      const combos = SATB_COMBOS[m as 1 | 2 | 3];
      const incomingPitchSet = new Set<number>();
      for (let i = 0; i < m; i++) incomingPitchSet.add(grp[i].midi);

      let bestCombo = combos[0];
      let bestScore = Infinity;

      for (let c = 0; c < combos.length; c++) {
        const combo = combos[c];
        let samePitchClash = 0;
        let interruptedCount = 0;
        let orderViolation = 0;
        let pitchDist = 0;

        const effPitch: (number | null)[] = [null, null, null, null];
        const inCombo = [false, false, false, false];
        for (let i = 0; i < m; i++) {
          const v = combo[i];
          inCombo[v] = true;
          effPitch[v] = grp[i].midi;
          const act = active[v];
          if (act) {
            if (act.midi !== grp[i].midi) interruptedCount++;
            pitchDist += Math.abs(grp[i].midi - act.midi);
          } else {
            const ref = lastPitch[v] ?? DEFAULT_SATB_CENTER[v];
            pitchDist += Math.abs(grp[i].midi - ref);
          }
        }

        for (let u = 0; u < 4; u++) {
          if (inCombo[u]) continue;
          const act = active[u];
          if (!act) continue;
          effPitch[u] = act.midi;
          if (incomingPitchSet.has(act.midi)) samePitchClash++;
        }

        let prevP = -1;
        for (let u = 0; u < 4; u++) {
          const p = effPitch[u];
          if (p === null) continue;
          if (prevP > p) orderViolation++;
          prevP = p;
        }

        const score =
          samePitchClash * 10_000 +
          orderViolation * 2_000 +
          interruptedCount * 1_000 +
          pitchDist;
        if (score < bestScore) {
          bestScore = score;
          bestCombo = combo;
        }
      }
      assignedVoices = bestCombo;
    }

    for (let i = 0; i < m; i++) {
      const v = assignedVoices[i];
      const incoming = grp[i];
      const prevAct = active[v];
      if (prevAct && prevAct.offTick > onTick) {
        prevAct.offTick = onTick;
      }
      const placed: NoteSpan = {
        onTick,
        offTick: incoming.offTick,
        midi: incoming.midi,
        vel: incoming.vel,
      };
      stems[v].push(placed);
      active[v] = placed;
      lastPitch[v] = placed.midi;
    }
  }

  return [
    resolveMonophonicSpans(stems[0]),
    resolveMonophonicSpans(stems[1]),
    resolveMonophonicSpans(stems[2]),
    resolveMonophonicSpans(stems[3]),
  ];
}

function encodeTrackFromSpans(name: string, channel: number, spans: NoteSpan[]): number[] {
  const ch = channel & 0x0f;
  const raw: RawMidiEvent[] = [];
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (s.offTick <= s.onTick) continue;
    raw.push({ tick: s.onTick, type: 1, note: s.midi, vel: s.vel });
    raw.push({ tick: s.offTick, type: 0, note: s.midi, vel: 0 });
  }
  raw.sort((a, b) =>
    a.tick !== b.tick ? a.tick - b.tick : a.type !== b.type ? a.type - b.type : a.note - b.note
  );

  const evs: number[] = [...encodeTrackName(name)];
  let lastTick = 0;
  for (let i = 0; i < raw.length; i++) {
    const ev = raw[i];
    const delta = Math.max(0, ev.tick - lastTick);
    lastTick = ev.tick;
    evs.push(...writeVarLen(delta), (ev.type === 1 ? 0x90 : 0x80) | ch, ev.note, ev.vel);
  }
  evs.push(0x00, 0xff, 0x2f, 0x00);
  return evs;
}

/**
 * Zero-dependency Standard MIDI File (Format 1, 480 PPQ) exporter.
 * Writes Track 0 (Tempo), Track 1 (Full Harmony), Tracks 2-5 (Bass, Tenor, Alto, Soprano),
 * and optional Track 6 (Composer Melody on Ch 7) directly from the immutable InessaSnapshot.
 */
export function buildStandardMidiFile(snapshot: InessaSnapshot): Uint8Array {
  const bpm = Math.max(40, Math.min(220, snapshot.transport.bpm));
  const microPerQuarter = Math.round(60_000_000 / bpm);
  const barTicks = PPQ * 4;
  const sixteenthTicks = PPQ / 4;
  const gateTicksForBar = (barIdx: number): number => {
    const dur = snapshot.chords.bars[barIdx]?.duration ?? snapshot.modMatrix.duration.base;
    const frac16 = durationRatioToSixteenths(dur) / 16;
    return Math.max(PPQ / 4, Math.round(barTicks * frac16));
  };
  const velForBar = (barIdx: number, base = 92): number => {
    const dyn = snapshot.chords.bars[barIdx]?.dynamic ?? snapshot.voiceLeading.dynamic;
    return scaleVelocityByDynamic(base, encodeDynamicLevel(dyn));
  };

  // Track 0: Tempo & Time Signature Meta Track
  const metaTrack: number[] = [
    ...encodeTrackName('Inessa Tempo Map'),
    0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08, // 4/4
    0x00, 0xff, 0x51, 0x03,
    (microPerQuarter >>> 16) & 0xff,
    (microPerQuarter >>> 8) & 0xff,
    microPerQuarter & 0xff,
    0x00, 0xff, 0x2f, 0x00, // End of track
  ];

  // Collect song-wide harmony spans for Track 1 (Full Harmony) and Tracks 2-5 (SATB Stems)
  const fullSpans: NoteSpan[] = [];
  const satbRawSpans: NoteSpan[] = [];
  for (let b = 0; b < snapshot.chords.bars.length; b++) {
    const bar = snapshot.chords.bars[b];
    if (bar.noteEvents && bar.noteEvents.length > 0) {
      for (let i = 0; i < bar.noteEvents.length; i++) {
        const ev = bar.noteEvents[i];
        const onTick = Math.max(0, b * barTicks + Math.round((ev.startSubdiv + ev.subFrac) * sixteenthTicks));
        const offTick = onTick + Math.max(30, Math.round(ev.durSixteenths * sixteenthTicks));
        const span: NoteSpan = {
          onTick,
          offTick,
          midi: clampMidiNote(ev.midi),
          vel: clampMidiVelocity(ev.velocity),
        };
        fullSpans.push(span);
        satbRawSpans.push(span);
      }
      continue;
    }
    const raw = bar.voicingMidi;
    if (raw.length === 0) continue;
    const barGateTicks = gateTicksForBar(b);
    const vel = clampMidiVelocity(velForBar(b, 92));
    const subNote =
      snapshot.chords.doubleBass !== 'OFF' && raw[0] - 12 >= 24 ? raw[0] - 12 : null;
    const notes = subNote !== null && !raw.includes(subNote) ? [subNote, ...raw] : raw;
    const onTick = b * barTicks;
    const offTick = onTick + barGateTicks;
    for (let i = 0; i < notes.length; i++) {
      fullSpans.push({ onTick, offTick, midi: clampMidiNote(notes[i]), vel });
    }
    for (let i = 0; i < raw.length; i++) {
      satbRawSpans.push({ onTick, offTick, midi: clampMidiNote(raw[i]), vel });
    }
  }

  // Track 1: Full Harmony (Ch 1) — overlap-safe per pitch (R15 = 0)
  const fullEvents = encodeTrackFromSpans(
    'Inessa Full Harmony',
    0,
    resolvePolyphonicSamePitchOverlaps(fullSpans)
  );

  // Tracks 2-5: Separate monophonic SATB stems (Ch 2-5) — voice-aware, zero overlapping notes per stem
  const voiceNames = ['Inessa Bass (B)', 'Inessa Tenor (T)', 'Inessa Alto (A)', 'Inessa Soprano (S)'];
  const satbStems = allocateSatbStems(satbRawSpans);
  const voiceTracks: number[][] = voiceNames.map((name, vIdx) =>
    encodeTrackFromSpans(name, vIdx + 1, satbStems[vIdx])
  );

  const allTracks = [metaTrack, fullEvents, ...voiceTracks];

  // Track 6 (optional): Composer Melody Engine on dedicated Ch 7 (status 0x96 / 0x86)
  if (snapshot.melody.active) {
    const melSpans: NoteSpan[] = [];
    const totalBars = snapshot.chords.bars.length;
    for (let b = 0; b < totalBars; b++) {
      const cur = snapshot.chords.bars[b];
      if (cur.voicingMidi.length === 0 && cur.melodyEvents === undefined) continue;
      const prev = b > 0 ? snapshot.chords.bars[b - 1] : snapshot.chords.bars[totalBars - 1];
      const next = b + 1 < totalBars ? snapshot.chords.bars[b + 1] : snapshot.chords.bars[0];
      const melNotes =
        cur.melodyEvents !== undefined
          ? cur.melodyEvents
          : projectMelodyBarEvents({
              barIdx: b,
              curVoicing: cur.voicingMidi,
              prevVoicing: prev && prev.voicingMidi.length > 0 ? prev.voicingMidi : null,
              nextVoicing: next && next.voicingMidi.length > 0 ? next.voicingMidi : null,
              composer: snapshot.melody.composer,
              motion: snapshot.melody.motion,
              arcBars: snapshot.melody.arcBars,
              glyphId: snapshot.chords.glyphId,
              tonicPc: snapshot.key.tonicPc,
              mode: snapshot.key.mode,
              minorVariant: snapshot.key.minorVariant,
              barDurRatio: cur.duration ?? snapshot.modMatrix.duration.effective,
              dissonanceEff: cur.dissonance ?? snapshot.modMatrix.dissonance.effective,
              dynamic: cur.dynamic ?? snapshot.voiceLeading.dynamic,
              noteEvents: cur.noteEvents,
            });
      for (let i = 0; i < melNotes.length; i++) {
        const mn = melNotes[i];
        const subOffset = mn.startSubdiv + ('subFrac' in mn ? mn.subFrac : 0);
        const onTick = Math.max(0, b * barTicks + Math.round(subOffset * sixteenthTicks));
        const offTick = onTick + Math.max(30, Math.round(mn.durSixteenths * sixteenthTicks));
        melSpans.push({
          onTick,
          offTick,
          midi: clampMidiNote(mn.midi),
          vel: clampMidiVelocity(mn.velocity),
        });
      }
    }
    allTracks.push(encodeTrackFromSpans('Inessa Melody (Ch 7)', 6, resolveMonophonicSpans(melSpans)));
  }

  const header = [
    0x4d, 0x54, 0x68, 0x64, // "MThd"
    ...uint32Bytes(6),
    ...uint16Bytes(1),      // Format 1 (multi-track)
    ...uint16Bytes(allTracks.length),
    ...uint16Bytes(PPQ),
  ];

  const payload: number[] = [...header];
  for (let i = 0; i < allTracks.length; i++) {
    payload.push(...buildTrackChunk(allTracks[i]));
  }
  return new Uint8Array(payload);
}

export function downloadMidiExport(snapshot: InessaSnapshot): void {
  const bytes = buildStandardMidiFile(snapshot);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const keySlug = `${snapshot.key.tonicName}${snapshot.key.mode === 'minor' ? 'm' : 'M'}`;
  a.href = url;
  a.download = `inessa_${keySlug}_${snapshot.transport.bpm}bpm_16bars.mid`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
