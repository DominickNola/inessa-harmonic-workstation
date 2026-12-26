#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include "MacVirtualMidiOut.h"
#include "MidiTransportEngine.h"
#include "NoteEventGrid.h"
#include "ScheduleBuffer.h"

#include <atomic>
#include <cstdint>
#include <memory>

namespace inessa {

inline constexpr const char* kParamSpread      = "spread";
inline constexpr const char* kParamDissonance  = "dissonance";
inline constexpr const char* kParamChordsGlyph = "chordsGlyph";
inline constexpr const char* kParamPerformMode = "performMode";

inline constexpr int kPluginStateSchemaVersion = 3;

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
    const AtomicDoubleBufferNoteGrids& getNoteGrids() const noexcept { return *noteGrids_; }
    const MidiTransportEngine& getTransportEngine() const noexcept { return transportEngine_; }

    // Control actions (safe from UI / Message Thread; audio thread picks up lock-free)
    void triggerAutoTake() noexcept;
    void setKey(int tonicPc, bool isMajor, bool isNaturalMinor = false) noexcept;
    void toggleStandalonePlay() noexcept;
    void setStandalonePlay(bool playing) noexcept;

    // Chunk 2A Full-UI WebView <-> C++ lock-free binary bridge (3,064 raw bytes + 8-byte header)
    void submitExternalBinarySlot(
        const uint8_t* raw3064,
        uint16_t totalBars,
        uint16_t loopStartBar,
        uint16_t loopEndBar,
        uint16_t version
    ) noexcept;

    // Chunk 2B lock-free flattened importedGrid & customMelodyGrid sync (Message -> Audio Thread)
    void submitExternalNoteGrids(
        const FlatNoteEvent* importedEvents,
        std::size_t importedCount,
        const FlatNoteEvent* customMelodyEvents,
        std::size_t customMelodyCount
    ) noexcept;

    void triggerAuditionChord(const uint8_t* notes, int count, uint8_t velocity, int durMs) noexcept;

    // UI/State-thread-only full project JSON persistence (never touched on audio thread!)
    void setSavedProjectJson(const juce::String& json);
    juce::String getSavedProjectJson() const;

    // UI parameter write guard so Ableton automation echoes cleanly without feedback loops
    void setParameterFromUi(const juce::String& paramId, float plainValue);
    uint32_t getHostParamRevision() const noexcept {
        return hostParamRevision_.load(std::memory_order_acquire);
    }

    bool getPerformMode() const noexcept {
        return performModeParam_ != nullptr && performModeParam_->load(std::memory_order_relaxed) >= 0.5f;
    }

    int getAutoTakeCounter() const noexcept { return autoTakeCounter_.load(std::memory_order_acquire); }
    bool getUseAutoArchetype() const noexcept { return useAutoArchetype_.load(std::memory_order_acquire); }
    int getTonicPc() const noexcept { return tonicPc_.load(std::memory_order_acquire); }
    bool getIsMajor() const noexcept { return isMajor_.load(std::memory_order_acquire); }
    bool getIsNaturalMinor() const noexcept { return isNaturalMinor_.load(std::memory_order_acquire); }
    uint32_t getScheduleVersion() const noexcept { return scheduleVersion_.load(std::memory_order_acquire); }
    bool getStandalonePlaying() const noexcept { return standalonePlaying_.load(std::memory_order_acquire); }
    bool getHasExternalSchedule() const noexcept { return hasExternalSchedule_.load(std::memory_order_acquire); }

    // Wait-free check + zero-allocation publish into inactive double-buffer slot (Audio Thread / prepareToPlay)
    bool applyPendingRevoiceIfNeeded() noexcept;

private:
    void parameterChanged(const juce::String& parameterID, float newValue) override;

    juce::AudioProcessorValueTreeState apvts_;
    std::atomic<float>* spreadParam_      = nullptr;
    std::atomic<float>* dissonanceParam_  = nullptr;
    std::atomic<float>* chordsGlyphParam_ = nullptr;
    std::atomic<float>* performModeParam_ = nullptr;

    AtomicDoubleBufferSchedule schedule_;
    std::unique_ptr<AtomicDoubleBufferNoteGrids> noteGrids_;
    MidiTransportEngine transportEngine_;
    MacVirtualMidiOut virtualMidiOut_;
    double currentSampleRate_ = 48000.0;

    // Lock-free double-buffer staging for full React WebView binary schedule slots (Message -> Audio Thread)
    BinaryScheduleSlot externalStaging_[2]{};
    std::atomic<uint32_t> externalStagingIdx_{0};
    std::atomic<uint32_t> externalStagingVer_{0};
    uint32_t appliedExternalVer_ = 0;
    std::atomic<bool> hasExternalSchedule_{false};

    // UI/State-thread-only full .inessa project JSON (for Ableton .als save/restore)
    mutable juce::CriticalSection projectJsonLock_;
    juce::String savedProjectJson_;

    // Lock-free persisted musical state & dirty flags
    std::atomic<bool> paramsDirty_{false};
    std::atomic<bool> settingParamFromUi_{false};
    std::atomic<uint32_t> hostParamRevision_{0};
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
