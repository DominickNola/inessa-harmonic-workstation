import React from 'react';
import { DEGREE_TEMPLATES, lookupTransitionEdge } from '../../engine/harmonyLut';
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

export const HarmonicMatrix: React.FC<HarmonicMatrixProps> = ({
  snapshot,
  dispatch,
  onTriggerSound,
}) => {
  const { key, chords, voiceLeading, interaction, transport } = snapshot;
  const cursorBar = chords.bars[interaction.writeCursorBar];
  const prevBar = interaction.writeCursorBar > 0 ? chords.bars[interaction.writeCursorBar - 1] : null;
  const prevHasNotes = Boolean(prevBar && prevBar.voicingMidi.length > 0);
  const fromDeg = transport.playing
    ? chords.activeDegreeIdx
    : prevHasNotes && prevBar
      ? prevBar.degreeIdx
      : chords.activeDegreeIdx;
  const strictLock = voiceLeading.autoFree === 'AUTO' && !voiceLeading.override;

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
          const isPrime = isStrict && ((edge?.weight ?? 0) >= 0.85 || Boolean(edge?.cadenceType));
          const isCadence = Boolean(edge?.cadenceType);
          const isActiveCol = chords.activeDegreeIdx === colIdx;
          const isDarkCol = strictLock && !isActiveCol && !isStrict;
          return (
            <div
              key={colIdx}
              className={[
                'hw-col-label',
                isActiveCol
                  ? 'is-active'
                  : isCadence
                    ? 'is-cadence'
                    : isPrime
                      ? 'is-prime'
                      : isStrict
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
        {REGISTER_ROWS.map(({ row, tag }) => (
          <div key={row} className="hw-matrix-row">
            <div className={`hw-reg-indicator ${chords.activeRegister === row ? 'is-active' : ''}`}>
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
              const isCursorPad =
                cursorBar.degreeIdx === tpl.degreeIdx && cursorBar.registerRow === row;
              const isSameRegister = chords.activeRegister === row;

              // 5-tier high-contrast corridor brightness spectrum (blazing prime -> dark shadow wall)
              let corridorTier = '';
              if (!isActivePad) {
                if (isStrictNext) {
                  if (isCadence || edgeWeight >= 0.85) {
                    corridorTier = isCadence ? 'corridor-cadence' : 'corridor-prime';
                  } else if (edgeWeight >= 0.68) {
                    corridorTier = 'corridor-strong';
                  } else {
                    corridorTier = 'corridor-mid';
                  }
                } else if (isOverrideCand && strictLock) {
                  corridorTier = 'corridor-override';
                } else if (strictLock) {
                  corridorTier = 'corridor-dark';
                } else {
                  corridorTier = 'corridor-mid';
                }
              }

              const padClass = [
                'hw-pad-cell',
                isActivePad ? 'is-active-pad' : '',
                corridorTier,
                !isActivePad && isStrictNext && isSameRegister ? 'is-lane-center' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div
                  key={`${row}-${tpl.degreeIdx}`}
                  className={padClass}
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
                        isCursorPad &&
                        (cursorBar.inversion === mod.id ||
                          cursorBar.extensions.includes(mod.id as never));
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
        ))}
      </div>
    </div>
  );
};
