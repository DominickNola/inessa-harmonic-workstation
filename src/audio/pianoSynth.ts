export type PianoTone = 'grand' | 'felt';

export type AudioCtxHealth = 'idle' | 'running' | 'suspended' | 'interrupted' | 'closed';

export interface SampleLoadStatus {
  readonly loaded: number;
  readonly fetched: number;
  readonly total: number;
  readonly avgTrimMs: number;
  readonly ready: boolean;
  readonly ctxState: AudioCtxHealth;
  readonly sampleRate: number;
}

const SALAMANDER_PRIMARY_BASE = 'https://tonejs.github.io/audio/salamander/';
const SALAMANDER_FALLBACK_BASE = 'https://cdn.jsdelivr.net/gh/Tonejs/audio@master/salamander/';

/**
 * 25 Real Multi-Sampled Yamaha C5 Salamander Grand Piano zones (C1 through C7, every minor 3rd).
 * Max pitch shift for any note in C1..C7 is <= +/- 1 semitone -> zero formant distortion.
 */
const SALAMANDER_ZONES: readonly { midi: number; file: string }[] = Object.freeze([
  { midi: 24, file: 'C1.mp3' },
  { midi: 27, file: 'Ds1.mp3' },
  { midi: 30, file: 'Fs1.mp3' },
  { midi: 33, file: 'A1.mp3' },
  { midi: 36, file: 'C2.mp3' },
  { midi: 39, file: 'Ds2.mp3' },
  { midi: 42, file: 'Fs2.mp3' },
  { midi: 45, file: 'A2.mp3' },
  { midi: 48, file: 'C3.mp3' },
  { midi: 51, file: 'Ds3.mp3' },
  { midi: 54, file: 'Fs3.mp3' },
  { midi: 57, file: 'A3.mp3' },
  { midi: 60, file: 'C4.mp3' },
  { midi: 63, file: 'Ds4.mp3' },
  { midi: 66, file: 'Fs4.mp3' },
  { midi: 69, file: 'A4.mp3' },
  { midi: 72, file: 'C5.mp3' },
  { midi: 75, file: 'Ds5.mp3' },
  { midi: 78, file: 'Fs5.mp3' },
  { midi: 81, file: 'A5.mp3' },
  { midi: 84, file: 'C6.mp3' },
  { midi: 87, file: 'Ds6.mp3' },
  { midi: 90, file: 'Fs6.mp3' },
  { midi: 93, file: 'A6.mp3' },
  { midi: 96, file: 'C7.mp3' },
]);

interface ZoneLookup {
  readonly zoneMidi: number;
  readonly playbackRate: number;
}

/** Precomputed O(1) 128-entry MIDI -> Nearest Salamander Zone LUT */
const NEAREST_ZONE_LUT: readonly ZoneLookup[] = Object.freeze(
  Array.from({ length: 128 }, (_, midi) => {
    let bestMidi = SALAMANDER_ZONES[0].midi;
    let bestDist = 999;
    for (let i = 0; i < SALAMANDER_ZONES.length; i++) {
      const zm = SALAMANDER_ZONES[i].midi;
      const d = Math.abs(midi - zm);
      if (d < bestDist) {
        bestDist = d;
        bestMidi = zm;
      }
    }
    return Object.freeze({
      zoneMidi: bestMidi,
      playbackRate: Math.pow(2, (midi - bestMidi) / 12),
    });
  })
);

/**
 * Surgical Zero-Crossing Sample-Start Trimmer.
 *
 * 1. Scans past MP3 encoder padding & silent room noise to locate the true acoustic hammer onset.
 * 2. Walks backward from the onset to the exact preceding waveform zero-crossing (first 0 point).
 * 3. Slices cleanly from that zero-crossing and micro-aligns any opposing stereo channel over
 *    0.8ms (cosine ramp from 0.0) so BOTH L & R start cleanly at zero with zero click & zero lag.
 */
function trimBufferToFirstZeroCrossing(
  ctx: AudioContext,
  raw: AudioBuffer
): { buffer: AudioBuffer; trimmedMs: number } {
  const numCh = raw.numberOfChannels;
  const len = raw.length;
  const sr = raw.sampleRate;
  if (len < 64) return { buffer: raw, trimmedMs: 0 };

  const ch0 = raw.getChannelData(0);
  const ch1 = numCh > 1 ? raw.getChannelData(1) : null;

  // Step 1: Locate acoustic hammer onset (4-sample sustained energy above -47 dBFS)
  const ONSET_THRESH = 0.0045;
  const MAX_SCAN = Math.min(len - 8, Math.floor(sr * 0.25)); // Up to 250ms leading silence
  let onsetIdx = 0;
  let foundOnset = false;

  for (let i = 0; i < MAX_SCAN; i++) {
    const a0 = Math.abs(ch0[i]);
    const a1 = ch1 ? Math.abs(ch1[i]) : 0;
    if (Math.max(a0, a1) >= ONSET_THRESH) {
      // Confirm real transient (not a 1-sample glitch)
      let hits = 0;
      for (let w = 1; w <= 4; w++) {
        const w0 = Math.abs(ch0[i + w]);
        const w1 = ch1 ? Math.abs(ch1[i + w]) : 0;
        if (Math.max(w0, w1) >= ONSET_THRESH * 0.7) hits++;
      }
      if (hits >= 2) {
        onsetIdx = i;
        foundOnset = true;
        break;
      }
    }
  }

  if (!foundOnset || onsetIdx <= 1) {
    return { buffer: raw, trimmedMs: 0 };
  }

  // Step 2: Walk backward from onset to the exact preceding zero-crossing on dominant channel
  const lookbackMin = Math.max(1, onsetIdx - 512);
  let zeroIdx = onsetIdx;
  let bestAbs = Math.abs(ch0[onsetIdx]);

  for (let k = onsetIdx; k >= lookbackMin; k--) {
    const prev = ch0[k - 1];
    const curr = ch0[k];
    // Exact sign flip / zero-crossing
    if ((prev <= 0 && curr >= 0) || (prev >= 0 && curr <= 0)) {
      zeroIdx = Math.abs(curr) <= Math.abs(prev) ? k : k - 1;
      break;
    }
    const absCurr = Math.abs(curr);
    if (absCurr < bestAbs) {
      bestAbs = absCurr;
      zeroIdx = k;
    }
    if (absCurr < 0.00025) {
      zeroIdx = k;
      break;
    }
  }

  const newLen = len - zeroIdx;
  if (newLen < 64) return { buffer: raw, trimmedMs: 0 };

  // Step 3: Copy cleanly from exact zeroIdx into trimmed AudioBuffer
  const trimmed = ctx.createBuffer(numCh, newLen, sr);
  const microRampSamples = Math.min(36, Math.floor(sr * 0.0008)); // 0.8ms anti-click guard on opposing stereo channel

  for (let c = 0; c < numCh; c++) {
    const src = raw.getChannelData(c);
    const dst = trimmed.getChannelData(c);
    dst.set(src.subarray(zeroIdx));

    // Guarantee dead-zero start on every channel (preserves exact ch0 zero-crossing; smooths ch1 if offset by a few samples)
    if (Math.abs(dst[0]) > 0.0008) {
      for (let r = 0; r < microRampSamples && r < newLen; r++) {
        const gain = 0.5 * (1 - Math.cos((Math.PI * r) / microRampSamples));
        dst[r] *= gain;
      }
      dst[0] = 0;
    }
  }

  return {
    buffer: trimmed,
    trimmedMs: (zeroIdx / sr) * 1000,
  };
}

/**
 * Multi-Sampled Salamander Concert Grand Piano Engine with Zero-Crossing Sample-Start Trimming.
 *
 * - Immediately preloads & zero-crossing-trims all 25 Yamaha C5 Salamander Grand zones on boot
 *   (decodes while AudioContext is suspended so Chord #1 fires real Salamander with zero lag!).
 * - Pure passive sink: contains NO internal timers; all scheduling timestamps come from scheduler.ts.
 * - Supports GRAND (pure lush Salamander Concert Grand + velvet hall) and FELT (warm muffled studio felt).
 */
export class PianoSynth {
  private ctx: AudioContext | null = null;
  private voiceBus: GainNode | null = null;
  private toneLowpass: BiquadFilterNode | null = null;
  private bodyWarmth: BiquadFilterNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  // Lush Velvet Concert Hall Stereo Reverb
  private reverbPreDelay: DelayNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbLowpass: BiquadFilterNode | null = null;
  private reverbSend: GainNode | null = null;

  // Raw MP3 bytes cached in RAM on boot (NO AudioContext created pre-gesture -> never autoplay-blocked!)
  private rawMp3s = new Map<number, ArrayBuffer>();
  private fetchStarted = false;

  // Zero-crossing-trimmed Salamander sample bank (keyed by zone MIDI note)
  private buffers = new Map<number, AudioBuffer>();
  private decodingZones = new Set<number>();
  private totalTrimMs = 0;
  private statusListeners = new Set<(status: SampleLoadStatus) => void>();

  private muted = false;
  private volume = 0.9;
  private tone: PianoTone = 'grand';
  private primed = false;

  getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  isPrimed(): boolean {
    return this.primed && this.ctx !== null && this.ctx.state === 'running';
  }

  getLoadStatus(): SampleLoadStatus {
    const loaded = this.buffers.size;
    const fetched = this.rawMp3s.size;
    const total = SALAMANDER_ZONES.length;
    const ctxState: AudioCtxHealth = this.ctx
      ? ((this.ctx.state as AudioCtxHealth) ?? 'suspended')
      : 'idle';
    return {
      loaded,
      fetched,
      total,
      avgTrimMs: loaded > 0 ? Math.round((this.totalTrimMs / loaded) * 10) / 10 : 0,
      ready: loaded === total,
      ctxState,
      sampleRate: this.ctx ? this.ctx.sampleRate : 0,
    };
  }

  onLoadStatus(fn: (status: SampleLoadStatus) => void): () => void {
    this.statusListeners.add(fn);
    fn(this.getLoadStatus());
    return () => {
      this.statusListeners.delete(fn);
    };
  }

  private lastEmittedStatusSig = '';

  private emitStatus(): void {
    const status = this.getLoadStatus();
    const sig = `${status.loaded}|${status.fetched}|${status.total}|${status.ready ? 1 : 0}|${status.ctxState}|${status.sampleRate}`;
    if (sig === this.lastEmittedStatusSig) return;
    this.lastEmittedStatusSig = sig;
    this.statusListeners.forEach((fn) => fn(status));
  }

  /**
   * Real-time O(1) fast path for scheduled playback notes: returns the already-running AudioContext
   * with ZERO allocations, ZERO zone-array sorts, and ZERO React status re-renders!
   */
  private getRunningContextFast(): AudioContext | null {
    if (this.ctx && this.ctx.state === 'running' && this.primed) {
      return this.ctx;
    }
    return this.prime();
  }

  /**
   * Prefetches all 25 Yamaha C5 Salamander MP3 recordings into RAM on boot WITHOUT creating
   * an AudioContext before the user's first gesture (prevents Chrome/Safari autoplay lock!).
   */
  preloadOnBoot(): void {
    this.startFetchPrefetch();
  }

  /**
   * Synchronously creates/wakes AudioContext inside a real user gesture so Chord #1 never drops.
   * Handles 'suspended' (Chrome/Firefox), 'interrupted' (iOS/macOS Safari), and 'closed' states.
   */
  prime(): AudioContext | null {
    this.startFetchPrefetch();
    const ctx = this.ensureContext();
    if (!ctx) return null;

    if (ctx.state === 'closed') {
      return this.forceWake();
    }

    // Kick off decoding ONLY if there are still undecoded MP3s in RAM
    if (this.buffers.size < this.rawMp3s.size) {
      this.decodeCachedZones(ctx);
    }

    if (ctx.state !== 'running') {
      void ctx
        .resume()
        .then(() => {
          if (this.ctx !== ctx) return;
          this.primed = ctx.state === 'running';
          this.syncGainImmediate();
          this.emitStatus();
        })
        .catch(() => {
          this.emitStatus();
        });
    } else {
      this.primed = true;
    }

    // Play a 1-sample silent buffer synchronously to unlock Safari/iOS WebAudio hardware output
    if (!this.primed) {
      try {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(ctx.currentTime);
        if (ctx.state === 'running') {
          this.primed = true;
        }
      } catch {
        // Ignore if context is still transitioning
      }
    }

    this.emitStatus();
    return ctx;
  }

  /**
   * Hard WebAudio recovery for macOS CoreAudio / Safari / Chrome stalled audio graphs.
   * Tears down any wedged AudioContext, creates a fresh one synchronously inside the user click,
   * and immediately re-decodes all 25 Salamander zones straight from RAM (zero network fetch).
   */
  forceWake(unmute = false): AudioContext | null {
    if (unmute) this.muted = false;
    const oldCtx = this.ctx;
    if (oldCtx && oldCtx.state !== 'closed') {
      try {
        oldCtx.onstatechange = null;
        void oldCtx.close();
      } catch {
        // Ignore close errors
      }
    }
    this.ctx = null;
    this.voiceBus = null;
    this.toneLowpass = null;
    this.bodyWarmth = null;
    this.limiter = null;
    this.masterGain = null;
    this.reverbPreDelay = null;
    this.reverbConvolver = null;
    this.reverbLowpass = null;
    this.reverbSend = null;
    this.buffers.clear();
    this.decodingZones.clear();
    this.totalTrimMs = 0;
    this.primed = false;

    const fresh = this.prime();
    this.syncGainImmediate();
    return fresh;
  }

  private syncGainImmediate(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    try {
      this.masterGain.gain.cancelScheduledValues(t);
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, t);
    } catch {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
    this.applyToneParams(true);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    ctx.onstatechange = () => {
      if (this.ctx !== ctx) return;
      this.primed = ctx.state === 'running';
      if (ctx.state === 'running') {
        this.syncGainImmediate();
      }
      this.emitStatus();
    };

    this.voiceBus = ctx.createGain();
    this.voiceBus.gain.value = 0.95;

    // Subtle tone shaping (transparent on GRAND, warm muffled felt on FELT)
    this.bodyWarmth = ctx.createBiquadFilter();
    this.bodyWarmth.type = 'lowshelf';
    this.bodyWarmth.frequency.value = 160;

    this.toneLowpass = ctx.createBiquadFilter();
    this.toneLowpass.type = 'lowpass';
    this.toneLowpass.Q.value = 0.55;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 14;
    this.limiter.ratio.value = 3.0;
    this.limiter.attack.value = 0.005;
    this.limiter.release.value = 0.2;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    // Gentle Concert Hall Stereo Reverb (enhances real Salamander acoustics without washing them out)
    this.reverbSend = ctx.createGain();
    this.reverbPreDelay = ctx.createDelay(0.1);
    this.reverbPreDelay.delayTime.value = 0.022;

    this.reverbConvolver = ctx.createConvolver();
    this.reverbConvolver.buffer = this.buildHallImpulse(ctx);

    this.reverbLowpass = ctx.createBiquadFilter();
    this.reverbLowpass.type = 'lowpass';
    this.reverbLowpass.Q.value = 0.5;

    this.voiceBus.connect(this.bodyWarmth);
    this.bodyWarmth.connect(this.toneLowpass);
    this.toneLowpass.connect(this.limiter);
    this.limiter.connect(this.masterGain);

    this.toneLowpass.connect(this.reverbSend);
    this.reverbSend.connect(this.reverbPreDelay);
    this.reverbPreDelay.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbLowpass);
    this.reverbLowpass.connect(this.masterGain);

    this.masterGain.connect(ctx.destination);
    this.applyToneParams(true);

    return ctx;
  }

  private startFetchPrefetch(): void {
    if (this.fetchStarted || typeof fetch === 'undefined') return;
    this.fetchStarted = true;

    // Load core middle-register zones first (C2..C5) so real Salamander is instant
    const prioritized = [...SALAMANDER_ZONES].sort(
      (a, b) => Math.abs(a.midi - 54) - Math.abs(b.midi - 54)
    );

    const fetchZone = async (zone: { midi: number; file: string }) => {
      if (this.rawMp3s.has(zone.midi)) return;
      const urls = [
        `${SALAMANDER_PRIMARY_BASE}${zone.file}`,
        `${SALAMANDER_FALLBACK_BASE}${zone.file}`,
      ];
      for (const url of urls) {
        try {
          const res = await fetch(url, { mode: 'cors' });
          if (!res.ok) continue;
          const arr = await res.arrayBuffer();
          this.rawMp3s.set(zone.midi, arr);
          this.emitStatus();
          if (this.ctx && this.ctx.state !== 'closed') {
            void this.decodeSingleZone(this.ctx, zone.midi, arr);
          }
          return;
        } catch {
          // Try fallback CDN mirror
        }
      }
    };

    // Fire parallel downloads in clean batches of 6
    void (async () => {
      const BATCH = 6;
      for (let i = 0; i < prioritized.length; i += BATCH) {
        await Promise.all(prioritized.slice(i, i + BATCH).map(fetchZone));
      }
    })();
  }

  private decodeCachedZones(ctx: AudioContext): void {
    if (this.rawMp3s.size === 0) return;
    const prioritized = [...SALAMANDER_ZONES].sort(
      (a, b) => Math.abs(a.midi - 54) - Math.abs(b.midi - 54)
    );
    for (const zone of prioritized) {
      const raw = this.rawMp3s.get(zone.midi);
      if (raw && !this.buffers.has(zone.midi) && !this.decodingZones.has(zone.midi)) {
        void this.decodeSingleZone(ctx, zone.midi, raw);
      }
    }
  }

  private async decodeSingleZone(ctx: AudioContext, zoneMidi: number, raw: ArrayBuffer): Promise<void> {
    if (this.buffers.has(zoneMidi) || this.decodingZones.has(zoneMidi)) return;
    this.decodingZones.add(zoneMidi);
    try {
      // Slice a copy so rawMp3s stays detached-free in RAM for instant forceWake() recovery
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      if (this.ctx !== ctx) return;
      const { buffer, trimmedMs } = trimBufferToFirstZeroCrossing(ctx, decoded);
      this.buffers.set(zoneMidi, buffer);
      this.totalTrimMs += trimmedMs;
      this.emitStatus();
    } catch {
      // Fallback synth covers any decode failure
    } finally {
      this.decodingZones.delete(zoneMidi);
    }
  }

  setConfig(muted: boolean, volume: number, tone: PianoTone = this.tone): void {
    this.muted = muted;
    this.volume = Math.max(0, Math.min(1, volume));
    this.tone = tone;
    if (this.masterGain && this.ctx && this.ctx.state !== 'closed') {
      const t = this.ctx.currentTime;
      const target = this.muted ? 0 : this.volume;
      try {
        this.masterGain.gain.cancelScheduledValues(t);
        if (this.ctx.state === 'running') {
          this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, t);
          this.masterGain.gain.linearRampToValueAtTime(target, t + 0.015);
        } else {
          this.masterGain.gain.setValueAtTime(target, t);
        }
      } catch {
        this.masterGain.gain.value = target;
      }
      this.applyToneParams(this.ctx.state !== 'running');
    }
  }

  private applyToneParams(immediate = false): void {
    if (!this.ctx || !this.bodyWarmth || !this.toneLowpass || !this.reverbSend || !this.reverbLowpass) {
      return;
    }
    const t = this.ctx.currentTime;
    const isFelt = this.tone === 'felt';
    const bw = isFelt ? 3.8 : 1.0;
    const lp = isFelt ? 1850 : 18500;
    const rs = isFelt ? 0.34 : 0.19;
    const rlp = isFelt ? 2000 : 4800;

    if (immediate || this.ctx.state !== 'running') {
      this.bodyWarmth.gain.cancelScheduledValues(t);
      this.bodyWarmth.gain.setValueAtTime(bw, t);
      this.toneLowpass.frequency.cancelScheduledValues(t);
      this.toneLowpass.frequency.setValueAtTime(lp, t);
      this.reverbSend.gain.cancelScheduledValues(t);
      this.reverbSend.gain.setValueAtTime(rs, t);
      this.reverbLowpass.frequency.cancelScheduledValues(t);
      this.reverbLowpass.frequency.setValueAtTime(rlp, t);
    } else {
      this.bodyWarmth.gain.setTargetAtTime(bw, t, 0.02);
      this.toneLowpass.frequency.setTargetAtTime(lp, t, 0.02);
      this.reverbSend.gain.setTargetAtTime(rs, t, 0.02);
      this.reverbLowpass.frequency.setTargetAtTime(rlp, t, 0.02);
    }
  }

  /** True acoustic piano exponential velocity curve (~20 dB dynamic range from pp=34 to ff=124) */
  private acousticVelocityGain(velocity: number): { gain: number; normVel: number } {
    const normVel = Math.max(0.08, Math.min(1, velocity / 127));
    const gain = 0.035 + 0.965 * Math.pow(normVel, 2.05);
    return { gain, normVel };
  }

  /**
   * Passive sink: schedules a full SATB chord voicing on the exact shared AudioContext timestamp.
   */
  scheduleChord(
    voicingMidi: ArrayLike<number>,
    audioTime: number,
    durationSec: number,
    velocity = 92,
    count = voicingMidi.length
  ): void {
    if (this.muted || count === 0) return;
    const ctx = this.getRunningContextFast();
    if (!ctx) return;

    const now = ctx.currentTime;
    const startT = Math.max(now + 0.002, audioTime);
    const { gain: velBase, normVel } = this.acousticVelocityGain(velocity);
    const polyAtten = 1 / Math.sqrt(Math.max(1.25, count) * 0.86);

    for (let i = 0; i < count; i++) {
      // Subtle 5ms concert-pianist upward voice bloom
      const microRoll = i * 0.005;
      const isBass = i === 0;
      const isTop = i === count - 1;
      const voiceBalance = isTop ? 1.08 : isBass ? 1.02 : 0.82;
      const voiceDur = isBass ? durationSec * 1.15 : durationSec;

      this.playNoteInternal(
        ctx,
        voicingMidi[i],
        startT + microRoll,
        Math.max(0.16, voiceDur),
        velBase * voiceBalance * polyAtten,
        normVel
      );
    }
  }

  /**
   * Passive sink: schedules a single crisp Salamander Grand arp/melodic note.
   */
  scheduleNote(midi: number, audioTime: number, durationSec: number, velocity = 94): void {
    if (this.muted) return;
    const ctx = this.getRunningContextFast();
    if (!ctx) return;

    const startT = Math.max(ctx.currentTime + 0.002, audioTime);
    const { gain, normVel } = this.acousticVelocityGain(velocity);
    const velScale = gain * 0.84;
    this.playNoteInternal(ctx, midi, startT, Math.max(0.12, durationSec), velScale, normVel);
  }

  /**
   * Passive sink: schedules a lush bowed orchestral Contrabass (Double Bass, 8vb)
   * underpinned by deep wooden formant resonance and smooth bow-rosin swell.
   */
  scheduleArcoContrabass(midi: number, audioTime: number, durationSec: number, velocity = 92): void {
    if (this.muted || !this.voiceBus) return;
    const ctx = this.getRunningContextFast();
    if (!ctx || !this.voiceBus) return;

    const subMidi = Math.max(24, Math.min(48, midi));
    const freq = 440 * Math.pow(2, (subMidi - 69) / 12);
    const startT = Math.max(ctx.currentTime + 0.003, audioTime);
    const dur = Math.max(0.28, durationSec);
    const stopT = startT + dur + 0.55;
    const vel = Math.max(0.2, Math.min(1, velocity / 127));

    // Dual slightly detuned bowed sawtooth + warm sub fundamental
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq * 0.9992, startT);

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(freq * 1.0012, startT);

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.setValueAtTime(freq, startT);

    // Subtle slow orchestral vibrato (4.8 Hz) blooming after bow catch
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(4.8, startT);
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.setValueAtTime(0, startT);
    lfoDepth.gain.linearRampToValueAtTime(freq * 0.0045, startT + 0.35);
    lfo.connect(lfoDepth);
    lfoDepth.connect(oscA.frequency);
    lfoDepth.connect(oscB.frequency);

    // Contrabass wooden spruce body resonant lowpass (warm velvet cello/bass tone, zero buzz)
    const bodyFilt = ctx.createBiquadFilter();
    bodyFilt.type = 'lowpass';
    bodyFilt.Q.value = 1.6;
    bodyFilt.frequency.setValueAtTime(240, startT);
    bodyFilt.frequency.exponentialRampToValueAtTime(460, startT + 0.22);
    bodyFilt.frequency.exponentialRampToValueAtTime(320, startT + dur);

    const woodPeak = ctx.createBiquadFilter();
    woodPeak.type = 'peaking';
    woodPeak.frequency.value = 128;
    woodPeak.Q.value = 1.4;
    woodPeak.gain.value = 4.2;

    const sawMix = ctx.createGain();
    sawMix.gain.value = 0.28;
    const subMix = ctx.createGain();
    subMix.gain.value = 0.55;

    // Smooth orchestral bow attack (110ms swell) -> warm sustain -> legato release
    const env = ctx.createGain();
    const peak = vel * 0.34;
    env.gain.setValueAtTime(0.0001, startT);
    env.gain.linearRampToValueAtTime(peak, startT + 0.11);
    env.gain.setValueAtTime(peak * 0.88, startT + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopT);

    oscA.connect(sawMix);
    oscB.connect(sawMix);
    sawMix.connect(bodyFilt);
    oscSub.connect(subMix);
    subMix.connect(bodyFilt);

    bodyFilt.connect(woodPeak);
    woodPeak.connect(env);
    env.connect(this.voiceBus);

    oscA.start(startT);
    oscB.start(startT);
    oscSub.start(startT);
    lfo.start(startT);

    const endT = stopT + 0.03;
    oscA.stop(endT);
    oscB.stop(endT);
    oscSub.stop(endT);
    lfo.stop(endT);
  }

  private playNoteInternal(
    ctx: AudioContext,
    midi: number,
    startTime: number,
    durationSec: number,
    gainPeak: number,
    normVel = 0.75
  ): void {
    if (!this.voiceBus) return;

    const clampedMidi = Math.max(21, Math.min(108, Math.round(midi)));
    const entry = NEAREST_ZONE_LUT[clampedMidi];
    let buf = this.buffers.get(entry.zoneMidi);
    let playbackRate = entry.playbackRate;

    // If the exact zone is still downloading in the first ~200ms, borrow nearest already-loaded zone
    if (!buf && this.buffers.size > 0) {
      let bestDist = 999;
      let bestZoneMidi = entry.zoneMidi;
      this.buffers.forEach((candidate, zMidi) => {
        const d = Math.abs(clampedMidi - zMidi);
        if (d < bestDist) {
          bestDist = d;
          bestZoneMidi = zMidi;
          buf = candidate;
        }
      });
      if (buf) {
        playbackRate = Math.pow(2, (clampedMidi - bestZoneMidi) / 12);
      }
    }

    if (buf) {
      this.playTrimmedSample(ctx, buf, playbackRate, startTime, durationSec, gainPeak, normVel);
    } else {
      // Ultra-brief offline/boot fallback so Chord #1 never drops silently while network wakes
      this.playWarmFallback(ctx, clampedMidi, startTime, durationSec, gainPeak);
    }
  }

  private playTrimmedSample(
    ctx: AudioContext,
    buffer: AudioBuffer,
    playbackRate: number,
    startTime: number,
    durationSec: number,
    gainPeak: number,
    normVel = 0.75
  ): void {
    if (!this.voiceBus) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, startTime);

    const env = ctx.createGain();
    const isFelt = this.tone === 'felt';
    // Scale damper release smoothly with note length so short chords/arps cut crisply into rests while full-bar sustains bloom!
    const minRel = isFelt ? 0.16 : 0.11;
    const maxRel = isFelt ? 0.54 : 0.40;
    const durScale = Math.max(0, Math.min(1, (durationSec - 0.12) / 1.1));
    const damperRelease = minRel + (maxRel - minRel) * durScale;
    const stopTime = startTime + durationSec + damperRelease;

    // Because buffer is already zero-crossing-trimmed to exact sample 0, start at full unity immediately (zero lag!)
    const targetGain = gainPeak * (isFelt ? 0.92 : 1.0);
    env.gain.setValueAtTime(targetGain, startTime);
    env.gain.setValueAtTime(targetGain, startTime + durationSec);
    env.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    // Authentic piano hammer-velocity timbre: soft notes mellow gently, climax notes open bright & crystalline
    if (normVel < 0.78) {
      const hammerLp = ctx.createBiquadFilter();
      hammerLp.type = 'lowpass';
      const cutoff = 780 + Math.pow(normVel / 0.78, 1.85) * 11200;
      hammerLp.frequency.setValueAtTime(cutoff, startTime);
      hammerLp.Q.value = 0.55;
      src.connect(hammerLp);
      hammerLp.connect(env);
    } else {
      src.connect(env);
    }
    env.connect(this.voiceBus);

    src.start(startTime, 0);
    src.stop(stopTime + 0.03);
  }

  private playWarmFallback(
    ctx: AudioContext,
    midi: number,
    startTime: number,
    durationSec: number,
    gainPeak: number
  ): void {
    if (!this.voiceBus) return;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(Math.min(3200, freq * 3.5), startTime);
    filt.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.4), startTime + 0.35);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gainPeak * 0.35, startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.35);

    osc.connect(filt);
    filt.connect(env);
    env.connect(this.voiceBus);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.38);
  }

  private buildHallImpulse(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2.2);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const frac = i / len;
        const env = Math.pow(1 - frac, 3.2) * (1 - Math.exp(-i / (sr * 0.025)));
        const white = Math.random() * 2 - 1;
        const coeff = 0.22 * (1 - frac * 0.72) + 0.04;
        lp += coeff * (white - lp);
        data[i] = lp * env * 0.52;
      }
    }
    return buf;
  }
}

export const pianoSynth = new PianoSynth();
