#include "MidiTransportEngine.h"
#include "NoteEventGrid.h"
#include "SatbRhythms.h"
#include "ScheduleBuffer.h"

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
    double bpm
) {
    MidiTransportEngine eng;
    eng.reset();

    const double totalPpq = static_cast<double>(bars) * 4.0;
    const double ppqPerSample = bpm / (60.0 * sampleRate);
    const int64_t totalSamples = static_cast<int64_t>(std::floor(totalPpq / ppqPerSample));

    std::vector<RecordedEvent> events;
    events.reserve(2048);

    for (int64_t pos = 0; pos < totalSamples; pos += blockSize) {
        const int curBlock = static_cast<int>(std::min<int64_t>(blockSize, totalSamples - pos));
        HostTransportInfo info{sampleRate, bpm, static_cast<double>(pos) * ppqPerSample, true, false, 0.0, 0.0};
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

    HostTransportInfo stopInfo{sampleRate, bpm, totalPpq, false, false, 0.0, 0.0};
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

void seedBaseSlot(BinaryScheduleSlot& slot) {
    populateProgressionIntoSlot(slot, 0, false, false, 0.60, 0.35, 1, 9, 0.70, 3, 20, false, 0);
    slot.setCode(CodeU8::ScaleMaskLo, 0xAD);
    slot.setCode(CodeU8::ScaleMaskHi, 0x09);
    slot.setCode(CodeU8::ChordsActive, 1);
    slot.setCode(CodeU8::ArpActive, 0);
    slot.setCode(CodeU8::MelodyActive, 0);
    slot.setCode(CodeU8::DoubleBass, 0);
    slot.setCode(CodeU8::SopranoActive, 1);
    slot.setParam(ParamF32::ArpSwing, 0.0f);
}

} // namespace

int main() {
    bool ok = true;

    // 0. L1-cache schedule footprint invariant
    ok &= check(sizeof(AtomicDoubleBufferSchedule) == 6148, "AtomicDoubleBufferSchedule == 6148 bytes");

    // 1. CADENCE / 2x CHOR Mid-Bar Chord Change + Live SATB Groove (WALK + ALBERTI + OFFBEAT + HOLD)
    {
        AtomicDoubleBufferSchedule sched;
        auto& dst = sched.acquireWriteSlot();
        seedBaseSlot(dst);
        dst.barHasNoteEvents[0] = 1;
        dst.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Walk));
        dst.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Alberti));
        dst.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Offbeat));
        dst.setCode(CodeU8::SopranoHold, 1);
        sched.commitWriteSlot();

        auto grids = std::make_unique<FlatNoteGridPair>();
        // Bar 0 Beats 1-2: Cm (48, 55, 60, 63), Beats 3-4: G7 (43, 53, 59, 62)
        const FlatNoteEvent cadEvs[8] = {
            {0, 48, 92, 0.0f, 7.92f}, {0, 55, 92, 0.0f, 7.92f},
            {0, 60, 92, 0.0f, 7.92f}, {0, 63, 92, 0.0f, 7.92f},
            {8, 43, 98, 0.0f, 7.92f}, {8, 53, 98, 0.0f, 7.92f},
            {8, 59, 98, 0.0f, 7.92f}, {8, 62, 98, 0.0f, 7.92f},
        };
        grids->imported.buildFromUnsorted(cadEvs, 8);

        const double sr = 48000.0;
        const double bpm = 120.0;
        const int64_t beat3Sample = static_cast<int64_t>(std::llround(2.0 / (bpm / (60.0 * sr)))); // 48,000 samples

        const auto evs = renderBars(sched, grids.get(), 1, 64, sr, bpm);
        ok &= verifyZeroOverlapsAndStuckNotes(evs, "CadenceSubBarSatb");

        bool sawWalkBeat1Root = false;
        bool sawWalkBeat3NewRoot = false;
        bool sawAlbertiChordA = false;
        bool sawAlbertiChordB = false;
        bool sawOffbeatChordA = false;
        bool sawOffbeatChordB = false;
        bool sawSopBeat1 = false;
        bool sawSopBeat3 = false;

        for (const auto& ev : evs) {
            if (ev.kind != MidiEventKind::NoteOn) continue;
            if (ev.channel == 2 && ev.absSample == 0 && ev.data1 == 48) sawWalkBeat1Root = true;
            if (ev.channel == 2 && std::llabs(ev.absSample - beat3Sample) <= 1 && ev.data1 == 43) sawWalkBeat3NewRoot = true;
            if (ev.channel == 3 && ev.absSample < beat3Sample && ev.data1 == 55) sawAlbertiChordA = true;
            if (ev.channel == 3 && ev.absSample >= beat3Sample && ev.data1 == 53) sawAlbertiChordB = true;
            if (ev.channel == 4 && ev.absSample < beat3Sample && ev.data1 == 60) sawOffbeatChordA = true;
            if (ev.channel == 4 && ev.absSample >= beat3Sample && ev.data1 == 59) sawOffbeatChordB = true;
            if (ev.channel == 5 && ev.absSample == 0 && ev.data1 == 63) sawSopBeat1 = true;
            if (ev.channel == 5 && std::llabs(ev.absSample - beat3Sample) <= 1 && ev.data1 == 62) sawSopBeat3 = true;
        }

        ok &= check(sawWalkBeat1Root && sawWalkBeat3NewRoot, "WALK bass tracks Beat 1 Cm (48) -> Beat 3 G7 (43) onset");
        ok &= check(sawAlbertiChordA && sawAlbertiChordB, "ALBERTI tenor pivots mid-bar from Cm (55) -> G7 (53)");
        ok &= check(sawOffbeatChordA && sawOffbeatChordB, "OFFBEAT alto pivots mid-bar from Cm (60) -> G7 (59)");
        ok &= check(sawSopBeat1 && sawSopBeat3, "SOPRANO HOLD re-articulates cleanly on Beat 3 onset (63 -> 62)");

        // Verify 0-sample drift across buffer sizes 32 / 64 / 512 / 2048
        std::vector<RecordedEvent> refOns;
        for (const auto& e : evs) if (e.kind == MidiEventKind::NoteOn) refOns.push_back(e);
        for (int bs : {32, 512, 2048}) {
            const auto alt = renderBars(sched, grids.get(), 1, bs, sr, bpm);
            ok &= verifyZeroOverlapsAndStuckNotes(alt, "CadenceBufSize");
            std::vector<RecordedEvent> altOns;
            for (const auto& e : alt) if (e.kind == MidiEventKind::NoteOn) altOns.push_back(e);
            bool exact = (altOns.size() == refOns.size());
            for (std::size_t i = 0; exact && i < altOns.size(); ++i) {
                if (altOns[i].absSample != refOns[i].absSample ||
                    altOns[i].channel != refOns[i].channel ||
                    altOns[i].data1 != refOns[i].data1 ||
                    altOns[i].data2 != refOns[i].data2) {
                    exact = false;
                }
            }
            ok &= check(exact, "Sub-bar SATB groove 0-sample drift across 32/64/512/2048");
        }
        std::cout << "[PASS] CADENCE/2xCHOR mid-bar SATB groove (WALK+ALBERTI+OFFBEAT+HOLD) + 0-sample drift\n";
    }

    // 2. HALF-TM 2-Bar Sustain + Empty Continuation Bar (noteEvents: []) -> Zero Double-Strike!
    {
        AtomicDoubleBufferSchedule sched;
        auto& dst = sched.acquireWriteSlot();
        seedBaseSlot(dst);
        dst.barHasNoteEvents[0] = 1;
        dst.barHasNoteEvents[1] = 1; // Explicit continuation bar (0 events in grid!)
        dst.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Habanera));
        dst.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Sustain));
        dst.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Sustain));
        dst.setCode(CodeU8::SopranoHold, 1);
        sched.commitWriteSlot();

        auto grids = std::make_unique<FlatNoteGridPair>();
        const FlatNoteEvent halfTmEvs[4] = {
            {0, 48, 90, 0.0f, 31.92f}, {0, 55, 90, 0.0f, 31.92f},
            {0, 60, 90, 0.0f, 31.92f}, {0, 63, 90, 0.0f, 31.92f},
        };
        grids->imported.buildFromUnsorted(halfTmEvs, 4);

        const double sr = 48000.0;
        const double bpm = 120.0;
        const int64_t bar1Sample = static_cast<int64_t>(std::llround(4.0 / (bpm / (60.0 * sr))));

        const auto evs = renderBars(sched, grids.get(), 2, 128, sr, bpm);
        ok &= verifyZeroOverlapsAndStuckNotes(evs, "HalfTmSatb");

        int bassBar0 = 0, bassBar1 = 0, sopTotal = 0, tenTotal = 0;
        for (const auto& ev : evs) {
            if (ev.kind != MidiEventKind::NoteOn) continue;
            if (ev.channel == 2) {
                if (ev.absSample < bar1Sample) ++bassBar0;
                else ++bassBar1;
            }
            if (ev.channel == 3) ++tenTotal;
            if (ev.channel == 5) ++sopTotal;
        }
        ok &= check(bassBar0 == 4 && bassBar1 == 4, "HABANERA bass grooves 4 hits/bar across both bars of HALF-TM 2-bar sustain");
        ok &= check(tenTotal == 1 && sopTotal == 1, "SUSTAIN/HOLD voices strike ONCE across HALF-TM 2-bar hold (0 continuation double-strikes)");

        // Also check verbatim mode + 8VB Double Bass fires ONCE on Bar 0 and 0 times on continuation Bar 1!
        auto& dstVerb = sched.acquireWriteSlot();
        seedBaseSlot(dstVerb);
        dstVerb.barHasNoteEvents[0] = 1;
        dstVerb.barHasNoteEvents[1] = 1;
        dstVerb.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Pedal));
        dstVerb.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Sustain));
        dstVerb.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Sustain));
        dstVerb.setCode(CodeU8::SopranoHold, 1);
        dstVerb.setCode(CodeU8::DoubleBass, static_cast<uint8_t>(DoubleBassCode::Oct8vb));
        sched.commitWriteSlot();

        const auto verbEvs = renderBars(sched, grids.get(), 2, 128, sr, bpm);
        ok &= verifyZeroOverlapsAndStuckNotes(verbEvs, "HalfTmVerbatim8vb");
        int ch1Count = 0, ch2SubCount = 0;
        for (const auto& ev : verbEvs) {
            if (ev.kind != MidiEventKind::NoteOn) continue;
            if (ev.channel == 1) ++ch1Count;
            if (ev.channel == 2) ++ch2SubCount;
        }
        ok &= check(ch1Count == 4 && ch2SubCount == 1, "Verbatim HALF-TM + 8VB fires 4 Ch1 notes + 1 onset-synced 8VB sub (0 Bar-2 phantom strike)");
        std::cout << "[PASS] HALF-TM 2-bar sustain + empty continuation bar (HABANERA + verbatim 8VB) OK\n";
    }

    // 3. TECHNO Beat-4 Drop Breath (sub 0..11 active, sub 12..15 silent) + COMBO (OSTINATO + PULSE + TREMOLO)
    {
        AtomicDoubleBufferSchedule sched;
        auto& dst = sched.acquireWriteSlot();
        seedBaseSlot(dst);
        dst.barHasNoteEvents[0] = 1;
        dst.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Ostinato));
        dst.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Pulse));
        dst.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Tremolo));
        dst.setCode(CodeU8::SopranoHold, 0);
        sched.commitWriteSlot();

        auto grids = std::make_unique<FlatNoteGridPair>();
        std::vector<FlatNoteEvent> technoEvs;
        for (uint16_t s = 0; s < 12; ++s) {
            const uint8_t vel = static_cast<uint8_t>(84 + (s * 40) / 11);
            technoEvs.push_back(FlatNoteEvent{s, 48, vel, 0.0f, 0.78f});
            technoEvs.push_back(FlatNoteEvent{s, 55, vel, 0.0f, 0.78f});
            technoEvs.push_back(FlatNoteEvent{s, 60, vel, 0.0f, 0.78f});
            technoEvs.push_back(FlatNoteEvent{s, 63, vel, 0.0f, 0.78f});
        }
        grids->imported.buildFromUnsorted(technoEvs.data(), technoEvs.size());

        const double sr = 48000.0;
        const double bpm = 120.0;
        const int64_t beat4Sample = static_cast<int64_t>(std::llround(3.0 / (bpm / (60.0 * sr)))); // 72,000 samples

        const auto evs = renderBars(sched, grids.get(), 1, 64, sr, bpm);
        ok &= verifyZeroOverlapsAndStuckNotes(evs, "TechnoDropBreathCombo");

        int notesBeforeDrop = 0;
        int notesDuringDrop = 0;
        int64_t latestOff = 0;
        for (const auto& ev : evs) {
            if (ev.kind == MidiEventKind::NoteOn) {
                if (ev.absSample < beat4Sample) ++notesBeforeDrop;
                else ++notesDuringDrop;
            } else if (ev.kind == MidiEventKind::NoteOff) {
                if (ev.absSample > latestOff) latestOff = ev.absSample;
            }
        }
        ok &= check(notesBeforeDrop >= 12, "TECHNO COMBO fires active SATB roll before Beat 4");
        ok &= check(notesDuringDrop == 0, "TECHNO Beat-4 Drop Breath emits 0 SATB Note-Ons during sub 12..15");
        ok &= check(latestOff <= beat4Sample + 8, "All TECHNO SATB notes release cleanly before Beat-4 Drop Breath");
        std::cout << "[PASS] TECHNO Beat-4 Drop Breath + COMBO: preDrop=" << notesBeforeDrop
                  << " duringDrop=" << notesDuringDrop << " latestOff=" << latestOff << "/" << beat4Sample << "\n";
    }

    // 4. HOUSE Stabs + Live Bass Mute (B = OFF, T/A/S = SUSTAIN/HOLD) + Zero-Alloc RT Stress Proof
    {
        AtomicDoubleBufferSchedule sched;
        auto& dst = sched.acquireWriteSlot();
        seedBaseSlot(dst);
        dst.barHasNoteEvents[0] = 1;
        dst.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Off)); // Muted Bass!
        dst.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Sustain));
        dst.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Sustain));
        dst.setCode(CodeU8::SopranoHold, 1);
        sched.commitWriteSlot();

        auto grids = std::make_unique<FlatNoteGridPair>();
        const uint16_t houseSubs[3] = {0, 6, 12};
        std::vector<FlatNoteEvent> houseEvs;
        for (uint16_t s : houseSubs) {
            houseEvs.push_back(FlatNoteEvent{s, 48, 100, 0.0f, 2.5f});
            houseEvs.push_back(FlatNoteEvent{s, 55, 100, 0.0f, 2.5f});
            houseEvs.push_back(FlatNoteEvent{s, 60, 100, 0.0f, 2.5f});
            houseEvs.push_back(FlatNoteEvent{s, 63, 100, 0.0f, 2.5f});
        }
        grids->imported.buildFromUnsorted(houseEvs.data(), houseEvs.size());

        const auto evs = renderBars(sched, grids.get(), 1, 128, 48000.0, 120.0);
        ok &= verifyZeroOverlapsAndStuckNotes(evs, "HouseMutedBass");

        int chCounts[6]{};
        for (const auto& ev : evs) {
            if (ev.kind == MidiEventKind::NoteOn && ev.channel <= 5) ++chCounts[ev.channel];
        }
        ok &= check(chCounts[1] == 0 && chCounts[2] == 0, "HOUSE with Bass OFF emits 0 Ch 1 & 0 Ch 2 Bass notes");
        ok &= check(chCounts[3] == 3 && chCounts[4] == 3 && chCounts[5] == 3, "HOUSE with Bass OFF emits all 3 syncopated stabs on T/A/S (Ch 3/4/5)");

        // Zero-Alloc RT Stress across 2,000 blocks looping our Chunk 3B Sub-Bar SATB Groove bar
        auto& rtDst = sched.acquireWriteSlot();
        seedBaseSlot(rtDst);
        rtDst.loopStartBar = 0;
        rtDst.loopEndBar = 1;
        rtDst.barHasNoteEvents[0] = 1;
        rtDst.setCode(CodeU8::BassPattern, static_cast<uint8_t>(BassPatternCode::Habanera));
        rtDst.setCode(CodeU8::TenorPattern, static_cast<uint8_t>(TenorPatternCode::Alberti));
        rtDst.setCode(CodeU8::AltoPattern, static_cast<uint8_t>(AltoPatternCode::Offbeat));
        rtDst.setCode(CodeU8::SopranoHold, 1);
        sched.commitWriteSlot();

        MidiTransportEngine rtEng;
        rtEng.reset();
        const double ppqPerSample = 124.0 / (60.0 * 48000.0);
        int emitted = 0;

        gAllocCount.store(0, std::memory_order_relaxed);
        gTrackAllocs.store(true, std::memory_order_release);
        for (int b = 0; b < 2000; ++b) {
            HostTransportInfo info{48000.0, 124.0, static_cast<double>(b * 256) * ppqPerSample, true, false, 0.0, 0.0};
            rtEng.processBlock(
                sched,
                info,
                256,
                [&emitted](const ScheduledMidiEvent&) noexcept { ++emitted; },
                grids.get()
            );
        }
        gTrackAllocs.store(false, std::memory_order_release);
        const int rtAllocs = gAllocCount.load(std::memory_order_relaxed);
        ok &= check(emitted > 50, "Chunk 3B zero-alloc RT stress emitted > 50 events");
        ok &= check(rtAllocs == 0, "Chunk 3B zero heap allocations in processBlock");
        std::cout << "[PASS] HOUSE muted-bass stabs (T=3/A=3/S=3, B=0) + zero-alloc RT stress (emitted=" << emitted << ", allocs=" << rtAllocs << ")\n";
    }

    // 5. Phase 4B: Live Performance Deck ENERGY Macro (CodeU8::PerfEnergy = 20) across Ch 2..7 + Arp Gate
    {
        auto renderWithEnergy = [&](uint8_t energyCode, double& outAvgVel, double& outAvgArpDurSamples) {
            AtomicDoubleBufferSchedule sched;
            auto& dst = sched.acquireWriteSlot();
            seedBaseSlot(dst);
            dst.setCode(CodeU8::ArpActive, 1);
            dst.setCode(CodeU8::ArpComposer, 1); // BACH
            dst.setCode(CodeU8::ArpRate, 1);     // 1/16
            dst.setParam(ParamF32::ArpGate, 0.70f);
            dst.setCode(CodeU8::MelodyActive, 1);
            dst.setCode(CodeU8::MelodyComposer, 4); // CHOPIN
            dst.setCode(CodeU8::PerfEnergy, energyCode);
            sched.commitWriteSlot();

            const auto evs = renderBars(sched, nullptr, 1, 64, 48000.0, 120.0);
            ok &= verifyZeroOverlapsAndStuckNotes(evs, "PerfEnergy");

            int64_t velSum = 0;
            int velCnt = 0;
            int64_t arpOnSample[128]{};
            bool arpOpen[128]{};
            int64_t arpDurSum = 0;
            int arpDurCnt = 0;
            for (const auto& ev : evs) {
                if (ev.kind == MidiEventKind::NoteOn) {
                    velSum += ev.data2;
                    ++velCnt;
                    if (ev.channel == 6) {
                        arpOnSample[ev.data1] = ev.absSample;
                        arpOpen[ev.data1] = true;
                    }
                } else if (ev.kind == MidiEventKind::NoteOff && ev.channel == 6 && arpOpen[ev.data1]) {
                    arpDurSum += (ev.absSample - arpOnSample[ev.data1]);
                    ++arpDurCnt;
                    arpOpen[ev.data1] = false;
                }
            }
            outAvgVel = velCnt > 0 ? static_cast<double>(velSum) / velCnt : 0.0;
            outAvgArpDurSamples = arpDurCnt > 0 ? static_cast<double>(arpDurSum) / arpDurCnt : 0.0;
        };

        double velLow = 0, velMid = 0, velUnset = 0, velHigh = 0;
        double gateLow = 0, gateMid = 0, gateUnset = 0, gateHigh = 0;
        renderWithEnergy(0u, velUnset, gateUnset);   // Unset sentinel == 50% unity
        renderWithEnergy(128u, velMid, gateMid);     // 50% unity
        renderWithEnergy(1u, velLow, gateLow);       // 0% soft/tight
        renderWithEnergy(255u, velHigh, gateHigh);   // 100% peak/wide

        ok &= check(std::fabs(velUnset - velMid) < 1e-6 && std::fabs(gateUnset - gateMid) < 1e-6,
                    "PerfEnergy unset(0) == 50%(128) exact unity parity");
        ok &= check(velLow + 20.0 < velMid && velHigh > velMid + 15.0,
                    "PerfEnergy scales MIDI velocity cleanly across 0% -> 50% -> 100%");
        ok &= check(gateLow + 500.0 < gateMid && gateHigh > gateMid + 500.0,
                    "PerfEnergy scales Arp gate cleanly across 0% -> 50% -> 100%");
        std::cout << "[PASS] Phase 4B PerfEnergy C++20 parity: avgVel=" << velLow << "->" << velMid << "->" << velHigh
                  << " arpGateSamples=" << gateLow << "->" << gateMid << "->" << gateHigh << "\n";
    }

    if (!ok) {
        std::cerr << "=== CHUNK 3B / 4B TESTS FAILED ===\n";
        return 1;
    }
    std::cout << "=== CHUNK 3B / 4B TESTS PASSED (SUB-BAR SATB GROOVE + PERF ENERGY + 0-DRIFT + 0-ALLOC) ===\n";
    return 0;
}
