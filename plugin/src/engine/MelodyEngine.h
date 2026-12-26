#pragma once

#include "ContourTable.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdlib>

namespace inessa {

enum class MelodyRoleCode : uint8_t {
    None = 0,
    ChordTone = 1,
    Passing = 2,
    Neighbor = 3,
    Suspension = 4,
    Anticipation = 5,
    Breath = 6,
    Flourish = 7
};

struct MelodyStepOut {
    int midi = -1;
    double durSixteenths = 0.0;
    uint8_t velocity = 0;
    MelodyRoleCode roleCode = MelodyRoleCode::None;
    double swellNorm = 0.5;
};

namespace mel_detail {

inline constexpr double kPi = 3.14159265358979323846;

inline constexpr std::array<float, 6> kMelDynVelScale = {{
    0.40f, 0.57f, 0.77f, 1.00f, 1.19f, 1.35f
}};

inline uint8_t scaleVelDyn(double baseVel, uint8_t dynCode) noexcept {
    const std::size_t safeCode = (dynCode < 6u) ? static_cast<std::size_t>(dynCode) : 3u;
    const int out = static_cast<int>(std::floor(baseVel * static_cast<double>(kMelDynVelScale[safeCode]) + 0.5));
    const int clamped = out < 18 ? 18 : (out > 127 ? 127 : out);
    return static_cast<uint8_t>(clamped);
}

inline int jsRound(double x) noexcept {
    return static_cast<int>(std::floor(x + 0.5));
}

inline int mod12(int x) noexcept {
    const int r = x % 12;
    return r < 0 ? r + 12 : r;
}

inline uint16_t rotateMask12(uint16_t baseMask, int tonicPc) noexcept {
    const unsigned t = static_cast<unsigned>(mod12(tonicPc));
    return static_cast<uint16_t>(((baseMask << t) | (baseMask >> (12u - t))) & 0xFFFu);
}

inline uint16_t getDirectionalScaleMask(
    uint16_t fallbackMask,
    int keyInfoCode,
    bool ascending,
    double dissonanceEff,
    uint16_t chordPcMask
) noexcept {
    if (keyInfoCode < 0) return fallbackMask;
    const int tonicPc = keyInfoCode & 0x0F;
    const bool isMajor = (keyInfoCode & 0x10) != 0;
    const bool isNaturalMinor = (keyInfoCode & 0x20) != 0;
    if (isMajor || isNaturalMinor || dissonanceEff >= 0.72) {
        return fallbackMask;
    }
    const uint16_t b6Bit = static_cast<uint16_t>(1u << ((tonicPc + 8) % 12));
    const uint16_t b7Bit = static_cast<uint16_t>(1u << ((tonicPc + 10) % 12));
    const uint16_t ltBit = static_cast<uint16_t>(1u << ((tonicPc + 11) % 12));
    if (((chordPcMask & (b6Bit | b7Bit)) != 0) && ((chordPcMask & ltBit) == 0)) {
        return rotateMask12(0b010110101101u, tonicPc);
    }
    if (((chordPcMask & ltBit) != 0) && ((chordPcMask & b6Bit) == 0)) {
        return rotateMask12(0b101010101101u, tonicPc);
    }
    return ascending
        ? rotateMask12(0b101010101101u, tonicPc)
        : rotateMask12(0b010110101101u, tonicPc);
}

inline int stepDiatonic(int midi, int steps, uint16_t scaleMask, int minMidi, int maxMidi) noexcept {
    if (steps == 0) return midi;
    const int dir = steps > 0 ? 1 : -1;
    int remaining = steps > 0 ? steps : -steps;
    int cur = midi;
    for (int guard = 0; guard < 18 && remaining > 0; ++guard) {
        const int next = cur + dir;
        if (next < minMidi || next > maxMidi) break;
        cur = next;
        const int pc = mod12(cur);
        if ((scaleMask & (1u << pc)) != 0) {
            --remaining;
        }
    }
    return cur;
}

inline bool voicingHasPc(const uint8_t* voicing, int count, int pc) noexcept {
    const int target = mod12(pc);
    for (int i = 0; i < count; ++i) {
        if ((static_cast<int>(voicing[i]) % 12) == target) return true;
    }
    return false;
}

inline int pickSpecificPcNear(int pc, double targetMidi, int minMidi, int maxMidi) noexcept {
    const int safePc = mod12(pc);
    const int baseOct = static_cast<int>(std::floor(targetMidi / 12.0)) * 12;
    int best = std::max(minMidi, std::min(maxMidi, jsRound(targetMidi)));
    double bestDist = 999.0;
    for (int oct = -2; oct <= 2; ++oct) {
        const int cand = baseOct + oct * 12 + safePc;
        if (cand < minMidi || cand > maxMidi) continue;
        const double d = std::fabs(static_cast<double>(cand) - targetMidi);
        if (d < bestDist) {
            bestDist = d;
            best = cand;
        }
    }
    return best;
}

inline int pickChordToneNear(
    const uint8_t* voicing,
    int count,
    double targetMidi,
    int minMidi,
    int maxMidi
) noexcept {
    if (voicing == nullptr || count <= 0) {
        return std::max(minMidi, std::min(maxMidi, jsRound(targetMidi)));
    }
    int best = std::max(minMidi, std::min(maxMidi, static_cast<int>(voicing[count - 1])));
    double bestDist = 999.0;
    const int baseOct = static_cast<int>(std::floor(targetMidi / 12.0)) * 12;
    for (int i = 0; i < count; ++i) {
        const int pc = static_cast<int>(voicing[i]) % 12;
        for (int oct = -1; oct <= 1; ++oct) {
            const int cand = baseOct + oct * 12 + pc;
            if (cand < minMidi || cand > maxMidi) continue;
            const double d = (static_cast<double>(cand) >= targetMidi)
                ? (static_cast<double>(cand) - targetMidi)
                : (targetMidi - static_cast<double>(cand));
            if (d < bestDist) {
                bestDist = d;
                best = cand;
            }
        }
    }
    return best;
}

inline bool hasMelodyBassParallel(int prevBass, int prevMel, int curBass, int curMel) noexcept {
    if (prevBass == curBass || prevMel == curMel) return false;
    const int prevInt = mod12(prevMel - prevBass);
    const int curInt = mod12(curMel - curBass);
    return (prevInt == 0 && curInt == 0) || (prevInt == 7 && curInt == 7);
}

inline int pickChordToneAvoidingBassParallel(
    const uint8_t* voicing,
    int count,
    double targetMidi,
    int minMidi,
    int maxMidi,
    int prevBass,
    int prevMel,
    int curBass
) noexcept {
    const int first = pickChordToneNear(voicing, count, targetMidi, minMidi, maxMidi);
    if (!hasMelodyBassParallel(prevBass, prevMel, curBass, first)) return first;
    int best = first;
    double bestDist = 999.0;
    const int baseOct = static_cast<int>(std::floor(targetMidi / 12.0)) * 12;
    for (int i = 0; i < count; ++i) {
        const int pc = static_cast<int>(voicing[i]) % 12;
        for (int oct = -1; oct <= 1; ++oct) {
            const int cand = baseOct + oct * 12 + pc;
            if (cand < minMidi || cand > maxMidi) continue;
            if (hasMelodyBassParallel(prevBass, prevMel, curBass, cand)) continue;
            const double d = std::fabs(static_cast<double>(cand) - targetMidi);
            if (d < bestDist) {
                bestDist = d;
                best = cand;
            }
        }
    }
    return best;
}

struct VerifiedSus {
    bool valid = false;
    int susMidi = 0;
    int resMidi = 0;
};

inline VerifiedSus checkVerifiedDownbeatSuspension(
    int prevSop,
    const uint8_t* curVoicing,
    int curCount,
    uint16_t descMask,
    int minMidi,
    int maxMidi
) noexcept {
    const int candSus = std::max(minMidi, std::min(maxMidi, prevSop));
    if (voicingHasPc(curVoicing, curCount, candSus % 12)) return {};
    for (int i = 0; i < curCount; ++i) {
        const int diff = std::abs(candSus - static_cast<int>(curVoicing[i]));
        if (diff == 1 || diff == 13) return {};
    }
    const int resolved = stepDiatonic(candSus, -1, descMask, minMidi, maxMidi);
    if (resolved >= candSus) return {};
    if (!voicingHasPc(curVoicing, curCount, resolved % 12)) return {};
    return {true, candSus, resolved};
}

struct PhraseCell {
    uint8_t slots[16];
    uint8_t durs[16];
    float velMul[16];
};

inline constexpr std::array<PhraseCell, 10> kPhraseCells = {{
    // 0: STATEMENT_CANTABILE
    {{1, 0, 0, 0, 0, 0, 3, 0, 2, 0, 0, 0, 3, 0, 2, 0},
     {6, 0, 0, 0, 0, 0, 2, 0, 4, 0, 0, 0, 2, 0, 2, 0},
     {1.04f, 1, 1, 1, 1, 1, 0.84f, 1, 0.98f, 1, 1, 1, 0.86f, 1, 0.90f, 1}},
    // 1: ANSWER_PICKUP16
    {{1, 0, 0, 0, 2, 0, 3, 0, 2, 0, 0, 0, 5, 0, 13, 13},
     {4, 0, 0, 0, 2, 0, 2, 0, 4, 0, 0, 0, 0, 0, 1, 1},
     {1.02f, 1, 1, 1, 0.92f, 1, 0.86f, 1, 0.96f, 1, 1, 1, 0, 1, 0.78f, 0.90f}},
    // 2: CLIMAX_TURN16
    {{1, 0, 0, 0, 2, 0, 0, 0, 10, 10, 10, 10, 2, 0, 4, 0},
     {4, 0, 0, 0, 4, 0, 0, 0, 1, 1, 1, 1, 2, 0, 2, 0},
     {1.06f, 1, 1, 1, 0.96f, 1, 1, 1, 0.98f, 0.84f, 0.80f, 0.92f, 1.02f, 1, 0.80f, 1}},
    // 3: CLIMAX_TIRATA16
    {{1, 0, 0, 0, 0, 0, 2, 0, 2, 0, 12, 12, 12, 12, 12, 4},
     {6, 0, 0, 0, 0, 0, 2, 0, 2, 0, 1, 1, 1, 1, 1, 1},
     {1.06f, 1, 1, 1, 1, 1, 0.92f, 1, 0.96f, 1, 0.78f, 0.84f, 0.90f, 0.98f, 1.06f, 0.86f}},
    // 4: CLIMAX_TRILL16
    {{1, 0, 0, 0, 2, 0, 3, 0, 11, 11, 11, 11, 11, 11, 4, 0},
     {4, 0, 0, 0, 2, 0, 2, 0, 1, 1, 1, 1, 1, 1, 2, 0},
     {1.08f, 1, 1, 1, 0.94f, 1, 0.86f, 1, 0.98f, 0.82f, 0.90f, 0.80f, 0.84f, 0.98f, 0.84f, 1}},
    // 5: CADENCE_RELEASE
    {{1, 0, 0, 0, 0, 0, 0, 0, 2, 0, 5, 0, 5, 0, 5, 0},
     {8, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0},
     {0.98f, 1, 1, 1, 1, 1, 1, 1, 0.82f, 1, 0, 1, 0, 1, 0, 1}},
    // 6: BRIDGE_SYNCOPATED
    {{5, 0, 1, 0, 0, 0, 2, 0, 3, 0, 2, 0, 0, 0, 13, 13},
     {0, 0, 4, 0, 0, 0, 2, 0, 2, 0, 4, 0, 0, 0, 1, 1},
     {0, 1, 1.04f, 1, 1, 1, 0.92f, 1, 0.86f, 1, 0.98f, 1, 1, 1, 0.78f, 0.88f}},
    // 7: VIRTUOSO_CASCADE16
    {{1, 0, 0, 0, 2, 0, 12, 12, 12, 12, 12, 12, 2, 0, 13, 13},
     {4, 0, 0, 0, 2, 0, 1, 1, 1, 1, 1, 1, 2, 0, 1, 1},
     {1.12f, 1, 1, 1, 0.96f, 1, 0.80f, 0.86f, 0.94f, 1.02f, 1.08f, 1.00f, 1.04f, 1, 0.84f, 0.94f}},
    // 8: MINIMAL_AIR
    {{5, 0, 0, 0, 1, 0, 0, 0, 0, 0, 10, 10, 10, 10, 0, 0},
     {0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 1, 1, 1, 3, 0, 0},
     {0, 1, 1, 1, 0.94f, 1, 1, 1, 1, 1, 0.82f, 0.76f, 0.80f, 0.88f, 1, 1}},
    // 9: BAROQUE_MOTOR16
    {{1, 0, 3, 0, 2, 0, 3, 0, 1, 0, 2, 0, 12, 12, 12, 12},
     {2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 1, 1, 1, 1},
     {1.04f, 1, 0.86f, 1, 0.96f, 1, 0.84f, 1, 1.02f, 1, 0.90f, 1, 0.82f, 0.88f, 0.94f, 1.02f}},
}};

inline constexpr int8_t kMotifHeads[8][4] = {
    {0,  3,  2, -1},
    {0, -2,  3,  2},
    {0,  4,  2,  0},
    {0,  2,  4,  2},
    {0, -3, -2,  0},
    {0,  2, -1,  3},
    {0,  5,  3,  2},
    {0, -2,  0,  2},
};

struct ComposerMelodyStyle {
    uint8_t openCell;
    uint8_t devCell;
    uint8_t bridgeCell;
    uint8_t flourishCell;
    uint8_t grandCell;
    uint8_t cadCell;
    double arcDepth;
    double susChance;
    double anticChance;
    double legato;
    int liftSemis;
};

inline constexpr std::array<ComposerMelodyStyle, 16> kComposerMelodyStyles = {{
    {0, 1, 6, 2, 3, 5, 0.22, 0.78, 0.75, 0.96, 5}, // 0: CONTOUR
    {9, 1, 9, 4, 4, 5, 0.15, 0.96, 0.60, 0.92, 4}, // 1: BACH
    {0, 1, 2, 2, 4, 5, 0.16, 0.58, 0.85, 0.80, 5}, // 2: MOZART
    {1, 6, 1, 4, 7, 5, 0.26, 0.70, 0.78, 0.86, 7}, // 3: BEETHOVEN
    {0, 6, 0, 3, 7, 5, 0.28, 0.88, 0.88, 1.12, 7}, // 4: CHOPIN
    {0, 1, 6, 2, 3, 5, 0.23, 0.74, 0.78, 1.02, 5}, // 5: SCHUBERT
    {6, 1, 6, 2, 3, 5, 0.24, 0.84, 0.72, 0.96, 5}, // 6: SCHUMANN
    {0, 6, 1, 3, 3, 5, 0.25, 0.94, 0.68, 1.06, 5}, // 7: BRAHMS
    {1, 3, 2, 7, 7, 5, 0.28, 0.72, 0.82, 0.98, 9}, // 8: LISZT
    {0, 6, 8, 3, 3, 5, 0.28, 1.00, 0.85, 1.18, 6}, // 9: WAGNER
    {1, 6, 1, 7, 7, 5, 0.26, 0.62, 0.78, 0.88, 7}, // 10: BERLIOZ
    {8, 0, 8, 3, 3, 5, 0.22, 0.76, 0.50, 1.10, 7}, // 11: DEBUSSY
    {8, 1, 2, 2, 7, 5, 0.20, 0.80, 0.68, 0.96, 7}, // 12: RAVEL
    {8, 8, 5, 8, 2, 5, 0.14, 0.52, 0.35, 1.04, 4}, // 13: SATIE
    {0, 6, 1, 3, 7, 5, 0.28, 0.92, 0.86, 1.15, 7}, // 14: RACH
    {9, 9, 1, 9, 7, 5, 0.16, 0.25, 0.40, 0.84, 5}, // 15: GLASS
}};

inline constexpr int8_t kArchBarCurve[4] = {0, 3, 7, 2};
inline constexpr int8_t kArchSubdivCurve[16] = {0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 3, 3, 2, 1, 0, 0};
inline constexpr int8_t kTurnOffsets[4] = {1, 0, -1, 0};
inline constexpr int8_t kTrillOffsets[6] = {0, 1, 0, 1, -1, 0};

inline int pickPhraseCellIndex(int barIdx, int arcBars, const ComposerMelodyStyle& style) noexcept {
    const int posInArc = barIdx % arcBars;
    const int barIn4 = barIdx & 3;
    const int quadIdx = (barIdx >> 2) & 3;
    if (posInArc == arcBars - 1) return style.cadCell;
    if (posInArc == arcBars - 2 || (arcBars == 16 && posInArc == 13)) {
        return quadIdx >= 1 ? style.grandCell : style.flourishCell;
    }
    if (barIn4 == 3) return arcBars >= 8 ? style.devCell : style.cadCell;
    if (barIn4 == 2) return style.flourishCell;
    if (barIn4 == 1) return quadIdx == 2 ? style.bridgeCell : style.devCell;
    if (quadIdx == 2) return style.bridgeCell;
    if (quadIdx == 1) return style.openCell;
    if (quadIdx == 3) return style.flourishCell;
    return style.openCell;
}

inline int computeMaxCleanDur16(const uint8_t slots[16], int sub) noexcept {
    for (int s = sub + 1; s < 16; ++s) {
        if (slots[s] != 0) return s - sub;
    }
    return 16 - sub;
}

} // namespace mel_detail

inline double computeMelodySwellNorm(int barIdx, int subdivInBar, int arcBars) noexcept {
    if (arcBars == 1) return 0.55;
    const double totalSubs = static_cast<double>(arcBars * 16);
    const double pos = static_cast<double>((barIdx % arcBars) * 16 + (subdivInBar & 15)) / totalSubs;
    const double peak = 0.72;
    if (pos <= peak) {
        const double t = pos / peak;
        return 0.5 - 0.5 * std::cos(t * mel_detail::kPi);
    }
    const double t = (pos - peak) / (1.0 - peak);
    return 0.5 + 0.5 * std::cos(t * mel_detail::kPi);
}

/**
 * Zero-Allocation O(1) Real-Time Composer Melody Evaluator (MIDI Ch 7).
 * Bit-for-bit C++20 mirror of evaluateMelodySubdivZeroAlloc() in src/engine/melodyEngine.ts.
 */
inline void evaluateMelodySubdivZeroAlloc(
    int barIdx,
    int subdivInBar,
    const uint8_t* curVoicing,
    int curCount,
    const uint8_t* prevVoicing,
    int prevCount,
    const uint8_t* nextVoicing,
    int nextCount,
    uint8_t composerCode,
    uint8_t motionCode, // 0=ARCH, 1=CONTRARY, 2=OBLIQUE, 3=WEAVE, 4=GLYPH
    int arcBars,        // 1 | 4 | 8 | 16
    int glyphId,
    uint16_t scaleMask,
    double barDurRatio,
    double dissonanceEff,
    uint8_t dynCode,
    MelodyStepOut& out,
    int keyInfoCode = -1
) noexcept {
    using namespace mel_detail;

    const int sub = subdivInBar & 15;
    const double swellNorm = computeMelodySwellNorm(barIdx, sub, arcBars);

    out.midi = -1;
    out.durSixteenths = 0.0;
    out.velocity = 0;
    out.roleCode = MelodyRoleCode::None;
    out.swellNorm = swellNorm;

    if (curVoicing == nullptr || curCount <= 0) return;

    const int rhythmArc = (arcBars == 1) ? 4 : arcBars;
    const int safeComp = (composerCode < 16u) ? static_cast<int>(composerCode) : 0;
    const auto& style = kComposerMelodyStyles[static_cast<std::size_t>(safeComp)];
    const int cellIdx = pickPhraseCellIndex(barIdx, rhythmArc, style);
    const auto& cell = kPhraseCells[static_cast<std::size_t>(cellIdx)];
    const uint8_t slotKind = cell.slots[sub];

    if (slotKind == 0) return;
    if (slotKind == 5) {
        out.roleCode = MelodyRoleCode::Breath;
        return;
    }

    uint16_t chordPcMask = 0;
    for (int i = 0; i < curCount; ++i) {
        chordPcMask |= static_cast<uint16_t>(1u << (static_cast<int>(curVoicing[i]) % 12));
    }
    const uint16_t ascMask  = getDirectionalScaleMask(scaleMask, keyInfoCode, true, dissonanceEff, chordPcMask);
    const uint16_t descMask = getDirectionalScaleMask(scaleMask, keyInfoCode, false, dissonanceEff, chordPcMask);
    const int tonicPc = (keyInfoCode >= 0) ? (keyInfoCode & 0x0F) : -1;

    const int bass = static_cast<int>(curVoicing[0]);
    const int alto = (curCount >= 3) ? static_cast<int>(curVoicing[2]) : (static_cast<int>(curVoicing[curCount - 1]) - 4);
    const int sop  = static_cast<int>(curVoicing[curCount - 1]);
    const int prevSop  = (prevVoicing != nullptr && prevCount > 0) ? static_cast<int>(prevVoicing[prevCount - 1]) : sop;
    const int prevBass = (prevVoicing != nullptr && prevCount > 0) ? static_cast<int>(prevVoicing[0]) : bass;
    const int nextSop  = (nextVoicing != nullptr && nextCount > 0) ? static_cast<int>(nextVoicing[nextCount - 1]) : sop;

    const bool isWeave = (motionCode == 3);
    const int minMidi = isWeave ? std::max(55, alto - 2) : std::max(60, alto + 1);
    const int maxMidi = isWeave ? std::min(86, sop + 5) : std::min(91, sop + style.liftSemis + 5);

    const auto& motif = kMotifHeads[(safeComp * 3 + (glyphId & 15)) & 7];
    const int barIn8 = barIdx & 7;
    const int beatQ = sub >> 2;
    const int motifBias =
        (barIn8 == 0 || barIn8 == 4)
            ? static_cast<int>(motif[beatQ])
            : ((barIn8 == 1 || barIn8 == 5)
                ? (static_cast<int>(motif[beatQ]) + (barIn8 == 1 ? 2 : -1))
                : 0);

    const int swellPitchLift = jsRound((swellNorm - 0.35) * 6.0);
    double targetMidi = static_cast<double>(sop + 2 + swellPitchLift + motifBias);
    if (motionCode == 0) {
        targetMidi =
            static_cast<double>(sop) +
            static_cast<double>(kArchBarCurve[barIdx & 3]) * 0.5 +
            static_cast<double>(kArchSubdivCurve[sub]) * 0.5 +
            static_cast<double>(swellPitchLift) +
            static_cast<double>(motifBias) * 0.75 -
            1.0;
    } else if (motionCode == 1) {
        const int bassMove = bass - prevBass;
        const int contraShift = bassMove > 0 ? -4 : (bassMove < 0 ? 5 : ((barIdx & 1) == 0 ? 3 : -2));
        targetMidi = static_cast<double>(sop + contraShift + (sub >= 8 ? -2 : 2)) + static_cast<double>(motifBias) * 0.4;
    } else if (motionCode == 2) {
        const int anchor = std::max(minMidi, std::min(maxMidi, prevSop + 3));
        targetMidi = static_cast<double>(anchor + (sub == 4 || sub == 12 ? 2 : 0));
    } else if (motionCode == 3) {
        const bool weaveUp = ((barIdx + (sub >> 2)) & 1) == 0;
        targetMidi = static_cast<double>(weaveUp ? (sop + 2) : (alto + 1));
    } else {
        const double gVal = sampleContour(glyphId, (barIdx * 4 + (sub >> 2)) & 15);
        targetMidi = static_cast<double>(minMidi) + gVal * static_cast<double>(maxMidi - minMidi);
    }

    const int posInArc = barIdx % rhythmArc;
    const bool isFinalCadenceBar = (posInArc == rhythmArc - 1) || (barIdx == 7) || (barIdx == 15);
    const bool isHalfCadenceBar  = (barIdx == 3 || barIdx == 11) && !isFinalCadenceBar;
    const int domPc = tonicPc >= 0 ? (tonicPc + 7) % 12 : -1;
    const int ltPc  = tonicPc >= 0 ? (tonicPc + 11) % 12 : -1;
    const int supPc = tonicPc >= 0 ? (tonicPc + 2) % 12 : -1;
    const bool isTonicHarmony =
        tonicPc >= 0 && voicingHasPc(curVoicing, curCount, tonicPc) && !voicingHasPc(curVoicing, curCount, ltPc);
    const bool isDomHarmony =
        tonicPc >= 0 &&
        voicingHasPc(curVoicing, curCount, domPc) &&
        (voicingHasPc(curVoicing, curCount, ltPc) || voicingHasPc(curVoicing, curCount, supPc)) &&
        !voicingHasPc(curVoicing, curCount, tonicPc);

    const int prevMelApprox = (prevVoicing != nullptr && prevCount > 0)
        ? pickChordToneNear(prevVoicing, prevCount, static_cast<double>(prevSop + 2), minMidi, maxMidi)
        : prevSop;

    int chosenMidi = 0;
    if (sub == 0 && isFinalCadenceBar && isTonicHarmony && tonicPc >= 0) {
        const int pacMax = std::max(maxMidi, minMidi + 12);
        const int pacNote = pickSpecificPcNear(tonicPc, targetMidi, minMidi, pacMax);
        const bool sameDirParallel =
            (prevVoicing != nullptr && prevCount > 0) &&
            ((bass - prevBass) * (pacNote - prevMelApprox) > 0) &&
            hasMelodyBassParallel(prevBass, prevMelApprox, bass, pacNote);
        if (sameDirParallel) {
            const int altOct = (bass > prevBass) ? (pacNote - 12) : (pacNote + 12);
            const int altMin = std::max(55, bass + 12);
            const int altMax = std::max(pacMax, 86);
            chosenMidi = (altOct >= altMin && altOct <= altMax && !hasMelodyBassParallel(prevBass, prevMelApprox, bass, altOct))
                ? altOct
                : pickChordToneAvoidingBassParallel(curVoicing, curCount, targetMidi, minMidi, pacMax, prevBass, prevMelApprox, bass);
        } else {
            chosenMidi = pacNote;
        }
    } else if (sub == 0 && isHalfCadenceBar && isDomHarmony && tonicPc >= 0) {
        const int candSup = voicingHasPc(curVoicing, curCount, supPc)
            ? pickSpecificPcNear(supPc, targetMidi, minMidi, maxMidi)
            : -1;
        const int candDom = pickSpecificPcNear(domPc, targetMidi, minMidi, maxMidi);
        chosenMidi = (candSup >= 0 &&
                      std::fabs(static_cast<double>(candSup) - targetMidi) <= std::fabs(static_cast<double>(candDom) - targetMidi) + 2.0)
            ? candSup
            : candDom;
        if (prevVoicing != nullptr && prevCount > 0 && hasMelodyBassParallel(prevBass, prevMelApprox, bass, chosenMidi)) {
            chosenMidi = pickChordToneAvoidingBassParallel(curVoicing, curCount, targetMidi, minMidi, maxMidi, prevBass, prevMelApprox, bass);
        }
    } else if (sub == 0 && prevVoicing != nullptr && prevCount > 0) {
        chosenMidi = pickChordToneAvoidingBassParallel(curVoicing, curCount, targetMidi, minMidi, maxMidi, prevBass, prevMelApprox, bass);
    } else {
        chosenMidi = pickChordToneNear(curVoicing, curCount, targetMidi, minMidi, maxMidi);
    }

    MelodyRoleCode role = MelodyRoleCode::ChordTone;
    double velMul = static_cast<double>(cell.velMul[sub]);
    const int baseDur = cell.durs[sub] > 0 ? static_cast<int>(cell.durs[sub]) : 1;

    const bool susEligible =
        (prevVoicing != nullptr) &&
        (prevCount > 0) &&
        !isFinalCadenceBar &&
        (style.susChance + dissonanceEff * 0.35 >= 0.72) &&
        ((barIdx & 1) == 1);
    const VerifiedSus verifiedSus = susEligible
        ? checkVerifiedDownbeatSuspension(prevSop, curVoicing, curCount, descMask, minMidi, maxMidi)
        : VerifiedSus{};

    const bool nextIsPacTonic =
        tonicPc >= 0 &&
        nextVoicing != nullptr &&
        nextCount > 0 &&
        ((((barIdx + 1) % rhythmArc) == (rhythmArc - 1)) || (barIdx + 1 == 7) || (barIdx + 1 == 15)) &&
        voicingHasPc(nextVoicing, nextCount, tonicPc) &&
        !voicingHasPc(nextVoicing, nextCount, ltPc);

    auto computeNextGoal = [&]() noexcept -> int {
        if (nextVoicing == nullptr || nextCount <= 0) return chosenMidi + 2;
        if (nextIsPacTonic && tonicPc >= 0) {
            return pickSpecificPcNear(tonicPc, static_cast<double>(nextSop + 2), minMidi, maxMidi);
        }
        return pickChordToneNear(nextVoicing, nextCount, static_cast<double>(nextSop + 2), minMidi, maxMidi);
    };

    auto computeOrnamentCenter = [&](int ornStartSub) noexcept -> int {
        const double ornSwell = computeMelodySwellNorm(barIdx, ornStartSub, arcBars);
        const int ornSwellLift = jsRound((ornSwell - 0.35) * 6.0);
        const int ornBeatQ = ornStartSub >> 2;
        const int ornMotif =
            (barIn8 == 0 || barIn8 == 4)
                ? static_cast<int>(motif[ornBeatQ])
                : ((barIn8 == 1 || barIn8 == 5)
                    ? (static_cast<int>(motif[ornBeatQ]) + (barIn8 == 1 ? 2 : -1))
                    : 0);
        double ornTarget = static_cast<double>(sop + 2 + ornSwellLift + ornMotif);
        if (motionCode == 0) {
            ornTarget =
                static_cast<double>(sop) +
                static_cast<double>(kArchBarCurve[barIdx & 3]) * 0.5 +
                static_cast<double>(kArchSubdivCurve[ornStartSub]) * 0.5 +
                static_cast<double>(ornSwellLift) +
                static_cast<double>(ornMotif) * 0.75 -
                1.0;
        } else if (motionCode == 1) {
            const int bassMove = bass - prevBass;
            const int contraShift = bassMove > 0 ? -4 : (bassMove < 0 ? 5 : ((barIdx & 1) == 0 ? 3 : -2));
            ornTarget = static_cast<double>(sop + contraShift + (ornStartSub >= 8 ? -2 : 2)) + static_cast<double>(ornMotif) * 0.4;
        } else if (motionCode == 2) {
            const int anchor = std::max(minMidi, std::min(maxMidi, prevSop + 3));
            ornTarget = static_cast<double>(anchor + (ornStartSub == 4 || ornStartSub == 12 ? 2 : 0));
        } else if (motionCode == 3) {
            const bool weaveUp = ((barIdx + ornBeatQ) & 1) == 0;
            ornTarget = static_cast<double>(weaveUp ? (sop + 2) : (alto + 1));
        } else {
            const double gVal = sampleContour(glyphId, (barIdx * 4 + ornBeatQ) & 15);
            ornTarget = static_cast<double>(minMidi) + gVal * static_cast<double>(maxMidi - minMidi);
        }
        return pickChordToneNear(curVoicing, curCount, ornTarget, minMidi, maxMidi);
    };

    if (slotKind == 10) {
        const int turnStart = (cell.slots[8] == 10) ? 8 : 10;
        const int centerMidi = computeOrnamentCenter(turnStart);
        const int cPc = centerMidi % 12;
        const bool useAscLocal =
            tonicPc >= 0 && (cPc == (tonicPc + 11) % 12 || cPc == (tonicPc + 9) % 12 || cPc == tonicPc);
        const uint16_t localMask = useAscLocal ? ascMask : descMask;
        const int turnPos = (sub - turnStart) & 3;
        chosenMidi = stepDiatonic(centerMidi, kTurnOffsets[turnPos], localMask, minMidi, maxMidi);
        role = MelodyRoleCode::Flourish;
    } else if (slotKind == 11) {
        const int centerMidi = computeOrnamentCenter(8);
        const int cPc = centerMidi % 12;
        const bool useAscLocal =
            tonicPc >= 0 && (cPc == (tonicPc + 11) % 12 || cPc == (tonicPc + 9) % 12 || cPc == tonicPc);
        const uint16_t localMask = useAscLocal ? ascMask : descMask;
        const int trIdx = (sub >= 8) ? ((sub - 8) % 6) : 0;
        chosenMidi = stepDiatonic(centerMidi, kTrillOffsets[trIdx], localMask, minMidi, maxMidi);
        role = MelodyRoleCode::Flourish;
    } else if (slotKind == 12) {
        const int runStart = (cell.slots[6] == 12) ? 6 : ((cell.slots[10] == 12) ? 10 : 12);
        const int centerMidi = computeOrnamentCenter(runStart);
        const int nextTarget = computeNextGoal();
        const bool sweepUp = (nextTarget >= centerMidi) || (((barIdx & 1) == 0) && (centerMidi < maxMidi - 7));
        const int runPos = std::max(0, sub - runStart);
        const int stepDir = sweepUp ? 1 : -1;
        const uint16_t runMask = sweepUp ? ascMask : descMask;
        const int anchor = stepDiatonic(centerMidi, -stepDir * 2, runMask, minMidi, maxMidi);
        chosenMidi = stepDiatonic(anchor, stepDir * runPos, runMask, minMidi, maxMidi);
        role = MelodyRoleCode::Flourish;
        velMul = sweepUp
            ? (0.76 + static_cast<double>(runPos) * 0.065)
            : (1.04 - static_cast<double>(runPos) * 0.06);
    } else if (slotKind == 13) {
        const int centerMidi = computeOrnamentCenter(14);
        const int nextGoal = computeNextGoal();
        const int leadDir = (nextGoal >= centerMidi) ? 1 : -1;
        const int stepsBack = (sub == 14) ? 2 : 1;
        const uint16_t pickMask = leadDir > 0 ? ascMask : descMask;
        chosenMidi = stepDiatonic(nextGoal, -leadDir * stepsBack, pickMask, minMidi, maxMidi);
        role = MelodyRoleCode::Flourish;
        velMul = (sub == 14) ? 0.78 : 0.90;
    } else if (sub == 0 && verifiedSus.valid) {
        chosenMidi = verifiedSus.susMidi;
        role = MelodyRoleCode::Suspension;
        velMul *= 1.10;
    } else if (sub > 0 && sub <= 6 && verifiedSus.valid && (slotKind == 2 || slotKind == 3)) {
        chosenMidi = verifiedSus.resMidi;
        role = MelodyRoleCode::ChordTone;
        velMul *= 0.82;
    } else if (slotKind == 4 && nextVoicing != nullptr && nextCount > 0 &&
               (style.anticChance + dissonanceEff * 0.2 >= 0.50)) {
        chosenMidi = computeNextGoal();
        role = MelodyRoleCode::Anticipation;
        velMul *= 0.80;
    } else if (slotKind == 3) {
        const int stepDir = (((barIdx + sub) & 2) == 0) ? 1 : -1;
        const uint16_t stepMask = stepDir > 0 ? ascMask : descMask;
        chosenMidi = stepDiatonic(chosenMidi, stepDir, stepMask, minMidi, maxMidi);
        role = ((sub & 4) == 0) ? MelodyRoleCode::Passing : MelodyRoleCode::Neighbor;
        velMul *= 0.86;
    } else if (slotKind == 2) {
        const int downbeatAnchor = pickChordToneNear(curVoicing, curCount, static_cast<double>(sop + 2 + swellPitchLift + motifBias), minMidi, maxMidi);
        double contrastTarget = targetMidi + ((barIdx & 1) == 0 ? 3.0 : -3.0);
        if (sub >= 8) {
            const double leapFromDownbeat = contrastTarget - static_cast<double>(downbeatAnchor);
            if (leapFromDownbeat >= 5.0) {
                contrastTarget = static_cast<double>(downbeatAnchor + 2);
            } else if (leapFromDownbeat <= -5.0) {
                contrastTarget = static_cast<double>(downbeatAnchor - 2);
            }
        }
        chosenMidi = pickChordToneNear(curVoicing, curCount, contrastTarget, minMidi, maxMidi);
        role = MelodyRoleCode::ChordTone;
    }

    if ((sub & 3) == 0 && role != MelodyRoleCode::Flourish && dissonanceEff < 0.72) {
        for (int i = 0; i < curCount; ++i) {
            const int diff = std::abs(chosenMidi - static_cast<int>(curVoicing[i]));
            if (diff == 1 || diff == 13) {
                chosenMidi = pickChordToneNear(curVoicing, curCount, static_cast<double>(chosenMidi), minMidi, maxMidi);
                role = MelodyRoleCode::ChordTone;
                break;
            }
        }
    }

    if (chosenMidi < 55) chosenMidi = 55;
    if (chosenMidi > 93) chosenMidi = 93;

    const int maxGap16 = computeMaxCleanDur16(cell.slots, sub);
    const double cleanCeiling = std::max(0.55, static_cast<double>(maxGap16) - 0.08);

    double finalDur = 1.0;
    if (role == MelodyRoleCode::Flourish) {
        finalDur = static_cast<double>(baseDur) * (0.88 + style.legato * 0.10);
        if (finalDur < 0.72) finalDur = 0.72;
        if (finalDur > 2.4) finalDur = 2.4;
    } else {
        const double durFactor = 0.48 + std::max(0.0625, std::min(1.0, barDurRatio)) * 0.68;
        finalDur = static_cast<double>(baseDur) * style.legato * durFactor;
        if (role == MelodyRoleCode::Anticipation) finalDur = std::min(finalDur, 1.85);
        if (role == MelodyRoleCode::Suspension) finalDur = std::max(finalDur, static_cast<double>(baseDur) * 0.94);
        if (finalDur < 0.65) finalDur = 0.65;
        if (finalDur > 12.0) finalDur = 12.0;
    }
    if (finalDur > cleanCeiling) finalDur = cleanCeiling;

    double arcMul = 1.0;
    double effectiveSwell = (dynCode < 6u) ? (static_cast<double>(dynCode) / 5.0) : 0.6;
    if (arcBars != 1) {
        const double depthScale = std::max(0.65, std::min(1.2, style.arcDepth / 0.24));
        const double minArc = std::max(0.28, 0.44 - (depthScale - 0.65) * 0.28);
        const double maxArc = 1.22 + (depthScale - 0.65) * 0.22;
        arcMul = minArc + swellNorm * (maxArc - minArc);
        effectiveSwell = swellNorm;
    }
    const double rawLeadVel = 98.0 * velMul * arcMul;
    const uint8_t velocity = scaleVelDyn(rawLeadVel, dynCode);

    out.midi = chosenMidi;
    out.durSixteenths = finalDur;
    out.velocity = velocity;
    out.roleCode = role;
    out.swellNorm = effectiveSwell;
}

} // namespace inessa
