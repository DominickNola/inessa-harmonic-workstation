#include "PluginEditor.h"
#include "PluginWebUiHtml.h"
#include "engine/UiLabels.h"

#include <cmath>
#include <cstring>
#include <vector>

namespace inessa {

namespace {

#if JUCE_WEB_BROWSER
std::optional<juce::WebBrowserComponent::Resource> servePhase1Resource(const juce::String& path) {
    if (path == "/" || path == "/index.html") {
        const char* html = ui::kPhase1WebUiHtml;
        const std::size_t len = std::strlen(html);
        std::vector<std::byte> bytes(len);
        std::memcpy(bytes.data(), html, len);
        return juce::WebBrowserComponent::Resource{std::move(bytes), "text/html; charset=utf-8"};
    }
    return std::nullopt;
}
#endif

} // namespace

juce::var InessaAudioProcessorEditor::buildUiStateVar(const InessaAudioProcessor& proc) {
    auto* root = new juce::DynamicObject();

    const float spread = proc.getAPVTS().getRawParameterValue(kParamSpread)->load(std::memory_order_relaxed);
    const float dis    = proc.getAPVTS().getRawParameterValue(kParamDissonance)->load(std::memory_order_relaxed);
    const int glyph    = static_cast<int>(std::lround(
        proc.getAPVTS().getRawParameterValue(kParamChordsGlyph)->load(std::memory_order_relaxed)));

    const int tonicPc = proc.getTonicPc();
    const bool isMajor = proc.getIsMajor();
    const bool isNatMinor = proc.getIsNaturalMinor();
    const bool useAuto = proc.getUseAutoArchetype();
    const int autoTake = proc.getAutoTakeCounter();

    const std::string keyLabel =
        std::string(ui::kNoteNames[static_cast<std::size_t>(tonicPc % 12)]) +
        (isMajor ? " MAJ" : " MIN");

    root->setProperty("currentBar", proc.getTransportEngine().getCurrentBar());
    root->setProperty("isPlaying", proc.getTransportEngine().getIsPlaying());
    root->setProperty("standalonePlaying", proc.getStandalonePlaying());
    root->setProperty("spread", static_cast<double>(spread));
    root->setProperty("dissonance", static_cast<double>(dis));
    root->setProperty("chordsGlyph", glyph);
    root->setProperty("keyLabel", juce::String(keyLabel));
    root->setProperty("useAuto", useAuto);
    root->setProperty("autoTake", autoTake);
    root->setProperty("scheduleVersion", static_cast<int>(proc.getScheduleVersion()));

    // Lock-free wait-free read of active 6,148-byte schedule buffer
    const BinaryScheduleSlot& slot = proc.getSchedule().acquireReadSlot();
    const auto descriptors = ui::buildBarUiDescriptors(
        isMajor, isNatMinor, static_cast<double>(dis), useAuto, autoTake
    );

    juce::Array<juce::var> barsArr;
    barsArr.ensureStorageAllocated(16);
    for (int i = 0; i < 16; ++i) {
        auto* bObj = new juce::DynamicObject();
        const auto& desc = descriptors[static_cast<std::size_t>(i)];
        const uint8_t vc = slot.barCounts[i];

        std::string notesStr;
        for (uint8_t v = 0; v < vc && v < kMaxVoicesPerBar; ++v) {
            if (v > 0) notesStr += " \xC2\xB7 ";
            notesStr += ui::midiToNoteName(slot.voiceAt(static_cast<std::size_t>(i), v));
        }

        bObj->setProperty("roman", juce::String::fromUTF8(desc.roman.c_str()));
        bObj->setProperty("color", juce::String(desc.colorHex));
        bObj->setProperty("notes", juce::String::fromUTF8(notesStr.c_str()));
        bObj->setProperty("count", static_cast<int>(vc));
        barsArr.add(juce::var(bObj));
    }
    root->setProperty("bars", barsArr);

    return juce::var(root);
}

InessaAudioProcessorEditor::InessaAudioProcessorEditor(InessaAudioProcessor& proc)
    : AudioProcessorEditor(&proc), processor_(proc) {
    setWantsKeyboardFocus(false);
    setResizable(true, true);
    setResizeLimits(620, 340, 1200, 680);
    setSize(760, 400);

#if JUCE_WEB_BROWSER
    auto options = juce::WebBrowserComponent::Options{}
        .withBackend(juce::WebBrowserComponent::Options::Backend::defaultBackend)
        .withNativeIntegrationEnabled(true)
        .withResourceProvider(servePhase1Resource)
        .withEventListener("uiReady", [this](const juce::var&) {
            uiReady_ = true;
            pushStateToWebView();
        })
        .withEventListener("setParam", [this](const juce::var& payload) {
            const auto id = payload.getProperty("id", "").toString();
            const float val = static_cast<float>(static_cast<double>(payload.getProperty("value", 0.0)));
            if (auto* p = processor_.getAPVTS().getParameter(id)) {
                p->setValueNotifyingHost(p->convertTo0to1(val));
            }
        })
        .withEventListener("paramGesture", [this](const juce::var& payload) {
            const auto id = payload.getProperty("id", "").toString();
            const bool begin = static_cast<bool>(payload.getProperty("begin", false));
            if (auto* p = processor_.getAPVTS().getParameter(id)) {
                if (begin) p->beginChangeGesture();
                else p->endChangeGesture();
            }
        })
        .withEventListener("triggerAuto", [this](const juce::var&) {
            processor_.triggerAutoTake();
        })
        .withEventListener("setKey", [this](const juce::var& payload) {
            const int tonic = static_cast<int>(payload.getProperty("tonicPc", 0));
            const bool maj = static_cast<bool>(payload.getProperty("isMajor", false));
            processor_.setKey(tonic, maj, false);
        })
        .withEventListener("toggleStandalonePlay", [this](const juce::var&) {
            processor_.toggleStandalonePlay();
        })
        .withEventListener("hostKey", [this](const juce::var& payload) {
            const auto code = payload.getProperty("code", "").toString();
            if (code == "Space") {
                if (processor_.wrapperType == juce::AudioProcessor::wrapperType_Standalone) {
                    processor_.toggleStandalonePlay();
                } else {
                    // Release focus back so DAW host transport Spacebar is never trapped by WebView
                    unfocusAllComponents();
                }
            }
        });

    webView_ = std::make_unique<juce::WebBrowserComponent>(options);
    webView_->setWantsKeyboardFocus(false);
    addAndMakeVisible(*webView_);
    webView_->goToURL(juce::WebBrowserComponent::getResourceProviderRoot());
#endif

    startTimerHz(30);
}

InessaAudioProcessorEditor::~InessaAudioProcessorEditor() {
    stopTimer();
}

void InessaAudioProcessorEditor::paint(juce::Graphics& g) {
    g.fillAll(juce::Colour(0xff0b0d12));
#if !JUCE_WEB_BROWSER
    g.setColour(juce::Colours::white);
    g.setFont(16.0f);
    g.drawFittedText("INESSA Harmonic Workstation (Phase 1 Headless Fallback)",
                     getLocalBounds().reduced(16), juce::Justification::centred, 2);
#endif
}

void InessaAudioProcessorEditor::resized() {
#if JUCE_WEB_BROWSER
    if (webView_ != nullptr) {
        webView_->setBounds(getLocalBounds());
    }
#endif
}

void InessaAudioProcessorEditor::pushStateToWebView() {
#if JUCE_WEB_BROWSER
    if (webView_ == nullptr || !uiReady_) return;
    webView_->emitEventIfBrowserIsVisible("inessaState", buildUiStateVar(processor_));
#endif
}

void InessaAudioProcessorEditor::timerCallback() {
    const int curBar = processor_.getTransportEngine().getCurrentBar();
    const bool playing = processor_.getTransportEngine().getIsPlaying();
    const bool standalonePlaying = processor_.getStandalonePlaying();
    const uint32_t ver = processor_.getScheduleVersion();
    const float spread = processor_.getAPVTS().getRawParameterValue(kParamSpread)->load(std::memory_order_relaxed);
    const float dis = processor_.getAPVTS().getRawParameterValue(kParamDissonance)->load(std::memory_order_relaxed);
    const int glyph = static_cast<int>(std::lround(
        processor_.getAPVTS().getRawParameterValue(kParamChordsGlyph)->load(std::memory_order_relaxed)));

    if (curBar != lastBar_ || playing != lastPlaying_ || standalonePlaying != lastStandalonePlaying_ ||
        ver != lastSchedVer_ || std::fabs(spread - lastSpread_) > 1e-4f ||
        std::fabs(dis - lastDis_) > 1e-4f || glyph != lastGlyph_) {
        lastBar_ = curBar;
        lastPlaying_ = playing;
        lastStandalonePlaying_ = standalonePlaying;
        lastSchedVer_ = ver;
        lastSpread_ = spread;
        lastDis_ = dis;
        lastGlyph_ = glyph;
        pushStateToWebView();
    }
}

} // namespace inessa
