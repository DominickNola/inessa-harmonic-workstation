import React, { useEffect, useRef, useState } from 'react';
import { COMPOSER_ORDER, COMPOSER_PROFILES } from '../../engine/arpEngine';
import { GLYPH_META } from '../../engine/contourTable';
import { getActiveBracketHarmonicRhythm } from '../../engine/harmonicRhythm';
import { getHarmonicColorFamily } from '../../engine/harmonyLut';
import { setJucePerformMode, subscribeJucePerformMode } from '../../engine/juceBridge';
import { isJucePluginHost } from '../../engine/juceEnv';
import { REPERTOIRE_ORDER, REPERTOIRE_PRESETS } from '../../engine/repertoirePresets';
import { ORCHESTRATION_COMBOS } from '../../engine/satbRhythms';
import type {
  HarmonicRhythmId,
  InessaCommand,
  InessaSnapshot,
  PerfLayerId,
  PerfRailMode,
} from '../../types/state';

interface GlyphRailProps {
  snapshot: InessaSnapshot;
  dispatch: (cmd: InessaCommand) => void;
  onJamBar: (barIdx: number) => void;
}

const QUICK_HR_BANK: readonly { readonly id: HarmonicRhythmId; readonly label: string }[] = Object.freeze([
  { id: 'HOUSE', label: 'HOUSE' },
  { id: 'TECHNO', label: 'TECHNO' },
  { id: 'CADENCE', label: 'CADNC' },
  { id: 'PUSH &4', label: 'PUSH4' },
  { id: '3+1', label: '3+1' },
  { id: 'HALF-TM', label: 'HALF' },
]);

const QUICK_KEY_BANK: readonly {
  readonly tonicPc: number;
  readonly mode: 'minor' | 'major';
  readonly label: string;
  readonly fullName: string;
}[] = Object.freeze([
  { tonicPc: 0, mode: 'minor', label: 'Cm', fullName: 'C Minor' },
  { tonicPc: 7, mode: 'minor', label: 'Gm', fullName: 'G Minor' },
  { tonicPc: 2, mode: 'minor', label: 'Dm', fullName: 'D Minor' },
  { tonicPc: 9, mode: 'minor', label: 'Am', fullName: 'A Minor' },
  { tonicPc: 4, mode: 'minor', label: 'Em', fullName: 'E Minor' },
  { tonicPc: 5, mode: 'minor', label: 'Fm', fullName: 'F Minor' },
  { tonicPc: 0, mode: 'major', label: 'C', fullName: 'C Major' },
  { tonicPc: 7, mode: 'major', label: 'G', fullName: 'G Major' },
  { tonicPc: 5, mode: 'major', label: 'F', fullName: 'F Major' },
  { tonicPc: 3, mode: 'major', label: 'Eb', fullName: 'Eb Major' },
]);

const BANK_TABS: readonly { readonly mode: PerfRailMode; readonly label: string; readonly title: string }[] =
  Object.freeze([
    { mode: 'BARS', label: 'BARS', title: 'BARS Bank — Live 16-bar chord hot-cues & Perform triggers' },
    { mode: 'COMBO', label: 'COMBO', title: 'COMBO Bank — Keys 1–10 Orchestration Combos · Keys 11–16 Instant HR Grooves' },
    { mode: 'PIECE', label: 'PIECE', title: 'PIECE Bank — Keys 1–6 Repertoire Masterpieces · Keys 7–16 Instant Key Signatures' },
    { mode: 'COMPOSERS', label: 'COMP', title: 'COMP Bank — 16 Composer DNA profiles for Arp / Melody' },
  ]);

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const toRad = (d: number) => ((d - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(toRad(startDeg));
  const y1 = cy + r * Math.sin(toRad(startDeg));
  const x2 = cx + r * Math.cos(toRad(endDeg));
  const y2 = cy + r * Math.sin(toRad(endDeg));
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

const GlyphRailInner: React.FC<GlyphRailProps> = ({ snapshot, dispatch, onJamBar }) => {
  const { interaction, chords, arp, melody, modMatrix, transport, key } = snapshot;
  const armed = interaction.armedDestination;
  const railMode = interaction.railMode;
  const perfMode = interaction.perfRailMode;
  const triggerMode = interaction.perfTriggerMode;
  const soloArmed = interaction.perfSoloArmed;
  const soloLayer = interaction.perfSoloLayer;
  const energy = interaction.perfEnergy;
  const grooveFillActive = interaction.perfGrooveFillActive;

  // Sync PERF mode cleanly with JUCE Ableton host (or local web live-jam perform latch)
  const inJuce = isJucePluginHost();
  const [jucePerformOn, setJucePerformOn] = useState(false);
  const [webPerformOn, setWebPerformOn] = useState(false);
  const performActive = inJuce ? jucePerformOn : webPerformOn;

  useEffect(() => {
    if (!inJuce) return;
    return subscribeJucePerformMode((enabled) => setJucePerformOn(enabled));
  }, [inJuce]);

  // Momentary pad press restore refs (safe across fast taps & pointer cancels)
  const momentaryRestoreRef = useRef<{ layer: PerfLayerId; prevActive: boolean } | null>(null);
  const energyDragRef = useRef<{ startY: number; startVal: number } | null>(null);

  // Active 16-bar page for multi-bar songs so BARS 1-16 always match the visible roll page
  const totalBars = chords.bars.length;
  const focusBarIdx = transport.playing ? transport.step : interaction.writeCursorBar;
  const pageStart = Math.floor(Math.max(0, Math.min(totalBars - 1, focusBarIdx)) / 16) * 16;

  // Active Harmonic Rhythm in current loop bracket
  const activeHr = getActiveBracketHarmonicRhythm(snapshot);

  // Determine which glyph is currently active in focus
  const focusedGlyphId = (() => {
    if (armed === 'chords') return chords.glyphId;
    if (armed === 'arp') return arp.glyphId;
    if (armed) return modMatrix[armed].glyphId;
    return railMode === 'ARP' ? arp.glyphId : chords.glyphId;
  })();

  // Map every bound glyphId -> short badge tags (e.g. "DIS", "ARP")
  const bindings = new Map<number, string[]>();
  const addBind = (gid: number | null, tag: string) => {
    if (gid === null) return;
    const arr = bindings.get(gid) ?? [];
    arr.push(tag);
    bindings.set(gid, arr);
  };
  addBind(chords.glyphId, 'CHD');
  if (arp.active) addBind(arp.glyphId, 'ARP');
  addBind(modMatrix.dissonance.glyphId, 'DIS');
  addBind(modMatrix.spread.glyphId, 'SPR');
  addBind(modMatrix.cadence.glyphId, 'CAD');
  addBind(modMatrix.duration.glyphId, 'DUR');

  const handleGlyphTap = (glyphId: number) => {
    if (armed) {
      const currentForArmed =
        armed === 'chords'
          ? chords.glyphId
          : armed === 'arp'
            ? arp.glyphId
            : modMatrix[armed].glyphId;

      const nextGlyph =
        armed !== 'chords' && armed !== 'arp' && currentForArmed === glyphId ? null : glyphId;

      dispatch({ type: 'ASSIGN_MOD_GLYPH', dest: armed, glyphId: nextGlyph });
      return;
    }

    dispatch({
      type: 'ASSIGN_MOD_GLYPH',
      dest: railMode === 'ARP' ? 'arp' : 'chords',
      glyphId,
    });
  };

  // --- 4 BIG PERFORMANCE PAD INTERACTION (LATCH / TAP MOM / SOLO) ---
  const handleLayerPadDown = (layer: PerfLayerId, e: React.PointerEvent<HTMLButtonElement>) => {
    // 1. SOLO mode: tapping any pad solos (or un-solos) that layer immediately!
    if (soloArmed || soloLayer !== null) {
      dispatch({ type: 'TOGGLE_PERF_SOLO', layer });
      if (layer === 'groove' && !grooveFillActive) {
        dispatch({ type: 'SET_GROOVE_FILL', active: true });
      }
      return;
    }

    // 2. MOMENTARY (`TAP MOM`) mode: hold to momentarily drop/punch-in or fire live fill!
    if (triggerMode === 'MOMENTARY') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
      if (layer === 'chords') {
        momentaryRestoreRef.current = { layer, prevActive: chords.active };
        dispatch({ type: 'SET_RAIL_MODE', mode: 'CHORDS' });
        dispatch({ type: 'SET_CHORDS_ACTIVE', active: !chords.active });
      } else if (layer === 'arp') {
        momentaryRestoreRef.current = { layer, prevActive: arp.active };
        dispatch({ type: 'SET_RAIL_MODE', mode: 'ARP' });
        dispatch({ type: 'SET_ARP_ACTIVE', active: !arp.active });
      } else if (layer === 'melody') {
        momentaryRestoreRef.current = { layer, prevActive: melody.active };
        dispatch({ type: 'SET_MELODY_ACTIVE', active: !melody.active });
      } else {
        momentaryRestoreRef.current = { layer: 'groove', prevActive: grooveFillActive };
        dispatch({ type: 'SET_GROOVE_FILL', active: !grooveFillActive });
      }
      return;
    }

    // 3. LATCH mode: crisp tactile toggle + glyph focus
    if (layer === 'chords') {
      dispatch({ type: 'SET_RAIL_MODE', mode: 'CHORDS' });
      dispatch({ type: 'TOGGLE_CHORDS_ACTIVE' });
    } else if (layer === 'arp') {
      dispatch({ type: 'SET_RAIL_MODE', mode: 'ARP' });
      dispatch({ type: 'TOGGLE_ARP_ACTIVE' });
    } else if (layer === 'melody') {
      dispatch({ type: 'TOGGLE_MELODY_ACTIVE' });
    } else {
      dispatch({ type: 'SET_GROOVE_FILL', active: !grooveFillActive });
    }
  };

  const handleLayerPadUp = (layer: PerfLayerId) => {
    const restore = momentaryRestoreRef.current;
    if (!restore || restore.layer !== layer) return;
    momentaryRestoreRef.current = null;
    if (layer === 'chords') {
      dispatch({ type: 'SET_CHORDS_ACTIVE', active: restore.prevActive });
    } else if (layer === 'arp') {
      dispatch({ type: 'SET_ARP_ACTIVE', active: restore.prevActive });
    } else if (layer === 'melody') {
      dispatch({ type: 'SET_MELODY_ACTIVE', active: restore.prevActive });
    } else {
      dispatch({ type: 'SET_GROOVE_FILL', active: restore.prevActive });
    }
  };

  // --- ENERGY ENCODER DRAG / WHEEL / DOUBLE-CLICK ---
  const handleEnergyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    energyDragRef.current = { startY: e.clientY, startVal: energy };
  };

  const handleEnergyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!energyDragRef.current) return;
    const dy = energyDragRef.current.startY - e.clientY;
    const next = Math.max(0, Math.min(1, energyDragRef.current.startVal + dy / 110));
    dispatch({ type: 'SET_PERF_ENERGY', value: next });
  };

  const handleEnergyPointerUp = () => {
    energyDragRef.current = null;
  };

  const handleEnergyWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.04 : -0.04;
    dispatch({ type: 'SET_PERF_ENERGY', value: Math.max(0, Math.min(1, energy + step)) });
  };

  const handleTogglePerform = () => {
    if (inJuce) {
      const next = !jucePerformOn;
      setJucePerformOn(next);
      setJucePerformMode(next);
      if (next) dispatch({ type: 'SET_PERF_RAIL_MODE', mode: 'BARS' });
    } else {
      const next = !webPerformOn;
      setWebPerformOn(next);
      if (next) {
        dispatch({ type: 'SET_PERF_RAIL_MODE', mode: 'BARS' });
        if (interaction.stepArmed) dispatch({ type: 'TOGGLE_STEP_ARM', armed: false });
      }
    }
  };

  const hasActivePatterns =
    arp.active ||
    melody.active ||
    !chords.active ||
    chords.doubleBass !== 'OFF' ||
    chords.glyphId !== 1 ||
    snapshot.satbPatterns.bass !== 'PEDAL' ||
    snapshot.satbPatterns.tenor !== 'SUSTAIN' ||
    snapshot.satbPatterns.alto !== 'SUSTAIN' ||
    snapshot.satbPatterns.soprano !== 'HOLD' ||
    modMatrix.dissonance.glyphId !== null ||
    modMatrix.spread.glyphId !== null ||
    modMatrix.cadence.glyphId !== null ||
    modMatrix.duration.glyphId !== null ||
    grooveFillActive ||
    soloLayer !== null ||
    soloArmed ||
    Math.abs(energy - 0.5) > 0.02 ||
    triggerMode === 'MOMENTARY';

  // Energy arc angles (-135 deg to +135 deg)
  const energyAngle = -135 + energy * 270;
  const energyPct = Math.round(energy * 100);
  const arpShort = COMPOSER_PROFILES[arp.composer].shortLabel;
  const melShort = COMPOSER_PROFILES[melody.composer].shortLabel;

  const deckStatusText = soloLayer
    ? `SOLO: ${soloLayer.toUpperCase()}`
    : soloArmed
      ? 'SOLO ARMED — TAP PAD'
      : grooveFillActive
        ? 'FILL LIVE'
        : triggerMode === 'MOMENTARY'
          ? 'TAP MOMENTARY'
          : performActive
            ? 'PERF LIVE'
            : `GLYPH → ${railMode}`;

  const bankBannerHint = (() => {
    if (perfMode === 'BARS') {
      return performActive
        ? 'PERF LIVE · TAP 1–16 TO PERFORM CHORDS LIVE'
        : 'BARS 1–16 · TAP ANY PAD TO JAM CHORDS LIVE';
    }
    if (perfMode === 'COMBO') {
      return 'COMBO BANK · 1–10 ORCHESTRATION COMBOS · 11–16 INSTANT HR GROOVES';
    }
    if (perfMode === 'PIECE') {
      return 'PIECE BANK · 1–6 REPERTOIRE MASTERPIECES · 7–16 INSTANT KEY JUMP';
    }
    return melody.active && railMode === 'CHORDS'
      ? 'COMP BANK · 16 COMPOSERS → MELODY (Ch 7) · TAP ARP PAD TO STEER ARP'
      : 'COMP BANK · 16 COMPOSERS → ARP ENGINE (Ch 6)';
  })();

  return (
    <div className="hw-glyph-section is-perf-deck-v2">
      <div className="hw-bottom-split">
        {/* ================================================================
            BOTTOM-LEFT: LIVE PERFORMANCE DECK (4 Big Pads + ENERGY + 5 Keys)
            ================================================================ */}
        <div className="perf-deck-bezel">
          <div className="perf-deck-header">
            <span className="perf-deck-title">LIVE PERFORMANCE DECK</span>
            <span
              className={`perf-deck-status ${
                soloLayer || soloArmed
                  ? 'is-solo'
                  : grooveFillActive
                    ? 'is-fill'
                    : triggerMode === 'MOMENTARY'
                      ? 'is-mom'
                      : ''
              }`}
            >
              {deckStatusText}
            </span>
          </div>

          <div className="perf-deck-main-row">
            {/* 4 Illuminated MPC-Style Performance Pads */}
            <div className="perf-pads-grid">
              <button
                type="button"
                className={[
                  'perf-pad',
                  'is-chords',
                  chords.active ? 'is-on' : 'is-off',
                  railMode === 'CHORDS' ? 'is-focused' : '',
                  soloLayer === 'chords' ? 'is-soloed' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onPointerDown={(e) => handleLayerPadDown('chords', e)}
                onPointerUp={() => handleLayerPadUp('chords')}
                onPointerCancel={() => handleLayerPadUp('chords')}
                title="CHORDS Layer — Tap to toggle Chords (or hold in TAP MOM to drop/punch) • Focuses Glyph Row on Chords"
              >
                <span className="perf-pad-name">CHORDS</span>
                <span className="perf-pad-sub">{activeHr}</span>
              </button>

              <button
                type="button"
                className={[
                  'perf-pad',
                  'is-arp',
                  arp.active ? 'is-on' : 'is-off',
                  railMode === 'ARP' ? 'is-focused' : '',
                  soloLayer === 'arp' ? 'is-soloed' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onPointerDown={(e) => handleLayerPadDown('arp', e)}
                onPointerUp={() => handleLayerPadUp('arp')}
                onPointerCancel={() => handleLayerPadUp('arp')}
                title="ARP Layer (Ch 6) — Tap to toggle Arp (or hold in TAP MOM for momentary shimmer) • Focuses Glyph Row on Arp"
              >
                <span className="perf-pad-name">ARP</span>
                <span className="perf-pad-sub">
                  {arpShort} {arp.rate}
                </span>
              </button>

              <button
                type="button"
                className={[
                  'perf-pad',
                  'is-melody',
                  melody.active ? 'is-on' : 'is-off',
                  soloLayer === 'melody' ? 'is-soloed' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onPointerDown={(e) => handleLayerPadDown('melody', e)}
                onPointerUp={() => handleLayerPadUp('melody')}
                onPointerCancel={() => handleLayerPadUp('melody')}
                title="MELODY Layer (Ch 7) — Tap to toggle Lead Melody (or hold in TAP MOM to punch melody phrases in live)"
              >
                <span className="perf-pad-name">MELODY</span>
                <span className="perf-pad-sub">
                  {melShort} {melody.arcBars}B
                </span>
              </button>

              <button
                type="button"
                className={[
                  'perf-pad',
                  'is-groove',
                  grooveFillActive ? 'is-fill-live' : activeHr !== '1-BAR' ? 'is-on' : 'is-ready',
                  soloLayer === 'groove' ? 'is-soloed' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onPointerDown={(e) => handleLayerPadDown('groove', e)}
                onPointerUp={() => handleLayerPadUp('groove')}
                onPointerCancel={() => handleLayerPadUp('groove')}
                title="GROOVE / FILL — Tap (or hold in TAP MOM) to fire instant TECHNO build-up + Beat-4 Drop Breath (or HOUSE breakdown), then release to snap back losslessly!"
              >
                <span className="perf-pad-name">GROOVE</span>
                <span className="perf-pad-sub">{grooveFillActive ? 'FILL LIVE' : 'FILL / HR'}</span>
              </button>
            </div>

            {/* Live ENERGY Performance Macro Rotary Encoder */}
            <div className="perf-energy-col">
              <div
                className={`perf-energy-dial ${Math.abs(energy - 0.5) > 0.03 ? 'is-hot' : ''}`}
                role="slider"
                aria-label="Live Performance Energy Macro"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={energyPct}
                tabIndex={0}
                onPointerDown={handleEnergyPointerDown}
                onPointerMove={handleEnergyPointerMove}
                onPointerUp={handleEnergyPointerUp}
                onPointerCancel={handleEnergyPointerUp}
                onWheel={handleEnergyWheel}
                onDoubleClick={() => dispatch({ type: 'SET_PERF_ENERGY', value: 0.5 })}
                title={`ENERGY (${energyPct}%) — Drag vertically to ride MIDI velocity & Arp gate live (double-click to reset to 50% unity)`}
              >
                <svg viewBox="0 0 48 48" className="perf-energy-svg" aria-hidden="true">
                  <path d={describeArc(24, 24, 19, -135, 135)} className="perf-energy-track" />
                  {energy > 0.01 && (
                    <path d={describeArc(24, 24, 19, -135, energyAngle)} className="perf-energy-arc" />
                  )}
                  <circle cx="24" cy="24" r="13.5" className="perf-energy-cap" />
                  <g transform={`rotate(${energyAngle} 24 24)`}>
                    <line x1="24" y1="24" x2="24" y2="12.5" className="perf-energy-needle" />
                  </g>
                </svg>
                <div className="perf-energy-leds" aria-hidden="true">
                  <span className={`e-led is-c ${chords.active ? 'is-lit' : ''}`} />
                  <span className={`e-led is-a ${arp.active ? 'is-lit' : ''}`} />
                  <span className={`e-led is-m ${melody.active ? 'is-lit' : ''}`} />
                  <span className={`e-led is-g ${grooveFillActive || activeHr !== '1-BAR' ? 'is-lit' : ''}`} />
                </div>
              </div>
              <span className="perf-energy-lbl">
                ENERGY <strong>{energyPct}%</strong>
              </span>
            </div>
          </div>

          {/* Bottom 5 Tactile Hardware Utility Keys */}
          <div className="perf-util-row">
            <button
              type="button"
              className={`perf-util-btn is-latch ${triggerMode === 'LATCH' ? 'is-on' : ''}`}
              onClick={() => dispatch({ type: 'SET_PERF_TRIGGER_MODE', mode: 'LATCH' })}
              title="LATCH Mode — Tap any of the 4 big pads to toggle it ON/OFF"
            >
              LATCH
            </button>
            <button
              type="button"
              className={`perf-util-btn is-mom ${triggerMode === 'MOMENTARY' ? 'is-on' : ''}`}
              onClick={() => dispatch({ type: 'SET_PERF_TRIGGER_MODE', mode: 'MOMENTARY' })}
              title="TAP MOM Mode — Hold any pad to momentarily drop/punch-in a layer or fire a live GROOVE fill, release to snap right back!"
            >
              TAP MOM
            </button>
            <button
              type="button"
              className={`perf-util-btn is-solo ${soloArmed || soloLayer !== null ? 'is-on' : ''}`}
              onClick={() => dispatch({ type: 'TOGGLE_PERF_SOLO' })}
              title={
                soloLayer
                  ? `Unsolo ${soloLayer.toUpperCase()} and restore all layers`
                  : 'Arm SOLO — tap CHORDS, ARP, or MELODY to isolate just that layer cleanly (0 stuck notes!)'
              }
            >
              {soloLayer ? `SOLO:${soloLayer[0].toUpperCase()}` : 'SOLO'}
            </button>
            <button
              type="button"
              className={`perf-util-btn is-perf ${performActive ? 'is-on' : ''}`}
              onClick={handleTogglePerform}
              title={
                inJuce
                  ? 'Toggle Ableton 16-Bar Live MIDI Perform Mode (C1–D#2 triggers Bars 1–16 with played velocity & Chord-Gated Arp)'
                  : 'Toggle Live 16-Pad Perform Mode (switches right strip to BARS & disarms step-write for safe live chord jamming)'
              }
            >
              PERF
            </button>
            <button
              type="button"
              className={`perf-util-btn is-reset ${hasActivePatterns ? 'is-lit' : ''}`}
              onClick={() => dispatch({ type: 'RESET_PATTERNS' })}
              title="Reset SATB patterns, Arp/Melody, Solo, Fill & Energy back to clean piano (keeps your chords intact, Undoable)"
            >
              RESET
            </button>
          </div>
        </div>

        {/* ================================================================
            BOTTOM-RIGHT: 4-BANK SEAM TABS + FULL 16-KEY GLYPH & TRIGGER STRIP
            ================================================================ */}
        <div className="perf-right-deck">
          {/* 4 Stacked Seam Bank Tabs (BARS | COMBO | PIECE | COMP) */}
          <div className="perf-bank-col" role="tablist" aria-label="16-Key Performance Strip Bank">
            {BANK_TABS.map((tab) => (
              <button
                key={tab.mode}
                type="button"
                role="tab"
                aria-selected={perfMode === tab.mode}
                className={`perf-bank-tab is-bank-${tab.mode.toLowerCase()} ${
                  perfMode === tab.mode ? 'is-on' : ''
                }`}
                onClick={() => dispatch({ type: 'SET_PERF_RAIL_MODE', mode: tab.mode })}
                title={tab.title}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 16-Column Dual Strip (Banner + 16 Silver Glyphs + 16 Bank Triggers) */}
          <div className="perf-strip-col">
            <div className={`hw-touch-banner ${armed ? 'is-armed' : ''}`}>
              {armed ? (
                <>
                  <span className="hw-touch-dot" />
                  <span>
                    ARMED: <strong>{armed.toUpperCase()}</strong> → TAP GLYPH 1–16 TO BIND
                    {armed !== 'chords' && armed !== 'arp' ? ' (TAP ACTIVE TO UNBIND)' : ''}
                  </span>
                  <button
                    type="button"
                    className="hw-touch-cancel"
                    onClick={() => dispatch({ type: 'ARM_MOD_DEST', dest: null })}
                  >
                    CANCEL
                  </button>
                </>
              ) : (
                <span>
                  GLYPHS 1–16 (<strong>{railMode}</strong> / KNOBS) &nbsp;•&nbsp; {bankBannerHint}
                </span>
              )}
            </div>

            {/* TOP 16-KEY ROW: All 16 Sculpted Silver Contour Glyph Keys */}
            <div className="hw-glyph-grid">
              {GLYPH_META.map((g) => {
                const isFocused = focusedGlyphId === g.id;
                const tags = bindings.get(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`hw-glyph-key ${isFocused ? 'is-focused' : ''} ${
                      armed ? 'is-awaiting' : ''
                    } ${tags && tags.length > 0 ? 'has-binding' : ''}`}
                    onClick={() => handleGlyphTap(g.id)}
                    title={`Glyph ${g.id}: ${g.name}`}
                  >
                    <div className="hw-glyph-cap is-ssl-cap">
                      <span className="hw-glyph-num">{g.id}</span>
                      {tags && tags.length > 0 && <span className="hw-glyph-tag">{tags[0]}</span>}
                    </div>
                    <svg viewBox="0 0 40 12" className="hw-glyph-etch" aria-hidden="true">
                      <path d={g.svgPath} />
                    </svg>
                  </button>
                );
              })}
            </div>

            {/* BOTTOM 16-KEY ROW: 4 Instant Performance Banks (BARS | COMBO | PIECE | COMP) */}
            <div className="hw-perf-grid">
              {perfMode === 'BARS' &&
                Array.from({ length: 16 }, (_, i) => {
                  const barIdx = pageStart + i;
                  const slot = barIdx < totalBars ? chords.bars[barIdx] : null;
                  const hasNotes = Boolean(
                    slot && (slot.voicingMidi.length > 0 || (slot.noteEvents?.length ?? 0) > 0)
                  );
                  const isLiveStep = transport.step === barIdx;
                  const isArmedBar = interaction.writeCursorBar === barIdx;
                  const fnFamily = slot && hasNotes ? getHarmonicColorFamily(slot.functionTag) : null;
                  const barDissBase = slot?.dissonance ?? modMatrix.dissonance.effective;
                  const barExtBoost =
                    slot && (slot.extensions.includes('diss') || slot.extensions.includes('alt'))
                      ? 0.32
                      : slot && slot.extensions.length > 0
                        ? 0.14
                        : 0;
                  const barDiss = Math.min(1, barDissBase + barExtBoost);
                  const dissTier =
                    barDiss >= 0.68 ? 'diss-high' : barDiss >= 0.34 ? 'diss-mid' : 'diss-low';
                  return (
                    <button
                      key={`bar-${i}`}
                      type="button"
                      className={[
                        'hw-perf-cap',
                        'is-bar-mode',
                        hasNotes ? 'has-chord' : 'is-empty',
                        fnFamily ? `fn-${fnFamily}` : '',
                        hasNotes ? dissTier : '',
                        isLiveStep && hasNotes ? 'is-live-playing' : '',
                        isArmedBar ? 'is-armed-loc' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onPointerDown={() => {
                        if (slot) onJamBar(barIdx);
                      }}
                      title={
                        slot && hasNotes
                          ? `Play Bar ${barIdx + 1}: ${slot.roman} (${slot.functionTag} • Diss ${Math.round(barDiss * 100)}%) — instant live jam trigger`
                          : `Bar ${barIdx + 1} (empty)`
                      }
                    >
                      <span className="hw-perf-num">{barIdx + 1}</span>
                      <span className="hw-perf-sub">{slot && hasNotes ? slot.roman : '—'}</span>
                    </button>
                  );
                })}

              {perfMode === 'COMBO' && (
                <>
                  {ORCHESTRATION_COMBOS.map((combo, idx) => {
                    const isOn = interaction.activeComboIdx === idx;
                    return (
                      <button
                        key={`combo-${combo.num}`}
                        type="button"
                        className={`hw-perf-cap is-combo-mode ${isOn ? 'is-combo-on' : ''}`}
                        onClick={() => dispatch({ type: 'SELECT_COMBO', comboIdx: idx })}
                        title={`Combo ${combo.num}: ${combo.shortName} — ${combo.description}`}
                      >
                        <span className="hw-perf-num">C{combo.num}</span>
                        <span className="hw-perf-sub">{combo.shortName.slice(0, 5)}</span>
                      </button>
                    );
                  })}
                  {QUICK_HR_BANK.map((hr, idx) => {
                    const isOn = activeHr === hr.id;
                    return (
                      <button
                        key={`hr-${hr.id}`}
                        type="button"
                        className={`hw-perf-cap is-hr-mode ${isOn ? 'is-hr-on' : ''}`}
                        onClick={() =>
                          dispatch({
                            type: 'CYCLE_HARMONIC_RHYTHM',
                            rhythm: isOn ? '1-BAR' : hr.id,
                          })
                        }
                        title={`HR Groove ${idx + 11}: ${hr.id} (click to apply to active loop bracket, click again for 1-BAR)`}
                      >
                        <span className="hw-perf-num">HR</span>
                        <span className="hw-perf-sub">{hr.label}</span>
                      </button>
                    );
                  })}
                </>
              )}

              {perfMode === 'PIECE' && (
                <>
                  {REPERTOIRE_ORDER.map((repId, idx) => {
                    const preset = REPERTOIRE_PRESETS[repId];
                    const isOn = interaction.activeRepertoire === repId;
                    return (
                      <button
                        key={`piece-${repId}`}
                        type="button"
                        className={`hw-perf-cap is-piece-mode ${isOn ? 'is-piece-on' : ''}`}
                        onClick={() => dispatch({ type: 'LOAD_REPERTOIRE', id: repId })}
                        title={`Piece ${idx + 1}: ${preset.fullTitle} (${preset.tonicName} ${preset.mode}, ${preset.bpm} BPM)`}
                      >
                        <span className="hw-perf-num">P{idx + 1}</span>
                        <span className="hw-perf-sub">{preset.label.slice(0, 5)}</span>
                      </button>
                    );
                  })}
                  {QUICK_KEY_BANK.map((k) => {
                    const isOn = key.tonicPc === k.tonicPc && key.mode === k.mode;
                    return (
                      <button
                        key={`key-${k.label}`}
                        type="button"
                        className={`hw-perf-cap is-key-mode ${isOn ? 'is-key-on' : ''}`}
                        onClick={() =>
                          dispatch({ type: 'SET_KEY', tonicPc: k.tonicPc, mode: k.mode })
                        }
                        title={`Instant Transpose → ${k.fullName} (preserves HR grooves, inversions & voice-leading)`}
                      >
                        <span className="hw-perf-num">KEY</span>
                        <span className="hw-perf-sub">{k.label}</span>
                      </button>
                    );
                  })}
                </>
              )}

              {perfMode === 'COMPOSERS' &&
                COMPOSER_ORDER.map((compId, idx) => {
                  const profile = COMPOSER_PROFILES[compId];
                  const targetMelody = melody.active && railMode === 'CHORDS';
                  const isActiveComp = targetMelody
                    ? melody.composer === compId
                    : arp.active && arp.composer === compId;
                  return (
                    <button
                      key={compId}
                      type="button"
                      className={`hw-perf-cap is-comp-mode ${isActiveComp ? 'is-comp-on' : ''}`}
                      onClick={() => {
                        if (targetMelody) {
                          dispatch({ type: 'SET_MELODY_COMPOSER', composer: compId });
                        } else if (compId === 'CONTOUR') {
                          dispatch({ type: 'SET_ARP_COMPOSER', composer: 'CONTOUR' });
                          if (!arp.active) dispatch({ type: 'SET_ARP_ACTIVE', active: true });
                        } else {
                          dispatch({ type: 'SET_ARP_COMPOSER', composer: compId });
                        }
                      }}
                      title={`${idx + 1}. ${profile.label} — ${profile.technique} (${targetMelody ? 'Melody Ch 7' : 'Arp Ch 6'})`}
                    >
                      <span className="hw-perf-num">{idx + 1}</span>
                      <span className="hw-perf-sub">{profile.shortLabel}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const GlyphRail = React.memo(GlyphRailInner, (prev, next) => {
  const a = prev.snapshot;
  const b = next.snapshot;
  return (
    a.interaction === b.interaction &&
    a.chords === b.chords &&
    a.key === b.key &&
    a.arp.active === b.arp.active &&
    a.arp.composer === b.arp.composer &&
    a.arp.rate === b.arp.rate &&
    a.arp.glyphId === b.arp.glyphId &&
    a.melody.active === b.melody.active &&
    a.melody.composer === b.melody.composer &&
    a.melody.arcBars === b.melody.arcBars &&
    a.satbPatterns === b.satbPatterns &&
    a.modMatrix === b.modMatrix &&
    a.transport.playing === b.transport.playing &&
    a.transport.step === b.transport.step &&
    a.transport.loopEnabled === b.transport.loopEnabled &&
    a.transport.loopStart === b.transport.loopStart &&
    a.transport.loopEnd === b.transport.loopEnd
  );
});
