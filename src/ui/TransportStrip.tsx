import React from 'react';
import type { InessaCommand, InessaSnapshot, SatbVoiceKey } from '../types/state';

interface TransportStripProps {
  snapshot: InessaSnapshot;
  canUndo: boolean;
  onPlay: () => void;
  onStop: () => void;
  dispatch: (cmd: InessaCommand) => void;
}

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export const TransportStrip: React.FC<TransportStripProps> = ({
  snapshot,
  canUndo,
  onPlay,
  onStop,
  dispatch,
}) => {
  const { transport, satbPatterns, chords } = snapshot;

  const satbKeys: readonly {
    voice: SatbVoiceKey;
    code: 'B' | 'T' | 'A' | 'S';
    fullName: string;
    pattern: string;
    accentClass: string;
    isSpecial?: boolean;
  }[] = [
    {
      voice: 'bass',
      code: 'B',
      fullName: 'Bass (Ch 2)',
      pattern: satbPatterns.bass,
      accentClass: 'voice-b',
      isSpecial: satbPatterns.bass !== 'PEDAL' && satbPatterns.bass !== 'OFF',
    },
    {
      voice: 'tenor',
      code: 'T',
      fullName: 'Tenor (Ch 3)',
      pattern: satbPatterns.tenor,
      accentClass: 'voice-t',
      isSpecial: satbPatterns.tenor !== 'SUSTAIN' && satbPatterns.tenor !== 'OFF',
    },
    {
      voice: 'alto',
      code: 'A',
      fullName: 'Alto (Ch 4)',
      pattern: satbPatterns.alto,
      accentClass: 'voice-a',
      isSpecial: satbPatterns.alto !== 'SUSTAIN' && satbPatterns.alto !== 'OFF',
    },
    {
      voice: 'soprano',
      code: 'S',
      fullName: 'Soprano / Arp (Ch 5-6)',
      pattern: satbPatterns.soprano,
      accentClass: 'voice-s',
      isSpecial: satbPatterns.soprano !== 'HOLD' && satbPatterns.soprano !== 'OFF',
    },
  ];

  return (
    <div className="ssl-console-bar" aria-label="SSL Transport and 4-Voice SATB Pattern Console">
      {/* SECTION 1: SSL TACTILE TRANSPORT CLUSTER */}
      <div className="ssl-section ssl-transport-cluster">
        <button
          type="button"
          className={`ssl-key ssl-play ${transport.playing ? 'is-lit' : ''}`}
          onClick={onPlay}
          title="Play (Spacebar)"
        >
          <span className="ssl-key-led" />
          <span>▶</span>
        </button>
        <button
          type="button"
          className={`ssl-key ssl-stop ${!transport.playing ? 'is-idle' : ''}`}
          onClick={onStop}
          title="Stop & Reset Bar (Spacebar)"
        >
          <span className="ssl-key-led" />
          <span>■</span>
        </button>
        <button
          type="button"
          className={`ssl-key ssl-rec ${transport.recording ? 'is-lit' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_REC' })}
          title="Record Arm"
        >
          <span className="ssl-key-led" />
          <span>●</span>
        </button>

        <div className="ssl-vsep" />

        <button
          type="button"
          className="ssl-key ssl-mini"
          onClick={() => dispatch({ type: 'SCRUB_BAR', delta: -1 })}
          title="Scrub Previous Bar"
        >
          &lt;
        </button>
        <button
          type="button"
          className="ssl-key ssl-mini"
          onClick={() => dispatch({ type: 'SCRUB_BAR', delta: 1 })}
          title="Scrub Next Bar"
        >
          &gt;
        </button>
        <button
          type="button"
          className="ssl-key ssl-undo"
          onClick={() => dispatch({ type: canUndo ? 'UNDO' : 'CLEAR_PHRASE' })}
          onContextMenu={(e) => {
            e.preventDefault();
            dispatch({ type: 'CLEAR_PHRASE' });
          }}
          onMouseDown={(e) => {
            if (e.shiftKey) {
              e.preventDefault();
              dispatch({ type: 'CLEAR_PHRASE' });
            }
          }}
          title="Click: Undo (Cmd/Ctrl+Z) • Shift+Click or Right-Click: Clear Phrase"
        >
          {canUndo ? 'UNDO' : 'CLR'}
        </button>
      </div>

      {/* SECTION 2: RECESSED GLASS TIME/BAR LCD */}
      <div className="ssl-lcd-well">
        <div className="ssl-lcd-glass">
          <span className="lcd-bar">{pad3(transport.bar)}</span>
          <span className="lcd-sep">.</span>
          <span className="lcd-beat">{transport.beat}</span>
          <span className="lcd-sep">.</span>
          <span className="lcd-sub">{pad2(transport.subTick)}</span>
        </div>
      </div>

      {/* SECTION 3: 4-VOICE SATB REGISTER PATTERN CONSOLE (B · T · A · S) */}
      <div className="ssl-section ssl-satb-deck" aria-label="4-Voice SATB Register Pattern Console">
        {satbKeys.map((item) => {
          const isMuted = item.pattern === 'OFF';
          return (
            <div
              key={item.voice}
              className={`ssl-satb-key ${item.accentClass} ${isMuted ? 'is-muted' : ''} ${
                item.isSpecial ? 'is-pattern-hot' : ''
              }`}
            >
              <div className="ssl-satb-top">
                <button
                  type="button"
                  className={`ssl-satb-led ${isMuted ? 'is-off' : 'is-on'}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'TOGGLE_SATB_MUTE', voice: item.voice });
                  }}
                  title={`Mute / Unmute ${item.fullName}`}
                  aria-label={`Mute ${item.fullName}`}
                />
                <span className="ssl-satb-code">{item.code}</span>
                {item.voice === 'bass' && (
                  <button
                    type="button"
                    className={`ssl-sub-badge ${chords.doubleBass !== 'OFF' ? 'is-on' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({ type: 'CYCLE_DOUBLE_BASS' });
                    }}
                    title="Double Bass: Click to cycle OFF -> 8VB (Octave Piano Bass) -> ARCO (Bowed Contrabass)"
                  >
                    {chords.doubleBass === 'OFF' ? '8vb' : chords.doubleBass}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="ssl-satb-pattern-btn"
                onClick={() => dispatch({ type: 'CYCLE_SATB_PATTERN', voice: item.voice })}
                title={`${item.fullName} Pattern: ${item.pattern} — Click to cycle patterns`}
              >
                {item.pattern}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
