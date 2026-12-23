import { evaluateArpStepO1 } from '../engine/arpEngine';
import { inessaStore } from '../engine/stateMachine';
import { pianoSynth } from './pianoSynth';
import { webMidiBus } from './webMidiBus';

const POLL_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.1;

/**
 * Single Unified Lookahead Transport Scheduler.
 * Computes ONE shared (audioTime, midiTimeMs) anchor pair per event so
 * pianoSynth.ts and webMidiBus.ts (Ch 1–6) stay sample/timestamp-locked with zero smear.
 */
export class UnifiedScheduler {
  private timerId: number | null = null;
  private isRunning = false;

  // Master musical grid tracked in 16th-note subdivisions (16 per 4/4 bar, 256 per 16-bar phrase)
  private nextSubdivAudioTime = 0;
  private subdivCounter = 0; // 0..255 (16 bars * 16 sixteenths)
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
    // ARCO: keep crisp piano voicing + sustain orchestral bowed Contrabass an octave below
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
    return Math.max(40, Math.min(228, bpm + ppmFine * 4));
  }

  private tick(): void {
    if (!this.isRunning) return;
    const ctx = pianoSynth.getAudioContext();
    const nowAudio = ctx ? ctx.currentTime : performance.now() / 1000;
    const nowPerf = performance.now();

    while (this.nextSubdivAudioTime < nowAudio + LOOKAHEAD_SEC) {
      const snap = inessaStore.getSnapshot();
      const effBpm = this.getEffectiveBpm(snap.transport.bpm, snap.transport.ppmFine);
      const sixteenthSec = 60 / effBpm / 4;

      const subdivInBar = this.subdivCounter % 16; // 0..15
      const barIdx = Math.floor(this.subdivCounter / 16) % 16; // 0..15
      const beat = Math.floor(subdivInBar / 4) + 1; // 1..4
      const subTick = Math.round(((subdivInBar % 4) / 4) * 100);

      // Apply swing on odd 16th steps for arp timing
      const swingOffsetSec = subdivInBar % 2 === 1 ? sixteenthSec * snap.arp.swing * 0.65 : 0;
      const eventAudioTime = this.nextSubdivAudioTime + swingOffsetSec;
      const deltaMs = (eventAudioTime - nowAudio) * 1000;
      const eventMidiTimeMs = nowPerf + deltaMs;

      // 1. Bar boundary -> advance independent CHORDS/MOD clocks & fire chord / double bass
      if (subdivInBar === 0) {
        const updated = inessaStore.dispatch({ type: 'STEP_CLOCK_BAR', barIdx });
        const barSlot = updated.chords.bars[barIdx];
        const durRatio = Math.max(0.18, updated.modMatrix.duration.effective);
        const chordDurSec = sixteenthSec * 16 * durRatio;
        const { pianoVoicing, subBassNote } = this.expandWithDoubleBass(
          barSlot.voicingMidi,
          updated.chords.doubleBass
        );

        if (updated.chords.active) {
          pianoSynth.scheduleChord(pianoVoicing, eventAudioTime, chordDurSec, 90);
          const midiNotes =
            subBassNote !== null && !pianoVoicing.includes(subBassNote)
              ? [subBassNote, ...pianoVoicing]
              : pianoVoicing;
          webMidiBus.scheduleChord(midiNotes, eventMidiTimeMs, chordDurSec * 1000, 90);
        } else if (updated.chords.doubleBass === '8VB' && subBassNote !== null) {
          // Even with block chords muted, 8VB anchors a clean solo bass pedal under solo Arps!
          pianoSynth.scheduleNote(subBassNote, eventAudioTime, chordDurSec * 1.1, 96);
          webMidiBus.scheduleChord([subBassNote], eventMidiTimeMs, chordDurSec * 1000, 96);
        }

        if (updated.chords.doubleBass === 'ARCO' && subBassNote !== null) {
          pianoSynth.scheduleArcoContrabass(subBassNote, eventAudioTime, chordDurSec * 1.18, 94);
        }
      } else {
        inessaStore.dispatch({
          type: 'STEP_CLOCK_SUBTICK',
          bar: barIdx + 1,
          beat,
          subTick,
        });
      }

      // 2. Independent ARP clock firing on 1/8, 1/16, or 1/32 rate
      const latest = inessaStore.getSnapshot();
      if (latest.arp.active) {
        const shouldFireArp =
          latest.arp.rate === '1/8' ? subdivInBar % 2 === 0 : true;

        if (shouldFireArp) {
          const stepsToFire = latest.arp.rate === '1/32' ? 2 : 1;
          for (let sub = 0; sub < stepsToFire; sub++) {
            const subOffsetSec = sub * (sixteenthSec * 0.5);
            const arpAudioT = eventAudioTime + subOffsetSec;
            const arpMidiT = eventMidiTimeMs + subOffsetSec * 1000;
            const stepDurSec =
              (latest.arp.rate === '1/8' ? sixteenthSec * 2 : latest.arp.rate === '1/32' ? sixteenthSec * 0.5 : sixteenthSec) *
              latest.arp.gate;

            const stepIdx = this.arpCounter % 16;
            const proj = evaluateArpStepO1({
              voicingMidi: latest.chords.voicingMidi,
              composer: latest.arp.composer,
              glyphId: latest.arp.glyphId,
              stepIdx,
              spread: latest.modMatrix.spread.effective,
              dissonance: latest.modMatrix.dissonance.effective,
            });

            if (proj.midi !== null) {
              const effDur = stepDurSec * proj.gateMul;
              pianoSynth.scheduleNote(proj.midi, arpAudioT, effDur, proj.velocity);
              webMidiBus.scheduleArpNote(proj.midi, arpMidiT, effDur * 1000, proj.velocity);
            }

            inessaStore.dispatch({
              type: 'STEP_ARP_TICK',
              stepIdx,
              noteMidi: proj.midi,
            });
            this.arpCounter = (this.arpCounter + 1) % 16;
          }
        }
      }

      this.subdivCounter = (this.subdivCounter + 1) % 256;
      this.nextSubdivAudioTime += sixteenthSec;
    }
  }
}

export const unifiedScheduler = new UnifiedScheduler();
