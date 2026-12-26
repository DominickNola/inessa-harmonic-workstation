#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>

namespace inessa {

inline constexpr int kContourSteps = 16;
inline constexpr int kNumGlyphs = 16;

// Precomputed 16-glyph x 16-step Modulation Matrix (exact bit-for-bit match with contourTable.ts)
inline constexpr std::array<std::array<double, kContourSteps>, kNumGlyphs> kContourTable = {{
    // 1: Linear Ramp Up
    {{0.000, 0.067, 0.133, 0.200, 0.267, 0.333, 0.400, 0.467, 0.533, 0.600, 0.667, 0.733, 0.800, 0.867, 0.933, 1.000}},
    // 2: Linear Ramp Down
    {{1.000, 0.933, 0.867, 0.800, 0.733, 0.667, 0.600, 0.533, 0.467, 0.400, 0.333, 0.267, 0.200, 0.133, 0.067, 0.000}},
    // 3: Exponential Decay / Gentle Fall
    {{1.000, 0.880, 0.767, 0.662, 0.563, 0.472, 0.389, 0.313, 0.244, 0.184, 0.131, 0.087, 0.051, 0.024, 0.007, 0.000}},
    // 4: Arch (Convex Parabolic Dome)
    {{0.000, 0.208, 0.407, 0.588, 0.743, 0.866, 0.951, 0.995, 0.995, 0.951, 0.866, 0.743, 0.588, 0.407, 0.208, 0.000}},
    // 5: Bowl (Concave Valley)
    {{1.000, 0.792, 0.593, 0.412, 0.257, 0.134, 0.049, 0.005, 0.005, 0.049, 0.134, 0.257, 0.412, 0.593, 0.792, 1.000}},
    // 6: Sine Wave (1 full cycle)
    {{0.500, 0.703, 0.872, 0.976, 0.997, 0.933, 0.794, 0.604, 0.396, 0.206, 0.067, 0.003, 0.024, 0.128, 0.297, 0.500}},
    // 7: Stepped Staircase Up
    {{0.000, 0.000, 0.000, 0.000, 0.333, 0.333, 0.333, 0.333, 0.667, 0.667, 0.667, 0.667, 1.000, 1.000, 1.000, 1.000}},
    // 8: Stepped Staircase Down
    {{1.000, 1.000, 1.000, 1.000, 0.667, 0.667, 0.667, 0.667, 0.333, 0.333, 0.333, 0.333, 0.000, 0.000, 0.000, 0.000}},
    // 9: Sawtooth Climb
    {{0.000, 0.333, 0.667, 1.000, 0.000, 0.333, 0.667, 1.000, 0.000, 0.333, 0.667, 1.000, 0.000, 0.333, 0.667, 1.000}},
    // 10: Fast Sawtooth Climb
    {{0.068, 0.462, 0.079, 0.532, 0.090, 0.602, 0.101, 0.671, 0.112, 0.741, 0.123, 0.811, 0.134, 0.880, 0.145, 0.950}},
    // 11: Sawtooth Drop
    {{1.000, 0.667, 0.333, 0.000, 1.000, 0.667, 0.333, 0.000, 1.000, 0.667, 0.333, 0.000, 1.000, 0.667, 0.333, 0.000}},
    // 12: Triangle Wave
    {{0.000, 0.250, 0.500, 0.750, 1.000, 0.750, 0.500, 0.250, 0.000, 0.250, 0.500, 0.750, 1.000, 0.750, 0.500, 0.250}},
    // 13: Square Gate
    {{0.920, 0.920, 0.080, 0.080, 0.920, 0.920, 0.080, 0.080, 0.920, 0.920, 0.080, 0.080, 0.920, 0.920, 0.080, 0.080}},
    // 14: Double Arch / M-Lobe
    {{0.000, 0.407, 0.743, 0.951, 0.995, 0.866, 0.588, 0.208, 0.208, 0.588, 0.866, 0.995, 0.951, 0.743, 0.407, 0.000}},
    // 15: Double Bowl / W-Lobe
    {{1.000, 0.593, 0.257, 0.049, 0.005, 0.134, 0.412, 0.792, 0.792, 0.412, 0.134, 0.005, 0.049, 0.257, 0.593, 1.000}},
    // 16: Rapid Multi-Lobe / Vibrato Ripple
    {{0.500, 0.977, 0.400, 0.043, 0.695, 0.916, 0.218, 0.143, 0.857, 0.782, 0.084, 0.305, 0.957, 0.600, 0.023, 0.500}},
}};

// O(1) sample into the precomputed 16x16 contour table (glyphId <= 0 or > 16 returns neutral 0.5)
inline constexpr double sampleContour(int glyphId, int stepIdx) noexcept {
    if (glyphId < 1 || glyphId > kNumGlyphs) return 0.5;
    const int idx = ((stepIdx % kContourSteps) + kContourSteps) % kContourSteps;
    return kContourTable[static_cast<std::size_t>(glyphId - 1)][static_cast<std::size_t>(idx)];
}

// O(1) effective modulation calculation: base blended with bipolar contour offset (+/- 0.42)
inline double computeEffectiveMod(double base, int glyphId, int stepIdx) noexcept {
    if (glyphId < 1 || glyphId > kNumGlyphs) return base;
    const double contour = sampleContour(glyphId, stepIdx);
    const double offset = (contour - 0.5) * 0.84;
    const double rounded = std::floor((base + offset) * 1000.0 + 0.5) / 1000.0;
    return std::max(0.0, std::min(1.0, rounded));
}

} // namespace inessa
