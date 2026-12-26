#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "MidiTransportEngine.h"
#include "ScheduleBuffer.h"

#include <atomic>
#include <cstdint>

namespace inessa {

inline constexpr const char* kParamSpread      = "spread";
inline constexpr const char* kParamDissonance  = "dissonance";
inline constexpr const char* kParamChordsGlyph = "chordsGlyph";

inline constexpr int kPluginStateSchemaVersion = 1;

class InessaAudioProcessor final : public juce::AudioProcessor,
                                   private juce::AudioProcessorValueTreeState::Listener {
public:
    InessaAudioProcessor();
    ~InessaAudioProcessor() override;

    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;

    bool isBusesLayoutSupported(const BusesLayout& layouts) const override;

    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override;

    const juce::String getName() const override;

    bool acceptsMidi() const override;
    bool producesMidi() const override;
    bool isMidiEffect() const override;
    double getTailLengthSeconds() const override;

    int getNumPrograms() override;
    int getCurrentProgram() override;
    void setCurrentProgram(int index) override;
    const juce::String getProgramName(int index) override;
    void changeProgramName(int index, const juce::String& newName) override;

    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();

    juce::AudioProcessorValueTreeState& getAPVTS() noexcept { return apvts_; }
    const juce::AudioProcessorValueTreeState& getAPVTS() const noexcept { return apvts_; }

    AtomicDoubleBufferSchedule& getSchedule() noexcept { return schedule_; }
    const AtomicDoubleBufferSchedule& getSchedule() const noexcept { return schedule_; }
    const MidiTransportEngine& getTransportEngine() const noexcept { return transportEngine_; }

    // Control actions (safe from UI / Message Thread; audio thread picks up lock-free via paramsDirty_)
    void triggerAutoTake() noexcept;
    void setKey(int tonicPc, bool isMajor, bool isNaturalMinor = false) noexcept;
    void toggleStandalonePlay() noexcept;

    int getAutoTakeCounter() const noexcept { return autoTakeCounter_.load(std::memory_order_acquire); }
    bool getUseAutoArchetype() const noexcept { return useAutoArchetype_.load(std::memory_order_acquire); }
    int getTonicPc() const noexcept { return tonicPc_.load(std::memory_order_acquire); }
    bool getIsMajor() const noexcept { return isMajor_.load(std::memory_order_acquire); }
    bool getIsNaturalMinor() const noexcept { return isNaturalMinor_.load(std::memory_order_acquire); }
    uint32_t getScheduleVersion() const noexcept { return scheduleVersion_.load(std::memory_order_acquire); }
    bool getStandalonePlaying() const noexcept { return standalonePlaying_.load(std::memory_order_acquire); }

    // Wait-free check + zero-allocation rebuild into inactive double-buffer slot (Audio Thread / prepareToPlay)
    bool applyPendingRevoiceIfNeeded() noexcept;

private:
    void parameterChanged(const juce::String& parameterID, float newValue) override;

    juce::AudioProcessorValueTreeState apvts_;
    std::atomic<float>* spreadParam_      = nullptr;
    std::atomic<float>* dissonanceParam_  = nullptr;
    std::atomic<float>* chordsGlyphParam_ = nullptr;

    AtomicDoubleBufferSchedule schedule_;
    MidiTransportEngine transportEngine_;
    double currentSampleRate_ = 48000.0;

    // Lock-free persisted musical state & dirty flag
    std::atomic<bool> paramsDirty_{false};
    std::atomic<int> autoTakeCounter_{0};
    std::atomic<bool> useAutoArchetype_{false};
    std::atomic<int> tonicPc_{0};
    std::atomic<bool> isMajor_{false};
    std::atomic<bool> isNaturalMinor_{false};
    std::atomic<uint32_t> scheduleVersion_{1};

    // Standalone preview fallback transport (strictly bypassed whenever DAW host is playing)
    std::atomic<bool> standalonePlaying_{false};
    double standalonePpq_ = 0.0;
    bool standaloneWasRunning_ = false;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(InessaAudioProcessor)
};

} // namespace inessa
