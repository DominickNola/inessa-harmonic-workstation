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

    // Shared JSON-ready state builder (verified in Chunk 1E tests)
    static juce::var buildUiStateVar(const InessaAudioProcessor& proc);

private:
    void timerCallback() override;
    void pushHostTransportToWebView();
    void pushHostParamsToWebView();

    InessaAudioProcessor& processor_;

#if JUCE_WEB_BROWSER
    std::unique_ptr<juce::WebBrowserComponent> webView_;
    bool uiReady_ = false;
#endif

    bool lastPlaying_ = false;
    int lastBar_ = -1;
    int lastBeat_ = -1;
    double lastBarPos_ = -1.0;
    bool lastHasArp_ = false;
    uint32_t lastArpSeq_ = 0;
    uint32_t lastMelSeq_ = 0;
    uint32_t lastPerformBarSeq_ = 0;
    uint32_t lastHostParamRev_ = 0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(InessaAudioProcessorEditor)
};

} // namespace inessa
