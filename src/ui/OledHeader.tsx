import React, { useEffect, useState } from 'react';
import { pianoSynth, type SampleLoadStatus } from '../audio/pianoSynth';
import type { MidiOutputInfo } from '../audio/webMidiBus';
import { COMPOSER_PROFILES } from '../engine/arpEngine';
import { NOTE_NAMES } from '../engine/harmonyLut';
import {
  getJucePerformMode,
  isJucePluginHost,
  setJucePerformMode,
  subscribeJucePerformMode,
} from '../engine/juceBridge';
import { REPERTOIRE_PRESETS } from '../engine/repertoirePresets';
import { ORCHESTRATION_COMBOS } from '../engine/satbRhythms';
import type { CameraPreset, InessaCommand, InessaSnapshot } from '../types/state';

interface OledHeaderProps {
  snapshot: InessaSnapshot;
  midiOutputs: readonly MidiOutputInfo[];
  pianoStatus: SampleLoadStatus;
  onRefreshMidi: () => void;
  onImportMidiFile: (file: File) => void;
  onExportMidi: () => void;
  onSaveProject: () => void;
  onLoadProjectFile: (file: File) => void;
  onToggleExtView: () => void;
  onLogoSecretTrigger?: () => void;
  dispatch: (cmd: InessaCommand) => void;
}

export const OledHeader: React.FC<OledHeaderProps> = ({
  snapshot,
  midiOutputs,
  pianoStatus,
  onRefreshMidi,
  onImportMidiFile,
  onExportMidi,
  onSaveProject,
  onLoadProjectFile,
  onToggleExtView,
  onLogoSecretTrigger,
  dispatch,
}) => {
  const { key, transport, corridorView, midi, audio } = snapshot;
  const inJuceHost = isJucePluginHost();
  const [jucePerformMode, setJucePerformModeState] = useState<boolean>(() =>
    inJuceHost ? getJucePerformMode() : false
  );

  useEffect(() => {
    if (!inJuceHost) return;
    setJucePerformModeState(getJucePerformMode());
    return subscribeJucePerformMode(setJucePerformModeState);
  }, [inJuceHost]);

  const cycleTonic = () => {
    dispatch({ type: 'SET_KEY', tonicPc: (key.tonicPc + 1) % 12 });
  };

  const toggleMode = () => {
    dispatch({ type: 'SET_KEY', mode: key.mode === 'minor' ? 'major' : 'minor' });
  };

  const cycleMidiOut = () => {
    if (midiOutputs.length === 0) {
      onRefreshMidi();
      return;
    }
    if (!midi.enabled) {
      dispatch({
        type: 'SET_MIDI_CONFIG',
        enabled: true,
        outputId: midiOutputs[0].id,
        outputName: midiOutputs[0].name,
      });
      return;
    }
    const curIdx = midiOutputs.findIndex((o) => o.id === midi.outputId);
    if (curIdx === midiOutputs.length - 1) {
      dispatch({ type: 'SET_MIDI_CONFIG', enabled: false, outputId: null, outputName: 'MIDI OFF' });
    } else {
      const next = midiOutputs[(curIdx + 1) % midiOutputs.length];
      dispatch({ type: 'SET_MIDI_CONFIG', enabled: true, outputId: next.id, outputName: next.name });
    }
  };

  return (
    <header className="oled-header">
      <div className="oled-brand">
        <span
          className="oled-title"
          onDoubleClick={onLogoSecretTrigger}
          title="INESSA Harmonic Workstation"
          style={{ cursor: 'pointer' }}
        >
          INESSA
        </span>
        <span className="oled-pipe">|</span>
        <span className="oled-subtitle">HARMONIC WORKSTATION</span>
        <span className="oled-dot">•</span>
        <span className="oled-view-tag">
          {corridorView.viewportMode === 'corridor'
            ? '3D HARMONIC CORRIDOR VIEW'
            : corridorView.rollView === 'SPLIT'
              ? `SPLIT ${corridorView.splitOrientation === 'SIDE' ? '◫' : '⊟'} • ROLL + ARP`
              : corridorView.rollView === 'MEL'
                ? 'MELODY EDITOR • Ch 7'
                : corridorView.rollView === 'ARP'
                  ? 'ARP PATTERN MODE'
                  : snapshot.interaction.importedTitle
                    ? `${snapshot.chords.bars.length}-BAR MIDI • ${snapshot.interaction.importedTitle.slice(0, 14)}`
                    : `${snapshot.chords.bars.length}-BAR PIANO ROLL`}
        </span>
      </div>

      <div className="oled-controls">
        {/* Direct Key & Mode pills (zero nested menus) */}
        <button
          type="button"
          className="oled-pill"
          onClick={cycleTonic}
          title="Click to cycle Key Tonic"
        >
          KEY: {NOTE_NAMES[key.tonicPc]}
        </button>
        <button
          type="button"
          className="oled-pill"
          onClick={toggleMode}
          title="Toggle Minor / Major"
        >
          {key.mode.toUpperCase()}
        </button>

        {/* Viewport mode toggle */}
        <div className="oled-seg">
          <button
            type="button"
            className={`oled-seg-btn ${corridorView.viewportMode === 'roll' ? 'is-on' : ''}`}
            onClick={() => dispatch({ type: 'SET_VIEWPORT_MODE', mode: 'roll' })}
          >
            {snapshot.chords.bars.length > 16 ? `${snapshot.chords.bars.length}-BAR ROLL` : '16-BAR ROLL'}
          </button>
          <button
            type="button"
            className={`oled-seg-btn ${corridorView.viewportMode === 'corridor' ? 'is-on' : ''}`}
            onClick={() => dispatch({ type: 'SET_VIEWPORT_MODE', mode: 'corridor' })}
          >
            3D CORRIDOR
          </button>
        </div>

        {/* 3 Lightweight Camera Presets when in 3D Corridor */}
        {corridorView.viewportMode === 'corridor' && (
          <div className="oled-seg" title="3D Tunnel Camera Presets (1: Melody Ride, 2: High Dome, 3: Free Drone)">
            {([1, 2, 3] as CameraPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                className={`oled-seg-btn is-cam ${corridorView.cameraPreset === p ? 'is-on-amber' : ''}`}
                onClick={() => dispatch({ type: 'SET_CAMERA_PRESET', preset: p })}
              >
                C{p}
              </button>
            ))}
          </div>
        )}

        {/* Curated 16-Bar Repertoire Bank (Inessa, Bach, Beethoven, Tristan, Arabesque, Voiles) */}
        <button
          type="button"
          className={`oled-pill is-piece ${snapshot.interaction.activeRepertoire !== 'INESSA' ? 'is-on' : ''}`}
          onClick={() => dispatch({ type: 'CYCLE_REPERTOIRE' })}
          title={`16-Bar Example: ${REPERTOIRE_PRESETS[snapshot.interaction.activeRepertoire].fullTitle} — Click to cycle Bach / Beethoven / Tristan / Arabesque / Voiles / Inessa`}
        >
          {snapshot.interaction.activeRepertoire === 'INESSA'
            ? 'PIECE'
            : snapshot.interaction.activeRepertoire}
        </button>

        {/* Single Orchestration Combo Button (10 Curated SATB + Arp + Bass Combos inside 1 button) */}
        {(() => {
          const combo =
            snapshot.interaction.activeComboIdx !== null
              ? ORCHESTRATION_COMBOS[snapshot.interaction.activeComboIdx]
              : null;
          return (
            <button
              type="button"
              className={`oled-pill is-composer ${combo ? 'is-on' : ''}`}
              onClick={() => dispatch({ type: 'CYCLE_COMBO' })}
              title={
                combo
                  ? `Combo ${combo.num}/10 — ${combo.description} (Click to cycle 1–10 without changing your chords)`
                  : 'Recommended Orchestration Combos (1–10): Click to cycle 10 curated SATB + Arp + Bass setups'
              }
            >
              {combo ? `${String(combo.num).padStart(2, '0')} ${combo.shortName}` : 'COMBO'}
            </button>
          );
        })()}

        {/* Composer Melody Engine (Ch 7) Toggle + Independent Melody Composer + Motion + 4B/8B/16B Swell */}
        <div
          className={`oled-seg is-melody-seg ${snapshot.melody.active ? 'is-melody-on' : ''}`}
          title={`Composer Melody Engine (Ch 7): ${snapshot.melody.active ? 'ON' : 'OFF'} • Melody Composer: ${snapshot.melody.composer} • Motion: ${snapshot.melody.motion} • Swell: ${snapshot.melody.arcBars}B`}
        >
          <button
            type="button"
            className={`oled-seg-btn ${snapshot.melody.active ? 'is-on-gold' : ''}`}
            onClick={() => dispatch({ type: 'TOGGLE_MELODY_ACTIVE' })}
            title="Toggle O(1) Composer Melody Engine ON/OFF (Ch 7)"
          >
            MEL
          </button>
          {snapshot.melody.active && (
            <>
              <button
                type="button"
                className="oled-seg-btn is-on-gold-sub"
                onClick={() => dispatch({ type: 'CYCLE_MELODY_COMPOSER' })}
                title={`Independent Melody Composer: ${snapshot.melody.composer} — Click to cycle all 16 composers strictly for Melody (Ch 7) without changing Chords/Arp!`}
              >
                {COMPOSER_PROFILES[snapshot.melody.composer].shortLabel}
              </button>
              <button
                type="button"
                className="oled-seg-btn is-on-gold-sub"
                onClick={() => dispatch({ type: 'CYCLE_MELODY_MOTION' })}
                title="Cycle Melody Motion: ARCH -> CONTRARY -> OBLIQUE -> WEAVE -> GLYPH"
              >
                {snapshot.melody.motion === 'CONTRARY'
                  ? 'CNTR'
                  : snapshot.melody.motion === 'OBLIQUE'
                    ? 'OBLQ'
                    : snapshot.melody.motion}
              </button>
              <button
                type="button"
                className="oled-seg-btn is-on-gold-arc"
                onClick={() => dispatch({ type: 'CYCLE_MELODY_ARC' })}
                title={`Melody Phrasing Swell: ${
                  snapshot.melody.arcBars === 1 ? '1B (Per-Bar Manual pp–ff)' : `${snapshot.melody.arcBars} Bars`
                } — Click to cycle 1B (Per-Bar) -> 4B (Classical) -> 8B (Romantic) -> 16B (Symphonic)`}
              >
                {snapshot.melody.arcBars}B
              </button>
            </>
          )}
        </div>

        {/* Desktop Pop-Out (EXT VIEW) */}
        <button
          type="button"
          className={`oled-pill is-ext ${corridorView.extWindowOpen ? 'is-on' : ''}`}
          onClick={onToggleExtView}
          title="Spawn chromeless 60 FPS 3D Corridor pop-out via BroadcastChannel"
        >
          EXT VIEW
        </button>

        {/* Audio Piano Mode (Salamander Grand -> Studio Felt -> Off, with instant WebAudio Wake/Reset) */}
        <button
          type="button"
          className={`oled-pill ${
            audio.muted
              ? ''
              : pianoStatus.ctxState === 'suspended' || pianoStatus.ctxState === 'interrupted'
                ? 'is-active'
                : 'is-audio-on'
          }`}
          onClick={() => {
            const isStuck =
              pianoStatus.ctxState === 'suspended' ||
              pianoStatus.ctxState === 'interrupted' ||
              pianoStatus.ctxState === 'closed';

            if (!audio.muted && isStuck) {
              // Dedicated 1-tap AudioContext recovery if macOS/browser suspended output
              pianoSynth.forceWake(true);
              dispatch({ type: 'SET_AUDIO_CONFIG', muted: false, primed: true });
              return;
            }

            if (audio.muted) {
              // Cycling PIANO OFF -> SALAMANDER performs a clean fresh AudioContext wake!
              pianoSynth.forceWake(true);
              dispatch({ type: 'SET_AUDIO_CONFIG', muted: false, tone: 'grand', primed: true });
            } else if (audio.tone === 'grand') {
              pianoSynth.prime();
              dispatch({ type: 'SET_AUDIO_CONFIG', muted: false, tone: 'felt', primed: true });
            } else {
              dispatch({ type: 'SET_AUDIO_CONFIG', muted: true });
            }
          }}
          title={
            pianoStatus.loaded > 0
              ? `Salamander Grand (${pianoStatus.loaded}/${pianoStatus.total} zones • Audio: ${pianoStatus.ctxState} ${pianoStatus.sampleRate ? `${pianoStatus.sampleRate}Hz` : ''} • 0-crossing avg -${pianoStatus.avgTrimMs}ms) — Click to cycle GRAND / FELT / OFF (re-enabling resets AudioContext)`
              : `Salamander Grand (${pianoStatus.fetched}/${pianoStatus.total} cached • Audio: ${pianoStatus.ctxState}) — Click any key or pill to wake WebAudio`
          }
        >
          {audio.muted
            ? 'PIANO OFF'
            : pianoStatus.ctxState === 'suspended' || pianoStatus.ctxState === 'interrupted'
              ? 'WAKE AUDIO'
              : !pianoStatus.ready && pianoStatus.loaded > 0
                ? `SAL ${pianoStatus.loaded}/${pianoStatus.total}`
                : audio.tone === 'grand'
                  ? 'SALAMANDER'
                  : 'FELT'}
        </button>

        {/* Inside JUCE DAW host: 16-Bar MIDI Perform Mode toggle (C1..D#2); on Web: WebMIDI quick cycle */}
        {inJuceHost ? (
          <button
            type="button"
            className={`oled-pill ${jucePerformMode ? 'is-midi-on' : ''}`}
            onClick={() => setJucePerformMode(!jucePerformMode)}
            title="16-Bar MIDI Perform Mode (C1–D#2 triggers Bars 1–16 with played velocity, hold-to-sustain, CC64 sustain pedal & live chord-gated Arp; macOS virtual ports: INESSA Chords / INESSA Arp / INESSA Melody)"
          >
            {jucePerformMode ? 'PERF: ON' : 'PERF C1-D#2'}
          </button>
        ) : (
          <button
            type="button"
            className={`oled-pill ${midi.enabled ? 'is-midi-on' : ''}`}
            onClick={cycleMidiOut}
            title="Connect / Cycle WebMIDI Output (Ch 1 Full + Ch 2-5 SATB + Ch 6 Arp)"
          >
            {midi.enabled ? `MIDI: ${midi.outputName.slice(0, 10)}` : 'MIDI'}
          </button>
        )}

        {/* Direct desktop .mid import (changes from +MID to glowing orange-red .MID when loaded) */}
        <label
          className={`oled-pill is-import ${snapshot.interaction.importedTitle ? 'is-on' : ''}`}
          title={
            snapshot.interaction.importedTitle
              ? `Loaded MIDI (${snapshot.chords.bars.length} bars): ${snapshot.interaction.importedTitle} — Click to import another .mid file (or drag & drop anywhere on chassis)`
              : 'Import any full Desktop .MID song (up to 256 bars) into Inessa (or drag & drop .mid anywhere on chassis)'
          }
        >
          <input
            type="file"
            accept=".mid,.midi,audio/midi,audio/x-midi"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportMidiFile(file);
              e.currentTarget.value = '';
            }}
          />
          {snapshot.interaction.importedTitle ? '.MID' : '+MID'}
        </label>

        {/* Direct .mid export */}
        <button
          type="button"
          className="oled-pill is-export"
          onClick={onExportMidi}
          title={`Export ${snapshot.chords.bars.length}-Bar 5-Track Standard MIDI File (.mid)`}
        >
          ↓MID
        </button>

        {/* Versioned DAW session Save/Load (.inessa preset — models JUCE getStateInformation/setStateInformation) */}
        <div className="oled-seg" title="Save or Load complete Inessa DAW session (.inessa preset)">
          <label
            className="oled-seg-btn"
            style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}
            title="Load a saved .inessa project preset (or drag & drop .inessa anywhere on chassis)"
          >
            <input
              type="file"
              accept=".inessa,.json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLoadProjectFile(file);
                e.currentTarget.value = '';
              }}
            />
            +PRJ
          </label>
          <button
            type="button"
            className="oled-seg-btn"
            onClick={onSaveProject}
            title="Save complete 16-bar session (chords, sub-bar edits, custom melodies, glyphs & settings) as .inessa preset"
          >
            ↓PRJ
          </button>
        </div>

        <span className="oled-meta">{transport.bpm} BPM</span>
      </div>
    </header>
  );
};
