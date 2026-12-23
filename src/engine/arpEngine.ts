import type { ComposerArpStyle } from '../types/state';
import { sampleContour } from './contourTable';

export interface ArpStepProjection {
  readonly stepIdx: number;
  readonly midi: number | null;
  readonly voiceIdx: number; // 0=Bass, 1=Tenor, 2=Alto, 3=Soprano, 4=Ext, -1=rest
  readonly velocity: number;
  readonly gateMul: number;
  readonly normY: number;
}

/**
 * Mutable pre-allocated output struct for Zero-Allocation real-time audio-thread ticks.
 * Mirrors C++20 `struct ArpStepOut { int8_t midi; int8_t voiceIdx; uint8_t velocity; float gateMul; float normY; }`.
 */
export interface ArpStepOut {
  stepIdx: number;
  midi: number;     // -1 = rest, 0..127 = MIDI note
  voiceIdx: number; // -1 = rest, 0..4 = SATB/Ext voice index
  velocity: number; // 0..127
  gateMul: number;
  normY: number;
}

export interface ComposerRecipeStep {
  readonly voice: number;        // 0=Bass, 1=Tenor, 2=Alto, 3=Soprano
  readonly octShift: number;
  readonly velMul: number;
  readonly gateMul: number;
  readonly rest?: boolean;
  readonly semitoneOffset?: number;
}

export interface ComposerProfile {
  readonly id: ComposerArpStyle;
  readonly label: string;
  readonly technique: string;
  readonly steps: readonly ComposerRecipeStep[] | null;
}

export const COMPOSER_ORDER: readonly ComposerArpStyle[] = Object.freeze([
  'CONTOUR',
  'MOZART',
  'BEETHOVEN',
  'DEBUSSY',
  'WAGNER',
  'BERLIOZ',
]);

export const COMPOSER_PROFILES: Readonly<Record<ComposerArpStyle, ComposerProfile>> = Object.freeze({
  CONTOUR: {
    id: 'CONTOUR',
    label: 'CONTOUR',
    technique: '16-GLYPH LUT',
    steps: null,
  },
  MOZART: {
    id: 'MOZART',
    label: 'MOZART',
    technique: 'ALBERTI GALANT',
    steps: Object.freeze([
      { voice: 0, octShift: 1, velMul: 1.02, gateMul: 0.72 },
      { voice: 2, octShift: 0, velMul: 0.72, gateMul: 0.62 },
      { voice: 1, octShift: 0, velMul: 0.78, gateMul: 0.64 },
      { voice: 2, octShift: 0, velMul: 0.70, gateMul: 0.62 },
      { voice: 0, octShift: 1, velMul: 0.92, gateMul: 0.72 },
      { voice: 3, octShift: 0, velMul: 0.80, gateMul: 0.66 },
      { voice: 1, octShift: 0, velMul: 0.74, gateMul: 0.62 },
      { voice: 3, octShift: 0, velMul: 0.76, gateMul: 0.64 },
      { voice: 0, octShift: 1, velMul: 0.98, gateMul: 0.72 },
      { voice: 2, octShift: 0, velMul: 0.74, gateMul: 0.62 },
      { voice: 1, octShift: 0, velMul: 0.80, gateMul: 0.64 },
      { voice: 3, octShift: 0, velMul: 0.84, gateMul: 0.68 },
      { voice: 0, octShift: 1, velMul: 0.90, gateMul: 0.72 },
      { voice: 3, octShift: 0, velMul: 0.86, gateMul: 0.68 },
      { voice: 2, octShift: 0, velMul: 0.78, gateMul: 0.64 },
      { voice: 3, octShift: 1, velMul: 0.94, gateMul: 0.78 },
    ]),
  },
  BEETHOVEN: {
    id: 'BEETHOVEN',
    label: 'BEETHOVEN',
    technique: 'MOONLIGHT STORM',
    steps: Object.freeze([
      { voice: 0, octShift: 0, velMul: 1.15, gateMul: 1.35 },
      { voice: 1, octShift: 0, velMul: 0.76, gateMul: 0.92 },
      { voice: 2, octShift: 0, velMul: 0.84, gateMul: 0.92 },
      { voice: 3, octShift: 0, velMul: 0.96, gateMul: 0.95 },
      { voice: 1, octShift: 0, velMul: 0.74, gateMul: 0.90 },
      { voice: 2, octShift: 0, velMul: 0.82, gateMul: 0.90 },
      { voice: 3, octShift: 0, velMul: 0.92, gateMul: 0.92 },
      { voice: 2, octShift: 0, velMul: 0.78, gateMul: 0.88 },
      { voice: 0, octShift: 0, velMul: 1.12, gateMul: 1.30 },
      { voice: 1, octShift: 0, velMul: 0.78, gateMul: 0.92 },
      { voice: 2, octShift: 0, velMul: 0.88, gateMul: 0.94 },
      { voice: 3, octShift: 0, velMul: 1.02, gateMul: 0.98 },
      { voice: 2, octShift: 0, velMul: 0.84, gateMul: 0.92 },
      { voice: 3, octShift: 0, velMul: 0.96, gateMul: 0.95 },
      { voice: 1, octShift: 1, velMul: 1.06, gateMul: 0.98 },
      { voice: 3, octShift: 0, velMul: 0.88, gateMul: 0.90 },
    ]),
  },
  DEBUSSY: {
    id: 'DEBUSSY',
    label: 'DEBUSSY',
    technique: 'ARABESQUE WASH',
    steps: Object.freeze([
      { voice: 0, octShift: 0, velMul: 0.84, gateMul: 1.65 },
      { voice: 2, octShift: 0, velMul: 0.72, gateMul: 1.45 },
      { voice: 3, octShift: 0, velMul: 0.78, gateMul: 1.45 },
      { voice: 1, octShift: 1, velMul: 0.82, gateMul: 1.50 },
      { voice: 2, octShift: 1, velMul: 0.86, gateMul: 1.55 },
      { voice: 0, octShift: 2, velMul: 0.74, gateMul: 1.45, semitoneOffset: 2 },
      { voice: 3, octShift: 1, velMul: 0.90, gateMul: 1.60 },
      { voice: 2, octShift: 1, velMul: 0.74, gateMul: 1.40 },
      { voice: 1, octShift: 1, velMul: 0.70, gateMul: 1.40 },
      { voice: 3, octShift: 0, velMul: 0.76, gateMul: 1.45 },
      { voice: 2, octShift: 1, velMul: 0.82, gateMul: 1.50 },
      { voice: 3, octShift: 1, velMul: 0.88, gateMul: 1.60 },
      { voice: 0, octShift: 2, velMul: 0.76, gateMul: 1.45, semitoneOffset: 2 },
      { voice: 2, octShift: 1, velMul: 0.72, gateMul: 1.40 },
      { voice: 3, octShift: 0, velMul: 0.68, gateMul: 1.35 },
      { voice: 1, octShift: 1, velMul: 0.66, gateMul: 1.35 },
    ]),
  },
  WAGNER: {
    id: 'WAGNER',
    label: 'WAGNER',
    technique: 'TRISTAN SURGE',
    steps: Object.freeze([
      { voice: 0, octShift: 0, velMul: 0.76, gateMul: 1.55 },
      { voice: 0, octShift: 1, velMul: 0.80, gateMul: 1.40 },
      { voice: 1, octShift: 0, velMul: 0.84, gateMul: 1.35 },
      { voice: 2, octShift: 0, velMul: 0.88, gateMul: 1.35 },
      { voice: 3, octShift: 0, velMul: 0.92, gateMul: 1.35, semitoneOffset: -1 },
      { voice: 3, octShift: 0, velMul: 1.04, gateMul: 1.50 },
      { voice: 2, octShift: 0, velMul: 0.88, gateMul: 1.30 },
      { voice: 1, octShift: 1, velMul: 0.94, gateMul: 1.35 },
      { voice: 2, octShift: 1, velMul: 1.00, gateMul: 1.40 },
      { voice: 3, octShift: 1, velMul: 1.06, gateMul: 1.40, semitoneOffset: -1 },
      { voice: 3, octShift: 1, velMul: 1.14, gateMul: 1.65 },
      { voice: 2, octShift: 1, velMul: 0.98, gateMul: 1.35 },
      { voice: 1, octShift: 1, velMul: 0.92, gateMul: 1.30 },
      { voice: 3, octShift: 0, velMul: 0.88, gateMul: 1.30 },
      { voice: 2, octShift: 0, velMul: 0.82, gateMul: 1.25 },
      { voice: 1, octShift: 0, velMul: 0.78, gateMul: 1.25 },
    ]),
  },
  BERLIOZ: {
    id: 'BERLIOZ',
    label: 'BERLIOZ',
    technique: 'IDÉE FIXE GALLOP',
    steps: Object.freeze([
      { voice: 0, octShift: 0, velMul: 1.18, gateMul: 0.72 },
      { voice: 0, octShift: 0, velMul: 0.0,  gateMul: 0.5, rest: true },
      { voice: 3, octShift: 1, velMul: 1.06, gateMul: 0.56 },
      { voice: 2, octShift: 0, velMul: 0.82, gateMul: 0.54 },
      { voice: 1, octShift: 0, velMul: 0.88, gateMul: 0.58 },
      { voice: 3, octShift: 0, velMul: 1.02, gateMul: 0.62 },
      { voice: 0, octShift: 0, velMul: 1.10, gateMul: 0.68 },
      { voice: 2, octShift: 1, velMul: 0.96, gateMul: 0.55 },
      { voice: 3, octShift: 1, velMul: 1.14, gateMul: 0.70 },
      { voice: 1, octShift: 0, velMul: 0.0,  gateMul: 0.5, rest: true },
      { voice: 2, octShift: 0, velMul: 0.86, gateMul: 0.54 },
      { voice: 3, octShift: 0, velMul: 0.98, gateMul: 0.58 },
      { voice: 0, octShift: 0, velMul: 1.16, gateMul: 0.74 },
      { voice: 1, octShift: 1, velMul: 0.94, gateMul: 0.56 },
      { voice: 2, octShift: 1, velMul: 1.04, gateMul: 0.58 },
      { voice: 3, octShift: 1, velMul: 1.15, gateMul: 0.75 },
    ]),
  },
});

// Direct integer-indexed composer table for zero-hash O(1) audio-thread lookup
export const COMPOSER_BY_CODE: readonly ComposerProfile[] = Object.freeze([
  COMPOSER_PROFILES.CONTOUR,
  COMPOSER_PROFILES.MOZART,
  COMPOSER_PROFILES.BEETHOVEN,
  COMPOSER_PROFILES.DEBUSSY,
  COMPOSER_PROFILES.WAGNER,
  COMPOSER_PROFILES.BERLIOZ,
]);

export function composerToCode(c: ComposerArpStyle): number {
  const idx = COMPOSER_ORDER.indexOf(c);
  return idx >= 0 ? idx : 0;
}

// Pre-allocated fixed scratch buffers (ZERO heap allocations per tick!)
const ARP_POOL_SCRATCH = new Uint8Array(24);
const ARP_VOICE_SCRATCH = new Uint8Array(24);
const DEFAULT_ARP_OUT: ArpStepOut = { stepIdx: 0, midi: -1, voiceIdx: -1, velocity: 0, gateMul: 1, normY: 0 };

/**
 * Zero-Allocation O(1) Audio-Thread Arpeggiator Step Evaluator.
 * Writes directly into `out` using pre-allocated Uint8Array(24) pools — ZERO malloc / GC!
 */
export function evaluateArpStepZeroAlloc(
  voicingMidi: ArrayLike<number>,
  voicingCount: number,
  composerCode: number,
  glyphId: number,
  stepIdx: number,
  spread: number,
  dissonance: number,
  out: ArpStepOut = DEFAULT_ARP_OUT
): ArpStepOut {
  const idx16 = stepIdx & 15;
  const normContour = sampleContour(glyphId, idx16);
  out.stepIdx = idx16;

  const profile = COMPOSER_BY_CODE[composerCode] ?? COMPOSER_BY_CODE[0];
  if (profile.steps !== null) {
    const recipe = profile.steps[idx16];
    if (recipe.rest || voicingCount === 0) {
      out.midi = -1;
      out.voiceIdx = -1;
      out.velocity = 0;
      out.gateMul = 0.5;
      out.normY = 0;
      return out;
    }

    const safeVoiceIdx = recipe.voice < voicingCount ? recipe.voice : voicingCount - 1;
    let octShift = recipe.octShift;
    if (spread < 0.28 && octShift > 1) octShift = 1;
    if (spread > 0.82 && recipe.voice === 3 && idx16 >= 12) {
      octShift = octShift < 2 ? octShift + 1 : 2;
    }

    let midi = voicingMidi[safeVoiceIdx] + octShift * 12 + (recipe.semitoneOffset ?? 0);
    while (midi > 94) midi -= 12;
    while (midi < 28) midi += 12;

    const glyphBreath = 0.85 + normContour * 0.25;
    let vel = Math.round(86 * recipe.velMul * glyphBreath);
    if (vel < 42) vel = 42;
    if (vel > 124) vel = 124;

    out.midi = midi;
    out.voiceIdx = safeVoiceIdx;
    out.velocity = vel;
    out.gateMul = recipe.gateMul;
    const ny = (midi - 30) / 60;
    out.normY = ny < 0 ? 0 : ny > 1 ? 1 : ny;
    return out;
  }

  // CONTOUR mode (16-Glyph LUT over pre-allocated ARP_POOL_SCRATCH)
  if (glyphId === 13 && normContour < 0.2 && (idx16 & 1) === 1) {
    out.midi = -1;
    out.voiceIdx = -1;
    out.velocity = 0;
    out.gateMul = 0.5;
    out.normY = 0;
    return out;
  }

  let poolLen = 0;
  if (voicingCount === 0) {
    ARP_POOL_SCRATCH[0] = 60;
    ARP_POOL_SCRATCH[1] = 63;
    ARP_POOL_SCRATCH[2] = 67;
    ARP_POOL_SCRATCH[3] = 72;
    ARP_VOICE_SCRATCH[0] = 0;
    ARP_VOICE_SCRATCH[1] = 1;
    ARP_VOICE_SCRATCH[2] = 2;
    ARP_VOICE_SCRATCH[3] = 3;
    poolLen = 4;
  } else {
    const octaves = spread > 0.72 ? 3 : spread > 0.35 ? 2 : 1;
    for (let oct = 0; oct < octaves; oct++) {
      const shift = oct * 12;
      for (let i = 0; i < voicingCount; i++) {
        const note = voicingMidi[i] + shift;
        if (note <= 96 && poolLen < 24) {
          ARP_POOL_SCRATCH[poolLen] = note;
          ARP_VOICE_SCRATCH[poolLen] = i;
          poolLen++;
        }
      }
    }
  }

  let idx = Math.round(normContour * (poolLen - 1));
  if (idx < 0) idx = 0;
  if (idx >= poolLen) idx = poolLen - 1;
  let midi = ARP_POOL_SCRATCH[idx];
  const srcVoiceIdx = ARP_VOICE_SCRATCH[idx];
  if (dissonance > 0.85 && normContour > 0.88 && (idx16 & 3) === 3 && midi < 96) {
    midi++;
  }

  out.midi = midi;
  out.voiceIdx = srcVoiceIdx;
  out.velocity = Math.round(78 + normContour * 38);
  out.gateMul = 1.0;
  out.normY = normContour;
  return out;
}

/** UI-Thread wrapper for OLED Arp Pattern Mode preview */
export function projectArpPattern16(
  voicingMidi: readonly number[],
  composer: ComposerArpStyle,
  glyphId: number,
  spread: number,
  dissonance: number
): readonly ArpStepProjection[] {
  const code = composerToCode(composer);
  const out: ArpStepProjection[] = new Array(16);
  const scratch: ArpStepOut = { stepIdx: 0, midi: -1, voiceIdx: -1, velocity: 0, gateMul: 1, normY: 0 };
  for (let i = 0; i < 16; i++) {
    evaluateArpStepZeroAlloc(voicingMidi, voicingMidi.length, code, glyphId, i, spread, dissonance, scratch);
    out[i] = {
      stepIdx: scratch.stepIdx,
      midi: scratch.midi >= 0 ? scratch.midi : null,
      voiceIdx: scratch.voiceIdx,
      velocity: scratch.velocity,
      gateMul: scratch.gateMul,
      normY: scratch.normY,
    };
  }
  return Object.freeze(out);
}
