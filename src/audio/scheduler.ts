import { evaluateArpStepZeroAlloc, type ArpStepOut } from '../engine/arpEngine';
import {
  createMelodyStepOut,
  encodeDynamicLevel,
  evaluateMelodySubdivZeroAlloc,
  scaleVelocityByDynamic,
} from '../engine/melodyEngine';
import {
  AltoPatternCode,
  BassPatternCode,
  TenorPatternCode,
  createSatbScratchBlock,
  durationRatioToSixteenths,
  evaluateSatbOverSubBarZeroAlloc,
  evaluateSatbSubdivZeroAlloc,
  isSatbPatternCustomized,
} from '../engine/satbRhythms';
import {
  type BinaryScheduleSlot,
  CodeU8,
  ParamF32,
  atomicSchedule,
  readBarDissonance,
  readPerfEnergy,
  scaleGateByEnergy,
  scaleVelocityByEnergy,
} from '../engine/scheduleBuffer';
import { emitJuceEvent, isJucePluginHost, sendJuceAuditionChord } from '../engine/juceEnv';
import { inessaStore } from '../engine/stateMachine';
import { pianoSynth } from './pianoSynth';
import {
  MIDI_MASK_ARP,
  MIDI_MASK_HARMONY,
  MIDI_MASK_MELODY,
  webMidiBus,
} from './webMidiBus';

const POLL_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.1;

/**
 * Single Unified Lock-Free Lookahead Transport Scheduler.
 *
 * Reads strictly from the 5.1 KB L1-cache `atomicSchedule` double-buffer via
 * `acquireReadSlot()` and evaluates 4-voice SATB polyrhythms, the Arp engine,
 * and the Composer Melody Engine (Ch 7) into pre-allocated scratch buffers —
 * ZERO heap allocations, ZERO string lookups, and ONE shared (audioTime, midiTimeMs)
 * anchor pair per event.
 */
interface VisualTickSlot {
  audioTime: number;
  barIdx: number;
  beat: number;
  subTick: number;
  isBarDownbeat: boolean;
  hasArp: boolean;
  arpStepIdx: number;
  arpNoteMidi: number | null;
  hasMelody: boolean;
  melodyNoteMidi: number | null;
}

const ANCHOR_RING_SIZE = 16;
const VISUAL_QUEUE_SIZE = 32;

export class UnifiedScheduler {
  private timerId: number | null = null;
  private visualRafId: number | null = null;
  private isRunning = false;

  // Pre-allocated real-time scratch structs (reused every tick -> 0 GC pressure!)
  private readonly satbScratch = createSatbScratchBlock();
  private readonly arpScratch: ArpStepOut = { stepIdx: 0, midi: -1, voiceIdx: -1, velocity: 0, gateMul: 1, normY: 0 };
  private readonly melodyScratch = createMelodyStepOut();
  private readonly melodySubVoiceBuf = new Uint8Array(6);
  private readonly singleMidiNoteBuf = new Uint8Array(1);
  private sustainingRemainingSixteenths = 0;

  // Zero-alloc Audio-Crystal Playhead Ring (read at 60 FPS by Corridor3D & PianoRoll16 playhead overlay!)
  private readonly anchorBarSub = new Int32Array(ANCHOR_RING_SIZE);
  private readonly anchorAudioTime = new Float64Array(ANCHOR_RING_SIZE);
  private readonly anchorSixteenthSec = new Float64Array(ANCHOR_RING_SIZE);
  private anchorWrite = 0;
  private anchorCount = 0;
  private loopStartBarCache = 0;
  private loopEndBarCache = 16;

  // Pre-allocated visual tick ring so UI updates coalesce & fire on the exact audible vsync frame (zero lookahead burst!)
  private readonly visualQueue: VisualTickSlot[] = Array.from({ length: VISUAL_QUEUE_SIZE }, () => ({
    audioTime: 0,
    barIdx: 0,
    beat: 1,
    subTick: 0,
    isBarDownbeat: false,
    hasArp: false,
    arpStepIdx: 0,
    arpNoteMidi: null,
    hasMelody: false,
    melodyNoteMidi: null,
  }));
  private visualHead = 0;
  private visualTail = 0;
  private visualCount = 0;

  // Master musical grid tracked in 16th-note subdivisions (16 per 4/4 bar, 256 per 16-bar phrase)
  private nextSubdivAudioTime = 0;
  private subdivCounter = 0;
  private arpCounter = 0;
  private lastAppliedPhaseOffsetMs = 0;
  private prevChordsActive = 1;
  private prevArpActive = 0;
  private prevMelodyActive = 0;
  private prevSatbMask = 0x0f;

  private computeSatbActiveMask(slot: BinaryScheduleSlot): number {
    let m = 0;
    if (slot.codesU8[CodeU8.BASS_PATTERN] !== BassPatternCode.OFF) m |= 1;
    if (slot.codesU8[CodeU8.TENOR_PATTERN] !== TenorPatternCode.OFF) m |= 2;
    if (slot.codesU8[CodeU8.ALTO_PATTERN] !== AltoPatternCode.OFF) m |= 4;
    if (slot.codesU8[CodeU8.SOPRANO_ACTIVE] !== 0) m |= 8;
    return m;
  }

  /**
   * Zero-allocation O(1) lookup of any chord cluster currently sustaining at (barIdx, subdivInBar) —
   * including cross-bar chords placed in earlier bars (e.g. 3.4 -> 4.2)!
   * Populates sorted unique MIDI notes into `this.melodySubVoiceBuf`, writes remaining hold into
   * `this.sustainingRemainingSixteenths`, and returns voice count (0..6).
   */
  private extractSustainingCluster(
    slot: BinaryScheduleSlot,
    barIdx: number,
    subdivInBar: number
  ): number {
    this.sustainingRemainingSixteenths = 0;
    const grid = slot.importedGrid;
    if (!grid) return 0;
    const minSearchBar = barIdx > 3 ? barIdx - 3 : 0;
    for (let b = barIdx; b >= minSearchBar; b--) {
      if (slot.barHasNoteEvents[b] !== 1) continue;
      const barBase = b * 16;
      const maxS = b === barIdx ? subdivInBar : 15;
      const relTargetSub = (barIdx - b) * 16 + subdivInBar;
      for (let s = maxS; s >= 0; s--) {
        const evs = grid[barBase + s];
        if (!evs || evs.length === 0) continue;
        // Check if at least one note in this cluster is still sustaining at relTargetSub
        let maxRem = 0;
        for (let k = 0; k < evs.length; k++) {
          const rem = s + evs[k].durSixteenths - relTargetSub;
          if (rem > 0.05 && rem > maxRem) {
            maxRem = rem;
          }
        }
        if (maxRem <= 0.05) {
          // If this was the most recent onset in the current bar, stop scanning earlier clusters
          if (b === barIdx) return 0;
          continue;
        }
        let c = 0;
        for (let k = 0; k < evs.length && c < 6; k++) {
          if (s + evs[k].durSixteenths <= relTargetSub + 0.05) continue;
          const m = evs[k].midi & 0x7f;
          let dup = false;
          for (let j = 0; j < c; j++) {
            if (this.melodySubVoiceBuf[j] === m) {
              dup = true;
              break;
            }
          }
          if (!dup) this.melodySubVoiceBuf[c++] = m;
        }
        for (let i = 1; i < c; i++) {
          const key = this.melodySubVoiceBuf[i];
          let j = i - 1;
          while (j >= 0 && this.melodySubVoiceBuf[j] > key) {
            this.melodySubVoiceBuf[j + 1] = this.melodySubVoiceBuf[j];
            j--;
          }
          this.melodySubVoiceBuf[j + 1] = key;
        }
        this.sustainingRemainingSixteenths = maxRem;
        return c;
      }
    }
    return 0;
  }

  private clearVisualAndAnchors(): void {
    this.anchorWrite = 0;
    this.anchorCount = 0;
    this.visualHead = 0;
    this.visualTail = 0;
    this.visualCount = 0;
  }

  private recordPlayheadAnchor(
    barSub: number,
    audioTime: number,
    sixteenthSec: number,
    loopStartBar: number,
    loopEndBar: number
  ): void {
    const idx = this.anchorWrite;
    this.anchorBarSub[idx] = barSub;
    this.anchorAudioTime[idx] = audioTime;
    this.anchorSixteenthSec[idx] = sixteenthSec;
    this.anchorWrite = (idx + 1) & (ANCHOR_RING_SIZE - 1);
    if (this.anchorCount < ANCHOR_RING_SIZE) this.anchorCount++;
    this.loopStartBarCache = loopStartBar;
    this.loopEndBarCache = loopEndBar;
  }

  private enqueueVisualTick(
    audioTime: number,
    barIdx: number,
    beat: number,
    subTick: number,
    isBarDownbeat: boolean,
    hasArp: boolean,
    arpStepIdx: number,
    arpNoteMidi: number | null,
    hasMelody: boolean,
    melodyNoteMidi: number | null
  ): void {
    if (this.visualCount === VISUAL_QUEUE_SIZE) {
      // Drop oldest unconsumed tick if tab was backgrounded
      this.visualHead = (this.visualHead + 1) & (VISUAL_QUEUE_SIZE - 1);
      this.visualCount--;
    }
    const slot = this.visualQueue[this.visualTail];
    slot.audioTime = audioTime;
    slot.barIdx = barIdx;
    slot.beat = beat;
    slot.subTick = subTick;
    slot.isBarDownbeat = isBarDownbeat;
    slot.hasArp = hasArp;
    slot.arpStepIdx = arpStepIdx;
    slot.arpNoteMidi = arpNoteMidi;
    slot.hasMelody = hasMelody;
    slot.melodyNoteMidi = melodyNoteMidi;
    this.visualTail = (this.visualTail + 1) & (VISUAL_QUEUE_SIZE - 1);
    this.visualCount++;
  }

  private externalPlayheadBarPos: number | null = null;

  /** JUCE Plugin Host ONLY: injects DAW sample-accurate playhead bar position for 60-FPS PianoRoll/Corridor lock */
  setExternalHostPlayhead(barPos: number | null): void {
    this.externalPlayheadBarPos = barPos;
  }

  /**
   * 60-FPS hardware audio-crystal playhead position in continuous fractional bars.
   * Returns null when stopped; zero allocations, zero React renders, zero lookahead jitter!
   */
  getLivePlayheadBarPos(): number | null {
    if (this.externalPlayheadBarPos !== null) return this.externalPlayheadBarPos;
    if (!this.isRunning || this.anchorCount === 0) return null;
    const ctx = pianoSynth.getAudioContext();
    const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;

    let bestIdx = -1;
    let bestTime = -1e18;
    let earliestIdx = -1;
    let earliestTime = 1e18;

    for (let i = 0; i < this.anchorCount; i++) {
      const idx = (this.anchorWrite - 1 - i + ANCHOR_RING_SIZE) & (ANCHOR_RING_SIZE - 1);
      const t = this.anchorAudioTime[idx];
      if (t <= nowAudio + 0.002 && t > bestTime) {
        bestTime = t;
        bestIdx = idx;
      }
      if (t < earliestTime) {
        earliestTime = t;
        earliestIdx = idx;
      }
    }

    const useIdx = bestIdx >= 0 ? bestIdx : earliestIdx;
    if (useIdx < 0) return null;

    const aBarSub = this.anchorBarSub[useIdx];
    const aTime = this.anchorAudioTime[useIdx];
    const aStepSec = this.anchorSixteenthSec[useIdx] > 0.01 ? this.anchorSixteenthSec[useIdx] : 0.125;
    const elapsedSubs = Math.max(0, Math.min(2.5, (nowAudio - aTime) / aStepSec));
    let barPos = (aBarSub + elapsedSubs) / 16;

    const ls = this.loopStartBarCache;
    const le = Math.max(ls + 1, this.loopEndBarCache);
    const len = le - ls;
    while (barPos >= le) barPos -= len;
    while (barPos < ls) barPos += len;
    return barPos;
  }

  private startVisualPump(): void {
    if (this.visualRafId !== null || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }
    const pump = () => {
      if (!this.isRunning) {
        this.visualRafId = null;
        return;
      }
      const ctx = pianoSynth.getAudioContext();
      const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;

      // Coalesce all ticks due by this vsync frame into ONE React state dispatch!
      let latestBarIdx = -1;
      let latestBeat = 1;
      let latestSubTick = 0;
      let sawBarDownbeat = false;
      let hasArp = false;
      let latestArpStep = 0;
      let latestArpMidi: number | null = null;
      let hasMelody = false;
      let latestMelMidi: number | null = null;

      while (this.visualCount > 0) {
        const item = this.visualQueue[this.visualHead];
        if (item.audioTime > nowAudio + 0.006) break;
        latestBarIdx = item.barIdx;
        latestBeat = item.beat;
        latestSubTick = item.subTick;
        if (item.isBarDownbeat) sawBarDownbeat = true;
        if (item.hasArp) {
          hasArp = true;
          latestArpStep = item.arpStepIdx;
          latestArpMidi = item.arpNoteMidi;
        }
        if (item.hasMelody) {
          hasMelody = true;
          latestMelMidi = item.melodyNoteMidi;
        }
        this.visualHead = (this.visualHead + 1) & (VISUAL_QUEUE_SIZE - 1);
        this.visualCount--;
      }

      if (latestBarIdx >= 0 && (sawBarDownbeat || hasArp || hasMelody)) {
        // On a 100% empty FRESH deck with no mods/arp/melody/recording, skip React dispatches completely (0 renders!)
        let shouldDispatch = hasArp || hasMelody;
        if (!shouldDispatch && sawBarDownbeat) {
          const curSnap = inessaStore.getSnapshot();
          const hasAnyChord =
            curSnap.chords.bars[latestBarIdx]?.voicingMidi.length > 0 ||
            curSnap.chords.voicingMidi.length > 0;
          const hasAnyModGlyph =
            curSnap.modMatrix.dissonance.glyphId !== null ||
            curSnap.modMatrix.spread.glyphId !== null ||
            curSnap.modMatrix.cadence.glyphId !== null ||
            curSnap.modMatrix.duration.glyphId !== null;
          shouldDispatch =
            hasAnyChord ||
            hasAnyModGlyph ||
            curSnap.transport.recording ||
            curSnap.corridorView.extWindowOpen;
        }
        if (shouldDispatch) {
          inessaStore.dispatch({
            type: 'STEP_PLAYHEAD_TICK',
            barIdx: latestBarIdx,
            beat: latestBeat,
            subTick: latestSubTick,
            isBarDownbeat: sawBarDownbeat,
            arpStepIdx: hasArp ? latestArpStep : undefined,
            arpNoteMidi: hasArp ? latestArpMidi : undefined,
            melodyNoteMidi: hasMelody ? latestMelMidi : undefined,
          });
        }
      }

      this.visualRafId = window.requestAnimationFrame(pump);
    };
    this.visualRafId = window.requestAnimationFrame(pump);
  }

  private expandWithDoubleBass(voicingMidi: readonly number[], mode: 'OFF' | '8VB' | 'ARCO'): {
    pianoVoicing: readonly number[];
    subBassNote: number | null;
  } {
    if (voicingMidi.length === 0 || mode === 'OFF') {
      return { pianoVoicing: voicingMidi, subBassNote: null };
    }
    const lowest = voicingMidi[0];
    const subNote = lowest - 12 >= 24 ? lowest - 12 : lowest;
    if (mode === '8VB') {
      const expanded = voicingMidi.includes(subNote) ? voicingMidi : [subNote, ...voicingMidi];
      return { pianoVoicing: expanded, subBassNote: subNote };
    }
    return { pianoVoicing: voicingMidi, subBassNote: subNote };
  }

  /** Synchronously primes audio and fires an immediate chord for zero-latency pad jamming */
  triggerImmediateChord(voicingMidi: readonly number[], durationRatio = 0.72): void {
    const snap = inessaStore.getSnapshot();
    const effBpm = this.getEffectiveBpm(snap.transport.bpm, snap.transport.ppmFine);
    const barSec = (60 / effBpm) * 4;
    const frac16 = durationRatioToSixteenths(durationRatio) / 16;
    const durSec = Math.max(0.08, barSec * frac16);
    const { pianoVoicing, subBassNote } = this.expandWithDoubleBass(voicingMidi, snap.chords.doubleBass);
    const dynVel = scaleVelocityByDynamic(94, encodeDynamicLevel(snap.voiceLeading.dynamic));

    if (isJucePluginHost()) {
      const midiNotes =
        subBassNote !== null && !pianoVoicing.includes(subBassNote)
          ? [subBassNote, ...pianoVoicing]
          : pianoVoicing;
      sendJuceAuditionChord(midiNotes, dynVel, durSec * 1000);
      return;
    }

    const ctx = pianoSynth.prime();
    if (!snap.audio.primed && pianoSynth.isPrimed()) {
      inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
    }

    if (ctx) {
      const audioTime = ctx.currentTime + 0.004;
      const midiTimeMs = performance.now() + 4;
      pianoSynth.scheduleChord(pianoVoicing, audioTime, durSec, dynVel);
      if (snap.chords.doubleBass === 'ARCO' && subBassNote !== null) {
        pianoSynth.scheduleArcoContrabass(subBassNote, audioTime, durSec * 1.15, dynVel);
      }
      const midiNotes =
        subBassNote !== null && !pianoVoicing.includes(subBassNote)
          ? [subBassNote, ...pianoVoicing]
          : pianoVoicing;
      webMidiBus.scheduleChord(midiNotes, midiTimeMs, durSec * 1000, dynVel);
    } else {
      webMidiBus.scheduleChord(pianoVoicing, performance.now() + 4, durSec * 1000, dynVel);
    }
  }

  start(): void {
    if (isJucePluginHost()) {
      emitJuceEvent('toggleStandalonePlay', { play: true });
      return;
    }

    const ctx = pianoSynth.prime();
    if (!inessaStore.getSnapshot().audio.primed && pianoSynth.isPrimed()) {
      inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
    }

    if (this.isRunning) return;
    this.isRunning = true;
    this.clearVisualAndAnchors();

    const snap = inessaStore.getSnapshot();
    const totalBarsStart = Math.max(1, snap.chords.bars.length);
    const lsStart = snap.transport.loopEnabled
      ? Math.max(0, Math.min(totalBarsStart - 1, snap.transport.loopStart))
      : 0;
    const leStart = snap.transport.loopEnabled
      ? Math.max(lsStart + 1, Math.min(totalBarsStart, snap.transport.loopEnd))
      : totalBarsStart;
    const startBar =
      snap.transport.step >= lsStart && snap.transport.step < leStart
        ? snap.transport.step
        : lsStart;
    const startSub =
      startBar === snap.transport.step
        ? Math.max(0, Math.min(15, (snap.transport.beat - 1) * 4 + Math.floor(snap.transport.subTick / 25)))
        : 0;
    this.subdivCounter = startBar * 16 + startSub;
    this.arpCounter = startSub & 15;

    const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;
    this.lastAppliedPhaseOffsetMs = snap.transport.phaseOffsetMs;
    this.prevChordsActive = snap.chords.active ? 1 : 0;
    this.prevArpActive = snap.arp.active ? 1 : 0;
    this.prevMelodyActive = snap.melody.active ? 1 : 0;
    this.prevSatbMask = this.computeSatbActiveMask(atomicSchedule.acquireReadSlot());
    this.nextSubdivAudioTime = nowAudio + 0.02;

    inessaStore.dispatch({ type: 'PLAY' });
    this.tick();
    this.timerId = window.setInterval(() => this.tick(), POLL_INTERVAL_MS);
    this.startVisualPump();
  }

  stop(): void {
    if (isJucePluginHost()) {
      emitJuceEvent('toggleStandalonePlay', { play: false });
      return;
    }

    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.visualRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.visualRafId);
      this.visualRafId = null;
    }
    this.isRunning = false;
    this.clearVisualAndAnchors();
    webMidiBus.allNotesOff();
    inessaStore.dispatch({ type: 'STOP' });
  }

  /** Zero-latency Salamander audition for piano key clicks, note select/drag, and drawing (Guardrail #4) */
  auditionNote(midi: number, velocity = 94, durSec = 0.28): void {
    const safeMidi = Math.max(21, Math.min(108, Math.round(midi)));
    const safeVel = Math.max(1, Math.min(127, Math.round(velocity)));
    if (isJucePluginHost()) {
      sendJuceAuditionChord([safeMidi], safeVel, durSec * 1000);
      return;
    }
    const ctx = pianoSynth.prime();
    if (ctx) {
      const audioTime = ctx.currentTime + 0.003;
      const midiTimeMs = performance.now() + 3;
      pianoSynth.scheduleNote(safeMidi, audioTime, durSec, safeVel);
      webMidiBus.scheduleMelodyNote(safeMidi, midiTimeMs, durSec * 1000, safeVel);
    } else {
      webMidiBus.scheduleMelodyNote(safeMidi, performance.now() + 3, durSec * 1000, safeVel);
    }
  }

  /** Cleanly flush active MIDI Note-Offs when notes are deleted or moved during live playback (Guardrail #3) */
  flushMidiOnLiveEdit(): void {
    if (this.isRunning) {
      webMidiBus.allNotesOff();
    }
  }

  /** Live MPC/DJ hot-cue jump: snaps active playback immediately to barIdx + optional subdiv on touch/scrub */
  jumpToBar(barIdx: number, subdiv = 0): void {
    pianoSynth.prime();
    const snap = inessaStore.getSnapshot();
    const totalBars = Math.max(1, snap.chords.bars.length);
    const safeBar = Math.max(0, Math.min(totalBars - 1, Math.floor(barIdx)));
    const safeSub = Math.max(0, Math.min(15, Math.floor(subdiv)));
    this.subdivCounter = safeBar * 16 + safeSub;
    this.arpCounter = safeSub & 15;
    this.clearVisualAndAnchors();
    if (this.isRunning) {
      webMidiBus.allNotesOff();
      const ctx = pianoSynth.getAudioContext();
      const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;
      this.nextSubdivAudioTime = nowAudio + 0.006;
      this.tick();
    }
  }

  private getEffectiveBpm(bpm: number, ppmFine: number, bendCode = 1): number {
    const bendMul = bendCode === 2 ? 1.025 : bendCode === 0 ? 0.975 : 1.0;
    const eff = (bpm + ppmFine * 4) * bendMul;
    return eff < 40 ? 40 : eff > 228 ? 228 : eff;
  }

  private emitSatbScratch(
    subdivInBar: number,
    eventAudioTime: number,
    eventMidiTimeMs: number,
    sixteenthSec: number,
    dynCode: number,
    perfEnergy: number
  ): void {
    for (let eIdx = 0; eIdx < this.satbScratch.count; eIdx++) {
      const ev = this.satbScratch.slots[eIdx];
      const durSec = Math.max(0.08, ev.durSixteenths * sixteenthSec);
      const voiceOffsetSec = subdivInBar === 0 ? (ev.midiChannel - 1) * 0.004 : 0;
      const vAudioT = eventAudioTime + voiceOffsetSec;
      const vMidiT = eventMidiTimeMs + voiceOffsetSec * 1000;
      const scaledVel = scaleVelocityByEnergy(scaleVelocityByDynamic(ev.velocity, dynCode), perfEnergy);

      if (ev.noteCount === 1) {
        pianoSynth.scheduleNote(ev.notes[0], vAudioT, durSec, scaledVel);
      } else {
        pianoSynth.scheduleChord(ev.notes, vAudioT, durSec, scaledVel, ev.noteCount);
      }

      if (ev.triggerArco === 1 && ev.noteCount > 0) {
        const arcoNote = ev.notes[0] - 12 >= 24 ? ev.notes[0] - 12 : ev.notes[0];
        pianoSynth.scheduleArcoContrabass(arcoNote, vAudioT, durSec * 1.12, scaledVel);
      }

      webMidiBus.scheduleVoiceNotes(
        ev.midiChannel,
        ev.notes,
        vMidiT,
        durSec * 1000,
        scaledVel,
        ev.noteCount
      );
    }
  }

  private tick(): void {
    if (!this.isRunning) return;
    const ctx = pianoSynth.getAudioContext();
    if (ctx && ctx.state !== 'running') {
      void ctx.resume();
    }
    const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;
    const nowPerf = performance.now();

    // Apply any persistent CDJ/Nudge phaseOffsetMs delta immediately to the live timing grid
    // (+deltaMs = advance beat earlier; -deltaMs = retard beat later; ALL subsequent ticks inherit this shift!)
    const initSlot = atomicSchedule.acquireReadSlot();

    // Instant zero-stuck-note MIDI flush whenever CHD, ARP, MEL, or an individual SATB voice (B/T/A/S) is muted live!
    const curChdOn = initSlot.codesU8[CodeU8.CHORDS_ACTIVE];
    const curArpOn = initSlot.codesU8[CodeU8.ARP_ACTIVE];
    const curMelOn = initSlot.codesU8[CodeU8.MELODY_ACTIVE];
    const curSatbMask = this.computeSatbActiveMask(initSlot);
    let muteMask = 0;
    if (this.prevChordsActive === 1 && curChdOn === 0) muteMask |= MIDI_MASK_HARMONY;
    if (this.prevArpActive === 1 && curArpOn === 0) muteMask |= MIDI_MASK_ARP;
    if (this.prevMelodyActive === 1 && curMelOn === 0) muteMask |= MIDI_MASK_MELODY;
    const droppedSatb = this.prevSatbMask & ~curSatbMask;
    if (droppedSatb !== 0) {
      for (let v = 0; v < 4; v++) {
        if ((droppedSatb & (1 << v)) !== 0) {
          muteMask |= 1 << (v + 1); // WebMIDI Ch 2..5 (0-based 1..4)
        }
      }
    }
    if (muteMask !== 0) {
      webMidiBus.flushChannelsNow(muteMask);
    }
    this.prevChordsActive = curChdOn;
    this.prevArpActive = curArpOn;
    this.prevMelodyActive = curMelOn;
    this.prevSatbMask = curSatbMask;

    const curPhaseMs = initSlot.paramsF32[ParamF32.PHASE_OFFSET_MS];
    const deltaPhaseMs = curPhaseMs - this.lastAppliedPhaseOffsetMs;
    if (Math.abs(deltaPhaseMs) >= 0.05) {
      this.nextSubdivAudioTime -= deltaPhaseMs / 1000;
      this.lastAppliedPhaseOffsetMs = curPhaseMs;
    }

    // Guard against stale audio timestamp after tab suspend or async AudioContext wake
    if (this.nextSubdivAudioTime < nowAudio - 0.25) {
      this.nextSubdivAudioTime = nowAudio + 0.02;
    }

    while (this.nextSubdivAudioTime < nowAudio + LOOKAHEAD_SEC) {
      // Lock-free atomic read of the active L1-cache POD schedule slot (zero locks, zero allocs!)
      const preSlot = atomicSchedule.acquireReadSlot();
      const totalBars = preSlot.totalBars > 0 ? preSlot.totalBars : 16;
      const loopStartBar = Math.max(0, Math.min(totalBars - 1, preSlot.loopStartBar));
      const loopEndBar = Math.max(loopStartBar + 1, Math.min(totalBars, preSlot.loopEndBar));
      const loopStartSubdiv = loopStartBar * 16;
      const loopEndSubdiv = loopEndBar * 16;

      let safeSubdiv = this.subdivCounter;
      if (safeSubdiv < loopStartSubdiv || safeSubdiv >= loopEndSubdiv) {
        safeSubdiv = loopStartSubdiv;
      }
      const subdivInBar = safeSubdiv & 15;
      const barIdx = safeSubdiv >> 4;
      const beat = (subdivInBar >> 2) + 1;
      const subTick = (subdivInBar & 3) * 25;

      // 1. Advance glyph-modulated LFOs silently into L1 buffer on bar downbeats (ZERO React render inside lookahead!)
      if (subdivInBar === 0) {
        inessaStore.syncBarModulationSilently(barIdx);
      }

      // 2. Re-acquire slot in case bar modulation updated effective LFO values
      const slot = atomicSchedule.acquireReadSlot();
      const effBpm = this.getEffectiveBpm(
        slot.paramsF32[ParamF32.BPM],
        slot.paramsF32[ParamF32.PPM_FINE],
        slot.codesU8[CodeU8.NUDGE_BEND]
      );
      const sixteenthSec = 60 / effBpm / 4;

      // Record exact hardware AudioContext anchor for 60-FPS crystal-locked Corridor3D & PianoRoll16 playheads
      this.recordPlayheadAnchor(
        safeSubdiv,
        this.nextSubdivAudioTime,
        sixteenthSec,
        loopStartBar,
        loopEndBar
      );

      let tickHasArp = false;
      let tickArpStep = 0;
      let tickArpMidi: number | null = null;
      let tickHasMelody = false;
      let tickMelMidi: number | null = null;

      const swingOffsetSec =
        (subdivInBar & 1) === 1 ? sixteenthSec * slot.paramsF32[ParamF32.ARP_SWING] * 0.65 : 0;
      const eventAudioTime = this.nextSubdivAudioTime + swingOffsetSec;
      const eventMidiTimeMs = nowPerf + (eventAudioTime - nowAudio) * 1000;

      const voicingView = slot.barViews[barIdx];
      const voicingCount = slot.barCounts[barIdx];
      const prevBarIdx = barIdx > loopStartBar ? barIdx - 1 : loopEndBar - 1;
      const nextBarIdx = barIdx + 1 >= loopEndBar ? loopStartBar : barIdx + 1;
      const nextBarBassMidi = slot.barCounts[nextBarIdx] > 0 ? slot.barViews[nextBarIdx][0] : 48;
      const barDynRaw = slot.barDynamics[barIdx];
      const dynCode = barDynRaw < 6 ? barDynRaw : slot.codesU8[CodeU8.DYNAMIC_GLOBAL];
      const lockedDur16 = slot.barDurations[barIdx];
      const barDurRatio =
        lockedDur16 > 0 ? lockedDur16 / 16 : slot.paramsF32[ParamF32.DURATION_EFF];
      const barDisEff = readBarDissonance(
        slot,
        barIdx,
        slot.paramsF32[ParamF32.DISSONANCE_EFF]
      );

      // Resolve active sustaining sub-bar / cross-bar chord cluster once (shared by SATB, ARP & Melody, 0 allocs!)
      const perfEnergy = readPerfEnergy(slot);
      const sustainingClusterCount = slot.hasOriginalMidi
        ? this.extractSustainingCluster(slot, barIdx, subdivInBar)
        : 0;

      // 3. Per-Bar Exact Timed Chords/HR OR Zero-Alloc O(1) 4-Voice SATB Polyrhythms (including Sub-Bar SATB Groove!)
      if (slot.codesU8[CodeU8.CHORDS_ACTIVE] === 1) {
        const bassCode = slot.codesU8[CodeU8.BASS_PATTERN];
        const tenorCode = slot.codesU8[CodeU8.TENOR_PATTERN];
        const altoCode = slot.codesU8[CodeU8.ALTO_PATTERN];
        const sopranoHold = slot.codesU8[CodeU8.SOPRANO_HOLD] === 1;
        const doubleBassCode = slot.codesU8[CodeU8.DOUBLE_BASS];

        if (slot.barHasNoteEvents[barIdx] === 1 && slot.importedGrid) {
          const evs = slot.importedGrid[barIdx * 16 + subdivInBar];
          const hasOnset = Boolean(evs && evs.length > 0);
          let onsetMaxDur16 = 0;
          let onsetLowestMidi = 127;
          if (hasOnset && evs) {
            for (let i = 0; i < evs.length; i++) {
              if (evs[i].durSixteenths > onsetMaxDur16) onsetMaxDur16 = evs[i].durSixteenths;
              if (evs[i].midi < onsetLowestMidi) onsetLowestMidi = evs[i].midi;
            }
          }

          if (isSatbPatternCustomized(bassCode, tenorCode, altoCode, sopranoHold)) {
            // Chunk 3B: Live SATB Polyrhythm Groove tracking every sub-bar HR chord & Drop Breath!
            if (sustainingClusterCount > 0) {
              evaluateSatbOverSubBarZeroAlloc(
                subdivInBar,
                this.melodySubVoiceBuf,
                sustainingClusterCount,
                nextBarBassMidi,
                bassCode,
                tenorCode,
                altoCode,
                sopranoHold,
                doubleBassCode,
                hasOnset,
                hasOnset ? onsetMaxDur16 : this.sustainingRemainingSixteenths,
                this.sustainingRemainingSixteenths,
                this.satbScratch
              );
              this.emitSatbScratch(subdivInBar, eventAudioTime, eventMidiTimeMs, sixteenthSec, dynCode, perfEnergy);
            }
          } else {
            // Verbatim timed HR / imported MIDI notes (exact HOUSE stabs, TECHNO rolls, PUSH &4 ties, HALF-TM holds)
            if (hasOnset && evs) {
              for (let i = 0; i < evs.length; i++) {
                const ev = evs[i];
                const subDelaySec = ev.subFrac * sixteenthSec;
                const nAudioT = this.nextSubdivAudioTime + subDelaySec;
                const nMidiT = nowPerf + (nAudioT - nowAudio) * 1000;
                const durSec = Math.max(0.08, ev.durSixteenths * sixteenthSec);
                const scaledVel = scaleVelocityByEnergy(scaleVelocityByDynamic(ev.velocity, dynCode), perfEnergy);
                pianoSynth.scheduleNote(ev.midi, nAudioT, durSec, scaledVel);
                this.singleMidiNoteBuf[0] = ev.midi & 0x7f;
                webMidiBus.scheduleVoiceNotes(0, this.singleMidiNoteBuf, nMidiT, durSec * 1000, scaledVel, 1);
              }
              // Optional Double Bass (8VB / ARCO) synchronized strictly to harmonic cluster onsets!
              if (doubleBassCode !== 0 && onsetLowestMidi < 127) {
                const subNote = onsetLowestMidi - 12 >= 24 ? onsetLowestMidi - 12 : onsetLowestMidi;
                const subDurSec = Math.max(0.12, onsetMaxDur16 * sixteenthSec);
                const subVel = scaleVelocityByEnergy(scaleVelocityByDynamic(86, dynCode), perfEnergy);
                if (doubleBassCode === 2) {
                  pianoSynth.scheduleArcoContrabass(subNote, eventAudioTime, subDurSec * 1.08, subVel);
                } else {
                  pianoSynth.scheduleNote(subNote, eventAudioTime, subDurSec, subVel);
                }
                this.singleMidiNoteBuf[0] = subNote & 0x7f;
                webMidiBus.scheduleVoiceNotes(1, this.singleMidiNoteBuf, eventMidiTimeMs, subDurSec * 1000, subVel, 1);
              }
            }
          }
        } else {
          evaluateSatbSubdivZeroAlloc(
            subdivInBar,
            voicingView,
            voicingCount,
            nextBarBassMidi,
            bassCode,
            tenorCode,
            altoCode,
            sopranoHold,
            doubleBassCode,
            barDurRatio,
            this.satbScratch
          );
          this.emitSatbScratch(subdivInBar, eventAudioTime, eventMidiTimeMs, sixteenthSec, dynCode, perfEnergy);
        }
      }

      // 4. Zero-Allocation O(1) Chord-Gated ARP Clock (1/8, 1/16, 1/32)
      // Like a real hardware arpeggiator, ARP only sounds while chord notes are held (including cross-bar sustains!)
      if (slot.codesU8[CodeU8.ARP_ACTIVE] === 1) {
        let arpGateOpen = false;
        let arpVoices: ArrayLike<number> = voicingView;
        let arpVoiceCount = voicingCount;
        if (slot.barHasNoteEvents[barIdx] === 1) {
          if (sustainingClusterCount > 0) {
            arpGateOpen = true;
            arpVoices = this.melodySubVoiceBuf;
            arpVoiceCount = sustainingClusterCount;
          }
        } else if (voicingCount > 0) {
          const barHold16 = durationRatioToSixteenths(barDurRatio);
          arpGateOpen = subdivInBar < barHold16;
        } else if (sustainingClusterCount > 0) {
          // Cross-bar chord spilling into an empty bar (e.g. 3.4 -> 4.2)!
          arpGateOpen = true;
          arpVoices = this.melodySubVoiceBuf;
          arpVoiceCount = sustainingClusterCount;
        }

        const arpRateCode = slot.codesU8[CodeU8.ARP_RATE];
        const shouldFireArp = arpRateCode === 0 ? (subdivInBar & 1) === 0 : true;

        if (shouldFireArp) {
          const stepsToFire = arpRateCode === 2 ? 2 : 1;
          const baseStepSec =
            arpRateCode === 0 ? sixteenthSec * 2 : arpRateCode === 2 ? sixteenthSec * 0.5 : sixteenthSec;
          const stepDurSec = baseStepSec * scaleGateByEnergy(slot.paramsF32[ParamF32.ARP_GATE], perfEnergy);

          for (let sub = 0; sub < stepsToFire; sub++) {
            const stepIdx = this.arpCounter & 15;
            if (arpGateOpen && arpVoiceCount > 0) {
              const subOffsetSec = sub * (sixteenthSec * 0.5);
              const arpAudioT = eventAudioTime + subOffsetSec;
              const arpMidiT = eventMidiTimeMs + subOffsetSec * 1000;

              const proj = evaluateArpStepZeroAlloc(
                arpVoices,
                arpVoiceCount,
                slot.codesU8[CodeU8.ARP_COMPOSER],
                slot.codesU8[CodeU8.ARP_GLYPH],
                stepIdx,
                slot.paramsF32[ParamF32.SPREAD_EFF],
                barDisEff,
                this.arpScratch
              );

              if (proj.midi >= 0) {
                const effDur = stepDurSec * proj.gateMul;
                const scaledArpVel = scaleVelocityByEnergy(scaleVelocityByDynamic(proj.velocity, dynCode), perfEnergy);
                pianoSynth.scheduleNote(proj.midi, arpAudioT, effDur, scaledArpVel);
                webMidiBus.scheduleArpNote(proj.midi, arpMidiT, effDur * 1000, scaledArpVel);
              }

              tickHasArp = true;
              tickArpStep = stepIdx;
              tickArpMidi = proj.midi >= 0 ? proj.midi : null;
            } else {
              tickHasArp = true;
              tickArpStep = stepIdx;
              tickArpMidi = null;
            }
            this.arpCounter = (this.arpCounter + 1) & 15;
          }
        }
      }

      // 5. Zero-Allocation O(1) Composer Melody Engine OR Copy-on-Edit Custom Melody (Dedicated WebMIDI Ch 7)
      if (slot.codesU8[CodeU8.MELODY_ACTIVE] === 1) {
        if (slot.barCustomMelody[barIdx] === 1) {
          const customEvs = slot.customMelodyGrid
            ? slot.customMelodyGrid[barIdx * 16 + subdivInBar]
            : null;
          if (customEvs) {
            for (let i = 0; i < customEvs.length; i++) {
              const ev = customEvs[i];
              const subDelaySec = ev.subFrac * sixteenthSec;
              const melAudioT = eventAudioTime + subDelaySec + 0.002;
              const melMidiT = eventMidiTimeMs + subDelaySec * 1000 + 2;
              const melDurSec = Math.max(0.08, ev.durSixteenths * sixteenthSec);
              const scaledMelVel = scaleVelocityByEnergy(ev.velocity, perfEnergy);
              pianoSynth.scheduleNote(ev.midi, melAudioT, melDurSec, scaledMelVel);
              webMidiBus.scheduleMelodyNote(ev.midi, melMidiT, melDurSec * 1000, scaledMelVel);
              if (i === customEvs.length - 1) {
                tickHasMelody = true;
                tickMelMidi = ev.midi;
              }
            }
          }
        } else if (voicingCount > 0 || sustainingClusterCount > 0) {
          let activeMelVoicing: ArrayLike<number> = voicingView;
          let activeMelCount = voicingCount;
          if (slot.barHasNoteEvents[barIdx] === 1 || voicingCount === 0) {
            if (sustainingClusterCount > 0) {
              activeMelVoicing = this.melodySubVoiceBuf;
              activeMelCount = sustainingClusterCount;
            } else {
              activeMelCount = 0;
            }
          }
          if (activeMelCount > 0) {
            const scaleMask =
              slot.codesU8[CodeU8.SCALE_MASK_LO] | (slot.codesU8[CodeU8.SCALE_MASK_HI] << 8);
            const packedMel = slot.codesU8[CodeU8.MELODY_MOTION];
            const melMotionCode = packedMel & 0x0f;
            const melArcCode = (packedMel >>> 4) & 0x03;
            const melArcBars = melArcCode === 3 ? 1 : melArcCode === 2 ? 16 : melArcCode === 1 ? 8 : 4;
            const prevCount = slot.barCounts[prevBarIdx];
            const nextCount = slot.barCounts[nextBarIdx];
            const mel = evaluateMelodySubdivZeroAlloc(
              barIdx,
              subdivInBar,
              activeMelVoicing,
              activeMelCount,
              prevCount > 0 ? slot.barViews[prevBarIdx] : null,
              prevCount,
              nextCount > 0 ? slot.barViews[nextBarIdx] : null,
              nextCount,
              slot.codesU8[CodeU8.MELODY_COMPOSER],
              melMotionCode,
              melArcBars,
              slot.codesU8[CodeU8.CHORDS_GLYPH],
              scaleMask,
              barDurRatio,
              barDisEff,
              dynCode,
              this.melodyScratch,
              slot.codesU8[CodeU8.KEY_INFO]
            );

            if (mel.midi >= 0) {
              const melDurSec = Math.max(0.08, mel.durSixteenths * sixteenthSec);
              // Slight 2ms lyrical humanization ahead of chord block so lead sings clearly
              const melAudioT = eventAudioTime + 0.002;
              const melMidiT = eventMidiTimeMs + 2;
              const scaledMelVel = scaleVelocityByEnergy(mel.velocity, perfEnergy);
              pianoSynth.scheduleNote(mel.midi, melAudioT, melDurSec, scaledMelVel);
              webMidiBus.scheduleMelodyNote(mel.midi, melMidiT, melDurSec * 1000, scaledMelVel);
              tickHasMelody = true;
              tickMelMidi = mel.midi;
            }
          }
        }
      }

      // Enqueue ONE coalesced visual tick stamped with exact audio onset time (flushed by rAF on vsync!)
      this.enqueueVisualTick(
        this.nextSubdivAudioTime,
        barIdx,
        beat,
        subTick,
        subdivInBar === 0,
        tickHasArp,
        tickArpStep,
        tickArpMidi,
        tickHasMelody,
        tickMelMidi
      );

      const nextSubdiv = safeSubdiv + 1;
      this.subdivCounter = nextSubdiv >= loopEndSubdiv ? loopStartSubdiv : nextSubdiv;
      this.nextSubdivAudioTime += sixteenthSec;
    }
  }
}

export const unifiedScheduler = new UnifiedScheduler();
