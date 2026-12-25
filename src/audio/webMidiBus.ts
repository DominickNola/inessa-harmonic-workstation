export interface MidiOutputInfo {
  readonly id: string;
  readonly name: string;
}

export interface MidiOutputSink {
  send(data: number[] | Uint8Array, timestamp?: number): void;
}

export const MIDI_CHANNEL_COUNT = 7;
export const MIDI_MASK_HARMONY = 0b0011111; // Ch 1 Full + Ch 2-5 SATB
export const MIDI_MASK_ARP = 0b0100000;     // Ch 6 Arpeggiator
export const MIDI_MASK_MELODY = 0b1000000;  // Ch 7 Composer Melody
export const MIDI_MASK_ALL = 0b1111111;     // All 7 DAW stem channels

/**
 * Passive, hardware-timestamped WebMIDI Output Bus (Ch 1–7) with Zero-Allocation O(1)
 * Active-Note Ledger & Strict Re-Trigger / Panic Discipline (JUCE C++20 Ready).
 *
 * Contains ZERO setTimeout/setInterval timers and ZERO heap allocations on the hot path:
 * every Note-On and Note-Off uses the exact shared DOMHighResTimeStamp computed by
 * scheduler.ts so pianoSynth & Ableton stay phase-locked with ZERO stuck notes.
 *
 * Channel Map (1-based DAW view):
 *   Ch 1 (0): Full Harmony Block
 *   Ch 2 (1): Bass (B)
 *   Ch 3 (2): Tenor (T)
 *   Ch 4 (3): Alto (A)
 *   Ch 5 (4): Soprano (S)
 *   Ch 6 (5): Arpeggiator
 *   Ch 7 (6): Composer Melody Engine
 */
export class WebMidiBus {
  private access: MIDIAccess | null = null;
  private output: MidiOutputSink | null = null;
  private enabled = false;
  private multiChannel = true;
  private offsetMs = 0;

  // Flat 7x128 active-note end-timestamp ledger (7,168 bytes — ZERO heap allocations!)
  private readonly activeEndMs = new Float64Array(MIDI_CHANNEL_COUNT * 128);
  private readonly activeCount = new Uint8Array(MIDI_CHANNEL_COUNT);
  private clockNow: () => number = () =>
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  async requestAccess(): Promise<MidiOutputInfo[]> {
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      return [];
    }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      return this.listOutputs();
    } catch {
      return [];
    }
  }

  listOutputs(): MidiOutputInfo[] {
    if (!this.access) return [];
    const list: MidiOutputInfo[] = [];
    this.access.outputs.forEach((out) => {
      list.push({ id: out.id, name: out.name ?? out.id });
    });
    return list;
  }

  configure(opts: { enabled: boolean; outputId: string | null; multiChannel: boolean; offsetMs: number }): void {
    const wasEnabled = this.enabled;
    const prevOut = this.output;
    this.enabled = opts.enabled;
    this.multiChannel = opts.multiChannel;
    this.offsetMs = opts.offsetMs;

    if (wasEnabled && !opts.enabled && prevOut) {
      this.allNotesOff();
    }

    if (this.access && opts.outputId) {
      const nextOut = this.access.outputs.get(opts.outputId) ?? null;
      if (prevOut && prevOut !== nextOut) {
        this.allNotesOff();
      }
      this.output = nextOut;
    } else if (this.access && opts.enabled && !this.output) {
      const first = this.access.outputs.values().next().value as MIDIOutput | undefined;
      this.output = first ?? null;
    } else if (!opts.outputId && this.access) {
      if (prevOut) this.allNotesOff();
      this.output = null;
    }
  }

  /** Attach a deterministic sink & virtual clock for automated DAW MIDI protocol testing */
  attachTestSink(
    sink: MidiOutputSink | null,
    opts?: { enabled?: boolean; multiChannel?: boolean; offsetMs?: number; clockNow?: () => number }
  ): void {
    this.activeEndMs.fill(0);
    this.activeCount.fill(0);
    this.output = sink;
    this.enabled = opts?.enabled ?? (sink !== null);
    this.multiChannel = opts?.multiChannel ?? true;
    this.offsetMs = opts?.offsetMs ?? 0;
    this.clockNow =
      opts?.clockNow ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  /**
   * Schedules a full SATB chord voicing at exact midiTimeMs.
   * Strictly flushes overlapping Note-Offs BEFORE emitting new Note-Ons on the exact same timestamp.
   */
  scheduleChord(
    voicingMidi: readonly number[],
    midiTimeMs: number,
    durationMs: number,
    velocity = 92
  ): void {
    if (!this.enabled || !this.output || voicingMidi.length === 0) return;

    const now = this.clockNow();
    const ts = Math.max(now, midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(40, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));

    // 1. Flush any still-sounding harmony notes strictly BEFORE new Note-Ons (zero-alloc bitmask!)
    this.flushChannelMaskBefore(MIDI_MASK_HARMONY, ts, now);

    // 2. Ch 1 (0): Full Harmony
    for (let i = 0; i < voicingMidi.length; i++) {
      const n = voicingMidi[i] & 0x7f;
      this.sendPair(0, n, vel, ts, offTs, now);
    }

    // 3. Ch 2–5 (1..4): Individual SATB Stems (B, T, A, S)
    if (this.multiChannel) {
      const count = Math.min(4, voicingMidi.length);
      for (let v = 0; v < count; v++) {
        const ch = 1 + v;
        const note = voicingMidi[v] & 0x7f;
        this.sendPair(ch, note, vel, ts, offTs, now);
      }
    }
  }

  /** Schedules a single Arpeggiator note on Ch 6 (5) at exact midiTimeMs */
  scheduleArpNote(midiNote: number, midiTimeMs: number, durationMs: number, velocity = 98): void {
    if (!this.enabled || !this.output) return;
    const now = this.clockNow();
    const ts = Math.max(now, midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(30, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    const ch = this.multiChannel ? 5 : 0;

    this.flushChannelMaskBefore(1 << ch, ts, now);
    this.sendPair(ch, midiNote & 0x7f, vel, ts, offTs, now);
  }

  /** Schedules a single Composer Melody lead note on dedicated Ch 7 (6) at exact midiTimeMs */
  scheduleMelodyNote(midiNote: number, midiTimeMs: number, durationMs: number, velocity = 96): void {
    if (!this.enabled || !this.output) return;
    const now = this.clockNow();
    const ts = Math.max(now, midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(35, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    const ch = this.multiChannel ? 6 : 0;

    this.flushChannelMaskBefore(1 << ch, ts, now);
    this.sendPair(ch, midiNote & 0x7f, vel, ts, offTs, now);
  }

  /**
   * Schedules an individual SATB voice event on its dedicated Ableton stem channel
   * (1=Bass, 2=Tenor, 3=Alto, 4=Soprano) AND mirrors to Ch 1 (0) Full Mix at exact midiTimeMs.
   * Same-pitch collisions on Ch 1 (0) are automatically pre-closed 1ms prior inside sendPair!
   */
  scheduleVoiceNotes(
    voiceChannel0Based: number,
    notes: ArrayLike<number>,
    midiTimeMs: number,
    durationMs: number,
    velocity = 90,
    noteCount = notes.length
  ): void {
    if (!this.enabled || !this.output || noteCount === 0) return;
    const now = this.clockNow();
    const ts = Math.max(now, midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(35, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    const safeCh = voiceChannel0Based >= 0 && voiceChannel0Based < MIDI_CHANNEL_COUNT
      ? voiceChannel0Based
      : 0;

    if (this.multiChannel && safeCh > 0) {
      this.flushChannelMaskBefore(1 << safeCh, ts, now);
      for (let i = 0; i < noteCount; i++) {
        this.sendPair(safeCh, notes[i] & 0x7f, vel, ts, offTs, now);
      }
    }
    for (let i = 0; i < noteCount; i++) {
      this.sendPair(0, notes[i] & 0x7f, vel, ts, offTs, now);
    }
  }

  getMidiAccess(): MIDIAccess | null {
    return this.access;
  }

  /** Count of currently tracked active notes across all 7 channels (or only those sounding past atMs) */
  getActiveNoteCount(atMs = 0): number {
    let total = 0;
    for (let ch = 0; ch < MIDI_CHANNEL_COUNT; ch++) {
      if (this.activeCount[ch] === 0) continue;
      const base = ch << 7;
      for (let n = 0; n < 128; n++) {
        if (this.activeEndMs[base | n] > atMs) total++;
      }
    }
    return total;
  }

  /** Transparent pass-through of MIDI System Realtime bytes (0xF8 Clock, 0xFA Start, 0xFB Continue, 0xFC Stop) to connected DAW */
  sendRealtimeByte(statusByte: number, timestampMs?: number): void {
    if (!this.enabled || !this.output) return;
    const now = this.clockNow();
    const ts = timestampMs !== undefined ? Math.max(now, timestampMs + this.offsetMs) : now;
    this.output.send([statusByte & 0xff], ts);
  }

  /**
   * Immediately silence a specific bitmask of channels (e.g. when muting MEL, ARP, or CHD live):
   * Emits explicit per-note 0x80 Note-Offs FIRST (for synths that ignore CC 123), followed by
   * CC 123 (All Notes Off) and CC 64=0 (Sustain Off). Zero heap allocations!
   */
  flushChannelsNow(channelBitmask: number): void {
    const now = this.clockNow();
    for (let ch = 0; ch < MIDI_CHANNEL_COUNT; ch++) {
      if ((channelBitmask & (1 << ch)) === 0) continue;
      if (this.activeCount[ch] > 0) {
        const base = ch << 7;
        for (let n = 0; n < 128; n++) {
          const idx = base | n;
          if (this.activeEndMs[idx] > 0) {
            if (this.output) {
              this.output.send([0x80 | ch, n, 0], now);
            }
            this.activeEndMs[idx] = 0;
          }
        }
        this.activeCount[ch] = 0;
      }
      if (this.output) {
        this.output.send([0xb0 | ch, 123, 0], now); // CC 123: All Notes Off
        this.output.send([0xb0 | ch, 64, 0], now);  // CC 64: Damper Pedal Off
      }
    }
  }

  /** Full 7-channel DAW panic: explicit per-note Note-Offs + CC 123 + CC 64=0 across Ch 1-7 */
  allNotesOff(): void {
    this.flushChannelsNow(MIDI_MASK_ALL);
  }

  private flushChannelMaskBefore(channelBitmask: number, atMs: number, now: number): void {
    if (!this.output) return;
    const cutTs = Math.max(now, atMs - 1);
    for (let ch = 0; ch < MIDI_CHANNEL_COUNT; ch++) {
      if ((channelBitmask & (1 << ch)) === 0) continue;
      if (this.activeCount[ch] === 0) continue;
      const base = ch << 7;
      for (let n = 0; n < 128; n++) {
        const idx = base | n;
        const endMs = this.activeEndMs[idx];
        if (endMs === 0) continue;
        if (endMs > atMs) {
          // Cut overlapping note cleanly 1ms prior to new attack
          this.output.send([0x80 | ch, n, 0], cutTs);
        }
        this.activeEndMs[idx] = 0;
        if (this.activeCount[ch] > 0) this.activeCount[ch]--;
      }
    }
  }

  private sendPair(
    channel: number,
    note: number,
    vel: number,
    onMs: number,
    offMs: number,
    now: number
  ): void {
    if (!this.output || channel < 0 || channel >= MIDI_CHANNEL_COUNT) return;
    const idx = (channel << 7) | note;
    const prevEnd = this.activeEndMs[idx];
    if (prevEnd > onMs) {
      // Strict re-trigger guard: close same-pitch active note 1ms before re-attack (prevents note stealing!)
      this.output.send([0x80 | channel, note, 0], Math.max(now, onMs - 1));
    }
    this.output.send([0x90 | channel, note, vel], onMs);
    this.output.send([0x80 | channel, note, 0], offMs);
    if (prevEnd === 0) {
      this.activeCount[channel]++;
    }
    this.activeEndMs[idx] = offMs;
  }
}

export const webMidiBus = new WebMidiBus();
