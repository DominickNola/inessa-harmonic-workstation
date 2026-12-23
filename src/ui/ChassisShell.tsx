import React, { useCallback, useEffect, useRef, useState } from 'react';
import { downloadMidiExport } from '../audio/midiExport';
import { parseMidiFileToPhrase } from '../audio/midiImport';
import { pianoSynth } from '../audio/pianoSynth';
import { unifiedScheduler } from '../audio/scheduler';
import { webMidiBus, type MidiOutputInfo } from '../audio/webMidiBus';
import { BroadcastPublisher } from '../engine/broadcastSync';
import { inessaStore } from '../engine/stateMachine';
import type { InessaCommand, InessaSnapshot } from '../types/state';
import { GlyphRail } from './controls/GlyphRail';
import { HarmonicMatrix } from './controls/HarmonicMatrix';
import { LeftModeStack, RightOverrideStack } from './controls/ModeButtons';
import { RotaryKnob } from './controls/RotaryKnob';
import { TempoRail } from './controls/TempoRail';
import { OledHeader } from './OledHeader';
import { TransportStrip } from './TransportStrip';
import { Corridor3D } from './viewports/Corridor3D';
import { PianoRoll16 } from './viewports/PianoRoll16';

export const ChassisShell: React.FC = () => {
  const [snapshot, setSnapshot] = useState<InessaSnapshot>(() => inessaStore.getSnapshot());
  const [midiOutputs, setMidiOutputs] = useState<MidiOutputInfo[]>([]);
  const [pianoStatus, setPianoStatus] = useState(() => pianoSynth.getLoadStatus());
  const publisherRef = useRef<BroadcastPublisher | null>(null);
  const popoutWinRef = useRef<Window | null>(null);

  const dispatch = useCallback((cmd: InessaCommand) => {
    inessaStore.dispatch(cmd);
  }, []);

  // Subscribe UI to immutable snapshots + forward to BroadcastChannel('inessa-state')
  useEffect(() => {
    // Begin fetching & zero-crossing-trimming all 25 Salamander Grand Piano samples immediately on boot
    pianoSynth.preloadOnBoot();
    const unsubPiano = pianoSynth.onLoadStatus(setPianoStatus);

    const publisher = new BroadcastPublisher((msg) => {
      if (msg.kind === 'REQUEST_STATE') {
        publisher.publishSnapshot(inessaStore.getSnapshot(), true);
      } else if (msg.kind === 'POPOUT_CLOSED') {
        inessaStore.dispatch({ type: 'SET_EXT_WINDOW_OPEN', open: false });
      } else if (msg.kind === 'POPOUT_CAMERA') {
        inessaStore.dispatch({ type: 'SET_CAMERA_PRESET', preset: msg.preset });
      } else if (msg.kind === 'POPOUT_ORBIT') {
        inessaStore.dispatch({ type: 'SET_ORBIT', yaw: msg.yaw, pitch: msg.pitch });
      }
    });
    publisherRef.current = publisher;

    const unsub = inessaStore.subscribe((snap) => {
      setSnapshot(snap);
      pianoSynth.setConfig(snap.audio.muted, snap.audio.volume, snap.audio.tone);
      webMidiBus.configure({
        enabled: snap.midi.enabled,
        outputId: snap.midi.outputId,
        multiChannel: snap.midi.multiChannel,
        offsetMs: snap.midi.offsetMs,
      });
      publisher.publishSnapshot(snap);
    });

    // Prime audio on first pointer or keyboard gesture so the very first chord never drops
    const handleFirstGesture = () => {
      pianoSynth.prime();
      if (!inessaStore.getSnapshot().audio.primed && pianoSynth.isPrimed()) {
        inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      handleFirstGesture();
      if (e.key === 'Escape') {
        inessaStore.dispatch({ type: 'ARM_MOD_DEST', dest: null });
      } else if (e.key === ' ' && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        e.preventDefault();
        if (inessaStore.getSnapshot().transport.playing) {
          unifiedScheduler.stop();
        } else {
          unifiedScheduler.start();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        inessaStore.dispatch({ type: 'UNDO' });
      }
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('mousedown', handleFirstGesture, { passive: true });
    window.addEventListener('click', handleFirstGesture, { passive: true });
    window.addEventListener('touchend', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      unsub();
      unsubPiano();
      publisher.destroy();
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('mousedown', handleFirstGesture);
      window.removeEventListener('click', handleFirstGesture);
      window.removeEventListener('touchend', handleFirstGesture);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleRefreshMidi = useCallback(async () => {
    const outs = await webMidiBus.requestAccess();
    setMidiOutputs(outs);
    if (outs.length > 0) {
      inessaStore.dispatch({
        type: 'SET_MIDI_CONFIG',
        enabled: true,
        outputId: outs[0].id,
        outputName: outs[0].name,
      });
    }
  }, []);

  const handleTriggerSound = useCallback(() => {
    const latest = inessaStore.getSnapshot();
    unifiedScheduler.triggerImmediateChord(
      latest.chords.voicingMidi,
      latest.modMatrix.duration.effective
    );
  }, []);

  const handleToggleExtView = useCallback(() => {
    const existing = popoutWinRef.current;
    if (existing && !existing.closed) {
      existing.close();
      popoutWinRef.current = null;
      inessaStore.dispatch({ type: 'SET_EXT_WINDOW_OPEN', open: false });
      return;
    }
    const embeddedPopout = (window as unknown as { __INESSA_POPOUT_HTML__?: string }).__INESSA_POPOUT_HTML__;
    const popoutUrl = embeddedPopout
      ? URL.createObjectURL(new Blob([embeddedPopout], { type: 'text/html' }))
      : 'corridor-popout.html';
    const popup = window.open(
      popoutUrl,
      'InessaCorridor',
      'popup=yes,width=1280,height=720,menubar=no,toolbar=no,location=no,status=no'
    );
    if (popup) {
      popoutWinRef.current = popup;
      inessaStore.dispatch({ type: 'SET_EXT_WINDOW_OPEN', open: true });
      setTimeout(() => {
        publisherRef.current?.publishSnapshot(inessaStore.getSnapshot(), true);
      }, 250);
    }
  }, []);

  const [isDragOver, setIsDragOver] = useState(false);

  const handleImportMidiFile = useCallback(async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseMidiFileToPhrase(buf, file.name);
      inessaStore.dispatch({
        type: 'IMPORT_MIDI_PHRASE',
        title: parsed.title,
        bpm: parsed.bpm,
        tonicPc: parsed.tonicPc,
        mode: parsed.mode,
        bars: parsed.bars,
      });
      // Audition Bar 1 immediately through zero-crossing Salamander Grand
      unifiedScheduler.triggerImmediateChord(parsed.bars[0].voicingMidi, 0.85);
    } catch (err) {
      console.warn('MIDI import failed:', err);
    }
  }, []);

  const { modMatrix, interaction, corridorView } = snapshot;

  return (
    <main
      className={`chassis-stage ${isDragOver ? 'is-midi-dragover' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleImportMidiFile(file);
      }}
    >
      <div className="chassis-body">
        {/* TOP HALF: Left Voice-Leading Modes | Central OLED + Locked Transport | Right Engine Overrides */}
        <section className="chassis-top-row">
          <div className="chassis-wing-left">
            <LeftModeStack motion={snapshot.voiceLeading.motion} dispatch={dispatch} />
          </div>

          <div className="chassis-center-oled">
            <div className="oled-bezel">
              <OledHeader
                snapshot={snapshot}
                midiOutputs={midiOutputs}
                pianoStatus={pianoStatus}
                onRefreshMidi={handleRefreshMidi}
                onImportMidiFile={(f) => void handleImportMidiFile(f)}
                onExportMidi={() => downloadMidiExport(inessaStore.getSnapshot())}
                onToggleExtView={handleToggleExtView}
                dispatch={dispatch}
              />
              <div className="oled-viewport">
                {corridorView.viewportMode === 'corridor' ? (
                  <Corridor3D
                    snapshot={snapshot}
                    onOrbitChange={(yaw, pitch) => dispatch({ type: 'SET_ORBIT', yaw, pitch })}
                    onPresetChange={(preset) => dispatch({ type: 'SET_CAMERA_PRESET', preset })}
                  />
                ) : (
                  <PianoRoll16 snapshot={snapshot} dispatch={dispatch} />
                )}
              </div>
            </div>

            {/* Permanently Locked Hardware Transport Strip (Zero layout shifts on mode toggle) */}
            <TransportStrip
              snapshot={snapshot}
              canUndo={inessaStore.canUndo()}
              onPlay={() => unifiedScheduler.start()}
              onStop={() => unifiedScheduler.stop()}
              dispatch={dispatch}
            />
          </div>

          <div className="chassis-wing-right">
            <RightOverrideStack voiceLeading={snapshot.voiceLeading} dispatch={dispatch} />
          </div>
        </section>

        {/* MIDDLE DECK: Left 4 Rotary Knobs | Center 8x3 Harmonic Matrix | Right Tempo/Pitch Stack */}
        <section className="chassis-mid-row">
          <div className="chassis-knob-stack">
            <RotaryKnob
              label="DURATION"
              value={modMatrix.duration.base}
              effectiveValue={modMatrix.duration.effective}
              glyphId={modMatrix.duration.glyphId}
              valueLabel={
                modMatrix.duration.effective < 0.3
                  ? `STAC ${Math.round(modMatrix.duration.effective * 100)}%`
                  : modMatrix.duration.effective > 0.85
                    ? `HOLD ${Math.round(modMatrix.duration.effective * 100)}%`
                    : `LEN ${Math.round(modMatrix.duration.effective * 100)}%`
              }
              description="DURATION — Chord sustain length (Staccato short -> Full-bar Legato hold)"
              modulatableDest="duration"
              armedDestination={interaction.armedDestination}
              onChangeValue={(v) => dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: v })}
              onArmDest={(dest) => dispatch({ type: 'ARM_MOD_DEST', dest })}
            />
            <RotaryKnob
              label="SPREAD"
              value={modMatrix.spread.base}
              effectiveValue={modMatrix.spread.effective}
              glyphId={modMatrix.spread.glyphId}
              valueLabel={
                modMatrix.spread.effective < 0.33
                  ? `CLOSE ${Math.round(14 + modMatrix.spread.effective * 14)}st`
                  : modMatrix.spread.effective > 0.67
                    ? `WIDE ${Math.round(14 + modMatrix.spread.effective * 14)}st`
                    : `OPEN ${Math.round(14 + modMatrix.spread.effective * 14)}st`
              }
              description="SPREAD — Voicing width from Bass to Soprano (Close 14st -> Wide Concert Grand 28st)"
              modulatableDest="spread"
              armedDestination={interaction.armedDestination}
              onChangeValue={(v) => dispatch({ type: 'SET_MOD_BASE', dest: 'spread', value: v })}
              onArmDest={(dest) => dispatch({ type: 'ARM_MOD_DEST', dest })}
            />
            <RotaryKnob
              label="CADENCE"
              value={modMatrix.cadence.base}
              effectiveValue={modMatrix.cadence.effective}
              glyphId={modMatrix.cadence.glyphId}
              valueLabel={
                modMatrix.cadence.effective < 0.3
                  ? 'FLOAT'
                  : modMatrix.cadence.effective > 0.72
                    ? `RESOLVE ${Math.round(modMatrix.cadence.effective * 100)}%`
                    : `PULL ${Math.round(modMatrix.cadence.effective * 100)}%`
              }
              description="CADENCE — Phrase-ending pull on Bars 4, 8, 12, 16 (Float -> Strong V7->i Resolution)"
              modulatableDest="cadence"
              armedDestination={interaction.armedDestination}
              onChangeValue={(v) => dispatch({ type: 'SET_MOD_BASE', dest: 'cadence', value: v })}
              onArmDest={(dest) => dispatch({ type: 'ARM_MOD_DEST', dest })}
            />
            <RotaryKnob
              label="DISSONANCE"
              value={modMatrix.dissonance.base}
              effectiveValue={modMatrix.dissonance.effective}
              glyphId={modMatrix.dissonance.glyphId}
              valueLabel={
                modMatrix.dissonance.effective < 0.32
                  ? 'TRIAD'
                  : modMatrix.dissonance.effective < 0.65
                    ? '7th/9th'
                    : modMatrix.dissonance.effective < 0.85
                      ? 'TENSE 11'
                      : 'ALT/TRIT'
              }
              description="DISSONANCE — Harmonic color & 3D Corridor width (Pure Triads -> 7th/9th -> 11th/Alt/Tritone)"
              modulatableDest="dissonance"
              armedDestination={interaction.armedDestination}
              onChangeValue={(v) => dispatch({ type: 'SET_MOD_BASE', dest: 'dissonance', value: v })}
              onArmDest={(dest) => dispatch({ type: 'ARM_MOD_DEST', dest })}
            />
          </div>

          <div className="chassis-matrix-bay">
            <HarmonicMatrix
              snapshot={snapshot}
              dispatch={dispatch}
              onTriggerSound={handleTriggerSound}
            />
          </div>

          <div className="chassis-tempo-bay">
            <TempoRail
              bpm={snapshot.transport.bpm}
              ppmFine={snapshot.transport.ppmFine}
              dispatch={dispatch}
            />
          </div>
        </section>

        {/* BOTTOM RAIL: Unified 16-Glyph Modulation Matrix */}
        <section className="chassis-bottom-row">
          <GlyphRail snapshot={snapshot} dispatch={dispatch} />
        </section>
      </div>
    </main>
  );
};
