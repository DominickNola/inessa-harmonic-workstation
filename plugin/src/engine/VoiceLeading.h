#pragma once

#include "HarmonyLut.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdlib>

namespace inessa {

// Motion codes matching voiceLeading.ts (0=CONTRARY, 1=OBLIQUE, 2=PARALLEL, 3=SIMILAR, 4=AUTO)
inline constexpr uint8_t MOTION_CONTRARY = 0;
inline constexpr uint8_t MOTION_OBLIQUE  = 1;
inline constexpr uint8_t MOTION_PARALLEL = 2;
inline constexpr uint8_t MOTION_SIMILAR  = 3;
inline constexpr uint8_t MOTION_AUTO     = 4;

// Wedge/Exchange codes matching voiceLeading.ts (0=OFF, 1=WEDGE, 2=EXCH)
inline constexpr uint8_t WEDGE_OFF   = 0;
inline constexpr uint8_t WEDGE_WEDGE = 1;
inline constexpr uint8_t WEDGE_EXCH  = 2;

// Inversion codes matching voiceLeading.ts (0=R, 1=1st, 2=2nd)
inline constexpr uint8_t INV_ROOT   = 0;
inline constexpr uint8_t INV_FIRST  = 1;
inline constexpr uint8_t INV_SECOND = 2;

// Fixed-layout numeric output struct for zero-allocation O(1) solving
struct NumericVoicingBuffer {
    uint8_t notes[6]{};     // Sorted low -> high
    uint8_t count = 4;      // Active voice count (4..6)
    uint8_t icv[6]{};       // <ic1..ic6>
    double tension = 0.0;   // 0.0 - 1.0
    uint8_t parallelClean = 1; // 1 = clean, 0 = parallel 5th/8ve detected
    AuditReasonCode auditCode = AuditReasonCode::Anchor;
};

struct NextDegreeNumericResult {
    uint8_t degreeIdx = 0;
    RegisterRow registerRow = RegisterRow::C3;
    uint32_t extMask = 0;
    uint8_t overrideUsed = 0;
};

struct AutoArchetypePlanSlot {
    uint8_t degreeIdx;
    uint8_t inversionCode;
    uint32_t extMask;
    uint8_t chromaticCode;
    bool allowNinth;
};

namespace detail {

inline constexpr int mod12(int x) noexcept {
    const int r = x % 12;
    return r < 0 ? r + 12 : r;
}

// Exact IEEE-754 match for JavaScript's Math.round(x) (rounds half toward +Infinity)
inline int jsRound(double x) noexcept {
    return static_cast<int>(std::floor(x + 0.5));
}

inline int pushUniqueUint8(uint8_t notes[6], int vCount, int n) noexcept {
    const uint8_t byteVal = static_cast<uint8_t>(n);
    for (int k = 0; k < vCount; ++k) {
        if (notes[k] == byteVal) return vCount;
    }
    if (vCount < 6) {
        notes[vCount] = byteVal;
        return vCount + 1;
    }
    return vCount;
}

inline int nearestPitchForPc(int pc, double targetMidi, int minMidi, int maxMidi) noexcept {
    const int baseOct = static_cast<int>(std::floor(targetMidi / 12.0)) * 12;
    int best = baseOct + pc;
    double bestDist = 999.0;
    for (int oct = -2; oct <= 2; ++oct) {
        const int cand = baseOct + oct * 12 + pc;
        if (cand < minMidi || cand > maxMidi) continue;
        double d = static_cast<double>(cand) - targetMidi;
        if (d < 0.0) d = -d;
        if (d < bestDist) {
            bestDist = d;
            best = cand;
        }
    }
    return best < minMidi ? minMidi : (best > maxMidi ? maxMidi : best);
}

inline int findPitchInRange(int pc, double targetMidi, int minMidi, int maxMidi) noexcept {
    if (minMidi > maxMidi) return -1;
    const int baseOct = static_cast<int>(std::floor(targetMidi / 12.0)) * 12;
    int best = -1;
    double bestDist = 999.0;
    for (int oct = -2; oct <= 2; ++oct) {
        const int cand = baseOct + oct * 12 + pc;
        if (cand < minMidi || cand > maxMidi) continue;
        double d = static_cast<double>(cand) - targetMidi;
        if (d < 0.0) d = -d;
        if (d < bestDist) {
            bestDist = d;
            best = cand;
        }
    }
    return best;
}

inline int nextPitchAbove(int pc, int floorMidi) noexcept {
    const int rem = mod12(pc - mod12(floorMidi + 1));
    return floorMidi + 1 + rem;
}

inline bool hasParallelPerfect(int p1, int p2, int n1, int n2) noexcept {
    if (p1 == n1 && p2 == n2) return false;
    if ((n1 - p1) * (n2 - p2) <= 0) return false;
    const int prevInt = std::abs(p2 - p1) % 12;
    const int nextInt = std::abs(n2 - n1) % 12;
    return (prevInt == 7 && nextInt == 7) || (prevInt == 0 && nextInt == 0);
}

inline bool hasContraryPerfect(int p1, int p2, int n1, int n2) noexcept {
    if ((n1 - p1) * (n2 - p2) >= 0) return false;
    const int prevInt = std::abs(p2 - p1) % 12;
    const int nextInt = std::abs(n2 - n1) % 12;
    return (prevInt == 7 && nextInt == 7) || (prevInt == 0 && nextInt == 0);
}

inline void sortFixedUint8(uint8_t arr[6], int len) noexcept {
    for (int i = 1; i < len; ++i) {
        const uint8_t v = arr[i];
        int j = i - 1;
        while (j >= 0 && arr[j] > v) {
            arr[j + 1] = arr[j];
            --j;
        }
        arr[j + 1] = v;
    }
}

} // namespace detail

// Deterministic O(1) 3-Archetype Conservatory 16-Bar Phrase Planner tables
inline constexpr std::array<AutoArchetypePlanSlot, 16> kArchetypeMajor0 = {{
    {0, INV_ROOT,   0,       CHROM_NONE,      false},
    {3, INV_ROOT,   0,       CHROM_NONE,      false},
    {1, INV_FIRST,  EXT_7TH, CHROM_V_OF_V,    false},
    {4, INV_ROOT,   EXT_7TH, CHROM_NONE,      false},
    {5, INV_ROOT,   0,       CHROM_NONE,      false},
    {1, INV_FIRST,  0,       CHROM_NONE,      false},
    {4, INV_FIRST,  EXT_7TH, CHROM_NONE,      false},
    {0, INV_ROOT,   0,       CHROM_NONE,      false},
    {5, INV_ROOT,   0,       CHROM_NONE,      false},
    {3, INV_ROOT,   0,       CHROM_BORROW_IV, false},
    {0, INV_SECOND, 0,       CHROM_NONE,      false},
    {4, INV_ROOT,   EXT_7TH, CHROM_NONE,      false},
    {5, INV_ROOT,   0,       CHROM_NONE,      false},
    {1, INV_FIRST,  0,       CHROM_NONE,      false},
    {6, INV_ROOT,   EXT_7TH, CHROM_NONE,      false},
    {0, INV_ROOT,   0,       CHROM_NONE,      false},
}};

inline constexpr std::array<AutoArchetypePlanSlot, 16> kArchetypeMinor0 = {{
    {0, INV_ROOT,   0,       CHROM_NONE,       false},
    {3, INV_ROOT,   0,       CHROM_NONE,       false},
    {1, INV_FIRST,  EXT_7TH, CHROM_V_OF_V,     false},
    {4, INV_ROOT,   EXT_7TH, CHROM_NONE,       false},
    {5, INV_ROOT,   0,       CHROM_NONE,       false},
    {1, INV_FIRST,  0,       CHROM_NONE,       false},
    {4, INV_FIRST,  EXT_7TH, CHROM_NONE,       false},
    {0, INV_ROOT,   0,       CHROM_NONE,       false},
    {3, INV_ROOT,   0,       CHROM_NONE,       false},
    {1, INV_FIRST,  0,       CHROM_NEAPOLITAN, false},
    {0, INV_SECOND, 0,       CHROM_NONE,       false},
    {4, INV_ROOT,   EXT_7TH, CHROM_NONE,       false},
    {5, INV_ROOT,   0,       CHROM_NONE,       false},
    {1, INV_FIRST,  0,       CHROM_NONE,       false},
    {6, INV_ROOT,   EXT_7TH, CHROM_NONE,       false},
    {0, INV_ROOT,   0,       CHROM_NONE,       false},
}};

inline constexpr std::array<AutoArchetypePlanSlot, 16> kArchetypeMajor1 = {{
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
    {6, INV_FIRST, EXT_7TH, CHROM_NONE,       false},
    {0, INV_FIRST, 0,       CHROM_NONE,       false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {5, INV_ROOT,  0,       CHROM_BORROW_BVI, false},
    {3, INV_ROOT,  0,       CHROM_BORROW_IV,  false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       true},
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
    {4, INV_ROOT,  EXT_7TH, CHROM_V_OF_IV,    false},
    {3, INV_ROOT,  0,       CHROM_NONE,       false},
    {1, INV_ROOT,  EXT_7TH, CHROM_VII_OF_V,   false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {5, INV_ROOT,  0,       CHROM_NONE,       false},
    {1, INV_FIRST, EXT_7TH, CHROM_NONE,       false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       true},
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
}};

inline constexpr std::array<AutoArchetypePlanSlot, 16> kArchetypeMinor1 = {{
    {0, INV_ROOT,  0,       CHROM_NONE,     false},
    {6, INV_FIRST, EXT_7TH, CHROM_NONE,     false},
    {0, INV_FIRST, 0,       CHROM_NONE,     false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,     false},
    {5, INV_ROOT,  0,       CHROM_NONE,     false},
    {1, INV_FIRST, EXT_7TH, CHROM_NONE,     false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,     true},
    {0, INV_ROOT,  0,       CHROM_NONE,     false},
    {4, INV_ROOT,  EXT_7TH, CHROM_V_OF_IV,  false},
    {3, INV_ROOT,  0,       CHROM_NONE,     false},
    {1, INV_ROOT,  EXT_7TH, CHROM_VII_OF_V, false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,     false},
    {5, INV_ROOT,  0,       CHROM_NONE,     false},
    {1, INV_FIRST, EXT_7TH, CHROM_NONE,     false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,     true},
    {0, INV_ROOT,  0,       CHROM_NONE,     false},
}};

inline constexpr std::array<AutoArchetypePlanSlot, 16> kArchetypeMajor2 = {{
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
    {5, INV_ROOT,  EXT_7TH, CHROM_V_OF_II,    false},
    {1, INV_ROOT,  0,       CHROM_NONE,       false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {5, INV_ROOT,  0,       CHROM_NONE,       false},
    {3, INV_ROOT,  0,       CHROM_NONE,       false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       true},
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
    {2, INV_ROOT,  EXT_7TH, CHROM_V_OF_VI,    false},
    {5, INV_ROOT,  0,       CHROM_NONE,       false},
    {1, INV_ROOT,  EXT_7TH, CHROM_V_OF_V,     false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {0, INV_FIRST, 0,       CHROM_NONE,       false},
    {1, INV_FIRST, 0,       CHROM_NEAPOLITAN, false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
}};

inline constexpr std::array<AutoArchetypePlanSlot, 16> kArchetypeMinor2 = {{
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
    {5, INV_ROOT,  0,       CHROM_NONE,       false},
    {1, INV_FIRST, 0,       CHROM_NONE,       false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {5, INV_ROOT,  0,       CHROM_NONE,       false},
    {3, INV_ROOT,  0,       CHROM_NONE,       false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       true},
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
    {2, INV_ROOT,  EXT_7TH, CHROM_V_OF_VI,    false},
    {5, INV_ROOT,  0,       CHROM_NONE,       false},
    {1, INV_ROOT,  EXT_7TH, CHROM_V_OF_V,     false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {0, INV_FIRST, 0,       CHROM_NONE,       false},
    {1, INV_FIRST, 0,       CHROM_NEAPOLITAN, false},
    {4, INV_ROOT,  EXT_7TH, CHROM_NONE,       false},
    {0, INV_ROOT,  0,       CHROM_NONE,       false},
}};

inline constexpr const AutoArchetypePlanSlot* selectAutoArchetypeSlotO1(
    int variantIdx,
    int barIdx,
    bool isMajor,
    bool isNaturalMinor
) noexcept {
    if (barIdx < 0 || barIdx >= 16 || (!isMajor && isNaturalMinor)) return nullptr;
    const int v = ((variantIdx % 3) + 3) % 3;
    const std::size_t idx = static_cast<std::size_t>(barIdx);
    if (v == 0) return isMajor ? &kArchetypeMajor0[idx] : &kArchetypeMinor0[idx];
    if (v == 1) return isMajor ? &kArchetypeMajor1[idx] : &kArchetypeMinor1[idx];
    return isMajor ? &kArchetypeMajor2[idx] : &kArchetypeMinor2[idx];
}

// Zero-Allocation O(1) Bounded Outgoing Edge Scorer
inline void selectNextDegreeNumericO1(
    int fromDegree,
    int barIdx,
    double regTarget,
    double disTarget,
    double cadenceWeight,
    bool isFree,
    bool overrideMode,
    NextDegreeNumericResult& out
) noexcept {
    const TransitionRow& row = kTransitionLut[static_cast<std::size_t>(fromDegree & 7)];
    const int posIn8 = barIdx & 7;

    uint8_t bestDeg = row.edges[0].toDegree;
    double bestScore = -999.0;
    uint8_t bestOverride = 0;

    for (uint8_t i = 0; i < row.count; ++i) {
        const TransitionEdge& edge = row.edges[i];
        if (!edge.strict && !overrideMode && !isFree) continue;

        const uint8_t toDeg = edge.toDegree;
        const bool isTonicTarget = (toDeg == 0 || toDeg == 7);
        const bool isPredomTarget = (toDeg == 1 || toDeg == 3);
        const bool isMedSubTarget = (toDeg == 2 || toDeg == 5);
        const bool isDomTarget = (toDeg == 4 || toDeg == 6);

        const DegreeTemplate& targetTpl = kDegreeTemplates[toDeg];
        double tensionDist = targetTpl.baseTension - disTarget;
        if (tensionDist < 0.0) tensionDist = -tensionDist;
        double score = edge.weight * 1.15 - tensionDist * 0.75;

        if (static_cast<int>(toDeg) == fromDegree || (isTonicTarget && (fromDegree == 0 || fromDegree == 7))) {
            score -= 2.5;
        }

        if (posIn8 == 0) {
            if (fromDegree == 0 || fromDegree == 7) {
                if (toDeg == 5) score += 1.15;
                else if (toDeg == 2) score += 0.95;
                else if (isPredomTarget) score += 0.70;
                if (isTonicTarget) score -= 1.6;
            } else if (isTonicTarget) {
                score += 1.1;
            }
        } else if (posIn8 == 1) {
            if (toDeg == 3) score += 1.05;
            else if (isMedSubTarget) score += 0.90;
            else if (toDeg == 1) score += 0.70;
            if (isTonicTarget) score -= 1.4;
        } else if (posIn8 == 2) {
            if (isPredomTarget) score += 1.25;
            else if (isMedSubTarget) score += 0.65;
            if (isTonicTarget) score -= 1.4;
            if (toDeg == 4 || toDeg == 6) score -= 0.45;
        } else if (posIn8 == 3) {
            if (toDeg == 4) score += cadenceWeight * 1.65;
            else if (toDeg == 6) score += cadenceWeight * 0.6;
            if (isTonicTarget) score -= 1.3;
        } else if (posIn8 == 4) {
            if (barIdx >= 8) {
                if (toDeg == 5) score += 1.35;
                else if (isPredomTarget) score += 0.75;
                else if (isTonicTarget) score += 0.25;
            } else {
                if (isTonicTarget) score += 0.95;
                else if (toDeg == 5) score += 0.85;
                else if (isPredomTarget) score += 0.45;
            }
        } else if (posIn8 == 5) {
            if (isPredomTarget) score += 1.2;
            else if (isMedSubTarget) score += 0.7;
            if (isTonicTarget) score -= 1.4;
        } else if (posIn8 == 6) {
            if (toDeg == 4) score += cadenceWeight * 1.45;
            else if (toDeg == 6) score += cadenceWeight * 1.05;
            if (isTonicTarget) score -= 1.4;
        } else if (posIn8 == 7) {
            if (edge.cadenceType == CadenceType::Authentic) {
                score += cadenceWeight * 1.45;
            } else if (barIdx == 7 && edge.cadenceType == CadenceType::Deceptive && disTarget > 0.68) {
                score += cadenceWeight * 1.1;
            }
        }

        if (toDeg == 7 && regTarget > 0.72) score += 0.25;
        if (fromDegree == 1 && toDeg == 6) score -= 1.2;
        if (isDomTarget && (fromDegree == 4 || fromDegree == 6)) score -= 0.75;

        if (score > bestScore) {
            bestScore = score;
            bestDeg = toDeg;
            bestOverride = edge.strict ? 0 : 1;
        }
    }

    const bool isTonicDeg = (bestDeg == 0 || bestDeg == 7);
    const bool isDeceptiveSubmediant = (bestDeg == 5 && (fromDegree == 4 || fromDegree == 6));
    uint32_t extMask = 0;
    if (bestDeg == 4 || bestDeg == 6 || (!isTonicDeg && !isDeceptiveSubmediant && disTarget > 0.45)) extMask |= EXT_7TH;
    if (!isTonicDeg && !isDeceptiveSubmediant && bestDeg != 6 && disTarget > 0.62) extMask |= EXT_9TH;
    if (!isTonicDeg && !isDeceptiveSubmediant && bestDeg != 6 && disTarget > 0.78) extMask |= EXT_11TH;
    if (disTarget > 0.90 && (overrideMode || isFree)) extMask |= EXT_ALT;

    out.degreeIdx = bestDeg;
    out.registerRow = regTarget > 0.66 ? RegisterRow::C4 : (regTarget < 0.33 ? RegisterRow::C2 : RegisterRow::C3);
    out.extMask = extMask;
    out.overrideUsed = bestOverride;
}

/**
 * Zero-Allocation, Thread-Safe O(1) Deterministic SATB + Extension Voicing Solver.
 * Bit-for-bit C++20 mirror of TypeScript `solveVoicingNumericO1` in `src/engine/voiceLeading.ts`.
 * Uses stack-only 12-bit pitch-class bitmasks and fixed uint8_t[6] arrays — ZERO heap allocations!
 */
inline void solveVoicingNumericO1(
    const uint8_t* prevVoicing,
    int prevCount,
    int prevDegree, // -1 if none
    int tonicPc,
    bool isMajor,
    bool isNaturalMinor,
    int degreeIdx,
    RegisterRow registerRow,
    uint8_t inversionCode, // 0=R, 1=1st, 2=2nd
    uint32_t extMask,
    double spread,
    uint8_t motionCode,    // 0=CONTRARY, 1=OBLIQUE, 2=PARALLEL, 3=SIMILAR, 4=AUTO
    uint8_t wedgeExchCode, // 0=OFF, 1=WEDGE, 2=EXCH
    NumericVoicingBuffer& out,
    int motionDir = 1,     // 1 or -1
    uint8_t chromaticCode = CHROM_NONE,
    uint8_t prevChromaticCode = CHROM_NONE,
    bool strictPadOctave = false,
    double regTarget = -1.0
) noexcept {
    using namespace detail;

    const DegreeTemplate& tpl = kDegreeTemplates[static_cast<std::size_t>(degreeIdx & 7)];
    ChordPitchClassScratch pcScratch;
    fillChordPitchClassesO1(
        tonicPc,
        isMajor,
        isNaturalMinor,
        degreeIdx,
        extMask,
        pcScratch,
        chromaticCode
    );
    const uint16_t pcMask = pcScratch.pcMask;
    const int pcCount = static_cast<int>(pcScratch.count);
    const double tension = pcScratch.tension;
    const uint8_t* pcs = pcScratch.pcs;

    const int regBase = registerBaseMidi(registerRow) + (tpl.defaultOctaveBump > 0 ? 5 : 0);
    const int bassPc =
        (inversionCode == 1)
            ? static_cast<int>(pcs[1 % pcCount])
            : (inversionCode == 2)
                ? static_cast<int>(pcs[2 % pcCount])
                : static_cast<int>(pcs[0]);

    const bool hasPrev = (prevVoicing != nullptr) && (prevCount >= 4);
    const int prevBass = hasPrev ? static_cast<int>(prevVoicing[0]) : (regBase - 12);
    const int prevSop = hasPrev ? static_cast<int>(prevVoicing[3]) : (regBase + 15);
    const int prevTop = hasPrev ? static_cast<int>(prevVoicing[prevCount - 1]) : prevSop;
    const bool nextIsFourVoice = (pcCount <= 4);

    const int bassCenter = (registerRow == RegisterRow::C2) ? 40 : (registerRow == RegisterRow::C4) ? 52 : 46;
    double bassTarget = static_cast<double>(bassCenter) + static_cast<double>(prevBass - bassCenter) * 0.25;
    if (hasPrev && wedgeExchCode == 0) {
        if (motionCode == 2) {
            bassTarget = static_cast<double>(prevBass + motionDir * 4);
        } else if (motionCode == 3) {
            bassTarget = static_cast<double>(prevBass + motionDir * 3);
        } else if (motionCode == 1 && motionDir == -1) {
            bassTarget = static_cast<double>(prevBass);
        } else if (motionCode == 0) {
            bassTarget = static_cast<double>(prevBass - motionDir * 3);
        }
    }

    const int normTonicPc = mod12(tonicPc);
    const int leadingTonePc = (normTonicPc + 11) % 12;
    const int solvedBassPc = mod12(bassPc);
    const int prevBassPc = hasPrev ? mod12(prevBass) : -1;
    const bool isDominantClass = (chromaticCode == CHROM_NONE) && (degreeIdx == 4 || degreeIdx == 6);
    const int curSecLtPc = getSecondaryLeadingTonePc(normTonicPc, isMajor, chromaticCode);
    const int prevSecLtPc = hasPrev ? getSecondaryLeadingTonePc(normTonicPc, isMajor, prevChromaticCode) : -1;
    const bool prevSecLtResolves = (prevSecLtPc >= 0) && ((pcMask & (1u << ((prevSecLtPc + 1) % 12))) != 0);
    const bool prevSecLtSoftens  = (prevSecLtPc >= 0) && ((pcMask & (1u << ((prevSecLtPc + 11) % 12))) != 0);

    const bool isLtBass =
        (isDominantClass && (isMajor || !isNaturalMinor) && solvedBassPc == leadingTonePc) ||
        (curSecLtPc >= 0 && solvedBassPc == curSecLtPc);
    const int bassMax = isLtBass ? 57 : 58;
    const bool resolvesPrimaryLtBass =
        hasPrev &&
        prevChromaticCode == CHROM_NONE &&
        (prevDegree == 4 || prevDegree == 6) &&
        (isMajor || !isNaturalMinor) &&
        prevBassPc == leadingTonePc &&
        solvedBassPc == normTonicPc &&
        prevBass + 1 <= 58;
    const bool resolvesSecLtBass =
        hasPrev &&
        prevSecLtPc >= 0 &&
        prevBassPc == prevSecLtPc &&
        solvedBassPc == ((prevSecLtPc + 1) % 12) &&
        prevBass + 1 <= 58;
    const bool resolvesLtBass = !strictPadOctave && (resolvesPrimaryLtBass || resolvesSecLtBass);

    int primaryBass = 0;
    int altBass = 0;
    int bassCandCount = 1;
    if (strictPadOctave) {
        const int rowBase = registerBaseMidi(registerRow);
        const int rowTonic = rowBase + normTonicPc;
        const int bassOffset = (solvedBassPc - normTonicPc + 12) % 12;
        const int exactPadBass = rowTonic + bassOffset + (tpl.defaultOctaveBump > 0 ? 12 : 0);
        primaryBass = std::max(36, std::min(84, exactPadBass));
        altBass = primaryBass;
        bassCandCount = 1;
    } else {
        primaryBass = resolvesLtBass
            ? (prevBass + 1)
            : nearestPitchForPc(solvedBassPc, bassTarget, 36, bassMax);
        altBass = (primaryBass >= 48) ? (primaryBass - 12) : (primaryBass + 12);
        bassCandCount = (hasPrev && !resolvesLtBass && altBass >= 36 && altBass <= bassMax) ? 2 : 1;
    }

    const int b6Pc = (normTonicPc + 8) % 12;
    const bool isHarmonicMinor = !isMajor && !isNaturalMinor;
    const bool prevWasDom =
        hasPrev &&
        prevChromaticCode == CHROM_NONE &&
        (prevDegree == 4 || prevDegree == 6) &&
        (isMajor || !isNaturalMinor);
    const bool resolvesDomToTonic =
        prevWasDom && chromaticCode == CHROM_NONE && (degreeIdx == 0 || degreeIdx == 7);
    const bool resolvesDomToDecep =
        prevWasDom && (degreeIdx == 5 || chromaticCode == CHROM_BORROW_BVI);
    const bool resolvesLtAnyExit =
        prevWasDom && degreeIdx != prevDegree && ((pcMask & (1u << leadingTonePc)) == 0);
    const bool isDiminishedChord =
        chromaticCode == CHROM_VII_OF_V ||
        (chromaticCode == CHROM_NONE &&
         ((degreeIdx == 6 && (isMajor || !isNaturalMinor)) || (degreeIdx == 1 && !isMajor)));

    const int prevSopPc   = hasPrev ? mod12(prevSop) : -1;
    const int prevAltoPc  = hasPrev ? mod12(static_cast<int>(prevVoicing[2])) : -1;
    const int prevTenorPc = hasPrev ? mod12(static_cast<int>(prevVoicing[1])) : -1;
    int prevChordSeventhPc = -1;
    if (hasPrev && prevDegree >= 0) {
        int candPrevSevPc = -1;
        if (prevChromaticCode != CHROM_NONE) {
            candPrevSevPc = getChromaticSeventhPc(normTonicPc, isMajor, prevChromaticCode);
        } else {
            const DegreeTemplate& pTpl = kDegreeTemplates[static_cast<std::size_t>(prevDegree & 7)];
            const int pRootOff = isMajor
                ? static_cast<int>(pTpl.rootOffsetMajor)
                : (prevDegree == 6 && isNaturalMinor ? 10 : static_cast<int>(pTpl.rootOffsetMinor));
            const int pSevInt = isMajor
                ? static_cast<int>(pTpl.seventhMajor)
                : (isNaturalMinor ? static_cast<int>(pTpl.seventhMinorNat) : static_cast<int>(pTpl.seventhMinorHarm));
            candPrevSevPc = (normTonicPc + pRootOff + pSevInt) % 12;
        }
        if (candPrevSevPc >= 0 &&
            (prevBassPc == candPrevSevPc ||
             prevTenorPc == candPrevSevPc ||
             prevAltoPc == candPrevSevPc ||
             prevSopPc == candPrevSevPc)) {
            prevChordSeventhPc = candPrevSevPc;
        }
    }
    const bool prevSeventhHasStepDown =
        prevChordSeventhPc >= 0 &&
        ((pcMask & ((1u << ((prevChordSeventhPc + 11) % 12)) |
                    (1u << ((prevChordSeventhPc + 10) % 12)))) != 0);
    const bool prevSeventhHoldAllowed =
        prevChordSeventhPc >= 0 &&
        !prevSeventhHasStepDown &&
        ((pcMask & (1u << prevChordSeventhPc)) != 0);

    const int coreCheckCount = pcCount < 4 ? pcCount : 4;
    const int searchPcs = pcCount < 4 ? pcCount : 4;
    const int spreadSpan = jsRound(14.0 + spread * 14.0);

    const int initSopMax = strictPadOctave ? std::min(104, std::max(84, primaryBass + 28)) : 84;
    const int initSopCap = strictPadOctave ? std::min(100, std::max(82, primaryBass + spreadSpan)) : 82;
    int bestBass = primaryBass;
    int bestSop = nearestPitchForPc(
        static_cast<int>(pcs[0]),
        static_cast<double>(std::min(initSopCap, std::max(60, primaryBass + spreadSpan))),
        58,
        initSopMax
    );
    int bestAlto = std::max(primaryBass + 4, bestSop - 5);
    int bestTenor = std::max(primaryBass + 2, bestAlto - 5);
    double bestCost = 1e9;
    int primaryBestHardViol = 1;
    const bool enforceStrictParallels = (motionCode != 2);

    for (int bi = 0; bi < bassCandCount; ++bi) {
        const int bass = (bi == 0) ? primaryBass : altBass;
        const int bassDelta = bass - prevBass;
        const int absBassDelta = bassDelta < 0 ? -bassDelta : bassDelta;

        uint8_t effMotion = motionCode;
        if (motionCode == 4) {
            const int pSopPc = mod12(prevSop);
            const bool hasSopCommonTone = hasPrev && ((pcMask & (1u << pSopPc)) != 0);
            if (absBassDelta == 1 || absBassDelta == 2 || degreeIdx == 4 || degreeIdx == 6) {
                effMotion = 0; // CONTRARY
            } else if (hasSopCommonTone && absBassDelta <= 5) {
                effMotion = 1; // OBLIQUE
            } else {
                effMotion = 0; // CONTRARY
            }
        }

        const bool primaryBassClean =
            !hasPrev ||
            (primaryBestHardViol == 0 &&
             primaryBass <= static_cast<int>(prevVoicing[1]) &&
             std::abs(primaryBass - prevBass) <= 12);
        double bCost = resolvesLtBass
            ? 0.0
            : (bi == 0
                ? 0.0
                : (primaryBassClean ? 210.0 : 20.0) +
                  std::abs(static_cast<double>(bass) - bassTarget) * 0.4);
        int bHardViol = 0;
        if (hasPrev && enforceStrictParallels) {
            if (bass > static_cast<int>(prevVoicing[1])) {
                bCost += 95.0;
                bHardViol = 1;
            }
            if (absBassDelta > 12) {
                bCost += 140.0;
                bHardViol = 1;
            }
        }

        const int sopMax = strictPadOctave ? std::min(104, std::max(86, bass + 28)) : 86;
        const int sopTargetCap = strictPadOctave ? std::min(100, std::max(82, bass + spreadSpan)) : 82;
        double sopTarget = static_cast<double>(bass + spreadSpan);
        if (sopTarget < 60.0) sopTarget = 60.0;
        if (sopTarget > static_cast<double>(sopTargetCap)) sopTarget = static_cast<double>(sopTargetCap);

        if (hasPrev && !(strictPadOctave && absBassDelta >= 7)) {
            if (wedgeExchCode == 1) {
                sopTarget = static_cast<double>(bassDelta >= 0 ? (prevSop - 3) : (prevSop + 3));
            } else if (wedgeExchCode == 2) {
                if ((pcMask & (1u << prevBassPc)) != 0) {
                    sopTarget = static_cast<double>(
                        nearestPitchForPc(prevBassPc, static_cast<double>(prevSop), 60, sopMax)
                    );
                }
            } else if (effMotion == 0) {
                if (bassDelta != 0) {
                    sopTarget = static_cast<double>(bassDelta > 0 ? (prevSop - 2) : (prevSop + 2));
                } else {
                    sopTarget = static_cast<double>(prevSop + motionDir * 2);
                }
            } else if (effMotion == 1) {
                sopTarget = static_cast<double>(
                    motionDir == 1 ? prevSop : (prevSop + (prevSop > 74 ? -4 : 4))
                );
            } else if (effMotion == 2) {
                const int step = absBassDelta > 0 ? absBassDelta : 3;
                sopTarget = static_cast<double>(prevSop + motionDir * step);
            } else {
                sopTarget = static_cast<double>(prevSop + motionDir * (absBassDelta >= 4 ? 2 : 5));
            }
        }

        const bool barHasTendency =
            hasPrev &&
            (resolvesDomToTonic ||
             resolvesDomToDecep ||
             resolvesLtAnyExit ||
             (prevSecLtResolves && prevSopPc == prevSecLtPc) ||
             (prevChordSeventhPc >= 0 && prevSopPc == prevChordSeventhPc));
        const bool glyphContourActive =
            (regTarget >= 0.0) && !strictPadOctave && (wedgeExchCode == 0) && !barHasTendency;
        const double glyphContourDelta =
            glyphContourActive ? ((64.0 + regTarget * 16.0) - static_cast<double>(prevSop)) : 0.0;
        if (glyphContourActive) {
            const double contourSop = 64.0 + regTarget * 16.0;
            if (!hasPrev) {
                sopTarget = static_cast<double>(std::max(62, std::min(80, jsRound(contourSop))));
            } else if (motionCode == 4 || motionCode == 0) {
                const double pull = std::max(-5.0, std::min(6.0, (contourSop - sopTarget) * 0.72));
                const int minSafeSop = std::max(62, static_cast<int>(prevVoicing[2]));
                sopTarget = static_cast<double>(std::max(minSafeSop, std::min(80, jsRound(sopTarget + pull))));
            }
        }

        const int prevTenor = hasPrev
            ? static_cast<int>(prevVoicing[1])
            : jsRound(static_cast<double>(bass) + (sopTarget - static_cast<double>(bass)) * 0.42);
        const int prevAlto = hasPrev
            ? static_cast<int>(prevVoicing[2])
            : jsRound(static_cast<double>(bass) + (sopTarget - static_cast<double>(bass)) * 0.72);
        const int sopMin =
            (hasPrev && prevChordSeventhPc >= 0 && prevSopPc == prevChordSeventhPc)
                ? std::max(54, bass + 8)
                : std::max(56, bass + 8);
        const double sopTrackWeight =
            (glyphContourActive && std::abs(glyphContourDelta) >= 3.0) ? 1.85 : 1.1;
        const double softContraryPen =
            (glyphContourActive && std::abs(glyphContourDelta) >= 4.0) ? 2.0 : 10.0;

        for (int si = 0; si < searchPcs; ++si) {
            const int sPc = static_cast<int>(pcs[si]);
            const int candSop0 = findPitchInRange(sPc, sopTarget, sopMin, sopMax);
            if (candSop0 < 0 || candSop0 <= bass + 6) continue;
            const int sopCandCount =
                (hasPrev && candSop0 <= prevAlto + 2 && candSop0 + 12 <= sopMax && (candSop0 + 12 - prevSop) <= 12)
                    ? 2
                    : 1;

            for (int so = 0; so < sopCandCount; ++so) {
                const int candSop = (so == 0) ? candSop0 : (candSop0 + 12);

                double sCost = std::abs(static_cast<double>(candSop) - sopTarget) * sopTrackWeight;
                int sHardViol = bHardViol;
                const int sopDelta = candSop - prevSop;
                if (effMotion == 0 && bassDelta != 0 && sopDelta * bassDelta > 0) sCost += softContraryPen;
                if (effMotion == 1 && motionDir == 1 && sopDelta != 0) sCost += 8.0;
                if (effMotion == 1 && motionDir == -1 && sopDelta == 0) sCost += 6.0;
                if ((effMotion == 2 || effMotion == 3) && sopDelta * motionDir < 0) sCost += 10.0;
                if (si == 1 || si == 3) sCost -= 1.0;

                if (hasPrev && enforceStrictParallels) {
                    if (std::abs(sopDelta) > 12) {
                        sCost += 120.0;
                        sHardViol = 1;
                    }
                    if (isHarmonicMinor &&
                        std::abs(sopDelta) == 3 &&
                        ((prevSopPc == leadingTonePc && sPc == b6Pc) ||
                         (prevSopPc == b6Pc && sPc == leadingTonePc))) {
                        sCost += 260.0;
                        sHardViol = 1;
                    }
                    if ((resolvesDomToTonic || resolvesDomToDecep || resolvesLtAnyExit) &&
                        prevSopPc == leadingTonePc &&
                        candSop != prevSop + 1) {
                        sCost += 90.0;
                        sHardViol = 1;
                    }
                    if (prevSecLtResolves &&
                        prevSopPc == prevSecLtPc &&
                        candSop != prevSop + 1 &&
                        !(prevSecLtSoftens && candSop == prevSop - 1)) {
                        sCost += 55.0;
                    }
                    if (prevChordSeventhPc >= 0 &&
                        prevSopPc == prevChordSeventhPc &&
                        candSop != prevSop - 1 &&
                        candSop != prevSop - 2 &&
                        !(candSop == prevSop && prevSeventhHoldAllowed)) {
                        sCost += 85.0;
                        sHardViol = 1;
                    }
                    if (candSop < prevAlto) {
                        sCost += 85.0;
                        sHardViol = 1;
                    }
                    if (bassDelta * sopDelta > 0 && std::abs(sopDelta) > 2) {
                        const int bsInt = (candSop - bass) % 12;
                        if (bsInt == 7 || bsInt == 0) {
                            sCost += 95.0;
                            sHardViol = 1;
                        }
                    }
                    if (nextIsFourVoice && prevCount > 4) {
                        const bool topIsR1 = hasParallelPerfect(prevBass, prevTop, bass, candSop);
                        if (topIsR1) {
                            sCost += 400.0;
                            sHardViol = 1;
                        }
                        if (hasContraryPerfect(prevBass, prevTop, bass, candSop)) {
                            sCost += 180.0;
                            sHardViol = 1;
                        }
                        const int topDelta = candSop - prevTop;
                        if (!topIsR1 && bassDelta * topDelta > 0 && std::abs(topDelta) > 2) {
                            const int bsInt = (candSop - bass) % 12;
                            if (bsInt == 7 || bsInt == 0) {
                                sCost += 110.0;
                                sHardViol = 1;
                            }
                        }
                    }
                }

                const double bsPar =
                    (hasPrev && enforceStrictParallels)
                        ? ((hasParallelPerfect(prevBass, prevSop, bass, candSop) ? 400.0 : 0.0) +
                           (hasContraryPerfect(prevBass, prevSop, bass, candSop) ? 180.0 : 0.0))
                        : 0.0;
                if (bsPar > 0.0) sHardViol = 1;

                const int aAnchor = std::max(bass + 5, candSop - (glyphContourDelta <= -3.0 ? 9 : 5));
                const double aBlend = (glyphContourDelta <= -3.0)
                    ? (static_cast<double>(prevAlto) * 0.25 + static_cast<double>(aAnchor) * 0.75)
                    : ((static_cast<double>(prevAlto) + static_cast<double>(aAnchor)) * 0.5);
                const double aIdeal = std::min(
                    static_cast<double>(candSop - 2),
                    std::max(static_cast<double>(std::max(bass + 5, candSop - 11)), aBlend)
                );

                for (int ai = 0; ai < searchPcs; ++ai) {
                    const int aPc = static_cast<int>(pcs[ai]);
                    const int candAlto = findPitchInRange(aPc, aIdeal, bass + 4, candSop - 1);
                    if (candAlto < 0 || candAlto >= candSop || candAlto <= bass + 3) continue;

                    double aTendCost = 0.0;
                    int aHardViol = sHardViol;
                    if (hasPrev && enforceStrictParallels) {
                        const int altoDelta = candAlto - prevAlto;
                        if (std::abs(altoDelta) > 12) {
                            aTendCost += 120.0;
                            aHardViol = 1;
                        }
                        if (isHarmonicMinor &&
                            std::abs(altoDelta) == 3 &&
                            ((prevAltoPc == leadingTonePc && aPc == b6Pc) ||
                             (prevAltoPc == b6Pc && aPc == leadingTonePc))) {
                            aTendCost += 260.0;
                            aHardViol = 1;
                        }
                        if (resolvesDomToDecep) {
                            if (prevAltoPc == leadingTonePc && candAlto != prevAlto + 1) {
                                aTendCost += 86.0;
                                aHardViol = 1;
                            }
                        } else if (resolvesDomToTonic || resolvesLtAnyExit) {
                            if (prevAltoPc == leadingTonePc &&
                                candAlto != prevAlto + 1 &&
                                candAlto != prevAlto - 4) {
                                aTendCost += 46.0;
                                aHardViol = 1;
                            }
                        }
                        if (prevSecLtResolves &&
                            prevAltoPc == prevSecLtPc &&
                            candAlto != prevAlto + 1 &&
                            !(prevSecLtSoftens && candAlto == prevAlto - 1)) {
                            aTendCost += 45.0;
                        }
                        if (prevChordSeventhPc >= 0 &&
                            prevAltoPc == prevChordSeventhPc &&
                            candAlto != prevAlto - 1 &&
                            candAlto != prevAlto - 2 &&
                            !(candAlto == prevAlto && prevSeventhHoldAllowed)) {
                            aTendCost += 80.0;
                            aHardViol = 1;
                        }
                        if (candAlto > prevSop || candAlto < prevTenor) {
                            aTendCost += 85.0;
                            aHardViol = 1;
                        }
                    }

                    const double baPar =
                        (hasPrev && enforceStrictParallels)
                            ? ((hasParallelPerfect(prevBass, prevAlto, bass, candAlto) ? 400.0 : 0.0) +
                               (hasContraryPerfect(prevBass, prevAlto, bass, candAlto) ? 180.0 : 0.0))
                            : 0.0;
                    const double asPar =
                        (hasPrev && enforceStrictParallels)
                            ? ((hasParallelPerfect(prevAlto, prevSop, candAlto, candSop) ? 400.0 : 0.0) +
                               (hasContraryPerfect(prevAlto, prevSop, candAlto, candSop) ? 180.0 : 0.0))
                            : 0.0;
                    if (baPar > 0.0 || asPar > 0.0) aHardViol = 1;

                    const int tAnchor = std::max(bass + 3, candAlto - (glyphContourDelta <= -3.0 ? 8 : 5));
                    const double tBlend = (glyphContourDelta <= -3.0)
                        ? (static_cast<double>(prevTenor) * 0.25 + static_cast<double>(tAnchor) * 0.75)
                        : ((static_cast<double>(prevTenor) + static_cast<double>(tAnchor)) * 0.5);
                    const double tIdeal = std::min(
                        static_cast<double>(candAlto - 2),
                        std::max(static_cast<double>(std::max(bass + 3, candAlto - 11)), tBlend)
                    );

                    for (int ti = 0; ti < searchPcs; ++ti) {
                        const int tPc = static_cast<int>(pcs[ti]);
                        const int candTenor = findPitchInRange(tPc, tIdeal, bass + 2, candAlto - 1);
                        if (candTenor < 0 || candTenor >= candAlto || candTenor <= bass) continue;

                        double cost = bCost + sCost + aTendCost + bsPar + baPar + asPar;
                        int hardViol = aHardViol;

                        if (hasPrev && enforceStrictParallels) {
                            if (hasParallelPerfect(prevBass, prevTenor, bass, candTenor))   { cost += 400.0; hardViol = 1; }
                            if (hasParallelPerfect(prevTenor, prevAlto, candTenor, candAlto)) { cost += 400.0; hardViol = 1; }
                            if (hasParallelPerfect(prevTenor, prevSop, candTenor, candSop))   { cost += 400.0; hardViol = 1; }
                            if (hasContraryPerfect(prevBass, prevTenor, bass, candTenor))   { cost += 180.0; hardViol = 1; }
                            if (hasContraryPerfect(prevTenor, prevAlto, candTenor, candAlto)) { cost += 180.0; hardViol = 1; }
                            if (hasContraryPerfect(prevTenor, prevSop, candTenor, candSop))   { cost += 180.0; hardViol = 1; }
                            if (candTenor > prevAlto || candTenor < prevBass)               { cost += 85.0;  hardViol = 1; }

                            const int tenorDelta = candTenor - prevTenor;
                            if (std::abs(tenorDelta) > 12) {
                                cost += 120.0;
                                hardViol = 1;
                            }
                            if (isHarmonicMinor &&
                                std::abs(tenorDelta) == 3 &&
                                ((prevTenorPc == leadingTonePc && tPc == b6Pc) ||
                                 (prevTenorPc == b6Pc && tPc == leadingTonePc))) {
                                cost += 260.0;
                                hardViol = 1;
                            }
                            if (resolvesDomToDecep) {
                                if (prevTenorPc == leadingTonePc && candTenor != prevTenor + 1) {
                                    cost += 86.0;
                                    hardViol = 1;
                                }
                            } else if (resolvesDomToTonic || resolvesLtAnyExit) {
                                if (prevTenorPc == leadingTonePc &&
                                    candTenor != prevTenor + 1 &&
                                    candTenor != prevTenor - 4) {
                                    cost += 46.0;
                                    hardViol = 1;
                                }
                            }
                            if (prevSecLtResolves &&
                                prevTenorPc == prevSecLtPc &&
                                candTenor != prevTenor + 1 &&
                                !(prevSecLtSoftens && candTenor == prevTenor - 1)) {
                                cost += 45.0;
                            }
                            if (prevChordSeventhPc >= 0 &&
                                prevTenorPc == prevChordSeventhPc &&
                                candTenor != prevTenor - 1 &&
                                candTenor != prevTenor - 2 &&
                                !(candTenor == prevTenor && prevSeventhHoldAllowed)) {
                                cost += 80.0;
                                hardViol = 1;
                            }
                        }

                        const uint32_t mask =
                            (1u << solvedBassPc) | (1u << tPc) | (1u << aPc) | (1u << sPc);
                        for (int c = 0; c < coreCheckCount; ++c) {
                            if ((mask & (1u << pcs[c])) == 0) {
                                if (c == 1 || c == 3) hardViol = 1;
                                const double fifthMissCost = isDiminishedChord ? 65.0 : 12.0;
                                cost += (c == 2 && coreCheckCount >= 4)
                                    ? fifthMissCost
                                    : ((c == 1 || c == 3) ? 120.0 : 54.0);
                            }
                        }

                        if (coreCheckCount >= 4) {
                            const int curSeventhPc = static_cast<int>(pcs[3]);
                            int sevCount = 0;
                            if (solvedBassPc == curSeventhPc) ++sevCount;
                            if (tPc == curSeventhPc) ++sevCount;
                            if (aPc == curSeventhPc) ++sevCount;
                            if (sPc == curSeventhPc) ++sevCount;
                            if (sevCount > 1) {
                                cost += 140.0 * static_cast<double>(sevCount - 1);
                                hardViol = 1;
                            }
                        }

                        if (resolvesDomToDecep && enforceStrictParallels) {
                            int thirdCount = 0;
                            if (solvedBassPc == normTonicPc) ++thirdCount;
                            if (tPc == normTonicPc) ++thirdCount;
                            if (aPc == normTonicPc) ++thirdCount;
                            if (sPc == normTonicPc) ++thirdCount;
                            if (thirdCount < 2) cost += 24.0;
                        }

                        if (inversionCode == 0 && coreCheckCount == 3 && !resolvesDomToDecep) {
                            if (tPc == solvedBassPc || aPc == solvedBassPc || sPc == solvedBassPc) cost -= 6.0;
                        }
                        if (inversionCode == 2 && coreCheckCount == 3) {
                            if (tPc == solvedBassPc || aPc == solvedBassPc || sPc == solvedBassPc) cost -= 12.0;
                        } else if (inversionCode == 1 && coreCheckCount == 3) {
                            const bool bassDoubled =
                                (tPc == solvedBassPc || aPc == solvedBassPc || sPc == solvedBassPc);
                            if (chromaticCode == CHROM_NEAPOLITAN) {
                                if (bassDoubled) cost -= 12.0;
                                int b2Count = 0;
                                const int root0 = static_cast<int>(pcs[0]);
                                if (tPc == root0) ++b2Count;
                                if (aPc == root0) ++b2Count;
                                if (sPc == root0) ++b2Count;
                                if (b2Count > 1) cost += 12.0;
                            } else if (chromaticCode == CHROM_NONE && degreeIdx == 1) {
                                if (bassDoubled) cost -= 10.0;
                            } else if (chromaticCode == CHROM_NONE && (degreeIdx == 0 || degreeIdx == 7) && isMajor) {
                                if (bassDoubled) cost += 10.0;
                            }
                        } else if (chromaticCode == CHROM_NONE && degreeIdx == 3 && isHarmonicMinor) {
                            int b6Count = 0;
                            if (tPc == b6Pc) ++b6Count;
                            if (aPc == b6Pc) ++b6Count;
                            if (sPc == b6Pc) ++b6Count;
                            if (b6Count > 1) cost += 18.0;
                        }

                        if (isDominantClass) {
                            int ltCount = 0;
                            if (solvedBassPc == leadingTonePc) ++ltCount;
                            if (tPc == leadingTonePc) ++ltCount;
                            if (aPc == leadingTonePc) ++ltCount;
                            if (sPc == leadingTonePc) ++ltCount;
                            if (ltCount > 1) {
                                cost += 75.0 * static_cast<double>(ltCount - 1);
                                hardViol = 1;
                            }
                            if (ltCount == 0 && (isMajor || !isNaturalMinor)) cost += 55.0;
                            if (degreeIdx == 4 && (isMajor || !isNaturalMinor)) {
                                if (tPc == leadingTonePc) {
                                    if (candTenor <= 46) cost += 32.0;
                                    if (coreCheckCount >= 4 &&
                                        sPc == static_cast<int>(pcs[3]) &&
                                        (candSop - candTenor) <= 6) {
                                        cost += 58.0;
                                    }
                                }
                                if (coreCheckCount >= 4 &&
                                    tPc == static_cast<int>(pcs[3]) &&
                                    aPc == static_cast<int>(pcs[0])) {
                                    cost += 28.0;
                                }
                            }
                        } else if (curSecLtPc >= 0) {
                            int secLtCount = 0;
                            if (solvedBassPc == curSecLtPc) ++secLtCount;
                            if (tPc == curSecLtPc) ++secLtCount;
                            if (aPc == curSecLtPc) ++secLtCount;
                            if (sPc == curSecLtPc) ++secLtCount;
                            if (secLtCount > 1) {
                                cost += 75.0 * static_cast<double>(secLtCount - 1);
                                hardViol = 1;
                            }
                        }

                        cost += std::abs(candAlto - prevAlto) * 0.55 +
                                std::abs(candTenor - prevTenor) * 0.55;
                        if (candTenor < 48) cost += static_cast<double>(48 - candTenor) * 1.4;
                        if (candSop - candAlto > 12)  { cost += 95.0; hardViol = 1; }
                        if (candAlto - candTenor > 12) { cost += 95.0; hardViol = 1; }

                        if (cost < bestCost) {
                            bestCost = cost;
                            bestBass = bass;
                            bestSop = candSop;
                            bestAlto = candAlto;
                            bestTenor = candTenor;
                            if (bi == 0) primaryBestHardViol = hardViol;
                        }
                    }
                }
            }
        }
    }

    if (bestCost >= 1e9) {
        bestTenor = nextPitchAbove(static_cast<int>(pcs[1 % coreCheckCount]), bestBass + 2);
        bestAlto  = nextPitchAbove(static_cast<int>(pcs[2 % coreCheckCount]), bestTenor);
        bestSop   = nextPitchAbove(static_cast<int>(pcs[coreCheckCount >= 4 ? 3 : 0]), bestAlto);
    }

    uint8_t* notes = out.notes;
    int vCount = 0;
    vCount = pushUniqueUint8(notes, vCount, bestBass);
    vCount = pushUniqueUint8(notes, vCount, bestTenor);
    vCount = pushUniqueUint8(notes, vCount, bestAlto);
    vCount = pushUniqueUint8(notes, vCount, bestSop);

    uint32_t usedPcMask =
        (1u << solvedBassPc) |
        (1u << (bestTenor % 12)) |
        (1u << (bestAlto % 12)) |
        (1u << (bestSop % 12));

    if (pcCount >= 5 && vCount < 6) {
        int ceilingBase = bestSop;
        const int bassDeltaFinal = bestBass - prevBass;
        for (int i = 4; i < pcCount && vCount < 6; ++i) {
            const int extPc = static_cast<int>(pcs[i]);
            if ((usedPcMask & (1u << extPc)) != 0) continue;
            if (ceilingBase >= 96) continue;

            const int rem = mod12(extPc - mod12(ceilingBase + 1));
            const int cand1 = ceilingBase + 1 + rem;
            const int cand2 = cand1 + 12;
            const bool isOuterTop = (i == pcCount - 1) || (vCount == 5);

            int chosenExt = -1;
            for (int attempt = 0; attempt < 2; ++attempt) {
                const int cand = (attempt == 0) ? cand1 : cand2;
                if (cand > 96 || cand <= ceilingBase) continue;

                int extUnsafe = 0;
                if (hasPrev && enforceStrictParallels) {
                    if (vCount < prevCount) {
                        const int prevExt = static_cast<int>(prevVoicing[vCount]);
                        for (int k = 0; k < vCount; ++k) {
                            if (hasParallelPerfect(static_cast<int>(prevVoicing[k]), prevExt, static_cast<int>(notes[k]), cand) ||
                                hasContraryPerfect(static_cast<int>(prevVoicing[k]), prevExt, static_cast<int>(notes[k]), cand)) {
                                extUnsafe = 1;
                                break;
                            }
                        }
                    }
                    if (extUnsafe == 0 && isOuterTop) {
                        const int topDelta = cand - prevTop;
                        if (hasParallelPerfect(prevBass, prevTop, bestBass, cand) ||
                            hasContraryPerfect(prevBass, prevTop, bestBass, cand) ||
                            (bassDeltaFinal * topDelta > 0 &&
                             std::abs(topDelta) > 2 &&
                             (((cand - bestBass) % 12) == 7 || ((cand - bestBass) % 12) == 0))) {
                            extUnsafe = 1;
                        }
                    }
                }
                if (extUnsafe == 0) {
                    chosenExt = cand;
                    break;
                }
            }

            if (chosenExt > ceilingBase) {
                vCount = pushUniqueUint8(notes, vCount, chosenExt);
                usedPcMask |= (1u << (chosenExt % 12));
                ceilingBase = chosenExt;
            }
        }
    }

    sortFixedUint8(notes, vCount);
    out.count = static_cast<uint8_t>(vCount);
    out.tension = tension;

    int anyParallel = 0;
    const int pairLimit = (hasPrev && prevVoicing != nullptr)
        ? (prevCount < vCount ? prevCount : vCount)
        : 0;
    if (prevVoicing != nullptr && pairLimit >= 2) {
        for (int a = 0; a < pairLimit && anyParallel == 0; ++a) {
            for (int b = a + 1; b < pairLimit; ++b) {
                if (hasParallelPerfect(
                        static_cast<int>(prevVoicing[a]),
                        static_cast<int>(prevVoicing[b]),
                        static_cast<int>(notes[a]),
                        static_cast<int>(notes[b]))) {
                    anyParallel = 1;
                    break;
                }
            }
        }
    }
    out.parallelClean = (anyParallel == 0) ? 1 : 0;

    if (prevDegree < 0) {
        out.auditCode = AuditReasonCode::Anchor;
    } else {
        const TransitionEdge* edge = lookupTransitionEdge(prevDegree, degreeIdx);
        out.auditCode = edge
            ? (edge->strict ? AuditReasonCode::StrictEdge : AuditReasonCode::OverrideEdge)
            : AuditReasonCode::FreeLeap;
    }

    computeICVNumericO1(notes, static_cast<std::size_t>(vCount), out.icv);
}

} // namespace inessa
