#include "PluginProcessor.h"
#include "PluginEditor.h"

#include <algorithm>
#include <cmath>

namespace inessa {

juce::AudioProcessorValueTreeState::ParameterLayout InessaAudioProcessor::createParameterLayout() {
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;
    params.reserve(3);

    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID{kParamSpread, 1},
        "SPREAD",
        juce::NormalisableRange<float>(0.0f, 1.0f, 0.01f),
        0.60f
    ));

    params.push_back(std::make_unique<juce::AudioParameterFloat>(
        juce::ParameterID{kParamDissonance, 1},
        "DISSONANCE",
        juce::NormalisableRange<float>(0.0f, 1.0f, 0.01f),
        0.35f
    ));

    params.push_back(std::make_unique<juce::AudioParameterInt>(
        juce::ParameterID{kParamChordsGlyph, 1},
        "CHORDS GLYPH",
        1,
        16,
        1
    ));

    return {params.begin(), params.end()};
}

InessaAudioProcessor::InessaAudioProcessor()
    : AudioProcessor(BusesProperties()
#if !JucePlugin_IsMidiEffect
                         .withOutput("Output", juce::AudioChannelSet::stereo(), true)
#endif
      ),
      apvts_(*this, nullptr, "INESSA_STATE", createParameterLayout()) {
    spreadParam_      = apvts_.getRawParameterValue(kParamSpread);
    dissonanceParam_  = apvts_.getRawParameterValue(kParamDissonance);
    chordsGlyphParam_ = apvts_.getRawParameterValue(kParamChordsGlyph);

    apvts_.addParameterListener(kParamSpread, this);
    apvts_.addParameterListener(kParamDissonance, this);
    apvts_.addParameterListener(kParamChordsGlyph, this);

    // Load the default 16-bar INESSA C Minor progression into the lock-free L1 schedule buffer
    paramsDirty_.store(true, std::memory_order_relaxed);
    applyPendingRevoiceIfNeeded();
}

InessaAudioProcessor::~InessaAudioProcessor() {
    apvts_.removeParameterListener(kParamSpread, this);
    apvts_.removeParameterListener(kParamDissonance, this);
    apvts_.removeParameterListener(kParamChordsGlyph, this);
}

void InessaAudioProcessor::parameterChanged(const juce::String& /*parameterID*/, float /*newValue*/) {
    // Wait-free 1-instruction dirty flag — safe whether called from UI thread or DAW audio-thread automation!
    paramsDirty_.store(true, std::memory_order_release);
}

void InessaAudioProcessor::triggerAutoTake() noexcept {
    if (useAutoArchetype_.load(std::memory_order_relaxed)) {
        autoTakeCounter_.fetch_add(1, std::memory_order_relaxed);
    } else {
        useAutoArchetype_.store(true, std::memory_order_relaxed);
    }
    paramsDirty_.store(true, std::memory_order_release);
}

void InessaAudioProcessor::setKey(int tonicPc, bool isMajor, bool isNaturalMinor) noexcept {
    const int normTonic = ((tonicPc % 12) + 12) % 12;
    tonicPc_.store(normTonic, std::memory_order_relaxed);
    isMajor_.store(isMajor, std::memory_order_relaxed);
    isNaturalMinor_.store(isNaturalMinor, std::memory_order_relaxed);
    paramsDirty_.store(true, std::memory_order_release);
}

void InessaAudioProcessor::toggleStandalonePlay() noexcept {
    const bool prev = standalonePlaying_.load(std::memory_order_relaxed);
    standalonePlaying_.store(!prev, std::memory_order_release);
}

bool InessaAudioProcessor::applyPendingRevoiceIfNeeded() noexcept {
    if (!paramsDirty_.exchange(false, std::memory_order_acq_rel)) {
        return false;
    }

    const float spread = spreadParam_
        ? std::clamp(spreadParam_->load(std::memory_order_relaxed), 0.0f, 1.0f)
        : 0.60f;
    const float dissonance = dissonanceParam_
        ? std::clamp(dissonanceParam_->load(std::memory_order_relaxed), 0.0f, 1.0f)
        : 0.35f;
    const int glyph = chordsGlyphParam_
        ? std::clamp(static_cast<int>(std::lround(chordsGlyphParam_->load(std::memory_order_relaxed))), 1, 16)
        : 1;

    const int tonic = tonicPc_.load(std::memory_order_relaxed);
    const bool major = isMajor_.load(std::memory_order_relaxed);
    const bool natMinor = isNaturalMinor_.load(std::memory_order_relaxed);
    const bool useAuto = useAutoArchetype_.load(std::memory_order_relaxed);
    const int autoTake = autoTakeCounter_.load(std::memory_order_relaxed);
    const uint16_t nextVer = static_cast<uint16_t>(scheduleVersion_.fetch_add(1u, std::memory_order_relaxed) + 1u);

    auto& dst = schedule_.acquireWriteSlot();
    populateProgressionIntoSlot(
        dst,
        tonic,
        major,
        natMinor,
        static_cast<double>(spread),
        static_cast<double>(dissonance),
        glyph,
        9,
        0.70,
        3,
        nextVer,
        useAuto,
        autoTake
    );
    schedule_.commitWriteSlot();
    return true;
}

void InessaAudioProcessor::prepareToPlay(double sampleRate, int /*samplesPerBlock*/) {
    currentSampleRate_ = sampleRate > 0.0 ? sampleRate : 48000.0;
    standalonePpq_ = 0.0;
    standaloneWasRunning_ = false;
    transportEngine_.reset();
    applyPendingRevoiceIfNeeded();
}

void InessaAudioProcessor::releaseResources() {
    standaloneWasRunning_ = false;
    transportEngine_.reset();
}

bool InessaAudioProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
#if JucePlugin_IsMidiEffect
    juce::ignoreUnused(layouts);
    return true;
#else
    return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo();
#endif
}

void InessaAudioProcessor::processBlock(juce::AudioBuffer<float>& buffer,
                                        juce::MidiBuffer& midiMessages) {
    juce::ScopedNoDenormals noDenormals;
    buffer.clear();

    // Zero-allocation lock-free re-voicing if any APVTS parameter or control state changed!
    applyPendingRevoiceIfNeeded();

    HostTransportInfo hostInfo;
    hostInfo.sampleRate = currentSampleRate_;
    hostInfo.bpm = 124.0;
    hostInfo.ppqPosition = 0.0;
    hostInfo.isPlaying = false;
    hostInfo.isLooping = false;

    if (auto* ph = getPlayHead()) {
        if (const auto pos = ph->getPosition()) {
            hostInfo.isPlaying = pos->getIsPlaying();
            if (const auto bpm = pos->getBpm(); bpm.hasValue() && *bpm > 0.0) {
                hostInfo.bpm = *bpm;
            }
            if (const auto ppq = pos->getPpqPosition(); ppq.hasValue()) {
                hostInfo.ppqPosition = *ppq;
            }
            hostInfo.isLooping = pos->getIsLooping();
            if (const auto loopPts = pos->getLoopPoints(); loopPts.hasValue()) {
                hostInfo.loopStartPpq = loopPts->ppqStart;
                hostInfo.loopEndPpq = loopPts->ppqEnd;
            }
        }
    }

    // Standalone / Preview fallback transport (yields immediately whenever DAW host is playing)
    const bool previewOn = standalonePlaying_.load(std::memory_order_acquire);
    if (!hostInfo.isPlaying && previewOn) {
        if (!standaloneWasRunning_) {
            standalonePpq_ = 0.0;
            standaloneWasRunning_ = true;
        }
        hostInfo.isPlaying = true;
        hostInfo.ppqPosition = standalonePpq_;
        const double ppqPerSample = hostInfo.bpm / (60.0 * hostInfo.sampleRate);
        standalonePpq_ += static_cast<double>(buffer.getNumSamples()) * ppqPerSample;
    } else if (standaloneWasRunning_) {
        standaloneWasRunning_ = false;
        if (hostInfo.isPlaying && previewOn) {
            standalonePlaying_.store(false, std::memory_order_release);
        }
    }

    transportEngine_.processBlock(
        schedule_,
        hostInfo,
        buffer.getNumSamples(),
        [&midiMessages](const ScheduledMidiEvent& ev) noexcept {
            switch (ev.kind) {
                case MidiEventKind::NoteOn:
                    midiMessages.addEvent(
                        juce::MidiMessage::noteOn(
                            static_cast<int>(ev.channel),
                            static_cast<int>(ev.data1),
                            static_cast<juce::uint8>(ev.data2)),
                        ev.sampleOffset);
                    break;
                case MidiEventKind::NoteOff:
                    midiMessages.addEvent(
                        juce::MidiMessage::noteOff(
                            static_cast<int>(ev.channel),
                            static_cast<int>(ev.data1)),
                        ev.sampleOffset);
                    break;
                case MidiEventKind::AllNotesOffCC123:
                    midiMessages.addEvent(
                        juce::MidiMessage::allNotesOff(static_cast<int>(ev.channel)),
                        ev.sampleOffset);
                    break;
            }
        }
    );
}

bool InessaAudioProcessor::hasEditor() const { return true; }

juce::AudioProcessorEditor* InessaAudioProcessor::createEditor() {
    return new InessaAudioProcessorEditor(*this);
}

const juce::String InessaAudioProcessor::getName() const { return JucePlugin_Name; }

bool InessaAudioProcessor::acceptsMidi() const { return true; }
bool InessaAudioProcessor::producesMidi() const { return true; }
bool InessaAudioProcessor::isMidiEffect() const {
#if JucePlugin_IsMidiEffect
    return true;
#else
    return false;
#endif
}
double InessaAudioProcessor::getTailLengthSeconds() const { return 0.0; }

int InessaAudioProcessor::getNumPrograms() { return 1; }
int InessaAudioProcessor::getCurrentProgram() { return 0; }
void InessaAudioProcessor::setCurrentProgram(int /*index*/) {}
const juce::String InessaAudioProcessor::getProgramName(int /*index*/) { return {}; }
void InessaAudioProcessor::changeProgramName(int /*index*/, const juce::String& /*newName*/) {}

void InessaAudioProcessor::getStateInformation(juce::MemoryBlock& destData) {
    auto state = apvts_.copyState();
    state.setProperty("stateVersion", kPluginStateSchemaVersion, nullptr);
    state.setProperty("autoTakeCounter", autoTakeCounter_.load(std::memory_order_acquire), nullptr);
    state.setProperty("useAutoArchetype", useAutoArchetype_.load(std::memory_order_acquire), nullptr);
    state.setProperty("tonicPc", tonicPc_.load(std::memory_order_acquire), nullptr);
    state.setProperty("isMajor", isMajor_.load(std::memory_order_acquire), nullptr);
    state.setProperty("isNaturalMinor", isNaturalMinor_.load(std::memory_order_acquire), nullptr);

    if (const auto xml = state.createXml()) {
        copyXmlToBinary(*xml, destData);
    }
}

void InessaAudioProcessor::setStateInformation(const void* data, int sizeInBytes) {
    if (data == nullptr || sizeInBytes <= 0) return;

    const auto xml = getXmlFromBinary(data, sizeInBytes);
    if (!xml || !xml->hasTagName(apvts_.state.getType())) return;

    const auto tree = juce::ValueTree::fromXml(*xml);
    if (!tree.isValid()) return;

    const int restoredAutoTake = std::max(0, static_cast<int>(tree.getProperty("autoTakeCounter", 0)));
    const bool restoredUseAuto = static_cast<bool>(tree.getProperty("useAutoArchetype", false));
    const int rawTonic = static_cast<int>(tree.getProperty("tonicPc", 0));
    const int restoredTonic = ((rawTonic % 12) + 12) % 12;
    const bool restoredMajor = static_cast<bool>(tree.getProperty("isMajor", false));
    const bool restoredNatMin = static_cast<bool>(tree.getProperty("isNaturalMinor", false));

    autoTakeCounter_.store(restoredAutoTake, std::memory_order_relaxed);
    useAutoArchetype_.store(restoredUseAuto, std::memory_order_relaxed);
    tonicPc_.store(restoredTonic, std::memory_order_relaxed);
    isMajor_.store(restoredMajor, std::memory_order_relaxed);
    isNaturalMinor_.store(restoredNatMin, std::memory_order_relaxed);

    apvts_.replaceState(tree);
    paramsDirty_.store(true, std::memory_order_release);
}

} // namespace inessa

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() {
    return new inessa::InessaAudioProcessor();
}
