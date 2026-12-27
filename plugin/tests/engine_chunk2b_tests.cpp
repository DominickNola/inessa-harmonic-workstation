#include "ArpEngine.h"
#include "MelodyEngine.h"
#include "MidiTransportEngine.h"
#include "NoteEventGrid.h"
#include "SatbRhythms.h"
#include "ScheduleBuffer.h"
#include "chunk2b_golden_vectors.h"

#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <memory>
#include <new>
#include <vector>

namespace {

std::atomic<bool> gTrackAllocs{false};
std::atomic<int> gAllocCount{0};

} // namespace

void* operator new(std::size_t size) {
    if (gTrackAllocs.load(std::memory_order_relaxed)) {
        gAllocCount.fetch_add(1, std::memory_order_relaxed);
    }
    if (void* p = std::malloc(size == 0 ? 1 : size)) return p;
    throw std::bad_alloc();
}

void operator delete(void* p) noexcept {
    std::free(p);
}

void operator delete(void* p, std::size_t) noexcept {
    std::free(p);
}

namespace {

using namespace inessa;

constexpr uint64_t kFnvOffset = 14695981039346656037ULL;
constexpr uint64_t kFnvPrime  = 1099511628211ULL;

inline uint64_t fnvMixU32(uint64_t h, uint32_t v) noexcept {
    for (int b = 0; b < 4; ++b) {
        h ^= static_cast<uint64_t>((v >> (b * 8)) & 0xFFu);
        h *= kFnvPrime;
    }
    return h;
}

inline uint16_t buildScaleMask(int tonicPc, bool isMajor, bool isNaturalMinor) noexcept {
    const uint16_t base = isMajor ? 0b101010110101u : (isNaturalMinor ? 0b010110101101u : 0b100110101101u);
    const unsigned t = static_cast<unsigned>(((tonicPc % 12) + 12) % 12);
    return static_cast<uint16_t>(((base << t) | (base >> (12u - t))) & 0xFFFu);
}

inline uint8_t packKeyInfo(int tonicPc, bool isMajor, bool isNaturalMinor) noexcept {
    return static_cast<uint8_t>((tonicPc & 0x0F) | (isMajor ? 0x10 : 0) | (isNaturalMinor ? 0x20 : 0));
}

struct RecordedEvent {
    int64_t absSample = 0;
    MidiEventKind kind = MidiEventKind::NoteOff;
    uint8_t channel = 1;
    uint8_t data1 = 0;
    uint8_t data2 = 0;
};

bool check(bool cond, const char* msg) {
    if (!cond) {
        std::cerr << "[FAIL] " << msg << "\n";
        return false;
    }
    return true;
}

std::vector<RecordedEvent> renderBars(
    const AtomicDoubleBufferSchedule& sched,
    const FlatNoteGridPair* grids,
    int bars,
    int blockSize,
    double sampleRate,
    double bpm,
    MidiTransportEngine* outEng = nullptr
) {
    MidiTransportEngine localEng;
    MidiTransportEngine& eng = outEng ? *outEng : localEng;
    eng.reset();

    const double totalPpq = static_cast<double>(bars) * 4.0;
    const double ppqPerSample = bpm / (60.0 * sampleRate);
    const int64_t totalSamples = static_cast<int64_t>(std::floor(totalPpq / ppqPerSample));

    std::vector<RecordedEvent> events;
    events.reserve(4096);

    for (int64_t pos = 0; pos < totalSamples; pos += blockSize) {
        const int curBlock = static_cast<int>(std::min<int64_t>(blockSize, totalSamples - pos));
        HostTransportInfo info;
        info.sampleRate = sampleRate;
        info.bpm = bpm;
        info.ppqPosition = static_cast<double>(pos) * ppqPerSample;
        info.isPlaying = true;

        eng.processBlock(
            sched,
            info,
            curBlock,
            [&events, pos](const ScheduledMidiEvent& ev) noexcept {
                events.push_back(RecordedEvent{pos + ev.sampleOffset, ev.kind, ev.channel, ev.data1, ev.data2});
            },
            grids
        );
    }

    // Stop cleanly
    HostTransportInfo stopInfo;
    stopInfo.sampleRate = sampleRate;
    stopInfo.bpm = bpm;
    stopInfo.ppqPosition = totalPpq;
    stopInfo.isPlaying = false;
    eng.processBlock(
        sched,
        stopInfo,
        blockSize,
        [&events, totalSamples](const ScheduledMidiEvent& ev) noexcept {
            events.push_back(RecordedEvent{totalSamples + ev.sampleOffset, ev.kind, ev.channel, ev.data1, ev.data2});
        },
        grids
    );
    return events;
}

bool verifyZeroOverlapsAndStuckNotes(const std::vector<RecordedEvent>& events, const char* label) {
    bool active[17][128]{};
    int overlaps = 0;
    int zeroVel = 0;
    for (const auto& ev : events) {
        if (ev.kind == MidiEventKind::NoteOn) {
            if (ev.data2 == 0) ++zeroVel;
            if (ev.channel <= 16 && ev.data1 < 128) {
                if (active[ev.channel][ev.data1]) ++overlaps;
                active[ev.channel][ev.data1] = true;
            }
        } else if (ev.kind == MidiEventKind::NoteOff) {
            if (ev.channel <= 16 && ev.data1 < 128) {
                active[ev.channel][ev.data1] = false;
            }
        }
    }
    int stuck = 0;
    for (int ch = 1; ch <= 16; ++ch) {
        for (int n = 0; n < 128; ++n) {
            if (active[ch][n]) ++stuck;
        }
    }
    if (overlaps != 0 || stuck != 0 || zeroVel != 0) {
        std::cerr << "[FAIL] " << label << ": overlaps=" << overlaps << " stuck=" << stuck << " zeroVel=" << zeroVel << "\n";
        return false;
    }
    return true;
}

void buildFullWorkstationSlot(BinaryScheduleSlot& slot) {
    populateProgressionIntoSlot(slot, 0, false, false, 0.60, 0.35, 1, 9, 0.70, 3, 10, false, 0);
    const uint16_t mask = buildScaleMask(0, false, false);
    slot.setCode(CodeU8::ScaleMaskLo, static_cast<uint8_t>(mask & 0xFFu));
    slot.setCode(CodeU8::ScaleMaskHi, static_cast<uint8_t>((mask >> 8u) & 0x0Fu));
    slot.setCode(CodeU8::KeyInfo, packKeyInfo(0, false, false));

    // SATB Polyrhythms + DoubleBass 8VB
    slot.setCode(CodeU8::ChordsActive, 1);
    slot.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Habanera));
    slot.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Alberti));
    slot.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Offbeat));
    slot.setCode(CodeU8::SopranoHold, 1);
    slot.setCode(CodeU8::SopranoActive, 1);
    slot.setCode(CodeU8::DoubleBass, static_cast<uint8_t>(DoubleBassCode::Oct8vb));

    // Arp: Bach 1/16 with gate & swing
    slot.setCode(CodeU8::ArpActive, 1);
    slot.setCode(CodeU8::ArpComposer, 1); // BACH
    slot.setCode(CodeU8::ArpGlyph, 1);
    slot.setCode(CodeU8::ArpRate, 1); // 1/16
    slot.setParam(ParamF32::ArpGate, 0.80f);
    slot.setParam(ParamF32::ArpSwing, 0.25f);

    // Melody: Chopin ARCH 8B
    slot.setCode(CodeU8::MelodyActive, 1);
    slot.setCode(CodeU8::MelodyComposer, 4); // CHOPIN
    slot.setCode(CodeU8::MelodyMotion, static_cast<uint8_t>((1u << 4u) | 0u)); // 8B arc, ARCH motion
}

} // namespace

int main() {
    bool ok = true;

    // 0. L1-cache schedule footprint invariant
    ok &= check(sizeof(AtomicDoubleBufferSchedule) == 6148, "AtomicDoubleBufferSchedule == 6148 bytes");

    // 1. Exhaustive SATB Parity (43,200 cases vs TS)
    {
        const uint8_t v0[4] = {48, 55, 60, 63};
        const uint8_t v1[5] = {43, 50, 55, 59, 62};
        const uint8_t v2[6] = {36, 48, 55, 60, 63, 67};
        const uint8_t* voicings[3] = {v0, v1, v2};
        const int vLens[3] = {4, 5, 6};
        const uint8_t nextBasses[3] = {41, 48, 43};

        SatbScratchBlock scratch{};
        uint64_t h = kFnvOffset;
        int cases = 0;

        for (int vi = 0; vi < 3; ++vi) {
            for (int bass = 0; bass <= 5; ++bass) {
                for (int tenor = 0; tenor <= 4; ++tenor) {
                    for (int alto = 0; alto <= 4; ++alto) {
                        for (int sop = 0; sop <= 1; ++sop) {
                            for (int db = 0; db <= 2; ++db) {
                                for (int sub = 0; sub < 16; ++sub) {
                                    evaluateSatbSubdivZeroAlloc(
                                        sub, voicings[vi], vLens[vi], nextBasses[vi],
                                        static_cast<uint8_t>(bass),
                                        static_cast<uint8_t>(tenor),
                                        static_cast<uint8_t>(alto),
                                        sop == 1,
                                        static_cast<uint8_t>(db),
                                        0.70,
                                        scratch
                                    );
                                    h = fnvMixU32(h, static_cast<uint32_t>(scratch.count));
                                    for (int e = 0; e < scratch.count; ++e) {
                                        const auto& s = scratch.slots[e];
                                        h = fnvMixU32(h, static_cast<uint32_t>(s.midiChannel - 1u));
                                        h = fnvMixU32(h, s.noteCount);
                                        for (uint8_t k = 0; k < s.noteCount; ++k) {
                                            h = fnvMixU32(h, s.notes[k]);
                                        }
                                        h = fnvMixU32(h, static_cast<uint32_t>(std::floor(s.durSixteenths * 100.0 + 0.5)));
                                        h = fnvMixU32(h, s.velocity);
                                        h = fnvMixU32(h, s.triggerArco);
                                    }
                                    ++cases;
                                }
                            }
                        }
                    }
                }
            }
        }
        const bool match = (cases == golden2b::kSatbCaseCount && h == golden2b::kSatbGoldenHash);
        ok &= check(match, "SATB 43,200/43,200 exhaustive TS parity");
        std::cout << "[PASS/CHECK] SATB parity: cases=" << cases << " hash=0x" << std::hex << h
                  << " expected=0x" << golden2b::kSatbGoldenHash << std::dec << "\n";
    }

    // 2. Exhaustive Arp Parity (6,144 cases vs TS)
    {
        const uint8_t arpVoicing[4] = {48, 55, 60, 63};
        const int glyphs[4] = {1, 7, 13, 16};
        const double spreads[3] = {0.2, 0.6, 0.9};
        const double diss[2] = {0.35, 0.90};
        ArpStepOut out{};
        uint64_t h = kFnvOffset;
        int cases = 0;

        for (int comp = 0; comp < 16; ++comp) {
            for (int glyph : glyphs) {
                for (double sp : spreads) {
                    for (double dis : diss) {
                        for (int step = 0; step < 16; ++step) {
                            evaluateArpStepZeroAlloc(arpVoicing, 4, static_cast<uint8_t>(comp), glyph, step, sp, dis, out);
                            h = fnvMixU32(h, static_cast<uint32_t>(out.midi + 1000));
                            h = fnvMixU32(h, static_cast<uint32_t>(out.voiceIdx + 100));
                            h = fnvMixU32(h, out.velocity);
                            h = fnvMixU32(h, static_cast<uint32_t>(std::floor(out.gateMul * 100.0 + 0.5)));
                            ++cases;
                        }
                    }
                }
            }
        }
        const bool match = (cases == golden2b::kArpCaseCount && h == golden2b::kArpGoldenHash);
        ok &= check(match, "Arp 6,144/6,144 exhaustive TS parity");
        std::cout << "[PASS/CHECK] Arp parity: cases=" << cases << " hash=0x" << std::hex << h
                  << " expected=0x" << golden2b::kArpGoldenHash << std::dec << "\n";
    }

    // 3. Exhaustive Melody Parity (81,920 cases vs TS)
    {
        const uint8_t melBars[8][4] = {
            {48, 55, 60, 63}, {41, 53, 56, 60}, {50, 56, 60, 62}, {43, 53, 59, 62},
            {44, 56, 60, 63}, {41, 53, 56, 60}, {43, 55, 59, 65}, {48, 55, 60, 63}
        };
        const int arcs[4] = {1, 4, 8, 16};
        struct KeySpec { int tonic; bool major; bool natMin; };
        const KeySpec keys[2] = {{0, false, false}, {7, true, false}};
        MelodyStepOut out{};
        uint64_t h = kFnvOffset;
        int cases = 0;

        for (const auto& k : keys) {
            const uint16_t scaleMask = buildScaleMask(k.tonic, k.major, k.natMin);
            const int keyInfo = packKeyInfo(k.tonic, k.major, k.natMin);
            for (int comp = 0; comp < 16; ++comp) {
                for (int motion = 0; motion < 5; ++motion) {
                    for (int arc : arcs) {
                        for (int b = 0; b < 8; ++b) {
                            const uint8_t* prev = melBars[(b + 7) % 8];
                            const uint8_t* cur  = melBars[b];
                            const uint8_t* next = melBars[(b + 1) % 8];
                            for (int sub = 0; sub < 16; ++sub) {
                                evaluateMelodySubdivZeroAlloc(
                                    b, sub, cur, 4, prev, 4, next, 4,
                                    static_cast<uint8_t>(comp), static_cast<uint8_t>(motion),
                                    arc, 1, scaleMask, 0.70, 0.35, 3, out, keyInfo
                                );
                                h = fnvMixU32(h, static_cast<uint32_t>(out.midi + 1000));
                                h = fnvMixU32(h, static_cast<uint32_t>(std::floor(out.durSixteenths * 100.0 + 0.5)));
                                h = fnvMixU32(h, out.velocity);
                                h = fnvMixU32(h, static_cast<uint32_t>(out.roleCode));
                                ++cases;
                            }
                        }
                    }
                }
            }
        }
        const bool match = (cases == golden2b::kMelodyCaseCount && h == golden2b::kMelodyGoldenHash);
        ok &= check(match, "Melody 81,920/81,920 exhaustive TS parity");
        std::cout << "[PASS/CHECK] Melody parity: cases=" << cases << " hash=0x" << std::hex << h
                  << " expected=0x" << golden2b::kMelodyGoldenHash << std::dec << "\n";
    }

    // 4. Full Multi-Channel (Ch 2..7) Render + 0-Sample Drift Across Buffer Sizes 32/64/512/2048
    {
        AtomicDoubleBufferSchedule sched;
        buildFullWorkstationSlot(sched.acquireWriteSlot());
        sched.commitWriteSlot();

        MidiTransportEngine engRef;
        const auto refEvents = renderBars(sched, nullptr, 16, 64, 48000.0, 124.0, &engRef);
        ok &= verifyZeroOverlapsAndStuckNotes(refEvents, "MultiChannel-64");

        int chCounts[8]{};
        std::vector<RecordedEvent> refNoteOns;
        for (const auto& ev : refEvents) {
            if (ev.kind == MidiEventKind::NoteOn && ev.channel < 8) {
                ++chCounts[ev.channel];
                refNoteOns.push_back(ev);
            }
        }
        ok &= check(chCounts[2] > 32, "Bass Ch 2 active (Habanera)");
        ok &= check(chCounts[3] > 32, "Tenor Ch 3 active (Alberti)");
        ok &= check(chCounts[4] > 32, "Alto Ch 4 active (Offbeat)");
        ok &= check(chCounts[5] == 16, "Soprano Ch 5 active (Hold x16 bars)");
        ok &= check(chCounts[6] > 100, "Arp Ch 6 active (Bach 1/16)");
        ok &= check(chCounts[7] > 20, "Melody Ch 7 active (Chopin 8B)");
        ok &= check(engRef.getArpTelemetrySeq() > 100, "Arp telemetry sequence advances");
        ok &= check(engRef.getMelTelemetrySeq() > 20, "Melody telemetry sequence advances");

        const int sizes[3] = {32, 512, 2048};
        for (int bs : sizes) {
            const auto evs = renderBars(sched, nullptr, 16, bs, 48000.0, 124.0);
            ok &= verifyZeroOverlapsAndStuckNotes(evs, "MultiChannel-BufSize");
            std::vector<RecordedEvent> noteOns;
            for (const auto& ev : evs) {
                if (ev.kind == MidiEventKind::NoteOn) noteOns.push_back(ev);
            }
            bool exact = (noteOns.size() == refNoteOns.size());
            if (exact) {
                for (std::size_t i = 0; i < noteOns.size(); ++i) {
                    if (noteOns[i].absSample != refNoteOns[i].absSample ||
                        noteOns[i].channel != refNoteOns[i].channel ||
                        noteOns[i].data1 != refNoteOns[i].data1 ||
                        noteOns[i].data2 != refNoteOns[i].data2) {
                        exact = false;
                        std::cerr << "[FAIL] Drift at bs=" << bs << " idx=" << i
                                  << " ref=(" << refNoteOns[i].absSample << ",ch" << int(refNoteOns[i].channel) << ",n" << int(refNoteOns[i].data1) << ")"
                                  << " got=(" << noteOns[i].absSample << ",ch" << int(noteOns[i].channel) << ",n" << int(noteOns[i].data1) << ")\n";
                        break;
                    }
                }
            }
            ok &= check(exact, "0-sample drift across buffer sizes 32/64/512/2048");
        }
        std::cout << "[PASS] Multi-channel Ch2=" << chCounts[2] << " Ch3=" << chCounts[3]
                  << " Ch4=" << chCounts[4] << " Ch5=" << chCounts[5]
                  << " Ch6=" << chCounts[6] << " Ch7=" << chCounts[7] << " (0-sample drift)\n";
    }

    // 5. Arp Rate Matrix (1/8, 1/16, 1/32) + Live Per-Layer Mute Flush
    {
        AtomicDoubleBufferSchedule sched;
        int rateCounts[3]{};
        for (uint8_t rate = 0; rate <= 2; ++rate) {
            auto& dst = sched.acquireWriteSlot();
            buildFullWorkstationSlot(dst);
            dst.setCode(CodeU8::ChordsActive, 0);
            dst.setCode(CodeU8::MelodyActive, 0);
            dst.setCode(CodeU8::ArpActive, 1);
            dst.setCode(CodeU8::ArpRate, rate);
            dst.setParam(ParamF32::DurationEff, 1.0f); // full bar gate open
            for (int b = 0; b < 16; ++b) dst.barDurations[b] = 16;
            sched.commitWriteSlot();

            const auto evs = renderBars(sched, nullptr, 1, 128, 48000.0, 120.0);
            ok &= verifyZeroOverlapsAndStuckNotes(evs, "ArpRate");
            for (const auto& ev : evs) {
                if (ev.kind == MidiEventKind::NoteOn && ev.channel == 6) ++rateCounts[rate];
            }
        }
        ok &= check(rateCounts[0] == 8, "Arp 1/8 emits exactly 8 notes/bar");
        ok &= check(rateCounts[1] == 16, "Arp 1/16 emits exactly 16 notes/bar");
        ok &= check(rateCounts[2] == 32, "Arp 1/32 emits exactly 32 notes/bar");

        // Live mute test: play 1 block with all layers on, then mute Arp and Melody live
        auto& s1 = sched.acquireWriteSlot();
        buildFullWorkstationSlot(s1);
        sched.commitWriteSlot();

        MidiTransportEngine eng;
        eng.reset();
        HostTransportInfo info{48000.0, 120.0, 0.0, true, false, 0.0, 0.0};
        std::vector<ScheduledMidiEvent> ev1;
        eng.processBlock(sched, info, 512, [&](const ScheduledMidiEvent& e) noexcept { ev1.push_back(e); });
        ok &= check(eng.activeNoteCount() > 0, "Notes ringing before live mute");

        // Mute Arp & Melody live
        auto& s2 = sched.acquireWriteSlot();
        s2 = sched.acquireReadSlot();
        s2.setCode(CodeU8::ArpActive, 0);
        s2.setCode(CodeU8::MelodyActive, 0);
        sched.commitWriteSlot();

        info.ppqPosition += 512.0 * (120.0 / (60.0 * 48000.0));
        bool sawCh6Off = false, sawCh7Off = false;
        eng.processBlock(sched, info, 512, [&](const ScheduledMidiEvent& e) noexcept {
            if (e.kind == MidiEventKind::NoteOff && e.channel == 6) sawCh6Off = true;
            if (e.kind == MidiEventKind::NoteOff && e.channel == 7) sawCh7Off = true;
        });
        ok &= check(sawCh6Off, "Live ARP mute emits immediate Ch 6 Note-Off");
        ok &= check(sawCh7Off, "Live MELODY mute emits immediate Ch 7 Note-Off");
    }

    // 6. Flattened NoteEventGrid (Imported Cross-Bar Sustaining Cluster + Custom Melody Grid)
    {
        AtomicDoubleBufferSchedule sched;
        auto& dst = sched.acquireWriteSlot();
        buildFullWorkstationSlot(dst);
        // Default straight SATB mode plays verbatim Ch 1 imported grid events (custom SATB patterns groove via Chunk 3B!)
        dst.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Pedal));
        dst.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Sustain));
        dst.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Sustain));
        dst.setCode(CodeU8::SopranoHold, 1);
        dst.barHasNoteEvents[0] = 1;
        dst.barHasNoteEvents[1] = 0;
        dst.barCounts[1] = 0; // Bar 1 has no native chord — only cross-bar spill from Bar 0 subdiv 12!
        dst.barCustomMelody[0] = 1;
        dst.setCode(CodeU8::ArpRate, 1); // 1/16
        dst.setCode(CodeU8::DoubleBass, 0);
        sched.commitWriteSlot();

        auto grids = std::make_unique<FlatNoteGridPair>();
        const FlatNoteEvent importedEvs[3] = {
            {12, 48, 95, 0.0f, 8.0f},  // Bar 0 sub 12 -> spills into Bar 1 sub 0..3!
            {12, 55, 92, 0.2f, 8.0f},
            {12, 60, 90, 0.0f, 8.0f},
        };
        const FlatNoteEvent customMelEvs[2] = {
            {0, 79, 108, 0.0f, 4.0f},
            {8, 84, 112, 0.25f, 4.0f},
        };
        grids->imported.buildFromUnsorted(importedEvs, 3);
        grids->customMelody.buildFromUnsorted(customMelEvs, 2);

        const auto evs = renderBars(sched, grids.get(), 2, 128, 48000.0, 120.0);
        ok &= verifyZeroOverlapsAndStuckNotes(evs, "FlatNoteGrid");

        int impCh1 = 0, customCh7 = 0, arpInBar1CrossBar = 0;
        const int64_t bar1StartSample = static_cast<int64_t>(4.0 / (120.0 / (60.0 * 48000.0)));
        for (const auto& ev : evs) {
            if (ev.kind == MidiEventKind::NoteOn) {
                if (ev.channel == 1) ++impCh1;
                if (ev.channel == 7 && (ev.data1 == 79 || ev.data1 == 84)) ++customCh7;
                if (ev.channel == 6 && ev.absSample >= bar1StartSample) ++arpInBar1CrossBar;
            }
        }
        ok &= check(impCh1 == 3, "Imported sub-bar grid emits all 3 Ch 1 notes");
        ok &= check(customCh7 == 2, "Custom melody grid emits both Ch 7 notes");
        ok &= check(arpInBar1CrossBar == 4, "Cross-bar sustaining cluster gates Arp open for 4 steps in Bar 1");

        // 7. Zero Heap Allocations Proof across 16 full bars of SATB + 1/32 Arp + Melody + Grids
        auto& rtSlot = sched.acquireWriteSlot();
        buildFullWorkstationSlot(rtSlot);
        rtSlot.setCode(CodeU8::ArpRate, 2); // 1/32 max density!
        rtSlot.barHasNoteEvents[0] = 1;
        rtSlot.barCustomMelody[0] = 1;
        sched.commitWriteSlot();

        MidiTransportEngine rtEng;
        rtEng.reset();
        const double ppqPerSample = 124.0 / (60.0 * 48000.0);
        int emittedCount = 0;

        gAllocCount.store(0, std::memory_order_relaxed);
        gTrackAllocs.store(true, std::memory_order_release);
        for (int b = 0; b < 6000; ++b) {
            HostTransportInfo info{48000.0, 124.0, static_cast<double>(b * 256) * ppqPerSample, true, false, 0.0, 0.0};
            rtEng.processBlock(
                sched,
                info,
                256,
                [&emittedCount](const ScheduledMidiEvent&) noexcept { ++emittedCount; },
                grids.get()
            );
        }
        gTrackAllocs.store(false, std::memory_order_release);
        const int rtAllocs = gAllocCount.load(std::memory_order_relaxed);
        ok &= check(emittedCount > 500, "Zero-alloc RT stress emitted > 500 MIDI events");
        ok &= check(rtAllocs == 0, "Zero heap allocations in processBlock (SATB+1/32 Arp+Melody+Grids)");
        std::cout << "[PASS] Zero-alloc RT stress: emitted=" << emittedCount << " allocs=" << rtAllocs << "\n";
    }

    if (!ok) {
        std::cerr << "=== CHUNK 2B TESTS FAILED ===\n";
        return 1;
    }
    std::cout << "=== CHUNK 2B TESTS PASSED (131,264/131,264 TS PARITY + 0-DRIFT + 0-ALLOC) ===\n";
    return 0;
}
