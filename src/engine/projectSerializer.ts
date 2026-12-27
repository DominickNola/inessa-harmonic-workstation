import type {
  AltoPattern,
  ArpRate,
  AutoFreeMode,
  BarSlot,
  BassPattern,
  CameraPreset,
  ComposerArpStyle,
  DoubleBassMode,
  DynamicLevel,
  ExtensionModifier,
  InessaSnapshot,
  InversionModifier,
  LatchPrevMode,
  MelodyArcBars,
  MelodyMotion,
  MidiNoteEvent,
  MotionDirection,
  MotionMode,
  PerfRailMode,
  RegisterRow,
  RepertoireId,
  RollViewMode,
  SopranoPattern,
  SplitOrientation,
  StepGridSize,
  TenorPattern,
  ViewportMode,
  WedgeExchMode,
} from '../types/state';
import { COMPOSER_ORDER } from './arpEngine';
import { isValidHarmonicRhythmId } from './harmonicRhythm';
import { NOTE_NAMES } from './harmonyLut';
import { DYNAMIC_ORDER, MELODY_ARC_ORDER, MELODY_MOTION_ORDER } from './melodyEngine';

export const INESSA_PROJECT_FORMAT = 'inessa-project' as const;
export const INESSA_PROJECT_SCHEMA_VERSION = 1 as const;

export interface SerializedModSlot {
  readonly base: number;
  readonly glyphId: number | null;
  readonly rateDiv: number;
}

/**
 * Versioned, portable DAW session / preset schema (models JUCE getStateInformation / setStateInformation).
 * Stores 100% of musical state (all 16..256 bars, sub-bar chords, Copy-on-Edit melody bars, per-bar
 * parameter locks, key/mode, glyph modulation patches, SATB rhythms, Arp & Melody engines, and UI view)
 * while omitting volatile hardware/session state (live MIDI port IDs, AudioContext priming, playing flag).
 */
export interface InessaProjectState {
  readonly format: typeof INESSA_PROJECT_FORMAT;
  readonly schemaVersion: typeof INESSA_PROJECT_SCHEMA_VERSION;
  readonly savedAt: string;
  readonly title: string;
  readonly key: {
    readonly tonicPc: number;
    readonly mode: 'minor' | 'major';
    readonly minorVariant: 'harmonic' | 'natural';
  };
  readonly transport: {
    readonly bpm: number;
    readonly ppmFine: number;
    readonly phaseOffsetMs: number;
    readonly loopStart: number;
    readonly loopEnd: number;
    readonly loopEnabled: boolean;
  };
  readonly chords: {
    readonly active: boolean;
    readonly doubleBass: DoubleBassMode;
    readonly glyphId: number;
    readonly rateDiv: number;
    readonly bars: readonly BarSlot[];
  };
  readonly arp: {
    readonly active: boolean;
    readonly composer: ComposerArpStyle;
    readonly glyphId: number;
    readonly rate: ArpRate;
    readonly gate: number;
    readonly swing: number;
  };
  readonly melody: {
    readonly active: boolean;
    readonly composer: ComposerArpStyle;
    readonly motion: MelodyMotion;
    readonly arcBars: MelodyArcBars;
  };
  readonly satbPatterns: {
    readonly bass: BassPattern;
    readonly tenor: TenorPattern;
    readonly alto: AltoPattern;
    readonly soprano: SopranoPattern;
  };
  readonly modMatrix: {
    readonly dissonance: SerializedModSlot;
    readonly spread: SerializedModSlot;
    readonly cadence: SerializedModSlot;
    readonly duration: SerializedModSlot;
  };
  readonly voiceLeading: {
    readonly motion: MotionMode;
    readonly motionDir: MotionDirection;
    readonly dynamic: DynamicLevel;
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
  };
  readonly interaction: {
    readonly railMode: 'CHORDS' | 'ARP';
    readonly perfRailMode: PerfRailMode;
    readonly stepGrid: StepGridSize;
    readonly stepArmed: boolean;
    readonly activeRepertoire: RepertoireId;
    readonly activeComboIdx: number | null;
    readonly importedTitle: string | null;
    readonly composeAssistActive: boolean;
  };
  readonly audio: {
    readonly volume: number;
    readonly tone: 'grand' | 'felt';
  };
}

export type DeserializeProjectResult =
  | { readonly ok: true; readonly project: InessaProjectState; readonly warnings: readonly string[] }
  | { readonly ok: false; readonly error: string };

const VALID_MOTIONS = new Set<MotionMode>(['AUTO', 'CONTRARY', 'OBLIQUE', 'PARALLEL', 'SIMILAR']);
const VALID_REGISTERS = new Set<RegisterRow>(['C4', 'C3', 'C2']);
const VALID_INVERSIONS = new Set<InversionModifier>(['R', '1st', '2nd']);
const VALID_EXTENSIONS = new Set<ExtensionModifier>(['7th', '9th', '11th', '13th', 'alt', 'diss']);
const VALID_FUNCTIONS = new Set<BarSlot['functionTag']>([
  'TONIC',
  'PREDOMINANT',
  'MEDIANT',
  'DOMINANT',
  'SUBMEDIANT',
  'LEADING',
]);
const VALID_COMPOSERS = new Set<ComposerArpStyle>(COMPOSER_ORDER);
const VALID_DYNAMICS = new Set<DynamicLevel>(DYNAMIC_ORDER);
const VALID_MEL_MOTIONS = new Set<MelodyMotion>(MELODY_MOTION_ORDER);
const VALID_MEL_ARCS = new Set<MelodyArcBars>(MELODY_ARC_ORDER);
const VALID_DOUBLE_BASS = new Set<DoubleBassMode>(['OFF', '8VB', 'ARCO']);
const VALID_BASS_PAT = new Set<BassPattern>(['PEDAL', 'OCTAVE', 'HABANERA', 'OSTINATO', 'WALK', 'OFF']);
const VALID_TENOR_PAT = new Set<TenorPattern>(['SUSTAIN', 'STRIDE', 'PULSE', 'ALBERTI', 'OFF']);
const VALID_ALTO_PAT = new Set<AltoPattern>(['SUSTAIN', 'OFFBEAT', 'COUNTER', 'TREMOLO', 'OFF']);
const VALID_ARP_RATES = new Set<ArpRate>(['1/8', '1/16', '1/32']);
const VALID_REPERTOIRE = new Set<RepertoireId>(['INESSA', 'BACH', 'BEETHOVEN', 'TRISTAN', 'ARABESQUE', 'VOILES']);
const VALID_STEP_GRIDS = new Set<StepGridSize>([0, 1, 2, 4, 16]);
const VALID_RATE_DIVS = new Set<number>([0.25, 0.5, 1, 2, 4]);

function clamp(v: number, lo: number, hi: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : v > hi ? hi : v;
}

function asObj(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function sanitizeMidiEventList(raw: unknown): readonly MidiNoteEvent[] {
  if (!Array.isArray(raw)) return Object.freeze([]);
  const out: MidiNoteEvent[] = [];
  for (let i = 0; i < raw.length && out.length < 128; i++) {
    const o = asObj(raw[i]);
    if (!o) continue;
    const midi = Math.round(clamp(Number(o.midi), 21, 108, -1));
    if (midi < 21 || midi > 108) continue;
    out.push(
      Object.freeze({
        midi,
        startSubdiv: Math.round(clamp(Number(o.startSubdiv), 0, 15, 0)),
        subFrac: clamp(Number(o.subFrac), 0, 0.999, 0),
        durSixteenths: clamp(Number(o.durSixteenths), 0.25, 64, 2),
        velocity: Math.round(clamp(Number(o.velocity), 1, 127, 92)),
      })
    );
  }
  out.sort((a, b) => a.startSubdiv - b.startSubdiv || a.subFrac - b.subFrac || a.midi - b.midi);
  return Object.freeze(out);
}

function sanitizeModSlot(raw: unknown, fallbackBase: number): SerializedModSlot {
  const o = asObj(raw);
  if (!o) return Object.freeze({ base: fallbackBase, glyphId: null, rateDiv: 1 });
  const base = clamp(Number(o.base), 0, 1, fallbackBase);
  const rawGlyph = o.glyphId;
  const glyphId =
    rawGlyph === null || rawGlyph === undefined
      ? null
      : Math.round(clamp(Number(rawGlyph), 1, 16, 1));
  const rawRate = Number(o.rateDiv);
  const rateDiv = VALID_RATE_DIVS.has(rawRate) ? rawRate : 1;
  return Object.freeze({ base, glyphId, rateDiv });
}

function sanitizeBarSlot(raw: unknown, idx: number, warnings: string[]): BarSlot {
  const o = asObj(raw);
  if (!o) {
    warnings.push(`Bar ${idx + 1} was malformed; replaced with empty bar.`);
    return Object.freeze({
      barIdx: idx,
      degreeIdx: 0,
      roman: '—',
      functionTag: 'TONIC',
      registerRow: 'C3',
      inversion: 'R',
      extensions: Object.freeze([]),
      voicingMidi: Object.freeze([]),
      regTarget: 0.45,
      disTarget: 0.16,
      icv: '<000000>',
      tension: 0,
      auditText: `Empty Bar ${idx + 1}`,
      parallelClean: true,
      overrideUsed: false,
    });
  }

  const rawVoicing = Array.isArray(o.voicingMidi) ? o.voicingMidi : [];
  const voicingClean: number[] = [];
  for (let i = 0; i < rawVoicing.length && voicingClean.length < 8; i++) {
    const m = Math.round(clamp(Number(rawVoicing[i]), 21, 108, -1));
    if (m >= 21 && m <= 108) voicingClean.push(m);
  }
  voicingClean.sort((a, b) => a - b);

  const rawExts = Array.isArray(o.extensions) ? o.extensions : [];
  const extsClean: ExtensionModifier[] = [];
  for (let i = 0; i < rawExts.length; i++) {
    const ext = rawExts[i] as ExtensionModifier;
    if (VALID_EXTENSIONS.has(ext) && !extsClean.includes(ext)) extsClean.push(ext);
  }

  const degreeIdx = Math.round(clamp(Number(o.degreeIdx), 0, 7, 0));
  const VALID_CHROMATICS = new Set<string>([
    'V_OF_V', 'V_OF_VI', 'V_OF_IV', 'V_OF_II', 'VII_OF_V', 'BORROW_IV', 'BORROW_BVI', 'NEAPOLITAN',
  ]);
  const chromaticKind =
    typeof o.chromaticKind === 'string' && VALID_CHROMATICS.has(o.chromaticKind)
      ? (o.chromaticKind as BarSlot['chromaticKind'])
      : undefined;
  const registerRow = VALID_REGISTERS.has(o.registerRow as RegisterRow)
    ? (o.registerRow as RegisterRow)
    : 'C3';
  const inversion = VALID_INVERSIONS.has(o.inversion as InversionModifier)
    ? (o.inversion as InversionModifier)
    : 'R';
  const functionTag = VALID_FUNCTIONS.has(o.functionTag as BarSlot['functionTag'])
    ? (o.functionTag as BarSlot['functionTag'])
    : 'TONIC';
  const roman = typeof o.roman === 'string' && o.roman.length > 0 ? o.roman.slice(0, 16) : '—';

  const noteEvents =
    o.noteEvents !== undefined ? sanitizeMidiEventList(o.noteEvents) : undefined;
  const harmonicRhythm = isValidHarmonicRhythmId(o.harmonicRhythm) ? o.harmonicRhythm : undefined;
  const leadInRoman =
    typeof o.leadInRoman === 'string' && o.leadInRoman.length > 0
      ? o.leadInRoman.slice(0, 16)
      : undefined;
  const leadInEvents =
    o.leadInEvents !== undefined ? sanitizeMidiEventList(o.leadInEvents) : undefined;
  const melodyEvents =
    o.melodyEvents !== undefined ? sanitizeMidiEventList(o.melodyEvents) : undefined;

  const duration =
    typeof o.duration === 'number' && Number.isFinite(o.duration)
      ? clamp(o.duration, 0, 1, 0.72)
      : undefined;
  const spread =
    typeof o.spread === 'number' && Number.isFinite(o.spread)
      ? clamp(o.spread, 0, 1, 0.5)
      : undefined;
  const cadence =
    typeof o.cadence === 'number' && Number.isFinite(o.cadence)
      ? clamp(o.cadence, 0, 1, 0.5)
      : undefined;
  const dissonance =
    typeof o.dissonance === 'number' && Number.isFinite(o.dissonance)
      ? clamp(o.dissonance, 0, 1, 0.2)
      : undefined;
  const motion = VALID_MOTIONS.has(o.motion as MotionMode)
    ? (o.motion as MotionMode)
    : undefined;
  const motionDir: MotionDirection | undefined =
    o.motionDir === 1 || o.motionDir === -1 ? o.motionDir : undefined;
  const dynamic = VALID_DYNAMICS.has(o.dynamic as DynamicLevel)
    ? (o.dynamic as DynamicLevel)
    : undefined;

  return Object.freeze({
    barIdx: idx,
    degreeIdx,
    ...(chromaticKind !== undefined ? { chromaticKind } : {}),
    roman,
    functionTag,
    registerRow,
    inversion,
    extensions: Object.freeze(extsClean),
    voicingMidi: Object.freeze(voicingClean),
    ...(noteEvents !== undefined ? { noteEvents } : {}),
    ...(harmonicRhythm !== undefined ? { harmonicRhythm } : {}),
    ...(leadInRoman !== undefined ? { leadInRoman } : {}),
    ...(leadInEvents !== undefined ? { leadInEvents } : {}),
    ...(melodyEvents !== undefined ? { melodyEvents } : {}),
    regTarget: clamp(Number(o.regTarget), 0, 1, 0.5),
    disTarget: clamp(Number(o.disTarget), 0, 1, 0.2),
    icv: typeof o.icv === 'string' && o.icv.length > 0 ? o.icv.slice(0, 16) : '<000000>',
    tension: Math.round(clamp(Number(o.tension), 0, 6, 0)),
    auditText: typeof o.auditText === 'string' ? o.auditText.slice(0, 200) : '',
    parallelClean: o.parallelClean !== false,
    overrideUsed: Boolean(o.overrideUsed),
    ...(duration !== undefined ? { duration } : {}),
    ...(spread !== undefined ? { spread } : {}),
    ...(cadence !== undefined ? { cadence } : {}),
    ...(dissonance !== undefined ? { dissonance } : {}),
    ...(motion !== undefined ? { motion } : {}),
    ...(motionDir !== undefined ? { motionDir } : {}),
    ...(dynamic !== undefined ? { dynamic } : {}),
  });
}

/**
 * Compile a portable, versioned DAW session state object from any live InessaSnapshot.
 * Directly models JUCE AudioProcessor::getStateInformation().
 */
export function serializeProject(snapshot: InessaSnapshot, customTitle?: string): InessaProjectState {
  const keyLabel = `${NOTE_NAMES[snapshot.key.tonicPc]} ${snapshot.key.mode}`;
  const defaultTitle =
    snapshot.interaction.importedTitle ??
    (snapshot.interaction.activeRepertoire !== 'INESSA'
      ? `${snapshot.interaction.activeRepertoire} (${keyLabel})`
      : `Inessa ${keyLabel} ${snapshot.transport.bpm}bpm`);

  return Object.freeze({
    format: INESSA_PROJECT_FORMAT,
    schemaVersion: INESSA_PROJECT_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    title: (customTitle ?? defaultTitle).slice(0, 80),
    key: Object.freeze({
      tonicPc: snapshot.key.tonicPc,
      mode: snapshot.key.mode,
      minorVariant: snapshot.key.minorVariant,
    }),
    transport: Object.freeze({
      bpm: snapshot.transport.bpm,
      ppmFine: snapshot.transport.ppmFine,
      phaseOffsetMs: snapshot.transport.phaseOffsetMs,
      loopStart: snapshot.transport.loopStart,
      loopEnd: snapshot.transport.loopEnd,
      loopEnabled: snapshot.transport.loopEnabled,
    }),
    chords: Object.freeze({
      active: snapshot.chords.active,
      doubleBass: snapshot.chords.doubleBass,
      glyphId: snapshot.chords.glyphId,
      rateDiv: snapshot.chords.rateDiv,
      bars: snapshot.chords.bars,
    }),
    arp: Object.freeze({
      active: snapshot.arp.active,
      composer: snapshot.arp.composer,
      glyphId: snapshot.arp.glyphId,
      rate: snapshot.arp.rate,
      gate: snapshot.arp.gate,
      swing: snapshot.arp.swing,
    }),
    melody: Object.freeze({
      active: snapshot.melody.active,
      composer: snapshot.melody.composer,
      motion: snapshot.melody.motion,
      arcBars: snapshot.melody.arcBars,
    }),
    satbPatterns: Object.freeze({
      bass: snapshot.satbPatterns.bass,
      tenor: snapshot.satbPatterns.tenor,
      alto: snapshot.satbPatterns.alto,
      soprano: snapshot.satbPatterns.soprano,
    }),
    modMatrix: Object.freeze({
      dissonance: Object.freeze({
        base: snapshot.modMatrix.dissonance.base,
        glyphId: snapshot.modMatrix.dissonance.glyphId,
        rateDiv: snapshot.modMatrix.dissonance.rateDiv,
      }),
      spread: Object.freeze({
        base: snapshot.modMatrix.spread.base,
        glyphId: snapshot.modMatrix.spread.glyphId,
        rateDiv: snapshot.modMatrix.spread.rateDiv,
      }),
      cadence: Object.freeze({
        base: snapshot.modMatrix.cadence.base,
        glyphId: snapshot.modMatrix.cadence.glyphId,
        rateDiv: snapshot.modMatrix.cadence.rateDiv,
      }),
      duration: Object.freeze({
        base: snapshot.modMatrix.duration.base,
        glyphId: snapshot.modMatrix.duration.glyphId,
        rateDiv: snapshot.modMatrix.duration.rateDiv,
      }),
    }),
    voiceLeading: Object.freeze({
      motion: snapshot.voiceLeading.motion,
      motionDir: snapshot.voiceLeading.motionDir,
      dynamic: snapshot.voiceLeading.dynamic,
      autoFree: snapshot.voiceLeading.autoFree,
      wedgeExch: snapshot.voiceLeading.wedgeExch,
      latchPrev: snapshot.voiceLeading.latchPrev,
      override: snapshot.voiceLeading.override,
    }),
    corridorView: Object.freeze({
      viewportMode: snapshot.corridorView.viewportMode,
      rollView: snapshot.corridorView.rollView,
      splitOrientation: snapshot.corridorView.splitOrientation,
      followPlayhead: snapshot.corridorView.followPlayhead,
      cameraPreset: snapshot.corridorView.cameraPreset,
    }),
    interaction: Object.freeze({
      railMode: snapshot.interaction.railMode,
      perfRailMode: snapshot.interaction.perfRailMode,
      stepGrid: snapshot.interaction.stepGrid,
      stepArmed: snapshot.interaction.stepArmed,
      activeRepertoire: snapshot.interaction.activeRepertoire,
      activeComboIdx: snapshot.interaction.activeComboIdx,
      importedTitle: snapshot.interaction.importedTitle,
      composeAssistActive: snapshot.interaction.composeAssistActive,
    }),
    audio: Object.freeze({
      volume: snapshot.audio.volume,
      tone: snapshot.audio.tone,
    }),
  });
}

/** Serialize snapshot to a formatted JSON string suitable for .inessa preset files or JUCE XML/MemoryBlock */
export function serializeProjectToJson(snapshot: InessaSnapshot, customTitle?: string): string {
  return JSON.stringify(serializeProject(snapshot, customTitle), null, 2);
}

/**
 * Strictly validate, clamp, and deserialize a JSON string or raw object into a safe InessaProjectState.
 * Directly models JUCE AudioProcessor::setStateInformation() — guaranteed never to throw or poison state.
 */
export function deserializeProject(raw: string | unknown): DeserializeProjectResult {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return {
        ok: false,
        error: `Invalid JSON: ${err instanceof Error ? err.message : 'parse failed'}`,
      };
    }
  }

  const root = asObj(parsed);
  if (!root) return { ok: false, error: 'Project root must be a JSON object.' };
  if (root.format !== INESSA_PROJECT_FORMAT) {
    return {
      ok: false,
      error: `Unrecognized project format "${String(root.format ?? '')}" (expected "${INESSA_PROJECT_FORMAT}").`,
    };
  }
  const schemaVer = Number(root.schemaVersion);
  if (!Number.isInteger(schemaVer) || schemaVer < 1 || schemaVer > INESSA_PROJECT_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported schemaVersion ${String(root.schemaVersion)} (supported: 1..${INESSA_PROJECT_SCHEMA_VERSION}).`,
    };
  }

  const chordsObj = asObj(root.chords);
  if (!chordsObj || !Array.isArray(chordsObj.bars) || chordsObj.bars.length === 0) {
    return { ok: false, error: 'Project contains no valid chords.bars array.' };
  }

  const warnings: string[] = [];
  const rawBars = chordsObj.bars.slice(0, 256);
  if (chordsObj.bars.length > 256) {
    warnings.push(`Truncated bars from ${chordsObj.bars.length} to maximum 256.`);
  }
  const bars: BarSlot[] = [];
  for (let i = 0; i < rawBars.length; i++) {
    bars.push(sanitizeBarSlot(rawBars[i], i, warnings));
  }
  const totalBars = bars.length;

  const keyObj = asObj(root.key) ?? {};
  const tonicPc = Math.round(clamp(Number(keyObj.tonicPc), 0, 11, 0));
  const mode: 'minor' | 'major' = keyObj.mode === 'major' ? 'major' : 'minor';
  const minorVariant: 'harmonic' | 'natural' =
    keyObj.minorVariant === 'natural' ? 'natural' : 'harmonic';

  const trObj = asObj(root.transport) ?? {};
  const bpm = Math.round(clamp(Number(trObj.bpm), 40, 220, 124));
  const ppmFine = clamp(Number(trObj.ppmFine), -1, 1, 0);
  const phaseOffsetMs = clamp(Number(trObj.phaseOffsetMs), -120, 120, 0);
  const loopStart = Math.round(clamp(Number(trObj.loopStart), 0, totalBars - 1, 0));
  const loopEnd = Math.round(clamp(Number(trObj.loopEnd), loopStart + 1, totalBars, totalBars));
  const loopEnabled = trObj.loopEnabled !== false;

  const doubleBass = VALID_DOUBLE_BASS.has(chordsObj.doubleBass as DoubleBassMode)
    ? (chordsObj.doubleBass as DoubleBassMode)
    : 'OFF';
  const chordsGlyph = Math.round(clamp(Number(chordsObj.glyphId), 1, 16, 1));
  const chordsRateDiv = VALID_RATE_DIVS.has(Number(chordsObj.rateDiv))
    ? Number(chordsObj.rateDiv)
    : 1;

  const arpObj = asObj(root.arp) ?? {};
  const arpComposer = VALID_COMPOSERS.has(arpObj.composer as ComposerArpStyle)
    ? (arpObj.composer as ComposerArpStyle)
    : 'CONTOUR';
  const arpRate = VALID_ARP_RATES.has(arpObj.rate as ArpRate) ? (arpObj.rate as ArpRate) : '1/16';

  const melObj = asObj(root.melody) ?? {};
  const melComposer = VALID_COMPOSERS.has(melObj.composer as ComposerArpStyle)
    ? (melObj.composer as ComposerArpStyle)
    : 'CONTOUR';
  const melMotion = VALID_MEL_MOTIONS.has(melObj.motion as MelodyMotion)
    ? (melObj.motion as MelodyMotion)
    : 'ARCH';
  const melArc = VALID_MEL_ARCS.has(melObj.arcBars as MelodyArcBars)
    ? (melObj.arcBars as MelodyArcBars)
    : 4;

  const satbObj = asObj(root.satbPatterns) ?? {};
  const bassPat = VALID_BASS_PAT.has(satbObj.bass as BassPattern)
    ? (satbObj.bass as BassPattern)
    : 'PEDAL';
  const tenorPat = VALID_TENOR_PAT.has(satbObj.tenor as TenorPattern)
    ? (satbObj.tenor as TenorPattern)
    : 'SUSTAIN';
  const altoPat = VALID_ALTO_PAT.has(satbObj.alto as AltoPattern)
    ? (satbObj.alto as AltoPattern)
    : 'SUSTAIN';
  const rawSop = satbObj.soprano as SopranoPattern;
  const sopPat: SopranoPattern =
    rawSop === 'HOLD' || rawSop === 'OFF' || VALID_COMPOSERS.has(rawSop as ComposerArpStyle)
      ? rawSop
      : 'HOLD';

  const modObj = asObj(root.modMatrix) ?? {};

  const vlObj = asObj(root.voiceLeading) ?? {};
  const vlMotion = VALID_MOTIONS.has(vlObj.motion as MotionMode)
    ? (vlObj.motion as MotionMode)
    : 'AUTO';
  const vlMotionDir: MotionDirection = vlObj.motionDir === -1 ? -1 : 1;
  const vlDynamic = VALID_DYNAMICS.has(vlObj.dynamic as DynamicLevel)
    ? (vlObj.dynamic as DynamicLevel)
    : 'mf';
  const vlAutoFree: AutoFreeMode = vlObj.autoFree === 'FREE' ? 'FREE' : 'AUTO';
  const vlWedge: WedgeExchMode =
    vlObj.wedgeExch === 'WEDGE' || vlObj.wedgeExch === 'EXCH' ? vlObj.wedgeExch : 'OFF';
  const vlLatch: LatchPrevMode =
    vlObj.latchPrev === 'LATCH' || vlObj.latchPrev === 'PREV' ? vlObj.latchPrev : 'OFF';

  const viewObj = asObj(root.corridorView) ?? {};
  const viewportMode: ViewportMode = viewObj.viewportMode === 'corridor' ? 'corridor' : 'roll';
  const rollView: RollViewMode =
    viewObj.rollView === 'SPLIT' || viewObj.rollView === 'MEL' || viewObj.rollView === 'ARP'
      ? viewObj.rollView
      : 'ROLL';
  const splitOrientation: SplitOrientation = viewObj.splitOrientation === 'STACK' ? 'STACK' : 'SIDE';
  const camNum = Math.round(clamp(Number(viewObj.cameraPreset), 1, 3, 1)) as CameraPreset;

  const intObj = asObj(root.interaction) ?? {};
  const railMode: 'CHORDS' | 'ARP' = intObj.railMode === 'ARP' ? 'ARP' : 'CHORDS';
  const perfRailMode: PerfRailMode =
    intObj.perfRailMode === 'COMPOSERS' ||
    intObj.perfRailMode === 'COMBO' ||
    intObj.perfRailMode === 'PIECE'
      ? intObj.perfRailMode
      : 'BARS';
  const stepGrid = VALID_STEP_GRIDS.has(intObj.stepGrid as StepGridSize)
    ? (intObj.stepGrid as StepGridSize)
    : 0;
  const activeRepertoire = VALID_REPERTOIRE.has(intObj.activeRepertoire as RepertoireId)
    ? (intObj.activeRepertoire as RepertoireId)
    : 'INESSA';
  const activeComboIdx =
    typeof intObj.activeComboIdx === 'number' &&
    Number.isInteger(intObj.activeComboIdx) &&
    intObj.activeComboIdx >= 0 &&
    intObj.activeComboIdx <= 9
      ? intObj.activeComboIdx
      : null;
  const importedTitle =
    typeof intObj.importedTitle === 'string' && intObj.importedTitle.length > 0
      ? intObj.importedTitle.slice(0, 80)
      : null;

  const audObj = asObj(root.audio) ?? {};
  const audTone: 'grand' | 'felt' = audObj.tone === 'felt' ? 'felt' : 'grand';
  const audVol = clamp(Number(audObj.volume), 0, 1, 0.86);

  const project: InessaProjectState = Object.freeze({
    format: INESSA_PROJECT_FORMAT,
    schemaVersion: INESSA_PROJECT_SCHEMA_VERSION,
    savedAt: typeof root.savedAt === 'string' ? root.savedAt : new Date().toISOString(),
    title: typeof root.title === 'string' && root.title.length > 0 ? root.title.slice(0, 80) : 'Untitled Inessa Project',
    key: Object.freeze({ tonicPc, mode, minorVariant }),
    transport: Object.freeze({ bpm, ppmFine, phaseOffsetMs, loopStart, loopEnd, loopEnabled }),
    chords: Object.freeze({
      active: chordsObj.active !== false,
      doubleBass,
      glyphId: chordsGlyph,
      rateDiv: chordsRateDiv,
      bars: Object.freeze(bars),
    }),
    arp: Object.freeze({
      active: Boolean(arpObj.active),
      composer: arpComposer,
      glyphId: Math.round(clamp(Number(arpObj.glyphId), 1, 16, 1)),
      rate: arpRate,
      gate: clamp(Number(arpObj.gate), 0.1, 1.0, 0.65),
      swing: clamp(Number(arpObj.swing), 0.0, 0.45, 0.0),
    }),
    melody: Object.freeze({
      active: Boolean(melObj.active),
      composer: melComposer,
      motion: melMotion,
      arcBars: melArc,
    }),
    satbPatterns: Object.freeze({
      bass: bassPat,
      tenor: tenorPat,
      alto: altoPat,
      soprano: sopPat,
    }),
    modMatrix: Object.freeze({
      dissonance: sanitizeModSlot(modObj.dissonance, 0.18),
      spread: sanitizeModSlot(modObj.spread, 0.56),
      cadence: sanitizeModSlot(modObj.cadence, 0.5),
      duration: sanitizeModSlot(modObj.duration, 0.72),
    }),
    voiceLeading: Object.freeze({
      motion: vlMotion,
      motionDir: vlMotionDir,
      dynamic: vlDynamic,
      autoFree: vlAutoFree,
      wedgeExch: vlWedge,
      latchPrev: vlLatch,
      override: Boolean(vlObj.override),
    }),
    corridorView: Object.freeze({
      viewportMode,
      rollView,
      splitOrientation,
      followPlayhead: viewObj.followPlayhead !== false,
      cameraPreset: camNum,
    }),
    interaction: Object.freeze({
      railMode,
      perfRailMode,
      stepGrid,
      stepArmed: intObj.stepArmed !== false,
      activeRepertoire,
      activeComboIdx,
      importedTitle,
      composeAssistActive: Boolean(intObj.composeAssistActive),
    }),
    audio: Object.freeze({
      volume: audVol,
      tone: audTone,
    }),
  });

  return { ok: true, project, warnings };
}

/** Browser helper: download the active workstation session as a portable .inessa preset file */
export function downloadProjectPreset(snapshot: InessaSnapshot): void {
  const json = serializeProjectToJson(snapshot);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const keySlug = `${NOTE_NAMES[snapshot.key.tonicPc].replace('#', 's').toLowerCase()}_${snapshot.key.mode}`;
  const a = document.createElement('a');
  a.href = url;
  a.download = `inessa_${keySlug}_${snapshot.transport.bpm}bpm.inessa`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
