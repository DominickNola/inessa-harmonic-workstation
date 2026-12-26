#pragma once

#include "ContourTable.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

namespace inessa {

struct ArpStepOut {
    int stepIdx = 0;
    int midi = -1;     // -1 = rest, 0..127 = MIDI note
    int voiceIdx = -1; // -1 = rest, 0..5 = voice index
    uint8_t velocity = 0;
    double gateMul = 1.0;
    double normY = 0.0;
};

struct ComposerRecipeStep {
    uint8_t voice;
    int8_t octShift;
    float velMul;
    float gateMul;
    bool rest;
    int8_t semitoneOffset;
};

// 15 Composer Arp Profiles (codes 1..15; code 0 = CONTOUR uses 16-Glyph LUT)
inline constexpr std::array<std::array<ComposerRecipeStep, 16>, 15> kComposerArpSteps = {{
    // 1: BACH — WTC PRELUDE 16ths
    {{
        {0, 0, 1.00f, 1.45f, false, 0}, {1, 0, 0.86f, 1.25f, false, 0},
        {2, 0, 0.82f, 0.95f, false, 0}, {3, 0, 0.90f, 0.95f, false, 0},
        {1, 1, 0.94f, 0.95f, false, 0}, {2, 0, 0.80f, 0.90f, false, 0},
        {3, 0, 0.86f, 0.92f, false, 0}, {1, 1, 0.92f, 0.95f, false, 0},
        {0, 0, 0.98f, 1.45f, false, 0}, {1, 0, 0.84f, 1.25f, false, 0},
        {2, 0, 0.80f, 0.95f, false, 0}, {3, 0, 0.88f, 0.95f, false, 0},
        {1, 1, 0.94f, 0.95f, false, 0}, {2, 0, 0.82f, 0.90f, false, 0},
        {3, 0, 0.88f, 0.92f, false, 0}, {2, 1, 0.96f, 1.00f, false, 0},
    }},
    // 2: MOZART — ALBERTI GALANT
    {{
        {0, 1, 1.02f, 0.72f, false, 0}, {2, 0, 0.72f, 0.62f, false, 0},
        {1, 0, 0.78f, 0.64f, false, 0}, {2, 0, 0.70f, 0.62f, false, 0},
        {0, 1, 0.92f, 0.72f, false, 0}, {3, 0, 0.80f, 0.66f, false, 0},
        {1, 0, 0.74f, 0.62f, false, 0}, {3, 0, 0.76f, 0.64f, false, 0},
        {0, 1, 0.98f, 0.72f, false, 0}, {2, 0, 0.74f, 0.62f, false, 0},
        {1, 0, 0.80f, 0.64f, false, 0}, {3, 0, 0.84f, 0.68f, false, 0},
        {0, 1, 0.90f, 0.72f, false, 0}, {3, 0, 0.86f, 0.68f, false, 0},
        {2, 0, 0.78f, 0.64f, false, 0}, {3, 1, 0.94f, 0.78f, false, 0},
    }},
    // 3: BEETHOVEN — MOONLIGHT STORM
    {{
        {0, 0, 1.15f, 1.35f, false, 0}, {1, 0, 0.76f, 0.92f, false, 0},
        {2, 0, 0.84f, 0.92f, false, 0}, {3, 0, 0.96f, 0.95f, false, 0},
        {1, 0, 0.74f, 0.90f, false, 0}, {2, 0, 0.82f, 0.90f, false, 0},
        {3, 0, 0.92f, 0.92f, false, 0}, {2, 0, 0.78f, 0.88f, false, 0},
        {0, 0, 1.12f, 1.30f, false, 0}, {1, 0, 0.78f, 0.92f, false, 0},
        {2, 0, 0.88f, 0.94f, false, 0}, {3, 0, 1.02f, 0.98f, false, 0},
        {2, 0, 0.84f, 0.92f, false, 0}, {3, 0, 0.96f, 0.95f, false, 0},
        {1, 1, 1.06f, 0.98f, false, 0}, {3, 0, 0.88f, 0.90f, false, 0},
    }},
    // 4: CHOPIN — NOCTURNE WIDE SWEEP
    {{
        {0, 0, 1.04f, 1.75f, false, 0}, {0, 1, 0.78f, 1.40f, false, 0},
        {1, 0, 0.74f, 1.35f, false, 0}, {2, 0, 0.82f, 1.40f, false, 0},
        {3, 0, 0.90f, 1.45f, false, 0}, {2, 1, 0.86f, 1.40f, false, 0},
        {3, 1, 0.96f, 1.55f, false, 0}, {2, 1, 0.78f, 1.30f, false, 0},
        {1, 1, 0.76f, 1.30f, false, 0}, {3, 0, 0.82f, 1.35f, false, 0},
        {2, 0, 0.74f, 1.30f, false, 0}, {1, 0, 0.72f, 1.25f, false, 0},
        {2, 0, 0.80f, 1.35f, false, 0}, {3, 0, 0.88f, 1.45f, false, 0},
        {1, 1, 0.92f, 1.50f, false, 0}, {3, 0, 0.74f, 1.30f, false, 0},
    }},
    // 5: SCHUBERT — SPINNING WHEEL FLOW
    {{
        {0, 1, 0.96f, 0.88f, false, 0}, {1, 0, 0.78f, 0.82f, false, 0},
        {2, 0, 0.82f, 0.82f, false, 0}, {3, 0, 0.88f, 0.85f, false, 0},
        {2, 0, 0.76f, 0.80f, false, 0}, {1, 0, 0.74f, 0.80f, false, 0},
        {0, 1, 0.90f, 0.86f, false, 0}, {2, 0, 0.80f, 0.82f, false, 0},
        {3, 0, 0.92f, 0.88f, false, 0}, {2, 0, 0.78f, 0.82f, false, 0},
        {1, 0, 0.76f, 0.80f, false, 0}, {2, 0, 0.82f, 0.82f, false, 0},
        {3, 0, 0.94f, 0.88f, false, 0}, {1, 1, 0.88f, 0.85f, false, 0},
        {3, 0, 0.84f, 0.82f, false, 0}, {2, 0, 0.76f, 0.80f, false, 0},
    }},
    // 6: SCHUMANN — SYNCOPATED INNER PULSE
    {{
        {0, 0, 1.06f, 1.15f, false, 0}, {2, 0, 0.88f, 0.85f, false, 0},
        {1, 0, 0.72f, 0.75f, false, 0}, {3, 0, 0.96f, 1.10f, false, 0},
        {1, 0, 0.00f, 0.50f, true,  0}, {2, 0, 0.84f, 0.90f, false, 0},
        {3, 0, 0.92f, 1.05f, false, 0}, {1, 1, 0.82f, 0.85f, false, 0},
        {0, 0, 1.02f, 1.15f, false, 0}, {3, 0, 0.94f, 0.95f, false, 0},
        {2, 0, 0.78f, 0.82f, false, 0}, {1, 1, 0.96f, 1.10f, false, 0},
        {2, 0, 0.00f, 0.50f, true,  0}, {3, 0, 0.90f, 0.92f, false, 0},
        {2, 1, 0.86f, 0.92f, false, 0}, {1, 0, 0.76f, 0.80f, false, 0},
    }},
    // 7: BRAHMS — 3-VS-2 HEMIOLA WEAVE
    {{
        {0, 0, 1.10f, 1.35f, false, 0}, {1, 0, 0.80f, 1.05f, false, 0},
        {3, 0, 0.92f, 1.10f, false, 0}, {2, 0, 1.02f, 1.20f, false, 0},
        {1, 1, 0.86f, 1.05f, false, 0}, {3, 0, 0.84f, 1.00f, false, 0},
        {0, 1, 1.04f, 1.25f, false, 0}, {2, 0, 0.82f, 1.00f, false, 0},
        {3, 1, 0.96f, 1.15f, false, 0}, {1, 0, 1.00f, 1.20f, false, 0},
        {2, 1, 0.88f, 1.05f, false, 0}, {3, 0, 0.82f, 1.00f, false, 0},
        {0, 0, 1.08f, 1.35f, false, 0}, {2, 0, 0.86f, 1.05f, false, 0},
        {3, 0, 0.94f, 1.15f, false, 0}, {1, 1, 0.90f, 1.10f, false, 0},
    }},
    // 8: LISZT — OCTAVE CASCADE
    {{
        {0, 0, 1.16f, 0.88f, false, 0}, {1, 0, 0.92f, 0.82f, false, 0},
        {2, 0, 0.96f, 0.82f, false, 0}, {3, 0, 1.02f, 0.85f, false, 0},
        {0, 1, 1.00f, 0.82f, false, 0}, {1, 1, 1.04f, 0.84f, false, 0},
        {2, 1, 1.08f, 0.86f, false, 0}, {3, 1, 1.18f, 0.98f, false, 0},
        {3, 2, 1.22f, 1.05f, false, 0}, {2, 1, 1.06f, 0.84f, false, 0},
        {1, 1, 1.00f, 0.82f, false, 0}, {3, 0, 0.96f, 0.82f, false, 0},
        {2, 0, 0.92f, 0.80f, false, 0}, {1, 0, 0.90f, 0.80f, false, 0},
        {0, 1, 1.04f, 0.86f, false, 0}, {3, 1, 1.14f, 0.95f, false, 0},
    }},
    // 9: WAGNER — TRISTAN SURGE
    {{
        {0, 0, 0.76f, 1.55f, false,  0}, {0, 1, 0.80f, 1.40f, false,  0},
        {1, 0, 0.84f, 1.35f, false,  0}, {2, 0, 0.88f, 1.35f, false,  0},
        {3, 0, 0.92f, 1.35f, false, -1}, {3, 0, 1.04f, 1.50f, false,  0},
        {2, 0, 0.88f, 1.30f, false,  0}, {1, 1, 0.94f, 1.35f, false,  0},
        {2, 1, 1.00f, 1.40f, false,  0}, {3, 1, 1.06f, 1.40f, false, -1},
        {3, 1, 1.14f, 1.65f, false,  0}, {2, 1, 0.98f, 1.35f, false,  0},
        {1, 1, 0.92f, 1.30f, false,  0}, {3, 0, 0.88f, 1.30f, false,  0},
        {2, 0, 0.82f, 1.25f, false,  0}, {1, 0, 0.78f, 1.25f, false,  0},
    }},
    // 10: BERLIOZ — IDEE FIXE GALLOP
    {{
        {0, 0, 1.18f, 0.72f, false, 0}, {0, 0, 0.00f, 0.50f, true,  0},
        {3, 1, 1.06f, 0.56f, false, 0}, {2, 0, 0.82f, 0.54f, false, 0},
        {1, 0, 0.88f, 0.58f, false, 0}, {3, 0, 1.02f, 0.62f, false, 0},
        {0, 0, 1.10f, 0.68f, false, 0}, {2, 1, 0.96f, 0.55f, false, 0},
        {3, 1, 1.14f, 0.70f, false, 0}, {1, 0, 0.00f, 0.50f, true,  0},
        {2, 0, 0.86f, 0.54f, false, 0}, {3, 0, 0.98f, 0.58f, false, 0},
        {0, 0, 1.16f, 0.74f, false, 0}, {1, 1, 0.94f, 0.56f, false, 0},
        {2, 1, 1.04f, 0.58f, false, 0}, {3, 1, 1.15f, 0.75f, false, 0},
    }},
    // 11: DEBUSSY — ARABESQUE WASH
    {{
        {0, 0, 0.84f, 1.65f, false, 0}, {2, 0, 0.72f, 1.45f, false, 0},
        {3, 0, 0.78f, 1.45f, false, 0}, {1, 1, 0.82f, 1.50f, false, 0},
        {2, 1, 0.86f, 1.55f, false, 0}, {0, 2, 0.74f, 1.45f, false, 2},
        {3, 1, 0.90f, 1.60f, false, 0}, {2, 1, 0.74f, 1.40f, false, 0},
        {1, 1, 0.70f, 1.40f, false, 0}, {3, 0, 0.76f, 1.45f, false, 0},
        {2, 1, 0.82f, 1.50f, false, 0}, {3, 1, 0.88f, 1.60f, false, 0},
        {0, 2, 0.76f, 1.45f, false, 2}, {2, 1, 0.72f, 1.40f, false, 0},
        {3, 0, 0.68f, 1.35f, false, 0}, {1, 1, 0.66f, 1.35f, false, 0},
    }},
    // 12: RAVEL — JEUX D'EAU SPARKLE
    {{
        {1, 1, 0.76f, 1.35f, false, 0}, {3, 1, 0.86f, 1.40f, false, 0},
        {2, 1, 0.74f, 1.30f, false, 0}, {0, 2, 0.82f, 1.35f, false, 2},
        {3, 1, 0.90f, 1.45f, false, 0}, {1, 2, 0.80f, 1.35f, false, 0},
        {2, 1, 0.72f, 1.25f, false, 0}, {3, 0, 0.76f, 1.30f, false, 0},
        {2, 1, 0.82f, 1.35f, false, 0}, {3, 1, 0.92f, 1.45f, false, 0},
        {0, 2, 0.84f, 1.35f, false, 2}, {2, 2, 0.94f, 1.50f, false, 0},
        {3, 1, 0.86f, 1.35f, false, 0}, {1, 1, 0.74f, 1.25f, false, 0},
        {2, 1, 0.78f, 1.30f, false, 0}, {3, 1, 0.84f, 1.40f, false, 0},
    }},
    // 13: SATIE — GYMNOPEDIE FLOAT
    {{
        {0, 0, 0.78f, 2.60f, false, 0}, {0, 0, 0.00f, 0.50f, true,  0},
        {0, 0, 0.00f, 0.50f, true,  0}, {0, 0, 0.00f, 0.50f, true,  0},
        {2, 0, 0.68f, 2.20f, false, 0}, {0, 0, 0.00f, 0.50f, true,  0},
        {3, 0, 0.74f, 2.40f, false, 0}, {0, 0, 0.00f, 0.50f, true,  0},
        {1, 1, 0.72f, 2.40f, false, 0}, {0, 0, 0.00f, 0.50f, true,  0},
        {0, 0, 0.00f, 0.50f, true,  0}, {0, 0, 0.00f, 0.50f, true,  0},
        {3, 0, 0.70f, 2.20f, false, 0}, {0, 0, 0.00f, 0.50f, true,  0},
        {2, 1, 0.66f, 2.00f, false, 0}, {0, 0, 0.00f, 0.50f, true,  0},
    }},
    // 14: RACH — ROMANTIC BELL SWEEP
    {{
        {0, 0, 1.18f, 1.85f, false, 0}, {1, 0, 0.88f, 1.45f, false, 0},
        {2, 0, 0.94f, 1.45f, false, 0}, {0, 1, 0.98f, 1.50f, false, 0},
        {3, 0, 1.08f, 1.65f, false, 0}, {2, 1, 1.02f, 1.55f, false, 0},
        {3, 1, 1.16f, 1.80f, false, 0}, {1, 1, 0.92f, 1.40f, false, 0},
        {0, 0, 1.14f, 1.75f, false, 0}, {2, 0, 0.90f, 1.45f, false, 0},
        {3, 0, 1.00f, 1.50f, false, 0}, {1, 1, 0.96f, 1.45f, false, 0},
        {2, 1, 1.06f, 1.60f, false, 0}, {3, 1, 1.14f, 1.75f, false, 0},
        {2, 1, 0.96f, 1.45f, false, 0}, {3, 0, 0.92f, 1.40f, false, 0},
    }},
    // 15: GLASS — MINIMALIST TRIAD MOTOR
    {{
        {0, 1, 0.94f, 0.82f, false, 0}, {1, 0, 0.82f, 0.78f, false, 0},
        {2, 0, 0.86f, 0.78f, false, 0}, {0, 1, 0.92f, 0.82f, false, 0},
        {1, 0, 0.80f, 0.78f, false, 0}, {2, 0, 0.86f, 0.78f, false, 0},
        {3, 0, 0.96f, 0.84f, false, 0}, {2, 0, 0.82f, 0.78f, false, 0},
        {1, 0, 0.80f, 0.78f, false, 0}, {3, 0, 0.96f, 0.84f, false, 0},
        {2, 0, 0.84f, 0.78f, false, 0}, {1, 0, 0.80f, 0.78f, false, 0},
        {0, 1, 0.94f, 0.82f, false, 0}, {2, 0, 0.86f, 0.78f, false, 0},
        {3, 0, 0.98f, 0.86f, false, 0}, {2, 0, 0.84f, 0.78f, false, 0},
    }},
}};

/**
 * Zero-Allocation O(1) Audio-Thread Arpeggiator Step Evaluator.
 * Bit-for-bit C++20 mirror of evaluateArpStepZeroAlloc() in src/engine/arpEngine.ts.
 */
inline void evaluateArpStepZeroAlloc(
    const uint8_t* voicingMidi,
    int voicingCount,
    uint8_t composerCode,
    int glyphId,
    int stepIdx,
    double spread,
    double dissonance,
    ArpStepOut& out
) noexcept {
    const int idx16 = stepIdx & 15;
    const double normContour = sampleContour(glyphId, idx16);
    out.stepIdx = idx16;

    if (composerCode >= 1 && composerCode <= 15) {
        const auto& recipe = kComposerArpSteps[static_cast<std::size_t>(composerCode - 1)][static_cast<std::size_t>(idx16)];
        if (recipe.rest || voicingMidi == nullptr || voicingCount <= 0) {
            out.midi = -1;
            out.voiceIdx = -1;
            out.velocity = 0;
            out.gateMul = 0.5;
            out.normY = 0.0;
            return;
        }

        const int safeVoiceIdx = (static_cast<int>(recipe.voice) < voicingCount)
            ? static_cast<int>(recipe.voice)
            : (voicingCount - 1);
        int octShift = recipe.octShift;
        if (spread < 0.28 && octShift > 1) octShift = 1;
        if (spread > 0.82 && recipe.voice == 3 && idx16 >= 12) {
            octShift = octShift < 2 ? octShift + 1 : 2;
        }

        int midi = static_cast<int>(voicingMidi[safeVoiceIdx]) + octShift * 12 + recipe.semitoneOffset;
        while (midi > 94) midi -= 12;
        while (midi < 28) midi += 12;

        const double glyphBreath = 0.85 + normContour * 0.25;
        int vel = static_cast<int>(std::floor(86.0 * static_cast<double>(recipe.velMul) * glyphBreath + 0.5));
        if (vel < 42) vel = 42;
        if (vel > 124) vel = 124;

        out.midi = midi;
        out.voiceIdx = safeVoiceIdx;
        out.velocity = static_cast<uint8_t>(vel);
        out.gateMul = static_cast<double>(recipe.gateMul);
        const double ny = static_cast<double>(midi - 30) / 60.0;
        out.normY = ny < 0.0 ? 0.0 : (ny > 1.0 ? 1.0 : ny);
        return;
    }

    // CONTOUR mode (16-Glyph LUT over stack-allocated 24-byte pool)
    if (glyphId == 13 && normContour < 0.2 && (idx16 & 1) == 1) {
        out.midi = -1;
        out.voiceIdx = -1;
        out.velocity = 0;
        out.gateMul = 0.5;
        out.normY = 0.0;
        return;
    }

    uint8_t pool[24]{};
    uint8_t poolVoice[24]{};
    int poolLen = 0;

    if (voicingMidi == nullptr || voicingCount <= 0) {
        pool[0] = 60; pool[1] = 63; pool[2] = 67; pool[3] = 72;
        poolVoice[0] = 0; poolVoice[1] = 1; poolVoice[2] = 2; poolVoice[3] = 3;
        poolLen = 4;
    } else {
        const int octaves = (spread > 0.72) ? 3 : (spread > 0.35 ? 2 : 1);
        for (int oct = 0; oct < octaves; ++oct) {
            const int shift = oct * 12;
            for (int i = 0; i < voicingCount; ++i) {
                const int note = static_cast<int>(voicingMidi[i]) + shift;
                if (note <= 96 && poolLen < 24) {
                    pool[poolLen] = static_cast<uint8_t>(note);
                    poolVoice[poolLen] = static_cast<uint8_t>(i);
                    ++poolLen;
                }
            }
        }
    }

    int idx = static_cast<int>(std::floor(normContour * static_cast<double>(poolLen - 1) + 0.5));
    if (idx < 0) idx = 0;
    if (idx >= poolLen) idx = poolLen - 1;
    int midi = static_cast<int>(pool[idx]);
    const int srcVoiceIdx = static_cast<int>(poolVoice[idx]);
    if (dissonance > 0.85 && normContour > 0.88 && (idx16 & 3) == 3 && midi < 96) {
        ++midi;
    }

    out.midi = midi;
    out.voiceIdx = srcVoiceIdx;
    out.velocity = static_cast<uint8_t>(std::floor(78.0 + normContour * 38.0 + 0.5));
    out.gateMul = 1.0;
    out.normY = normContour;
}

} // namespace inessa
