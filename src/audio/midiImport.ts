import { computeICV, midiToNoteName, NOTE_NAMES } from '../engine/harmonyLut';
import type { BarSlot, RegisterRow } from '../types/state';

interface RawMidiNote {
  readonly midi: number;
  readonly startTick: number;
  readonly endTick: number;
  readonly velocity: number;
}

export interface ImportedMidiPhrase {
  readonly title: string;
  readonly bpm: number;
  readonly tonicPc: number;
  readonly mode: 'minor' | 'major';
  readonly bars: readonly BarSlot[];
  readonly noteCount: number;
}

// Krumhansl-Schmuckler key profiles for fast O(24) key & mode detection
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, false);
}

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, false);
}

function readVarLen(bytes: Uint8Array, pos: number): { value: number; nextPos: number } {
  let value = 0;
  let p = pos;
  for (let i = 0; i < 4 && p < bytes.length; i++) {
    const b = bytes[p++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return { value, nextPos: p };
}

function detectKeyAndMode(notes: readonly RawMidiNote[]): { tonicPc: number; mode: 'major' | 'minor' } {
  const hist = new Array<number>(12).fill(0);
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const weight = Math.max(1, n.endTick - n.startTick);
    hist[n.midi % 12] += weight;
  }
  let bestTonic = 0;
  let bestMode: 'major' | 'minor' = 'minor';
  let bestScore = -1;

  for (let t = 0; t < 12; t++) {
    let majScore = 0;
    let minScore = 0;
    for (let pc = 0; pc < 12; pc++) {
      const w = hist[(t + pc) % 12];
      majScore += w * MAJOR_PROFILE[pc];
      minScore += w * MINOR_PROFILE[pc];
    }
    if (majScore > bestScore) {
      bestScore = majScore;
      bestTonic = t;
      bestMode = 'major';
    }
    if (minScore > bestScore) {
      bestScore = minScore;
      bestTonic = t;
      bestMode = 'minor';
    }
  }
  return { tonicPc: bestTonic, mode: bestMode };
}

/** Classifies a bar's chord voicing into a crisp chord symbol, scale degree, & dissonance score */
function analyzeBarChord(
  voicingMidi: readonly number[],
  tonicPc: number,
  mode: 'major' | 'minor'
): {
  degreeIdx: number;
  roman: string;
  functionTag: BarSlot['functionTag'];
  tension: number;
} {
  if (voicingMidi.length === 0) {
    return { degreeIdx: 0, roman: '—', functionTag: 'TONIC', tension: 0.1 };
  }

  const bassPc = voicingMidi[0] % 12;
  const pcs = Array.from(new Set(voicingMidi.map((m) => m % 12)));

  // Score candidate roots among present pitch classes
  let rootPc = bassPc;
  let quality = '';
  let bestFit = -1;

  for (let i = 0; i < pcs.length; i++) {
    const r = pcs[i];
    const hasM3 = pcs.includes((r + 4) % 12);
    const hasm3 = pcs.includes((r + 3) % 12);
    const hasP5 = pcs.includes((r + 7) % 12);
    const hasd5 = pcs.includes((r + 6) % 12);
    const hasm7 = pcs.includes((r + 10) % 12);
    const hasM7 = pcs.includes((r + 11) % 12);

    let fit = r === bassPc ? 1.5 : 0;
    let q = '';
    if (hasM3 && hasP5) {
      fit += 4 + (hasm7 ? 1.2 : hasM7 ? 1 : 0);
      q = hasm7 ? '7' : hasM7 ? 'M7' : '';
    } else if (hasm3 && hasP5) {
      fit += 4 + (hasm7 ? 1.1 : 0);
      q = hasm7 ? 'm7' : 'm';
    } else if (hasm3 && hasd5) {
      fit += 3.8 + (hasm7 ? 1 : 0);
      q = hasm7 ? 'ø7' : '°';
    } else if (hasM3 && pcs.includes((r + 8) % 12)) {
      fit += 3.4;
      q = '+';
    }

    if (fit > bestFit) {
      bestFit = fit;
      rootPc = r;
      quality = q;
    }
  }

  // Map rootPc relative to tonic into nearest degreeIdx (0..6)
  const rel = (rootPc - tonicPc + 12) % 12;
  const degMapMaj = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
  const degMapMin = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
  const degreeIdx = mode === 'major' ? degMapMaj[rel] : degMapMin[rel];

  const fnByDeg: readonly BarSlot['functionTag'][] = [
    'TONIC',
    'PREDOMINANT',
    'MEDIANT',
    'PREDOMINANT',
    'DOMINANT',
    'SUBMEDIANT',
    'LEADING',
  ];

  // Compute harmonic dissonance directly from ICV semitone (ic1) & tritone (ic6) density
  let ic1 = 0;
  let ic2 = 0;
  let ic6 = 0;
  for (let i = 0; i < pcs.length; i++) {
    for (let j = i + 1; j < pcs.length; j++) {
      let d = Math.abs(pcs[i] - pcs[j]);
      if (d > 6) d = 12 - d;
      if (d === 1) ic1++;
      else if (d === 2) ic2++;
      else if (d === 6) ic6++;
    }
  }
  const baseTension = degreeIdx === 4 || degreeIdx === 6 ? 0.52 : degreeIdx === 1 || degreeIdx === 3 ? 0.34 : 0.16;
  const tension = Math.min(0.98, Math.max(0.12, baseTension + ic1 * 0.24 + ic6 * 0.22 + ic2 * 0.08));

  const rootName = NOTE_NAMES[rootPc];
  const slash = bassPc !== rootPc ? `/${NOTE_NAMES[bassPc]}` : '';
  const roman = `${rootName}${quality}${slash}`;

  return {
    degreeIdx,
    roman,
    functionTag: fnByDeg[degreeIdx],
    tension: Math.round(tension * 100) / 100,
  };
}

/**
 * Zero-dependency Standard MIDI File (.mid Format 0 & Format 1) Binary Parser.
 * Extracts tempo, key/mode, and 16 voice-led bars ready for Inessa's 3D Harmonic Corridor,
 * 16-Bar Piano Roll, Salamander Grand Piano, and Composer Arpeggiators.
 */
export function parseMidiFileToPhrase(arrayBuffer: ArrayBuffer, fileName: string): ImportedMidiPhrase {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  if (bytes.length < 14 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'MThd') {
    throw new Error('Not a valid Standard MIDI (.mid) file');
  }

  const headerLen = readUint32(view, 4);
  const numTracks = readUint16(view, 10);
  const division = readUint16(view, 12);
  const ppq = (division & 0x8000) === 0 ? Math.max(24, division) : 480;

  let bpm = 108;
  let beatsPerBar = 4;
  const allNotes: RawMidiNote[] = [];

  let offset = 8 + headerLen;

  for (let t = 0; t < numTracks && offset + 8 <= bytes.length; t++) {
    const chunkId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const chunkLen = readUint32(view, offset + 4);
    offset += 8;
    const trackEnd = Math.min(bytes.length, offset + chunkLen);

    if (chunkId !== 'MTrk') {
      offset = trackEnd;
      continue;
    }

    let pos = offset;
    let absTick = 0;
    let runningStatus = 0;
    const activeStarts = new Map<number, { startTick: number; velocity: number }>();

    while (pos < trackEnd) {
      const delta = readVarLen(bytes, pos);
      absTick += delta.value;
      pos = delta.nextPos;
      if (pos >= trackEnd) break;

      let status = bytes[pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        const metaType = bytes[pos++];
        const metaLen = readVarLen(bytes, pos);
        pos = metaLen.nextPos;
        if (metaType === 0x51 && metaLen.value === 3 && pos + 3 <= trackEnd) {
          const microPerQuarter = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
          if (microPerQuarter > 0) {
            bpm = Math.max(40, Math.min(220, Math.round(60_000_000 / microPerQuarter)));
          }
        } else if (metaType === 0x58 && metaLen.value >= 2 && pos + 2 <= trackEnd) {
          const num = bytes[pos];
          const den = Math.pow(2, bytes[pos + 1]);
          if (num > 0 && den > 0) {
            beatsPerBar = Math.max(2, Math.min(8, (num * 4) / den));
          }
        }
        pos += metaLen.value;
      } else if (status === 0xf0 || status === 0xf7) {
        // SysEx event
        const syxLen = readVarLen(bytes, pos);
        pos = syxLen.nextPos + syxLen.value;
      } else {
        const type = status & 0xf0;
        const channel = status & 0x0f;
        const isDrumChannel = channel === 9;

        if (type === 0x90 || type === 0x80) {
          const note = bytes[pos++];
          const vel = bytes[pos++];
          if (!isDrumChannel) {
            const key = (channel << 8) | note;
            if (type === 0x90 && vel > 0) {
              activeStarts.set(key, { startTick: absTick, velocity: vel });
            } else {
              const started = activeStarts.get(key);
              if (started) {
                allNotes.push({
                  midi: note,
                  startTick: started.startTick,
                  endTick: Math.max(started.startTick + Math.floor(ppq / 4), absTick),
                  velocity: started.velocity,
                });
                activeStarts.delete(key);
              }
            }
          }
        } else if (type === 0xc0 || type === 0xd0) {
          pos += 1;
        } else {
          pos += 2;
        }
      }
    }

    // Close any unclosed notes at track end
    activeStarts.forEach((started, key) => {
      const note = key & 0xff;
      allNotes.push({
        midi: note,
        startTick: started.startTick,
        endTick: Math.max(started.startTick + ppq, absTick),
        velocity: started.velocity,
      });
    });

    offset = trackEnd;
  }

  if (allNotes.length === 0) {
    throw new Error('No pitched MIDI notes found in file');
  }

  // Normalize start tick so leading empty bars don't produce blank intro bars
  let firstTick = allNotes[0].startTick;
  let lastTick = allNotes[0].endTick;
  for (let i = 1; i < allNotes.length; i++) {
    if (allNotes[i].startTick < firstTick) firstTick = allNotes[i].startTick;
    if (allNotes[i].endTick > lastTick) lastTick = allNotes[i].endTick;
  }
  const barTicks = Math.max(ppq, Math.round(ppq * beatsPerBar));
  const barOffset = Math.floor(firstTick / barTicks) * barTicks;
  const rawBars = Math.ceil(Math.max(barTicks, lastTick - barOffset) / barTicks);
  const totalBars = Math.max(16, Math.min(256, rawBars));

  const { tonicPc, mode } = detectKeyAndMode(allNotes);

  // Bucket exact original MIDI note events by bar (preserving sub-16th timing, exact lengths & velocities)
  const notesByBar: {
    midi: number;
    startSubdiv: number;
    subFrac: number;
    durSixteenths: number;
    velocity: number;
  }[][] = Array.from({ length: totalBars }, () => []);

  for (let i = 0; i < allNotes.length; i++) {
    const n = allNotes[i];
    const relTick = n.startTick - barOffset;
    if (relTick < 0) continue;
    const bIdx = Math.floor(relTick / barTicks);
    if (bIdx < 0 || bIdx >= totalBars) continue;

    const exactSubdiv = ((relTick - bIdx * barTicks) / barTicks) * 16;
    const startSubdiv = Math.max(0, Math.min(15, Math.floor(exactSubdiv)));
    const subFrac = Math.max(0, Math.min(0.99, exactSubdiv - startSubdiv));
    const durSixteenths = Math.max(0.25, Math.min(64, ((n.endTick - n.startTick) / barTicks) * 16));
    const clampedMidi = Math.max(21, Math.min(108, n.midi));

    notesByBar[bIdx].push({
      midi: clampedMidi,
      startSubdiv,
      subFrac,
      durSixteenths,
      velocity: Math.max(20, Math.min(127, n.velocity)),
    });
  }

  // Analyze each bar (0..totalBars-1) into a 4–5 voice harmonic reduction + ICV for 3D Corridor, Audit & Arp
  const bars: BarSlot[] = [];
  let lastValidVoicing: number[] = [48, 55, 60, 64];

  for (let b = 0; b < totalBars; b++) {
    const winStart = barOffset + b * barTicks;
    const winEnd = winStart + barTicks;

    const barEvs = notesByBar[b];
    barEvs.sort((a, c) => a.startSubdiv - c.startSubdiv || a.subFrac - c.subFrac || a.midi - c.midi);

    // Collect notes active inside this bar weighted by duration overlap
    const pitchWeights = new Map<number, number>();
    for (let i = 0; i < allNotes.length; i++) {
      const n = allNotes[i];
      if (n.endTick <= winStart || n.startTick >= winEnd) continue;
      const overlap = Math.min(n.endTick, winEnd) - Math.max(n.startTick, winStart);
      if (overlap <= 0) continue;
      pitchWeights.set(n.midi, (pitchWeights.get(n.midi) ?? 0) + overlap);
    }

    let voicing: number[];
    if (pitchWeights.size === 0) {
      voicing = [...lastValidVoicing];
    } else {
      const sortedByPitch = Array.from(pitchWeights.entries()).sort((a, c) => a[0] - c[0]);
      const lowest = sortedByPitch[0][0];
      const highest = sortedByPitch[sortedByPitch.length - 1][0];
      const chosen = new Set<number>([lowest, highest]);

      const byWeight = [...sortedByPitch].sort((a, c) => c[1] - a[1]);
      const seenPcs = new Set<number>([lowest % 12, highest % 12]);
      for (let i = 0; i < byWeight.length && chosen.size < 5; i++) {
        const midi = byWeight[i][0];
        if (!seenPcs.has(midi % 12)) {
          chosen.add(midi);
          seenPcs.add(midi % 12);
        }
      }
      for (let i = 0; i < byWeight.length && chosen.size < 4; i++) {
        chosen.add(byWeight[i][0]);
      }

      voicing = Array.from(chosen)
        .map((m) => Math.max(24, Math.min(88, m)))
        .sort((a, c) => a - c);
      lastValidVoicing = voicing;
    }

    const avgMidi = voicing.reduce((acc, m) => acc + m, 0) / voicing.length;
    const regTarget = Math.max(0.12, Math.min(0.94, (avgMidi - 42) / 34));
    const registerRow: RegisterRow = regTarget > 0.64 ? 'C4' : regTarget < 0.36 ? 'C2' : 'C3';

    const analysis = analyzeBarChord(voicing, tonicPc, mode);
    const icv = computeICV(voicing);
    const outer = `${midiToNoteName(voicing[0])}–${midiToNoteName(voicing[voicing.length - 1])}`;

    bars.push(
      Object.freeze({
        barIdx: b,
        degreeIdx: analysis.degreeIdx,
        roman: analysis.roman,
        functionTag: analysis.functionTag,
        registerRow,
        inversion: 'R',
        extensions: Object.freeze([]),
        voicingMidi: Object.freeze(voicing),
        noteEvents: Object.freeze(barEvs.map((ev) => Object.freeze(ev))),
        regTarget: Math.round(regTarget * 1000) / 1000,
        disTarget: analysis.tension,
        icv,
        tension: analysis.tension,
        auditText: `MIDI Song Bar ${b + 1}/${totalBars}: ${analysis.roman} • ${icv} • Outer ${outer}`,
        parallelClean: true,
        overrideUsed: false,
      })
    );
  }

  const cleanTitle = fileName.replace(/\.(mid|midi)$/i, '').slice(0, 28).toUpperCase();

  return {
    title: cleanTitle || 'IMPORTED',
    bpm,
    tonicPc,
    mode,
    bars: Object.freeze(bars),
    noteCount: allNotes.length,
  };
}
