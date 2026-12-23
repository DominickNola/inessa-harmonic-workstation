import type {
  AutoFreeMode,
  BarSlot,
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
  DEGREE_TEMPLATES,
  EXT_7TH,
  EXT_9TH,
  EXT_11TH,
  EXT_ALT,
  REGISTER_BASE_MIDI,
  TRANSITION_LUT,
  computeICVNumericO1,
  encodeExtensionMask,
  fillChordPitchClassesO1,
  formatICV,
  getRomanLabel,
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
const MISSING_PCS_SCRATCH = new Uint8Array(8);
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

/** O(1) inline pitch matcher (zero allocations) */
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

/** O(1) check for parallel perfect 5ths or octaves between two voices */
function hasParallelPerfect(p1: number, p2: number, n1: number, n2: number): boolean {
  if (p1 === n1 && p2 === n2) return false;
  if ((n1 - p1) * (n2 - p2) <= 0) return false;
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
  const isPhraseEnd = (barIdx & 3) === 3;
  const isPenultimate = (barIdx & 3) === 2;

  let bestDeg = edges[0].toDegree;
  let bestScore = -999;
  let bestOverride = 0;

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!edge.strict && !override && !isFree) continue;

    const targetTpl = DEGREE_TEMPLATES[edge.toDegree];
    let tensionDist = targetTpl.baseTension - disTarget;
    if (tensionDist < 0) tensionDist = -tensionDist;
    let score = edge.weight * 1.15 - tensionDist * 0.9;

    if (edge.toDegree === fromDegree) score -= 0.45;
    if (isPenultimate && (edge.toDegree === 4 || edge.toDegree === 6)) {
      score += cadenceWeight * 0.95;
    }
    if (isPhraseEnd && edge.cadenceType === 'AUTHENTIC') {
      score += cadenceWeight * 1.25;
    } else if (isPhraseEnd && edge.cadenceType === 'DECEPTIVE' && disTarget > 0.55) {
      score += cadenceWeight * 0.9;
    } else if (isPhraseEnd && edge.cadenceType === 'HALF' && barIdx === 3) {
      score += cadenceWeight * 0.85;
    }
    if (edge.toDegree === 7 && regTarget > 0.72) score += 0.35;

    if (score > bestScore) {
      bestScore = score;
      bestDeg = edge.toDegree;
      bestOverride = edge.strict ? 0 : 1;
    }
  }

  let extMask = 0;
  if (bestDeg === 4 || bestDeg === 6 || disTarget > 0.45) extMask |= EXT_7TH;
  if (disTarget > 0.62) extMask |= EXT_9TH;
  if (disTarget > 0.78) extMask |= EXT_11TH;
  if (disTarget > 0.90 && (override || isFree)) extMask |= EXT_ALT;

  out.degreeIdx = bestDeg;
  out.registerRowCode = regTarget > 0.66 ? 2 : regTarget < 0.33 ? 0 : 1;
  out.extMask = extMask;
  out.overrideUsed = bestOverride;
  return out;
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
  motionDir: 1 | -1 = 1
): NumericVoicingBuffer {
  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  fillChordPitchClassesO1(
    tonicPc,
    isMajor,
    isNaturalMinor,
    degreeIdx,
    extMask,
    PC_SCRATCH_OBJ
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
  const prevSop = hasPrev ? prevVoicing[prevCount - 1] : regBase + 15;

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
  const bass = nearestPitchForPc(bassPc, bassTarget, 36, 58);
  const bassDelta = bass - prevBass;
  const absBassDelta = bassDelta < 0 ? -bassDelta : bassDelta;

  // Resolve AUTO (Functional Harmony, code 4) deterministically via textbook Burstein & Straus rules:
  //  - Stepwise bass (IV->V, V->vi, ii->iii) or dominant/cadential leaps -> CONTRARY (prevents parallel 5ths/8ves)
  //  - Shared soprano common tone on smooth bass motion -> OBLIQUE (smooth voice retention)
  //  - Otherwise gentle CONTRARY/conjunct balance
  let effMotion = motionCode;
  if (motionCode === 4) {
    const prevSopPc = ((prevSop % 12) + 12) % 12;
    const hasSopCommonTone = hasPrev && (pcMask & (1 << prevSopPc)) !== 0;
    if (absBassDelta === 1 || absBassDelta === 2 || degreeIdx === 4 || degreeIdx === 6) {
      effMotion = 0; // CONTRARY
    } else if (hasSopCommonTone && absBassDelta <= 5) {
      effMotion = 1; // OBLIQUE common-tone bridge
    } else {
      effMotion = 0; // CONTRARY default for clean classical counterpoint
    }
  }

  const spreadSpan = Math.round(14 + spread * 14);
  let sopTarget = bass + spreadSpan;
  if (sopTarget < 60) sopTarget = 60;
  if (sopTarget > 82) sopTarget = 82;

  if (hasPrev) {
    if (wedgeExchCode === 1) {
      sopTarget = bassDelta >= 0 ? prevSop - 3 : prevSop + 3;
    } else if (wedgeExchCode === 2) {
      const prevBassPc = ((prevBass % 12) + 12) % 12;
      if ((pcMask & (1 << prevBassPc)) !== 0) {
        sopTarget = nearestPitchForPc(prevBassPc, prevSop, 60, 84);
      }
    } else if (effMotion === 0) {
      // CONTRARY: OUT (+1) opens outward, IN (-1) converges inward
      if (bassDelta !== 0) {
        sopTarget = bassDelta > 0 ? prevSop - 2 : prevSop + 2;
      } else {
        sopTarget = prevSop + motionDir * 2;
      }
    } else if (effMotion === 1) {
      // OBLIQUE: SOP HOLD (+1) freezes soprano; BASS HOLD (-1) moves soprano freely!
      sopTarget = motionDir === 1 ? prevSop : prevSop + (prevSop > 74 ? -4 : 4);
    } else if (effMotion === 2) {
      // PARALLEL UP (+1) vs DOWN (-1): soprano moves in exact parallel direction
      const step = absBassDelta > 0 ? absBassDelta : 3;
      sopTarget = prevSop + motionDir * step;
    } else {
      // SIMILAR UP (+1) vs DOWN (-1): soprano moves in same direction by wider interval
      sopTarget = prevSop + motionDir * (absBassDelta >= 4 ? 2 : 5);
    }
  }

  // Bounded O(1) Soprano candidate scoring (max 6 pitch classes)
  let sop = nearestPitchForPc(PCS_SCRATCH[0], sopTarget, 58, 84);
  let bestSopCost = 999;
  for (let i = 0; i < pcCount; i++) {
    const cand = nearestPitchForPc(PCS_SCRATCH[i], sopTarget, 58, 84);
    if (cand <= bass + 7) continue;
    let cost = cand - sopTarget;
    if (cost < 0) cost = -cost;
    const sopDelta = cand - prevSop;
    if (effMotion === 0 && bassDelta !== 0 && sopDelta * bassDelta > 0) cost += 7;
    if (effMotion === 1 && motionDir === 1 && sopDelta !== 0) cost += 5;
    if (effMotion === 1 && motionDir === -1 && sopDelta === 0) cost += 4;
    if ((effMotion === 2 || effMotion === 3) && sopDelta * motionDir < 0) cost += 8;
    if (hasPrev && hasParallelPerfect(prevBass, prevSop, bass, cand)) cost += 18;
    if (i === 1 || i === 3) cost -= 1.2;
    if (cost < bestSopCost) {
      bestSopCost = cost;
      sop = cand;
    }
  }

  const prevTenor = hasPrev ? prevVoicing[1] : Math.round(bass + (sop - bass) * 0.42);
  const prevAlto = hasPrev ? prevVoicing[2] : Math.round(bass + (sop - bass) * 0.72);

  // 12-bit integer usedPcMask replaces `new Set<number>()`!
  let usedPcMask = (1 << (bass % 12)) | (1 << (sop % 12));
  let missingCount = 0;
  for (let i = 0; i < pcCount; i++) {
    const pc = PCS_SCRATCH[i];
    if ((usedPcMask & (1 << pc)) === 0) {
      MISSING_PCS_SCRATCH[missingCount++] = pc;
    }
  }

  const altoPc = missingCount > 0 ? MISSING_PCS_SCRATCH[0] : PCS_SCRATCH[2 % pcCount];
  const tenorPc = missingCount > 1 ? MISSING_PCS_SCRATCH[1] : PCS_SCRATCH[1 % pcCount];

  const altoTarget = Math.min(sop - 2, Math.max(bass + 5, (prevAlto + (bass + (sop - bass) * 0.7)) * 0.5));
  let alto = nearestPitchForPc(altoPc, altoTarget, bass + 4, sop - 1);
  if (alto >= sop) alto = Math.max(bass + 3, alto - 12);

  const tenorTarget = Math.min(alto - 2, Math.max(bass + 3, (prevTenor + (bass + (sop - bass) * 0.4)) * 0.5));
  let tenor = nearestPitchForPc(tenorPc, tenorTarget, bass + 2, alto - 1);
  if (tenor >= alto) tenor = Math.max(bass + 2, tenor - 12);

  // Pack unique MIDI notes directly into fixed Uint8Array(6) without Set, Array.from, or closures
  const notes = out.notes;
  let vCount = 0;
  vCount = pushUniqueUint8(notes, vCount, bass);
  vCount = pushUniqueUint8(notes, vCount, tenor);
  vCount = pushUniqueUint8(notes, vCount, alto);
  vCount = pushUniqueUint8(notes, vCount, sop);

  usedPcMask |= (1 << (tenor % 12)) | (1 << (alto % 12));

  // Add 5th color extension voice if missing from SATB
  if (pcCount >= 4 && vCount < 5) {
    for (let i = 3; i < pcCount && vCount < 5; i++) {
      const extPc = PCS_SCRATCH[i];
      if ((usedPcMask & (1 << extPc)) === 0) {
        const extNote = nearestPitchForPc(extPc, Math.min(84, alto + 5), bass + 6, 84);
        vCount = pushUniqueUint8(notes, vCount, extNote);
        usedPcMask |= 1 << (extNote % 12);
      }
    }
  }

  sortFixedUint8(notes, vCount);
  out.count = vCount;
  out.tension = tension;
  out.parallelClean =
    hasPrev && vCount >= 4 && hasParallelPerfect(prevBass, prevSop, notes[0], notes[vCount - 1])
      ? 0
      : 1;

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
  registerRow: RegisterRow;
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
    motionDir
  );

  const voicingCopy: number[] = new Array(solved.count);
  for (let i = 0; i < solved.count; i++) voicingCopy[i] = solved.notes[i];

  const roman = getRomanLabel(
    params.degreeIdx,
    params.mode,
    params.minorVariant,
    params.inversion,
    params.extensions
  );

  return Object.freeze({
    barIdx: params.barIdx,
    degreeIdx: params.degreeIdx,
    roman,
    functionTag: tpl.functionTag,
    registerRow: params.registerRow,
    inversion: params.inversion,
    extensions: Object.freeze([...params.extensions]),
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
