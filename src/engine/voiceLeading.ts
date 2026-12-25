import type {
  AutoFreeMode,
  BarSlot,
  ChromaticChordKind,
  DynamicLevel,
  ExtensionModifier,
  InversionModifier,
  MotionDirection,
  MotionMode,
  RegisterRow,
  WedgeExchMode,
} from '../types/state';
import {
  AuditReasonCode,
  CHROM_BORROW_BVI,
  CHROM_BORROW_IV,
  CHROM_NEAPOLITAN,
  CHROM_NONE,
  CHROM_VII_OF_V,
  DEGREE_TEMPLATES,
  EXT_7TH,
  EXT_9TH,
  EXT_11TH,
  EXT_13TH,
  EXT_ALT,
  REGISTER_BASE_MIDI,
  TRANSITION_LUT,
  computeICVNumericO1,
  encodeChromaticCode,
  encodeExtensionMask,
  fillChordPitchClassesO1,
  formatICV,
  getChromaticSeventhPc,
  getRomanLabel,
  getSecondaryLeadingTonePc,
  lookupTransitionEdge,
  midiToNoteName,
} from './harmonyLut';

/**
 * Fixed-layout numeric output struct for zero-allocation audio-thread solving.
 * Direct 1-to-1 mirror of C++20 `struct VoicingSlot { uint8_t notes[6]; uint8_t count; uint8_t icv[6]; ... }`.
 */
export interface NumericVoicingBuffer {
  readonly notes: Uint8Array;   // Fixed length 6 (sorted low -> high)
  count: number;                // Active voice count (4..6)
  readonly icv: Uint8Array;     // Fixed length 6 (<ic1..ic6>)
  tension: number;              // 0.0 - 1.0
  parallelClean: number;        // 1 = clean, 0 = parallel 5th/8ve detected
  auditCode: AuditReasonCode;   // Pure numeric enum (ZERO string formatting on hot path!)
}

export function createNumericVoicingBuffer(): NumericVoicingBuffer {
  return {
    notes: new Uint8Array(6),
    count: 4,
    icv: new Uint8Array(6),
    tension: 0,
    parallelClean: 1,
    auditCode: AuditReasonCode.ANCHOR,
  };
}

// Pre-allocated module-local scratch buffers (zero heap allocations in hot path!)
const PCS_SCRATCH = new Uint8Array(8);
const PC_SCRATCH_OBJ = {
  pcs: PCS_SCRATCH,
  pcMask: 0,
  count: 0,
  tension: 0,
};
const DEFAULT_SOLVE_OUT = createNumericVoicingBuffer();

function pushUniqueUint8(notes: Uint8Array, vCount: number, n: number): number {
  for (let k = 0; k < vCount; k++) {
    if (notes[k] === n) return vCount;
  }
  if (vCount < 6) {
    notes[vCount] = n;
    return vCount + 1;
  }
  return vCount;
}

/** O(1) inline pitch matcher (zero allocations) — only use when range >= 12 st */
function nearestPitchForPc(pc: number, targetMidi: number, minMidi: number, maxMidi: number): number {
  const baseOct = Math.floor(targetMidi / 12) * 12;
  let best = baseOct + pc;
  let bestDist = 999;
  for (let oct = -2; oct <= 2; oct++) {
    const cand = baseOct + oct * 12 + pc;
    if (cand < minMidi || cand > maxMidi) continue;
    let d = cand - targetMidi;
    if (d < 0) d = -d;
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best < minMidi ? minMidi : best > maxMidi ? maxMidi : best;
}

/** O(1) strict pitch-class finder: returns -1 if NO pitch of `pc` exists in [minMidi, maxMidi] (never clamps to a wrong pc!) */
function findPitchInRange(pc: number, targetMidi: number, minMidi: number, maxMidi: number): number {
  if (minMidi > maxMidi) return -1;
  const baseOct = Math.floor(targetMidi / 12) * 12;
  let best = -1;
  let bestDist = 999;
  for (let oct = -2; oct <= 2; oct++) {
    const cand = baseOct + oct * 12 + pc;
    if (cand < minMidi || cand > maxMidi) continue;
    let d = cand - targetMidi;
    if (d < 0) d = -d;
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

/** O(1) lowest MIDI pitch of `pc` strictly above `floorMidi` */
function nextPitchAbove(pc: number, floorMidi: number): number {
  const rem = (pc - ((floorMidi + 1) % 12) + 12) % 12;
  return floorMidi + 1 + rem;
}

/** O(1) check for parallel perfect 5ths or octaves between two voices */
function hasParallelPerfect(p1: number, p2: number, n1: number, n2: number): boolean {
  if (p1 === n1 && p2 === n2) return false;
  if ((n1 - p1) * (n2 - p2) <= 0) return false;
  const prevInt = Math.abs(p2 - p1) % 12;
  const nextInt = Math.abs(n2 - n1) % 12;
  return (prevInt === 7 && nextInt === 7) || (prevInt === 0 && nextInt === 0);
}

/** O(1) check for contrary-motion perfect 5ths or octaves (R2) between two voices */
function hasContraryPerfect(p1: number, p2: number, n1: number, n2: number): boolean {
  if ((n1 - p1) * (n2 - p2) >= 0) return false;
  const prevInt = Math.abs(p2 - p1) % 12;
  const nextInt = Math.abs(n2 - n1) % 12;
  return (prevInt === 7 && nextInt === 7) || (prevInt === 0 && nextInt === 0);
}

/** In-place O(1) insertion sort over <= 6 bytes (zero allocations, zero closure overhead) */
function sortFixedUint8(arr: Uint8Array, len: number): void {
  for (let i = 1; i < len; i++) {
    const v = arr[i];
    let j = i - 1;
    while (j >= 0 && arr[j] > v) {
      arr[j + 1] = arr[j];
      j--;
    }
    arr[j + 1] = v;
  }
}

export interface NextDegreeNumericResult {
  degreeIdx: number;
  registerRowCode: 0 | 1 | 2; // 0=C2, 1=C3, 2=C4
  extMask: number;
  overrideUsed: number;       // 0 | 1
}

const NEXT_DEG_SCRATCH: NextDegreeNumericResult = {
  degreeIdx: 0,
  registerRowCode: 1,
  extMask: 0,
  overrideUsed: 0,
};

/**
 * Zero-Allocation O(1) Bounded Outgoing Edge Scorer.
 * Writes directly into `out` (defaulting to pre-allocated scratch) — ZERO heap allocations!
 */
export function selectNextDegreeNumericO1(
  fromDegree: number,
  barIdx: number,
  regTarget: number,
  disTarget: number,
  cadenceWeight: number,
  isFree: boolean,
  override: boolean,
  out: NextDegreeNumericResult = NEXT_DEG_SCRATCH
): NextDegreeNumericResult {
  const edges = TRANSITION_LUT[fromDegree & 7];
  const posIn8 = barIdx & 7; // 0..7 within each 8-bar classical period (Bars 1–8 and Bars 9–16)

  let bestDeg = edges[0].toDegree;
  let bestScore = -999;
  let bestOverride = 0;

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!edge.strict && !override && !isFree) continue;

    const toDeg = edge.toDegree;
    const isTonicTarget = toDeg === 0 || toDeg === 7;
    const isPredomTarget = toDeg === 1 || toDeg === 3;
    const isMedSubTarget = toDeg === 2 || toDeg === 5;
    const isDomTarget = toDeg === 4 || toDeg === 6;

    const targetTpl = DEGREE_TEMPLATES[toDeg];
    let tensionDist = targetTpl.baseTension - disTarget;
    if (tensionDist < 0) tensionDist = -tensionDist;
    let score = edge.weight * 1.15 - tensionDist * 0.75;

    // T7: Strictly avoid consecutive identical downbeats (prevents tonic camping & static bars)
    if (toDeg === fromDegree || (isTonicTarget && (fromDegree === 0 || fromDegree === 7))) {
      score -= 2.5;
    }

    // T7: 8-bar classical period functional architecture (Antecedent HC @ Bar 4, Consequent PAC @ Bar 8)
    if (posIn8 === 0) {
      // Bar 1 / Bar 9: Start of period (if Bar 8 ended on Tonic, open on vi/VI so Bars 9–12 flow vi -> IV -> ii -> V7!)
      if (fromDegree === 0 || fromDegree === 7) {
        if (toDeg === 5) score += 1.15;
        else if (toDeg === 2) score += 0.95;
        else if (isPredomTarget) score += 0.70;
        if (isTonicTarget) score -= 1.6;
      } else if (isTonicTarget) {
        score += 1.1;
      }
    } else if (posIn8 === 1) {
      // Bar 2 / Bar 10: Departure from tonic — prefer IV/vi/iii first so Bar 3/11 can intensify into ii/ii7 -> V7!
      if (toDeg === 3) score += 1.05;
      else if (isMedSubTarget) score += 0.90;
      else if (toDeg === 1) score += 0.70;
      if (isTonicTarget) score -= 1.4;
    } else if (posIn8 === 2) {
      // Bar 3 / Bar 11: Pre-Half-Cadence Predominant preparing Bar 4/12's Dominant HC
      if (isPredomTarget) score += 1.25;
      else if (isMedSubTarget) score += 0.65;
      if (isTonicTarget) score -= 1.4;
      if (toDeg === 4 || toDeg === 6) score -= 0.45; // Save Dominant arrival (V7/vii°7) for Bar 4/12 HC!
    } else if (posIn8 === 3) {
      // Bar 4 / Bar 12: Open Half Cadence (HC) on V7!
      if (toDeg === 4) score += cadenceWeight * 1.65;
      else if (toDeg === 6) score += cadenceWeight * 0.6;
      if (isTonicTarget) score -= 1.3;
    } else if (posIn8 === 4) {
      // Bar 5: Consequent opening on Tonic (or vi); Bar 13: expressive Deceptive vi/VI keeps 16-bar tonic share ~25%!
      if (barIdx >= 8) {
        if (toDeg === 5) score += 1.35;
        else if (isPredomTarget) score += 0.75;
        else if (isTonicTarget) score += 0.25;
      } else {
        if (isTonicTarget) score += 0.95;
        else if (toDeg === 5) score += 0.85;
        else if (isPredomTarget) score += 0.45;
      }
    } else if (posIn8 === 5) {
      // Bar 6 / Bar 14: Predominant build toward final cadence
      if (isPredomTarget) score += 1.2;
      else if (isMedSubTarget) score += 0.7;
      if (isTonicTarget) score -= 1.4;
    } else if (posIn8 === 6) {
      // Bar 7 / Bar 15: Cadential Dominant (V7 / vii°7) preparing Bar 8 / Bar 16 PAC!
      if (toDeg === 4) score += cadenceWeight * 1.45;
      else if (toDeg === 6) score += cadenceWeight * 1.05;
      if (isTonicTarget) score -= 1.4;
    } else if (posIn8 === 7) {
      // Bar 8 / Bar 16: Authentic Cadence (PAC) on Tonic (or Deceptive VI/vi on Bar 8 if high dissonance)
      if (edge.cadenceType === 'AUTHENTIC') {
        score += cadenceWeight * 1.45;
      } else if (barIdx === 7 && edge.cadenceType === 'DECEPTIVE' && disTarget > 0.68) {
        score += cadenceWeight * 1.1;
      }
    }

    if (toDeg === 7 && regTarget > 0.72) score += 0.25;
    // R7/R8 policy: root-position ii7 -> vii°7/viiø7 is mathematically contradictory (^1->^7 vs single ^7 in bass),
    // and dominant-to-dominant stalls (V7->vii°7, vii°7->V7) delay 7th resolution. Route ii -> V7 instead!
    if (fromDegree === 1 && toDeg === 6) score -= 1.2;
    if (isDomTarget && (fromDegree === 4 || fromDegree === 6)) score -= 0.75;

    if (score > bestScore) {
      bestScore = score;
      bestDeg = toDeg;
      bestOverride = edge.strict ? 0 : 1;
    }
  }

  const isTonicDeg = bestDeg === 0 || bestDeg === 7;
  // Deceptive V/vii° -> vi/VI must double the 3rd (^1) in 4-voice SATB, so keep it a clean triad (no dropped-7th add9).
  const isDeceptiveSubmediant = bestDeg === 5 && (fromDegree === 4 || fromDegree === 6);
  let extMask = 0;
  if (bestDeg === 4 || bestDeg === 6 || (!isTonicDeg && !isDeceptiveSubmediant && disTarget > 0.45)) extMask |= EXT_7TH;
  if (!isTonicDeg && !isDeceptiveSubmediant && bestDeg !== 6 && disTarget > 0.62) extMask |= EXT_9TH;
  if (!isTonicDeg && !isDeceptiveSubmediant && bestDeg !== 6 && disTarget > 0.78) extMask |= EXT_11TH;
  if (disTarget > 0.90 && (override || isFree)) extMask |= EXT_ALT;

  out.degreeIdx = bestDeg;
  out.registerRowCode = regTarget > 0.66 ? 2 : regTarget < 0.33 ? 0 : 1;
  out.extMask = extMask;
  out.overrideUsed = bestOverride;
  return out;
}

export interface AutoArchetypePlanSlot {
  readonly degreeIdx: number;
  readonly inversion: InversionModifier;
  readonly extensions: readonly ExtensionModifier[];
  readonly chromaticKind?: ChromaticChordKind;
  readonly allowNinth?: boolean;
}

/**
 * Deterministic O(1) 3-Archetype Conservatory 16-Bar Phrase Planner for COMPOSE_AUTO.
 * Cycles cleanly across 3 distinct classical harmonic plans (all 24 major & minor keys) featuring:
 *  - Inversions: I6/i6, ii6/ii°6, ii6/5/iiø6/5, V6/5, Cadential I6/4/i6/4, vii°6/5/viiø6/5
 *  - Secondary Dominants: V7/V, V7/vi (V7/VI), V7/IV (V7/iv), V7/ii, vii°7/V
 *  - Mode Mixture / Borrowed Chords: iv (Major), bVI (Major), bII6 (Neapolitan 6th in Minor & Major)
 *  - Leading-Tone Chords: vii°7 / viiø7 & vii°6/5 / viiø6/5
 * Every archetype holds exactly 25.0% avg tonic downbeat share (max 37.5%, 0 consecutive repeats)
 * and prepares every chordal 7th & leading tone for textbook resolution.
 */
const ARCHETYPE_MAJOR_0: readonly AutoArchetypePlanSlot[] = Object.freeze([
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 3, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: ['7th'], chromaticKind: 'V_OF_V' }, // V6/5/V (^4 -> #^4 -> ^5!)
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: [] },                               // ii6
  { degreeIdx: 4, inversion: '1st', extensions: ['7th'] },                          // V6/5
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },                               // vi -> borrowed iv lament!
  { degreeIdx: 3, inversion: 'R',   extensions: [], chromaticKind: 'BORROW_IV' },   // borrowed iv
  { degreeIdx: 0, inversion: '2nd', extensions: [] },                               // Cadential I6/4
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: [] },                               // ii6
  { degreeIdx: 6, inversion: 'R',   extensions: ['7th'] },                          // viiø7
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
]);

const ARCHETYPE_MINOR_0: readonly AutoArchetypePlanSlot[] = Object.freeze([
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 3, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: ['7th'], chromaticKind: 'V_OF_V' }, // V6/5/V (^4 -> #^4 -> ^5!)
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: [] },                               // ii°6
  { degreeIdx: 4, inversion: '1st', extensions: ['7th'] },                          // V6/5
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 3, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: [], chromaticKind: 'NEAPOLITAN' },  // bII6
  { degreeIdx: 0, inversion: '2nd', extensions: [] },                               // Cadential i6/4
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: [] },                               // ii°6
  { degreeIdx: 6, inversion: 'R',   extensions: ['7th'] },                          // vii°7
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
]);

const ARCHETYPE_MAJOR_1: readonly AutoArchetypePlanSlot[] = Object.freeze([
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 6, inversion: '1st', extensions: ['7th'] },                          // viiø6/5
  { degreeIdx: 0, inversion: '1st', extensions: [] },                               // I6
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [], chromaticKind: 'BORROW_BVI' },  // borrowed bVI
  { degreeIdx: 3, inversion: 'R',   extensions: [], chromaticKind: 'BORROW_IV' },   // borrowed iv
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], allowNinth: true },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], chromaticKind: 'V_OF_IV' },// V7/IV
  { degreeIdx: 3, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: 'R',   extensions: ['7th'], chromaticKind: 'VII_OF_V' },// vii°7/V
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: ['7th'] },                          // ii6/5
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], allowNinth: true },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
]);

const ARCHETYPE_MINOR_1: readonly AutoArchetypePlanSlot[] = Object.freeze([
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 6, inversion: '1st', extensions: ['7th'] },                          // vii°6/5
  { degreeIdx: 0, inversion: '1st', extensions: [] },                               // i6
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: ['7th'] },                          // iiø6/5
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], allowNinth: true },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], chromaticKind: 'V_OF_IV' },// V7/iv
  { degreeIdx: 3, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: 'R',   extensions: ['7th'], chromaticKind: 'VII_OF_V' },// vii°7/V
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: ['7th'] },                          // iiø6/5
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], allowNinth: true },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
]);

const ARCHETYPE_MAJOR_2: readonly AutoArchetypePlanSlot[] = Object.freeze([
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 5, inversion: 'R',   extensions: ['7th'], chromaticKind: 'V_OF_II' },// V7/ii
  { degreeIdx: 1, inversion: 'R',   extensions: [] },
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },                               // vi deceptive
  { degreeIdx: 3, inversion: 'R',   extensions: [] },
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], allowNinth: true },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 2, inversion: 'R',   extensions: ['7th'], chromaticKind: 'V_OF_VI' },// V7/vi
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: 'R',   extensions: ['7th'], chromaticKind: 'V_OF_V' }, // V7/V
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 0, inversion: '1st', extensions: [] },                               // I6 (^3 -> ^4 into bII6!)
  { degreeIdx: 1, inversion: '1st', extensions: [], chromaticKind: 'NEAPOLITAN' },  // bII6
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
]);

const ARCHETYPE_MINOR_2: readonly AutoArchetypePlanSlot[] = Object.freeze([
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: '1st', extensions: [] },                               // ii°6
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 5, inversion: 'R',   extensions: [] },                               // VI deceptive
  { degreeIdx: 3, inversion: 'R',   extensions: [] },
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'], allowNinth: true },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
  { degreeIdx: 2, inversion: 'R',   extensions: ['7th'], chromaticKind: 'V_OF_VI' },// V7/VI
  { degreeIdx: 5, inversion: 'R',   extensions: [] },
  { degreeIdx: 1, inversion: 'R',   extensions: ['7th'], chromaticKind: 'V_OF_V' }, // V7/V
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 0, inversion: '1st', extensions: [] },                               // i6 (^b3 -> ^4 into bII6!)
  { degreeIdx: 1, inversion: '1st', extensions: [], chromaticKind: 'NEAPOLITAN' },  // bII6
  { degreeIdx: 4, inversion: 'R',   extensions: ['7th'] },
  { degreeIdx: 0, inversion: 'R',   extensions: [] },
]);

export function selectAutoArchetypeSlotO1(
  variantIdx: number,
  barIdx: number,
  isMajor: boolean,
  isNaturalMinor: boolean
): AutoArchetypePlanSlot | null {
  if (barIdx < 0 || barIdx >= 16 || (!isMajor && isNaturalMinor)) return null;
  const v = ((variantIdx % 3) + 3) % 3;
  if (v === 0) return (isMajor ? ARCHETYPE_MAJOR_0 : ARCHETYPE_MINOR_0)[barIdx];
  if (v === 1) return (isMajor ? ARCHETYPE_MAJOR_1 : ARCHETYPE_MINOR_1)[barIdx];
  return (isMajor ? ARCHETYPE_MAJOR_2 : ARCHETYPE_MINOR_2)[barIdx];
}

/**
 * Zero-Allocation O(1) Deterministic SATB + Extension Voicing Solver.
 * Uses 12-bit integer pitch-class bitmasks (`pcMask`) and fixed stack-style `Uint8Array(6)`
 * buffers — ZERO `new Set()`, ZERO `Array.from()`, ZERO string formatting!
 */
export function solveVoicingNumericO1(
  prevVoicing: ArrayLike<number> | null,
  prevCount: number,
  prevDegree: number, // -1 if none
  tonicPc: number,
  isMajor: boolean,
  isNaturalMinor: boolean,
  degreeIdx: number,
  registerRow: RegisterRow,
  inversionCode: 0 | 1 | 2, // 0=R, 1=1st, 2=2nd
  extMask: number,
  spread: number,
  motionCode: 0 | 1 | 2 | 3 | 4, // 0=CONTRARY, 1=OBLIQUE, 2=PARALLEL, 3=SIMILAR, 4=AUTO (Functional)
  wedgeExchCode: 0 | 1 | 2,  // 0=OFF, 1=WEDGE, 2=EXCH
  out: NumericVoicingBuffer = DEFAULT_SOLVE_OUT,
  motionDir: 1 | -1 = 1,
  chromaticCode: number = CHROM_NONE,
  prevChromaticCode: number = CHROM_NONE,
  strictPadOctave = false,
  regTarget = -1
): NumericVoicingBuffer {
  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  fillChordPitchClassesO1(
    tonicPc,
    isMajor,
    isNaturalMinor,
    degreeIdx,
    extMask,
    PC_SCRATCH_OBJ,
    chromaticCode
  );
  const pcMask = PC_SCRATCH_OBJ.pcMask;
  const pcCount = PC_SCRATCH_OBJ.count;
  const tension = PC_SCRATCH_OBJ.tension;

  const regBase = REGISTER_BASE_MIDI[registerRow] + (tpl.defaultOctaveBump > 0 ? 5 : 0);
  const bassPc =
    inversionCode === 1
      ? PCS_SCRATCH[1 % pcCount]
      : inversionCode === 2
        ? PCS_SCRATCH[2 % pcCount]
        : PCS_SCRATCH[0];

  const hasPrev = prevVoicing !== null && prevCount >= 4;
  const prevBass = hasPrev ? prevVoicing[0] : regBase - 12;
  const prevSop = hasPrev ? prevVoicing[3] : regBase + 15;
  const prevTop = hasPrev ? prevVoicing[prevCount - 1] : prevSop;
  const nextIsFourVoice = pcCount <= 4;

  const bassCenter = registerRow === 'C2' ? 40 : registerRow === 'C4' ? 52 : 46;
  let bassTarget = bassCenter + (prevBass - bassCenter) * 0.25;
  if (hasPrev && wedgeExchCode === 0) {
    if (motionCode === 2) {
      // PARALLEL UP (+1) vs DOWN (-1): steer bass decisively in chosen direction
      bassTarget = prevBass + motionDir * 4;
    } else if (motionCode === 3) {
      // SIMILAR UP (+1) vs DOWN (-1): gentle bass step in chosen direction
      bassTarget = prevBass + motionDir * 3;
    } else if (motionCode === 1 && motionDir === -1) {
      // OBLIQUE BASS-HOLD: anchor bass tightly to previous bass register
      bassTarget = prevBass;
    } else if (motionCode === 0) {
      // CONTRARY OUT (+1: bass dips, sop rises) vs IN (-1: bass climbs, sop drops)
      bassTarget = prevBass - motionDir * 3;
    }
  }
  const normTonicPc = ((tonicPc % 12) + 12) % 12;
  const leadingTonePc = (normTonicPc + 11) % 12;
  const solvedBassPc = ((bassPc % 12) + 12) % 12;
  const prevBassPc = hasPrev ? ((prevBass % 12) + 12) % 12 : -1;
  const isDominantClass = chromaticCode === CHROM_NONE && (degreeIdx === 4 || degreeIdx === 6);
  const curSecLtPc = getSecondaryLeadingTonePc(normTonicPc, isMajor, chromaticCode);
  const prevSecLtPc = hasPrev ? getSecondaryLeadingTonePc(normTonicPc, isMajor, prevChromaticCode) : -1;
  const prevSecLtResolves = prevSecLtPc >= 0 && (pcMask & (1 << ((prevSecLtPc + 1) % 12))) !== 0;
  // Textbook applied-dominant resolution (e.g. V7/V -> V7): #^4 may soften chromatically by -1 to natural ^4 (7th of V7)!
  const prevSecLtSoftens = prevSecLtPc >= 0 && (pcMask & (1 << ((prevSecLtPc + 11) % 12))) !== 0;

  // T4: Keep leading-tone bass (primary ^7 or secondary LT) <= 57 so +1st resolution stays cleanly in 36..58!
  const isLtBass =
    (isDominantClass && (isMajor || !isNaturalMinor) && solvedBassPc === leadingTonePc) ||
    (curSecLtPc >= 0 && solvedBassPc === curSecLtPc);
  const bassMax = isLtBass ? 57 : 58;
  const resolvesPrimaryLtBass =
    hasPrev &&
    prevChromaticCode === CHROM_NONE &&
    (prevDegree === 4 || prevDegree === 6) &&
    (isMajor || !isNaturalMinor) &&
    prevBassPc === leadingTonePc &&
    solvedBassPc === normTonicPc &&
    prevBass + 1 <= 58;
  const resolvesSecLtBass =
    hasPrev &&
    prevSecLtPc >= 0 &&
    prevBassPc === prevSecLtPc &&
    solvedBassPc === (prevSecLtPc + 1) % 12 &&
    prevBass + 1 <= 58;
  const resolvesLtBass = !strictPadOctave && (resolvesPrimaryLtBass || resolvesSecLtBass);

  let primaryBass: number;
  let altBass: number;
  let bassCandCount: number;
  if (strictPadOctave) {
    // Live pad matrix: C2/C3/C4 rows ascend cleanly from row tonic across I..vii°, with column 8 (I') +12st octave up!
    const rowBase = registerRow === 'C2' ? 36 : registerRow === 'C4' ? 60 : 48;
    const rowTonic = rowBase + normTonicPc;
    const bassOffset = (solvedBassPc - normTonicPc + 12) % 12;
    const exactPadBass = rowTonic + bassOffset + (tpl.defaultOctaveBump > 0 ? 12 : 0);
    primaryBass = Math.max(36, Math.min(84, exactPadBass));
    altBass = primaryBass;
    bassCandCount = 1;
  } else {
    primaryBass = resolvesLtBass
      ? prevBass + 1
      : nearestPitchForPc(solvedBassPc, bassTarget, 36, bassMax);
    altBass = primaryBass >= 48 ? primaryBass - 12 : primaryBass + 12;
    bassCandCount = hasPrev && !resolvesLtBass && altBass >= 36 && altBass <= bassMax ? 2 : 1;
  }

  // Bounded O(1) All-6-Pair SATB Counterpoint Solver (ZERO heap allocations, max ~128 scalar evals):
  // Evaluates candidate bass octaves alongside T/A/S so R4 (bass > prevTenor), R7 (7th squeeze),
  // R3 (hidden outer 5th/8ve), and R10 (>12st bass leap) are unified solver costs.
  const b6Pc = (normTonicPc + 8) % 12;
  const isHarmonicMinor = !isMajor && !isNaturalMinor;
  const prevWasDom =
    hasPrev && prevChromaticCode === CHROM_NONE && (prevDegree === 4 || prevDegree === 6) && (isMajor || !isNaturalMinor);
  const resolvesDomToTonic = prevWasDom && chromaticCode === CHROM_NONE && (degreeIdx === 0 || degreeIdx === 7);
  const resolvesDomToDecep =
    prevWasDom && (degreeIdx === 5 || chromaticCode === CHROM_BORROW_BVI);
  const resolvesLtAnyExit = prevWasDom && degreeIdx !== prevDegree && (pcMask & (1 << leadingTonePc)) === 0;
  const isDiminishedChord =
    chromaticCode === CHROM_VII_OF_V ||
    (chromaticCode === CHROM_NONE &&
      ((degreeIdx === 6 && (isMajor || !isNaturalMinor)) || (degreeIdx === 1 && !isMajor)));

  // T4: Track the chordal 7th pitch class of ANY preceding 7th chord (diatonic OR secondary chromatic!)
  const prevSopPc = hasPrev ? ((prevSop % 12) + 12) % 12 : -1;
  const prevAltoPc = hasPrev ? ((prevVoicing[2] % 12) + 12) % 12 : -1;
  const prevTenorPc = hasPrev ? ((prevVoicing[1] % 12) + 12) % 12 : -1;
  let prevChordSeventhPc = -1;
  if (hasPrev && prevDegree >= 0) {
    let candPrevSevPc = -1;
    if (prevChromaticCode !== CHROM_NONE) {
      candPrevSevPc = getChromaticSeventhPc(normTonicPc, isMajor, prevChromaticCode);
    } else {
      const pTpl = DEGREE_TEMPLATES[prevDegree & 7];
      const pRootOff = isMajor
        ? pTpl.rootOffsetMajor
        : prevDegree === 6 && isNaturalMinor
          ? 10
          : pTpl.rootOffsetMinor;
      const pSevInt = isMajor
        ? pTpl.seventhMajor
        : isNaturalMinor
          ? pTpl.seventhMinorNat
          : pTpl.seventhMinorHarm;
      candPrevSevPc = (normTonicPc + pRootOff + pSevInt) % 12;
    }
    if (
      candPrevSevPc >= 0 &&
      (prevBassPc === candPrevSevPc ||
        prevTenorPc === candPrevSevPc ||
        prevAltoPc === candPrevSevPc ||
        prevSopPc === candPrevSevPc)
    ) {
      prevChordSeventhPc = candPrevSevPc;
    }
  }
  const prevSeventhHasStepDown =
    prevChordSeventhPc >= 0 &&
    (pcMask & ((1 << ((prevChordSeventhPc + 11) % 12)) | (1 << ((prevChordSeventhPc + 10) % 12)))) !== 0;
  const prevSeventhHoldAllowed =
    prevChordSeventhPc >= 0 && !prevSeventhHasStepDown && (pcMask & (1 << prevChordSeventhPc)) !== 0;

  const coreCheckCount = pcCount < 4 ? pcCount : 4;
  const searchPcs = pcCount < 4 ? pcCount : 4;
  const spreadSpan = Math.round(14 + spread * 14);

  const initSopMax = strictPadOctave ? Math.min(104, Math.max(84, primaryBass + 28)) : 84;
  const initSopCap = strictPadOctave ? Math.min(100, Math.max(82, primaryBass + spreadSpan)) : 82;
  let bestBass = primaryBass;
  let bestSop = nearestPitchForPc(PCS_SCRATCH[0], Math.min(initSopCap, Math.max(60, primaryBass + spreadSpan)), 58, initSopMax);
  let bestAlto = Math.max(primaryBass + 4, bestSop - 5);
  let bestTenor = Math.max(primaryBass + 2, bestAlto - 5);
  let bestCost = 1e9;
  let primaryBestHardViol = 1; // Tracks whether primaryBass (bi===0) produced a V-clean voicing
  const enforceStrictParallels = motionCode !== 2; // Explicit PARALLEL mode permits parallel motion

  for (let bi = 0; bi < bassCandCount; bi++) {
    const bass = bi === 0 ? primaryBass : altBass;
    const bassDelta = bass - prevBass;
    const absBassDelta = bassDelta < 0 ? -bassDelta : bassDelta;

    // Resolve AUTO (Functional Harmony, code 4) deterministically via textbook Burstein & Straus rules
    let effMotion = motionCode;
    if (motionCode === 4) {
      const pSopPc = ((prevSop % 12) + 12) % 12;
      const hasSopCommonTone = hasPrev && (pcMask & (1 << pSopPc)) !== 0;
      if (absBassDelta === 1 || absBassDelta === 2 || degreeIdx === 4 || degreeIdx === 6) {
        effMotion = 0; // CONTRARY
      } else if (hasSopCommonTone && absBassDelta <= 5) {
        effMotion = 1; // OBLIQUE common-tone bridge
      } else {
        effMotion = 0; // CONTRARY default for clean classical counterpoint
      }
    }

    // Keep +210 alt-octave surcharge when primaryBass already found a V-clean voicing (calibrated above
    // deceptive/voice-leading deltas so Suite 16 V7->VI retains textbook step-up bass & doubled 3rd);
    // relax to +20 when primaryBass hits a hard V-level rule (R3/R4/R6/R7/R10) so altBass can resolve it.
    const primaryBassClean =
      !hasPrev || (primaryBestHardViol === 0 && primaryBass <= prevVoicing[1] && Math.abs(primaryBass - prevBass) <= 12);
    let bCost = resolvesLtBass
      ? 0
      : bi === 0
        ? 0
        : (primaryBassClean ? 210 : 20) + Math.abs(bass - bassTarget) * 0.4;
    let bHardViol = 0;
    if (hasPrev && enforceStrictParallels) {
      // T5: R4 bass-above-previous-tenor overlap as a solver cost (replaces unconditional -= 12 post-pass)
      if (bass > prevVoicing[1]) {
        bCost += 95;
        bHardViol = 1;
      }
      // R10:V: Penalize >12-semitone bass leaps so octave shifts don't whip-saw across bars
      if (absBassDelta > 12) {
        bCost += 140;
        bHardViol = 1;
      }
    }

    const sopMax = strictPadOctave ? Math.min(104, Math.max(86, bass + 28)) : 86;
    const sopTargetCap = strictPadOctave ? Math.min(100, Math.max(82, bass + spreadSpan)) : 82;
    let sopTarget = bass + spreadSpan;
    if (sopTarget < 60) sopTarget = 60;
    if (sopTarget > sopTargetCap) sopTarget = sopTargetCap;

    if (hasPrev && !(strictPadOctave && absBassDelta >= 7)) {
      if (wedgeExchCode === 1) {
        sopTarget = bassDelta >= 0 ? prevSop - 3 : prevSop + 3;
      } else if (wedgeExchCode === 2) {
        if ((pcMask & (1 << prevBassPc)) !== 0) {
          sopTarget = nearestPitchForPc(prevBassPc, prevSop, 60, sopMax);
        }
      } else if (effMotion === 0) {
        if (bassDelta !== 0) {
          sopTarget = bassDelta > 0 ? prevSop - 2 : prevSop + 2;
        } else {
          sopTarget = prevSop + motionDir * 2;
        }
      } else if (effMotion === 1) {
        sopTarget = motionDir === 1 ? prevSop : prevSop + (prevSop > 74 ? -4 : 4);
      } else if (effMotion === 2) {
        const step = absBassDelta > 0 ? absBassDelta : 3;
        sopTarget = prevSop + motionDir * step;
      } else {
        sopTarget = prevSop + motionDir * (absBassDelta >= 4 ? 2 : 5);
      }
    }

    const barHasTendency =
      hasPrev &&
      (resolvesDomToTonic ||
        resolvesDomToDecep ||
        resolvesLtAnyExit ||
        (prevSecLtResolves && prevSopPc === prevSecLtPc) ||
        (prevChordSeventhPc >= 0 && prevSopPc === prevChordSeventhPc));
    const glyphContourActive = regTarget >= 0 && !strictPadOctave && wedgeExchCode === 0 && !barHasTendency;
    const glyphContourDelta = glyphContourActive ? (64 + regTarget * 16) - prevSop : 0;
    if (glyphContourActive) {
      // Sculpt upper-voice contour cleanly along the 16-bar CHORDS glyph (E4 at 0.0 -> A5 at 1.0)
      const contourSop = 64 + regTarget * 16;
      if (!hasPrev) {
        sopTarget = Math.max(62, Math.min(80, Math.round(contourSop)));
      } else if (motionCode === 4 || motionCode === 0) {
        const pull = Math.max(-5, Math.min(6, (contourSop - sopTarget) * 0.72));
        const minSafeSop = Math.max(62, prevVoicing[2]);
        sopTarget = Math.max(minSafeSop, Math.min(80, Math.round(sopTarget + pull)));
      }
    }

    const prevTenor = hasPrev ? prevVoicing[1] : Math.round(bass + (sopTarget - bass) * 0.42);
    const prevAlto = hasPrev ? prevVoicing[2] : Math.round(bass + (sopTarget - bass) * 0.72);
    const sopMin =
      hasPrev && prevChordSeventhPc >= 0 && prevSopPc === prevChordSeventhPc
        ? Math.max(54, bass + 8)
        : Math.max(56, bass + 8);
    const sopTrackWeight = glyphContourActive && Math.abs(glyphContourDelta) >= 3 ? 1.85 : 1.1;
    const softContraryPen = glyphContourActive && Math.abs(glyphContourDelta) >= 4 ? 2 : 10;

    for (let si = 0; si < searchPcs; si++) {
      const sPc = PCS_SCRATCH[si];
      const candSop0 = findPitchInRange(sPc, sopTarget, sopMin, sopMax);
      if (candSop0 < 0 || candSop0 <= bass + 6) continue;
      // When candSop0 sits within 2 semitones of prevAlto, also test candSop0 + 12 so Alto can resolve upward cleanly
      const sopCandCount =
        hasPrev && candSop0 <= prevAlto + 2 && candSop0 + 12 <= sopMax && candSop0 + 12 - prevSop <= 12 ? 2 : 1;

      for (let so = 0; so < sopCandCount; so++) {
        const candSop = so === 0 ? candSop0 : candSop0 + 12;

        // Outer-voice motion & target cost
        let sCost = Math.abs(candSop - sopTarget) * sopTrackWeight;
        let sHardViol = bHardViol;
        const sopDelta = candSop - prevSop;
        if (effMotion === 0 && bassDelta !== 0 && sopDelta * bassDelta > 0) sCost += softContraryPen;
        if (effMotion === 1 && motionDir === 1 && sopDelta !== 0) sCost += 8;
        if (effMotion === 1 && motionDir === -1 && sopDelta === 0) sCost += 6;
        if ((effMotion === 2 || effMotion === 3) && sopDelta * motionDir < 0) sCost += 10;
        if (si === 1 || si === 3) sCost -= 1.0;

        // Soprano tendency-tone, all-7th resolution (R7), melodic aug-2nd (R9), overlap (R4), & hidden outer 5th/8ve (R3)
        if (hasPrev && enforceStrictParallels) {
          if (Math.abs(sopDelta) > 12) {
            sCost += 120;
            sHardViol = 1;
          }
          if (
            isHarmonicMinor &&
            Math.abs(sopDelta) === 3 &&
            ((prevSopPc === leadingTonePc && sPc === b6Pc) || (prevSopPc === b6Pc && sPc === leadingTonePc))
          ) {
            sCost += 260;
            sHardViol = 1;
          }
          if ((resolvesDomToTonic || resolvesDomToDecep || resolvesLtAnyExit) && prevSopPc === leadingTonePc && candSop !== prevSop + 1) {
            sCost += 90;
            sHardViol = 1;
          }
          if (
            prevSecLtResolves &&
            prevSopPc === prevSecLtPc &&
            candSop !== prevSop + 1 &&
            !(prevSecLtSoftens && candSop === prevSop - 1)
          ) {
            sCost += 55;
          }
          if (
            prevChordSeventhPc >= 0 &&
            prevSopPc === prevChordSeventhPc &&
            candSop !== prevSop - 1 &&
            candSop !== prevSop - 2 &&
            !(candSop === prevSop && prevSeventhHoldAllowed)
          ) {
            sCost += 85;
            sHardViol = 1;
          }
          // R4: Soprano must not dip below previous Alto
          if (candSop < prevAlto) {
            sCost += 85;
            sHardViol = 1;
          }
          // R3: Hidden (direct) outer-voice 5th/8ve against SATB prevSop
          if (bassDelta * sopDelta > 0 && Math.abs(sopDelta) > 2) {
            const bsInt = (candSop - bass) % 12;
            if (bsInt === 7 || bsInt === 0) {
              sCost += 95;
              sHardViol = 1;
            }
          }
          // R3/R1/R2 across 5/6-voice -> 4-voice texture changes: audit the true highest outer voice (prevTop = V5/V6)!
          if (nextIsFourVoice && prevCount > 4) {
            const topIsR1 = hasParallelPerfect(prevBass, prevTop, bass, candSop);
            if (topIsR1) {
              sCost += 400;
              sHardViol = 1;
            }
            if (hasContraryPerfect(prevBass, prevTop, bass, candSop)) {
              sCost += 180;
              sHardViol = 1;
            }
            const topDelta = candSop - prevTop;
            if (!topIsR1 && bassDelta * topDelta > 0 && Math.abs(topDelta) > 2) {
              const bsInt = (candSop - bass) % 12;
              if (bsInt === 7 || bsInt === 0) {
                sCost += 110;
                sHardViol = 1;
              }
            }
          }
        }

        const bsPar =
          hasPrev && enforceStrictParallels
            ? (hasParallelPerfect(prevBass, prevSop, bass, candSop) ? 400 : 0) +
              (hasContraryPerfect(prevBass, prevSop, bass, candSop) ? 180 : 0)
            : 0;
        if (bsPar > 0) sHardViol = 1;

        // T5 (Q2): Route SPREAD width into the Bass-Tenor gap; keep Alto close beneath Soprano (A-S <= 12st)
        const aAnchor = Math.max(bass + 5, candSop - (glyphContourDelta <= -3 ? 9 : 5));
        const aIdeal = Math.min(
          candSop - 2,
          Math.max(Math.max(bass + 5, candSop - 11), glyphContourDelta <= -3 ? prevAlto * 0.25 + aAnchor * 0.75 : (prevAlto + aAnchor) * 0.5)
        );
        for (let ai = 0; ai < searchPcs; ai++) {
          const aPc = PCS_SCRATCH[ai];
          const candAlto = findPitchInRange(aPc, aIdeal, bass + 4, candSop - 1);
          if (candAlto < 0 || candAlto >= candSop || candAlto <= bass + 3) continue;

          let aTendCost = 0;
          let aHardViol = sHardViol;
          if (hasPrev && enforceStrictParallels) {
            const altoDelta = candAlto - prevAlto;
            if (Math.abs(altoDelta) > 12) {
              aTendCost += 120;
              aHardViol = 1;
            }
            if (
              isHarmonicMinor &&
              Math.abs(altoDelta) === 3 &&
              ((prevAltoPc === leadingTonePc && aPc === b6Pc) || (prevAltoPc === b6Pc && aPc === leadingTonePc))
            ) {
              aTendCost += 260;
              aHardViol = 1;
            }
            if (resolvesDomToDecep) {
              if (prevAltoPc === leadingTonePc && candAlto !== prevAlto + 1) {
                aTendCost += 86;
                aHardViol = 1;
              }
            } else if (resolvesDomToTonic || resolvesLtAnyExit) {
              if (prevAltoPc === leadingTonePc && candAlto !== prevAlto + 1 && candAlto !== prevAlto - 4) {
                aTendCost += 46;
                aHardViol = 1;
              }
            }
            if (
              prevSecLtResolves &&
              prevAltoPc === prevSecLtPc &&
              candAlto !== prevAlto + 1 &&
              !(prevSecLtSoftens && candAlto === prevAlto - 1)
            ) {
              aTendCost += 45;
            }
            if (
              prevChordSeventhPc >= 0 &&
              prevAltoPc === prevChordSeventhPc &&
              candAlto !== prevAlto - 1 &&
              candAlto !== prevAlto - 2 &&
              !(candAlto === prevAlto && prevSeventhHoldAllowed)
            ) {
              aTendCost += 80;
              aHardViol = 1;
            }
            // R4: Alto must not cross previous Soprano or previous Tenor
            if (candAlto > prevSop || candAlto < prevTenor) {
              aTendCost += 85;
              aHardViol = 1;
            }
          }

          const baPar =
            hasPrev && enforceStrictParallels
              ? (hasParallelPerfect(prevBass, prevAlto, bass, candAlto) ? 400 : 0) +
                (hasContraryPerfect(prevBass, prevAlto, bass, candAlto) ? 180 : 0)
              : 0;
          const asPar =
            hasPrev && enforceStrictParallels
              ? (hasParallelPerfect(prevAlto, prevSop, candAlto, candSop) ? 400 : 0) +
                (hasContraryPerfect(prevAlto, prevSop, candAlto, candSop) ? 180 : 0)
              : 0;
          if (baPar > 0 || asPar > 0) aHardViol = 1;

          // T5 (Q2): Keep Tenor within an octave of Alto (T-A <= 12st), leaving extra SPREAD in Bass-Tenor!
          const tAnchor = Math.max(bass + 3, candAlto - (glyphContourDelta <= -3 ? 8 : 5));
          const tIdeal = Math.min(
            candAlto - 2,
            Math.max(Math.max(bass + 3, candAlto - 11), glyphContourDelta <= -3 ? prevTenor * 0.25 + tAnchor * 0.75 : (prevTenor + tAnchor) * 0.5)
          );
          for (let ti = 0; ti < searchPcs; ti++) {
            const tPc = PCS_SCRATCH[ti];
            const candTenor = findPitchInRange(tPc, tIdeal, bass + 2, candAlto - 1);
            if (candTenor < 0 || candTenor >= candAlto || candTenor <= bass) continue;

            let cost = bCost + sCost + aTendCost + bsPar + baPar + asPar;
            let hardViol = aHardViol;

            // Remaining 3 SATB voice-pair parallel (R1) + contrary (R2) + overlap (R4) + tendency-tone checks!
            if (hasPrev && enforceStrictParallels) {
              if (hasParallelPerfect(prevBass, prevTenor, bass, candTenor)) { cost += 400; hardViol = 1; }
              if (hasParallelPerfect(prevTenor, prevAlto, candTenor, candAlto)) { cost += 400; hardViol = 1; }
              if (hasParallelPerfect(prevTenor, prevSop, candTenor, candSop)) { cost += 400; hardViol = 1; }
              if (hasContraryPerfect(prevBass, prevTenor, bass, candTenor)) { cost += 180; hardViol = 1; }
              if (hasContraryPerfect(prevTenor, prevAlto, candTenor, candAlto)) { cost += 180; hardViol = 1; }
              if (hasContraryPerfect(prevTenor, prevSop, candTenor, candSop)) { cost += 180; hardViol = 1; }
              if (candTenor > prevAlto || candTenor < prevBass) { cost += 85; hardViol = 1; }

              const tenorDelta = candTenor - prevTenor;
              if (Math.abs(tenorDelta) > 12) {
                cost += 120;
                hardViol = 1;
              }
              if (
                isHarmonicMinor &&
                Math.abs(tenorDelta) === 3 &&
                ((prevTenorPc === leadingTonePc && tPc === b6Pc) || (prevTenorPc === b6Pc && tPc === leadingTonePc))
              ) {
                cost += 260;
                hardViol = 1;
              }
              if (resolvesDomToDecep) {
                if (prevTenorPc === leadingTonePc && candTenor !== prevTenor + 1) {
                  cost += 86;
                  hardViol = 1;
                }
              } else if (resolvesDomToTonic || resolvesLtAnyExit) {
                if (prevTenorPc === leadingTonePc && candTenor !== prevTenor + 1 && candTenor !== prevTenor - 4) {
                  cost += 46;
                  hardViol = 1;
                }
              }
              if (
                prevSecLtResolves &&
                prevTenorPc === prevSecLtPc &&
                candTenor !== prevTenor + 1 &&
                !(prevSecLtSoftens && candTenor === prevTenor - 1)
              ) {
                cost += 45;
              }
              if (
                prevChordSeventhPc >= 0 &&
                prevTenorPc === prevChordSeventhPc &&
                candTenor !== prevTenor - 1 &&
                candTenor !== prevTenor - 2 &&
                !(candTenor === prevTenor && prevSeventhHoldAllowed)
              ) {
                cost += 80;
                hardViol = 1;
              }
            }

            // Core chord-tone coverage (must contain root, 3rd, 5th, and 7th if 4-note chord!)
            const mask = (1 << solvedBassPc) | (1 << tPc) | (1 << aPc) | (1 << sPc);
            for (let c = 0; c < coreCheckCount; c++) {
              if ((mask & (1 << PCS_SCRATCH[c])) === 0) {
                // Missing 3rd (R11:V) and missing labeled 7th (R14m) are strictly penalized;
                // diminished/half-diminished chords (iiø7, vii°7, viiø7, vii°7/V) also require their b5!
                if (c === 1 || c === 3) hardViol = 1;
                const fifthMissCost = isDiminishedChord ? 65 : 12;
                cost += c === 2 && coreCheckCount >= 4 ? fifthMissCost : c === 1 || c === 3 ? 120 : 54;
              }
            }

            // T4: Never double a chordal 7th (R11:V)!
            if (coreCheckCount >= 4) {
              const curSeventhPc = PCS_SCRATCH[3];
              let sevCount = 0;
              if (solvedBassPc === curSeventhPc) sevCount++;
              if (tPc === curSeventhPc) sevCount++;
              if (aPc === curSeventhPc) sevCount++;
              if (sPc === curSeventhPc) sevCount++;
              if (sevCount > 1) {
                cost += 140 * (sevCount - 1);
                hardViol = 1;
              }
            }

            // Deceptive cadence (V7 -> VI/vi/bVI): reward textbook doubled 3rd (^1 = normTonicPc)
            if (resolvesDomToDecep && enforceStrictParallels) {
              let thirdCount = 0;
              if (solvedBassPc === normTonicPc) thirdCount++;
              if (tPc === normTonicPc) thirdCount++;
              if (aPc === normTonicPc) thirdCount++;
              if (sPc === normTonicPc) thirdCount++;
              if (thirdCount < 2) cost += 24;
            }

            // Textbook inversion & tendency doubling craft (Cadential 6/4, Neapolitan bII6, ii6/ii°6, I6, minor iv)
            if (inversionCode === 0 && coreCheckCount === 3 && !resolvesDomToDecep) {
              // Root-position triad: gently prefer textbook doubled root (cuts R11:I & avoids dual-P5 traps into viiø6/5)
              if (tPc === solvedBassPc || aPc === solvedBassPc || sPc === solvedBassPc) cost -= 6;
            }
            if (inversionCode === 2 && coreCheckCount === 3) {
              // Cadential 6/4: double the bass (^5)
              if (tPc === solvedBassPc || aPc === solvedBassPc || sPc === solvedBassPc) cost -= 12;
            } else if (inversionCode === 1 && coreCheckCount === 3) {
              const bassDoubled = tPc === solvedBassPc || aPc === solvedBassPc || sPc === solvedBassPc;
              if (chromaticCode === CHROM_NEAPOLITAN) {
                // Neapolitan bII6: double the bass (^4), avoid doubling altered root ^b2
                if (bassDoubled) cost -= 12;
                let b2Count = 0;
                if (tPc === PCS_SCRATCH[0]) b2Count++;
                if (aPc === PCS_SCRATCH[0]) b2Count++;
                if (sPc === PCS_SCRATCH[0]) b2Count++;
                if (b2Count > 1) cost += 12;
              } else if (chromaticCode === CHROM_NONE && degreeIdx === 1) {
                // ii6 / ii°6: double the bass (^4)
                if (bassDoubled) cost -= 10;
              } else if (chromaticCode === CHROM_NONE && (degreeIdx === 0 || degreeIdx === 7) && isMajor) {
                // Major I6: avoid doubling the 3rd in the bass
                if (bassDoubled) cost += 10;
              }
            } else if (chromaticCode === CHROM_NONE && degreeIdx === 3 && isHarmonicMinor) {
              // Minor iv: avoid doubling ^b6 (3rd of iv), which traps two voices against ^7 (aug-2nd R9) on iv -> V7
              let b6Count = 0;
              if (tPc === b6Pc) b6Count++;
              if (aPc === b6Pc) b6Count++;
              if (sPc === b6Pc) b6Count++;
              if (b6Count > 1) cost += 18;
            }

            // Never double the leading tone (^7) on Dominant / Leading-tone chords!
            if (isDominantClass) {
              let ltCount = 0;
              if (solvedBassPc === leadingTonePc) ltCount++;
              if (tPc === leadingTonePc) ltCount++;
              if (aPc === leadingTonePc) ltCount++;
              if (sPc === leadingTonePc) ltCount++;
              if (ltCount > 1) {
                cost += 75 * (ltCount - 1);
                hardViol = 1;
              }
              if (ltCount === 0 && (isMajor || !isNaturalMinor)) cost += 55;
              // Textbook V7 voicing craft:
              // (1) Avoid placing ^7 in Tenor at MIDI <= 46 (its +1 tonic target 45..47 collides with the
              //     lowest reachable Tonic bass in A/Bb/B keys since tonic-12 < 36).
              // (2) Avoid a 6-semitone T=^7 .. S=^4 tritone pincer on V7 (crushes Alto on V7 -> vi/VI).
              // (3) Avoid incomplete V7 doubling root ^5 in Alto directly above 7th ^4 in Tenor (traps V7 -> vi/VI
              //     into B/A parallel octave vs T/A overlap + unresolved 7th).
              if (degreeIdx === 4 && (isMajor || !isNaturalMinor)) {
                if (tPc === leadingTonePc) {
                  if (candTenor <= 46) cost += 32;
                  if (coreCheckCount >= 4 && sPc === PCS_SCRATCH[3] && candSop - candTenor <= 6) cost += 58;
                }
                if (coreCheckCount >= 4 && tPc === PCS_SCRATCH[3] && aPc === PCS_SCRATCH[0]) {
                  cost += 28;
                }
              }
            } else if (curSecLtPc >= 0) {
              // Never double the secondary leading tone on V7/x or vii°7/V!
              let secLtCount = 0;
              if (solvedBassPc === curSecLtPc) secLtCount++;
              if (tPc === curSecLtPc) secLtCount++;
              if (aPc === curSecLtPc) secLtCount++;
              if (sPc === curSecLtPc) secLtCount++;
              if (secLtCount > 1) {
                cost += 75 * (secLtCount - 1);
                hardViol = 1;
              }
            }

            // Smooth inner-voice voice leading, singing Tenor floor (>= C3 / 48), & strict upper spacing (R5 <= 12st)
            cost += Math.abs(candAlto - prevAlto) * 0.55 + Math.abs(candTenor - prevTenor) * 0.55;
            if (candTenor < 48) cost += (48 - candTenor) * 1.4;
            if (candSop - candAlto > 12) { cost += 95; hardViol = 1; }
            if (candAlto - candTenor > 12) { cost += 95; hardViol = 1; }

            if (cost < bestCost) {
              bestCost = cost;
              bestBass = bass;
              bestSop = candSop;
              bestAlto = candAlto;
              bestTenor = candTenor;
              if (bi === 0) primaryBestHardViol = hardViol;
            }
          }
        }
      }
    }
  }

  if (bestCost >= 1e9) {
    // Defensive chord-tone-only fallback: strictly ascending chord tones above bestBass (never non-chord pitches)
    bestTenor = nextPitchAbove(PCS_SCRATCH[1 % coreCheckCount], bestBass + 2);
    bestAlto = nextPitchAbove(PCS_SCRATCH[2 % coreCheckCount], bestTenor);
    bestSop = nextPitchAbove(PCS_SCRATCH[coreCheckCount >= 4 ? 3 : 0], bestAlto);
  }

  // Pack unique MIDI notes directly into fixed Uint8Array(6) without Set, Array.from, or closures
  const notes = out.notes;
  let vCount = 0;
  vCount = pushUniqueUint8(notes, vCount, bestBass);
  vCount = pushUniqueUint8(notes, vCount, bestTenor);
  vCount = pushUniqueUint8(notes, vCount, bestAlto);
  vCount = pushUniqueUint8(notes, vCount, bestSop);

  let usedPcMask = (1 << solvedBassPc) | (1 << (bestTenor % 12)) | (1 << (bestAlto % 12)) | (1 << (bestSop % 12));

  // Add 5th & 6th color extension voices strictly ABOVE bestSop (never inside SATB!)
  // Audit each extension against all lower voices for R1/R2 and outer-voice R3; drop if no safe pitch exists.
  if (pcCount >= 5 && vCount < 6) {
    let ceilingBase = bestSop;
    const bassDeltaFinal = bestBass - prevBass;
    for (let i = 4; i < pcCount && vCount < 6; i++) {
      const extPc = PCS_SCRATCH[i];
      if ((usedPcMask & (1 << extPc)) !== 0) continue;
      if (ceilingBase >= 96) continue;

      // Lowest pitch of extPc strictly above ceilingBase
      const rem = (extPc - ((ceilingBase + 1) % 12) + 12) % 12;
      const cand1 = ceilingBase + 1 + rem;
      const cand2 = cand1 + 12;
      const isOuterTop = i === pcCount - 1 || vCount === 5;

      let chosenExt = -1;
      for (let attempt = 0; attempt < 2; attempt++) {
        const cand = attempt === 0 ? cand1 : cand2;
        if (cand > 96 || cand <= ceilingBase) continue;

        let extUnsafe = 0;
        if (hasPrev && enforceStrictParallels) {
          if (vCount < prevCount) {
            const prevExt = prevVoicing[vCount];
            for (let k = 0; k < vCount; k++) {
              if (
                hasParallelPerfect(prevVoicing[k], prevExt, notes[k], cand) ||
                hasContraryPerfect(prevVoicing[k], prevExt, notes[k], cand)
              ) {
                extUnsafe = 1;
                break;
              }
            }
          }
          if (extUnsafe === 0 && isOuterTop) {
            const topDelta = cand - prevTop;
            if (
              hasParallelPerfect(prevBass, prevTop, bestBass, cand) ||
              hasContraryPerfect(prevBass, prevTop, bestBass, cand) ||
              (bassDeltaFinal * topDelta > 0 &&
                Math.abs(topDelta) > 2 &&
                ((cand - bestBass) % 12 === 7 || (cand - bestBass) % 12 === 0))
            ) {
              extUnsafe = 1;
            }
          }
        }
        if (extUnsafe === 0) {
          chosenExt = cand;
          break;
        }
      }

      if (chosenExt > ceilingBase) {
        vCount = pushUniqueUint8(notes, vCount, chosenExt);
        usedPcMask |= 1 << (chosenExt % 12);
        ceilingBase = chosenExt;
      }
    }
  }

  sortFixedUint8(notes, vCount);
  out.count = vCount;
  out.tension = tension;

  // Honest All-Voice Parallel Audit across ALL pitch-sorted voices (SATB + V5/V6 extensions)
  let anyParallel = 0;
  const pairLimit = hasPrev && prevVoicing !== null ? (prevCount < vCount ? prevCount : vCount) : 0;
  if (prevVoicing !== null && pairLimit >= 2) {
    for (let a = 0; a < pairLimit && anyParallel === 0; a++) {
      for (let b = a + 1; b < pairLimit; b++) {
        if (hasParallelPerfect(prevVoicing[a], prevVoicing[b], notes[a], notes[b])) {
          anyParallel = 1;
          break;
        }
      }
    }
  }
  out.parallelClean = anyParallel === 0 ? 1 : 0;

  // Pure numeric AuditReasonCode (ZERO string concatenation on hot path!)
  if (prevDegree < 0) {
    out.auditCode = AuditReasonCode.ANCHOR;
  } else {
    const edge = lookupTransitionEdge(prevDegree, degreeIdx);
    out.auditCode = edge
      ? edge.strict
        ? AuditReasonCode.STRICT_EDGE
        : AuditReasonCode.OVERRIDE_EDGE
      : AuditReasonCode.FREE_LEAP;
  }

  computeICVNumericO1(notes, vCount, out.icv);
  return out;
}

/** UI-Thread ONLY: Lazy string formatter for Harmonic Audit readout */
export function formatAuditTextUI(params: {
  roman: string;
  motion: MotionMode;
  wedgeExch: WedgeExchMode;
  prevDegree: number | null;
  degreeIdx: number;
  voicingMidi: ArrayLike<number>;
  count: number;
}): string {
  const tpl = DEGREE_TEMPLATES[params.degreeIdx & 7];
  const edge = params.prevDegree !== null ? lookupTransitionEdge(params.prevDegree, params.degreeIdx) : null;
  const edgeNote = edge ? edge.reason : `${tpl.functionTag} anchor`;
  const outerStr =
    params.count > 0
      ? `${midiToNoteName(params.voicingMidi[0])}–${midiToNoteName(params.voicingMidi[params.count - 1])}`
      : '—';
  return `${params.roman} (${params.motion}${params.wedgeExch !== 'OFF' ? `/${params.wedgeExch}` : ''}) • ${edgeNote} • Outer ${outerStr}`;
}

function motionToCode(m: MotionMode): 0 | 1 | 2 | 3 | 4 {
  return m === 'AUTO' ? 4 : m === 'CONTRARY' ? 0 : m === 'OBLIQUE' ? 1 : m === 'PARALLEL' ? 2 : 3;
}

function wedgeToCode(w: WedgeExchMode): 0 | 1 | 2 {
  return w === 'OFF' ? 0 : w === 'WEDGE' ? 1 : 2;
}

function invToCode(inv: InversionModifier): 0 | 1 | 2 {
  return inv === 'R' ? 0 : inv === '1st' ? 1 : 2;
}

function decodeExtMask(mask: number): ExtensionModifier[] {
  const out: ExtensionModifier[] = [];
  if (mask & EXT_7TH) out.push('7th');
  if (mask & EXT_9TH) out.push('9th');
  if (mask & EXT_11TH) out.push('11th');
  if (mask & EXT_13TH) out.push('13th');
  if (mask & EXT_ALT) out.push('alt');
  return out;
}

/** UI/Control-Thread wrapper for selectNextDegreeNumericO1 */
export function selectNextDegreeO1(params: {
  fromDegree: number;
  barIdx: number;
  regTarget: number;
  disTarget: number;
  cadenceWeight: number;
  autoFree: AutoFreeMode;
  override: boolean;
}): { degreeIdx: number; registerRow: RegisterRow; extensions: ExtensionModifier[]; overrideUsed: boolean } {
  const res = selectNextDegreeNumericO1(
    params.fromDegree,
    params.barIdx,
    params.regTarget,
    params.disTarget,
    params.cadenceWeight,
    params.autoFree === 'FREE',
    params.override
  );
  const registerRow: RegisterRow =
    res.registerRowCode === 2 ? 'C4' : res.registerRowCode === 0 ? 'C2' : 'C3';
  return {
    degreeIdx: res.degreeIdx,
    registerRow,
    extensions: decodeExtMask(res.extMask),
    overrideUsed: res.overrideUsed === 1,
  };
}

/** UI/Control-Thread builder for immutable BarSlot (formats display strings strictly off audio thread) */
export function buildBarSlot(params: {
  barIdx: number;
  prevBar: BarSlot | null;
  tonicPc: number;
  mode: 'minor' | 'major';
  minorVariant: 'harmonic' | 'natural';
  degreeIdx: number;
  chromaticKind?: ChromaticChordKind;
  registerRow: RegisterRow;
  strictPadOctave?: boolean;
  inversion: InversionModifier;
  extensions: readonly ExtensionModifier[];
  regTarget: number;
  disTarget: number;
  spread: number;
  motion: MotionMode;
  motionDir?: MotionDirection;
  wedgeExch: WedgeExchMode;
  overrideUsed: boolean;
  duration?: number;
  cadence?: number;
  dissonance?: number;
  dynamic?: DynamicLevel;
}): BarSlot {
  const tpl = DEGREE_TEMPLATES[params.degreeIdx & 7];
  const extMask = encodeExtensionMask(params.extensions);
  const motionDir: MotionDirection = params.motionDir ?? 1;
  const chromaticCode = encodeChromaticCode(params.chromaticKind);
  const prevChromaticCode = encodeChromaticCode(params.prevBar?.chromaticKind);
  const solved = solveVoicingNumericO1(
    params.prevBar ? params.prevBar.voicingMidi : null,
    params.prevBar ? params.prevBar.voicingMidi.length : 0,
    params.prevBar ? params.prevBar.degreeIdx : -1,
    params.tonicPc,
    params.mode === 'major',
    params.minorVariant === 'natural',
    params.degreeIdx,
    params.registerRow,
    invToCode(params.inversion),
    extMask,
    params.spread,
    motionToCode(params.motion),
    wedgeToCode(params.wedgeExch),
    DEFAULT_SOLVE_OUT,
    motionDir,
    chromaticCode,
    prevChromaticCode,
    params.strictPadOctave === true,
    params.regTarget
  );

  const voicingCopy: number[] = new Array(solved.count);
  let soundingPcMask = 0;
  for (let i = 0; i < solved.count; i++) {
    voicingCopy[i] = solved.notes[i];
    soundingPcMask |= 1 << (((solved.notes[i] % 12) + 12) % 12);
  }

  // Sync reported extensions to the pitch classes actually sounding in voicingCopy
  const isMajor = params.mode === 'major';
  const isNaturalMinor = params.minorVariant === 'natural';
  const actualExtensions: ExtensionModifier[] = [];
  if (chromaticCode !== CHROM_NONE) {
    const chromSevPc = getChromaticSeventhPc(((params.tonicPc % 12) + 12) % 12, isMajor, chromaticCode);
    if (chromSevPc >= 0 && (soundingPcMask & (1 << chromSevPc)) !== 0) {
      actualExtensions.push('7th');
    } else if (
      (chromaticCode === CHROM_BORROW_IV || chromaticCode === CHROM_BORROW_BVI) &&
      params.extensions.includes('7th')
    ) {
      const bRoot = (((params.tonicPc + (chromaticCode === CHROM_BORROW_IV ? 5 : 8)) % 12) + 12) % 12;
      const bSev = (bRoot + (chromaticCode === CHROM_BORROW_IV ? 10 : 11)) % 12;
      if ((soundingPcMask & (1 << bSev)) !== 0) actualExtensions.push('7th');
    }
  } else {
    const rootOffset = isMajor
      ? tpl.rootOffsetMajor
      : params.degreeIdx === 6 && isNaturalMinor
        ? 10
        : tpl.rootOffsetMinor;
    const rootPc = (((params.tonicPc + rootOffset) % 12) + 12) % 12;
    const seventhInt = isMajor
      ? tpl.seventhMajor
      : isNaturalMinor
        ? tpl.seventhMinorNat
        : tpl.seventhMinorHarm;
    const ninthInt = !isMajor && params.degreeIdx === 4 ? 13 : 14;
    const thirteenthInt = !isMajor ? 20 : 21;

    for (let i = 0; i < params.extensions.length; i++) {
      const ext = params.extensions[i];
      if (ext === '7th') {
        if ((soundingPcMask & (1 << ((rootPc + seventhInt) % 12))) !== 0) actualExtensions.push(ext);
      } else if (ext === '9th') {
        if ((soundingPcMask & (1 << ((rootPc + ninthInt) % 12))) !== 0) actualExtensions.push(ext);
      } else if (ext === '11th') {
        if ((soundingPcMask & (1 << ((rootPc + 17) % 12))) !== 0) actualExtensions.push(ext);
      } else if (ext === '13th') {
        if ((soundingPcMask & (1 << ((rootPc + thirteenthInt) % 12))) !== 0) actualExtensions.push(ext);
      } else if (ext === 'alt') {
        if ((soundingPcMask & (1 << ((rootPc + 13) % 12))) !== 0) actualExtensions.push(ext);
      } else if (ext === 'diss') {
        if ((soundingPcMask & (1 << ((rootPc + 6) % 12))) !== 0) actualExtensions.push(ext);
      }
    }
  }

  const roman = getRomanLabel(
    params.degreeIdx,
    params.mode,
    params.minorVariant,
    params.inversion,
    actualExtensions,
    params.chromaticKind
  );

  const functionTag: BarSlot['functionTag'] =
    params.chromaticKind === 'V_OF_V' ||
    params.chromaticKind === 'V_OF_VI' ||
    params.chromaticKind === 'V_OF_IV' ||
    params.chromaticKind === 'V_OF_II'
      ? 'DOMINANT'
      : params.chromaticKind === 'VII_OF_V'
        ? 'LEADING'
        : params.chromaticKind === 'BORROW_IV' || params.chromaticKind === 'NEAPOLITAN'
          ? 'PREDOMINANT'
          : params.chromaticKind === 'BORROW_BVI'
            ? 'SUBMEDIANT'
            : tpl.functionTag;

  return Object.freeze({
    barIdx: params.barIdx,
    degreeIdx: params.degreeIdx,
    ...(params.chromaticKind !== undefined ? { chromaticKind: params.chromaticKind } : {}),
    roman,
    functionTag,
    registerRow: params.registerRow,
    ...(params.strictPadOctave ? { strictPadOctave: true } : {}),
    inversion: params.inversion,
    extensions: Object.freeze(actualExtensions),
    voicingMidi: Object.freeze(voicingCopy),
    regTarget: params.regTarget,
    disTarget: params.disTarget,
    icv: formatICV(solved.icv),
    tension: solved.tension,
    auditText: formatAuditTextUI({
      roman,
      motion: params.motion,
      wedgeExch: params.wedgeExch,
      prevDegree: params.prevBar ? params.prevBar.degreeIdx : null,
      degreeIdx: params.degreeIdx,
      voicingMidi: solved.notes,
      count: solved.count,
    }),
    parallelClean: solved.parallelClean === 1,
    overrideUsed: params.overrideUsed,
    duration: params.duration ?? 0.7,
    spread: params.spread,
    cadence: params.cadence ?? 0.5,
    dissonance: params.dissonance ?? params.disTarget,
    motion: params.motion,
    motionDir,
    dynamic: params.dynamic ?? 'mf',
  });
}
