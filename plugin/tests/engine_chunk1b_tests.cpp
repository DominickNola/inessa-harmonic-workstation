#include "Chunk1BGoldenVectors.h"
#include "ContourTable.h"
#include "HarmonyLut.h"
#include "VoiceLeading.h"

#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <new>

// ============================================================================
// Hardware-enforced zero-allocation tracker for real-time audio-thread proof
// ============================================================================
static std::atomic<bool> gTrackAllocations{false};
static std::atomic<std::size_t> gAllocationCount{0};

void* operator new(std::size_t size) {
    if (gTrackAllocations.load(std::memory_order_relaxed)) {
        gAllocationCount.fetch_add(1, std::memory_order_relaxed);
    }
    if (void* ptr = std::malloc(size == 0 ? 1 : size)) {
        return ptr;
    }
    throw std::bad_alloc{};
}

void* operator new[](std::size_t size) {
    if (gTrackAllocations.load(std::memory_order_relaxed)) {
        gAllocationCount.fetch_add(1, std::memory_order_relaxed);
    }
    if (void* ptr = std::malloc(size == 0 ? 1 : size)) {
        return ptr;
    }
    throw std::bad_alloc{};
}

void operator delete(void* ptr) noexcept { std::free(ptr); }
void operator delete[](void* ptr) noexcept { std::free(ptr); }
void operator delete(void* ptr, std::size_t) noexcept { std::free(ptr); }
void operator delete[](void* ptr, std::size_t) noexcept { std::free(ptr); }

using namespace inessa;
using namespace inessa::golden;

static int gFailures = 0;

static void failMsg(const char* seqLabel, std::size_t barIdx, const char* msg) {
    std::cerr << "[FAIL] " << seqLabel << " (bar " << (barIdx + 1) << "): " << msg << "\n";
    ++gFailures;
}

// Independent C++ Burstein & Straus parallel P5 / P8 detector
static int countParallelPerfects(
    const uint8_t* prevNotes,
    int prevCount,
    const uint8_t* nextNotes,
    int nextCount
) noexcept {
    int count = 0;
    const int n = prevCount < nextCount ? prevCount : nextCount;
    for (int i = 0; i < n; ++i) {
        for (int j = i + 1; j < n; ++j) {
            const int p1 = prevNotes[i];
            const int p2 = prevNotes[j];
            const int n1 = nextNotes[i];
            const int n2 = nextNotes[j];
            if (p1 == n1 && p2 == n2) continue;
            const int d1 = n1 - p1;
            const int d2 = n2 - p2;
            if (d1 * d2 <= 0) continue;
            const int prevInt = std::abs(p2 - p1) % 12;
            const int nextInt = std::abs(n2 - n1) % 12;
            if ((prevInt == 7 && nextInt == 7) || (prevInt == 0 && nextInt == 0)) {
                ++count;
            }
        }
    }
    return count;
}

// Independent C++ outer-voice leading-tone resolution auditor (R6)
static bool hasSopranoLeadingToneViolation(
    const uint8_t* prevNotes,
    int prevCount,
    int prevDeg,
    uint8_t prevChrom,
    const uint8_t* nextNotes,
    int nextCount,
    int nextDeg,
    uint8_t nextChrom,
    int tonicPc,
    bool isMajor,
    bool isNaturalMinor
) noexcept {
    if (prevCount < 4 || nextCount < 4) return false;
    if (!isMajor && isNaturalMinor) return false;
    const bool prevWasDom = (prevChrom == CHROM_NONE) && (prevDeg == 4 || prevDeg == 6);
    const bool resolvesToTonicOrDecep =
        prevWasDom &&
        ((nextChrom == CHROM_NONE && (nextDeg == 0 || nextDeg == 7 || nextDeg == 5)) ||
         nextChrom == CHROM_BORROW_BVI);
    if (!resolvesToTonicOrDecep) return false;

    const int ltPc = (((tonicPc % 12) + 12) % 12 + 11) % 12;
    const int prevSop = prevNotes[3];
    if ((prevSop % 12) == ltPc) {
        // Soprano leading tone must resolve up by semitone (+1) to tonic
        return nextNotes[3] != (prevSop + 1);
    }
    return false;
}

int main() {
    std::size_t totalBarsChecked = 0;
    std::size_t totalTransitions = 0;
    int totalParallels = 0;
    int totalLtViolations = 0;
    int suite4KeyChecks = 0;

    NumericVoicingBuffer curOut{};
    uint8_t prevNotes[6]{};
    int prevCount = 0;
    int prevDeg = -1;
    uint8_t prevChrom = CHROM_NONE;

    // Arm zero-allocation guard across the entire C++ solver benchmark!
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);

    constexpr std::size_t kNumSeqs = sizeof(kGoldenSequences) / sizeof(kGoldenSequences[0]);
    for (std::size_t s = 0; s < kNumSeqs; ++s) {
        const GoldenSequence& seq = kGoldenSequences[s];
        prevCount = 0;
        prevDeg = -1;
        prevChrom = CHROM_NONE;

        for (std::size_t b = 0; b < seq.barCount; ++b) {
            const GoldenBarVector& gv = seq.bars[b];
            const RegisterRow regRow =
                gv.regCode == 0 ? RegisterRow::C2 : (gv.regCode == 2 ? RegisterRow::C4 : RegisterRow::C3);

            solveVoicingNumericO1(
                b > 0 ? prevNotes : nullptr,
                b > 0 ? prevCount : 0,
                b > 0 ? prevDeg : -1,
                seq.tonicPc,
                seq.isMajor,
                seq.isNaturalMinor,
                static_cast<int>(gv.degreeIdx),
                regRow,
                gv.invCode,
                gv.extMask,
                gv.spread,
                gv.motionCode,
                seq.wedgeCode,
                curOut,
                static_cast<int>(gv.motionDir),
                gv.chromCode,
                b > 0 ? prevChrom : CHROM_NONE,
                gv.strictPad,
                gv.regTarget
            );

            // Pause tracking only if printing a failure string to std::cerr
            if (curOut.count != gv.expectedCount) {
                gTrackAllocations.store(false, std::memory_order_seq_cst);
                failMsg(seq.label, b, "voice count mismatch against TypeScript");
                gTrackAllocations.store(true, std::memory_order_seq_cst);
            } else {
                for (uint8_t k = 0; k < curOut.count; ++k) {
                    if (curOut.notes[k] != gv.expectedNotes[k]) {
                        gTrackAllocations.store(false, std::memory_order_seq_cst);
                        std::cerr << "[FAIL] " << seq.label << " (bar " << (b + 1)
                                  << ") voice[" << static_cast<int>(k) << "]: C++="
                                  << static_cast<int>(curOut.notes[k])
                                  << " vs TS=" << static_cast<int>(gv.expectedNotes[k]) << "\n";
                        ++gFailures;
                        gTrackAllocations.store(true, std::memory_order_seq_cst);
                    }
                }
            }

            // Bit-for-bit ICV, parallelClean, auditCode, and tension checks
            for (int k = 0; k < 6; ++k) {
                if (curOut.icv[k] != gv.expectedIcv[k]) {
                    gTrackAllocations.store(false, std::memory_order_seq_cst);
                    failMsg(seq.label, b, "ICV mismatch against TypeScript");
                    gTrackAllocations.store(true, std::memory_order_seq_cst);
                    break;
                }
            }
            if (curOut.parallelClean != gv.expectedParallelClean) {
                gTrackAllocations.store(false, std::memory_order_seq_cst);
                failMsg(seq.label, b, "parallelClean flag mismatch against TypeScript");
                gTrackAllocations.store(true, std::memory_order_seq_cst);
            }
            if (static_cast<uint8_t>(curOut.auditCode) != gv.expectedAuditCode) {
                gTrackAllocations.store(false, std::memory_order_seq_cst);
                failMsg(seq.label, b, "auditCode mismatch against TypeScript");
                gTrackAllocations.store(true, std::memory_order_seq_cst);
            }
            if (std::fabs(curOut.tension - gv.expectedTension) > 1e-12) {
                gTrackAllocations.store(false, std::memory_order_seq_cst);
                failMsg(seq.label, b, "tension mismatch against TypeScript");
                gTrackAllocations.store(true, std::memory_order_seq_cst);
            }

            // Independent SATB geometry checks (strictly ascending, >= 4 voices, legal ranges)
            if (curOut.count < 4) {
                gTrackAllocations.store(false, std::memory_order_seq_cst);
                failMsg(seq.label, b, "expected >= 4 SATB voices");
                gTrackAllocations.store(true, std::memory_order_seq_cst);
            }
            for (uint8_t k = 1; k < curOut.count; ++k) {
                if (curOut.notes[k] <= curOut.notes[k - 1]) {
                    gTrackAllocations.store(false, std::memory_order_seq_cst);
                    failMsg(seq.label, b, "voice crossing or unison detected");
                    gTrackAllocations.store(true, std::memory_order_seq_cst);
                }
            }
            if (curOut.notes[0] < 24 || curOut.notes[0] > 72 ||
                curOut.notes[curOut.count - 1] < 48 || curOut.notes[curOut.count - 1] > 96) {
                gTrackAllocations.store(false, std::memory_order_seq_cst);
                failMsg(seq.label, b, "outer voice MIDI range out of bounds");
                gTrackAllocations.store(true, std::memory_order_seq_cst);
            }

            // Independent transition counterpoint checks (R1 parallels & R6 soprano LT resolution)
            if (b > 0) {
                ++totalTransitions;
                const int pars = countParallelPerfects(prevNotes, prevCount, curOut.notes, curOut.count);
                totalParallels += pars;
                if (pars > 0) {
                    gTrackAllocations.store(false, std::memory_order_seq_cst);
                    failMsg(seq.label, b, "independent auditor detected parallel P5/P8");
                    gTrackAllocations.store(true, std::memory_order_seq_cst);
                }
                if (hasSopranoLeadingToneViolation(
                        prevNotes, prevCount, prevDeg, prevChrom,
                        curOut.notes, curOut.count, gv.degreeIdx, gv.chromCode,
                        seq.tonicPc, seq.isMajor, seq.isNaturalMinor)) {
                    ++totalLtViolations;
                    gTrackAllocations.store(false, std::memory_order_seq_cst);
                    failMsg(seq.label, b, "R6 soprano leading-tone resolution violation");
                    gTrackAllocations.store(true, std::memory_order_seq_cst);
                }
            }

            // Suite 4 specific all-24-keys theory invariants (Bar 2 ii6 bass == ^4, Bar 3 V7 single LT ^7)
            if (seq.suiteId == 4) {
                if (b == 1) {
                    const int expectedSubdomPc = (seq.tonicPc + 5) % 12;
                    if ((curOut.notes[0] % 12) != expectedSubdomPc) {
                        gTrackAllocations.store(false, std::memory_order_seq_cst);
                        failMsg(seq.label, b, "1st-inversion ii6/ii°6 bass is not ^4");
                        gTrackAllocations.store(true, std::memory_order_seq_cst);
                    }
                } else if (b == 2) {
                    const int ltPc = (seq.tonicPc + 11) % 12;
                    int ltCount = 0;
                    for (uint8_t k = 0; k < curOut.count; ++k) {
                        if ((curOut.notes[k] % 12) == ltPc) ++ltCount;
                    }
                    if (ltCount != 1) {
                        gTrackAllocations.store(false, std::memory_order_seq_cst);
                        failMsg(seq.label, b, "V7 leading-tone count != 1");
                        gTrackAllocations.store(true, std::memory_order_seq_cst);
                    }
                    ++suite4KeyChecks;
                }
            }

            // Chain C++'s own solved voicing into the next bar!
            for (uint8_t k = 0; k < curOut.count; ++k) prevNotes[k] = curOut.notes[k];
            prevCount = curOut.count;
            prevDeg = gv.degreeIdx;
            prevChrom = gv.chromCode;
            ++totalBarsChecked;
        }
    }

    // Also exercise selectNextDegreeNumericO1 and ContourTable inside the zero-alloc guard
    NextDegreeNumericResult nextDeg{};
    for (int bar = 0; bar < 16; ++bar) {
        const double reg = sampleContour(4, bar);
        const double dis = computeEffectiveMod(0.35, 9, bar);
        selectNextDegreeNumericO1(bar % 7, bar, reg, dis, 0.5, false, false, nextDeg);
    }

    gTrackAllocations.store(false, std::memory_order_seq_cst);
    const std::size_t allocs = gAllocationCount.load(std::memory_order_relaxed);
    if (allocs != 0) {
        std::cerr << "[FAIL] Expected 0 heap allocations during solveVoicingNumericO1 benchmark, got "
                  << allocs << "\n";
        ++gFailures;
    }

    if (gFailures == 0) {
        std::cout << "[PASS] Chunk 1B: " << kNumSeqs << " sequences (" << totalBarsChecked
                  << " bars, " << totalTransitions << " transitions) bit-for-bit identical to TypeScript | "
                  << "Suites #1-#5 (incl. " << suite4KeyChecks << "/24 keys) | "
                  << totalParallels << " parallels | "
                  << totalLtViolations << " LT violations | "
                  << allocs << " heap allocations\n";
        return 0;
    }

    std::cerr << "[FAIL] Chunk 1B had " << gFailures << " failure(s).\n";
    return 1;
}
