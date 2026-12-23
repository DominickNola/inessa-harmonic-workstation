import type { BarSlot, ExtensionModifier, InversionModifier, RegisterRow } from '../types/state';

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export interface DegreeTemplate {
  readonly degreeIdx: number; // 0..7
  readonly romanMinorHarm: string;
  readonly romanMinorNat: string;
  readonly romanMajor: string;
  readonly functionTag: BarSlot['functionTag'];
  readonly rootOffsetMinor: number; // semitones from tonic
  readonly rootOffsetMajor: number;
  readonly triadMinorHarm: readonly [number, number, number]; // semitone intervals from chord root
  readonly triadMinorNat: readonly [number, number, number];
  readonly triadMajor: readonly [number, number, number];
  readonly seventhMinorHarm: number; // semitone interval from chord root
  readonly seventhMinorNat: number;
  readonly seventhMajor: number;
  readonly baseTension: number; // 0..6
  readonly defaultOctaveBump: number; // +12 for col 7 (upper tonic hinge i')
}

export const DEGREE_TEMPLATES: readonly DegreeTemplate[] = Object.freeze([
  {
    degreeIdx: 0,
    romanMinorHarm: 'i',
    romanMinorNat: 'i',
    romanMajor: 'I',
    functionTag: 'TONIC',
    rootOffsetMinor: 0,
    rootOffsetMajor: 0,
    triadMinorHarm: [0, 3, 7],
    triadMinorNat: [0, 3, 7],
    triadMajor: [0, 4, 7],
    seventhMinorHarm: 10,
    seventhMinorNat: 10,
    seventhMajor: 11,
    baseTension: 0.08,
    defaultOctaveBump: 0,
  },
  {
    degreeIdx: 1,
    romanMinorHarm: 'ii°',
    romanMinorNat: 'ii°',
    romanMajor: 'ii',
    functionTag: 'PREDOMINANT',
    rootOffsetMinor: 2,
    rootOffsetMajor: 2,
    triadMinorHarm: [0, 3, 6],
    triadMinorNat: [0, 3, 6],
    triadMajor: [0, 3, 7],
    seventhMinorHarm: 10,
    seventhMinorNat: 10,
    seventhMajor: 10,
    baseTension: 0.48,
    defaultOctaveBump: 0,
  },
  {
    degreeIdx: 2,
    romanMinorHarm: 'III',
    romanMinorNat: 'III',
    romanMajor: 'iii',
    functionTag: 'MEDIANT',
    rootOffsetMinor: 3,
    rootOffsetMajor: 4,
    triadMinorHarm: [0, 4, 7],
    triadMinorNat: [0, 4, 7],
    triadMajor: [0, 3, 7],
    seventhMinorHarm: 11,
    seventhMinorNat: 11,
    seventhMajor: 10,
    baseTension: 0.24,
    defaultOctaveBump: 0,
  },
  {
    degreeIdx: 3,
    romanMinorHarm: 'iv',
    romanMinorNat: 'iv',
    romanMajor: 'IV',
    functionTag: 'PREDOMINANT',
    rootOffsetMinor: 5,
    rootOffsetMajor: 5,
    triadMinorHarm: [0, 3, 7],
    triadMinorNat: [0, 3, 7],
    triadMajor: [0, 4, 7],
    seventhMinorHarm: 10,
    seventhMinorNat: 10,
    seventhMajor: 11,
    baseTension: 0.42,
    defaultOctaveBump: 0,
  },
  {
    degreeIdx: 4,
    romanMinorHarm: 'V7',
    romanMinorNat: 'v7',
    romanMajor: 'V7',
    functionTag: 'DOMINANT',
    rootOffsetMinor: 7,
    rootOffsetMajor: 7,
    triadMinorHarm: [0, 4, 7],
    triadMinorNat: [0, 3, 7],
    triadMajor: [0, 4, 7],
    seventhMinorHarm: 10,
    seventhMinorNat: 10,
    seventhMajor: 10,
    baseTension: 0.84,
    defaultOctaveBump: 0,
  },
  {
    degreeIdx: 5,
    romanMinorHarm: 'VI',
    romanMinorNat: 'VI',
    romanMajor: 'vi',
    functionTag: 'SUBMEDIANT',
    rootOffsetMinor: 8,
    rootOffsetMajor: 9,
    triadMinorHarm: [0, 4, 7],
    triadMinorNat: [0, 4, 7],
    triadMajor: [0, 3, 7],
    seventhMinorHarm: 11,
    seventhMinorNat: 11,
    seventhMajor: 10,
    baseTension: 0.32,
    defaultOctaveBump: 0,
  },
  {
    degreeIdx: 6,
    romanMinorHarm: 'vii°7',
    romanMinorNat: 'VII',
    romanMajor: 'vii°7',
    functionTag: 'LEADING',
    rootOffsetMinor: 11,
    rootOffsetMajor: 11,
    triadMinorHarm: [0, 3, 6],
    triadMinorNat: [0, 4, 7],
    triadMajor: [0, 3, 6],
    seventhMinorHarm: 9, // fully diminished 7th in harmonic minor
    seventhMinorNat: 10,
    seventhMajor: 10, // half-diminished in major
    baseTension: 0.94,
    defaultOctaveBump: 0,
  },
  {
    degreeIdx: 7,
    romanMinorHarm: 'i',
    romanMinorNat: 'i',
    romanMajor: 'I',
    functionTag: 'TONIC',
    rootOffsetMinor: 0,
    rootOffsetMajor: 0,
    triadMinorHarm: [0, 3, 7],
    triadMinorNat: [0, 3, 7],
    triadMajor: [0, 4, 7],
    seventhMinorHarm: 10,
    seventhMinorNat: 10,
    seventhMajor: 11,
    baseTension: 0.12,
    defaultOctaveBump: 12,
  },
]);

export interface TransitionEdge {
  readonly toDegree: number;
  readonly strict: boolean;      // True = textbook Burstein & Straus classical corridor
  readonly weight: number;       // 0.0 - 1.0 harmonic gravity
  readonly cadenceType?: 'AUTHENTIC' | 'HALF' | 'DECEPTIVE' | 'PLAGAL';
  readonly reason: string;
}

/**
 * Precomputed O(1) outgoing adjacency table for Burstein & Straus functional harmony.
 * Max 8 outgoing edges per node -> strictly O(1) bounded evaluation, zero runtime graph searches.
 */
export const TRANSITION_LUT: readonly (readonly TransitionEdge[])[] = Object.freeze([
  // From 0: i / I (Tonic opens to every diatonic corridor)
  Object.freeze([
    { toDegree: 0, strict: true,  weight: 0.45, reason: 'Tonic prolongation' },
    { toDegree: 1, strict: true,  weight: 0.82, reason: 'Tonic → Predominant (ii°/ii)' },
    { toDegree: 2, strict: true,  weight: 0.56, reason: 'Tonic → Mediant prolongation' },
    { toDegree: 3, strict: true,  weight: 0.88, reason: 'Tonic → Subdominant departure' },
    { toDegree: 4, strict: true,  weight: 0.92, cadenceType: 'HALF', reason: 'Tonic → Dominant Half-Cadence pull' },
    { toDegree: 5, strict: true,  weight: 0.78, reason: 'Tonic → Submediant prolongation' },
    { toDegree: 6, strict: true,  weight: 0.72, reason: 'Tonic → Leading-tone dominant expansion' },
    { toDegree: 7, strict: true,  weight: 0.52, reason: 'Octave Tonic hinge elevation' },
  ]),
  // From 1: ii° / ii (Predominant funnels toward Dominant)
  Object.freeze([
    { toDegree: 4, strict: true,  weight: 0.98, cadenceType: 'HALF', reason: 'Predominant ii → V Dominant preparation' },
    { toDegree: 6, strict: true,  weight: 0.85, reason: 'Predominant ii → vii°7 Leading-tone intensification' },
    { toDegree: 0, strict: false, weight: 0.35, reason: 'Override: ii → i elided resolution' },
    { toDegree: 3, strict: false, weight: 0.40, reason: 'Override: ii → iv Predominant retrogression' },
    { toDegree: 5, strict: false, weight: 0.30, reason: 'Override: ii → VI modal side-step' },
  ]),
  // From 2: III / iii (Mediant bridges to VI or IV)
  Object.freeze([
    { toDegree: 5, strict: true,  weight: 0.92, reason: 'Mediant III → VI circle-of-fifths descent' },
    { toDegree: 3, strict: true,  weight: 0.84, reason: 'Mediant III → IV Predominant bridge' },
    { toDegree: 1, strict: true,  weight: 0.65, reason: 'Mediant III → ii Predominant shift' },
    { toDegree: 4, strict: false, weight: 0.52, reason: 'Override: III → V direct dominant leap' },
    { toDegree: 0, strict: false, weight: 0.38, reason: 'Override: III → i modal return' },
  ]),
  // From 3: iv / IV (Subdominant drives to Dominant or Plagal Tonic)
  Object.freeze([
    { toDegree: 4, strict: true,  weight: 0.95, cadenceType: 'HALF', reason: 'Subdominant iv → V7 Dominant arrival' },
    { toDegree: 1, strict: true,  weight: 0.88, reason: 'Subdominant iv → ii° Predominant intensification' },
    { toDegree: 6, strict: true,  weight: 0.82, reason: 'Subdominant iv → vii°7 Leading-tone pull' },
    { toDegree: 0, strict: true,  weight: 0.78, cadenceType: 'PLAGAL', reason: 'Plagal cadence (iv → i)' },
    { toDegree: 7, strict: true,  weight: 0.74, cadenceType: 'PLAGAL', reason: 'Upper Plagal resolution (iv → i 8va)' },
    { toDegree: 5, strict: false, weight: 0.34, reason: 'Override: iv → VI retrograde prolongation' },
  ]),
  // From 4: V7 / V (Dominant resolves Authentic or Deceptive)
  Object.freeze([
    { toDegree: 0, strict: true,  weight: 1.00, cadenceType: 'AUTHENTIC', reason: 'Authentic cadence (V7 → i): leading tone ^7 → ^1' },
    { toDegree: 7, strict: true,  weight: 0.96, cadenceType: 'AUTHENTIC', reason: 'Upper Authentic cadence (V7 → i 8va)' },
    { toDegree: 5, strict: true,  weight: 0.86, cadenceType: 'DECEPTIVE', reason: 'Deceptive cadence (V7 → VI): doubled 3rd avoids parallels' },
    { toDegree: 6, strict: true,  weight: 0.70, reason: 'Dominant prolongation (V7 → vii°7)' },
    { toDegree: 3, strict: false, weight: 0.32, reason: 'Override: V → iv Classical retrogression (Pop/Modern)' },
    { toDegree: 1, strict: false, weight: 0.25, reason: 'Override: V → ii° retrogression' },
  ]),
  // From 5: VI / vi (Submediant moves cleanly to Predominants)
  Object.freeze([
    { toDegree: 1, strict: true,  weight: 0.92, reason: 'Submediant VI → ii° circle-of-fifths motion' },
    { toDegree: 3, strict: true,  weight: 0.94, reason: 'Submediant VI → iv smooth 2-common-tone shift' },
    { toDegree: 4, strict: true,  weight: 0.74, cadenceType: 'HALF', reason: 'Submediant VI → V7 Phrygian half-cadence approach' },
    { toDegree: 2, strict: true,  weight: 0.62, reason: 'Submediant VI → III relative prolongation' },
    { toDegree: 0, strict: false, weight: 0.42, reason: 'Override: VI → i direct tonic return' },
  ]),
  // From 6: vii°7 / vii° (Leading-tone resolves strictly to Tonic)
  Object.freeze([
    { toDegree: 0, strict: true,  weight: 0.98, cadenceType: 'AUTHENTIC', reason: 'Leading-tone resolution (vii°7 → i): tritone resolves inward' },
    { toDegree: 7, strict: true,  weight: 0.95, cadenceType: 'AUTHENTIC', reason: 'Upper Leading-tone resolution (vii°7 → i 8va)' },
    { toDegree: 4, strict: true,  weight: 0.72, reason: 'Dominant expansion (vii°7 → V7)' },
    { toDegree: 2, strict: false, weight: 0.40, reason: 'Override: VII → III relative tonicization' },
    { toDegree: 5, strict: false, weight: 0.35, reason: 'Override: vii°7 → VI deceptive leading-tone' },
  ]),
  // From 7: Upper Tonic Hinge i' (mirrors 0)
  Object.freeze([
    { toDegree: 3, strict: true,  weight: 0.88, reason: 'Upper Tonic → Subdominant descent' },
    { toDegree: 1, strict: true,  weight: 0.84, reason: 'Upper Tonic → Predominant ii°' },
    { toDegree: 4, strict: true,  weight: 0.90, cadenceType: 'HALF', reason: 'Upper Tonic → Dominant arrival' },
    { toDegree: 5, strict: true,  weight: 0.80, reason: 'Upper Tonic → Submediant' },
    { toDegree: 6, strict: true,  weight: 0.76, reason: 'Upper Tonic → Leading-tone' },
    { toDegree: 0, strict: true,  weight: 0.64, reason: 'Octave Tonic register drop' },
  ]),
]);

/** Fast O(1) lookup for a transition edge between two degree indices */
export function lookupTransitionEdge(fromDeg: number, toDeg: number): TransitionEdge | null {
  const edges = TRANSITION_LUT[fromDeg & 7];
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].toDegree === toDeg) return edges[i];
  }
  return null;
}

/** Precomputed register base MIDI pitches for C4 (TOP), C3 (MID), C2 (BOT) */
export const REGISTER_BASE_MIDI: Readonly<Record<RegisterRow, number>> = Object.freeze({
  C4: 60, // Top register center
  C3: 48, // Mid register center
  C2: 36, // Bottom register center
});

export function getRomanLabel(
  degreeIdx: number,
  mode: 'minor' | 'major',
  minorVariant: 'harmonic' | 'natural',
  inversion: InversionModifier,
  extensions: readonly ExtensionModifier[]
): string {
  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  let base =
    mode === 'major'
      ? tpl.romanMajor
      : minorVariant === 'harmonic'
        ? tpl.romanMinorHarm
        : tpl.romanMinorNat;

  // Strip intrinsic '7' if not active and user selected pure triad unless V7/vii°7 default
  const has7 = extensions.includes('7th');
  const has9 = extensions.includes('9th');
  const has11 = extensions.includes('11th');
  const has13 = extensions.includes('13th');
  const hasAlt = extensions.includes('alt');
  const hasDiss = extensions.includes('diss');

  if (!has7 && base.endsWith('7') && degreeIdx !== 4 && degreeIdx !== 6) {
    base = base.slice(0, -1);
  }
  let suffix = '';
  if (inversion === '1st') suffix += has7 ? '6/5' : '6';
  else if (inversion === '2nd') suffix += has7 ? '4/3' : '6/4';
  else if (has7 && !base.endsWith('7')) suffix += '7';

  if (has13) suffix += '13';
  else if (has11) suffix += '11';
  else if (has9) suffix += '9';
  if (hasAlt) suffix += 'alt';
  if (hasDiss) suffix += '♯4';

  return base + suffix;
}

/** O(1) pitch-class set interval computation for a degree + extensions */
export function getChordPitchClasses(
  tonicPc: number,
  mode: 'minor' | 'major',
  minorVariant: 'harmonic' | 'natural',
  degreeIdx: number,
  extensions: readonly ExtensionModifier[]
): { rootPc: number; pcs: number[]; tension: number } {
  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  const rootOffset =
    mode === 'major'
      ? tpl.rootOffsetMajor
      : degreeIdx === 6 && minorVariant === 'natural'
        ? 10 // Subtonic VII in natural minor
        : tpl.rootOffsetMinor;

  const rootPc = (tonicPc + rootOffset) % 12;
  const triad =
    mode === 'major'
      ? tpl.triadMajor
      : minorVariant === 'harmonic'
        ? tpl.triadMinorHarm
        : tpl.triadMinorNat;

  const seventhInt =
    mode === 'major'
      ? tpl.seventhMajor
      : minorVariant === 'harmonic'
        ? tpl.seventhMinorHarm
        : tpl.seventhMinorNat;

  const intervals: number[] = [triad[0], triad[1], triad[2]];
  let tension = tpl.baseTension;

  const wants7 = extensions.includes('7th') || degreeIdx === 4 || degreeIdx === 6;
  if (wants7) {
    intervals.push(seventhInt);
    tension += 0.12;
  }
  if (extensions.includes('9th')) {
    intervals.push(mode === 'minor' && degreeIdx === 4 ? 13 : 14);
    tension += 0.14;
  }
  if (extensions.includes('11th')) {
    intervals.push(17);
    tension += 0.16;
  }
  if (extensions.includes('13th')) {
    intervals.push(mode === 'minor' ? 20 : 21);
    tension += 0.18;
  }
  if (extensions.includes('alt')) {
    // Altered 5th / b9 color
    intervals[2] = triad[2] === 7 ? 8 : 6;
    intervals.push(13);
    tension += 0.25;
  }
  if (extensions.includes('diss')) {
    // Tritone / chromatic cluster dissonance tone
    intervals.push(6);
    tension += 0.30;
  }

  const pcs: number[] = [];
  for (let i = 0; i < intervals.length; i++) {
    const pc = (rootPc + intervals[i]) % 12;
    if (!pcs.includes(pc)) pcs.push(pc);
  }
  return { rootPc, pcs, tension: Math.min(1, tension) };
}

/** O(1) Interval-Class Vector <ic1 ic2 ic3 ic4 ic5 ic6> over <= 6 unique pitch classes */
export function computeICV(voicingMidi: readonly number[]): string {
  const pcs: number[] = [];
  for (let i = 0; i < voicingMidi.length; i++) {
    const pc = ((voicingMidi[i] % 12) + 12) % 12;
    if (!pcs.includes(pc)) pcs.push(pc);
  }
  const vec = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < pcs.length; i++) {
    for (let j = i + 1; j < pcs.length; j++) {
      let diff = Math.abs(pcs[i] - pcs[j]);
      if (diff > 6) diff = 12 - diff;
      if (diff >= 1 && diff <= 6) vec[diff - 1]++;
    }
  }
  return `<${vec[0]}${vec[1]}${vec[2]}${vec[3]}${vec[4]}${vec[5]}>`;
}

export function midiToNoteName(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const oct = Math.floor(midi / 12) - 1;
  return `${name}${oct}`;
}
