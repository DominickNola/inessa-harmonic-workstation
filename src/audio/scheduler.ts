import { evaluateArpStepZeroAlloc, type ArpStepOut } from '../engine/arpEngine';
import {
  createMelodyStepOut,
  encodeDynamicLevel,
  evaluateMelodySubdivZeroAlloc,
  scaleVelocityByDynamic,
} from '../engine/melodyEngine';
import { createSatbScratchBlock, durationRatioToSixteenths, evaluateSatbSubdivZeroAlloc } from '../engine/satbRhythms';
import { CodeU8, ParamF32, atomicSchedule } from '../engine/scheduleBuffer';
import { inessaStore } from '../engine/stateMachine';
import { pianoSynth } from './pianoSynth';
import { webMidiBus } from './webMidiBus';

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
export class UnifiedScheduler {
  private timerId: number | null = null;
  private isRunning = false;

  // Pre-allocated real-time scratch structs (reused every tick -> 0 GC pressure!)
  private readonly satbScratch = createSatbScratchBlock();
  private readonly arpScratch: ArpStepOut = { stepIdx: 0, midi: -1, voiceIdx: -1, velocity: 0, gateMul: 1, normY: 0 };
  private readonly melodyScratch = createMelodyStepOut();

  // Master musical grid tracked in 16th-note subdivisions (16 per 4/4 bar, 256 per 16-bar phrase)
  private nextSubdivAudioTime = 0;
  private subdivCounter = 0;
  private arpCounter = 0;
  private lastAppliedPhaseOffsetMs = 0;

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
    const frac16 = durationRatioToSixteenths(durationRatio) / 16;
    const durSec = Math.max(0.08, barSec * frac16);
    const { pianoVoicing, subBassNote } = this.expandWithDoubleBass(voicingMidi, snap.chords.doubleBass);
    const dynVel = scaleVelocityByDynamic(94, encodeDynamicLevel(snap.voiceLeading.dynamic));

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
    const ctx = pianoSynth.prime();
    if (!inessaStore.getSnapshot().audio.primed && pianoSynth.isPrimed()) {
      inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
    }

    if (this.isRunning) return;
    this.isRunning = true;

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

  /** Zero-latency Salamander audition for piano key clicks, note select/drag, and drawing (Guardrail #4) */
  auditionNote(midi: number, velocity = 94, durSec = 0.28): void {
    const ctx = pianoSynth.prime();
    const safeMidi = Math.max(21, Math.min(108, Math.round(midi)));
    const safeVel = Math.max(1, Math.min(127, Math.round(velocity)));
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
    if (this.isRunning) {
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

      // 2. Re-acquire slot in case STEP_CLOCK_BAR updated effective modulation values
      const slot = atomicSchedule.acquireReadSlot();
      const effBpm = this.getEffectiveBpm(
        slot.paramsF32[ParamF32.BPM],
        slot.paramsF32[ParamF32.PPM_FINE],
        slot.codesU8[CodeU8.NUDGE_BEND]
      );
      const sixteenthSec = 60 / effBpm / 4;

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

      // 3. Per-Bar Exact Timed Chords/Imported MIDI OR Zero-Alloc O(1) 4-Voice SATB Polyrhythms
      if (slot.codesU8[CodeU8.CHORDS_ACTIVE] === 1) {
        if (slot.barHasNoteEvents[barIdx] === 1 && slot.importedGrid) {
          // O(1) lookup of exact timed chord / imported MIDI notes at this bar & 16th-note subdivision
          const evs = slot.importedGrid[barIdx * 16 + subdivInBar];
          if (evs) {
            for (let i = 0; i < evs.length; i++) {
              const ev = evs[i];
              const subDelaySec = ev.subFrac * sixteenthSec;
              const nAudioT = this.nextSubdivAudioTime + subDelaySec;
              const nMidiT = nowPerf + (nAudioT - nowAudio) * 1000;
              const durSec = Math.max(0.08, ev.durSixteenths * sixteenthSec);
              const scaledVel = scaleVelocityByDynamic(ev.velocity, dynCode);
              pianoSynth.scheduleNote(ev.midi, nAudioT, durSec, scaledVel);
              webMidiBus.scheduleArpNote(ev.midi, nMidiT, durSec * 1000, scaledVel);
            }
          }
          // Optional Double Bass (8VB / ARCO) reinforcement on bar downbeats
          if (subdivInBar === 0 && voicingCount > 0 && slot.codesU8[CodeU8.DOUBLE_BASS] !== 0) {
            const subNote = voicingView[0] - 12 >= 24 ? voicingView[0] - 12 : voicingView[0];
            const barDur = Math.max(0.24, sixteenthSec * 15);
            const subVel = scaleVelocityByDynamic(86, dynCode);
            if (slot.codesU8[CodeU8.DOUBLE_BASS] === 2) {
              pianoSynth.scheduleArcoContrabass(subNote, eventAudioTime, barDur, subVel);
            } else {
              pianoSynth.scheduleNote(subNote, eventAudioTime, barDur, subVel);
            }
          }
        } else {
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
            barDurRatio,
            this.satbScratch
          );

          for (let eIdx = 0; eIdx < satb.count; eIdx++) {
            const ev = satb.slots[eIdx];
            const durSec = Math.max(0.08, ev.durSixteenths * sixteenthSec);
            const voiceOffsetSec = subdivInBar === 0 ? (ev.midiChannel - 1) * 0.004 : 0;
            const vAudioT = eventAudioTime + voiceOffsetSec;
            const vMidiT = eventMidiTimeMs + voiceOffsetSec * 1000;
            const scaledVel = scaleVelocityByDynamic(ev.velocity, dynCode);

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
      }

      // 4. Zero-Allocation O(1) Chord-Gated ARP Clock (1/8, 1/16, 1/32)
      // Like a real hardware arpeggiator, ARP only sounds while chord notes are held inside the bar!
      if (slot.codesU8[CodeU8.ARP_ACTIVE] === 1) {
        let arpGateOpen = false;
        if (slot.barHasNoteEvents[barIdx] === 1 && slot.importedGrid) {
          const barBase = barIdx * 16;
          for (let s = 0; s <= subdivInBar; s++) {
            const evs = slot.importedGrid[barBase + s];
            if (!evs) continue;
            for (let k = 0; k < evs.length; k++) {
              if (s + evs[k].durSixteenths > subdivInBar + 0.05) {
                arpGateOpen = true;
                break;
              }
            }
            if (arpGateOpen) break;
          }
        } else if (voicingCount > 0) {
          const barHold16 = durationRatioToSixteenths(barDurRatio);
          arpGateOpen = subdivInBar < barHold16;
        }

        const arpRateCode = slot.codesU8[CodeU8.ARP_RATE];
        const shouldFireArp = arpRateCode === 0 ? (subdivInBar & 1) === 0 : true;

        if (shouldFireArp) {
          const stepsToFire = arpRateCode === 2 ? 2 : 1;
          const baseStepSec =
            arpRateCode === 0 ? sixteenthSec * 2 : arpRateCode === 2 ? sixteenthSec * 0.5 : sixteenthSec;
          const stepDurSec = baseStepSec * slot.paramsF32[ParamF32.ARP_GATE];

          for (let sub = 0; sub < stepsToFire; sub++) {
            const stepIdx = this.arpCounter & 15;
            if (arpGateOpen) {
              const subOffsetSec = sub * (sixteenthSec * 0.5);
              const arpAudioT = eventAudioTime + subOffsetSec;
              const arpMidiT = eventMidiTimeMs + subOffsetSec * 1000;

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
                const scaledArpVel = scaleVelocityByDynamic(proj.velocity, dynCode);
                pianoSynth.scheduleNote(proj.midi, arpAudioT, effDur, scaledArpVel);
                webMidiBus.scheduleArpNote(proj.midi, arpMidiT, effDur * 1000, scaledArpVel);
              }

              inessaStore.dispatch({
                type: 'STEP_ARP_TICK',
                stepIdx,
                noteMidi: proj.midi >= 0 ? proj.midi : null,
              });
            } else {
              inessaStore.dispatch({
                type: 'STEP_ARP_TICK',
                stepIdx,
                noteMidi: null,
              });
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
              pianoSynth.scheduleNote(ev.midi, melAudioT, melDurSec, ev.velocity);
              webMidiBus.scheduleMelodyNote(ev.midi, melMidiT, melDurSec * 1000, ev.velocity);
              if (i === customEvs.length - 1) {
                inessaStore.dispatch({ type: 'STEP_MELODY_TICK', noteMidi: ev.midi });
              }
            }
          }
        } else if (voicingCount > 0) {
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
            voicingView,
            voicingCount,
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
            slot.paramsF32[ParamF32.DISSONANCE_EFF],
            dynCode,
            this.melodyScratch
          );

          if (mel.midi >= 0) {
            const melDurSec = Math.max(0.08, mel.durSixteenths * sixteenthSec);
            // Slight 2ms lyrical humanization ahead of chord block so lead sings clearly
            const melAudioT = eventAudioTime + 0.002;
            const melMidiT = eventMidiTimeMs + 2;
            pianoSynth.scheduleNote(mel.midi, melAudioT, melDurSec, mel.velocity);
            webMidiBus.scheduleMelodyNote(mel.midi, melMidiT, melDurSec * 1000, mel.velocity);
            inessaStore.dispatch({ type: 'STEP_MELODY_TICK', noteMidi: mel.midi });
          }
        }
      }

      const nextSubdiv = safeSubdiv + 1;
      this.subdivCounter = nextSubdiv >= loopEndSubdiv ? loopStartSubdiv : nextSubdiv;
      this.nextSubdivAudioTime += sixteenthSec;
    }
  }
}

export const unifiedScheduler = new UnifiedScheduler();
