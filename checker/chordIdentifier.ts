import type { ChordIdResult, ChordQuality, KeySpec } from './types';

export function normalizeChordLabel(label: string): string {
  return label
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#')
    .replace(/°/g, 'o')
    .replace(/ø/g, '/o')
    .replace(/\s+/g, '');
}

interface TertianCandidate {
  readonly rootPc: number;
  readonly quality: ChordQuality;
  readonly thirdPc: number | null;
  readonly fifthPc: number | null;
  readonly seventhPc: number | null;
  readonly inversion: 0 | 1 | 2 | 3;
  readonly extensions: readonly number[];
  readonly missingThird: boolean;
  readonly omitFifth: boolean;
  readonly score: number;
  readonly label: string;
  readonly isDominantFunction: boolean;
  readonly isTonicChord: boolean;
  readonly isSubmediantChord: boolean;
  readonly isSeventhOrExtended: boolean;
  readonly nonStandardVocab: boolean;
  readonly vocabReason?: string;
}

const MAJOR_TARGETS: readonly { rel: number; numeral: string; isMinorTarget: boolean }[] = [
  { rel: 7, numeral: 'V', isMinorTarget: false },
  { rel: 2, numeral: 'ii', isMinorTarget: true },
  { rel: 9, numeral: 'vi', isMinorTarget: true },
  { rel: 5, numeral: 'IV', isMinorTarget: false },
  { rel: 4, numeral: 'iii', isMinorTarget: true },
];

const MINOR_TARGETS: readonly { rel: number; numeral: string; isMinorTarget: boolean }[] = [
  { rel: 7, numeral: 'V', isMinorTarget: false },
  { rel: 5, numeral: 'iv', isMinorTarget: true },
  { rel: 3, numeral: 'III', isMinorTarget: false },
  { rel: 8, numeral: 'VI', isMinorTarget: false },
  { rel: 10, numeral: 'VII', isMinorTarget: false },
];

function triadFiguredBass(inv: 0 | 1 | 2 | 3): string {
  return inv === 1 ? '6' : inv === 2 ? '6/4' : '';
}

function seventhFiguredBass(quality: ChordQuality, inv: 0 | 1 | 2 | 3): string {
  const fig = inv === 0 ? '7' : inv === 1 ? '6/5' : inv === 2 ? '4/3' : '4/2';
  if (quality === 'dim7') return `°${fig}`;
  if (quality === 'hdim7') return `ø${fig}`;
  if (quality === 'maj7') return inv === 0 ? 'maj7' : `maj${fig}`;
  return fig;
}

function buildRomanAndScore(params: {
  rootPc: number;
  bassPc: number;
  quality: ChordQuality;
  inversion: 0 | 1 | 2 | 3;
  extensions: readonly number[];
  omitFifth: boolean;
  missingThird: boolean;
  key: KeySpec;
}): {
  label: string;
  score: number;
  isDominantFunction: boolean;
  isTonicChord: boolean;
  isSubmediantChord: boolean;
  nonStandardVocab: boolean;
  vocabReason?: string;
} {
  const { rootPc, bassPc, quality, inversion, extensions, omitFifth, missingThird, key } = params;
  const rel = (rootPc - key.tonicPc + 12) % 12;
  const isSeventh =
    quality === 'dom7' || quality === 'maj7' || quality === 'm7' || quality === 'hdim7' || quality === 'dim7';

  let baseScore = 50;
  if (inversion === 0) baseScore += 6;
  else if (inversion === 1) baseScore += 4;
  else if (inversion === 2) baseScore += 2;
  else baseScore += 1;

  if (omitFifth) baseScore -= 6;
  if (missingThird) baseScore -= 28;
  // Pure triads & 7ths strongly outrank speculative upper-extension reinterpretations of the same 4 pcs (e.g. ii6/5 vs IVadd6)
  baseScore -= extensions.length * 14;

  let nonStandardVocab = false;
  let vocabReason: string | undefined;
  if ((quality === 'dim7' || quality === 'hdim7') && extensions.length > 0) {
    nonStandardVocab = true;
    vocabReason = `Diminished/half-diminished 7th with added extension (${extensions.join('/')}) is non-standard common-practice vocabulary`;
  }

  const extSuffix =
    extensions.length === 0
      ? ''
      : extensions[extensions.length - 1] === 13
        ? '13'
        : extensions[extensions.length - 1] === 11
          ? '11'
          : '9';

  const formatFigure = (triadDegreeSym: string, isDimBase: boolean): string => {
    if (!isSeventh) {
      const qualMark = quality === 'dim' && !isDimBase ? '°' : quality === 'aug' ? '+' : '';
      return `${triadDegreeSym}${qualMark}${triadFiguredBass(inversion)}`;
    }
    if (extensions.length > 0 && inversion === 0) {
      if (quality === 'dim7') return `${triadDegreeSym}°${extSuffix}`;
      if (quality === 'hdim7') return `${triadDegreeSym}ø${extSuffix}`;
      if (quality === 'maj7') return `${triadDegreeSym}maj${extSuffix}`;
      return `${triadDegreeSym}${extSuffix}`;
    }
    const sevFig = seventhFiguredBass(quality, inversion);
    const addExt = extensions.length > 0 ? `(${extSuffix})` : '';
    return `${triadDegreeSym}${sevFig}${addExt}`;
  };

  let label = '';
  let isDominantFunction = false;
  let isTonicChord = false;
  let isSubmediantChord = false;

  if (key.mode === 'major') {
    // 1. Primary Diatonic Chords in Major
    if (rel === 0 && (quality === 'M' || quality === 'maj7' || quality === 'open5')) {
      label = formatFigure('I', false);
      baseScore += 32;
      isTonicChord = true;
    } else if (rel === 2 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('ii', false);
      baseScore += 30;
    } else if (rel === 4 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('iii', false);
      baseScore += 28;
    } else if (rel === 5 && (quality === 'M' || quality === 'maj7')) {
      label = formatFigure('IV', false);
      baseScore += 30;
    } else if (rel === 7 && (quality === 'M' || quality === 'dom7' || quality === 'open5')) {
      label = formatFigure('V', false);
      baseScore += 34;
      isDominantFunction = quality !== 'open5';
    } else if (rel === 9 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('vi', false);
      baseScore += 30;
      isSubmediantChord = true;
    } else if (rel === 11 && (quality === 'dim' || quality === 'hdim7' || quality === 'dim7')) {
      const sym = quality === 'dim' ? 'vii°' : 'vii';
      label = formatFigure(sym, true);
      baseScore += quality === 'dim7' ? 28 : 31;
      isDominantFunction = true;
    }
    // 2. Neapolitan & Mode Mixture in Major
    else if (rel === 1 && (quality === 'M' || quality === 'maj7')) {
      label = formatFigure('bII', false);
      baseScore += inversion === 1 ? 26 : 18;
    } else if (rel === 5 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('iv', false);
      baseScore += 24;
    } else if (rel === 8 && (quality === 'M' || quality === 'maj7')) {
      label = formatFigure('bVI', false);
      baseScore += 24;
      isSubmediantChord = true;
    } else if (rel === 10 && quality === 'M') {
      label = formatFigure('bVII', false);
      baseScore += 22;
    } else if (rel === 3 && (quality === 'M' || quality === 'maj7')) {
      label = formatFigure('bIII', false);
      baseScore += 22;
    } else if (rel === 2 && (quality === 'dim' || quality === 'hdim7')) {
      const sym = quality === 'dim' ? 'ii°' : 'ii';
      label = formatFigure(sym, true);
      baseScore += 23;
    } else if (rel === 0 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('i', false);
      baseScore += 20;
      isTonicChord = true;
    }
  } else {
    // MINOR KEY (Harmonic / Natural / Melodic vocabulary)
    if (rel === 0 && (quality === 'm' || quality === 'm7' || quality === 'open5')) {
      label = formatFigure('i', false);
      baseScore += 34;
      isTonicChord = true;
    } else if (rel === 0 && quality === 'M') {
      // Picardy I (or V/iv — prefer Picardy I unless dom7)
      label = formatFigure('I', false);
      baseScore += 25;
      isTonicChord = true;
    } else if (rel === 2 && (quality === 'dim' || quality === 'hdim7' || quality === 'dim7')) {
      const sym = quality === 'dim' ? 'ii°' : 'ii';
      label = formatFigure(sym, true);
      baseScore += quality === 'dim7' ? 18 : 31;
    } else if (rel === 2 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('ii', false);
      baseScore += 22;
    } else if (rel === 3 && (quality === 'M' || quality === 'maj7' || quality === 'aug')) {
      label = formatFigure('III', false);
      baseScore += quality === 'aug' ? 25 : 30;
    } else if (rel === 5 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('iv', false);
      baseScore += 31;
    } else if (rel === 5 && (quality === 'M' || quality === 'dom7')) {
      label = formatFigure('IV', false);
      baseScore += 23;
    } else if (rel === 7 && (quality === 'M' || quality === 'dom7' || quality === 'open5')) {
      label = formatFigure('V', false);
      baseScore += 35;
      isDominantFunction = quality !== 'open5';
    } else if (rel === 7 && (quality === 'm' || quality === 'm7')) {
      label = formatFigure('v', false);
      baseScore += 25;
    } else if (rel === 8 && (quality === 'M' || quality === 'maj7')) {
      label = formatFigure('VI', false);
      baseScore += 31;
      isSubmediantChord = true;
    } else if (rel === 9 && (quality === 'dim' || quality === 'hdim7')) {
      const sym = quality === 'dim' ? 'vi°' : 'vi';
      label = formatFigure(sym, true);
      baseScore += 22;
    } else if (rel === 10 && quality === 'M') {
      label = formatFigure('VII', false);
      baseScore += 29;
    } else if (rel === 10 && quality === 'dom7') {
      label = formatFigure('VII', false);
      baseScore += 27;
    } else if (rel === 11 && (quality === 'dim' || quality === 'dim7' || quality === 'hdim7')) {
      const sym = quality === 'dim' ? 'vii°' : 'vii';
      label = formatFigure(sym, true);
      baseScore += 33;
      isDominantFunction = true;
    } else if (rel === 1 && (quality === 'M' || quality === 'maj7')) {
      label = formatFigure('bII', false);
      baseScore += inversion === 1 ? 27 : 19;
    }
  }

  // 3. Secondary Dominants & Secondary Leading-Tone Chords (V/x, V7/x, vii°/x, vii°7/x, viiø7/x)
  if (!label) {
    const targets = key.mode === 'major' ? MAJOR_TARGETS : MINOR_TARGETS;
    if (quality === 'M' || quality === 'dom7') {
      for (let t = 0; t < targets.length; t++) {
        const tgt = targets[t];
        if (rel === (tgt.rel + 7) % 12) {
          label = `${formatFigure('V', false)}/${tgt.numeral}`;
          baseScore += 26 - t;
          break;
        }
      }
    } else if (quality === 'dim' || quality === 'dim7' || quality === 'hdim7') {
      for (let t = 0; t < targets.length; t++) {
        const tgt = targets[t];
        if (rel === (tgt.rel + 11) % 12) {
          const sym = quality === 'dim' ? 'vii°' : 'vii';
          label = `${formatFigure(sym, true)}/${tgt.numeral}`;
          // For symmetric dim7, strongly prefer the interpretation whose leading-tone root is in the bass!
          const bassBonus = bassPc === rootPc ? 7 : 0;
          baseScore += 24 - t + bassBonus;
          break;
        }
      }
    }
  }

  // 4. Chromatic fallback numeral if still unmatched
  if (!label) {
    const CHROM_UPPER = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
    const CHROM_LOWER = ['i', 'bii', 'ii', 'biii', 'iii', 'iv', '#iv', 'v', 'bvi', 'vi', 'bvii', 'vii'];
    const isLower = quality === 'm' || quality === 'm7' || quality === 'dim' || quality === 'hdim7' || quality === 'dim7';
    const baseSym = (isLower ? CHROM_LOWER : CHROM_UPPER)[rel];
    const sym = quality === 'dim' ? `${baseSym}°` : baseSym;
    label = formatFigure(sym, quality === 'dim');
    baseScore += 6;
  }

  return {
    label,
    score: baseScore,
    isDominantFunction,
    isTonicChord,
    isSubmediantChord,
    nonStandardVocab,
    vocabReason,
  };
}

/**
 * Pure textbook chord identifier (zero shared code with the workstation engine).
 */
export function identifyChord(notes: readonly number[], key: KeySpec): ChordIdResult {
  if (notes.length === 0) {
    return {
      label: 'REST',
      normalizedLabel: 'REST',
      rootPc: null,
      bassPc: 0,
      thirdPc: null,
      fifthPc: null,
      seventhPc: null,
      quality: 'unknown',
      inversion: 0,
      extensions: [],
      isDominantFunction: false,
      isTonicChord: false,
      isSubmediantChord: false,
      isSeventhOrExtended: false,
      isAugSixth: false,
      missingThird: false,
      nonStandardVocab: false,
    };
  }

  const bassPc = ((notes[0] % 12) + 12) % 12;
  let pcMask = 0;
  let pcCount = 0;
  for (let i = 0; i < notes.length; i++) {
    const bit = 1 << (((notes[i] % 12) + 12) % 12);
    if ((pcMask & bit) === 0) {
      pcMask |= bit;
      pcCount++;
    }
  }

  const hasPc = (pc: number): boolean => (pcMask & (1 << ((pc + 12) % 12))) !== 0;

  // 1. Augmented Sixth Chords (It+6, Fr+6, Ger+6): recognized by ♭6 in the bass plus ♯4 and ^1
  const b6 = (key.tonicPc + 8) % 12;
  const s4 = (key.tonicPc + 6) % 12;
  const deg1 = key.tonicPc;
  const deg2 = (key.tonicPc + 2) % 12;
  const b3 = (key.tonicPc + 3) % 12;

  if (bassPc === b6 && hasPc(s4) && hasPc(deg1)) {
    const itMask = (1 << b6) | (1 << deg1) | (1 << s4);
    const frMask = itMask | (1 << deg2);
    const gerMask = itMask | (1 << b3);
    if (pcMask === itMask || pcMask === frMask || pcMask === gerMask) {
      const augQual: ChordQuality = pcMask === itMask ? 'It+6' : pcMask === frMask ? 'Fr+6' : 'Ger+6';
      return {
        label: augQual,
        normalizedLabel: normalizeChordLabel(augQual),
        rootPc: s4,
        bassPc,
        thirdPc: deg1,
        fifthPc: null,
        seventhPc: null,
        quality: augQual,
        inversion: 1,
        extensions: [],
        isDominantFunction: false,
        isTonicChord: false,
        isSubmediantChord: false,
        isSeventhOrExtended: false,
        isAugSixth: true,
        missingThird: false,
        nonStandardVocab: false,
      };
    }
  }

  // 2. Enumerate tertian candidates across all 12 possible roots
  const candidates: TertianCandidate[] = [];

  for (let r = 0; r < 12; r++) {
    if (!hasPc(r)) continue;

    let relMask = 0;
    for (let k = 0; k < 12; k++) {
      if (hasPc((r + k) % 12)) relMask |= 1 << k;
    }

    const bassInt = (bassPc - r + 12) % 12;

    const tryTemplate = (
      quality: ChordQuality,
      thirdInt: number | null,
      fifthInt: number | null,
      seventhInt: number | null,
      omitFifth: boolean
    ): void => {
      let coreMask = 1 << 0;
      if (thirdInt !== null) coreMask |= 1 << thirdInt;
      if (!omitFifth && fifthInt !== null) coreMask |= 1 << fifthInt;
      if (seventhInt !== null) coreMask |= 1 << seventhInt;

      if ((relMask & coreMask) !== coreMask) return;
      const extraMask = relMask & ~coreMask;

      const extensions: number[] = [];
      if (extraMask !== 0) {
        // Only 7th chords may carry 9/11/13 tertian extensions
        if (seventhInt === null) return;
        let rem = extraMask;
        // 9th: 2 (M9), 1 (b9), or 3 (#9 on dom7)
        if (rem & ((1 << 2) | (1 << 1) | (quality === 'dom7' ? 1 << 3 : 0))) {
          extensions.push(9);
          rem &= ~((1 << 2) | (1 << 1) | (quality === 'dom7' ? 1 << 3 : 0));
        }
        // 11th: 5 (P11) or 6 (#11)
        if (rem & ((1 << 5) | (1 << 6))) {
          extensions.push(11);
          rem &= ~((1 << 5) | (1 << 6));
        }
        // 13th: 9 (M13) or 8 (b13)
        if (rem & ((1 << 9) | (1 << 8))) {
          extensions.push(13);
          rem &= ~((1 << 9) | (1 << 8));
        }
        if (rem !== 0) return; // unexplained non-tertian pitch classes
      }

      let inversion: 0 | 1 | 2 | 3 = 0;
      if (bassInt === 0) inversion = 0;
      else if (thirdInt !== null && bassInt === thirdInt) inversion = 1;
      else if (fifthInt !== null && bassInt === fifthInt) inversion = 2;
      else if (seventhInt !== null && bassInt === seventhInt) inversion = 3;
      else return; // bass on an upper extension is not a standard figured-bass inversion

      const missingThird = thirdInt === null;
      const built = buildRomanAndScore({
        rootPc: r,
        bassPc,
        quality,
        inversion,
        extensions,
        omitFifth,
        missingThird,
        key,
      });

      candidates.push({
        rootPc: r,
        quality,
        thirdPc: thirdInt !== null ? (r + thirdInt) % 12 : null,
        fifthPc: fifthInt !== null ? (r + fifthInt) % 12 : null,
        seventhPc: seventhInt !== null ? (r + seventhInt) % 12 : null,
        inversion,
        extensions,
        missingThird,
        omitFifth,
        score: built.score,
        label: built.label,
        isDominantFunction: built.isDominantFunction,
        isTonicChord: built.isTonicChord,
        isSubmediantChord: built.isSubmediantChord,
        isSeventhOrExtended: seventhInt !== null,
        nonStandardVocab: built.nonStandardVocab,
        vocabReason: built.vocabReason,
      });
    };

    // Complete Triads
    tryTemplate('M', 4, 7, null, false);
    tryTemplate('m', 3, 7, null, false);
    tryTemplate('dim', 3, 6, null, false);
    tryTemplate('aug', 4, 8, null, false);
    // Incomplete Triads (omit 5th when only 2 distinct pcs, or open 5th missing 3rd!)
    if (pcCount <= 2) {
      tryTemplate('M', 4, 7, null, true);
      tryTemplate('m', 3, 7, null, true);
      tryTemplate('open5', null, 7, null, false);
    }

    // Complete Sevenths (+ optional 9/11/13)
    tryTemplate('dom7', 4, 7, 10, false);
    tryTemplate('maj7', 4, 7, 11, false);
    tryTemplate('m7', 3, 7, 10, false);
    tryTemplate('hdim7', 3, 6, 10, false);
    tryTemplate('dim7', 3, 6, 9, false);

    // Incomplete Sevenths (omitted 5th — standard textbook 4-part root-position V7 / Imaj7 / ii7)
    tryTemplate('dom7', 4, 7, 10, true);
    tryTemplate('maj7', 4, 7, 11, true);
    tryTemplate('m7', 3, 7, 10, true);
  }

  if (candidates.length === 0) {
    const pcList = Array.from({ length: 12 }, (_, p) => p).filter(hasPc);
    const fallback = `?{${pcList.join(',')}}`;
    return {
      label: fallback,
      normalizedLabel: fallback,
      rootPc: null,
      bassPc,
      thirdPc: null,
      fifthPc: null,
      seventhPc: null,
      quality: 'unknown',
      inversion: 0,
      extensions: [],
      isDominantFunction: false,
      isTonicChord: false,
      isSubmediantChord: false,
      isSeventhOrExtended: false,
      isAugSixth: false,
      missingThird: false,
      nonStandardVocab: true,
      vocabReason: `Unidentified pitch-class set [${pcList.join(', ')}]`,
    };
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  return {
    label: best.label,
    normalizedLabel: normalizeChordLabel(best.label),
    rootPc: best.rootPc,
    bassPc,
    thirdPc: best.thirdPc,
    fifthPc: best.fifthPc,
    seventhPc: best.seventhPc,
    quality: best.quality,
    inversion: best.inversion,
    extensions: best.extensions,
    isDominantFunction: best.isDominantFunction,
    isTonicChord: best.isTonicChord,
    isSubmediantChord: best.isSubmediantChord,
    isSeventhOrExtended: best.isSeventhOrExtended,
    isAugSixth: false,
    missingThird: best.missingThird,
    nonStandardVocab: best.nonStandardVocab,
    vocabReason: best.vocabReason,
  };
}
