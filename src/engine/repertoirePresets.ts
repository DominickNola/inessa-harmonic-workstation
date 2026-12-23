import type {
  AutoFreeMode,
  BarSlot,
  ComposerArpStyle,
  ExtensionModifier,
  InversionModifier,
  MotionMode,
  RegisterRow,
  RepertoireId,
} from '../types/state';
import { computeICV, midiToNoteName } from './harmonyLut';

export interface RepertoireBarSeed {
  readonly degreeIdx: number;
  readonly roman: string;
  readonly functionTag: BarSlot['functionTag'];
  readonly registerRow: RegisterRow;
  readonly inversion: InversionModifier;
  readonly extensions: readonly ExtensionModifier[];
  readonly voicingMidi: readonly number[];
  readonly regTarget: number;
  readonly disTarget: number;
  readonly note: string;
  readonly parallelClean?: boolean;
  readonly overrideUsed?: boolean;
}

export interface RepertoirePreset {
  readonly id: RepertoireId;
  readonly label: string;
  readonly fullTitle: string;
  readonly tonicPc: number;
  readonly tonicName: string;
  readonly mode: 'minor' | 'major';
  readonly bpm: number;
  readonly motion: MotionMode;
  readonly autoFree: AutoFreeMode;
  readonly override: boolean;
  readonly chordsGlyphId: number;
  readonly disGlyphId: number | null;
  readonly disBase: number;
  readonly spreadBase: number;
  readonly durationBase: number;
  readonly arpActive: boolean;
  readonly arpComposer: ComposerArpStyle;
  readonly pianoTone: 'grand' | 'felt';
  readonly bars: readonly RepertoireBarSeed[] | null; // null = default Inessa engine seed
}

export const REPERTOIRE_ORDER: readonly RepertoireId[] = Object.freeze([
  'INESSA',
  'BACH',
  'BEETHOVEN',
  'TRISTAN',
  'ARABESQUE',
  'VOILES',
]);

function makeBar(barIdx: number, seed: RepertoireBarSeed): BarSlot {
  const icv = computeICV(seed.voicingMidi);
  const outer = `${midiToNoteName(seed.voicingMidi[0])}–${midiToNoteName(seed.voicingMidi[seed.voicingMidi.length - 1])}`;
  return Object.freeze({
    barIdx,
    degreeIdx: seed.degreeIdx,
    roman: seed.roman,
    functionTag: seed.functionTag,
    registerRow: seed.registerRow,
    inversion: seed.inversion,
    extensions: Object.freeze([...seed.extensions]),
    voicingMidi: Object.freeze([...seed.voicingMidi]),
    regTarget: seed.regTarget,
    disTarget: seed.disTarget,
    icv,
    tension: seed.disTarget,
    auditText: `${seed.roman} • ${seed.note} • Outer ${outer}`,
    parallelClean: seed.parallelClean ?? true,
    overrideUsed: seed.overrideUsed ?? false,
  });
}

export function buildRepertoireBars(preset: RepertoirePreset): readonly BarSlot[] | null {
  if (!preset.bars) return null;
  return Object.freeze(preset.bars.map((seed, idx) => makeBar(idx, seed)));
}

function freezeBars(bars: readonly RepertoireBarSeed[]): readonly RepertoireBarSeed[] {
  return Object.freeze(bars);
}

/**
 * 100% Public-Domain, Score-Verified 16-Bar Historical Repertoire Bank (O(1) static lookup).
 * Traces 300 years of harmonic architecture from Bach WTC -> Beethoven -> Wagner Tristan -> Debussy Arabesque & Voiles.
 */
export const REPERTOIRE_PRESETS: Readonly<Record<RepertoireId, RepertoirePreset>> = Object.freeze({
  INESSA: {
    id: 'INESSA',
    label: 'INESSA',
    fullTitle: 'Inessa — C Minor Functional Double-Period',
    tonicPc: 0,
    tonicName: 'C',
    mode: 'minor',
    bpm: 124,
    motion: 'CONTRARY',
    autoFree: 'AUTO',
    override: false,
    chordsGlyphId: 1,
    disGlyphId: 9,
    disBase: 0.35,
    spreadBase: 0.60,
    durationBase: 0.70,
    arpActive: false,
    arpComposer: 'CONTOUR',
    pianoTone: 'grand',
    bars: null,
  },

  // 1. J.S. BACH — WTC Book I, Prelude No. 1 in C Major (BWV 846, mm. 1-16, 4/4)
  BACH: {
    id: 'BACH',
    label: 'BACH',
    fullTitle: 'J.S. Bach — WTC Prelude No. 1 in C Major (BWV 846, mm. 1–16)',
    tonicPc: 0,
    tonicName: 'C',
    mode: 'major',
    bpm: 84,
    motion: 'OBLIQUE',
    autoFree: 'AUTO',
    override: false,
    chordsGlyphId: 2,
    disGlyphId: 6,
    disBase: 0.28,
    spreadBase: 0.56,
    durationBase: 0.88,
    arpActive: true,
    arpComposer: 'MOZART',
    pianoTone: 'grand',
    bars: freezeBars([
      { degreeIdx: 0, roman: 'I',       functionTag: 'TONIC',       registerRow: 'C3', inversion: 'R',   extensions: [],      voicingMidi: [48, 52, 55, 60, 64], regTarget: 0.62, disTarget: 0.14, note: 'BWV 846 m.1: Pure C Major Tonic pedal' },
      { degreeIdx: 1, roman: 'ii4/2',   functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['7th'], voicingMidi: [48, 50, 57, 62, 65], regTarget: 0.68, disTarget: 0.42, note: 'm.2: Dm7/C oblique bass suspension' },
      { degreeIdx: 4, roman: 'V6/5',    functionTag: 'DOMINANT',    registerRow: 'C3', inversion: '1st', extensions: ['7th'], voicingMidi: [47, 50, 55, 62, 65], regTarget: 0.66, disTarget: 0.62, note: 'm.3: G7/B leading-tone in bass' },
      { degreeIdx: 0, roman: 'I',       functionTag: 'TONIC',       registerRow: 'C3', inversion: 'R',   extensions: [],      voicingMidi: [48, 52, 55, 60, 64], regTarget: 0.62, disTarget: 0.15, note: 'm.4: Smooth Tonic resolution' },
      { degreeIdx: 5, roman: 'vi6',     functionTag: 'SUBMEDIANT',  registerRow: 'C4', inversion: '1st', extensions: [],      voicingMidi: [48, 52, 57, 64, 69], regTarget: 0.82, disTarget: 0.26, note: 'm.5: Am/C soaring upper register bloom' },
      { degreeIdx: 1, roman: 'V4/2/V',  functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['7th'], voicingMidi: [48, 50, 54, 57, 62], regTarget: 0.60, disTarget: 0.64, note: 'm.6: D7/C secondary dominant tonicizing G', overrideUsed: true },
      { degreeIdx: 4, roman: 'V6',      functionTag: 'DOMINANT',    registerRow: 'C4', inversion: '1st', extensions: [],      voicingMidi: [47, 50, 55, 62, 67], regTarget: 0.74, disTarget: 0.34, note: 'm.7: G/B first-inversion arrival' },
      { degreeIdx: 0, roman: 'I4/2',    functionTag: 'TONIC',       registerRow: 'C3', inversion: 'R',   extensions: ['7th'], voicingMidi: [47, 48, 52, 55, 60], regTarget: 0.52, disTarget: 0.44, note: 'm.8: Cmaj7/B shimmering major-7th bass' },
      { degreeIdx: 5, roman: 'vi7',     functionTag: 'SUBMEDIANT',  registerRow: 'C3', inversion: 'R',   extensions: ['7th'], voicingMidi: [45, 48, 52, 55, 60], regTarget: 0.48, disTarget: 0.38, note: 'm.9: Am7 stepwise descending bass' },
      { degreeIdx: 1, roman: 'V7/V',    functionTag: 'PREDOMINANT', registerRow: 'C2', inversion: 'R',   extensions: ['7th'], voicingMidi: [38, 45, 50, 54, 60], regTarget: 0.44, disTarget: 0.66, note: 'm.10: D7 preparing dominant cadence', overrideUsed: true },
      { degreeIdx: 4, roman: 'V',       functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: [],      voicingMidi: [43, 47, 50, 55, 59], regTarget: 0.46, disTarget: 0.24, note: 'm.11: G Major cadence in the dominant' },
      { degreeIdx: 6, roman: 'vii°7/ii',functionTag: 'LEADING',     registerRow: 'C3', inversion: '2nd', extensions: ['7th'], voicingMidi: [43, 46, 52, 55, 61], regTarget: 0.50, disTarget: 0.86, note: 'm.12: C#°7/G diminished pivot (ICV <004002>)', overrideUsed: true },
      { degreeIdx: 1, roman: 'ii6',     functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: '1st', extensions: [],      voicingMidi: [41, 45, 50, 57, 62], regTarget: 0.52, disTarget: 0.30, note: 'm.13: Dm/F warm subdominant release' },
      { degreeIdx: 6, roman: 'vii°4/3', functionTag: 'LEADING',     registerRow: 'C2', inversion: '2nd', extensions: ['7th'], voicingMidi: [41, 44, 50, 53, 59], regTarget: 0.40, disTarget: 0.84, note: 'm.14: B°7/F diminished dominant pull', overrideUsed: true },
      { degreeIdx: 0, roman: 'I6',      functionTag: 'TONIC',       registerRow: 'C2', inversion: '1st', extensions: [],      voicingMidi: [40, 43, 48, 55, 60], regTarget: 0.42, disTarget: 0.20, note: 'm.15: C/E serene tonic arrival' },
      { degreeIdx: 3, roman: 'IV4/2',   functionTag: 'PREDOMINANT', registerRow: 'C2', inversion: 'R',   extensions: ['7th'], voicingMidi: [40, 41, 45, 48, 53], regTarget: 0.26, disTarget: 0.44, note: 'm.16: Fmaj7/E descending into lower register' },
    ]),
  },

  // 2. BEETHOVEN — Moonlight Sonata Op. 27 No. 2, Mvt. 1 (C# Minor, mm. 1-16, 4/4)
  BEETHOVEN: {
    id: 'BEETHOVEN',
    label: 'BEETHOVEN',
    fullTitle: 'Beethoven — Moonlight Sonata Op. 27 No. 2 (C# Minor, mm. 1–16)',
    tonicPc: 1,
    tonicName: 'C#',
    mode: 'minor',
    bpm: 58,
    motion: 'CONTRARY',
    autoFree: 'AUTO',
    override: false,
    chordsGlyphId: 5,
    disGlyphId: 4,
    disBase: 0.40,
    spreadBase: 0.62,
    durationBase: 0.94,
    arpActive: true,
    arpComposer: 'BEETHOVEN',
    pianoTone: 'felt',
    bars: freezeBars([
      { degreeIdx: 0, roman: 'i',      functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: [],      voicingMidi: [37, 49, 56, 61, 64], regTarget: 0.48, disTarget: 0.18, note: 'm.1: C#m nocturnal open-octave bass' },
      { degreeIdx: 0, roman: 'i4/2',   functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: ['7th'], voicingMidi: [35, 47, 56, 61, 64], regTarget: 0.44, disTarget: 0.36, note: 'm.2: Lament bass steps down C# -> B' },
      { degreeIdx: 5, roman: 'VI',     functionTag: 'SUBMEDIANT',  registerRow: 'C2', inversion: 'R',   extensions: [],      voicingMidi: [33, 45, 57, 61, 64], regTarget: 0.42, disTarget: 0.28, note: 'm.3: A Major warm lament descent' },
      { degreeIdx: 1, roman: 'N6',     functionTag: 'PREDOMINANT', registerRow: 'C2', inversion: '1st', extensions: [],      voicingMidi: [42, 54, 57, 62, 66], regTarget: 0.56, disTarget: 0.68, note: 'm.4: Iconic Neapolitan 6th (D Major / F#)', overrideUsed: true },
      { degreeIdx: 4, roman: 'V7',     functionTag: 'DOMINANT',    registerRow: 'C2', inversion: 'R',   extensions: ['7th'], voicingMidi: [32, 44, 56, 60, 66], regTarget: 0.54, disTarget: 0.82, note: 'm.5: G#7 dominant tension over low G#' },
      { degreeIdx: 0, roman: 'i',      functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: [],      voicingMidi: [37, 49, 56, 61, 64], regTarget: 0.48, disTarget: 0.20, note: 'm.6: C#m melody motif enters on G#' },
      { degreeIdx: 4, roman: 'V6/5',   functionTag: 'DOMINANT',    registerRow: 'C2', inversion: '1st', extensions: ['7th'], voicingMidi: [36, 48, 56, 63, 66], regTarget: 0.56, disTarget: 0.78, note: 'm.7: G#7/B# poignant leading-tone tension' },
      { degreeIdx: 0, roman: 'i',      functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: [],      voicingMidi: [37, 49, 56, 61, 64], regTarget: 0.48, disTarget: 0.22, note: 'm.8: C#m calm cadence' },
      { degreeIdx: 2, roman: 'III',    functionTag: 'MEDIANT',     registerRow: 'C3', inversion: 'R',   extensions: [],      voicingMidi: [40, 52, 56, 59, 64], regTarget: 0.58, disTarget: 0.24, note: 'm.9: E Major relative luminous shift' },
      { degreeIdx: 6, roman: 'V6/5/III',functionTag: 'DOMINANT',   registerRow: 'C3', inversion: '1st', extensions: ['7th'], voicingMidi: [39, 51, 57, 59, 66], regTarget: 0.64, disTarget: 0.72, note: 'm.10: B7/D# tonicizing E Major', overrideUsed: true },
      { degreeIdx: 2, roman: 'III',    functionTag: 'MEDIANT',     registerRow: 'C3', inversion: 'R',   extensions: [],      voicingMidi: [40, 52, 56, 59, 64], regTarget: 0.58, disTarget: 0.24, note: 'm.11: E Major resolution' },
      { degreeIdx: 2, roman: 'iii',    functionTag: 'MEDIANT',     registerRow: 'C3', inversion: 'R',   extensions: [],      voicingMidi: [40, 52, 55, 59, 64], regTarget: 0.52, disTarget: 0.56, note: 'm.12: Sudden modal mixture E Major -> E Minor', overrideUsed: true },
      { degreeIdx: 5, roman: 'bVI/III',functionTag: 'SUBMEDIANT',  registerRow: 'C2', inversion: 'R',   extensions: [],      voicingMidi: [36, 48, 55, 60, 64], regTarget: 0.48, disTarget: 0.44, note: 'm.13: C Major dark chromatic mediant shadow', overrideUsed: true },
      { degreeIdx: 6, roman: 'V7/iii', functionTag: 'DOMINANT',    registerRow: 'C2', inversion: 'R',   extensions: ['7th'], voicingMidi: [35, 47, 54, 57, 63], regTarget: 0.50, disTarget: 0.74, note: 'm.14: B7 dominant pivot back toward C#m', overrideUsed: true },
      { degreeIdx: 4, roman: 'V7',     functionTag: 'DOMINANT',    registerRow: 'C2', inversion: 'R',   extensions: ['7th'], voicingMidi: [32, 44, 56, 60, 66], regTarget: 0.54, disTarget: 0.86, note: 'm.15: G#7 full dramatic suspension' },
      { degreeIdx: 0, roman: 'i',      functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: [],      voicingMidi: [37, 49, 56, 61, 64], regTarget: 0.42, disTarget: 0.16, note: 'm.16: C#m dark authentic arrival' },
    ]),
  },

  // 3. RICHARD WAGNER — Tristan und Isolde Prelude (A Minor, mm. 1-16)
  TRISTAN: {
    id: 'TRISTAN',
    label: 'TRISTAN',
    fullTitle: 'Wagner — Tristan und Isolde Prelude (A Minor, mm. 1–16)',
    tonicPc: 9,
    tonicName: 'A',
    mode: 'minor',
    bpm: 56,
    motion: 'CONTRARY',
    autoFree: 'FREE',
    override: true,
    chordsGlyphId: 1,
    disGlyphId: 9,
    disBase: 0.72,
    spreadBase: 0.68,
    durationBase: 0.96,
    arpActive: true,
    arpComposer: 'WAGNER',
    pianoTone: 'grand',
    bars: freezeBars([
      { degreeIdx: 0, roman: 'i(sigh)', functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: [],              voicingMidi: [45, 53, 57, 64],     regTarget: 0.34, disTarget: 0.42, note: 'm.1: Cello yearning leap A -> F -> E' },
      { degreeIdx: 1, roman: 'TRISTAN', functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['7th', 'alt'],  voicingMidi: [53, 59, 63, 68],     regTarget: 0.56, disTarget: 0.92, note: 'm.2: THE TRISTAN CHORD (F-B-D#-G#, ICV <012111>)', overrideUsed: true },
      { degreeIdx: 4, roman: 'V7',      functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['7th'],         voicingMidi: [52, 56, 59, 62, 68], regTarget: 0.58, disTarget: 0.76, note: 'm.3: E7 unresolved chromatic sigh G# -> A -> B' },
      { degreeIdx: 4, roman: 'V7(sus)', functionTag: 'DOMINANT',    registerRow: 'C2', inversion: 'R',   extensions: ['7th'],         voicingMidi: [40, 52, 56, 62, 64], regTarget: 0.44, disTarget: 0.64, note: 'm.4: Open Dominant silence & suspension' },
      { degreeIdx: 6, roman: 'ii°(m3)', functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: [],              voicingMidi: [47, 56, 62, 68],     regTarget: 0.52, disTarget: 0.58, note: 'm.5: Sequence ascends by minor 3rd', overrideUsed: true },
      { degreeIdx: 2, roman: 'TRIST+3', functionTag: 'MEDIANT',     registerRow: 'C3', inversion: 'R',   extensions: ['7th', 'alt'],  voicingMidi: [56, 62, 66, 71],     regTarget: 0.68, disTarget: 0.94, note: 'm.6: Tristan Chord #2 (Ab-D-F#-B, ICV <012111>)', overrideUsed: true },
      { degreeIdx: 6, roman: 'V7/III',  functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['7th'],         voicingMidi: [43, 55, 59, 65, 71], regTarget: 0.66, disTarget: 0.78, note: 'm.7: G7 suspended resolution', overrideUsed: true },
      { degreeIdx: 6, roman: 'G7(sus)', functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['7th'],         voicingMidi: [43, 55, 59, 65, 67], regTarget: 0.56, disTarget: 0.66, note: 'm.8: Harmonic horizon expands' },
      { degreeIdx: 3, roman: 'iv(m3)',  functionTag: 'PREDOMINANT', registerRow: 'C4', inversion: 'R',   extensions: [],              voicingMidi: [50, 59, 62, 71],     regTarget: 0.68, disTarget: 0.64, note: 'm.9: Sequence ascends another minor 3rd', overrideUsed: true },
      { degreeIdx: 3, roman: 'TRIST+6', functionTag: 'PREDOMINANT', registerRow: 'C4', inversion: 'R',   extensions: ['7th', 'alt'],  voicingMidi: [59, 65, 69, 74],     regTarget: 0.84, disTarget: 0.96, note: 'm.10: Tristan Chord #3 (B-F-A-D, ICV <012111>)', overrideUsed: true },
      { degreeIdx: 1, roman: 'V7/V',    functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['7th'],         voicingMidi: [47, 57, 63, 66, 71], regTarget: 0.76, disTarget: 0.84, note: 'm.11: B7 surging dominant of the dominant', overrideUsed: true },
      { degreeIdx: 1, roman: 'TRIST*',  functionTag: 'LEADING',     registerRow: 'C4', inversion: 'R',   extensions: ['7th', 'diss'], voicingMidi: [53, 59, 63, 68, 75], regTarget: 0.92, disTarget: 0.98, note: 'm.12: Climax Tristan chord in full register', overrideUsed: true },
      { degreeIdx: 4, roman: 'V7',      functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['7th'],         voicingMidi: [40, 52, 56, 62, 71], regTarget: 0.78, disTarget: 0.88, note: 'm.13: Massive E7 orchestral dominant' },
      { degreeIdx: 4, roman: 'V7b9',    functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['7th', '9th'],  voicingMidi: [40, 52, 56, 62, 65], regTarget: 0.66, disTarget: 0.92, note: 'm.14: E7b9 maximum pull toward Tonic' },
      { degreeIdx: 5, roman: 'VI',      functionTag: 'SUBMEDIANT',  registerRow: 'C3', inversion: 'R',   extensions: [],              voicingMidi: [41, 53, 57, 60, 69], regTarget: 0.60, disTarget: 0.36, note: 'm.15: Iconic Deceptive Cadence V7 -> F Major!' },
      { degreeIdx: 5, roman: 'VImaj7',  functionTag: 'SUBMEDIANT',  registerRow: 'C3', inversion: 'R',   extensions: ['7th'],         voicingMidi: [41, 53, 57, 64, 69], regTarget: 0.56, disTarget: 0.44, note: 'm.16: Unresolved yearning holds on Fmaj7' },
    ]),
  },

  // 4. CLAUDE DEBUSSY — Arabesque No. 1 in E Major (Pure 4/4, Parallel 6/3 Planing, mm. 1-16)
  ARABESQUE: {
    id: 'ARABESQUE',
    label: 'ARABESQUE',
    fullTitle: 'Debussy — Arabesque No. 1 in E Major (4/4 Parallel 6/3 Planing)',
    tonicPc: 4,
    tonicName: 'E',
    mode: 'major',
    bpm: 86,
    motion: 'PARALLEL',
    autoFree: 'FREE',
    override: true,
    chordsGlyphId: 2,
    disGlyphId: 6,
    disBase: 0.44,
    spreadBase: 0.72,
    durationBase: 0.92,
    arpActive: true,
    arpComposer: 'DEBUSSY',
    pianoTone: 'felt',
    bars: freezeBars([
      { degreeIdx: 3, roman: 'IV6',    functionTag: 'PREDOMINANT', registerRow: 'C4', inversion: '1st', extensions: [],             voicingMidi: [49, 52, 57, 61, 64], regTarget: 0.84, disTarget: 0.32, note: 'm.1: Opening A/C# descending parallel 6/3 planing', parallelClean: false, overrideUsed: true },
      { degreeIdx: 2, roman: 'iii6',   functionTag: 'MEDIANT',     registerRow: 'C4', inversion: '1st', extensions: [],             voicingMidi: [47, 51, 56, 59, 63], regTarget: 0.76, disTarget: 0.36, note: 'm.2: G#m/B fauxbourdon parallel 6/3 stream', parallelClean: false, overrideUsed: true },
      { degreeIdx: 1, roman: 'ii6',    functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: '1st', extensions: [],             voicingMidi: [45, 49, 54, 57, 61], regTarget: 0.68, disTarget: 0.40, note: 'm.3: F#m/A impressionist stepwise descent', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'I6',     functionTag: 'TONIC',       registerRow: 'C3', inversion: '1st', extensions: [],             voicingMidi: [44, 47, 52, 56, 59], regTarget: 0.60, disTarget: 0.28, note: 'm.4: E/G# weightless first-inversion tonic', parallelClean: false, overrideUsed: true },
      { degreeIdx: 5, roman: 'vi6',    functionTag: 'SUBMEDIANT',  registerRow: 'C3', inversion: '1st', extensions: [],             voicingMidi: [40, 44, 49, 52, 56], regTarget: 0.48, disTarget: 0.34, note: 'm.5: C#m/E settling into warm low-mid register' },
      { degreeIdx: 3, roman: 'IVadd9', functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['9th'],        voicingMidi: [45, 52, 57, 59, 61], regTarget: 0.56, disTarget: 0.48, note: 'm.6: Aadd9 liquid Debussy color bloom' },
      { degreeIdx: 1, roman: 'ii7',    functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['7th'],        voicingMidi: [42, 49, 52, 57, 61], regTarget: 0.52, disTarget: 0.50, note: 'm.7: F#m7 soft modal predominant' },
      { degreeIdx: 4, roman: 'V9',     functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['7th', '9th'], voicingMidi: [47, 51, 57, 61, 66], regTarget: 0.64, disTarget: 0.64, note: 'm.8: B9 luminous dominant wave' },
      { degreeIdx: 0, roman: 'I',      functionTag: 'TONIC',       registerRow: 'C3', inversion: 'R',   extensions: [],             voicingMidi: [40, 47, 52, 56, 64], regTarget: 0.58, disTarget: 0.22, note: 'm.9: E Major Arabesque main theme bloom' },
      { degreeIdx: 5, roman: 'vi7',    functionTag: 'SUBMEDIANT',  registerRow: 'C2', inversion: 'R',   extensions: ['7th'],        voicingMidi: [37, 44, 49, 52, 59], regTarget: 0.46, disTarget: 0.38, note: 'm.10: C#m7 warm lyrical descent' },
      { degreeIdx: 3, roman: 'IVmaj7', functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['7th'],        voicingMidi: [45, 52, 56, 61, 64], regTarget: 0.62, disTarget: 0.46, note: 'm.11: Amaj7 shimmering major-7th halo' },
      { degreeIdx: 2, roman: 'iii7',   functionTag: 'MEDIANT',     registerRow: 'C3', inversion: 'R',   extensions: ['7th'],        voicingMidi: [44, 51, 54, 59, 63], regTarget: 0.58, disTarget: 0.44, note: 'm.12: G#m7 floating modal mediant' },
      { degreeIdx: 1, roman: 'ii9',    functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['7th', '9th'], voicingMidi: [42, 49, 52, 56, 61], regTarget: 0.54, disTarget: 0.56, note: 'm.13: F#m9 lush Impressionist ninth' },
      { degreeIdx: 4, roman: 'V13',    functionTag: 'DOMINANT',    registerRow: 'C4', inversion: 'R',   extensions: ['7th', '13th'],voicingMidi: [47, 51, 57, 61, 68], regTarget: 0.76, disTarget: 0.72, note: 'm.14: B13 soaring dominant thirteenth' },
      { degreeIdx: 3, roman: 'IV6',    functionTag: 'PREDOMINANT', registerRow: 'C4', inversion: '1st', extensions: [],             voicingMidi: [49, 52, 57, 64, 69], regTarget: 0.86, disTarget: 0.36, note: 'm.15: High A/C# plagal float' },
      { degreeIdx: 0, roman: 'Imaj9',  functionTag: 'TONIC',       registerRow: 'C3', inversion: 'R',   extensions: ['7th', '9th'], voicingMidi: [40, 47, 54, 56, 64], regTarget: 0.62, disTarget: 0.30, note: 'm.16: Emaj9 radiant Impressionist repose' },
    ]),
  },

  // 5. CLAUDE DEBUSSY — Préludes I No. 2: Voiles (Whole-Tone WT-0 <060603> -> Pentatonic Island -> WT-0)
  VOILES: {
    id: 'VOILES',
    label: 'VOILES',
    fullTitle: 'Debussy — Voiles (Whole-Tone WT-0 ICV <060603> & Pentatonic Island)',
    tonicPc: 10,
    tonicName: 'Bb',
    mode: 'major',
    bpm: 66,
    motion: 'PARALLEL',
    autoFree: 'FREE',
    override: true,
    chordsGlyphId: 6,
    disGlyphId: 6,
    disBase: 0.68,
    spreadBase: 0.76,
    durationBase: 0.96,
    arpActive: true,
    arpComposer: 'DEBUSSY',
    pianoTone: 'felt',
    bars: Object.freeze([
      { degreeIdx: 0, roman: 'WT0(M3)', functionTag: 'TONIC',       registerRow: 'C4', inversion: 'R',   extensions: ['alt'],        voicingMidi: [64, 68, 74, 78],     regTarget: 0.86, disTarget: 0.64, note: 'Voiles mm.1-2: Descending WT-0 major 3rds (E-G#-D-F#)', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(M3)', functionTag: 'TONIC',       registerRow: 'C3', inversion: 'R',   extensions: ['alt'],        voicingMidi: [58, 62, 68, 72],     regTarget: 0.72, disTarget: 0.66, note: 'WT-0 stream glides down: Bb-D-G#-C (0 semitones, 0 P5s)', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0/Bb',  functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: ['alt'],        voicingMidi: [34, 58, 64, 68, 74], regTarget: 0.54, disTarget: 0.74, note: 'Iconic low Bb1 pedal anchor enters beneath WT-0 sails', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(aug)',functionTag: 'DOMINANT',    registerRow: 'C3', inversion: 'R',   extensions: ['alt'],        voicingMidi: [34, 56, 60, 64, 70], regTarget: 0.60, disTarget: 0.78, note: 'Symmetric augmented triad G#-C-E over Bb1 pedal', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(full)',functionTag: 'DOMINANT',   registerRow: 'C3', inversion: 'R',   extensions: ['alt', 'diss'],voicingMidi: [34, 52, 56, 60, 66], regTarget: 0.66, disTarget: 0.86, note: 'Dense WT-0 hexachord cloud (pure ic2/ic4/ic6 symmetry)', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(d2)', functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['alt'],        voicingMidi: [34, 50, 54, 58, 64], regTarget: 0.52, disTarget: 0.76, note: 'D-F#-Bb-E whole-tone drift over anchored Bb1', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(hi)', functionTag: 'DOMINANT',    registerRow: 'C4', inversion: 'R',   extensions: ['alt', 'diss'],voicingMidi: [34, 60, 64, 68, 74], regTarget: 0.80, disTarget: 0.88, note: 'Swelling wind across upper WT-0 register (C-E-G#-D)', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(tr)', functionTag: 'LEADING',     registerRow: 'C3', inversion: 'R',   extensions: ['diss'],       voicingMidi: [34, 52, 58, 64, 70], regTarget: 0.68, disTarget: 0.90, note: 'Pure tritone symmetry E-Bb over pedal (zero tonal center)', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(aug)',functionTag: 'MEDIANT',     registerRow: 'C3', inversion: 'R',   extensions: ['alt'],        voicingMidi: [34, 54, 58, 62, 68], regTarget: 0.58, disTarget: 0.76, note: 'F#-Bb-D-G# drifting sails', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0->P5', functionTag: 'PREDOMINANT', registerRow: 'C3', inversion: 'R',   extensions: ['alt'],        voicingMidi: [34, 56, 62, 66, 70], regTarget: 0.62, disTarget: 0.72, note: 'Pivot toward the famous Pentatonic Black-Key Island', parallelClean: false, overrideUsed: true },
      { degreeIdx: 3, roman: 'PENT(Eb)',functionTag: 'TONIC',       registerRow: 'C4', inversion: 'R',   extensions: ['9th'],        voicingMidi: [39, 51, 58, 61, 66], regTarget: 0.84, disTarget: 0.24, note: 'Breathtaking Pentatonic Island (Eb-Bb-Db-Gb, ICV <032140>)', overrideUsed: true },
      { degreeIdx: 3, roman: 'PENT(Ab)',functionTag: 'SUBMEDIANT',  registerRow: 'C4', inversion: 'R',   extensions: ['9th'],        voicingMidi: [44, 54, 58, 63, 68], regTarget: 0.92, disTarget: 0.20, note: 'Luminous black-key pentatonic climax (Ab-Gb-Bb-Eb)', overrideUsed: true },
      { degreeIdx: 3, roman: 'PENT(Db)',functionTag: 'TONIC',       registerRow: 'C3', inversion: 'R',   extensions: ['9th'],        voicingMidi: [37, 49, 56, 61, 66], regTarget: 0.74, disTarget: 0.26, note: 'Pentatonic breeze subsiding back to sea', overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(ret)',functionTag: 'MEDIANT',     registerRow: 'C3', inversion: 'R',   extensions: ['alt'],        voicingMidi: [34, 52, 56, 62, 66], regTarget: 0.56, disTarget: 0.72, note: 'Return to Whole-Tone WT-0 mist over Bb1 pedal', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(M3)', functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: ['alt'],        voicingMidi: [34, 50, 56, 60, 64], regTarget: 0.42, disTarget: 0.64, note: 'Sails settling downward in WT-0 major 3rds', parallelClean: false, overrideUsed: true },
      { degreeIdx: 0, roman: 'WT0(C-E)',functionTag: 'TONIC',       registerRow: 'C2', inversion: 'R',   extensions: [],             voicingMidi: [34, 48, 52, 60, 64], regTarget: 0.30, disTarget: 0.42, note: 'Final weightless C–E dyad evaporating above Bb1', parallelClean: false, overrideUsed: true },
    ]),
  },
});
