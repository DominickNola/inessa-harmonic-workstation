#pragma once

#include <array>
#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>

namespace inessa {

inline constexpr std::size_t kMaxVoicesPerBar = 6;
inline constexpr std::size_t kMaxBars = 256;
inline constexpr std::size_t kSlotRawBytes = 3072;
inline constexpr std::size_t kScheduleTotalRawBytes = kSlotRawBytes * 2 + 4; // 6,148 bytes

// Float32 parameter indices inside paramsF32 (8 slots = 32 bytes)
enum class ParamF32 : std::size_t {
    Bpm = 0,
    PpmFine = 1,
    DurationEff = 2,
    SpreadEff = 3,
    DissonanceEff = 4,
    ArpGate = 5,
    ArpSwing = 6,
    PhaseOffsetMs = 7,
    Count = 8
};

// Uint8 control code indices inside codesU8 (24 bytes total)
enum class CodeU8 : std::size_t {
    ChordsActive = 0,
    ArpActive = 1,
    BassPattern = 2,
    TenorPattern = 3,
    AltoPattern = 4,
    SopranoHold = 5,
    DoubleBass = 6,
    ArpComposer = 7,
    ArpGlyph = 8,
    ArpRate = 9,
    DynamicGlobal = 10,
    MelodyActive = 11,
    MelodyMotion = 12,
    ChordsGlyph = 13,
    ScaleMaskLo = 14,
    ScaleMaskHi = 15,
    MelodyComposer = 16,
    NudgeBend = 17,
    KeyInfo = 18,
    SopranoActive = 19,
    PerfEnergy = 20, // 0=unset(0.5), 1..255 => live Performance Deck ENERGY macro (128 = 50% unity)
    Count = 24
};

// Exact 3,072-byte L1-cache-resident POD slot mirroring scheduleBuffer.ts byte-for-byte
struct alignas(4) BinaryScheduleSlot {
    uint8_t barVoices[kMaxBars * kMaxVoicesPerBar]; // 0..1535   (1,536 bytes)
    uint8_t barCounts[kMaxBars];                    // 1536..1791 (256 bytes)
    uint8_t barDurations[kMaxBars];                 // 1792..2047 (256 bytes)
    uint8_t barDynamics[kMaxBars];                  // 2048..2303 (256 bytes)
    uint8_t barCustomMelody[kMaxBars];              // 2304..2559 (256 bytes)
    uint8_t barHasNoteEvents[kMaxBars];             // 2560..2815 (256 bytes)
    uint8_t codesU8[24];                            // 2816..2839 (24 bytes)
    float paramsF32[8];                             // 2840..2871 (32 bytes)
    uint8_t barDisPacked[192];                      // 2872..3063 (192 bytes)
    uint16_t totalBars;                             // 3064..3065 (2 bytes)
    uint16_t loopStartBar;                          // 3066..3067 (2 bytes)
    uint16_t loopEndBar;                            // 3068..3069 (2 bytes)
    uint16_t version;                               // 3070..3071 (2 bytes)

    void resetDefaults() noexcept {
        std::memset(this, 0, sizeof(BinaryScheduleSlot));
        std::memset(barDynamics, 255, sizeof(barDynamics));
        std::memset(barDisPacked, 0xFF, sizeof(barDisPacked));
        totalBars = 16;
        loopStartBar = 0;
        loopEndBar = 16;
        version = 0;
    }

    // Zero-alloc O(1) reader for live Performance Deck ENERGY macro (0..1, 0.5 = neutral unity)
    double readPerfEnergy() const noexcept {
        const uint8_t code = codesU8[static_cast<std::size_t>(CodeU8::PerfEnergy)];
        if (code == 0u || code == 128u) return 0.5;
        return static_cast<double>(code - 1u) / 254.0;
    }

    // O(1) zero-allocation 6-bit per-bar dissonance writer (63 = sentinel for global DISSONANCE_EFF)
    void writeBarDissonance(std::size_t barIdx, float dissonance, bool isSet) noexcept {
        const std::size_t idx = barIdx & 255u;
        uint32_t code = 63u;
        if (isSet) {
            float clamped = dissonance < 0.0f ? 0.0f : (dissonance > 1.0f ? 1.0f : dissonance);
            int rounded = static_cast<int>(std::lround(clamped * 62.0f));
            if (rounded < 0) rounded = 0;
            if (rounded > 62) rounded = 62;
            code = static_cast<uint32_t>(rounded);
        }
        const std::size_t base = (idx >> 2) * 3u;
        const uint32_t shift = static_cast<uint32_t>((idx & 3u) * 6u);
        uint32_t word = static_cast<uint32_t>(barDisPacked[base]) |
                        (static_cast<uint32_t>(barDisPacked[base + 1]) << 8u) |
                        (static_cast<uint32_t>(barDisPacked[base + 2]) << 16u);
        word &= ~(0x3Fu << shift);
        const uint32_t next = word | (code << shift);
        barDisPacked[base] = static_cast<uint8_t>(next & 0xFFu);
        barDisPacked[base + 1] = static_cast<uint8_t>((next >> 8u) & 0xFFu);
        barDisPacked[base + 2] = static_cast<uint8_t>((next >> 16u) & 0xFFu);
    }

    // O(1) zero-allocation 6-bit per-bar dissonance reader for audio thread
    float readBarDissonance(std::size_t barIdx, float fallbackGlobal) const noexcept {
        const std::size_t idx = barIdx & 255u;
        const std::size_t base = (idx >> 2) * 3u;
        const uint32_t word = static_cast<uint32_t>(barDisPacked[base]) |
                              (static_cast<uint32_t>(barDisPacked[base + 1]) << 8u) |
                              (static_cast<uint32_t>(barDisPacked[base + 2]) << 16u);
        const uint32_t code = (word >> ((idx & 3u) * 6u)) & 0x3Fu;
        return code == 63u ? fallbackGlobal : static_cast<float>(code) / 62.0f;
    }

    uint8_t voiceAt(std::size_t barIdx, std::size_t voiceIdx) const noexcept {
        return barVoices[(barIdx & 255u) * kMaxVoicesPerBar + voiceIdx];
    }

    void setParam(ParamF32 p, float v) noexcept {
        paramsF32[static_cast<std::size_t>(p)] = v;
    }

    float getParam(ParamF32 p) const noexcept {
        return paramsF32[static_cast<std::size_t>(p)];
    }

    void setCode(CodeU8 c, uint8_t v) noexcept {
        codesU8[static_cast<std::size_t>(c)] = v;
    }

    uint8_t getCode(CodeU8 c) const noexcept {
        return codesU8[static_cast<std::size_t>(c)];
    }
};

static_assert(sizeof(BinaryScheduleSlot) == kSlotRawBytes,
              "BinaryScheduleSlot must be exactly 3,072 bytes (L1-cache contract)");
static_assert(offsetof(BinaryScheduleSlot, barVoices) == 0);
static_assert(offsetof(BinaryScheduleSlot, barCounts) == 1536);
static_assert(offsetof(BinaryScheduleSlot, barDurations) == 1792);
static_assert(offsetof(BinaryScheduleSlot, barDynamics) == 2048);
static_assert(offsetof(BinaryScheduleSlot, barCustomMelody) == 2304);
static_assert(offsetof(BinaryScheduleSlot, barHasNoteEvents) == 2560);
static_assert(offsetof(BinaryScheduleSlot, codesU8) == 2816);
static_assert(offsetof(BinaryScheduleSlot, paramsF32) == 2840);
static_assert(offsetof(BinaryScheduleSlot, barDisPacked) == 2872);

// Exact 6,148-byte lock-free atomic double-buffer schedule (2 x 3,072 + 4-byte atomic index)
struct AtomicDoubleBufferSchedule {
    BinaryScheduleSlot slots[2];
    std::atomic<uint32_t> activeIndex{0};

    AtomicDoubleBufferSchedule() noexcept {
        slots[0].resetDefaults();
        slots[1].resetDefaults();
        activeIndex.store(0u, std::memory_order_relaxed);
    }

    // Message / UI Thread ONLY: get writable inactive slot
    BinaryScheduleSlot& acquireWriteSlot() noexcept {
        const uint32_t nextIdx = (activeIndex.load(std::memory_order_relaxed) ^ 1u) & 1u;
        return slots[nextIdx];
    }

    // Message / UI Thread ONLY: publish the inactive slot atomically
    void commitWriteSlot() noexcept {
        const uint32_t nextIdx = (activeIndex.load(std::memory_order_relaxed) ^ 1u) & 1u;
        activeIndex.store(nextIdx, std::memory_order_release);
    }

    // Audio Thread ONLY: wait-free O(1) read of the active slot
    const BinaryScheduleSlot& acquireReadSlot() const noexcept {
        const uint32_t idx = activeIndex.load(std::memory_order_acquire) & 1u;
        return slots[idx];
    }
};

static_assert(sizeof(AtomicDoubleBufferSchedule) == kScheduleTotalRawBytes,
              "AtomicDoubleBufferSchedule must be exactly 6,148 bytes (L1-cache contract)");
static_assert(std::atomic<uint32_t>::is_always_lock_free,
              "activeIndex atomic must be lock-free on target architecture");

} // namespace inessa
