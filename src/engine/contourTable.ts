import type { ModSlot } from '../types/state';

export interface GlyphMeta {
  readonly id: number;
  readonly name: string;
  readonly shortLabel: string;
  readonly wallStyle: 'ramp' | 'curve' | 'sine' | 'step' | 'saw' | 'tri' | 'gate' | 'lobe';
  readonly svgPath: string; // Normalized in 0..40 x 0..14 viewBox
}

const STEPS = 16;

function gen16(fn: (t: number, i: number) => number): readonly number[] {
  const arr: number[] = new Array(STEPS);
  for (let i = 0; i < STEPS; i++) {
    const t = i / (STEPS - 1);
    const v = fn(t, i);
    arr[i] = Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
  }
  return Object.freeze(arr);
}

/**
 * Unified 16-Glyph Modulation Matrix (CONTOUR_TABLE)
 * Indexed as CONTOUR_TABLE[glyphId][stepIdx] where glyphId is 1..16 and stepIdx is 0..15.
 * All curves are precomputed once at startup for strict O(1) runtime indexing.
 */
export const CONTOUR_TABLE: Readonly<Record<number, readonly number[]>> = Object.freeze({
  // 1: Linear Ramp Up
  1: gen16((t) => t),
  // 2: Linear Ramp Down
  2: gen16((t) => 1 - t),
  // 3: Exponential Decay / Gentle Fall
  3: gen16((t) => Math.pow(1 - t, 1.85)),
  // 4: Arch (Convex Parabolic Dome)
  4: gen16((t) => Math.sin(t * Math.PI)),
  // 5: Bowl (Concave Valley)
  5: gen16((t) => 1 - Math.sin(t * Math.PI)),
  // 6: Sine Wave (1 full cycle)
  6: gen16((t) => 0.5 + 0.5 * Math.sin(t * Math.PI * 2)),
  // 7: Stepped Staircase Up (4 plateaus)
  7: gen16((_, i) => Math.floor(i / 4) / 3),
  // 8: Stepped Staircase Down (4 plateaus)
  8: gen16((_, i) => 1 - Math.floor(i / 4) / 3),
  // 9: Sawtooth Climb (4-bar saw teeth — default Arp/Dissonance contour)
  9: gen16((_, i) => (i % 4) / 3),
  // 10: Fast Sawtooth Climb (8 teeth / rapid build)
  10: gen16((_, i) => ((i % 2) === 0 ? 0.15 : 0.95) * (0.45 + 0.55 * (i / 15))),
  // 11: Sawtooth Drop (4 descending teeth)
  11: gen16((_, i) => 1 - (i % 4) / 3),
  // 12: Triangle Wave (2 full cycles)
  12: gen16((_, i) => {
    const p = i % 8;
    return p <= 4 ? p / 4 : (8 - p) / 4;
  }),
  // 13: Square Gate (binary rhythmic alcoves)
  13: gen16((_, i) => (Math.floor(i / 2) % 2 === 0 ? 0.92 : 0.08)),
  // 14: Double Arch / M-Lobe
  14: gen16((t) => Math.abs(Math.sin(t * Math.PI * 2))),
  // 15: Double Bowl / W-Lobe
  15: gen16((t) => 1 - Math.abs(Math.sin(t * Math.PI * 2))),
  // 16: Rapid Multi-Lobe / Vibrato Ripple
  16: gen16((_, i) => 0.5 + 0.48 * Math.sin((i / 15) * Math.PI * 8)),
});

export const GLYPH_META: readonly GlyphMeta[] = Object.freeze([
  { id: 1,  name: 'Linear Climb',       shortLabel: 'LIN UP',   wallStyle: 'ramp',  svgPath: 'M 4 12 L 36 2' },
  { id: 2,  name: 'Linear Descent',     shortLabel: 'LIN DN',   wallStyle: 'ramp',  svgPath: 'M 4 2 L 36 12' },
  { id: 3,  name: 'Exponential Decay',  shortLabel: 'EXP DEC',  wallStyle: 'curve', svgPath: 'M 4 2 Q 14 11 36 12' },
  { id: 4,  name: 'Arch Dome',          shortLabel: 'ARCH',     wallStyle: 'curve', svgPath: 'M 4 12 Q 20 -2 36 12' },
  { id: 5,  name: 'Bowl Valley',        shortLabel: 'BOWL',     wallStyle: 'curve', svgPath: 'M 4 2 Q 20 16 36 2' },
  { id: 6,  name: 'Sine Wave',          shortLabel: 'SINE',     wallStyle: 'sine',  svgPath: 'M 4 7 C 12 0, 16 0, 20 7 C 24 14, 28 14, 36 7' },
  { id: 7,  name: 'Staircase Up',       shortLabel: 'STEP UP',  wallStyle: 'step',  svgPath: 'M 4 12 H 12 V 9 H 20 V 6 H 28 V 3 H 36' },
  { id: 8,  name: 'Staircase Down',     shortLabel: 'STEP DN',  wallStyle: 'step',  svgPath: 'M 4 3 H 12 V 6 H 20 V 9 H 28 V 12 H 36' },
  { id: 9,  name: 'Sawtooth Climb',     shortLabel: 'SAW UP',   wallStyle: 'saw',   svgPath: 'M 4 12 L 14 2 V 12 L 24 2 V 12 L 34 2 V 12' },
  { id: 10, name: 'Rising Saw Cascade', shortLabel: 'SAW CASC', wallStyle: 'saw',   svgPath: 'M 4 12 L 11 5 V 11 L 19 4 V 10 L 27 3 V 9 L 36 2' },
  { id: 11, name: 'Sawtooth Drop',      shortLabel: 'SAW DN',   wallStyle: 'saw',   svgPath: 'M 4 2 L 14 12 V 2 L 24 12 V 2 L 34 12' },
  { id: 12, name: 'Triangle Wave',      shortLabel: 'TRI',      wallStyle: 'tri',   svgPath: 'M 4 12 L 12 2 L 20 12 L 28 2 L 36 12' },
  { id: 13, name: 'Square Gate',        shortLabel: 'GATE',     wallStyle: 'gate',  svgPath: 'M 4 12 V 2 H 12 V 12 H 20 V 2 H 28 V 12 H 36' },
  { id: 14, name: 'Double Arch',        shortLabel: 'M-LOBE',   wallStyle: 'lobe',  svgPath: 'M 4 12 Q 12 -1 20 12 Q 28 -1 36 12' },
  { id: 15, name: 'Double Bowl',        shortLabel: 'W-LOBE',   wallStyle: 'lobe',  svgPath: 'M 4 2 Q 12 15 20 2 Q 28 15 36 2' },
  { id: 16, name: 'Multi-Lobe Ripple',  shortLabel: 'RIPPLE',   wallStyle: 'lobe',  svgPath: 'M 4 11 L 8 3 L 12 11 L 16 3 L 20 11 L 24 3 L 28 11 L 32 3 L 36 11' },
]);

/** O(1) sample into the precomputed CONTOUR_TABLE */
export function sampleContour(glyphId: number | null, stepIdx: number): number {
  if (glyphId === null) return 0.5;
  const row = CONTOUR_TABLE[glyphId];
  if (!row) return 0.5;
  const idx = ((stepIdx % STEPS) + STEPS) % STEPS;
  return row[idx];
}

/** O(1) effective modulation calculation: base blended with bipolar contour offset */
export function computeEffectiveMod(slot: Pick<ModSlot, 'base' | 'glyphId' | 'stepIdx'>): number {
  if (slot.glyphId === null) return slot.base;
  const contour = sampleContour(slot.glyphId, slot.stepIdx);
  // Modulates +/- 0.42 around base, clamped cleanly to [0, 1]
  const offset = (contour - 0.5) * 0.84;
  return Math.max(0, Math.min(1, Math.round((slot.base + offset) * 1000) / 1000));
}

export function getGlyphMeta(glyphId: number | null): GlyphMeta | null {
  if (glyphId === null || glyphId < 1 || glyphId > 16) return null;
  return GLYPH_META[glyphId - 1];
}
