#pragma once

#include <array>
#include <cstddef>
#include <cstdint>

namespace inessa {

// Pure numeric chromatic chord codes (exact match with harmonyLut.ts)
inline constexpr uint8_t CHROM_NONE       = 0;
inline constexpr uint8_t CHROM_V_OF_V     = 1;
inline constexpr uint8_t CHROM_V_OF_VI    = 2;
inline constexpr uint8_t CHROM_V_OF_IV    = 3;
inline constexpr uint8_t CHROM_V_OF_II    = 4;
inline constexpr uint8_t CHROM_VII_OF_V   = 5;
inline constexpr uint8_t CHROM_BORROW_IV  = 6;
inline constexpr uint8_t CHROM_BORROW_BVI = 7;
inline constexpr uint8_t CHROM_NEAPOLITAN = 8;

// Extension modifier bitmask flags
inline constexpr uint32_t EXT_7TH  = 1u << 0;
inline constexpr uint32_t EXT_9TH  = 1u << 1;
inline constexpr uint32_t EXT_11TH = 1u << 2;
inline constexpr uint32_t EXT_13TH = 1u << 3;
inline constexpr uint32_t EXT_ALT  = 1u << 4;
inline constexpr uint32_t EXT_DISS = 1u << 5;

enum class AuditReasonCode : uint8_t {
    Anchor = 0,
    StrictEdge = 1,
    OverrideEdge = 2,
    FreeLeap = 3
};

enum class RegisterRow : uint8_t {
    C2 = 0,
    C3 = 1,
    C4 = 2
};

inline constexpr int registerBaseMidi(RegisterRow row) noexcept {
    switch (row) {
        case RegisterRow::C2: return 36;
        case RegisterRow::C4: return 60;
        case RegisterRow::C3:
        default:              return 48;
    }
}

enum class FunctionTag : uint8_t {
    Tonic = 0,
    Predominant = 1,
    Mediant = 2,
    Dominant = 3,
    Submediant = 4,
    Leading = 5
};

enum class CadenceType : uint8_t {
    None = 0,
    Authentic = 1,
    Half = 2,
    Deceptive = 3,
    Plagal = 4
};

struct DegreeTemplate {
    uint8_t degreeIdx;
    FunctionTag functionTag;
    uint8_t rootOffsetMinor;
    uint8_t rootOffsetMajor;
    uint8_t triadMinorHarm[3];
    uint8_t triadMinorNat[3];
    uint8_t triadMajor[3];
    uint8_t seventhMinorHarm;
    uint8_t seventhMinorNat;
    uint8_t seventhMajor;
    double baseTension;
    uint8_t defaultOctaveBump;
};

inline constexpr std::array<DegreeTemplate, 8> kDegreeTemplates = {{
    {0, FunctionTag::Tonic,       0,  0, {0, 3, 7}, {0, 3, 7}, {0, 4, 7}, 10, 10, 11, 0.08,  0},
    {1, FunctionTag::Predominant, 2,  2, {0, 3, 6}, {0, 3, 6}, {0, 3, 7}, 10, 10, 10, 0.48,  0},
    {2, FunctionTag::Mediant,     3,  4, {0, 4, 7}, {0, 4, 7}, {0, 3, 7}, 11, 11, 10, 0.24,  0},
    {3, FunctionTag::Predominant, 5,  5, {0, 3, 7}, {0, 3, 7}, {0, 4, 7}, 10, 10, 11, 0.42,  0},
    {4, FunctionTag::Dominant,    7,  7, {0, 4, 7}, {0, 3, 7}, {0, 4, 7}, 10, 10, 10, 0.84,  0},
    {5, FunctionTag::Submediant,  8,  9, {0, 4, 7}, {0, 4, 7}, {0, 3, 7}, 11, 11, 10, 0.32,  0},
    {6, FunctionTag::Leading,    11, 11, {0, 3, 6}, {0, 4, 7}, {0, 3, 6},  9, 10, 10, 0.94,  0},
    {7, FunctionTag::Tonic,       0,  0, {0, 3, 7}, {0, 3, 7}, {0, 4, 7}, 10, 10, 11, 0.12, 12},
}};

struct TransitionEdge {
    uint8_t toDegree = 0;
    bool strict = false;
    double weight = 0.0;
    CadenceType cadenceType = CadenceType::None;
    bool valid = false;
};

struct TransitionRow {
    uint8_t count;
    std::array<TransitionEdge, 8> edges;
};

// Exact 8-degree functional harmony directed graph from harmonyLut.ts
inline constexpr std::array<TransitionRow, 8> kTransitionLut = {{
    // From 0 (i / I)
    {8, {{
        {0, true,  0.45, CadenceType::None, true},
        {1, true,  0.82, CadenceType::None, true},
        {2, true,  0.56, CadenceType::None, true},
        {3, true,  0.88, CadenceType::None, true},
        {4, true,  0.92, CadenceType::Half, true},
        {5, true,  0.78, CadenceType::None, true},
        {6, true,  0.58, CadenceType::None, true},
        {7, true,  0.52, CadenceType::None, true},
    }}},
    // From 1 (ii° / ii)
    {5, {{
        {4, true,  0.98, CadenceType::Half, true},
        {6, true,  0.85, CadenceType::None, true},
        {0, false, 0.35, CadenceType::None, true},
        {3, false, 0.40, CadenceType::None, true},
        {5, false, 0.30, CadenceType::None, true},
        {}, {}, {}
    }}},
    // From 2 (III / iii)
    {5, {{
        {5, true,  0.92, CadenceType::None, true},
        {3, true,  0.84, CadenceType::None, true},
        {1, true,  0.65, CadenceType::None, true},
        {4, false, 0.52, CadenceType::None, true},
        {0, false, 0.38, CadenceType::None, true},
        {}, {}, {}
    }}},
    // From 3 (iv / IV)
    {6, {{
        {4, true,  0.95, CadenceType::Half,   true},
        {1, true,  0.88, CadenceType::None,   true},
        {6, true,  0.82, CadenceType::None,   true},
        {0, true,  0.78, CadenceType::Plagal, true},
        {7, true,  0.74, CadenceType::Plagal, true},
        {5, false, 0.34, CadenceType::None,   true},
        {}, {}
    }}},
    // From 4 (V7)
    {6, {{
        {0, true,  1.00, CadenceType::Authentic, true},
        {7, true,  0.96, CadenceType::Authentic, true},
        {5, true,  0.86, CadenceType::Deceptive, true},
        {6, true,  0.70, CadenceType::None,      true},
        {3, false, 0.32, CadenceType::None,      true},
        {1, false, 0.25, CadenceType::None,      true},
        {}, {}
    }}},
    // From 5 (VI / vi)
    {5, {{
        {1, true,  0.92, CadenceType::None, true},
        {3, true,  0.94, CadenceType::None, true},
        {4, true,  0.74, CadenceType::Half, true},
        {2, true,  0.62, CadenceType::None, true},
        {0, false, 0.42, CadenceType::None, true},
        {}, {}, {}
    }}},
    // From 6 (vii°7 / VII)
    {5, {{
        {0, true,  0.98, CadenceType::Authentic, true},
        {7, true,  0.95, CadenceType::Authentic, true},
        {4, true,  0.72, CadenceType::None,      true},
        {2, false, 0.40, CadenceType::None,      true},
        {5, false, 0.35, CadenceType::None,      true},
        {}, {}, {}
    }}},
    // From 7 (i' / I' 8va)
    {6, {{
        {3, true,  0.88, CadenceType::None, true},
        {1, true,  0.84, CadenceType::None, true},
        {4, true,  0.90, CadenceType::Half, true},
        {5, true,  0.80, CadenceType::None, true},
        {6, true,  0.58, CadenceType::None, true},
        {0, true,  0.64, CadenceType::None, true},
        {}, {}
    }}},
}};

consteval std::array<TransitionEdge, 64> buildFlatEdgeLut() {
    std::array<TransitionEdge, 64> flat{};
    for (std::size_t from = 0; from < 8; ++from) {
        const auto& row = kTransitionLut[from];
        for (uint8_t i = 0; i < row.count; ++i) {
            const auto& e = row.edges[i];
            flat[(from << 3u) | (e.toDegree & 7u)] = e;
        }
    }
    return flat;
}

inline constexpr std::array<TransitionEdge, 64> kFlatEdgeLut = buildFlatEdgeLut();

// True O(1) single-index transition edge lookup (returns nullptr if no directed edge exists)
inline constexpr const TransitionEdge* lookupTransitionEdge(int fromDeg, int toDeg) noexcept {
    const std::size_t idx = (static_cast<std::size_t>(fromDeg & 7) << 3u) |
                            static_cast<std::size_t>(toDeg & 7);
    return kFlatEdgeLut[idx].valid ? &kFlatEdgeLut[idx] : nullptr;
}

struct ChordPitchClassScratch {
    uint8_t pcs[8]{};
    uint16_t pcMask = 0;
    uint8_t count = 0;
    double tension = 0.0;
};

inline void pushIntervalToScratch(ChordPitchClassScratch& out, int rootPc, int interval) noexcept {
    const int pc = (rootPc + interval) % 12;
    const uint16_t bit = static_cast<uint16_t>(1u << pc);
    if ((out.pcMask & bit) == 0 && out.count < 8) {
        out.pcMask |= bit;
        out.pcs[out.count++] = static_cast<uint8_t>(pc);
    }
}

inline void fillChordPitchClassesO1(
    int tonicPc,
    bool isMajor,
    bool isNaturalMinor,
    int degreeIdx,
    uint32_t extMask,
    ChordPitchClassScratch& out,
    uint8_t chromaticCode = CHROM_NONE
) noexcept {
    const int normTonic = ((tonicPc % 12) + 12) % 12;
    out.pcMask = 0;
    out.count = 0;

    if (chromaticCode != CHROM_NONE) {
        int rootOff = 0;
        int third = 4;
        int fifth = 7;
        int sev = -1;
        double tension = 0.62;

        if (chromaticCode == CHROM_V_OF_V) {
            rootOff = 2; third = 4; fifth = 7; sev = 10; tension = 0.78;
        } else if (chromaticCode == CHROM_V_OF_VI) {
            rootOff = isMajor ? 4 : 3; third = 4; fifth = 7; sev = 10; tension = 0.76;
        } else if (chromaticCode == CHROM_V_OF_IV) {
            rootOff = 0; third = 4; fifth = 7; sev = 10; tension = 0.74;
        } else if (chromaticCode == CHROM_V_OF_II) {
            rootOff = 9; third = 4; fifth = 7; sev = 10; tension = 0.76;
        } else if (chromaticCode == CHROM_VII_OF_V) {
            rootOff = 6; third = 3; fifth = 6; sev = 9; tension = 0.88;
        } else if (chromaticCode == CHROM_BORROW_IV) {
            rootOff = 5; third = 3; fifth = 7; sev = (extMask & EXT_7TH) != 0 ? 10 : -1; tension = 0.52;
        } else if (chromaticCode == CHROM_BORROW_BVI) {
            rootOff = 8; third = 4; fifth = 7; sev = (extMask & EXT_7TH) != 0 ? 11 : -1; tension = 0.46;
        } else if (chromaticCode == CHROM_NEAPOLITAN) {
            rootOff = 1; third = 4; fifth = 7; sev = -1; tension = 0.64;
        }

        const int cRoot = (normTonic + rootOff) % 12;
        pushIntervalToScratch(out, cRoot, 0);
        pushIntervalToScratch(out, cRoot, third);
        pushIntervalToScratch(out, cRoot, fifth);
        if (sev >= 0) {
            pushIntervalToScratch(out, cRoot, sev);
            tension += 0.08;
        }
        out.tension = tension > 1.0 ? 1.0 : tension;
        return;
    }

    const DegreeTemplate& tpl = kDegreeTemplates[static_cast<std::size_t>(degreeIdx & 7)];
    const int rootOffset = isMajor
        ? static_cast<int>(tpl.rootOffsetMajor)
        : (degreeIdx == 6 && isNaturalMinor ? 10 : static_cast<int>(tpl.rootOffsetMinor));

    const int rootPc = (normTonic + rootOffset) % 12;
    const uint8_t* triad = isMajor
        ? tpl.triadMajor
        : (isNaturalMinor ? tpl.triadMinorNat : tpl.triadMinorHarm);

    const int seventhInt = isMajor
        ? static_cast<int>(tpl.seventhMajor)
        : (isNaturalMinor ? static_cast<int>(tpl.seventhMinorNat) : static_cast<int>(tpl.seventhMinorHarm));

    double tension = tpl.baseTension;

    pushIntervalToScratch(out, rootPc, triad[0]);
    pushIntervalToScratch(out, rootPc, triad[1]);
    pushIntervalToScratch(
        out,
        rootPc,
        (extMask & EXT_ALT) != 0 ? (triad[2] == 7 ? 8 : 6) : static_cast<int>(triad[2])
    );

    const bool isDiminishedTriad = (triad[1] == 3 && triad[2] == 6);
    const bool implicit7 = (degreeIdx == 4) || (degreeIdx == 6 && (isMajor || !isNaturalMinor));
    if ((extMask & EXT_7TH) != 0 || implicit7) {
        pushIntervalToScratch(out, rootPc, seventhInt);
        tension += 0.12;
    }
    if (!isDiminishedTriad && (extMask & EXT_9TH) != 0) {
        pushIntervalToScratch(out, rootPc, (!isMajor && degreeIdx == 4) ? 13 : 14);
        tension += 0.14;
    }
    if (!isDiminishedTriad && (extMask & EXT_11TH) != 0) {
        pushIntervalToScratch(out, rootPc, 17);
        tension += 0.16;
    }
    if (!isDiminishedTriad && (extMask & EXT_13TH) != 0) {
        pushIntervalToScratch(out, rootPc, !isMajor ? 20 : 21);
        tension += 0.18;
    }
    if ((extMask & EXT_ALT) != 0) {
        pushIntervalToScratch(out, rootPc, 13);
        tension += 0.25;
    }
    if ((extMask & EXT_DISS) != 0) {
        pushIntervalToScratch(out, rootPc, 6);
        tension += 0.30;
    }

    out.tension = tension > 1.0 ? 1.0 : tension;
}

inline int getSecondaryLeadingTonePc(int normTonicPc, bool isMajor, uint8_t chromaticCode) noexcept {
    switch (chromaticCode) {
        case CHROM_V_OF_V:
        case CHROM_VII_OF_V:
            return (normTonicPc + 6) % 12;
        case CHROM_V_OF_VI:
            return (normTonicPc + (isMajor ? 8 : 7)) % 12;
        case CHROM_V_OF_IV:
            return (normTonicPc + 4) % 12;
        case CHROM_V_OF_II:
            return (normTonicPc + 1) % 12;
        default:
            return -1;
    }
}

inline int getChromaticSeventhPc(int normTonicPc, bool isMajor, uint8_t chromaticCode) noexcept {
    switch (chromaticCode) {
        case CHROM_V_OF_V:
            return normTonicPc;
        case CHROM_V_OF_VI:
            return (normTonicPc + (isMajor ? 2 : 1)) % 12;
        case CHROM_V_OF_IV:
            return (normTonicPc + 10) % 12;
        case CHROM_V_OF_II:
            return (normTonicPc + 7) % 12;
        case CHROM_VII_OF_V:
            return (normTonicPc + 3) % 12;
        default:
            return -1;
    }
}

inline void computeICVNumericO1(
    const uint8_t* voicingMidi,
    std::size_t count,
    uint8_t outIcv[6]
) noexcept {
    for (int i = 0; i < 6; ++i) outIcv[i] = 0;

    uint16_t pcMask = 0;
    uint8_t uniquePcs[12]{};
    std::size_t uniqueCount = 0;

    for (std::size_t i = 0; i < count; ++i) {
        const uint8_t pc = static_cast<uint8_t>(voicingMidi[i] % 12u);
        const uint16_t bit = static_cast<uint16_t>(1u << pc);
        if ((pcMask & bit) == 0) {
            pcMask |= bit;
            uniquePcs[uniqueCount++] = pc;
        }
    }

    for (std::size_t i = 0; i < uniqueCount; ++i) {
        const int a = uniquePcs[i];
        for (std::size_t j = i + 1; j < uniqueCount; ++j) {
            int diff = a - static_cast<int>(uniquePcs[j]);
            if (diff < 0) diff = -diff;
            if (diff > 6) diff = 12 - diff;
            if (diff >= 1 && diff <= 6) {
                ++outIcv[diff - 1];
            }
        }
    }
}

} // namespace inessa
