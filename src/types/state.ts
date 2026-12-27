export type MotionMode = 'AUTO' | 'CONTRARY' | 'OBLIQUE' | 'PARALLEL' | 'SIMILAR';
export type MotionDirection = 1 | -1;
export type DynamicLevel = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';
export type MelodyMotion = 'ARCH' | 'CONTRARY' | 'OBLIQUE' | 'WEAVE' | 'GLYPH';
export type MelodyArcBars = 1 | 4 | 8 | 16;
export type AutoFreeMode = 'AUTO' | 'FREE';
export type WedgeExchMode = 'OFF' | 'WEDGE' | 'EXCH';
export type LatchPrevMode = 'OFF' | 'LATCH' | 'PREV';

export type ModDestination =
  | 'chords'
  | 'arp'
  | 'dissonance'
  | 'spread'
  | 'cadence'
  | 'duration';

export type KnobDestination = 'dissonance' | 'spread' | 'cadence' | 'duration';

export type ChordModifier =
  | 'R'
  | '1st'
  | '2nd'
  | '7th'
  | '9th'
  | '11th'
  | '13th'
  | 'alt'
  | 'diss';

export type InversionModifier = 'R' | '1st' | '2nd';
export type ExtensionModifier = '7th' | '9th' | '11th' | '13th' | 'alt' | 'diss';
/** Secondary dominant & mode-mixture chord identities (backward-compatible with degreeIdx 0..7) */
export type ChromaticChordKind =
  | 'V_OF_V'
  | 'V_OF_VI'
  | 'V_OF_IV'
  | 'V_OF_II'
  | 'VII_OF_V'
  | 'BORROW_IV'
  | 'BORROW_BVI'
  | 'NEAPOLITAN';

export type RegisterRow = 'C4' | 'C3' | 'C2';
export type ArpRate = '1/8' | '1/16' | '1/32';
export type ComposerArpStyle =
  | 'CONTOUR'
  | 'BACH'
  | 'MOZART'
  | 'BEETHOVEN'
  | 'CHOPIN'
  | 'SCHUBERT'
  | 'SCHUMANN'
  | 'BRAHMS'
  | 'LISZT'
  | 'WAGNER'
  | 'BERLIOZ'
  | 'DEBUSSY'
  | 'RAVEL'
  | 'SATIE'
  | 'RACH'
  | 'GLASS';
export type RepertoireId = 'INESSA' | 'BACH' | 'BEETHOVEN' | 'TRISTAN' | 'ARABESQUE' | 'VOILES';
export type DoubleBassMode = 'OFF' | '8VB' | 'ARCO';
export type BassPattern = 'PEDAL' | 'OCTAVE' | 'HABANERA' | 'OSTINATO' | 'WALK' | 'OFF';
export type TenorPattern = 'SUSTAIN' | 'STRIDE' | 'PULSE' | 'ALBERTI' | 'OFF';
export type AltoPattern = 'SUSTAIN' | 'OFFBEAT' | 'COUNTER' | 'TREMOLO' | 'OFF';
export type SopranoPattern = 'HOLD' | ComposerArpStyle | 'OFF';
export type PerfRailMode = 'BARS' | 'COMBO' | 'PIECE' | 'COMPOSERS';
export type PerfPadTriggerMode = 'LATCH' | 'MOMENTARY';
export type PerfLayerId = 'chords' | 'arp' | 'melody' | 'groove';
export type SatbVoiceKey = 'bass' | 'tenor' | 'alto' | 'soprano';

export interface SatbPatterns {
  readonly bass: BassPattern;
  readonly tenor: TenorPattern;
  readonly alto: AltoPattern;
  readonly soprano: SopranoPattern;
}
export type ViewportMode = 'roll' | 'corridor';
export type RollViewMode = 'ROLL' | 'SPLIT' | 'MEL' | 'ARP';
export type SplitOrientation = 'SIDE' | 'STACK';
export type StepGridSize = 0 | 1 | 2 | 4 | 16; // 0=DUR (chord duration), 1=1/16, 2=1/8, 4=1/4, 16=1B
export type CameraPreset = 1 | 2 | 3;

export interface ModSlot {
  readonly base: number;           // 0.0 - 1.0 base rotary value
  readonly glyphId: number | null; // 1..16 or null
  readonly rateDiv: number;        // Independent clock divisor (0.25, 0.5, 1, 2, 4)
  readonly stepIdx: number;        // Independent step index 0..15
  readonly effective: number;      // Precomputed O(1) effective value 0.0 - 1.0
}

export interface MidiNoteEvent {
  readonly midi: number;          // 21..108
  readonly startSubdiv: number;   // 0..15 16th-note slot inside bar
  readonly subFrac: number;       // 0.0..0.999 sub-16th timing offset (triplets/rubato)
  readonly durSixteenths: number; // exact duration in 16th-note units
  readonly velocity: number;      // 1..127
}

export interface BarNoteEdit {
  readonly barIdx: number;
  readonly voicingMidi?: readonly number[];
  readonly noteEvents?: readonly MidiNoteEvent[];
  /** Explicit custom melody events for this bar (undefined = leave untouched; null = reset to live generative; [] = explicit rest) */
  readonly melodyEvents?: readonly MidiNoteEvent[] | null;
}

export interface CapturedChordTake {
  readonly barIdx: number;
  readonly startSubdiv: number;   // 0..15
  readonly durSixteenths: number; // 1..16
  readonly degreeIdx: number;
  readonly chromaticKind?: ChromaticChordKind;
  readonly registerRow: RegisterRow;
  readonly inversion: InversionModifier;
  readonly extensions: readonly ExtensionModifier[];
  readonly voicingMidi: readonly number[];
  readonly roman: string;
  readonly functionTag: 'TONIC' | 'PREDOMINANT' | 'MEDIANT' | 'DOMINANT' | 'SUBMEDIANT' | 'LEADING';
  readonly regTarget: number;
  readonly disTarget: number;
  readonly icv: string;
  readonly tension: number;
  readonly auditText: string;
  readonly parallelClean: boolean;
  readonly overrideUsed: boolean;
  readonly dynamic: DynamicLevel;
  readonly duration: number;
  readonly spread: number;
  readonly cadence: number;
  readonly dissonance: number;
  readonly motion: MotionMode;
  readonly motionDir: MotionDirection;
  readonly fromLiveJam: boolean;
}

export type HarmonicRhythmId =
  | '1-BAR'
  | 'CADENCE'
  | 'PUSH &4'
  | '3+1'
  | 'HALF-TM'
  | '2× CHOR'
  | 'HOUSE'
  | 'TECHNO'
  | 'GLYPH';

export interface BarSlot {
  readonly barIdx: number;               // 0..totalBars-1 (16..256)
  readonly degreeIdx: number;            // 0..7 (i, ii, iii, IV, V7, vi, vii°7, i')
  readonly chromaticKind?: ChromaticChordKind; // Optional secondary dominant / mode-mixture identity
  readonly roman: string;                // Display label
  readonly functionTag: 'TONIC' | 'PREDOMINANT' | 'MEDIANT' | 'DOMINANT' | 'SUBMEDIANT' | 'LEADING';
  readonly registerRow: RegisterRow;
  readonly strictPadOctave?: boolean;    // True when placed via live pad matrix (strict C2/C3/C4 octave + col-8 octave-up)
  readonly inversion: InversionModifier;
  readonly extensions: readonly ExtensionModifier[];
  readonly voicingMidi: readonly number[]; // Sorted low->high MIDI notes (B, T, A, S [+ ext])
  readonly noteEvents?: readonly MidiNoteEvent[]; // Exact imported MIDI notes for full-song playback & roll
  readonly harmonicRhythm?: HarmonicRhythmId; // Optional non-destructive bracketed Harmonic Rhythm tag
  readonly leadInRoman?: string;         // Optional Smart AUTO pre-chord label before mid-bar user chord
  readonly leadInEvents?: readonly MidiNoteEvent[]; // Optional Smart AUTO pre-chord notes (distinguishable from user notes)
  readonly melodyEvents?: readonly MidiNoteEvent[]; // Per-bar Copy-on-Edit custom melody notes (undefined = live generative)
  readonly regTarget: number;            // 0.0 - 1.0 elevation for 3D corridor slice
  readonly disTarget: number;            // 0.0 - 1.0 corridor wall width/roughness
  readonly icv: string;                  // Precomputed Interval Class Vector e.g. "<001110>"
  readonly tension: number;              // 0..6 deterministic tension score
  readonly auditText: string;            // Deterministic textbook explanation
  readonly parallelClean: boolean;       // O(1) parallel 5th/8ve status
  readonly overrideUsed: boolean;        // True if non-strict transition or diss override used
  // Per-bar persisted Composer Mode parameter locks (detached from live knobs once written)
  readonly duration?: number;            // 0.0 - 1.0 locked bar duration (1/16..1/1)
  readonly spread?: number;              // 0.0 - 1.0 locked bar voicing spread
  readonly cadence?: number;             // 0.0 - 1.0 locked bar cadence pull
  readonly dissonance?: number;          // 0.0 - 1.0 locked bar dissonance
  readonly motion?: MotionMode;          // locked bar voice-leading motion
  readonly motionDir?: MotionDirection;  // locked bar motion direction (1 = up/out/sop, -1 = down/in/bass)
  readonly dynamic?: DynamicLevel;       // locked bar dynamic level (pp..ff)
}

export interface InessaSnapshot {
  readonly version: number;
  readonly key: {
    readonly tonicPc: number;            // 0..11 (0 = C)
    readonly tonicName: string;          // e.g. "C"
    readonly mode: 'minor' | 'major';
    readonly minorVariant: 'harmonic' | 'natural';
  };
  readonly transport: {
    readonly playing: boolean;
    readonly recording: boolean;
    readonly bpm: number;                // 40..220
    readonly ppmFine: number;            // -1.0..+1.0 fine tempo trim (+/- 4.00 BPM at 0.02 BPM CDJ steps)
    readonly phaseOffsetMs: number;      // -120..+120 ms persistent phase shift (visual correlator +/- 20ms)
    readonly nudgeBend: -1 | 0 | 1;      // Momentary CDJ jog-bend (-1 retard, 0 neutral, +1 advance)
    readonly cdjIntercept: {
      readonly enabled: boolean;         // Transparent CDJ packet intercept active
      readonly connected: boolean;       // External WebMIDI clock input detected
      readonly inputName: string;        // Active MIDI clock input name
      readonly externalBpm: number | null;
      readonly strippedLockCount: number; // Count of stripped 0xF2 SPP / hard bar-beat locks
    };
    readonly bar: number;                // 1..totalBars
    readonly beat: number;               // 1..4
    readonly subTick: number;            // 0..99
    readonly step: number;               // 0..totalBars-1
    readonly lookaheadK: number;         // 16 desktop / 8 compact
    readonly loopStart: number;          // 0..totalBars-1 inclusive loop start bar
    readonly loopEnd: number;            // 1..totalBars exclusive loop end bar
    readonly loopEnabled: boolean;       // True when loop brace constrains playback
  };
  readonly chords: {
    readonly active: boolean;
    readonly doubleBass: DoubleBassMode;
    readonly glyphId: number;            // 1..16
    readonly stepIdx: number;            // Independent CHORDS clock index 0..15
    readonly rateDiv: number;
    readonly activeDegreeIdx: number;    // 0..7
    readonly activeRegister: RegisterRow;
    readonly activeRoman: string;
    readonly voicingMidi: readonly number[];
    readonly regTarget: number;
    readonly disTarget: number;
    readonly bars: readonly BarSlot[];   // 16-bar native ring or up to 256-bar imported song
  };
  readonly arp: {
    readonly active: boolean;
    readonly composer: ComposerArpStyle;
    readonly glyphId: number;            // 1..16
    readonly stepIdx: number;            // Independent ARP clock index 0..15
    readonly rate: ArpRate;
    readonly gate: number;               // 0.1..1.0
    readonly swing: number;              // 0.0..0.45
    readonly lastNoteMidi: number | null;
  };
  readonly melody: {
    readonly active: boolean;
    readonly composer: ComposerArpStyle; // Independent Melody composer DNA (e.g. Beethoven melody over Debussy arp!)
    readonly motion: MelodyMotion;       // ARCH | CONTRARY | OBLIQUE | WEAVE | GLYPH
    readonly arcBars: MelodyArcBars;     // 4 | 8 | 16 bar phrasing swell & climax cycle
    readonly lastNoteMidi: number | null;
  };
  readonly satbPatterns: SatbPatterns;
  readonly modMatrix: {
    readonly dissonance: ModSlot;
    readonly spread: ModSlot;
    readonly cadence: ModSlot;
    readonly duration: ModSlot;
  };
  readonly voiceLeading: {
    readonly motion: MotionMode;
    readonly motionDir: MotionDirection; // 1 = up/out/sop-hold, -1 = down/in/bass-hold
    readonly dynamic: DynamicLevel;      // Active pp..ff dynamic level
    readonly autoFree: AutoFreeMode;
    readonly wedgeExch: WedgeExchMode;
    readonly latchPrev: LatchPrevMode;
    readonly override: boolean;
  };
  readonly corridorView: {
    readonly viewportMode: ViewportMode;
    readonly rollView: RollViewMode;
    readonly splitOrientation: SplitOrientation;
    readonly followPlayhead: boolean;
    readonly cameraPreset: CameraPreset;
    readonly orbitYaw: number;           // Radians
    readonly orbitPitch: number;         // Radians
    readonly extWindowOpen: boolean;
  };
  readonly interaction: {
    readonly railMode: 'CHORDS' | 'ARP';
    readonly perfRailMode: PerfRailMode;
    readonly armedDestination: ModDestination | null;
    readonly writeCursorBar: number;     // 0..totalBars-1
    readonly writeCursorSubdiv: number;  // 0..15 exact 16th-note caret inside writeCursorBar
    readonly stepGrid: StepGridSize;     // 1 (1/16), 2 (1/8), 4 (1/4), 16 (1B)
    readonly stepArmed: boolean;         // True = pads write at caret; False = safe playhead nav & audition
    readonly captureBuffer: readonly CapturedChordTake[]; // Rolling retrospective audition/jam buffer
    readonly lastTriggerBar: number;     // 0..totalBars-1
    readonly activeRepertoire: RepertoireId;
    readonly activeComboIdx: number | null; // 0..9 (Combos 1-10) or null
    readonly importedTitle: string | null;
    readonly composeAssistActive: boolean;  // Persists Compose Assistant in Screen C across chord edits
    readonly perfTriggerMode: PerfPadTriggerMode; // 'LATCH' | 'MOMENTARY' for 4 big live performance pads
    readonly perfSoloArmed: boolean;        // True when SOLO button is lit (tapping a pad solos that layer)
    readonly perfSoloLayer: PerfLayerId | null; // Currently soloed layer (or null)
    readonly perfSoloBackup: {
      readonly chords: boolean;
      readonly arp: boolean;
      readonly melody: boolean;
    } | null;
    readonly perfEnergy: number;            // 0..1 live ENERGY macro (0.50 = neutral unity)
    readonly perfGrooveFillActive: boolean; // True while GROOVE / FILL pad is active
    readonly perfGrooveBackupBars: readonly BarSlot[] | null; // Lossless pre-fill bar snapshot
  };
  readonly midi: {
    readonly enabled: boolean;
    readonly outputId: string | null;
    readonly outputName: string;
    readonly multiChannel: boolean;      // Ch 1 Full, Ch 2-5 SATB, Ch 6 Arp, Ch 7 Melody
    readonly offsetMs: number;           // Per-port hardware compensation ms
  };
  readonly audio: {
    readonly primed: boolean;
    readonly muted: boolean;
    readonly volume: number;             // 0..1
    readonly tone: 'grand' | 'felt';
  };
}

export type InessaCommand =
  | { type: 'PLAY' }
  | { type: 'STOP' }
  | { type: 'TOGGLE_REC' }
  | { type: 'TOGGLE_STEP_ARM'; armed?: boolean }
  | { type: 'CYCLE_STEP_GRID' }
  | { type: 'STEP_CURSOR'; delta: -1 | 1; fullBar?: boolean }
  | { type: 'CAPTURE_AUDITION' }
  | { type: 'SET_BPM'; bpm: number }
  | { type: 'NUDGE_BPM'; delta: number }
  | { type: 'SET_PPM_FINE'; value: number }
  | { type: 'NUDGE_PHASE'; deltaMs: number }
  | { type: 'SET_NUDGE_BEND'; bend: -1 | 0 | 1 }
  | { type: 'RESET_PHASE_OFFSET' }
  | {
      type: 'SET_CDJ_INTERCEPT';
      enabled?: boolean;
      connected?: boolean;
      inputName?: string;
      externalBpm?: number | null;
      incrementStripped?: boolean;
    }
  | { type: 'SCRUB_BAR'; delta: -1 | 1 }
  | { type: 'SET_WRITE_CURSOR'; barIdx: number; subdiv?: number }
  | { type: 'JAM_TRIGGER_BAR'; barIdx: number }
  | { type: 'SET_KEY'; tonicPc?: number; mode?: 'minor' | 'major'; minorVariant?: 'harmonic' | 'natural' }
  | { type: 'SET_MOTION'; motion: MotionMode; motionDir?: MotionDirection }
  | { type: 'SET_DYNAMIC'; dynamic: DynamicLevel }
  | { type: 'SET_MELODY_ACTIVE'; active: boolean }
  | { type: 'TOGGLE_MELODY_ACTIVE' }
  | { type: 'SET_MELODY_COMPOSER'; composer: ComposerArpStyle }
  | { type: 'CYCLE_MELODY_COMPOSER' }
  | { type: 'SET_MELODY_MOTION'; motion: MelodyMotion }
  | { type: 'CYCLE_MELODY_MOTION' }
  | { type: 'SET_MELODY_ARC'; arcBars: MelodyArcBars }
  | { type: 'CYCLE_MELODY_ARC' }
  | { type: 'STEP_MELODY_TICK'; noteMidi: number | null }
  | { type: 'CYCLE_AUTO_FREE' }
  | { type: 'CYCLE_WEDGE_EXCH' }
  | { type: 'CYCLE_LATCH_PREV' }
  | { type: 'TOGGLE_OVERRIDE' }
  | { type: 'SET_MOD_BASE'; dest: KnobDestination; value: number }
  | { type: 'SET_MOD_RATE'; dest: KnobDestination | 'chords'; rateDiv: number }
  | { type: 'ARM_MOD_DEST'; dest: ModDestination | null }
  | { type: 'ASSIGN_MOD_GLYPH'; dest: ModDestination; glyphId: number | null }
  | { type: 'SET_RAIL_MODE'; mode: 'CHORDS' | 'ARP' }
  | { type: 'SET_PERF_RAIL_MODE'; mode: PerfRailMode }
  | { type: 'SET_PERF_TRIGGER_MODE'; mode: PerfPadTriggerMode }
  | { type: 'TOGGLE_PERF_SOLO'; layer?: PerfLayerId | null }
  | { type: 'SET_PERF_ENERGY'; value: number }
  | { type: 'SET_GROOVE_FILL'; active: boolean }
  | { type: 'SET_CHORDS_ACTIVE'; active: boolean }
  | { type: 'TOGGLE_CHORDS_ACTIVE' }
  | { type: 'CYCLE_DOUBLE_BASS' }
  | { type: 'CYCLE_SATB_PATTERN'; voice: SatbVoiceKey }
  | { type: 'TOGGLE_SATB_MUTE'; voice: SatbVoiceKey }
  | { type: 'CYCLE_COMBO' }
  | { type: 'SELECT_COMBO'; comboIdx: number }
  | { type: 'SET_ARP_ACTIVE'; active: boolean }
  | { type: 'TOGGLE_ARP_ACTIVE' }
  | { type: 'SET_ARP_COMPOSER'; composer: ComposerArpStyle }
  | { type: 'CYCLE_ARP_COMPOSER' }
  | { type: 'LOAD_REPERTOIRE'; id: RepertoireId }
  | { type: 'CYCLE_REPERTOIRE' }
  | {
      type: 'IMPORT_MIDI_PHRASE';
      title: string;
      bpm: number;
      tonicPc: number;
      mode: 'minor' | 'major';
      bars: readonly BarSlot[];
    }
  | { type: 'SET_ARP_PARAMS'; rate?: ArpRate; gate?: number; swing?: number }
  | {
      type: 'TRIGGER_PAD';
      degreeIdx: number;
      chromaticKind?: ChromaticChordKind;
      registerRow: RegisterRow;
      inversion?: InversionModifier;
      toggleExtension?: ExtensionModifier;
      writeToBar?: boolean;
    }
  | { type: 'TOGGLE_CELL_MODIFIER'; degreeIdx: number; registerRow: RegisterRow; modifier: ChordModifier }
  | { type: 'STEP_CLOCK_BAR'; barIdx: number }
  | { type: 'STEP_CLOCK_SUBTICK'; bar: number; beat: number; subTick: number }
  | { type: 'STEP_ARP_TICK'; stepIdx: number; noteMidi: number | null }
  | {
      type: 'STEP_PLAYHEAD_TICK';
      barIdx: number;
      beat: number;
      subTick: number;
      isBarDownbeat: boolean;
      arpStepIdx?: number;
      arpNoteMidi?: number | null;
      melodyNoteMidi?: number | null;
    }
  | { type: 'SET_VIEWPORT_MODE'; mode: ViewportMode }
  | { type: 'SET_ROLL_VIEW'; mode: RollViewMode }
  | { type: 'TOGGLE_SPLIT_ORIENTATION' }
  | { type: 'TOGGLE_FOLLOW_PLAYHEAD'; enabled?: boolean }
  | { type: 'SEEK_POSITION'; barIdx: number; subdiv?: number }
  | { type: 'BATCH_EDIT_NOTES'; edits: readonly BarNoteEdit[] }
  | { type: 'RESET_BAR_MELODY'; barIdx?: number }
  | { type: 'SET_CAMERA_PRESET'; preset: CameraPreset }
  | { type: 'SET_ORBIT'; yaw: number; pitch: number }
  | { type: 'SET_EXT_WINDOW_OPEN'; open: boolean }
  | { type: 'SET_MIDI_CONFIG'; enabled?: boolean; outputId?: string | null; outputName?: string; multiChannel?: boolean; offsetMs?: number }
  | { type: 'SET_AUDIO_CONFIG'; primed?: boolean; muted?: boolean; volume?: number; tone?: 'grand' | 'felt' }
  | { type: 'CLEAR_PHRASE' }
  | { type: 'COMPOSE_FRESH' }
  | { type: 'COMPOSE_AUTO' }
  | { type: 'SET_COMPOSE_ASSIST'; active: boolean }
  | { type: 'SET_LOOP_RANGE'; loopStart?: number; loopEnd?: number; loopEnabled?: boolean }
  | { type: 'RESET_PATTERNS' }
  | { type: 'TOGGLE_SATB_ALL_OFF' }
  | { type: 'CYCLE_HARMONIC_RHYTHM'; rhythm?: HarmonicRhythmId }
  | { type: 'RESET_HARMONIC_RHYTHM' }
  | { type: 'LOAD_PROJECT_STATE'; project: import('../engine/projectSerializer').InessaProjectState }
  | { type: 'UNDO' };
