import type { ComposerArpStyle } from '../types/state';
import { sampleContour } from './contourTable';

export interface ArpStepProjection {
  readonly stepIdx: number;
  readonly midi: number | null;
  readonly velocity: number;
  readonly gateMul: number; // Articulation multiplier (crisp < 0.7, lush pedal > 1.2)
  readonly normY: number;   // 0..1 normalized pitch position for OLED preview
}

export interface ComposerRecipeStep {
  readonly voice: number;        // 0=Bass, 1=Tenor, 2=Alto, 3=Soprano in solved SATB voicing
  readonly octShift: number;     // Octave offset (-1, 0, +1, +2)
  readonly velMul: number;       // Dynamic contour multiplier
  readonly gateMul: number;      // Articulation multiplier
  readonly rest?: boolean;
  readonly semitoneOffset?: number; // e.g., -1 for Wagner chromatic appoggiatura sigh, +2 for Debussy 9th shimmer
}

export interface ComposerProfile {
  readonly id: ComposerArpStyle;
  readonly label: string;
  readonly technique: string;
  readonly steps: readonly ComposerRecipeStep[] | null; // null = pure CONTOUR_TABLE mode
}

export const COMPOSER_ORDER: readonly ComposerArpStyle[] = Object.freeze([
  'CONTOUR',
  'MOZART',
  'BEETHOVEN',
  'DEBUSSY',
  'WAGNER',
  'BERLIOZ',
]);

/**
 * Precomputed O(1) Historical Composer Figuration Recipe Tables.
 * Every step directly addresses the solved voice-led SATB voicing [B, T, A, S]
 * so inversions, key changes, and voice-leading modes automatically re-orchestrate
 * Mozart, Beethoven, Debussy, Wagner, and Berlioz in O(1) with zero runtime search.
 */
export const COMPOSER_PROFILES: Readonly<Record<ComposerArpStyle, ComposerProfile>> = Object.freeze({
  CONTOUR: {
    id: 'CONTOUR',
    label: 'CONTOUR',
    technique: '16-GLYPH LUT',
    steps: null,
  },

  // MOZART: Crystalline Alberti Bass [Low -> High -> Mid -> High] + galant metric poise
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

  // BEETHOVEN: Moonlight / Appassionata driving storm motor anchored by deep bass sforzandos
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

  // DEBUSSY: Impressionist Arabesque liquid multi-octave harp sweeps with overlapping pedal wash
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
      { voice: 0, octShift: 2, velMul: 0.74, gateMul: 1.45, semitoneOffset: 2 }, // Impressionist add9 water shimmer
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

  // WAGNER: Rheingold / Tristan deep orchestral rising surge with yearning chromatic lower-neighbor sighs
  WAGNER: {
    id: 'WAGNER',
    label: 'WAGNER',
    technique: 'TRISTAN SURGE',
    steps: Object.freeze([
      { voice: 0, octShift: 0, velMul: 0.76, gateMul: 1.55 },
      { voice: 0, octShift: 1, velMul: 0.80, gateMul: 1.40 },
      { voice: 1, octShift: 0, velMul: 0.84, gateMul: 1.35 },
      { voice: 2, octShift: 0, velMul: 0.88, gateMul: 1.35 },
      { voice: 3, octShift: 0, velMul: 0.92, gateMul: 1.35, semitoneOffset: -1 }, // Yearning chromatic sigh ->
      { voice: 3, octShift: 0, velMul: 1.04, gateMul: 1.50 },                     // -> resolves straight into Soprano!
      { voice: 2, octShift: 0, velMul: 0.88, gateMul: 1.30 },
      { voice: 1, octShift: 1, velMul: 0.94, gateMul: 1.35 },
      { voice: 2, octShift: 1, velMul: 1.00, gateMul: 1.40 },
      { voice: 3, octShift: 1, velMul: 1.06, gateMul: 1.40, semitoneOffset: -1 }, // Upper Tristan appoggiatura ->
      { voice: 3, octShift: 1, velMul: 1.14, gateMul: 1.65 },                     // -> heroic peak resolution
      { voice: 2, octShift: 1, velMul: 0.98, gateMul: 1.35 },
      { voice: 1, octShift: 1, velMul: 0.92, gateMul: 1.30 },
      { voice: 3, octShift: 0, velMul: 0.88, gateMul: 1.30 },
      { voice: 2, octShift: 0, velMul: 0.82, gateMul: 1.25 },
      { voice: 1, octShift: 0, velMul: 0.78, gateMul: 1.25 },
    ]),
  },

  // BERLIOZ: Symphonie Fantastique dramatic orchestral gallop with wide register leaps & crisp rests
  BERLIOZ: {
    id: 'BERLIOZ',
    label: 'BERLIOZ',
    technique: 'IDÉE FIXE GALLOP',
    steps: Object.freeze([
      { voice: 0, octShift: 0, velMul: 1.18, gateMul: 0.72 },
      { voice: 0, octShift: 0, velMul: 0.0,  gateMul: 0.5, rest: true }, // Dramatic orchestral breath
      { voice: 3, octShift: 1, velMul: 1.06, gateMul: 0.56 },            // Soaring upper leap
      { voice: 2, octShift: 0, velMul: 0.82, gateMul: 0.54 },
      { voice: 1, octShift: 0, velMul: 0.88, gateMul: 0.58 },
      { voice: 3, octShift: 0, velMul: 1.02, gateMul: 0.62 },
      { voice: 0, octShift: 0, velMul: 1.10, gateMul: 0.68 },
      { voice: 2, octShift: 1, velMul: 0.96, gateMul: 0.55 },
      { voice: 3, octShift: 1, velMul: 1.14, gateMul: 0.70 },
      { voice: 1, octShift: 0, velMul: 0.0,  gateMul: 0.5, rest: true }, // Dotted gallop gap
      { voice: 2, octShift: 0, velMul: 0.86, gateMul: 0.54 },
      { voice: 3, octShift: 0, velMul: 0.98, gateMul: 0.58 },
      { voice: 0, octShift: 0, velMul: 1.16, gateMul: 0.74 },
      { voice: 1, octShift: 1, velMul: 0.94, gateMul: 0.56 },
      { voice: 2, octShift: 1, velMul: 1.04, gateMul: 0.58 },
      { voice: 3, octShift: 1, velMul: 1.15, gateMul: 0.75 },
    ]),
  },
});

/**
 * O(1) pitch-pool expansion of the active voice-led chord across 1–3 octaves
 * driven by the SPREAD modulation slot.
 */
function buildArpPool(voicingMidi: readonly number[], spread: number): number[] {
  if (voicingMidi.length === 0) return [60, 63, 67, 72];
  const octaves = spread > 0.72 ? 3 : spread > 0.35 ? 2 : 1;
  const pool: number[] = [];
  for (let oct = 0; oct < octaves; oct++) {
    for (let i = 0; i < voicingMidi.length; i++) {
      const note = voicingMidi[i] + oct * 12;
      if (note <= 96) pool.push(note);
    }
  }
  return pool;
}

/**
 * O(1) single-step arp evaluation.
 * - In CONTOUR mode: indexes CONTOUR_TABLE[glyphId][stepIdx] across the SATB pitch pool.
 * - In COMPOSER mode (MOZART, BEETHOVEN, DEBUSSY, WAGNER, BERLIOZ): directly indexes
 *   COMPOSER_PROFILES[composer].steps[stepIdx] against the solved SATB voicing, with the
 *   active glyph subtly sculpting dynamic phrasing & SPREAD controlling octave reach.
 */
export function evaluateArpStepO1(params: {
  voicingMidi: readonly number[];
  composer: ComposerArpStyle;
  glyphId: number;
  stepIdx: number;
  spread: number;
  dissonance: number;
}): ArpStepProjection {
  const { voicingMidi, composer, glyphId, stepIdx, spread, dissonance } = params;
  const idx16 = ((stepIdx % 16) + 16) % 16;
  const normContour = sampleContour(glyphId, idx16);

  const profile = COMPOSER_PROFILES[composer];
  if (profile && profile.steps) {
    const recipe = profile.steps[idx16];
    if (recipe.rest || voicingMidi.length === 0) {
      return { stepIdx: idx16, midi: null, velocity: 0, gateMul: 0.5, normY: 0 };
    }

    const safeVoiceIdx = Math.min(voicingMidi.length - 1, recipe.voice);
    let octShift = recipe.octShift;
    // SPREAD dynamically compresses wide leaps when dialed down, or blooms high register when cranked up
    if (spread < 0.28 && octShift > 1) octShift = 1;
    if (spread > 0.82 && recipe.voice === 3 && idx16 >= 12) octShift = Math.min(2, octShift + 1);

    let midi = voicingMidi[safeVoiceIdx] + octShift * 12 + (recipe.semitoneOffset ?? 0);
    while (midi > 94) midi -= 12;
    while (midi < 28) midi += 12;

    // Active contour glyph still gently breathes dynamics across the composer phrase
    const glyphBreath = 0.85 + normContour * 0.25;
    const velocity = Math.max(42, Math.min(124, Math.round(86 * recipe.velMul * glyphBreath)));
    const normY = Math.max(0, Math.min(1, (midi - 30) / 60));

    return {
      stepIdx: idx16,
      midi,
      velocity,
      gateMul: recipe.gateMul,
      normY,
    };
  }

  // Default CONTOUR mode (16-Glyph LUT)
  const pool = buildArpPool(voicingMidi, spread);
  if (glyphId === 13 && normContour < 0.2 && idx16 % 2 === 1) {
    return { stepIdx: idx16, midi: null, velocity: 0, gateMul: 0.5, normY: 0 };
  }

  const idx = Math.min(pool.length - 1, Math.max(0, Math.round(normContour * (pool.length - 1))));
  let midi = pool[idx];

  if (dissonance > 0.85 && normContour > 0.88 && idx16 % 4 === 3) {
    midi = Math.min(96, midi + 1);
  }

  const velocity = Math.round(78 + normContour * 38);
  return {
    stepIdx: idx16,
    midi,
    velocity,
    gateMul: 1.0,
    normY: normContour,
  };
}

/** Precomputes all 16 arp preview dots for the OLED Arpeggiator Pattern Mode */
export function projectArpPattern16(
  voicingMidi: readonly number[],
  composer: ComposerArpStyle,
  glyphId: number,
  spread: number,
  dissonance: number
): readonly ArpStepProjection[] {
  const out: ArpStepProjection[] = new Array(16);
  for (let i = 0; i < 16; i++) {
    out[i] = evaluateArpStepO1({
      voicingMidi,
      composer,
      glyphId,
      stepIdx: i,
      spread,
      dissonance,
    });
  }
  return Object.freeze(out);
}
