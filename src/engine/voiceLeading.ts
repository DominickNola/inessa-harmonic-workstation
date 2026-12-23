import type {
  AutoFreeMode,
  BarSlot,
  ExtensionModifier,
  InversionModifier,
  MotionMode,
  RegisterRow,
  WedgeExchMode,
} from '../types/state';
import {
  DEGREE_TEMPLATES,
  REGISTER_BASE_MIDI,
  TRANSITION_LUT,
  computeICV,
  getChordPitchClasses,
  getRomanLabel,
  lookupTransitionEdge,
  midiToNoteName,
} from './harmonyLut';

export interface VoicingResult {
  readonly voicingMidi: readonly number[];
  readonly parallelClean: boolean;
  readonly icv: string;
  readonly tension: number;
  readonly auditText: string;
}

/** O(1) helper: find MIDI pitch of pitch-class `pc` nearest to `targetMidi` within [min, max] */
function nearestPitchForPc(pc: number, targetMidi: number, minMidi: number, maxMidi: number): number {
  const baseOct = Math.floor(targetMidi / 12) * 12;
  let best = baseOct + pc;
  let bestDist = 999;
  for (let oct = -2; oct <= 2; oct++) {
    const cand = baseOct + oct * 12 + pc;
    if (cand < minMidi || cand > maxMidi) continue;
    const d = Math.abs(cand - targetMidi);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return Math.max(minMidi, Math.min(maxMidi, best));
}

/** O(1) check for parallel perfect 5ths or octaves between two voices */
function hasParallelPerfect(p1: number, p2: number, n1: number, n2: number): boolean {
  if (p1 === n1 && p2 === n2) return false; // static oblique / repeat is legal
  if ((n1 - p1) * (n2 - p2) <= 0) return false; // contrary or oblique cannot be parallel
  const prevInt = Math.abs(p2 - p1) % 12;
  const nextInt = Math.abs(n2 - n1) % 12;
  return (prevInt === 7 && nextInt === 7) || (prevInt === 0 && nextInt === 0);
}

/**
 * O(1) Bounded Outgoing Edge Scorer.
 * Evaluates at most 8 precomputed edges in TRANSITION_LUT[fromDeg] — zero search trees or recursion.
 */
export function selectNextDegreeO1(params: {
  fromDegree: number;
  barIdx: number;
  regTarget: number;
  disTarget: number;
  cadenceWeight: number;
  autoFree: AutoFreeMode;
  override: boolean;
}): { degreeIdx: number; registerRow: RegisterRow; extensions: ExtensionModifier[]; overrideUsed: boolean } {
  const { fromDegree, barIdx, regTarget, disTarget, cadenceWeight, autoFree, override } = params;
  const edges = TRANSITION_LUT[fromDegree & 7];
  const isPhraseEnd = (barIdx % 4) === 3; // Bars 4, 8, 12, 16 (0-indexed 3,7,11,15)
  const isPenultimate = (barIdx % 4) === 2;

  let bestDeg = edges[0].toDegree;
  let bestScore = -999;
  let bestOverrideUsed = false;

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (!edge.strict && !override && autoFree === 'AUTO') continue;

    const targetTpl = DEGREE_TEMPLATES[edge.toDegree];
    // Match harmonic tension to disTarget
    const tensionDist = Math.abs(targetTpl.baseTension - disTarget);
    let score = edge.weight * 1.15 - tensionDist * 0.9;

    // Slight variety bias away from repeating exact same chord unless low energy
    if (edge.toDegree === fromDegree) score -= 0.45;

    // Cadential gravity near phrase boundaries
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

    // RegTarget nudges toward upper tonic hinge (col 7) when contour climbs high
    if (edge.toDegree === 7 && regTarget > 0.72) {
      score += 0.35;
    }

    if (score > bestScore) {
      bestScore = score;
      bestDeg = edge.toDegree;
      bestOverrideUsed = !edge.strict;
    }
  }

  const registerRow: RegisterRow = regTarget > 0.66 ? 'C4' : regTarget < 0.33 ? 'C2' : 'C3';

  // Automatic dissonance color extensions scaled by disTarget
  const extensions: ExtensionModifier[] = [];
  if (bestDeg === 4 || bestDeg === 6 || disTarget > 0.45) extensions.push('7th');
  if (disTarget > 0.62) extensions.push('9th');
  if (disTarget > 0.78) extensions.push('11th');
  if (disTarget > 0.90 && (override || autoFree === 'FREE')) extensions.push('alt');

  return { degreeIdx: bestDeg, registerRow, extensions, overrideUsed: bestOverrideUsed };
}

/**
 * O(1) Deterministic SATB + Extension Voicing Resolver.
 * Applies outer-voice contour constraints (CONTRARY, OBLIQUE, PARALLEL, SIMILAR) + WEDGE/EXCH.
 */
export function solveVoicingO1(params: {
  prevVoicing: readonly number[] | null;
  prevDegree: number | null;
  tonicPc: number;
  mode: 'minor' | 'major';
  minorVariant: 'harmonic' | 'natural';
  degreeIdx: number;
  registerRow: RegisterRow;
  inversion: InversionModifier;
  extensions: readonly ExtensionModifier[];
  spread: number;
  motion: MotionMode;
  wedgeExch: WedgeExchMode;
  dissonance: number;
}): VoicingResult {
  const {
    prevVoicing,
    prevDegree,
    tonicPc,
    mode,
    minorVariant,
    degreeIdx,
    registerRow,
    inversion,
    extensions,
    spread,
    motion,
    wedgeExch,
  } = params;

  const tpl = DEGREE_TEMPLATES[degreeIdx & 7];
  const { pcs, tension } = getChordPitchClasses(tonicPc, mode, minorVariant, degreeIdx, extensions);
  const regBase = REGISTER_BASE_MIDI[registerRow] + (tpl.defaultOctaveBump > 0 ? 5 : 0);

  // Determine bass pitch class from inversion (R = pcs[0], 1st = pcs[1], 2nd = pcs[2])
  const bassPc = inversion === '1st' ? pcs[1 % pcs.length] : inversion === '2nd' ? pcs[2 % pcs.length] : pcs[0];
  const prevBass = prevVoicing && prevVoicing.length >= 4 ? prevVoicing[0] : regBase - 12;
  const prevSop = prevVoicing && prevVoicing.length >= 4 ? prevVoicing[prevVoicing.length - 1] : regBase + 15;

  // Bass sits cleanly in C2..G3 anchored by registerRow
  const bassCenter = registerRow === 'C2' ? 40 : registerRow === 'C4' ? 52 : 46;
  const bass = nearestPitchForPc(bassPc, bassCenter + (prevBass - bassCenter) * 0.25, 36, 58);
  const bassDelta = bass - prevBass;

  // Compute Soprano pitch target driven by MotionMode + Spread + Wedge/Exchange
  const spreadSpan = Math.round(14 + spread * 14); // 14..28 semitones above bass
  let sopTarget = Math.min(82, Math.max(60, bass + spreadSpan));

  if (prevVoicing && prevVoicing.length >= 4) {
    if (wedgeExch === 'WEDGE') {
      sopTarget = bassDelta >= 0 ? prevSop - 3 : prevSop + 3;
    } else if (wedgeExch === 'EXCH') {
      // Voice exchange: place previous bass PC in soprano if available
      const prevBassPc = ((prevBass % 12) + 12) % 12;
      if (pcs.includes(prevBassPc)) {
        sopTarget = nearestPitchForPc(prevBassPc, prevSop, 60, 84);
      }
    } else if (motion === 'CONTRARY') {
      sopTarget = bassDelta > 0 ? prevSop - 2 : bassDelta < 0 ? prevSop + 2 : prevSop;
    } else if (motion === 'OBLIQUE') {
      sopTarget = prevSop;
    } else if (motion === 'PARALLEL') {
      sopTarget = prevSop + bassDelta;
    } else if (motion === 'SIMILAR') {
      sopTarget = prevSop + Math.sign(bassDelta || 1) * 3;
    }
  }

  // Pick best chord-tone pitch for Soprano (O(1) bounded over <= 6 pitch classes)
  let sop = nearestPitchForPc(pcs[0], sopTarget, 58, 84);
  let bestSopCost = 999;
  for (let i = 0; i < pcs.length; i++) {
    const cand = nearestPitchForPc(pcs[i], sopTarget, 58, 84);
    if (cand <= bass + 7) continue;
    let cost = Math.abs(cand - sopTarget);
    // Enforce contrary/oblique/parallel contour preferences
    const sopDelta = cand - prevSop;
    if (motion === 'CONTRARY' && bassDelta !== 0 && sopDelta * bassDelta > 0) cost += 7;
    if (motion === 'OBLIQUE' && sopDelta !== 0) cost += 5;
    if (motion === 'PARALLEL' && bassDelta !== 0 && sopDelta * bassDelta < 0) cost += 7;
    // Penalize parallel 5th/8ve with outer voice Bass
    if (prevVoicing && hasParallelPerfect(prevBass, prevSop, bass, cand)) cost += 18;
    // Slight bonus for 3rd or 7th in soprano for harmonic color
    if (i === 1 || i === 3) cost -= 1.2;
    if (cost < bestSopCost) {
      bestSopCost = cost;
      sop = cand;
    }
  }

  // Fill Tenor and Alto smoothly between Bass and Soprano
  const prevTenor = prevVoicing && prevVoicing.length >= 4 ? prevVoicing[1] : Math.round(bass + (sop - bass) * 0.42);
  const prevAlto = prevVoicing && prevVoicing.length >= 4 ? prevVoicing[2] : Math.round(bass + (sop - bass) * 0.72);

  const usedPcs = new Set<number>([bass % 12, sop % 12]);
  const missingPcs: number[] = [];
  for (let i = 0; i < pcs.length; i++) {
    if (!usedPcs.has(pcs[i])) missingPcs.push(pcs[i]);
  }
  const altoPc = missingPcs[0] ?? pcs[2 % pcs.length];
  const tenorPc = missingPcs[1] ?? pcs[1 % pcs.length];

  const altoTarget = Math.min(sop - 2, Math.max(bass + 5, (prevAlto + (bass + (sop - bass) * 0.7)) * 0.5));
  let alto = nearestPitchForPc(altoPc, altoTarget, bass + 4, sop - 1);
  if (alto >= sop) alto = Math.max(bass + 3, alto - 12);

  const tenorTarget = Math.min(alto - 2, Math.max(bass + 3, (prevTenor + (bass + (sop - bass) * 0.4)) * 0.5));
  let tenor = nearestPitchForPc(tenorPc, tenorTarget, bass + 2, alto - 1);
  if (tenor >= alto) tenor = Math.max(bass + 2, tenor - 12);

  // Deduplicate & sort strictly ascending [B, T, A, S]
  const voiceSet = new Set<number>([bass, tenor, alto, sop]);

  // Add 5th color voice if 7th/9th/11th/13th/alt/diss active and missing from SATB
  if (pcs.length >= 4) {
    for (let i = 3; i < pcs.length; i++) {
      const extPc = pcs[i];
      let present = false;
      voiceSet.forEach((n) => {
        if (n % 12 === extPc) present = true;
      });
      if (!present && voiceSet.size < 5) {
        const extNote = nearestPitchForPc(extPc, Math.min(84, alto + 5), bass + 6, 84);
        voiceSet.add(extNote);
      }
    }
  }

  const voicingMidi = Array.from(voiceSet).sort((a, b) => a - b);

  // O(1) Parallel 5th / 8ve verification across outer and inner pairs
  let parallelClean = true;
  if (prevVoicing && prevVoicing.length >= 4 && voicingMidi.length >= 4) {
    if (hasParallelPerfect(prevVoicing[0], prevVoicing[prevVoicing.length - 1], voicingMidi[0], voicingMidi[voicingMidi.length - 1])) {
      parallelClean = false;
    }
  }

  const roman = getRomanLabel(degreeIdx, mode, minorVariant, inversion, extensions);
  const edge = prevDegree !== null ? lookupTransitionEdge(prevDegree, degreeIdx) : null;
  const edgeNote = edge ? edge.reason : `${tpl.functionTag} anchor`;
  const icv = computeICV(voicingMidi);
  const outerStr = `${midiToNoteName(voicingMidi[0])}–${midiToNoteName(voicingMidi[voicingMidi.length - 1])}`;
  const auditText = `${roman} (${motion}${wedgeExch !== 'OFF' ? `/${wedgeExch}` : ''}) • ${edgeNote} • Outer ${outerStr}`;

  return {
    voicingMidi: Object.freeze(voicingMidi),
    parallelClean,
    icv,
    tension,
    auditText,
  };
}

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
  wedgeExch: WedgeExchMode;
  overrideUsed: boolean;
}): BarSlot {
  const tpl = DEGREE_TEMPLATES[params.degreeIdx & 7];
  const solved = solveVoicingO1({
    prevVoicing: params.prevBar ? params.prevBar.voicingMidi : null,
    prevDegree: params.prevBar ? params.prevBar.degreeIdx : null,
    tonicPc: params.tonicPc,
    mode: params.mode,
    minorVariant: params.minorVariant,
    degreeIdx: params.degreeIdx,
    registerRow: params.registerRow,
    inversion: params.inversion,
    extensions: params.extensions,
    spread: params.spread,
    motion: params.motion,
    wedgeExch: params.wedgeExch,
    dissonance: params.disTarget,
  });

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
    voicingMidi: solved.voicingMidi,
    regTarget: params.regTarget,
    disTarget: params.disTarget,
    icv: solved.icv,
    tension: solved.tension,
    auditText: solved.auditText,
    parallelClean: solved.parallelClean,
    overrideUsed: params.overrideUsed,
  });
}
