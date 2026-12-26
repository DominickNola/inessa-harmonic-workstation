#pragma once

#include <array>
#include <cstdint>
#include <string>

#include "HarmonyLut.h"
#include "MidiTransportEngine.h"

namespace inessa::ui {

inline constexpr std::array<const char*, 12> kNoteNames = {{
    "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"
}};

inline constexpr std::array<const char*, 16> kGlyphShortLabels = {{
    "01 LIN UP",   "02 LIN DN",   "03 EXP DEC",  "04 ARCH",
    "05 BOWL",     "06 SINE",     "07 STEP UP",  "08 STEP DN",
    "09 SAW UP",   "10 SAW CASC", "11 SAW DN",   "12 TRI",
    "13 GATE",     "14 M-LOBE",   "15 W-LOBE",   "16 RIPPLE"
}};

inline std::string midiToNoteName(uint8_t midi) {
    const int pc = static_cast<int>(midi) % 12;
    const int oct = (static_cast<int>(midi) / 12) - 1;
    return std::string(kNoteNames[static_cast<std::size_t>(pc)]) + std::to_string(oct);
}

inline const char* getHarmonicFamilyColor(uint8_t degreeIdx, uint8_t chromaticCode) noexcept {
    if (chromaticCode == CHROM_V_OF_V || chromaticCode == CHROM_V_OF_VI ||
        chromaticCode == CHROM_V_OF_IV || chromaticCode == CHROM_V_OF_II ||
        chromaticCode == CHROM_VII_OF_V) {
        return "#fb7185"; // dominant (crimson)
    }
    if (chromaticCode == CHROM_BORROW_IV || chromaticCode == CHROM_NEAPOLITAN) {
        return "#fde047"; // predominant (amber)
    }
    if (chromaticCode == CHROM_BORROW_BVI) {
        return "#2dd4bf"; // tonic-sub (teal)
    }
    switch (kDegreeTemplates[static_cast<std::size_t>(degreeIdx & 7u)].functionTag) {
        case FunctionTag::Tonic:       return "#34d399"; // emerald
        case FunctionTag::Submediant:  return "#2dd4bf"; // teal
        case FunctionTag::Mediant:     return "#60a5fa"; // blue
        case FunctionTag::Predominant: return "#fde047"; // amber
        case FunctionTag::Dominant:
        case FunctionTag::Leading:     return "#fb7185"; // crimson
    }
    return "#60a5fa";
}

// UI-Thread ONLY: formats exact Roman numeral label matching harmonyLut.ts getRomanLabel()
inline std::string formatRomanLabel(
    uint8_t degreeIdx,
    bool isMajor,
    bool isNaturalMinor,
    uint8_t inversionCode,
    uint32_t extMask,
    uint8_t chromaticCode
) {
    const char* sevFig = (inversionCode == INV_FIRST) ? "6/5" : (inversionCode == INV_SECOND ? "4/3" : "7");
    const char* triFig = (inversionCode == INV_FIRST) ? "6" : (inversionCode == INV_SECOND ? "6/4" : "");

    if (chromaticCode != CHROM_NONE) {
        switch (chromaticCode) {
            case CHROM_V_OF_V:     return std::string("V") + sevFig + "/V";
            case CHROM_V_OF_VI:    return std::string("V") + sevFig + (isMajor ? "/vi" : "/VI");
            case CHROM_V_OF_IV:    return std::string("V") + sevFig + (isMajor ? "/IV" : "/iv");
            case CHROM_V_OF_II:    return std::string("V") + sevFig + "/ii";
            case CHROM_VII_OF_V:   return std::string("vii\xC2\xB0") + sevFig + "/V";
            case CHROM_BORROW_IV:  return std::string("iv") + ((extMask & EXT_7TH) ? sevFig : triFig);
            case CHROM_BORROW_BVI: return (extMask & EXT_7TH) ? (std::string("bVImaj") + sevFig) : (std::string("bVI") + triFig);
            case CHROM_NEAPOLITAN: return std::string("bII") + triFig;
            default: break;
        }
    }

    static constexpr const char* kRomanMaj[8]     = {"I", "ii", "iii", "IV", "V", "vi", "vii\xC2\xB0", "I"};
    static constexpr const char* kRomanMinHarm[8] = {"i", "ii\xC2\xB0", "III", "iv", "V", "VI", "vii\xC2\xB0", "i"};
    static constexpr const char* kRomanMinNat[8]  = {"i", "ii\xC2\xB0", "III", "iv", "v", "VI", "VII", "i"};

    const std::size_t d = static_cast<std::size_t>(degreeIdx & 7u);
    const DegreeTemplate& tpl = kDegreeTemplates[d];
    const uint8_t* triad = isMajor ? tpl.triadMajor : (isNaturalMinor ? tpl.triadMinorNat : tpl.triadMinorHarm);
    const int seventhInt = isMajor ? tpl.seventhMajor : (isNaturalMinor ? tpl.seventhMinorNat : tpl.seventhMinorHarm);
    const bool isDim = (triad[1] == 3 && triad[2] == 6);
    const bool implicit7 = (d == 4) || (d == 6 && (isMajor || !isNaturalMinor));
    const bool has7  = ((extMask & EXT_7TH) != 0) || implicit7;
    const bool has11 = !isDim && ((extMask & EXT_11TH) != 0);
    const bool has9  = !isDim && ((extMask & EXT_9TH) != 0);

    std::string base = isMajor ? kRomanMaj[d] : (isNaturalMinor ? kRomanMinNat[d] : kRomanMinHarm[d]);

    // Half-diminished 7th: replace trailing ° with ø
    if (has7 && isDim && seventhInt == 10 && base.size() >= 2 &&
        static_cast<unsigned char>(base[base.size() - 2]) == 0xC2 &&
        static_cast<unsigned char>(base[base.size() - 1]) == 0xB0) {
        base.erase(base.size() - 2);
        base += "\xC3\xB8";
    }

    const bool isMaj7 = has7 && triad[1] == 4 && triad[2] == 7 && seventhInt == 11;
    std::string suffix = isMaj7 ? "maj" : "";

    if (inversionCode == INV_FIRST) {
        suffix += has7 ? "6/5" : "6";
        if (has11) suffix += "(11)";
        else if (has9) suffix += "(9)";
    } else if (inversionCode == INV_SECOND) {
        suffix += has7 ? "4/3" : "6/4";
        if (has11) suffix += "(11)";
        else if (has9) suffix += "(9)";
    } else {
        if (has11) suffix += "11";
        else if (has9) suffix += "9";
        else if (has7) suffix += "7";
    }

    return base + suffix;
}

struct BarUiDescriptor {
    uint8_t degreeIdx = 0;
    uint8_t inversionCode = INV_ROOT;
    uint8_t chromaticCode = CHROM_NONE;
    uint32_t extMask = 0;
    std::string roman;
    const char* colorHex = "#34d399";
};

inline std::array<BarUiDescriptor, 16> buildBarUiDescriptors(
    bool isMajor,
    bool isNaturalMinor,
    double dissonanceBase,
    bool useAutoArchetype,
    int autoTakeCounter,
    int dissonanceGlyphId = 9
) {
    std::array<BarUiDescriptor, 16> out{};
    int prevDeg = -1;
    for (int i = 0; i < 16; ++i) {
        const double disTarget = computeEffectiveMod(dissonanceBase, dissonanceGlyphId, i);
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
                if (arch->allowNinth && disTarget > 0.52) extMask |= EXT_9TH;
            }
        }

        const bool isTonic = (chromaticCode == CHROM_NONE) && (degreeIdx == 0 || degreeIdx == 7);
        const bool isDecepSub = (chromaticCode == CHROM_NONE) && (degreeIdx == 5) && (prevDeg == 4 || prevDeg == 6);
        if (!isTonic && !isDecepSub && chromaticCode == CHROM_NONE) {
            if (dissonanceBase >= 0.48) extMask |= EXT_7TH;
            if (dissonanceBase >= 0.68 && degreeIdx != 6) extMask |= EXT_9TH;
            if (dissonanceBase >= 0.86 && degreeIdx != 6) extMask |= EXT_11TH;
        }

        auto& d = out[static_cast<std::size_t>(i)];
        d.degreeIdx = degreeIdx;
        d.inversionCode = inversionCode;
        d.chromaticCode = chromaticCode;
        d.extMask = extMask;
        d.roman = formatRomanLabel(degreeIdx, isMajor, isNaturalMinor, inversionCode, extMask, chromaticCode);
        d.colorHex = getHarmonicFamilyColor(degreeIdx, chromaticCode);
        prevDeg = degreeIdx;
    }
    return out;
}

} // namespace inessa::ui
