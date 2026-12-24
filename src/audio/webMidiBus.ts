export interface MidiOutputInfo {
  readonly id: string;
  readonly name: string;
}

interface ScheduledNote {
  readonly channel: number; // 0-based (0..15)
  readonly note: number;
  readonly endMs: number;
}

/**
 * Passive, hardware-timestamped WebMIDI Output Bus (Ch 1–7).
 * Contains ZERO setTimeout/setInterval timers: every Note-On and Note-Off uses the exact
 * shared DOMHighResTimeStamp computed by scheduler.ts so pianoSynth & Ableton stay phase-locked.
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
  private output: MIDIOutput | null = null;
  private enabled = false;
  private multiChannel = true;
  private offsetMs = 0;
  private activeNotes: ScheduledNote[] = [];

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
    this.enabled = opts.enabled;
    this.multiChannel = opts.multiChannel;
    this.offsetMs = opts.offsetMs;
    if (this.access && opts.outputId) {
      this.output = this.access.outputs.get(opts.outputId) ?? null;
    } else if (this.access && opts.enabled && !this.output) {
      const first = this.access.outputs.values().next().value as MIDIOutput | undefined;
      this.output = first ?? null;
    } else if (!opts.outputId) {
      this.output = null;
    }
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

    const ts = Math.max(performance.now(), midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(40, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));

    // 1. Flush any still-sounding harmony notes strictly BEFORE new Note-Ons
    this.flushChannelsBefore([0, 1, 2, 3, 4], ts);

    // 2. Ch 1 (0): Full Harmony
    for (let i = 0; i < voicingMidi.length; i++) {
      const n = voicingMidi[i] & 0x7f;
      this.sendPair(0, n, vel, ts, offTs);
    }

    // 3. Ch 2–5 (1..4): Individual SATB Stems (B, T, A, S)
    if (this.multiChannel) {
      const count = Math.min(4, voicingMidi.length);
      for (let v = 0; v < count; v++) {
        const ch = 1 + v;
        const note = voicingMidi[v] & 0x7f;
        this.sendPair(ch, note, vel, ts, offTs);
      }
    }
  }

  /** Schedules a single Arpeggiator note on Ch 6 (5) at exact midiTimeMs */
  scheduleArpNote(midiNote: number, midiTimeMs: number, durationMs: number, velocity = 98): void {
    if (!this.enabled || !this.output) return;
    const ts = Math.max(performance.now(), midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(30, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    const ch = this.multiChannel ? 5 : 0;

    this.flushChannelsBefore([ch], ts);
    this.sendPair(ch, midiNote & 0x7f, vel, ts, offTs);
  }

  /** Schedules a single Composer Melody lead note on dedicated Ch 7 (6) at exact midiTimeMs */
  scheduleMelodyNote(midiNote: number, midiTimeMs: number, durationMs: number, velocity = 96): void {
    if (!this.enabled || !this.output) return;
    const ts = Math.max(performance.now(), midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(35, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    const ch = this.multiChannel ? 6 : 0;

    this.flushChannelsBefore([ch], ts);
    this.sendPair(ch, midiNote & 0x7f, vel, ts, offTs);
  }

  /**
   * Schedules an individual SATB voice event on its dedicated Ableton stem channel
   * (1=Bass, 2=Tenor, 3=Alto, 4=Soprano) AND mirrors to Ch 1 (0) Full Mix at exact midiTimeMs.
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
    const ts = Math.max(performance.now(), midiTimeMs + this.offsetMs);
    const offTs = ts + Math.max(35, durationMs);
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));

    if (this.multiChannel) {
      this.flushChannelsBefore([voiceChannel0Based], ts);
      for (let i = 0; i < noteCount; i++) {
        this.sendPair(voiceChannel0Based, notes[i] & 0x7f, vel, ts, offTs);
      }
    }
    for (let i = 0; i < noteCount; i++) {
      this.sendPair(0, notes[i] & 0x7f, vel, ts, offTs);
    }
  }

  getMidiAccess(): MIDIAccess | null {
    return this.access;
  }

  /** Transparent pass-through of MIDI System Realtime bytes (0xF8 Clock, 0xFA Start, 0xFB Continue, 0xFC Stop) to connected DAW */
  sendRealtimeByte(statusByte: number, timestampMs?: number): void {
    if (!this.enabled || !this.output) return;
    const ts = timestampMs !== undefined ? Math.max(performance.now(), timestampMs + this.offsetMs) : performance.now();
    this.output.send([statusByte & 0xff], ts);
  }

  allNotesOff(): void {
    if (!this.output) return;
    const now = performance.now();
    for (let ch = 0; ch < 7; ch++) {
      this.output.send([0xb0 | ch, 123, 0], now);
    }
    this.activeNotes = [];
  }

  private flushChannelsBefore(channels: readonly number[], atMs: number): void {
    if (!this.output || this.activeNotes.length === 0) return;
    const keep: ScheduledNote[] = [];
    for (let i = 0; i < this.activeNotes.length; i++) {
      const item = this.activeNotes[i];
      if (item.endMs <= atMs) continue; // Already scheduled to end before this event
      if (channels.includes(item.channel)) {
        // Cut overlapping note cleanly 1ms prior to new attack
        this.output.send([0x80 | item.channel, item.note, 0], Math.max(performance.now(), atMs - 1));
      } else {
        keep.push(item);
      }
    }
    this.activeNotes = keep;
  }

  private sendPair(channel: number, note: number, vel: number, onMs: number, offMs: number): void {
    if (!this.output) return;
    this.output.send([0x90 | channel, note, vel], onMs);
    this.output.send([0x80 | channel, note, 0], offMs);
    this.activeNotes.push({ channel, note, endMs: offMs });
  }
}

export const webMidiBus = new WebMidiBus();
