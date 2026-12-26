import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cdjInterceptor } from '../audio/cdjIntercept';
import { downloadMidiExport } from '../audio/midiExport';
import { parseMidiFileToPhrase } from '../audio/midiImport';
import { pianoSynth } from '../audio/pianoSynth';
import { unifiedScheduler } from '../audio/scheduler';
import { webMidiBus, type MidiOutputInfo } from '../audio/webMidiBus';
import { BroadcastPublisher } from '../engine/broadcastSync';
import { emitJuceEvent, initJucePluginBridge, isJucePluginHost } from '../engine/juceBridge';
import { deserializeProject, downloadProjectPreset } from '../engine/projectSerializer';
import { formatDurationLabel } from '../engine/satbRhythms';
import { inessaStore } from '../engine/stateMachine';
import type { InessaCommand, InessaSnapshot } from '../types/state';
import { GlyphRail } from './controls/GlyphRail';
import { HarmonicMatrix } from './controls/HarmonicMatrix';
import { InessaCameo } from './controls/InessaCameo';
import { LeftModeStack, RightOverrideStack } from './controls/ModeButtons';
import { RotaryKnob } from './controls/RotaryKnob';
import { TempoRail } from './controls/TempoRail';
import { OledHeader } from './OledHeader';
import { TransportStrip } from './TransportStrip';
import { Corridor3D } from './viewports/Corridor3D';
import { PianoRoll16 } from './viewports/PianoRoll16';

const DR_B_QUOTES: readonly string[] = [
  '✓ 0 parallels — bravo!',
  'Smooth voice leading! 𝄞',
  'Textbook V7 → i pull!',
  'Dr. B approves! ✦',
  'Still jamming? Nice ear!',
  'Mind that leading tone!',
];

export const ChassisShell: React.FC = () => {
  const [snapshot, setSnapshot] = useState<InessaSnapshot>(() => inessaStore.getSnapshot());
  const [midiOutputs, setMidiOutputs] = useState<MidiOutputInfo[]>([]);
  const [pianoStatus, setPianoStatus] = useState(() => pianoSynth.getLoadStatus());
  const [cameoVisible, setCameoVisible] = useState(false);
  const [cameoQuote, setCameoQuote] = useState(DR_B_QUOTES[0]);
  const publisherRef = useRef<BroadcastPublisher | null>(null);
  const popoutWinRef = useRef<Window | null>(null);
  const cameoHideRef = useRef<number | null>(null);
  const cameoCountRef = useRef(0);
  const lastCameoAtRef = useRef(0);
  const sessionStartRef = useRef(Date.now());
  const actionsSinceCameoRef = useRef(0);

  const summonCameo = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastCameoAtRef.current < 90_000) return;
    lastCameoAtRef.current = now;
    actionsSinceCameoRef.current = 0;
    const snap = inessaStore.getSnapshot();
    const activeBar = snap.chords.bars[snap.interaction.writeCursorBar] ?? snap.chords.bars[0];
    const nextQuote =
      !force && activeBar && activeBar.voicingMidi.length > 0 && !activeBar.parallelClean
        ? 'Ooh — watch those parallels!'
        : DR_B_QUOTES[cameoCountRef.current % DR_B_QUOTES.length];
    cameoCountRef.current += 1;
    setCameoQuote(nextQuote);
    setCameoVisible(true);
    if (cameoHideRef.current !== null) window.clearTimeout(cameoHideRef.current);
    cameoHideRef.current = window.setTimeout(() => {
      setCameoVisible(false);
      cameoHideRef.current = null;
    }, 4600);
  }, []);

  const dispatch = useCallback((cmd: InessaCommand) => {
    const prevSnap = inessaStore.getSnapshot();
    const nextSnap = inessaStore.dispatch(cmd);
    if (
      nextSnap !== prevSnap &&
      (cmd.type === 'COMPOSE_FRESH' ||
        cmd.type === 'COMPOSE_AUTO' ||
        cmd.type === 'CLEAR_PHRASE' ||
        cmd.type === 'LOAD_REPERTOIRE' ||
        cmd.type === 'CYCLE_REPERTOIRE' ||
        cmd.type === 'IMPORT_MIDI_PHRASE' ||
        cmd.type === 'LOAD_PROJECT_STATE')
    ) {
      if (nextSnap.transport.playing) {
        unifiedScheduler.jumpToBar(nextSnap.transport.step, 0);
      } else {
        unifiedScheduler.flushMidiOnLiveEdit();
      }
    }
    if (
      cmd.type === 'TRIGGER_PAD' ||
      cmd.type === 'TOGGLE_CELL_MODIFIER' ||
      cmd.type === 'SET_MOD_BASE' ||
      cmd.type === 'ASSIGN_MOD_GLYPH' ||
      cmd.type === 'CYCLE_SATB_PATTERN'
    ) {
      actionsSinceCameoRef.current += 1;
      const elapsedMs = Date.now() - sessionStartRef.current;
      if (
        (elapsedMs > 75_000 && actionsSinceCameoRef.current >= 12) ||
        actionsSinceCameoRef.current >= 28
      ) {
        summonCameo(false);
      }
    }
  }, [summonCameo]);

  // Subscribe UI to immutable snapshots + forward to BroadcastChannel('inessa-state')
  useEffect(() => {
    const inJuce = isJucePluginHost();
    // Begin fetching & zero-crossing-trimming all 25 Salamander Grand Piano samples on web boot
    // (Skipped inside JUCE plugin host where Ableton/DAW owns 100% of audio & MIDI!)
    if (!inJuce) {
      pianoSynth.preloadOnBoot();
    }
    const unsubPiano = pianoSynth.onLoadStatus(setPianoStatus);
    const teardownJuce = inJuce ? initJucePluginBridge() : () => {};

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

    let prevAudio = inessaStore.getSnapshot().audio;
    let prevMidi = inessaStore.getSnapshot().midi;
    let prevBars = inessaStore.getSnapshot().chords.bars;
    let prevPlaying = inessaStore.getSnapshot().transport.playing;
    const unsub = inessaStore.subscribe((snap) => {
      const isPlaybackTickOnly =
        snap.transport.playing && prevPlaying && snap.chords.bars === prevBars;
      prevBars = snap.chords.bars;
      prevPlaying = snap.transport.playing;

      if (isPlaybackTickOnly) {
        React.startTransition(() => setSnapshot(snap));
      } else {
        setSnapshot(snap);
      }
      if (!inJuce && snap.audio !== prevAudio) {
        prevAudio = snap.audio;
        pianoSynth.setConfig(snap.audio.muted, snap.audio.volume, snap.audio.tone);
      }
      if (!inJuce && snap.midi !== prevMidi) {
        prevMidi = snap.midi;
        webMidiBus.configure({
          enabled: snap.midi.enabled,
          outputId: snap.midi.outputId,
          multiChannel: snap.midi.multiChannel,
          offsetMs: snap.midi.offsetMs,
        });
      }
      if (snap.corridorView.extWindowOpen) {
        publisher.publishSnapshot(snap);
      }
    });

    // Prime audio on first pointer or keyboard gesture so the very first chord never drops
    const handleFirstGesture = () => {
      if (inJuce) return;
      pianoSynth.prime();
      if (!inessaStore.getSnapshot().audio.primed && pianoSynth.isPrimed()) {
        inessaStore.dispatch({ type: 'SET_AUDIO_CONFIG', primed: true });
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      handleFirstGesture();
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const isFormTarget =
        targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT';

      if (e.key === 'Escape') {
        inessaStore.dispatch({ type: 'ARM_MOD_DEST', dest: null });
      } else if (e.key === ' ' && targetTag !== 'BUTTON' && !isFormTarget) {
        e.preventDefault();
        if (inJuce) {
          (document.activeElement as HTMLElement | null)?.blur?.();
          emitJuceEvent('hostKey', { code: 'Space' });
        } else if (inessaStore.getSnapshot().transport.playing) {
          unifiedScheduler.stop();
        } else {
          unifiedScheduler.start();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        inessaStore.dispatch({ type: 'UNDO' });
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !isFormTarget) {
        e.preventDefault();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextSnap = inessaStore.dispatch({
          type: 'STEP_CURSOR',
          delta,
          fullBar: e.shiftKey,
        });
        if (!inJuce && nextSnap.transport.playing) {
          unifiedScheduler.jumpToBar(
            nextSnap.interaction.writeCursorBar,
            nextSnap.interaction.writeCursorSubdiv
          );
        }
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
      teardownJuce();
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
      const nextSnap = inessaStore.dispatch({
        type: 'IMPORT_MIDI_PHRASE',
        title: parsed.title,
        bpm: parsed.bpm,
        tonicPc: parsed.tonicPc,
        mode: parsed.mode,
        bars: parsed.bars,
      });
      if (nextSnap.transport.playing) {
        unifiedScheduler.jumpToBar(nextSnap.transport.step, 0);
      } else if (parsed.bars[0].voicingMidi.length > 0) {
        unifiedScheduler.triggerImmediateChord(parsed.bars[0].voicingMidi, 0.85);
      }
    } catch (err) {
      console.warn('MIDI import failed:', err);
    }
  }, []);

  const handleLoadProjectFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const res = deserializeProject(text);
      if (!res.ok) {
        console.warn('Inessa project load rejected:', res.error);
        return;
      }
      const nextSnap = inessaStore.dispatch({ type: 'LOAD_PROJECT_STATE', project: res.project });
      if (nextSnap.transport.playing) {
        unifiedScheduler.jumpToBar(nextSnap.transport.step, 0);
      } else {
        unifiedScheduler.flushMidiOnLiveEdit();
        const b0 = nextSnap.chords.bars[nextSnap.transport.step] ?? nextSnap.chords.bars[0];
        if (b0 && b0.voicingMidi.length > 0) {
          unifiedScheduler.triggerImmediateChord(
            b0.voicingMidi,
            b0.duration ?? nextSnap.modMatrix.duration.effective
          );
        }
      }
    } catch (err) {
      console.warn('Inessa project load failed:', err);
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
        if (!file) return;
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.inessa') || lower.endsWith('.json')) {
          void handleLoadProjectFile(file);
        } else {
          void handleImportMidiFile(file);
        }
      }}
    >
      <div className="chassis-body">
        {/* TOP HALF: Left Voice-Leading Modes | Central OLED + Locked Transport | Right Engine Overrides */}
        <section className="chassis-top-row">
          <div className="chassis-wing-left">
            {(() => {
              const buf = interaction.captureBuffer;
              const hasCapture = buf.length > 0;
              const liveTakes = buf.filter((t) => t.fromLiveJam);
              const totalBars = snapshot.chords.bars.length;
              const { loopEnabled, loopStart, loopEnd } = snapshot.transport;
              const isBracketed = loopEnabled && (loopStart > 0 || loopEnd < totalBars);

              let captureLabel = 'CAP';
              let captureTooltip =
                'Retrospective Capture: Audition pads with ● ARM OFF, then click ✦ CAP to commit your favorite chord or bracketed live jam (Undoable)';
              if (hasCapture) {
                if (liveTakes.length > 0 && isBracketed) {
                  const inBracket = liveTakes.filter(
                    (t) => t.barIdx >= loopStart && t.barIdx < loopEnd
                  );
                  captureLabel = `${loopStart + 1}-${loopEnd}`;
                  captureTooltip =
                    inBracket.length > 0
                      ? `Bracketed Capture: Punch-in ${inBracket.length} jammed chord(s) strictly inside golden bracket Bars ${loopStart + 1}–${loopEnd} (leaves outside bars untouched • Undoable)`
                      : `Capture last auditioned chord (${buf[buf.length - 1].roman}) onto Bar ${interaction.writeCursorBar + 1}`;
                } else if (liveTakes.length > 0) {
                  captureLabel = 'TAKE';
                  captureTooltip = `Capture Take: Commit ${liveTakes.length} live-jammed chord(s) across played bars (or drag top golden loop bracket first to punch-in a specific slice • Undoable)`;
                } else {
                  const last = buf[buf.length - 1];
                  captureLabel = last.roman.length <= 4 ? last.roman : 'CAP';
                  const beatNum = (interaction.writeCursorSubdiv >> 2) + 1;
                  const subNum = (interaction.writeCursorSubdiv & 3) * 25;
                  captureTooltip = `Capture Last Auditioned Chord (${last.roman}) straight onto Bar ${interaction.writeCursorBar + 1}.${beatNum}.${String(subNum).padStart(2, '0')} (Undoable)`;
                }
              }

              return (
                <LeftModeStack
                  motion={snapshot.voiceLeading.motion}
                  motionDir={snapshot.voiceLeading.motionDir}
                  dynamic={snapshot.voiceLeading.dynamic}
                  stepArmed={interaction.stepArmed}
                  stepGrid={interaction.stepGrid}
                  hasCapture={hasCapture}
                  captureLabel={captureLabel}
                  captureTooltip={captureTooltip}
                  onStepCursor={(delta) => {
                    const nextSnap = inessaStore.dispatch({ type: 'STEP_CURSOR', delta });
                    if (nextSnap.transport.playing) {
                      unifiedScheduler.jumpToBar(
                        nextSnap.interaction.writeCursorBar,
                        nextSnap.interaction.writeCursorSubdiv
                      );
                    }
                  }}
                  dispatch={dispatch}
                />
              );
            })()}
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
                onSaveProject={() => downloadProjectPreset(inessaStore.getSnapshot())}
                onLoadProjectFile={(f) => void handleLoadProjectFile(f)}
                onToggleExtView={handleToggleExtView}
                onLogoSecretTrigger={() => summonCameo(true)}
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
                <InessaCameo visible={cameoVisible} quote={cameoQuote} />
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
            <RightOverrideStack
              voiceLeading={snapshot.voiceLeading}
              audio={snapshot.audio}
              dispatch={dispatch}
            />
          </div>
        </section>

        {/* MIDDLE DECK: Left 4 Rotary Knobs | Center 8x3 Harmonic Matrix | Right Tempo/Pitch Stack */}
        <section className="chassis-mid-row">
          <div className="chassis-knob-stack">
            <div className="hw-knob-oled-bezel">
              <RotaryKnob
                label="DURATION"
                visualKind="duration"
                value={modMatrix.duration.base}
                effectiveValue={modMatrix.duration.effective}
                glyphId={modMatrix.duration.glyphId}
                valueLabel={formatDurationLabel(modMatrix.duration.effective)}
                description="DURATION — Fractional chord length from 1/16th note staccato up to 1/1 full-bar sustain (fraction & %)"
                modulatableDest="duration"
                armedDestination={interaction.armedDestination}
                onChangeValue={(v) => dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: v })}
                onArmDest={(dest) => dispatch({ type: 'ARM_MOD_DEST', dest })}
              />
              <RotaryKnob
                label="SPREAD"
                visualKind="spread"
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
                visualKind="cadence"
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
                visualKind="dissonance"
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
              phaseOffsetMs={snapshot.transport.phaseOffsetMs}
              nudgeBend={snapshot.transport.nudgeBend}
              cdjIntercept={snapshot.transport.cdjIntercept}
              onToggleCdjIntercept={() => {
                const cur = inessaStore.getSnapshot().transport.cdjIntercept;
                if (!cur.enabled) {
                  dispatch({ type: 'SET_CDJ_INTERCEPT', enabled: true });
                  void cdjInterceptor.attachWebMidiInputs();
                } else if (!cur.connected) {
                  // Scan/attach WebMIDI inputs first; if already scanning, toggle off
                  void cdjInterceptor.attachWebMidiInputs().then((res) => {
                    if (!res.connected) {
                      dispatch({ type: 'SET_CDJ_INTERCEPT', enabled: false });
                    }
                  });
                } else {
                  cdjInterceptor.detachInputs();
                  dispatch({ type: 'SET_CDJ_INTERCEPT', enabled: false, connected: false });
                }
              }}
              dispatch={dispatch}
            />
          </div>
        </section>

        {/* BOTTOM RAIL: Dual 32-Button Sculpted SSL Modulation & Live Performance Deck */}
        <section className="chassis-bottom-row">
          <GlyphRail
            snapshot={snapshot}
            dispatch={dispatch}
            onJamBar={(barIdx) => {
              const snap = inessaStore.getSnapshot();
              const bar = snap.chords.bars[barIdx];
              if (!bar) return;
              dispatch({ type: 'JAM_TRIGGER_BAR', barIdx });
              if (snap.transport.playing) {
                unifiedScheduler.jumpToBar(barIdx);
              } else if (bar.voicingMidi.length > 0) {
                unifiedScheduler.triggerImmediateChord(
                  bar.voicingMidi,
                  bar.duration ?? snap.modMatrix.duration.effective
                );
              }
            }}
          />
        </section>
      </div>
    </main>
  );
};
