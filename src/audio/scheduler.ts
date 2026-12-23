import { evaluateArpStepZeroAlloc, type ArpStepOut } from '../engine/arpEngine';
import { createSatbScratchBlock, evaluateSatbSubdivZeroAlloc } from '../engine/satbRhythms';
import { CodeU8, ParamF32, atomicSchedule } from '../engine/scheduleBuffer';
import { inessaStore } from '../engine/stateMachine';
import { pianoSynth } from './pianoSynth';
import { webMidiBus } from './webMidiBus';

const POLL_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.1;

/**
 * Single Unified Lock-Free Lookahead Transport Scheduler.
 *
 * Reads strictly from the 516-byte L1-cache `atomicSchedule` double-buffer via
 * `acquireReadSlot()` and evaluates both 4-voice SATB polyrhythms and the Arp engine
 * into pre-allocated scratch buffers — ZERO heap allocations, ZERO string lookups,
 * and ONE shared (audioTime, midiTimeMs) anchor pair per event.
 */
export class UnifiedScheduler {
  private timerId: number | null = null;
  private isRunning = false;

  // Pre-allocated real-time scratch structs (reused every tick -> 0 GC pressure!)
  private readonly satbScratch = createSatbScratchBlock();
  private readonly arpScratch: ArpStepOut = { stepIdx: 0, midi: -1, velocity: 0, gateMul: 1, normY: 0 };

  // Master musical grid tracked in 16th-note subdivisions (16 per 4/4 bar, 256 per 16-bar phrase)
  private nextSubdivAudioTime = 0;
  private subdivCounter = 0;
  private arpCounter = 0;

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
    const ctx = pianoSynth.prime();
    const snap = inessaStore.getSnapshot();
    if (!snap.audio.primed && pianoSynth.isPrimed()) {
      inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
    }

    const effBpm = this.getEffectiveBpm(snap.transport.bpm, snap.transport.ppmFine);
    const barSec = (60 / effBpm) * 4;
    const durSec = Math.max(0.28, barSec * Math.max(0.25, durationRatio));
    const { pianoVoicing, subBassNote } = this.expandWithDoubleBass(voicingMidi, snap.chords.doubleBass);

    if (ctx) {
      const audioTime = ctx.currentTime + 0.004;
      const midiTimeMs = performance.now() + 4;
      pianoSynth.scheduleChord(pianoVoicing, audioTime, durSec, 96);
      if (snap.chords.doubleBass === 'ARCO' && subBassNote !== null) {
        pianoSynth.scheduleArcoContrabass(subBassNote, audioTime, durSec * 1.15, 96);
      }
      const midiNotes =
        subBassNote !== null && !pianoVoicing.includes(subBassNote)
          ? [subBassNote, ...pianoVoicing]
          : pianoVoicing;
      webMidiBus.scheduleChord(midiNotes, midiTimeMs, durSec * 1000, 96);
    } else {
      webMidiBus.scheduleChord(pianoVoicing, performance.now() + 4, durSec * 1000, 96);
    }
  }

  start(): void {
    const ctx = pianoSynth.prime();
    if (!inessaStore.getSnapshot().audio.primed && pianoSynth.isPrimed()) {
      inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
    }

    if (this.isRunning) return;
    this.isRunning = true;

    const snap = inessaStore.getSnapshot();
    this.subdivCounter = snap.transport.step * 16;
    this.arpCounter = 0;

    const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;
    this.nextSubdivAudioTime = nowAudio + 0.02;

    inessaStore.dispatch({ type: 'PLAY' });
    this.tick();
    this.timerId = window.setInterval(() => this.tick(), POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.isRunning = false;
    webMidiBus.allNotesOff();
    inessaStore.dispatch({ type: 'STOP' });
  }

  private getEffectiveBpm(bpm: number, ppmFine: number): number {
    const eff = bpm + ppmFine * 4;
    return eff < 40 ? 40 : eff > 228 ? 228 : eff;
  }

  private tick(): void {
    if (!this.isRunning) return;
    const ctx = pianoSynth.getAudioContext();
    if (ctx && ctx.state !== 'running') {
      void ctx.resume();
    }
    const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;
    const nowPerf = performance.now();
    // Guard against stale audio timestamp after tab suspend or async AudioContext wake
    if (this.nextSubdivAudioTime < nowAudio - 0.25) {
      this.nextSubdivAudioTime = nowAudio + 0.02;
    }

    while (this.nextSubdivAudioTime < nowAudio + LOOKAHEAD_SEC) {
      const subdivInBar = this.subdivCounter & 15;
      const barIdx = (this.subdivCounter >> 4) & 15;
      const beat = (subdivInBar >> 2) + 1;
      const subTick = ((subdivInBar & 3) * 25);

      // 1. Advance independent UI/modulation clocks on bar boundary or subtick
      if (subdivInBar === 0) {
        inessaStore.dispatch({ type: 'STEP_CLOCK_BAR', barIdx });
      } else {
        inessaStore.dispatch({
          type: 'STEP_CLOCK_SUBTICK',
          bar: barIdx + 1,
          beat,
          subTick,
        });
      }

      // 2. Lock-free atomic read of the active 516-byte POD schedule slot (zero locks, zero allocs!)
      const slot = atomicSchedule.acquireReadSlot();
      const effBpm = this.getEffectiveBpm(
        slot.paramsF32[ParamF32.BPM],
        slot.paramsF32[ParamF32.PPM_FINE]
      );
      const sixteenthSec = 60 / effBpm / 4;

      const swingOffsetSec =
        (subdivInBar & 1) === 1 ? sixteenthSec * slot.paramsF32[ParamF32.ARP_SWING] * 0.65 : 0;
      const eventAudioTime = this.nextSubdivAudioTime + swingOffsetSec;
      const eventMidiTimeMs = nowPerf + (eventAudioTime - nowAudio) * 1000;

      const voicingView = slot.barViews[barIdx];
      const voicingCount = slot.barCounts[barIdx];
      const nextBarIdx = (barIdx + 1) & 15;
      const nextBarBassMidi = slot.barCounts[nextBarIdx] > 0 ? slot.barViews[nextBarIdx][0] : 48;

      // 3. Zero-Allocation O(1) 4-Voice SATB Register Polyrhythms (Bass, Tenor, Alto, Soprano Hold)
      if (slot.codesU8[CodeU8.CHORDS_ACTIVE] === 1) {
        const satb = evaluateSatbSubdivZeroAlloc(
          subdivInBar,
          voicingView,
          voicingCount,
          nextBarBassMidi,
          slot.codesU8[CodeU8.BASS_PATTERN],
          slot.codesU8[CodeU8.TENOR_PATTERN],
          slot.codesU8[CodeU8.ALTO_PATTERN],
          slot.codesU8[CodeU8.SOPRANO_HOLD] === 1,
          slot.codesU8[CodeU8.DOUBLE_BASS],
          slot.paramsF32[ParamF32.DURATION_EFF],
          this.satbScratch
        );

        for (let eIdx = 0; eIdx < satb.count; eIdx++) {
          const ev = satb.slots[eIdx];
          const durSec = Math.max(0.08, ev.durSixteenths * sixteenthSec);
          const voiceOffsetSec = subdivInBar === 0 ? (ev.midiChannel - 1) * 0.004 : 0;
          const vAudioT = eventAudioTime + voiceOffsetSec;
          const vMidiT = eventMidiTimeMs + voiceOffsetSec * 1000;

          if (ev.noteCount === 1) {
            pianoSynth.scheduleNote(ev.notes[0], vAudioT, durSec, ev.velocity);
          } else {
            pianoSynth.scheduleChord(ev.notes, vAudioT, durSec, ev.velocity, ev.noteCount);
          }

          if (ev.triggerArco === 1 && ev.noteCount > 0) {
            const arcoNote = ev.notes[0] - 12 >= 24 ? ev.notes[0] - 12 : ev.notes[0];
            pianoSynth.scheduleArcoContrabass(arcoNote, vAudioT, durSec * 1.12, ev.velocity);
          }

          webMidiBus.scheduleVoiceNotes(
            ev.midiChannel,
            ev.notes,
            vMidiT,
            durSec * 1000,
            ev.velocity,
            ev.noteCount
          );
        }
      }

      // 4. Zero-Allocation O(1) Independent ARP Clock (1/8, 1/16, 1/32)
      if (slot.codesU8[CodeU8.ARP_ACTIVE] === 1) {
        const arpRateCode = slot.codesU8[CodeU8.ARP_RATE];
        const shouldFireArp = arpRateCode === 0 ? (subdivInBar & 1) === 0 : true;

        if (shouldFireArp) {
          const stepsToFire = arpRateCode === 2 ? 2 : 1;
          const baseStepSec =
            arpRateCode === 0 ? sixteenthSec * 2 : arpRateCode === 2 ? sixteenthSec * 0.5 : sixteenthSec;
          const stepDurSec = baseStepSec * slot.paramsF32[ParamF32.ARP_GATE];

          for (let sub = 0; sub < stepsToFire; sub++) {
            const subOffsetSec = sub * (sixteenthSec * 0.5);
            const arpAudioT = eventAudioTime + subOffsetSec;
            const arpMidiT = eventMidiTimeMs + subOffsetSec * 1000;

            const stepIdx = this.arpCounter & 15;
            const proj = evaluateArpStepZeroAlloc(
              voicingView,
              voicingCount,
              slot.codesU8[CodeU8.ARP_COMPOSER],
              slot.codesU8[CodeU8.ARP_GLYPH],
              stepIdx,
              slot.paramsF32[ParamF32.SPREAD_EFF],
              slot.paramsF32[ParamF32.DISSONANCE_EFF],
              this.arpScratch
            );

            if (proj.midi >= 0) {
              const effDur = stepDurSec * proj.gateMul;
              pianoSynth.scheduleNote(proj.midi, arpAudioT, effDur, proj.velocity);
              webMidiBus.scheduleArpNote(proj.midi, arpMidiT, effDur * 1000, proj.velocity);
            }

            inessaStore.dispatch({
              type: 'STEP_ARP_TICK',
              stepIdx,
              noteMidi: proj.midi >= 0 ? proj.midi : null,
            });
            this.arpCounter = (this.arpCounter + 1) & 15;
          }
        }
      }

      this.subdivCounter = (this.subdivCounter + 1) & 255;
      this.nextSubdivAudioTime += sixteenthSec;
    }
  }
}

export const unifiedScheduler = new UnifiedScheduler();
