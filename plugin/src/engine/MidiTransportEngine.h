#pragma once

#include "ContourTable.h"
#include "HarmonyLut.h"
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

/**
 * Pure C++20, Zero-Allocation, Sample-Accurate PPQ MIDI Transport Engine.
 *
 * Audio-Thread Real-Time Contract:
 *  - Wait-free O(1) read of AtomicDoubleBufferSchedule (zero mutexes, zero heap allocations).
 *  - Exact half-open PPQ window partitioning [winStartPpq, segEndPpq) guarantees 0-sample drift
 *    and identical event output across buffer sizes 32, 64, 512, and 2048.
 *  - Overlap-safe same-pitch Note-Off strictly before Note-On (R15 = 0).
 *  - Explicit Note-Offs + CC 123 (All Notes Off) on stop, seek/jump, and host loop wrap.
 *  - MIDI Note-On velocity strictly clamped to [1, 127].
 */
class MidiTransportEngine {
public:
    static constexpr std::size_t kMaxActiveNotes = 32;
    static constexpr double kBeatsPerBar = 4.0;
    static constexpr double kBeatsPerSixteenth = 0.25;

    void reset() noexcept {
        for (auto& n : activeNotes_) n.active = false;
        for (auto& n : auditionActiveNotes_) n.active = false;
        auditionRemainingSamples_ = 0;
        wasPlaying_ = false;
        hasLastEndPpq_ = false;
        lastEndPpq_ = 0.0;
        currentBarAtomic_.store(0, std::memory_order_relaxed);
        currentBeatAtomic_.store(1, std::memory_order_relaxed);
        currentSubTickAtomic_.store(0, std::memory_order_relaxed);
        currentBarPosAtomic_.store(0.0, std::memory_order_relaxed);
        isPlayingAtomic_.store(false, std::memory_order_relaxed);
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

    // Flush all active notes + CC 123 at a given sample offset
    template <typename EmitFn>
    void flushAllNotes(int sampleOffset, EmitFn&& emit) noexcept {
        bool hadActive = false;
        for (auto& n : activeNotes_) {
            if (n.active) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, n.channel, n.note, 0});
                n.active = false;
                hadActive = true;
            }
        }
        for (auto& n : auditionActiveNotes_) {
            if (n.active) {
                emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::NoteOff, n.channel, n.note, 0});
                n.active = false;
                hadActive = true;
            }
        }
        auditionRemainingSamples_ = 0;
        if (hadActive || wasPlaying_) {
            emit(ScheduledMidiEvent{sampleOffset, MidiEventKind::AllNotesOffCC123, 1, 123, 0});
        }
    }

    template <typename EmitFn>
    void processBlock(
        const AtomicDoubleBufferSchedule& schedule,
        const HostTransportInfo& transport,
        int numSamples,
        EmitFn&& emit
    ) noexcept {
        if (numSamples <= 0) return;

        // 0. Service live UI pad/key audition commands cleanly (even while DAW transport is stopped!)
        processAuditionQueue(transport.sampleRate > 0.0 ? transport.sampleRate : 48000.0, numSamples, emit);

        // 1. Wait-free atomic acquire of consistent L1-cache schedule slot (ONCE per block)
        const BinaryScheduleSlot& slot = schedule.acquireReadSlot();

        // 2. Transport stopped -> immediate Note-Offs + CC 123 for transport notes at sample 0
        if (!transport.isPlaying || transport.sampleRate <= 0.0 || transport.bpm <= 0.0) {
            bool hadTransportActive = false;
            for (auto& n : activeNotes_) {
                if (n.active) {
                    emit(ScheduledMidiEvent{0, MidiEventKind::NoteOff, n.channel, n.note, 0});
                    n.active = false;
                    hadTransportActive = true;
                }
            }
            if (hadTransportActive || wasPlaying_) {
                emit(ScheduledMidiEvent{0, MidiEventKind::AllNotesOffCC123, 1, 123, 0});
            }
            wasPlaying_ = false;
            hasLastEndPpq_ = false;
            isPlayingAtomic_.store(false, std::memory_order_relaxed);
            return;
        }

        // 3. Chords muted -> cleanly release any ringing notes without advancing stale voices
        if (slot.getCode(CodeU8::ChordsActive) == 0) {
            if (activeNoteCount() > 0) {
                flushAllNotes(0, emit);
            }
        }

        const double ppqPerSample = transport.bpm / (60.0 * transport.sampleRate);
        const double blockStartPpq = transport.ppqPosition;
        const double blockPpqLen = static_cast<double>(numSamples) * ppqPerSample;
        const double blockEndPpq = blockStartPpq + blockPpqLen;

        // 4. Detect discontinuous seek or inter-block host loop jump
        double winStartPpq = blockStartPpq;
        if (wasPlaying_ && hasLastEndPpq_) {
            const double jumpTol = std::max(2.0 * ppqPerSample, 1e-4);
            const double diff = std::fabs(blockStartPpq - lastEndPpq_);
            if (diff > jumpTol) {
                // Seek or host loop wrap between blocks -> flush all active notes + CC 123 at sample 0
                flushAllNotes(0, emit);
                winStartPpq = blockStartPpq;
            } else {
                // Contiguous playback: partition real line seamlessly from exact previous block end!
                winStartPpq = lastEndPpq_;
            }
        }

        wasPlaying_ = true;
        isPlayingAtomic_.store(true, std::memory_order_relaxed);

        // 5. Handle intra-block host loop wrap cleanly by splitting into two sample-accurate segments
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
                processSegment(slot, 0, splitSample, blockStartPpq, winStartPpq, transport.loopEndPpq, ppqPerSample, emit);
            }

            // Flush at exact loop wrap sample before restarting at loopStartPpq
            const int flushSample = std::min(splitSample, numSamples - 1);
            flushAllNotes(flushSample, emit);

            const int remSamples = numSamples - splitSample;
            if (remSamples > 0) {
                const double seg2StartPpq = transport.loopStartPpq;
                const double seg2EndPpq = seg2StartPpq + static_cast<double>(remSamples) * ppqPerSample;
                processSegment(slot, splitSample, remSamples, seg2StartPpq, seg2StartPpq, seg2EndPpq, ppqPerSample, emit);
                lastEndPpq_ = seg2EndPpq;
            } else {
                lastEndPpq_ = transport.loopStartPpq;
            }
            hasLastEndPpq_ = true;
            updateTelemetry(slot, lastEndPpq_);
            return;
        }

        // Normal single contiguous segment
        processSegment(slot, 0, numSamples, blockStartPpq, winStartPpq, blockEndPpq, ppqPerSample, emit);
        lastEndPpq_ = blockEndPpq;
        hasLastEndPpq_ = true;
        updateTelemetry(slot, blockStartPpq);
    }

private:
    struct ActiveNote {
        uint8_t note = 0;
        uint8_t channel = 1;
        double endPpq = 0.0;
        bool active = false;
    };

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

    void updateTelemetry(const BinaryScheduleSlot& slot, double ppq) noexcept {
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
    void processSegment(
        const BinaryScheduleSlot& slot,
        int segStartSample,
        int segLen,
        double segStartPpq,
        double winStartPpq,
        double segEndPpq,
        double ppqPerSample,
        EmitFn&& emit
    ) noexcept {
        if (segLen <= 0 || segEndPpq <= winStartPpq) return;

        const bool chordsActive = (slot.getCode(CodeU8::ChordsActive) != 0);
        const bool doubleBassOn = (slot.getCode(CodeU8::DoubleBass) != 0);
        const uint8_t globalDyn = slot.getCode(CodeU8::DynamicGlobal);
        const int globalDur16 = durationRatioToSixteenths(static_cast<double>(slot.getParam(ParamF32::DurationEff)));

        // Find all bar downbeats (absBar * 4.0 PPQ) falling inside half-open [winStartPpq, segEndPpq)
        const int64_t firstBar = std::max<int64_t>(0, static_cast<int64_t>(std::ceil(winStartPpq / kBeatsPerBar - 1e-12)));
        const int64_t lastBar = static_cast<int64_t>(std::floor(segEndPpq / kBeatsPerBar));

        for (int64_t absBar = firstBar; absBar <= lastBar; ++absBar) {
            const double onPpq = static_cast<double>(absBar) * kBeatsPerBar;
            if (onPpq < winStartPpq || onPpq >= segEndPpq) continue;

            // 1. Strictly emit any Note-Offs ending at or before this bar onset FIRST!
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

            // Optional 8vb double-bass sub note (matching midiExport.ts Track 1)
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

            // Trigger all chord voices on MIDI Ch 1
            for (uint8_t v = 0; v < vCount; ++v) {
                const uint8_t pitch = slot.voiceAt(static_cast<std::size_t>(phraseBar), v);
                triggerNoteOn(1, pitch, vel, endPpq, onSample, emit);
            }
        }

        // 2. Expire any active notes whose endPpq falls inside this segment [winStartPpq, segEndPpq)
        expireNotesUpTo(segEndPpq, false, segStartPpq, ppqPerSample, segStartSample, segLen, emit);
    }

    std::array<ActiveNote, kMaxActiveNotes> activeNotes_{};
    std::array<ActiveNote, kMaxVoicesPerBar> auditionActiveNotes_{};
    AuditionCommand auditionStaging_[2]{};
    std::atomic<uint32_t> auditionStagingIdx_{0};
    std::atomic<uint32_t> auditionSeq_{0};
    uint32_t appliedAuditionSeq_ = 0;
    int auditionRemainingSamples_ = 0;

    bool wasPlaying_ = false;
    bool hasLastEndPpq_ = false;
    double lastEndPpq_ = 0.0;

    std::atomic<int> currentBarAtomic_{0};
    std::atomic<int> currentBeatAtomic_{1};
    std::atomic<int> currentSubTickAtomic_{0};
    std::atomic<double> currentBarPosAtomic_{0.0};
    std::atomic<bool> isPlayingAtomic_{false};
};

} // namespace inessa
