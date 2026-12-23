import React from 'react';
import { GLYPH_META } from '../../engine/contourTable';
import type { InessaCommand, InessaSnapshot } from '../../types/state';

interface GlyphRailProps {
  snapshot: InessaSnapshot;
  dispatch: (cmd: InessaCommand) => void;
}

export const GlyphRail: React.FC<GlyphRailProps> = ({ snapshot, dispatch }) => {
  const { interaction, chords, arp, modMatrix } = snapshot;
  const armed = interaction.armedDestination;
  const railMode = interaction.railMode;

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
      // Tapping the already-bound glyph on a knob clears modulation (undoable!)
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

    // Normal mode: assign directly to active rail target (CHORDS or ARP)
    dispatch({
      type: 'ASSIGN_MOD_GLYPH',
      dest: railMode === 'ARP' ? 'arp' : 'chords',
      glyphId,
    });
  };

  return (
    <div className="hw-glyph-section">
      {/* Touch-to-Touch Assignment Prompt Strip */}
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
          <span>TOUCH KNOB OR ARP/CHORDS + TOUCH GLYPH 1–16 TO ASSIGN MODULATION</span>
        )}
      </div>

      {/* Mode Switch + 16 Backlit Glyph Keys */}
      <div className="hw-glyph-rail">
        <div className="hw-rail-mode-col">
          <div className={`hw-rail-mode-row ${railMode === 'ARP' || armed === 'arp' ? 'is-focused' : ''}`}>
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

          <div className={`hw-rail-mode-row ${railMode === 'CHORDS' || armed === 'chords' ? 'is-focused' : ''}`}>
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
                <div className="hw-glyph-cap">
                  <span className="hw-glyph-num">{g.id}</span>
                  {tags && tags.length > 0 && (
                    <span className="hw-glyph-tag">{tags[0]}</span>
                  )}
                </div>
                <svg viewBox="0 0 40 14" className="hw-glyph-etch" aria-hidden="true">
                  <path d={g.svgPath} />
                </svg>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
