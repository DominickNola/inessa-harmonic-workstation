import type {
  AltoPattern,
  BassPattern,
  DoubleBassMode,
  SopranoPattern,
  TenorPattern,
} from '../types/state';

export const BASS_PATTERN_ORDER: readonly BassPattern[] = Object.freeze([
  'PEDAL',
  'OCTAVE',
  'HABANERA',
  'OSTINATO',
  'WALK',
  'OFF',
]);

export const TENOR_PATTERN_ORDER: readonly TenorPattern[] = Object.freeze([
  'SUSTAIN',
  'STRIDE',
  'PULSE',
  'ALBERTI',
  'OFF',
]);

export const ALTO_PATTERN_ORDER: readonly AltoPattern[] = Object.freeze([
  'SUSTAIN',
  'OFFBEAT',
  'COUNTER',
  'TREMOLO',
  'OFF',
]);

export const SOPRANO_PATTERN_ORDER: readonly SopranoPattern[] = Object.freeze([
  'HOLD',
  'CONTOUR',
  'BACH',
  'MOZART',
  'BEETHOVEN',
  'CHOPIN',
  'SCHUBERT',
  'SCHUMANN',
  'BRAHMS',
  'LISZT',
  'WAGNER',
  'BERLIOZ',
  'DEBUSSY',
  'RAVEL',
  'SATIE',
  'RACH',
  'GLASS',
  'OFF',
]);

export interface OrchestrationCombo {
  readonly num: number;
  readonly shortName: string;
  readonly description: string;
  readonly bass: BassPattern;
  readonly tenor: TenorPattern;
  readonly alto: AltoPattern;
  readonly soprano: SopranoPattern;
  readonly doubleBass: DoubleBassMode;
  readonly pianoTone: 'grand' | 'felt';
  readonly arpGlyphId?: number;
}

export const ORCHESTRATION_COMBOS: readonly OrchestrationCombo[] = Object.freeze([
  {
    num: 1,
    shortName: 'CHORALE',
    description: 'Pure 4-Part Burstein & Straus SATB Chorale (Grand)',
    bass: 'PEDAL',
    tenor: 'SUSTAIN',
    alto: 'SUSTAIN',
    soprano: 'HOLD',
    doubleBass: 'OFF',
    pianoTone: 'grand',
  },
  {
    num: 2,
    shortName: 'BAROQUE',
    description: 'Walking 8vb Bass + Stride Tenor + Offbeat Alto + Mozart Galant',
    bass: 'WALK',
    tenor: 'STRIDE',
    alto: 'OFFBEAT',
    soprano: 'MOZART',
    doubleBass: '8VB',
    pianoTone: 'grand',
  },
  {
    num: 3,
    shortName: 'MOONLIGHT',
    description: 'Nocturnal Beethoven Storm over 8vb Pedal & Felt Grand',
    bass: 'PEDAL',
    tenor: 'SUSTAIN',
    alto: 'OFFBEAT',
    soprano: 'BEETHOVEN',
    doubleBass: '8VB',
    pianoTone: 'felt',
  },
  {
    num: 4,
    shortName: 'IMPRESSN',
    description: 'Debussy Arabesque Wash + Arco Habanera Bass + Counter Alto (Felt)',
    bass: 'HABANERA',
    tenor: 'SUSTAIN',
    alto: 'COUNTER',
    soprano: 'DEBUSSY',
    doubleBass: 'ARCO',
    pianoTone: 'felt',
  },
  {
    num: 5,
    shortName: 'TRISTAN',
    description: 'Operatic Wagner Chromatic Surge + Arco Contrabass + Alto Tremolo',
    bass: 'PEDAL',
    tenor: 'PULSE',
    alto: 'TREMOLO',
    soprano: 'WAGNER',
    doubleBass: 'ARCO',
    pianoTone: 'grand',
  },
  {
    num: 6,
    shortName: 'GALLOP',
    description: 'Berlioz Idée Fixe Gallop + Driving Octave 8vb Bass + Stride',
    bass: 'OCTAVE',
    tenor: 'STRIDE',
    alto: 'OFFBEAT',
    soprano: 'BERLIOZ',
    doubleBass: '8VB',
    pianoTone: 'grand',
  },
  {
    num: 7,
    shortName: 'CINEMA',
    description: 'IMAX Thriller Ostinato + Arco Contrabass + Sawtooth Contour Arp',
    bass: 'OSTINATO',
    tenor: 'PULSE',
    alto: 'TREMOLO',
    soprano: 'CONTOUR',
    doubleBass: 'ARCO',
    pianoTone: 'grand',
    arpGlyphId: 9,
  },
  {
    num: 8,
    shortName: '2-PART',
    description: 'Outer-Voice Counterpoint X-Ray (Walking Bass + Mozart Soprano only)',
    bass: 'WALK',
    tenor: 'OFF',
    alto: 'OFF',
    soprano: 'MOZART',
    doubleBass: '8VB',
    pianoTone: 'grand',
  },
  {
    num: 9,
    shortName: 'NOCTURNE',
    description: 'Intimate Chopin Felt Stride (Octave 8vb + Stride + Counter Alto)',
    bass: 'OCTAVE',
    tenor: 'STRIDE',
    alto: 'COUNTER',
    soprano: 'HOLD',
    doubleBass: '8VB',
    pianoTone: 'felt',
  },
  {
    num: 10,
    shortName: 'CHAMBER',
    description: 'Interlocking Quartet Weave (Arco Habanera + Alberti + Tremolo + Debussy)',
    bass: 'HABANERA',
    tenor: 'ALBERTI',
    alto: 'TREMOLO',
    soprano: 'DEBUSSY',
    doubleBass: 'ARCO',
    pianoTone: 'grand',
  },
]);

// Numeric pattern codes for zero-string audio-thread dispatch
export const enum BassPatternCode { PEDAL = 0, OCTAVE = 1, HABANERA = 2, OSTINATO = 3, WALK = 4, OFF = 5 }
export const enum TenorPatternCode { SUSTAIN = 0, STRIDE = 1, PULSE = 2, ALBERTI = 3, OFF = 4 }
export const enum AltoPatternCode { SUSTAIN = 0, OFFBEAT = 1, COUNTER = 2, TREMOLO = 3, OFF = 4 }
export const enum DoubleBassCode { OFF = 0, OCT8VB = 1, ARCO = 2 }

export function encodeBassPattern(p: BassPattern): number {
  return BASS_PATTERN_ORDER.indexOf(p);
}
export function encodeTenorPattern(p: TenorPattern): number {
  return TENOR_PATTERN_ORDER.indexOf(p);
}
export function encodeAltoPattern(p: AltoPattern): number {
  return ALTO_PATTERN_ORDER.indexOf(p);
}
export function encodeDoubleBass(m: DoubleBassMode): number {
  return m === '8VB' ? DoubleBassCode.OCT8VB : m === 'ARCO' ? DoubleBassCode.ARCO : DoubleBassCode.OFF;
}

/**
 * Fixed-layout pre-allocated event slot for Zero-Allocation real-time audio ticks.
 * Direct 1-to-1 mirror of C++20 `struct SatbVoiceSlot { uint8_t ch; uint8_t notes[2]; uint8_t count; ... }`.
 */
export interface SatbVoiceScratchSlot {
  midiChannel: number;  // 0-based: 1=B, 2=T, 3=A, 4=S
  readonly notes: Uint8Array; // Fixed 2 bytes (enough for note + 8vb sub or 5th ext)
  noteCount: number;    // 1 or 2
  durSixteenths: number;
  velocity: number;
  triggerArco: number;  // 0 | 1
}

export interface SatbScratchBlock {
  readonly slots: readonly [
    SatbVoiceScratchSlot,
    SatbVoiceScratchSlot,
    SatbVoiceScratchSlot,
    SatbVoiceScratchSlot,
  ];
  count: number; // 0..4 active voice events on this 16th subdiv
}

function makeSlot(): SatbVoiceScratchSlot {
  return {
    midiChannel: 1,
    notes: new Uint8Array(2),
    noteCount: 0,
    durSixteenths: 4,
    velocity: 90,
    triggerArco: 0,
  };
}

export function createSatbScratchBlock(): SatbScratchBlock {
  return {
    slots: [makeSlot(), makeSlot(), makeSlot(), makeSlot()],
    count: 0,
  };
}

const DEFAULT_SATB_SCRATCH = createSatbScratchBlock();

function satbEmit1(
  out: SatbScratchBlock,
  ch: number,
  n0: number,
  dur: number,
  vel: number,
  arco = 0
): void {
  const s = out.slots[out.count++];
  s.midiChannel = ch;
  s.notes[0] = n0;
  s.noteCount = 1;
  s.durSixteenths = dur;
  s.velocity = vel;
  s.triggerArco = arco;
}

function satbEmit2(
  out: SatbScratchBlock,
  ch: number,
  n0: number,
  n1: number,
  dur: number,
  vel: number,
  arco = 0
): void {
  const s = out.slots[out.count++];
  s.midiChannel = ch;
  s.notes[0] = n0;
  s.notes[1] = n1;
  s.noteCount = n0 === n1 ? 1 : 2;
  s.durSixteenths = dur;
  s.velocity = vel;
  s.triggerArco = arco;
}

function satbEmitBassWithSub(
  out: SatbScratchBlock,
  doubleBassCode: number,
  note: number,
  dur: number,
  vel: number,
  arcoFlag: number
): void {
  if (doubleBassCode === DoubleBassCode.OCT8VB) {
    const low = note - 12 >= 24 ? note - 12 : note;
    satbEmit2(out, 1, low, note, dur, vel, arcoFlag);
  } else {
    satbEmit1(out, 1, note, dur, vel, arcoFlag);
  }
}

const DURATION_FRACTION_LABELS: readonly string[] = Object.freeze([
  '1/16', '1/8', '3/16', '1/4',
  '5/16', '3/8', '7/16', '1/2',
  '9/16', '5/8', '11/16', '3/4',
  '13/16', '7/8', '15/16', '1/1',
]);

/** Maps normalized 0..1 DURATION knob value to 1..16 sixteenth-note subdivisions (zero allocations) */
export function durationRatioToSixteenths(durationRatio: number): number {
  const clamped = durationRatio < 0 ? 0 : durationRatio > 1 ? 1 : durationRatio;
  const s = Math.round(clamped * 16);
  return s < 1 ? 1 : s > 16 ? 16 : s;
}

/** Musical fractional note length + percent readout (e.g. "1/16 · 6%", "1/4 · 25%", "11/16 · 70%", "1/1 · 100%") */
export function formatDurationLabel(durationRatio: number): string {
  const clamped = durationRatio < 0 ? 0 : durationRatio > 1 ? 1 : durationRatio;
  const s = durationRatioToSixteenths(clamped);
  const pct = Math.max(6, Math.round(clamped * 100));
  return `${DURATION_FRACTION_LABELS[s - 1]} · ${pct}%`;
}

/**
 * Zero-Allocation O(1) 4-Voice SATB Register Rhythm Evaluator.
 * Writes directly into pre-allocated `out` (`SatbScratchBlock`) — ZERO heap allocations,
 * ZERO closures, ZERO `.push()`, ZERO object creation on every 16th-note audio tick!
 */
export function evaluateSatbSubdivZeroAlloc(
  subdiv: number,
  voicingMidi: ArrayLike<number>,
  voicingCount: number,
  nextBarBassMidi: number,
  bassCode: number,
  tenorCode: number,
  altoCode: number,
  sopranoHoldActive: boolean,
  doubleBassCode: number,
  durationRatio: number,
  out: SatbScratchBlock = DEFAULT_SATB_SCRATCH
): SatbScratchBlock {
  out.count = 0;
  if (voicingCount === 0) return out;

  const bass = voicingMidi[0];
  const tenor = voicingMidi[voicingCount > 1 ? 1 : 0];
  const alto = voicingMidi[voicingCount > 2 ? 2 : voicingCount - 1];
  const sop = voicingMidi[voicingCount - 1];
  const sub8vb = bass - 12 >= 24 ? bass - 12 : bass;
  const barHold16 = durationRatioToSixteenths(durationRatio);
  const bassHold16 = barHold16 <= 2 ? barHold16 : barHold16 * 1.04;
  const isArco = doubleBassCode === DoubleBassCode.ARCO ? 1 : 0;

  // 1. BASS (Ch 2)
  if (bassCode !== BassPatternCode.OFF) {
    if (bassCode === BassPatternCode.PEDAL) {
      if (subdiv === 0) satbEmitBassWithSub(out, doubleBassCode, bass, bassHold16, 92, isArco);
    } else if (bassCode === BassPatternCode.OCTAVE) {
      if ((subdiv & 1) === 0) {
        const isLow = (subdiv & 3) === 0;
        satbEmit1(out, 1, isLow ? sub8vb : bass, isLow ? 1.85 : 1.55, isLow ? 96 : 80, subdiv === 0 ? isArco : 0);
      }
    } else if (bassCode === BassPatternCode.HABANERA) {
      const fifth = tenor < bass + 7 ? tenor : bass + 7;
      if (subdiv === 0) satbEmitBassWithSub(out, doubleBassCode, bass, 5.4, 98, isArco);
      else if (subdiv === 6) satbEmit1(out, 1, fifth, 1.8, 82, 0);
      else if (subdiv === 8) satbEmit1(out, 1, bass, 3.4, 90, 0);
      else if (subdiv === 12) satbEmit1(out, 1, fifth, 3.2, 84, 0);
    } else if (bassCode === BassPatternCode.OSTINATO) {
      if ((subdiv & 1) === 0) {
        const accented = subdiv === 0 || subdiv === 6 || subdiv === 12;
        if (accented) {
          satbEmitBassWithSub(out, doubleBassCode, bass, 1.6, 100, subdiv === 0 ? isArco : 0);
        } else {
          satbEmit1(out, 1, sub8vb, 1.2, 76, subdiv === 8 ? isArco : 0);
        }
      }
    } else if (bassCode === BassPatternCode.WALK) {
      if (subdiv === 0) {
        satbEmitBassWithSub(out, doubleBassCode, bass, 3.7, 94, isArco);
      } else if (subdiv === 4) {
        const step2 = tenor - 12 >= bass ? tenor - 12 : bass + 3;
        satbEmit1(out, 1, step2 < 28 ? 28 : step2, 3.6, 82, 0);
      } else if (subdiv === 8) {
        const step3 = bass + 7;
        satbEmit1(out, 1, step3 < 28 ? 28 : step3, 3.6, 86, 0);
      } else if (subdiv === 12) {
        const dir = nextBarBassMidi >= bass ? -1 : 1;
        let approach = nextBarBassMidi + dir;
        if (approach < 26) approach = 26;
        if (approach > 58) approach = 58;
        satbEmit1(out, 1, approach, 3.6, 88, 0);
      }
    }
  }

  // 2. TENOR (Ch 3)
  if (tenorCode !== TenorPatternCode.OFF) {
    if (tenorCode === TenorPatternCode.SUSTAIN) {
      if (subdiv === 0) satbEmit1(out, 2, tenor, barHold16, 78);
    } else if (tenorCode === TenorPatternCode.STRIDE) {
      if (subdiv === 4 || subdiv === 12) satbEmit1(out, 2, tenor, 3.1, 82);
    } else if (tenorCode === TenorPatternCode.PULSE) {
      if ((subdiv & 3) === 0) satbEmit1(out, 2, tenor, 2.8, subdiv === 0 || subdiv === 8 ? 82 : 70);
    } else if (tenorCode === TenorPatternCode.ALBERTI) {
      if ((subdiv & 1) === 0) {
        const n = (subdiv & 3) === 0 ? tenor : alto < tenor + 4 ? alto : tenor + 4;
        satbEmit1(out, 2, n, 1.65, 74);
      }
    }
  }

  // 3. ALTO (Ch 4)
  if (altoCode !== AltoPatternCode.OFF) {
    if (altoCode === AltoPatternCode.SUSTAIN) {
      if (subdiv === 0) satbEmit1(out, 3, alto, barHold16, 78);
    } else if (altoCode === AltoPatternCode.OFFBEAT) {
      if ((subdiv & 3) === 2) satbEmit1(out, 3, alto, 1.8, 76);
    } else if (altoCode === AltoPatternCode.COUNTER) {
      if (subdiv === 4 || subdiv === 10) satbEmit1(out, 3, alto, 4.5, 80);
    } else if (altoCode === AltoPatternCode.TREMOLO) {
      if ((subdiv & 1) === 0) satbEmit1(out, 3, (subdiv & 3) === 0 ? alto : tenor, 1.75, 72);
    }
  }

  // 4. SOPRANO HOLD (Ch 5; CONTOUR/COMPOSERS run on dedicated Arp engine)
  if (sopranoHoldActive && subdiv === 0) {
    if (voicingCount >= 5) {
      satbEmit2(out, 4, voicingMidi[3], voicingMidi[4], barHold16, 92);
    } else {
      satbEmit1(out, 4, sop, barHold16, 92);
    }
  }

  return out;
}

/**
 * True whenever the user has engaged any rhythmic SATB pattern (`HABANERA`, `WALK`, `ALBERTI`,
 * `OFFBEAT`, `COMBO`, etc.) OR muted/changed any voice away from straight block-chord hold
 * (`B=PEDAL, T=SUSTAIN, A=SUSTAIN, S=HOLD`).
 */
export function isSatbPatternCustomized(
  bassCode: number,
  tenorCode: number,
  altoCode: number,
  sopranoHoldActive: boolean
): boolean {
  return (
    bassCode !== BassPatternCode.PEDAL ||
    tenorCode !== TenorPatternCode.SUSTAIN ||
    altoCode !== AltoPatternCode.SUSTAIN ||
    !sopranoHoldActive
  );
}

/**
 * Zero-Allocation O(1) Sub-Bar SATB Polyrhythm Evaluator (Chunk 3B).
 * Evaluates all 4 SATB voices directly over the live sustaining sub-bar / cross-bar chord cluster
 * produced by Harmonic Rhythm (`HOUSE`, `TECHNO`, `CADENCE`, `2× CHOR`, `3+1`, `PUSH &4`, `HALF-TM`, `GLYPH`):
 *  - Sustained/Hold voices (`PEDAL`, `SUSTAIN`, `HOLD`) articulate on every `isHarmonicOnset` with `onsetHoldSixteenths`
 *    (so `CADENCE` Beat-3 changes re-voice cleanly while `HALF-TM` 2-bar holds sustain without double-striking).
 *  - Rhythmic voices (`OCTAVE`, `HABANERA`, `OSTINATO`, `WALK`, `STRIDE`, `PULSE`, `ALBERTI`, `OFFBEAT`, `COUNTER`, `TREMOLO`)
 *    groove over the active chord cluster and clamp durations to `remainingHoldSixteenths` so rests & `TECHNO` Beat-4 Drop
 *    Breaths remain razor-sharp!
 * Direct 1-to-1 mirror of `evaluateSatbOverSubBarZeroAlloc()` in `plugin/src/engine/SatbRhythms.h`.
 */
export function evaluateSatbOverSubBarZeroAlloc(
  subdiv: number,
  voicingMidi: ArrayLike<number>,
  voicingCount: number,
  nextBarBassMidi: number,
  bassCode: number,
  tenorCode: number,
  altoCode: number,
  sopranoHoldActive: boolean,
  doubleBassCode: number,
  isHarmonicOnset: boolean,
  onsetHoldSixteenths: number,
  remainingHoldSixteenths: number,
  out: SatbScratchBlock = DEFAULT_SATB_SCRATCH
): SatbScratchBlock {
  out.count = 0;
  if (voicingCount <= 0) return out;

  const sub = subdiv & 15;
  const bass = voicingMidi[0];
  const tenor = voicingMidi[voicingCount > 1 ? 1 : 0];
  const alto = voicingMidi[voicingCount > 2 ? 2 : voicingCount - 1];
  const sop = voicingMidi[voicingCount - 1];
  const sub8vb = bass - 12 >= 24 ? bass - 12 : bass;
  const isArco = doubleBassCode === DoubleBassCode.ARCO ? 1 : 0;

  const onsetHold = onsetHoldSixteenths < 0.5 ? 0.5 : onsetHoldSixteenths > 32.0 ? 32.0 : onsetHoldSixteenths;
  const remHold = remainingHoldSixteenths < 0.5 ? 0.5 : remainingHoldSixteenths > 32.0 ? 32.0 : remainingHoldSixteenths;
  const clampDur = (d: number): number => (d < remHold ? d : remHold);

  // 1. BASS (Ch 2)
  if (bassCode !== BassPatternCode.OFF) {
    if (bassCode === BassPatternCode.PEDAL) {
      if (isHarmonicOnset) {
        satbEmitBassWithSub(out, doubleBassCode, bass, onsetHold, 92, isArco);
      }
    } else if (bassCode === BassPatternCode.OCTAVE) {
      if ((sub & 1) === 0) {
        const isLow = (sub & 3) === 0;
        satbEmit1(out, 1, isLow ? sub8vb : bass, clampDur(isLow ? 1.85 : 1.55), isLow ? 96 : 80, sub === 0 ? isArco : 0);
      }
    } else if (bassCode === BassPatternCode.HABANERA) {
      const fifth = tenor < bass + 7 ? tenor : bass + 7;
      if (sub === 0) satbEmitBassWithSub(out, doubleBassCode, bass, clampDur(5.4), 98, isArco);
      else if (sub === 6) satbEmit1(out, 1, fifth, clampDur(1.8), 82, 0);
      else if (sub === 8) satbEmit1(out, 1, bass, clampDur(3.4), 90, 0);
      else if (sub === 12) satbEmit1(out, 1, fifth, clampDur(3.2), 84, 0);
    } else if (bassCode === BassPatternCode.OSTINATO) {
      if ((sub & 1) === 0) {
        const accented = sub === 0 || sub === 6 || sub === 12;
        if (accented) {
          satbEmitBassWithSub(out, doubleBassCode, bass, clampDur(1.6), 100, sub === 0 ? isArco : 0);
        } else {
          satbEmit1(out, 1, sub8vb, clampDur(1.2), 76, sub === 8 ? isArco : 0);
        }
      }
    } else if (bassCode === BassPatternCode.WALK) {
      if (sub === 0) {
        satbEmitBassWithSub(out, doubleBassCode, bass, clampDur(3.7), 94, isArco);
      } else if (sub === 4) {
        const step2 = tenor - 12 >= bass ? tenor - 12 : bass + 3;
        satbEmit1(out, 1, step2 < 28 ? 28 : step2, clampDur(3.6), 82, 0);
      } else if (sub === 8) {
        if (isHarmonicOnset) {
          satbEmitBassWithSub(out, doubleBassCode, bass, clampDur(3.7), 92, isArco);
        } else {
          const step3 = bass + 7;
          satbEmit1(out, 1, step3 < 28 ? 28 : step3, clampDur(3.6), 86, 0);
        }
      } else if (sub === 12) {
        if (isHarmonicOnset) {
          satbEmitBassWithSub(out, doubleBassCode, bass, clampDur(3.6), 90, 0);
        } else {
          const dir = nextBarBassMidi >= bass ? -1 : 1;
          let approach = nextBarBassMidi + dir;
          if (approach < 26) approach = 26;
          if (approach > 58) approach = 58;
          satbEmit1(out, 1, approach, clampDur(3.6), 88, 0);
        }
      }
    }
  }

  // 2. TENOR (Ch 3)
  if (tenorCode !== TenorPatternCode.OFF) {
    if (tenorCode === TenorPatternCode.SUSTAIN) {
      if (isHarmonicOnset) satbEmit1(out, 2, tenor, onsetHold, 78);
    } else if (tenorCode === TenorPatternCode.STRIDE) {
      if (sub === 4 || sub === 12) satbEmit1(out, 2, tenor, clampDur(3.1), 82);
    } else if (tenorCode === TenorPatternCode.PULSE) {
      if ((sub & 3) === 0) satbEmit1(out, 2, tenor, clampDur(2.8), sub === 0 || sub === 8 ? 82 : 70);
    } else if (tenorCode === TenorPatternCode.ALBERTI) {
      if ((sub & 1) === 0) {
        const n = (sub & 3) === 0 ? tenor : alto < tenor + 4 ? alto : tenor + 4;
        satbEmit1(out, 2, n, clampDur(1.65), 74);
      }
    }
  }

  // 3. ALTO (Ch 4)
  if (altoCode !== AltoPatternCode.OFF) {
    if (altoCode === AltoPatternCode.SUSTAIN) {
      if (isHarmonicOnset) satbEmit1(out, 3, alto, onsetHold, 78);
    } else if (altoCode === AltoPatternCode.OFFBEAT) {
      if ((sub & 3) === 2) satbEmit1(out, 3, alto, clampDur(1.8), 76);
    } else if (altoCode === AltoPatternCode.COUNTER) {
      if (sub === 4 || sub === 10) satbEmit1(out, 3, alto, clampDur(4.5), 80);
    } else if (altoCode === AltoPatternCode.TREMOLO) {
      if ((sub & 1) === 0) satbEmit1(out, 3, (sub & 3) === 0 ? alto : tenor, clampDur(1.75), 72);
    }
  }

  // 4. SOPRANO HOLD (Ch 5; CONTOUR/COMPOSERS run on dedicated Arp engine)
  if (sopranoHoldActive && isHarmonicOnset) {
    if (voicingCount >= 5) {
      satbEmit2(out, 4, voicingMidi[3], voicingMidi[4], onsetHold, 92);
    } else {
      satbEmit1(out, 4, sop, onsetHold, 92);
    }
  }

  return out;
}
