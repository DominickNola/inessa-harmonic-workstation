#pragma once

#include "ScheduleBuffer.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <cstring>

namespace inessa {

inline constexpr std::size_t kMaxGridSlots = kMaxBars * 16;   // 256 bars * 16 subdivs = 4,096 slots
inline constexpr std::size_t kMaxFlatGridEvents = 4096;       // Up to 4,096 timed events per grid

struct FlatNoteEvent {
    uint16_t absSubdiv = 0;      // barIdx * 16 + (startSubdiv & 15), range [0, 4095]
    uint8_t midi = 60;           // MIDI pitch [0, 127]
    uint8_t velocity = 90;       // MIDI velocity [1, 127]
    float subFrac = 0.0f;        // Fractional offset within 16th-note [0.0, 0.999)
    float durSixteenths = 1.0f;  // Duration in 16th-note units (> 0)
};

/**
 * Zero-Allocation O(1) Flattened Note-Event Grid (POD, no heap allocations).
 * Direct C++20 real-time mirror of `importedGrid` and `customMelodyGrid` in scheduleBuffer.ts.
 */
struct FlatNoteGrid {
    std::array<FlatNoteEvent, kMaxFlatGridEvents> events{};
    std::array<uint16_t, kMaxGridSlots> slotOffset{};
    std::array<uint8_t, kMaxGridSlots> slotCount{};
    uint16_t eventCount = 0;
    bool hasAny = false;

    void clear() noexcept {
        eventCount = 0;
        hasAny = false;
        std::memset(slotCount.data(), 0, slotCount.size() * sizeof(uint8_t));
        std::memset(slotOffset.data(), 0, slotOffset.size() * sizeof(uint16_t));
    }

    /**
     * Message / UI Thread ONLY: buckets unsorted events into contiguous O(1)-indexed slots
     * using a zero-allocation two-pass counting sort (preserving input order within each slot).
     */
    void buildFromUnsorted(const FlatNoteEvent* src, std::size_t count) noexcept {
        clear();
        if (src == nullptr || count == 0) return;

        const std::size_t clampedCount = std::min(count, kMaxFlatGridEvents);

        // Pass 1: count valid events per slot (cap at 255 per single 16th-note slot)
        std::array<uint16_t, kMaxGridSlots> writeCursor{};
        std::size_t accepted = 0;
        for (std::size_t i = 0; i < clampedCount; ++i) {
            const uint16_t slotIdx = src[i].absSubdiv;
            if (slotIdx >= kMaxGridSlots) continue;
            if (slotCount[slotIdx] < 255u) {
                ++slotCount[slotIdx];
                ++accepted;
            }
        }
        if (accepted == 0) return;

        // Prefix sum -> slotOffset[s] and writeCursor[s]
        uint16_t running = 0;
        for (std::size_t s = 0; s < kMaxGridSlots; ++s) {
            slotOffset[s] = running;
            writeCursor[s] = running;
            running = static_cast<uint16_t>(running + slotCount[s]);
        }

        // Pass 2: scatter into contiguous bucketed array, sanitizing pitch/vel/subFrac/dur
        std::array<uint8_t, kMaxGridSlots> filled{};
        for (std::size_t i = 0; i < clampedCount; ++i) {
            const FlatNoteEvent& in = src[i];
            const uint16_t slotIdx = in.absSubdiv;
            if (slotIdx >= kMaxGridSlots) continue;
            if (filled[slotIdx] >= slotCount[slotIdx]) continue;
            const uint16_t dstIdx = writeCursor[slotIdx]++;
            ++filled[slotIdx];
            if (dstIdx >= kMaxFlatGridEvents) continue;

            FlatNoteEvent sanitized{};
            sanitized.absSubdiv = slotIdx;
            sanitized.midi = static_cast<uint8_t>(in.midi & 0x7Fu);
            sanitized.velocity = static_cast<uint8_t>(in.velocity < 1u ? 1u : (in.velocity > 127u ? 127u : in.velocity));
            sanitized.subFrac = in.subFrac < 0.0f ? 0.0f : (in.subFrac > 0.999f ? 0.999f : in.subFrac);
            sanitized.durSixteenths = in.durSixteenths < 0.125f ? 0.125f : (in.durSixteenths > 256.0f ? 256.0f : in.durSixteenths);
            events[dstIdx] = sanitized;
        }

        eventCount = running;
        hasAny = (eventCount > 0);
    }

    uint8_t countAt(int absSubdiv) const noexcept {
        if (!hasAny || absSubdiv < 0 || static_cast<std::size_t>(absSubdiv) >= kMaxGridSlots) return 0u;
        return slotCount[static_cast<std::size_t>(absSubdiv)];
    }

    const FlatNoteEvent& eventAt(int absSubdiv, uint8_t idx) const noexcept {
        const std::size_t base = slotOffset[static_cast<std::size_t>(absSubdiv)];
        return events[base + static_cast<std::size_t>(idx)];
    }

    /**
     * Zero-allocation O(1) lookup of any chord cluster currently sustaining at (barIdx, subdivInBar) —
     * including cross-bar chords placed in earlier bars (e.g. 3.4 -> 4.2)!
     * Direct 1-to-1 mirror of extractSustainingCluster() in src/audio/scheduler.ts.
     * Populates sorted unique MIDI notes into outBuf[0..5] and returns voice count (0..6).
     */
    int extractSustainingCluster(
        const BinaryScheduleSlot& slot,
        int barIdx,
        int subdivInBar,
        uint8_t outBuf[kMaxVoicesPerBar],
        double* outRemainingSixteenths = nullptr
    ) const noexcept {
        if (outRemainingSixteenths != nullptr) *outRemainingSixteenths = 0.0;
        if (!hasAny || barIdx < 0 || barIdx >= static_cast<int>(kMaxBars)) return 0;
        const int sub = subdivInBar & 15;
        const int minSearchBar = barIdx > 3 ? (barIdx - 3) : 0;

        for (int b = barIdx; b >= minSearchBar; --b) {
            if (slot.barHasNoteEvents[static_cast<std::size_t>(b)] != 1u) continue;
            const int barBase = b * 16;
            const int maxS = (b == barIdx) ? sub : 15;
            const double relTargetSub = static_cast<double>((barIdx - b) * 16 + sub);

            for (int s = maxS; s >= 0; --s) {
                const int slotIdx = barBase + s;
                const uint8_t nEv = slotCount[static_cast<std::size_t>(slotIdx)];
                if (nEv == 0u) continue;

                const std::size_t base = slotOffset[static_cast<std::size_t>(slotIdx)];
                double maxRem = 0.0;
                for (uint8_t k = 0; k < nEv; ++k) {
                    const auto& ev = events[base + k];
                    const double rem = static_cast<double>(s) + static_cast<double>(ev.durSixteenths) - relTargetSub;
                    if (rem > 0.05 && rem > maxRem) {
                        maxRem = rem;
                    }
                }
                if (maxRem <= 0.05) {
                    if (b == barIdx) return 0;
                    continue;
                }

                int c = 0;
                for (uint8_t k = 0; k < nEv && c < static_cast<int>(kMaxVoicesPerBar); ++k) {
                    const auto& ev = events[base + k];
                    if (static_cast<double>(s) + static_cast<double>(ev.durSixteenths) <= relTargetSub + 0.05) {
                        continue;
                    }
                    const uint8_t m = ev.midi & 0x7Fu;
                    bool dup = false;
                    for (int j = 0; j < c; ++j) {
                        if (outBuf[j] == m) {
                            dup = true;
                            break;
                        }
                    }
                    if (!dup) outBuf[c++] = m;
                }

                // Insertion sort ascending (c <= 6)
                for (int i = 1; i < c; ++i) {
                    const uint8_t key = outBuf[i];
                    int j = i - 1;
                    while (j >= 0 && outBuf[j] > key) {
                        outBuf[j + 1] = outBuf[j];
                        --j;
                    }
                    outBuf[j + 1] = key;
                }
                if (outRemainingSixteenths != nullptr) *outRemainingSixteenths = maxRem;
                return c;
            }
        }
        return 0;
    }
};

struct FlatNoteGridPair {
    FlatNoteGrid imported{};
    FlatNoteGrid customMelody{};

    void clear() noexcept {
        imported.clear();
        customMelody.clear();
    }
};

/**
 * Wait-free Double-Buffered Note Grids (Message Thread -> Audio Thread).
 * Kept cleanly separate from AtomicDoubleBufferSchedule so the L1-cache POD schedule
 * remains strictly 6,148 bytes!
 */
struct AtomicDoubleBufferNoteGrids {
    FlatNoteGridPair slots[2]{};
    std::atomic<uint32_t> activeIndex{0};

    AtomicDoubleBufferNoteGrids() noexcept {
        slots[0].clear();
        slots[1].clear();
        activeIndex.store(0u, std::memory_order_relaxed);
    }

    // Message / UI Thread ONLY: get writable inactive pair
    FlatNoteGridPair& acquireWritePair() noexcept {
        const uint32_t nextIdx = (activeIndex.load(std::memory_order_relaxed) ^ 1u) & 1u;
        return slots[nextIdx];
    }

    // Message / UI Thread ONLY: publish atomically
    void commitWritePair() noexcept {
        const uint32_t nextIdx = (activeIndex.load(std::memory_order_relaxed) ^ 1u) & 1u;
        activeIndex.store(nextIdx, std::memory_order_release);
    }

    // Audio Thread ONLY: wait-free O(1) read
    const FlatNoteGridPair& acquireReadPair() const noexcept {
        const uint32_t idx = activeIndex.load(std::memory_order_acquire) & 1u;
        return slots[idx];
    }
};

} // namespace inessa
