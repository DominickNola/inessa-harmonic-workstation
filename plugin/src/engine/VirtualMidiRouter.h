#pragma once

#include "MidiTransportEngine.h"

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>

namespace inessa {

enum class VirtualMidiPort : uint8_t {
    Chords = 0, // MIDI Ch 1..5 (Live audition, Imported chords, SATB B/T/A/S)
    Arp    = 1, // MIDI Ch 6    (Chord-Gated Arpeggiator)
    Melody = 2, // MIDI Ch 7    (Composer Melody & Custom Melody Grid)
    Count  = 3
};

struct OutboundMidiPacket {
    uint8_t status = 0;   // MIDI status byte (0x80|ch0, 0x90|ch0, 0xB0|ch0)
    uint8_t data1 = 0;    // Pitch or CC number (0..127)
    uint8_t data2 = 0;    // Velocity or CC value (0..127)
    uint8_t portIdx = 0;  // VirtualMidiPort (0=Chords, 1=Arp, 2=Melody)
};

inline constexpr VirtualMidiPort channelToVirtualPort(uint8_t ch1Based) noexcept {
    if (ch1Based == 6u) return VirtualMidiPort::Arp;
    if (ch1Based >= 7u) return VirtualMidiPort::Melody;
    return VirtualMidiPort::Chords;
}

inline constexpr OutboundMidiPacket encodeScheduledMidiPacket(const ScheduledMidiEvent& ev) noexcept {
    const uint8_t ch1 = (ev.channel >= 1u && ev.channel <= 16u) ? ev.channel : 1u;
    const uint8_t ch0 = static_cast<uint8_t>(ch1 - 1u);
    OutboundMidiPacket pkt{};
    pkt.portIdx = static_cast<uint8_t>(channelToVirtualPort(ch1));
    switch (ev.kind) {
        case MidiEventKind::NoteOn:
            pkt.status = static_cast<uint8_t>(0x90u | ch0);
            pkt.data1 = ev.data1 & 0x7Fu;
            pkt.data2 = clampMidiVelocity(ev.data2);
            break;
        case MidiEventKind::NoteOff:
            pkt.status = static_cast<uint8_t>(0x80u | ch0);
            pkt.data1 = ev.data1 & 0x7Fu;
            pkt.data2 = 0u;
            break;
        case MidiEventKind::AllNotesOffCC123:
            pkt.status = static_cast<uint8_t>(0xB0u | ch0);
            pkt.data1 = 123u;
            pkt.data2 = 0u;
            break;
    }
    return pkt;
}

/**
 * Pure C++20 Wait-Free Single-Producer / Single-Consumer (SPSC) Ring Buffer.
 *
 * Audio-Thread Contract:
 *  - push() performs ONLY relaxed/release atomic ops on fixed preallocated storage.
 *  - ZERO mutexes, ZERO syscalls, ZERO CoreMIDI calls, ZERO heap allocations!
 */
class LockFreeMidiRing {
public:
    static constexpr std::size_t kCapacity = 2048; // Power of 2
    static constexpr std::size_t kMask = kCapacity - 1;

    void reset() noexcept {
        writeIdx_.store(0u, std::memory_order_relaxed);
        readIdx_.store(0u, std::memory_order_relaxed);
        droppedCount_.store(0u, std::memory_order_relaxed);
    }

    // Audio Thread ONLY (single producer): wait-free O(1) push
    bool push(const OutboundMidiPacket& pkt) noexcept {
        const uint32_t w = writeIdx_.load(std::memory_order_relaxed);
        const uint32_t r = readIdx_.load(std::memory_order_acquire);
        if ((w - r) >= kCapacity) {
            droppedCount_.fetch_add(1u, std::memory_order_relaxed);
            return false;
        }
        ring_[w & kMask] = pkt;
        writeIdx_.store(w + 1u, std::memory_order_release);
        return true;
    }

    bool pushEvent(const ScheduledMidiEvent& ev) noexcept {
        return push(encodeScheduledMidiPacket(ev));
    }

    // Worker Thread ONLY (single consumer): wait-free O(1) pop
    bool pop(OutboundMidiPacket& out) noexcept {
        const uint32_t r = readIdx_.load(std::memory_order_relaxed);
        const uint32_t w = writeIdx_.load(std::memory_order_acquire);
        if (r == w) return false;
        out = ring_[r & kMask];
        readIdx_.store(r + 1u, std::memory_order_release);
        return true;
    }

    uint32_t pendingCount() const noexcept {
        const uint32_t w = writeIdx_.load(std::memory_order_acquire);
        const uint32_t r = readIdx_.load(std::memory_order_acquire);
        return w - r;
    }

    uint32_t droppedCount() const noexcept {
        return droppedCount_.load(std::memory_order_relaxed);
    }

private:
    std::array<OutboundMidiPacket, kCapacity> ring_{};
    alignas(64) std::atomic<uint32_t> writeIdx_{0};
    alignas(64) std::atomic<uint32_t> readIdx_{0};
    std::atomic<uint32_t> droppedCount_{0};
};

} // namespace inessa
