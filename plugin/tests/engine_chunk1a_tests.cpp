#include "HarmonyLut.h"
#include "ScheduleBuffer.h"

#include <cmath>
#include <cstdint>
#include <iostream>

using namespace inessa;

static int gFailures = 0;

static void check(bool cond, const char* msg) {
    if (!cond) {
        std::cerr << "[FAIL] " << msg << "\n";
        ++gFailures;
    }
}

int main() {
    // 1. Exact L1-cache POD footprint contract
    check(sizeof(BinaryScheduleSlot) == 3072, "sizeof(BinaryScheduleSlot) == 3072");
    check(sizeof(AtomicDoubleBufferSchedule) == 6148, "sizeof(AtomicDoubleBufferSchedule) == 6148");

    // 2. Lock-free double-buffer write/commit/read & 6-bit per-bar dissonance packing
    AtomicDoubleBufferSchedule sched;
    {
        auto& w = sched.acquireWriteSlot();
        w.resetDefaults();
        w.totalBars = 16;
        w.barCounts[0] = 4;
        w.barVoices[0] = 48; // C3
        w.barVoices[1] = 55; // G3
        w.barVoices[2] = 64; // E4
        w.barVoices[3] = 72; // C5
        w.setParam(ParamF32::Bpm, 120.0f);
        w.setParam(ParamF32::SpreadEff, 0.65f);
        w.setCode(CodeU8::ChordsGlyph, 7);
        w.writeBarDissonance(0, 0.5f, true);
        w.writeBarDissonance(1, 0.0f, false); // sentinel 63 -> fallback
        sched.commitWriteSlot();
    }
    {
        const auto& r = sched.acquireReadSlot();
        check(r.totalBars == 16, "readSlot totalBars == 16");
        check(r.barCounts[0] == 4, "readSlot barCounts[0] == 4");
        check(r.voiceAt(0, 2) == 64, "readSlot voiceAt(0,2) == 64");
        check(std::fabs(r.getParam(ParamF32::Bpm) - 120.0f) < 1e-5f, "readSlot BPM == 120");
        check(r.getCode(CodeU8::ChordsGlyph) == 7, "readSlot ChordsGlyph == 7");
        check(std::fabs(r.readBarDissonance(0, 0.25f) - (31.0f / 62.0f)) < 1e-5f, "packed 6-bit dissonance == 0.5");
        check(std::fabs(r.readBarDissonance(1, 0.25f) - 0.25f) < 1e-5f, "unset dissonance falls back to global");
    }

    // 3. HarmonyLut parity checks against TypeScript engine
    ChordPitchClassScratch scratch;

    // C major V7 (degree 4): G B D F -> {7, 11, 2, 5}
    fillChordPitchClassesO1(0, true, false, 4, 0, scratch, CHROM_NONE);
    check(scratch.count == 4, "C major V7 has 4 pitch classes");
    check(scratch.pcs[0] == 7 && scratch.pcs[1] == 11 && scratch.pcs[2] == 2 && scratch.pcs[3] == 5,
          "C major V7 pcs == {7, 11, 2, 5}");

    // A minor harmonic vii°7 (tonic=9, degree 6): G# B D F -> {8, 11, 2, 5}
    fillChordPitchClassesO1(9, false, false, 6, 0, scratch, CHROM_NONE);
    check(scratch.count == 4, "A minor harmonic vii°7 has 4 pitch classes");
    check(scratch.pcs[0] == 8 && scratch.pcs[1] == 11 && scratch.pcs[2] == 2 && scratch.pcs[3] == 5,
          "A minor harmonic vii°7 pcs == {8, 11, 2, 5}");

    // C major V7/V (CHROM_V_OF_V): D F# A C -> {2, 6, 9, 0}
    fillChordPitchClassesO1(0, true, false, 1, 0, scratch, CHROM_V_OF_V);
    check(scratch.count == 4, "C major V7/V has 4 pitch classes");
    check(scratch.pcs[0] == 2 && scratch.pcs[1] == 6 && scratch.pcs[2] == 9 && scratch.pcs[3] == 0,
          "C major V7/V pcs == {2, 6, 9, 0}");
    check(getSecondaryLeadingTonePc(0, true, CHROM_V_OF_V) == 6, "V7/V secondary LT == F# (6)");
    check(getChromaticSeventhPc(0, true, CHROM_V_OF_V) == 0, "V7/V chromatic 7th == C (0)");

    // C major triad ICV: <001110>
    const uint8_t cMajTriad[4] = {48, 55, 64, 72};
    uint8_t icv[6]{};
    computeICVNumericO1(cMajTriad, 4, icv);
    check(icv[0] == 0 && icv[1] == 0 && icv[2] == 1 && icv[3] == 1 && icv[4] == 1 && icv[5] == 0,
          "C major triad ICV == <001110>");

    if (gFailures == 0) {
        std::cout << "[PASS] Chunk 1A: sizeof(ScheduleBuffer)=6148, lock-free double-buffer OK, HarmonyLut parity OK\n";
        return 0;
    }
    std::cerr << "[FAIL] " << gFailures << " check(s) failed.\n";
    return 1;
}
