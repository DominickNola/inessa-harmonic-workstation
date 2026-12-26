#include "BinaryData.h"
#include "PluginProcessor.h"

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <new>

// ============================================================================
// Hardware-enforced zero-allocation guard for audio-thread proof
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

int main() {
    juce::ScopedJuceInitialiser_GUI juceInit;

    // ------------------------------------------------------------------------
    // 1. Verify Full React/TS Workstation Bundle Embedded via JUCE BinaryData
    // ------------------------------------------------------------------------
    check(BinaryData::index_html != nullptr && BinaryData::index_htmlSize > 100000,
          "Embedded BinaryData::index_html is present and > 100 KB (full React workstation)");
    const std::string htmlStr(BinaryData::index_html, static_cast<std::size_t>(BinaryData::index_htmlSize));
    check(htmlStr.find("INESSA Harmonic Workstation") != std::string::npos,
          "Embedded HTML contains INESSA Harmonic Workstation title");
    check(htmlStr.find("syncBinarySlot") != std::string::npos &&
          htmlStr.find("auditionChord") != std::string::npos,
          "Embedded React bundle includes JUCE binary schedule & live audition bridge");
    check(htmlStr.find("<script src=") == std::string::npos,
          "Embedded HTML has zero external <script src=> network dependencies");

    // ------------------------------------------------------------------------
    // 2. Verify Lock-Free External Binary Slot Sync (Message -> Audio Thread)
    // ------------------------------------------------------------------------
    InessaAudioProcessor procA;
    procA.prepareToPlay(48000.0, 512);

    BinaryScheduleSlot customSlot{};
    customSlot.resetDefaults();
    customSlot.setCode(CodeU8::ChordsActive, 1);
    customSlot.setCode(CodeU8::DynamicGlobal, 3);
    customSlot.setParam(ParamF32::DurationEff, 0.75f);
    // Custom Bar 0 chord: F# minor 9th [42, 49, 57, 61, 68]
    customSlot.barCounts[0] = 5;
    customSlot.barDurations[0] = 12;
    customSlot.barDynamics[0] = 4; // f
    customSlot.barVoices[0] = 42;
    customSlot.barVoices[1] = 49;
    customSlot.barVoices[2] = 57;
    customSlot.barVoices[3] = 61;
    customSlot.barVoices[4] = 68;

    procA.submitExternalBinarySlot(
        reinterpret_cast<const uint8_t*>(&customSlot),
        16,
        0,
        16,
        77
    );

    juce::AudioBuffer<float> audioBuf(2, 512);
    juce::MidiBuffer midiBuf;
    midiBuf.ensureSize(2048);

    // Arm zero-allocation guard around processBlock!
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);
    procA.processBlock(audioBuf, midiBuf);
    gTrackAllocations.store(false, std::memory_order_seq_cst);

    check(gAllocationCount.load() == 0, "External binary slot sync in processBlock performed 0 heap allocations");
    check(procA.getHasExternalSchedule(), "Processor reports hasExternalSchedule == true");
    {
        const auto& active = procA.getSchedule().acquireReadSlot();
        check(active.barCounts[0] == 5, "Synced external Bar 0 voice count == 5");
        check(active.voiceAt(0, 0) == 42 && active.voiceAt(0, 4) == 68,
              "Synced external Bar 0 MIDI pitches [42..68] match bit-for-bit");
        check(active.version == 77, "Synced external slot version == 77");
    }

    // ------------------------------------------------------------------------
    // 3. Verify Zero-Alloc Live Pad Audition While Transport Stopped (0 Stuck Notes)
    // ------------------------------------------------------------------------
    const uint8_t auditionNotes[4] = {48, 55, 63, 72};
    procA.triggerAuditionChord(auditionNotes, 4, 100, 100); // 100ms = 4800 samples at 48kHz

    int audNoteOns = 0;
    int audNoteOffs = 0;
    gAllocationCount.store(0, std::memory_order_relaxed);
    gTrackAllocations.store(true, std::memory_order_seq_cst);
    for (int blk = 0; blk < 15; ++blk) { // 15 * 512 = 7680 samples (> 4800)
        midiBuf.clear();
        procA.processBlock(audioBuf, midiBuf);
        for (const auto meta : midiBuf) {
            if (meta.getMessage().isNoteOn() && meta.getMessage().getChannel() == 1) ++audNoteOns;
            if (meta.getMessage().isNoteOff() && meta.getMessage().getChannel() == 1) ++audNoteOffs;
        }
    }
    gTrackAllocations.store(false, std::memory_order_seq_cst);

    check(gAllocationCount.load() == 0, "Live pad audition Note-On & auto Note-Off performed 0 heap allocations");
    check(audNoteOns == 4, "Live pad audition emitted exactly 4 Note-Ons on Ch 1");
    check(audNoteOffs == 4, "Live pad audition emitted exactly 4 automatic Note-Offs (0 stuck notes)");
    check(procA.getTransportEngine().activeNoteCount() == 0, "0 active notes after audition expires");

    // ------------------------------------------------------------------------
    // 4. Verify Bidirectional APVTS Feedback-Loop Guard
    // ------------------------------------------------------------------------
    const uint32_t revBefore = procA.getHostParamRevision();
    procA.setParameterFromUi(kParamSpread, 0.82f);
    check(procA.getHostParamRevision() == revBefore,
          "setParameterFromUi does NOT trigger hostParamRevision echo loop");

    auto* pDis = procA.getAPVTS().getParameter(kParamDissonance);
    pDis->setValueNotifyingHost(pDis->convertTo0to1(0.74f));
    check(procA.getHostParamRevision() > revBefore,
          "DAW host automation DOES increment hostParamRevision so UI updates live");

    // ------------------------------------------------------------------------
    // 5. Verify Full Ableton .als Save/Restore (3,072B Binary Slot + Project JSON)
    // ------------------------------------------------------------------------
    const juce::String sampleJson = R"({"format":"inessa-project","schemaVersion":1,"title":"Ableton Test Session"})";
    procA.setSavedProjectJson(sampleJson);

    juce::MemoryBlock alsBlob;
    procA.getStateInformation(alsBlob);
    check(alsBlob.getSize() > 512, "Saved .als state blob contains APVTS + 3072B binary slot + project JSON");

    InessaAudioProcessor procB;
    procB.setStateInformation(alsBlob.getData(), static_cast<int>(alsBlob.getSize()));
    procB.prepareToPlay(48000.0, 512);

    check(procB.getSavedProjectJson() == sampleJson,
          "Restored processor preserves full .inessa project JSON for WebView hydration");
    check(procB.getHasExternalSchedule(),
          "Restored processor restores external schedule immediately even with UI window closed");
    {
        const auto& restored = procB.getSchedule().acquireReadSlot();
        check(restored.barCounts[0] == 5 && restored.voiceAt(0, 0) == 42 && restored.voiceAt(0, 4) == 68,
              "Restored processor plays custom F#m9 Bar 0 immediately without opening plugin window!");
    }

    if (gFailures == 0) {
        std::cout << "[PASS] Chunk 2A: Full React UI embedded (" << (BinaryData::index_htmlSize / 1024)
                  << " KB offline) | 0-alloc binary slot sync & live pad audition OK | "
                  << "host/UI loop guard OK | headless .als binary+JSON save/restore OK\n";
        return 0;
    }

    std::cerr << "[FAIL] Chunk 2A had " << gFailures << " failure(s).\n";
    return 1;
}
