#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace inessa {

// Numeric SATB pattern codes (exact 1-to-1 match with satbRhythms.ts)
enum class BassPatternCode : uint8_t {
    Pedal = 0,
    Octave = 1,
    Habanera = 2,
    Ostinato = 3,
    Walk = 4,
    Off = 5
};

enum class TenorPatternCode : uint8_t {
    Sustain = 0,
    Stride = 1,
    Pulse = 2,
    Alberti = 3,
    Off = 4
};

enum class AltoPatternCode : uint8_t {
    Sustain = 0,
    Offbeat = 1,
    Counter = 2,
    Tremolo = 3,
    Off = 4
};

enum class DoubleBassCode : uint8_t {
    Off = 0,
    Oct8vb = 1,
    Arco = 2
};

struct SatbVoiceScratchSlot {
    uint8_t midiChannel = 2; // 1-based MIDI channel: 2=B, 3=T, 4=A, 5=S
    uint8_t notes[3]{};      // Up to 3 notes (e.g. bass+8vb, or 5th/6th extension with soprano)
    uint8_t noteCount = 0;
    double durSixteenths = 4.0;
    uint8_t velocity = 90;
    uint8_t triggerArco = 0; // 0 | 1
};

struct SatbScratchBlock {
    SatbVoiceScratchSlot slots[4]{};
    int count = 0; // 0..4 active voice events on this 16th subdiv
};

inline int satbDurationRatioToSixteenths(double durationRatio) noexcept {
    const double clamped = durationRatio < 0.0 ? 0.0 : (durationRatio > 1.0 ? 1.0 : durationRatio);
    const int s = static_cast<int>(std::floor(clamped * 16.0 + 0.5));
    return s < 1 ? 1 : (s > 16 ? 16 : s);
}

namespace satb_detail {

inline void emit1(SatbScratchBlock& out, uint8_t ch1Based, uint8_t n0, double dur, uint8_t vel, uint8_t arco = 0) noexcept {
    if (out.count >= 4) return;
    auto& s = out.slots[out.count++];
    s.midiChannel = ch1Based;
    s.notes[0] = n0;
    s.noteCount = 1;
    s.durSixteenths = dur;
    s.velocity = vel;
    s.triggerArco = arco;
}

inline void emit2(SatbScratchBlock& out, uint8_t ch1Based, uint8_t n0, uint8_t n1, double dur, uint8_t vel, uint8_t arco = 0) noexcept {
    if (out.count >= 4) return;
    auto& s = out.slots[out.count++];
    s.midiChannel = ch1Based;
    s.notes[0] = n0;
    s.notes[1] = n1;
    s.noteCount = (n0 == n1) ? 1 : 2;
    s.durSixteenths = dur;
    s.velocity = vel;
    s.triggerArco = arco;
}

inline void emit3(SatbScratchBlock& out, uint8_t ch1Based, uint8_t n0, uint8_t n1, uint8_t n2, double dur, uint8_t vel) noexcept {
    if (out.count >= 4) return;
    auto& s = out.slots[out.count++];
    s.midiChannel = ch1Based;
    s.notes[0] = n0;
    s.notes[1] = n1;
    s.notes[2] = n2;
    s.noteCount = 3;
    s.durSixteenths = dur;
    s.velocity = vel;
    s.triggerArco = 0;
}

inline void emitBassWithSub(
    SatbScratchBlock& out,
    uint8_t doubleBassCode,
    uint8_t note,
    double dur,
    uint8_t vel,
    uint8_t arcoFlag
) noexcept {
    if (doubleBassCode == static_cast<uint8_t>(DoubleBassCode::Oct8vb)) {
        const uint8_t low = (note >= 36) ? static_cast<uint8_t>(note - 12) : note;
        emit2(out, 2, low, note, dur, vel, arcoFlag);
    } else {
        emit1(out, 2, note, dur, vel, arcoFlag);
    }
}

} // namespace satb_detail

/**
 * Zero-Allocation O(1) 4-Voice SATB Register Rhythm Evaluator.
 * Direct C++20 mirror of evaluateSatbSubdivZeroAlloc() in src/engine/satbRhythms.ts.
 * Emits 1-based MIDI channels: 2=Bass, 3=Tenor, 4=Alto, 5=Soprano.
 */
inline void evaluateSatbSubdivZeroAlloc(
    int subdiv,
    const uint8_t* voicingMidi,
    int voicingCount,
    uint8_t nextBarBassMidi,
    uint8_t bassCode,
    uint8_t tenorCode,
    uint8_t altoCode,
    bool sopranoHoldActive,
    uint8_t doubleBassCode,
    double durationRatio,
    SatbScratchBlock& out
) noexcept {
    using namespace satb_detail;

    out.count = 0;
    if (voicingMidi == nullptr || voicingCount <= 0) return;

    const int sub = subdiv & 15;
    const uint8_t bass  = voicingMidi[0];
    const uint8_t tenor = voicingMidi[voicingCount > 1 ? 1 : 0];
    const uint8_t alto  = voicingMidi[voicingCount > 2 ? 2 : voicingCount - 1];
    const uint8_t sop   = voicingMidi[voicingCount - 1];
    const uint8_t sub8vb = (bass >= 36) ? static_cast<uint8_t>(bass - 12) : bass;

    const int barHold16 = satbDurationRatioToSixteenths(durationRatio);
    const double bassHold16 = (barHold16 <= 2) ? static_cast<double>(barHold16) : static_cast<double>(barHold16) * 1.04;
    const uint8_t isArco = (doubleBassCode == static_cast<uint8_t>(DoubleBassCode::Arco)) ? 1u : 0u;

    // 1. BASS (Ch 2)
    if (bassCode != static_cast<uint8_t>(BassPatternCode::Off)) {
        if (bassCode == static_cast<uint8_t>(BassPatternCode::Pedal)) {
            if (sub == 0) emitBassWithSub(out, doubleBassCode, bass, bassHold16, 92, isArco);
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Octave)) {
            if ((sub & 1) == 0) {
                const bool isLow = (sub & 3) == 0;
                emit1(out, 2, isLow ? sub8vb : bass, isLow ? 1.85 : 1.55, isLow ? 96 : 80, sub == 0 ? isArco : 0);
            }
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Habanera)) {
            const uint8_t fifth = (static_cast<int>(tenor) < static_cast<int>(bass) + 7)
                ? tenor
                : static_cast<uint8_t>(std::min(127, static_cast<int>(bass) + 7));
            if (sub == 0)       emitBassWithSub(out, doubleBassCode, bass, 5.4, 98, isArco);
            else if (sub == 6)  emit1(out, 2, fifth, 1.8, 82, 0);
            else if (sub == 8)  emit1(out, 2, bass, 3.4, 90, 0);
            else if (sub == 12) emit1(out, 2, fifth, 3.2, 84, 0);
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Ostinato)) {
            if ((sub & 1) == 0) {
                const bool accented = (sub == 0 || sub == 6 || sub == 12);
                if (accented) {
                    emitBassWithSub(out, doubleBassCode, bass, 1.6, 100, sub == 0 ? isArco : 0);
                } else {
                    emit1(out, 2, sub8vb, 1.2, 76, sub == 8 ? isArco : 0);
                }
            }
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Walk)) {
            if (sub == 0) {
                emitBassWithSub(out, doubleBassCode, bass, 3.7, 94, isArco);
            } else if (sub == 4) {
                const int step2 = (static_cast<int>(tenor) - 12 >= static_cast<int>(bass))
                    ? (static_cast<int>(tenor) - 12)
                    : (static_cast<int>(bass) + 3);
                emit1(out, 2, static_cast<uint8_t>(std::max(28, std::min(127, step2))), 3.6, 82, 0);
            } else if (sub == 8) {
                const int step3 = static_cast<int>(bass) + 7;
                emit1(out, 2, static_cast<uint8_t>(std::max(28, std::min(127, step3))), 3.6, 86, 0);
            } else if (sub == 12) {
                const int dir = (nextBarBassMidi >= bass) ? -1 : 1;
                const int approach = std::max(26, std::min(58, static_cast<int>(nextBarBassMidi) + dir));
                emit1(out, 2, static_cast<uint8_t>(approach), 3.6, 88, 0);
            }
        }
    }

    // 2. TENOR (Ch 3)
    if (tenorCode != static_cast<uint8_t>(TenorPatternCode::Off)) {
        if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Sustain)) {
            if (sub == 0) emit1(out, 3, tenor, static_cast<double>(barHold16), 78);
        } else if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Stride)) {
            if (sub == 4 || sub == 12) emit1(out, 3, tenor, 3.1, 82);
        } else if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Pulse)) {
            if ((sub & 3) == 0) emit1(out, 3, tenor, 2.8, (sub == 0 || sub == 8) ? 82 : 70);
        } else if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Alberti)) {
            if ((sub & 1) == 0) {
                const uint8_t n = ((sub & 3) == 0)
                    ? tenor
                    : (static_cast<int>(alto) < static_cast<int>(tenor) + 4
                        ? alto
                        : static_cast<uint8_t>(std::min(127, static_cast<int>(tenor) + 4)));
                emit1(out, 3, n, 1.65, 74);
            }
        }
    }

    // 3. ALTO (Ch 4)
    if (altoCode != static_cast<uint8_t>(AltoPatternCode::Off)) {
        if (altoCode == static_cast<uint8_t>(AltoPatternCode::Sustain)) {
            if (sub == 0) emit1(out, 4, alto, static_cast<double>(barHold16), 78);
        } else if (altoCode == static_cast<uint8_t>(AltoPatternCode::Offbeat)) {
            if ((sub & 3) == 2) emit1(out, 4, alto, 1.8, 76);
        } else if (altoCode == static_cast<uint8_t>(AltoPatternCode::Counter)) {
            if (sub == 4 || sub == 10) emit1(out, 4, alto, 4.5, 80);
        } else if (altoCode == static_cast<uint8_t>(AltoPatternCode::Tremolo)) {
            if ((sub & 1) == 0) emit1(out, 4, ((sub & 3) == 0) ? alto : tenor, 1.75, 72);
        }
    }

    // 4. SOPRANO HOLD (Ch 5; CONTOUR/COMPOSERS run on dedicated Arp engine Ch 6)
    if (sopranoHoldActive && sub == 0) {
        if (voicingCount >= 5) {
            emit2(out, 5, voicingMidi[3], voicingMidi[4], static_cast<double>(barHold16), 92);
        } else {
            emit1(out, 5, sop, static_cast<double>(barHold16), 92);
        }
    }
}

/**
 * True whenever the user has engaged any rhythmic SATB pattern (`HABANERA`, `WALK`, `ALBERTI`,
 * `OFFBEAT`, `COMBO`, etc.) OR muted/changed any voice away from straight block-chord hold
 * (`B=PEDAL, T=SUSTAIN, A=SUSTAIN, S=HOLD`).
 */
inline bool isSatbPatternCustomized(
    uint8_t bassCode,
    uint8_t tenorCode,
    uint8_t altoCode,
    bool sopranoHoldActive
) noexcept {
    return bassCode != static_cast<uint8_t>(BassPatternCode::Pedal) ||
           tenorCode != static_cast<uint8_t>(TenorPatternCode::Sustain) ||
           altoCode != static_cast<uint8_t>(AltoPatternCode::Sustain) ||
           !sopranoHoldActive;
}

/**
 * Zero-Allocation O(1) Sub-Bar SATB Polyrhythm Evaluator (Chunk 3B).
 * Exact 1-to-1 C++20 mirror of evaluateSatbOverSubBarZeroAlloc() in src/engine/satbRhythms.ts.
 * Emits 1-based MIDI channels: 2=Bass, 3=Tenor, 4=Alto, 5=Soprano.
 */
inline void evaluateSatbOverSubBarZeroAlloc(
    int subdiv,
    const uint8_t* voicingMidi,
    int voicingCount,
    uint8_t nextBarBassMidi,
    uint8_t bassCode,
    uint8_t tenorCode,
    uint8_t altoCode,
    bool sopranoHoldActive,
    uint8_t doubleBassCode,
    bool isHarmonicOnset,
    double onsetHoldSixteenths,
    double remainingHoldSixteenths,
    SatbScratchBlock& out
) noexcept {
    using namespace satb_detail;

    out.count = 0;
    if (voicingMidi == nullptr || voicingCount <= 0) return;

    const int sub = subdiv & 15;
    const uint8_t bass  = voicingMidi[0];
    const uint8_t tenor = voicingMidi[voicingCount > 1 ? 1 : 0];
    const uint8_t alto  = voicingMidi[voicingCount > 2 ? 2 : voicingCount - 1];
    const uint8_t sop   = voicingMidi[voicingCount - 1];
    const uint8_t sub8vb = (bass >= 36) ? static_cast<uint8_t>(bass - 12) : bass;
    const uint8_t isArco = (doubleBassCode == static_cast<uint8_t>(DoubleBassCode::Arco)) ? 1u : 0u;

    const double onsetHold = onsetHoldSixteenths < 0.5 ? 0.5 : (onsetHoldSixteenths > 32.0 ? 32.0 : onsetHoldSixteenths);
    const double remHold = remainingHoldSixteenths < 0.5 ? 0.5 : (remainingHoldSixteenths > 32.0 ? 32.0 : remainingHoldSixteenths);
    const auto clampDur = [remHold](double d) noexcept -> double { return d < remHold ? d : remHold; };

    // 1. BASS (Ch 2)
    if (bassCode != static_cast<uint8_t>(BassPatternCode::Off)) {
        if (bassCode == static_cast<uint8_t>(BassPatternCode::Pedal)) {
            if (isHarmonicOnset) {
                emitBassWithSub(out, doubleBassCode, bass, onsetHold, 92, isArco);
            }
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Octave)) {
            if ((sub & 1) == 0) {
                const bool isLow = (sub & 3) == 0;
                emit1(out, 2, isLow ? sub8vb : bass, clampDur(isLow ? 1.85 : 1.55), isLow ? 96 : 80, sub == 0 ? isArco : 0);
            }
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Habanera)) {
            const uint8_t fifth = (static_cast<int>(tenor) < static_cast<int>(bass) + 7)
                ? tenor
                : static_cast<uint8_t>(std::min(127, static_cast<int>(bass) + 7));
            if (sub == 0)       emitBassWithSub(out, doubleBassCode, bass, clampDur(5.4), 98, isArco);
            else if (sub == 6)  emit1(out, 2, fifth, clampDur(1.8), 82, 0);
            else if (sub == 8)  emit1(out, 2, bass, clampDur(3.4), 90, 0);
            else if (sub == 12) emit1(out, 2, fifth, clampDur(3.2), 84, 0);
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Ostinato)) {
            if ((sub & 1) == 0) {
                const bool accented = (sub == 0 || sub == 6 || sub == 12);
                if (accented) {
                    emitBassWithSub(out, doubleBassCode, bass, clampDur(1.6), 100, sub == 0 ? isArco : 0);
                } else {
                    emit1(out, 2, sub8vb, clampDur(1.2), 76, sub == 8 ? isArco : 0);
                }
            }
        } else if (bassCode == static_cast<uint8_t>(BassPatternCode::Walk)) {
            if (sub == 0) {
                emitBassWithSub(out, doubleBassCode, bass, clampDur(3.7), 94, isArco);
            } else if (sub == 4) {
                const int step2 = (static_cast<int>(tenor) - 12 >= static_cast<int>(bass))
                    ? (static_cast<int>(tenor) - 12)
                    : (static_cast<int>(bass) + 3);
                emit1(out, 2, static_cast<uint8_t>(std::max(28, std::min(127, step2))), clampDur(3.6), 82, 0);
            } else if (sub == 8) {
                if (isHarmonicOnset) {
                    emitBassWithSub(out, doubleBassCode, bass, clampDur(3.7), 92, isArco);
                } else {
                    const int step3 = static_cast<int>(bass) + 7;
                    emit1(out, 2, static_cast<uint8_t>(std::max(28, std::min(127, step3))), clampDur(3.6), 86, 0);
                }
            } else if (sub == 12) {
                if (isHarmonicOnset) {
                    emitBassWithSub(out, doubleBassCode, bass, clampDur(3.6), 90, 0);
                } else {
                    const int dir = (nextBarBassMidi >= bass) ? -1 : 1;
                    const int approach = std::max(26, std::min(58, static_cast<int>(nextBarBassMidi) + dir));
                    emit1(out, 2, static_cast<uint8_t>(approach), clampDur(3.6), 88, 0);
                }
            }
        }
    }

    // 2. TENOR (Ch 3)
    if (tenorCode != static_cast<uint8_t>(TenorPatternCode::Off)) {
        if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Sustain)) {
            if (isHarmonicOnset) emit1(out, 3, tenor, onsetHold, 78);
        } else if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Stride)) {
            if (sub == 4 || sub == 12) emit1(out, 3, tenor, clampDur(3.1), 82);
        } else if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Pulse)) {
            if ((sub & 3) == 0) emit1(out, 3, tenor, clampDur(2.8), (sub == 0 || sub == 8) ? 82 : 70);
        } else if (tenorCode == static_cast<uint8_t>(TenorPatternCode::Alberti)) {
            if ((sub & 1) == 0) {
                const uint8_t n = ((sub & 3) == 0)
                    ? tenor
                    : (static_cast<int>(alto) < static_cast<int>(tenor) + 4
                        ? alto
                        : static_cast<uint8_t>(std::min(127, static_cast<int>(tenor) + 4)));
                emit1(out, 3, n, clampDur(1.65), 74);
            }
        }
    }

    // 3. ALTO (Ch 4)
    if (altoCode != static_cast<uint8_t>(AltoPatternCode::Off)) {
        if (altoCode == static_cast<uint8_t>(AltoPatternCode::Sustain)) {
            if (isHarmonicOnset) emit1(out, 4, alto, onsetHold, 78);
        } else if (altoCode == static_cast<uint8_t>(AltoPatternCode::Offbeat)) {
            if ((sub & 3) == 2) emit1(out, 4, alto, clampDur(1.8), 76);
        } else if (altoCode == static_cast<uint8_t>(AltoPatternCode::Counter)) {
            if (sub == 4 || sub == 10) emit1(out, 4, alto, clampDur(4.5), 80);
        } else if (altoCode == static_cast<uint8_t>(AltoPatternCode::Tremolo)) {
            if ((sub & 1) == 0) emit1(out, 4, ((sub & 3) == 0) ? alto : tenor, clampDur(1.75), 72);
        }
    }

    // 4. SOPRANO HOLD (Ch 5; CONTOUR/COMPOSERS run on dedicated Arp engine Ch 6)
    if (sopranoHoldActive && isHarmonicOnset) {
        if (voicingCount >= 5) {
            emit2(out, 5, voicingMidi[3], voicingMidi[4], onsetHold, 92);
        } else {
            emit1(out, 5, sop, onsetHold, 92);
        }
    }
}

} // namespace inessa
