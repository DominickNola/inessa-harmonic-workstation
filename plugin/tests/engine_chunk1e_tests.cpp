#include "PluginEditor.h"
#include "PluginProcessor.h"
#include "PluginWebUiHtml.h"
#include "engine/UiLabels.h"

#include <cstring>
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
    juce::ScopedJuceInitialiser_GUI juceInit;

    InessaAudioProcessor proc;
    proc.prepareToPlay(48000.0, 512);

    // 1. Plugin identity & Ableton MIDI-out capabilities
    check(proc.hasEditor(), "Processor reports hasEditor() == true");
    check(proc.producesMidi(), "Processor producesMidi() == true");
    check(proc.acceptsMidi(), "Processor acceptsMidi() == true");

    // 2. Embedded offline WebView HTML checks (zero CDN/network URLs, Spacebar handler present)
    const char* html = ui::kPhase1WebUiHtml;
    check(html != nullptr && std::strlen(html) > 2000, "Embedded Phase 1 WebView HTML is non-empty");
    check(std::strstr(html, "http://") == nullptr && std::strstr(html, "https://") == nullptr,
          "Phase 1 WebView HTML has zero external network/CDN dependencies");
    check(std::strstr(html, "window.__JUCE__.backend") != nullptr,
          "Phase 1 WebView HTML binds JUCE 8 native backend bridge");
    check(std::strstr(html, "e.code === \"Space\"") != nullptr,
          "Phase 1 WebView HTML forwards/releases Spacebar cleanly for DAW host");

    // 3. UI state payload verification (Roman numerals, note names, 16-bar colors)
    {
        const juce::var state = InessaAudioProcessorEditor::buildUiStateVar(proc);
        check(state.getProperty("keyLabel", "").toString() == "C MIN", "Default UI keyLabel == C MIN");
        const auto bars = state.getProperty("bars", juce::var());
        check(bars.isArray() && bars.size() == 16, "UI state contains 16 bar descriptors");
        if (bars.isArray() && bars.size() == 16) {
            check(bars[0].getProperty("roman", "").toString() == "i", "Bar 1 Roman == i");
            check(bars[3].getProperty("roman", "").toString() == "V7", "Bar 4 Roman == V7");
            check(bars[11].getProperty("roman", "").toString() == juce::String::fromUTF8("vii\xC2\xB0" "7"),
                  "Bar 12 Roman == vii°7");
            check(bars[0].getProperty("count", 0) == juce::var(4), "Bar 1 voice count == 4");
            check(bars[0].getProperty("notes", "").toString().isNotEmpty(), "Bar 1 note names populated");
        }
    }

    // 4. AUTO archetype chromatic Roman numerals (G Major Take 0 -> V6/5/V, iv, I6/4, viiø7)
    proc.setKey(7, true, false);
    proc.triggerAutoTake();
    juce::AudioBuffer<float> audioBuf(2, 512);
    juce::MidiBuffer midiBuf;
    proc.processBlock(audioBuf, midiBuf);
    {
        const juce::var state = InessaAudioProcessorEditor::buildUiStateVar(proc);
        check(state.getProperty("keyLabel", "").toString() == "G MAJ", "Key updated to G MAJ");
        check(static_cast<bool>(state.getProperty("useAuto", false)), "useAuto == true");
        const auto bars = state.getProperty("bars", juce::var());
        if (bars.isArray() && bars.size() == 16) {
            check(bars[2].getProperty("roman", "").toString() == "V6/5/V", "AUTO Bar 3 Roman == V6/5/V");
            check(bars[9].getProperty("roman", "").toString() == "iv", "AUTO Bar 10 Roman == borrowed iv");
            check(bars[10].getProperty("roman", "").toString() == "I6/4", "AUTO Bar 11 Roman == Cadential I6/4");
            check(bars[14].getProperty("roman", "").toString() == juce::String::fromUTF8("vii\xC3\xB8" "7"),
                  "AUTO Bar 15 Roman == viiø7");
        }
    }

    // 5. Standalone preview playback generates live MIDI Ch 1 Note-Ons & releases cleanly on toggle off
    proc.toggleStandalonePlay();
    midiBuf.clear();
    proc.processBlock(audioBuf, midiBuf);
    int noteOns = 0;
    for (const auto meta : midiBuf) {
        if (meta.getMessage().isNoteOn() && meta.getMessage().getChannel() == 1) {
            ++noteOns;
        }
    }
    check(noteOns == 4, "Standalone preview emits 4 Bar-1 SATB Note-Ons on MIDI Ch 1");
    check(proc.getTransportEngine().getIsPlaying(), "Transport reports playing during Standalone preview");

    proc.toggleStandalonePlay();
    midiBuf.clear();
    proc.processBlock(audioBuf, midiBuf);
    int noteOffs = 0;
    int allNotesOff = 0;
    for (const auto meta : midiBuf) {
        if (meta.getMessage().isNoteOff()) ++noteOffs;
        if (meta.getMessage().isAllNotesOff()) ++allNotesOff;
    }
    check(noteOffs == 4 && allNotesOff >= 1, "Stopping Standalone preview sends 4 Note-Offs + CC 123 (0 stuck notes)");
    check(proc.getTransportEngine().activeNoteCount() == 0, "0 active notes remaining after Standalone stop");

#if JUCE_WEB_BROWSER
    constexpr bool webViewCompiled = true;
#else
    constexpr bool webViewCompiled = false;
#endif

    if (gFailures == 0) {
        std::cout << "[PASS] Chunk 1E: WebView=" << (webViewCompiled ? "ENABLED (JUCE 8)" : "HEADLESS_FALLBACK")
                  << " | 16-bar Roman/chromatic UI state OK | offline HTML OK | Standalone preview MIDI Ch 1 OK (0 stuck notes)\n";
        return 0;
    }

    std::cerr << "[FAIL] Chunk 1E had " << gFailures << " failure(s).\n";
    return 1;
}
