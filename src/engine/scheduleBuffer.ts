import type { BarSlot, InessaSnapshot, MidiNoteEvent } from '../types/state';
import { composerToCode } from './arpEngine';
import {
  buildKeyScaleMask,
  encodeDynamicLevel,
  encodeMelodyArc,
  encodeMelodyMotion,
  packKeyInfoCode,
} from './melodyEngine';
import {
  encodeAltoPattern,
  encodeBassPattern,
  encodeDoubleBass,
  encodeTenorPattern,
} from './satbRhythms';

/**
 * Lock-Free Atomic Double-Buffer Schedule (~5.1 KB L1-Cache POD Layout, up to 256 Bars).
 *
 * Direct 1-to-1 mirror of a C++20 JUCE / Rust `nih-plug` real-time audio-thread contract:
 *   - Two pre-allocated fixed binary slots (Slot 0 & Slot 1) backed by flat 2560-byte TypedArrays.
 *   - Control/UI thread writes strictly to the INACTIVE slot (`active ^ 1`), then atomically
 *     flips `activeSlotIndex` via `Atomics.store`.
 *   - Audio/MIDI scheduler (`processBlock` / `tick`) acquires the active slot via
 *     `Atomics.load` and reads raw numeric bytes with ZERO mutexes, ZERO allocations,
 *     and ZERO string lookups.
 */

export const MAX_VOICES_PER_BAR = 6;
export const MAX_BARS = 256;
export const NUM_BARS = MAX_BARS;

// Float32 parameter indices inside paramsF32 (8 slots = 32 bytes)
export const enum ParamF32 {
  BPM = 0,
  PPM_FINE = 1,
  DURATION_EFF = 2,
  SPREAD_EFF = 3,
  DISSONANCE_EFF = 4,
  ARP_GATE = 5,
  ARP_SWING = 6,
  PHASE_OFFSET_MS = 7, // Persistent CDJ/Nudge phase offset in ms (-120..+120)
}

// Uint8 control code indices inside codesU8 (24 bytes total)
export const enum CodeU8 {
  CHORDS_ACTIVE = 0,
  ARP_ACTIVE = 1,
  BASS_PATTERN = 2,
  TENOR_PATTERN = 3,
  ALTO_PATTERN = 4,
  SOPRANO_HOLD = 5,
  DOUBLE_BASS = 6,
  ARP_COMPOSER = 7,
  ARP_GLYPH = 8,
  ARP_RATE = 9,        // 0=1/8, 1=1/16, 2=1/32
  DYNAMIC_GLOBAL = 10, // 0=pp .. 5=ff
  MELODY_ACTIVE = 11,  // 0=OFF, 1=ON
  MELODY_MOTION = 12,  // low 4 bits: motion 0..4, bits 4-5: arcBars 0=4B, 1=8B, 2=16B, 3=1B
  CHORDS_GLYPH = 13,   // 1..16
  SCALE_MASK_LO = 14,  // low 8 bits of 12-bit key scale bitmask
  SCALE_MASK_HI = 15,  // high 4 bits of 12-bit key scale bitmask
  MELODY_COMPOSER = 16, // Independent Melody composer DNA (0..15)
  NUDGE_BEND = 17,     // 0=retard (-1), 1=neutral (0), 2=advance (+1)
  KEY_INFO = 18,       // bits 0-3: tonicPc (0..11), bit 4: isMajor, bit 5: isNaturalMinor
  SOPRANO_ACTIVE = 19, // 0=OFF, 1=active (HOLD or composer pattern) for per-voice MIDI mute flush
  PERF_ENERGY = 20,    // 0=unset(0.5), 1..255 => live Performance Deck ENERGY macro (128 = 50% unity)
}

export interface BinaryScheduleSlot {
  /** Backing contiguous 3,072-byte ArrayBuffer (offsets 0..3063 mirror C++ BinaryScheduleSlot byte-for-byte) */
  readonly rawBuffer: ArrayBuffer;
  /** Packed 256 bars x 6 voices = 1,536 bytes */
  readonly barVoices: Uint8Array;
  /** Exact voice count per bar (0..6) = 256 bytes */
  readonly barCounts: Uint8Array;
  /** Per-bar locked duration in 16ths (1..64, or 0 = use global DURATION_EFF) = 256 bytes */
  readonly barDurations: Uint8Array;
  /** Per-bar locked dynamic level (0..5 = pp..ff, or 255 = use DYNAMIC_GLOBAL) = 256 bytes */
  readonly barDynamics: Uint8Array;
  /** Per-bar custom melody override flag (0 = generative O(1), 1 = custom melodyEvents) = 256 bytes */
  readonly barCustomMelody: Uint8Array;
  /** Per-bar timed noteEvents flag (0 = native SATB bar, 1 = exact sub-bar/imported noteEvents) = 256 bytes */
  readonly barHasNoteEvents: Uint8Array;
  /** Packed 6-bit per-bar dissonance (0..62 => 0.0..1.0, 63 => use global DISSONANCE_EFF) = 192 bytes */
  readonly barDisPacked: Uint8Array;
  /** Pre-sliced subarray views for each bar 0..255 (created ONCE at boot -> zero runtime subarray allocs!) */
  readonly barViews: readonly Uint8Array[];
  /** Packed real-time scalar parameters = 32 bytes */
  readonly paramsF32: Float32Array;
  /** Packed integer state/pattern codes = 24 bytes */
  readonly codesU8: Uint8Array;
  /** Active phrase/song length in bars (16..256) */
  totalBars: number;
  /** Active loop start bar (0..totalBars-1 inclusive) */
  loopStartBar: number;
  /** Active loop end bar (1..totalBars exclusive) */
  loopEndBar: number;
  /** True when at least one bar holds exact timed noteEvents (imported or sub-bar step-written) */
  hasOriginalMidi: boolean;
  /** Pre-indexed O(1) table [barIdx * 16 + subdiv] -> readonly MidiNoteEvent[] | null (built ONCE on bar change) */
  importedGrid: readonly (readonly MidiNoteEvent[] | null)[] | null;
  /** Pre-indexed O(1) table [barIdx * 16 + subdiv] -> readonly MidiNoteEvent[] | null for Copy-on-Edit melody bars */
  customMelodyGrid: readonly (readonly MidiNoteEvent[] | null)[] | null;
  /** Monotonic state version */
  version: number;
}

/** O(1) zero-allocation 6-bit per-bar dissonance writer (63 = sentinel for global LFO DISSONANCE_EFF) */
export function writeBarDissonance(
  buf: Uint8Array,
  barIdx: number,
  dissonance: number | undefined
): void {
  const idx = barIdx & 255;
  const code =
    dissonance === undefined
      ? 63
      : Math.max(0, Math.min(62, Math.round(Math.max(0, Math.min(1, dissonance)) * 62)));
  const base = (idx >>> 2) * 3;
  const shift = (idx & 3) * 6;
  const word = (buf[base] | (buf[base + 1] << 8) | (buf[base + 2] << 16)) & ~(0x3f << shift);
  const next = word | (code << shift);
  buf[base] = next & 0xff;
  buf[base + 1] = (next >>> 8) & 0xff;
  buf[base + 2] = (next >>> 16) & 0xff;
}

/** O(1) zero-allocation 6-bit per-bar dissonance reader for the real-time audio/MIDI scheduler */
export function readBarDissonance(
  slot: BinaryScheduleSlot,
  barIdx: number,
  fallbackGlobal: number
): number {
  const idx = barIdx & 255;
  const buf = slot.barDisPacked;
  const base = (idx >>> 2) * 3;
  const word = buf[base] | (buf[base + 1] << 8) | (buf[base + 2] << 16);
  const code = (word >>> ((idx & 3) * 6)) & 0x3f;
  return code === 63 ? fallbackGlobal : code / 62;
}

function createSlot(): BinaryScheduleSlot {
  // Single contiguous 3072-byte ArrayBuffer per slot (exact 6,148-byte total footprint — L1-cache resident!)
  const raw = new ArrayBuffer(3072);
  const barVoices = new Uint8Array(raw, 0, MAX_BARS * MAX_VOICES_PER_BAR); // 0..1535
  const barCounts = new Uint8Array(raw, 1536, MAX_BARS);                   // 1536..1791
  const barDurations = new Uint8Array(raw, 1792, MAX_BARS);                // 1792..2047
  const barDynamics = new Uint8Array(raw, 2048, MAX_BARS);                 // 2048..2303
  const barCustomMelody = new Uint8Array(raw, 2304, MAX_BARS);             // 2304..2559
  const barHasNoteEvents = new Uint8Array(raw, 2560, MAX_BARS);            // 2560..2815
  const codesU8 = new Uint8Array(raw, 2816, 24);                           // 2816..2839
  const paramsF32 = new Float32Array(raw, 2840, 8);                        // 2840..2871
  const barDisPacked = new Uint8Array(raw, 2872, 192);                     // 2872..3063 (8 bytes spare)
  barDynamics.fill(255);
  barDisPacked.fill(0xff);

  const barViews: Uint8Array[] = new Array(MAX_BARS);
  for (let b = 0; b < MAX_BARS; b++) {
    barViews[b] = barVoices.subarray(b * MAX_VOICES_PER_BAR, (b + 1) * MAX_VOICES_PER_BAR);
  }

  return {
    rawBuffer: raw,
    barVoices,
    barCounts,
    barDurations,
    barDynamics,
    barCustomMelody,
    barHasNoteEvents,
    barDisPacked,
    barViews: Object.freeze(barViews),
    paramsF32,
    codesU8,
    totalBars: 16,
    loopStartBar: 0,
    loopEndBar: 16,
    hasOriginalMidi: false,
    importedGrid: null,
    customMelodyGrid: null,
    version: 0,
  };
}

/** Builds a flat O(1) [barIdx * 16 + subdiv] lookup table ONCE when an imported song or sub-bar chord loads */
function buildImportedGrid(bars: readonly BarSlot[]): readonly (readonly MidiNoteEvent[] | null)[] | null {
  let hasAny = false;
  for (let b = 0; b < bars.length; b++) {
    if (bars[b].noteEvents && bars[b].noteEvents!.length > 0) {
      hasAny = true;
      break;
    }
  }
  if (!hasAny) return null;

  const totalSlots = bars.length * 16;
  const grid: (MidiNoteEvent[] | null)[] = new Array(totalSlots).fill(null);
  for (let b = 0; b < bars.length; b++) {
    const evs = bars[b].noteEvents;
    if (!evs || evs.length === 0) continue;
    const base = b * 16;
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      const idx = base + (ev.startSubdiv & 15);
      let bucket = grid[idx];
      if (!bucket) {
        bucket = [];
        grid[idx] = bucket;
      }
      bucket.push(ev);
    }
  }
  return grid;
}

/** Builds a flat O(1) [barIdx * 16 + subdiv] lookup table for Copy-on-Edit custom melody bars */
function buildCustomMelodyGrid(bars: readonly BarSlot[]): readonly (readonly MidiNoteEvent[] | null)[] | null {
  let hasAny = false;
  for (let b = 0; b < bars.length; b++) {
    if (bars[b].melodyEvents && bars[b].melodyEvents!.length > 0) {
      hasAny = true;
      break;
    }
  }
  if (!hasAny) return null;

  const totalSlots = bars.length * 16;
  const grid: (MidiNoteEvent[] | null)[] = new Array(totalSlots).fill(null);
  for (let b = 0; b < bars.length; b++) {
    const evs = bars[b].melodyEvents;
    if (!evs || evs.length === 0) continue;
    const base = b * 16;
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      const idx = base + (ev.startSubdiv & 15);
      let bucket = grid[idx];
      if (!bucket) {
        bucket = [];
        grid[idx] = bucket;
      }
      bucket.push(ev);
    }
  }
  return grid;
}

export class AtomicDoubleBufferSchedule {
  private readonly slots: readonly [BinaryScheduleSlot, BinaryScheduleSlot];
  private readonly activeIndex: Int32Array;
  private readonly useAtomics: boolean;
  readonly byteFootprint: number;

  // Cache reference to bars array so grids are rebuilt ONLY when bars array identity changes (0 work on normal ticks!)
  private lastBarsRef: readonly BarSlot[] | null = null;
  private cachedImportedGrid: readonly (readonly MidiNoteEvent[] | null)[] | null = null;
  private cachedCustomMelodyGrid: readonly (readonly MidiNoteEvent[] | null)[] | null = null;

  constructor() {
    this.slots = [createSlot(), createSlot()];
    let ctrlBuf: ArrayBuffer | SharedArrayBuffer;
    let sharedOk = false;
    try {
      if (typeof SharedArrayBuffer !== 'undefined' && typeof Atomics !== 'undefined') {
        ctrlBuf = new SharedArrayBuffer(4);
        sharedOk = true;
      } else {
        ctrlBuf = new ArrayBuffer(4);
      }
    } catch {
      ctrlBuf = new ArrayBuffer(4);
    }
    this.activeIndex = new Int32Array(ctrlBuf);
    this.activeIndex[0] = 0;
    this.useAtomics = sharedOk;
    this.byteFootprint = 3072 * 2 + 4; // 6,148 bytes total (~6.1 KB L1-cache resident!)
  }

  /**
   * Control / UI Thread ONLY:
   * Compiles an immutable InessaSnapshot into the INACTIVE binary slot, then atomically flips the active index.
   */
  publishFromSnapshot(snap: InessaSnapshot): void {
    const curIdx = this.loadActiveIdx();
    const nextIdx = curIdx ^ 1;
    const dst = this.slots[nextIdx];

    const bars = snap.chords.bars;
    const barTotal = Math.max(1, Math.min(MAX_BARS, bars.length));
    dst.totalBars = barTotal;
    if (snap.transport.loopEnabled) {
      const ls = Math.max(0, Math.min(barTotal - 1, snap.transport.loopStart));
      const le = Math.max(ls + 1, Math.min(barTotal, snap.transport.loopEnd));
      dst.loopStartBar = ls;
      dst.loopEndBar = le;
    } else {
      dst.loopStartBar = 0;
      dst.loopEndBar = barTotal;
    }

    // Pack all active bars (16..256) into flat voice, per-bar duration, dynamic, dissonance, melody & sub-bar flags
    for (let b = 0; b < barTotal; b++) {
      const barSlot = bars[b];
      const v = barSlot.voicingMidi;
      const count = v.length < MAX_VOICES_PER_BAR ? v.length : MAX_VOICES_PER_BAR;
      dst.barCounts[b] = count;
      dst.barDurations[b] =
        barSlot.duration !== undefined
          ? Math.max(1, Math.min(64, Math.round(barSlot.duration * 16)))
          : 0;
      dst.barDynamics[b] =
        barSlot.dynamic !== undefined ? encodeDynamicLevel(barSlot.dynamic) : 255;
      writeBarDissonance(dst.barDisPacked, b, barSlot.dissonance);
      dst.barCustomMelody[b] = barSlot.melodyEvents !== undefined ? 1 : 0;
      dst.barHasNoteEvents[b] = barSlot.noteEvents !== undefined ? 1 : 0;
      const base = b * MAX_VOICES_PER_BAR;
      for (let i = 0; i < count; i++) {
        dst.barVoices[base + i] = v[i] & 0x7f;
      }
    }

    // Re-index imported & custom melody grids ONLY when bars array identity changes
    if (bars !== this.lastBarsRef) {
      this.lastBarsRef = bars;
      this.cachedImportedGrid = buildImportedGrid(bars);
      this.cachedCustomMelodyGrid = buildCustomMelodyGrid(bars);
    }
    dst.importedGrid = this.cachedImportedGrid;
    dst.hasOriginalMidi = this.cachedImportedGrid !== null;
    dst.customMelodyGrid = this.cachedCustomMelodyGrid;

    // Pack scalar float32 parameters
    dst.paramsF32[ParamF32.BPM] = snap.transport.bpm;
    dst.paramsF32[ParamF32.PPM_FINE] = snap.transport.ppmFine;
    dst.paramsF32[ParamF32.DURATION_EFF] = snap.modMatrix.duration.effective;
    dst.paramsF32[ParamF32.SPREAD_EFF] = snap.modMatrix.spread.effective;
    dst.paramsF32[ParamF32.DISSONANCE_EFF] = snap.modMatrix.dissonance.effective;
    dst.paramsF32[ParamF32.ARP_GATE] = snap.arp.gate;
    dst.paramsF32[ParamF32.ARP_SWING] = snap.arp.swing;
    dst.paramsF32[ParamF32.PHASE_OFFSET_MS] = snap.transport.phaseOffsetMs;

    // Pack integer state codes (zero strings on audio thread!)
    const scaleMask = buildKeyScaleMask(
      snap.key.tonicPc,
      snap.key.mode === 'major',
      snap.key.minorVariant === 'natural'
    );
    dst.codesU8[CodeU8.CHORDS_ACTIVE] = snap.chords.active ? 1 : 0;
    dst.codesU8[CodeU8.ARP_ACTIVE] = snap.arp.active ? 1 : 0;
    dst.codesU8[CodeU8.BASS_PATTERN] = encodeBassPattern(snap.satbPatterns.bass);
    dst.codesU8[CodeU8.TENOR_PATTERN] = encodeTenorPattern(snap.satbPatterns.tenor);
    dst.codesU8[CodeU8.ALTO_PATTERN] = encodeAltoPattern(snap.satbPatterns.alto);
    dst.codesU8[CodeU8.SOPRANO_HOLD] = snap.satbPatterns.soprano === 'HOLD' ? 1 : 0;
    dst.codesU8[CodeU8.DOUBLE_BASS] = encodeDoubleBass(snap.chords.doubleBass);
    dst.codesU8[CodeU8.ARP_COMPOSER] = composerToCode(snap.arp.composer);
    dst.codesU8[CodeU8.ARP_GLYPH] = snap.arp.glyphId;
    dst.codesU8[CodeU8.ARP_RATE] =
      snap.arp.rate === '1/8' ? 0 : snap.arp.rate === '1/32' ? 2 : 1;
    dst.codesU8[CodeU8.DYNAMIC_GLOBAL] = encodeDynamicLevel(snap.voiceLeading.dynamic);
    dst.codesU8[CodeU8.MELODY_ACTIVE] = snap.melody.active ? 1 : 0;
    dst.codesU8[CodeU8.MELODY_MOTION] =
      ((encodeMelodyArc(snap.melody.arcBars) & 0x03) << 4) |
      (encodeMelodyMotion(snap.melody.motion) & 0x0f);
    dst.codesU8[CodeU8.CHORDS_GLYPH] = snap.chords.glyphId;
    dst.codesU8[CodeU8.SCALE_MASK_LO] = scaleMask & 0xff;
    dst.codesU8[CodeU8.SCALE_MASK_HI] = (scaleMask >>> 8) & 0x0f;
    dst.codesU8[CodeU8.MELODY_COMPOSER] = composerToCode(snap.melody.composer);
    dst.codesU8[CodeU8.NUDGE_BEND] = snap.transport.nudgeBend + 1;
    dst.codesU8[CodeU8.KEY_INFO] = packKeyInfoCode(
      snap.key.tonicPc,
      snap.key.mode === 'major',
      snap.key.minorVariant === 'natural'
    );
    dst.codesU8[CodeU8.SOPRANO_ACTIVE] = snap.satbPatterns.soprano !== 'OFF' ? 1 : 0;
    const rawEnergy = snap.interaction.perfEnergy;
    const clampedEnergy = rawEnergy < 0 ? 0 : rawEnergy > 1 ? 1 : rawEnergy;
    dst.codesU8[CodeU8.PERF_ENERGY] = 1 + Math.round(clampedEnergy * 254);

    dst.version = snap.version;

    // Atomic pointer/index flip — audio thread immediately sees complete consistent snapshot!
    this.storeActiveIdx(nextIdx);
  }

  /**
   * Audio / Real-Time Scheduler Thread ONLY:
   * Lock-free, wait-free O(1) read of the active binary POD schedule slot.
   */
  acquireReadSlot(): BinaryScheduleSlot {
    return this.slots[this.loadActiveIdx()];
  }

  private loadActiveIdx(): number {
    return this.useAtomics ? Atomics.load(this.activeIndex, 0) & 1 : this.activeIndex[0] & 1;
  }

  private storeActiveIdx(idx: number): void {
    const clamped = idx & 1;
    if (this.useAtomics) {
      Atomics.store(this.activeIndex, 0, clamped);
    } else {
      this.activeIndex[0] = clamped;
    }
  }
}

/** Zero-alloc O(1) reader for live Performance Deck ENERGY macro (0..1, 0.5 = neutral unity). */
export function readPerfEnergy(slot: BinaryScheduleSlot): number {
  const code = slot.codesU8[CodeU8.PERF_ENERGY];
  if (code === 0 || code === 128) return 0.5;
  return (code - 1) / 254;
}

/** Scales MIDI velocity smoothly by live ENERGY macro (0.5 -> exact 1.0x unity, 0.0 -> 0.55x, 1.0 -> 1.35x). */
export function scaleVelocityByEnergy(vel: number, energy: number): number {
  if (Math.abs(energy - 0.5) < 0.005) return vel;
  const mul = energy < 0.5 ? 0.55 + energy * 0.90 : 1.0 + (energy - 0.5) * 0.70;
  const out = Math.round(vel * mul);
  return out < 18 ? 18 : out > 127 ? 127 : out;
}

/** Scales Arp gate smoothly by live ENERGY macro (0.5 -> 1.0x unity, 0.0 -> 0.72x staccato, 1.0 -> 1.32x lush). */
export function scaleGateByEnergy(gate: number, energy: number): number {
  if (Math.abs(energy - 0.5) < 0.005) return gate;
  const mul = energy < 0.5 ? 0.72 + energy * 0.56 : 1.0 + (energy - 0.5) * 0.64;
  const out = gate * mul;
  return out < 0.12 ? 0.12 : out > 1.6 ? 1.6 : out;
}

export const atomicSchedule = new AtomicDoubleBufferSchedule();
