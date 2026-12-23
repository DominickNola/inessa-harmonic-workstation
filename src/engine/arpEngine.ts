import { sampleContour } from './contourTable';

export interface ArpStepProjection {
  readonly stepIdx: number;
  readonly midi: number | null;
  readonly velocity: number;
  readonly normY: number; // 0..1 normalized pitch position for OLED preview
}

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
 * O(1) single-step arp evaluation using CONTOUR_TABLE[glyphId][stepIdx].
 * Zero loops over graphs or heuristics — direct array index into the active SATB pool.
 */
export function evaluateArpStepO1(params: {
  voicingMidi: readonly number[];
  glyphId: number;
  stepIdx: number;
  spread: number;
  dissonance: number;
}): ArpStepProjection {
  const { voicingMidi, glyphId, stepIdx, spread, dissonance } = params;
  const pool = buildArpPool(voicingMidi, spread);
  const norm = sampleContour(glyphId, stepIdx);

  // Square gate (Glyph 13) creates rhythmic rests on low gate troughs
  if (glyphId === 13 && norm < 0.2 && stepIdx % 2 === 1) {
    return { stepIdx, midi: null, velocity: 0, normY: 0 };
  }

  const idx = Math.min(pool.length - 1, Math.max(0, Math.round(norm * (pool.length - 1))));
  let midi = pool[idx];

  // Subtle chromatic upper neighbor / tension spark when dissonance is pushed near max on peak steps
  if (dissonance > 0.85 && norm > 0.88 && stepIdx % 4 === 3) {
    midi = Math.min(96, midi + 1);
  }

  const velocity = Math.round(78 + norm * 38);
  return {
    stepIdx,
    midi,
    velocity,
    normY: norm,
  };
}

/** Precomputes all 16 arp preview dots for the OLED Arpeggiator Pattern Mode */
export function projectArpPattern16(
  voicingMidi: readonly number[],
  glyphId: number,
  spread: number,
  dissonance: number
): readonly ArpStepProjection[] {
  const out: ArpStepProjection[] = new Array(16);
  for (let i = 0; i < 16; i++) {
    out[i] = evaluateArpStepO1({
      voicingMidi,
      glyphId,
      stepIdx: i,
      spread,
      dissonance,
    });
  }
  return Object.freeze(out);
}
