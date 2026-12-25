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

  // Track 1: Full Harmony (Ch 1) — supports both native 1-bar chords and sub-bar timed noteEvents!
  const fullRaw: { tick: number; type: 0 | 1; note: number; vel: number }[] = [];
  for (let b = 0; b < snapshot.chords.bars.length; b++) {
    const bar = snapshot.chords.bars[b];
    if (bar.noteEvents && bar.noteEvents.length > 0) {
      for (let i = 0; i < bar.noteEvents.length; i++) {
        const ev = bar.noteEvents[i];
        const onTick = b * barTicks + Math.round((ev.startSubdiv + ev.subFrac) * sixteenthTicks);
        const offTick = onTick + Math.max(30, Math.round(ev.durSixteenths * sixteenthTicks));
        fullRaw.push({ tick: onTick, type: 1, note: ev.midi & 0x7f, vel: ev.velocity & 0x7f });
        fullRaw.push({ tick: offTick, type: 0, note: ev.midi & 0x7f, vel: 0 });
      }
      continue;
    }
    const raw = bar.voicingMidi;
    if (raw.length === 0) continue;
    const barGateTicks = gateTicksForBar(b);
    const vel = velForBar(b, 92);
    const subNote =
      snapshot.chords.doubleBass !== 'OFF' && raw[0] - 12 >= 24 ? raw[0] - 12 : null;
    const notes = subNote !== null && !raw.includes(subNote) ? [subNote, ...raw] : raw;
    const onTick = b * barTicks;
    const offTick = onTick + barGateTicks;
    for (let i = 0; i < notes.length; i++) {
      fullRaw.push({ tick: onTick, type: 1, note: notes[i] & 0x7f, vel });
      fullRaw.push({ tick: offTick, type: 0, note: notes[i] & 0x7f, vel: 0 });
    }
  }
  fullRaw.sort((a, b) => (a.tick !== b.tick ? a.tick - b.tick : a.type - b.type));
  const fullEvents: number[] = [...encodeTrackName('Inessa Full Harmony')];
  let lastFullTick = 0;
  for (let i = 0; i < fullRaw.length; i++) {
    const ev = fullRaw[i];
    const delta = Math.max(0, ev.tick - lastFullTick);
    lastFullTick = ev.tick;
    fullEvents.push(...writeVarLen(delta), ev.type === 1 ? 0x90 : 0x80, ev.note, ev.vel);
  }
  fullEvents.push(0x00, 0xff, 0x2f, 0x00);

  // Tracks 2-5: Separate SATB voices (Bass, Tenor, Alto, Soprano) — honors sub-bar & cross-bar noteEvents identically to Track 1!
  const voiceNames = ['Inessa Bass (B)', 'Inessa Tenor (T)', 'Inessa Alto (A)', 'Inessa Soprano (S)'];
  const voiceTracks: number[][] = voiceNames.map((name, vIdx) => {
    const ch = (vIdx + 1) & 0x0f;
    const rawEvs: { tick: number; type: 0 | 1; note: number; vel: number }[] = [];

    for (let b = 0; b < snapshot.chords.bars.length; b++) {
      const bar = snapshot.chords.bars[b];
      if (bar.noteEvents && bar.noteEvents.length > 0) {
        // Group noteEvents by onset tick so each sub-bar / cross-bar chord splits cleanly into pitch-sorted B/T/A/S
        const byOnset = new Map<number, { midi: number; offTick: number; vel: number }[]>();
        for (let i = 0; i < bar.noteEvents.length; i++) {
          const ev = bar.noteEvents[i];
          const onTick = b * barTicks + Math.round((ev.startSubdiv + ev.subFrac) * sixteenthTicks);
          const offTick = onTick + Math.max(30, Math.round(ev.durSixteenths * sixteenthTicks));
          let grp = byOnset.get(onTick);
          if (!grp) {
            grp = [];
            byOnset.set(onTick, grp);
          }
          grp.push({ midi: ev.midi & 0x7f, offTick, vel: ev.velocity & 0x7f });
        }
        for (const [onTick, grp] of byOnset) {
          grp.sort((a, b2) => a.midi - b2.midi);
          const picked = grp[Math.min(vIdx, grp.length - 1)];
          rawEvs.push({ tick: onTick, type: 1, note: picked.midi, vel: picked.vel });
          rawEvs.push({ tick: picked.offTick, type: 0, note: picked.midi, vel: 0 });
        }
        continue;
      }

      const voicing = bar.voicingMidi;
      if (voicing.length === 0) continue;
      const barGateTicks = gateTicksForBar(b);
      const vel = velForBar(b, 92);
      const note = voicing[Math.min(vIdx, voicing.length - 1)] & 0x7f;
      const onTick = b * barTicks;
      const offTick = onTick + barGateTicks;
      rawEvs.push({ tick: onTick, type: 1, note, vel });
      rawEvs.push({ tick: offTick, type: 0, note, vel: 0 });
    }

    rawEvs.sort((a, b) => (a.tick !== b.tick ? a.tick - b.tick : a.type - b.type));
    const evs: number[] = [...encodeTrackName(name)];
    let lastTick = 0;
    for (let i = 0; i < rawEvs.length; i++) {
      const ev = rawEvs[i];
      const delta = Math.max(0, ev.tick - lastTick);
      lastTick = ev.tick;
      evs.push(...writeVarLen(delta), (ev.type === 1 ? 0x90 : 0x80) | ch, ev.note, ev.vel);
    }
    evs.push(0x00, 0xff, 0x2f, 0x00);
    return evs;
  });

  const allTracks = [metaTrack, fullEvents, ...voiceTracks];

  // Track 6 (optional): Composer Melody Engine on dedicated Ch 7 (status 0x96 / 0x86)
  if (snapshot.melody.active) {
    const melRaw: { tick: number; type: 0 | 1; note: number; vel: number }[] = [];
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
        const onTick = b * barTicks + Math.round(subOffset * sixteenthTicks);
        const offTick = onTick + Math.max(30, Math.round(mn.durSixteenths * sixteenthTicks));
        melRaw.push({ tick: onTick, type: 1, note: mn.midi & 0x7f, vel: mn.velocity & 0x7f });
        melRaw.push({ tick: offTick, type: 0, note: mn.midi & 0x7f, vel: 0 });
      }
    }
    melRaw.sort((a, b) => (a.tick !== b.tick ? a.tick - b.tick : a.type - b.type));
    const melEvents: number[] = [...encodeTrackName('Inessa Melody (Ch 7)')];
    let lastTick = 0;
    for (let i = 0; i < melRaw.length; i++) {
      const ev = melRaw[i];
      const delta = Math.max(0, ev.tick - lastTick);
      lastTick = ev.tick;
      melEvents.push(...writeVarLen(delta), (ev.type === 1 ? 0x96 : 0x86), ev.note, ev.vel);
    }
    melEvents.push(0x00, 0xff, 0x2f, 0x00);
    allTracks.push(melEvents);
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
