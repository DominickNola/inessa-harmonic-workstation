#include "PluginEditor.h"
#include "BinaryData.h"
#include "PluginWebUiHtml.h"
#include "engine/UiLabels.h"

#include <cmath>
#include <cstring>
#include <vector>

namespace inessa {

namespace {

#if JUCE_WEB_BROWSER
std::optional<juce::WebBrowserComponent::Resource> serveWorkstationResource(const juce::String& path) {
    if (path == "/" || path == "/index.html" || path.isEmpty()) {
        if (BinaryData::index_html != nullptr && BinaryData::index_htmlSize > 0) {
            std::vector<std::byte> bytes(static_cast<std::size_t>(BinaryData::index_htmlSize));
            std::memcpy(bytes.data(), BinaryData::index_html, bytes.size());
            return juce::WebBrowserComponent::Resource{std::move(bytes), "text/html; charset=utf-8"};
        }
        // Fallback safety net if binary bundle were ever absent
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
    setResizeLimits(960, 620, 1480, 940);

    lastHostParamRev_ = processor_.getHostParamRevision();

#if JUCE_WEB_BROWSER
    auto options = juce::WebBrowserComponent::Options{}
        .withBackend(juce::WebBrowserComponent::Options::Backend::defaultBackend)
        .withNativeIntegrationEnabled(true)
        .withResourceProvider(serveWorkstationResource)
        .withEventListener("uiReady", [this](const juce::var&) {
            uiReady_ = true;
            const juce::String savedJson = processor_.getSavedProjectJson();
            if (savedJson.isNotEmpty() && webView_ != nullptr) {
                auto* obj = new juce::DynamicObject();
                obj->setProperty("json", savedJson);
                webView_->emitEventIfBrowserIsVisible("restoreProject", juce::var(obj));
            }
            pushHostTransportToWebView();
            pushHostParamsToWebView();
        })
        .withEventListener("syncBinarySlot", [this](const juce::var& payload) {
            const juce::String b64 = payload.getProperty("b64", "").toString();
            if (b64.isEmpty()) return;
            juce::MemoryOutputStream decoded;
            if (juce::Base64::convertFromBase64(decoded, b64) && decoded.getDataSize() >= 3064) {
                const uint16_t totalBars = static_cast<uint16_t>(static_cast<int>(payload.getProperty("totalBars", 16)));
                const uint16_t loopStart = static_cast<uint16_t>(static_cast<int>(payload.getProperty("loopStartBar", 0)));
                const uint16_t loopEnd   = static_cast<uint16_t>(static_cast<int>(payload.getProperty("loopEndBar", 16)));
                const uint16_t ver       = static_cast<uint16_t>(static_cast<int>(payload.getProperty("version", 1)));
                processor_.submitExternalBinarySlot(
                    static_cast<const uint8_t*>(decoded.getData()),
                    totalBars,
                    loopStart,
                    loopEnd,
                    ver
                );
            }
        })
        .withEventListener("syncNoteGrids", [this](const juce::var& payload) {
            auto parseList = [](const juce::var& arrVar, std::vector<FlatNoteEvent>& out) {
                if (!arrVar.isArray()) return;
                const int n = std::min(static_cast<int>(arrVar.size()), static_cast<int>(kMaxFlatGridEvents));
                out.reserve(static_cast<std::size_t>(n));
                for (int i = 0; i < n; ++i) {
                    const auto& row = arrVar[i];
                    if (!row.isArray() || row.size() < 5) continue;
                    const int absSub = static_cast<int>(row[0]);
                    if (absSub < 0 || absSub >= static_cast<int>(kMaxGridSlots)) continue;
                    FlatNoteEvent ev{};
                    ev.absSubdiv = static_cast<uint16_t>(absSub);
                    ev.midi = static_cast<uint8_t>(std::clamp(static_cast<int>(row[1]), 0, 127));
                    ev.velocity = static_cast<uint8_t>(std::clamp(static_cast<int>(row[2]), 1, 127));
                    ev.subFrac = static_cast<float>(std::clamp(static_cast<double>(row[3]), 0.0, 0.999));
                    ev.durSixteenths = static_cast<float>(std::clamp(static_cast<double>(row[4]), 0.125, 256.0));
                    out.push_back(ev);
                }
            };
            std::vector<FlatNoteEvent> imported;
            std::vector<FlatNoteEvent> customMel;
            parseList(payload.getProperty("imported", juce::var()), imported);
            parseList(payload.getProperty("customMelody", juce::var()), customMel);
            processor_.submitExternalNoteGrids(
                imported.empty() ? nullptr : imported.data(),
                imported.size(),
                customMel.empty() ? nullptr : customMel.data(),
                customMel.size()
            );
        })
        .withEventListener("syncProjectJson", [this](const juce::var& payload) {
            const juce::String json = payload.getProperty("json", "").toString();
            if (json.isNotEmpty()) {
                processor_.setSavedProjectJson(json);
            }
        })
        .withEventListener("auditionChord", [this](const juce::var& payload) {
            const auto notesVar = payload.getProperty("notes", juce::var());
            if (!notesVar.isArray() || notesVar.size() <= 0) return;
            uint8_t notes[kMaxVoicesPerBar]{};
            const int count = std::min(static_cast<int>(notesVar.size()), static_cast<int>(kMaxVoicesPerBar));
            for (int i = 0; i < count; ++i) {
                notes[i] = static_cast<uint8_t>(std::clamp(static_cast<int>(notesVar[i]), 0, 127));
            }
            const uint8_t vel = static_cast<uint8_t>(std::clamp(static_cast<int>(payload.getProperty("velocity", 92)), 1, 127));
            const int durMs = std::clamp(static_cast<int>(payload.getProperty("durMs", 420)), 50, 4000);
            processor_.triggerAuditionChord(notes, count, vel, durMs);
        })
        .withEventListener("setParam", [this](const juce::var& payload) {
            const auto id = payload.getProperty("id", "").toString();
            const float val = static_cast<float>(static_cast<double>(payload.getProperty("value", 0.0)));
            processor_.setParameterFromUi(id, val);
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
        .withEventListener("toggleStandalonePlay", [this](const juce::var& payload) {
            if (payload.hasProperty("play")) {
                processor_.setStandalonePlay(static_cast<bool>(payload.getProperty("play", false)));
            } else {
                processor_.toggleStandalonePlay();
            }
        })
        .withEventListener("hostKey", [this](const juce::var& payload) {
            const auto code = payload.getProperty("code", "").toString();
            if (code == "Space") {
                if (processor_.wrapperType == juce::AudioProcessor::wrapperType_Standalone) {
                    processor_.toggleStandalonePlay();
                } else {
                    unfocusAllComponents();
                }
            }
        });

    webView_ = std::make_unique<juce::WebBrowserComponent>(options);
    webView_->setWantsKeyboardFocus(false);
    addAndMakeVisible(*webView_);
    webView_->goToURL(juce::WebBrowserComponent::getResourceProviderRoot());
#endif

    // CRITICAL JUCE FIX: call setSize() AFTER addAndMakeVisible(*webView_) so resized()
    // immediately sizes the WKWebView on first open (zero initial black screen in Ableton!).
    setSize(1160, 740);
    resized();
    startTimerHz(60);
}

InessaAudioProcessorEditor::~InessaAudioProcessorEditor() {
    stopTimer();
}

void InessaAudioProcessorEditor::paint(juce::Graphics& g) {
    g.fillAll(juce::Colour(0xff14161a));
#if !JUCE_WEB_BROWSER
    g.setColour(juce::Colours::white);
    g.setFont(16.0f);
    g.drawFittedText("INESSA Harmonic Workstation (Headless Fallback)",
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

void InessaAudioProcessorEditor::pushHostTransportToWebView() {
#if JUCE_WEB_BROWSER
    if (webView_ == nullptr || !uiReady_) return;
    const auto& eng = processor_.getTransportEngine();
    auto* obj = new juce::DynamicObject();
    obj->setProperty("playing", eng.getIsPlaying());
    obj->setProperty("bar", eng.getCurrentBar());
    obj->setProperty("beat", eng.getCurrentBeat());
    obj->setProperty("subTick", eng.getCurrentSubTick());
    obj->setProperty("barPos", eng.getCurrentBarPos());
    obj->setProperty("hasArp", eng.getHasArp());
    obj->setProperty("arpStep", eng.getCurrentArpStep());
    obj->setProperty("arpMidi", eng.getCurrentArpMidi());
    obj->setProperty("melMidi", eng.getCurrentMelMidi());
    obj->setProperty("performMode", processor_.getPerformMode());
    webView_->emitEventIfBrowserIsVisible("hostTransport", juce::var(obj));
#endif
}

void InessaAudioProcessorEditor::pushHostParamsToWebView() {
#if JUCE_WEB_BROWSER
    if (webView_ == nullptr || !uiReady_) return;
    auto* obj = new juce::DynamicObject();
    obj->setProperty("spread", static_cast<double>(
        processor_.getAPVTS().getRawParameterValue(kParamSpread)->load(std::memory_order_relaxed)));
    obj->setProperty("dissonance", static_cast<double>(
        processor_.getAPVTS().getRawParameterValue(kParamDissonance)->load(std::memory_order_relaxed)));
    obj->setProperty("chordsGlyph", static_cast<int>(std::lround(
        processor_.getAPVTS().getRawParameterValue(kParamChordsGlyph)->load(std::memory_order_relaxed))));
    obj->setProperty("performMode", processor_.getPerformMode());
    webView_->emitEventIfBrowserIsVisible("hostParam", juce::var(obj));
#endif
}

void InessaAudioProcessorEditor::timerCallback() {
    const auto& eng = processor_.getTransportEngine();
    const bool playing = eng.getIsPlaying();
    const int bar = eng.getCurrentBar();
    const int beat = eng.getCurrentBeat();
    const double barPos = eng.getCurrentBarPos();
    const bool hasArp = eng.getHasArp();
    const uint32_t arpSeq = eng.getArpTelemetrySeq();
    const uint32_t melSeq = eng.getMelTelemetrySeq();
    const uint32_t perfSeq = eng.getPerformBarSeq();

    if (playing != lastPlaying_ ||
        perfSeq != lastPerformBarSeq_ ||
        (playing && (bar != lastBar_ ||
                     beat != lastBeat_ ||
                     std::fabs(barPos - lastBarPos_) > 0.002 ||
                     hasArp != lastHasArp_ ||
                     arpSeq != lastArpSeq_ ||
                     melSeq != lastMelSeq_))) {
        lastPlaying_ = playing;
        lastBar_ = bar;
        lastBeat_ = beat;
        lastBarPos_ = barPos;
        lastHasArp_ = hasArp;
        lastArpSeq_ = arpSeq;
        lastMelSeq_ = melSeq;
        lastPerformBarSeq_ = perfSeq;
        pushHostTransportToWebView();
    }

    const uint32_t paramRev = processor_.getHostParamRevision();
    if (paramRev != lastHostParamRev_) {
        lastHostParamRev_ = paramRev;
        pushHostParamsToWebView();
    }
}

} // namespace inessa
