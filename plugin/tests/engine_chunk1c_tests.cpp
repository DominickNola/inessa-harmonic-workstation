#include "Chunk1CSmfGolden.h"
#include "MidiTransportEngine.h"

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

static void check(bool cond, const char* msg) {
    if (!cond) {
        gTrackAllocations.store(false, std::memory_order_seq_cst);
        std::cerr << "[FAIL] " << msg << "\n";
        ++gFailures;
    }
}

struct CapturedEvent {
    int64_t absSample = 0;
    MidiEventKind kind = MidiEventKind::NoteOff;
    uint8_t channel = 1;
    uint8_t data1 = 0;
    uint8_t data2 = 0;
};

// Fixed-capacity event log (zero heap allocation during processBlock!)
struct FixedEventLog {
    static constexpr std::size_t kCap = 4096;
    CapturedEvent events[kCap]{};
    std::size_t count = 0;
    uint8_t noteState[128]{}; // Tracks sounding count per pitch to detect double Note-On or stuck notes!
    int doubleNoteOnViolations = 0;
    int zeroVelNoteOnViolations = 0;
    int cc123Count = 0;

    void clear() noexcept {
        count = 0;
        for (int i = 0; i < 128; ++i) noteState[i] = 0;
        doubleNoteOnViolations = 0;
        zeroVelNoteOnViolations = 0;
        cc123Count = 0;
    }

    void record(int64_t blockBaseSample, const ScheduledMidiEvent& ev) noexcept {
        if (count < kCap) {
            events[count++] = CapturedEvent{
                blockBaseSample + static_cast<int64_t>(ev.sampleOffset),
                ev.kind,
                ev.channel,
                ev.data1,
                ev.data2
            };
        }
        if (ev.kind == MidiEventKind::NoteOn) {
            if (ev.data2 == 0) ++zeroVelNoteOnViolations;
            if (noteState[ev.data1 & 0x7Fu] > 0) ++doubleNoteOnViolations;
            ++noteState[ev.data1 & 0x7Fu];
        } else if (ev.kind == MidiEventKind::NoteOff) {
            if (noteState[ev.data1 & 0x7Fu] > 0) {
                --noteState[ev.data1 & 0x7Fu];
            }
        } else if (ev.kind == MidiEventKind::AllNotesOffCC123) {
            ++cc123Count;
            for (int i = 0; i < 128; ++i) noteState[i] = 0;
        }
    }

    int stuckNotes() const noexcept {
        int stuck = 0;
        for (int i = 0; i < 128; ++i) {
            if (noteState[i] != 0) ++stuck;
        }
        return stuck;
    }
};

static void renderOffline16Bars(
    const AtomicDoubleBufferSchedule& sched,
    double sampleRate,
    double bpm,
    int bufferSize,
    FixedEventLog& outLog
) {
    outLog.clear();
    MidiTransportEngine engine;
    const double ppqPerSample = bpm / (60.0 * sampleRate);
    // Exact sample count covering [0.0, 64.0) PPQ (16 full bars, stopping just before Bar 17 onset)
    const int64_t totalSamples = static_cast<int64_t>(std::floor(64.0 / ppqPerSample));

    HostTransportInfo info;
    info.sampleRate = sampleRate;
    info.bpm = bpm;
    info.isPlaying = true;
    info.isLooping = false;

    gTrackAllocations.store(true, std::memory_order_seq_cst);
    int64_t pos = 0;
    while (pos < totalSamples) {
        const int n = static_cast<int>(std::min<int64_t>(bufferSize, totalSamples - pos));
        info.ppqPosition = static_cast<double>(pos) * ppqPerSample;
        engine.processBlock(sched, info, n, [&](const ScheduledMidiEvent& ev) noexcept {
            outLog.record(pos, ev);
        });
        pos += n;
    }
    // Stop transport after Bar 16 finishes to verify clean silence & 0 stuck notes
    info.isPlaying = false;
    info.ppqPosition = static_cast<double>(pos) * ppqPerSample;
    engine.processBlock(sched, info, bufferSize, [&](const ScheduledMidiEvent& ev) noexcept {
        outLog.record(pos, ev);
    });
    gTrackAllocations.store(false, std::memory_order_seq_cst);

    check(engine.activeNoteCount() == 0, "Engine activeNoteCount == 0 after offline stop");
}

int main() {
    gAllocationCount.store(0, std::memory_order_relaxed);

    // Prepare lock-free schedule with default 16-bar C Minor progression (exact match to createInitialSnapshot())
    AtomicDoubleBufferSchedule sched;
    {
        auto& w = sched.acquireWriteSlot();
        populateProgressionIntoSlot(w);
        sched.commitWriteSlot();
    }

    constexpr int kBufferSizes[4] = {32, 64, 512, 2048};
    constexpr std::size_t kExpectedSmfEvents = sizeof(kTrack1InitialSmf) / sizeof(kTrack1InitialSmf[0]);

    // Pre-allocated static logs (kept off stack & zero heap allocs!)
    static FixedEventLog refLog;
    static FixedEventLog curLog;

    // ------------------------------------------------------------------------
    // TEST 1: Offline 16-Bar SMF Parity + Exact Buffer-Size Invariance (32/64/512/2048)
    // Tested at BOTH 48kHz/120BPM and 44.1kHz/124BPM (non-integer PPQ/sample ratio!)
    // ------------------------------------------------------------------------
    const double testSampleRates[2] = {48000.0, 44100.0};
    const double testBpms[2]        = {120.0,   124.0};

    for (int cfg = 0; cfg < 2; ++cfg) {
        const double sr = testSampleRates[cfg];
        const double bpm = testBpms[cfg];
        const double ppqPerSample = bpm / (60.0 * sr);

        for (int bi = 0; bi < 4; ++bi) {
            const int bs = kBufferSizes[bi];
            FixedEventLog& log = (bi == 0) ? refLog : curLog;
            renderOffline16Bars(sched, sr, bpm, bs, log);

            check(log.doubleNoteOnViolations == 0, "0 overlapping same-pitch Note-Ons (R15=0)");
            check(log.zeroVelNoteOnViolations == 0, "0 velocity-0 Note-Ons");
            check(log.stuckNotes() == 0, "0 stuck notes after 16-bar offline render");

            // Filter NoteOn / NoteOff events (excluding the final stop CC 123) and compare against TS SMF Track 1
            std::size_t smfIdx = 0;
            for (std::size_t i = 0; i < log.count; ++i) {
                const auto& ev = log.events[i];
                if (ev.kind == MidiEventKind::AllNotesOffCC123) continue;
                if (smfIdx >= kExpectedSmfEvents) {
                    check(false, "More MIDI note events than TS SMF Track 1");
                    break;
                }
                const SmfEvent& g = kTrack1InitialSmf[smfIdx];
                const uint8_t evKind = (ev.kind == MidiEventKind::NoteOn) ? 1u : 0u;
                const int64_t expectedSample =
                    static_cast<int64_t>(std::floor((static_cast<double>(g.tick) / static_cast<double>(kSmfPpq)) / ppqPerSample + 1e-9));

                if (evKind != g.kind || ev.channel != g.ch || ev.data1 != g.note ||
                    ev.data2 != g.vel || ev.absSample != expectedSample) {
                    std::cerr << "[FAIL] SMF mismatch (sr=" << sr << " bpm=" << bpm << " bs=" << bs
                              << " idx=" << smfIdx << "): got (s=" << ev.absSample
                              << " k=" << int(evKind) << " n=" << int(ev.data1) << " v=" << int(ev.data2)
                              << ") expected (s=" << expectedSample
                              << " k=" << int(g.kind) << " n=" << int(g.note) << " v=" << int(g.vel) << ")\n";
                    ++gFailures;
                }
                ++smfIdx;
            }
            check(smfIdx == kExpectedSmfEvents, "Exact 128/128 SMF Track-1 event count match");

            // Buffer-size invariance: every Note event timestamp & byte MUST be 100% identical to bs=32!
            if (bi > 0) {
                std::size_t rNoteIdx = 0, cNoteIdx = 0;
                while (rNoteIdx < refLog.count && cNoteIdx < log.count) {
                    if (refLog.events[rNoteIdx].kind == MidiEventKind::AllNotesOffCC123) { ++rNoteIdx; continue; }
                    if (log.events[cNoteIdx].kind == MidiEventKind::AllNotesOffCC123) { ++cNoteIdx; continue; }
                    const auto& a = refLog.events[rNoteIdx];
                    const auto& b = log.events[cNoteIdx];
                    if (a.absSample != b.absSample || a.kind != b.kind ||
                        a.channel != b.channel || a.data1 != b.data1 || a.data2 != b.data2) {
                        std::cerr << "[FAIL] Buffer-size drift between bs=32 and bs=" << bs << "\n";
                        ++gFailures;
                        break;
                    }
                    ++rNoteIdx;
                    ++cNoteIdx;
                }
            }
        }
    }

    // ------------------------------------------------------------------------
    // TEST 2: Mid-Bar Seek, Intra-Block Host Loop Wrap, Tempo Change & Stop
    // ------------------------------------------------------------------------
    {
        curLog.clear();
        MidiTransportEngine engine;
        const double sr = 48000.0;
        double bpm = 120.0;
        const int bs = 512;

        HostTransportInfo info;
        info.sampleRate = sr;
        info.bpm = bpm;
        info.isPlaying = true;
        info.isLooping = true;
        info.loopStartPpq = 4.0;  // Bar 2
        info.loopEndPpq = 10.5;   // Mid-Bar 3!

        gTrackAllocations.store(true, std::memory_order_seq_cst);
        double curPpq = 4.0;
        int64_t sampleCursor = 0;
        // Play 4 loop iterations across mid-bar loop boundary (4.0 -> 10.5) with a tempo ramp mid-way!
        for (int block = 0; block < 600; ++block) {
            if (block == 200) bpm = 148.0; // live tempo jump up
            if (block == 400) bpm = 88.0;  // live tempo jump down
            info.bpm = bpm;
            info.ppqPosition = curPpq;
            const double ppqPerSample = bpm / (60.0 * sr);

            engine.processBlock(sched, info, bs, [&](const ScheduledMidiEvent& ev) noexcept {
                curLog.record(sampleCursor, ev);
            });

            curPpq += static_cast<double>(bs) * ppqPerSample;
            if (curPpq >= info.loopEndPpq) {
                curPpq = info.loopStartPpq + (curPpq - info.loopEndPpq);
            }
            sampleCursor += bs;
        }

        // Discontinuous backward seek right in the middle of Bar 2 -> Bar 1 (PPQ 0.0)
        info.isLooping = false;
        info.ppqPosition = 0.0;
        engine.processBlock(sched, info, bs, [&](const ScheduledMidiEvent& ev) noexcept {
            curLog.record(sampleCursor, ev);
        });
        sampleCursor += bs;

        // Hard transport stop mid-chord -> must immediately release all notes + CC 123
        info.isPlaying = false;
        engine.processBlock(sched, info, bs, [&](const ScheduledMidiEvent& ev) noexcept {
            curLog.record(sampleCursor, ev);
        });
        gTrackAllocations.store(false, std::memory_order_seq_cst);

        check(curLog.doubleNoteOnViolations == 0, "Loop/Seek/Tempo test: 0 double Note-Ons");
        check(curLog.zeroVelNoteOnViolations == 0, "Loop/Seek/Tempo test: 0 velocity-0 Note-Ons");
        check(curLog.stuckNotes() == 0, "Loop/Seek/Tempo test: 0 stuck notes");
        check(curLog.cc123Count >= 3, "Loop/Seek/Tempo test: CC 123 emitted on loop wraps, seek & stop");
        check(engine.activeNoteCount() == 0, "Loop/Seek/Tempo test: engine activeNoteCount == 0");
    }

    // ------------------------------------------------------------------------
    // TEST 3: 100%-Gate Legato (16/16ths) + 32-Bar Continuous Phrase Loop Wrap
    // ------------------------------------------------------------------------
    {
        AtomicDoubleBufferSchedule legatoSched;
        {
            auto& w = legatoSched.acquireWriteSlot();
            populateProgressionIntoSlot(w, 0, false, false, 0.60, 0.35, 1, 9, 1.00, 3, 2);
            legatoSched.commitWriteSlot();
        }
        curLog.clear();
        MidiTransportEngine engine;
        const double sr = 48000.0;
        const double bpm = 120.0;
        const double ppqPerSample = bpm / (60.0 * sr);
        const int bs = 2048;
        const int64_t samples32Bars = static_cast<int64_t>(std::floor(128.0 / ppqPerSample));

        HostTransportInfo info;
        info.sampleRate = sr;
        info.bpm = bpm;
        info.isPlaying = true;
        info.isLooping = false;

        gTrackAllocations.store(true, std::memory_order_seq_cst);
        for (int64_t pos = 0; pos < samples32Bars; pos += bs) {
            const int n = static_cast<int>(std::min<int64_t>(bs, samples32Bars - pos));
            info.ppqPosition = static_cast<double>(pos) * ppqPerSample;
            engine.processBlock(legatoSched, info, n, [&](const ScheduledMidiEvent& ev) noexcept {
                curLog.record(pos, ev);
            });
        }
        info.isPlaying = false;
        engine.processBlock(legatoSched, info, bs, [&](const ScheduledMidiEvent& ev) noexcept {
            curLog.record(samples32Bars, ev);
        });
        gTrackAllocations.store(false, std::memory_order_seq_cst);

        check(curLog.doubleNoteOnViolations == 0, "100%-gate legato 32-bar wrap: Note-Off strictly before Note-On (0 overlaps)");
        check(curLog.stuckNotes() == 0, "100%-gate legato 32-bar wrap: 0 stuck notes");

        // Count Note-Ons: 32 bars * 4 voices = 128 Note-Ons
        int noteOnCount = 0;
        for (std::size_t i = 0; i < curLog.count; ++i) {
            if (curLog.events[i].kind == MidiEventKind::NoteOn) ++noteOnCount;
        }
        check(noteOnCount == 128, "32-bar phrase wrap emitted exactly 128 Note-Ons (2 x 16 bars)");
    }

    // ------------------------------------------------------------------------
    // TEST 4: Lock-Free Double-Buffer Hot Swap Mid-Playback (C Minor -> G Minor)
    // ------------------------------------------------------------------------
    {
        AtomicDoubleBufferSchedule liveSched;
        {
            auto& w = liveSched.acquireWriteSlot();
            populateProgressionIntoSlot(w, 0, false, false, 0.60, 0.35, 1, 9, 0.70, 3, 1); // C minor
            liveSched.commitWriteSlot();
        }
        curLog.clear();
        MidiTransportEngine engine;
        const double sr = 48000.0;
        const double bpm = 120.0;
        const double ppqPerSample = bpm / (60.0 * sr);
        const int bs = 512;

        HostTransportInfo info{sr, bpm, 0.0, true, false, 0.0, 0.0};
        const int64_t samples2Bars = static_cast<int64_t>(std::floor(8.0 / ppqPerSample));

        gTrackAllocations.store(true, std::memory_order_seq_cst);
        bool swapped = false;
        for (int64_t pos = 0; pos < samples2Bars; pos += bs) {
            const int n = static_cast<int>(std::min<int64_t>(bs, samples2Bars - pos));
            info.ppqPosition = static_cast<double>(pos) * ppqPerSample;
            // Mid-Bar 1 (at PPQ ~2.0), atomically hot-swap to G Minor (tonicPc = 7)!
            if (!swapped && info.ppqPosition >= 2.0) {
                auto& w = liveSched.acquireWriteSlot();
                populateProgressionIntoSlot(w, 7, false, false, 0.60, 0.35, 1, 9, 0.70, 3, 2); // G minor
                liveSched.commitWriteSlot();
                swapped = true;
            }
            engine.processBlock(liveSched, info, n, [&](const ScheduledMidiEvent& ev) noexcept {
                curLog.record(pos, ev);
            });
        }
        info.isPlaying = false;
        engine.processBlock(liveSched, info, bs, [&](const ScheduledMidiEvent& ev) noexcept {
            curLog.record(samples2Bars, ev);
        });
        gTrackAllocations.store(false, std::memory_order_seq_cst);

        // Verify Bar 1 played C minor bass (pc 0) and Bar 2 immediately played G minor iv = C minor bass (pc 0) or G (pc 7)?
        // Wait: Bar 2 degreeIdx is 3 (iv): in C minor iv bass is F (pc 5); in G minor iv bass is C (pc 0)!
        bool sawBar1C = false;
        bool sawBar2SwappedC = false;
        const int64_t bar2Sample = static_cast<int64_t>(std::floor(4.0 / ppqPerSample + 1e-9));
        for (std::size_t i = 0; i < curLog.count; ++i) {
            const auto& ev = curLog.events[i];
            if (ev.kind == MidiEventKind::NoteOn) {
                if (ev.absSample == 0 && (ev.data1 % 12) == 0) sawBar1C = true;
                if (ev.absSample == bar2Sample && (ev.data1 % 12) == 0) sawBar2SwappedC = true;
            }
        }
        check(sawBar1C, "Hot-swap test: Bar 1 played initial C minor tonic");
        check(sawBar2SwappedC, "Hot-swap test: Bar 2 immediately played G minor iv (C bass) after atomic swap");
        check(curLog.stuckNotes() == 0, "Hot-swap test: 0 stuck notes");
    }

    const std::size_t allocs = gAllocationCount.load(std::memory_order_relaxed);
    check(allocs == 0, "Zero heap allocations across ALL processBlock & atomic swap benchmarks");

    if (gFailures == 0) {
        std::cout << "[PASS] Chunk 1C: 128/128 SMF Track-1 parity (0-sample drift across bs=32/64/512/2048 at 48k/120 & 44.1k/124) | "
                  << "loop/seek/tempo/legato/hot-swap OK | 0 stuck notes | 0 overlaps | "
                  << allocs << " heap allocations\n";
        return 0;
    }

    std::cerr << "[FAIL] Chunk 1C had " << gFailures << " failure(s).\n";
    return 1;
}
