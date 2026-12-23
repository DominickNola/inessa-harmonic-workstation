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
 * Writes Track 0 (Tempo), Track 1 (Full Harmony), and Tracks 2-5 (Bass, Tenor, Alto, Soprano)
 * directly from the immutable 16-bar InessaSnapshot.
 */
export function buildStandardMidiFile(snapshot: InessaSnapshot): Uint8Array {
  const bpm = Math.max(40, Math.min(220, snapshot.transport.bpm));
  const microPerQuarter = Math.round(60_000_000 / bpm);
  const barTicks = PPQ * 4;
  const gateTicksForBar = (barIdx: number): number => {
    const dur = snapshot.chords.bars[barIdx]?.duration ?? snapshot.modMatrix.duration.base;
    const frac16 = durationRatioToSixteenths(dur) / 16;
    return Math.max(PPQ / 4, Math.round(barTicks * frac16));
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

  // Track 1: Full Harmony (Ch 1)
  const fullEvents: number[] = [...encodeTrackName('Inessa Full Harmony')];
  let carryGap = 0;
  for (let b = 0; b < snapshot.chords.bars.length; b++) {
    const raw = snapshot.chords.bars[b].voicingMidi;
    if (raw.length === 0) {
      carryGap += barTicks;
      continue;
    }
    const barGateTicks = gateTicksForBar(b);
    const subNote =
      snapshot.chords.doubleBass !== 'OFF' && raw[0] - 12 >= 24 ? raw[0] - 12 : null;
    const notes = subNote !== null && !raw.includes(subNote) ? [subNote, ...raw] : raw;
    for (let i = 0; i < notes.length; i++) {
      fullEvents.push(...writeVarLen(i === 0 ? carryGap : 0), 0x90, notes[i] & 0x7f, 92);
    }
    for (let i = 0; i < notes.length; i++) {
      fullEvents.push(...writeVarLen(i === 0 ? barGateTicks : 0), 0x80, notes[i] & 0x7f, 0);
    }
    carryGap = barTicks - barGateTicks;
  }
  fullEvents.push(0x00, 0xff, 0x2f, 0x00);

  // Tracks 2-5: Separate SATB voices (Bass, Tenor, Alto, Soprano)
  const voiceNames = ['Inessa Bass (B)', 'Inessa Tenor (T)', 'Inessa Alto (A)', 'Inessa Soprano (S)'];
  const voiceTracks: number[][] = voiceNames.map((name, vIdx) => {
    const evs: number[] = [...encodeTrackName(name)];
    const ch = (vIdx + 1) & 0x0f;
    let gap = 0;
    for (let b = 0; b < snapshot.chords.bars.length; b++) {
      const voicing = snapshot.chords.bars[b].voicingMidi;
      if (voicing.length === 0) {
        gap += barTicks;
        continue;
      }
      const barGateTicks = gateTicksForBar(b);
      const note = voicing[Math.min(vIdx, voicing.length - 1)] & 0x7f;
      evs.push(...writeVarLen(gap), 0x90 | ch, note, 92);
      evs.push(...writeVarLen(barGateTicks), 0x80 | ch, note, 0);
      gap = barTicks - barGateTicks;
    }
    evs.push(0x00, 0xff, 0x2f, 0x00);
    return evs;
  });

  const allTracks = [metaTrack, fullEvents, ...voiceTracks];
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
