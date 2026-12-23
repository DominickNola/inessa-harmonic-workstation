import React from 'react';
import type { InessaCommand, InessaSnapshot } from '../types/state';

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
  const { transport } = snapshot;

  return (
    <div className="hw-transport-strip" aria-label="Transport and Bar Clock">
      <div className="hw-transport-left">
        <button
          type="button"
          className={`hw-trans-btn is-play ${transport.playing ? 'is-on' : ''}`}
          onClick={onPlay}
        >
          ▶ PLAY
        </button>
        <button
          type="button"
          className={`hw-trans-btn is-stop ${!transport.playing ? 'is-idle' : ''}`}
          onClick={onStop}
        >
          ■ STOP
        </button>
        <button
          type="button"
          className={`hw-trans-btn is-rec ${transport.recording ? 'is-on' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_REC' })}
        >
          ● REC
        </button>
      </div>

      <div className="hw-bar-readout-wrap">
        <span className="hw-bar-readout-label">BAR READS</span>
        <div className="hw-bar-lcd">
          <span className="lcd-bar">{pad3(transport.bar)}</span>
          <span className="lcd-sep">.</span>
          <span className="lcd-beat">{transport.beat}</span>
          <span className="lcd-sep">.</span>
          <span className="lcd-sub">{pad2(transport.subTick)}</span>
        </div>
      </div>

      <div className="hw-transport-right">
        <button
          type="button"
          className="hw-trans-btn hw-clear-undo"
          onClick={() => dispatch({ type: canUndo ? 'UNDO' : 'CLEAR_PHRASE' })}
          onContextMenu={(e) => {
            e.preventDefault();
            dispatch({ type: 'CLEAR_PHRASE' });
          }}
          title="Click: Undo last edit (Right-Click or Shift+Click: Clear Phrase)"
          onMouseDown={(e) => {
            if (e.shiftKey) {
              e.preventDefault();
              dispatch({ type: 'CLEAR_PHRASE' });
            }
          }}
        >
          <span>{canUndo ? 'UNDO' : 'CLEAR'}</span>
          <span className="hw-trans-mini">{canUndo ? 'SHIFT=CLR' : 'RESET'}</span>
        </button>

        <div className="hw-scrub-group">
          <button
            type="button"
            className="hw-trans-btn hw-scrub-btn"
            onClick={() => dispatch({ type: 'SCRUB_BAR', delta: -1 })}
            title="Scrub Previous Bar"
          >
            &lt;
          </button>
          <button
            type="button"
            className="hw-trans-btn hw-scrub-btn"
            onClick={() => dispatch({ type: 'SCRUB_BAR', delta: 1 })}
            title="Scrub Next Bar"
          >
            &gt;
          </button>
        </div>
      </div>
    </div>
  );
};
