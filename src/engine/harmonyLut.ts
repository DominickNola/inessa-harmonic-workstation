import type { BarSlot, ChromaticChordKind, ExtensionModifier, InversionModifier, RegisterRow } from '../types/state';

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export const enum AuditReasonCode {
  ANCHOR = 0,
  STRICT_EDGE = 1,
  OVERRIDE_EDGE = 2,
  FREE_LEAP = 3,
}

/** Pure numeric chromatic chord code for zero-allocation O(1) solver paths */
export const CHROM_NONE       = 0;
export const CHROM_V_OF_V     = 1;
export const CHROM_V_OF_VI    = 2;
export const CHROM_V_OF_IV    = 3;
export const CHROM_V_OF_II    = 4;
export const CHROM_VII_OF_V   = 5;
export const CHROM_BORROW_IV  = 6;
export const CHROM_BORROW_BVI = 7;
export const CHROM_NEAPOLITAN = 8;

export function encodeChromaticCode(kind?: ChromaticChordKind): number {
  switch (kind) {
    case 'V_OF_V': return CHROM_V_OF_V;
    case 'V_OF_VI': return CHROM_V_OF_VI;
    case 'V_OF_IV': return CHROM_V_OF_IV;
    case 'V_OF_II': return CHROM_V_OF_II;
    case 'VII_OF_V': return CHROM_VII_OF_V;
    case 'BORROW_IV': return CHROM_BORROW_IV;
    case 'BORROW_BVI': return CHROM_BORROW_BVI;
    case 'NEAPOLITAN': return CHROM_NEAPOLITAN;
    default: return CHROM_NONE;
  }
}

export function decodeChromaticCode(code: number): ChromaticChordKind | undefined {
  switch (code) {
    case CHROM_V_OF_V: return 'V_OF_V';
    case CHROM_V_OF_VI: return 'V_OF_VI';
    case CHROM_V_OF_IV: return 'V_OF_IV';
    case CHROM_V_OF_II: return 'V_OF_II';
    case CHROM_VII_OF_V: return 'VII_OF_V';
    case CHROM_BORROW_IV: return 'BORROW_IV';
    case CHROM_BORROW_BVI: return 'BORROW_BVI';
    case CHROM_NEAPOLITAN: return 'NEAPOLITAN';
    default: return undefined;
  }
}

export interface DegreeTemplate {
  readonly degreeIdx: number; // 0..7
  readonly romanMinorHarm: string;
  readonly romanMinorNat: string;
  readonly romanMajor: string;
  readonly functionTag: BarSlot['functionTag'];
  readonly rootOffsetMinor: number;
  readonly rootOffsetMajor: number;
  readonly triadMinorHarm: readonly [number, number, number];
  readonly triadMinorNat: readonly [number, number, number];
  readonly triadMajor: readonly [number, number, number];
  readonly seventhMinorHarm: number;
  readonly seventhMinorNat: number;
  readonly seventhMajor: number;
  readonly baseTension: number;
  readonly defaultOctaveBump: number;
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
    seventhMinorHarm: 9,
    seventhMinorNat: 10,
    seventhMajor: 10,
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
  readonly strict: boolean;
  readonly weight: number;
  readonly cadenceType?: 'AUTHENTIC' | 'HALF' | 'DECEPTIVE' | 'PLAGAL';
  readonly reason: string;
}

export const TRANSITION_LUT: readonly (readonly TransitionEdge[])[] = Object.freeze([
  Object.freeze([
    { toDegree: 0, strict: true,  weight: 0.45, reason: 'Tonic prolongation' },
    { toDegree: 1, strict: true,  weight: 0.82, reason: 'Tonic → Predominant (ii°/ii)' },
    { toDegree: 2, strict: true,  weight: 0.56, reason: 'Tonic → Mediant prolongation' },
    { toDegree: 3, strict: true,  weight: 0.88, reason: 'Tonic → Subdominant departure' },
    { toDegree: 4, strict: true,  weight: 0.92, cadenceType: 'HALF', reason: 'Tonic → Dominant Half-Cadence pull' },
    { toDegree: 5, strict: true,  weight: 0.78, reason: 'Tonic → Submediant prolongation' },
    { toDegree: 6, strict: true,  weight: 0.58, reason: 'Tonic → Leading-tone expansion (secondary)' },
    { toDegree: 7, strict: true,  weight: 0.52, reason: 'Octave Tonic hinge elevation' },
  ]),
  Object.freeze([
    { toDegree: 4, strict: true,  weight: 0.98, cadenceType: 'HALF', reason: 'Predominant ii → V Dominant preparation' },
    { toDegree: 6, strict: true,  weight: 0.85, reason: 'Predominant ii → vii°7 Leading-tone intensification' },
    { toDegree: 0, strict: false, weight: 0.35, reason: 'Override: ii → i elided resolution' },
    { toDegree: 3, strict: false, weight: 0.40, reason: 'Override: ii → iv Predominant retrogression' },
    { toDegree: 5, strict: false, weight: 0.30, reason: 'Override: ii → VI modal side-step' },
  ]),
  Object.freeze([
    { toDegree: 5, strict: true,  weight: 0.92, reason: 'Mediant III → VI circle-of-fifths descent' },
    { toDegree: 3, strict: true,  weight: 0.84, reason: 'Mediant III → IV Predominant bridge' },
    { toDegree: 1, strict: true,  weight: 0.65, reason: 'Mediant III → ii Predominant shift' },
    { toDegree: 4, strict: false, weight: 0.52, reason: 'Override: III → V direct dominant leap' },
    { toDegree: 0, strict: false, weight: 0.38, reason: 'Override: III → i modal return' },
  ]),
  Object.freeze([
    { toDegree: 4, strict: true,  weight: 0.95, cadenceType: 'HALF', reason: 'Subdominant iv → V7 Dominant arrival' },
    { toDegree: 1, strict: true,  weight: 0.88, reason: 'Subdominant iv → ii° Predominant intensification' },
    { toDegree: 6, strict: true,  weight: 0.82, reason: 'Subdominant iv → vii°7 Leading-tone pull' },
    { toDegree: 0, strict: true,  weight: 0.78, cadenceType: 'PLAGAL', reason: 'Plagal cadence (iv → i)' },
    { toDegree: 7, strict: true,  weight: 0.74, cadenceType: 'PLAGAL', reason: 'Upper Plagal resolution (iv → i 8va)' },
    { toDegree: 5, strict: false, weight: 0.34, reason: 'Override: iv → VI retrograde prolongation' },
  ]),
  Object.freeze([
    { toDegree: 0, strict: true,  weight: 1.00, cadenceType: 'AUTHENTIC', reason: 'Authentic cadence (V7 → i): leading tone ^7 → ^1' },
    { toDegree: 7, strict: true,  weight: 0.96, cadenceType: 'AUTHENTIC', reason: 'Upper Authentic cadence (V7 → i 8va)' },
    { toDegree: 5, strict: true,  weight: 0.86, cadenceType: 'DECEPTIVE', reason: 'Deceptive cadence (V7 → VI): doubled 3rd avoids parallels' },
    { toDegree: 6, strict: true,  weight: 0.70, reason: 'Dominant prolongation (V7 → vii°7)' },
    { toDegree: 3, strict: false, weight: 0.32, reason: 'Override: V → iv Classical retrogression (Pop/Modern)' },
    { toDegree: 1, strict: false, weight: 0.25, reason: 'Override: V → ii° retrogression' },
  ]),
  Object.freeze([
    { toDegree: 1, strict: true,  weight: 0.92, reason: 'Submediant VI → ii° circle-of-fifths motion' },
    { toDegree: 3, strict: true,  weight: 0.94, reason: 'Submediant VI → iv smooth 2-common-tone shift' },
    { toDegree: 4, strict: true,  weight: 0.74, cadenceType: 'HALF', reason: 'Submediant VI → V7 Phrygian half-cadence approach' },
    { toDegree: 2, strict: true,  weight: 0.62, reason: 'Submediant VI → III relative prolongation' },
    { toDegree: 0, strict: false, weight: 0.42, reason: 'Override: VI → i direct tonic return' },
  ]),
  Object.freeze([
    { toDegree: 0, strict: true,  weight: 0.98, cadenceType: 'AUTHENTIC', reason: 'Leading-tone resolution (vii°7 → i): tritone resolves inward' },
    { toDegree: 7, strict: true,  weight: 0.95, cadenceType: 'AUTHENTIC', reason: 'Upper Leading-tone resolution (vii°7 → i 8va)' },
    { toDegree: 4, strict: true,  weight: 0.72, reason: 'Dominant expansion (vii°7 → V7)' },
    { toDegree: 2, strict: false, weight: 0.40, reason: 'Override: VII → III relative tonicization' },
    { toDegree: 5, strict: false, weight: 0.35, reason: 'Override: vii°7 → VI deceptive leading-tone' },
  ]),
  Object.freeze([
    { toDegree: 3, strict: true,  weight: 0.88, reason: 'Upper Tonic → Subdominant descent' },
    { toDegree: 1, strict: true,  weight: 0.84, reason: 'Upper Tonic → Predominant ii°' },
    { toDegree: 4, strict: true,  weight: 0.90, cadenceType: 'HALF', reason: 'Upper Tonic → Dominant arrival' },
    { toDegree: 5, strict: true,  weight: 0.80, reason: 'Upper Tonic → Submediant' },
    { toDegree: 6, strict: true,  weight: 0.58, reason: 'Upper Tonic → Leading-tone expansion (secondary)' },
    { toDegree: 0, strict: true,  weight: 0.64, reason: 'Octave Tonic register drop' },
  ]),
]);

/** Direct O(1) 8x8 flat transition matrix for zero-loop lookupTransitionEdge */
const FLAT_EDGE_LUT: (TransitionEdge | null)[] = new Array(64).fill(null);
for (let from = 0; from < 8; from++) {
  const row = TRANSITION_LUT[from];
  for (let i = 0; i < row.length; i++) {
    FLAT_EDGE_LUT[(from << 3) | (row[i].toDegree & 7)] = row[i];
  }
}

/** True O(1) single-index transition edge lookup (zero loop) */
export function lookupTransitionEdge(fromDeg: number, toDeg: number): TransitionEdge | null {
  return FLAT_EDGE_LUT[((fromDeg & 7) << 3) | (toDeg & 7)];
}

/** Threshold for primary "lit green corridor" recommendations shared by Matrix & Screen C */
export const CORRIDOR_LIT_WEIGHT = 0.68;

/** Returns the primary lit corridor next edges (matching the Matrix's bright columns 1:1) */
export function getPrimaryNextEdges(fromDeg: number): readonly TransitionEdge[] {
  const row = TRANSITION_LUT[fromDeg & 7];
  const primary = row
    .filter((e) => e.strict && e.toDegree !== (fromDeg & 7) && (e.weight >= CORRIDOR_LIT_WEIGHT || Boolean(e.cadenceType)))
    .sort((a, b) => a.toDegree - b.toDegree);
  if (primary.length > 0) return primary;
  return row.filter((e) => e.strict && e.toDegree !== (fromDeg & 7)).slice(0, 4);
}

/**
 * 5-Family Functional Harmony Tension Palette:
 *  - tonic       (Green):  I / i — Tonic / Release / Home
 *  - tonic-sub   (Teal):   VI / vi — Tonic Substitute / Deceptive Release
 *  - cold        (Blue):   III / iii — Mediant / Non-Chordal / Cold Modal Color
 *  - predominant (Yellow): ii° / iv — Predominant / Pre-Tension
 *  - dominant    (Red):    V7 / vii°7 — Dominant / Tension
 */
export type HarmonicColorFamily =
  | 'tonic'
  | 'tonic-sub'
  | 'cold'
  | 'predominant'
  | 'dominant';

export function getHarmonicColorFamily(
  functionTag: BarSlot['functionTag']
): HarmonicColorFamily {
  switch (functionTag) {
    case 'TONIC':
      return 'tonic';
    case 'SUBMEDIANT':
      return 'tonic-sub';
    case 'MEDIANT':
      return 'cold';
    case 'PREDOMINANT':
      return 'predominant';
    case 'DOMINANT':
    case 'LEADING':
      return 'dominant';
    default:
      return 'cold';
  }
}

export function getDegreeColorFamily(degreeIdx: number): HarmonicColorFamily {
  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  return getHarmonicColorFamily(tpl.functionTag);
}

export const HARMONIC_COLOR_HEX: Readonly<
  Record<HarmonicColorFamily, { bright: string; core: string; rgb: string }>
> = Object.freeze({
  tonic:       { bright: '#34d399', core: '#10b981', rgb: '16, 185, 129' },
  'tonic-sub': { bright: '#2dd4bf', core: '#14b8a6', rgb: '20, 184, 166' },
  cold:        { bright: '#60a5fa', core: '#3b82f6', rgb: '59, 130, 246' },
  predominant: { bright: '#fde047', core: '#eab308', rgb: '234, 179, 8' },
  dominant:    { bright: '#fb7185', core: '#ef4444', rgb: '239, 68, 68' },
});

export const REGISTER_BASE_MIDI: Readonly<Record<RegisterRow, number>> = Object.freeze({
  C4: 60,
  C3: 48,
  C2: 36,
});

/** Extension modifier bitmask flags (zero string array scanning in hot paths) */
export const EXT_7TH  = 1 << 0;
export const EXT_9TH  = 1 << 1;
export const EXT_11TH = 1 << 2;
export const EXT_13TH = 1 << 3;
export const EXT_ALT  = 1 << 4;
export const EXT_DISS = 1 << 5;

export function encodeExtensionMask(extensions: readonly ExtensionModifier[]): number {
  let mask = 0;
  for (let i = 0; i < extensions.length; i++) {
    const e = extensions[i];
    if (e === '7th') mask |= EXT_7TH;
    else if (e === '9th') mask |= EXT_9TH;
    else if (e === '11th') mask |= EXT_11TH;
    else if (e === '13th') mask |= EXT_13TH;
    else if (e === 'alt') mask |= EXT_ALT;
    else if (e === 'diss') mask |= EXT_DISS;
  }
  return mask;
}

export interface ChordPitchClassScratch {
  readonly pcs: Uint8Array;
  pcMask: number;
  count: number;
  tension: number;
}

const DEFAULT_PC_SCRATCH: ChordPitchClassScratch = {
  pcs: new Uint8Array(8),
  pcMask: 0,
  count: 0,
  tension: 0,
};

function pushIntervalToScratch(
  out: ChordPitchClassScratch,
  rootPc: number,
  interval: number
): void {
  const pc = (rootPc + interval) % 12;
  const bit = 1 << pc;
  if ((out.pcMask & bit) === 0 && out.count < 8) {
    out.pcMask |= bit;
    out.pcs[out.count++] = pc;
  }
}

/**
 * Zero-Allocation Chord Pitch-Class Bitmask & Fixed Scratch Writer.
 * Writes unique pitch classes into `out.pcs[0..out.count-1]`, `out.pcMask` (12-bit bitmask),
 * and `out.tension` — ZERO heap allocations, ZERO closures, ZERO temporary objects!
 */
export function fillChordPitchClassesO1(
  tonicPc: number,
  isMajor: boolean,
  isNaturalMinor: boolean,
  degreeIdx: number,
  extMask: number,
  out: ChordPitchClassScratch = DEFAULT_PC_SCRATCH,
  chromaticCode: number = CHROM_NONE
): ChordPitchClassScratch {
  const normTonic = ((tonicPc % 12) + 12) % 12;
  out.pcMask = 0;
  out.count = 0;

  // Secondary Dominants & Mode-Mixture / Neapolitan Chords (pure O(1) table-free arithmetic)
  if (chromaticCode !== CHROM_NONE) {
    let rootOff = 0;
    let third = 4;
    let fifth = 7;
    let sev = -1; // -1 = triad
    let tension = 0.62;

    if (chromaticCode === CHROM_V_OF_V) {
      rootOff = 2; third = 4; fifth = 7; sev = 10; tension = 0.78;
    } else if (chromaticCode === CHROM_V_OF_VI) {
      rootOff = isMajor ? 4 : 3; third = 4; fifth = 7; sev = 10; tension = 0.76;
    } else if (chromaticCode === CHROM_V_OF_IV) {
      rootOff = 0; third = 4; fifth = 7; sev = 10; tension = 0.74;
    } else if (chromaticCode === CHROM_V_OF_II) {
      rootOff = 9; third = 4; fifth = 7; sev = 10; tension = 0.76;
    } else if (chromaticCode === CHROM_VII_OF_V) {
      rootOff = 6; third = 3; fifth = 6; sev = 9; tension = 0.88;
    } else if (chromaticCode === CHROM_BORROW_IV) {
      rootOff = 5; third = 3; fifth = 7; sev = (extMask & EXT_7TH) !== 0 ? 10 : -1; tension = 0.52;
    } else if (chromaticCode === CHROM_BORROW_BVI) {
      rootOff = 8; third = 4; fifth = 7; sev = (extMask & EXT_7TH) !== 0 ? 11 : -1; tension = 0.46;
    } else if (chromaticCode === CHROM_NEAPOLITAN) {
      rootOff = 1; third = 4; fifth = 7; sev = -1; tension = 0.64;
    }

    const cRoot = (normTonic + rootOff) % 12;
    pushIntervalToScratch(out, cRoot, 0);
    pushIntervalToScratch(out, cRoot, third);
    pushIntervalToScratch(out, cRoot, fifth);
    if (sev >= 0) {
      pushIntervalToScratch(out, cRoot, sev);
      tension += 0.08;
    }
    out.tension = tension > 1 ? 1 : tension;
    return out;
  }

  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  const rootOffset = isMajor
    ? tpl.rootOffsetMajor
    : degreeIdx === 6 && isNaturalMinor
      ? 10
      : tpl.rootOffsetMinor;

  const rootPc = (normTonic + rootOffset) % 12;
  const triad = isMajor
    ? tpl.triadMajor
    : isNaturalMinor
      ? tpl.triadMinorNat
      : tpl.triadMinorHarm;

  const seventhInt = isMajor
    ? tpl.seventhMajor
    : isNaturalMinor
      ? tpl.seventhMinorNat
      : tpl.seventhMinorHarm;

  let tension = tpl.baseTension;

  pushIntervalToScratch(out, rootPc, triad[0]);
  pushIntervalToScratch(out, rootPc, triad[1]);
  pushIntervalToScratch(
    out,
    rootPc,
    (extMask & EXT_ALT) !== 0 ? (triad[2] === 7 ? 8 : 6) : triad[2]
  );

  const isDiminishedTriad = triad[1] === 3 && triad[2] === 6;
  const implicit7 = degreeIdx === 4 || (degreeIdx === 6 && (isMajor || !isNaturalMinor));
  if ((extMask & EXT_7TH) !== 0 || implicit7) {
    pushIntervalToScratch(out, rootPc, seventhInt);
    tension += 0.12;
  }
  if (!isDiminishedTriad && (extMask & EXT_9TH) !== 0) {
    pushIntervalToScratch(out, rootPc, !isMajor && degreeIdx === 4 ? 13 : 14);
    tension += 0.14;
  }
  if (!isDiminishedTriad && (extMask & EXT_11TH) !== 0) {
    pushIntervalToScratch(out, rootPc, 17);
    tension += 0.16;
  }
  if (!isDiminishedTriad && (extMask & EXT_13TH) !== 0) {
    pushIntervalToScratch(out, rootPc, !isMajor ? 20 : 21);
    tension += 0.18;
  }
  if ((extMask & EXT_ALT) !== 0) {
    pushIntervalToScratch(out, rootPc, 13);
    tension += 0.25;
  }
  if ((extMask & EXT_DISS) !== 0) {
    pushIntervalToScratch(out, rootPc, 6);
    tension += 0.30;
  }

  out.tension = tension > 1 ? 1 : tension;
  return out;
}

/** O(1) secondary leading-tone pitch class (-1 if not a secondary dominant/LT chord) */
export function getSecondaryLeadingTonePc(normTonicPc: number, isMajor: boolean, chromaticCode: number): number {
  switch (chromaticCode) {
    case CHROM_V_OF_V:
    case CHROM_VII_OF_V:
      return (normTonicPc + 6) % 12; // #^4 -> ^5
    case CHROM_V_OF_VI:
      return (normTonicPc + (isMajor ? 8 : 7)) % 12; // #^5 -> ^6 (major) / ^5 -> ^b6 (minor)
    case CHROM_V_OF_IV:
      return (normTonicPc + 4) % 12; // ^3 -> ^4
    case CHROM_V_OF_II:
      return (normTonicPc + 1) % 12; // #^1 -> ^2
    default:
      return -1;
  }
}

/** O(1) chordal-7th pitch class for chromatic secondary 7ths (-1 if triad or CHROM_NONE) */
export function getChromaticSeventhPc(normTonicPc: number, isMajor: boolean, chromaticCode: number): number {
  switch (chromaticCode) {
    case CHROM_V_OF_V:
      return normTonicPc; // ^1 -> ^7
    case CHROM_V_OF_VI:
      return (normTonicPc + (isMajor ? 2 : 1)) % 12; // ^2 -> ^1 (major) / ^b2 -> ^1 (minor)
    case CHROM_V_OF_IV:
      return (normTonicPc + 10) % 12; // ^b7 -> ^6/^b6
    case CHROM_V_OF_II:
      return (normTonicPc + 7) % 12; // ^5 -> ^4
    case CHROM_VII_OF_V:
      return (normTonicPc + 3) % 12; // ^b3 -> ^2
    default:
      return -1;
  }
}

// Reusable scratch buffer for zero-alloc ICV bitmask computation
const ICV_PCS_SCRATCH = new Uint8Array(12);

/**
 * Zero-Allocation O(1) Interval-Class Vector writer using a 12-bit integer pitch-class bitmask.
 * Writes `<ic1..ic6>` directly into caller's `outIcv[0..5]` (Uint8Array(6)) — ZERO heap allocations!
 */
export function computeICVNumericO1(
  voicingMidi: ArrayLike<number>,
  count: number,
  outIcv: Uint8Array
): void {
  outIcv[0] = 0;
  outIcv[1] = 0;
  outIcv[2] = 0;
  outIcv[3] = 0;
  outIcv[4] = 0;
  outIcv[5] = 0;

  let pcMask = 0;
  let uniqueCount = 0;
  for (let i = 0; i < count; i++) {
    const pc = ((voicingMidi[i] % 12) + 12) % 12;
    const bit = 1 << pc;
    if ((pcMask & bit) === 0) {
      pcMask |= bit;
      ICV_PCS_SCRATCH[uniqueCount++] = pc;
    }
  }

  for (let i = 0; i < uniqueCount; i++) {
    const a = ICV_PCS_SCRATCH[i];
    for (let j = i + 1; j < uniqueCount; j++) {
      let diff = a - ICV_PCS_SCRATCH[j];
      if (diff < 0) diff = -diff;
      if (diff > 6) diff = 12 - diff;
      if (diff >= 1 && diff <= 6) outIcv[diff - 1]++;
    }
  }
}

const ICV_FORMAT_SCRATCH = new Uint8Array(6);

/** UI-Thread Only: Formats a numeric 6-byte ICV into "<001110>" string */
export function formatICV(icv: ArrayLike<number>): string {
  return `<${icv[0]}${icv[1]}${icv[2]}${icv[3]}${icv[4]}${icv[5]}>`;
}

/** UI-Thread convenience wrapper (used by offline presets / MIDI importer) */
export function computeICV(voicingMidi: readonly number[]): string {
  computeICVNumericO1(voicingMidi, voicingMidi.length, ICV_FORMAT_SCRATCH);
  return formatICV(ICV_FORMAT_SCRATCH);
}

/** UI-Thread Only: Roman numeral display label formatter */
export function getRomanLabel(
  degreeIdx: number,
  mode: 'minor' | 'major',
  minorVariant: 'harmonic' | 'natural',
  inversion: InversionModifier,
  extensions: readonly ExtensionModifier[],
  chromaticKind?: ChromaticChordKind
): string {
  if (chromaticKind) {
    const sevFig = inversion === '1st' ? '6/5' : inversion === '2nd' ? '4/3' : '7';
    const triFig = inversion === '1st' ? '6' : inversion === '2nd' ? '6/4' : '';
    const isMaj = mode === 'major';
    switch (chromaticKind) {
      case 'V_OF_V': return `V${sevFig}/V`;
      case 'V_OF_VI': return `V${sevFig}/${isMaj ? 'vi' : 'VI'}`;
      case 'V_OF_IV': return `V${sevFig}/${isMaj ? 'IV' : 'iv'}`;
      case 'V_OF_II': return `V${sevFig}/ii`;
      case 'VII_OF_V': return `vii°${sevFig}/V`;
      case 'BORROW_IV': {
        const has7 = (encodeExtensionMask(extensions) & EXT_7TH) !== 0;
        return has7 ? `iv${sevFig}` : `iv${triFig}`;
      }
      case 'BORROW_BVI': {
        const has7 = (encodeExtensionMask(extensions) & EXT_7TH) !== 0;
        return has7 ? `bVImaj${sevFig}` : `bVI${triFig}`;
      }
      case 'NEAPOLITAN':
        return `bII${triFig}`;
    }
  }

  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  let base =
    mode === 'major'
      ? tpl.romanMajor
      : minorVariant === 'harmonic'
        ? tpl.romanMinorHarm
        : tpl.romanMinorNat;

  const isMajor = mode === 'major';
  const isNaturalMinor = minorVariant === 'natural';
  const triad = isMajor
    ? tpl.triadMajor
    : isNaturalMinor
      ? tpl.triadMinorNat
      : tpl.triadMinorHarm;
  const seventhInt = isMajor
    ? tpl.seventhMajor
    : isNaturalMinor
      ? tpl.seventhMinorNat
      : tpl.seventhMinorHarm;
  const isDiminishedTriad = triad[1] === 3 && triad[2] === 6;

  const mask = encodeExtensionMask(extensions);
  const implicit7 =
    degreeIdx === 4 ||
    (degreeIdx === 6 && !(mode === 'minor' && minorVariant === 'natural'));
  const has7 = (mask & EXT_7TH) !== 0 || implicit7;
  const has13 = !isDiminishedTriad && (mask & EXT_13TH) !== 0;
  const has11 = !isDiminishedTriad && (mask & EXT_11TH) !== 0;
  const has9 = !isDiminishedTriad && (mask & EXT_9TH) !== 0;

  // Strip template trailing '7' so we format quality + figure cleanly
  if (base.endsWith('7')) {
    base = base.slice(0, -1);
  }

  // Half-diminished 7th (diminished triad + minor 7th = 10 st): ° -> ø (e.g. iiø7, viiø7)
  if (has7 && isDiminishedTriad && seventhInt === 10 && base.endsWith('°')) {
    base = base.slice(0, -1) + 'ø';
  }

  // Major 7th / 9th / 11th / 13th (major triad + major 7th = 11 st): insert 'maj' (e.g. Imaj7, IVmaj7, Imaj9)
  const isMaj7 = has7 && triad[1] === 4 && triad[2] === 7 && seventhInt === 11;
  let suffix = isMaj7 ? 'maj' : '';

  if (inversion === '1st') {
    suffix += has7 ? '6/5' : '6';
    if (has13) suffix += '(13)';
    else if (has11) suffix += '(11)';
    else if (has9) suffix += '(9)';
  } else if (inversion === '2nd') {
    suffix += has7 ? '4/3' : '6/4';
    if (has13) suffix += '(13)';
    else if (has11) suffix += '(11)';
    else if (has9) suffix += '(9)';
  } else {
    // Root position: 9/11/13 implies the 7th (V9, Imaj9, i9 — never V79/I79/i79)
    if (has13) suffix += '13';
    else if (has11) suffix += '11';
    else if (has9) suffix += '9';
    else if (has7) suffix += '7';
  }

  if ((mask & EXT_ALT) !== 0) suffix += 'alt';
  if ((mask & EXT_DISS) !== 0) suffix += '♯4';

  return base + suffix;
}

export function midiToNoteName(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const oct = Math.floor(midi / 12) - 1;
  return `${name}${oct}`;
}

export interface ChordTeachingBrief {
  readonly gravityLabel: string;
  readonly tendencyNote: string;
}

/**
 * UI-Thread O(1) Functional Harmony Teaching Brief:
 * Explains harmonic gravity & exact tendency-tone resolutions using live pitch names in the active key.
 */
export function getChordTeachingBrief(
  degreeIdx: number,
  tonicPc: number,
  mode: 'minor' | 'major',
  minorVariant: 'harmonic' | 'natural'
): ChordTeachingBrief {
  const deg = degreeIdx & 7;
  const pcName = (offset: number) => NOTE_NAMES[(tonicPc + offset) % 12];
  const n1 = pcName(0);
  const n2 = pcName(2);
  const n3 = pcName(mode === 'minor' ? 3 : 4);
  const n4 = pcName(5);
  const n5 = pcName(7);
  const n6 = pcName(mode === 'minor' ? 8 : 9);
  const n7 = pcName(mode === 'minor' && minorVariant === 'natural' ? 10 : 11);

  switch (deg) {
    case 0:
    case 7:
      return {
        gravityLabel: 'HOME STABILITY',
        tendencyNote:
          mode === 'minor'
            ? `Tonic anchor (${n1}) — open departure to ii°, iv, VI, or V7.`
            : `Tonic anchor (${n1}) — open departure to ii, IV, vi, or V7.`,
      };
    case 1:
      return {
        gravityLabel: 'PREDOMINANT DRIVE',
        tendencyNote:
          mode === 'minor'
            ? `Tritone ${n2}–${n6} & common tone drive straight into V7 (${n5}).`
            : `Circle-of-5ths hinge — prepares V7 (${n5}) dominant arrival.`,
      };
    case 2:
      return {
        gravityLabel: 'MEDIANT COLOR',
        tendencyNote:
          mode === 'minor'
            ? `Relative major (${n3}) — 2 common tones glide to VI or iv.`
            : `Modal bridge (${n3}) — links Tonic smoothly into vi or IV.`,
      };
    case 3:
      return {
        gravityLabel: 'SUBDOMINANT LIFT',
        tendencyNote: `${n6}→${n5} gravity builds into V7, or Plagal drop to ${n1}.`,
      };
    case 4:
      return {
        gravityLabel: 'DOMINANT PULL',
        tendencyNote:
          mode === 'minor' && minorVariant === 'natural'
            ? `Modal dominant — ${n7} leans to ${n1} or sidesteps to VI.`
            : `Leading tone ${n7}↑${n1} & 7th ${n4}↓${n3} pull hard to Tonic.`,
      };
    case 5:
      return {
        gravityLabel: 'TONIC SUBSTITUTE',
        tendencyNote:
          mode === 'minor'
            ? `Deceptive release — shares 2 common tones with i & iv.`
            : `Deceptive release — shares 2 common tones with I & IV.`,
      };
    case 6:
    default:
      return {
        gravityLabel: 'LEADING TENSION',
        tendencyNote:
          mode === 'minor' && minorVariant === 'natural'
            ? `Subtonic ${n7} — tonicizes relative III (${n3}) or steps home.`
            : `Double tritone: ${n7}↑${n1} & ${n4}↓${n3} collapse onto Tonic.`,
      };
  }
}

export interface EdgeFlightWhy {
  readonly tag: string;
  readonly why: string;
}

/**
 * UI-Thread O(1) Concise "WHY TO GO WHERE" vector explanation for Screen C Starship Readout.
 */
export function getEdgeFlightWhy(
  fromDeg: number,
  toDeg: number,
  tonicPc: number,
  mode: 'minor' | 'major',
  minorVariant: 'harmonic' | 'natural'
): EdgeFlightWhy {
  const f = fromDeg & 7;
  const t = toDeg & 7;
  const pcName = (offset: number) => NOTE_NAMES[(tonicPc + offset) % 12];
  const n1 = pcName(0);
  const n3 = pcName(mode === 'minor' ? 3 : 4);
  const n4 = pcName(5);
  const n7 = pcName(mode === 'minor' && minorVariant === 'natural' ? 10 : 11);

  if (f === 0 || f === 7) {
    if (t === 1) return { tag: 'PD', why: 'Circle-of-5ths drive → V7' };
    if (t === 2) return { tag: 'MED', why: 'Modal color · 2 shared tones' };
    if (t === 3) return { tag: 'SD', why: 'Warm lift · Plagal or → V7' };
    if (t === 4) return { tag: 'HALF', why: `Ignites ${n7}↑${n1} dominant pull` };
    if (t === 5) return { tag: 'SUB', why: '2 common tones · lyric prolong' };
    if (t === 6) return { tag: 'LT', why: `Tritone tension toward ${n1}` };
  }
  if (f === 1) {
    if (t === 4) return { tag: 'HALF', why: 'Textbook PD→D resolution setup' };
    if (t === 6) return { tag: 'LT', why: 'Tightens tritone before release' };
  }
  if (f === 2) {
    if (t === 5) return { tag: '5THS', why: 'Circle-of-5ths descent → VI' };
    if (t === 3) return { tag: 'PD', why: 'Smooth predominant bridge' };
    if (t === 1) return { tag: 'PD', why: 'Steps into predominant hinge' };
  }
  if (f === 3) {
    if (t === 4) return { tag: 'HALF', why: 'Classic SD→D cadence build' };
    if (t === 1) return { tag: 'PD+', why: 'Intensifies predominant pull' };
    if (t === 6) return { tag: 'LT', why: `Raises ${n7} leading-tone pull` };
    if (t === 0 || t === 7) return { tag: 'PLAGAL', why: `Amen release · ${n4}↓${n3} calm` };
  }
  if (f === 4) {
    if (t === 0 || t === 7) return { tag: 'AUTH', why: `Resolves ${n7}↑${n1} & 7th ${n4}↓${n3}` };
    if (t === 5) return { tag: 'DECEP', why: 'Doubled 3rd dodges //5ths' };
    if (t === 6) return { tag: 'DOM+', why: 'Extends dominant tritone' };
  }
  if (f === 5) {
    if (t === 1) return { tag: '5THS', why: 'Circle-of-5ths motion → ii' };
    if (t === 3) return { tag: 'SD', why: 'Smooth 2-common-tone shift' };
    if (t === 4) return { tag: 'PHRYG', why: 'Phrygian half-cadence pull' };
    if (t === 2) return { tag: 'MED', why: 'Relative tonic prolongation' };
  }
  if (f === 6) {
    if (t === 0 || t === 7) return { tag: 'AUTH', why: `Tritone collapses inward → ${n1}` };
    if (t === 4) return { tag: 'DOM', why: 'Broadens into V7 root bass' };
  }

  const edge = lookupTransitionEdge(f, t);
  return {
    tag: edge?.cadenceType ? edge.cadenceType.slice(0, 5) : 'FLOW',
    why: edge?.reason ?? 'Smooth functional voice leading',
  };
}

