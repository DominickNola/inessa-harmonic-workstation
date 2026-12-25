import React from 'react';
import { COMPOSER_ORDER, COMPOSER_PROFILES } from '../../engine/arpEngine';
import { GLYPH_META } from '../../engine/contourTable';
import { getHarmonicColorFamily } from '../../engine/harmonyLut';
import type { InessaCommand, InessaSnapshot } from '../../types/state';

interface GlyphRailProps {
  snapshot: InessaSnapshot;
  dispatch: (cmd: InessaCommand) => void;
  onJamBar: (barIdx: number) => void;
}

const GlyphRailInner: React.FC<GlyphRailProps> = ({ snapshot, dispatch, onJamBar }) => {
  const { interaction, chords, arp, modMatrix, transport } = snapshot;
  const armed = interaction.armedDestination;
  const railMode = interaction.railMode;
  const perfMode = interaction.perfRailMode;

  // Determine active 16-bar page for multi-bar songs so BARS 1-16 always match the visible roll page
  const totalBars = chords.bars.length;
  const focusBarIdx = transport.playing ? transport.step : interaction.writeCursorBar;
  const pageStart = Math.floor(Math.max(0, Math.min(totalBars - 1, focusBarIdx)) / 16) * 16;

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

  const hasActivePatterns =
    arp.active ||
    snapshot.melody.active ||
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
    modMatrix.duration.glyphId !== null;

  return (
    <div className="hw-glyph-section">
      {/* Dual-Row 32-Button Sculpted SSL Console Deck */}
      <div className="hw-dual-rail-wrap">
        {/* ROW 1: ARP / CHORDS / RESET PAT + Legend & 16 Sculpted SSL Contour Glyph Keys */}
        <div className="hw-glyph-rail">
          <div className="hw-rail-mode-col">
            <div
              className={`hw-rail-mode-row ${arp.active ? 'is-active-amber' : 'is-plastic-off'} ${
                railMode === 'ARP' || armed === 'arp' ? 'is-focused' : ''
              }`}
            >
              <button
                type="button"
                className={`hw-power-led ${arp.active ? 'is-amber' : 'is-off'}`}
                onClick={() => dispatch({ type: 'TOGGLE_ARP_ACTIVE' })}
                title={arp.active ? 'Turn ARP OFF' : 'Turn ARP ON'}
                aria-label="Toggle Arpeggiator On or Off"
              >
                {arp.active ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                className="hw-rail-mode-label"
                onClick={() => {
                  if (railMode === 'ARP') {
                    dispatch({ type: 'TOGGLE_ARP_ACTIVE' });
                  } else {
                    dispatch({ type: 'SET_RAIL_MODE', mode: 'ARP' });
                  }
                }}
                title="Focus ARP glyph rail (click again or tap ON/OFF to toggle ARP sound)"
              >
                ARP
              </button>
            </div>

            <div
              className={`hw-rail-mode-row ${chords.active ? 'is-active-cyan' : 'is-plastic-off'} ${
                railMode === 'CHORDS' || armed === 'chords' ? 'is-focused' : ''
              }`}
            >
              <button
                type="button"
                className={`hw-power-led ${chords.active ? 'is-cyan' : 'is-off'}`}
                onClick={() => dispatch({ type: 'TOGGLE_CHORDS_ACTIVE' })}
                title={chords.active ? 'Mute Block CHORDS (Solo Arp)' : 'Turn Block CHORDS ON'}
                aria-label="Toggle Block Chords On or Off"
              >
                {chords.active ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                className="hw-rail-mode-label"
                onClick={() => {
                  if (railMode === 'CHORDS') {
                    dispatch({ type: 'TOGGLE_CHORDS_ACTIVE' });
                  } else {
                    dispatch({ type: 'SET_RAIL_MODE', mode: 'CHORDS' });
                  }
                }}
                title="Focus CHORDS glyph rail (click again or tap ON/OFF to mute/unmute Chords)"
              >
                CHORDS
              </button>
            </div>

            <button
              type="button"
              className={`hw-reset-pat-btn ${hasActivePatterns ? 'is-lit' : ''}`}
              onClick={() => dispatch({ type: 'RESET_PATTERNS' })}
              title="Globally reset all SATB rhythms, Arp/Composer, Double Bass & Glyph modulations back to clean piano (keeps your chords intact, Undoable)"
            >
              ↺ RESET PAT
            </button>
          </div>

          <div className="hw-glyph-right-col">
            {/* Touch-to-Touch Assignment Prompt Strip — seated directly above the 1–16 Glyph Row */}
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
                  GLYPH ROW (1–16): TOUCH KNOB + GLYPH TO MOD &nbsp;•&nbsp; BOTTOM ROW:{' '}
                  {perfMode === 'BARS'
                    ? 'LIVE BAR HOT-CUES 1–16 (TAP TO JAM CHORDS)'
                    : snapshot.melody.active && railMode === 'CHORDS'
                      ? '16 COMPOSERS → MELODY CREATOR (Ch 7) • CLICK ARP TO STEER ARP'
                      : '16 COMPOSERS → ARP ENGINE (Ch 6)'}
                </span>
              )}
            </div>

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
                      {tags && tags.length > 0 && (
                        <span className="hw-glyph-tag">{tags[0]}</span>
                      )}
                    </div>
                    <svg viewBox="0 0 40 12" className="hw-glyph-etch" aria-hidden="true">
                      <path d={g.svgPath} />
                    </svg>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ROW 2: 4th Sculpted SSL Shift Button (BARS | COMP) + 16 Playable Bar Hot-Cues / 16 Composer Engines */}
        <div className="hw-perf-rail">
          <div className="hw-perf-shift-cap" role="group" aria-label="Bottom Performance Row Mode">
            <button
              type="button"
              className={`hw-perf-shift-half is-bars ${perfMode === 'BARS' ? 'is-on' : ''}`}
              onClick={() => dispatch({ type: 'SET_PERF_RAIL_MODE', mode: 'BARS' })}
              title="BARS Mode — Tap keys 1–16 to jam Piano Roll chords live on touch!"
            >
              BARS
            </button>
            <button
              type="button"
              className={`hw-perf-shift-half is-comp ${perfMode === 'COMPOSERS' ? 'is-on' : ''}`}
              onClick={() => dispatch({ type: 'SET_PERF_RAIL_MODE', mode: 'COMPOSERS' })}
              title="COMPOSERS Mode — 1-tap instant switch across 16 legendary composer arp styles!"
            >
              COMP
            </button>
          </div>

          <div className="hw-perf-grid">
            {perfMode === 'BARS'
              ? Array.from({ length: 16 }, (_, i) => {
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
                      <span className="hw-perf-sub">
                        {slot && hasNotes ? slot.roman : '—'}
                      </span>
                    </button>
                  );
                })
              : COMPOSER_ORDER.map((compId, idx) => {
                  const profile = COMPOSER_PROFILES[compId];
                  const targetMelody = snapshot.melody.active && railMode === 'CHORDS';
                  const isActiveComp = targetMelody
                    ? snapshot.melody.composer === compId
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
  );
};

export const GlyphRail = React.memo(GlyphRailInner, (prev, next) => {
  const a = prev.snapshot;
  const b = next.snapshot;
  return (
    a.interaction === b.interaction &&
    a.chords === b.chords &&
    a.arp.active === b.arp.active &&
    a.arp.composer === b.arp.composer &&
    a.arp.glyphId === b.arp.glyphId &&
    a.melody.active === b.melody.active &&
    a.melody.composer === b.melody.composer &&
    a.satbPatterns === b.satbPatterns &&
    a.modMatrix === b.modMatrix &&
    a.transport.playing === b.transport.playing &&
    a.transport.step === b.transport.step
  );
});
