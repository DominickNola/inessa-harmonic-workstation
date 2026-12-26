#include "MidiTransportEngine.h"
#include "ScheduleBuffer.h"
#include "VirtualMidiRouter.h"

#include <atomic>
#include <cstdint>
#include <cstdlib>
#include <iostream>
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

bool check(bool cond, const char* msg) {
    if (!cond) {
        std::cerr << "[FAIL] " << msg << "\n";
        return false;
    }
    return true;
}

bool auditZeroOverlaps(const std::vector<ScheduledMidiEvent>& evs, const char* label) {
    bool active[17][128]{};
    int overlaps = 0;
    int zeroVel = 0;
    for (const auto& ev : evs) {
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
    if (overlaps != 0 || zeroVel != 0) {
        std::cerr << "[FAIL] " << label << ": overlaps=" << overlaps << " zeroVel=" << zeroVel << "\n";
        return false;
    }
    return true;
}

int countStillActive(const std::vector<ScheduledMidiEvent>& evs) {
    bool active[17][128]{};
    for (const auto& ev : evs) {
        if (ev.kind == MidiEventKind::NoteOn && ev.channel <= 16 && ev.data1 < 128) {
            active[ev.channel][ev.data1] = true;
        } else if (ev.kind == MidiEventKind::NoteOff && ev.channel <= 16 && ev.data1 < 128) {
            active[ev.channel][ev.data1] = false;
        }
    }
    int n = 0;
    for (int ch = 1; ch <= 16; ++ch) {
        for (int p = 0; p < 128; ++p) {
            if (active[ch][p]) ++n;
        }
    }
    return n;
}

void buildPerformTestSlot(BinaryScheduleSlot& slot) {
    populateProgressionIntoSlot(slot, 0, false, false, 0.60, 0.35, 1, 9, 0.70, 3, 20, false, 0);
    slot.setCode(CodeU8::ScaleMaskLo, 0xADu);
    slot.setCode(CodeU8::ScaleMaskHi, 0x09u);
    slot.setCode(CodeU8::KeyInfo, 0u);
    slot.setCode(CodeU8::ChordsActive, 1u);
    slot.setCode(CodeU8::SopranoHold, 1u);
    slot.setCode(CodeU8::SopranoActive, 1u);
    slot.setCode(CodeU8::DoubleBass, 0u);
    slot.setCode(CodeU8::ArpActive, 1u);
    slot.setCode(CodeU8::ArpComposer, 1u); // BACH
    slot.setCode(CodeU8::ArpGlyph, 1u);
    slot.setCode(CodeU8::ArpRate, 1u); // 1/16
    slot.setParam(ParamF32::ArpGate, 0.80f);
    slot.setParam(ParamF32::ArpSwing, 0.0f);
    slot.setCode(CodeU8::MelodyActive, 1u);
    slot.setCode(CodeU8::MelodyComposer, 1u);
}

} // namespace

int main() {
    bool ok = true;

    // 1. LockFreeMidiRing + 3-Port macOS Virtual MIDI Routing (Chords Ch 1-5, Arp Ch 6, Melody Ch 7)
    {
        LockFreeMidiRing ring;
        ring.reset();

        const ScheduledMidiEvent ch2On{0, MidiEventKind::NoteOn, 2, 48, 96};
        const ScheduledMidiEvent ch5On{0, MidiEventKind::NoteOn, 5, 63, 92};
        const ScheduledMidiEvent ch6On{0, MidiEventKind::NoteOn, 6, 72, 100};
        const ScheduledMidiEvent ch7On{0, MidiEventKind::NoteOn, 7, 79, 108};
        const ScheduledMidiEvent cc123{0, MidiEventKind::AllNotesOffCC123, 6, 123, 0};

        ok &= check(ring.pushEvent(ch2On), "Ring push Ch 2");
        ok &= check(ring.pushEvent(ch5On), "Ring push Ch 5");
        ok &= check(ring.pushEvent(ch6On), "Ring push Ch 6");
        ok &= check(ring.pushEvent(ch7On), "Ring push Ch 7");
        ok &= check(ring.pushEvent(cc123), "Ring push CC 123 Ch 6");

        OutboundMidiPacket p{};
        ok &= check(ring.pop(p) && p.portIdx == 0 && p.status == 0x91 && p.data1 == 48 && p.data2 == 96,
                    "Ch 2 routes to INESSA Chords (port 0) preserving Ch 2 status 0x91");
        ok &= check(ring.pop(p) && p.portIdx == 0 && p.status == 0x94 && p.data1 == 63 && p.data2 == 92,
                    "Ch 5 routes to INESSA Chords (port 0) preserving Ch 5 status 0x94");
        ok &= check(ring.pop(p) && p.portIdx == 1 && p.status == 0x95 && p.data1 == 72 && p.data2 == 100,
                    "Ch 6 routes to INESSA Arp (port 1) with status 0x95");
        ok &= check(ring.pop(p) && p.portIdx == 2 && p.status == 0x96 && p.data1 == 79 && p.data2 == 108,
                    "Ch 7 routes to INESSA Melody (port 2) with status 0x96");
        ok &= check(ring.pop(p) && p.portIdx == 1 && p.status == 0xB5 && p.data1 == 123 && p.data2 == 0,
                    "CC 123 on Ch 6 routes to INESSA Arp (port 1) with status 0xB5");

        // Wrap-around stress (5,000 push/pop cycles across 2,048-slot ring)
        for (int i = 0; i < 5000; ++i) {
            const uint8_t ch = static_cast<uint8_t>((i % 7) + 1);
            ok &= check(ring.pushEvent(ScheduledMidiEvent{0, MidiEventKind::NoteOn, ch, static_cast<uint8_t>(48 + (i % 24)), 90}),
                        "Ring wrap push");
            ok &= check(ring.pop(p), "Ring wrap pop");
        }
        ok &= check(ring.droppedCount() == 0u, "Zero dropped packets across 5,000 wrap-around cycles");
    }

    // 2. 16-Bar MIDI Perform Mode (Stopped Jamming, Played Velocity, Legato Overlap, Hold-to-Sustain, CC 64)
    {
        AtomicDoubleBufferSchedule sched;
        buildPerformTestSlot(sched.acquireWriteSlot());
        sched.commitWriteSlot();

        MidiTransportEngine eng;
        eng.reset();
        std::vector<ScheduledMidiEvent> log;
        HostTransportInfo stopped{48000.0, 120.0, 0.0, false, false, 0.0, 0.0};

        // Press C1 (36 -> Bar 0) with vel=64 at sample 10, then legato press D#1 (39 -> Bar 3) with vel=118 at sample 200
        const IncomingMidiEvent block1[2] = {
            {10, IncomingMidiKind::NoteOn, 36, 64},
            {200, IncomingMidiKind::NoteOn, 39, 118},
        };
        eng.processBlock(sched, stopped, 512, [&](const ScheduledMidiEvent& ev) noexcept { log.push_back(ev); },
                         nullptr, block1, 2, false);

        int bar0Vel64 = 0, bar3Vel118 = 0;
        for (const auto& ev : log) {
            if (ev.kind == MidiEventKind::NoteOn) {
                if (ev.sampleOffset == 10 && ev.data2 == 64) ++bar0Vel64;
                if (ev.sampleOffset == 200 && ev.data2 == 118) ++bar3Vel118;
            }
        }
        ok &= check(bar0Vel64 == 4, "C1 (Bar 1) triggers all 4 SATB voices with exact played velocity 64");
        ok &= check(bar3Vel118 >= 4, "D#1 (Bar 4) triggers all voices with exact played velocity 118");
        ok &= check(eng.getCurrentBar() == 3, "Perform telemetry highlights Bar 4 (idx 3)");
        ok &= check(auditZeroOverlaps(log, "Perform-Legato"), "Legato overlap has 0 same-channel duplicate overlaps");

        // Release C1 and D#1 -> 0 stuck notes!
        const IncomingMidiEvent block2[2] = {
            {32, IncomingMidiKind::NoteOff, 36, 0},
            {96, IncomingMidiKind::NoteOff, 39, 0},
        };
        eng.processBlock(sched, stopped, 512, [&](const ScheduledMidiEvent& ev) noexcept { log.push_back(ev); },
                         nullptr, block2, 2, false);
        ok &= check(eng.activeNoteCount() == 0, "Releasing both keys leaves 0 active notes");
        ok &= check(countStillActive(log) == 0, "MIDI ledger confirms 0 stuck notes after key release");

        // CC 64 Sustain Pedal test
        const IncomingMidiEvent susBlock1[3] = {
            {0, IncomingMidiKind::SustainPedalCC64, 64, 127},
            {16, IncomingMidiKind::NoteOn, 43, 100},  // G1 -> Bar 8
            {64, IncomingMidiKind::NoteOff, 43, 0},   // Release key while pedal held!
        };
        eng.processBlock(sched, stopped, 512, [&](const ScheduledMidiEvent& ev) noexcept { log.push_back(ev); },
                         nullptr, susBlock1, 3, false);
        ok &= check(eng.activeNoteCount() == 4, "CC 64 Sustain Pedal keeps chord ringing after key release");

        const IncomingMidiEvent susBlock2[1] = {
            {128, IncomingMidiKind::SustainPedalCC64, 64, 0}, // Lift pedal
        };
        eng.processBlock(sched, stopped, 512, [&](const ScheduledMidiEvent& ev) noexcept { log.push_back(ev); },
                         nullptr, susBlock2, 1, false);
        ok &= check(eng.activeNoteCount() == 0, "Lifting CC 64 Sustain Pedal releases all sustained voices");
        ok &= check(countStillActive(log) == 0, "0 stuck notes after CC 64 release");
    }

    // 3. Perform Mode While DAW Transport Is Playing + Live Chord-Gated Arp (Ch 6) + Live Exit Flush
    {
        AtomicDoubleBufferSchedule sched;
        buildPerformTestSlot(sched.acquireWriteSlot());
        sched.commitWriteSlot();

        MidiTransportEngine eng;
        eng.reset();
        const double ppqPerSample = 120.0 / (60.0 * 48000.0);

        // First 2 beats with performMode=true and NO keys held -> 0 Ch 2-7 Note-Ons!
        int quietNoteOns = 0;
        for (int b = 0; b < 90; ++b) {
            HostTransportInfo info{48000.0, 120.0, static_cast<double>(b * 256) * ppqPerSample, true, false, 0.0, 0.0};
            eng.processBlock(sched, info, 256, [&](const ScheduledMidiEvent& ev) noexcept {
                if (ev.kind == MidiEventKind::NoteOn) ++quietNoteOns;
            }, nullptr, nullptr, 0, true);
        }
        ok &= check(quietNoteOns == 0, "Perform Mode while playing with no keys held emits 0 stray notes");

        // Now hold C1 (Bar 1) for ~2 beats (180 blocks * 256 samples = 0.96s = 1.92 beats @ 120 BPM -> 7-8 1/16th Arp steps!)
        std::vector<ScheduledMidiEvent> perfPlayLog;
        const IncomingMidiEvent pressC1[1] = {{0, IncomingMidiKind::NoteOn, 36, 105}};
        int ch6ArpNotes = 0, ch7MelNotes = 0, ch2to5Notes = 0;
        for (int b = 90; b < 270; ++b) {
            HostTransportInfo info{48000.0, 120.0, static_cast<double>(b * 256) * ppqPerSample, true, false, 0.0, 0.0};
            eng.processBlock(
                sched, info, 256,
                [&](const ScheduledMidiEvent& ev) noexcept {
                    perfPlayLog.push_back(ev);
                    if (ev.kind == MidiEventKind::NoteOn) {
                        if (ev.channel >= 2 && ev.channel <= 5) ++ch2to5Notes;
                        if (ev.channel == 6) ++ch6ArpNotes;
                        if (ev.channel == 7) ++ch7MelNotes;
                    }
                },
                nullptr,
                (b == 90) ? pressC1 : nullptr,
                (b == 90) ? 1 : 0,
                true
            );
        }
        ok &= check(ch2to5Notes == 4, "Perform Mode while playing triggers Bar 1 on Ch 2..5");
        ok &= check(ch6ArpNotes >= 7, "Perform Mode gates Ch 6 Arp open live over held chord");
        ok &= check(ch7MelNotes == 0, "Perform Mode suppresses auto Ch 7 Melody while performing");
        ok &= check(auditZeroOverlaps(perfPlayLog, "Perform-With-Arp"), "0 overlaps in Perform + Live Arp");

        // Toggle performMode OFF live -> must flush held C1 cleanly before sequencer resumes
        HostTransportInfo exitInfo{48000.0, 120.0, static_cast<double>(270 * 256) * ppqPerSample, true, false, 0.0, 0.0};
        int exitOffs = 0;
        eng.processBlock(sched, exitInfo, 256, [&](const ScheduledMidiEvent& ev) noexcept {
            if (ev.kind == MidiEventKind::NoteOff && ev.channel >= 2 && ev.channel <= 5) ++exitOffs;
        }, nullptr, nullptr, 0, false);
        ok &= check(exitOffs == 4, "Switching performMode OFF live immediately flushes all 4 held Perform notes");
    }

    // 4. Zero Heap Allocations RT Stress (Perform MIDI + Live Arp + LockFreeMidiRing)
    {
        AtomicDoubleBufferSchedule sched;
        buildPerformTestSlot(sched.acquireWriteSlot());
        sched.commitWriteSlot();

        MidiTransportEngine eng;
        eng.reset();
        LockFreeMidiRing ring;
        ring.reset();

        const double ppqPerSample = 124.0 / (60.0 * 48000.0);
        int pushed = 0;

        gAllocCount.store(0, std::memory_order_relaxed);
        gTrackAllocs.store(true, std::memory_order_release);
        for (int b = 0; b < 1000; ++b) {
            HostTransportInfo info{48000.0, 124.0, static_cast<double>(b * 256) * ppqPerSample, true, false, 0.0, 0.0};
            IncomingMidiEvent inEv{};
            int inCount = 0;
            if ((b % 40) == 0) {
                inEv = IncomingMidiEvent{8, IncomingMidiKind::NoteOn, static_cast<uint8_t>(36 + ((b / 40) % 16)), 100};
                inCount = 1;
            } else if ((b % 40) == 30) {
                inEv = IncomingMidiEvent{8, IncomingMidiKind::NoteOff, static_cast<uint8_t>(36 + ((b / 40) % 16)), 0};
                inCount = 1;
            }
            eng.processBlock(
                sched, info, 256,
                [&](const ScheduledMidiEvent& ev) noexcept {
                    ring.pushEvent(ev);
                    ++pushed;
                },
                nullptr,
                inCount > 0 ? &inEv : nullptr,
                inCount,
                true
            );
            OutboundMidiPacket drainPkt{};
            while (ring.pop(drainPkt)) {}
        }
        gTrackAllocs.store(false, std::memory_order_release);
        const int rtAllocs = gAllocCount.load(std::memory_order_relaxed);
        ok &= check(pushed > 200, "Perform + Ring RT stress pushed > 200 packets");
        ok &= check(rtAllocs == 0, "Zero heap allocations in Perform Mode + LockFreeMidiRing audio path");
        std::cout << "[PASS] Chunk 2C RT stress: pushed=" << pushed << " allocs=" << rtAllocs << "\n";
    }

    if (!ok) {
        std::cerr << "=== CHUNK 2C TESTS FAILED ===\n";
        return 1;
    }
    std::cout << "=== CHUNK 2C TESTS PASSED (3-PORT ROUTER + 16-BAR PERFORM + CC64 + LIVE ARP + 0-ALLOC) ===\n";
    return 0;
}
