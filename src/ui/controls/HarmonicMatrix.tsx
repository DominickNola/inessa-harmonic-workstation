import React from 'react';
import {
  DEGREE_TEMPLATES,
  getDegreeColorFamily,
  getHarmonicColorFamily,
  lookupTransitionEdge,
} from '../../engine/harmonyLut';
import { findPrecedingChordRef } from '../../engine/stateMachine';
import type {
  ChordModifier,
  InessaCommand,
  InessaSnapshot,
  RegisterRow,
} from '../../types/state';

interface HarmonicMatrixProps {
  snapshot: InessaSnapshot;
  dispatch: (cmd: InessaCommand) => void;
  onTriggerSound: (voicingMidi: readonly number[]) => void;
}

const REGISTER_ROWS: readonly { row: RegisterRow; tag: string }[] = [
  { row: 'C4', tag: '(TOP)' },
  { row: 'C3', tag: '(MID)' },
  { row: 'C2', tag: '(BOT)' },
];

const CELL_MODIFIERS: readonly { id: ChordModifier; tier: 'inv' | 'ext' | 'alt' }[] = [
  { id: 'R',    tier: 'inv' },
  { id: '1st',  tier: 'inv' },
  { id: '2nd',  tier: 'inv' },
  { id: '7th',  tier: 'ext' },
  { id: '9th',  tier: 'ext' },
  { id: '11th', tier: 'ext' },
  { id: '13th', tier: 'alt' },
  { id: 'alt',  tier: 'alt' },
  { id: 'diss', tier: 'alt' },
];

const HarmonicMatrixInner: React.FC<HarmonicMatrixProps> = ({
  snapshot,
  dispatch,
  onTriggerSound,
}) => {
  const { key, chords, voiceLeading, interaction, transport } = snapshot;
  const cursorBar = chords.bars[interaction.writeCursorBar];
  const liveStepIdx = Math.max(0, Math.min(chords.bars.length - 1, transport.step));
  const liveBar = chords.bars[liveStepIdx];
  const isDeckEmpty = !chords.bars.some((b) => b.voicingMidi.length > 0 || (b.noteEvents?.length ?? 0) > 0);
  const useLiveBar =
    !isDeckEmpty &&
    Boolean(liveBar && liveBar.voicingMidi.length > 0) &&
    (transport.playing || liveStepIdx !== interaction.writeCursorBar);
  const displaySelectionBar = useLiveBar ? liveBar : cursorBar;
  const displayHasNotes = Boolean(displaySelectionBar && displaySelectionBar.voicingMidi.length > 0);
  const prevRef = !transport.playing
    ? findPrecedingChordRef(
        chords.bars,
        interaction.writeCursorBar,
        interaction.writeCursorSubdiv,
        key.tonicPc,
        key.mode === 'major'
      )
    : null;
  const fromDeg =
    transport.playing && !isDeckEmpty
      ? chords.activeDegreeIdx
      : prevRef
        ? prevRef.degreeIdx
        : isDeckEmpty
          ? 0
          : chords.activeDegreeIdx;
  const fromRow: RegisterRow =
    transport.playing && !isDeckEmpty
      ? chords.activeRegister
      : prevRef
        ? prevRef.registerRow
        : chords.activeRegister;
  const activeRowIdx = REGISTER_ROWS.findIndex((r) => r.row === fromRow);
  const strictLock = voiceLeading.autoFree === 'AUTO' && !voiceLeading.override;
  const liveDiss = isDeckEmpty ? 0.25 : Math.max(0, Math.min(1, snapshot.modMatrix.dissonance.effective));

  const colHeaders = DEGREE_TEMPLATES.map((tpl) => {
    if (key.mode === 'major') return tpl.romanMajor;
    return key.minorVariant === 'harmonic' ? tpl.romanMinorHarm : tpl.romanMinorNat;
  });

  const handlePadBodyClick = (degreeIdx: number, registerRow: RegisterRow) => {
    dispatch({
      type: 'TRIGGER_PAD',
      degreeIdx,
      registerRow,
      writeToBar: true,
    });
    // Sound fires from updated store synchronously inside parent callback
    onTriggerSound([]);
  };

  const handleModifierClick = (
    e: React.MouseEvent,
    degreeIdx: number,
    registerRow: RegisterRow,
    modifier: ChordModifier
  ) => {
    e.stopPropagation();
    dispatch({
      type: 'TOGGLE_CELL_MODIFIER',
      degreeIdx,
      registerRow,
      modifier,
    });
    onTriggerSound([]);
  };

  return (
    <div className="hw-matrix-wrap">
      {/* Column Roman Numeral Header Row (aligned pixel-for-pixel with OLED screen) */}
      <div className="hw-matrix-header">
        {colHeaders.map((label, colIdx) => {
          const edge = lookupTransitionEdge(fromDeg, colIdx);
          const isStrict = Boolean(edge?.strict);
          const edgeWeight = edge?.weight ?? 0;
          const isCadence = Boolean(edge?.cadenceType);
          const isLitCol = isStrict && colIdx !== fromDeg && (edgeWeight >= 0.68 || isCadence);
          const isPrime = isLitCol && (edgeWeight >= 0.85 || isCadence);
          const isActiveCol = chords.activeDegreeIdx === colIdx;
          const isDarkCol = strictLock && !isActiveCol && !isLitCol;
          const fnFamily = getDegreeColorFamily(colIdx);
          return (
            <div
              key={colIdx}
              className={[
                'hw-col-label',
                `fn-${fnFamily}`,
                isActiveCol
                  ? 'is-active'
                  : isCadence && isLitCol
                    ? 'is-cadence'
                    : isPrime
                      ? 'is-prime'
                      : isLitCol
                        ? 'is-legal'
                        : isDarkCol
                          ? 'is-dark'
                          : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {label}
            </div>
          );
        })}
      </div>

      {/* 3 Register Rows (C4 TOP, C3 MID, C2 BOT) x 8 Harmonic Columns */}
      <div className="hw-matrix-rows">
        {REGISTER_ROWS.map(({ row, tag }, rowIdx) => {
          const octDist = activeRowIdx >= 0 ? Math.abs(rowIdx - activeRowIdx) : 0;
          return (
            <div key={row} className="hw-matrix-row">
              <div className={`hw-reg-indicator ${fromRow === row ? 'is-active' : ''}`}>
                <span className="hw-reg-note">{row}</span>
                <span className="hw-reg-tag">{tag}</span>
              </div>

              {DEGREE_TEMPLATES.map((tpl) => {
                const edge = lookupTransitionEdge(fromDeg, tpl.degreeIdx);
                const isStrictNext = Boolean(edge?.strict);
                const edgeWeight = edge?.weight ?? 0;
                const isCadence = Boolean(edge?.cadenceType);
                const isOverrideCand = Boolean(edge && !edge.strict);
                const isActivePad =
                  chords.activeDegreeIdx === tpl.degreeIdx && chords.activeRegister === row;
                const isSelectedPad =
                  displayHasNotes &&
                  displaySelectionBar.degreeIdx === tpl.degreeIdx &&
                  displaySelectionBar.registerRow === row;
                const isSameRegister = octDist === 0;
                const fnFamily = getHarmonicColorFamily(tpl.functionTag);

                // Compute per-pad dissonance heat (0..1) from live DISSONANCE knob + chord's own extensions/tension
                let padDiss = liveDiss;
                if (isSelectedPad) {
                  const extBoost =
                    displaySelectionBar.extensions.includes('diss') ||
                    displaySelectionBar.extensions.includes('alt')
                      ? 0.35
                      : displaySelectionBar.extensions.length > 0
                        ? 0.16
                        : 0;
                  padDiss = Math.max(
                    displaySelectionBar.dissonance ?? liveDiss,
                    Math.min(1, liveDiss + extBoost)
                  );
                }
                const dissTier =
                  padDiss >= 0.68 ? 'diss-high' : padDiss >= 0.34 ? 'diss-mid' : 'diss-low';

                // 2D Harmony x Octave Register Corridor Illumination:
                // Same-octave smooth voice-leading lane shines brightest; adjacent octaves step down
                // cleanly (only prime/cadence targets stay softly hinted), and 2-octave leaps drop dark!
                let corridorTier = '';
                if (!isActivePad) {
                  if (isStrictNext && tpl.degreeIdx !== fromDeg) {
                    if (octDist === 0) {
                      if (isCadence || edgeWeight >= 0.85) {
                        corridorTier = isCadence ? 'corridor-cadence' : 'corridor-prime';
                      } else if (edgeWeight >= 0.68) {
                        corridorTier = 'corridor-strong';
                      } else {
                        corridorTier = 'corridor-mid';
                      }
                    } else if (octDist === 1) {
                      if (isCadence || edgeWeight >= 0.85) {
                        corridorTier = 'corridor-mid';
                      } else if (edgeWeight >= 0.68) {
                        corridorTier = strictLock ? 'corridor-override' : 'corridor-mid';
                      } else {
                        corridorTier = strictLock ? 'corridor-dark' : 'corridor-mid';
                      }
                    } else {
                      // 2-octave jump (e.g. C2 <-> C4): recessed dark to protect smooth voice leading
                      corridorTier = strictLock ? 'corridor-dark' : 'corridor-mid';
                    }
                  } else if (isStrictNext && tpl.degreeIdx === fromDeg && octDist === 1) {
                    // Same chord one octave up/down: subtle prolongation hint
                    corridorTier = 'corridor-mid';
                  } else if (isOverrideCand && strictLock && octDist === 0) {
                    corridorTier = 'corridor-override';
                  } else if (strictLock) {
                    corridorTier = 'corridor-dark';
                  } else {
                    corridorTier = 'corridor-mid';
                  }
                }

                const padClass = [
                  'hw-pad-cell',
                  `fn-${fnFamily}`,
                  dissTier,
                  isActivePad ? 'is-active-pad' : '',
                  isActivePad && transport.playing ? 'is-playing-now' : '',
                  corridorTier,
                  !isActivePad && isStrictNext && isSameRegister && edgeWeight >= 0.68
                    ? 'is-lane-center'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <div
                    key={`${row}-${tpl.degreeIdx}`}
                    className={padClass}
                    style={{ '--diss-heat': padDiss.toFixed(2) } as React.CSSProperties}
                    onClick={() => handlePadBodyClick(tpl.degreeIdx, row)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handlePadBodyClick(tpl.degreeIdx, row);
                      }
                    }}
                    title={`${colHeaders[tpl.degreeIdx]} (${row}) — ${edge ? edge.reason : tpl.functionTag}`}
                  >
                    <div className="hw-pad-subgrid">
                      {CELL_MODIFIERS.map((mod) => {
                        const isModActive =
                          isSelectedPad &&
                          (displaySelectionBar.inversion === mod.id ||
                            displaySelectionBar.extensions.includes(mod.id as never));
                        const isDimmedByDissonance =
                          (mod.id === 'alt' || mod.id === 'diss') &&
                          strictLock &&
                          snapshot.modMatrix.dissonance.effective < 0.7;

                        return (
                          <button
                            key={mod.id}
                            type="button"
                            className={`hw-sub-pill tier-${mod.tier} ${isModActive ? 'is-on' : ''} ${
                              isDimmedByDissonance ? 'is-soft' : ''
                            }`}
                            onClick={(e) => handleModifierClick(e, tpl.degreeIdx, row, mod.id)}
                          >
                            {mod.id}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const HarmonicMatrix = React.memo(HarmonicMatrixInner, (prev, next) => {
  const a = prev.snapshot;
  const b = next.snapshot;
  return (
    a.key === b.key &&
    a.chords === b.chords &&
    a.voiceLeading === b.voiceLeading &&
    a.interaction === b.interaction &&
    a.transport.playing === b.transport.playing &&
    a.transport.step === b.transport.step &&
    a.modMatrix.dissonance.effective === b.modMatrix.dissonance.effective
  );
});
