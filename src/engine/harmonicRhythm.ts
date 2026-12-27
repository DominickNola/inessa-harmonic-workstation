import type {
  BarSlot,
  ChromaticChordKind,
  ExtensionModifier,
  HarmonicRhythmId,
  InessaSnapshot,
  InversionModifier,
  MidiNoteEvent,
} from '../types/state';
import { computeEffectiveMod } from './contourTable';
import { durationRatioToSixteenths } from './satbRhythms';
import { buildBarSlot } from './voiceLeading';

export const HARMONIC_RHYTHM_ORDER: readonly HarmonicRhythmId[] = Object.freeze([
  '1-BAR',
  'CADENCE',
  'PUSH &4',
  '3+1',
  'HALF-TM',
  '2× CHOR',
  'HOUSE',
  'TECHNO',
  'GLYPH',
]);

export const HARMONIC_RHYTHM_DESCRIPTIONS: Readonly<Record<HarmonicRhythmId, string>> = Object.freeze({
  '1-BAR': 'Steady 1 chord per bar (original chords)',
  CADENCE: 'Classical/Film: steady 1/bar, accelerating to 2 chords/bar (ii6 → V7) into cadences',
  'PUSH &4': 'Pop/Neo-Soul: syncopated "& of 4" anticipations tying cleanly across the barline',
  '3+1': 'Jazz/Cinematic: 3 beats main chord + 1-beat voice-led secondary-dominant/passing pickup',
  'HALF-TM': 'Verse/Breakdown: spacious 2-bar sustained holds with crisp cadential turnaround',
  '2× CHOR': 'Chorus/Bach Chorale: driving 2 voice-led chords per bar throughout',
  HOUSE: 'Deep/Classic House: syncopated 1 · &2 · 4 stabs + pre-cadential &2 → &4 turnaround',
  TECHNO: 'Melodic Techno Build: accelerating 1/2 → 1/4 → 1/8 → 1/16 roll + Beat-4 Drop Breath',
  GLYPH: 'Dynamic Tension: CADENCE & DISSONANCE knobs + 16 Glyphs sculpt bar-by-bar chord rhythm',
});

export function isValidHarmonicRhythmId(v: unknown): v is HarmonicRhythmId {
  return typeof v === 'string' && (HARMONIC_RHYTHM_ORDER as readonly string[]).includes(v);
}

/** Resolves the active bracket [startBar, endBar) to target (golden loop bracket if enabled, else all bars). */
export function resolveHarmonicRhythmRange(state: InessaSnapshot): {
  startBar: number;
  endBar: number;
  isSubBracket: boolean;
} {
  const totalBars = Math.max(1, state.chords.bars.length);
  if (state.transport.loopEnabled) {
    const startBar = Math.max(0, Math.min(totalBars - 1, state.transport.loopStart));
    const endBar = Math.max(startBar + 1, Math.min(totalBars, state.transport.loopEnd));
    const isSubBracket = startBar > 0 || endBar < totalBars;
    return { startBar, endBar, isSubBracket };
  }
  return { startBar: 0, endBar: totalBars, isSubBracket: false };
}

/** Returns the dominant HarmonicRhythmId currently active inside the target bracket (or '1-BAR'). */
export function getActiveBracketHarmonicRhythm(state: InessaSnapshot): HarmonicRhythmId {
  const { startBar, endBar } = resolveHarmonicRhythmRange(state);
  const bars = state.chords.bars;
  for (let b = startBar; b < endBar; b++) {
    const r = bars[b]?.harmonicRhythm;
    if (r && r !== '1-BAR') return r;
  }
  return '1-BAR';
}

export function getNextHarmonicRhythm(cur: HarmonicRhythmId): HarmonicRhythmId {
  const idx = HARMONIC_RHYTHM_ORDER.indexOf(cur);
  return HARMONIC_RHYTHM_ORDER[(idx + 1) % HARMONIC_RHYTHM_ORDER.length];
}

function clampVel(v: number): number {
  const r = Math.round(v);
  return r < 18 ? 18 : r > 127 ? 127 : r;
}

function pushCluster(
  dst: MidiNoteEvent[],
  voicingMidi: readonly number[],
  startSubdiv: number,
  durSixteenths: number,
  velocity: number
): void {
  if (voicingMidi.length === 0) return;
  const sub = Math.max(0, Math.min(15, Math.round(startSubdiv)));
  const dur = Math.max(0.25, Math.min(48, durSixteenths));
  const vel = clampVel(velocity);
  for (let i = 0; i < voicingMidi.length; i++) {
    dst.push(
      Object.freeze({
        midi: voicingMidi[i] & 0x7f,
        startSubdiv: sub,
        subFrac: 0,
        durSixteenths: dur,
        velocity: vel,
      })
    );
  }
}

/** Clips any overlapping same-pitch note events strictly before the next onset (guarantees R15 = 0). */
function sanitizeOverlapSafeBarEvents(
  barsEvents: MidiNoteEvent[][],
  startBar: number,
  endBar: number
): void {
  // Collect references in strict absolute time order across [startBar, endBar)
  const lastByMidi = new Map<number, { barIdx: number; idx: number; absStart: number }>();

  for (let b = startBar; b < endBar; b++) {
    const arr = barsEvents[b];
    if (!arr || arr.length === 0) continue;
    arr.sort((a, c) => a.startSubdiv - c.startSubdiv || a.subFrac - c.subFrac || a.midi - c.midi);
    for (let i = 0; i < arr.length; i++) {
      const ev = arr[i];
      const absStart = b * 16 + ev.startSubdiv + ev.subFrac;
      const prev = lastByMidi.get(ev.midi);
      if (prev) {
        const prevArr = barsEvents[prev.barIdx];
        const prevEv = prevArr[prev.idx];
        const prevEnd = prev.absStart + prevEv.durSixteenths;
        if (prevEnd > absStart - 0.04) {
          const clippedDur = Math.max(0.25, absStart - prev.absStart - 0.08);
          prevArr[prev.idx] = Object.freeze({
            ...prevEv,
            durSixteenths: clippedDur,
          });
        }
      }
      lastByMidi.set(ev.midi, { barIdx: b, idx: i, absStart });
    }
  }

  // Ensure the final bar inside the bracket never spills past endBar * 16 into an untouched next section!
  const rightBoundary = endBar * 16;
  for (let b = startBar; b < endBar; b++) {
    const arr = barsEvents[b];
    if (!arr || arr.length === 0) continue;
    for (let i = 0; i < arr.length; i++) {
      const ev = arr[i];
      const absStart = b * 16 + ev.startSubdiv + ev.subFrac;
      if (absStart + ev.durSixteenths > rightBoundary - 0.04) {
        arr[i] = Object.freeze({
          ...ev,
          durSixteenths: Math.max(0.25, rightBoundary - absStart - 0.08),
        });
      }
    }
  }
}

/** Synthesizes a strictly voice-led companion chord (0 parallels!) from prevBar using buildBarSlot. */
function solveCompanionChord(
  prevBar: BarSlot,
  state: InessaSnapshot,
  degreeIdx: number,
  inversion: InversionModifier,
  extensions: readonly ExtensionModifier[],
  chromaticKind?: ChromaticChordKind
): BarSlot {
  const safeChrom: ChromaticChordKind | undefined =
    state.key.mode === 'minor' &&
    (chromaticKind === 'V_OF_II' || chromaticKind === 'BORROW_IV' || chromaticKind === 'BORROW_BVI')
      ? undefined
      : chromaticKind;

  return buildBarSlot({
    barIdx: prevBar.barIdx,
    prevBar,
    tonicPc: state.key.tonicPc,
    mode: state.key.mode,
    minorVariant: state.key.minorVariant,
    degreeIdx,
    chromaticKind: safeChrom,
    registerRow: prevBar.registerRow,
    inversion,
    extensions,
    regTarget: prevBar.regTarget,
    disTarget: prevBar.disTarget,
    spread: prevBar.spread ?? state.modMatrix.spread.effective,
    motion: 'AUTO',
    motionDir: 1,
    wedgeExch: state.voiceLeading.wedgeExch,
    overrideUsed: false,
    dynamic: prevBar.dynamic ?? state.voiceLeading.dynamic,
  });
}

/** Picks a musically authentic voice-led approach/passing chord leading from curBar into nextBar. */
function buildApproachChord(
  curBar: BarSlot,
  nextBar: BarSlot | null,
  state: InessaSnapshot,
  preferSecondaryDom: boolean
): BarSlot {
  const nextDeg = nextBar ? nextBar.degreeIdx : 0;
  const isMajor = state.key.mode === 'major';

  // Approaching Dominant (V): V/V or ii6
  if (nextDeg === 4) {
    if (preferSecondaryDom && curBar.chromaticKind !== 'V_OF_V') {
      return solveCompanionChord(curBar, state, 1, 'R', ['7th'], 'V_OF_V');
    }
    return solveCompanionChord(curBar, state, 1, '1st', ['7th']);
  }

  // Approaching Tonic (I / i / i'): V7 or vii°7
  if (nextDeg === 0 || nextDeg === 7) {
    if (curBar.degreeIdx === 4) {
      return solveCompanionChord(curBar, state, 6, '1st', ['7th']);
    }
    return solveCompanionChord(curBar, state, 4, 'R', ['7th']);
  }

  // Approaching Subdominant (IV / iv): V/IV or I6
  if (nextDeg === 3) {
    if (preferSecondaryDom && curBar.chromaticKind !== 'V_OF_IV') {
      return solveCompanionChord(curBar, state, 0, '1st', ['7th'], 'V_OF_IV');
    }
    return solveCompanionChord(curBar, state, 0, '1st', []);
  }

  // Approaching Submediant (vi / VI): V/vi or V6
  if (nextDeg === 5) {
    if (preferSecondaryDom && curBar.chromaticKind !== 'V_OF_VI') {
      return solveCompanionChord(curBar, state, 2, 'R', ['7th'], 'V_OF_VI');
    }
    return solveCompanionChord(curBar, state, 4, '1st', []);
  }

  // Approaching Supertonic (ii / ii°): V/ii (in major) or vi/VI6
  if (nextDeg === 1) {
    if (preferSecondaryDom && isMajor && curBar.chromaticKind !== 'V_OF_II') {
      return solveCompanionChord(curBar, state, 5, 'R', ['7th'], 'V_OF_II');
    }
    return solveCompanionChord(curBar, state, 5, '1st', []);
  }

  // Default: smooth 1st-inversion bridge or V6/5
  const nextInv: InversionModifier = curBar.inversion === 'R' ? '1st' : 'R';
  return solveCompanionChord(curBar, state, curBar.degreeIdx, nextInv, curBar.extensions);
}

/**
 * Pure, non-destructive bracketed Harmonic Rhythm shaper.
 *
 * Strictly mutates ONLY bars inside [startBar, endBar):
 *  - Preserves every bar's original harmonic DNA (voicingMidi, degreeIdx, roman, inversion, extensions).
 *  - Generates strictly voice-led (0-parallel), overlap-safe (R15 = 0) timed `noteEvents`.
 *  - Cycling back to `'1-BAR'` clears `noteEvents` & `harmonicRhythm` inside the bracket, restoring
 *    the exact original chords losslessly without touching any outside bars!
 */
export function applyHarmonicRhythmToRange(
  state: InessaSnapshot,
  rhythm: HarmonicRhythmId,
  startBar: number,
  endBar: number
): readonly BarSlot[] {
  const srcBars = state.chords.bars;
  const totalBars = srcBars.length;
  const sBar = Math.max(0, Math.min(totalBars - 1, startBar));
  const eBar = Math.max(sBar + 1, Math.min(totalBars, endBar));
  const L = eBar - sBar;

  // 1-BAR reset: restore exact original 1-bar chord DNA cleanly inside [sBar, eBar)
  if (rhythm === '1-BAR') {
    const out = srcBars.map((bar, idx) => {
      if (idx < sBar || idx >= eBar) return bar;
      if (bar.noteEvents === undefined && bar.harmonicRhythm === undefined) return bar;
      return Object.freeze({
        ...bar,
        noteEvents: undefined,
        harmonicRhythm: undefined,
      });
    });
    return Object.freeze(out);
  }

  const globalDur = state.modMatrix.duration.effective;
  const barEvents: MidiNoteEvent[][] = new Array(totalBars);
  const touched = new Uint8Array(totalBars);

  for (let b = sBar; b < eBar; b++) {
    barEvents[b] = [];
  }

  const getBarHold = (bar: BarSlot): number => {
    const ratio = bar.duration !== undefined ? bar.duration : globalDur;
    return Math.min(15.92, Math.max(1.0, durationRatioToSixteenths(ratio) - 0.08));
  };

  for (let b = sBar; b < eBar; b++) {
    const bar = srcBars[b];
    if (!bar || bar.voicingMidi.length === 0) continue;
    touched[b] = 1;

    const rel = b - sBar;
    const nextBar = b + 1 < totalBars && srcBars[b + 1].voicingMidi.length > 0
      ? srcBars[b + 1]
      : (srcBars[sBar].voicingMidi.length > 0 ? srcBars[sBar] : null);
    const barHold = getBarHold(bar);

    switch (rhythm) {
      case 'CADENCE': {
        const isFinalTurn = L === 1 ? true : L === 2 ? rel === 0 : rel === L - 2;
        const isMidTurn = L >= 8 && rel === Math.floor(L / 2) - 2;
        if (isFinalTurn || isMidTurn) {
          // Classical cadential compression: Predominant (Beats 1-2) -> Dominant V7 (Beats 3-4)
          const isAlreadyDom = bar.degreeIdx === 4 || bar.degreeIdx === 6;
          if (isAlreadyDom) {
            const preDom = solveCompanionChord(bar, state, 1, '1st', ['7th']);
            const dom = solveCompanionChord(preDom, state, 4, 'R', ['7th']);
            pushCluster(barEvents[b], preDom.voicingMidi, 0, 7.92, 90);
            pushCluster(barEvents[b], dom.voicingMidi, 8, 7.92, 98);
          } else {
            const dom = solveCompanionChord(bar, state, 4, 'R', ['7th']);
            pushCluster(barEvents[b], bar.voicingMidi, 0, 7.92, 92);
            pushCluster(barEvents[b], dom.voicingMidi, 8, 7.92, 98);
          }
        } else {
          pushCluster(barEvents[b], bar.voicingMidi, 0, barHold, 92);
        }
        break;
      }

      case 'PUSH &4': {
        // Anticipate alternating / cadential bars on subdiv 14 ("& of 4") of the previous bar inside bracket!
        const shouldPushIntoThis = rel > 0 && (rel % 2 === 1 || rel === L - 1) && touched[b - 1] === 1;
        if (shouldPushIntoThis) {
          // Tie from previous bar's subdiv 14 across the barline cleanly
          const tiedDur = 2.0 + Math.min(13.92, Math.max(4.0, barHold));
          pushCluster(barEvents[b - 1], bar.voicingMidi, 14, tiedDur, 98);
          // Bar b itself carries noteEvents: [] (sustaining continuation — zero double-strike!)
        } else {
          pushCluster(barEvents[b], bar.voicingMidi, 0, barHold, 92);
        }
        break;
      }

      case '3+1': {
        const isFinalTonic =
          L >= 4 && rel === L - 1 && (bar.degreeIdx === 0 || bar.degreeIdx === 7) && !bar.chromaticKind;
        if (isFinalTonic) {
          pushCluster(barEvents[b], bar.voicingMidi, 0, Math.max(12.0, barHold), 96);
        } else {
          const pickup = buildApproachChord(bar, nextBar, state, true);
          pushCluster(barEvents[b], bar.voicingMidi, 0, 11.92, 92);
          pushCluster(barEvents[b], pickup.voicingMidi, 12, 3.92, 86);
        }
        break;
      }

      case 'HALF-TM': {
        // Pair bars into spacious 2-bar holds (preserving crisp 1-bar turnaround on final 2 bars of L >= 4)
        const inFinalTurnaround = L >= 4 && rel >= L - 2;
        if (!inFinalTurnaround && rel % 2 === 0 && b + 1 < eBar && srcBars[b + 1].voicingMidi.length > 0) {
          pushCluster(barEvents[b], bar.voicingMidi, 0, 31.92, 90);
          // Mark bar b+1 as explicit sustaining continuation (noteEvents: [])
          touched[b + 1] = 1;
          b++; // Skip b+1 loop body so it stays a clean empty continuation bar!
        } else {
          pushCluster(barEvents[b], bar.voicingMidi, 0, Math.max(12.0, barHold), 92);
        }
        break;
      }

      case '2× CHOR': {
        const bridge = buildApproachChord(bar, nextBar, state, rel === L - 2 || rel === L - 1);
        pushCluster(barEvents[b], bar.voicingMidi, 0, 7.92, 94);
        pushCluster(barEvents[b], bridge.voicingMidi, 8, 7.92, 86);
        break;
      }

      case 'HOUSE': {
        // Classic Deep/Chicago House: syncopated 1 · &2 · 4 stabs + pre-cadential &2 -> &4 turnaround!
        const isCadentialBar =
          (L === 1) ||
          (L >= 2 && rel === L - 1) ||
          (L >= 4 && (rel % 4 === 3 || rel === L - 2));

        if (isCadentialBar) {
          const preDom = solveCompanionChord(bar, state, bar.degreeIdx === 4 ? 1 : 3, '1st', ['7th']);
          const dom = solveCompanionChord(preDom, state, 4, 'R', ['7th']);
          pushCluster(barEvents[b], bar.voicingMidi, 0, 4.5, 102);
          pushCluster(barEvents[b], preDom.voicingMidi, 6, 5.5, 88);
          pushCluster(barEvents[b], dom.voicingMidi, 14, 1.92, 100);
        } else {
          pushCluster(barEvents[b], bar.voicingMidi, 0, 2.6, 102);
          pushCluster(barEvents[b], bar.voicingMidi, 6, 2.4, 84);
          pushCluster(barEvents[b], bar.voicingMidi, 12, 2.6, 94);
        }
        break;
      }

      case 'TECHNO': {
        // Melodic Techno Accelerating Build + Beat-4 Drop Breath (sub 12..15 strictly silent on final bar!)
        const progress = L <= 1 ? 1.0 : rel / (L - 1);
        if (rel === L - 1) {
          // Final bar: 16th-note tension roll (sub 0..11) rising into dominant + clean Beat-4 Drop Breath!
          const domLift = solveCompanionChord(bar, state, 4, '1st', ['7th']);
          for (let s = 0; s < 12; s++) {
            const v = 84 + Math.round((s / 11) * 40);
            const chord = s >= 8 ? domLift.voicingMidi : bar.voicingMidi;
            pushCluster(barEvents[b], chord, s, 0.78, v);
          }
          // Subdivs 12..15 intentionally silent (1-beat Drop Breath!)
        } else if (L >= 2 && rel === L - 2) {
          // Penultimate bar: 8th-note rising pulse (sub 0, 2, 4, 6, 8, 10, 12, 14)
          for (let k = 0; k < 8; k++) {
            const s = k * 2;
            const v = 78 + Math.round((k / 7) * 38);
            pushCluster(barEvents[b], bar.voicingMidi, s, 1.25, v);
          }
        } else if (L >= 4 && progress >= 0.5) {
          // Third quarter: driving quarter-note stabs (sub 0, 4, 8, 12)
          const vels = [92, 86, 98, 92];
          for (let q = 0; q < 4; q++) {
            pushCluster(barEvents[b], bar.voicingMidi, q * 4, 2.0, vels[q]);
          }
        } else {
          // First half: hypnotic dotted/half pulse (sub 0, 6, 12)
          pushCluster(barEvents[b], bar.voicingMidi, 0, 3.2, 96);
          pushCluster(barEvents[b], bar.voicingMidi, 6, 2.8, 82);
          pushCluster(barEvents[b], bar.voicingMidi, 12, 2.8, 90);
        }
        break;
      }

      case 'GLYPH': {
        // Dynamic Tension driven directly by CADENCE + DISSONANCE knobs & 16-step Glyphs!
        const cadStep = Math.floor(b * state.modMatrix.cadence.rateDiv) % 16;
        const disStep = Math.floor(b * state.modMatrix.dissonance.rateDiv) % 16;
        const cadBar = computeEffectiveMod({
          base: state.modMatrix.cadence.base,
          glyphId: state.modMatrix.cadence.glyphId,
          stepIdx: cadStep,
        });
        const disBar = computeEffectiveMod({
          base: state.modMatrix.dissonance.base,
          glyphId: state.modMatrix.dissonance.glyphId,
          stepIdx: disStep,
        });
        const tension = cadBar * 0.55 + disBar * 0.45;

        if (tension < 0.30) {
          pushCluster(barEvents[b], bar.voicingMidi, 0, 15.92, 82);
        } else if (tension < 0.58) {
          pushCluster(barEvents[b], bar.voicingMidi, 0, barHold, 92);
        } else if (tension < 0.78) {
          const bridge = buildApproachChord(bar, nextBar, state, false);
          pushCluster(barEvents[b], bar.voicingMidi, 0, 7.92, 94);
          pushCluster(barEvents[b], bridge.voicingMidi, 8, 7.92, 88);
        } else {
          const approach = buildApproachChord(bar, nextBar, state, true);
          pushCluster(barEvents[b], bar.voicingMidi, 0, 11.92, 96);
          pushCluster(barEvents[b], approach.voicingMidi, 12, 1.92, 90);
          pushCluster(barEvents[b], approach.voicingMidi, 14, 1.92, 102);
        }
        break;
      }
    }
  }

  // Enforce strict overlap safety (R15 = 0) and clean right bracket boundary!
  sanitizeOverlapSafeBarEvents(barEvents, sBar, eBar);

  const out = srcBars.map((bar, idx) => {
    if (idx < sBar || idx >= eBar || touched[idx] !== 1) return bar;
    return Object.freeze({
      ...bar,
      noteEvents: Object.freeze(barEvents[idx]),
      harmonicRhythm: rhythm,
    });
  });

  return Object.freeze(out);
}

/**
 * Re-applies each contiguous bracket of stored `bar.harmonicRhythm` tags cleanly after
 * key transposition or global voicing re-projection, preserving mix-and-match sections!
 */
export function reapplyStoredHarmonicRhythms(
  bars: readonly BarSlot[],
  state: InessaSnapshot
): readonly BarSlot[] {
  let hasAny = false;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].harmonicRhythm && bars[i].harmonicRhythm !== '1-BAR') {
      hasAny = true;
      break;
    }
  }
  if (!hasAny) return bars;

  let curBars = bars;
  let i = 0;
  while (i < curBars.length) {
    const tag = curBars[i].harmonicRhythm;
    if (!tag || tag === '1-BAR') {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < curBars.length && curBars[j].harmonicRhythm === tag) {
      j++;
    }
    const tempSnap: InessaSnapshot = {
      ...state,
      chords: Object.freeze({
        ...state.chords,
        bars: curBars,
      }),
    };
    curBars = applyHarmonicRhythmToRange(tempSnap, tag, i, j);
    i = j;
  }
  return curBars;
}
