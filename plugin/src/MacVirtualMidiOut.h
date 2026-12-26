#pragma once

#include "engine/VirtualMidiRouter.h"

#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_core/juce_core.h>

#include <atomic>
#include <memory>

namespace inessa {

/**
 * macOS CoreMIDI Virtual Output Dispatcher (3 Dedicated Ports: Chords / Arp / Melody).
 *
 * Bridges Ableton Live's VST3 single-channel limitation by exposing 3 native OS-level
 * virtual MIDI sources on macOS while keeping the real-time audio thread 100% wait-free:
 *   - "INESSA Chords" (preserves exact MIDI Ch 1..5: Audition/Imported + SATB B/T/A/S)
 *   - "INESSA Arp"    (MIDI Ch 6: Chord-Gated Arpeggiator)
 *   - "INESSA Melody" (MIDI Ch 7: Composer Melody & Custom Melody Grid)
 *
 * Audio thread ONLY calls enqueue() -> wait-free atomic ring push (0 locks, 0 allocs).
 * Background thread drains the ring and calls CoreMIDI sendMessageNow().
 */
class MacVirtualMidiOut final : private juce::Thread {
public:
    MacVirtualMidiOut() : juce::Thread("InessaVirtualMidiOut") {}

    ~MacVirtualMidiOut() override {
        stop();
    }

    void start() {
#if JUCE_MAC
        if (running_.load(std::memory_order_acquire)) return;
        slotIndex_ = claimSlotIndex();
        const juce::String suffix = (slotIndex_ > 0) ? (" " + juce::String(slotIndex_ + 1)) : "";

        chordsOut_ = juce::MidiOutput::createNewDevice("INESSA Chords" + suffix);
        arpOut_    = juce::MidiOutput::createNewDevice("INESSA Arp" + suffix);
        melodyOut_ = juce::MidiOutput::createNewDevice("INESSA Melody" + suffix);

        if (chordsOut_ != nullptr || arpOut_ != nullptr || melodyOut_ != nullptr) {
            ring_.reset();
            running_.store(true, std::memory_order_release);
            startThread(juce::Thread::Priority::high);
        } else {
            releaseSlotIndex(slotIndex_);
            slotIndex_ = -1;
        }
#endif
    }

    void stop() {
#if JUCE_MAC
        const bool wasRunning = running_.exchange(false, std::memory_order_acq_rel);
        if (wasRunning) {
            signalThreadShouldExit();
            stopThread(500);
        }
        // Flush CC 123 on all virtual ports before closing so Ableton tracks never hang
        if (chordsOut_ != nullptr) {
            for (int ch = 1; ch <= 5; ++ch) {
                chordsOut_->sendMessageNow(juce::MidiMessage::allNotesOff(ch));
            }
            chordsOut_.reset();
        }
        if (arpOut_ != nullptr) {
            arpOut_->sendMessageNow(juce::MidiMessage::allNotesOff(6));
            arpOut_.reset();
        }
        if (melodyOut_ != nullptr) {
            melodyOut_->sendMessageNow(juce::MidiMessage::allNotesOff(7));
            melodyOut_.reset();
        }
        if (slotIndex_ >= 0) {
            releaseSlotIndex(slotIndex_);
            slotIndex_ = -1;
        }
#endif
    }

    // Audio Thread ONLY: 100% wait-free, zero-allocation, zero-syscall push
    void enqueueFromAudioThread(const ScheduledMidiEvent& ev) noexcept {
        if (!running_.load(std::memory_order_relaxed)) return;
        ring_.pushEvent(ev);
    }

    bool isActive() const noexcept {
        return running_.load(std::memory_order_acquire);
    }

private:
    void run() override {
#if JUCE_MAC
        OutboundMidiPacket pkt{};
        while (!threadShouldExit()) {
            bool drainedAny = false;
            while (ring_.pop(pkt)) {
                drainedAny = true;
                juce::MidiOutput* dst = nullptr;
                if (pkt.portIdx == static_cast<uint8_t>(VirtualMidiPort::Chords)) {
                    dst = chordsOut_.get();
                } else if (pkt.portIdx == static_cast<uint8_t>(VirtualMidiPort::Arp)) {
                    dst = arpOut_.get();
                } else if (pkt.portIdx == static_cast<uint8_t>(VirtualMidiPort::Melody)) {
                    dst = melodyOut_.get();
                }
                if (dst != nullptr) {
                    dst->sendMessageNow(juce::MidiMessage(pkt.status, pkt.data1, pkt.data2));
                }
            }
            if (!drainedAny) {
                wait(1);
            }
        }
#endif
    }

#if JUCE_MAC
    static std::atomic<uint32_t>& slotMask() noexcept {
        static std::atomic<uint32_t> mask{0u};
        return mask;
    }

    static int claimSlotIndex() noexcept {
        auto& mask = slotMask();
        uint32_t cur = mask.load(std::memory_order_relaxed);
        for (;;) {
            int freeBit = 0;
            while (freeBit < 31 && ((cur & (1u << freeBit)) != 0u)) {
                ++freeBit;
            }
            const uint32_t next = cur | (1u << freeBit);
            if (mask.compare_exchange_weak(cur, next, std::memory_order_acq_rel, std::memory_order_relaxed)) {
                return freeBit;
            }
        }
    }

    static void releaseSlotIndex(int idx) noexcept {
        if (idx < 0 || idx >= 31) return;
        slotMask().fetch_and(~(1u << idx), std::memory_order_acq_rel);
    }

    std::unique_ptr<juce::MidiOutput> chordsOut_;
    std::unique_ptr<juce::MidiOutput> arpOut_;
    std::unique_ptr<juce::MidiOutput> melodyOut_;
    int slotIndex_ = -1;
#endif

    LockFreeMidiRing ring_;
    std::atomic<bool> running_{false};
};

} // namespace inessa
