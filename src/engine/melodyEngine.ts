import type { ComposerArpStyle, DynamicLevel, MelodyArcBars, MelodyMotion, MidiNoteEvent } from '../types/state';
import { composerToCode } from './arpEngine';
import { sampleContour } from './contourTable';

/**
 * 6-Level Expressive Dynamics LUT (pp -> ff).
 * Strictly pure & faithful to the user's per-bar pp-ff buttons on Chords / SATB / Arp
 * (ZERO hidden automatic swells fighting user-programmed chord dynamics!).
 */
export const DYNAMIC_ORDER: readonly DynamicLevel[] = Object.freeze([
  'pp',
  'p',
  'mp',
  'mf',
  'f',
  'ff',
]);

export const DYNAMIC_BASE_VEL = new Uint8Array([34, 50, 68, 88, 106, 122]);
export const DYNAMIC_VEL_SCALE = new Float32Array([0.40, 0.57, 0.77, 1.00, 1.19, 1.35]);

export function encodeDynamicLevel(d: DynamicLevel): number {
  switch (d) {
    case 'pp': return 0;
    case 'p': return 1;
    case 'mp': return 2;
    case 'mf': return 3;
    case 'f': return 4;
    case 'ff': return 5;
  }
}

export function decodeDynamicLevel(code: number): DynamicLevel {
  return DYNAMIC_ORDER[code >= 0 && code < 6 ? code : 3];
}

/** Pure O(1) velocity scaler for Chords / SATB / Arp — strictly faithful to user's pp-ff buttons! */
export function scaleVelocityByDynamic(baseVel: number, dynCode: number): number {
  const safeCode = dynCode >= 0 && dynCode < 6 ? dynCode : 3;
  const out = Math.round(baseVel * DYNAMIC_VEL_SCALE[safeCode]);
  return out < 18 ? 18 : out > 127 ? 127 : out;
}

export const MELODY_MOTION_ORDER: readonly MelodyMotion[] = Object.freeze([
  'ARCH',
  'CONTRARY',
  'OBLIQUE',
  'WEAVE',
  'GLYPH',
]);

export const MELODY_ARC_ORDER: readonly MelodyArcBars[] = Object.freeze([1, 4, 8, 16]);

export function encodeMelodyMotion(m: MelodyMotion): number {
  switch (m) {
    case 'ARCH': return 0;
    case 'CONTRARY': return 1;
    case 'OBLIQUE': return 2;
    case 'WEAVE': return 3;
    case 'GLYPH': return 4;
  }
}

export function decodeMelodyMotion(code: number): MelodyMotion {
  return MELODY_MOTION_ORDER[code >= 0 && code < 5 ? code : 0];
}

export function encodeMelodyArc(arcBars: MelodyArcBars): number {
  return arcBars === 1 ? 3 : arcBars === 16 ? 2 : arcBars === 8 ? 1 : 0;
}

export function decodeMelodyArc(code: number): MelodyArcBars {
  return code === 3 ? 1 : code === 2 ? 16 : code === 1 ? 8 : 4;
}

/** Pack (tonicPc, isMajor, isNaturalMinor) into a single zero-alloc Uint8 keyInfoCode */
export function packKeyInfoCode(
  tonicPc: number,
  isMajor: boolean,
  isNaturalMinor: boolean
): number {
  return (((tonicPc % 12) + 12) % 12) | (isMajor ? 0x10 : 0) | (isNaturalMinor ? 0x20 : 0);
}

/**
 * Asymmetric concert-pianist phrasing swell envelope (0.0 -> 1.0) over 4, 8, or 16 bars.
 * For 1B (manual per-bar pp-ff mode), returns neutral 0.55 so user's pp-ff buttons draw 100% of the macro arc!
 */
export function computeMelodySwellNorm(
  barIdx: number,
  subdivInBar: number,
  arcBars: MelodyArcBars
): number {
  if (arcBars === 1) return 0.55;
  const totalSubs = arcBars * 16;
  const pos = ((barIdx % arcBars) * 16 + (subdivInBar & 15)) / totalSubs; // 0..0.999
  const peak = 0.72;
  if (pos <= peak) {
    // Smooth concave crescendo from entrance to climax
    const t = pos / peak;
    return 0.5 - 0.5 * Math.cos(t * Math.PI);
  }
  // Graceful cadential diminuendo taper from climax into breath
  const t = (pos - peak) / (1 - peak);
  return 0.5 + 0.5 * Math.cos(t * Math.PI);
}

/** Pure numeric melody articulation/ornament role enum (zero strings on audio thread!) */
export const enum MelodyRoleCode {
  NONE = 0,          // Silence or sustain tail
  CHORD_TONE = 1,    // Core singing chord tone
  PASSING = 2,       // Diatonic passing tone
  NEIGHBOR = 3,      // Upper/lower diatonic neighbor
  SUSPENSION = 4,    // 4-3 / 9-8 / 7-6 held suspension from prior harmony
  ANTICIPATION = 5,  // Delicate upbeat anticipation of next harmony
  BREATH = 6,        // Intentional musical phrase breath/rest
  FLOURISH = 7,      // 16th-note classical flourish (turn / trill-tail / tirata run / pickup)
}

/** Pre-allocated output struct for real-time audio-thread ticks (ZERO heap allocations!) */
export interface MelodyStepOut {
  midi: number;          // -1 = no trigger / breath, 0..127 = MIDI note
  durSixteenths: number; // Note duration in 16th-note units (0.5..12)
  velocity: number;      // 1..127
  roleCode: MelodyRoleCode;
  swellNorm: number;     // 0.0..1.0 phrase swell envelope at this step (for UI sheen!)
}

export function createMelodyStepOut(): MelodyStepOut {
  return {
    midi: -1,
    durSixteenths: 2,
    velocity: 92,
    roleCode: MelodyRoleCode.NONE,
    swellNorm: 0.5,
  };
}

/** 12-bit diatonic scale pitch-class bitmask for instant O(1) in-key passing/neighbor/flourish steps */
export function buildKeyScaleMask(
  tonicPc: number,
  isMajor: boolean,
  isNaturalMinor: boolean
): number {
  const t = ((tonicPc % 12) + 12) % 12;
  const baseMask = isMajor
    ? 0b101010110101 // Major: 0,2,4,5,7,9,11
    : isNaturalMinor
      ? 0b010110101101 // Natural minor: 0,2,3,5,7,8,10
      : 0b100110101101; // Harmonic minor: 0,2,3,5,7,8,11
  return ((baseMask << t) | (baseMask >>> (12 - t))) & 0xfff;
}

/**
 * Directional classical Melodic Minor scale masks:
 * Avoids awkward 3-semitone augmented-2nd gaps (b6 <-> #7) in lyrical runs & turns
 * by raising #6 & #7 when ascending and using natural b7 & b6 when descending!
 */
function rotateMask12(baseMask: number, tonicPc: number): number {
  const t = ((tonicPc % 12) + 12) % 12;
  return ((baseMask << t) | (baseMask >>> (12 - t))) & 0xfff;
}

function getDirectionalScaleMask(
  fallbackMask: number,
  keyInfoCode: number,
  ascending: boolean,
  dissonanceEff: number,
  chordPcMask = 0
): number {
  if (keyInfoCode < 0) return fallbackMask;
  const tonicPc = keyInfoCode & 0x0f;
  const isMajor = (keyInfoCode & 0x10) !== 0;
  const isNaturalMinor = (keyInfoCode & 0x20) !== 0;
  if (isMajor || isNaturalMinor || dissonanceEff >= 0.72) {
    return fallbackMask;
  }
  // Smooth heptatonic minor selection (all steps <= 2st -> ZERO augmented-2nd jumps AND ZERO cross-relations!):
  //  - Over chords containing b6 or b7 without #7 (iv, ii°, ii°7, VI, i7, III): use Natural Minor (b6, b7)
  //  - Over chords containing #7 without b6 (V, V7): use Melodic Minor Ascending (#6, #7)
  const b6Bit = 1 << ((tonicPc + 8) % 12);
  const b7Bit = 1 << ((tonicPc + 10) % 12);
  const ltBit = 1 << ((tonicPc + 11) % 12);
  if ((chordPcMask & (b6Bit | b7Bit)) !== 0 && (chordPcMask & ltBit) === 0) {
    return rotateMask12(0b010110101101, tonicPc);
  }
  if ((chordPcMask & ltBit) !== 0 && (chordPcMask & b6Bit) === 0) {
    return rotateMask12(0b101010101101, tonicPc);
  }
  return ascending
    ? rotateMask12(0b101010101101, tonicPc)
    : rotateMask12(0b010110101101, tonicPc);
}

/** O(1) diatonic step up (+N) or down (-N) within scaleMask */
function stepDiatonic(
  midi: number,
  steps: number,
  scaleMask: number,
  minMidi: number,
  maxMidi: number
): number {
  if (steps === 0) return midi;
  const dir = steps > 0 ? 1 : -1;
  let remaining = steps > 0 ? steps : -steps;
  let cur = midi;
  for (let guard = 0; guard < 18 && remaining > 0; guard++) {
    const next = cur + dir;
    if (next < minMidi || next > maxMidi) break;
    cur = next;
    const pc = ((cur % 12) + 12) % 12;
    if ((scaleMask & (1 << pc)) !== 0) {
      remaining--;
    }
  }
  return cur;
}

function voicingHasPc(voicing: ArrayLike<number>, count: number, pc: number): boolean {
  const target = ((pc % 12) + 12) % 12;
  for (let i = 0; i < count; i++) {
    if (voicing[i] % 12 === target) return true;
  }
  return false;
}

function pickSpecificPcNear(
  pc: number,
  targetMidi: number,
  minMidi: number,
  maxMidi: number
): number {
  const safePc = ((pc % 12) + 12) % 12;
  const baseOct = Math.floor(targetMidi / 12) * 12;
  let best = Math.max(minMidi, Math.min(maxMidi, Math.round(targetMidi)));
  let bestDist = 999;
  for (let oct = -2; oct <= 2; oct++) {
    const cand = baseOct + oct * 12 + safePc;
    if (cand < minMidi || cand > maxMidi) continue;
    const d = Math.abs(cand - targetMidi);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

/** O(1) nearest chord tone from voicingView inside singing lead range */
function pickChordToneNear(
  voicing: ArrayLike<number>,
  count: number,
  targetMidi: number,
  minMidi: number,
  maxMidi: number
): number {
  if (count <= 0) return Math.max(minMidi, Math.min(maxMidi, Math.round(targetMidi)));
  let best = Math.max(minMidi, Math.min(maxMidi, voicing[count - 1]));
  let bestDist = 999;
  for (let i = 0; i < count; i++) {
    const pc = voicing[i] % 12;
    const baseOct = Math.floor(targetMidi / 12) * 12;
    for (let oct = -1; oct <= 1; oct++) {
      const cand = baseOct + oct * 12 + pc;
      if (cand < minMidi || cand > maxMidi) continue;
      const d = cand >= targetMidi ? cand - targetMidi : targetMidi - cand;
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
  }
  return best;
}

/** Check if outer voices (Bass vs Melody) form parallel 8ves/unisons or parallel 5ths */
function hasMelodyBassParallel(
  prevBass: number,
  prevMel: number,
  curBass: number,
  curMel: number
): boolean {
  if (prevBass === curBass || prevMel === curMel) return false;
  const prevInt = (((prevMel - prevBass) % 12) + 12) % 12;
  const curInt = (((curMel - curBass) % 12) + 12) % 12;
  return (prevInt === 0 && curInt === 0) || (prevInt === 7 && curInt === 7);
}

/** Pick nearest chord tone that avoids parallel 8ves/5ths with the Bass across bar boundaries */
function pickChordToneAvoidingBassParallel(
  voicing: ArrayLike<number>,
  count: number,
  targetMidi: number,
  minMidi: number,
  maxMidi: number,
  prevBass: number,
  prevMel: number,
  curBass: number
): number {
  const first = pickChordToneNear(voicing, count, targetMidi, minMidi, maxMidi);
  if (!hasMelodyBassParallel(prevBass, prevMel, curBass, first)) return first;
  let best = first;
  let bestDist = 999;
  for (let i = 0; i < count; i++) {
    const pc = voicing[i] % 12;
    const baseOct = Math.floor(targetMidi / 12) * 12;
    for (let oct = -1; oct <= 1; oct++) {
      const cand = baseOct + oct * 12 + pc;
      if (cand < minMidi || cand > maxMidi) continue;
      if (hasMelodyBassParallel(prevBass, prevMel, curBass, cand)) continue;
      const d = Math.abs(cand - targetMidi);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
  }
  return best;
}

/**
 * Pure O(1) verified suspension check: returns suspended MIDI pitch if AND ONLY IF
 * prevSop is a true non-chord tone over curVoicing that resolves down by 1 diatonic step
 * onto a verified chord tone of curVoicing (eliminates all ghost/unresolved suspensions!).
 */
function checkVerifiedDownbeatSuspension(
  prevSop: number,
  curVoicing: ArrayLike<number>,
  curCount: number,
  descMask: number,
  minMidi: number,
  maxMidi: number
): { susMidi: number; resMidi: number } | null {
  const candSus = Math.max(minMidi, Math.min(maxMidi, prevSop));
  if (voicingHasPc(curVoicing, curCount, candSus % 12)) return null;
  // Never suspend a pitch that grinds 1 semitone (m2) or 13 semitones (b9) against an active chord voice!
  for (let i = 0; i < curCount; i++) {
    const diff = Math.abs(candSus - curVoicing[i]);
    if (diff === 1 || diff === 13) return null;
  }
  const resolved = stepDiatonic(candSus, -1, descMask, minMidi, maxMidi);
  if (resolved >= candSus) return null;
  if (!voicingHasPc(curVoicing, curCount, resolved % 12)) return null;
  return { susMidi: candSus, resMidi: resolved };
}

/**
 * 16-Slot Structural Rhythm & Flourish Archetype Bank (ZERO runtime allocation!).
 *
 * Slot Kind Codes:
 *   0  = hold / sustain tail
 *   1  = primary singing anchor (eligible for 4-3 / 9-8 / 7-6 suspension on downbeat!)
 *   2  = secondary singing chord tone (contrasting chord member)
 *   3  = diatonic passing / neighbor tone
 *   4  = upbeat anticipation of next bar's melody target
 *   5  = intentional musical breath rest
 *   10 = 16th-note GRUPPETTO TURN (subdivs 8,9,10,11 -> +1, 0, -1, 0)
 *   11 = 16th-note BAROQUE TRILL-TAIL / MORDENT (subdivs 8..13 -> 0, +1, 0, +1, -1, 0)
 *   12 = 16th-note DIATONIC SCALAR TIRATA RUN (4-6 consecutive 16ths sweeping toward target!)
 *   13 = 16th-note NIMBLE PICKUP (subdivs 14-15 stepping into next bar's downbeat!)
 */
interface PhraseCell {
  readonly slots: Uint8Array;      // 16 kind codes
  readonly durs: Uint8Array;       // 16 base durations in 16ths
  readonly velMul: Float32Array;   // 16 metric & micro-contour weights
}

function makeCell(slots: number[], durs: number[], velMul: number[]): PhraseCell {
  return {
    slots: new Uint8Array(slots),
    durs: new Uint8Array(durs),
    velMul: new Float32Array(velMul),
  };
}

// 10 distinct musical bar archetypes so NO two consecutive bars repeat the same cookie-cutter rhythm!
const PHRASE_CELLS: readonly PhraseCell[] = [
  // 0: STATEMENT_CANTABILE — singing dotted-quarter + eighth + two quarters (memorable theme)
  makeCell(
    [1, 0, 0, 0, 0, 0, 3, 0, 2, 0, 0, 0, 3, 0, 2, 0],
    [6, 0, 0, 0, 0, 0, 2, 0, 4, 0, 0, 0, 2, 0, 2, 0],
    [1.04, 1, 1, 1, 1, 1, 0.84, 1, 0.98, 1, 1, 1, 0.86, 1, 0.90, 1]
  ),
  // 1: ANSWER_PICKUP16 — lyrical answer + nimble 16th-note pickup (14-15 -> downbeat!)
  makeCell(
    [1, 0, 0, 0, 2, 0, 3, 0, 2, 0, 0, 0, 5, 0, 13, 13],
    [4, 0, 0, 0, 2, 0, 2, 0, 4, 0, 0, 0, 0, 0, 1, 1],
    [1.02, 1, 1, 1, 0.92, 1, 0.86, 1, 0.96, 1, 1, 1, 0, 1, 0.78, 0.90]
  ),
  // 2: CLIMAX_TURN16 — singing half-bar + sparkling 4-note 16th-note Gruppetto Turn (8-11) + anticipation!
  makeCell(
    [1, 0, 0, 0, 2, 0, 0, 0, 10, 10, 10, 10, 2, 0, 4, 0],
    [4, 0, 0, 0, 4, 0, 0, 0, 1, 1, 1, 1, 2, 0, 2, 0],
    [1.06, 1, 1, 1, 0.96, 1, 1, 1, 0.98, 0.84, 0.80, 0.92, 1.02, 1, 0.80, 1]
  ),
  // 3: CLIMAX_TIRATA16 — bel canto sustain + sweeping 5-note 16th-note scalar run (10-14) + pickup!
  makeCell(
    [1, 0, 0, 0, 0, 0, 2, 0, 2, 0, 12, 12, 12, 12, 12, 4],
    [6, 0, 0, 0, 0, 0, 2, 0, 2, 0, 1, 1, 1, 1, 1, 1],
    [1.06, 1, 1, 1, 1, 1, 0.92, 1, 0.96, 1, 0.78, 0.84, 0.90, 0.98, 1.06, 0.86]
  ),
  // 4: CLIMAX_TRILL16 — Baroque cadential trill-tail (8-13) + crisp dominant pickup!
  makeCell(
    [1, 0, 0, 0, 2, 0, 3, 0, 11, 11, 11, 11, 11, 11, 4, 0],
    [4, 0, 0, 0, 2, 0, 2, 0, 1, 1, 1, 1, 1, 1, 2, 0],
    [1.08, 1, 1, 1, 0.94, 1, 0.86, 1, 0.98, 0.82, 0.90, 0.80, 0.84, 0.98, 0.84, 1]
  ),
  // 5: CADENCE_RELEASE — tender resolution onto sustained half + sigh + genuine phrase breath!
  makeCell(
    [1, 0, 0, 0, 0, 0, 0, 0, 2, 0, 5, 0, 5, 0, 5, 0],
    [8, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0],
    [0.98, 1, 1, 1, 1, 1, 1, 1, 0.82, 1, 0, 1, 0, 1, 0, 1]
  ),
  // 6: BRIDGE_SYNCOPATED — poetic offbeat yearning (great for Bars 5, 9, 10!)
  makeCell(
    [5, 0, 1, 0, 0, 0, 2, 0, 3, 0, 2, 0, 0, 0, 13, 13],
    [0, 0, 4, 0, 0, 0, 2, 0, 2, 0, 4, 0, 0, 0, 1, 1],
    [0, 1, 1.04, 1, 1, 1, 0.92, 1, 0.86, 1, 0.98, 1, 1, 1, 0.78, 0.88]
  ),
  // 7: VIRTUOSO_CASCADE16 — soaring apex + dazzling 6-note 16th-note flourish cascade (6-11)!
  makeCell(
    [1, 0, 0, 0, 2, 0, 12, 12, 12, 12, 12, 12, 2, 0, 13, 13],
    [4, 0, 0, 0, 2, 0, 1, 1, 1, 1, 1, 1, 2, 0, 1, 1],
    [1.12, 1, 1, 1, 0.96, 1, 0.80, 0.86, 0.94, 1.02, 1.08, 1.00, 1.04, 1, 0.84, 0.94]
  ),
  // 8: MINIMAL_AIR — Debussy / Satie floating breath with delicate 16th ripple on beat 3!
  makeCell(
    [5, 0, 0, 0, 1, 0, 0, 0, 0, 0, 10, 10, 10, 10, 0, 0],
    [0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 1, 1, 1, 3, 0, 0],
    [0, 1, 1, 1, 0.94, 1, 1, 1, 1, 1, 0.82, 0.76, 0.80, 0.88, 1, 1]
  ),
  // 9: BAROQUE_MOTOR16 — Bach / Glass articulated 8ths bursting into 16th turn-run on beat 4!
  makeCell(
    [1, 0, 3, 0, 2, 0, 3, 0, 1, 0, 2, 0, 12, 12, 12, 12],
    [2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 1, 1, 1, 1],
    [1.04, 1, 0.86, 1, 0.96, 1, 0.84, 1, 1.02, 1, 0.90, 1, 0.82, 0.88, 0.94, 1.02]
  ),
];

/**
 * 8 Classical Head-Motif Contour Fingerprints (semitone offsets across Beats 1-4).
 * Creates audible thematic unity (A -> A' -> B -> A'') across Bars 1/5/9 & sequenced Answers (Bars 2/6)!
 */
const MOTIF_HEADS: readonly Int8Array[] = [
  new Int8Array([0, 3, 2, -1]),  // Arching cantabile sigh
  new Int8Array([0, -2, 3, 2]),  // Yearning dip -> lift
  new Int8Array([0, 4, 2, 0]),   // Triadic rise & return
  new Int8Array([0, 2, 4, 2]),   // Stepwise climbing crest
  new Int8Array([0, -3, -2, 0]), // Warm alto descent & recovery
  new Int8Array([0, 2, -1, 3]),  // Galant turn-figure head
  new Int8Array([0, 5, 3, 2]),   // Expressive leap + gap-fill descent
  new Int8Array([0, -2, 0, 2]),  // Meditative pendulum lift
];

/**
 * 16 Composer-Specific Melodic Personalities (each maps 4 structural phrase roles
 * [open, develop, climaxFlourish, cadence] + swell depth, suspension & anticipation love, legato, lift).
 */
interface ComposerMelodyStyle {
  readonly openCell: number;     // Bar 1 / Statement archetype
  readonly devCell: number;      // Bar 2 / Continuation archetype
  readonly bridgeCell: number;   // Bars 9-10 / Contrast archetype
  readonly flourishCell: number; // Pre-cadence / Climax 16th-note flourish archetype
  readonly grandCell: number;    // Peak climax bar (Bar 7 / Bar 15) archetype
  readonly cadCell: number;      // Cadence arrival + breath archetype
  readonly arcDepth: number;     // Expressive velocity swell amplitude (0.14..0.28)
  readonly susChance: number;    // 0..1 suspension tendency (4-3 / 9-8 / 7-6)
  readonly anticChance: number;  // 0..1 upbeat anticipation tendency
  readonly legato: number;       // Duration articulation factor (0.76..1.18)
  readonly liftSemis: number;    // Melodic ceiling above soprano
}

const COMPOSER_MELODY_STYLES: readonly ComposerMelodyStyle[] = [
  // 0: CONTOUR — classic balanced lyricism with turns & scalar sweeps
  { openCell: 0, devCell: 1, bridgeCell: 6, flourishCell: 2, grandCell: 3, cadCell: 5, arcDepth: 0.22, susChance: 0.78, anticChance: 0.75, legato: 0.96, liftSemis: 5 },
  // 1: BACH — baroque counterpoint, cadential trill-tails & 4-3 suspensions
  { openCell: 9, devCell: 1, bridgeCell: 9, flourishCell: 4, grandCell: 4, cadCell: 5, arcDepth: 0.15, susChance: 0.96, anticChance: 0.60, legato: 0.92, liftSemis: 4 },
  // 2: MOZART — galant crisp turns (gruppetti), poised dynamics & clean rests
  { openCell: 0, devCell: 1, bridgeCell: 2, flourishCell: 2, grandCell: 4, cadCell: 5, arcDepth: 0.16, susChance: 0.58, anticChance: 0.85, legato: 0.80, liftSemis: 5 },
  // 3: BEETHOVEN — dramatic pickups, fiery trills & bold accents
  { openCell: 1, devCell: 6, bridgeCell: 1, flourishCell: 4, grandCell: 7, cadCell: 5, arcDepth: 0.26, susChance: 0.70, anticChance: 0.78, legato: 0.86, liftSemis: 7 },
  // 4: CHOPIN — singing bel canto nocturne + sweeping 16th-note tiratas!
  { openCell: 0, devCell: 6, bridgeCell: 0, flourishCell: 3, grandCell: 7, cadCell: 5, arcDepth: 0.28, susChance: 0.88, anticChance: 0.88, legato: 1.12, liftSemis: 7 },
  // 5: SCHUBERT — vocal lied phrasing with tender turns & pickups
  { openCell: 0, devCell: 1, bridgeCell: 6, flourishCell: 2, grandCell: 3, cadCell: 5, arcDepth: 0.23, susChance: 0.74, anticChance: 0.78, legato: 1.02, liftSemis: 5 },
  // 6: SCHUMANN — syncopated poetic yearning & offbeat flourishes
  { openCell: 6, devCell: 1, bridgeCell: 6, flourishCell: 2, grandCell: 3, cadCell: 5, arcDepth: 0.24, susChance: 0.84, anticChance: 0.72, legato: 0.96, liftSemis: 5 },
  // 7: BRAHMS — rich suspensions & warm romantic arcs
  { openCell: 0, devCell: 6, bridgeCell: 1, flourishCell: 3, grandCell: 3, cadCell: 5, arcDepth: 0.25, susChance: 0.94, anticChance: 0.68, legato: 1.06, liftSemis: 5 },
  // 8: LISZT — dazzling virtuoso 16th cascades & wide upper reaches!
  { openCell: 1, devCell: 3, bridgeCell: 2, flourishCell: 7, grandCell: 7, cadCell: 5, arcDepth: 0.28, susChance: 0.72, anticChance: 0.82, legato: 0.98, liftSemis: 9 },
  // 9: WAGNER — endless yearning suspensions & giant symphonic swells
  { openCell: 0, devCell: 6, bridgeCell: 8, flourishCell: 3, grandCell: 3, cadCell: 5, arcDepth: 0.28, susChance: 1.00, anticChance: 0.85, legato: 1.18, liftSemis: 6 },
  // 10: BERLIOZ — theatrical pickups, sudden breaths & bold cascades
  { openCell: 1, devCell: 6, bridgeCell: 1, flourishCell: 7, grandCell: 7, cadCell: 5, arcDepth: 0.26, susChance: 0.62, anticChance: 0.78, legato: 0.88, liftSemis: 7 },
  // 11: DEBUSSY — floating airy arabesques & delicate 16th ripples
  { openCell: 8, devCell: 0, bridgeCell: 8, flourishCell: 3, grandCell: 3, cadCell: 5, arcDepth: 0.22, susChance: 0.76, anticChance: 0.50, legato: 1.10, liftSemis: 7 },
  // 12: RAVEL — crystalline water-sparkle turns & precise runs
  { openCell: 8, devCell: 1, bridgeCell: 2, flourishCell: 2, grandCell: 7, cadCell: 5, arcDepth: 0.20, susChance: 0.80, anticChance: 0.68, legato: 0.96, liftSemis: 7 },
  // 13: SATIE — serene meditative air with sparse graceful turns
  { openCell: 8, devCell: 8, bridgeCell: 5, flourishCell: 8, grandCell: 2, cadCell: 5, arcDepth: 0.14, susChance: 0.52, anticChance: 0.35, legato: 1.04, liftSemis: 4 },
  // 14: RACH — passionate soaring Russian cantabile + sweeping cascades!
  { openCell: 0, devCell: 6, bridgeCell: 1, flourishCell: 3, grandCell: 7, cadCell: 5, arcDepth: 0.28, susChance: 0.92, anticChance: 0.86, legato: 1.15, liftSemis: 7 },
  // 15: GLASS — hypnotic motoric 8th/16th cells with clean rhythmic lift
  { openCell: 9, devCell: 9, bridgeCell: 1, flourishCell: 9, grandCell: 7, cadCell: 5, arcDepth: 0.16, susChance: 0.25, anticChance: 0.40, legato: 0.84, liftSemis: 5 },
];

// 4-bar classical phrase arch pitch lift in semitones
const ARCH_BAR_CURVE = new Int8Array([0, 3, 7, 2]);
const ARCH_SUBDIV_CURVE = new Int8Array([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 3, 3, 2, 1, 0, 0]);
// Gruppetto turn diatonic offsets (upper, main, lower, main)
const TURN_OFFSETS = new Int8Array([1, 0, -1, 0]);
// Baroque trill-tail diatonic offsets (main, upper, main, upper, lower, main)
const TRILL_OFFSETS = new Int8Array([0, 1, 0, 1, -1, 0]);

/** O(1) structural phrase cell picker: 100% deterministic between Piano Roll & real-time scheduler! */
function pickPhraseCellIndex(
  barIdx: number,
  arcBars: MelodyArcBars,
  style: ComposerMelodyStyle
): number {
  const posInArc = barIdx % arcBars;
  const barIn4 = barIdx & 3;
  const quadIdx = (barIdx >> 2) & 3; // 0 = bars 1-4, 1 = 5-8, 2 = 9-12, 3 = 13-16

  // Final bar of the active swell cycle -> tender cadential arrival + breath!
  if (posInArc === arcBars - 1) {
    return style.cadCell;
  }
  // Peak pre-cadence bar right before the swell resolves (Bar 3 of 4B, Bar 7 of 8B, Bars 14-15 of 16B)
  if (posInArc === arcBars - 2 || (arcBars === 16 && posInArc === 13)) {
    return quadIdx >= 1 ? style.grandCell : style.flourishCell;
  }
  // Mid-phrase sub-cadence or mini-climax inside longer 8B / 16B arcs so it breathes organically!
  if (barIn4 === 3) {
    return arcBars >= 8 ? style.devCell : style.cadCell;
  }
  if (barIn4 === 2) {
    // Every 3rd bar of a 4-bar sub-phrase blooms with a 16th-note flourish!
    return style.flourishCell;
  }
  if (barIn4 === 1) {
    // Bar 2 / 6 / 10 / 14: contrasting answer / pickup / syncopation
    return quadIdx === 2 ? style.bridgeCell : style.devCell;
  }
  // Bar 1 / 5 / 9 / 13: Statement (Bar 5 echoes Bar 1's opening head motif for true A -> A' Period unity!)
  if (quadIdx === 2) return style.bridgeCell;
  if (quadIdx === 1) return style.openCell;
  if (quadIdx === 3) return style.flourishCell;
  return style.openCell;
}

/** O(1) distance in 16ths from sub to the next note onset or breath rest in cell.slots (prevents note smear!) */
function computeMaxCleanDur16(slots: Uint8Array, sub: number): number {
  for (let s = sub + 1; s < 16; s++) {
    if (slots[s] !== 0) {
      return s - sub;
    }
  }
  return 16 - sub;
}

/**
 * Zero-Allocation O(1) Real-Time Composer Melody Evaluator (Ch 7).
 *
 * Features:
 *  - True 4B / 8B / 16B selectable phrasing swell curves & climax placement
 *  - 10 structural phrase rhythm archetypes + 8 classical head-motif contours (A -> A' -> B -> A'')
 *  - Melodic Minor directional scales (eliminates accidental augmented-2nd jumps in minor runs!)
 *  - Authentic 16th-note classical flourishes (Gruppetto turns, Baroque cadential trill-tails,
 *    diatonic scalar Tirata sweeps, nimble 16th pickups into downbeats)
 *  - Verified 4-3 / 9-8 / 7-6 Suspensions with Seufzer "sigh" decay (0 ghost suspensions!)
 *  - Real HC (^2/^5) vs PAC (^1) cadential targets, gap-fill leap recovery, and melody-vs-bass parallel guard
 *  - Onset-safe duration clipping (0 overlapping monophonic synth collisions!)
 */
export function evaluateMelodySubdivZeroAlloc(
  barIdx: number,
  subdivInBar: number,
  curVoicing: ArrayLike<number>,
  curCount: number,
  prevVoicing: ArrayLike<number> | null,
  prevCount: number,
  nextVoicing: ArrayLike<number> | null,
  nextCount: number,
  composerCode: number,
  motionCode: number,     // 0=ARCH, 1=CONTRARY, 2=OBLIQUE, 3=WEAVE, 4=GLYPH
  arcBars: MelodyArcBars, // 1 | 4 | 8 | 16
  glyphId: number,
  scaleMask: number,
  barDurRatio: number,    // 0.0625..1.0
  dissonanceEff: number,  // 0..1
  dynCode: number,        // 0..5 (pp..ff baseline ceiling)
  out: MelodyStepOut,
  keyInfoCode = -1        // Optional packed tonicPc | isMajor<<4 | isNaturalMinor<<5
): MelodyStepOut {
  const sub = subdivInBar & 15;
  const swellNorm = computeMelodySwellNorm(barIdx, sub, arcBars);

  out.midi = -1;
  out.durSixteenths = 0;
  out.velocity = 0;
  out.roleCode = MelodyRoleCode.NONE;
  out.swellNorm = swellNorm;

  if (curCount <= 0) return out;

  // For 1B (Per-Bar Manual pp-ff), still evolve rhythms cleanly across 4-bar phrases!
  const rhythmArc: MelodyArcBars = arcBars === 1 ? 4 : arcBars;
  const safeComp = composerCode >= 0 && composerCode < 16 ? composerCode : 0;
  const style = COMPOSER_MELODY_STYLES[safeComp];
  const cellIdx = pickPhraseCellIndex(barIdx, rhythmArc, style);
  const cell = PHRASE_CELLS[cellIdx];
  const slotKind = cell.slots[sub];

  if (slotKind === 0) return out;
  if (slotKind === 5) {
    out.roleCode = MelodyRoleCode.BREATH;
    return out;
  }

  // Directional chord-aware Melodic Minor masks (smooth ascending #6/#7, smooth descending b7/b6, 0 cross-relations!)
  let chordPcMask = 0;
  for (let i = 0; i < curCount; i++) {
    chordPcMask |= 1 << (((curVoicing[i] % 12) + 12) % 12);
  }
  const ascMask = getDirectionalScaleMask(scaleMask, keyInfoCode, true, dissonanceEff, chordPcMask);
  const descMask = getDirectionalScaleMask(scaleMask, keyInfoCode, false, dissonanceEff, chordPcMask);
  const tonicPc = keyInfoCode >= 0 ? keyInfoCode & 0x0f : -1;

  // Extract Soprano & Alto reference registers from current / neighbor chords
  const bass = curVoicing[0];
  const alto = curCount >= 3 ? curVoicing[2] : curVoicing[curCount - 1] - 4;
  const sop = curVoicing[curCount - 1];
  const prevSop = prevVoicing && prevCount > 0 ? prevVoicing[prevCount - 1] : sop;
  const prevBass = prevVoicing && prevCount > 0 ? prevVoicing[0] : bass;
  const nextSop = nextVoicing && nextCount > 0 ? nextVoicing[nextCount - 1] : sop;

  const isWeave = motionCode === 3;
  const minMidi = isWeave ? Math.max(55, alto - 2) : Math.max(60, alto + 1);
  const maxMidi = isWeave ? Math.min(86, sop + 5) : Math.min(91, sop + style.liftSemis + 5);

  // Motivic Head Contour (gives Bars 1 & 5 recognizable thematic unity and Bars 2 & 6 sequenced answers!)
  const motif = MOTIF_HEADS[(safeComp * 3 + (glyphId & 15)) & 7];
  const barIn8 = barIdx & 7;
  const beatQ = sub >> 2; // 0..3
  const motifBias =
    barIn8 === 0 || barIn8 === 4
      ? motif[beatQ]
      : barIn8 === 1 || barIn8 === 5
        ? motif[beatQ] + (barIn8 === 1 ? 2 : -1)
        : 0;

  // Compute melodic target pitch from active MelodyMotion + phrasing swell lift + motivic head
  const swellPitchLift = Math.round((swellNorm - 0.35) * 6);
  let targetMidi = sop + 2 + swellPitchLift + motifBias;
  if (motionCode === 0) {
    // ARCH: follows the exact 4B / 8B / 16B phrasing arch + motivic head!
    targetMidi =
      sop +
      ARCH_BAR_CURVE[barIdx & 3] * 0.5 +
      ARCH_SUBDIV_CURVE[sub] * 0.5 +
      swellPitchLift +
      motifBias * 0.75 -
      1;
  } else if (motionCode === 1) {
    // CONTRARY: moves strictly opposite the bass trajectory
    const bassMove = bass - prevBass;
    const contraShift = bassMove > 0 ? -4 : bassMove < 0 ? 5 : ((barIdx & 1) === 0 ? 3 : -2);
    targetMidi = sop + contraShift + (sub >= 8 ? -2 : 2) + motifBias * 0.4;
  } else if (motionCode === 2) {
    // OBLIQUE: expressive pedal melody with delicate turns & swells
    const anchor = Math.max(minMidi, Math.min(maxMidi, prevSop + 3));
    targetMidi = anchor + (sub === 4 || sub === 12 ? 2 : 0);
  } else if (motionCode === 3) {
    // WEAVE: contrapuntal Alto <-> Soprano singing duet
    const weaveUp = ((barIdx + (sub >> 2)) & 1) === 0;
    targetMidi = weaveUp ? sop + 2 : alto + 1;
  } else {
    // GLYPH: tracks the 16-point hardware contour glyph curve
    const gVal = sampleContour(glyphId, (barIdx * 4 + (sub >> 2)) & 15);
    targetMidi = minMidi + gVal * (maxMidi - minMidi);
  }

  // Cadential awareness (HC open landing ^2/^5 vs PAC home arrival ^1!)
  const posInArc = barIdx % rhythmArc;
  const isFinalCadenceBar = posInArc === rhythmArc - 1 || barIdx === 7 || barIdx === 15;
  const isHalfCadenceBar = (barIdx === 3 || barIdx === 11) && !isFinalCadenceBar;
  const domPc = tonicPc >= 0 ? (tonicPc + 7) % 12 : -1;
  const ltPc = tonicPc >= 0 ? (tonicPc + 11) % 12 : -1;
  const supPc = tonicPc >= 0 ? (tonicPc + 2) % 12 : -1;
  const isTonicHarmony =
    tonicPc >= 0 && voicingHasPc(curVoicing, curCount, tonicPc) && !voicingHasPc(curVoicing, curCount, ltPc);
  const isDomHarmony =
    tonicPc >= 0 &&
    voicingHasPc(curVoicing, curCount, domPc) &&
    (voicingHasPc(curVoicing, curCount, ltPc) || voicingHasPc(curVoicing, curCount, supPc)) &&
    !voicingHasPc(curVoicing, curCount, tonicPc);

  // Beat 1 anchor pitch (used for both downbeat parallel guard and inner-bar gap-fill recovery!)
  const prevMelApprox = prevVoicing && prevCount > 0
    ? pickChordToneNear(prevVoicing, prevCount, prevSop + 2, minMidi, maxMidi)
    : prevSop;

  let chosenMidi: number;
  if (sub === 0 && isFinalCadenceBar && isTonicHarmony && tonicPc >= 0) {
    // Perfect Authentic Cadence (PAC): resolve squarely onto singing Tonic ^1 (span >= 12st so ^1 always exists!)
    const pacMax = Math.max(maxMidi, minMidi + 12);
    const pacNote = pickSpecificPcNear(tonicPc, targetMidi, minMidi, pacMax);
    const sameDirParallel =
      prevVoicing &&
      prevCount > 0 &&
      (bass - prevBass) * (pacNote - prevMelApprox) > 0 &&
      hasMelodyBassParallel(prevBass, prevMelApprox, bass, pacNote);
    if (sameDirParallel) {
      const altOct = bass > prevBass ? pacNote - 12 : pacNote + 12;
      const altMin = Math.max(55, bass + 12);
      const altMax = Math.max(pacMax, 86);
      chosenMidi =
        altOct >= altMin && altOct <= altMax && !hasMelodyBassParallel(prevBass, prevMelApprox, bass, altOct)
          ? altOct
          : pickChordToneAvoidingBassParallel(curVoicing, curCount, targetMidi, minMidi, pacMax, prevBass, prevMelApprox, bass);
    } else {
      chosenMidi = pacNote;
    }
  } else if (sub === 0 && isHalfCadenceBar && isDomHarmony && tonicPc >= 0) {
    // Half Cadence (HC): land open on ^2 or ^5 for classical questioning repose!
    const candSup = voicingHasPc(curVoicing, curCount, supPc)
      ? pickSpecificPcNear(supPc, targetMidi, minMidi, maxMidi)
      : -1;
    const candDom = pickSpecificPcNear(domPc, targetMidi, minMidi, maxMidi);
    chosenMidi =
      candSup >= 0 && Math.abs(candSup - targetMidi) <= Math.abs(candDom - targetMidi) + 2
        ? candSup
        : candDom;
    if (prevVoicing && prevCount > 0 && hasMelodyBassParallel(prevBass, prevMelApprox, bass, chosenMidi)) {
      chosenMidi = pickChordToneAvoidingBassParallel(curVoicing, curCount, targetMidi, minMidi, maxMidi, prevBass, prevMelApprox, bass);
    }
  } else if (sub === 0 && prevVoicing && prevCount > 0) {
    chosenMidi = pickChordToneAvoidingBassParallel(
      curVoicing,
      curCount,
      targetMidi,
      minMidi,
      maxMidi,
      prevBass,
      prevMelApprox,
      bass
    );
  } else {
    chosenMidi = pickChordToneNear(curVoicing, curCount, targetMidi, minMidi, maxMidi);
  }

  let role = MelodyRoleCode.CHORD_TONE;
  let velMul = cell.velMul[sub];
  const baseDur = cell.durs[sub] > 0 ? cell.durs[sub] : 1;

  // Verified downbeat suspension check (shared identically by sub === 0 and sub 1..6 -> ZERO ghost suspensions!)
  const susEligible =
    prevVoicing !== null &&
    prevCount > 0 &&
    !isFinalCadenceBar &&
    style.susChance + dissonanceEff * 0.35 >= 0.72 &&
    (barIdx & 1) === 1;
  const verifiedSus = susEligible
    ? checkVerifiedDownbeatSuspension(prevSop, curVoicing, curCount, descMask, minMidi, maxMidi)
    : null;

  // Next-bar melody goal (steers toward Tonic ^1 right before a PAC arrival!)
  const nextIsPacTonic =
    tonicPc >= 0 &&
    nextVoicing !== null &&
    nextCount > 0 &&
    (((barIdx + 1) % rhythmArc === rhythmArc - 1) || barIdx + 1 === 7 || barIdx + 1 === 15) &&
    voicingHasPc(nextVoicing, nextCount, tonicPc) &&
    !voicingHasPc(nextVoicing, nextCount, ltPc);

  const computeNextGoal = (): number => {
    if (!nextVoicing || nextCount <= 0) return chosenMidi + 2;
    if (nextIsPacTonic && tonicPc >= 0) {
      return pickSpecificPcNear(tonicPc, nextSop + 2, minMidi, maxMidi);
    }
    return pickChordToneNear(nextVoicing, nextCount, nextSop + 2, minMidi, maxMidi);
  };

  // Lock flourish center pitch to the ornament's starting subdivision so turns/trills/tiratas NEVER break mid-ornament!
  const computeOrnamentCenter = (ornStartSub: number): number => {
    const ornSwell = computeMelodySwellNorm(barIdx, ornStartSub, arcBars);
    const ornSwellLift = Math.round((ornSwell - 0.35) * 6);
    const ornBeatQ = ornStartSub >> 2;
    const ornMotif =
      barIn8 === 0 || barIn8 === 4
        ? motif[ornBeatQ]
        : barIn8 === 1 || barIn8 === 5
          ? motif[ornBeatQ] + (barIn8 === 1 ? 2 : -1)
          : 0;
    let ornTarget = sop + 2 + ornSwellLift + ornMotif;
    if (motionCode === 0) {
      ornTarget =
        sop +
        ARCH_BAR_CURVE[barIdx & 3] * 0.5 +
        ARCH_SUBDIV_CURVE[ornStartSub] * 0.5 +
        ornSwellLift +
        ornMotif * 0.75 -
        1;
    } else if (motionCode === 1) {
      const bassMove = bass - prevBass;
      const contraShift = bassMove > 0 ? -4 : bassMove < 0 ? 5 : ((barIdx & 1) === 0 ? 3 : -2);
      ornTarget = sop + contraShift + (ornStartSub >= 8 ? -2 : 2) + ornMotif * 0.4;
    } else if (motionCode === 2) {
      const anchor = Math.max(minMidi, Math.min(maxMidi, prevSop + 3));
      ornTarget = anchor + (ornStartSub === 4 || ornStartSub === 12 ? 2 : 0);
    } else if (motionCode === 3) {
      const weaveUp = ((barIdx + ornBeatQ) & 1) === 0;
      ornTarget = weaveUp ? sop + 2 : alto + 1;
    } else {
      const gVal = sampleContour(glyphId, (barIdx * 4 + ornBeatQ) & 15);
      ornTarget = minMidi + gVal * (maxMidi - minMidi);
    }
    return pickChordToneNear(curVoicing, curCount, ornTarget, minMidi, maxMidi);
  };

  // --- A. 16TH-NOTE CLASSICAL FLOURISH GENERATORS (slots 10..13) ---
  if (slotKind === 10) {
    // GRUPPETTO TURN (4 x 16ths: upper -> main -> lower -> main) using ONE consistent local Melodic Minor mask!
    const turnStart = cell.slots[8] === 10 ? 8 : 10;
    const centerMidi = computeOrnamentCenter(turnStart);
    const cPc = centerMidi % 12;
    const useAscLocal =
      tonicPc >= 0 && (cPc === (tonicPc + 11) % 12 || cPc === (tonicPc + 9) % 12 || cPc === tonicPc);
    const localMask = useAscLocal ? ascMask : descMask;
    const turnPos = (sub - turnStart) & 3;
    const stepOff = TURN_OFFSETS[turnPos];
    chosenMidi = stepDiatonic(centerMidi, stepOff, localMask, minMidi, maxMidi);
    role = MelodyRoleCode.FLOURISH;
  } else if (slotKind === 11) {
    // BAROQUE CADENTIAL TRILL-TAIL / MORDENT (6 x 16ths) using ONE consistent local Melodic Minor mask!
    const centerMidi = computeOrnamentCenter(8);
    const cPc = centerMidi % 12;
    const useAscLocal =
      tonicPc >= 0 && (cPc === (tonicPc + 11) % 12 || cPc === (tonicPc + 9) % 12 || cPc === tonicPc);
    const localMask = useAscLocal ? ascMask : descMask;
    const trIdx = sub >= 8 ? (sub - 8) % 6 : 0;
    const stepOff = TRILL_OFFSETS[trIdx];
    chosenMidi = stepDiatonic(centerMidi, stepOff, localMask, minMidi, maxMidi);
    role = MelodyRoleCode.FLOURISH;
  } else if (slotKind === 12) {
    // DIATONIC SCALAR TIRATA RUN (4-6 consecutive 16ths sweeping smoothly via directional Melodic Minor!)
    const runStart = cell.slots[6] === 12 ? 6 : cell.slots[10] === 12 ? 10 : 12;
    const centerMidi = computeOrnamentCenter(runStart);
    const nextTarget = computeNextGoal();
    const sweepUp = nextTarget >= centerMidi || ((barIdx & 1) === 0 && centerMidi < maxMidi - 7);
    const runPos = Math.max(0, sub - runStart); // 0..5
    const stepDir = sweepUp ? 1 : -1;
    const runMask = sweepUp ? ascMask : descMask;
    // Start 2 diatonic steps below/above anchor so the 16th run sweeps cleanly into the target!
    const anchor = stepDiatonic(centerMidi, -stepDir * 2, runMask, minMidi, maxMidi);
    chosenMidi = stepDiatonic(anchor, stepDir * runPos, runMask, minMidi, maxMidi);
    role = MelodyRoleCode.FLOURISH;
    // Micro-contour velocity arc: ascending runs crescendo, descending runs diminuendo like silk!
    velMul = sweepUp
      ? 0.76 + runPos * 0.065
      : 1.04 - runPos * 0.06;
  } else if (slotKind === 13) {
    // NIMBLE 16TH-NOTE PICKUP (subdivs 14-15 stepping cleanly into next bar's downbeat!)
    const centerMidi = computeOrnamentCenter(14);
    const nextGoal = computeNextGoal();
    const leadDir = nextGoal >= centerMidi ? 1 : -1;
    const stepsBack = sub === 14 ? 2 : 1;
    const pickMask = leadDir > 0 ? ascMask : descMask;
    chosenMidi = stepDiatonic(nextGoal, -leadDir * stepsBack, pickMask, minMidi, maxMidi);
    role = MelodyRoleCode.FLOURISH;
    velMul = sub === 14 ? 0.78 : 0.90; // Crisp crescendo launch into beat 1!
  }
  // --- B. VERIFIED 4-3 / 9-8 / 7-6 SUSPENSIONS WITH SEUFZER SIGH (0 GHOST SUSPENSIONS!) ---
  else if (sub === 0 && verifiedSus !== null) {
    chosenMidi = verifiedSus.susMidi;
    role = MelodyRoleCode.SUSPENSION;
    velMul *= 1.10; // Expressive Seufzer lean into dissonance!
  } else if (
    sub > 0 &&
    sub <= 6 &&
    verifiedSus !== null &&
    (slotKind === 2 || slotKind === 3)
  ) {
    chosenMidi = verifiedSus.resMidi;
    role = MelodyRoleCode.CHORD_TONE;
    velMul *= 0.82; // Tender -18% Seufzer sigh release onto verified chord tone!
  }
  // --- C. UPBEAT ANTICIPATION ---
  else if (
    slotKind === 4 &&
    nextVoicing &&
    nextCount > 0 &&
    style.anticChance + dissonanceEff * 0.2 >= 0.50
  ) {
    chosenMidi = computeNextGoal();
    role = MelodyRoleCode.ANTICIPATION;
    velMul *= 0.80; // Delicate whispered anticipation!
  }
  // --- D. DIATONIC PASSING / NEIGHBOR TONE ---
  else if (slotKind === 3) {
    const stepDir = ((barIdx + sub) & 2) === 0 ? 1 : -1;
    const stepMask = stepDir > 0 ? ascMask : descMask;
    chosenMidi = stepDiatonic(chosenMidi, stepDir, stepMask, minMidi, maxMidi);
    role = (sub & 4) === 0 ? MelodyRoleCode.PASSING : MelodyRoleCode.NEIGHBOR;
    velMul *= 0.86;
  }
  // --- E. CONTRASTING CHORD TONE WITH LEAP-THEN-STEP GAP-FILL RECOVERY ---
  else if (slotKind === 2) {
    const downbeatAnchor = pickChordToneNear(curVoicing, curCount, sop + 2 + swellPitchLift + motifBias, minMidi, maxMidi);
    let contrastTarget = targetMidi + ((barIdx & 1) === 0 ? 3 : -3);
    // Gap-fill vocal recovery: if Beat 2 leaped >= 5 semitones from downbeat, pull Beat 3 back inside the leap!
    if (sub >= 8) {
      const leapFromDownbeat = contrastTarget - downbeatAnchor;
      if (leapFromDownbeat >= 5) {
        contrastTarget = downbeatAnchor + 2;
      } else if (leapFromDownbeat <= -5) {
        contrastTarget = downbeatAnchor - 2;
      }
    }
    chosenMidi = pickChordToneNear(curVoicing, curCount, contrastTarget, minMidi, maxMidi);
    role = MelodyRoleCode.CHORD_TONE;
  }

  // Strong-beat m2 / b9 consonance safety (preserves step-smooth 16th flourishes while eliminating accidental beat-head clashes)
  if ((sub & 3) === 0 && role !== MelodyRoleCode.FLOURISH && dissonanceEff < 0.72) {
    for (let i = 0; i < curCount; i++) {
      const diff = Math.abs(chosenMidi - curVoicing[i]);
      if (diff === 1 || diff === 13) {
        chosenMidi = pickChordToneNear(curVoicing, curCount, chosenMidi, minMidi, maxMidi);
        role = MelodyRoleCode.CHORD_TONE;
        break;
      }
    }
  }

  if (chosenMidi < 55) chosenMidi = 55;
  if (chosenMidi > 93) chosenMidi = 93;

  // Articulation & Onset-Safe Duration Clipping (ZERO overlapping note smears on monophonic synths!)
  const maxGap16 = computeMaxCleanDur16(cell.slots, sub);
  const cleanCeiling = Math.max(0.55, maxGap16 - 0.08);

  let finalDur: number;
  if (role === MelodyRoleCode.FLOURISH) {
    finalDur = baseDur * (0.88 + style.legato * 0.10);
    if (finalDur < 0.72) finalDur = 0.72;
    if (finalDur > 2.4) finalDur = 2.4;
  } else {
    const durFactor = 0.48 + Math.max(0.0625, Math.min(1, barDurRatio)) * 0.68;
    finalDur = baseDur * style.legato * durFactor;
    if (role === MelodyRoleCode.ANTICIPATION) finalDur = Math.min(finalDur, 1.85);
    if (role === MelodyRoleCode.SUSPENSION) finalDur = Math.max(finalDur, baseDur * 0.94);
    if (finalDur < 0.65) finalDur = 0.65;
    if (finalDur > 12) finalDur = 12;
  }
  if (finalDur > cleanCeiling) finalDur = cleanCeiling;

  // MELODY-ONLY Expressive Velocity Arc:
  //  - 1B (Per-Bar Manual): arcMul = 1.0 so user's pp-ff bar buttons draw 100% of loudness!
  //  - 4B/8B/16B (Auto Swell): sweeps from velvet whisper (0.28..0.44) up to radiant climax (1.22..1.34)
  let arcMul = 1.0;
  let effectiveSwell = dynCode >= 0 && dynCode < 6 ? dynCode / 5 : 0.6;
  if (arcBars !== 1) {
    const depthScale = Math.max(0.65, Math.min(1.2, style.arcDepth / 0.24));
    const minArc = Math.max(0.28, 0.44 - (depthScale - 0.65) * 0.28);
    const maxArc = 1.22 + (depthScale - 0.65) * 0.22;
    arcMul = minArc + swellNorm * (maxArc - minArc);
    effectiveSwell = swellNorm;
  }
  const rawLeadVel = 98 * velMul * arcMul;
  const velocity = scaleVelocityByDynamic(rawLeadVel, dynCode);

  out.midi = chosenMidi;
  out.durSixteenths = finalDur;
  out.velocity = velocity;
  out.roleCode = role;
  out.swellNorm = effectiveSwell;
  return out;
}

export interface ProjectedMelodyNote {
  readonly barIdx: number;
  readonly startSubdiv: number;
  readonly durSixteenths: number;
  readonly midi: number;
  readonly velocity: number;
  readonly roleCode: MelodyRoleCode;
  readonly swellNorm: number;
}

/**
 * Resolves the active chord voicing at a specific 16th-note subdivision inside a bar with sub-bar noteEvents
 * (e.g. Beat 1 = i, Beat 3 = V7) into a fixed pre-allocated scratch Uint8Array(6) — ZERO heap allocs!
 */
export function resolveSubBarVoicingInto(
  noteEvents: readonly MidiNoteEvent[],
  subdiv: number,
  outBuf: Uint8Array
): number {
  let bestStart = -1;
  for (let i = 0; i < noteEvents.length; i++) {
    const s = noteEvents[i].startSubdiv;
    if (s <= subdiv && s > bestStart) bestStart = s;
  }
  if (bestStart < 0) return 0;
  let count = 0;
  for (let i = 0; i < noteEvents.length && count < 6; i++) {
    const ev = noteEvents[i];
    if (ev.startSubdiv !== bestStart) continue;
    const m = ev.midi & 0x7f;
    let dup = false;
    for (let j = 0; j < count; j++) {
      if (outBuf[j] === m) {
        dup = true;
        break;
      }
    }
    if (!dup) outBuf[count++] = m;
  }
  // Tiny insertion sort (max 6 items) so index 0 = bass, index count-1 = soprano
  for (let i = 1; i < count; i++) {
    const k = outBuf[i];
    let j = i - 1;
    while (j >= 0 && outBuf[j] > k) {
      outBuf[j + 1] = outBuf[j];
      j--;
    }
    outBuf[j + 1] = k;
  }
  return count;
}

/**
 * UI / Export Helper (off audio thread): projects the exact deterministic 16-bar melody
 * with 16th-note flourishes, melodic minor, motivic unity, HC/PAC targets & sub-bar chord tracking
 * for PianoRoll16.tsx, Corridor3D.tsx, and midiExport.ts!
 */
export function projectMelodyBarEvents(params: {
  barIdx: number;
  curVoicing: readonly number[];
  prevVoicing: readonly number[] | null;
  nextVoicing: readonly number[] | null;
  composer: ComposerArpStyle;
  motion: MelodyMotion;
  arcBars: MelodyArcBars;
  glyphId: number;
  tonicPc: number;
  mode: 'minor' | 'major';
  minorVariant: 'harmonic' | 'natural';
  barDurRatio: number;
  dissonanceEff: number;
  dynamic: DynamicLevel;
  noteEvents?: readonly MidiNoteEvent[];
}): ProjectedMelodyNote[] {
  const out: ProjectedMelodyNote[] = [];
  const hasSubEvents = Boolean(params.noteEvents && params.noteEvents.length > 0);
  if (params.curVoicing.length === 0 && !hasSubEvents) return out;

  const compCode = composerToCode(params.composer);
  const motCode = encodeMelodyMotion(params.motion);
  const isMajor = params.mode === 'major';
  const isNaturalMinor = params.minorVariant === 'natural';
  const scaleMask = buildKeyScaleMask(params.tonicPc, isMajor, isNaturalMinor);
  const keyInfoCode = packKeyInfoCode(params.tonicPc, isMajor, isNaturalMinor);
  const dynCode = encodeDynamicLevel(params.dynamic);
  const scratch = createMelodyStepOut();
  const subVoiceBuf = new Uint8Array(6);

  for (let sub = 0; sub < 16; sub++) {
    let activeVoicing: ArrayLike<number> = params.curVoicing;
    let activeCount = params.curVoicing.length;
    if (hasSubEvents && params.noteEvents) {
      const subCount = resolveSubBarVoicingInto(params.noteEvents, sub, subVoiceBuf);
      if (subCount > 0) {
        activeVoicing = subVoiceBuf;
        activeCount = subCount;
      }
    }
    if (activeCount === 0) continue;

    evaluateMelodySubdivZeroAlloc(
      params.barIdx,
      sub,
      activeVoicing,
      activeCount,
      params.prevVoicing,
      params.prevVoicing ? params.prevVoicing.length : 0,
      params.nextVoicing,
      params.nextVoicing ? params.nextVoicing.length : 0,
      compCode,
      motCode,
      params.arcBars,
      params.glyphId,
      scaleMask,
      params.barDurRatio,
      params.dissonanceEff,
      dynCode,
      scratch,
      keyInfoCode
    );
    if (scratch.midi >= 0) {
      out.push({
        barIdx: params.barIdx,
        startSubdiv: sub,
        durSixteenths: scratch.durSixteenths,
        midi: scratch.midi,
        velocity: scratch.velocity,
        roleCode: scratch.roleCode,
        swellNorm: scratch.swellNorm,
      });
    }
  }
  return out;
}
