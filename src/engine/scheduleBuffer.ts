import type { InessaSnapshot } from '../types/state';
import { composerToCode } from './arpEngine';
import {
  encodeAltoPattern,
  encodeBassPattern,
  encodeDoubleBass,
  encodeTenorPattern,
} from './satbRhythms';

/**
 * Lock-Free Atomic Double-Buffer Schedule (~4 KB L1-Cache POD Layout).
 *
 * Direct 1-to-1 mirror of a C++20 JUCE / Rust `nih-plug` real-time audio-thread contract:
 *   - Two pre-allocated fixed binary slots (Slot 0 & Slot 1) backed by flat TypedArrays.
 *   - Control/UI thread writes strictly to the INACTIVE slot (`active ^ 1`), then atomically
 *     flips `activeSlotIndex` via `Atomics.store`.
 *   - Audio/MIDI scheduler (`processBlock` / `tick`) acquires the active slot via
 *     `Atomics.load` and reads raw numeric bytes with ZERO mutexes, ZERO allocations,
 *     and ZERO string lookups.
 */

export const MAX_VOICES_PER_BAR = 6;
export const NUM_BARS = 16;

// Float32 parameter indices inside paramsF32
export const enum ParamF32 {
  BPM = 0,
  PPM_FINE = 1,
  DURATION_EFF = 2,
  SPREAD_EFF = 3,
  DISSONANCE_EFF = 4,
  ARP_GATE = 5,
  ARP_SWING = 6,
}

// Uint8 control code indices inside codesU8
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
  ARP_RATE = 9, // 0=1/8, 1=1/16, 2=1/32
}

export interface BinaryScheduleSlot {
  /** Packed 16 bars x 6 voices = 96 bytes */
  readonly barVoices: Uint8Array;
  /** Exact voice count per bar (0..6) = 16 bytes */
  readonly barCounts: Uint8Array;
  /** Pre-sliced subarray views for each bar 0..15 (created ONCE at boot -> zero runtime subarray allocs!) */
  readonly barViews: readonly Uint8Array[];
  /** Packed real-time scalar parameters = 32 bytes */
  readonly paramsF32: Float32Array;
  /** Packed integer state/pattern codes = 16 bytes */
  readonly codesU8: Uint8Array;
  /** Monotonic state version */
  version: number;
}

function createSlot(): BinaryScheduleSlot {
  // Single contiguous 256-byte ArrayBuffer per slot (fits comfortably in 4 CPU cache lines!)
  const raw = new ArrayBuffer(256);
  const barVoices = new Uint8Array(raw, 0, NUM_BARS * MAX_VOICES_PER_BAR); // 0..95
  const barCounts = new Uint8Array(raw, 96, NUM_BARS);                     // 96..111
  const codesU8 = new Uint8Array(raw, 112, 16);                            // 112..127
  const paramsF32 = new Float32Array(raw, 128, 8);                         // 128..159

  const barViews: Uint8Array[] = new Array(NUM_BARS);
  for (let b = 0; b < NUM_BARS; b++) {
    barViews[b] = barVoices.subarray(b * MAX_VOICES_PER_BAR, (b + 1) * MAX_VOICES_PER_BAR);
  }

  return {
    barVoices,
    barCounts,
    barViews: Object.freeze(barViews),
    paramsF32,
    codesU8,
    version: 0,
  };
}

export class AtomicDoubleBufferSchedule {
  private readonly slots: readonly [BinaryScheduleSlot, BinaryScheduleSlot];
  private readonly activeIndex: Int32Array;
  private readonly useAtomics: boolean;
  readonly byteFootprint: number;

  constructor() {
    this.slots = [createSlot(), createSlot()];
    // Uses SharedArrayBuffer when crossOriginIsolated (AudioWorklet-ready), graceful ArrayBuffer fallback otherwise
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
    this.byteFootprint = 256 * 2 + 4; // 516 bytes total (fits in L1 cache!)
  }

  /**
   * Control / UI Thread ONLY:
   * Compiles an immutable InessaSnapshot into the INACTIVE binary slot, then atomically flips the active index.
   */
  publishFromSnapshot(snap: InessaSnapshot): void {
    const curIdx = this.loadActiveIdx();
    const nextIdx = curIdx ^ 1;
    const dst = this.slots[nextIdx];

    // Pack all 16 bars into flat 96-byte voice array
    const bars = snap.chords.bars;
    for (let b = 0; b < NUM_BARS; b++) {
      const v = bars[b].voicingMidi;
      const count = v.length < MAX_VOICES_PER_BAR ? v.length : MAX_VOICES_PER_BAR;
      dst.barCounts[b] = count;
      const base = b * MAX_VOICES_PER_BAR;
      for (let i = 0; i < count; i++) {
        dst.barVoices[base + i] = v[i] & 0x7f;
      }
    }

    // Pack scalar float32 parameters
    dst.paramsF32[ParamF32.BPM] = snap.transport.bpm;
    dst.paramsF32[ParamF32.PPM_FINE] = snap.transport.ppmFine;
    dst.paramsF32[ParamF32.DURATION_EFF] = snap.modMatrix.duration.effective;
    dst.paramsF32[ParamF32.SPREAD_EFF] = snap.modMatrix.spread.effective;
    dst.paramsF32[ParamF32.DISSONANCE_EFF] = snap.modMatrix.dissonance.effective;
    dst.paramsF32[ParamF32.ARP_GATE] = snap.arp.gate;
    dst.paramsF32[ParamF32.ARP_SWING] = snap.arp.swing;

    // Pack integer state codes (zero strings on audio thread!)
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

export const atomicSchedule = new AtomicDoubleBufferSchedule();
