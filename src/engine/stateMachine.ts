import type {
  BarSlot,
  CapturedChordTake,
  DynamicLevel,
  ExtensionModifier,
  InessaCommand,
  InessaSnapshot,
  InversionModifier,
  KnobDestination,
  MidiNoteEvent,
  ModSlot,
  MotionDirection,
  RegisterRow,
  StepGridSize,
} from '../types/state';
import { COMPOSER_ORDER } from './arpEngine';
import { computeEffectiveMod, sampleContour } from './contourTable';
import { NOTE_NAMES, lookupTransitionEdge } from './harmonyLut';
import {
  encodeDynamicLevel,
  MELODY_ARC_ORDER,
  MELODY_MOTION_ORDER,
  scaleVelocityByDynamic,
} from './melodyEngine';
import { REPERTOIRE_ORDER, REPERTOIRE_PRESETS, buildRepertoireBars } from './repertoirePresets';
import {
  ALTO_PATTERN_ORDER,
  BASS_PATTERN_ORDER,
  durationRatioToSixteenths,
  ORCHESTRATION_COMBOS,
  SOPRANO_PATTERN_ORDER,
  TENOR_PATTERN_ORDER,
} from './satbRhythms';
import { atomicSchedule } from './scheduleBuffer';
import { buildBarSlot, selectNextDegreeO1 } from './voiceLeading';

const MAX_HISTORY = 64;
const MAX_CAPTURE_BUFFER = 64;
const STEP_GRID_ORDER: readonly StepGridSize[] = Object.freeze([0, 1, 2, 4, 16]);

function subdivToBeatSubTick(subdiv: number): { beat: number; subTick: number } {
  const safe = Math.max(0, Math.min(15, Math.floor(subdiv)));
  return {
    beat: (safe >> 2) + 1,
    subTick: (safe & 3) * 25,
  };
}

/**
 * Pure, conflict-free chord writer supporting BOTH native 1-bar SATB chords (preserving B/T/A/S patterns!)
 * AND true sub-bar multi-chord arrangements (promoting ONLY that bar to exact timed noteEvents).
 */
function stampChordSlotAtSubdiv(
  existingBar: BarSlot,
  newSlot: BarSlot,
  startSubdiv: number,
  durSixteenths: number,
  fallbackDuration: number,
  fallbackDynamic: DynamicLevel
): BarSlot {
  const safeSub = Math.max(0, Math.min(15, Math.floor(startSubdiv)));
  const safeDur = Math.max(1, Math.min(16 - safeSub, Math.round(durSixteenths)));
  const existingEvs = existingBar.noteEvents;
  const hasExistingSubBar = Boolean(existingEvs && existingEvs.length > 0);

  // Case A: Writing at Beat 1 (subdiv 0) onto a clean or single-chord native bar with full/bar-level chord
  // keeps native SATB polyrhythms 100% active!
  if (safeSub === 0 && !hasExistingSubBar) {
    return Object.freeze({
      ...newSlot,
      melodyEvents: existingBar.melodyEvents,
    });
  }

  // Case B: Sub-bar chord (startSubdiv > 0 OR adding/replacing inside an already multi-chord bar)
  let baseEvents: MidiNoteEvent[];
  if (hasExistingSubBar && existingEvs) {
    baseEvents = existingEvs.map((e) => ({ ...e }));
  } else if (existingBar.voicingMidi.length > 0) {
    // Preserve Beat 1's existing native chord before adding Beat 2/3/4 or 1/16th chords!
    const prevDur16 = durationRatioToSixteenths(existingBar.duration ?? fallbackDuration);
    const prevVel = scaleVelocityByDynamic(
      92,
      encodeDynamicLevel(existingBar.dynamic ?? fallbackDynamic)
    );
    baseEvents = existingBar.voicingMidi.map((midi) => ({
      midi,
      startSubdiv: 0,
      subFrac: 0,
      durSixteenths: prevDur16,
      velocity: prevVel,
    }));
  } else {
    baseEvents = [];
  }

  // Replace any existing chord notes starting at this exact same 1/16th slot
  const filtered: MidiNoteEvent[] = [];
  for (let i = 0; i < baseEvents.length; i++) {
    const ev = baseEvents[i];
    if (ev.startSubdiv === safeSub) continue;
    // Pianist pedal-lift rule: trim earlier chord tails cleanly at the new chord's onset so chords never smear
    if (ev.startSubdiv < safeSub && ev.startSubdiv + ev.durSixteenths > safeSub - 0.08) {
      filtered.push({
        ...ev,
        durSixteenths: Math.max(0.5, safeSub - ev.startSubdiv - 0.08),
      });
    } else {
      filtered.push(ev);
    }
  }

  // Find earliest chord onset strictly AFTER safeSub so our new chord tail doesn't smear into it
  let nextOnset = 16;
  for (let i = 0; i < filtered.length; i++) {
    if (filtered[i].startSubdiv > safeSub && filtered[i].startSubdiv < nextOnset) {
      nextOnset = filtered[i].startSubdiv;
    }
  }
  const clippedDur = Math.max(0.5, Math.min(safeDur, nextOnset - safeSub - (nextOnset < 16 ? 0.08 : 0)));
  const vel = scaleVelocityByDynamic(94, encodeDynamicLevel(newSlot.dynamic ?? fallbackDynamic));

  for (let i = 0; i < newSlot.voicingMidi.length; i++) {
    filtered.push({
      midi: newSlot.voicingMidi[i],
      startSubdiv: safeSub,
      subFrac: 0,
      durSixteenths: clippedDur,
      velocity: vel,
    });
  }

  filtered.sort((a, b) =>
    a.startSubdiv !== b.startSubdiv ? a.startSubdiv - b.startSubdiv : a.midi - b.midi
  );

  // If the bar only has chord hits at subdiv 0 after replacement, demote cleanly back to native SATB bar!
  const allAtZero = filtered.length > 0 && filtered.every((e) => e.startSubdiv === 0);
  if (allAtZero && safeSub === 0) {
    return Object.freeze({
      ...newSlot,
      noteEvents: undefined,
      melodyEvents: existingBar.melodyEvents,
    });
  }

  return Object.freeze({
    ...newSlot,
    noteEvents: Object.freeze(filtered.map((e) => Object.freeze(e))),
    melodyEvents: existingBar.melodyEvents,
  });
}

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
      melodyEvents: existing.melodyEvents,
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

/**
 * Re-voices or updates ONLY the active chord at (targetIdx, writeCursorSubdiv) in real time (IRT) —
 * supporting BOTH native full-bar chords AND sub-bar multi-chord noteEvents!
 * Also re-audits the immediately following written bar (targetIdx + 1) when voice-leading changes
 * so editing Bar N never silently creates parallel 5ths/8ves into Bar N+1.
 */
function rebuildSingleBar(
  state: InessaSnapshot,
  targetIdx: number,
  changedDest?: KnobDestination | 'motion' | 'dynamic'
): readonly BarSlot[] {
  const existing = state.chords.bars[targetIdx];
  if (!existing) return state.chords.bars;
  const hasNoteEvents = Boolean(existing.noteEvents && existing.noteEvents.length > 0);
  if (existing.voicingMidi.length === 0 && !hasNoteEvents) {
    return state.chords.bars;
  }

  const durEff = state.modMatrix.duration.effective;
  const spreadEff = state.modMatrix.spread.effective;
  const disEff = state.modMatrix.dissonance.effective;
  const durBase = state.modMatrix.duration.base;
  const spreadBase = state.modMatrix.spread.base;
  const cadBase = state.modMatrix.cadence.base;
  const disBase = state.modMatrix.dissonance.base;
  const targetSub = Math.max(0, Math.min(15, state.interaction.writeCursorSubdiv));

  // Locate the active sub-bar chord cluster startSubdiv if this bar holds timed noteEvents
  let activeSubStart = 0;
  if (hasNoteEvents && existing.noteEvents) {
    let bestStart = -1;
    for (let i = 0; i < existing.noteEvents.length; i++) {
      const s = existing.noteEvents[i].startSubdiv;
      if (s <= targetSub && s > bestStart) bestStart = s;
    }
    if (bestStart < 0) {
      bestStart = existing.noteEvents[0].startSubdiv;
    }
    activeSubStart = bestStart;
  }

  // Fast path: DURATION, CADENCE, or DYNAMIC change on an existing bar/sub-bar chord
  if (changedDest === 'duration' || changedDest === 'cadence' || changedDest === 'dynamic') {
    const nextBars = [...state.chords.bars];
    if (hasNoteEvents && existing.noteEvents && (changedDest === 'duration' || changedDest === 'dynamic')) {
      const nextDur16 = durationRatioToSixteenths(durEff);
      const nextDynCode = encodeDynamicLevel(state.voiceLeading.dynamic);
      // Find earliest chord strictly after activeSubStart so we never smear into the next chord
      let nextOnset = 16;
      for (let i = 0; i < existing.noteEvents.length; i++) {
        const s = existing.noteEvents[i].startSubdiv;
        if (s > activeSubStart && s < nextOnset) nextOnset = s;
      }
      const clippedDur = Math.max(0.5, Math.min(nextDur16, nextOnset - activeSubStart - (nextOnset < 16 ? 0.08 : 0)));
      const updatedEvs: MidiNoteEvent[] = existing.noteEvents.map((ev) => {
        if (ev.startSubdiv !== activeSubStart) return ev;
        return Object.freeze({
          ...ev,
          durSixteenths: changedDest === 'duration' ? clippedDur : ev.durSixteenths,
          velocity: changedDest === 'dynamic' ? scaleVelocityByDynamic(94, nextDynCode) : ev.velocity,
        });
      });
      nextBars[targetIdx] = Object.freeze({
        ...existing,
        duration: changedDest === 'duration' ? durBase : (existing.duration ?? durBase),
        cadence: existing.cadence ?? cadBase,
        dynamic: changedDest === 'dynamic' ? state.voiceLeading.dynamic : (existing.dynamic ?? state.voiceLeading.dynamic),
        noteEvents: Object.freeze(updatedEvs),
      });
      return Object.freeze(nextBars);
    }

    nextBars[targetIdx] = Object.freeze({
      ...existing,
      duration: changedDest === 'duration' ? durBase : (existing.duration ?? durBase),
      cadence: changedDest === 'cadence' ? cadBase : (existing.cadence ?? cadBase),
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

  const persistedSpread = changedDest === 'spread' ? spreadBase : (existing.spread ?? spreadBase);
  const persistedDis = changedDest === 'dissonance' ? disBase : (existing.dissonance ?? disBase);
  const builtRaw = buildBarSlot({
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
    disTarget: changedDest === 'dissonance' ? disEff : existing.disTarget,
    spread: changedDest === 'spread' ? spreadEff : (existing.spread ?? spreadEff),
    motion: changedDest === 'motion' ? state.voiceLeading.motion : (existing.motion ?? state.voiceLeading.motion),
    motionDir: changedDest === 'motion' ? state.voiceLeading.motionDir : (existing.motionDir ?? state.voiceLeading.motionDir),
    wedgeExch: state.voiceLeading.wedgeExch,
    overrideUsed: existing.overrideUsed || nextExtensions.includes('alt'),
    duration: existing.duration ?? durBase,
    cadence: existing.cadence ?? cadBase,
    dissonance: persistedDis,
    dynamic: existing.dynamic ?? state.voiceLeading.dynamic,
  });
  const rebuilt: BarSlot =
    builtRaw.spread !== persistedSpread
      ? Object.freeze({ ...builtRaw, spread: persistedSpread })
      : builtRaw;

  const nextBars = [...state.chords.bars];
  if (hasNoteEvents && existing.noteEvents) {
    // Re-stamp ONLY the active sub-bar chord cluster with the newly sculpted voicing!
    const clusterEv = existing.noteEvents.find((e) => e.startSubdiv === activeSubStart);
    const clusterDur16 = clusterEv ? clusterEv.durSixteenths : durationRatioToSixteenths(existing.duration ?? durEff);
    nextBars[targetIdx] = stampChordSlotAtSubdiv(
      existing,
      rebuilt,
      activeSubStart,
      clusterDur16,
      existing.duration ?? durBase,
      existing.dynamic ?? state.voiceLeading.dynamic
    );
  } else {
    nextBars[targetIdx] = existing.melodyEvents !== undefined
      ? Object.freeze({ ...rebuilt, melodyEvents: existing.melodyEvents })
      : rebuilt;
  }

  // Downstream Western Harmony Guard: if Bar N+1 is already written (native) and our edit would introduce
  // parallel 5ths/8ves into Bar N+1 while in AUTO/Strict harmony, cleanly re-voice Bar N+1 against the new Bar N!
  const nextIdx = targetIdx + 1;
  const follow = nextBars[nextIdx];
  if (
    follow &&
    follow.voicingMidi.length > 0 &&
    !(follow.noteEvents && follow.noteEvents.length > 0) &&
    state.voiceLeading.autoFree === 'AUTO'
  ) {
    const recheckedFollow = buildBarSlot({
      barIdx: nextIdx,
      prevBar: nextBars[targetIdx],
      tonicPc: state.key.tonicPc,
      mode: state.key.mode,
      minorVariant: state.key.minorVariant,
      degreeIdx: follow.degreeIdx,
      registerRow: follow.registerRow,
      inversion: follow.inversion,
      extensions: follow.extensions,
      regTarget: follow.regTarget,
      disTarget: follow.disTarget,
      spread: follow.spread ?? spreadBase,
      motion: follow.motion ?? state.voiceLeading.motion,
      motionDir: follow.motionDir ?? state.voiceLeading.motionDir,
      wedgeExch: state.voiceLeading.wedgeExch,
      overrideUsed: follow.overrideUsed,
      duration: follow.duration ?? durBase,
      cadence: follow.cadence ?? cadBase,
      dissonance: follow.dissonance ?? follow.disTarget,
      dynamic: follow.dynamic ?? state.voiceLeading.dynamic,
    });
    nextBars[nextIdx] = follow.melodyEvents !== undefined
      ? Object.freeze({ ...recheckedFollow, melodyEvents: follow.melodyEvents })
      : recheckedFollow;
  }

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
      phaseOffsetMs: 0,
      nudgeBend: 0,
      cdjIntercept: Object.freeze({
        enabled: true,
        connected: false,
        inputName: 'No CDJ/MIDI In',
        externalBpm: null,
        strippedLockCount: 0,
      }),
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
      rollView: 'ROLL',
      splitOrientation: 'SIDE',
      followPlayhead: true,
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
      writeCursorSubdiv: 0,
      stepGrid: 0,
      stepArmed: false,
      captureBuffer: Object.freeze([]),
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

function isUndoableCommand(cmd: InessaCommand, prevSnap?: InessaSnapshot): boolean {
  switch (cmd.type) {
    case 'TRIGGER_PAD':
    case 'TOGGLE_CELL_MODIFIER':
      // Only push to Undo history when actually writing to a bar (not unarmed audition!)
      if (prevSnap && (!prevSnap.interaction.stepArmed || prevSnap.voiceLeading.latchPrev === 'PREV')) {
        return false;
      }
      return true;
    case 'CAPTURE_AUDITION':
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
    case 'BATCH_EDIT_NOTES':
    case 'RESET_BAR_MELODY':
    case 'LOAD_PROJECT_STATE':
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
          recording: state.interaction.stepArmed,
          bar: 1,
          beat: 1,
          subTick: 0,
          step: 0,
        }),
        arp: Object.freeze({ ...state.arp, stepIdx: 0, lastNoteMidi: null }),
        melody: Object.freeze({ ...state.melody, lastNoteMidi: null }),
      });

    case 'TOGGLE_REC':
    case 'TOGGLE_STEP_ARM': {
      const nextArmed =
        cmd.type === 'TOGGLE_STEP_ARM' && cmd.armed !== undefined
          ? cmd.armed
          : !state.interaction.stepArmed;
      // Conflict Guard #1: Arming automatically clears PREV (preserves LATCH!) so ARM ON always writes cleanly
      const nextLatchPrev =
        nextArmed && state.voiceLeading.latchPrev === 'PREV'
          ? 'OFF'
          : state.voiceLeading.latchPrev;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          recording: nextArmed,
        }),
        voiceLeading:
          nextLatchPrev !== state.voiceLeading.latchPrev
            ? Object.freeze({ ...state.voiceLeading, latchPrev: nextLatchPrev })
            : state.voiceLeading,
        interaction: Object.freeze({
          ...state.interaction,
          stepArmed: nextArmed,
        }),
      });
    }

    case 'CYCLE_STEP_GRID': {
      const idx = STEP_GRID_ORDER.indexOf(state.interaction.stepGrid);
      const nextGrid = STEP_GRID_ORDER[(idx + 1) % STEP_GRID_ORDER.length];
      return Object.freeze({
        ...state,
        version: nextVer,
        interaction: Object.freeze({
          ...state.interaction,
          stepGrid: nextGrid,
        }),
      });
    }

    case 'STEP_CURSOR': {
      const totalBars = Math.max(1, state.chords.bars.length);
      const totalSubs = totalBars * 16;
      // Anchor on live playhead when playing, else exact caret (bar, subdiv)
      const curBar = state.transport.playing
        ? state.transport.step
        : state.interaction.writeCursorBar;
      const curSub = state.transport.playing
        ? Math.max(0, Math.min(15, (state.transport.beat - 1) * 4 + Math.floor(state.transport.subTick / 25)))
        : state.interaction.writeCursorSubdiv;

      let stepUnit: number;
      if (cmd.fullBar) {
        stepUnit = 16;
      } else if (state.interaction.stepGrid === 0) {
        // DUR smart-step: advance by the exact duration of the chord at the current playhead!
        const curSlot = state.chords.bars[curBar];
        const clusterEv =
          curSlot?.noteEvents && curSlot.noteEvents.length > 0
            ? curSlot.noteEvents.find((e) => e.startSubdiv === curSub)
            : undefined;
        if (clusterEv) {
          stepUnit = Math.max(1, Math.min(16, Math.round(clusterEv.durSixteenths)));
        } else if (curSlot && curSlot.voicingMidi.length > 0) {
          const barDur16 = durationRatioToSixteenths(
            curSlot.duration ?? state.modMatrix.duration.effective
          );
          // Exact DUR jump: 1/16->1, 1/8->2, 1/4->4, 1/2->8, 3/4->12 (Beat 4!), 1/1->16 (next bar).
          stepUnit = cmd.delta < 0 && curSub === 0 ? 16 : Math.max(1, barDur16);
        } else {
          const fallback16 = durationRatioToSixteenths(state.modMatrix.duration.effective);
          stepUnit = cmd.delta < 0 && curSub === 0 ? 16 : Math.max(1, fallback16);
        }
      } else {
        stepUnit = state.interaction.stepGrid;
      }

      const stepDelta = stepUnit * cmd.delta;
      const curAbs = curBar * 16 + curSub;
      const nextAbs = ((curAbs + stepDelta) % totalSubs + totalSubs) % totalSubs;
      const nextBar = Math.floor(nextAbs / 16);
      const nextSub = nextAbs & 15;
      const { beat, subTick } = subdivToBeatSubTick(nextSub);
      const barSlot = state.chords.bars[nextBar];

      // Recall bar controls only when crossing into a different bar while stopped/composing
      const recalled =
        nextBar !== curBar && (!state.transport.playing || state.interaction.composeAssistActive)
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
        transport: Object.freeze({
          ...state.transport,
          step: nextBar,
          bar: nextBar + 1,
          beat,
          subTick,
        }),
        modMatrix: recalled.modMatrix,
        voiceLeading: vlChanged
          ? Object.freeze({
              ...state.voiceLeading,
              motion: recalled.motion,
              motionDir: recalled.motionDir,
              dynamic: recalled.dynamic,
            })
          : state.voiceLeading,
        interaction: Object.freeze({
          ...state.interaction,
          writeCursorBar: nextBar,
          writeCursorSubdiv: nextSub,
        }),
        chords: Object.freeze({
          ...state.chords,
          stepIdx: nextBar & 15,
          activeDegreeIdx: barSlot.degreeIdx,
          activeRegister: barSlot.registerRow,
          activeRoman: barSlot.roman,
          voicingMidi: barSlot.voicingMidi,
          regTarget: barSlot.regTarget,
          disTarget: barSlot.disTarget,
        }),
      });
    }

    case 'CAPTURE_AUDITION': {
      const buf = state.interaction.captureBuffer;
      if (buf.length === 0) return state;

      const totalBars = Math.max(1, state.chords.bars.length);
      const loopEnabled = state.transport.loopEnabled;
      const loopStart = Math.max(0, Math.min(totalBars - 1, state.transport.loopStart));
      const loopEnd = Math.max(loopStart + 1, Math.min(totalBars, state.transport.loopEnd));
      const isBracketed = loopEnabled && (loopStart > 0 || loopEnd < totalBars);

      const liveTakes = buf.filter((t) => t.fromLiveJam);
      let toCommit: readonly CapturedChordTake[];
      let stampAtCaret = false;

      if (liveTakes.length > 0) {
        toCommit = isBracketed
          ? liveTakes.filter((t) => t.barIdx >= loopStart && t.barIdx < loopEnd)
          : liveTakes;
        // Fallback: if bracket had no live takes, stamp last auditioned chord at caret inside bracket
        if (toCommit.length === 0) {
          toCommit = [buf[buf.length - 1]];
          stampAtCaret = true;
        }
      } else {
        // Stopped audition mode: stamp the last auditioned chord straight onto the exact playhead/caret (bar, subdiv)!
        toCommit = [buf[buf.length - 1]];
        stampAtCaret = true;
      }

      const nextBars = [...state.chords.bars];
      let lastBar = state.interaction.writeCursorBar;
      let lastSub = state.interaction.writeCursorSubdiv;
      let lastDur16 = 16;

      for (let i = 0; i < toCommit.length; i++) {
        const take = toCommit[i];
        const bIdx = stampAtCaret
          ? state.interaction.writeCursorBar
          : Math.max(0, Math.min(totalBars - 1, take.barIdx));
        const sub = stampAtCaret ? state.interaction.writeCursorSubdiv : take.startSubdiv;
        const existing = nextBars[bIdx];
        if (!existing) continue;

        const builtSlot: BarSlot = Object.freeze({
          barIdx: bIdx,
          degreeIdx: take.degreeIdx,
          roman: take.roman,
          functionTag: take.functionTag,
          registerRow: take.registerRow,
          inversion: take.inversion,
          extensions: take.extensions,
          voicingMidi: take.voicingMidi,
          regTarget: take.regTarget,
          disTarget: take.disTarget,
          icv: take.icv,
          tension: take.tension,
          auditText: take.auditText,
          parallelClean: take.parallelClean,
          overrideUsed: take.overrideUsed,
          duration: take.duration,
          spread: take.spread,
          cadence: take.cadence,
          dissonance: take.dissonance,
          motion: take.motion,
          motionDir: take.motionDir,
          dynamic: take.dynamic,
        });

        nextBars[bIdx] = stampChordSlotAtSubdiv(
          existing,
          builtSlot,
          sub,
          take.durSixteenths,
          state.modMatrix.duration.effective,
          state.voiceLeading.dynamic
        );
        lastBar = bIdx;
        lastSub = sub;
        lastDur16 = take.durSixteenths;
      }

      // Advance caret cleanly after single-chord stopped capture (unless LATCH holds position)
      let nextBar = state.interaction.writeCursorBar;
      let nextSub = state.interaction.writeCursorSubdiv;
      if (stampAtCaret && state.voiceLeading.latchPrev !== 'LATCH') {
        const stepAdvance =
          lastSub === 0 && lastDur16 >= 12
            ? 16
            : Math.max(state.interaction.stepGrid, lastDur16);
        const totalSubs = totalBars * 16;
        const nextAbs = (lastBar * 16 + lastSub + stepAdvance) % totalSubs;
        nextBar = Math.floor(nextAbs / 16);
        nextSub = nextAbs & 15;
      }

      const { beat, subTick } = subdivToBeatSubTick(nextSub);
      const curSlot = nextBars[Math.min(state.transport.playing ? state.transport.step : nextBar, totalBars - 1)];

      return Object.freeze({
        ...state,
        version: nextVer,
        transport: !state.transport.playing
          ? Object.freeze({ ...state.transport, step: nextBar, bar: nextBar + 1, beat, subTick })
          : state.transport,
        chords: Object.freeze({
          ...state.chords,
          activeDegreeIdx: curSlot.degreeIdx,
          activeRegister: curSlot.registerRow,
          activeRoman: curSlot.roman,
          voicingMidi: curSlot.voicingMidi,
          regTarget: curSlot.regTarget,
          disTarget: curSlot.disTarget,
          bars: Object.freeze(nextBars),
        }),
        interaction: Object.freeze({
          ...state.interaction,
          writeCursorBar: nextBar,
          writeCursorSubdiv: nextSub,
          lastTriggerBar: lastBar,
          captureBuffer: Object.freeze([]),
        }),
      });
    }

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
      // Pioneer CDJ-3000 0.02 BPM precision across +/-4.00 BPM (200 steps per side)
      const clamped = Math.max(-1, Math.min(1, cmd.value));
      const ppmFine = Math.round(clamped * 200) / 200;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, ppmFine }),
      });
    }

    case 'NUDGE_PHASE': {
      const nextPhase = Math.max(
        -25,
        Math.min(25, Math.round((state.transport.phaseOffsetMs + cmd.deltaMs) * 10) / 10)
      );
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, phaseOffsetMs: nextPhase }),
      });
    }

    case 'SET_NUDGE_BEND': {
      if (state.transport.nudgeBend === cmd.bend) return state;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, nudgeBend: cmd.bend }),
      });
    }

    case 'RESET_PHASE_OFFSET': {
      if (state.transport.phaseOffsetMs === 0 && state.transport.nudgeBend === 0) return state;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({ ...state.transport, phaseOffsetMs: 0, nudgeBend: 0 }),
      });
    }

    case 'SET_CDJ_INTERCEPT': {
      const prev = state.transport.cdjIntercept;
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          cdjIntercept: Object.freeze({
            enabled: cmd.enabled ?? prev.enabled,
            connected: cmd.connected ?? prev.connected,
            inputName: cmd.inputName ?? prev.inputName,
            externalBpm: cmd.externalBpm !== undefined ? cmd.externalBpm : prev.externalBpm,
            strippedLockCount: cmd.incrementStripped
              ? prev.strippedLockCount + 1
              : prev.strippedLockCount,
          }),
        }),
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
        interaction: Object.freeze({
          ...state.interaction,
          writeCursorBar: step,
          writeCursorSubdiv: 0,
        }),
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
      const sub = Math.max(0, Math.min(15, Math.floor(cmd.subdiv ?? 0)));
      const { beat, subTick } = subdivToBeatSubTick(sub);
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
        transport: Object.freeze({ ...state.transport, step: idx, bar: idx + 1, beat, subTick }),
        modMatrix: recalled.modMatrix,
        voiceLeading: vlChanged
          ? Object.freeze({
              ...state.voiceLeading,
              motion: recalled.motion,
              motionDir: recalled.motionDir,
              dynamic: recalled.dynamic,
            })
          : state.voiceLeading,
        interaction: Object.freeze({
          ...state.interaction,
          writeCursorBar: idx,
          writeCursorSubdiv: sub,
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
        state.interaction.stepArmed ||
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
      const curIdx = isPerBar ? targetIdx : Math.min(draft.transport.step, bars.length - 1);
      const cur = bars[curIdx];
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
      const nextMode = nextMap[state.voiceLeading.latchPrev];
      const disarm = nextMode === 'PREV';
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: disarm
          ? Object.freeze({ ...state.transport, recording: false })
          : state.transport,
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          latchPrev: nextMode,
        }),
        interaction: disarm
          ? Object.freeze({ ...state.interaction, stepArmed: false })
          : state.interaction,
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

    case 'SET_RAIL_MODE': {
      const nextRollView =
        cmd.mode === 'ARP'
          ? state.corridorView.rollView === 'ROLL'
            ? 'ARP'
            : state.corridorView.rollView
          : state.corridorView.rollView === 'ARP'
            ? 'ROLL'
            : state.corridorView.rollView;
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView:
          nextRollView !== state.corridorView.rollView
            ? Object.freeze({ ...state.corridorView, rollView: nextRollView })
            : state.corridorView,
        interaction: Object.freeze({
          ...state.interaction,
          railMode: cmd.mode,
          armedDestination: null,
        }),
      });
    }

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
      const totalBars = Math.max(1, state.chords.bars.length);
      const liveSubdiv = Math.max(
        0,
        Math.min(15, (state.transport.beat - 1) * 4 + Math.floor(state.transport.subTick / 25))
      );
      const targetBarIdx = state.transport.playing
        ? Math.max(0, Math.min(totalBars - 1, state.transport.step))
        : state.interaction.writeCursorBar;
      const targetSubdiv = state.transport.playing
        ? liveSubdiv
        : state.interaction.writeCursorSubdiv;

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

      const durEff = state.modMatrix.duration.effective;
      const durSixteenths = durationRatioToSixteenths(durEff);

      const newSlot: BarSlot = Object.freeze({
        ...builtSlot,
        duration: state.modMatrix.duration.base,
        spread: state.modMatrix.spread.base,
        cadence: state.modMatrix.cadence.base,
        dissonance: state.modMatrix.dissonance.base,
        motion: state.voiceLeading.motion,
        motionDir: state.voiceLeading.motionDir,
        dynamic: state.voiceLeading.dynamic,
      });

      const writeToBar =
        cmd.writeToBar !== false &&
        state.interaction.stepArmed &&
        state.voiceLeading.latchPrev !== 'PREV';

      if (writeToBar) {
        const nextBars = [...state.chords.bars];
        nextBars[targetBarIdx] = stampChordSlotAtSubdiv(
          curBar,
          newSlot,
          targetSubdiv,
          durSixteenths,
          durEff,
          state.voiceLeading.dynamic
        );

        // Downstream Western Harmony Guard: if Bar N+1 is already written (native) in AUTO mode,
        // cleanly re-voice Bar N+1 against the newly stamped Bar N so 0 parallels holds across edits!
        const followIdx = targetBarIdx + 1;
        const followBar = nextBars[followIdx];
        if (
          followBar &&
          followBar.voicingMidi.length > 0 &&
          !(followBar.noteEvents && followBar.noteEvents.length > 0) &&
          state.voiceLeading.autoFree === 'AUTO'
        ) {
          const recheckedFollow = buildBarSlot({
            barIdx: followIdx,
            prevBar: nextBars[targetBarIdx],
            tonicPc: state.key.tonicPc,
            mode: state.key.mode,
            minorVariant: state.key.minorVariant,
            degreeIdx: followBar.degreeIdx,
            registerRow: followBar.registerRow,
            inversion: followBar.inversion,
            extensions: followBar.extensions,
            regTarget: followBar.regTarget,
            disTarget: followBar.dissonance ?? followBar.disTarget,
            spread: followBar.spread ?? state.modMatrix.spread.effective,
            motion: followBar.motion ?? state.voiceLeading.motion,
            motionDir: followBar.motionDir ?? state.voiceLeading.motionDir,
            wedgeExch: state.voiceLeading.wedgeExch,
            overrideUsed: followBar.overrideUsed,
            duration: followBar.duration ?? durEff,
            cadence: followBar.cadence ?? state.modMatrix.cadence.effective,
            dissonance: followBar.dissonance ?? followBar.disTarget,
            dynamic: followBar.dynamic ?? state.voiceLeading.dynamic,
          });
          nextBars[followIdx] = followBar.melodyEvents !== undefined
            ? Object.freeze({ ...recheckedFollow, melodyEvents: followBar.melodyEvents })
            : recheckedFollow;
        }

        // Playhead = Live Edit Anchor: stay right on the dropped chord so MOTION, SPREAD,
        // DISSONANCE, DURATION, and pp-ff sculpt this chord in real time until the user steps forward (▶)!
        const nextCursorBar = targetBarIdx;
        const nextCursorSubdiv = targetSubdiv;
        const { beat, subTick } = subdivToBeatSubTick(nextCursorSubdiv);

        return Object.freeze({
          ...state,
          version: nextVer,
          transport: !state.transport.playing
            ? Object.freeze({
                ...state.transport,
                step: nextCursorBar,
                bar: nextCursorBar + 1,
                beat,
                subTick,
              })
            : state.transport,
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
            writeCursorBar: nextCursorBar,
            writeCursorSubdiv: nextCursorSubdiv,
            lastTriggerBar: targetBarIdx,
            armedDestination: null,
          }),
        });
      }

      // Unarmed safe audition / live jam: NEVER overwrite bars — silently buffer into retrospective Capture Take!
      const take: CapturedChordTake = Object.freeze({
        barIdx: targetBarIdx,
        startSubdiv: targetSubdiv,
        durSixteenths,
        degreeIdx: newSlot.degreeIdx,
        registerRow: newSlot.registerRow,
        inversion: newSlot.inversion,
        extensions: newSlot.extensions,
        voicingMidi: newSlot.voicingMidi,
        roman: newSlot.roman,
        functionTag: newSlot.functionTag,
        regTarget: newSlot.regTarget,
        disTarget: newSlot.disTarget,
        icv: newSlot.icv,
        tension: newSlot.tension,
        auditText: newSlot.auditText,
        parallelClean: newSlot.parallelClean,
        overrideUsed: newSlot.overrideUsed,
        dynamic: state.voiceLeading.dynamic,
        duration: durEff,
        spread: state.modMatrix.spread.effective,
        cadence: state.modMatrix.cadence.effective,
        dissonance: disTarget,
        motion: state.voiceLeading.motion,
        motionDir: state.voiceLeading.motionDir,
        fromLiveJam: state.transport.playing,
      });

      const prevBuf = state.interaction.captureBuffer;
      const nextBuf =
        prevBuf.length >= MAX_CAPTURE_BUFFER
          ? [...prevBuf.slice(prevBuf.length - MAX_CAPTURE_BUFFER + 1), take]
          : [...prevBuf, take];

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
        }),
        interaction: Object.freeze({
          ...state.interaction,
          lastTriggerBar: targetBarIdx,
          captureBuffer: Object.freeze(nextBuf),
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

    case 'STEP_PLAYHEAD_TICK': {
      const totalBars = Math.max(1, state.chords.bars.length);
      const barIdx = ((cmd.barIdx % totalBars) + totalBars) % totalBars;
      const nextArp =
        cmd.arpStepIdx !== undefined
          ? Object.freeze({
              ...state.arp,
              stepIdx: ((cmd.arpStepIdx % 16) + 16) % 16,
              lastNoteMidi: cmd.arpNoteMidi !== undefined ? cmd.arpNoteMidi : state.arp.lastNoteMidi,
            })
          : state.arp;
      const nextMelody =
        cmd.melodyNoteMidi !== undefined
          ? Object.freeze({
              ...state.melody,
              lastNoteMidi: cmd.melodyNoteMidi,
            })
          : state.melody;

      if (!cmd.isBarDownbeat) {
        return Object.freeze({
          ...state,
          version: nextVer,
          transport: Object.freeze({
            ...state.transport,
            bar: barIdx + 1,
            beat: cmd.beat,
            subTick: cmd.subTick,
            step: barIdx,
          }),
          arp: nextArp,
          melody: nextMelody,
        });
      }

      const advMod = (slot: ModSlot): ModSlot => {
        const nextStep = Math.floor(barIdx * slot.rateDiv) % 16;
        if (slot.stepIdx === nextStep) return slot;
        return makeModSlot(slot.base, slot.glyphId, slot.rateDiv, nextStep);
      };

      const dSlot = advMod(state.modMatrix.dissonance);
      const sSlot = advMod(state.modMatrix.spread);
      const cSlot = advMod(state.modMatrix.cadence);
      const uSlot = advMod(state.modMatrix.duration);
      const modChanged =
        dSlot !== state.modMatrix.dissonance ||
        sSlot !== state.modMatrix.spread ||
        cSlot !== state.modMatrix.cadence ||
        uSlot !== state.modMatrix.duration;
      const modMatrix = modChanged
        ? Object.freeze({ dissonance: dSlot, spread: sSlot, cadence: cSlot, duration: uSlot })
        : state.modMatrix;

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
        arp: nextArp,
        melody: nextMelody,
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
        interaction:
          state.transport.recording && state.interaction.writeCursorBar !== barIdx
            ? Object.freeze({ ...state.interaction, writeCursorBar: barIdx })
            : state.interaction,
      });
    }

    case 'SET_VIEWPORT_MODE':
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({ ...state.corridorView, viewportMode: cmd.mode }),
      });

    case 'SET_ROLL_VIEW': {
      const alreadySplit = state.corridorView.rollView === 'SPLIT' && cmd.mode === 'SPLIT';
      const nextOrientation = alreadySplit
        ? state.corridorView.splitOrientation === 'SIDE'
          ? 'STACK'
          : 'SIDE'
        : state.corridorView.splitOrientation;
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({
          ...state.corridorView,
          viewportMode: 'roll',
          rollView: cmd.mode,
          splitOrientation: nextOrientation,
        }),
        // Entering Focused MEL auto-enables Melody Ch 7; entering ARP or SPLIT auto-enables Arp Ch 6 if off
        melody:
          cmd.mode === 'MEL' && !state.melody.active
            ? Object.freeze({ ...state.melody, active: true })
            : state.melody,
        arp:
          (cmd.mode === 'ARP' || cmd.mode === 'SPLIT') && !state.arp.active
            ? Object.freeze({ ...state.arp, active: true })
            : state.arp,
        interaction: Object.freeze({
          ...state.interaction,
          railMode: cmd.mode === 'ARP' ? 'ARP' : cmd.mode === 'ROLL' || cmd.mode === 'MEL' ? 'CHORDS' : state.interaction.railMode,
        }),
      });
    }

    case 'TOGGLE_SPLIT_ORIENTATION':
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({
          ...state.corridorView,
          rollView: 'SPLIT',
          splitOrientation: state.corridorView.splitOrientation === 'SIDE' ? 'STACK' : 'SIDE',
        }),
      });

    case 'TOGGLE_FOLLOW_PLAYHEAD':
      return Object.freeze({
        ...state,
        version: nextVer,
        corridorView: Object.freeze({
          ...state.corridorView,
          followPlayhead: cmd.enabled ?? !state.corridorView.followPlayhead,
        }),
      });

    case 'SEEK_POSITION': {
      const totalBars = Math.max(1, state.chords.bars.length);
      const safeBar = Math.max(0, Math.min(totalBars - 1, Math.floor(cmd.barIdx)));
      const sub = Math.max(0, Math.min(15, Math.floor(cmd.subdiv ?? 0)));
      const beat = (sub >> 2) + 1;
      const subTick = (sub & 3) * 25;
      const cur = state.chords.bars[safeBar];
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          bar: safeBar + 1,
          beat,
          subTick,
          step: safeBar,
        }),
        chords: cur
          ? Object.freeze({
              ...state.chords,
              activeDegreeIdx: cur.degreeIdx,
              activeRegister: cur.registerRow,
              activeRoman: cur.roman,
              voicingMidi: cur.voicingMidi,
              regTarget: cur.regTarget,
              disTarget: cur.disTarget,
            })
          : state.chords,
      });
    }

    case 'BATCH_EDIT_NOTES': {
      if (cmd.edits.length === 0) return state;
      const sanitizeEvents = (events: readonly MidiNoteEvent[]): readonly MidiNoteEvent[] => {
        const sorted = events
          .map((e) => ({
            midi: Math.max(21, Math.min(108, Math.round(e.midi))),
            startSubdiv: Math.max(0, Math.min(15, Math.floor(e.startSubdiv))),
            subFrac: Math.max(0, Math.min(0.99, e.subFrac)),
            durSixteenths: Math.max(0.4, Math.min(16, e.durSixteenths)),
            velocity: Math.max(1, Math.min(127, Math.round(e.velocity))),
          }))
          .sort((a, b) => {
            const ta = a.startSubdiv + a.subFrac;
            const tb = b.startSubdiv + b.subFrac;
            return ta !== tb ? ta - tb : a.midi - b.midi;
          });
        // Guardrail #3: Auto-trim earlier note tail on same-pitch collisions so the next attack always speaks cleanly
        for (let i = 0; i < sorted.length; i++) {
          const cur = sorted[i];
          const curStart = cur.startSubdiv + cur.subFrac;
          for (let j = i + 1; j < sorted.length; j++) {
            const nxt = sorted[j];
            if (nxt.midi !== cur.midi) continue;
            const nxtStart = nxt.startSubdiv + nxt.subFrac;
            if (nxtStart <= curStart + 0.05) {
              // Exact duplicate onset on same pitch: shorten first to tiny grace or drop later duplicate
              cur.durSixteenths = Math.min(cur.durSixteenths, 0.4);
            } else if (curStart + cur.durSixteenths > nxtStart - 0.08) {
              cur.durSixteenths = Math.max(0.4, nxtStart - curStart - 0.08);
            }
            break;
          }
        }
        return Object.freeze(sorted.map((e) => Object.freeze(e)));
      };

      const nextBars = [...state.chords.bars];
      let mutated = false;
      for (let i = 0; i < cmd.edits.length; i++) {
        const edit = cmd.edits[i];
        const b = edit.barIdx;
        if (b < 0 || b >= nextBars.length) continue;
        const existing = nextBars[b];
        let nextVoicing = existing.voicingMidi;
        if (edit.voicingMidi !== undefined) {
          const dedup = Array.from(
            new Set(edit.voicingMidi.map((m) => Math.max(21, Math.min(108, Math.round(m)))))
          ).sort((a, c) => a - c);
          nextVoicing = Object.freeze(dedup);
        }
        const nextNoteEvents =
          edit.noteEvents !== undefined ? sanitizeEvents(edit.noteEvents) : existing.noteEvents;
        const nextMelodyEvents =
          edit.melodyEvents === null
            ? undefined
            : edit.melodyEvents !== undefined
              ? sanitizeEvents(edit.melodyEvents)
              : existing.melodyEvents;
        nextBars[b] = Object.freeze({
          ...existing,
          voicingMidi: nextVoicing,
          noteEvents: nextNoteEvents,
          melodyEvents: nextMelodyEvents,
        });
        mutated = true;
      }
      if (!mutated) return state;
      const cur = nextBars[Math.min(state.transport.step, nextBars.length - 1)];
      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({
          ...state.chords,
          voicingMidi: cur ? cur.voicingMidi : state.chords.voicingMidi,
          bars: Object.freeze(nextBars),
        }),
      });
    }

    case 'RESET_BAR_MELODY': {
      const nextBars = state.chords.bars.map((bar, idx) => {
        if (cmd.barIdx !== undefined && idx !== cmd.barIdx) return bar;
        if (bar.melodyEvents === undefined) return bar;
        return Object.freeze({ ...bar, melodyEvents: undefined });
      });
      return Object.freeze({
        ...state,
        version: nextVer,
        chords: Object.freeze({
          ...state.chords,
          bars: Object.freeze(nextBars),
        }),
      });
    }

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
          writeCursorSubdiv: 0,
          captureBuffer: Object.freeze([]),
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
      const cleanModMatrix = Object.freeze({
        dissonance: makeModSlot(state.modMatrix.dissonance.base, null, 1, 0),
        spread: makeModSlot(state.modMatrix.spread.base, null, 1, 0),
        cadence: makeModSlot(state.modMatrix.cadence.base, null, 1, 0),
        duration: makeModSlot(state.modMatrix.duration.base, null, 1, 0),
      });
      return Object.freeze({
        ...state,
        version: nextVer,
        transport: Object.freeze({
          ...state.transport,
          recording: false,
          bar: 1,
          beat: 1,
          subTick: 0,
          step: 0,
          loopStart: 0,
          loopEnd: 16,
        }),
        modMatrix: cleanModMatrix,
        arp: Object.freeze({
          ...state.arp,
          active: false,
          lastNoteMidi: null,
        }),
        melody: Object.freeze({
          ...state.melody,
          active: false,
          lastNoteMidi: null,
        }),
        corridorView: Object.freeze({
          ...state.corridorView,
          viewportMode: 'roll',
        }),
        voiceLeading: Object.freeze({
          ...state.voiceLeading,
          autoFree: 'AUTO',
          latchPrev: state.voiceLeading.latchPrev === 'PREV' ? 'OFF' : state.voiceLeading.latchPrev,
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
          writeCursorSubdiv: 0,
          stepArmed: true,
          captureBuffer: Object.freeze([]),
          lastTriggerBar: 0,
          armedDestination: null,
        }),
        chords: Object.freeze({
          ...state.chords,
          active: true,
          doubleBass: 'OFF',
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

    case 'LOAD_PROJECT_STATE': {
      const p = cmd.project;
      const bars = p.chords.bars;
      const totalBars = Math.max(1, bars.length);
      const safeStart = Math.max(0, Math.min(totalBars - 1, p.transport.loopStart));
      const safeEnd = Math.max(safeStart + 1, Math.min(totalBars, p.transport.loopEnd));
      const b0 = bars[safeStart] ?? bars[0];

      return Object.freeze({
        ...state,
        version: nextVer,
        key: Object.freeze({
          tonicPc: p.key.tonicPc,
          tonicName: NOTE_NAMES[p.key.tonicPc] ?? 'C',
          mode: p.key.mode,
          minorVariant: p.key.minorVariant,
        }),
        transport: Object.freeze({
          ...state.transport,
          recording: false,
          bpm: p.transport.bpm,
          ppmFine: p.transport.ppmFine,
          phaseOffsetMs: p.transport.phaseOffsetMs,
          nudgeBend: 0,
          bar: safeStart + 1,
          beat: 1,
          subTick: 0,
          step: safeStart,
          loopStart: safeStart,
          loopEnd: safeEnd,
          loopEnabled: p.transport.loopEnabled,
        }),
        chords: Object.freeze({
          ...state.chords,
          active: p.chords.active,
          doubleBass: p.chords.doubleBass,
          glyphId: p.chords.glyphId,
          stepIdx: safeStart % 16,
          rateDiv: p.chords.rateDiv,
          activeDegreeIdx: b0 ? b0.degreeIdx : 0,
          activeRegister: b0 ? b0.registerRow : 'C3',
          activeRoman: b0 ? b0.roman : '—',
          voicingMidi: b0 ? b0.voicingMidi : Object.freeze([]),
          regTarget: b0 ? b0.regTarget : 0.45,
          disTarget: b0 ? b0.disTarget : 0.16,
          bars,
        }),
        arp: Object.freeze({
          ...state.arp,
          active: p.arp.active,
          composer: p.arp.composer,
          glyphId: p.arp.glyphId,
          stepIdx: 0,
          rate: p.arp.rate,
          gate: p.arp.gate,
          swing: p.arp.swing,
          lastNoteMidi: null,
        }),
        melody: Object.freeze({
          ...state.melody,
          active: p.melody.active,
          composer: p.melody.composer,
          motion: p.melody.motion,
          arcBars: p.melody.arcBars,
          lastNoteMidi: null,
        }),
        satbPatterns: Object.freeze({
          bass: p.satbPatterns.bass,
          tenor: p.satbPatterns.tenor,
          alto: p.satbPatterns.alto,
          soprano: p.satbPatterns.soprano,
        }),
        modMatrix: Object.freeze({
          dissonance: makeModSlot(p.modMatrix.dissonance.base, p.modMatrix.dissonance.glyphId, p.modMatrix.dissonance.rateDiv, 0),
          spread: makeModSlot(p.modMatrix.spread.base, p.modMatrix.spread.glyphId, p.modMatrix.spread.rateDiv, 0),
          cadence: makeModSlot(p.modMatrix.cadence.base, p.modMatrix.cadence.glyphId, p.modMatrix.cadence.rateDiv, 0),
          duration: makeModSlot(p.modMatrix.duration.base, p.modMatrix.duration.glyphId, p.modMatrix.duration.rateDiv, 0),
        }),
        voiceLeading: Object.freeze({
          motion: p.voiceLeading.motion,
          motionDir: p.voiceLeading.motionDir,
          dynamic: p.voiceLeading.dynamic,
          autoFree: p.voiceLeading.autoFree,
          wedgeExch: p.voiceLeading.wedgeExch,
          latchPrev: p.voiceLeading.latchPrev,
          override: p.voiceLeading.override,
        }),
        corridorView: Object.freeze({
          ...state.corridorView,
          viewportMode: p.corridorView.viewportMode,
          rollView: p.corridorView.rollView,
          splitOrientation: p.corridorView.splitOrientation,
          followPlayhead: p.corridorView.followPlayhead,
          cameraPreset: p.corridorView.cameraPreset,
        }),
        interaction: Object.freeze({
          ...state.interaction,
          railMode: p.interaction.railMode,
          perfRailMode: p.interaction.perfRailMode,
          armedDestination: null,
          writeCursorBar: safeStart,
          writeCursorSubdiv: 0,
          stepGrid: p.interaction.stepGrid,
          stepArmed: p.interaction.stepArmed,
          captureBuffer: Object.freeze([]),
          lastTriggerBar: safeStart,
          activeRepertoire: p.interaction.activeRepertoire,
          activeComboIdx: p.interaction.activeComboIdx,
          importedTitle: p.interaction.importedTitle,
          composeAssistActive: p.interaction.composeAssistActive,
        }),
        audio: Object.freeze({
          ...state.audio,
          volume: p.audio.volume,
          tone: p.audio.tone,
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
function isUiOnlyPlaybackCommand(cmd: InessaCommand): boolean {
  return (
    cmd.type === 'STEP_CLOCK_SUBTICK' ||
    cmd.type === 'STEP_ARP_TICK' ||
    cmd.type === 'STEP_MELODY_TICK' ||
    (cmd.type === 'STEP_PLAYHEAD_TICK' && !cmd.isBarDownbeat)
  );
}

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

  /**
   * Audio-lookahead helper: advances glyph-modulated LFOs into the L1 audio buffer on bar downbeats
   * WITHOUT triggering a synchronous React re-render inside setInterval lookahead.
   */
  syncBarModulationSilently(barIdx: number): void {
    const cur = this.snapshot;
    const m = cur.modMatrix;
    if (
      m.dissonance.glyphId === null &&
      m.spread.glyphId === null &&
      m.cadence.glyphId === null &&
      m.duration.glyphId === null
    ) {
      return;
    }
    const totalBars = Math.max(1, cur.chords.bars.length);
    const safeBar = ((barIdx % totalBars) + totalBars) % totalBars;
    const advMod = (slot: ModSlot): ModSlot => {
      if (slot.glyphId === null) return slot;
      const nextStep = Math.floor(safeBar * slot.rateDiv) % 16;
      if (slot.stepIdx === nextStep) return slot;
      return makeModSlot(slot.base, slot.glyphId, slot.rateDiv, nextStep);
    };
    const dSlot = advMod(m.dissonance);
    const sSlot = advMod(m.spread);
    const cSlot = advMod(m.cadence);
    const uSlot = advMod(m.duration);
    if (dSlot === m.dissonance && sSlot === m.spread && cSlot === m.cadence && uSlot === m.duration) {
      return;
    }
    const nextMod = Object.freeze({ dissonance: dSlot, spread: sSlot, cadence: cSlot, duration: uSlot });
    const nextSnap = Object.freeze({ ...cur, modMatrix: nextMod });
    this.snapshot = nextSnap;
    atomicSchedule.publishFromSnapshot(nextSnap);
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
      this.emit(true);
      return this.snapshot;
    }

    if (isUndoableCommand(cmd, this.snapshot)) {
      this.history.push(this.snapshot);
      if (this.history.length > MAX_HISTORY) {
        this.history.shift();
      }
    }

    const prevMod = this.snapshot.modMatrix;
    const next = reduceSnapshot(this.snapshot, cmd);
    if (next !== this.snapshot) {
      this.snapshot = next;
      const publishAudio =
        !isUiOnlyPlaybackCommand(cmd) &&
        !(cmd.type === 'STEP_PLAYHEAD_TICK' && next.modMatrix === prevMod);
      this.emit(publishAudio);
    }
    return this.snapshot;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(publishAudio = true): void {
    const snap = this.snapshot;
    // Lock-free atomic double-buffer publish ONLY when audio-relevant state changed
    if (publishAudio) {
      atomicSchedule.publishFromSnapshot(snap);
    }
    this.listeners.forEach((fn) => fn(snap));
  }
}

export const inessaStore = new InessaStore();
