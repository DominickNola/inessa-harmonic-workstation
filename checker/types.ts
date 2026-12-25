export type Severity = 'V' | 'W' | 'I';

export interface KeySpec {
  readonly tonicPc: number; // 0 = C .. 11 = B
  readonly mode: 'major' | 'minor';
  readonly minorVariant: 'harmonic' | 'natural';
}

export interface TimedNote {
  readonly midi: number;
  readonly startSix: number; // sixteenths from piece start (float or integer)
  readonly endSix: number;
  readonly channel: number;  // 0-15
  readonly trackIdx: number;
}

export interface Sonority {
  readonly index: number;
  readonly startSix: number;
  readonly endSix: number;
  readonly notes: readonly number[]; // unique pitches sorted low -> high
}

export type ChordQuality =
  | 'M'
  | 'm'
  | 'dim'
  | 'aug'
  | 'open5'
  | 'dom7'
  | 'maj7'
  | 'm7'
  | 'hdim7'
  | 'dim7'
  | 'It+6'
  | 'Fr+6'
  | 'Ger+6'
  | 'unknown';

export interface ChordIdResult {
  readonly label: string;           // e.g. "V6/5", "V7/V", "bII6", "It+6", "iiø7"
  readonly normalizedLabel: string; // normalized per 5.6: ♭->b, °->o, ø->/o, spaces stripped
  readonly rootPc: number | null;
  readonly bassPc: number;
  readonly thirdPc: number | null;
  readonly fifthPc: number | null;
  readonly seventhPc: number | null;
  readonly quality: ChordQuality;
  readonly inversion: 0 | 1 | 2 | 3;
  readonly extensions: readonly number[]; // e.g. [9], [9, 13]
  readonly isDominantFunction: boolean;   // diatonic V, V7(+ext), vii°, vii°7, viiø7
  readonly isTonicChord: boolean;         // primary I / i (incl. inversions & diatonic 7th, excl. V7/IV)
  readonly isSubmediantChord: boolean;    // primary VI / vi (or borrowed bVI)
  readonly isSeventhOrExtended: boolean;
  readonly isAugSixth: boolean;
  readonly missingThird: boolean;
  readonly nonStandardVocab: boolean;
  readonly vocabReason?: string;
}

export interface Finding {
  readonly rule: string;       // e.g. "R1", "R1b", "R13", "INFO"
  readonly severity: Severity; // 'V' | 'W' | 'I'
  readonly at?: number;        // sonority index (destination for transitions, chord index for single-chord)
  readonly from?: number;      // sixteenths start (for R13 / R15)
  readonly to?: number;        // sixteenths end (for R13 / R15)
  readonly barBeatSix: string; // 1-based "bar.beat.sixteenth"
  readonly voices?: readonly string[];
  readonly detail: string;
  readonly tag?: string;       // e.g. "texture-change", "frustrated-LT", "export-mismatch"
  readonly checkerChord?: string;
  readonly engineChord?: string;
}

export interface PhraseVarietyMetric {
  readonly phraseIdx: number; // 0 for bars 1-8, 1 for bars 9-16, ...
  readonly barRange: string;
  readonly tonicDownbeatShare: number; // 0..1
  readonly consecutiveIdenticalDownbeats: number;
}

export interface PieceAnalysis {
  readonly pieceId: string;
  readonly scenario: string;
  readonly key: KeySpec;
  readonly sonorities: readonly Sonority[];
  readonly chordIds: readonly ChordIdResult[];
  readonly transitionsEvaluated: number;
  readonly findings: readonly Finding[];
  readonly phraseMetrics: readonly PhraseVarietyMetric[];
  readonly chordHistogram: Readonly<Record<string, number>>;
}

export interface FixtureChordSpec {
  readonly t: number;
  readonly dur: number;
  readonly notes: readonly number[];
  readonly expectId: readonly string[];
}

export interface FixtureExpectedViolation {
  readonly rule: string;
  readonly at?: number;
  readonly voices?: readonly string[];
  readonly from?: number;
  readonly to?: number;
}

export interface FixtureSpec {
  readonly id: string;
  readonly key: KeySpec;
  readonly checkTransitions: boolean;
  readonly chords: readonly FixtureChordSpec[];
  readonly expectViolations: readonly FixtureExpectedViolation[];
}

export interface CorpusManifestEntry {
  readonly file: string;
  readonly scenario: string;
  readonly tonicPc: number;
  readonly mode: 'major' | 'minor';
  readonly minorVariant: 'harmonic' | 'natural';
  readonly engineRomanPerBar: readonly string[];
}
