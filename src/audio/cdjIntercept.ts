import { inessaStore } from '../engine/stateMachine';
import { unifiedScheduler } from './scheduler';
import { webMidiBus } from './webMidiBus';

/**
 * Transparent CDJ Packet Interceptor & Phase-Shifted Relay (Wave A).
 *
 * Design Contract:
 *  1. Intercepts incoming CDJ / Pro DJ Link / MIDI Clock inputs (0xF8 Clock, 0xFA Start,
 *     0xFB Continue, 0xFC Stop, 0xF2 Song Position Pointer).
 *  2. STRIPS rigid bar/beat hard-locks (0xF2 Song Position Pointer & forced beat-grid snaps)
 *     so CDJ packets NEVER lock INESSA's bars/beats or force the piano late.
 *  3. PASSES Play (0xFA), Continue (0xFB), Stop (0xFC), and EMA-smoothed BPM transparently
 *     to BOTH INESSA's scheduler and downstream DAWs (Ableton / Logic / Studio One) so full
 *     transport parity is preserved as if not intercepting!
 *  4. RELAYS outgoing timing with the user's persistent `phaseOffsetMs` applied so once you
 *     nudge Bar 4.1 -> 4.1.3, every subsequent tick stays cleanly shifted by that exact offset.
 */

const MIDI_CLOCK = 0xf8;
const MIDI_START = 0xfa;
const MIDI_CONTINUE = 0xfb;
const MIDI_STOP = 0xfc;
const MIDI_SPP = 0xf2; // Song Position Pointer — hard bar/beat lock we STRIP!

export interface InterceptPacketResult {
  readonly action: 'clock' | 'start' | 'continue' | 'stop' | 'stripped_lock' | 'ignored';
  readonly smoothedBpm: number | null;
  readonly relayedTimestampMs: number | null;
}

export class CdjPacketInterceptor {
  private access: MIDIAccess | null = null;
  private boundInputs: MIDIInput[] = [];
  private lastClockMs: number | null = null;
  private emaIntervalMs: number | null = null;
  private clockPulseCount = 0;

  async attachWebMidiInputs(): Promise<{ connected: boolean; inputName: string }> {
    let access = webMidiBus.getMidiAccess();
    if (!access && typeof navigator !== 'undefined' && navigator.requestMIDIAccess) {
      try {
        access = await navigator.requestMIDIAccess({ sysex: false });
      } catch {
        access = null;
      }
    }
    this.detachInputs();
    this.access = access;
    if (!access) {
      inessaStore.dispatch({
        type: 'SET_CDJ_INTERCEPT',
        connected: false,
        inputName: 'No CDJ/MIDI In',
      });
      return { connected: false, inputName: 'No CDJ/MIDI In' };
    }

    const names: string[] = [];
    access.inputs.forEach((input) => {
      input.onmidimessage = (ev: MIDIMessageEvent) => {
        if (!ev.data || ev.data.length === 0) return;
        this.processIncomingPacket(ev.data, ev.timeStamp || performance.now());
      };
      this.boundInputs.push(input);
      if (input.name) names.push(input.name);
    });

    const connected = this.boundInputs.length > 0;
    const inputName = connected ? names[0] ?? 'MIDI Clock In' : 'No CDJ/MIDI In';
    inessaStore.dispatch({
      type: 'SET_CDJ_INTERCEPT',
      connected,
      inputName,
    });
    return { connected, inputName };
  }

  detachInputs(): void {
    for (let i = 0; i < this.boundInputs.length; i++) {
      this.boundInputs[i].onmidimessage = null;
    }
    this.boundInputs = [];
    this.lastClockMs = null;
    this.emaIntervalMs = null;
    this.clockPulseCount = 0;
  }

  /**
   * Core pure/deterministic packet intercept handler (also directly unit-testable in Node!).
   * Intercepts incoming bytes, strips 0xF2 bar/beat locks, computes EMA BPM, applies persistent
   * `phaseOffsetMs`, and transparently relays Play/Stop/Clock forward to INESSA & downstream DAWs.
   */
  processIncomingPacket(data: ArrayLike<number>, timestampMs: number): InterceptPacketResult {
    const snap = inessaStore.getSnapshot();
    const status = data[0] & 0xff;
    const interceptOn = snap.transport.cdjIntercept.enabled;
    const phaseShiftMs = snap.transport.phaseOffsetMs;
    // Positive phaseOffsetMs advances downstream clock/trigger earlier; negative retards later
    const relayedTs = Math.max(0, timestampMs - phaseShiftMs);

    // 1. STRIP hard bar/beat locks (0xF2 Song Position Pointer) whenever intercept is active!
    if (status === MIDI_SPP) {
      if (interceptOn) {
        inessaStore.dispatch({ type: 'SET_CDJ_INTERCEPT', incrementStripped: true });
        return { action: 'stripped_lock', smoothedBpm: null, relayedTimestampMs: null };
      }
      return { action: 'ignored', smoothedBpm: null, relayedTimestampMs: null };
    }

    // 2. Transparent Transport Pass-Through: Play (0xFA), Continue (0xFB), Stop (0xFC)
    if (status === MIDI_START) {
      this.lastClockMs = null;
      this.clockPulseCount = 0;
      webMidiBus.sendRealtimeByte(MIDI_START, relayedTs);
      if (interceptOn) {
        unifiedScheduler.start();
      }
      return { action: 'start', smoothedBpm: null, relayedTimestampMs: relayedTs };
    }

    if (status === MIDI_CONTINUE) {
      webMidiBus.sendRealtimeByte(MIDI_CONTINUE, relayedTs);
      if (interceptOn) {
        unifiedScheduler.start();
      }
      return { action: 'continue', smoothedBpm: null, relayedTimestampMs: relayedTs };
    }

    if (status === MIDI_STOP) {
      this.lastClockMs = null;
      webMidiBus.sendRealtimeByte(MIDI_STOP, relayedTs);
      if (interceptOn) {
        unifiedScheduler.stop();
      }
      return { action: 'stop', smoothedBpm: null, relayedTimestampMs: relayedTs };
    }

    // 3. 24 PPQN Timing Clock (0xF8): Smooth BPM + Relay with persistent phaseOffsetMs, NO bar/beat lock!
    if (status === MIDI_CLOCK) {
      let smoothedBpm: number | null = null;
      if (this.lastClockMs !== null) {
        const dtMs = timestampMs - this.lastClockMs;
        // Valid 24 PPQN pulse interval for 40..228 BPM is ~10.9ms..62.5ms
        if (dtMs >= 10.5 && dtMs <= 65.0) {
          this.emaIntervalMs =
            this.emaIntervalMs === null ? dtMs : this.emaIntervalMs * 0.88 + dtMs * 0.12;
          const rawBpm = 60_000 / (this.emaIntervalMs * 24);
          smoothedBpm = Math.round(rawBpm * 50) / 50; // 0.02 BPM CDJ precision!
        }
      }
      this.lastClockMs = timestampMs;
      this.clockPulseCount += 1;

      webMidiBus.sendRealtimeByte(MIDI_CLOCK, relayedTs);

      // Update smoothed external BPM every 6 pulses (~1/16th note) without ever locking bar/beat!
      if (interceptOn && smoothedBpm !== null && this.clockPulseCount % 6 === 0) {
        const clampedInt = Math.max(40, Math.min(220, Math.round(smoothedBpm)));
        const fracTrim = Math.max(-1, Math.min(1, (smoothedBpm - clampedInt) / 4));
        inessaStore.dispatch({
          type: 'SET_CDJ_INTERCEPT',
          externalBpm: smoothedBpm,
        });
        if (Math.abs(clampedInt - snap.transport.bpm) >= 1) {
          inessaStore.dispatch({ type: 'SET_BPM', bpm: clampedInt });
        }
        if (Math.abs(fracTrim - snap.transport.ppmFine) >= 0.005) {
          inessaStore.dispatch({ type: 'SET_PPM_FINE', value: fracTrim });
        }
      }

      return { action: 'clock', smoothedBpm, relayedTimestampMs: relayedTs };
    }

    return { action: 'ignored', smoothedBpm: null, relayedTimestampMs: null };
  }

  getMidiAccess(): MIDIAccess | null {
    return this.access;
  }
}

export const cdjInterceptor = new CdjPacketInterceptor();
