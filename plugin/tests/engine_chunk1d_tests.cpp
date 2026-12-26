#include "PluginProcessor.h"

#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <new>

// ============================================================================
// Hardware-enforced zero-allocation guard for audio-thread re-voicing proof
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

static int gFailures = 0;

static void check(bool cond, const char* msg) {
    if (!cond) {
        gTrackAllocations.store(false, std::memory_order_seq_cst);
        std::cerr << "[FAIL] " << msg << "\n";
        ++gFailures;
    }
}

static double avgSopranoRange(const BinaryScheduleSlot& slot, int startBar, int endBarExclusive) {
    double sum = 0.0;
    int count = 0;
    for (int b = startBar; b < endBarExclusive; ++b) {
        const uint8_t vc = slot.barCounts[b];
        if (vc >= 4) {
            sum += static_cast<double>(slot.voiceAt(static_cast<std::size_t>(b), 3));
            ++count;
        }
    }
    return count > 0 ? (sum / static_cast<double>(count)) : 0.0;
}

static double avgOuterSpan(const BinaryScheduleSlot& slot) {
    double sum = 0.0;
    int count = 0;
    for (int b = 0; b < 16; ++b) {
        const uint8_t vc = slot.barCounts[b];
        if (vc >= 4) {
            sum += static_cast<double>(slot.voiceAt(static_cast<std::size_t>(b), 3) -
                                       slot.voiceAt(static_cast<std::size_t>(b), 0));
            ++count;
        }
    }
    return count > 0 ? (sum / static_cast<double>(count)) : 0.0;
}

int main() {
    juce::ScopedJuceInitialiser_GUI juceInit;

    InessaAudioProcessor procA;
    procA.prepareToPlay(48000.0, 512);

    // ------------------------------------------------------------------------
    // 1. Verify APVTS Parameter Registration, Defaults, and Automatable Flags
    // ------------------------------------------------------------------------
    auto* pSpread = procA.getAPVTS().getParameter(kParamSpread);
    auto* pDis    = procA.getAPVTS().getParameter(kParamDissonance);
    auto* pGlyph  = procA.getAPVTS().getParameter(kParamChordsGlyph);

    check(pSpread != nullptr && pSpread->isAutomatable(), "SPREAD parameter registered & automatable");
    check(pDis != nullptr && pDis->isAutomatable(), "DISSONANCE parameter registered & automatable");
    check(pGlyph != nullptr && pGlyph->isAutomatable(), "CHORDS_GLYPH parameter registered & automatable");

    check(std::fabs(procA.getAPVTS().getRawParameterValue(kParamSpread)->load() - 0.60f) < 1e-4f,
          "SPREAD default == 0.60");
    check(std::fabs(procA.getAPVTS().getRawParameterValue(kParamDissonance)->load() - 0.35f) < 1e-4f,
          "DISSONANCE default == 0.35");
    check(std::fabs(procA.getAPVTS().getRawParameterValue(kParamChordsGlyph)->load() - 1.0f) < 1e-4f,
          "CHORDS_GLYPH default == 1");

    // Pre-allocate audio & MIDI buffers BEFORE arming zero-allocation guard
    juce::AudioBuffer<float> audioBuf(2, 512);
    juce::MidiBuffer midiBuf;
    midiBuf.ensureSize(2048);

    // ------------------------------------------------------------------------
    // 2. Verify Lock-Free Parameter Automation Triggers Zero-Alloc Re-Voicing
    // ------------------------------------------------------------------------
    const uint32_t verInit = procA.getScheduleVersion();

    // 2a. SPREAD tight (0.10) vs wide (0.95)
    pSpread->setValueNotifyingHost(pSpread->convertTo0to1(0.10f));
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);
    procA.processBlock(audioBuf, midiBuf);
    gTrackAllocations.store(false, std::memory_order_seq_cst);
    check(gAllocationCount.load() == 0, "SPREAD=0.10 re-voice + processBlock performed 0 heap allocations");
    const double spanTight = avgOuterSpan(procA.getSchedule().acquireReadSlot());

    pSpread->setValueNotifyingHost(pSpread->convertTo0to1(0.95f));
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);
    procA.processBlock(audioBuf, midiBuf);
    gTrackAllocations.store(false, std::memory_order_seq_cst);
    check(gAllocationCount.load() == 0, "SPREAD=0.95 re-voice + processBlock performed 0 heap allocations");
    const double spanWide = avgOuterSpan(procA.getSchedule().acquireReadSlot());
    check(spanWide > spanTight + 2.0, "Wide SPREAD (0.95) produces strictly wider voicing span than tight SPREAD (0.10)");
    check(procA.getScheduleVersion() > verInit, "Schedule version incremented on parameter changes");

    // 2b. DISSONANCE low (0.20) vs high (0.85 -> 5-voice 9th extensions)
    pDis->setValueNotifyingHost(pDis->convertTo0to1(0.85f));
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);
    procA.processBlock(audioBuf, midiBuf);
    gTrackAllocations.store(false, std::memory_order_seq_cst);
    check(gAllocationCount.load() == 0, "DISSONANCE=0.85 re-voice + processBlock performed 0 heap allocations");
    {
        const auto& slot = procA.getSchedule().acquireReadSlot();
        int extendedBars = 0;
        for (int b = 0; b < 16; ++b) {
            if (slot.barCounts[b] >= 5) ++extendedBars;
        }
        check(extendedBars >= 4, "High DISSONANCE (0.85) adds 5-voice extensions across non-tonic bars");
    }

    // 2c. CHORDS_GLYPH contour shaping: ARCH (4) vs BOWL (5)
    pSpread->setValueNotifyingHost(pSpread->convertTo0to1(0.60f));
    pDis->setValueNotifyingHost(pDis->convertTo0to1(0.35f));
    pGlyph->setValueNotifyingHost(pGlyph->convertTo0to1(4.0f)); // ARCH
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);
    procA.processBlock(audioBuf, midiBuf);
    gTrackAllocations.store(false, std::memory_order_seq_cst);
    check(gAllocationCount.load() == 0, "CHORDS_GLYPH=4 re-voice + processBlock performed 0 heap allocations");
    const double archMid = avgSopranoRange(procA.getSchedule().acquireReadSlot(), 5, 11);

    pGlyph->setValueNotifyingHost(pGlyph->convertTo0to1(5.0f)); // BOWL
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);
    procA.processBlock(audioBuf, midiBuf);
    gTrackAllocations.store(false, std::memory_order_seq_cst);
    check(gAllocationCount.load() == 0, "CHORDS_GLYPH=5 re-voice + processBlock performed 0 heap allocations");
    const double bowlMid = avgSopranoRange(procA.getSchedule().acquireReadSlot(), 5, 11);
    check(archMid > bowlMid + 1.5, "CHORDS_GLYPH ARCH (4) peaks strictly higher in mid-phrase than BOWL (5)");

    // ------------------------------------------------------------------------
    // 3. Configure Rich Non-Default State + AUTO Take Counter, Then Save/Restore!
    // ------------------------------------------------------------------------
    pSpread->setValueNotifyingHost(pSpread->convertTo0to1(0.78f));
    pDis->setValueNotifyingHost(pDis->convertTo0to1(0.62f));
    pGlyph->setValueNotifyingHost(pGlyph->convertTo0to1(12.0f)); // TRI
    procA.setKey(7, true, false); // G Major
    procA.triggerAutoTake();      // enables AUTO archetype, take = 0
    procA.triggerAutoTake();      // advances AUTO take = 1 (ARCHETYPE_MAJOR_1)
    procA.processBlock(audioBuf, midiBuf);

    check(procA.getUseAutoArchetype(), "procA useAutoArchetype == true");
    check(procA.getAutoTakeCounter() == 1, "procA autoTakeCounter == 1");

    // Snapshot procA's solved 16-bar schedule for bit-for-bit comparison after reload
    const BinaryScheduleSlot expectedSlot = procA.getSchedule().acquireReadSlot();

    juce::MemoryBlock savedState;
    procA.getStateInformation(savedState);
    check(savedState.getSize() > 32, "getStateInformation produced non-empty binary XML state");

    // Restore into a brand-new InessaAudioProcessor instance (simulates closing & reopening Ableton Live set)
    InessaAudioProcessor procB;
    // Defensive check: corrupt / empty state must not crash or corrupt defaults
    const uint8_t junk[8] = {0xDE, 0xAD, 0xBE, 0xEF, 0x01, 0x02, 0x03, 0x04};
    procB.setStateInformation(nullptr, 0);
    procB.setStateInformation(junk, sizeof(junk));

    procB.setStateInformation(savedState.getData(), static_cast<int>(savedState.getSize()));
    procB.prepareToPlay(48000.0, 512);

    check(std::fabs(procB.getAPVTS().getRawParameterValue(kParamSpread)->load() - 0.78f) < 1e-4f,
          "Restored SPREAD == 0.78");
    check(std::fabs(procB.getAPVTS().getRawParameterValue(kParamDissonance)->load() - 0.62f) < 1e-4f,
          "Restored DISSONANCE == 0.62");
    check(std::fabs(procB.getAPVTS().getRawParameterValue(kParamChordsGlyph)->load() - 12.0f) < 1e-4f,
          "Restored CHORDS_GLYPH == 12");
    check(procB.getTonicPc() == 7 && procB.getIsMajor() && !procB.getIsNaturalMinor(),
          "Restored Key == G Major");
    check(procB.getUseAutoArchetype() && procB.getAutoTakeCounter() == 1,
          "Restored AUTO take counter == 1");

    const BinaryScheduleSlot& restoredSlot = procB.getSchedule().acquireReadSlot();
    bool voicingBitExact = true;
    for (int b = 0; b < 16; ++b) {
        if (restoredSlot.barCounts[b] != expectedSlot.barCounts[b] ||
            restoredSlot.barDurations[b] != expectedSlot.barDurations[b] ||
            restoredSlot.barDynamics[b] != expectedSlot.barDynamics[b]) {
            voicingBitExact = false;
            break;
        }
        for (uint8_t v = 0; v < expectedSlot.barCounts[b]; ++v) {
            if (restoredSlot.voiceAt(static_cast<std::size_t>(b), v) !=
                expectedSlot.voiceAt(static_cast<std::size_t>(b), v)) {
                voicingBitExact = false;
                break;
            }
        }
    }
    check(voicingBitExact, "Restored 16-bar schedule voicings match saved processor bit-for-bit");

    // Verify AUTO take continuity after restore (1 -> 2 produces a distinct archetype progression!)
    procB.triggerAutoTake();
    procB.processBlock(audioBuf, midiBuf);
    check(procB.getAutoTakeCounter() == 2, "Restored processor advances AUTO take counter 1 -> 2");
    const BinaryScheduleSlot& nextTakeSlot = procB.getSchedule().acquireReadSlot();
    int diffBars = 0;
    for (int b = 0; b < 16; ++b) {
        if (nextTakeSlot.voiceAt(static_cast<std::size_t>(b), 0) !=
            restoredSlot.voiceAt(static_cast<std::size_t>(b), 0)) {
            ++diffBars;
        }
    }
    check(diffBars >= 4, "AUTO take 2 generates distinct progression from take 1");

    if (gFailures == 0) {
        std::cout << "[PASS] Chunk 1D: 3 APVTS params (SPREAD/DISSONANCE/CHORDS_GLYPH) automatable | "
                  << "lock-free 0-alloc re-voicing (span " << spanTight << "->" << spanWide
                  << ", ARCH " << archMid << " vs BOWL " << bowlMid << ") | "
                  << "bit-for-bit DAW state + AUTO take counter save/restore OK\n";
        return 0;
    }

    std::cerr << "[FAIL] Chunk 1D had " << gFailures << " failure(s).\n";
    return 1;
}
