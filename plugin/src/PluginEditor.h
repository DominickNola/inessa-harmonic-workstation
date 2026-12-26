#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_gui_extra/juce_gui_extra.h>

#include "PluginProcessor.h"

#include <memory>

namespace inessa {

class InessaAudioProcessorEditor final : public juce::AudioProcessorEditor,
                                         private juce::Timer {
public:
    explicit InessaAudioProcessorEditor(InessaAudioProcessor& proc);
    ~InessaAudioProcessorEditor() override;

    void paint(juce::Graphics& g) override;
    void resized() override;

    // Shared JSON-ready state builder (also tested directly in Chunk 1E!)
    static juce::var buildUiStateVar(const InessaAudioProcessor& proc);

private:
    void timerCallback() override;
    void pushStateToWebView();

    InessaAudioProcessor& processor_;

#if JUCE_WEB_BROWSER
    std::unique_ptr<juce::WebBrowserComponent> webView_;
    bool uiReady_ = false;
#endif

    int lastBar_ = -1;
    uint32_t lastSchedVer_ = 0;
    bool lastPlaying_ = false;
    bool lastStandalonePlaying_ = false;
    float lastSpread_ = -1.0f;
    float lastDis_ = -1.0f;
    int lastGlyph_ = -1;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(InessaAudioProcessorEditor)
};

} // namespace inessa
