import type {
  BarSlot,
  DynamicLevel,
  ExtensionModifier,
  InessaCommand,
  InessaSnapshot,
  InversionModifier,
  KnobDestination,
  ModSlot,
  MotionDirection,
  RegisterRow,
} from '../types/state';
import { COMPOSER_ORDER } from './arpEngine';
import { computeEffectiveMod, sampleContour } from './contourTable';
import { NOTE_NAMES, lookupTransitionEdge } from './harmonyLut';
import { MELODY_ARC_ORDER, MELODY_MOTION_ORDER } from './melodyEngine';
import { REPERTOIRE_ORDER, REPERTOIRE_PRESETS, buildRepertoireBars } from './repertoirePresets';
import {
  ALTO_PATTERN_ORDER,
  BASS_PATTERN_ORDER,
  ORCHESTRATION_COMBOS,
  SOPRANO_PATTERN_ORDER,
  TENOR_PATTERN_ORDER,
} from './satbRhythms';
import { atomicSchedule } from './scheduleBuffer';
import { buildBarSlot, selectNextDegreeO1 } from './voiceLeading';

const MAX_HISTORY = 64;

/** Default initial 16-bar C Minor classical phrase seed */
const INITIAL_DEGREES: readonly number[] = [
  0, 3, 1, 4, 5, 3, 4, 0, // Bars 1-8: i -> iv -> ii° -> V7 -> VI -> iv -> V7 -> i
  0, 5, 1, 6, 0, 3, 4, 7, // Bars 9-16: i -> VI -> ii° -> vii°7 -> i -> iv -> V7 -> i'
];

function makeModSlot(base: number, glyphId: number | null, rateDiv = 1, stepIdx = 0): ModSlot {
  const effective = computeEffectiveMod({ base, glyphId, stepIdx });
  return Object.freeze({ base, glyphId, rateDiv, stepIdx, effective });
}

function buildInitialBars(stateLike: {
  tonicPc: number;
  mode: 'minor' | 'major';
  minorVariant: 'harmonic' | 'natural';
  chordsGlyphId: number;
  dissonanceSlot: ModSlot;
  spread: number;
  motion: InessaSnapshot['voiceLeading']['motion'];
  wedgeExch: InessaSnapshot['voiceLeading']['wedgeExch'];
}): readonly BarSlot[] {
  const bars: BarSlot[] = [];
  for (let i = 0; i < 16; i++) {
    const degreeIdx = INITIAL_DEGREES[i];
    const regTarget = sampleContour(stateLike.chordsGlyphId, i);
    const disTarget = computeEffectiveMod({
      base: stateLike.dissonanceSlot.base,
      glyphId: stateLike.dissonanceSlot.glyphId,
      stepIdx: i,
    });
    const registerRow: RegisterRow = regTarget > 0.66 ? 'C4' : regTarget < 0.33 ? 'C2' : 'C3';
    const extensions: ExtensionModifier[] = degreeIdx === 4 || degreeIdx === 6 ? ['7th'] : [];
    const bar = buildBarSlot({
      barIdx: i,
      prevBar: i > 0 ? bars[i - 1] : null,
      tonicPc: stateLike.tonicPc,
      mode: stateLike.mode,
      minorVariant: stateLike.minorVariant,
      degreeIdx,
      registerRow,
      inversion: 'R',
      extensions,
      regTarget,
      disTarget,
      spread: stateLike.spread,
      motion: stateLike.motion,
      motionDir: 1,
      wedgeExch: stateLike.wedgeExch,
      overrideUsed: false,
      dynamic: 'mf',
    });
    bars.push(bar);
  }
  return Object.freeze(bars);
}

/** Re-project corridor targets & voicings cleanly when key, motion, or contour glyph changes.
 *  Preserves empty FRESH bars (never repopulates blank bars!) and imported exact MIDI noteEvents. */
function reprojectAllBars(state: InessaSnapshot, regenerateDegrees = false): readonly BarSlot[] {
  const bars: BarSlot[] = [];
  const spreadEff = state.modMatrix.spread.effective;
  const cadEff = state.modMatrix.cadence.effective;
  const totalBars = state.chords.bars.length;
  let lastNonEmptyBar: BarSlot | null = null;

  for (let i = 0; i < totalBars; i++) {
    const existing = state.chords.bars[i];
    const regTarget = sampleContour(state.chords.glyphId, Math.floor(i * state.chords.rateDiv) % 16);
    const disStep = Math.floor(i * state.modMatrix.dissonance.rateDiv) % 16;
    const disTarget = computeEffectiveMod({
      base: state.modMatrix.dissonance.base,
      glyphId: state.modMatrix.dissonance.glyphId,
      stepIdx: disStep,
    });

    const hasNoteEvents = Boolean(existing.noteEvents && existing.noteEvents.length > 0);
    const isBlankBar = existing.voicingMidi.length === 0 && !hasNoteEvents;

    // Never populate notes into blank FRESH bars when tweaking motion, knobs, key, or glyphs!
    if (isBlankBar) {
      bars.push(
        Object.freeze({
          ...existing,
          regTarget,
          disTarget,
        })
      );
      continue;
    }

    // Preserve exact imported MIDI note events untouched
    if (hasNoteEvents) {
      const kept = Object.freeze({
        ...existing,
        regTarget,
        disTarget,
      });
      bars.push(kept);
      lastNonEmptyBar = kept;
      continue;
    }

    let degreeIdx = existing.degreeIdx;
    let registerRow = existing.registerRow;
    let extensions = existing.extensions;
    let overrideUsed = existing.overrideUsed;

    if (regenerateDegrees && i > 0 && lastNonEmptyBar !== null) {
      const next = selectNextDegreeO1({
        fromDegree: lastNonEmptyBar.degreeIdx,
        barIdx: i,
        regTarget,
        disTarget,
        cadenceWeight: cadEff,
        autoFree: state.voiceLeading.autoFree,
        override: state.voiceLeading.override,
      });
      degreeIdx = next.degreeIdx;
      registerRow = next.registerRow;
      extensions = next.extensions;
      overrideUsed = next.overrideUsed;
    }

    const rebuilt = buildBarSlot({
      barIdx: i,
      prevBar: lastNonEmptyBar,
      tonicPc: state.key.tonicPc,
      mode: state.key.mode,
      minorVariant: state.key.minorVariant,
      degreeIdx,
      registerRow,
      inversion: existing.inversion,
      extensions,
      regTarget,
      disTarget,
      spread: existing.spread ?? spreadEff,
      motion: existing.motion ?? state.voiceLeading.motion,
      motionDir: existing.motionDir ?? state.voiceLeading.motionDir,
      wedgeExch: state.voiceLeading.wedgeExch,
      overrideUsed,
      dynamic: existing.dynamic ?? state.voiceLeading.dynamic,
    });
    const finalBar: BarSlot = Object.freeze({
      ...rebuilt,
      duration: existing.duration,
      spread: existing.spread,
      cadence: existing.cadence,
      dissonance: existing.dissonance,
      motion: existing.motion,
      motionDir: existing.motionDir,
      dynamic: existing.dynamic,
    });
    bars.push(finalBar);
    lastNonEmptyBar = finalBar;
  }
  return Object.freeze(bars);
}

/** Re-voices and stamps ONLY a single armed bar — leaving every other bar 100% frozen! */
function rebuildSingleBar(
  state: InessaSnapshot,
  targetIdx: number,
  changedDest?: KnobDestination | 'motion' | 'dynamic'
): readonly BarSlot[] {
  const existing = state.chords.bars[targetIdx];
  if (!existing) return state.chords.bars;
  const hasNoteEvents = Boolean(existing.noteEvents && existing.noteEvents.length > 0);
  if (existing.voicingMidi.length === 0 || hasNoteEvents) {
    return state.chords.bars;
  }

  const durEff = state.modMatrix.duration.effective;
  const spreadEff = state.modMatrix.spread.effective;
  const cadEff = state.modMatrix.cadence.effective;
  const disEff = state.modMatrix.dissonance.effective;

  // Fast path: DURATION, CADENCE, or DYNAMIC change on an existing bar only stamps that parameter (voicing untouched!)
  if (changedDest === 'duration' || changedDest === 'cadence' || changedDest === 'dynamic') {
    const nextBars = [...state.chords.bars];
    nextBars[targetIdx] = Object.freeze({
      ...existing,
      duration: changedDest === 'duration' ? durEff : (existing.duration ?? durEff),
      cadence: changedDest === 'cadence' ? cadEff : (existing.cadence ?? cadEff),
      dynamic: changedDest === 'dynamic' ? state.voiceLeading.dynamic : (existing.dynamic ?? state.voiceLeading.dynamic),
    });
    return Object.freeze(nextBars);
  }

  let prevNonEmpty: BarSlot | null = null;
  for (let p = targetIdx - 1; p >= 0; p--) {
    const candidate = state.chords.bars[p];
    if (candidate && candidate.voicingMidi.length > 0) {
      prevNonEmpty = candidate;
      break;
    }
  }

  let nextExtensions: readonly ExtensionModifier[] = existing.extensions;
  if (changedDest === 'dissonance') {
    if (disEff < 0.32) nextExtensions = [];
    else if (disEff < 0.65) nextExtensions = ['7th'];
    else if (disEff < 0.85) nextExtensions = ['7th', '9th'];
    else nextExtensions = ['7th', '9th', 'alt'];
  }

  const rebuilt = buildBarSlot({
    barIdx: targetIdx,
    prevBar: prevNonEmpty,
    tonicPc: state.key.tonicPc,
    mode: state.key.mode,
    minorVariant: state.key.minorVariant,
    degreeIdx: existing.degreeIdx,
    registerRow: existing.registerRow,
    inversion: existing.inversion,
    extensions: nextExtensions,
    regTarget: existing.regTarget,
    disTarget: changedDest === 'dissonance' ? disEff : (existing.dissonance ?? existing.disTarget),
    spread: changedDest === 'spread' ? spreadEff : (existing.spread ?? spreadEff),
    motion: changedDest === 'motion' ? state.voiceLeading.motion : (existing.motion ?? state.voiceLeading.motion),
    motionDir: changedDest === 'motion' ? state.voiceLeading.motionDir : (existing.motionDir ?? state.voiceLeading.motionDir),
    wedgeExch: state.voiceLeading.wedgeExch,
    overrideUsed: existing.overrideUsed || nextExtensions.includes('alt'),
    duration: existing.duration ?? durEff,
    cadence: existing.cadence ?? cadEff,
    dissonance: changedDest === 'dissonance' ? disEff : (existing.dissonance ?? disEff),
    dynamic: existing.dynamic ?? state.voiceLeading.dynamic,
  });

  const nextBars = [...state.chords.bars];
  nextBars[targetIdx] = rebuilt;
  return Object.freeze(nextBars);
}

/** Recalls a written bar's persisted knob, motion, direction & dynamic settings onto the front-panel controls when arming that bar */
function recallBarControls(
  state: InessaSnapshot,
  barSlot: BarSlot
): {
  modMatrix: InessaSnapshot['modMatrix'];
  motion: InessaSnapshot['voiceLeading']['motion'];
  motionDir: MotionDirection;
  dynamic: DynamicLevel;
} {
  if (barSlot.voicingMidi.length === 0) {
    return {
      modMatrix: state.modMatrix,
      motion: state.voiceLeading.motion,
      motionDir: state.voiceLeading.motionDir,
      dynamic: state.voiceLeading.dynamic,
    };
  }
  const recallSlot = (slot: ModSlot, saved: number | undefined): ModSlot =>
    saved !== undefined ? makeModSlot(saved, slot.glyphId, slot.rateDiv, slot.stepIdx) : slot;

  const modMatrix = Object.freeze({
    duration: recallSlot(state.modMatrix.duration, barSlot.duration),
    spread: recallSlot(state.modMatrix.spread, barSlot.spread),
    cadence: recallSlot(state.modMatrix.cadence, barSlot.cadence),
    dissonance: recallSlot(state.modMatrix.dissonance, barSlot.dissonance ?? barSlot.disTarget),
  });
  const motion = barSlot.motion ?? state.voiceLeading.motion;
  const motionDir: MotionDirection = barSlot.motionDir ?? state.voiceLeading.motionDir;
  const dynamic: DynamicLevel = barSlot.dynamic ?? state.voiceLeading.dynamic;
  return { modMatrix, motion, motionDir, dynamic };
}

export function createInitialSnapshot(): InessaSnapshot {
  const dissonanceSlot = makeModSlot(0.35, 9, 1, 0);
  const spreadSlot = makeModSlot(0.60, null, 1, 0);
  const cadenceSlot = makeModSlot(0.50, null, 1, 0);
  const durationSlot = makeModSlot(0.70, null, 1, 0);

  const bars = buildInitialBars({
    tonicPc: 0,
    mode: 'minor',
    minorVariant: 'harmonic',
    chordsGlyphId: 1,
    dissonanceSlot,
    spread: spreadSlot.effective,
    motion: 'AUTO',
    wedgeExch: 'OFF',
  });

  const b0 = bars[0];

  return Object.freeze({
    version: 1,
    key: Object.freeze({
      tonicPc: 0,
      tonicName: 'C',
      mode: 'minor',
      minorVariant: 'harmonic',
    }),
    transport: Object.freeze({
      playing: false,
      recording: false,
      bpm: 124,
      ppmFine: 0,
      bar: 1,
      beat: 1,
      subTick: 0,
      step: 0,
      lookaheadK: 16,
      loopStart: 0,
      loopEnd: 16,
      loopEnabled: true,
    }),
    chords: Object.freeze({
      active: true,
      doubleBass: 'OFF',
      glyphId: 1,
      stepIdx: 0,
      rateDiv: 1,
      activeDegreeIdx: b0.degreeIdx,
      activeRegister: b0.registerRow,
      activeRoman: b0.roman,
      voicingMidi: b0.voicingMidi,
      regTarget: b0.regTarget,
      disTarget: b0.disTarget,
      bars,
    }),
    arp: Object.freeze({
      active: false,
      composer: 'CONTOUR',
      glyphId: 9,
      stepIdx: 0,
      rate: '1/16',
      gate: 0.65,
      swing: 0.12,
      lastNoteMidi: null,
    }),
    melody: Object.freeze({
      active: false,
      composer: 'CONTOUR',
      motion: 'ARCH',
      arcBars: 4,
      lastNoteMidi: null,
    }),
    satbPatterns: Object.freeze({
      bass: 'PEDAL',
      tenor: 'SUSTAIN',
      alto: 'SUSTAIN',
      soprano: 'HOLD',
    }),
    modMatrix: Object.freeze({
      dissonance: dissonanceSlot,
      spread: spreadSlot,
      cadence: cadenceSlot,
      duration: durationSlot,
    }),
    voiceLeading: Object.freeze({
      motion: 'AUTO',
      motionDir: 1,
      dynamic: 'mf',
      autoFree: 'AUTO',
      wedgeExch: 'OFF',
      latchPrev: 'OFF',
      override: false,
    }),
    corridorView: Object.freeze({
      viewportMode: 'corridor',
      cameraPreset: 1,
      orbitYaw: 0,
      orbitPitch: 0,
      extWindowOpen: false,
    }),
    interaction: Object.freeze({
      railMode: 'CHORDS',
      perfRailMode: 'BARS',
      armedDestination: null,
      writeCursorBar: 0,
      lastTriggerBar: 0,
      activeRepertoire: 'INESSA',
      activeComboIdx: null,
      importedTitle: null,
      composeAssistActive: false,
    }),
    midi: Object.freeze({
      enabled: false,
      outputId: null,
      outputName: 'No MIDI Out',
      multiChannel: true,
      offsetMs: 0,
    }),
    audio: Object.freeze({
      primed: false,
      muted: false,
      volume: 0.86,
      tone: 'grand',
    }),
  });
}

function isUndoableCommand(cmd: InessaCommand): boolean {
  switch (cmd.type) {
    case 'TRIGGER_PAD':
    case 'TOGGLE_CELL_MODIFIER':
    case 'ASSIGN_MOD_GLYPH':
    case 'LOAD_REPERTOIRE':
    case 'CYCLE_REPERTOIRE':
    case 'CYCLE_COMBO':
    case 'IMPORT_MIDI_PHRASE':
    case 'CLEAR_PHRASE':
    case 'COMPOSE_FRESH':
    case 'COMPOSE_AUTO':
    case 'RESET_PATTERNS':
    case 'TOGGLE_SATB_ALL_OFF':
    case 'SET_MOTION':
    case 'SET_DYNAMIC':
    case 'SET_KEY':
      return true;
    default:
      return false;
  }
}

export function reduceSnapshot(state: InessaSnapshot, cmd: InessaCommand): InessaSnapshot {
  const nextVer = state.version + 1;

  switch (cmd.type) {
    case 'PLAY':
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, playing: true }),
      });

    case 'STOP':
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          playing: false,
          recording: false,
          bar: 1,
          beat: 1,
          subTick: 0,
          step: 0,
        }),
        arp: Object.freeze({ ...state.arp, stepIdx: 0, lastNoteMidi: null }),
        melody: Object.freeze({ ...state.melody, lastNoteMidi: null }),
      });

    case 'TOGGLE_REC':
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          recording: !state.transport.recording,
        }),
      });

    case 'SET_BPM': {
      const bpm = Math.max(40, Math.min(220, Math.round(cmd.bpm)));
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, bpm }),
      });
    }

    case 'NUDGE_BPM': {
      const bpm = Math.max(40, Math.min(220, Math.round(state.transport.bpm + cmd.delta)));
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, bpm }),
      });
    }

    case 'SET_PPM_FINE': {
      const ppmFine = Math.max(-1, Math.min(1, Math.round(cmd.value * 100) / 100));
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, ppmFine }),
      });
    }

    case 'SCRUB_BAR': {
      const totalBars = Math.max(1, state.chords.bars.length);
      const step = (state.transport.step + cmd.delta + totalBars) % totalBars;
      const barSlot = state.chords.bars[step];
      const recalled =
        !state.transport.playing || state.interaction.composeAssistActive
          ? recallBarControls(state, barSlot)
          : {
              modMatrix: state.modMatrix,
              motion: state.voiceLeading.motion,
              motionDir: state.voiceLeading.motionDir,
              dynamic: state.voiceLeading.dynamic,
            };
      const vlChanged =
        recalled.motion !== state.voiceLeading.motion ||
        recalled.motionDir !== state.voiceLeading.motionDir ||
        recalled.dynamic !== state.voiceLeading.dynamic;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, step, bar: step + 1, beat: 1, subTick: 0 }),
        modMatrix: recalled.modMatrix,
        voiceLeading: vlChanged
          ? Object.freeze({
              ...state.voiceLeading,
              motion: recalled.motion,
              motionDir: recalled.motionDir,
              dynamic: recalled.dynamic,
            })
          : state.voiceLeading,
        interaction: Object.freeze({ ...state.interaction, writeCursorBar: step }),
        chords: Object.freeze({
          ...state.chords,
          stepIdx: step & 15,
          activeDegreeIdx: barSlot.degreeIdx,
          activeRegister: barSlot.registerRow,
          activeRoman: barSlot.roman,
          voicingMidi: barSlot.voicingMidi,
          regTarget: barSlot.regTarget,
          disTarget: barSlot.disTarget,
        }),
      });
    }

    case 'SET_WRITE_CURSOR': {
      const maxBar = Math.max(0, state.chords.bars.length - 1);
      const idx = Math.max(0, Math.min(maxBar, cmd.barIdx));
      const barSlot = state.chords.bars[idx];
      const recalled =
        !state.transport.playing || state.interaction.composeAssistActive
          ? recallBarControls(state, barSlot)
          : {
              modMatrix: state.modMatrix,
              motion: state.voiceLeading.motion,
              motionDir: state.voiceLeading.motionDir,
              dynamic: state.voiceLeading.dynamic,
            };
      const vlChanged =
        recalled.motion !== state.voiceLeading.motion ||
        recalled.motionDir !== state.voiceLeading.motionDir ||
        recalled.dynamic !== state.voiceLeading.dynamic;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, step: idx, bar: idx + 1, beat: 1, subTick: 0 }),
        modMatrix: recalled.modMatrix,
        voiceLeading: vlChanged
          ? Object.freeze({
              ...state.voiceLeading,
              motion: recalled.motion,
              motionDir: recalled.motionDir,
              dynamic: recalled.dynamic,
            })
          : state.voiceLeading,
        interaction: Object.freeze({ ...state.interaction, writeCursorBar: idx }),
        chords: Object.freeze({
          ...state.chords,
          stepIdx: idx & 15,
          activeDegreeIdx: barSlot.degreeIdx,
          activeRegister: barSlot.registerRow,
          activeRoman: barSlot.roman,
          voicingMidi: barSlot.voicingMidi,
          regTarget: barSlot.regTarget,
          disTarget: barSlot.disTarget,
        }),
      });
    }

    case 'SET_KEY': {
      const tonicPc = cmd.tonicPc !== undefined ? ((cmd.tonicPc % 12) + 12) % 12 : state.key.tonicPc;
      const mode = cmd.mode ?? state.key.mode;
      const minorVariant = cmd.minorVariant ?? state.key.minorVariant;
      const draft: InessaSnapshot = {
        ...state,
        version: nextVer,
        key: Object.freeze({
          tonicPc,
          tonicName: NOTE_NAMES[tonicPc],
          mode,
          minorVariant,
        }),
      };
      const bars = reprojectAllBars(draft, false);
      const cur = bars[draft.transport.step];
      return Object.freeze({
        ...draft,
        chords: Object.freeze({
          ...draft.chords,
          activeRoman: cur.roman,
          voicingMidi: cur.voicingMidi,
          bars,
        }),
      });
    }

    case 'SET_MOTION': {
      // 1-tap directional flip when clicking an already-active non-AUTO motion button!
      const nextDir: MotionDirection =
        cmd.motion === 'AUTO'
          ? 1
          : cmd.motionDir !== undefined
            ? cmd.motionDir
            : state.voiceLeading.motion === cmd.motion
              ? (state.voiceLeading.motionDir === 1 ? -1 : 1)
              : state.voiceLeading.motionDir;
      const draft: InessaSnapshot = {
        ...state,
        version: nextVer,
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          motion: cmd.motion,
          motionDir: nextDir,
        }),
      };
      const targetIdx = state.interaction.writeCursorBar;
      const targetBar = state.chords.bars[targetIdx];
      const isPerBar =
        !state.transport.playing ||
        state.interaction.composeAssistActive ||
        Boolean(targetBar && targetBar.voicingMidi.length === 0);
      const bars = isPerBar
        ? rebuildSingleBar(draft, targetIdx, 'motion')
        : reprojectAllBars(
            {
              ...draft,
              chords: Object.freeze({
                ...draft.chords,
                bars: Object.freeze(
                  draft.chords.bars.map((b) =>
                    Object.freeze({ ...b, motion: undefined, motionDir: undefined })
                  )
                ),
              }),
            },
            false
          );
      const cur = bars[Math.min(draft.transport.step, bars.length - 1)];
      return Object.freeze({
        ...draft,
        chords: Object.freeze({ ...draft.chords, voicingMidi: cur.voicingMidi, bars }),
      });
    }

    case 'SET_DYNAMIC': {
      const draft: InessaSnapshot = {
        ...state,
        version: nextVer,
        voiceLeading: Object.freeze({ ...state.voiceLeading, dynamic: cmd.dynamic }),
      };
      const targetIdx = state.interaction.writeCursorBar;
      const targetBar = state.chords.bars[targetIdx];
      const isPerBar =
        !state.transport.playing ||
        state.interaction.composeAssistActive ||
        Boolean(targetBar && targetBar.voicingMidi.length === 0);
      if (isPerBar) {
        if (!targetBar || targetBar.voicingMidi.length === 0) {
          return Object.freeze(draft);
        }
        const bars = rebuildSingleBar(draft, targetIdx, 'dynamic');
        return Object.freeze({
          ...draft,
          chords: Object.freeze({ ...draft.chords, bars }),
        });
      }
      // Live global dynamic sweep while playing (Compose Assist OFF)
      const bars = Object.freeze(
        draft.chords.bars.map((b) =>
          b.voicingMidi.length > 0 ? Object.freeze({ ...b, dynamic: cmd.dynamic }) : b
        )
      );
      return Object.freeze({
        ...draft,
        chords: Object.freeze({ ...draft.chords, bars }),
      });
    }

    case 'TOGGLE_MELODY_ACTIVE': {
      const nextActive = !state.melody.active;
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({
          ...state.melody,
          active: nextActive,
          lastNoteMidi: nextActive ? state.melody.lastNoteMidi : null,
        }),
      });
    }

    case 'SET_MELODY_COMPOSER':
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({
          ...state.melody,
          composer: cmd.composer,
          active: true,
        }),
      });

    case 'CYCLE_MELODY_COMPOSER': {
      const idx = COMPOSER_ORDER.indexOf(state.melody.composer);
      const nextComp = COMPOSER_ORDER[(idx + 1) % COMPOSER_ORDER.length];
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({
          ...state.melody,
          composer: nextComp,
          active: true,
        }),
      });
    }

    case 'SET_MELODY_MOTION':
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({ ...state.melody, motion: cmd.motion }),
      });

    case 'CYCLE_MELODY_MOTION': {
      const idx = MELODY_MOTION_ORDER.indexOf(state.melody.motion);
      const nextMotion = MELODY_MOTION_ORDER[(idx + 1) % MELODY_MOTION_ORDER.length];
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({ ...state.melody, motion: nextMotion }),
      });
    }

    case 'SET_MELODY_ARC':
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({ ...state.melody, arcBars: cmd.arcBars }),
      });

    case 'CYCLE_MELODY_ARC': {
      const idx = MELODY_ARC_ORDER.indexOf(state.melody.arcBars);
      const nextArc = MELODY_ARC_ORDER[(idx + 1) % MELODY_ARC_ORDER.length];
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({ ...state.melody, arcBars: nextArc }),
      });
    }

    case 'STEP_MELODY_TICK':
      return Object.freeze({
        ...state,
        version: nextVer,
        melody: Object.freeze({ ...state.melody, lastNoteMidi: cmd.noteMidi }),
      });

    case 'CYCLE_AUTO_FREE': {
      const autoFree = state.voiceLeading.autoFree === 'AUTO' ? 'FREE' : 'AUTO';
      return Object.freeze({
        ...state,
        version: nextVer,
        voiceLeading: Object.freeze({ ...state.voiceLeading, autoFree }),
      });
    }

    case 'CYCLE_WEDGE_EXCH': {
      const nextMap: Record<InessaSnapshot['voiceLeading']['wedgeExch'], InessaSnapshot['voiceLeading']['wedgeExch']> = {
        OFF: 'WEDGE',
        WEDGE: 'EXCH',
        EXCH: 'OFF',
      };
      const draft: InessaSnapshot = {
        ...state,
        version: nextVer,
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          wedgeExch: nextMap[state.voiceLeading.wedgeExch],
        }),
      };
      const bars = reprojectAllBars(draft, false);
      const cur = bars[draft.transport.step];
      return Object.freeze({
        ...draft,
        chords: Object.freeze({ ...draft.chords, voicingMidi: cur.voicingMidi, bars }),
      });
    }

    case 'CYCLE_LATCH_PREV': {
      const nextMap: Record<InessaSnapshot['voiceLeading']['latchPrev'], InessaSnapshot['voiceLeading']['latchPrev']> = {
        OFF: 'LATCH',
        LATCH: 'PREV',
        PREV: 'OFF',
      };
      return Object.freeze({
        ...state,
        version: nextVer,
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          latchPrev: nextMap[state.voiceLeading.latchPrev],
        }),
      });
    }

    case 'TOGGLE_OVERRIDE':
      return Object.freeze({
        ...state,
        version: nextVer,
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          override: !state.voiceLeading.override,
        }),
      });

    case 'SET_MOD_BASE': {
      const base = Math.max(0, Math.min(1, Math.round(cmd.value * 1000) / 1000));
      const oldSlot = state.modMatrix[cmd.dest];
      const newSlot = makeModSlot(base, oldSlot.glyphId, oldSlot.rateDiv, oldSlot.stepIdx);
      const modMatrix = Object.freeze({ ...state.modMatrix, [cmd.dest]: newSlot });

      const draft: InessaSnapshot = {
        ...state,
        version: nextVer,
        modMatrix,
        // Dragging any knob cancels arming cleanly so live tweaks never re-patch
        interaction:
          state.interaction.armedDestination !== null
            ? Object.freeze({ ...state.interaction, armedDestination: null })
            : state.interaction,
      };

      const targetIdx = state.interaction.writeCursorBar;
      const targetBar = state.chords.bars[targetIdx];
      const isPerBar =
        !state.transport.playing ||
        state.interaction.composeAssistActive ||
        Boolean(targetBar && targetBar.voicingMidi.length === 0);

      // Whenever stopped or in Composer Mode: isolate knob tweaks strictly to the armed bar!
      if (isPerBar) {
        if (!targetBar || targetBar.voicingMidi.length === 0) {
          // Armed bar is empty: program upcoming bar settings without touching ANY previously written bar!
          return Object.freeze(draft);
        }
        // Armed bar already has notes: update ONLY this single bar's persisted settings/voicing!
        const bars = rebuildSingleBar(draft, targetIdx, cmd.dest);
        const cur = bars[Math.min(draft.transport.step, bars.length - 1)];
        return Object.freeze({
          ...draft,
          chords: Object.freeze({
            ...draft.chords,
            activeRoman: cur.roman,
            voicingMidi: cur.voicingMidi,
            disTarget: cur.disTarget,
            bars,
          }),
        });
      }

      // Live playback global sweep (when PLAYING and Compose Assist is OFF)
      if (cmd.dest === 'duration') {
        const updatedBars = Object.freeze(
          draft.chords.bars.map((b) =>
            b.voicingMidi.length > 0 ? Object.freeze({ ...b, duration: newSlot.effective }) : b
          )
        );
        return Object.freeze({
          ...draft,
          chords: Object.freeze({ ...draft.chords, bars: updatedBars }),
        });
      }

      if (cmd.dest === 'dissonance' || cmd.dest === 'spread') {
        const unlockedDraft: InessaSnapshot = {
          ...draft,
          chords: Object.freeze({
            ...draft.chords,
            bars: Object.freeze(
              draft.chords.bars.map((b) =>
                Object.freeze({
                  ...b,
                  spread: cmd.dest === 'spread' ? undefined : b.spread,
                  dissonance: cmd.dest === 'dissonance' ? undefined : b.dissonance,
                })
              )
            ),
          }),
        };
        const bars = reprojectAllBars(unlockedDraft, false);
        const cur = bars[Math.min(draft.transport.step, bars.length - 1)];
        return Object.freeze({
          ...draft,
          chords: Object.freeze({
            ...draft.chords,
            voicingMidi: cur.voicingMidi,
            disTarget: cur.disTarget,
            bars,
          }),
        });
      }
      return Object.freeze(draft);
    }

    case 'SET_MOD_RATE': {
      if (cmd.dest === 'chords') {
        const draft: InessaSnapshot = {
          ...state,
          version: nextVer,
          chords: Object.freeze({ ...state.chords, rateDiv: cmd.rateDiv }),
        };
        const bars = reprojectAllBars(draft, false);
        return Object.freeze({ ...draft, chords: Object.freeze({ ...draft.chords, bars }) });
      }
      const oldSlot = state.modMatrix[cmd.dest];
      const newSlot = makeModSlot(oldSlot.base, oldSlot.glyphId, cmd.rateDiv, oldSlot.stepIdx);
      const draft: InessaSnapshot = {
        ...state,
        version: nextVer,
        modMatrix: Object.freeze({ ...state.modMatrix, [cmd.dest]: newSlot }),
      };
      if (cmd.dest === 'dissonance') {
        const bars = reprojectAllBars(draft, false);
        return Object.freeze({ ...draft, chords: Object.freeze({ ...draft.chords, bars }) });
      }
      return Object.freeze(draft);
    }

    case 'ARM_MOD_DEST':
      return Object.freeze({
        ...state,
        version: nextVer,
        interaction: Object.freeze({
          ...state.interaction,
          armedDestination: cmd.dest,
        }),
      });

    case 'ASSIGN_MOD_GLYPH': {
      const dest = cmd.dest;
      if (dest === 'chords') {
        const glyphId = cmd.glyphId ?? 1;
        const draft: InessaSnapshot = {
          ...state,
          version: nextVer,
          chords: Object.freeze({ ...state.chords, glyphId }),
          interaction: Object.freeze({ ...state.interaction, armedDestination: null }),
        };
        const bars = reprojectAllBars(draft, true);
        const cur = bars[draft.transport.step];
        return Object.freeze({
          ...draft,
          chords: Object.freeze({
            ...draft.chords,
            activeDegreeIdx: cur.degreeIdx,
            activeRegister: cur.registerRow,
            activeRoman: cur.roman,
            voicingMidi: cur.voicingMidi,
            regTarget: cur.regTarget,
            disTarget: cur.disTarget,
            bars,
          }),
        });
      }

      if (dest === 'arp') {
        const glyphId = cmd.glyphId ?? 9;
        return Object.freeze({
          ...state,
          version: nextVer,
          arp: Object.freeze({ ...state.arp, glyphId, composer: 'CONTOUR', active: true }),
          satbPatterns: Object.freeze({
            ...state.satbPatterns,
            soprano: 'CONTOUR',
          }),
          interaction: Object.freeze({
            ...state.interaction,
            railMode: 'ARP',
            armedDestination: null,
          }),
        });
      }

      const knobDest = dest as KnobDestination;
      const oldSlot = state.modMatrix[knobDest];
      const newSlot = makeModSlot(oldSlot.base, cmd.glyphId, oldSlot.rateDiv, oldSlot.stepIdx);
      const draft: InessaSnapshot = {
        ...state,
        version: nextVer,
        modMatrix: Object.freeze({ ...state.modMatrix, [knobDest]: newSlot }),
        interaction: Object.freeze({ ...state.interaction, armedDestination: null }),
      };
      if (knobDest === 'dissonance' || knobDest === 'spread') {
        const bars = reprojectAllBars(draft, false);
        const cur = bars[draft.transport.step];
        return Object.freeze({
          ...draft,
          chords: Object.freeze({
            ...draft.chords,
            voicingMidi: cur.voicingMidi,
            disTarget: cur.disTarget,
            bars,
          }),
        });
      }
      return Object.freeze(draft);
    }

    case 'SET_RAIL_MODE':
      return Object.freeze({
        ...state,
        version: nextVer,
        interaction: Object.freeze({
          ...state.interaction,
          railMode: cmd.mode,
          armedDestination: null,
        }),
      });

    case 'SET_PERF_RAIL_MODE':
      return Object.freeze({
        ...state,
        version: nextVer,
        interaction: Object.freeze({
          ...state.interaction,
          perfRailMode: cmd.mode,
        }),
      });

    case 'JAM_TRIGGER_BAR': {
      // Moves the live playback gradient shell & active chord to barIdx WITHOUT moving the armed writeCursorBar!
      const maxBar = Math.max(0, state.chords.bars.length - 1);
      const idx = Math.max(0, Math.min(maxBar, cmd.barIdx));
      const barSlot = state.chords.bars[idx];
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          step: idx,
          bar: idx + 1,
          beat: 1,
          subTick: 0,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          lastTriggerBar: idx,
        }),
        chords: Object.freeze({
          ...state.chords,
          stepIdx: idx & 15,
          activeDegreeIdx: barSlot.degreeIdx,
          activeRegister: barSlot.registerRow,
          activeRoman: barSlot.roman,
          voicingMidi: barSlot.voicingMidi,
          regTarget: barSlot.regTarget,
          disTarget: barSlot.disTarget,
        }),
      });
    }

    case 'SET_CHORDS_ACTIVE':
      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({ ...state.chords, active: cmd.active }),
      });

    case 'TOGGLE_CHORDS_ACTIVE':
      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({ ...state.chords, active: !state.chords.active }),
      });

    case 'CYCLE_DOUBLE_BASS': {
      const order: readonly ('OFF' | '8VB' | 'ARCO')[] = ['OFF', '8VB', 'ARCO'];
      const next = order[(order.indexOf(state.chords.doubleBass) + 1) % order.length];
      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({ ...state.chords, doubleBass: next }),
      });
    }

    case 'CYCLE_SATB_PATTERN': {
      const p = state.satbPatterns;
      if (cmd.voice === 'bass') {
        const next = BASS_PATTERN_ORDER[(BASS_PATTERN_ORDER.indexOf(p.bass) + 1) % BASS_PATTERN_ORDER.length];
        return Object.freeze({
          ...state,
          version: nextVer,
          satbPatterns: Object.freeze({ ...p, bass: next }),
        });
      }
      if (cmd.voice === 'tenor') {
        const next = TENOR_PATTERN_ORDER[(TENOR_PATTERN_ORDER.indexOf(p.tenor) + 1) % TENOR_PATTERN_ORDER.length];
        return Object.freeze({
          ...state,
          version: nextVer,
          satbPatterns: Object.freeze({ ...p, tenor: next }),
        });
      }
      if (cmd.voice === 'alto') {
        const next = ALTO_PATTERN_ORDER[(ALTO_PATTERN_ORDER.indexOf(p.alto) + 1) % ALTO_PATTERN_ORDER.length];
        return Object.freeze({
          ...state,
          version: nextVer,
          satbPatterns: Object.freeze({ ...p, alto: next }),
        });
      }
      // Soprano unifies HOLD, CONTOUR, 5 Historical Composers, and OFF
      const nextSop = SOPRANO_PATTERN_ORDER[(SOPRANO_PATTERN_ORDER.indexOf(p.soprano) + 1) % SOPRANO_PATTERN_ORDER.length];
      const isArpMode = nextSop !== 'HOLD' && nextSop !== 'OFF';
      return Object.freeze({
        ...state,
        version: nextVer,
        satbPatterns: Object.freeze({ ...p, soprano: nextSop }),
        arp: Object.freeze({
          ...state.arp,
          active: isArpMode,
          composer: isArpMode ? nextSop : state.arp.composer,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: isArpMode ? 'ARP' : 'CHORDS',
        }),
      });
    }

    case 'TOGGLE_SATB_MUTE': {
      const p = state.satbPatterns;
      if (cmd.voice === 'bass') {
        return Object.freeze({
          ...state,
          version: nextVer,
          satbPatterns: Object.freeze({ ...p, bass: p.bass === 'OFF' ? 'PEDAL' : 'OFF' }),
        });
      }
      if (cmd.voice === 'tenor') {
        return Object.freeze({
          ...state,
          version: nextVer,
          satbPatterns: Object.freeze({ ...p, tenor: p.tenor === 'OFF' ? 'SUSTAIN' : 'OFF' }),
        });
      }
      if (cmd.voice === 'alto') {
        return Object.freeze({
          ...state,
          version: nextVer,
          satbPatterns: Object.freeze({ ...p, alto: p.alto === 'OFF' ? 'SUSTAIN' : 'OFF' }),
        });
      }
      const nextSop = p.soprano === 'OFF' ? 'HOLD' : 'OFF';
      return Object.freeze({
        ...state,
        version: nextVer,
        satbPatterns: Object.freeze({ ...p, soprano: nextSop }),
        arp: Object.freeze({ ...state.arp, active: false }),
      });
    }

    case 'CYCLE_COMBO': {
      const prevIdx = state.interaction.activeComboIdx;
      const nextIdx = prevIdx === null ? 0 : (prevIdx + 1) % ORCHESTRATION_COMBOS.length;
      const combo = ORCHESTRATION_COMBOS[nextIdx];
      const isArpMode = combo.soprano !== 'HOLD' && combo.soprano !== 'OFF';

      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({
          ...state.chords,
          active: true,
          doubleBass: combo.doubleBass,
        }),
        satbPatterns: Object.freeze({
          bass: combo.bass,
          tenor: combo.tenor,
          alto: combo.alto,
          soprano: combo.soprano,
        }),
        arp: Object.freeze({
          ...state.arp,
          active: isArpMode,
          composer: isArpMode ? combo.soprano : state.arp.composer,
          glyphId: combo.arpGlyphId ?? state.arp.glyphId,
        }),
        audio: Object.freeze({
          ...state.audio,
          tone: combo.pianoTone,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          activeComboIdx: nextIdx,
          railMode: isArpMode ? 'ARP' : 'CHORDS',
        }),
      });
    }

    case 'SET_ARP_ACTIVE':
      return Object.freeze({
        ...state,
        version: nextVer,
        arp: Object.freeze({ ...state.arp, active: cmd.active }),
        satbPatterns: Object.freeze({
          ...state.satbPatterns,
          soprano: cmd.active ? state.arp.composer : 'HOLD',
        }),
      });

    case 'TOGGLE_ARP_ACTIVE': {
      const nextActive = !state.arp.active;
      return Object.freeze({
        ...state,
        version: nextVer,
        arp: Object.freeze({ ...state.arp, active: nextActive }),
        satbPatterns: Object.freeze({
          ...state.satbPatterns,
          soprano: nextActive ? state.arp.composer : 'HOLD',
        }),
      });
    }

    case 'SET_ARP_COMPOSER':
      return Object.freeze({
        ...state,
        version: nextVer,
        arp: Object.freeze({
          ...state.arp,
          composer: cmd.composer,
          active: cmd.composer !== 'CONTOUR' ? true : state.arp.active,
        }),
        satbPatterns: Object.freeze({
          ...state.satbPatterns,
          soprano: cmd.composer !== 'CONTOUR' ? cmd.composer : state.arp.active ? 'CONTOUR' : 'HOLD',
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: cmd.composer !== 'CONTOUR' ? 'ARP' : state.interaction.railMode,
        }),
      });

    case 'CYCLE_ARP_COMPOSER': {
      const idx = COMPOSER_ORDER.indexOf(state.arp.composer);
      const nextComposer = COMPOSER_ORDER[(idx + 1) % COMPOSER_ORDER.length];
      const nextActive = nextComposer !== 'CONTOUR';
      return Object.freeze({
        ...state,
        version: nextVer,
        arp: Object.freeze({
          ...state.arp,
          composer: nextComposer,
          active: nextActive,
        }),
        satbPatterns: Object.freeze({
          ...state.satbPatterns,
          soprano: nextActive ? nextComposer : 'HOLD',
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: nextActive ? 'ARP' : 'CHORDS',
        }),
      });
    }

    case 'CYCLE_REPERTOIRE': {
      const idx = REPERTOIRE_ORDER.indexOf(state.interaction.activeRepertoire);
      const nextId = REPERTOIRE_ORDER[(idx + 1) % REPERTOIRE_ORDER.length];
      return reduceSnapshot(state, { type: 'LOAD_REPERTOIRE', id: nextId });
    }

    case 'LOAD_REPERTOIRE': {
      const preset = REPERTOIRE_PRESETS[cmd.id];
      const disSlot = makeModSlot(preset.disBase, preset.disGlyphId, 1, 0);
      const sprSlot = makeModSlot(preset.spreadBase, state.modMatrix.spread.glyphId, 1, 0);
      const durSlot = makeModSlot(preset.durationBase, state.modMatrix.duration.glyphId, 1, 0);

      const rawCustomBars = buildRepertoireBars(preset);
      const bars = rawCustomBars
        ? Object.freeze(
            rawCustomBars.map((b) =>
              Object.freeze({
                ...b,
                duration: b.duration ?? durSlot.effective,
                spread: b.spread ?? sprSlot.effective,
                cadence: b.cadence ?? state.modMatrix.cadence.effective,
                dissonance: b.dissonance ?? b.disTarget,
                motion: b.motion ?? preset.motion,
              })
            )
          )
        : buildInitialBars({
            tonicPc: preset.tonicPc,
            mode: preset.mode,
            minorVariant: 'harmonic',
            chordsGlyphId: preset.chordsGlyphId,
            dissonanceSlot: disSlot,
            spread: sprSlot.effective,
            motion: preset.motion,
            wedgeExch: 'OFF',
          });

      const b0 = bars[0];
      return Object.freeze({
        ...state,
        version: nextVer,
        key: Object.freeze({
          tonicPc: preset.tonicPc,
          tonicName: preset.tonicName,
          mode: preset.mode,
          minorVariant: 'harmonic',
        }),
        transport: Object.freeze({
          ...state.transport,
          bpm: preset.bpm,
          bar: 1,
          beat: 1,
          subTick: 0,
          step: 0,
          loopStart: 0,
          loopEnd: bars.length,
        }),
        chords: Object.freeze({
          ...state.chords,
          active: true,
          glyphId: preset.chordsGlyphId,
          stepIdx: 0,
          activeDegreeIdx: b0.degreeIdx,
          activeRegister: b0.registerRow,
          activeRoman: b0.roman,
          voicingMidi: b0.voicingMidi,
          regTarget: b0.regTarget,
          disTarget: b0.disTarget,
          bars,
        }),
        arp: Object.freeze({
          ...state.arp,
          active: preset.arpActive,
          composer: preset.arpComposer,
          stepIdx: 0,
        }),
        satbPatterns: Object.freeze({
          bass: 'PEDAL',
          tenor: 'SUSTAIN',
          alto: 'SUSTAIN',
          soprano: preset.arpActive ? preset.arpComposer : 'HOLD',
        }),
        modMatrix: Object.freeze({
          ...state.modMatrix,
          dissonance: disSlot,
          spread: sprSlot,
          duration: durSlot,
        }),
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          motion: preset.motion,
          autoFree: preset.autoFree,
          override: preset.override,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          activeRepertoire: preset.id,
          importedTitle: null,
          writeCursorBar: 0,
          lastTriggerBar: 0,
          armedDestination: null,
        }),
        audio: Object.freeze({
          ...state.audio,
          tone: preset.pianoTone,
        }),
      });
    }

    case 'IMPORT_MIDI_PHRASE': {
      const b0 = cmd.bars[0];
      return Object.freeze({
        ...state,
        version: nextVer,
        key: Object.freeze({
          tonicPc: cmd.tonicPc,
          tonicName: NOTE_NAMES[cmd.tonicPc & 11],
          mode: cmd.mode,
          minorVariant: 'harmonic',
        }),
        transport: Object.freeze({
          ...state.transport,
          bpm: cmd.bpm,
          bar: 1,
          beat: 1,
          subTick: 0,
          step: 0,
          loopStart: 0,
          loopEnd: Math.max(1, cmd.bars.length),
        }),
        chords: Object.freeze({
          ...state.chords,
          active: true,
          stepIdx: 0,
          activeDegreeIdx: b0.degreeIdx,
          activeRegister: b0.registerRow,
          activeRoman: b0.roman,
          voicingMidi: b0.voicingMidi,
          regTarget: b0.regTarget,
          disTarget: b0.disTarget,
          bars: cmd.bars,
        }),
        corridorView: Object.freeze({
          ...state.corridorView,
          viewportMode: 'roll',
        }),
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          autoFree: 'FREE',
          override: true,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: 'CHORDS',
          importedTitle: cmd.title,
          writeCursorBar: 0,
          lastTriggerBar: 0,
          armedDestination: null,
        }),
      });
    }

    case 'SET_ARP_PARAMS':
      return Object.freeze({
        ...state,
        version: nextVer,
        arp: Object.freeze({
          ...state.arp,
          rate: cmd.rate ?? state.arp.rate,
          gate: cmd.gate !== undefined ? Math.max(0.1, Math.min(1, cmd.gate)) : state.arp.gate,
          swing: cmd.swing !== undefined ? Math.max(0, Math.min(0.45, cmd.swing)) : state.arp.swing,
        }),
      });

    case 'TRIGGER_PAD': {
      const targetBarIdx = state.interaction.writeCursorBar;
      const rawPrev = targetBarIdx > 0 ? state.chords.bars[targetBarIdx - 1] : null;
      const prevBar = rawPrev && rawPrev.voicingMidi.length > 0 ? rawPrev : null;
      const curBar = state.chords.bars[targetBarIdx];
      const isSamePad =
        curBar.voicingMidi.length > 0 &&
        curBar.degreeIdx === cmd.degreeIdx &&
        curBar.registerRow === cmd.registerRow;

      const inversion: InversionModifier = cmd.inversion ?? (isSamePad ? curBar.inversion : 'R');
      let extensions: ExtensionModifier[] = isSamePad
        ? [...curBar.extensions]
        : cmd.degreeIdx === 4 || cmd.degreeIdx === 6
          ? ['7th']
          : [];

      if (cmd.toggleExtension) {
        if (extensions.includes(cmd.toggleExtension)) {
          extensions = extensions.filter((e) => e !== cmd.toggleExtension);
        } else {
          extensions.push(cmd.toggleExtension);
        }
      }

      const edge = prevBar ? lookupTransitionEdge(prevBar.degreeIdx, cmd.degreeIdx) : null;
      const overrideUsed =
        (edge !== null && !edge.strict) ||
        (edge === null && prevBar !== null) ||
        extensions.includes('alt') ||
        extensions.includes('diss');

      const regTarget = cmd.registerRow === 'C4' ? 0.86 : cmd.registerRow === 'C2' ? 0.16 : 0.5;
      const disTarget = computeEffectiveMod({
        base: state.modMatrix.dissonance.base,
        glyphId: state.modMatrix.dissonance.glyphId,
        stepIdx: targetBarIdx,
      });

      const builtSlot = buildBarSlot({
        barIdx: targetBarIdx,
        prevBar,
        tonicPc: state.key.tonicPc,
        mode: state.key.mode,
        minorVariant: state.key.minorVariant,
        degreeIdx: cmd.degreeIdx,
        registerRow: cmd.registerRow,
        inversion,
        extensions,
        regTarget,
        disTarget,
        spread: state.modMatrix.spread.effective,
        motion: state.voiceLeading.motion,
        motionDir: state.voiceLeading.motionDir,
        wedgeExch: state.voiceLeading.wedgeExch,
        overrideUsed,
        dynamic: state.voiceLeading.dynamic,
      });

      const newSlot: BarSlot = Object.freeze({
        ...builtSlot,
        duration: state.modMatrix.duration.effective,
        spread: state.modMatrix.spread.effective,
        cadence: state.modMatrix.cadence.effective,
        dissonance: disTarget,
        motion: state.voiceLeading.motion,
        motionDir: state.voiceLeading.motionDir,
        dynamic: state.voiceLeading.dynamic,
      });

      const writeToBar = cmd.writeToBar !== false && state.voiceLeading.latchPrev !== 'PREV';
      const nextBars = [...state.chords.bars];
      if (writeToBar) {
        nextBars[targetBarIdx] = newSlot;
      }

      const totalBars = Math.max(1, state.chords.bars.length);
      const advanceCursor =
        writeToBar &&
        state.voiceLeading.latchPrev !== 'LATCH' &&
        !state.transport.playing &&
        cmd.inversion === undefined &&
        !cmd.toggleExtension;
      const nextCursor = advanceCursor ? (targetBarIdx + 1) % totalBars : targetBarIdx;

      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({
          ...state.chords,
          activeDegreeIdx: newSlot.degreeIdx,
          activeRegister: newSlot.registerRow,
          activeRoman: newSlot.roman,
          voicingMidi: newSlot.voicingMidi,
          regTarget: newSlot.regTarget,
          disTarget: newSlot.disTarget,
          bars: Object.freeze(nextBars),
        }),
        interaction: Object.freeze({
          ...state.interaction,
          writeCursorBar: nextCursor,
          lastTriggerBar: targetBarIdx,
          armedDestination: null,
        }),
      });
    }

    case 'TOGGLE_CELL_MODIFIER': {
      const isInv = cmd.modifier === 'R' || cmd.modifier === '1st' || cmd.modifier === '2nd';
      return reduceSnapshot(state, {
        type: 'TRIGGER_PAD',
        degreeIdx: cmd.degreeIdx,
        registerRow: cmd.registerRow,
        inversion: isInv ? (cmd.modifier as InversionModifier) : undefined,
        toggleExtension: !isInv ? (cmd.modifier as ExtensionModifier) : undefined,
        writeToBar: true,
      });
    }

    case 'STEP_CLOCK_BAR': {
      const totalBars = Math.max(1, state.chords.bars.length);
      const barIdx = ((cmd.barIdx % totalBars) + totalBars) % totalBars;

      // Advance independent rate clocks for every parameter
      const advMod = (slot: ModSlot): ModSlot => {
        const nextStep = Math.floor(barIdx * slot.rateDiv) % 16;
        return makeModSlot(slot.base, slot.glyphId, slot.rateDiv, nextStep);
      };

      const modMatrix = Object.freeze({
        dissonance: advMod(state.modMatrix.dissonance),
        spread: advMod(state.modMatrix.spread),
        cadence: advMod(state.modMatrix.cadence),
        duration: advMod(state.modMatrix.duration),
      });

      const chordsStep = Math.floor(barIdx * state.chords.rateDiv) % 16;
      const barSlot = state.chords.bars[barIdx];

      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          bar: barIdx + 1,
          beat: 1,
          subTick: 0,
          step: barIdx,
        }),
        modMatrix,
        chords: Object.freeze({
          ...state.chords,
          stepIdx: chordsStep,
          activeDegreeIdx: barSlot.degreeIdx,
          activeRegister: barSlot.registerRow,
          activeRoman: barSlot.roman,
          voicingMidi: barSlot.voicingMidi,
          regTarget: barSlot.regTarget,
          disTarget: modMatrix.dissonance.effective,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          writeCursorBar: state.transport.recording ? barIdx : state.interaction.writeCursorBar,
        }),
      });
    }

    case 'STEP_CLOCK_SUBTICK':
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          bar: cmd.bar,
          beat: cmd.beat,
          subTick: cmd.subTick,
        }),
      });

    case 'STEP_ARP_TICK':
      return Object.freeze({
        ...state,
        version: nextVer,
        arp: Object.freeze({
          ...state.arp,
          stepIdx: ((cmd.stepIdx % 16) + 16) % 16,
          lastNoteMidi: cmd.noteMidi,
        }),
      });

    case 'SET_VIEWPORT_MODE':
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({ ...state.corridorView, viewportMode: cmd.mode }),
      });

    case 'SET_CAMERA_PRESET':
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({
          ...state.corridorView,
          cameraPreset: cmd.preset,
          orbitYaw: cmd.preset === 2 ? 0.58 : 0,
          orbitPitch: cmd.preset === 2 ? -0.24 : cmd.preset === 3 ? -0.08 : 0,
        }),
      });

    case 'SET_ORBIT':
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({
          ...state.corridorView,
          orbitYaw: Math.max(-1.4, Math.min(1.4, cmd.yaw)),
          orbitPitch: Math.max(-0.75, Math.min(0.75, cmd.pitch)),
        }),
      });

    case 'SET_EXT_WINDOW_OPEN':
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({
          ...state.corridorView,
          extWindowOpen: cmd.open,
          // Spec: spawning EXT VIEW automatically flips main deck back to 16-bar piano roll
          viewportMode: cmd.open ? 'roll' : state.corridorView.viewportMode,
        }),
      });

    case 'SET_MIDI_CONFIG':
      return Object.freeze({
        ...state,
        version: nextVer,
        midi: Object.freeze({
          enabled: cmd.enabled ?? state.midi.enabled,
          outputId: cmd.outputId !== undefined ? cmd.outputId : state.midi.outputId,
          outputName: cmd.outputName ?? state.midi.outputName,
          multiChannel: cmd.multiChannel ?? state.midi.multiChannel,
          offsetMs: cmd.offsetMs ?? state.midi.offsetMs,
        }),
      });

    case 'SET_AUDIO_CONFIG':
      return Object.freeze({
        ...state,
        version: nextVer,
        audio: Object.freeze({
          primed: cmd.primed ?? state.audio.primed,
          muted: cmd.muted ?? state.audio.muted,
          volume: cmd.volume ?? state.audio.volume,
          tone: cmd.tone ?? state.audio.tone,
        }),
      });

    case 'CLEAR_PHRASE': {
      // Reset all 16 bars cleanly to root Tonic pedal in current key & contour
      const bars: BarSlot[] = [];
      for (let i = 0; i < 16; i++) {
        bars.push(
          buildBarSlot({
            barIdx: i,
            prevBar: i > 0 ? bars[i - 1] : null,
            tonicPc: state.key.tonicPc,
            mode: state.key.mode,
            minorVariant: state.key.minorVariant,
            degreeIdx: 0,
            registerRow: 'C3',
            inversion: 'R',
            extensions: [],
            regTarget: 0.5,
            disTarget: state.modMatrix.dissonance.base,
            spread: state.modMatrix.spread.effective,
            motion: state.voiceLeading.motion,
            wedgeExch: state.voiceLeading.wedgeExch,
            overrideUsed: false,
          })
        );
      }
      const b0 = bars[0];
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, bar: 1, beat: 1, subTick: 0, step: 0 }),
        interaction: Object.freeze({
          ...state.interaction,
          importedTitle: null,
          writeCursorBar: 0,
          lastTriggerBar: 0,
        }),
        chords: Object.freeze({
          ...state.chords,
          activeDegreeIdx: 0,
          activeRegister: 'C3',
          activeRoman: b0.roman,
          voicingMidi: b0.voicingMidi,
          regTarget: b0.regTarget,
          disTarget: b0.disTarget,
          bars: Object.freeze(bars),
        }),
      });
    }

    case 'COMPOSE_FRESH': {
      // Truly blank 16-bar composition slate (zero notes on the Piano Roll) ready for fresh MIDI writing from Bar 1
      const emptyNotes: readonly number[] = Object.freeze([]);
      const emptyExts: readonly ExtensionModifier[] = Object.freeze([]);
      const bars: BarSlot[] = [];
      for (let i = 0; i < 16; i++) {
        bars.push(
          Object.freeze({
            barIdx: i,
            degreeIdx: 0,
            roman: '—',
            functionTag: 'TONIC',
            registerRow: 'C3',
            inversion: 'R',
            extensions: emptyExts,
            voicingMidi: emptyNotes,
            regTarget: 0.45,
            disTarget: 0.16,
            icv: '<000000>',
            tension: 0,
            auditText: `Empty Bar ${i + 1} — tap any chord pad in the 8×3 matrix to write fresh MIDI`,
            parallelClean: true,
            overrideUsed: false,
          })
        );
      }
      const b0 = bars[0];
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, bar: 1, beat: 1, subTick: 0, step: 0, loopStart: 0, loopEnd: 16 }),
        corridorView: Object.freeze({
          ...state.corridorView,
          viewportMode: 'roll',
        }),
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          autoFree: 'AUTO',
          override: false,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: 'CHORDS',
          activeRepertoire: 'INESSA',
          activeComboIdx: null,
          importedTitle: null,
          composeAssistActive: true,
          writeCursorBar: 0,
          lastTriggerBar: 0,
          armedDestination: null,
        }),
        chords: Object.freeze({
          ...state.chords,
          active: true,
          stepIdx: 0,
          activeDegreeIdx: 0,
          activeRegister: 'C3',
          activeRoman: b0.roman,
          voicingMidi: b0.voicingMidi,
          regTarget: b0.regTarget,
          disTarget: b0.disTarget,
          bars: Object.freeze(bars),
        }),
      });
    }

    case 'COMPOSE_AUTO': {
      // Generate a fresh, strictly voice-led 16-bar functional progression with rotated contour & harmonic arc
      const nextChordGlyph = (state.chords.glyphId % 16) + 1;
      const nextDisGlyph = ((state.modMatrix.dissonance.glyphId ?? 6) % 16) + 1;
      const nextModMatrix = Object.freeze({
        ...state.modMatrix,
        dissonance: makeModSlot(state.modMatrix.dissonance.base, nextDisGlyph, state.modMatrix.dissonance.rateDiv, 0),
      });

      const bars: BarSlot[] = [];
      const spreadEff = state.modMatrix.spread.effective;
      const cadEff = Math.max(0.55, state.modMatrix.cadence.effective);

      for (let i = 0; i < 16; i++) {
        const regTarget = sampleContour(nextChordGlyph, Math.floor(i * state.chords.rateDiv) % 16);
        const disStep = Math.floor(i * nextModMatrix.dissonance.rateDiv) % 16;
        const disTarget = computeEffectiveMod({
          base: nextModMatrix.dissonance.base,
          glyphId: nextDisGlyph,
          stepIdx: disStep,
        });

        let degreeIdx = 0;
        let registerRow: RegisterRow = regTarget > 0.66 ? 'C4' : regTarget < 0.33 ? 'C2' : 'C3';
        let extensions: ExtensionModifier[] = [];
        let overrideUsed = false;

        if (i === 0) {
          degreeIdx = 0;
        } else if (i === 15) {
          degreeIdx = 0;
        } else {
          const next = selectNextDegreeO1({
            fromDegree: bars[i - 1].degreeIdx,
            barIdx: i,
            regTarget,
            disTarget,
            cadenceWeight: cadEff,
            autoFree: 'AUTO',
            override: state.voiceLeading.override,
          });
          degreeIdx = next.degreeIdx;
          registerRow = next.registerRow;
          extensions = next.extensions;
          overrideUsed = next.overrideUsed;
        }

        bars.push(
          buildBarSlot({
            barIdx: i,
            prevBar: i > 0 ? bars[i - 1] : null,
            tonicPc: state.key.tonicPc,
            mode: state.key.mode,
            minorVariant: state.key.minorVariant,
            degreeIdx,
            registerRow,
            inversion: 'R',
            extensions,
            regTarget,
            disTarget,
            spread: spreadEff,
            motion: state.voiceLeading.motion,
            wedgeExch: state.voiceLeading.wedgeExch,
            overrideUsed,
          })
        );
      }

      const b0 = bars[0];
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, bar: 1, beat: 1, subTick: 0, step: 0, loopStart: 0, loopEnd: 16 }),
        corridorView: Object.freeze({
          ...state.corridorView,
          viewportMode: 'roll',
        }),
        modMatrix: nextModMatrix,
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          autoFree: 'AUTO',
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: 'CHORDS',
          activeRepertoire: 'INESSA',
          importedTitle: null,
          composeAssistActive: true,
          writeCursorBar: 0,
          lastTriggerBar: 0,
          armedDestination: null,
        }),
        chords: Object.freeze({
          ...state.chords,
          active: true,
          glyphId: nextChordGlyph,
          stepIdx: 0,
          activeDegreeIdx: b0.degreeIdx,
          activeRegister: b0.registerRow,
          activeRoman: b0.roman,
          voicingMidi: b0.voicingMidi,
          regTarget: b0.regTarget,
          disTarget: b0.disTarget,
          bars: Object.freeze(bars),
        }),
      });
    }

    case 'SET_COMPOSE_ASSIST':
      return Object.freeze({
        ...state,
        version: nextVer,
        interaction: Object.freeze({
          ...state.interaction,
          composeAssistActive: cmd.active,
        }),
      });

    case 'SET_LOOP_RANGE': {
      const totalBars = Math.max(1, state.chords.bars.length);
      let loopStart = cmd.loopStart !== undefined ? Math.round(cmd.loopStart) : state.transport.loopStart;
      let loopEnd = cmd.loopEnd !== undefined ? Math.round(cmd.loopEnd) : state.transport.loopEnd;
      loopStart = Math.max(0, Math.min(totalBars - 1, loopStart));
      loopEnd = Math.max(loopStart + 1, Math.min(totalBars, loopEnd));
      const loopEnabled = cmd.loopEnabled ?? state.transport.loopEnabled;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          loopStart,
          loopEnd,
          loopEnabled,
        }),
      });
    }

    case 'RESET_PATTERNS': {
      // Globally clear all SATB rhythms, Arp/Composer, Double Bass & Glyph modulation patterns while keeping chords/song intact
      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({
          ...state.chords,
          active: true,
          doubleBass: 'OFF',
          glyphId: 1,
        }),
        arp: Object.freeze({
          ...state.arp,
          active: false,
          composer: 'CONTOUR',
          glyphId: 1,
          lastNoteMidi: null,
        }),
        melody: Object.freeze({
          ...state.melody,
          active: false,
          composer: 'CONTOUR',
          lastNoteMidi: null,
        }),
        satbPatterns: Object.freeze({
          bass: 'PEDAL',
          tenor: 'SUSTAIN',
          alto: 'SUSTAIN',
          soprano: 'HOLD',
        }),
        modMatrix: Object.freeze({
          dissonance: makeModSlot(state.modMatrix.dissonance.base, null, 1, 0),
          spread: makeModSlot(state.modMatrix.spread.base, null, 1, 0),
          cadence: makeModSlot(state.modMatrix.cadence.base, null, 1, 0),
          duration: makeModSlot(state.modMatrix.duration.base, null, 1, 0),
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: 'CHORDS',
          activeComboIdx: null,
          armedDestination: null,
        }),
      });
    }

    case 'TOGGLE_SATB_ALL_OFF': {
      const allOff =
        state.satbPatterns.bass === 'OFF' &&
        state.satbPatterns.tenor === 'OFF' &&
        state.satbPatterns.alto === 'OFF' &&
        state.satbPatterns.soprano === 'OFF';

      if (allOff) {
        return Object.freeze({
          ...state,
          version: nextVer,
          satbPatterns: Object.freeze({
            bass: 'PEDAL',
            tenor: 'SUSTAIN',
            alto: 'SUSTAIN',
            soprano: 'HOLD',
          }),
        });
      }

      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({
          ...state.chords,
          doubleBass: 'OFF',
        }),
        arp: Object.freeze({
          ...state.arp,
          active: false,
          lastNoteMidi: null,
        }),
        satbPatterns: Object.freeze({
          bass: 'OFF',
          tenor: 'OFF',
          alto: 'OFF',
          soprano: 'OFF',
        }),
        interaction: Object.freeze({
          ...state.interaction,
          activeComboIdx: null,
        }),
      });
    }

    case 'UNDO':
      return state; // Handled directly by InessaStore O(1) ring buffer
  }
}

export type StateListener = (snapshot: InessaSnapshot) => void;

/**
 * Decoupled immutable state machine store ("What" vs. "View").
 * Exposes read-only snapshots + O(1) Undo ring buffer outside the broadcast hot path.
 */
export class InessaStore {
  private snapshot: InessaSnapshot = createInitialSnapshot();
  private history: InessaSnapshot[] = [];
  private listeners = new Set<StateListener>();

  constructor() {
    atomicSchedule.publishFromSnapshot(this.snapshot);
  }

  getSnapshot(): InessaSnapshot {
    return this.snapshot;
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }

  dispatch(cmd: InessaCommand): InessaSnapshot {
    if (cmd.type === 'UNDO') {
      const prev = this.history.pop();
      if (!prev) return this.snapshot;
      // Preserve live transport playback status when undoing musical edits
      this.snapshot = Object.freeze({
        ...prev,
        version: this.snapshot.version + 1,
        transport: Object.freeze({
          ...prev.transport,
          playing: this.snapshot.transport.playing,
        }),
      });
      this.emit();
      return this.snapshot;
    }

    if (isUndoableCommand(cmd)) {
      this.history.push(this.snapshot);
      if (this.history.length > MAX_HISTORY) {
        this.history.shift();
      }
    }

    const next = reduceSnapshot(this.snapshot, cmd);
    if (next !== this.snapshot) {
      this.snapshot = next;
      this.emit();
    }
    return this.snapshot;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.snapshot;
    // Lock-free atomic double-buffer publish (516-byte POD copy + atomic flip)
    atomicSchedule.publishFromSnapshot(snap);
    this.listeners.forEach((fn) => fn(snap));
  }
}

export const inessaStore = new InessaStore();
