#include "PluginProcessor.h"
#include "PluginEditor.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace inessa {

juce::AudioProcessorValueTreeState::ParameterLayout InessaAudioProcessor::createParameterLayout() {
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;
    params.reserve(4);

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

    params.push_back(std::make_unique<juce::AudioParameterBool>(
        juce::ParameterID{kParamPerformMode, 1},
        "MIDI PERFORM",
        false
    ));

    return {params.begin(), params.end()};
}

InessaAudioProcessor::InessaAudioProcessor()
    : AudioProcessor(BusesProperties()
#if !JucePlugin_IsMidiEffect
                         .withOutput("Output", juce::AudioChannelSet::stereo(), true)
#endif
      ),
      apvts_(*this, nullptr, "INESSA_STATE", createParameterLayout()),
      noteGrids_(std::make_unique<AtomicDoubleBufferNoteGrids>()) {
    externalStaging_[0].resetDefaults();
    externalStaging_[1].resetDefaults();

    spreadParam_      = apvts_.getRawParameterValue(kParamSpread);
    dissonanceParam_  = apvts_.getRawParameterValue(kParamDissonance);
    chordsGlyphParam_ = apvts_.getRawParameterValue(kParamChordsGlyph);
    performModeParam_ = apvts_.getRawParameterValue(kParamPerformMode);

    apvts_.addParameterListener(kParamSpread, this);
    apvts_.addParameterListener(kParamDissonance, this);
    apvts_.addParameterListener(kParamChordsGlyph, this);
    apvts_.addParameterListener(kParamPerformMode, this);

    // Load the default 16-bar INESSA C Minor progression into the lock-free L1 schedule buffer
    paramsDirty_.store(true, std::memory_order_relaxed);
    applyPendingRevoiceIfNeeded();

    // Publish native macOS CoreMIDI Virtual Ports ("INESSA Chords", "INESSA Arp", "INESSA Melody")
    // when hosted in a real DAW/Standalone wrapper (safe no-op on Linux/Windows)
    if (wrapperType != wrapperType_Undefined) {
        virtualMidiOut_.start();
    }
}

InessaAudioProcessor::~InessaAudioProcessor() {
    virtualMidiOut_.stop();
    apvts_.removeParameterListener(kParamSpread, this);
    apvts_.removeParameterListener(kParamDissonance, this);
    apvts_.removeParameterListener(kParamChordsGlyph, this);
    apvts_.removeParameterListener(kParamPerformMode, this);
}

void InessaAudioProcessor::parameterChanged(const juce::String& parameterID, float /*newValue*/) {
    // Wait-free 1-instruction dirty flag — safe whether called from UI thread or DAW audio-thread automation!
    const bool isRevoiceParam = (parameterID != kParamPerformMode);
    if (!settingParamFromUi_.load(std::memory_order_acquire)) {
        hostParamRevision_.fetch_add(1u, std::memory_order_release);
        if (isRevoiceParam && !hasExternalSchedule_.load(std::memory_order_acquire)) {
            paramsDirty_.store(true, std::memory_order_release);
        }
    } else if (isRevoiceParam && !hasExternalSchedule_.load(std::memory_order_acquire)) {
        paramsDirty_.store(true, std::memory_order_release);
    }
}

void InessaAudioProcessor::setParameterFromUi(const juce::String& paramId, float plainValue) {
    if (auto* p = apvts_.getParameter(paramId)) {
        settingParamFromUi_.store(true, std::memory_order_release);
        p->setValueNotifyingHost(p->convertTo0to1(plainValue));
        settingParamFromUi_.store(false, std::memory_order_release);
    }
}

void InessaAudioProcessor::triggerAutoTake() noexcept {
    hasExternalSchedule_.store(false, std::memory_order_relaxed);
    if (useAutoArchetype_.load(std::memory_order_relaxed)) {
        autoTakeCounter_.fetch_add(1, std::memory_order_relaxed);
    } else {
        useAutoArchetype_.store(true, std::memory_order_relaxed);
    }
    paramsDirty_.store(true, std::memory_order_release);
}

void InessaAudioProcessor::setKey(int tonicPc, bool isMajor, bool isNaturalMinor) noexcept {
    hasExternalSchedule_.store(false, std::memory_order_relaxed);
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

void InessaAudioProcessor::setStandalonePlay(bool playing) noexcept {
    standalonePlaying_.store(playing, std::memory_order_release);
}

void InessaAudioProcessor::submitExternalBinarySlot(
    const uint8_t* raw3064,
    uint16_t totalBars,
    uint16_t loopStartBar,
    uint16_t loopEndBar,
    uint16_t version
) noexcept {
    if (raw3064 == nullptr) return;
    const uint32_t nextIdx = (externalStagingIdx_.load(std::memory_order_relaxed) ^ 1u) & 1u;
    auto& dst = externalStaging_[nextIdx];
    std::memcpy(&dst, raw3064, 3064);

    const uint16_t clampedBars = static_cast<uint16_t>(std::max<int>(1, std::min<int>(static_cast<int>(kMaxBars), totalBars)));
    const uint16_t clampedStart = static_cast<uint16_t>(std::max<int>(0, std::min<int>(clampedBars - 1, loopStartBar)));
    const uint16_t clampedEnd = static_cast<uint16_t>(std::max<int>(clampedStart + 1, std::min<int>(clampedBars, loopEndBar)));

    dst.totalBars = clampedBars;
    dst.loopStartBar = clampedStart;
    dst.loopEndBar = clampedEnd;
    dst.version = version;

    externalStagingIdx_.store(nextIdx, std::memory_order_release);
    hasExternalSchedule_.store(true, std::memory_order_release);
    externalStagingVer_.fetch_add(1u, std::memory_order_release);
}

void InessaAudioProcessor::submitExternalNoteGrids(
    const FlatNoteEvent* importedEvents,
    std::size_t importedCount,
    const FlatNoteEvent* customMelodyEvents,
    std::size_t customMelodyCount
) noexcept {
    if (!noteGrids_) return;
    auto& dst = noteGrids_->acquireWritePair();
    dst.imported.buildFromUnsorted(importedEvents, importedCount);
    dst.customMelody.buildFromUnsorted(customMelodyEvents, customMelodyCount);
    noteGrids_->commitWritePair();
}

void InessaAudioProcessor::triggerAuditionChord(
    const uint8_t* notes,
    int count,
    uint8_t velocity,
    int durMs
) noexcept {
    transportEngine_.queueAudition(notes, count, velocity, durMs);
}

void InessaAudioProcessor::setSavedProjectJson(const juce::String& json) {
    const juce::ScopedLock sl(projectJsonLock_);
    savedProjectJson_ = json;
}

juce::String InessaAudioProcessor::getSavedProjectJson() const {
    const juce::ScopedLock sl(projectJsonLock_);
    return savedProjectJson_;
}

bool InessaAudioProcessor::applyPendingRevoiceIfNeeded() noexcept {
    // 1. Highest priority: lock-free external binary schedule pushed from full React WebView or restored .als state
    const uint32_t extVer = externalStagingVer_.load(std::memory_order_acquire);
    if (extVer != appliedExternalVer_) {
        appliedExternalVer_ = extVer;
        const uint32_t idx = externalStagingIdx_.load(std::memory_order_acquire) & 1u;
        auto& dst = schedule_.acquireWriteSlot();
        std::memcpy(&dst, &externalStaging_[idx], sizeof(BinaryScheduleSlot));
        schedule_.commitWriteSlot();
        scheduleVersion_.fetch_add(1u, std::memory_order_relaxed);
        paramsDirty_.store(false, std::memory_order_relaxed);
        return true;
    }

    // 2. Fallback: native C++ Phase 1 progression solver (when WebView hasn't pushed a custom schedule)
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

    // Zero-allocation lock-free schedule sync (either external React WebView binary slot or C++ APVTS re-voice)
    applyPendingRevoiceIfNeeded();

    HostTransportInfo hostInfo;
    hostInfo.sampleRate = currentSampleRate_;
    const float slotBpm = schedule_.acquireReadSlot().getParam(ParamF32::Bpm);
    hostInfo.bpm = (slotBpm >= 40.0f && slotBpm <= 240.0f) ? static_cast<double>(slotBpm) : 124.0;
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

    // Zero-allocation incoming MIDI extraction for 16-Bar Perform Mode (C1..D#2 -> Bars 1..16)
    std::array<IncomingMidiEvent, 128> incomingEvents{};
    int incomingCount = 0;
    for (const auto metadata : midiMessages) {
        if (incomingCount >= static_cast<int>(incomingEvents.size())) break;
        const auto msg = metadata.getMessage();
        IncomingMidiEvent ev{};
        ev.sampleOffset = metadata.samplePosition;
        if (msg.isNoteOn()) {
            ev.kind = IncomingMidiKind::NoteOn;
            ev.data1 = static_cast<uint8_t>(std::clamp(msg.getNoteNumber(), 0, 127));
            ev.data2 = msg.getVelocity();
            incomingEvents[static_cast<std::size_t>(incomingCount++)] = ev;
        } else if (msg.isNoteOff()) {
            ev.kind = IncomingMidiKind::NoteOff;
            ev.data1 = static_cast<uint8_t>(std::clamp(msg.getNoteNumber(), 0, 127));
            ev.data2 = 0u;
            incomingEvents[static_cast<std::size_t>(incomingCount++)] = ev;
        } else if (msg.isController() && msg.getControllerNumber() == 64) {
            ev.kind = IncomingMidiKind::SustainPedalCC64;
            ev.data1 = 64u;
            ev.data2 = static_cast<uint8_t>(std::clamp(msg.getControllerValue(), 0, 127));
            incomingEvents[static_cast<std::size_t>(incomingCount++)] = ev;
        } else if (msg.isAllNotesOff() || msg.isAllSoundOff()) {
            ev.kind = IncomingMidiKind::AllNotesOffCC123;
            ev.data1 = 123u;
            ev.data2 = 0u;
            incomingEvents[static_cast<std::size_t>(incomingCount++)] = ev;
        }
    }
    midiMessages.clear();

    const FlatNoteGridPair* gridsPtr = noteGrids_ ? &noteGrids_->acquireReadPair() : nullptr;
    const bool performMode = getPerformMode();

    transportEngine_.processBlock(
        schedule_,
        hostInfo,
        buffer.getNumSamples(),
        [&midiMessages, this](const ScheduledMidiEvent& ev) noexcept {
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
            virtualMidiOut_.enqueueFromAudioThread(ev);
        },
        gridsPtr,
        incomingCount > 0 ? incomingEvents.data() : nullptr,
        incomingCount,
        performMode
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

    const bool hasExt = hasExternalSchedule_.load(std::memory_order_acquire);
    state.setProperty("hasExternalSchedule", hasExt, nullptr);
    if (hasExt) {
        // Snapshot the latest staged 3,072-byte BinaryScheduleSlot so DAW reopen plays exact layers even with UI closed!
        const uint32_t idx = externalStagingIdx_.load(std::memory_order_acquire) & 1u;
        const BinaryScheduleSlot slotCopy = externalStaging_[idx];
        const juce::String b64 = juce::Base64::toBase64(&slotCopy, sizeof(BinaryScheduleSlot));
        state.setProperty("externalSlotB64", b64, nullptr);
    }

    if (noteGrids_) {
        const auto& pair = noteGrids_->acquireReadPair();
        const uint32_t impN = pair.imported.eventCount;
        const uint32_t melN = pair.customMelody.eventCount;
        if (impN > 0u || melN > 0u) {
            juce::MemoryOutputStream rawGrids;
            rawGrids.write(&impN, sizeof(uint32_t));
            rawGrids.write(&melN, sizeof(uint32_t));
            if (impN > 0u) {
                rawGrids.write(pair.imported.events.data(), static_cast<std::size_t>(impN) * sizeof(FlatNoteEvent));
            }
            if (melN > 0u) {
                rawGrids.write(pair.customMelody.events.data(), static_cast<std::size_t>(melN) * sizeof(FlatNoteEvent));
            }
            state.setProperty("externalNoteGridsB64",
                              juce::Base64::toBase64(rawGrids.getData(), rawGrids.getDataSize()),
                              nullptr);
        }
    }

    const juce::String json = getSavedProjectJson();
    if (json.isNotEmpty()) {
        state.setProperty("projectJson", json, nullptr);
    }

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

    const juce::String restoredJson = tree.getProperty("projectJson", "").toString();
    setSavedProjectJson(restoredJson);

    bool restoredExternal = false;
    if (static_cast<bool>(tree.getProperty("hasExternalSchedule", false))) {
        const juce::String slotB64 = tree.getProperty("externalSlotB64", "").toString();
        if (slotB64.isNotEmpty()) {
            juce::MemoryOutputStream decoded;
            if (juce::Base64::convertFromBase64(decoded, slotB64) &&
                decoded.getDataSize() == sizeof(BinaryScheduleSlot)) {
                BinaryScheduleSlot restoredSlot{};
                std::memcpy(&restoredSlot, decoded.getData(), sizeof(BinaryScheduleSlot));
                submitExternalBinarySlot(
                    reinterpret_cast<const uint8_t*>(&restoredSlot),
                    restoredSlot.totalBars,
                    restoredSlot.loopStartBar,
                    restoredSlot.loopEndBar,
                    restoredSlot.version
                );
                restoredExternal = true;
            }
        }
    }

    const juce::String gridsB64 = tree.getProperty("externalNoteGridsB64", "").toString();
    if (gridsB64.isNotEmpty()) {
        juce::MemoryOutputStream decodedGrids;
        if (juce::Base64::convertFromBase64(decodedGrids, gridsB64) &&
            decodedGrids.getDataSize() >= 2 * sizeof(uint32_t)) {
            const auto* bytes = static_cast<const uint8_t*>(decodedGrids.getData());
            uint32_t impN = 0, melN = 0;
            std::memcpy(&impN, bytes, sizeof(uint32_t));
            std::memcpy(&melN, bytes + sizeof(uint32_t), sizeof(uint32_t));
            const std::size_t expectedBytes =
                2 * sizeof(uint32_t) +
                static_cast<std::size_t>(impN) * sizeof(FlatNoteEvent) +
                static_cast<std::size_t>(melN) * sizeof(FlatNoteEvent);
            if (impN <= kMaxFlatGridEvents && melN <= kMaxFlatGridEvents &&
                decodedGrids.getDataSize() == expectedBytes) {
                const auto* impPtr = reinterpret_cast<const FlatNoteEvent*>(bytes + 2 * sizeof(uint32_t));
                const auto* melPtr = impPtr + impN;
                submitExternalNoteGrids(
                    impN > 0 ? impPtr : nullptr,
                    static_cast<std::size_t>(impN),
                    melN > 0 ? melPtr : nullptr,
                    static_cast<std::size_t>(melN)
                );
            } else {
                submitExternalNoteGrids(nullptr, 0, nullptr, 0);
            }
        } else {
            submitExternalNoteGrids(nullptr, 0, nullptr, 0);
        }
    } else {
        submitExternalNoteGrids(nullptr, 0, nullptr, 0);
    }

    if (!restoredExternal) {
        hasExternalSchedule_.store(false, std::memory_order_relaxed);
    }

    apvts_.replaceState(tree);
    if (!restoredExternal) {
        paramsDirty_.store(true, std::memory_order_release);
    }
}

} // namespace inessa

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() {
    return new inessa::InessaAudioProcessor();
}
