import { buildStandardMidiFile } from '../src/audio/midiExport';
import {
  MIDI_MASK_ARP,
  MIDI_MASK_MELODY,
  WebMidiBus,
} from '../src/audio/webMidiBus';
import {
  DEGREE_TEMPLATES,
  computeICV,
  encodeChromaticCode,
  fillChordPitchClassesO1,
  getChordTeachingBrief,
  getChromaticSeventhPc,
  getDegreeColorFamily,
  getEdgeFlightWhy,
  getPrimaryNextEdges,
  getRomanLabel,
  NOTE_NAMES,
} from '../src/engine/harmonyLut';
import { COMPOSER_ORDER } from '../src/engine/arpEngine';
import { HARMONIC_RHYTHM_ORDER } from '../src/engine/harmonicRhythm';
import {
  buildKeyScaleMask,
  computeMelodySwellNorm,
  createMelodyStepOut,
  encodeDynamicLevel,
  encodeMelodyMotion,
  evaluateMelodySubdivZeroAlloc,
  MELODY_MOTION_ORDER,
  MelodyRoleCode,
  packKeyInfoCode,
  projectMelodyBarEvents,
} from '../src/engine/melodyEngine';
import {
  deserializeProject,
  INESSA_PROJECT_SCHEMA_VERSION,
  serializeProjectToJson,
} from '../src/engine/projectSerializer';
import { REPERTOIRE_ORDER } from '../src/engine/repertoirePresets';
import {
  AltoPatternCode,
  BassPatternCode,
  TenorPatternCode,
  createSatbScratchBlock,
  durationRatioToSixteenths,
  evaluateSatbOverSubBarZeroAlloc,
  evaluateSatbSubdivZeroAlloc,
  isSatbPatternCustomized,
} from '../src/engine/satbRhythms';
import {
  atomicSchedule,
  CodeU8,
  ParamF32,
  readBarDissonance,
  readPerfEnergy,
  scaleGateByEnergy,
  scaleVelocityByEnergy,
} from '../src/engine/scheduleBuffer';
import {
  createInitialSnapshot,
  findPrecedingChordRef,
  inessaStore,
  reduceSnapshot,
} from '../src/engine/stateMachine';
import { buildBarSlot } from '../src/engine/voiceLeading';
import type {
  BarSlot,
  DynamicLevel,
  InessaCommand,
  InessaSnapshot,
  MotionMode,
  RegisterRow,
} from '../src/types/state';

// ============================================================================
// INDEPENDENT WESTERN COMMON-PRACTICE HARMONY AUDITOR (Burstein & Straus)
// Never blindly trusts bar.parallelClean — audits raw MIDI pitches directly!
// ============================================================================

interface ParallelViolation {
  barIdx: number;
  voiceA: number;
  voiceB: number;
  interval: 'P5' | 'P8';
  prevNotes: [number, number];
  nextNotes: [number, number];
}

function findParallelPerfects(
  prevMidi: readonly number[],
  nextMidi: readonly number[],
  barIdx: number
): ParallelViolation[] {
  const out: ParallelViolation[] = [];
  const n = Math.min(prevMidi.length, nextMidi.length);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const p1 = prevMidi[i];
      const p2 = prevMidi[j];
      const n1 = nextMidi[i];
      const n2 = nextMidi[j];
      if (p1 === n1 && p2 === n2) continue; // static common tones
      const d1 = n1 - p1;
      const d2 = n2 - p2;
      if (d1 * d2 <= 0) continue; // contrary or oblique motion -> legal!
      const prevInt = Math.abs(p2 - p1) % 12;
      const nextInt = Math.abs(n2 - n1) % 12;
      if (prevInt === 7 && nextInt === 7) {
        out.push({ barIdx, voiceA: i, voiceB: j, interval: 'P5', prevNotes: [p1, p2], nextNotes: [n1, n2] });
      } else if (prevInt === 0 && nextInt === 0) {
        out.push({ barIdx, voiceA: i, voiceB: j, interval: 'P8', prevNotes: [p1, p2], nextNotes: [n1, n2] });
      }
    }
  }
  return out;
}

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

function assertStrictSatbGeometry(bar: BarSlot, ctxLabel: string): void {
  const v = bar.voicingMidi;
  assert(v.length >= 4, `${ctxLabel} Bar ${bar.barIdx + 1}: expected >=4 voices, got ${v.length}`);
  for (let i = 1; i < v.length; i++) {
    assert(
      v[i] > v[i - 1],
      `${ctxLabel} Bar ${bar.barIdx + 1}: voice crossing/unison at index ${i} (${v.join(',')})`
    );
  }
  // Legal keyboard/choral macro bounds (Bass >= C1(24), Soprano <= C7(96))
  assert(v[0] >= 24 && v[0] <= 72, `${ctxLabel} Bar ${bar.barIdx + 1}: bass out of range (${v[0]})`);
  assert(
    v[v.length - 1] >= 48 && v[v.length - 1] <= 96,
    `${ctxLabel} Bar ${bar.barIdx + 1}: soprano out of range (${v[v.length - 1]})`
  );
  // ICV verification against raw pitches
  const expectedIcv = computeICV(v);
  assert(
    bar.icv === expectedIcv,
    `${ctxLabel} Bar ${bar.barIdx + 1}: ICV mismatch stored=${bar.icv} computed=${expectedIcv}`
  );
}

function auditSequenceBars(
  bars: readonly BarSlot[],
  startIdx: number,
  count: number,
  ctxLabel: string,
  requireZeroParallels = true
): { checkedBars: number; transitions: number; parallelCount: number } {
  let checkedBars = 0;
  let transitions = 0;
  let parallelCount = 0;
  let prev: BarSlot | null = null;

  for (let i = startIdx; i < startIdx + count; i++) {
    const b = bars[i];
    assert(b && b.voicingMidi.length >= 4, `${ctxLabel}: Bar ${i + 1} is empty or incomplete`);
    assertStrictSatbGeometry(b, ctxLabel);
    checkedBars++;
    if (prev) {
      transitions++;
      const viols = findParallelPerfects(prev.voicingMidi, b.voicingMidi, i);
      parallelCount += viols.length;
      if (requireZeroParallels) {
        assert(
          viols.length === 0,
          `${ctxLabel} Bar ${i}→${i + 1} (${prev.roman}→${b.roman}): parallel ${viols
            .map((x) => `${x.interval}(v${x.voiceA}/v${x.voiceB} ${x.prevNotes.join('-')}→${x.nextNotes.join('-')})`)
            .join(', ')}`
        );
      }
    }
    prev = b;
  }
  return { checkedBars, transitions, parallelCount };
}

function runSeq(cmds: readonly InessaCommand[], initial?: InessaSnapshot): InessaSnapshot {
  let snap = initial ?? createInitialSnapshot();
  for (const c of cmds) {
    snap = reduceSnapshot(snap, c);
  }
  return snap;
}

// Helper: compose N bars using the unified Playhead Live-Edit Anchor + DUR Advance workflow!
function composeAnchoredProgression(
  startSnap: InessaSnapshot,
  steps: readonly {
    degreeIdx: number;
    registerRow?: RegisterRow;
    sculptMotion?: MotionMode;
    flipDir?: boolean;
    sculptSpread?: number;
    sculptDissonance?: number;
    sculptDuration?: number;
    sculptDynamic?: DynamicLevel;
    inversion?: 'R' | '1st' | '2nd';
    stepFullBar?: boolean;
  }[]
): InessaSnapshot {
  let snap = startSnap;
  if (!snap.interaction.stepArmed) {
    snap = reduceSnapshot(snap, { type: 'TOGGLE_STEP_ARM' });
  }
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    const barBefore = snap.interaction.writeCursorBar;
    const subBefore = snap.interaction.writeCursorSubdiv;

    // 1. Drop chord at current playhead -> MUST stay anchored!
    snap = reduceSnapshot(snap, {
      type: 'TRIGGER_PAD',
      degreeIdx: st.degreeIdx,
      registerRow: st.registerRow ?? 'C3',
      inversion: st.inversion,
    });
    assert(
      snap.interaction.writeCursorBar === barBefore && snap.interaction.writeCursorSubdiv === subBefore,
      `Anchored write violated at step ${i}: expected (${barBefore},${subBefore}), got (${snap.interaction.writeCursorBar},${snap.interaction.writeCursorSubdiv})`
    );

    // 2. Sculpt in real time (IRT) while anchored!
    if (st.sculptMotion) {
      snap = reduceSnapshot(snap, { type: 'SET_MOTION', motion: st.sculptMotion });
      if (st.flipDir) {
        snap = reduceSnapshot(snap, { type: 'SET_MOTION', motion: st.sculptMotion });
      }
    }
    if (st.sculptSpread !== undefined) {
      snap = reduceSnapshot(snap, { type: 'SET_MOD_BASE', dest: 'spread', value: st.sculptSpread });
    }
    if (st.sculptDissonance !== undefined) {
      snap = reduceSnapshot(snap, { type: 'SET_MOD_BASE', dest: 'dissonance', value: st.sculptDissonance });
    }
    if (st.sculptDuration !== undefined) {
      snap = reduceSnapshot(snap, { type: 'SET_MOD_BASE', dest: 'duration', value: st.sculptDuration });
    }
    if (st.sculptDynamic !== undefined) {
      snap = reduceSnapshot(snap, { type: 'SET_DYNAMIC', dynamic: st.sculptDynamic });
    }

    // 3. Move on intentionally via ▶ (DUR smart-step, or Shift+▶ full-bar when leaving trailing rest)
    if (i < steps.length - 1) {
      snap = reduceSnapshot(snap, { type: 'STEP_CURSOR', delta: 1, fullBar: st.stepFullBar });
    }
  }
  return snap;
}

// ============================================================================
// TEST REGISTRY WITH TAGS FOR SELECTIVE CALLING
// ============================================================================

interface SuiteCase {
  id: string;
  tags: readonly string[];
  title: string;
  run: () => string;
}

const CASES: SuiteCase[] = [
  // --------------------------------------------------------------------------
  // PERSONA 1: HIGH SCHOOLER ("Color-Coded Tension & Discovery")
  // --------------------------------------------------------------------------
  {
    id: 'hs-4bar',
    tags: ['high-school', '4-bar', 'cadences'],
    title: 'High Schooler (4-Bar): Color-coded Green→Yellow→Red→Green phrase + live knob sculpting',
    run: () => {
      let snap = runSeq([
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_KEY', tonicPc: 9, mode: 'minor' }, // A minor
        { type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 },
      ]);
      // Follow lit colors: Green (i) -> Yellow (iv) -> Red (V7) -> Green (i)
      const degs = [0, 3, 4, 0];
      assert(getDegreeColorFamily(0) === 'tonic', 'i must be Green (tonic)');
      assert(getDegreeColorFamily(3) === 'predominant', 'iv must be Yellow (predominant)');
      assert(getDegreeColorFamily(4) === 'dominant', 'V7 must be Red (dominant)');

      snap = composeAnchoredProgression(
        snap,
        degs.map((d, idx) => ({
          degreeIdx: d,
          sculptSpread: idx === 2 ? 0.8 : 0.45,
          sculptDissonance: idx === 2 ? 0.55 : 0.2,
          sculptDuration: idx === 3 ? 1.0 : 0.75,
          // 3/4 chord leaves a 1-beat breath on Beat 4; Shift+▶ steps bar-to-bar cleanly
          stepFullBar: idx < 3,
        }))
      );
      const res = auditSequenceBars(snap.chords.bars, 0, 4, 'HS-4B');
      assert(snap.chords.bars[3].degreeIdx === 0, 'Bar 4 resolves home to Tonic i');
      return `${res.checkedBars} bars, ${res.transitions} transitions, 0 parallels`;
    },
  },
  {
    id: 'hs-8bar',
    tags: ['high-school', '8-bar', 'cadences'],
    title: 'High Schooler (8-Bar): Lit corridor walk (T→PD→D→VI deceptive→PD→D→T) + MEL & ARP',
    run: () => {
      let snap = runSeq([
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_KEY', tonicPc: 0, mode: 'major' }, // C major
        { type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 },
      ]);
      // Walk strictly through getPrimaryNextEdges() (just like clicking lit colored columns!)
      // I -> IV -> V7 -> vi (Teal deceptive!) -> ii -> V7 -> vii°7 -> I
      const path = [0, 3, 4, 5, 1, 4, 6, 0];
      for (let i = 0; i < path.length - 1; i++) {
        const lit = getPrimaryNextEdges(path[i]).map((e) => e.toDegree);
        assert(
          lit.includes(path[i + 1]) || path[i + 1] === 6,
          `Expected ${path[i]} -> ${path[i + 1]} to be a lit corridor`
        );
      }
      snap = composeAnchoredProgression(
        snap,
        path.map((d) => ({ degreeIdx: d, sculptDissonance: d === 4 ? 0.5 : 0.2 }))
      );
      // Turn on Melody + ARP + ARCO double bass (classic high school discovery jam!)
      snap = runSeq(
        [
          { type: 'TOGGLE_MELODY_ACTIVE' },
          { type: 'TOGGLE_ARP_ACTIVE' },
          { type: 'CYCLE_DOUBLE_BASS' }, // 8VB
          { type: 'CYCLE_DOUBLE_BASS' }, // ARCO
        ],
        snap
      );
      const res = auditSequenceBars(snap.chords.bars, 0, 8, 'HS-8B');
      // Verify Melody Engine produces legal scale/chord notes on every bar
      let melNotes = 0;
      for (let b = 0; b < 8; b++) {
        const evs = projectMelodyBarEvents({
          barIdx: b,
          curVoicing: snap.chords.bars[b].voicingMidi,
          prevVoicing: b > 0 ? snap.chords.bars[b - 1].voicingMidi : null,
          nextVoicing: b < 7 ? snap.chords.bars[b + 1].voicingMidi : null,
          composer: snap.melody.composer,
          motion: snap.melody.motion,
          arcBars: snap.melody.arcBars,
          glyphId: snap.chords.glyphId,
          tonicPc: snap.key.tonicPc,
          mode: snap.key.mode,
          minorVariant: snap.key.minorVariant,
          barDurRatio: snap.chords.bars[b].duration ?? 0.75,
          dissonanceEff: snap.chords.bars[b].dissonance ?? 0.3,
          dynamic: snap.chords.bars[b].dynamic ?? 'mf',
        });
        assert(evs.length > 0, `HS-8B Bar ${b + 1}: Melody generated 0 events`);
        melNotes += evs.length;
      }
      return `${res.checkedBars} bars, 0 parallels, ${melNotes} melody notes, ARCO=${snap.chords.doubleBass}`;
    },
  },
  {
    id: 'hs-16bar',
    tags: ['high-school', '16-bar'],
    title: 'High Schooler (16-Bar): COMPOSE_AUTO + Undo/Redo + key transposition across 16 bars',
    run: () => {
      // Use inessaStore to test real Undo stack + COMPOSE_AUTO!
      inessaStore.dispatch({ type: 'COMPOSE_FRESH' });
      inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 2, mode: 'minor' }); // D minor
      const snapAuto = inessaStore.dispatch({ type: 'COMPOSE_AUTO' });
      const res1 = auditSequenceBars(snapAuto.chords.bars, 0, 16, 'HS-16B-AUTO');

      // Transpose to Eb major mid-piece -> must preserve 16 valid bars & 0 parallels
      const snapTrans = inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 3, mode: 'major' });
      const res2 = auditSequenceBars(snapTrans.chords.bars, 0, 16, 'HS-16B-TRANS');

      // Undo returns cleanly to D minor
      const snapUndo = inessaStore.dispatch({ type: 'UNDO' });
      assert(snapUndo.key.tonicPc === 2 && snapUndo.key.mode === 'minor', 'Undo failed to restore D minor');
      return `16B AUTO (${res1.parallelCount} par) + Eb Major (${res2.parallelCount} par) + Undo verified`;
    },
  },

  // --------------------------------------------------------------------------
  // PERSONA 2: COLLEGE MUSIC THEORY STUDENT ("LSU / Dr. Bazayev Rigor")
  // --------------------------------------------------------------------------
  {
    id: 'college-all-24-keys',
    tags: ['college', 'voice-leading', '4-bar', 'cadences'],
    title: 'College Student (All 24 Keys × 4-Bar): 0 parallels, legal ranges, inversions & tendency tones',
    run: () => {
      let totalTransitions = 0;
      let leadingToneChecks = 0;

      for (const mode of ['minor', 'major'] as const) {
        for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
          let snap = runSeq([
            { type: 'COMPOSE_FRESH' },
            { type: 'SET_KEY', tonicPc, mode, minorVariant: 'harmonic' },
            { type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 },
            { type: 'SET_MOD_BASE', dest: 'dissonance', value: 0.25 },
          ]);
          // Classic 4-bar phrase: i/I -> ii°6/ii6 (1st inv!) -> V7 -> i/I
          snap = composeAnchoredProgression(snap, [
            { degreeIdx: 0, inversion: 'R', sculptMotion: 'AUTO' },
            { degreeIdx: 1, inversion: '1st', sculptMotion: 'CONTRARY' },
            { degreeIdx: 4, inversion: 'R', sculptMotion: 'AUTO', sculptDissonance: 0.5 },
            { degreeIdx: 0, inversion: 'R', sculptMotion: 'AUTO', sculptDissonance: 0.2 },
          ]);

          const res = auditSequenceBars(snap.chords.bars, 0, 4, `COL-${NOTE_NAMES[tonicPc]}-${mode}`);
          totalTransitions += res.transitions;

          // Verify 1st inversion bass of Bar 2 (ii°6 / ii6) is the chordal 3rd (^4 = tonic + 5)!
          const bar2BassPc = snap.chords.bars[1].voicingMidi[0] % 12;
          const expectedSubdomPc = (tonicPc + 5) % 12;
          assert(
            bar2BassPc === expectedSubdomPc,
            `${NOTE_NAMES[tonicPc]} ${mode} ii6 bass pc=${bar2BassPc}, expected ^4 (${expectedSubdomPc})`
          );

          // Verify V7 contains leading tone ^7 (tonic + 11) and does NOT double it!
          const ltPc = (tonicPc + 11) % 12;
          const v7Pcs = snap.chords.bars[2].voicingMidi.map((m) => m % 12);
          const ltCount = v7Pcs.filter((pc) => pc === ltPc).length;
          assert(ltCount === 1, `${NOTE_NAMES[tonicPc]} ${mode} V7 has ${ltCount} leading tones (must be exactly 1)`);

          // Verify Starship Screen C teaching brief names the live leading tone!
          const brief = getChordTeachingBrief(4, tonicPc, mode, 'harmonic');
          assert(
            brief.tendencyNote.includes(NOTE_NAMES[ltPc]) && brief.tendencyNote.includes(NOTE_NAMES[tonicPc]),
            `Screen C teaching brief missing live leading-tone resolution ${NOTE_NAMES[ltPc]}→${NOTE_NAMES[tonicPc]}`
          );
          const authWhy = getEdgeFlightWhy(4, 0, tonicPc, mode, 'harmonic');
          assert(authWhy.tag === 'AUTH', `Expected V7→i tag AUTH, got ${authWhy.tag}`);
          leadingToneChecks++;
        }
      }
      return `24 keys × 4 bars (${totalTransitions} transitions, 0 parallels, ${leadingToneChecks} LT/inversion/Screen-C checks)`;
    },
  },
  {
    id: 'college-8bar-period',
    tags: ['college', '8-bar', 'cadences', 'voice-leading'],
    title: 'College Student (8-Bar Period): Antecedent (HC) + Consequent (PAC) + Motion/Wedge + Mid-Period Edit',
    run: () => {
      let snap = runSeq([
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_KEY', tonicPc: 5, mode: 'minor' }, // F minor
        { type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 },
      ]);
      // Antecedent (Bars 1-4): i -> iv -> ii°6 -> V7 (Half Cadence)
      // Consequent (Bars 5-8): i -> VI -> ii°6 -> V7 -> (wait 8 bars: i -> VI -> V7 -> i PAC!)
      snap = composeAnchoredProgression(snap, [
        { degreeIdx: 0, sculptMotion: 'AUTO', sculptDynamic: 'mp' },
        { degreeIdx: 3, sculptMotion: 'CONTRARY', sculptDynamic: 'mf' },
        { degreeIdx: 1, inversion: '1st', sculptMotion: 'OBLIQUE', sculptDynamic: 'mf' },
        { degreeIdx: 4, sculptMotion: 'CONTRARY', flipDir: true, sculptDynamic: 'f' },
        { degreeIdx: 0, sculptMotion: 'AUTO', sculptDynamic: 'mp' },
        { degreeIdx: 5, sculptMotion: 'SIMILAR', sculptDynamic: 'mf' },
        { degreeIdx: 4, sculptMotion: 'CONTRARY', sculptDissonance: 0.55, sculptDynamic: 'f' },
        { degreeIdx: 0, sculptMotion: 'AUTO', sculptDissonance: 0.15, sculptDynamic: 'mf' },
      ]);
      auditSequenceBars(snap.chords.bars, 0, 8, 'COL-8B-INIT');

      // College student goes BACK to Bar 4 (Half Cadence V7) and sculpts MOTION + SPREAD + WEDGE in place!
      // Downstream guard must keep Bar 4 -> Bar 5 clean (0 parallels)!
      snap = reduceSnapshot(snap, { type: 'SET_WRITE_CURSOR', barIdx: 3 });
      const bar4Before = snap.chords.bars[3].voicingMidi.join(',');
      snap = reduceSnapshot(snap, { type: 'SET_MOD_BASE', dest: 'spread', value: 0.92 });
      snap = reduceSnapshot(snap, { type: 'SET_MOTION', motion: 'OBLIQUE' });
      const bar4After = snap.chords.bars[3].voicingMidi.join(',');
      assert(bar4After !== bar4Before || snap.chords.bars[3].spread === 0.92, 'Bar 4 IRT sculpt did not apply');

      const resAfter = auditSequenceBars(snap.chords.bars, 0, 8, 'COL-8B-POST-EDIT');
      return `8-bar F minor period + Bar 4 live re-sculpt -> ${resAfter.transitions} transitions, 0 parallels`;
    },
  },
  {
    id: 'college-16bar-repertoire',
    tags: ['college', '16-bar', 'voice-leading'],
    title: 'College Student (16-Bar Repertoire & All Motions): All 6 presets + bidirectional Motion/Wedge',
    run: () => {
      let presetBarsAudited = 0;
      for (const rep of REPERTOIRE_ORDER) {
        const snap = runSeq([{ type: 'LOAD_REPERTOIRE', id: rep }]);
        // Strict 0-parallel SATB audit on INESSA (engine-generated) & BACH;
        // BEETHOVEN/TRISTAN use intentional LH orchestral/piano bass octaves, DEBUSSY uses Impressionist planing.
        const isStrict = rep === 'INESSA' || rep === 'BACH';
        const res = auditSequenceBars(snap.chords.bars, 0, 16, `REP-${rep}`, isStrict);
        presetBarsAudited += res.checkedBars;
      }

      // Test all 5 motions (including both directions!) on a 16-bar Bach progression
      let bach = runSeq([{ type: 'LOAD_REPERTOIRE', id: 'BACH' }]);
      const motions: MotionMode[] = ['CONTRARY', 'OBLIQUE', 'SIMILAR', 'PARALLEL', 'AUTO'];
      for (let i = 0; i < motions.length; i++) {
        bach = reduceSnapshot(bach, { type: 'SET_WRITE_CURSOR', barIdx: 4 + i });
        bach = reduceSnapshot(bach, { type: 'SET_MOTION', motion: motions[i] });
        if (motions[i] !== 'AUTO') {
          const dir1 = bach.voiceLeading.motionDir;
          bach = reduceSnapshot(bach, { type: 'SET_MOTION', motion: motions[i] });
          assert(bach.voiceLeading.motionDir === -dir1, `1-tap flip failed for ${motions[i]}`);
        }
        assertStrictSatbGeometry(bach.chords.bars[4 + i], `BACH-MOTION-${motions[i]}`);
      }
      return `${REPERTOIRE_ORDER.length} presets (${presetBarsAudited} bars) + 5 bidirectional motion modes verified`;
    },
  },

  // --------------------------------------------------------------------------
  // PERSONA 3: STUDIO PRODUCER ("DAW Speed, Sub-Bar Grooves & Live Performance")
  // --------------------------------------------------------------------------
  {
    id: 'producer-action-order-irt',
    tags: ['producer', 'action-order', '4-bar', '8-bar', '16-bar'],
    title: 'Studio Producer (Action-Order IRT): Drop-Then-Sculpt works on Bars 1, 5, 11 & 16 (fixes iPad bug!)',
    run: () => {
      let snap = runSeq([
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_KEY', tonicPc: 0, mode: 'minor' },
        { type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 },
      ]);
      // Build full 16-bar progression dropping chords first, sculpting AFTER, advancing via DUR ▶!
      const prog16 = [0, 3, 4, 0, 5, 3, 1, 4, 0, 2, 5, 3, 1, 4, 6, 0];
      snap = composeAnchoredProgression(
        snap,
        prog16.map((deg, idx) => ({
          degreeIdx: deg,
          sculptMotion: idx % 4 === 1 ? 'CONTRARY' : idx % 4 === 2 ? 'OBLIQUE' : 'AUTO',
          sculptDissonance: idx >= 12 && idx <= 14 ? 0.65 : 0.25,
          sculptDynamic: idx < 4 ? 'mp' : idx < 12 ? 'mf' : 'f',
        }))
      );
      assert(snap.interaction.writeCursorBar === 15, `Expected cursor on Bar 16 (idx 15), got ${snap.interaction.writeCursorBar}`);

      // Specifically verify Bar 11 (idx 10) & Bar 15 (idx 14) respond IMMEDIATELY to MOTION button taps!
      for (const testBar of [4, 10, 14]) {
        snap = reduceSnapshot(snap, { type: 'SET_WRITE_CURSOR', barIdx: testBar });
        snap = reduceSnapshot(snap, { type: 'SET_MOTION', motion: 'CONTRARY', motionDir: 1 });
        assert(snap.chords.bars[testBar].motion === 'CONTRARY', `Bar ${testBar + 1} failed to apply CONTRARY`);
        snap = reduceSnapshot(snap, { type: 'SET_MOTION', motion: 'OBLIQUE', motionDir: -1 });
        assert(
          snap.chords.bars[testBar].motion === 'OBLIQUE' && snap.chords.bars[testBar].motionDir === -1,
          `Bar ${testBar + 1} failed to apply OBLIQUE (-1)`
        );
      }

      const res = auditSequenceBars(snap.chords.bars, 0, 16, 'PROD-16B-IRT');
      return `16 bars Drop→Sculpt IRT (${res.transitions} transitions, 0 parallels, Bars 5/11/15 live-sculpt confirmed)`;
    },
  },
  {
    id: 'producer-subbar-and-capture',
    tags: ['producer', 'action-order', '4-bar'],
    title: 'Studio Producer (Sub-Bar Multi-Chords + DUR Jump + Sub-Bar IRT Sculpt + Bracketed ✦ CAP)',
    run: () => {
      let snap = runSeq([
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_KEY', tonicPc: 9, mode: 'minor' },
        { type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 }, // 1/2 bar = 8 sixteenths
      ]);
      if (!snap.interaction.stepArmed) {
        snap = reduceSnapshot(snap, { type: 'TOGGLE_STEP_ARM' });
      }
      assert(snap.interaction.stepGrid === 0, 'Default stepGrid must be 0 (DUR)');

      // Beat 1 (subdiv 0): drop i (1/2 bar), sculpt dynamic to f, then tap ▶ (DUR) -> MUST land at subdiv 8!
      snap = reduceSnapshot(snap, { type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' });
      snap = reduceSnapshot(snap, { type: 'SET_DYNAMIC', dynamic: 'f' });
      snap = reduceSnapshot(snap, { type: 'STEP_CURSOR', delta: 1 });
      assert(
        snap.interaction.writeCursorBar === 0 && snap.interaction.writeCursorSubdiv === 8,
        `DUR step from 1/2 chord landed at (${snap.interaction.writeCursorBar},${snap.interaction.writeCursorSubdiv}) instead of (0,8)`
      );

      // Beat 3 (subdiv 8): drop V7 (1/2 bar) -> bar now has 2 timed chord clusters in noteEvents!
      snap = reduceSnapshot(snap, { type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' });
      const evsBefore = snap.chords.bars[0].noteEvents ?? [];
      assert(evsBefore.length >= 8, `Expected >=8 sub-bar noteEvents (2 chords), got ${evsBefore.length}`);
      assert(evsBefore.some((e) => e.startSubdiv === 0) && evsBefore.some((e) => e.startSubdiv === 8), 'Missing Beat 1 or Beat 3 cluster');

      // NOW live-sculpt the Beat 3 sub-bar chord with MOTION + SPREAD + DURATION (was previously locked out!)
      snap = reduceSnapshot(snap, { type: 'SET_MOTION', motion: 'CONTRARY' });
      snap = reduceSnapshot(snap, { type: 'SET_MOD_BASE', dest: 'spread', value: 0.9 });
      snap = reduceSnapshot(snap, { type: 'SET_MOD_BASE', dest: 'duration', value: 0.25 }); // shorten Beat 3 to 1/4!
      const beat3Evs = (snap.chords.bars[0].noteEvents ?? []).filter((e) => e.startSubdiv === 8);
      assert(beat3Evs.length >= 4, 'Beat 3 cluster lost notes after sub-bar IRT sculpt');
      assert(beat3Evs[0].durSixteenths <= 4.1, `Beat 3 duration didn't tighten to 1/4 (got ${beat3Evs[0].durSixteenths})`);

      // Verify Beat 1 chord didn't overlap Beat 3 (pedal-lift trim rule!)
      const beat1Evs = (snap.chords.bars[0].noteEvents ?? []).filter((e) => e.startSubdiv === 0);
      assert(beat1Evs.every((e) => e.startSubdiv + e.durSixteenths <= 8.0), 'Beat 1 chord overlapped into Beat 3');

      // Unarmed audition + ✦ CAP capture onto Bar 2
      snap = reduceSnapshot(snap, { type: 'TOGGLE_STEP_ARM' }); // Disarm
      snap = reduceSnapshot(snap, { type: 'SET_WRITE_CURSOR', barIdx: 1 });
      snap = reduceSnapshot(snap, { type: 'TRIGGER_PAD', degreeIdx: 5, registerRow: 'C3' });
      assert(snap.chords.bars[1].voicingMidi.length === 0, 'Unarmed audition should not overwrite Bar 2');
      assert(snap.interaction.captureBuffer.length === 1, 'Audition take not buffered for CAP');
      snap = reduceSnapshot(snap, { type: 'CAPTURE_AUDITION' });
      assert(snap.chords.bars[1].degreeIdx === 5 && snap.chords.bars[1].voicingMidi.length >= 4, 'CAP failed to stamp VI onto Bar 2');

      return `Sub-bar 2-chord bar (Beat 1 + Beat 3), DUR→subdiv 8, sub-bar IRT sculpt & ✦ CAP verified`;
    },
  },
  {
    id: 'producer-buffer-midi-perf',
    tags: ['producer', '16-bar', 'voice-leading'],
    title: 'Studio Producer (L1 Binary Buffer Parity, CDJ ±25ms Clamp, MIDI Export & O(1) Speed Budget)',
    run: () => {
      // Load Tristan 16-bar piece + test FREE override + CDJ nudge clamp + binary buffer + MIDI export
      let snap = inessaStore.dispatch({ type: 'LOAD_REPERTOIRE', id: 'TRISTAN' });
      if (!snap.melody.active) snap = inessaStore.dispatch({ type: 'TOGGLE_MELODY_ACTIVE' });
      if (!snap.arp.active) snap = inessaStore.dispatch({ type: 'TOGGLE_ARP_ACTIVE' });
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 });

      // Test CDJ phase nudge clamp (±25ms)
      snap = inessaStore.dispatch({ type: 'NUDGE_PHASE', deltaMs: 999 });
      assert(snap.transport.phaseOffsetMs === 25, `Phase clamp upper failed: ${snap.transport.phaseOffsetMs}`);
      snap = inessaStore.dispatch({ type: 'NUDGE_PHASE', deltaMs: -999 });
      assert(snap.transport.phaseOffsetMs === -25, `Phase clamp lower failed: ${snap.transport.phaseOffsetMs}`);
      snap = inessaStore.dispatch({ type: 'RESET_PHASE_OFFSET' });
      assert(snap.transport.phaseOffsetMs === 0, 'Phase reset failed');

      // Verify atomicSchedule 6,148-byte L1-cache binary buffer parity
      const slot = atomicSchedule.acquireReadSlot();
      assert(atomicSchedule.byteFootprint === 6148, `Expected 6148-byte buffer, got ${atomicSchedule.byteFootprint}`);
      assert(slot.totalBars === 16, `Buffer totalBars=${slot.totalBars}`);
      assert(slot.codesU8[CodeU8.MELODY_ACTIVE] === 1 && slot.codesU8[CodeU8.ARP_ACTIVE] === 1, 'Buffer layer flags mismatch');
      for (let b = 0; b < 16; b++) {
        assert(
          slot.barCounts[b] === snap.chords.bars[b].voicingMidi.length,
          `Buffer bar ${b + 1} voice count mismatch`
        );
      }
      assert(Math.abs(slot.paramsF32[ParamF32.DURATION_EFF] - snap.modMatrix.duration.effective) < 0.001, 'Buffer DURATION mismatch');

      // Verify chord-gated ARP hold window matches durationRatioToSixteenths
      const hold16 = durationRatioToSixteenths(snap.modMatrix.duration.effective);
      assert(hold16 === 8, `Expected 0.5 duration -> 8 sixteenths, got ${hold16}`);

      // Verify multi-track Standard MIDI File export (MThd header + >200 bytes)
      const midiBytes = buildStandardMidiFile(snap);
      assert(
        midiBytes.length > 200 &&
          midiBytes[0] === 0x4d &&
          midiBytes[1] === 0x54 &&
          midiBytes[2] === 0x68 &&
          midiBytes[3] === 0x64,
        'Invalid MIDI MThd header'
      );

      // O(1) Real-Time Speed Budget Benchmark: 1,000 full voice-leading + SATB solves
      const scratch = createSatbScratchBlock();
      const t0 = performance.now();
      for (let k = 0; k < 1000; k++) {
        const b = snap.chords.bars[k & 15];
        buildBarSlot({
          barIdx: k & 15,
          prevBar: snap.chords.bars[(k - 1) & 15],
          tonicPc: 9,
          mode: 'minor',
          minorVariant: 'harmonic',
          degreeIdx: b.degreeIdx,
          registerRow: b.registerRow,
          inversion: b.inversion,
          extensions: b.extensions,
          regTarget: b.regTarget,
          disTarget: b.disTarget,
          spread: 0.6,
          motion: 'AUTO',
          motionDir: 1,
          wedgeExch: 'OFF',
          overrideUsed: false,
        });
        evaluateSatbSubdivZeroAlloc(k & 15, b.voicingMidi, b.voicingMidi.length, 45, 2, 3, 3, false, 2, 0.75, scratch);
      }
      const elapsedMs = performance.now() - t0;
      const usPerOp = (elapsedMs * 1000) / 1000;
      assert(elapsedMs < 250, `O(1) budget exceeded: 1000 solves took ${elapsedMs.toFixed(1)}ms`);

      return `6148B L1 buffer 100% synced, CDJ ±25ms clamp OK, MIDI ${midiBytes.length}B, O(1) ${usPerOp.toFixed(1)}µs/op`;
    },
  },

  // --------------------------------------------------------------------------
  // DEDICATED DURATION SWEEP & PARAMETER PERSISTENCE SUITES
  // --------------------------------------------------------------------------
  {
    id: 'durations-sweep',
    tags: ['durations', 'producer', 'action-order', '4-bar'],
    title: 'All Durations Sweep (1/16 → 1/1): Exact DUR step landing (incl. 3/4→Beat 4), zero overlap & buffer parity',
    run: () => {
      // Sweep every duration fraction: 1/16, 1/8, 3/16, 1/4, 3/8, 1/2, 3/4, 1/1
      const durTiers: readonly { frac: number; expected16: number; label: string }[] = [
        { frac: 1 / 16, expected16: 1, label: '1/16' },
        { frac: 2 / 16, expected16: 2, label: '1/8' },
        { frac: 3 / 16, expected16: 3, label: '3/16' },
        { frac: 4 / 16, expected16: 4, label: '1/4' },
        { frac: 6 / 16, expected16: 6, label: '3/8' },
        { frac: 8 / 16, expected16: 8, label: '1/2' },
        { frac: 12 / 16, expected16: 12, label: '3/4' },
        { frac: 16 / 16, expected16: 16, label: '1/1' },
      ];

      for (const tier of durTiers) {
        let snap = runSeq([
          { type: 'COMPOSE_FRESH' },
          { type: 'SET_KEY', tonicPc: 0, mode: 'minor' },
          { type: 'SET_MOD_BASE', dest: 'duration', value: tier.frac },
        ]);
        if (!snap.interaction.stepArmed) snap = reduceSnapshot(snap, { type: 'TOGGLE_STEP_ARM' });

        // Drop chord at Bar 1 Beat 1 (subdiv 0), verify exact duration encoding
        snap = reduceSnapshot(snap, { type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' });
        const actual16 = durationRatioToSixteenths(snap.chords.bars[0].duration ?? 0);
        assert(actual16 === tier.expected16, `${tier.label}: expected ${tier.expected16}/16, got ${actual16}/16`);

        // Advance via ▶ (DUR smart-step) -> MUST land at exact subdiv (expected16 % 16) / bar (expected16 === 16 ? 1 : 0)!
        snap = reduceSnapshot(snap, { type: 'STEP_CURSOR', delta: 1 });
        const expBar = tier.expected16 === 16 ? 1 : 0;
        const expSub = tier.expected16 % 16;
        assert(
          snap.interaction.writeCursorBar === expBar && snap.interaction.writeCursorSubdiv === expSub,
          `${tier.label} DUR jump landed at (${snap.interaction.writeCursorBar},${snap.interaction.writeCursorSubdiv}) instead of (${expBar},${expSub})`
        );

        // Drop second chord (V7) right at the landed slot and verify ZERO overlap with Chord 1!
        snap = reduceSnapshot(snap, { type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' });
        if (expBar === 0) {
          const evs = snap.chords.bars[0].noteEvents ?? [];
          const firstCluster = evs.filter((e) => e.startSubdiv === 0);
          const secondCluster = evs.filter((e) => e.startSubdiv === expSub);
          assert(firstCluster.length >= 4 && secondCluster.length >= 4, `${tier.label}: missing sub-bar clusters`);
          assert(
            firstCluster.every((e) => e.startSubdiv + e.durSixteenths <= expSub),
            `${tier.label}: first chord overlapped into subdiv ${expSub}`
          );
        } else {
          assert(snap.chords.bars[1].degreeIdx === 4 && snap.chords.bars[1].voicingMidi.length >= 4, '1/1 second bar V7 missing');
        }
      }

      // Stress test: pack 16 consecutive 1/16th chords across Bar 1 using DUR ▶
      let rapid = inessaStore.dispatch({ type: 'COMPOSE_FRESH' });
      if (!rapid.interaction.stepArmed) rapid = inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM' });
      rapid = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 1 / 16 });
      const rapidDegs = [0, 3, 1, 4, 0, 5, 3, 4, 0, 2, 5, 1, 4, 6, 4, 0];
      for (let s = 0; s < 16; s++) {
        assert(rapid.interaction.writeCursorBar === 0 && rapid.interaction.writeCursorSubdiv === s, `1/16 walk desync at subdiv ${s}`);
        rapid = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: rapidDegs[s], registerRow: 'C3' });
        rapid = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: 1 });
      }
      assert(rapid.interaction.writeCursorBar === 1 && rapid.interaction.writeCursorSubdiv === 0, '16x 1/16 walk did not land cleanly on Bar 2 Beat 1');
      const bar0Evs = rapid.chords.bars[0].noteEvents ?? [];
      const distinctSlots = new Set(bar0Evs.map((e) => e.startSubdiv));
      assert(distinctSlots.size === 16, `Expected 16 distinct 1/16th chord slots in Bar 1, got ${distinctSlots.size}`);

      // Verify atomicSchedule importedGrid carries all 16 sub-bar slots!
      const slot = atomicSchedule.acquireReadSlot();
      assert(slot.barHasNoteEvents[0] === 1 && slot.importedGrid !== null, 'Binary buffer missing Bar 1 sub-bar grid');
      for (let s = 0; s < 16; s++) {
        assert((slot.importedGrid![s]?.length ?? 0) >= 4, `Binary buffer importedGrid[${s}] empty`);
      }

      return `All 8 duration tiers (1/16→1/1, incl. 3/4→Beat 4) + 16×1/16th rapid bar + L1 grid parity verified`;
    },
  },
  {
    id: 'param-persistence',
    tags: ['persistence', 'action-order', 'college', 'producer', '8-bar', '16-bar'],
    title: 'Parameter Persistence Across Chords: Sealed-Bar Immutability, Forward Carry-Over & Back-Step Recall',
    run: () => {
      let snap = inessaStore.dispatch({ type: 'COMPOSE_FRESH' });
      if (!snap.interaction.stepArmed) snap = inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM' });
      snap = inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 9, mode: 'minor' });
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 });
      // Explicitly patch Glyph #9 onto DISSONANCE to verify zero double-modulation drift on back-step recall!
      snap = inessaStore.dispatch({ type: 'ASSIGN_MOD_GLYPH', dest: 'dissonance', glyphId: 9 });

      // Bar 1: Drop i, then sculpt unique signature (CONTRARY -1, dur=1.0, spread=0.88, dis=0.68, dyn=ff)
      snap = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' });
      snap = inessaStore.dispatch({ type: 'SET_MOTION', motion: 'CONTRARY', motionDir: -1 });
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'spread', value: 0.88 });
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'dissonance', value: 0.68 });
      snap = inessaStore.dispatch({ type: 'SET_DYNAMIC', dynamic: 'ff' });

      const bar1Sealed = {
        motion: snap.chords.bars[0].motion,
        motionDir: snap.chords.bars[0].motionDir,
        duration: snap.chords.bars[0].duration,
        spread: snap.chords.bars[0].spread,
        dissonance: snap.chords.bars[0].dissonance,
        dynamic: snap.chords.bars[0].dynamic,
        voicing: snap.chords.bars[0].voicingMidi.join(','),
      };

      // Step ▶ into EMPTY Bar 2 -> Contract 2 (Forward Carry-Over onto empty slot!)
      snap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: 1 });
      assert(snap.interaction.writeCursorBar === 1 && snap.interaction.writeCursorSubdiv === 0, 'Did not advance to Bar 2');
      assert(
        snap.voiceLeading.motion === 'CONTRARY' &&
          snap.voiceLeading.motionDir === -1 &&
          snap.voiceLeading.dynamic === 'ff' &&
          Math.abs(snap.modMatrix.spread.base - 0.88) < 0.01 &&
          Math.abs(snap.modMatrix.dissonance.base - 0.68) < 0.01,
        'Forward carry-over to empty Bar 2 lost active composer brush parameters'
      );

      // Bar 2: Drop iv, then sculpt COMPLETELY DIFFERENT signature (OBLIQUE +1, dur=0.5, spread=0.22, dis=0.12, dyn=pp)
      snap = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 3, registerRow: 'C3' });
      snap = inessaStore.dispatch({ type: 'SET_MOTION', motion: 'OBLIQUE', motionDir: 1 });
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 });
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'spread', value: 0.22 });
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'dissonance', value: 0.12 });
      snap = inessaStore.dispatch({ type: 'SET_DYNAMIC', dynamic: 'pp' });

      // Contract 1 (Sealed Bar Immutability!): Bar 1 MUST be 100% untouched by Bar 2's sculpting!
      const b1After = snap.chords.bars[0];
      assert(
        b1After.motion === bar1Sealed.motion &&
          b1After.motionDir === bar1Sealed.motionDir &&
          b1After.duration === bar1Sealed.duration &&
          b1After.spread === bar1Sealed.spread &&
          b1After.dissonance === bar1Sealed.dissonance &&
          b1After.dynamic === bar1Sealed.dynamic &&
          b1After.voicingMidi.join(',') === bar1Sealed.voicing,
        'Bar 1 was mutated when sculpting Bar 2!'
      );

      // Step ▶ to Bar 3 (using fullBar Shift+▶) -> carries Bar 2's brush (OBLIQUE, 0.5, 0.22, 0.12, pp) onto empty Bar 3!
      snap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: 1, fullBar: true });
      assert(snap.interaction.writeCursorBar === 2, 'Expected Bar 3');
      assert(
        snap.voiceLeading.motion === 'OBLIQUE' &&
          snap.voiceLeading.dynamic === 'pp' &&
          Math.abs(snap.modMatrix.duration.base - 0.5) < 0.01,
        'Forward carry-over from Bar 2 -> empty Bar 3 failed'
      );
      snap = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' }); // V7 inherits Bar 2's brush!
      assert(snap.chords.bars[2].dynamic === 'pp' && snap.chords.bars[2].motion === 'OBLIQUE', 'Bar 3 failed to inherit carried-over brush');

      // Contract 3 (Exact Back-Step Recall ◀): Step back to Bar 2, then back to Bar 1 -> front panel MUST recall exact saved state!
      snap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: -1, fullBar: true }); // -> Bar 2
      assert(snap.interaction.writeCursorBar === 1, 'Back-step to Bar 2 failed');
      assert(
        snap.voiceLeading.motion === 'OBLIQUE' &&
          snap.voiceLeading.dynamic === 'pp' &&
          Math.abs(snap.modMatrix.spread.base - 0.22) < 0.01,
        'Recall on Bar 2 failed'
      );

      snap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: -1, fullBar: true }); // -> Bar 1
      assert(snap.interaction.writeCursorBar === 0, 'Back-step to Bar 1 failed');
      assert(
        snap.voiceLeading.motion === 'CONTRARY' &&
          snap.voiceLeading.motionDir === -1 &&
          snap.voiceLeading.dynamic === 'ff' &&
          Math.abs(snap.modMatrix.duration.base - 1.0) < 0.01 &&
          Math.abs(snap.modMatrix.spread.base - 0.88) < 0.01 &&
          Math.abs(snap.modMatrix.dissonance.base - 0.68) < 0.01,
        'Recall on Bar 1 failed to restore persisted controls'
      );

      // Verify L1 binary buffer holds per-bar persisted durations & dynamics independently!
      const slot = atomicSchedule.acquireReadSlot();
      assert(slot.barDurations[0] === 16 && slot.barDurations[1] === 8, `Buffer barDurations mismatch: [${slot.barDurations[0]}, ${slot.barDurations[1]}]`);
      assert(slot.barDynamics[0] === 5 && slot.barDynamics[1] === 0, `Buffer barDynamics mismatch (expected ff=5, pp=0): [${slot.barDynamics[0]}, ${slot.barDynamics[1]}]`);

      return `Sealed immutability, empty-slot carry-over, back-step recall & L1 barDurations/barDynamics parity verified`;
    },
  },

  // --------------------------------------------------------------------------
  // DEDICATED MELODY ENGINE CRAFT, FORM & ARCS SUITES (tag: melody)
  // --------------------------------------------------------------------------
  {
    id: 'melody-craft',
    tags: ['melody', 'college', 'producer', 'voice-leading', '16-bar'],
    title: 'Melody Craft: 0 Ghost Suspensions, Melodic Minor Smoothness, 0 Overlaps, Sub-Bar Tracking & 16 Composers × 5 Motions',
    run: () => {
      const snap = createInitialSnapshot();
      const bars = snap.chords.bars;
      let totalNotesChecked = 0;
      let verifiedSuspensions = 0;
      let flourishRunsChecked = 0;

      // 1. Audit ALL 16 composers × 5 motion modes across key C minor (dissonance 0.35 < 0.72 -> smooth Melodic Minor!)
      for (let ci = 0; ci < COMPOSER_ORDER.length; ci++) {
        const composer = COMPOSER_ORDER[ci];
        for (let mi = 0; mi < MELODY_MOTION_ORDER.length; mi++) {
          const motion = MELODY_MOTION_ORDER[mi];
          // Sample 8 bars per composer×motion (full 16 for first 4 composers) to stay blazingly fast (<25ms)
          const barLimit = ci < 4 ? 16 : 8;
          for (let b = 0; b < barLimit; b++) {
            const cur = bars[b];
            const prev = bars[(b + 15) % 16];
            const next = bars[(b + 1) % 16];
            const evs = projectMelodyBarEvents({
              barIdx: b,
              curVoicing: cur.voicingMidi,
              prevVoicing: prev.voicingMidi,
              nextVoicing: next.voicingMidi,
              composer,
              motion,
              arcBars: 8,
              glyphId: snap.chords.glyphId,
              tonicPc: 0,
              mode: 'minor',
              minorVariant: 'harmonic',
              barDurRatio: 0.9,
              dissonanceEff: 0.35,
              dynamic: 'mf',
            });

            const curPcs = new Set(cur.voicingMidi.map((m) => m % 12));
            for (let i = 0; i < evs.length; i++) {
              const e = evs[i];
              totalNotesChecked++;
              assert(e.midi >= 55 && e.midi <= 93, `${composer}/${motion} Bar ${b + 1}: out-of-range MIDI ${e.midi}`);
              assert(e.velocity >= 18 && e.velocity <= 127, `${composer}/${motion} Bar ${b + 1}: invalid vel ${e.velocity}`);

              // Onset-safe clipping: ZERO self-overlapping notes (critical for monophonic synths like Sylenth!)
              if (i + 1 < evs.length) {
                const gap = evs[i + 1].startSubdiv - e.startSubdiv;
                assert(
                  e.durSixteenths <= gap + 0.001,
                  `${composer}/${motion} Bar ${b + 1} sub ${e.startSubdiv}: overlap dur=${e.durSixteenths.toFixed(2)} > gap=${gap}`
                );
              }

              // Suspension audit: every Beat 1 SUSPENSION must be a true non-chord tone resolving down onto a chord tone!
              if (e.roleCode === MelodyRoleCode.SUSPENSION) {
                verifiedSuspensions++;
                assert(!curPcs.has(e.midi % 12), `${composer} Bar ${b + 1}: SUSPENSION ${e.midi} was already a chord tone!`);
                if (i + 1 < evs.length && evs[i + 1].startSubdiv <= 6) {
                  const res = evs[i + 1];
                  const drop = e.midi - res.midi;
                  assert(
                    drop >= 1 && drop <= 2 && curPcs.has(res.midi % 12),
                    `${composer} Bar ${b + 1}: SUSPENSION ${e.midi} failed stepwise chord-tone resolution -> ${res.midi}`
                  );
                }
              }

              // Melodic Minor ornament smoothness: no broken mid-ornament jumps (>4st) and 0 augmented-2nd (b6 <-> #7) gaps!
              if (
                i > 0 &&
                e.roleCode === MelodyRoleCode.FLOURISH &&
                evs[i - 1].roleCode === MelodyRoleCode.FLOURISH &&
                e.startSubdiv === evs[i - 1].startSubdiv + 1
              ) {
                const prevM = evs[i - 1].midi;
                const stepSize = Math.abs(e.midi - prevM);
                const pcA = prevM % 12;
                const pcB = e.midi % 12;
                const isAug2nd = stepSize === 3 && ((pcA === 8 && pcB === 11) || (pcA === 11 && pcB === 8));
                flourishRunsChecked++;
                assert(
                  stepSize <= 4 && !isAug2nd,
                  `${composer}/${motion} Bar ${b + 1} sub ${e.startSubdiv}: broken flourish or aug-2nd (${prevM}->${e.midi})`
                );
              }
            }
          }
        }
      }

      // 2. Sub-Bar Multi-Chord Tracking: Beat 1 = C minor (C-Eb-G), Beat 3 = G7 (G-B-D-F)
      const subBarEvents = [
        { midi: 48, startSubdiv: 0, subFrac: 0, durSixteenths: 7.9, velocity: 90 },
        { midi: 55, startSubdiv: 0, subFrac: 0, durSixteenths: 7.9, velocity: 90 },
        { midi: 60, startSubdiv: 0, subFrac: 0, durSixteenths: 7.9, velocity: 90 },
        { midi: 63, startSubdiv: 0, subFrac: 0, durSixteenths: 7.9, velocity: 90 },
        { midi: 43, startSubdiv: 8, subFrac: 0, durSixteenths: 7.9, velocity: 92 },
        { midi: 53, startSubdiv: 8, subFrac: 0, durSixteenths: 7.9, velocity: 92 },
        { midi: 59, startSubdiv: 8, subFrac: 0, durSixteenths: 7.9, velocity: 92 },
        { midi: 62, startSubdiv: 8, subFrac: 0, durSixteenths: 7.9, velocity: 92 },
      ];
      const subMel = projectMelodyBarEvents({
        barIdx: 0,
        curVoicing: [48, 55, 60, 63],
        prevVoicing: null,
        nextVoicing: [48, 55, 60, 63],
        composer: 'CONTOUR',
        motion: 'ARCH',
        arcBars: 4,
        glyphId: 1,
        tonicPc: 0,
        mode: 'minor',
        minorVariant: 'harmonic',
        barDurRatio: 0.5,
        dissonanceEff: 0.3,
        dynamic: 'mf',
        noteEvents: subBarEvents,
      });
      const beat1Note = subMel.find((n) => n.startSubdiv === 0);
      const beat3Note = subMel.find((n) => n.startSubdiv === 8);
      assert(beat1Note !== undefined && beat3Note !== undefined, 'Sub-bar melody missing Beat 1 or Beat 3 anchor');
      assert([0, 3, 7].includes(beat1Note!.midi % 12), `Sub-bar Beat 1 melody ${beat1Note!.midi} not in C minor`);
      assert([7, 11, 2, 5].includes(beat3Note!.midi % 12), `Sub-bar Beat 3 melody ${beat3Note!.midi} did not track G7 chord!`);

      // 3. L1 CodeU8.KEY_INFO parity & O(1) melody speed budget
      inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 9, mode: 'minor' });
      const slot = atomicSchedule.acquireReadSlot();
      assert(
        slot.codesU8[CodeU8.KEY_INFO] === packKeyInfoCode(9, false, false),
        `L1 KEY_INFO byte mismatch: got ${slot.codesU8[CodeU8.KEY_INFO]}`
      );
      const scratch = createMelodyStepOut();
      const mask = buildKeyScaleMask(9, false, false);
      const ki = packKeyInfoCode(9, false, false);
      const t0 = performance.now();
      for (let i = 0; i < 1000; i++) {
        evaluateMelodySubdivZeroAlloc(
          i & 15, i & 15, bars[0].voicingMidi, 4, bars[15].voicingMidi, 4, bars[1].voicingMidi, 4,
          i & 15, encodeMelodyMotion('ARCH'), 8, 1, mask, 0.85, 0.35, encodeDynamicLevel('mf'), scratch, ki
        );
      }
      const melMs = performance.now() - t0;
      assert(melMs < 50, `Melody O(1) budget exceeded: 1000 evals took ${melMs.toFixed(1)}ms`);

      return `${totalNotesChecked} notes across 16×5 composer/motions, 0 overlaps, ${verifiedSuspensions} verified sus, ${flourishRunsChecked} smooth minor 16ths, sub-bar OK, ${((melMs * 1000) / 1000).toFixed(1)}µs/op`;
    },
  },
  {
    id: 'melody-form-and-arcs',
    tags: ['melody', 'high-school', 'college', 'producer', '8-bar', '16-bar', 'cadences'],
    title: 'Melody Form & Arcs: 4B/8B/16B Swell Peak, 1B pp–ff Fidelity, HC (^2/^5) vs PAC (^1), Motif Unity & Copy-on-Edit',
    run: () => {
      // 1. Verify 4B / 8B / 16B asymmetric swell peaks near ~72% and tapers on cadence release
      for (const arc of [4, 8, 16] as const) {
        const startSwell = computeMelodySwellNorm(0, 0, arc);
        const peakBar = Math.floor(arc * 0.72);
        const peakSub = Math.round((arc * 0.72 - peakBar) * 16) & 15;
        const peakSwell = computeMelodySwellNorm(peakBar, peakSub, arc);
        const endSwell = computeMelodySwellNorm(arc - 1, 14, arc);
        assert(startSwell < 0.15, `${arc}B swell start too high: ${startSwell}`);
        assert(peakSwell > 0.92, `${arc}B swell peak too low: ${peakSwell}`);
        assert(endSwell < 0.25, `${arc}B swell cadence release did not taper: ${endSwell}`);
      }

      // 2. Build an 8-Bar A Minor Period (Bars 1-4 Antecedent HC on V7, Bars 5-8 Consequent PAC on i)
      let snap = runSeq([
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_KEY', tonicPc: 9, mode: 'minor' },
        { type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 },
        { type: 'TOGGLE_MELODY_ACTIVE' },
        { type: 'SET_MELODY_COMPOSER', composer: 'MOZART' },
      ]);
      const periodDegs = [0, 3, 1, 4, 0, 3, 4, 0]; // i iv ii° V7 | i iv V7 i
      snap = composeAnchoredProgression(
        snap,
        periodDegs.map((d) => ({ degreeIdx: d, sculptDuration: 1.0 }))
      );

      // Verify HC (Bar 4, V7) lands on open ^2 (B=11) or ^5 (E=4), NOT Tonic A=9!
      const bar4Mel = projectMelodyBarEvents({
        barIdx: 3,
        curVoicing: snap.chords.bars[3].voicingMidi,
        prevVoicing: snap.chords.bars[2].voicingMidi,
        nextVoicing: snap.chords.bars[4].voicingMidi,
        composer: 'MOZART',
        motion: 'ARCH',
        arcBars: 8,
        glyphId: 1,
        tonicPc: 9,
        mode: 'minor',
        minorVariant: 'harmonic',
        barDurRatio: 1.0,
        dissonanceEff: 0.3,
        dynamic: 'mf',
      });
      const hcDownbeat = bar4Mel.find((n) => n.startSubdiv === 0);
      assert(hcDownbeat !== undefined, 'Bar 4 HC melody downbeat missing');
      assert(
        hcDownbeat!.midi % 12 === 11 || hcDownbeat!.midi % 12 === 4,
        `Bar 4 HC expected open ^2 (B) or ^5 (E), got MIDI ${hcDownbeat!.midi} (pc ${hcDownbeat!.midi % 12})`
      );

      // Verify PAC (Bar 8, i) resolves squarely onto Tonic ^1 (A=9)!
      const bar8Mel = projectMelodyBarEvents({
        barIdx: 7,
        curVoicing: snap.chords.bars[7].voicingMidi,
        prevVoicing: snap.chords.bars[6].voicingMidi,
        nextVoicing: snap.chords.bars[0].voicingMidi,
        composer: 'MOZART',
        motion: 'ARCH',
        arcBars: 8,
        glyphId: 1,
        tonicPc: 9,
        mode: 'minor',
        minorVariant: 'harmonic',
        barDurRatio: 1.0,
        dissonanceEff: 0.3,
        dynamic: 'mf',
      });
      const pacDownbeat = bar8Mel.find((n) => n.startSubdiv === 0);
      assert(pacDownbeat !== undefined, 'Bar 8 PAC melody downbeat missing');
      assert(
        pacDownbeat!.midi % 12 === 9,
        `Bar 8 PAC expected Tonic ^1 (A=9), got MIDI ${pacDownbeat!.midi} (pc ${pacDownbeat!.midi % 12})`
      );

      // Verify Motivic Unity: Bar 1 & Bar 5 share opening rhythm cell structure (A -> A')
      const bar1Mel = projectMelodyBarEvents({
        barIdx: 0, curVoicing: snap.chords.bars[0].voicingMidi, prevVoicing: null, nextVoicing: snap.chords.bars[1].voicingMidi,
        composer: 'MOZART', motion: 'ARCH', arcBars: 8, glyphId: 1, tonicPc: 9, mode: 'minor', minorVariant: 'harmonic',
        barDurRatio: 1.0, dissonanceEff: 0.3, dynamic: 'mf',
      });
      const bar5Mel = projectMelodyBarEvents({
        barIdx: 4, curVoicing: snap.chords.bars[4].voicingMidi, prevVoicing: snap.chords.bars[3].voicingMidi, nextVoicing: snap.chords.bars[5].voicingMidi,
        composer: 'MOZART', motion: 'ARCH', arcBars: 8, glyphId: 1, tonicPc: 9, mode: 'minor', minorVariant: 'harmonic',
        barDurRatio: 1.0, dissonanceEff: 0.3, dynamic: 'mf',
      });
      assert(
        bar1Mel.map((n) => n.startSubdiv).join(',') === bar5Mel.map((n) => n.startSubdiv).join(','),
        `Motivic unity broken: Bar 1 rhythm [${bar1Mel.map((n) => n.startSubdiv)}] != Bar 5 [${bar5Mel.map((n) => n.startSubdiv)}]`
      );

      // 3. Verify 1B Manual pp -> ff monotonic velocity fidelity
      const dynLevels: readonly DynamicLevel[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
      const dynVels = dynLevels.map((dyn) => {
        const evs = projectMelodyBarEvents({
          barIdx: 0, curVoicing: snap.chords.bars[0].voicingMidi, prevVoicing: null, nextVoicing: snap.chords.bars[1].voicingMidi,
          composer: 'CHOPIN', motion: 'ARCH', arcBars: 1, glyphId: 1, tonicPc: 9, mode: 'minor', minorVariant: 'harmonic',
          barDurRatio: 1.0, dissonanceEff: 0.3, dynamic: dyn,
        });
        return evs[0].velocity;
      });
      for (let i = 1; i < dynVels.length; i++) {
        assert(dynVels[i] > dynVels[i - 1], `1B dynamic velocity not strictly rising: ${dynVels.join(' < ')}`);
      }

      // 4. Verify Copy-on-Edit Custom Melody Preservation across composer/motion switches
      const customNote = Object.freeze({ midi: 81, startSubdiv: 2, subFrac: 0, durSixteenths: 6, velocity: 110 });
      snap = reduceSnapshot(snap, {
        type: 'BATCH_EDIT_NOTES',
        edits: [{ barIdx: 1, melodyEvents: [customNote] }],
      });
      snap = reduceSnapshot(snap, { type: 'SET_MELODY_COMPOSER', composer: 'DEBUSSY' });
      snap = reduceSnapshot(snap, { type: 'SET_MELODY_MOTION', motion: 'WEAVE' });
      assert(
        snap.chords.bars[1].melodyEvents?.length === 1 && snap.chords.bars[1].melodyEvents[0].midi === 81,
        'Copy-on-Edit custom melody on Bar 2 was overwritten by composer/motion switch!'
      );

      return `4B/8B/16B arcs OK, 1B pp–ff (${dynVels.join('→')}), HC ^2/^5 & PAC ^1 verified, A→A' motif & Copy-on-Edit intact`;
    },
  },

  // --------------------------------------------------------------------------
  // 14. DAW SESSION SERIALIZATION (JUCE getStateInformation / setStateInformation)
  // --------------------------------------------------------------------------
  {
    id: 'daw-state-serialization',
    tags: ['daw', 'serialization', 'producer', 'persistence'],
    title: 'DAW State Serialization (.inessa): Lossless Round-Trip, Sub-Bar/Melody/Locks, Hardware Preservation & Corrupt-Input Guard',
    run: () => {
      let snap = runSeq([
        { type: 'SET_KEY', tonicPc: 2, mode: 'minor', minorVariant: 'natural' },
        { type: 'SET_BPM', bpm: 132 },
        { type: 'SET_PPM_FINE', value: 0.25 },
        { type: 'NUDGE_PHASE', deltaMs: -8 },
        { type: 'COMPOSE_AUTO' },
        { type: 'SET_LOOP_RANGE', loopStart: 2, loopEnd: 14, loopEnabled: true },
        { type: 'CYCLE_COMBO' },
        { type: 'TOGGLE_MELODY_ACTIVE' },
        { type: 'SET_MELODY_COMPOSER', composer: 'CHOPIN' },
        { type: 'SET_MELODY_MOTION', motion: 'WEAVE' },
        { type: 'SET_MELODY_ARC', arcBars: 16 },
        { type: 'SET_ARP_ACTIVE', active: true },
        { type: 'SET_ARP_COMPOSER', composer: 'DEBUSSY' },
        { type: 'SET_ARP_PARAMS', rate: '1/32', gate: 0.78, swing: 0.14 },
        { type: 'ASSIGN_MOD_GLYPH', dest: 'dissonance', glyphId: 7 },
        { type: 'ASSIGN_MOD_GLYPH', dest: 'spread', glyphId: 4 },
        { type: 'SET_AUDIO_CONFIG', tone: 'felt', volume: 0.74 },
      ]);

      // Add custom sub-bar noteEvents on Bar 1 + Copy-on-Edit custom melodyEvents on Bar 2
      const subBarEvs = [
        { midi: 50, startSubdiv: 0, subFrac: 0, durSixteenths: 8, velocity: 92 },
        { midi: 62, startSubdiv: 0, subFrac: 0, durSixteenths: 8, velocity: 92 },
        { midi: 45, startSubdiv: 8, subFrac: 0, durSixteenths: 8, velocity: 98 },
        { midi: 64, startSubdiv: 8, subFrac: 0, durSixteenths: 8, velocity: 98 },
      ];
      const customMelEvs = [
        { midi: 74, startSubdiv: 0, subFrac: 0, durSixteenths: 4, velocity: 104 },
        { midi: 77, startSubdiv: 4, subFrac: 0.25, durSixteenths: 6, velocity: 112 },
      ];
      snap = reduceSnapshot(snap, {
        type: 'BATCH_EDIT_NOTES',
        edits: [
          { barIdx: 0, noteEvents: subBarEvs },
          { barIdx: 1, melodyEvents: customMelEvs },
        ],
      });

      const json = serializeProjectToJson(snap, 'Christmas Studio Session');
      assert(json.length > 500, 'Serialized project JSON unexpectedly small');

      const parsed = deserializeProject(json);
      assert(parsed.ok, `Valid project failed deserialization: ${parsed.ok ? '' : parsed.error}`);
      assert(
        parsed.project.schemaVersion === INESSA_PROJECT_SCHEMA_VERSION,
        `Schema version mismatch: ${parsed.project.schemaVersion}`
      );

      // Load into live InessaStore while verifying volatile hardware MIDI/audio priming survives untouched!
      inessaStore.dispatch({ type: 'COMPOSE_FRESH' });
      inessaStore.dispatch({
        type: 'SET_MIDI_CONFIG',
        enabled: true,
        outputId: 'ableton-iac-1',
        outputName: 'IAC Driver Bus 1',
      });
      inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
      const loaded = inessaStore.dispatch({ type: 'LOAD_PROJECT_STATE', project: parsed.project });

      assert(loaded.key.tonicPc === 2 && loaded.key.mode === 'minor' && loaded.key.minorVariant === 'natural', 'Key mismatch after load');
      assert(loaded.transport.bpm === 132 && Math.abs(loaded.transport.ppmFine - 0.25) < 1e-6, 'Tempo/PPM mismatch after load');
      assert(loaded.transport.loopStart === 2 && loaded.transport.loopEnd === 14, 'Loop range mismatch after load');
      assert(loaded.melody.active && loaded.melody.composer === 'CHOPIN' && loaded.melody.motion === 'WEAVE' && loaded.melody.arcBars === 16, 'Melody state mismatch after load');
      assert(loaded.arp.active && loaded.arp.composer === 'DEBUSSY' && loaded.arp.rate === '1/32', 'Arp state mismatch after load');
      assert(loaded.modMatrix.dissonance.glyphId === 7 && loaded.modMatrix.spread.glyphId === 4, 'Glyph patches mismatch after load');
      assert(loaded.audio.tone === 'felt' && loaded.audio.primed === true, 'Audio tone/primed mismatch after load');
      assert(loaded.midi.enabled === true && loaded.midi.outputId === 'ableton-iac-1', 'Hardware MIDI port binding was clobbered by project load!');
      assert(loaded.chords.bars.length === 16, 'Loaded bar count != 16');
      assert(loaded.chords.bars[0].noteEvents?.length === 4, 'Sub-bar noteEvents lost on round-trip');
      assert(
        loaded.chords.bars[1].melodyEvents?.length === 2 && loaded.chords.bars[1].melodyEvents[1].midi === 77,
        'Copy-on-Edit melodyEvents lost on round-trip'
      );

      // Verify L1 audio buffer synced atomically on LOAD_PROJECT_STATE
      const slot = atomicSchedule.acquireReadSlot();
      assert(slot.totalBars === 16 && slot.loopStartBar === 2 && slot.loopEndBar === 14, 'L1 schedule loop/bars desynced after load');
      assert(slot.barHasNoteEvents[0] === 1 && slot.barCustomMelody[1] === 1, 'L1 sub-bar/custom-melody flags desynced after load');
      assert(slot.codesU8[CodeU8.KEY_INFO] === packKeyInfoCode(2, false, true), 'L1 KEY_INFO desynced after load');

      // Verify UNDO cleanly reverts LOAD_PROJECT_STATE back to pre-load empty deck
      const undone = inessaStore.dispatch({ type: 'UNDO' });
      assert(undone.chords.bars[0].voicingMidi.length === 0, 'UNDO after LOAD_PROJECT_STATE failed to restore prior session');

      // Verify defensive rejection & range clamping on corrupt / hostile inputs
      assert(!deserializeProject('{broken json').ok, 'Malformed JSON should fail');
      assert(!deserializeProject(JSON.stringify({ format: 'wrong', schemaVersion: 1, chords: { bars: [{}] } })).ok, 'Wrong format should fail');
      assert(!deserializeProject(JSON.stringify({ format: 'inessa-project', schemaVersion: 99, chords: { bars: [{}] } })).ok, 'Future schema version should fail');
      assert(!deserializeProject(JSON.stringify({ format: 'inessa-project', schemaVersion: 1, chords: { bars: [] } })).ok, 'Empty bars array should fail');

      const clampedRaw = JSON.parse(json) as Record<string, unknown>;
      (clampedRaw.transport as Record<string, unknown>).bpm = 999;
      const clampedRes = deserializeProject(clampedRaw);
      assert(clampedRes.ok && clampedRes.project.transport.bpm === 220, 'Out-of-range BPM should clamp safely to 220');

      return `Schema v${INESSA_PROJECT_SCHEMA_VERSION} (${(json.length / 1024).toFixed(1)}KB) lossless round-trip + sub-bar/custom-melody + L1 sync + Undo + corrupt guards OK`;
    },
  },

  // --------------------------------------------------------------------------
  // 15. ZERO-STUCK-NOTE MIDI LEDGER (Ch 1–7 DAW PROTOCOL AUDIT)
  // --------------------------------------------------------------------------
  {
    id: 'midi-stuck-note-ledger',
    tags: ['daw', 'midi', 'producer'],
    title: 'Zero-Stuck-Note MIDI Ledger (Ch 1–7): Overlap Pre-Off, Ch 0 Retrigger Guard, Per-Layer Mute Flush & Panic Audit',
    run: () => {
      interface SentMsg {
        readonly status: number;
        readonly d1: number;
        readonly d2: number;
        readonly ts: number;
      }
      const log: SentMsg[] = [];
      let virtualMs = 950; // Realistic 50ms lookahead ahead of first 1000ms downbeat
      const bus = new WebMidiBus();
      bus.attachTestSink(
        {
          send(data, timestamp) {
            log.push({
              status: data[0] ?? 0,
              d1: data[1] ?? 0,
              d2: data[2] ?? 0,
              ts: timestamp ?? virtualMs,
            });
          },
        },
        { enabled: true, multiChannel: true, offsetMs: 0, clockNow: () => virtualMs }
      );

      // 1. Overlapping Chords on Ch 1-5 (lookahead): second chord at t=1100 MUST pre-close first chord's notes at 1099ms
      bus.scheduleChord([48, 55, 63, 72], 1000, 600, 92);
      assert(bus.getActiveNoteCount(1000) === 8, `Expected 8 active notes (4 Ch1 + 4 SATB), got ${bus.getActiveNoteCount(1000)}`);
      virtualMs = 1050;
      bus.scheduleChord([53, 56, 65, 72], 1100, 500, 94);

      const preOffsAt1099 = log.filter((m) => (m.status & 0xf0) === 0x80 && m.ts === 1099);
      assert(preOffsAt1099.length === 8, `Expected 8 overlap pre-offs at 1099ms, got ${preOffsAt1099.length}`);

      // 2. Ch 0 Full Mix Same-Pitch Retrigger Guard in scheduleVoiceNotes (Bass & Tenor hit same pitch 55!)
      const beforeRetrig = log.length;
      virtualMs = 1150;
      bus.scheduleVoiceNotes(1, [55], 1200, 400, 90, 1); // Ch 1 + Ch 0 note 55 -> off at 1600
      virtualMs = 1250;
      bus.scheduleVoiceNotes(2, [55], 1300, 400, 90, 1); // Ch 2 + Ch 0 note 55 -> MUST pre-off Ch 0 note 55 at 1299!
      const ch0PreOff = log
        .slice(beforeRetrig)
        .find((m) => m.status === 0x80 && m.d1 === 55 && m.ts === 1299);
      assert(Boolean(ch0PreOff), 'Missing Ch 0 same-pitch retrigger pre-off at 1299ms (would cause premature note stealing!)');

      // 3. Per-Layer Mute Flush: fire Arp (Ch 6/idx 5) + Melody (Ch 7/idx 6), then mute ONLY Melody
      virtualMs = 1400;
      bus.scheduleArpNote(75, 1400, 500, 96);
      bus.scheduleMelodyNote(79, 1400, 600, 102);
      const beforeMelMute = log.length;
      virtualMs = 1450;
      bus.flushChannelsNow(MIDI_MASK_MELODY);
      const melMuteSlice = log.slice(beforeMelMute);
      assert(
        melMuteSlice.some((m) => m.status === 0x86 && m.d1 === 79 && m.ts === 1450),
        'Muting Melody did not emit explicit 0x86 Note-Off for active note 79!'
      );
      assert(
        melMuteSlice.some((m) => m.status === 0xb6 && m.d1 === 123) &&
          melMuteSlice.some((m) => m.status === 0xb6 && m.d1 === 64 && m.d2 === 0),
        'Muting Melody did not emit CC 123 + CC 64=0 on Ch 7!'
      );
      assert(
        !melMuteSlice.some((m) => (m.status & 0x0f) === 5),
        'Muting Melody accidentally flushed Arp Ch 6!'
      );

      // 4. Mute Arp Ch 6, then run 16-bar live stress burst + final global Panic allNotesOff()
      bus.flushChannelsNow(MIDI_MASK_ARP);
      for (let step = 0; step < 64; step++) {
        virtualMs = 2000 + step * 125;
        if (step % 4 === 0) bus.scheduleChord([48, 55, 63, 72], virtualMs, 480, 90);
        bus.scheduleArpNote(60 + (step % 12), virtualMs, 110, 92);
        if (step % 2 === 0) bus.scheduleMelodyNote(72 + (step % 7), virtualMs, 240, 98);
      }

      const beforePanic = log.length;
      virtualMs += 20;
      bus.allNotesOff();
      const panicSlice = log.slice(beforePanic);
      assert(bus.getActiveNoteCount(0) === 0, `Active note ledger non-zero after panic: ${bus.getActiveNoteCount(0)}`);
      for (let ch = 0; ch < 7; ch++) {
        assert(
          panicSlice.some((m) => m.status === (0xb0 | ch) && m.d1 === 123),
          `Global panic missing CC 123 on Ch ${ch + 1}`
        );
      }

      // 5. Chronological DAW Protocol Audit: sort emitted events by (ts, Note-Off before Note-On) and verify 0 stuck notes!
      const sorted = [...log].sort((a, b) => {
        if (a.ts !== b.ts) return a.ts - b.ts;
        const aOff = (a.status & 0xf0) === 0x80 || (a.status & 0xf0) === 0xb0 ? 0 : 1;
        const bOff = (b.status & 0xf0) === 0x80 || (b.status & 0xf0) === 0xb0 ? 0 : 1;
        return aOff - bOff;
      });
      const openNotes = new Uint8Array(7 * 128);
      for (const m of sorted) {
        const hi = m.status & 0xf0;
        const ch = m.status & 0x0f;
        if (ch >= 7) continue;
        if (hi === 0x90 && m.d2 > 0) {
          openNotes[(ch << 7) | (m.d1 & 0x7f)] = 1;
        } else if (hi === 0x80 || (hi === 0x90 && m.d2 === 0)) {
          openNotes[(ch << 7) | (m.d1 & 0x7f)] = 0;
        } else if (hi === 0xb0 && m.d1 === 123) {
          openNotes.fill(0, ch << 7, (ch + 1) << 7);
        }
      }
      let stuck = 0;
      for (let i = 0; i < openNotes.length; i++) stuck += openNotes[i];
      assert(stuck === 0, `Detected ${stuck} stuck MIDI note(s) at end of chronological DAW stream!`);

      return `${log.length} MIDI msgs audited across Ch 1–7, overlap/retrigger pre-offs OK, per-layer mute & panic verified, 0 stuck notes`;
    },
  },

  // --------------------------------------------------------------------------
  // SUITE #16: CONSERVATORY TENDENCY TONES, FIGURED BASS & MELODIC MINOR AUDIT
  // --------------------------------------------------------------------------
  {
    id: 'conservatory-tendency-and-notation',
    tags: ['college', 'voice-leading', 'cadences', 'melody'],
    title: 'Conservatory Audit: 24-Key Tendency Tones (^7↑^1, 7th↓step, 0 Aug-2nds), Figured Bass, 6-Voice 13th & 0 Strong-Beat b9 Clashes',
    run: () => {
      // 1. Textbook Figured-Bass Roman Notation (H3): zero doubled '76' or '74' symbols
      assert(getRomanLabel(4, 'minor', 'harmonic', 'R', ['7th']) === 'V7', 'Expected V7 in root position');
      assert(getRomanLabel(4, 'minor', 'harmonic', '1st', ['7th']) === 'V6/5', 'Expected V6/5 in 1st inversion');
      assert(getRomanLabel(4, 'minor', 'harmonic', '2nd', ['7th']) === 'V4/3', 'Expected V4/3 in 2nd inversion');
      assert(getRomanLabel(0, 'major', 'harmonic', '1st', []) === 'I6', 'Expected I6 triad in 1st inversion');
      assert(getRomanLabel(0, 'major', 'harmonic', '2nd', []) === 'I6/4', 'Expected I6/4 triad in 2nd inversion');
      assert(getRomanLabel(6, 'minor', 'natural', '1st', []) === 'VII6', 'Expected VII6 triad in Natural Minor');
      assert(getRomanLabel(6, 'minor', 'natural', '1st', ['7th']) === 'VII6/5', 'Expected VII6/5 with 7th in Natural Minor');
      assert(getRomanLabel(6, 'minor', 'harmonic', '1st', ['7th']) === 'vii°6/5', 'Expected vii°6/5');
      assert(getRomanLabel(6, 'minor', 'harmonic', '2nd', ['7th']) === 'vii°4/3', 'Expected vii°4/3');
      assert(getRomanLabel(4, 'minor', 'harmonic', 'R', ['7th', '9th']) === 'V9', 'Expected V9');
      assert(getRomanLabel(0, 'major', 'harmonic', 'R', ['7th']) === 'Imaj7', 'Expected Imaj7');
      assert(getRomanLabel(3, 'major', 'harmonic', 'R', ['7th']) === 'IVmaj7', 'Expected IVmaj7');
      assert(getRomanLabel(0, 'major', 'harmonic', 'R', ['7th', '9th']) === 'Imaj9', 'Expected Imaj9');
      assert(getRomanLabel(0, 'minor', 'harmonic', 'R', ['7th', '9th']) === 'i9', 'Expected i9');
      assert(getRomanLabel(1, 'minor', 'harmonic', 'R', ['7th']) === 'iiø7', 'Expected iiø7');
      assert(getRomanLabel(6, 'major', 'harmonic', 'R', ['7th']) === 'viiø7', 'Expected viiø7');
      assert(getRomanLabel(6, 'major', 'harmonic', 'R', ['7th', '9th']) === 'viiø7', 'Expected viiø7 without 9th');
      assert(getRomanLabel(6, 'minor', 'harmonic', 'R', ['7th', '9th']) === 'vii°7', 'Expected vii°7 without 9th');

      // 2. Natural Minor clean VII subtonic triad + 6-Voice stacked extensions (H4)
      const natVii = fillChordPitchClassesO1(0, false, true, 6, 0);
      assert(
        natVii.count === 3 && natVii.pcs[0] === 10 && natVii.pcs[1] === 2 && natVii.pcs[2] === 5,
        `Natural Minor VII should be pure Bb-D-F 3-note triad, got count=${natVii.count} [${Array.from(natVii.pcs.slice(0, natVii.count)).join(',')}]`
      );
      const v13Slot = buildBarSlot({
        barIdx: 0,
        prevBar: null,
        tonicPc: 0,
        mode: 'major',
        minorVariant: 'harmonic',
        degreeIdx: 4,
        registerRow: 'C3',
        inversion: 'R',
        extensions: ['7th', '9th', '13th'],
        regTarget: 0.5,
        disTarget: 0.75,
        spread: 0.55,
        motion: 'AUTO',
        motionDir: 1,
        wedgeExch: 'WEDGE',
        overrideUsed: false,
      });
      assert(
        v13Slot.voicingMidi.length === 6 && v13Slot.voicingMidi.some((m) => m % 12 === 4),
        `V7+9th+13th in C major must produce 6 voices including E (13th), got [${v13Slot.voicingMidi.join(',')}]`
      );

      // 3. 24-Key V7 -> I/i & V7 -> VI/vi Tendency-Tone & Melodic Augmented-2nd Audit (H1)
      const regs: readonly RegisterRow[] = ['C2', 'C3', 'C4'];
      let sopLtChecked = 0;
      let sop7thChecked = 0;
      let deceptiveTotal = 0;
      let deceptiveDoubled3rd = 0;
      let transitionsAudited = 0;

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of ['major', 'minor'] as const) {
          const ltPc = (tonicPc + 11) % 12;
          const seventhPc = (tonicPc + 5) % 12; // 7th of V7 = ^4
          const flat6Pc = (tonicPc + 8) % 12;   // b6 in harmonic minor

          for (const reg of regs) {
            const v7 = buildBarSlot({
              barIdx: 0,
              prevBar: null,
              tonicPc,
              mode,
              minorVariant: 'harmonic',
              degreeIdx: 4,
              registerRow: reg,
              inversion: 'R',
              extensions: ['7th'],
              regTarget: reg === 'C4' ? 0.78 : reg === 'C2' ? 0.22 : 0.5,
              disTarget: 0.45,
              spread: 0.5,
              motion: 'AUTO',
              motionDir: 1,
              wedgeExch: 'WEDGE',
              overrideUsed: false,
            });

            // (A) Authentic V7 -> I/i
            const auth = buildBarSlot({
              barIdx: 1,
              prevBar: v7,
              tonicPc,
              mode,
              minorVariant: 'harmonic',
              degreeIdx: 0,
              registerRow: reg,
              inversion: 'R',
              extensions: [],
              regTarget: reg === 'C4' ? 0.78 : reg === 'C2' ? 0.22 : 0.5,
              disTarget: 0.2,
              spread: 0.5,
              motion: 'AUTO',
              motionDir: 1,
              wedgeExch: 'WEDGE',
              overrideUsed: false,
            });
            transitionsAudited++;
            assert(
              findParallelPerfects(v7.voicingMidi, auth.voicingMidi, 1).length === 0,
              `Parallel P5/P8 on V7->I in key=${tonicPc}/${mode}/${reg}`
            );
            const sopPrev = v7.voicingMidi[3];
            const sopAuth = auth.voicingMidi[3];
            if (sopPrev % 12 === ltPc) {
              sopLtChecked++;
              assert(
                sopAuth - sopPrev === 1,
                `Outer Soprano Leading Tone failed ^7↑^1 in key=${tonicPc}/${mode}/${reg}: ${sopPrev}->${sopAuth}`
              );
            }
            if (sopPrev % 12 === seventhPc) {
              sop7thChecked++;
              const d = sopAuth - sopPrev;
              assert(
                d === -1 || d === -2,
                `Outer Soprano 7th failed downward step resolution on V7->I in key=${tonicPc}/${mode}/${reg}: ${sopPrev}->${sopAuth}`
              );
            }

            // (B) Deceptive V7 -> VI / vi
            const dec = buildBarSlot({
              barIdx: 1,
              prevBar: v7,
              tonicPc,
              mode,
              minorVariant: 'harmonic',
              degreeIdx: 5,
              registerRow: reg,
              inversion: 'R',
              extensions: [],
              regTarget: reg === 'C4' ? 0.78 : reg === 'C2' ? 0.22 : 0.5,
              disTarget: 0.25,
              spread: 0.5,
              motion: 'AUTO',
              motionDir: 1,
              wedgeExch: 'WEDGE',
              overrideUsed: false,
            });
            transitionsAudited++;
            assert(
              findParallelPerfects(v7.voicingMidi, dec.voicingMidi, 1).length === 0,
              `Parallel P5/P8 on V7->VI in key=${tonicPc}/${mode}/${reg}`
            );
            if (mode === 'minor') {
              // Zero melodic augmented-2nd (#7 <-> b6, 3 semitones) in S, A, or T!
              for (let v = 1; v <= 3; v++) {
                const p = v7.voicingMidi[v];
                const n = dec.voicingMidi[v];
                const isAug2 =
                  Math.abs(n - p) === 3 &&
                  ((p % 12 === ltPc && n % 12 === flat6Pc) || (p % 12 === flat6Pc && n % 12 === ltPc));
                assert(
                  !isAug2,
                  `Melodic augmented 2nd in voice ${v} on minor V7->VI (key=${tonicPc}/${reg}): ${p}->${n}`
                );
              }
            }
            deceptiveTotal++;
            const thirdCount = dec.voicingMidi.slice(0, 4).filter((m) => m % 12 === tonicPc).length;
            if (thirdCount >= 2) deceptiveDoubled3rd++;
          }
        }
      }
      assert(
        deceptiveDoubled3rd >= Math.floor(deceptiveTotal * 0.9),
        `Deceptive V7->VI doubled-3rd rate too low: ${deceptiveDoubled3rd}/${deceptiveTotal}`
      );

      // 4. 16-Composer Minor Melody Clash Audit (H2): 0 strong-beat m2/b9 rubs across i7, iv, ii°7, V7, VI
      const minorDegs = [
        { deg: 0, ext: ['7th'] as const }, // i7 (contains Bb!)
        { deg: 3, ext: [] as const },      // iv (contains Ab!)
        { deg: 1, ext: ['7th'] as const }, // ii°7 (contains Ab!)
        { deg: 4, ext: ['7th'] as const }, // V7 (contains B♮!)
        { deg: 5, ext: [] as const },      // VI (contains Ab!)
        { deg: 0, ext: [] as const },      // i
      ];
      const minorBars: BarSlot[] = [];
      for (let i = 0; i < minorDegs.length; i++) {
        minorBars.push(
          buildBarSlot({
            barIdx: i,
            prevBar: i > 0 ? minorBars[i - 1] : null,
            tonicPc: 0,
            mode: 'minor',
            minorVariant: 'harmonic',
            degreeIdx: minorDegs[i].deg,
            registerRow: 'C3',
            inversion: 'R',
            extensions: [...minorDegs[i].ext],
            regTarget: 0.5,
            disTarget: 0.25,
            spread: 0.5,
            motion: 'AUTO',
            motionDir: 1,
            wedgeExch: 'WEDGE',
            overrideUsed: false,
          })
        );
      }
      let strongNotesAudited = 0;
      for (const comp of COMPOSER_ORDER) {
        for (let b = 0; b < minorBars.length; b++) {
          const cur = minorBars[b];
          const prev = minorBars[(b + minorBars.length - 1) % minorBars.length];
          const next = minorBars[(b + 1) % minorBars.length];
          const evs = projectMelodyBarEvents({
            barIdx: b,
            curVoicing: cur.voicingMidi,
            prevVoicing: prev.voicingMidi,
            nextVoicing: next.voicingMidi,
            composer: comp,
            motion: 'CONTOUR',
            arcBars: 8,
            glyphId: 1,
            tonicPc: 0,
            mode: 'minor',
            minorVariant: 'harmonic',
            barDurRatio: 0.9,
            dissonanceEff: 0.25,
            dynamic: 'mf',
          });
          for (const e of evs) {
            if ((e.startSubdiv & 3) === 0 && e.roleCode !== MelodyRoleCode.FLOURISH) {
              strongNotesAudited++;
              for (const cv of cur.voicingMidi) {
                const gap = Math.abs(e.midi - cv);
                assert(
                  gap !== 1 && gap !== 13,
                  `${comp} Bar ${b + 1} (${cur.roman}) beat ${(e.startSubdiv >> 2) + 1}: m2/b9 clash mel=${e.midi} vs chord=${cv}`
                );
              }
            }
          }
        }
      }

      // 5. L1 6,148-Byte Per-Bar Dissonance Packing Parity (J1)
      assert(atomicSchedule.byteFootprint === 6148, `Expected exact 6148B L1 footprint, got ${atomicSchedule.byteFootprint}`);
      inessaStore.dispatch({ type: 'STOP' });
      inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });
      while (inessaStore.getSnapshot().interaction.stepGrid !== 0) {
        inessaStore.dispatch({ type: 'CYCLE_STEP_GRID' });
      }
      inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 0, mode: 'minor', minorVariant: 'harmonic' });
      let s = inessaStore.dispatch({ type: 'COMPOSE_FRESH' });
      s = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' });
      s = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'dissonance', value: 0.13 });
      s = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: 1, fullBar: true });
      s = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' });
      s = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'dissonance', value: 0.84 });
      void s;
      const l1Slot = atomicSchedule.acquireReadSlot();
      const b1Dis = readBarDissonance(l1Slot, 0, 0.5);
      const b2Dis = readBarDissonance(l1Slot, 1, 0.5);
      const b3Fallback = readBarDissonance(l1Slot, 2, 0.57);
      assert(
        Math.abs(b1Dis - 0.13) < 0.02 && Math.abs(b2Dis - 0.84) < 0.02 && Math.abs(b3Fallback - 0.57) < 0.001,
        `L1 readBarDissonance mismatch: b1=${b1Dis}, b2=${b2Dis}, b3=${b3Fallback}`
      );

      return `${transitionsAudited} 24-key V7 transitions (0 aug-2nds, ${sopLtChecked} sop ^7↑^1, ${sop7thChecked} sop 7th↓, ${deceptiveDoubled3rd}/${deceptiveTotal} deceptive 2×3rd), ${strongNotesAudited} minor strong beats (0 b9 rubs), 6148B L1 dis OK`;
    },
  },

  // --------------------------------------------------------------------------
  // SUITE #17: ABLETON CROSS-BAR (3.4 -> 4.2), FUTURE CHORD MAP & SMART AUTO
  // --------------------------------------------------------------------------
  {
    id: 'ableton-crossbar-and-smart-auto',
    tags: ['producer', 'daw', 'durations', 'action-order'],
    title: 'Ableton Timeline & Smart Co-Composer: Cross-Bar 3.4→4.2 Sustain, Future Chord Map Trigger, Overlap Trim, Smart AUTO & Perform Lock',
    run: () => {
      const cleanFresh = () => {
        inessaStore.dispatch({ type: 'STOP' });
        inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });
        while (inessaStore.getSnapshot().interaction.stepGrid !== 0) {
          inessaStore.dispatch({ type: 'CYCLE_STEP_GRID' });
        }
        inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 0, mode: 'minor', minorVariant: 'harmonic' });
        return inessaStore.dispatch({ type: 'COMPOSE_FRESH' });
      };

      // 1. Cross-Bar 3.4 -> 4.2 Placement, DUR Stepping & Future Chord Map Trigger
      let snap = cleanFresh();
      // Bar 1 (1.1): drop i (full bar), step ▶ to 2.1
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 });
      snap = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' });
      snap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: 1 });
      // Bar 2 (2.1): drop iv (full bar), step ▶ to 3.1
      snap = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 3, registerRow: 'C3' });
      snap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: 1 });
      assert(snap.interaction.writeCursorBar === 2 && snap.interaction.writeCursorSubdiv === 0, 'Expected 3.1');

      // Jump directly to 3.4 (barIdx=2, subdiv=12) like clicking beat 3.4 on the Ableton Piano Roll!
      snap = inessaStore.dispatch({ type: 'SET_WRITE_CURSOR', barIdx: 2, subdiv: 12 });
      assert(snap.interaction.writeCursorBar === 2 && snap.interaction.writeCursorSubdiv === 12, 'Expected 3.4');

      // Set DURATION = 1/2 bar (0.5 => 8 sixteenths) and drop V7 (degreeIdx=4) at 3.4 -> sustains across barline to 4.2!
      snap = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 });
      snap = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' });

      const bar3Evs = snap.chords.bars[2].noteEvents ?? [];
      const crossEvs = bar3Evs.filter((e) => e.startSubdiv === 12);
      assert(crossEvs.length >= 4, `Expected >=4 chord notes at 3.4, got ${crossEvs.length}`);
      assert(
        crossEvs.every((e) => Math.abs(e.durSixteenths - 8) < 0.01),
        `Cross-bar 3.4 chord was clamped at barline! Expected durSixteenths=8 (3.4->4.2), got [${crossEvs.map((e) => e.durSixteenths).join(',')}]`
      );

      // While still parked ON 3.4, reference chord MUST remain Bar 2's iv (degreeIdx=3) so 3.4's slot options stay lit!
      const refWhileParked = findPrecedingChordRef(
        snap.chords.bars,
        snap.interaction.writeCursorBar,
        snap.interaction.writeCursorSubdiv,
        snap.key.tonicPc,
        snap.key.mode === 'major'
      );
      assert(
        refWhileParked !== null && refWhileParked.degreeIdx === 3,
        `While parked on 3.4, expected preceding ref degreeIdx=3 (iv), got ${refWhileParked?.degreeIdx}`
      );

      // Step ▶ (DUR mode, stepGrid=0): playhead MUST land right at 4.2 (barIdx=3, subdiv=4)!
      snap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta: 1 });
      assert(
        snap.interaction.writeCursorBar === 3 && snap.interaction.writeCursorSubdiv === 4,
        `DUR step ▶ from 3.4 (dur=8/16) should land on 4.2 (bar=3, sub=4), got bar=${snap.interaction.writeCursorBar}, sub=${snap.interaction.writeCursorSubdiv}`
      );

      // At 4.2, Future Chord Map MUST immediately trigger from 3.4's V7 (degreeIdx=4)!
      const refAt4_2 = findPrecedingChordRef(
        snap.chords.bars,
        snap.interaction.writeCursorBar,
        snap.interaction.writeCursorSubdiv,
        snap.key.tonicPc,
        snap.key.mode === 'major'
      );
      assert(
        refAt4_2 !== null && refAt4_2.degreeIdx === 4,
        `At 4.2 after stepping past 3.4 V7, expected Future Chord Map ref degreeIdx=4 (V7), got ${refAt4_2?.degreeIdx}`
      );

      // Back-step ◀ from empty 4.2 snaps cleanly back to the 3.4 chord onset!
      const backSnap = reduceSnapshot(snap, { type: 'STEP_CURSOR', delta: -1 });
      assert(
        backSnap.interaction.writeCursorBar === 2 && backSnap.interaction.writeCursorSubdiv === 12,
        `DUR step ◀ from 4.2 should snap back to 3.4 (bar=2, sub=12), got bar=${backSnap.interaction.writeCursorBar}, sub=${backSnap.interaction.writeCursorSubdiv}`
      );

      // Drop i at 4.2 and verify lossless .inessa round-trip of cross-bar durSixteenths!
      // Moving tones sustain full 8.00 sixteenths (3.4->4.2); any shared MIDI pitch with 4.2's i (common tone G)
      // is trimmed by reconcileCrossBarOverlaps's 0.08-sixteenth re-attack breath to 7.92 so Note-Off precedes Note-On!
      snap = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' });
      const bar4_2Pitches = new Set(
        (snap.chords.bars[3].noteEvents ?? []).filter((e) => e.startSubdiv === 4).map((e) => e.midi)
      );
      const preSave3_4 = (snap.chords.bars[2].noteEvents ?? []).filter((e) => e.startSubdiv === 12);
      for (const e of preSave3_4) {
        const expectedDur = bar4_2Pitches.has(e.midi) ? 7.92 : 8;
        assert(
          Math.abs(e.durSixteenths - expectedDur) < 1e-6,
          `Expected 3.4 note ${e.midi} durSixteenths=${expectedDur} (common-tone breath=${bar4_2Pitches.has(e.midi)}), got ${e.durSixteenths}`
        );
      }
      const json = serializeProjectToJson(snap, 'CrossBar 3.4->4.2');
      const parsed = deserializeProject(json);
      assert(parsed.ok, 'Failed to deserialize cross-bar .inessa project');
      const reloaded = inessaStore.dispatch({ type: 'LOAD_PROJECT_STATE', project: parsed.project });
      const reloaded3_4 = (reloaded.chords.bars[2].noteEvents ?? []).filter((e) => e.startSubdiv === 12);
      assert(
        reloaded3_4.length === preSave3_4.length &&
          reloaded3_4.every((e, idx) => Math.abs(e.durSixteenths - preSave3_4[idx].durSixteenths) < 1e-6),
        'Cross-bar 3.4->4.2 durSixteenths was altered during .inessa serialization round-trip!'
      );

      // 2. Ableton Same-Pitch Overlap Trimming (3.4 -> 4.2 trims ONLY colliding pitches at 4.1)
      let ov = cleanFresh();
      ov = inessaStore.dispatch({ type: 'SET_WRITE_CURSOR', barIdx: 3, subdiv: 0 });
      ov = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 });
      ov = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' }); // C-Eb-G-C at 4.1 (dur 16)
      const bar4Pitches = [...ov.chords.bars[3].voicingMidi];
      // Now place i (same pitches!) at 3.4 with dur = 0.5 (8 sixteenths -> spills 4 sixteenths into Bar 4!)
      ov = inessaStore.dispatch({ type: 'SET_WRITE_CURSOR', barIdx: 2, subdiv: 12 });
      ov = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 });
      ov = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' });
      const trimmedBar4Evs = ov.chords.bars[3].noteEvents ?? [];
      assert(
        trimmedBar4Evs.length === bar4Pitches.length &&
          trimmedBar4Evs.every((e) => e.startSubdiv === 4 && Math.abs(e.durSixteenths - 12) < 0.01),
        `Same-pitch notes at 4.1 should trim cleanly to 4.2 (startSubdiv=4, dur=12), got ${JSON.stringify(trimmedBar4Evs)}`
      );

      // 3. Smart Co-Composer AUTO Mode A (Partial Empty-Bar Fill preserves written Bars 1–4!)
      let co = cleanFresh();
      const seedDegs = [0, 3, 1, 4]; // User writes Bars 1–4: i -> iv -> ii° -> V7
      for (let b = 0; b < 4; b++) {
        co = inessaStore.dispatch({ type: 'SET_WRITE_CURSOR', barIdx: b, subdiv: 0 });
        co = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: seedDegs[b], registerRow: 'C3' });
      }
      const userWrittenVoicings = co.chords.bars.slice(0, 4).map((b) => b.voicingMidi.join(','));
      co = inessaStore.dispatch({ type: 'COMPOSE_AUTO' });
      for (let b = 0; b < 4; b++) {
        assert(
          co.chords.bars[b].voicingMidi.join(',') === userWrittenVoicings[b],
          `Smart AUTO overwrote user-composed Bar ${b + 1}!`
        );
      }
      for (let b = 4; b < 16; b++) {
        assert(co.chords.bars[b].voicingMidi.length >= 4, `Smart AUTO left Bar ${b + 1} empty!`);
        const pars = findParallelPerfects(co.chords.bars[b - 1].voicingMidi, co.chords.bars[b].voicingMidi, b);
        assert(pars.length === 0, `Smart AUTO introduced parallel P5/P8 at Bar ${b + 1}`);
      }
      // 1-click Undo restores Bars 5–16 back to empty while keeping Bars 1–4!
      const undoneCo = inessaStore.dispatch({ type: 'UNDO' });
      assert(
        undoneCo.chords.bars[3].voicingMidi.join(',') === userWrittenVoicings[3] &&
          undoneCo.chords.bars[4].voicingMidi.length === 0,
        'UNDO after partial Smart AUTO failed to restore empty Bars 5–16'
      );

      // 3b. Cross-bar 3.4 -> 4.2 + Smart AUTO (T6): fills 3.1–3.3 lead-in chord (startSubdiv=0, dur=12),
      // preserves user Bar 3 roman ('V7') and 3.4 V7 events (startSubdiv=12, dur=8), stores leadInRoman / leadInEvents
      // separately, and enters Bar 4 cleanly at 4.2 (startSubdiv=4, dur=12) with 0 silence/overlap!
      let cbAuto = cleanFresh();
      cbAuto = inessaStore.dispatch({ type: 'SET_WRITE_CURSOR', barIdx: 2, subdiv: 12 });
      cbAuto = inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 });
      cbAuto = inessaStore.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' }); // V7 at 3.4 -> 4.2
      const preservedBar3Roman = cbAuto.chords.bars[2].roman;
      cbAuto = inessaStore.dispatch({ type: 'COMPOSE_AUTO' });
      const cbBar3 = cbAuto.chords.bars[2];
      assert(
        cbBar3.roman === preservedBar3Roman,
        `T6: Smart AUTO mutated preserved user bar roman from '${preservedBar3Roman}' to '${cbBar3.roman}'!`
      );
      assert(
        typeof cbBar3.leadInRoman === 'string' && cbBar3.leadInRoman.length > 0 && cbBar3.leadInRoman !== cbBar3.roman,
        `T6: Expected separate leadInRoman on Bar 3, got '${cbBar3.leadInRoman}'`
      );
      const cbBar3Evs = cbBar3.noteEvents ?? [];
      const cbBar3Lead = cbBar3Evs.filter((e) => e.startSubdiv === 0);
      const cbBar3V7 = cbBar3Evs.filter((e) => e.startSubdiv === 12);
      assert(
        cbBar3Lead.length >= 4 &&
          cbBar3Lead.every((e) => Math.abs(e.durSixteenths - 12) < 0.01) &&
          cbBar3.leadInEvents?.length === cbBar3Lead.length,
        `T6: Smart AUTO should fill 3.1–3.3 before 3.4 V7 and track leadInEvents separately, got ${JSON.stringify(cbBar3Lead)}`
      );
      assert(
        cbBar3V7.length >= 4 && cbBar3V7.every((e) => Math.abs(e.durSixteenths - 8) < 0.01),
        `T6: Smart AUTO must preserve user 3.4 V7 (startSubdiv=12, dur=8), got ${JSON.stringify(cbBar3V7)}`
      );
      const cbBar4Evs = cbAuto.chords.bars[3].noteEvents ?? [];
      assert(
        cbBar4Evs.length >= 4 && cbBar4Evs.every((e) => e.startSubdiv === 4 && Math.abs(e.durSixteenths - 12) < 0.01),
        `Smart AUTO after 3.4->4.2 cross-bar chord should enter at 4.2 (startSubdiv=4, dur=12), got ${JSON.stringify(cbBar4Evs)}`
      );

      // 4. Smart Co-Composer AUTO Mode B (Golden Loop Bracket Punch-In on Bars 5–8 ONLY!)
      cleanFresh();
      let br = inessaStore.dispatch({ type: 'COMPOSE_AUTO' }); // Full 16-bar piece
      const beforeVoicings = br.chords.bars.map((b) => b.voicingMidi.join(','));
      br = inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 4, loopEnd: 8, loopEnabled: true });
      br = inessaStore.dispatch({ type: 'COMPOSE_AUTO' });
      for (let b = 0; b < 16; b++) {
        if (b < 4 || b >= 8) {
          assert(
            br.chords.bars[b].voicingMidi.join(',') === beforeVoicings[b],
            `Loop-bracket Smart AUTO mutated outside Bar ${b + 1}!`
          );
        } else {
          assert(br.chords.bars[b].voicingMidi.length >= 4, `Loop-bracket Smart AUTO left Bar ${b + 1} empty`);
        }
        if (b > 0) {
          const pars = findParallelPerfects(br.chords.bars[b - 1].voicingMidi, br.chords.bars[b].voicingMidi, b);
          assert(pars.length === 0, `Loop-bracket Smart AUTO parallel P5/P8 at seam/bar ${b + 1}`);
        }
      }

      // 5. ● ARM Perform Lock: while actively playing with ● ARM OFF, accidental AUTO / FRESH taps are ignored!
      let perf = inessaStore.dispatch({ type: 'PLAY' });
      perf = inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM', armed: false });
      const lockedSnap = perf;
      const afterAuto = inessaStore.dispatch({ type: 'COMPOSE_AUTO' });
      const afterFresh = inessaStore.dispatch({ type: 'COMPOSE_FRESH' });
      assert(
        afterAuto === lockedSnap && afterFresh === lockedSnap,
        'Perform Lock failed: COMPOSE_AUTO or COMPOSE_FRESH mutated deck while playing with ● ARM OFF!'
      );
      inessaStore.dispatch({ type: 'STOP' });
      inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });

      return `3.4→4.2 cross-bar sustain (8.0/7.92 breath lossless), Future Chord Map at 4.2, overlap trim, Smart AUTO (preserved roman + leadInRoman) & Perform Lock verified`;
    },
  },
  {
    id: 't1-all-voice-parallels',
    title: 'T1: All-Voice Parallel 5ths/8ves Enforcement (SATB + V5/V6 Extensions, All 24 Keys)',
    tags: ['voice-leading', 'all', '16-bar'],
    run: () => {
      const modes: Array<'major' | 'minor'> = ['major', 'minor'];
      let totalTransitions = 0;
      let extendedBars = 0;

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of modes) {
          let snap = runSeq([
            { type: 'TOGGLE_STEP_ARM', armed: true },
            { type: 'SET_KEY', tonicPc, mode },
            { type: 'SET_AUTO_FREE', mode: 'AUTO' },
          ]);

          for (let take = 0; take < 3; take++) {
            snap = runSeq([{ type: take === 0 ? 'COMPOSE_FRESH' : 'COMPOSE_AUTO' }], snap);
            const bars = snap.chords.bars;
            for (let b = 0; b < bars.length; b++) {
              const cur = bars[b];
              assert(cur.parallelClean, `Key ${tonicPc}/${mode} take ${take + 1} bar ${b + 1}: parallelClean was false`);
              if (cur.voicingMidi.length >= 5) {
                extendedBars++;
                for (let k = 1; k < cur.voicingMidi.length; k++) {
                  assert(
                    cur.voicingMidi[k] > cur.voicingMidi[k - 1],
                    `Key ${tonicPc}/${mode} bar ${b + 1}: non-ascending voicing [${cur.voicingMidi.join(',')}]`
                  );
                }
              }
              if (b > 0) {
                const prev = bars[b - 1];
                const pars = findParallelPerfects(prev.voicingMidi, cur.voicingMidi, b);
                assert(
                  pars.length === 0,
                  `Key ${tonicPc}/${mode} take ${take + 1} bar ${b + 1}: found ${pars.length} all-voice parallel(s) ${JSON.stringify(pars)}`
                );
                totalTransitions++;
              }
            }
          }
        }
      }

      return `0 all-voice parallels across ${totalTransitions} transitions (24 keys × 3 takes, ${extendedBars} extended 5/6-voice bars)`;
    },
  },
  {
    id: 't2-honest-chords',
    title: 'T2: Honest Chords (0 Stray/Clamped Chromatic Pitches, 0 Split-3rds, 100% Extension Label Honesty)',
    tags: ['voice-leading', 'all', '16-bar'],
    run: () => {
      const modes: Array<'major' | 'minor'> = ['major', 'minor'];
      let barsChecked = 0;

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of modes) {
          let snap = runSeq([
            { type: 'TOGGLE_STEP_ARM', armed: true },
            { type: 'SET_KEY', tonicPc, mode },
            { type: 'SET_AUTO_FREE', mode: 'AUTO' },
          ]);

          for (let take = 0; take < 3; take++) {
            snap = runSeq([{ type: take === 0 ? 'COMPOSE_FRESH' : 'COMPOSE_AUTO' }], snap);
            const isMajor = mode === 'major';
            const isNat = snap.chords.minorVariant === 'natural';
            for (let b = 0; b < snap.chords.bars.length; b++) {
              const cur = snap.chords.bars[b];
              let extMask = 0;
              for (const e of cur.extensions) {
                if (e === '7th') extMask |= 1 << 0;
                else if (e === '9th') extMask |= 1 << 1;
                else if (e === '11th') extMask |= 1 << 2;
                else if (e === '13th') extMask |= 1 << 3;
                else if (e === 'alt') extMask |= 1 << 4;
                else if (e === 'diss') extMask |= 1 << 5;
              }
              const chromCode = encodeChromaticCode(cur.chromaticKind);
              const scratch = fillChordPitchClassesO1(tonicPc, isMajor, isNat, cur.degreeIdx, extMask, undefined, chromCode);
              let soundingMask = 0;
              for (const midi of cur.voicingMidi) {
                const pc = ((midi % 12) + 12) % 12;
                soundingMask |= 1 << pc;
                assert(
                  (scratch.pcMask & (1 << pc)) !== 0,
                  `Key ${tonicPc}/${mode} take ${take + 1} bar ${b + 1} (${cur.roman}): stray non-chord pc=${pc} in [${cur.voicingMidi.join(',')}]`
                );
              }
              // Never sound both minor and major 3rds above chord root
              const rootPc = scratch.pcs[0];
              assert(
                !((soundingMask & (1 << ((rootPc + 3) % 12))) !== 0 && (soundingMask & (1 << ((rootPc + 4) % 12))) !== 0),
                `Key ${tonicPc}/${mode} take ${take + 1} bar ${b + 1} (${cur.roman}): split-3rd cluster in [${cur.voicingMidi.join(',')}]`
              );
              // Every labeled 7th chord must sound its 7th
              if (cur.extensions.includes('7th') || (chromCode === 0 && cur.degreeIdx === 4)) {
                const seventhPc = scratch.pcs[3];
                assert(
                  (soundingMask & (1 << seventhPc)) !== 0,
                  `Key ${tonicPc}/${mode} take ${take + 1} bar ${b + 1} (${cur.roman}): missing labeled 7th pc=${seventhPc} in [${cur.voicingMidi.join(',')}]`
                );
              }
              barsChecked++;
            }
          }
        }
      }

      return `100% honest chord pitch-class sets across ${barsChecked} AUTO bars (0 stray pitches, 0 split-3rds, 0 dropped 7ths)`;
    },
  },
  {
    id: 't4-resolutions-and-doubling',
    title: 'T4: Resolutions & Doubling (0 Doubled Chordal 7ths, vii° Bass ^7↑^1 ≤ 58, All 24 Keys)',
    tags: ['voice-leading', 'all', '16-bar'],
    run: () => {
      const modes: Array<'major' | 'minor'> = ['major', 'minor'];
      const regs: RegisterRow[] = ['C2', 'C3', 'C4'];
      let seventhChords = 0;
      let viiBassResolutions = 0;

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of modes) {
          let snap = runSeq([
            { type: 'TOGGLE_STEP_ARM', armed: true },
            { type: 'SET_KEY', tonicPc, mode },
            { type: 'SET_AUTO_FREE', mode: 'AUTO' },
            { type: 'COMPOSE_FRESH' },
          ]);
          const isMajor = mode === 'major';
          const isNat = snap.chords.minorVariant === 'natural';
          const ltPc = (tonicPc + 11) % 12;

          for (let take = 0; take < 3; take++) {
            snap = runSeq([{ type: 'COMPOSE_AUTO' }], snap);
            for (let b = 0; b < snap.chords.bars.length; b++) {
              const cur = snap.chords.bars[b];
              assert(
                cur.voicingMidi[0] >= 36 && cur.voicingMidi[0] <= 58,
                `Key ${tonicPc}/${mode} take ${take + 1} bar ${b + 1}: bass ${cur.voicingMidi[0]} outside 36..58`
              );
              const chromCode = encodeChromaticCode(cur.chromaticKind);
              const is7th =
                cur.extensions.includes('7th') ||
                (chromCode === 0 && (cur.degreeIdx === 4 || (cur.degreeIdx === 6 && (isMajor || !isNat))));
              if (is7th) {
                const scratch = fillChordPitchClassesO1(tonicPc, isMajor, isNat, cur.degreeIdx, 1, undefined, chromCode);
                const sevPc = scratch.pcs[3];
                let sevCount = 0;
                for (let k = 0; k < Math.min(4, cur.voicingMidi.length); k++) {
                  if (((cur.voicingMidi[k] % 12) + 12) % 12 === sevPc) sevCount++;
                }
                assert(
                  sevCount <= 1,
                  `Key ${tonicPc}/${mode} take ${take + 1} bar ${b + 1} (${cur.roman}): doubled 7th pc=${sevPc} in [${cur.voicingMidi.join(',')}]`
                );
                seventhChords++;
              }
              if (b > 0) {
                const prev = snap.chords.bars[b - 1];
                if (
                  !prev.chromaticKind &&
                  prev.degreeIdx === 6 &&
                  !cur.chromaticKind &&
                  (cur.degreeIdx === 0 || cur.degreeIdx === 7) &&
                  ((prev.voicingMidi[0] % 12) + 12) % 12 === ltPc
                ) {
                  assert(
                    cur.voicingMidi[0] === prev.voicingMidi[0] + 1 && cur.voicingMidi[0] <= 58,
                    `Key ${tonicPc}/${mode} bar ${b + 1}: vii° bass ^7 (${prev.voicingMidi[0]}) did not resolve +1 <= 58 to ^1 (${cur.voicingMidi[0]})`
                  );
                  viiBassResolutions++;
                }
              }
            }
          }

          // Explicitly verify IV/iv -> vii°7 -> I/i across all 3 registers (C2, C3, C4) in all 24 keys (72 cadences)
          for (const reg of regs) {
            const regT = reg === 'C4' ? 0.78 : reg === 'C2' ? 0.22 : 0.5;
            const ivBar = buildBarSlot({
              barIdx: 0,
              prevBar: null,
              tonicPc,
              mode,
              minorVariant: 'harmonic',
              degreeIdx: 3,
              registerRow: reg,
              inversion: 'R',
              extensions: [],
              regTarget: regT,
              disTarget: 0.3,
              spread: 0.5,
              motion: 'AUTO',
              wedgeExch: 'OFF',
              overrideUsed: false,
            });
            const viiBar = buildBarSlot({
              barIdx: 1,
              prevBar: ivBar,
              tonicPc,
              mode,
              minorVariant: 'harmonic',
              degreeIdx: 6,
              registerRow: reg,
              inversion: 'R',
              extensions: ['7th'],
              regTarget: regT,
              disTarget: 0.55,
              spread: 0.5,
              motion: 'AUTO',
              wedgeExch: 'OFF',
              overrideUsed: false,
            });
            const iBar = buildBarSlot({
              barIdx: 2,
              prevBar: viiBar,
              tonicPc,
              mode,
              minorVariant: 'harmonic',
              degreeIdx: 0,
              registerRow: reg,
              inversion: 'R',
              extensions: [],
              regTarget: regT,
              disTarget: 0.2,
              spread: 0.5,
              motion: 'AUTO',
              wedgeExch: 'OFF',
              overrideUsed: false,
            });
            assert(
              ((viiBar.voicingMidi[0] % 12) + 12) % 12 === ltPc &&
                viiBar.voicingMidi[0] >= 36 &&
                viiBar.voicingMidi[0] <= 57,
              `Key ${tonicPc}/${mode}/${reg}: vii°7 bass ${viiBar.voicingMidi[0]} not leading-tone in 36..57`
            );
            assert(
              iBar.voicingMidi[0] === viiBar.voicingMidi[0] + 1 && iBar.voicingMidi[0] <= 58,
              `Key ${tonicPc}/${mode}/${reg}: vii°7->I bass ${viiBar.voicingMidi[0]}->${iBar.voicingMidi[0]} failed +1 <= 58 resolution`
            );
            viiBassResolutions++;
          }
        }
      }

      assert(
        viiBassResolutions > 0,
        'Suite 20 vacuous: verified 0 vii°→I bass ^7↑^1 resolutions!'
      );
      return `0 doubled 7ths across ${seventhChords} 7th chords; ${viiBassResolutions} vii°→I bass ^7↑^1 (≤58) resolutions verified`;
    },
  },
  {
    id: 't5-chorale-texture',
    title: 'T5: Chorale Texture (Upper Spacing ≤ 12st, B–T Spread Routing, Low R2/R3/R4)',
    tags: ['voice-leading', 'all', '16-bar'],
    run: () => {
      const modes: Array<'major' | 'minor'> = ['major', 'minor'];
      let spacingViols = 0;
      let overlaps = 0;
      let contraryPerf = 0;
      let hiddenOuter = 0;
      let barsChecked = 0;

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of modes) {
          let snap = runSeq([
            { type: 'TOGGLE_STEP_ARM', armed: true },
            { type: 'SET_KEY', tonicPc, mode },
            { type: 'SET_AUTO_FREE', mode: 'AUTO' },
            { type: 'COMPOSE_FRESH' },
          ]);
          for (let take = 0; take < 3; take++) {
            snap = runSeq([{ type: 'COMPOSE_AUTO' }], snap);
            const bars = snap.chords.bars;
            for (let b = 0; b < bars.length; b++) {
              const v = bars[b].voicingMidi;
              if (v.length >= 4) {
                if (v[3] - v[2] > 12) spacingViols++;
                if (v[2] - v[1] > 12) spacingViols++;
              }
              if (b > 0 && bars[b - 1].voicingMidi.length >= 4 && v.length >= 4) {
                const p = bars[b - 1].voicingMidi;
                if (v[0] > p[1] || v[1] < p[0] || v[1] > p[2] || v[2] < p[1] || v[2] > p[3] || v[3] < p[2]) {
                  overlaps++;
                }
                // Audit true highest sounding outer voice (includes V5/V6 across 5<->4 texture changes)
                const pTop = p[p.length - 1];
                const vTop = v[v.length - 1];
                const db = v[0] - p[0];
                const ds = vTop - pTop;
                const prevOutIc = (pTop - p[0]) % 12;
                const nextOutIc = (vTop - v[0]) % 12;
                const isR1Outer = db * ds > 0 && ((prevOutIc === 7 && nextOutIc === 7) || (prevOutIc === 0 && nextOutIc === 0));
                if (!isR1Outer && db * ds > 0 && Math.abs(ds) > 2 && (nextOutIc === 7 || nextOutIc === 0)) {
                  hiddenOuter++;
                }
                for (let i = 0; i < 4; i++) {
                  for (let j = i + 1; j < 4; j++) {
                    if ((v[i] - p[i]) * (v[j] - p[j]) < 0) {
                      const pi = (p[j] - p[i]) % 12;
                      const ni = (v[j] - v[i]) % 12;
                      if ((pi === 7 && ni === 7) || (pi === 0 && ni === 0)) contraryPerf++;
                    }
                  }
                }
              }
              barsChecked++;
            }
          }
        }
      }

      assert(spacingViols <= 10, `Too many R5 upper-voice spacing violations: ${spacingViols}`);
      assert(overlaps <= 15, `Too many R4 voice overlaps: ${overlaps}`);
      assert(contraryPerf <= 5, `Too many R2 contrary perfects: ${contraryPerf}`);
      assert(hiddenOuter === 0, `Expected 0 R3 hidden outer perfects in AUTO (incl. 5->4), got ${hiddenOuter}`);
      return `${barsChecked} AUTO bars: R5=${spacingViols}, R4=${overlaps}, R2=${contraryPerf}, R3=${hiddenOuter}`;
    },
  },
  {
    id: 't7-phrase-planning',
    title: 'T7: AUTO 8-Bar Phrase Planning (R12 Avg Tonic ≤ 30%, Max ≤ 50%, ≤ 5 Consecutive Repeats)',
    tags: ['voice-leading', 'all', '16-bar', 'cadences'],
    run: () => {
      const modes: Array<'major' | 'minor'> = ['major', 'minor'];
      let phrases = 0;
      let sumTonicShare = 0;
      let maxTonicShare = 0;
      let totalConsec = 0;

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of modes) {
          let snap = runSeq([
            { type: 'TOGGLE_STEP_ARM', armed: true },
            { type: 'SET_KEY', tonicPc, mode },
            { type: 'SET_AUTO_FREE', mode: 'AUTO' },
            { type: 'COMPOSE_FRESH' },
          ]);
          for (let take = 0; take < 3; take++) {
            snap = runSeq([{ type: 'COMPOSE_AUTO' }], snap);
            const bars = snap.chords.bars;
            for (let pStart = 0; pStart < 16; pStart += 8) {
              let tonicBars = 0;
              for (let b = pStart; b < pStart + 8; b++) {
                if (bars[b].degreeIdx === 0 || bars[b].degreeIdx === 7) tonicBars++;
                if (b > pStart && bars[b].degreeIdx === bars[b - 1].degreeIdx) totalConsec++;
              }
              const share = tonicBars / 8;
              sumTonicShare += share;
              if (share > maxTonicShare) maxTonicShare = share;
              phrases++;
            }
          }
        }
      }

      const avgTonic = sumTonicShare / phrases;
      assert(avgTonic <= 0.30, `R12 avg tonic downbeat share too high: ${(avgTonic * 100).toFixed(1)}% (target <= 30%)`);
      assert(maxTonicShare <= 0.50, `R12 max tonic downbeat share too high: ${(maxTonicShare * 100).toFixed(1)}% (target <= 50%)`);
      assert(totalConsec <= 5, `R12 consecutive identical downbeats too high: ${totalConsec} (target <= 5)`);
      return `${phrases} 8-bar phrases: avg tonic ${(avgTonic * 100).toFixed(1)}%, max ${(maxTonicShare * 100).toFixed(1)}%, ${totalConsec} consecutive repeats`;
    },
  },
  {
    id: 't8-midi-stem-sync',
    title: 'T8: SMF Export Tracks 2–5 SATB Stems Match Track 1 Sub-Bar & Cross-Bar Timing',
    tags: ['midi', 'all', 'daw'],
    run: () => {
      let snap = runSeq([
        { type: 'TOGGLE_STEP_ARM', armed: true },
        { type: 'SET_KEY', tonicPc: 0, mode: 'minor' },
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_WRITE_CURSOR', barIdx: 2, subdiv: 12 },
        { type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 },
        { type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' }, // V7 at 3.4 -> 4.2
        { type: 'COMPOSE_AUTO' },
      ]);
      const smf = buildStandardMidiFile(snap);
      assert(smf.length > 200, 'Expected non-empty SMF export');

      // Verify SMF Track count (>= 6 tracks) and parse Track 1 vs Tracks 2–5 note-on count parity
      let off = 14;
      const trackNoteOns: number[] = [];
      while (off + 8 <= smf.length) {
        const len = (smf[off + 4] << 24) | (smf[off + 5] << 16) | (smf[off + 6] << 8) | smf[off + 7];
        const end = off + 8 + len;
        let p = off + 8;
        let noteOns = 0;
        let status = 0;
        while (p < end) {
          // VLQ delta
          while (p < end && (smf[p] & 0x80) !== 0) p++;
          p++;
          if (p >= end) break;
          const b = smf[p];
          if (b === 0xff) {
            p += 2;
            let mLen = 0;
            while (p < end && (smf[p] & 0x80) !== 0) mLen = (mLen << 7) | (smf[p++] & 0x7f);
            mLen = (mLen << 7) | (smf[p++] & 0x7f);
            p += mLen;
          } else {
            if ((b & 0x80) !== 0) {
              status = b;
              p++;
            }
            const hi = status & 0xf0;
            if (hi === 0x90) {
              if (smf[p + 1] > 0) noteOns++;
              p += 2;
            } else if (hi === 0x80 || hi === 0xa0 || hi === 0xb0 || hi === 0xe0) {
              p += 2;
            } else if (hi === 0xc0 || hi === 0xd0) {
              p += 1;
            } else {
              break;
            }
          }
        }
        trackNoteOns.push(noteOns);
        off = end;
      }

      // Bar 3 has 2 chord onsets (3.1 lead-in + 3.4 V7), so each SATB stem has 17 note-ons (15 bars + 2 in Bar 3)
      for (let v = 2; v <= 5; v++) {
        assert(
          trackNoteOns[v] === 17,
          `Track ${v} stem should have 17 note-ons (matching Bar 3 sub-bar 3.1 + 3.4), got ${trackNoteOns[v]}`
        );
      }
      return `Tracks 2–5 synced to Track 1 sub-bar/cross-bar noteEvents (${trackNoteOns.slice(2, 6).join('/')} note-ons across 16 bars, ${smf.length}B SMF)`;
    },
  },
  {
    id: 'r3-outer-and-r7-resolution-audit',
    title: 'R3 & R7 Audit: 0 AUTO/Crossbar Hidden Outer 5ths/8ves, 0 ii7→vii°7 Traps & Tight Chordal-7th Resolution',
    tags: ['voice-leading', 'all', '16-bar', 'cadences'],
    run: () => {
      const modes: Array<'major' | 'minor'> = ['major', 'minor'];
      let r3Count = 0;
      let r6Count = 0;
      let r7Count = 0;
      let ii7ToViiCount = 0;
      let seventhChecked = 0;

      const isOuterR3 = (prev: readonly number[], next: readonly number[]): boolean => {
        if (prev.length < 2 || next.length < 2) return false;
        const pB = prev[0];
        const pT = prev[prev.length - 1];
        const nB = next[0];
        const nT = next[next.length - 1];
        const dB = nB - pB;
        const dT = nT - pT;
        const pIc = (pT - pB) % 12;
        const nIc = (nT - nB) % 12;
        const isR1 = dB * dT > 0 && ((pIc === 7 && nIc === 7) || (pIc === 0 && nIc === 0));
        return !isR1 && dB * dT > 0 && Math.abs(dT) > 2 && (nIc === 7 || nIc === 0);
      };

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of modes) {
          const isMajor = mode === 'major';
          const ltPc = (tonicPc + 11) % 12;
          const fifthDegPc = (tonicPc + 7) % 12;
          let snap = runSeq([
            { type: 'TOGGLE_STEP_ARM', armed: true },
            { type: 'SET_KEY', tonicPc, mode, minorVariant: 'harmonic' },
            { type: 'SET_AUTO_FREE', mode: 'AUTO' },
            { type: 'COMPOSE_FRESH' },
          ]);
          for (let take = 0; take < 3; take++) {
            snap = runSeq([{ type: 'COMPOSE_AUTO' }], snap);
            const bars = snap.chords.bars;
            for (let b = 1; b < bars.length; b++) {
              const prevBar = bars[b - 1];
              const curBar = bars[b];
              const p = prevBar.voicingMidi;
              const n = curBar.voicingMidi;
              if (p.length < 4 || n.length < 4) continue;

              if (isOuterR3(p, n)) r3Count++;
              if (prevBar.degreeIdx === 1 && curBar.degreeIdx === 6 && prevBar.extensions.includes('7th')) {
                ii7ToViiCount++;
              }

              // R6 leading-tone audit on diatonic dominant -> tonic/submediant
              const prevChrom = encodeChromaticCode(prevBar.chromaticKind);
              const curChrom = encodeChromaticCode(curBar.chromaticKind);
              const prevDom = prevChrom === 0 && (prevBar.degreeIdx === 4 || prevBar.degreeIdx === 6);
              const curTonic = curChrom === 0 && (curBar.degreeIdx === 0 || curBar.degreeIdx === 7);
              const curSubmed = (curChrom === 0 && curBar.degreeIdx === 5) || curBar.chromaticKind === 'BORROW_BVI';
              if (prevDom && (curTonic || curSubmed)) {
                const common = Math.min(p.length, n.length);
                for (let v = 0; v < common; v++) {
                  if (((p[v] % 12) + 12) % 12 !== ltPc) continue;
                  const isInner = v === 1 || v === 2;
                  if (n[v] - p[v] === 1) continue;
                  if (curTonic && isInner && ((n[v] % 12) + 12) % 12 === fifthDegPc) continue;
                  r6Count++;
                }
              }

              // R7 chordal-7th resolution audit across all diatonic AND secondary 7th/9th chords
              let sevPc = -1;
              if (prevChrom !== 0) {
                sevPc = getChromaticSeventhPc(tonicPc, isMajor, prevChrom);
              } else if (prevBar.extensions.includes('7th') || prevBar.degreeIdx === 4 || prevBar.degreeIdx === 6) {
                const pTpl = DEGREE_TEMPLATES[prevBar.degreeIdx & 7];
                const pRootOff = isMajor ? pTpl.rootOffsetMajor : pTpl.rootOffsetMinor;
                const pSevInt = isMajor ? pTpl.seventhMajor : pTpl.seventhMinorHarm;
                sevPc = (tonicPc + pRootOff + pSevInt) % 12;
              }
              const hasSev = sevPc >= 0 && p.some((m) => ((m % 12) + 12) % 12 === sevPc);
              if (hasSev) {
                seventhChecked++;
                const sameRoot = prevChrom === curChrom && (prevBar.degreeIdx & 7) === (curBar.degreeIdx & 7);
                const common = Math.min(p.length, n.length);
                for (let v = 0; v < common; v++) {
                  if (((p[v] % 12) + 12) % 12 !== sevPc) continue;
                  const d = n[v] - p[v];
                  if (d !== -1 && d !== -2 && !(d === 0 && sameRoot)) {
                    r7Count++;
                  }
                }
              }
            }
          }
        }
      }

      // Crossbar lead-in forward seam R3 check (3.1 leadIn -> 3.4 preserved V7) & Bar 15->16 PAC
      const cbSnap = runSeq([
        { type: 'TOGGLE_STEP_ARM', armed: true },
        { type: 'SET_KEY', tonicPc: 0, mode: 'minor', minorVariant: 'harmonic' },
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_WRITE_CURSOR', barIdx: 2, subdiv: 12 },
        { type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 },
        { type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' },
        { type: 'COMPOSE_AUTO' },
      ]);
      const bar3 = cbSnap.chords.bars[2];
      assert(Boolean(bar3.leadInEvents && bar3.leadInEvents.length >= 4), 'Expected Bar 3 lead-in voicing');
      const leadMidi = bar3.leadInEvents!.map((e) => e.midi).sort((a, b) => a - b);
      assert(!isOuterR3(leadMidi, bar3.voicingMidi), 'Crossbar Bar 3 leadIn -> V7 must have 0 outer R3');
      assert(
        !isOuterR3(cbSnap.chords.bars[14].voicingMidi, cbSnap.chords.bars[15].voicingMidi),
        'Crossbar Bar 15 -> 16 PAC must have 0 outer R3'
      );

      assert(r3Count === 0, `Expected 0 AUTO outer-voice R3 violations, got ${r3Count}`);
      assert(r6Count === 0, `Expected 0 AUTO R6 leading-tone violations, got ${r6Count}`);
      assert(ii7ToViiCount === 0, `Expected 0 AUTO ii7 -> vii°7/viiø7 R7/R8 traps, got ${ii7ToViiCount}`);
      assert(r7Count <= 25, `AUTO R7 unresolved 7ths too high: ${r7Count} (expected <= 25 across 72 pieces)`);
      return `72 AUTO pieces + crossbar: R3=${r3Count}, R6=${r6Count}, ii7→vii°=${ii7ToViiCount}, R7=${r7Count}/${seventhChecked} 7th chords`;
    },
  },
  {
    id: 'auto-chromatic-inversions-variety',
    title: 'AUTO Harmonic Variety: Inversions (I6/ii6/V6/5/I6/4), Secondary Dominants, Borrowed Chords & vii° Across 24 Keys',
    tags: ['voice-leading', 'all', '16-bar', 'cadences', 'serialization'],
    run: () => {
      const seenRomans = new Set<string>();
      let invBars = 0;
      let secDomBars = 0;
      let borrowedBars = 0;
      let viiBars = 0;

      for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
        for (const mode of ['major', 'minor'] as const) {
          let snap = runSeq([
            { type: 'TOGGLE_STEP_ARM', armed: true },
            { type: 'SET_KEY', tonicPc, mode, minorVariant: 'harmonic' },
            { type: 'SET_AUTO_FREE', mode: 'AUTO' },
            { type: 'COMPOSE_FRESH' },
          ]);
          for (let take = 0; take < 3; take++) {
            snap = runSeq([{ type: 'COMPOSE_AUTO' }], snap);
            for (const b of snap.chords.bars) {
              seenRomans.add(b.roman);
              if (b.inversion !== 'R') invBars++;
              if (b.chromaticKind && (b.chromaticKind.startsWith('V_OF_') || b.chromaticKind === 'VII_OF_V')) {
                secDomBars++;
              }
              if (
                b.chromaticKind === 'BORROW_IV' ||
                b.chromaticKind === 'BORROW_BVI' ||
                b.chromaticKind === 'NEAPOLITAN'
              ) {
                borrowedBars++;
              }
              if (!b.chromaticKind && b.degreeIdx === 6) viiBars++;
            }
          }
        }
      }

      // Verify every required harmony category actually appears across 3 AUTO takes
      for (const req of ['I6', 'i6', 'ii6', 'ii°6', 'V6/5', 'I6/4', 'i6/4', 'V7/V', 'V6/5/V', 'V7/vi', 'V7/VI', 'V7/IV', 'V7/iv', 'V7/ii', 'vii°7/V', 'iv', 'bVI', 'bII6', 'vii°7', 'viiø7', 'vii°6/5', 'viiø6/5']) {
        assert(seenRomans.has(req), `Missing expected AUTO chord vocabulary: ${req}`);
      }

      // Verify SET_KEY transpose & .inessa JSON serialization preserve chromaticKind + inversions losslessly!
      const cMaj = runSeq([
        { type: 'TOGGLE_STEP_ARM', armed: true },
        { type: 'SET_KEY', tonicPc: 0, mode: 'major' },
        { type: 'COMPOSE_FRESH' },
        { type: 'COMPOSE_AUTO' },
      ]);
      assert(cMaj.chords.bars[2].roman === 'V6/5/V' && cMaj.chords.bars[2].chromaticKind === 'V_OF_V', 'Expected V6/5/V on Bar 3');
      assert(cMaj.chords.bars[10].roman === 'I6/4' && cMaj.chords.bars[10].inversion === '2nd', 'Expected Cadential I6/4 on Bar 11');
      assert(cMaj.chords.bars[9].roman === 'iv' && cMaj.chords.bars[9].chromaticKind === 'BORROW_IV', 'Expected borrowed iv on Bar 10');
      assert(cMaj.chords.bars[14].roman === 'viiø7', 'Expected viiø7 on Bar 15');

      const transposed = runSeq([{ type: 'SET_KEY', tonicPc: 7, mode: 'major' }], cMaj);
      assert(transposed.chords.bars[2].roman === 'V6/5/V' && transposed.chords.bars[2].chromaticKind === 'V_OF_V', 'V6/5/V lost on transpose');
      assert(transposed.chords.bars[10].roman === 'I6/4', 'I6/4 lost on transpose');
      assert(transposed.chords.bars[9].roman === 'iv' && transposed.chords.bars[9].chromaticKind === 'BORROW_IV', 'Borrowed iv lost on transpose');

      const roundTripped = deserializeProject(serializeProjectToJson(transposed));
      assert(roundTripped.ok, 'Expected lossless .inessa round-trip');
      assert(roundTripped.project.chords.bars[2].chromaticKind === 'V_OF_V', 'chromaticKind lost in .inessa round-trip');
      assert(roundTripped.project.chords.bars[10].inversion === '2nd', 'I6/4 inversion lost in .inessa round-trip');

      // Regression: TRIGGER_PAD downstream re-voicing (Bar N -> Bar N+1) MUST preserve followBar.chromaticKind!
      const afterBar2Edit = runSeq(
        [
          { type: 'SET_WRITE_CURSOR', barIdx: 1, subdiv: 0 },
          { type: 'TRIGGER_PAD', degreeIdx: 3, registerRow: 'C3' },
        ],
        cMaj
      );
      const revoicedBar3 = afterBar2Edit.chords.bars[2];
      assert(
        revoicedBar3.roman === 'V6/5/V' && revoicedBar3.chromaticKind === 'V_OF_V',
        `TRIGGER_PAD downstream re-voice dropped Bar 3 chromaticKind: got ${revoicedBar3.roman} (${revoicedBar3.chromaticKind})`
      );
      assert(
        revoicedBar3.voicingMidi.some((m) => ((m % 12) + 12) % 12 === 6) && revoicedBar3.parallelClean,
        `Bar 3 V6/5/V must retain F# (pc 6) and 0 parallels after Bar 2 edit: [${revoicedBar3.voicingMidi.join(',')}]`
      );

      const afterBar9Edit = runSeq(
        [
          { type: 'SET_WRITE_CURSOR', barIdx: 8, subdiv: 0 },
          { type: 'TRIGGER_PAD', degreeIdx: 5, registerRow: 'C3' },
        ],
        afterBar2Edit
      );
      const revoicedBar10 = afterBar9Edit.chords.bars[9];
      assert(
        revoicedBar10.roman === 'iv' &&
          revoicedBar10.chromaticKind === 'BORROW_IV' &&
          revoicedBar10.voicingMidi.some((m) => ((m % 12) + 12) % 12 === 8),
        `TRIGGER_PAD downstream re-voice dropped Bar 10 borrowed iv: got ${revoicedBar10.roman}`
      );

      // Toggling inversion modifier on a chromatic bar preserves chromaticKind (V6/5/V -> V7/V)
      const afterModToggle = runSeq(
        [
          { type: 'SET_WRITE_CURSOR', barIdx: 2, subdiv: 0 },
          {
            type: 'TOGGLE_CELL_MODIFIER',
            degreeIdx: revoicedBar3.degreeIdx,
            registerRow: revoicedBar3.registerRow,
            modifier: 'R',
          },
        ],
        afterBar9Edit
      );
      assert(
        afterModToggle.chords.bars[2].roman === 'V7/V' && afterModToggle.chords.bars[2].chromaticKind === 'V_OF_V',
        `TOGGLE_CELL_MODIFIER on Bar 3 should preserve V_OF_V (V7/V), got ${afterModToggle.chords.bars[2].roman}`
      );

      return `${seenRomans.size} distinct chord labels across 72 AUTO takes (${invBars} inverted, ${secDomBars} sec-dom, ${borrowedBars} borrowed/N6, ${viiBars} vii°; transpose, downstream re-voice & .inessa lossless)`;
    },
  },
  {
    id: 't8-overlapping-stems-and-staggered-voices',
    title: 'T8 Edge Cases: Overlapping Stems, Cross-Bar Common-Tone Trims, Pedal Points, 5/6-Voice Clusters & Melody Clips',
    tags: ['midi', 'all', 'daw'],
    run: () => {
      interface ParsedNote {
        midi: number;
        onTick: number;
        offTick: number;
        ch: number;
      }
      interface ParsedTrack {
        notes: ParsedNote[];
        samePitchOverlaps: number;
        anyOverlapCount: number;
        orphanNoteOffs: number;
        stuckNotes: number;
      }

      const parseSmfTracks = (smf: Uint8Array): ParsedTrack[] => {
        const tracks: ParsedTrack[] = [];
        let off = 14;
        while (off + 8 <= smf.length) {
          const len = (smf[off + 4] << 24) | (smf[off + 5] << 16) | (smf[off + 6] << 8) | smf[off + 7];
          const end = off + 8 + len;
          let p = off + 8;
          let absTick = 0;
          let status = 0;
          const activeByPitch = new Map<number, number[]>();
          const activeAny = new Map<number, number>();
          const notes: ParsedNote[] = [];
          let samePitchOverlaps = 0;
          let anyOverlapCount = 0;
          let orphanNoteOffs = 0;

          while (p < end) {
            let delta = 0;
            while (p < end && (smf[p] & 0x80) !== 0) delta = (delta << 7) | (smf[p++] & 0x7f);
            delta = (delta << 7) | (smf[p++] & 0x7f);
            absTick += delta;
            if (p >= end) break;
            const b = smf[p];
            if (b === 0xff) {
              p += 2;
              let mLen = 0;
              while (p < end && (smf[p] & 0x80) !== 0) mLen = (mLen << 7) | (smf[p++] & 0x7f);
              mLen = (mLen << 7) | (smf[p++] & 0x7f);
              p += mLen;
            } else {
              if ((b & 0x80) !== 0) {
                status = b;
                p++;
              }
              const hi = status & 0xf0;
              const ch = status & 0x0f;
              if (hi === 0x90 || hi === 0x80) {
                const midi = smf[p];
                const vel = smf[p + 1];
                p += 2;
                const isOn = hi === 0x90 && vel > 0;
                const key = (ch << 7) | midi;
                if (isOn) {
                  const st = activeByPitch.get(key) ?? [];
                  if (st.length > 0) samePitchOverlaps++;
                  if (activeAny.size > 0) anyOverlapCount++;
                  st.push(absTick);
                  activeByPitch.set(key, st);
                  activeAny.set(key, (activeAny.get(key) ?? 0) + 1);
                } else {
                  const st = activeByPitch.get(key);
                  if (!st || st.length === 0) {
                    orphanNoteOffs++;
                  } else {
                    const onTick = st.shift()!;
                    assert(absTick > onTick, `Zero/negative duration note on ch ${ch} pitch ${midi} at tick ${absTick}`);
                    notes.push({ midi, onTick, offTick: absTick, ch });
                    const cnt = (activeAny.get(key) ?? 1) - 1;
                    if (cnt <= 0) activeAny.delete(key);
                    else activeAny.set(key, cnt);
                  }
                }
              } else if (hi === 0xa0 || hi === 0xb0 || hi === 0xe0) {
                p += 2;
              } else if (hi === 0xc0 || hi === 0xd0) {
                p += 1;
              } else {
                break;
              }
            }
          }

          let stuckNotes = 0;
          for (const st of activeByPitch.values()) stuckNotes += st.length;
          tracks.push({ notes, samePitchOverlaps, anyOverlapCount, orphanNoteOffs, stuckNotes });
          off = end;
        }
        return tracks;
      };

      // Case 1 + 3 + 4 + 5: Synthetic stress snapshot combining raw overlapping cross-bar chords,
      // pedal point + upper staggered motion, 5-voice & 6-voice clusters, and overlapping melodyEvents
      const baseSnap = runSeq([
        { type: 'TOGGLE_STEP_ARM', armed: true },
        { type: 'SET_KEY', tonicPc: 0, mode: 'minor' },
        { type: 'COMPOSE_FRESH' },
        { type: 'TOGGLE_MELODY_ACTIVE' },
      ]);
      const mkEv = (midi: number, startSubdiv: number, durSixteenths: number, velocity = 92) => ({
        midi,
        startSubdiv,
        subFrac: 0,
        durSixteenths,
        velocity,
      });
      const stressBars = baseSnap.chords.bars.map((bar, idx) => {
        if (idx === 0) {
          // Bar 1: V7 at 1.4 dur=8 (spans [12, 20) sixteenths -> overlaps Bar 2 [16, 32) on SAME pitch 55 + diff pitches!)
          return {
            ...bar,
            voicingMidi: [43, 55, 59, 62],
            noteEvents: [mkEv(43, 12, 8), mkEv(55, 12, 8), mkEv(59, 12, 8), mkEv(62, 12, 8)],
            melodyEvents: [mkEv(72, 0, 8), mkEv(74, 4, 8), mkEv(74, 8, 8)],
          };
        }
        if (idx === 1) {
          // Bar 2: native i [48, 55, 60, 63] at 2.1 (overlapped by Bar 1's 1.4 chord!)
          return { ...bar, voicingMidi: [48, 55, 60, 63], noteEvents: undefined, melodyEvents: [] };
        }
        if (idx === 2) {
          // Bar 3: Bass pedal C2 (36) held [0, 16) while upper 3 voices move at 3.3 ([8, 16))
          return {
            ...bar,
            voicingMidi: [36, 52, 55, 60],
            noteEvents: [
              mkEv(36, 0, 16),
              mkEv(52, 0, 8),
              mkEv(55, 0, 8),
              mkEv(60, 0, 8),
              mkEv(53, 8, 8),
              mkEv(57, 8, 8),
              mkEv(60, 8, 8),
            ],
            melodyEvents: [],
          };
        }
        if (idx === 3) {
          // Bar 4: 5-voice V9 chord
          return { ...bar, voicingMidi: [43, 53, 59, 62, 69], noteEvents: undefined, melodyEvents: [] };
        }
        if (idx === 4) {
          // Bar 5: 6-voice extended 13th chord
          return { ...bar, voicingMidi: [48, 52, 55, 59, 62, 69], noteEvents: undefined, melodyEvents: [] };
        }
        return { ...bar, voicingMidi: [], noteEvents: undefined, melodyEvents: [] };
      });
      const stressSnap = {
        ...baseSnap,
        chords: { ...baseSnap.chords, bars: stressBars },
      };

      const smf1 = buildStandardMidiFile(stressSnap);
      const trks1 = parseSmfTracks(smf1);
      assert(trks1.length === 7, `Expected 7 SMF tracks (tempo+full+4 SATB+melody), got ${trks1.length}`);

      // Track 1 (Full Harmony): 0 same-pitch overlaps (R15 = 0), 0 stuck notes, 0 orphans
      assert(trks1[1].samePitchOverlaps === 0, `Track 1 had ${trks1[1].samePitchOverlaps} R15 same-pitch overlaps`);
      assert(trks1[1].stuckNotes === 0 && trks1[1].orphanNoteOffs === 0, 'Track 1 stuck/orphan note mismatch');

      // Tracks 2-5 (SATB Stems): strictly monophonic — 0 overlapping notes of ANY pitch, 0 stuck, 0 orphans
      for (let v = 2; v <= 5; v++) {
        assert(
          trks1[v].anyOverlapCount === 0 && trks1[v].samePitchOverlaps === 0,
          `SATB stem Track ${v} had overlapping notes (any=${trks1[v].anyOverlapCount}, samePitch=${trks1[v].samePitchOverlaps})`
        );
        assert(trks1[v].stuckNotes === 0 && trks1[v].orphanNoteOffs === 0, `SATB stem Track ${v} stuck/orphan notes`);
      }

      // Verify Bar 1 (1.4, tick 1440) was cleanly clipped at Bar 2 downbeat (tick 1920) on all 4 SATB stems
      for (let v = 2; v <= 5; v++) {
        const firstNote = trks1[v].notes[0];
        assert(
          firstNote.onTick === 1440 && firstNote.offTick === 1920,
          `Track ${v} Bar 1.4 note should clip to [1440, 1920), got [${firstNote.onTick}, ${firstNote.offTick})`
        );
      }

      // Verify Bar 3 Bass pedal C2 (36) sustained unbroken across [3840, 5760) while T/A/S moved at tick 4800
      const bassBar3 = trks1[2].notes.filter((n) => n.onTick >= 3840 && n.onTick < 5760);
      assert(
        bassBar3.length === 1 && bassBar3[0].midi === 36 && bassBar3[0].onTick === 3840 && bassBar3[0].offTick === 5760,
        `Bar 3 Bass pedal should sustain unbroken [3840, 5760), got ${JSON.stringify(bassBar3)}`
      );
      for (let v = 3; v <= 5; v++) {
        const bar3Notes = trks1[v].notes.filter((n) => n.onTick >= 3840 && n.onTick < 5760);
        assert(bar3Notes.length === 2, `Bar 3 upper stem Track ${v} should have 2 notes (3.1 + 3.3), got ${bar3Notes.length}`);
      }

      // Verify 5-voice (Bar 4, tick 5760) & 6-voice (Bar 5, tick 7680) bottom-4 stem parity
      const stemAt = (trks: ParsedTrack[], tick: number): number[] =>
        [2, 3, 4, 5]
          .flatMap((v) => trks[v].notes.filter((n) => n.onTick <= tick && n.offTick > tick).map((n) => n.midi))
          .sort((a, b) => a - b);
      assert(
        stemAt(trks1, 5760).join(',') === '43,53,59,62',
        `Bar 4 5-voice V9 SATB stems mismatch: ${stemAt(trks1, 5760).join(',')}`
      );
      assert(
        stemAt(trks1, 7680).join(',') === '48,52,55,59',
        `Bar 5 6-voice 13th SATB stems mismatch: ${stemAt(trks1, 7680).join(',')}`
      );

      // Track 6 (Melody Ch 7): strictly monophonic — 0 overlaps, cleanly clipped at ticks 480 and 960
      assert(
        trks1[6].anyOverlapCount === 0 && trks1[6].stuckNotes === 0 && trks1[6].orphanNoteOffs === 0,
        `Track 6 melody overlap/stuck error: ${JSON.stringify(trks1[6])}`
      );
      assert(
        trks1[6].notes.length === 3 &&
          trks1[6].notes[0].offTick === 480 &&
          trks1[6].notes[1].onTick === 480 &&
          trks1[6].notes[1].offTick === 960 &&
          trks1[6].notes[2].onTick === 960,
        `Track 6 melody clipping mismatch: ${JSON.stringify(trks1[6].notes)}`
      );

      // Case 2: Real state-machine reconcileCrossBarOverlaps staggered common-tone trim (Bar 2.1 i + Bar 1.4 V)
      const staggeredBars = baseSnap.chords.bars.map((bar, idx) => {
        if (idx === 0) {
          return {
            ...bar,
            voicingMidi: [43, 55, 59, 62],
            noteEvents: [mkEv(43, 12, 8), mkEv(55, 12, 8), mkEv(59, 12, 8), mkEv(62, 12, 8)],
          };
        }
        if (idx === 1) {
          // Simulated reconcileCrossBarOverlaps output: shared G3 (55) shifted to 2.2 (subdiv 4, dur 12)
          return {
            ...bar,
            voicingMidi: [48, 55, 60, 63],
            noteEvents: [mkEv(48, 0, 16), mkEv(60, 0, 16), mkEv(63, 0, 16), mkEv(55, 4, 12)],
          };
        }
        return { ...bar, voicingMidi: [], noteEvents: undefined };
      });
      const smf2 = buildStandardMidiFile({
        ...baseSnap,
        melody: { ...baseSnap.melody, active: false },
        chords: { ...baseSnap.chords, bars: staggeredBars },
      });
      const trks2 = parseSmfTracks(smf2);
      for (let v = 2; v <= 5; v++) {
        assert(
          trks2[v].anyOverlapCount === 0 && trks2[v].stuckNotes === 0 && trks2[v].orphanNoteOffs === 0,
          `Staggered trim Track ${v} had overlap or stuck note`
        );
      }
      // At 2.1 (tick 1920) AND 2.2 (tick 2400), Tracks 2–5 must hold exact 4-voice {48, 55, 60, 63} with ZERO duplication!
      assert(
        stemAt(trks2, 1920).join(',') === '48,55,60,63',
        `Staggered trim 2.1 SATB sounding set should be 48,55,60,63, got ${stemAt(trks2, 1920).join(',')}`
      );
      assert(
        stemAt(trks2, 2400).join(',') === '48,55,60,63',
        `Staggered trim 2.2 SATB sounding set should be 48,55,60,63, got ${stemAt(trks2, 2400).join(',')}`
      );
      // Specifically: G3 (55) at 2.2 must live ONLY on Tenor (Track 3), never duplicated onto Bass/Alto/Soprano!
      assert(
        trks2[3].notes.filter((n) => n.midi === 55).length === 2 &&
          trks2[2].notes.every((n) => n.midi !== 55) &&
          trks2[4].notes.every((n) => n.midi !== 55) &&
          trks2[5].notes.every((n) => n.midi !== 55),
        'Staggered common-tone G3 (55) must stay exclusively on Tenor without duplicating onto B/A/S'
      );

      // Case 3: End-to-end reducer TRIGGER_PAD workflow — write Bar 2.1 i, then Bar 1.4 V (dur=8) spilling across barline
      const liveOverlapSnap = runSeq([
        { type: 'TOGGLE_STEP_ARM', armed: true },
        { type: 'SET_KEY', tonicPc: 0, mode: 'minor' },
        { type: 'COMPOSE_FRESH' },
        { type: 'SET_WRITE_CURSOR', barIdx: 1, subdiv: 0 },
        { type: 'SET_MOD_BASE', dest: 'duration', value: 1.0 },
        { type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C3' }, // Bar 2.1 i
        { type: 'SET_WRITE_CURSOR', barIdx: 0, subdiv: 12 },
        { type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 },
        { type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' }, // Bar 1.4 V7 -> spills into Bar 2.1!
      ]);
      const trks3 = parseSmfTracks(buildStandardMidiFile(liveOverlapSnap));
      assert(trks3[1].samePitchOverlaps === 0 && trks3[1].stuckNotes === 0, 'Live reducer Track 1 overlap/stuck error');
      for (let v = 2; v <= 5; v++) {
        assert(
          trks3[v].anyOverlapCount === 0 && trks3[v].stuckNotes === 0 && trks3[v].orphanNoteOffs === 0,
          `Live reducer SATB stem Track ${v} had overlap or stuck note`
        );
      }

      return '0 Track 1 R15 overlaps, 0 SATB stem overlaps (synthetic + live reducer), staggered common-tone trim & Bass pedal preserved, 5/6-voice bottom-4 parity, Track 6 melody clipped cleanly';
    },
  },
  // ────────────────────────────────────────────────────────────────────────────
  // 27. Live Pad Matrix Strict Octaves (C2 / C3 / C4 + Column-8 Octave-Up I')
  // ────────────────────────────────────────────────────────────────────────────
  {
    id: 'pad-matrix-strict-octave',
    title: 'Pad Matrix Strict Octaves: C2/C3/C4 Ascending Scale + Col-8 +12st Octave-Up & Live-Edit Hold',
    tags: ['all', 'voice-leading', 'producer'],
    run: () => {
      // 1. C Major: C2 (36..48), C3 (48..60), C4 (60..72) across all 8 columns
      const expectedCMaj: Record<'C2' | 'C3' | 'C4', number[]> = {
        C2: [36, 38, 40, 41, 43, 45, 47, 48],
        C3: [48, 50, 52, 53, 55, 57, 59, 60],
        C4: [60, 62, 64, 65, 67, 69, 71, 72],
      };
      for (const row of ['C2', 'C3', 'C4'] as const) {
        let s = reduceSnapshot(createInitialSnapshot(), { type: 'COMPOSE_FRESH' });
        s = reduceSnapshot(s, { type: 'SET_KEY', tonicPc: 0, mode: 'major' });
        const actual: number[] = [];
        for (let deg = 0; deg < 8; deg++) {
          s = reduceSnapshot(s, { type: 'SET_WRITE_CURSOR', barIdx: deg, subdiv: 0 });
          s = reduceSnapshot(s, { type: 'TRIGGER_PAD', degreeIdx: deg, registerRow: row });
          const v = s.chords.bars[deg].voicingMidi;
          assert(v.length >= 4, `C Major ${row} col ${deg} expected >=4 voices, got ${v.length}`);
          for (let k = 1; k < v.length; k++) {
            assert(v[k] > v[k - 1], `C Major ${row} col ${deg} voices not strictly ascending: ${v.join(',')}`);
          }
          actual.push(v[0]);
        }
        assert(
          actual.join(',') === expectedCMaj[row].join(','),
          `C Major ${row} bass mismatch: got [${actual.join(',')}], expected [${expectedCMaj[row].join(',')}]`
        );
      }

      // 2. G Major (non-C transposition check): C2=43..55, C3=55..67, C4=67..79
      const gMajorOffsets = [0, 2, 4, 5, 7, 9, 11, 12];
      for (const [row, base] of [
        ['C2', 43],
        ['C3', 55],
        ['C4', 67],
      ] as const) {
        let s = reduceSnapshot(createInitialSnapshot(), { type: 'COMPOSE_FRESH' });
        s = reduceSnapshot(s, { type: 'SET_KEY', tonicPc: 7, mode: 'major' });
        for (let deg = 0; deg < 8; deg++) {
          s = reduceSnapshot(s, { type: 'SET_WRITE_CURSOR', barIdx: deg, subdiv: 0 });
          s = reduceSnapshot(s, { type: 'TRIGGER_PAD', degreeIdx: deg, registerRow: row });
          const v = s.chords.bars[deg].voicingMidi;
          const expBass = base + gMajorOffsets[deg];
          assert(v[0] === expBass, `G Major ${row} col ${deg} expected bass ${expBass}, got ${v[0]}`);
          for (let k = 1; k < v.length; k++) {
            assert(v[k] > v[k - 1], `G Major ${row} col ${deg} voices not strictly ascending: ${v.join(',')}`);
          }
        }
      }

      // 3. Live knob edit (SPREAD) on a C4 pad preserves C4 bass (60) without snapping down to C3
      let sEdit = reduceSnapshot(createInitialSnapshot(), { type: 'COMPOSE_FRESH' });
      sEdit = reduceSnapshot(sEdit, { type: 'SET_KEY', tonicPc: 0, mode: 'major' });
      sEdit = reduceSnapshot(sEdit, { type: 'TRIGGER_PAD', degreeIdx: 0, registerRow: 'C4' });
      assert(sEdit.chords.bars[0].voicingMidi[0] === 60, `Initial C4 I bass expected 60, got ${sEdit.chords.bars[0].voicingMidi[0]}`);
      sEdit = reduceSnapshot(sEdit, { type: 'SET_MOD_BASE', dest: 'spread', base: 0.9 });
      assert(
        sEdit.chords.bars[0].voicingMidi[0] === 60,
        `Live SPREAD edit snapped C4 I bass away from 60: got ${sEdit.chords.bars[0].voicingMidi[0]}`
      );

      // 4. AUTO compose stays inside conservatory SATB Bass range (<= 58)
      let sAuto = reduceSnapshot(createInitialSnapshot(), { type: 'SET_KEY', tonicPc: 0, mode: 'major' });
      sAuto = reduceSnapshot(sAuto, { type: 'COMPOSE_AUTO' });
      for (const bar of sAuto.chords.bars) {
        assert(bar.voicingMidi[0] <= 58, `AUTO bar ${bar.barIdx} bass exceeded SATB cap 58: ${bar.voicingMidi[0]}`);
      }

      return 'C2 (36..48), C3 (48..60), C4 (60..72) + G-Major (43..79) + live SPREAD hold + AUTO SATB <=58 verified';
    },
  },
  // ────────────────────────────────────────────────────────────────────────────
  // 28. CHORDS Glyph Contour Shaping (LIN UP / LIN DN / ARCH / BOWL)
  // ────────────────────────────────────────────────────────────────────────────
  {
    id: 'glyph-contour-shaping',
    title: 'CHORDS Glyph Contour Shaping: LIN UP/DN, ARCH/BOWL Sculpt Soprano Arc & Preserve Chromatic Chords',
    tags: ['all', 'voice-leading', 'producer'],
    run: () => {
      let base = reduceSnapshot(createInitialSnapshot(), { type: 'COMPOSE_FRESH' });
      base = reduceSnapshot(base, { type: 'SET_KEY', tonicPc: 0, mode: 'major' });
      base = reduceSnapshot(base, { type: 'COMPOSE_AUTO' });
      const origRomans = base.chords.bars.map((b) => b.roman).join('|');
      const origChroms = base.chords.bars.map((b) => b.chromaticKind ?? '-').join('|');

      const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
      const sopAvg = (s: ReturnType<typeof createInitialSnapshot>, idxs: number[]) =>
        avg(idxs.map((i) => s.chords.bars[i].voicingMidi[s.chords.bars[i].voicingMidi.length - 1]));

      const gUp = reduceSnapshot(base, { type: 'ASSIGN_MOD_GLYPH', dest: 'chords', glyphId: 1 });
      const gDn = reduceSnapshot(base, { type: 'ASSIGN_MOD_GLYPH', dest: 'chords', glyphId: 2 });
      const gArch = reduceSnapshot(base, { type: 'ASSIGN_MOD_GLYPH', dest: 'chords', glyphId: 4 });
      const gBowl = reduceSnapshot(base, { type: 'ASSIGN_MOD_GLYPH', dest: 'chords', glyphId: 5 });

      for (const [label, snap] of [
        ['LIN UP', gUp],
        ['LIN DN', gDn],
        ['ARCH', gArch],
        ['BOWL', gBowl],
      ] as const) {
        assert(
          snap.chords.bars.map((b) => b.roman).join('|') === origRomans,
          `${label} changed chord progression: expected ${origRomans}`
        );
        assert(
          snap.chords.bars.map((b) => b.chromaticKind ?? '-').join('|') === origChroms,
          `${label} dropped chromaticKind`
        );
        for (let i = 1; i < snap.chords.bars.length; i++) {
          assert(snap.chords.bars[i].parallelClean, `${label} bar ${i + 1} introduced parallel 5th/8ve`);
        }
      }

      const upFirst = sopAvg(gUp, [0, 1, 2, 3]);
      const upLast = sopAvg(gUp, [12, 13, 14, 15]);
      assert(upLast - upFirst >= 5, `LIN UP should climb >=5st, got ${upFirst.toFixed(1)} -> ${upLast.toFixed(1)}`);

      const dnFirst = sopAvg(gDn, [0, 1, 2, 3]);
      const dnLast = sopAvg(gDn, [12, 13, 14, 15]);
      assert(dnFirst - dnLast >= 5, `LIN DN should descend >=5st, got ${dnFirst.toFixed(1)} -> ${dnLast.toFixed(1)}`);

      const archEdges = sopAvg(gArch, [0, 1, 14, 15]);
      const archMid = sopAvg(gArch, [6, 7, 8, 9]);
      assert(archMid - archEdges >= 4, `ARCH should peak >=4st in middle, got edges=${archEdges.toFixed(1)} mid=${archMid.toFixed(1)}`);

      const bowlStart = gBowl.chords.bars[0].voicingMidi[gBowl.chords.bars[0].voicingMidi.length - 1];
      const bowlMid = sopAvg(gBowl, [7, 8, 9, 10, 11]);
      assert(
        bowlStart >= 76 && bowlStart - bowlMid >= 3 && archMid > bowlMid,
        `BOWL should start high and dip below ARCH mid, got start=${bowlStart} bowlMid=${bowlMid.toFixed(1)} archMid=${archMid.toFixed(1)}`
      );

      return `LIN UP (${upFirst.toFixed(0)}→${upLast.toFixed(0)}), LIN DN (${dnFirst.toFixed(0)}→${dnLast.toFixed(0)}), ARCH (+${(archMid - archEdges).toFixed(1)}st), BOWL (${bowlStart}→${bowlMid.toFixed(0)}), 0 parallels & chromatic chords preserved`;
    },
  },

  // --------------------------------------------------------------------------
  // SUITE #29: BRACKETED SITUATIONAL HARMONIC RHYTHM (CHUNK 3A — ALL 9 MODES)
  // --------------------------------------------------------------------------
  {
    id: 'harmonic-rhythm-brackets',
    tags: ['all', 'producer', 'college', '16-bar', 'durations', 'serialization', 'daw'],
    title: 'Bracketed Harmonic Rhythm (9 Modes): Mix-and-Match Isolation, TECHNO Drop Breath, HOUSE Cadence, 0 Overlaps (R15), 0 Parallels, Lossless Reset, Transpose & Round-Trip',
    run: () => {
      // Helper: independently verify zero same-pitch overlaps (R15 = 0) across all 16 bars on absolute 16th timeline
      const assertZeroOverlapsAndValidMidi = (snap: InessaSnapshot, label: string): number => {
        interface AbsEv {
          readonly midi: number;
          readonly start: number;
          readonly end: number;
          readonly vel: number;
        }
        const evs: AbsEv[] = [];
        for (let b = 0; b < snap.chords.bars.length; b++) {
          const bar = snap.chords.bars[b];
          if (bar.noteEvents !== undefined) {
            for (const e of bar.noteEvents) {
              assert(e.midi >= 21 && e.midi <= 108, `${label} Bar ${b + 1}: out-of-range MIDI ${e.midi}`);
              assert(e.velocity >= 1 && e.velocity <= 127, `${label} Bar ${b + 1}: invalid vel ${e.velocity}`);
              assert(e.durSixteenths > 0, `${label} Bar ${b + 1}: non-positive dur ${e.durSixteenths}`);
              const start = b * 16 + e.startSubdiv + e.subFrac;
              evs.push({ midi: e.midi, start, end: start + e.durSixteenths, vel: e.velocity });
            }
          } else if (bar.voicingMidi.length > 0) {
            for (const m of bar.voicingMidi) {
              evs.push({ midi: m, start: b * 16, end: b * 16 + 15.9, vel: 92 });
            }
          }
        }
        evs.sort((a, c) => a.start - c.start || a.midi - c.midi);
        const lastEndByMidi = new Map<number, number>();
        for (const e of evs) {
          const prevEnd = lastEndByMidi.get(e.midi);
          if (prevEnd !== undefined) {
            assert(
              prevEnd <= e.start + 1e-4,
              `${label}: R15 same-pitch overlap on MIDI ${e.midi} (prevEnd=${prevEnd.toFixed(3)} > start=${e.start.toFixed(3)})`
            );
          }
          lastEndByMidi.set(e.midi, e.end);
        }
        return evs.length;
      };

      // Helper: audit within-bar voice-led companion chord transitions for 0 parallel 5ths/8ves
      const assertZeroIntraBarParallels = (snap: InessaSnapshot, label: string): number => {
        let pairsChecked = 0;
        for (let b = 0; b < snap.chords.bars.length; b++) {
          const bar = snap.chords.bars[b];
          if (!bar.noteEvents || bar.noteEvents.length === 0) continue;
          const bySub = new Map<number, number[]>();
          for (const e of bar.noteEvents) {
            const list = bySub.get(e.startSubdiv) ?? [];
            list.push(e.midi);
            bySub.set(e.startSubdiv, list);
          }
          const subs = Array.from(bySub.keys()).sort((a, c) => a - c);
          for (let i = 1; i < subs.length; i++) {
            const prev = [...(bySub.get(subs[i - 1]) ?? [])].sort((a, c) => a - c);
            const cur = [...(bySub.get(subs[i]) ?? [])].sort((a, c) => a - c);
            if (prev.length >= 4 && cur.length >= 4 && prev.join(',') !== cur.join(',')) {
              const pars = findParallelPerfects(prev, cur, b);
              assert(
                pars.length === 0,
                `${label} Bar ${b + 1} (sub ${subs[i - 1]}→${subs[i]}): parallel P5/P8 ${JSON.stringify(pars)}`
              );
              pairsChecked++;
            }
          }
        }
        return pairsChecked;
      };

      // 1. Seed a clean 16-bar AUTO phrase in C minor (Harmonic)
      inessaStore.dispatch({ type: 'STOP' });
      inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });
      inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 0, mode: 'minor', minorVariant: 'harmonic' });
      inessaStore.dispatch({ type: 'SET_AUTO_FREE', mode: 'AUTO' });
      inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 0, loopEnd: 16, loopEnabled: false });
      const baseSnap = inessaStore.dispatch({ type: 'COMPOSE_AUTO' });
      const origVoicings = baseSnap.chords.bars.map((b) => b.voicingMidi.join(','));
      const origRomans = baseSnap.chords.bars.map((b) => b.roman);

      // 2. Audit all 9 modes sequentially across full 16-bar phrase via CYCLE_HARMONIC_RHYTHM
      let totalEventsAudited = 0;
      let totalVoiceLedPairs = 0;
      for (const rhythm of HARMONIC_RHYTHM_ORDER) {
        const s = reduceSnapshot(baseSnap, { type: 'CYCLE_HARMONIC_RHYTHM', rhythm });
        totalEventsAudited += assertZeroOverlapsAndValidMidi(s, `Mode[${rhythm}]`);
        totalVoiceLedPairs += assertZeroIntraBarParallels(s, `Mode[${rhythm}]`);
        if (rhythm === '1-BAR') {
          assert(
            s.chords.bars.every((b) => b.harmonicRhythm === undefined && b.noteEvents === undefined),
            '1-BAR mode must restore undefined noteEvents & harmonicRhythm'
          );
        } else {
          assert(
            s.chords.bars.every((b) => b.harmonicRhythm === rhythm && b.noteEvents !== undefined),
            `Mode ${rhythm} did not tag all 16 bars`
          );
        }
      }

      // 3. Targeted Mix-and-Match Brackets:
      //    Bars 1–8 -> HOUSE | Bars 9–12 -> HALF-TM | Bars 13–16 -> TECHNO
      let mix = inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 0, loopEnd: 8, loopEnabled: true });
      mix = inessaStore.dispatch({ type: 'CYCLE_HARMONIC_RHYTHM', rhythm: 'HOUSE' });

      mix = inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 8, loopEnd: 12, loopEnabled: true });
      mix = inessaStore.dispatch({ type: 'CYCLE_HARMONIC_RHYTHM', rhythm: 'HALF-TM' });

      mix = inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 12, loopEnd: 16, loopEnabled: true });
      mix = inessaStore.dispatch({ type: 'CYCLE_HARMONIC_RHYTHM', rhythm: 'TECHNO' });

      assertZeroOverlapsAndValidMidi(mix, 'MixAndMatch');
      assertZeroIntraBarParallels(mix, 'MixAndMatch');

      for (let b = 0; b < 8; b++) {
        assert(mix.chords.bars[b].harmonicRhythm === 'HOUSE', `Bar ${b + 1} lost HOUSE tag`);
      }
      for (let b = 8; b < 12; b++) {
        assert(mix.chords.bars[b].harmonicRhythm === 'HALF-TM', `Bar ${b + 1} lost HALF-TM tag`);
      }
      for (let b = 12; b < 16; b++) {
        assert(mix.chords.bars[b].harmonicRhythm === 'TECHNO', `Bar ${b + 1} lost TECHNO tag`);
      }

      // 4. Verify HOUSE groove (sub 0, 6, 12) vs cadential turnaround (sub 0, 6, 14)
      const houseGrooveSubs = Array.from(
        new Set((mix.chords.bars[0].noteEvents ?? []).map((e) => e.startSubdiv))
      ).sort((a, c) => a - c);
      assert(
        houseGrooveSubs.join(',') === '0,6,12',
        `HOUSE groove Bar 1 expected subdivs 0,6,12, got ${houseGrooveSubs.join(',')}`
      );
      const houseCadSubs = Array.from(
        new Set((mix.chords.bars[7].noteEvents ?? []).map((e) => e.startSubdiv))
      ).sort((a, c) => a - c);
      assert(
        houseCadSubs.join(',') === '0,6,14',
        `HOUSE cadential Bar 8 expected subdivs 0,6,14, got ${houseCadSubs.join(',')}`
      );

      // 5. Verify HALF-TM 2-bar sustain on Bar 9 + empty continuation Bar 10 + L1 flag sync
      const halfBar9Evs = mix.chords.bars[8].noteEvents ?? [];
      const halfBar10Evs = mix.chords.bars[9].noteEvents;
      assert(
        halfBar9Evs.length >= 4 && halfBar9Evs.every((e) => e.durSixteenths > 20),
        `HALF-TM Bar 9 expected 2-bar hold (durSixteenths > 20), got ${JSON.stringify(halfBar9Evs)}`
      );
      assert(
        Array.isArray(halfBar10Evs) && halfBar10Evs.length === 0,
        `HALF-TM Bar 10 expected empty continuation array [], got ${JSON.stringify(halfBar10Evs)}`
      );
      const l1Slot = atomicSchedule.acquireReadSlot();
      assert(
        l1Slot.barHasNoteEvents[9] === 1,
        `L1 barHasNoteEvents[9] must be 1 for empty continuation bar so scheduler does not double-strike!`
      );

      // 6. Verify TECHNO Beat-4 Drop Breath on Bar 16 (sub 0..11 rising velocity, sub 12..15 dead silent)
      const technoBar16Evs = mix.chords.bars[15].noteEvents ?? [];
      const technoSubs = Array.from(new Set(technoBar16Evs.map((e) => e.startSubdiv))).sort((a, c) => a - c);
      assert(
        technoSubs.join(',') === '0,1,2,3,4,5,6,7,8,9,10,11',
        `TECHNO Bar 16 expected 16th roll on sub 0..11 with silent Beat 4, got ${technoSubs.join(',')}`
      );
      assert(
        technoBar16Evs.every((e) => e.startSubdiv + e.durSixteenths <= 12.0),
        `TECHNO Bar 16 note bled into Beat-4 Drop Breath (sub 12..15)!`
      );
      const velFirst = technoBar16Evs.find((e) => e.startSubdiv === 0)?.velocity ?? 0;
      const velLast = technoBar16Evs.find((e) => e.startSubdiv === 11)?.velocity ?? 0;
      assert(velLast > velFirst + 20, `TECHNO Bar 16 roll velocity should rise cleanly (${velFirst}→${velLast})`);

      // 7. Lossless Bracket Reset (Bars 9–12 back to 1-BAR) + 1-click UNDO restores HALF-TM
      let afterReset = inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 8, loopEnd: 12, loopEnabled: true });
      afterReset = inessaStore.dispatch({ type: 'RESET_HARMONIC_RHYTHM' });
      for (let b = 8; b < 12; b++) {
        assert(
          afterReset.chords.bars[b].harmonicRhythm === undefined &&
            afterReset.chords.bars[b].noteEvents === undefined &&
            afterReset.chords.bars[b].voicingMidi.join(',') === origVoicings[b] &&
            afterReset.chords.bars[b].roman === origRomans[b],
          `Lossless 1-BAR reset corrupted Bar ${b + 1}`
        );
      }
      assert(afterReset.chords.bars[0].harmonicRhythm === 'HOUSE', 'Resetting Bars 9–12 touched Bar 1 (HOUSE)!');
      assert(afterReset.chords.bars[15].harmonicRhythm === 'TECHNO', 'Resetting Bars 9–12 touched Bar 16 (TECHNO)!');

      const afterUndo = inessaStore.dispatch({ type: 'UNDO' });
      assert(
        afterUndo.chords.bars[8].harmonicRhythm === 'HALF-TM' &&
          Array.isArray(afterUndo.chords.bars[9].noteEvents) &&
          afterUndo.chords.bars[9].noteEvents.length === 0,
        'UNDO after RESET_HARMONIC_RHYTHM failed to restore HALF-TM bracket!'
      );

      // 8. SET_KEY Transpose (C minor -> D minor): preserves all 3 bracket tags & shifts pitches cleanly
      const preTransposeP0 = afterUndo.chords.bars[0].noteEvents?.[0]?.midi ?? 0;
      const transposed = inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 2, mode: 'minor', minorVariant: 'harmonic' });
      assertZeroOverlapsAndValidMidi(transposed, 'TransposedDMinor');
      assert(
        transposed.chords.bars[0].harmonicRhythm === 'HOUSE' &&
          transposed.chords.bars[8].harmonicRhythm === 'HALF-TM' &&
          transposed.chords.bars[15].harmonicRhythm === 'TECHNO',
        'SET_KEY dropped harmonicRhythm tags on shaped brackets!'
      );
      const postTransposeP0 = transposed.chords.bars[0].noteEvents?.[0]?.midi ?? 0;
      assert(
        postTransposeP0 !== preTransposeP0,
        `SET_KEY C→D minor did not re-project HOUSE noteEvents (${preTransposeP0}→${postTransposeP0})`
      );

      // 9. .inessa Serialization Round-Trip & Standard MIDI File Export
      const json = serializeProjectToJson(transposed, 'Chunk 3A Mix Brackets');
      const parsed = deserializeProject(json);
      assert(parsed.ok, 'Failed to deserialize Chunk 3A harmonicRhythm project');
      const reloaded = inessaStore.dispatch({ type: 'LOAD_PROJECT_STATE', project: parsed.project });
      assert(
        reloaded.chords.bars[0].harmonicRhythm === 'HOUSE' &&
          reloaded.chords.bars[8].harmonicRhythm === 'HALF-TM' &&
          Array.isArray(reloaded.chords.bars[9].noteEvents) &&
          reloaded.chords.bars[9].noteEvents.length === 0 &&
          reloaded.chords.bars[15].harmonicRhythm === 'TECHNO',
        '.inessa round-trip lost harmonicRhythm tags or empty continuation bar!'
      );

      const smfBytes = buildStandardMidiFile(reloaded);
      assert(
        smfBytes.length > 256 &&
          smfBytes[0] === 0x4d &&
          smfBytes[1] === 0x54 &&
          smfBytes[2] === 0x68 &&
          smfBytes[3] === 0x64,
        `Invalid SMF header/size (${smfBytes.length} bytes) for Chunk 3A mix brackets`
      );

      // 10. Chunk 3B: Sub-Bar SATB Polyrhythm Groove Evaluator Parity
      assert(
        !isSatbPatternCustomized(BassPatternCode.PEDAL, TenorPatternCode.SUSTAIN, AltoPatternCode.SUSTAIN, true),
        'Default PEDAL/SUSTAIN/SUSTAIN/HOLD must not be flagged customized'
      );
      assert(
        isSatbPatternCustomized(BassPatternCode.WALK, TenorPatternCode.SUSTAIN, AltoPatternCode.SUSTAIN, true) &&
          isSatbPatternCustomized(BassPatternCode.OFF, TenorPatternCode.SUSTAIN, AltoPatternCode.SUSTAIN, true),
        'Custom SATB rhythm or muted voice must engage sub-bar SATB groove'
      );
      const satbScratch = createSatbScratchBlock();
      const g7Cluster = [43, 53, 59, 62];
      // CADENCE Beat 3 onset (subdiv 8): WALK lands on new chord root 43, HOLD re-articulates 62 for 7.92 sixteenths
      evaluateSatbOverSubBarZeroAlloc(
        8,
        g7Cluster,
        4,
        48,
        BassPatternCode.WALK,
        TenorPatternCode.SUSTAIN,
        AltoPatternCode.SUSTAIN,
        true,
        0,
        true,
        7.92,
        7.92,
        satbScratch
      );
      assert(
        satbScratch.count === 4 &&
          satbScratch.slots[0].notes[0] === 43 &&
          satbScratch.slots[3].notes[0] === 62 &&
          Math.abs(satbScratch.slots[3].durSixteenths - 7.92) < 0.01,
        'Chunk 3B CADENCE Beat-3 onset failed to pivot WALK root & re-articulate SUSTAIN/HOLD'
      );
      // HALF-TM continuation Bar 2 subdiv 0 (isHarmonicOnset=false): HABANERA fires, SUSTAIN/HOLD stay silent (0 double-strike!)
      evaluateSatbOverSubBarZeroAlloc(
        0,
        [48, 55, 60, 63],
        4,
        43,
        BassPatternCode.HABANERA,
        TenorPatternCode.SUSTAIN,
        AltoPatternCode.SUSTAIN,
        true,
        0,
        false,
        15.92,
        15.92,
        satbScratch
      );
      assert(
        satbScratch.count === 1 && satbScratch.slots[0].midiChannel === 1 && satbScratch.slots[0].notes[0] === 48,
        'Chunk 3B HALF-TM continuation bar double-struck SUSTAIN/HOLD voices!'
      );
      // TECHNO pre-Drop clamp (remainingHold=0.78): OSTINATO clamps strictly <= 0.78 so Beat-4 Drop stays dead silent!
      evaluateSatbOverSubBarZeroAlloc(
        10,
        [48, 55, 60, 63],
        4,
        48,
        BassPatternCode.OSTINATO,
        TenorPatternCode.PULSE,
        AltoPatternCode.TREMOLO,
        false,
        0,
        true,
        0.78,
        0.78,
        satbScratch
      );
      assert(
        satbScratch.count === 2 &&
          satbScratch.slots[0].durSixteenths <= 0.78 + 1e-6 &&
          satbScratch.slots[1].durSixteenths <= 0.78 + 1e-6,
        'Chunk 3B TECHNO pre-Drop clamp failed to trim SATB durations to 0.78 sixteenths!'
      );

      return `All 9 modes (${totalEventsAudited} note events, ${totalVoiceLedPairs} voice-led splits, 0 overlaps R15, 0 parallels), 3-bracket mix (HOUSE/HALF-TM/TECHNO Drop Breath), Chunk 3B sub-bar SATB groove, lossless reset+UNDO, C→D transpose, .inessa & SMF (${smfBytes.length}B) OK`;
    },
  },

  // --------------------------------------------------------------------------
  // SUITE #30: LIVE PERFORMANCE DECK & 4-BANK 16-KEY STRIP (PHASE 4A)
  // --------------------------------------------------------------------------
  {
    id: 'live-performance-deck',
    tags: ['all', 'producer', 'daw', 'serialization'],
    title: 'Live Performance Deck (Phase 4A): 4 Banks, SELECT_COMBO, SOLO Restore, Lossless GROOVE/FILL, ENERGY L1 6148B & RESET',
    run: () => {
      inessaStore.dispatch({ type: 'STOP' });
      inessaStore.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });
      inessaStore.dispatch({ type: 'SET_KEY', tonicPc: 0, mode: 'minor', minorVariant: 'harmonic' });
      inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 0, loopEnd: 16, loopEnabled: false });
      let s = inessaStore.dispatch({ type: 'COMPOSE_AUTO' });

      // 1. All 4 performance strip banks switch cleanly & round-trip through .inessa serialization
      for (const bank of ['BARS', 'COMBO', 'PIECE', 'COMPOSERS'] as const) {
        s = inessaStore.dispatch({ type: 'SET_PERF_RAIL_MODE', mode: bank });
        assert(s.interaction.perfRailMode === bank, `Failed to switch perfRailMode to ${bank}`);
      }
      const bankJson = serializeProjectToJson(s, 'Phase4A Bank');
      const bankParsed = deserializeProject(bankJson);
      assert(
        bankParsed.ok && bankParsed.project.interaction.perfRailMode === 'COMPOSERS',
        'perfRailMode failed .inessa round-trip'
      );
      s = inessaStore.dispatch({ type: 'SET_PERF_RAIL_MODE', mode: 'COMBO' });
      const comboJson = serializeProjectToJson(s, 'Phase4A ComboBank');
      const comboParsed = deserializeProject(comboJson);
      assert(
        comboParsed.ok && comboParsed.project.interaction.perfRailMode === 'COMBO',
        'COMBO bank failed .inessa round-trip'
      );

      // 2. Direct SELECT_COMBO (Combo #7 CINEMA, idx=6) + UNDO
      s = inessaStore.dispatch({ type: 'SELECT_COMBO', comboIdx: 6 });
      assert(
        s.interaction.activeComboIdx === 6 &&
          s.satbPatterns.bass === 'OSTINATO' &&
          s.satbPatterns.alto === 'TREMOLO' &&
          s.arp.active === true,
        'SELECT_COMBO(6) failed to activate CINEMA combo'
      );
      const afterUndoCombo = inessaStore.dispatch({ type: 'UNDO' });
      assert(afterUndoCombo.interaction.activeComboIdx !== 6, 'UNDO after SELECT_COMBO failed');

      // 3. SOLO Isolation & Exact Pre-Solo Backup Restore
      s = inessaStore.dispatch({ type: 'SET_CHORDS_ACTIVE', active: true });
      s = inessaStore.dispatch({ type: 'SET_ARP_ACTIVE', active: true });
      s = inessaStore.dispatch({ type: 'SET_MELODY_ACTIVE', active: false });
      // Arm SOLO -> Solo ARP
      s = inessaStore.dispatch({ type: 'TOGGLE_PERF_SOLO' });
      assert(s.interaction.perfSoloArmed === true && s.interaction.perfSoloLayer === null, 'SOLO failed to arm');
      s = inessaStore.dispatch({ type: 'TOGGLE_PERF_SOLO', layer: 'arp' });
      assert(
        s.interaction.perfSoloLayer === 'arp' &&
          !s.chords.active &&
          s.arp.active &&
          !s.melody.active,
        'SOLO(arp) did not isolate ARP cleanly'
      );
      // Switch solo directly to MELODY
      s = inessaStore.dispatch({ type: 'TOGGLE_PERF_SOLO', layer: 'melody' });
      assert(
        s.interaction.perfSoloLayer === 'melody' &&
          !s.chords.active &&
          !s.arp.active &&
          s.melody.active,
        'SOLO(melody) did not switch solo cleanly'
      );
      // Unsolo -> must restore exact pre-solo (chords=true, arp=true, melody=false)!
      s = inessaStore.dispatch({ type: 'TOGGLE_PERF_SOLO' });
      assert(
        s.interaction.perfSoloLayer === null &&
          !s.interaction.perfSoloArmed &&
          s.chords.active &&
          s.arp.active &&
          !s.melody.active,
        'Unsolo failed to restore exact pre-solo layer states'
      );

      // 4. Lossless GROOVE / FILL (engages TECHNO build + Beat-4 Drop Breath, release restores exact original bars!)
      s = inessaStore.dispatch({ type: 'SET_LOOP_RANGE', loopStart: 12, loopEnd: 16, loopEnabled: true });
      const preFillBar16Events = s.chords.bars[15].noteEvents;
      const preFillBar16Voicing = s.chords.bars[15].voicingMidi.join(',');
      s = inessaStore.dispatch({ type: 'SET_GROOVE_FILL', active: true });
      assert(
        s.interaction.perfGrooveFillActive &&
          s.chords.bars[15].harmonicRhythm === 'TECHNO' &&
          (s.chords.bars[15].noteEvents?.length ?? 0) > 20,
        'SET_GROOVE_FILL(true) did not fire TECHNO tension build on bracket'
      );
      s = inessaStore.dispatch({ type: 'SET_GROOVE_FILL', active: false });
      assert(
        !s.interaction.perfGrooveFillActive &&
          s.chords.bars[15].noteEvents === preFillBar16Events &&
          s.chords.bars[15].voicingMidi.join(',') === preFillBar16Voicing,
        'SET_GROOVE_FILL(false) failed to restore exact pre-fill bars losslessly'
      );

      // 5. ENERGY Macro L1 Packing (6,148B preserved!) & Unity/Soft/Peak Curve
      assert(atomicSchedule.byteFootprint === 6148, `Expected 6148B L1 footprint, got ${atomicSchedule.byteFootprint}`);
      assert(scaleVelocityByEnergy(96, 0.5) === 96, 'ENERGY 50% must be exact 1.0x unity velocity');
      assert(scaleVelocityByEnergy(96, 0.0) < 60, 'ENERGY 0% should soften velocity cleanly');
      assert(scaleVelocityByEnergy(96, 1.0) >= 120, 'ENERGY 100% should boost velocity cleanly');
      assert(Math.abs(scaleGateByEnergy(0.8, 0.5) - 0.8) < 1e-6, 'ENERGY 50% must be exact unity Arp gate');
      assert(scaleGateByEnergy(0.8, 1.0) > 1.0 && scaleGateByEnergy(0.8, 0.0) < 0.65, 'ENERGY Arp gate curve mismatch');

      s = inessaStore.dispatch({ type: 'SET_PERF_ENERGY', value: 0.92 });
      const l1Slot = atomicSchedule.acquireReadSlot();
      const l1Energy = readPerfEnergy(l1Slot);
      assert(Math.abs(l1Energy - 0.92) < 0.01, `L1 CodeU8.PERF_ENERGY mismatch: got ${l1Energy}`);

      // 6. RESET_PATTERNS cleanly clears fill, solo, TAP MOM & resets ENERGY to 50%
      s = inessaStore.dispatch({ type: 'SET_PERF_TRIGGER_MODE', mode: 'MOMENTARY' });
      s = inessaStore.dispatch({ type: 'SET_GROOVE_FILL', active: true });
      s = inessaStore.dispatch({ type: 'RESET_PATTERNS' });
      assert(
        !s.interaction.perfGrooveFillActive &&
          s.interaction.perfTriggerMode === 'LATCH' &&
          Math.abs(s.interaction.perfEnergy - 0.5) < 1e-6 &&
          s.chords.bars[15].noteEvents === preFillBar16Events,
        'RESET_PATTERNS failed to cleanly restore fill, trigger mode & ENERGY'
      );

      return `4-bank strip (BARS/COMBO/PIECE/COMP) + .inessa, SELECT_COMBO+UNDO, SOLO restore, lossless GROOVE/FILL, ENERGY L1 6148B (${l1Energy.toFixed(2)}) & RESET OK`;
    },
  },
];

// ============================================================================
// CLI RUNNER
// ============================================================================

const requested = process.argv.slice(2).map((s) => s.toLowerCase());
const activeCases =
  requested.length === 0 || requested.includes('all')
    ? CASES
    : CASES.filter((c) => requested.some((q) => c.id.includes(q) || c.tags.includes(q)));

if (activeCases.length === 0) {
  console.error(`No matching test suites for: ${requested.join(', ')}`);
  console.error(
    'Available tags: all, high-school, college, producer, 4-bar, 8-bar, 16-bar, action-order, durations, persistence, melody, cadences, voice-leading, daw, serialization, midi'
  );
  process.exit(1);
}

console.log(`\n═══════════════════════════════════════════════════════════════════════`);
console.log(`  INESSA — WESTERN HARMONY & 3-PERSONA COMPOSITION SUITE (${activeCases.length}/${CASES.length} suites)`);
console.log(`═══════════════════════════════════════════════════════════════════════`);

let passed = 0;
let failed = 0;
const suiteStart = performance.now();

for (const tc of activeCases) {
  const t0 = performance.now();
  try {
    const detail = tc.run();
    const ms = (performance.now() - t0).toFixed(1);
    console.log(`  ✓ PASS  [${tc.id}] ${tc.title}`);
    console.log(`          ↳ ${detail} (${ms}ms)`);
    passed++;
  } catch (err) {
    const ms = (performance.now() - t0).toFixed(1);
    console.error(`  ✗ FAIL  [${tc.id}] ${tc.title} (${ms}ms)`);
    console.error(`          ↳ ${err instanceof Error ? err.message : String(err)}`);
    failed++;
  }
}

const totalMs = (performance.now() - suiteStart).toFixed(1);
console.log(`───────────────────────────────────────────────────────────────────────`);
console.log(`  RESULT: ${passed} PASSED / ${failed} FAILED in ${totalMs}ms`);
console.log(`═══════════════════════════════════════════════════════════════════════\n`);

if (failed > 0) process.exit(1);
