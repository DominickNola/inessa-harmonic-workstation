#pragma once

#include "ArpEngine.h"
#include "ContourTable.h"
#include "HarmonyLut.h"
#include "MelodyEngine.h"
#include "NoteEventGrid.h"
#include "SatbRhythms.h"
#include "ScheduleBuffer.h"
#include "VoiceLeading.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace inessa {

// Exact 6-level expressive dynamics LUT (pp..ff) matching melodyEngine.ts
inline constexpr std::array<float, 6> kDynamicVelScale = {{
    0.40f, 0.57f, 0.77f, 1.00f, 1.19f, 1.35f
}};

inline constexpr uint8_t clampMidiNote(int n) noexcept {
    return static_cast<uint8_t>(n < 0 ? 0 : (n > 127 ? 127 : n));
}

// MIDI velocity safety contract: Note-On velocity MUST ALWAYS be >= 1 (0 means Note-Off in MIDI!)
inline constexpr uint8_t clampMidiVelocity(int v) noexcept {
    return static_cast<uint8_t>(v < 1 ? 1 : (v > 127 ? 127 : v));
}

inline uint8_t scaleVelocityByDynamic(int baseVel, uint8_t dynCode) noexcept {
    const std::size_t safeCode = (dynCode < 6u) ? static_cast<std::size_t>(dynCode) : 3u;
    const int out = static_cast<int>(std::floor(static_cast<double>(baseVel) *
                                                static_cast<double>(kDynamicVelScale[safeCode]) + 0.5));
    const int clamped = out < 18 ? 18 : (out > 127 ? 127 : out);
    return clampMidiVelocity(clamped);
}

// Live Performance Deck ENERGY macro curves (exact 1-to-1 mirror of scheduleBuffer.ts)
inline uint8_t scaleVelocityByEnergy(uint8_t vel, double energy) noexcept {
    if (std::fabs(energy - 0.5) < 0.005) return vel;
    const double mul = (energy < 0.5) ? (0.55 + energy * 0.90) : (1.0 + (energy - 0.5) * 0.70);
    const int out = static_cast<int>(std::floor(static_cast<double>(vel) * mul + 0.5));
    const int clamped = out < 18 ? 18 : (out > 127 ? 127 : out);
    return clampMidiVelocity(clamped);
}

inline double scaleGateByEnergy(double gate, double energy) noexcept {
    if (std::fabs(energy - 0.5) < 0.005) return gate;
    const double mul = (energy < 0.5) ? (0.72 + energy * 0.56) : (1.0 + (energy - 0.5) * 0.64);
    const double out = gate * mul;
    return out < 0.12 ? 0.12 : (out > 1.60 ? 1.60 : out);
}

inline int durationRatioToSixteenths(double durationRatio) noexcept {
    const double clamped = durationRatio < 0.0 ? 0.0 : (durationRatio > 1.0 ? 1.0 : durationRatio);
    const int s = static_cast<int>(std::floor(clamped * 16.0 + 0.5));
    return s < 1 ? 1 : (s > 16 ? 16 : s);
}

// Default initial 16-bar C Minor classical phrase seed matching stateMachine.ts INITIAL_DEGREES
inline constexpr std::array<uint8_t, 16> kInitialDegrees = {{
    0, 3, 1, 4, 5, 3, 4, 0, // Bars 1-8:  i -> iv -> ii° -> V7 -> VI -> iv -> V7 -> i
    0, 5, 1, 6, 0, 3, 4, 7  // Bars 9-16: i -> VI -> ii° -> vii°7 -> i -> iv -> V7 -> i'
}};

// Message / Audio Thread zero-alloc helper: populates a BinaryScheduleSlot with a 16-bar INESSA phrase
// using our bit-for-bit verified solveVoicingNumericO1 solver.
inline void populateProgressionIntoSlot(
    BinaryScheduleSlot& dst,
    int tonicPc = 0,
    bool isMajor = false,
    bool isNaturalMinor = false,
    double spread = 0.60,
    double dissonanceBase = 0.35,
    int chordsGlyphId = 1,
    int dissonanceGlyphId = 9,
    double durationRatio = 0.70,
    uint8_t dynamicCode = 3, // mf
    uint16_t version = 1,
    bool useAutoArchetype = false,
    int autoTakeCounter = 0
) noexcept {
    dst.resetDefaults();
    dst.totalBars = 16;
    dst.loopStartBar = 0;
    dst.loopEndBar = 16;
    dst.version = version;

    dst.setParam(ParamF32::Bpm, 124.0f);
    dst.setParam(ParamF32::DurationEff, static_cast<float>(durationRatio));
    dst.setParam(ParamF32::SpreadEff, static_cast<float>(spread));
    dst.setParam(ParamF32::DissonanceEff, static_cast<float>(dissonanceBase));

    dst.setCode(CodeU8::ChordsActive, 1);
    dst.setCode(CodeU8::DoubleBass, 0); // OFF
    dst.setCode(CodeU8::DynamicGlobal, dynamicCode);
    dst.setCode(CodeU8::ChordsGlyph, static_cast<uint8_t>(std::max(1, std::min(16, chordsGlyphId))));

    const uint8_t barDur16 = static_cast<uint8_t>(durationRatioToSixteenths(durationRatio));

    NumericVoicingBuffer curOut{};
    uint8_t prevNotes[6]{};
    int prevCount = 0;
    int prevDeg = -1;
    uint8_t prevChrom = CHROM_NONE;

    const double spreadDelta = spread - 0.60;
    const bool spreadModActive = std::fabs(spreadDelta) > 1e-4;

    for (int i = 0; i < 16; ++i) {
        const double rawRegTarget = sampleContour(chordsGlyphId, i);
        const double regTarget = spreadModActive
            ? std::clamp(rawRegTarget + spreadDelta * 0.70, 0.0, 1.0)
            : rawRegTarget;
        const double disTarget = computeEffectiveMod(dissonanceBase, dissonanceGlyphId, i);
        RegisterRow regRow =
            rawRegTarget > 0.66 ? RegisterRow::C4 : (rawRegTarget < 0.33 ? RegisterRow::C2 : RegisterRow::C3);
        if (spread >= 0.75) {
            regRow = rawRegTarget > 0.75 ? RegisterRow::C3 : RegisterRow::C2;
        } else if (spread <= 0.35) {
            regRow = rawRegTarget < 0.25 ? RegisterRow::C3 : RegisterRow::C4;
        }

        uint8_t degreeIdx = kInitialDegrees[static_cast<std::size_t>(i)];
        uint8_t inversionCode = INV_ROOT;
        uint8_t chromaticCode = CHROM_NONE;
        uint32_t extMask = (degreeIdx == 4 || degreeIdx == 6) ? EXT_7TH : 0u;

        if (useAutoArchetype) {
            if (const auto* arch = selectAutoArchetypeSlotO1(autoTakeCounter, i, isMajor, isNaturalMinor)) {
                degreeIdx = arch->degreeIdx;
                inversionCode = arch->inversionCode;
                chromaticCode = arch->chromaticCode;
                extMask = arch->extMask;
                if (arch->allowNinth && disTarget > 0.52) {
                    extMask |= EXT_9TH;
                }
            }
        }

        // Apply continuous DISSONANCE knob tiers cleanly (preserves exact default 0.35 behavior!)
        const bool isTonic = (chromaticCode == CHROM_NONE) && (degreeIdx == 0 || degreeIdx == 7);
        const bool isDecepSub = (chromaticCode == CHROM_NONE) && (degreeIdx == 5) && (prevDeg == 4 || prevDeg == 6);
        if (!isTonic && !isDecepSub && chromaticCode == CHROM_NONE) {
            if (dissonanceBase >= 0.48) extMask |= EXT_7TH;
            if (dissonanceBase >= 0.68 && degreeIdx != 6) extMask |= EXT_9TH;
            if (dissonanceBase >= 0.86 && degreeIdx != 6) extMask |= EXT_11TH;
        }

        solveVoicingNumericO1(
            i > 0 ? prevNotes : nullptr,
            i > 0 ? prevCount : 0,
            i > 0 ? prevDeg : -1,
            tonicPc,
            isMajor,
            isNaturalMinor,
            static_cast<int>(degreeIdx),
            regRow,
            inversionCode,
            extMask,
            spread,
            MOTION_AUTO,
            WEDGE_OFF,
            curOut,
            1,
            chromaticCode,
            i > 0 ? prevChrom : CHROM_NONE,
            false,
            regTarget
        );

        dst.barCounts[i] = curOut.count;
        dst.barDurations[i] = barDur16;
        dst.barDynamics[i] = dynamicCode;
        dst.writeBarDissonance(static_cast<std::size_t>(i), static_cast<float>(disTarget), true);
        const std::size_t base = static_cast<std::size_t>(i) * kMaxVoicesPerBar;
        for (uint8_t v = 0; v < curOut.count && v < kMaxVoicesPerBar; ++v) {
            dst.barVoices[base + v] = curOut.notes[v] & 0x7Fu;
            prevNotes[v] = curOut.notes[v];
        }
        prevCount = curOut.count;
        prevDeg = degreeIdx;
        prevChrom = chromaticCode;
    }
}

// Host transport snapshot passed into MidiTransportEngine::processBlock (POD, zero JUCE dependency)
struct HostTransportInfo {
    double sampleRate = 48000.0;
    double bpm = 120.0;
    double ppqPosition = 0.0; // Host song position in quarter notes at sample 0 of this block
    bool isPlaying = false;
    bool isLooping = false;
    double loopStartPpq = 0.0;
    double loopEndPpq = 0.0;
};

enum class MidiEventKind : uint8_t {
    NoteOff = 0,
    NoteOn = 1,
    AllNotesOffCC123 = 2
};

struct ScheduledMidiEvent {
    int sampleOffset = 0; // [0, numSamples - 1]
    MidiEventKind kind = MidiEventKind::NoteOff;
    uint8_t channel = 1;  // 1..16 (1-based)
    uint8_t data1 = 0;    // MIDI pitch (0..127) or CC 123
    uint8_t data2 = 0;    // Velocity (1..127 for NoteOn, 0 for NoteOff/CC123)
};

enum class IncomingMidiKind : uint8_t {
    NoteOn = 0,
    NoteOff = 1,
    SustainPedalCC64 = 2,
    AllNotesOffCC123 = 3
};

struct IncomingMidiEvent {
    int sampleOffset = 0; // [0, numSamples - 1]
    IncomingMidiKind kind = IncomingMidiKind::NoteOn;
    uint8_t data1 = 0;    // MIDI note (0..127)
    uint8_t data2 = 0;    // Velocity (0..127) or CC64 value (0..127)
};

/**
 * Pure C++20, Zero-Allocation, Sample-Accurate PPQ MIDI Transport Engine (Phase 2B).
 *
 * Drives all INESSA workstation layers on the real-time audio thread with ZERO heap allocations:
 *  - Ch 1: Legacy headless block chords (100% Chunk 1C SMF Track-1 parity) OR Imported/Sub-Bar Note Grids
 *  - Ch 2..5: 4-voice SATB Polyrhythms (Bass, Tenor, Alto, Soprano + 8vb/ARCO sub-bass + 6-voice extensions)
 *  - Ch 6: Chord-Gated Arpeggiator (CONTOUR + 15 Composer Profiles, 1/8, 1/16, 1/32 + Gate + Swing)
 *  - Ch 7: Composer Melody Engine (16 Composer DNA styles, 1/4/8/16B arcs) OR Custom Melody Grid
 *
 * Audio-Thread Real-Time Contract:
 *  - Wait-free O(1) read of AtomicDoubleBufferSchedule & optional FlatNoteGridPair.
 *  - Exact half-open PPQ window partitioning [winStartPpq, segEndPpq) guarantees 0-sample drift
 *    and identical event output across buffer sizes 32, 64, 512, and 2048.
 *  - Overlap-safe same-pitch Note-Off strictly before Note-On (R15 = 0).
 *  - Instant per-layer & per-SATB-voice live mute flush + CC 123 on stop, seek, and host loop wrap.
 *  - MIDI Note-On velocity strictly clamped to [1, 127].
 */
class MidiTransportEngine {
public:
    static constexpr std::size_t kMaxActiveNotes = 64;
    static constexpr int kPerformBaseNote = 36; // C1..D#2 (Ableton Push / Drum Rack 16-pad grid -> Bars 1..16)
    static constexpr int kPerformKeyCount = 16;
    static constexpr double kBeatsPerBar = 4.0;
    static constexpr double kBeatsPerSixteenth = 0.25;

    void reset() noexcept {
        for (auto& n : activeNotes_) n.active = false;
        for (auto& n : auditionActiveNotes_) n.active = false;
        for (auto& k : performKeys_) {
            k.held = false;
            k.sustainedByPedal = false;
            k.noteCount = 0;
            k.barIdx = 0;
        }
        sustainPedalDown_ = false;
        prevPerformMode_ = false;
        performHeldVoiceCount_ = 0;
        lastPerformBar_ = -1;
        auditionRemainingSamples_ = 0;
        wasPlaying_ = false;
        hasLastEndPpq_ = false;
        lastEndPpq_ = 0.0;
        prevChordsActive_ = 1;
        prevArpActive_ = 0;
        prevMelodyActive_ = 0;
        prevSatbMask_ = 0x0F;
        hasPrevMuteState_ = false;
        currentBarAtomic_.store(0, std::memory_order_relaxed);
        currentBeatAtomic_.store(1, std::memory_order_relaxed);
        currentSubTickAtomic_.store(0, std::memory_order_relaxed);
        currentBarPosAtomic_.store(0.0, std::memory_order_relaxed);
        isPlayingAtomic_.store(false, std::memory_order_relaxed);
        currentHasArpAtomic_.store(false, std::memory_order_relaxed);
        currentArpStepAtomic_.store(0, std::memory_order_relaxed);
        currentArpMidiAtomic_.store(-1, std::memory_order_relaxed);
        currentMelMidiAtomic_.store(-1, std::memory_order_relaxed);
    }

    // Message / UI Thread ONLY: wait-free live pad/key audition request (Ch 1 into Ableton Synth)
    void queueAudition(const uint8_t* notes, int count, uint8_t velocity, int durMs) noexcept {
        if (notes == nullptr || count <= 0) return;
        const uint32_t nextIdx = (auditionStagingIdx_.load(std::memory_order_relaxed) ^ 1u) & 1u;
        auto& cmd = auditionStaging_[nextIdx];
        const int clampedCount = std::min(count, static_cast<int>(kMaxVoicesPerBar));
        cmd.count = static_cast<uint8_t>(clampedCount);
        cmd.velocity = clampMidiVelocity(velocity);
        cmd.durMs = std::max(50, std::min(4000, durMs));
        for (int i = 0; i < clampedCount; ++i) {
            cmd.notes[static_cast<std::size_t>(i)] = clampMidiNote(notes[i]);
        }
        auditionStagingIdx_.store(nextIdx, std::memory_order_release);
        auditionSeq_.fetch_add(1u, std::memory_order_release);
    }

    int activeNoteCount() const noexcept {
        int count = 0;
        for (const auto& n : activeNotes_) {
            if (n.active) ++count;
        }
        for (const auto& n : auditionActiveNotes_) {
            if (n.active) ++count;
        }
        for (const auto& k : performKeys_) {
            if (k.held || k.sustainedByPedal) count += static_cast<int>(k.noteCount);
        }
        return count;
    }

    int getCurrentBar() const noexcept {
        return currentBarAtomic_.load(std::memory_order_relaxed);
    }

    int getCurrentBeat() const noexcept {
        return currentBeatAtomic_.load(std::memory_order_relaxed);
    }

    int getCurrentSubTick() const noexcept {
        return currentSubTickAtomic_.load(std::memory_order_relaxed);
    }

    double getCurrentBarPos() const noexcept {
        return currentBarPosAtomic_.load(std::memory_order_relaxed);
    }

    bool getIsPlaying() const noexcept {
        return isPlayingAtomic_.load(std::memory_order_relaxed);
    }

    bool getHasArp() const noexcept {
        return currentHasArpAtomic_.load(std::memory_order_relaxed);
    }

    int getCurrentArpStep() const noexcept {
        return currentArpStepAtomic_.load(std::memory_order_relaxed);
    }

    int getCurrentArpMidi() const noexcept {
        return currentArpMidiAtomic_.load(std::memory_order_relaxed);
    }

    int getCurrentMelMidi() const noexcept {
        return currentMelMidiAtomic_.load(std::memory_order_relaxed);
    }

    uint32_t getArpTelemetrySeq() const noexcept {
        return arpTelemetrySeq_.load(std::memory_order_acquire);
    }

    uint32_t getMelTelemetrySeq() const noexcept {
        return melTelemetrySeq_.load(std::memory_order_acquire);
    }

    uint32_t getPerformBarSeq() const noexcept {
        return performBarSeq_.load(std::memory_order_acquire);
    }

    template <typename EmitFn>
    void flushAuditionNotes(int sampleOffset, EmitFn&& emit) noexcept {
        for (auto& n : auditionActiveNotes_) {
            if (n.active) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, n.channel, n.note, 0});
                n.active = false;
            }
        }
        auditionRemainingSamples_ = 0;
    }

    template <typename EmitFn>
    void flushPerformNotes(int sampleOffset, EmitFn&& emit) noexcept {
        for (int k = 0; k < kPerformKeyCount; ++k) {
            auto& slot = performKeys_[static_cast<std::size_t>(k)];
            if (!slot.held && !slot.sustainedByPedal) continue;
            slot.held = false;
            slot.sustainedByPedal = false;
            for (uint8_t i = 0; i < slot.noteCount; ++i) {
                if (!isPerformPitchHeldByOtherKey(slot.channels[i], slot.notes[i], k)) {
                    emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, slot.channels[i], slot.notes[i], 0});
                }
            }
            slot.noteCount = 0;
        }
        sustainPedalDown_ = false;
        performHeldVoiceCount_ = 0;
        lastPerformBar_ = -1;
    }

    template <typename EmitFn>
    void flushChannelsMask(uint16_t chanBitmask1Based, int sampleOffset, EmitFn&& emit) noexcept {
        if (chanBitmask1Based == 0) return;
        for (auto& n : activeNotes_) {
            if (n.active && n.channel < 16u && ((chanBitmask1Based & (1u << n.channel)) != 0)) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, n.channel, n.note, 0});
                n.active = false;
            }
        }
    }

    // Flush all active notes + CC 123 at a given sample offset
    template <typename EmitFn>
    void flushAllNotes(int sampleOffset, EmitFn&& emit) noexcept {
        bool hadActive = false;
        uint16_t activeChMask = 0;
        for (auto& n : activeNotes_) {
            if (n.active) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, n.channel, n.note, 0});
                if (n.channel < 16u) activeChMask |= static_cast<uint16_t>(1u << n.channel);
                n.active = false;
                hadActive = true;
            }
        }
        for (auto& n : auditionActiveNotes_) {
            if (n.active) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, n.channel, n.note, 0});
                if (n.channel < 16u) activeChMask |= static_cast<uint16_t>(1u << n.channel);
                n.active = false;
                hadActive = true;
            }
        }
        if (hasAnyPerformNotes()) {
            hadActive = true;
            activeChMask |= (1u << 2) | (1u << 3) | (1u << 4) | (1u << 5);
            flushPerformNotes(sampleOffset, emit);
        }
        auditionRemainingSamples_ = 0;
        if (hadActive || wasPlaying_) {
            activeChMask |= (1u << 1); // Always emit CC 123 on Ch 1 (Chunk 1C contract)
            for (uint8_t ch = 1; ch <= 7; ++ch) {
                if ((activeChMask & (1u << ch)) != 0) {
                    emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::AllNotesOffCC123, ch, 123, 0});
                }
            }
        }
    }

    template <typename EmitFn>
    void processBlock(
        const AtomicDoubleBufferSchedule& schedule,
        const HostTransportInfo& transport,
        int numSamples,
        EmitFn&& emit,
        const FlatNoteGridPair* grids = nullptr,
        const IncomingMidiEvent* incomingMidi = nullptr,
        int incomingMidiCount = 0,
        bool performMode = false
    ) noexcept {
        if (numSamples <= 0) return;

        // 0. Service live UI pad/key audition commands cleanly (even while DAW transport is stopped!)
        processAuditionQueue(transport.sampleRate > 0.0 ? transport.sampleRate : 48000.0, numSamples, emit);

        // 1. Wait-free atomic acquire of consistent L1-cache schedule slot (ONCE per block)
        const BinaryScheduleSlot& slot = schedule.acquireReadSlot();

        // 2. Transport stopped -> release sequencer notes cleanly, while ALWAYS allowing live MIDI Perform jamming!
        if (!transport.isPlaying || transport.sampleRate <= 0.0 || transport.bpm <= 0.0) {
            bool hadTransportActive = false;
            uint16_t activeChMask = 0;
            for (auto& n : activeNotes_) {
                if (n.active) {
                    emit(ScheduledMidiEvent{0, MidiEventKind::NoteOff, n.channel, n.note, 0});
                    if (n.channel < 16u) activeChMask |= static_cast<uint16_t>(1u << n.channel);
                    n.active = false;
                    hadTransportActive = true;
                }
            }
            if (hadTransportActive || wasPlaying_) {
                activeChMask |= (1u << 1);
                for (uint8_t ch = 1; ch <= 7; ++ch) {
                    if ((activeChMask & (1u << ch)) != 0) {
                        emit(ScheduledMidiEvent{0, MidiEventKind::AllNotesOffCC123, ch, 123, 0});
                    }
                }
            }
            wasPlaying_ = false;
            hasLastEndPpq_ = false;
            hasPrevMuteState_ = false;
            prevPerformMode_ = performMode;
            isPlayingAtomic_.store(false, std::memory_order_relaxed);
            currentHasArpAtomic_.store(false, std::memory_order_relaxed);
            currentArpMidiAtomic_.store(-1, std::memory_order_relaxed);
            currentMelMidiAtomic_.store(-1, std::memory_order_relaxed);

            if (incomingMidi != nullptr && incomingMidiCount > 0) {
                processIncomingPerformMidi(slot, incomingMidi, incomingMidiCount, numSamples, emit);
            }
            return;
        }

        // 3. Handle Perform Mode transitions cleanly (0 stuck notes when toggling live!)
        if (performMode) {
            if (!prevPerformMode_) {
                // Entering Perform Mode while playing: release sequencer Ch 1..5 & Ch 7 (keep Ch 6 Arp live!)
                flushChannelsMask((1u << 1) | (1u << 2) | (1u << 3) | (1u << 4) | (1u << 5) | (1u << 7), 0, emit);
                currentMelMidiAtomic_.store(-1, std::memory_order_relaxed);
            }
            prevPerformMode_ = true;

            if (incomingMidi != nullptr && incomingMidiCount > 0) {
                processIncomingPerformMidi(slot, incomingMidi, incomingMidiCount, numSamples, emit);
            }
        } else {
            if (prevPerformMode_ || hasAnyPerformNotes()) {
                flushPerformNotes(0, emit);
            }
            prevPerformMode_ = false;
        }

        // 4. Instant zero-stuck-note live mute flush when CHD, ARP, MEL, or an individual SATB voice mutes
        const uint8_t curChdOn = slot.getCode(CodeU8::ChordsActive);
        const uint8_t curArpOn = slot.getCode(CodeU8::ArpActive);
        const uint8_t curMelOn = slot.getCode(CodeU8::MelodyActive);
        const uint8_t curSatbMask = computeSatbActiveMask(slot);

        if (hasPrevMuteState_) {
            uint16_t muteChanMask = 0;
            if (!performMode && prevChordsActive_ != 0 && curChdOn == 0) {
                muteChanMask |= (1u << 1) | (1u << 2) | (1u << 3) | (1u << 4) | (1u << 5);
            }
            if (prevArpActive_ != 0 && curArpOn == 0) {
                muteChanMask |= (1u << 6);
                currentHasArpAtomic_.store(false, std::memory_order_relaxed);
                currentArpMidiAtomic_.store(-1, std::memory_order_relaxed);
            }
            if (!performMode && prevMelodyActive_ != 0 && curMelOn == 0) {
                muteChanMask |= (1u << 7);
                currentMelMidiAtomic_.store(-1, std::memory_order_relaxed);
            }
            if (!performMode) {
                const uint8_t droppedSatb = static_cast<uint8_t>(prevSatbMask_ & ~curSatbMask);
                if (droppedSatb != 0) {
                    for (int v = 0; v < 4; ++v) {
                        if ((droppedSatb & (1u << v)) != 0) {
                            muteChanMask |= static_cast<uint16_t>(1u << (v + 2)); // Ch 2..5
                        }
                    }
                }
            }
            if (muteChanMask != 0) {
                flushChannelsMask(muteChanMask, 0, emit);
            }
        }
        prevChordsActive_ = curChdOn;
        prevArpActive_ = curArpOn;
        prevMelodyActive_ = curMelOn;
        prevSatbMask_ = curSatbMask;
        hasPrevMuteState_ = true;

        if (!performMode && curChdOn == 0 && curArpOn == 0 && curMelOn == 0) {
            if (activeNoteCount() > 0) {
                flushAllNotes(0, emit);
            }
        }

        const double ppqPerSample = transport.bpm / (60.0 * transport.sampleRate);
        const double blockStartPpq = transport.ppqPosition;
        const double blockPpqLen = static_cast<double>(numSamples) * ppqPerSample;
        const double blockEndPpq = blockStartPpq + blockPpqLen;

        // 5. Detect discontinuous seek or inter-block host loop jump
        double winStartPpq = blockStartPpq;
        if (wasPlaying_ && hasLastEndPpq_) {
            const double jumpTol = std::max(2.0 * ppqPerSample, 1e-4);
            const double diff = std::fabs(blockStartPpq - lastEndPpq_);
            if (diff > jumpTol) {
                if (performMode) {
                    flushChannelsMask((1u << 6), 0, emit);
                } else {
                    flushAllNotes(0, emit);
                }
                winStartPpq = blockStartPpq;
            } else {
                winStartPpq = lastEndPpq_;
            }
        }

        wasPlaying_ = true;
        isPlayingAtomic_.store(true, std::memory_order_relaxed);

        // 6. Handle intra-block host loop wrap cleanly by splitting into two sample-accurate segments
        const bool hostLoopValid =
            transport.isLooping &&
            (transport.loopEndPpq > transport.loopStartPpq + 1e-6);

        if (hostLoopValid &&
            winStartPpq < transport.loopEndPpq &&
            blockEndPpq > transport.loopEndPpq + 1e-12) {
            const double firstPpqLen = transport.loopEndPpq - blockStartPpq;
            int splitSample = static_cast<int>(std::floor(firstPpqLen / ppqPerSample + 1e-9));
            if (splitSample < 0) splitSample = 0;
            if (splitSample > numSamples) splitSample = numSamples;

            if (splitSample > 0) {
                processSegment(slot, grids, performMode, 0, splitSample, blockStartPpq, winStartPpq, transport.loopEndPpq, ppqPerSample, emit);
            }

            const int flushSample = std::min(splitSample, numSamples - 1);
            if (performMode) {
                flushChannelsMask((1u << 6), flushSample, emit);
            } else {
                flushAllNotes(flushSample, emit);
            }

            const int remSamples = numSamples - splitSample;
            if (remSamples > 0) {
                const double seg2StartPpq = transport.loopStartPpq;
                const double seg2EndPpq = seg2StartPpq + static_cast<double>(remSamples) * ppqPerSample;
                processSegment(slot, grids, performMode, splitSample, remSamples, seg2StartPpq, seg2StartPpq, seg2EndPpq, ppqPerSample, emit);
                lastEndPpq_ = seg2EndPpq;
            } else {
                lastEndPpq_ = transport.loopStartPpq;
            }
            hasLastEndPpq_ = true;
            updateTelemetry(slot, lastEndPpq_, performMode);
            return;
        }

        // Normal single contiguous segment
        processSegment(slot, grids, performMode, 0, numSamples, blockStartPpq, winStartPpq, blockEndPpq, ppqPerSample, emit);
        lastEndPpq_ = blockEndPpq;
        hasLastEndPpq_ = true;
        updateTelemetry(slot, blockStartPpq, performMode);
    }

private:
    struct ActiveNote {
        uint8_t note = 0;
        uint8_t channel = 1;
        double endPpq = 0.0;
        bool active = false;
    };

    static uint8_t computeSatbActiveMask(const BinaryScheduleSlot& slot) noexcept {
        uint8_t m = 0;
        if (slot.getCode(CodeU8::BassPattern) != static_cast<uint8_t>(BassPatternCode::Off)) m |= 1u;
        if (slot.getCode(CodeU8::TenorPattern) != static_cast<uint8_t>(TenorPatternCode::Off)) m |= 2u;
        if (slot.getCode(CodeU8::AltoPattern) != static_cast<uint8_t>(AltoPatternCode::Off)) m |= 4u;
        if (slot.getCode(CodeU8::SopranoActive) != 0u) m |= 8u;
        return m;
    }

    static int ppqToSampleOffset(
        double eventPpq,
        double segStartPpq,
        double ppqPerSample,
        int segStartSample,
        int segLen
    ) noexcept {
        if (segLen <= 1) return segStartSample;
        const double raw = (eventPpq - segStartPpq) / ppqPerSample;
        int rel = static_cast<int>(std::floor(raw + 1e-9));
        if (rel < 0) rel = 0;
        if (rel >= segLen) rel = segLen - 1;
        return segStartSample + rel;
    }

    static int mapToPhraseBar(const BinaryScheduleSlot& slot, int64_t absBar) noexcept {
        const int totalBars = std::max(1, std::min(static_cast<int>(kMaxBars), static_cast<int>(slot.totalBars)));
        const int loopStart = std::max(0, std::min(totalBars - 1, static_cast<int>(slot.loopStartBar)));
        const int loopEnd = std::max(loopStart + 1, std::min(totalBars, static_cast<int>(slot.loopEndBar)));
        const int loopLen = std::max(1, loopEnd - loopStart);
        int64_t rel = (absBar - static_cast<int64_t>(loopStart)) % static_cast<int64_t>(loopLen);
        if (rel < 0) rel += static_cast<int64_t>(loopLen);
        return loopStart + static_cast<int>(rel);
    }

    struct PerformKeySlot {
        bool held = false;
        bool sustainedByPedal = false;
        int barIdx = 0;
        uint8_t notes[kMaxVoicesPerBar + 1]{};    // Up to 6 voices + optional 8vb double-bass
        uint8_t channels[kMaxVoicesPerBar + 1]{}; // Ch 2=Bass, 3=Tenor, 4=Alto, 5=Soprano
        uint8_t noteCount = 0;
    };

    bool hasAnyPerformNotes() const noexcept {
        for (const auto& k : performKeys_) {
            if (k.held || k.sustainedByPedal) return true;
        }
        return false;
    }

    bool isPerformPitchHeldByOtherKey(uint8_t ch, uint8_t pitch, int excludeKey) const noexcept {
        for (int k = 0; k < kPerformKeyCount; ++k) {
            if (k == excludeKey) continue;
            const auto& slot = performKeys_[static_cast<std::size_t>(k)];
            if (!slot.held && !slot.sustainedByPedal) continue;
            for (uint8_t i = 0; i < slot.noteCount; ++i) {
                if (slot.channels[i] == ch && slot.notes[i] == pitch) return true;
            }
        }
        return false;
    }

    void refreshPerformHeldVoices(const BinaryScheduleSlot& slot) noexcept {
        int activeKey = -1;
        if (lastPerformBar_ >= 0) {
            for (int k = 0; k < kPerformKeyCount; ++k) {
                const auto& pk = performKeys_[static_cast<std::size_t>(k)];
                if ((pk.held || pk.sustainedByPedal) && pk.barIdx == lastPerformBar_) {
                    activeKey = k;
                    break;
                }
            }
        }
        if (activeKey < 0) {
            for (int k = kPerformKeyCount - 1; k >= 0; --k) {
                const auto& pk = performKeys_[static_cast<std::size_t>(k)];
                if (pk.held || pk.sustainedByPedal) {
                    activeKey = k;
                    break;
                }
            }
        }
        if (activeKey < 0) {
            performHeldVoiceCount_ = 0;
            lastPerformBar_ = -1;
            return;
        }
        const int barIdx = performKeys_[static_cast<std::size_t>(activeKey)].barIdx;
        lastPerformBar_ = barIdx;
        const int vc = std::min<int>(slot.barCounts[barIdx], static_cast<int>(kMaxVoicesPerBar));
        performHeldVoiceCount_ = vc;
        for (int i = 0; i < vc; ++i) {
            performHeldVoices_[i] = slot.voiceAt(static_cast<std::size_t>(barIdx), static_cast<std::size_t>(i));
        }
    }

    template <typename EmitFn>
    void releasePerformKey(int keyIdx, int sampleOffset, EmitFn&& emit, bool ignoreSustain) noexcept {
        if (keyIdx < 0 || keyIdx >= kPerformKeyCount) return;
        auto& pk = performKeys_[static_cast<std::size_t>(keyIdx)];
        if (!pk.held && !(ignoreSustain && pk.sustainedByPedal)) return;
        pk.held = false;
        if (!ignoreSustain && sustainPedalDown_) {
            pk.sustainedByPedal = true;
            return;
        }
        pk.sustainedByPedal = false;
        for (uint8_t i = 0; i < pk.noteCount; ++i) {
            if (!isPerformPitchHeldByOtherKey(pk.channels[i], pk.notes[i], keyIdx)) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, pk.channels[i], pk.notes[i], 0});
            }
        }
        pk.noteCount = 0;
    }

    static uint8_t performVoiceChannel(int voiceIdx, int voiceCount) noexcept {
        if (voiceIdx <= 0) return 2u; // Bass -> Ch 2
        if (voiceCount == 2) return 5u; // Outer Soprano -> Ch 5
        if (voiceCount == 3) return (voiceIdx == 1) ? 3u : 5u; // B, T, S
        if (voiceIdx == 1) return 3u; // Tenor -> Ch 3
        if (voiceIdx == 2) return 4u; // Alto -> Ch 4
        return 5u;                    // Soprano & upper extensions -> Ch 5
    }

    template <typename EmitFn>
    void processIncomingPerformMidi(
        const BinaryScheduleSlot& slot,
        const IncomingMidiEvent* events,
        int count,
        int numSamples,
        EmitFn&& emit
    ) noexcept {
        const int totalBars = std::max(1, std::min(static_cast<int>(kMaxBars), static_cast<int>(slot.totalBars)));
        const bool doubleBassOn = (slot.getCode(CodeU8::DoubleBass) != 0u);

        for (int idx = 0; idx < count; ++idx) {
            const auto& ev = events[idx];
            const int sampleOff = std::max(0, std::min(numSamples - 1, ev.sampleOffset));

            if (ev.kind == IncomingMidiKind::AllNotesOffCC123) {
                flushPerformNotes(sampleOff, emit);
                continue;
            }
            if (ev.kind == IncomingMidiKind::SustainPedalCC64) {
                const bool down = (ev.data2 >= 64u);
                if (sustainPedalDown_ && !down) {
                    sustainPedalDown_ = false;
                    for (int k = 0; k < kPerformKeyCount; ++k) {
                        if (performKeys_[static_cast<std::size_t>(k)].sustainedByPedal) {
                            releasePerformKey(k, sampleOff, emit, true);
                        }
                    }
                    refreshPerformHeldVoices(slot);
                } else {
                    sustainPedalDown_ = down;
                }
                continue;
            }

            const bool isNoteOff = (ev.kind == IncomingMidiKind::NoteOff) ||
                                   (ev.kind == IncomingMidiKind::NoteOn && ev.data2 == 0u);
            if (ev.data1 < static_cast<uint8_t>(kPerformBaseNote) ||
                ev.data1 >= static_cast<uint8_t>(kPerformBaseNote + kPerformKeyCount)) {
                continue;
            }
            const int keyIdx = static_cast<int>(ev.data1) - kPerformBaseNote;

            if (isNoteOff) {
                releasePerformKey(keyIdx, sampleOff, emit, false);
                refreshPerformHeldVoices(slot);
                continue;
            }

            // Trigger Bar (keyIdx % totalBars) with exact played velocity & hold-to-sustain
            releasePerformKey(keyIdx, sampleOff, emit, true);

            const int barIdx = keyIdx % totalBars;
            const int vCount = std::min<int>(slot.barCounts[barIdx], static_cast<int>(kMaxVoicesPerBar));
            if (vCount <= 0) {
                refreshPerformHeldVoices(slot);
                continue;
            }

            const uint8_t playedVel = clampMidiVelocity(ev.data2);
            auto& pk = performKeys_[static_cast<std::size_t>(keyIdx)];
            pk.held = true;
            pk.sustainedByPedal = false;
            pk.barIdx = barIdx;
            pk.noteCount = 0;

            auto addPerformVoice = [&](uint8_t ch, uint8_t pitch) noexcept {
                if (pk.noteCount >= kMaxVoicesPerBar + 1) return;
                const uint8_t safePitch = clampMidiNote(pitch);
                // Avoid duplicate pitch inside same chord
                for (uint8_t j = 0; j < pk.noteCount; ++j) {
                    if (pk.channels[j] == ch && pk.notes[j] == safePitch) return;
                }
                // Overlap-safe retrigger if another held key shares this exact (ch, pitch)
                if (isPerformPitchHeldByOtherKey(ch, safePitch, keyIdx)) {
                    emit(ScheduledMidiEvent{sampleOff, MidiEventKind::NoteOff, ch, safePitch, 0});
                }
                pk.channels[pk.noteCount] = ch;
                pk.notes[pk.noteCount] = safePitch;
                ++pk.noteCount;
                emit(ScheduledMidiEvent{sampleOff, MidiEventKind::NoteOn, ch, safePitch, playedVel});
            };

            const uint8_t bassNote = slot.voiceAt(static_cast<std::size_t>(barIdx), 0u);
            if (doubleBassOn && bassNote >= 36u) {
                addPerformVoice(2u, static_cast<uint8_t>(bassNote - 12u));
            }
            for (int v = 0; v < vCount; ++v) {
                const uint8_t pitch = slot.voiceAt(static_cast<std::size_t>(barIdx), static_cast<std::size_t>(v));
                addPerformVoice(performVoiceChannel(v, vCount), pitch);
            }

            lastPerformBar_ = barIdx;
            refreshPerformHeldVoices(slot);
            currentBarAtomic_.store(barIdx, std::memory_order_relaxed);
            currentBeatAtomic_.store(1, std::memory_order_relaxed);
            currentSubTickAtomic_.store(0, std::memory_order_relaxed);
            currentBarPosAtomic_.store(static_cast<double>(barIdx), std::memory_order_relaxed);
            performBarSeq_.fetch_add(1u, std::memory_order_release);
        }
    }

    void updateTelemetry(const BinaryScheduleSlot& slot, double ppq, bool performMode) noexcept {
        if (performMode && lastPerformBar_ >= 0) {
            currentBarAtomic_.store(lastPerformBar_, std::memory_order_relaxed);
            currentBeatAtomic_.store(1, std::memory_order_relaxed);
            currentSubTickAtomic_.store(0, std::memory_order_relaxed);
            currentBarPosAtomic_.store(static_cast<double>(lastPerformBar_), std::memory_order_relaxed);
            return;
        }
        if (ppq < 0.0) {
            currentBarAtomic_.store(0, std::memory_order_relaxed);
            currentBeatAtomic_.store(1, std::memory_order_relaxed);
            currentSubTickAtomic_.store(0, std::memory_order_relaxed);
            currentBarPosAtomic_.store(0.0, std::memory_order_relaxed);
            return;
        }
        const int64_t absBar = static_cast<int64_t>(std::floor(ppq / kBeatsPerBar));
        const int mappedBar = mapToPhraseBar(slot, absBar);
        const double beatInBar = ppq - static_cast<double>(absBar) * kBeatsPerBar; // 0..4
        const int beat1 = std::max(1, std::min(4, static_cast<int>(std::floor(beatInBar)) + 1));
        const double beatFrac = beatInBar - std::floor(beatInBar);
        const int subTick = std::max(0, std::min(99, static_cast<int>(std::floor(beatFrac * 100.0))));
        const double barPos = static_cast<double>(mappedBar) + (beatInBar / kBeatsPerBar);

        currentBarAtomic_.store(mappedBar, std::memory_order_relaxed);
        currentBeatAtomic_.store(beat1, std::memory_order_relaxed);
        currentSubTickAtomic_.store(subTick, std::memory_order_relaxed);
        currentBarPosAtomic_.store(barPos, std::memory_order_relaxed);
    }

    struct AuditionCommand {
        uint8_t notes[kMaxVoicesPerBar]{};
        uint8_t count = 0;
        uint8_t velocity = 92;
        int durMs = 400;
    };

    template <typename EmitFn>
    void processAuditionQueue(double sampleRate, int numSamples, EmitFn&& emit) noexcept {
        const uint32_t seq = auditionSeq_.load(std::memory_order_acquire);
        if (seq != appliedAuditionSeq_) {
            appliedAuditionSeq_ = seq;
            flushAuditionNotes(0, emit);
            const uint32_t idx = auditionStagingIdx_.load(std::memory_order_acquire) & 1u;
            const AuditionCommand cmd = auditionStaging_[idx];
            const int durSamples = std::max(
                64,
                static_cast<int>(std::llround((static_cast<double>(cmd.durMs) * 0.001) * sampleRate))
            );
            for (uint8_t i = 0; i < cmd.count && i < kMaxVoicesPerBar; ++i) {
                const uint8_t pitch = clampMidiNote(cmd.notes[i]);
                auditionActiveNotes_[i] = ActiveNote{pitch, 1, 0.0, true};
                emit(ScheduledMidiEvent{0, MidiEventKind::NoteOn, 1, pitch, clampMidiVelocity(cmd.velocity)});
            }
            auditionRemainingSamples_ = durSamples;
        }

        if (auditionRemainingSamples_ > 0) {
            if (auditionRemainingSamples_ <= numSamples) {
                const int offSample = std::max(0, std::min(numSamples - 1, auditionRemainingSamples_ - 1));
                flushAuditionNotes(offSample, emit);
            } else {
                auditionRemainingSamples_ -= numSamples;
            }
        }
    }

    template <typename EmitFn>
    void expireNotesUpTo(
        double cutoffPpq,
        bool inclusive,
        double segStartPpq,
        double ppqPerSample,
        int segStartSample,
        int segLen,
        EmitFn&& emit
    ) noexcept {
        for (auto& n : activeNotes_) {
            if (!n.active) continue;
            const bool shouldEnd = inclusive ? (n.endPpq <= cutoffPpq + 1e-12) : (n.endPpq < cutoffPpq);
            if (shouldEnd) {
                const int offSample = ppqToSampleOffset(n.endPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                emit(ScheduledMidiEvent{offSample, MidiEventKind::NoteOff, n.channel, n.note, 0});
                n.active = false;
            }
        }
    }

    template <typename EmitFn>
    void triggerNoteOn(
        uint8_t channel,
        uint8_t pitch,
        uint8_t velocity,
        double endPpq,
        int sampleOffset,
        EmitFn&& emit
    ) noexcept {
        const uint8_t safePitch = clampMidiNote(pitch);
        const uint8_t safeVel = clampMidiVelocity(velocity);

        // Overlap-safe same-pitch guard (R15 = 0): terminate any active note on same pitch BEFORE Note-On!
        int freeIdx = -1;
        for (std::size_t i = 0; i < kMaxActiveNotes; ++i) {
            auto& n = activeNotes_[i];
            if (n.active && n.channel == channel && n.note == safePitch) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, n.channel, n.note, 0});
                n.endPpq = endPpq;
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOn, channel, safePitch, safeVel});
                return;
            }
            if (!n.active && freeIdx < 0) {
                freeIdx = static_cast<int>(i);
            }
        }

        // If active table were ever completely full, steal the earliest-ending note cleanly with Note-Off first
        if (freeIdx < 0) {
            std::size_t earliest = 0;
            for (std::size_t i = 1; i < kMaxActiveNotes; ++i) {
                if (activeNotes_[i].endPpq < activeNotes_[earliest].endPpq) {
                    earliest = i;
                }
            }
            emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff,
                                    activeNotes_[earliest].channel, activeNotes_[earliest].note, 0});
            freeIdx = static_cast<int>(earliest);
        }

        activeNotes_[static_cast<std::size_t>(freeIdx)] = ActiveNote{safePitch, channel, endPpq, true};
        emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOn, channel, safePitch, safeVel});
    }

    template <typename EmitFn>
    void processLegacyBlockSegment(
        const BinaryScheduleSlot& slot,
        int segStartSample,
        int segLen,
        double segStartPpq,
        double winStartPpq,
        double segEndPpq,
        double ppqPerSample,
        EmitFn&& emit
    ) noexcept {
        const bool chordsActive = (slot.getCode(CodeU8::ChordsActive) != 0);
        const bool doubleBassOn = (slot.getCode(CodeU8::DoubleBass) != 0);
        const uint8_t globalDyn = slot.getCode(CodeU8::DynamicGlobal);
        const int globalDur16 = durationRatioToSixteenths(static_cast<double>(slot.getParam(ParamF32::DurationEff)));

        const int64_t firstBar = std::max<int64_t>(0, static_cast<int64_t>(std::ceil(winStartPpq / kBeatsPerBar - 1e-12)));
        const int64_t lastBar = static_cast<int64_t>(std::floor(segEndPpq / kBeatsPerBar));

        for (int64_t absBar = firstBar; absBar <= lastBar; ++absBar) {
            const double onPpq = static_cast<double>(absBar) * kBeatsPerBar;
            if (onPpq < winStartPpq || onPpq >= segEndPpq) continue;

            expireNotesUpTo(onPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
            if (!chordsActive) continue;

            const int phraseBar = mapToPhraseBar(slot, absBar);
            const uint8_t vCount = std::min<uint8_t>(slot.barCounts[phraseBar], static_cast<uint8_t>(kMaxVoicesPerBar));
            if (vCount == 0) continue;

            const int dur16 = (slot.barDurations[phraseBar] > 0)
                ? static_cast<int>(slot.barDurations[phraseBar])
                : globalDur16;
            const double durPpq = std::max(kBeatsPerSixteenth, static_cast<double>(dur16) * kBeatsPerSixteenth);
            const double endPpq = onPpq + durPpq;

            const uint8_t dynCode = (slot.barDynamics[phraseBar] != 255u)
                ? slot.barDynamics[phraseBar]
                : globalDyn;
            const uint8_t vel = scaleVelocityByDynamic(92, dynCode);

            const int onSample = ppqToSampleOffset(onPpq, segStartPpq, ppqPerSample, segStartSample, segLen);

            const uint8_t bassNote = slot.voiceAt(static_cast<std::size_t>(phraseBar), 0);
            if (doubleBassOn && bassNote >= 36) {
                const uint8_t subNote = static_cast<uint8_t>(bassNote - 12);
                bool alreadyInChord = false;
                for (uint8_t v = 0; v < vCount; ++v) {
                    if (slot.voiceAt(static_cast<std::size_t>(phraseBar), v) == subNote) {
                        alreadyInChord = true;
                        break;
                    }
                }
                if (!alreadyInChord) {
                    triggerNoteOn(1, subNote, vel, endPpq, onSample, emit);
                }
            }

            for (uint8_t v = 0; v < vCount; ++v) {
                const uint8_t pitch = slot.voiceAt(static_cast<std::size_t>(phraseBar), v);
                triggerNoteOn(1, pitch, vel, endPpq, onSample, emit);
            }
        }

        expireNotesUpTo(segEndPpq, false, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
    }

    template <typename EmitFn>
    void processSegment(
        const BinaryScheduleSlot& slot,
        const FlatNoteGridPair* grids,
        bool performArpOnly,
        int segStartSample,
        int segLen,
        double segStartPpq,
        double winStartPpq,
        double segEndPpq,
        double ppqPerSample,
        EmitFn&& emit
    ) noexcept {
        if (segLen <= 0 || segEndPpq <= winStartPpq) return;

        // Preserve 100% bit-for-bit Chunk 1C SMF Track-1 parity for headless Phase 1 slots
        const bool isLegacyBlockChordMode =
            !performArpOnly &&
            (slot.getCode(CodeU8::ScaleMaskLo) == 0u &&
             slot.getCode(CodeU8::ScaleMaskHi) == 0u &&
             slot.getCode(CodeU8::SopranoHold) == 0u &&
             slot.getCode(CodeU8::SopranoActive) == 0u &&
             slot.getCode(CodeU8::BassPattern) == 0u &&
             slot.getCode(CodeU8::TenorPattern) == 0u &&
             slot.getCode(CodeU8::AltoPattern) == 0u &&
             slot.getCode(CodeU8::ArpActive) == 0u &&
             slot.getCode(CodeU8::MelodyActive) == 0u &&
             (grids == nullptr || (!grids->imported.hasAny && !grids->customMelody.hasAny)));

        if (isLegacyBlockChordMode) {
            processLegacyBlockSegment(slot, segStartSample, segLen, segStartPpq, winStartPpq, segEndPpq, ppqPerSample, emit);
            return;
        }

        const bool chordsActive = !performArpOnly && (slot.getCode(CodeU8::ChordsActive) != 0u);
        const bool arpActive = (slot.getCode(CodeU8::ArpActive) != 0u);
        const bool melodyActive = !performArpOnly && (slot.getCode(CodeU8::MelodyActive) != 0u);
        if (performArpOnly && !arpActive) {
            expireNotesUpTo(segEndPpq, false, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
            return;
        }
        const uint8_t bassCode = slot.getCode(CodeU8::BassPattern);
        const uint8_t tenorCode = slot.getCode(CodeU8::TenorPattern);
        const uint8_t altoCode = slot.getCode(CodeU8::AltoPattern);
        const bool sopranoHold = (slot.getCode(CodeU8::SopranoHold) != 0u);
        const uint8_t doubleBassCode = slot.getCode(CodeU8::DoubleBass);
        const uint8_t arpComposer = slot.getCode(CodeU8::ArpComposer);
        const int arpGlyph = std::max(1, std::min(16, static_cast<int>(slot.getCode(CodeU8::ArpGlyph))));
        const uint8_t arpRateCode = slot.getCode(CodeU8::ArpRate);
        const uint8_t globalDyn = slot.getCode(CodeU8::DynamicGlobal);
        const uint8_t packedMel = slot.getCode(CodeU8::MelodyMotion);
        const uint8_t melMotionCode = packedMel & 0x0Fu;
        const uint8_t melArcCode = (packedMel >> 4u) & 0x03u;
        const int melArcBars = (melArcCode == 3u) ? 1 : (melArcCode == 2u ? 16 : (melArcCode == 1u ? 8 : 4));
        const int chordsGlyph = std::max(1, std::min(16, static_cast<int>(slot.getCode(CodeU8::ChordsGlyph))));
        const uint16_t scaleMask = static_cast<uint16_t>(
            static_cast<uint16_t>(slot.getCode(CodeU8::ScaleMaskLo)) |
            (static_cast<uint16_t>(slot.getCode(CodeU8::ScaleMaskHi)) << 8u)
        );
        const uint8_t melComposer = slot.getCode(CodeU8::MelodyComposer);
        const int keyInfoCode = static_cast<int>(slot.getCode(CodeU8::KeyInfo));

        const double globalDurEff = static_cast<double>(slot.getParam(ParamF32::DurationEff));
        const double spreadEff = static_cast<double>(slot.getParam(ParamF32::SpreadEff));
        const float globalDisEff = slot.getParam(ParamF32::DissonanceEff);
        const double perfEnergy = slot.readPerfEnergy();
        const double arpGate = scaleGateByEnergy(
            std::clamp(static_cast<double>(slot.getParam(ParamF32::ArpGate)), 0.05, 1.50),
            perfEnergy
        );
        const double arpSwing = std::clamp(static_cast<double>(slot.getParam(ParamF32::ArpSwing)), 0.0, 1.0);

        const int totalBars = std::max(1, std::min(static_cast<int>(kMaxBars), static_cast<int>(slot.totalBars)));
        const int loopStartBar = std::max(0, std::min(totalBars - 1, static_cast<int>(slot.loopStartBar)));
        const int loopEndBar = std::max(loopStartBar + 1, std::min(totalBars, static_cast<int>(slot.loopEndBar)));

        const bool hasImportedGrid = (grids != nullptr && grids->imported.hasAny);
        const bool hasCustomMelGrid = (grids != nullptr && grids->customMelody.hasAny);

        // Scan all candidate 16th-note subdivisions whose on-grid, swung, 1/32, or subFrac events
        // could possibly land inside [winStartPpq, segEndPpq). Every individual event is gated by
        // exact [winStartPpq, segEndPpq) membership -> 0-sample drift across all buffer sizes!
        const int64_t firstSubdiv = std::max<int64_t>(
            0,
            static_cast<int64_t>(std::floor((winStartPpq - 0.50) / kBeatsPerSixteenth))
        );
        const int64_t lastSubdiv = static_cast<int64_t>(std::floor(segEndPpq / kBeatsPerSixteenth));

        for (int64_t absSubdiv = firstSubdiv; absSubdiv <= lastSubdiv; ++absSubdiv) {
            const double subPpq = static_cast<double>(absSubdiv) * kBeatsPerSixteenth;
            if (subPpq + 0.48 < winStartPpq || subPpq >= segEndPpq) continue;

            const int64_t absBar = absSubdiv >> 4;
            const int subdivInBar = static_cast<int>(absSubdiv & 15);
            const double swingPpq = ((subdivInBar & 1) == 1) ? (kBeatsPerSixteenth * arpSwing * 0.65) : 0.0;
            const double swungPpq = subPpq + swingPpq;
            const bool swungInWindow = (swungPpq >= winStartPpq && swungPpq < segEndPpq);

            const int phraseBar = mapToPhraseBar(slot, absBar);
            const int prevBarIdx = (phraseBar > loopStartBar) ? (phraseBar - 1) : (loopEndBar - 1);
            const int nextBarIdx = (phraseBar + 1 >= loopEndBar) ? loopStartBar : (phraseBar + 1);

            const uint8_t* voicingPtr = &slot.barVoices[static_cast<std::size_t>(phraseBar) * kMaxVoicesPerBar];
            const int voicingCount = std::min<int>(slot.barCounts[phraseBar], static_cast<int>(kMaxVoicesPerBar));
            const uint8_t nextBarBassMidi = (slot.barCounts[nextBarIdx] > 0)
                ? slot.voiceAt(static_cast<std::size_t>(nextBarIdx), 0)
                : 48u;

            const uint8_t barDynRaw = slot.barDynamics[phraseBar];
            const uint8_t dynCode = (barDynRaw < 6u) ? barDynRaw : globalDyn;
            const uint8_t lockedDur16 = slot.barDurations[phraseBar];
            const double barDurRatio = (lockedDur16 > 0u)
                ? (static_cast<double>(lockedDur16) / 16.0)
                : globalDurEff;
            const double barDisEff = static_cast<double>(
                slot.readBarDissonance(static_cast<std::size_t>(phraseBar), globalDisEff)
            );

            // Resolve active sustaining sub-bar / cross-bar chord cluster once (shared by SATB, ARP & Melody, 0 allocs!)
            double sustainingRem16 = 0.0;
            const int sustainingClusterCount = hasImportedGrid
                ? grids->imported.extractSustainingCluster(slot, phraseBar, subdivInBar, sustainingBuf_, &sustainingRem16)
                : 0;

            // 1. CHORDS: Exact Timed Imported/HR Grid (Ch 1) OR 4-Voice SATB Polyrhythms (Ch 2..5, including Sub-Bar Groove!)
            if (chordsActive) {
                if (slot.barHasNoteEvents[phraseBar] == 1u && hasImportedGrid) {
                    const int slotIdx = phraseBar * 16 + subdivInBar;
                    const uint8_t nEv = grids->imported.countAt(slotIdx);
                    const bool hasOnset = (nEv > 0u);
                    double onsetMaxDur16 = 0.0;
                    uint8_t onsetLowestMidi = 127u;
                    if (hasOnset) {
                        for (uint8_t i = 0; i < nEv; ++i) {
                            const auto& ev = grids->imported.eventAt(slotIdx, i);
                            if (static_cast<double>(ev.durSixteenths) > onsetMaxDur16) {
                                onsetMaxDur16 = static_cast<double>(ev.durSixteenths);
                            }
                            if (ev.midi < onsetLowestMidi) {
                                onsetLowestMidi = ev.midi;
                            }
                        }
                    }

                    if (isSatbPatternCustomized(bassCode, tenorCode, altoCode, sopranoHold)) {
                        // Chunk 3B: Live SATB Polyrhythm Groove tracking every sub-bar HR chord & Drop Breath!
                        if (swungInWindow && sustainingClusterCount > 0) {
                            const double onsetHold16 = hasOnset ? onsetMaxDur16 : sustainingRem16;
                            evaluateSatbOverSubBarZeroAlloc(
                                subdivInBar,
                                sustainingBuf_,
                                sustainingClusterCount,
                                nextBarBassMidi,
                                bassCode,
                                tenorCode,
                                altoCode,
                                sopranoHold,
                                doubleBassCode,
                                hasOnset,
                                onsetHold16,
                                sustainingRem16,
                                satbScratch_
                            );
                            if (satbScratch_.count > 0 || (sopranoHold && hasOnset && sustainingClusterCount >= 6)) {
                                expireNotesUpTo(swungPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
                                const int onSample = ppqToSampleOffset(swungPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                                for (int eIdx = 0; eIdx < satbScratch_.count; ++eIdx) {
                                    const auto& sev = satbScratch_.slots[eIdx];
                                    const double durPpq = std::max(0.0625, sev.durSixteenths * kBeatsPerSixteenth);
                                    const uint8_t scaledVel = scaleVelocityByEnergy(scaleVelocityByDynamic(sev.velocity, dynCode), perfEnergy);
                                    for (uint8_t nIdx = 0; nIdx < sev.noteCount; ++nIdx) {
                                        triggerNoteOn(sev.midiChannel, sev.notes[nIdx], scaledVel, swungPpq + durPpq, onSample, emit);
                                    }
                                    if (sev.triggerArco == 1u && sev.noteCount > 0u) {
                                        const uint8_t arcoNote = (sev.notes[0] >= 36u)
                                            ? static_cast<uint8_t>(sev.notes[0] - 12u)
                                            : sev.notes[0];
                                        if (arcoNote != sev.notes[0]) {
                                            triggerNoteOn(sev.midiChannel, arcoNote, scaledVel, swungPpq + durPpq * 1.12, onSample, emit);
                                        }
                                    }
                                }
                                if (sopranoHold && hasOnset && sustainingClusterCount >= 6) {
                                    const double clampedOnset = onsetHold16 < 0.5 ? 0.5 : (onsetHold16 > 32.0 ? 32.0 : onsetHold16);
                                    const double sopDurPpq = std::max(0.0625, clampedOnset * kBeatsPerSixteenth);
                                    const uint8_t sopVel = scaleVelocityByEnergy(scaleVelocityByDynamic(92, dynCode), perfEnergy);
                                    triggerNoteOn(5, sustainingBuf_[5], sopVel, swungPpq + sopDurPpq, onSample, emit);
                                }
                            }
                        }
                    } else {
                        // Verbatim timed HR / imported MIDI notes (exact HOUSE stabs, TECHNO rolls, PUSH &4 ties, HALF-TM holds)
                        for (uint8_t i = 0; i < nEv; ++i) {
                            const auto& ev = grids->imported.eventAt(slotIdx, i);
                            const double evPpq = subPpq + static_cast<double>(ev.subFrac) * kBeatsPerSixteenth;
                            if (evPpq < winStartPpq || evPpq >= segEndPpq) continue;

                            expireNotesUpTo(evPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
                            const double durPpq = std::max(0.0625, static_cast<double>(ev.durSixteenths) * kBeatsPerSixteenth);
                            const uint8_t scaledVel = scaleVelocityByEnergy(scaleVelocityByDynamic(ev.velocity, dynCode), perfEnergy);
                            const int onSample = ppqToSampleOffset(evPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                            triggerNoteOn(1, ev.midi, scaledVel, evPpq + durPpq, onSample, emit);
                        }

                        // Optional Double Bass (8VB / ARCO) synchronized strictly to harmonic cluster onsets!
                        if (hasOnset && onsetLowestMidi < 127u && doubleBassCode != 0u && swungInWindow) {
                            expireNotesUpTo(swungPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
                            const uint8_t subNote = (onsetLowestMidi >= 36u)
                                ? static_cast<uint8_t>(onsetLowestMidi - 12u)
                                : onsetLowestMidi;
                            const uint8_t subVel = scaleVelocityByEnergy(scaleVelocityByDynamic(86, dynCode), perfEnergy);
                            const double subDurPpq = std::max(0.125, onsetMaxDur16 * kBeatsPerSixteenth);
                            const int onSample = ppqToSampleOffset(swungPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                            triggerNoteOn(2, subNote, subVel, swungPpq + subDurPpq, onSample, emit);
                        }
                    }
                } else if (swungInWindow) {
                    evaluateSatbSubdivZeroAlloc(
                        subdivInBar,
                        voicingPtr,
                        voicingCount,
                        nextBarBassMidi,
                        bassCode,
                        tenorCode,
                        altoCode,
                        sopranoHold,
                        doubleBassCode,
                        barDurRatio,
                        satbScratch_
                    );
                    if (satbScratch_.count > 0) {
                        expireNotesUpTo(swungPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
                        const int onSample = ppqToSampleOffset(swungPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                        for (int eIdx = 0; eIdx < satbScratch_.count; ++eIdx) {
                            const auto& sev = satbScratch_.slots[eIdx];
                            const double durPpq = std::max(0.125, sev.durSixteenths * kBeatsPerSixteenth);
                            const uint8_t scaledVel = scaleVelocityByEnergy(scaleVelocityByDynamic(sev.velocity, dynCode), perfEnergy);
                            for (uint8_t nIdx = 0; nIdx < sev.noteCount; ++nIdx) {
                                triggerNoteOn(sev.midiChannel, sev.notes[nIdx], scaledVel, swungPpq + durPpq, onSample, emit);
                            }
                            if (sev.triggerArco == 1u && sev.noteCount > 0u) {
                                const uint8_t arcoNote = (sev.notes[0] >= 36u)
                                    ? static_cast<uint8_t>(sev.notes[0] - 12u)
                                    : sev.notes[0];
                                if (arcoNote != sev.notes[0]) {
                                    triggerNoteOn(sev.midiChannel, arcoNote, scaledVel, swungPpq + durPpq * 1.12, onSample, emit);
                                }
                            }
                        }
                        if (sopranoHold && subdivInBar == 0 && voicingCount >= 6) {
                            const double sopDurPpq = std::max(0.125, static_cast<double>(durationRatioToSixteenths(barDurRatio)) * kBeatsPerSixteenth);
                            const uint8_t sopVel = scaleVelocityByEnergy(scaleVelocityByDynamic(92, dynCode), perfEnergy);
                            triggerNoteOn(5, voicingPtr[5], sopVel, swungPpq + sopDurPpq, onSample, emit);
                        }
                    }
                }
            }

            // 2. CHORD-GATED ARPEGGIATOR ENGINE (Ch 6; 1/8, 1/16, 1/32 + Gate + Swing)
            if (arpActive) {
                const bool shouldFireArp = (arpRateCode == 0u) ? ((subdivInBar & 1) == 0) : true;
                if (shouldFireArp) {
                    bool arpGateOpen = false;
                    const uint8_t* arpVoices = voicingPtr;
                    int arpVoiceCount = voicingCount;

                    if (performArpOnly) {
                        if (performHeldVoiceCount_ > 0) {
                            arpGateOpen = true;
                            arpVoices = performHeldVoices_;
                            arpVoiceCount = performHeldVoiceCount_;
                        }
                    } else if (slot.barHasNoteEvents[phraseBar] == 1u) {
                        if (sustainingClusterCount > 0) {
                            arpGateOpen = true;
                            arpVoices = sustainingBuf_;
                            arpVoiceCount = sustainingClusterCount;
                        }
                    } else if (voicingCount > 0) {
                        const int barHold16 = durationRatioToSixteenths(barDurRatio);
                        arpGateOpen = (subdivInBar < barHold16);
                    } else if (sustainingClusterCount > 0) {
                        arpGateOpen = true;
                        arpVoices = sustainingBuf_;
                        arpVoiceCount = sustainingClusterCount;
                    }

                    const int stepsToFire = (arpRateCode == 2u) ? 2 : 1;
                    const double baseStepPpq = (arpRateCode == 0u)
                        ? (kBeatsPerSixteenth * 2.0)
                        : (arpRateCode == 2u ? (kBeatsPerSixteenth * 0.5) : kBeatsPerSixteenth);
                    const double stepDurPpq = baseStepPpq * arpGate;

                    for (int sub = 0; sub < stepsToFire; ++sub) {
                        const double arpPpq = swungPpq + static_cast<double>(sub) * (kBeatsPerSixteenth * 0.5);
                        if (arpPpq < winStartPpq || arpPpq >= segEndPpq) continue;

                        const int stepIdx = (arpRateCode == 0u)
                            ? static_cast<int>((absSubdiv >> 1) & 15)
                            : (arpRateCode == 2u
                                ? static_cast<int>((absSubdiv * 2 + sub) & 15)
                                : static_cast<int>(absSubdiv & 15));

                        if (arpGateOpen && arpVoiceCount > 0) {
                            evaluateArpStepZeroAlloc(
                                arpVoices,
                                arpVoiceCount,
                                arpComposer,
                                arpGlyph,
                                stepIdx,
                                spreadEff,
                                barDisEff,
                                arpScratch_
                            );
                            if (arpScratch_.midi >= 0) {
                                expireNotesUpTo(arpPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
                                const double effDurPpq = std::max(0.03125, stepDurPpq * arpScratch_.gateMul);
                                const uint8_t scaledArpVel = scaleVelocityByEnergy(scaleVelocityByDynamic(arpScratch_.velocity, dynCode), perfEnergy);
                                const int onSample = ppqToSampleOffset(arpPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                                triggerNoteOn(6, static_cast<uint8_t>(arpScratch_.midi), scaledArpVel, arpPpq + effDurPpq, onSample, emit);
                            }
                            currentHasArpAtomic_.store(true, std::memory_order_relaxed);
                            currentArpStepAtomic_.store(stepIdx, std::memory_order_relaxed);
                            currentArpMidiAtomic_.store(arpScratch_.midi >= 0 ? arpScratch_.midi : -1, std::memory_order_relaxed);
                            arpTelemetrySeq_.fetch_add(1u, std::memory_order_release);
                        } else {
                            currentHasArpAtomic_.store(true, std::memory_order_relaxed);
                            currentArpStepAtomic_.store(stepIdx, std::memory_order_relaxed);
                            currentArpMidiAtomic_.store(-1, std::memory_order_relaxed);
                            arpTelemetrySeq_.fetch_add(1u, std::memory_order_release);
                        }
                    }
                }
            }

            // 3. COMPOSER MELODY ENGINE OR COPY-ON-EDIT CUSTOM MELODY (Ch 7)
            if (melodyActive) {
                if (slot.barCustomMelody[phraseBar] == 1u) {
                    if (hasCustomMelGrid) {
                        const int slotIdx = phraseBar * 16 + subdivInBar;
                        const uint8_t nEv = grids->customMelody.countAt(slotIdx);
                        for (uint8_t i = 0; i < nEv; ++i) {
                            const auto& ev = grids->customMelody.eventAt(slotIdx, i);
                            const double melPpq = swungPpq + static_cast<double>(ev.subFrac) * kBeatsPerSixteenth;
                            if (melPpq < winStartPpq || melPpq >= segEndPpq) continue;

                            expireNotesUpTo(melPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
                            const double melDurPpq = std::max(0.0625, static_cast<double>(ev.durSixteenths) * kBeatsPerSixteenth);
                            const int onSample = ppqToSampleOffset(melPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                            const uint8_t scaledMelVel = scaleVelocityByEnergy(ev.velocity, perfEnergy);
                            triggerNoteOn(7, ev.midi, scaledMelVel, melPpq + melDurPpq, onSample, emit);
                            currentMelMidiAtomic_.store(static_cast<int>(ev.midi), std::memory_order_relaxed);
                            melTelemetrySeq_.fetch_add(1u, std::memory_order_release);
                        }
                    }
                } else if (swungInWindow && (voicingCount > 0 || sustainingClusterCount > 0)) {
                    const uint8_t* activeMelVoicing = voicingPtr;
                    int activeMelCount = voicingCount;
                    if (slot.barHasNoteEvents[phraseBar] == 1u || voicingCount == 0) {
                        if (sustainingClusterCount > 0) {
                            activeMelVoicing = sustainingBuf_;
                            activeMelCount = sustainingClusterCount;
                        } else {
                            activeMelCount = 0;
                        }
                    }
                    if (activeMelCount > 0) {
                        const int prevCount = std::min<int>(slot.barCounts[prevBarIdx], static_cast<int>(kMaxVoicesPerBar));
                        const int nextCount = std::min<int>(slot.barCounts[nextBarIdx], static_cast<int>(kMaxVoicesPerBar));
                        const uint8_t* prevPtr = (prevCount > 0)
                            ? &slot.barVoices[static_cast<std::size_t>(prevBarIdx) * kMaxVoicesPerBar]
                            : nullptr;
                        const uint8_t* nextPtr = (nextCount > 0)
                            ? &slot.barVoices[static_cast<std::size_t>(nextBarIdx) * kMaxVoicesPerBar]
                            : nullptr;

                        evaluateMelodySubdivZeroAlloc(
                            phraseBar,
                            subdivInBar,
                            activeMelVoicing,
                            activeMelCount,
                            prevPtr,
                            prevCount,
                            nextPtr,
                            nextCount,
                            melComposer,
                            melMotionCode,
                            melArcBars,
                            chordsGlyph,
                            scaleMask,
                            barDurRatio,
                            barDisEff,
                            dynCode,
                            melodyScratch_,
                            keyInfoCode
                        );

                        if (melodyScratch_.midi >= 0) {
                            expireNotesUpTo(swungPpq, true, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
                            const double melDurPpq = std::max(0.0625, melodyScratch_.durSixteenths * kBeatsPerSixteenth);
                            const int onSample = ppqToSampleOffset(swungPpq, segStartPpq, ppqPerSample, segStartSample, segLen);
                            const uint8_t scaledMelVel = scaleVelocityByEnergy(melodyScratch_.velocity, perfEnergy);
                            triggerNoteOn(7, static_cast<uint8_t>(melodyScratch_.midi), scaledMelVel, swungPpq + melDurPpq, onSample, emit);
                            currentMelMidiAtomic_.store(melodyScratch_.midi, std::memory_order_relaxed);
                            melTelemetrySeq_.fetch_add(1u, std::memory_order_release);
                        }
                    }
                }
            }
        }

        // Expire any active notes whose endPpq falls inside this segment [winStartPpq, segEndPpq)
        expireNotesUpTo(segEndPpq, false, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
    }

    std::array<ActiveNote, kMaxActiveNotes> activeNotes_{};
    std::array<ActiveNote, kMaxVoicesPerBar> auditionActiveNotes_{};
    std::array<PerformKeySlot, kPerformKeyCount> performKeys_{};
    uint8_t performHeldVoices_[kMaxVoicesPerBar]{};
    int performHeldVoiceCount_ = 0;
    int lastPerformBar_ = -1;
    bool sustainPedalDown_ = false;
    bool prevPerformMode_ = false;

    AuditionCommand auditionStaging_[2]{};
    std::atomic<uint32_t> auditionStagingIdx_{0};
    std::atomic<uint32_t> auditionSeq_{0};
    uint32_t appliedAuditionSeq_ = 0;
    int auditionRemainingSamples_ = 0;

    // Preallocated zero-heap real-time evaluation scratch structs
    SatbScratchBlock satbScratch_{};
    ArpStepOut arpScratch_{};
    MelodyStepOut melodyScratch_{};
    uint8_t sustainingBuf_[kMaxVoicesPerBar]{};

    // Live per-layer & per-SATB-voice mute tracking
    uint8_t prevChordsActive_ = 1;
    uint8_t prevArpActive_ = 0;
    uint8_t prevMelodyActive_ = 0;
    uint8_t prevSatbMask_ = 0x0F;
    bool hasPrevMuteState_ = false;

    bool wasPlaying_ = false;
    bool hasLastEndPpq_ = false;
    double lastEndPpq_ = 0.0;

    std::atomic<int> currentBarAtomic_{0};
    std::atomic<int> currentBeatAtomic_{1};
    std::atomic<int> currentSubTickAtomic_{0};
    std::atomic<double> currentBarPosAtomic_{0.0};
    std::atomic<bool> isPlayingAtomic_{false};

    std::atomic<bool> currentHasArpAtomic_{false};
    std::atomic<int> currentArpStepAtomic_{0};
    std::atomic<int> currentArpMidiAtomic_{-1};
    std::atomic<int> currentMelMidiAtomic_{-1};
    std::atomic<uint32_t> arpTelemetrySeq_{0};
    std::atomic<uint32_t> melTelemetrySeq_{0};
    std::atomic<uint32_t> performBarSeq_{0};
};

} // namespace inessa
