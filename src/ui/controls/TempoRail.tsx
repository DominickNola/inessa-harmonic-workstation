import React, { useRef } from 'react';
import type { InessaCommand } from '../../types/state';
import { RotaryKnob } from './RotaryKnob';

interface TempoRailProps {
  bpm: number;
  ppmFine: number; // -1..+1
  dispatch: (cmd: InessaCommand) => void;
}

const MIN_BPM = 40;
const MAX_BPM = 220;

export const TempoRail: React.FC<TempoRailProps> = ({ bpm, ppmFine, dispatch }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const nextBpm = Math.round(MIN_BPM + ratio * (MAX_BPM - MIN_BPM));
    dispatch({ type: 'SET_BPM', bpm: nextBpm });
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientY(e.clientY);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateFromClientY(e.clientY);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const faderPct = ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 100;
  const fineDisplay = ppmFine >= 0 ? `+${(ppmFine * 4).toFixed(1)}` : (ppmFine * 4).toFixed(1);

  return (
    <div className="hw-tempo-rail">
      <RotaryKnob
        label="PPM FINE"
        value={(ppmFine + 1) / 2}
        bipolar
        onChangeValue={(v) => dispatch({ type: 'SET_PPM_FINE', value: v * 2 - 1 })}
      />
      <div className="hw-fine-readout">{fineDisplay}</div>

      <div className="hw-fader-block">
        <div className="hw-fader-label">PITCH / BPM</div>
        <div className="hw-fader-bpm-val">{bpm}</div>
        <div
          ref={trackRef}
          className="hw-fader-track-wrap"
          role="slider"
          aria-label="Pitch BPM Fader"
          aria-valuemin={MIN_BPM}
          aria-valuemax={MAX_BPM}
          aria-valuenow={bpm}
          tabIndex={0}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
        >
          <div className="hw-fader-ticks">
            {Array.from({ length: 11 }).map((_, idx) => (
              <span key={idx} className={`hw-fader-tick ${idx === 5 ? 'is-center' : ''}`} />
            ))}
          </div>
          <div className="hw-fader-slot" />
          <div className="hw-fader-cap" style={{ bottom: `calc(${faderPct}% - 10px)` }}>
            <span className="hw-fader-cap-line" />
          </div>
        </div>
      </div>

      <div className="hw-nudge-row">
        <button
          type="button"
          className="hw-nudge-btn"
          onClick={() => dispatch({ type: 'NUDGE_BPM', delta: -1 })}
          title="Nudge BPM Down (-1)"
        >
          <span className="hw-nudge-arrow">◀</span>
          <span className="hw-nudge-txt">&lt; NUDGE</span>
        </button>
        <button
          type="button"
          className="hw-nudge-btn"
          onClick={() => dispatch({ type: 'NUDGE_BPM', delta: 1 })}
          title="Nudge BPM Up (+1)"
        >
          <span className="hw-nudge-arrow">▶</span>
          <span className="hw-nudge-txt">NUDGE &gt;</span>
        </button>
      </div>
    </div>
  );
};
