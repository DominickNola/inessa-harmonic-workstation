import React from 'react';
import type { InessaCommand, InessaSnapshot, MotionMode } from '../../types/state';

const MOTION_MODES: readonly MotionMode[] = ['AUTO', 'CONTRARY', 'OBLIQUE', 'PARALLEL', 'SIMILAR'];

interface LeftModeStackProps {
  motion: MotionMode;
  dispatch: (cmd: InessaCommand) => void;
}

export const LeftModeStack: React.FC<LeftModeStackProps> = ({ motion, dispatch }) => (
  <div className="hw-mode-stack is-five" aria-label="Voice-Leading Motion Modes">
    {MOTION_MODES.map((m) => (
      <button
        key={m}
        type="button"
        className={`hw-key-btn ${
          motion === m ? (m === 'AUTO' ? 'is-active-emerald' : 'is-active-cyan') : ''
        }`}
        onClick={() => dispatch({ type: 'SET_MOTION', motion: m })}
        title={
          m === 'AUTO'
            ? 'AUTO Functional Harmony: automatically selects optimal Burstein & Straus voice-leading (Contrary on steps/cadences, Oblique on common tones, zero parallel 5ths/8ves)'
            : `Force ${m} outer-voice motion`
        }
      >
        <span>{m}</span>
        {m === 'AUTO' && <span className="hw-key-sub">FUNCTIONAL</span>}
      </button>
    ))}
  </div>
);

interface RightOverrideStackProps {
  voiceLeading: InessaSnapshot['voiceLeading'];
  dispatch: (cmd: InessaCommand) => void;
}

export const RightOverrideStack: React.FC<RightOverrideStackProps> = ({ voiceLeading, dispatch }) => (
  <div className="hw-mode-stack" aria-label="Engine Override Modes">
    <button
      type="button"
      className={`hw-key-btn ${voiceLeading.autoFree === 'FREE' ? 'is-active-amber' : 'is-active-subtle'}`}
      onClick={() => dispatch({ type: 'CYCLE_AUTO_FREE' })}
      title="Toggle Strict Auto Corridor vs Free Harmony"
    >
      <span>AUTO/FREE</span>
      <span className="hw-key-sub">{voiceLeading.autoFree}</span>
    </button>
    <button
      type="button"
      className={`hw-key-btn ${voiceLeading.wedgeExch !== 'OFF' ? 'is-active-violet' : ''}`}
      onClick={() => dispatch({ type: 'CYCLE_WEDGE_EXCH' })}
      title="Cycle Voice-Leading Wedge / Voice Exchange"
    >
      <span>WEDGE/EXCH</span>
      <span className="hw-key-sub">{voiceLeading.wedgeExch}</span>
    </button>
    <button
      type="button"
      className={`hw-key-btn ${voiceLeading.latchPrev !== 'OFF' ? 'is-active-cyan' : ''}`}
      onClick={() => dispatch({ type: 'CYCLE_LATCH_PREV' })}
      title="Cycle Latch / Audition Preview Mode"
    >
      <span>LATCH/PREV</span>
      <span className="hw-key-sub">{voiceLeading.latchPrev}</span>
    </button>
    <button
      type="button"
      className={`hw-key-btn ${voiceLeading.override ? 'is-active-crimson' : ''}`}
      onClick={() => dispatch({ type: 'TOGGLE_OVERRIDE' })}
      title="Unlock Dimmed Non-Strict Classical Transitions"
    >
      <span>OVERRIDE</span>
      <span className="hw-key-sub">{voiceLeading.override ? 'ON' : 'OFF'}</span>
    </button>
  </div>
);
