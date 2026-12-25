import React from 'react';
import { DYNAMIC_ORDER } from '../../engine/melodyEngine';
import type {
  DynamicLevel,
  InessaCommand,
  InessaSnapshot,
  MotionDirection,
  MotionMode,
} from '../../types/state';
import { RotaryKnob } from './RotaryKnob';

const MOTION_MODES: readonly MotionMode[] = ['AUTO', 'CONTRARY', 'OBLIQUE', 'PARALLEL', 'SIMILAR'];

function motionDirBadge(m: MotionMode, dir: MotionDirection): string {
  switch (m) {
    case 'AUTO':
      return 'FUNCTIONAL';
    case 'CONTRARY':
      return dir === 1 ? 'OUT ⤢' : 'IN ⤡';
    case 'OBLIQUE':
      return dir === 1 ? 'SOP HOLD' : 'BASS HOLD';
    case 'PARALLEL':
      return dir === 1 ? 'UP ↗' : 'DOWN ↘';
    case 'SIMILAR':
      return dir === 1 ? 'UP ↗' : 'DOWN ↘';
  }
}

interface LeftModeStackProps {
  motion: MotionMode;
  motionDir: MotionDirection;
  dynamic: DynamicLevel;
  stepArmed: boolean;
  stepGrid: 0 | 1 | 2 | 4 | 16;
  hasCapture: boolean;
  captureLabel: string;
  captureTooltip: string;
  onStepCursor: (delta: -1 | 1) => void;
  dispatch: (cmd: InessaCommand) => void;
}

function formatStepGridLabel(grid: 0 | 1 | 2 | 4 | 16): string {
  switch (grid) {
    case 0:
      return 'DUR';
    case 1:
      return '1/16';
    case 2:
      return '1/8';
    case 4:
      return '1/4';
    case 16:
      return '1B';
  }
}

export const LeftModeStack: React.FC<LeftModeStackProps> = ({
  motion,
  motionDir,
  dynamic,
  stepArmed,
  stepGrid,
  hasCapture,
  captureLabel,
  captureTooltip,
  onStepCursor,
  dispatch,
}) => (
  <div className="hw-left-wing-stack">
    <div className="hw-mode-stack is-five" aria-label="Voice-Leading Motion Modes">
      {MOTION_MODES.map((m) => {
        const isActive = motion === m;
        return (
          <button
            key={m}
            type="button"
            className={`hw-key-btn ${
              isActive ? (m === 'AUTO' ? 'is-active-emerald' : 'is-active-cyan') : ''
            }`}
            onClick={() => dispatch({ type: 'SET_MOTION', motion: m })}
            title={
              m === 'AUTO'
                ? 'AUTO Functional Harmony: automatically selects optimal Burstein & Straus voice-leading (Contrary on steps/cadences, Oblique on common tones, zero parallel 5ths/8ves)'
                : isActive
                  ? `${m} (${motionDirBadge(m, motionDir)}) — Click again to flip direction!`
                  : `Force ${m} outer-voice motion (click again once active to flip direction)`
            }
          >
            <span>{m}</span>
            {(m === 'AUTO' || isActive) && (
              <span className={`hw-key-sub ${isActive && m !== 'AUTO' ? 'is-dir-hot' : ''}`}>
                {motionDirBadge(m, motionDir)}
              </span>
            )}
          </button>
        );
      })}
    </div>

    {/* Inline 6-Level Expressive Dynamics Strip (pp -> ff) right under the Motion stack */}
    <div className="hw-dyn-strip" role="group" aria-label="Dynamic Velocity Level (pp to ff)">
      {DYNAMIC_ORDER.map((lvl, idx) => (
        <button
          key={lvl}
          type="button"
          className={`hw-dyn-btn tier-${idx} ${dynamic === lvl ? 'is-on' : ''}`}
          onClick={() => dispatch({ type: 'SET_DYNAMIC', dynamic: lvl })}
          title={`Dynamics: ${lvl.toUpperCase()} — Per-bar sealed velocity when editing, live sweep when playing`}
        >
          {lvl}
        </button>
      ))}
    </div>

    {/* 2-Row Mouse-Free Hardware Step-Arm, Bracketed Capture & 1/16th Playhead/Caret Navigation */}
    <div className="hw-step-deck" role="group" aria-label="Step-Write Arm, Retrospective Capture, and 1/16th Playhead Stepper">
      <div className="hw-step-row is-arm-row">
        <button
          type="button"
          className={`hw-step-btn ${stepArmed ? 'is-arm-on' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_STEP_ARM' })}
          title={
            stepArmed
              ? 'STEP ARM ON (Synced with ● REC): Tapping chord pads writes directly at the glowing 1/16th caret (supports sub-bar chords!). Click to switch to Safe Playhead Navigate & Jam.'
              : 'STEP ARM OFF (Safe Navigate & Jam): Move playhead freely with ◀/▶ and audition pads without overwriting bars — hit ✦ CAP to keep anything you love!'
          }
        >
          <span>●</span>
          <span>ARM</span>
        </button>
        <button
          type="button"
          className={`hw-step-btn ${hasCapture ? 'is-cap-ready' : 'is-cap-empty'}`}
          disabled={!hasCapture}
          onClick={() => dispatch({ type: 'CAPTURE_AUDITION' })}
          title={captureTooltip}
        >
          <span>✦</span>
          <span>{captureLabel}</span>
        </button>
      </div>
      <div className="hw-step-row is-nav-row">
        <button
          type="button"
          className={`hw-step-btn is-nav ${stepArmed ? 'is-armed-nav' : ''}`}
          onClick={() => onStepCursor(-1)}
          title={`Step ${stepArmed ? 'write caret' : 'playhead'} back by ${formatStepGridLabel(stepGrid)} (Keyboard: ← • Shift+← = 1 Bar)`}
          aria-label="Step Back"
        >
          ◀
        </button>
        <button
          type="button"
          className="hw-step-btn is-grid"
          onClick={() => dispatch({ type: 'CYCLE_STEP_GRID' })}
          title={`Step Grid: ${formatStepGridLabel(stepGrid)} — DUR jumps by the active chord's duration • Click to cycle DUR → 1/16 → 1/8 → 1/4 → 1B`}
        >
          {formatStepGridLabel(stepGrid)}
        </button>
        <button
          type="button"
          className={`hw-step-btn is-nav ${stepArmed ? 'is-armed-nav' : ''}`}
          onClick={() => onStepCursor(1)}
          title={`Step ${stepArmed ? 'write caret' : 'playhead'} forward by ${formatStepGridLabel(stepGrid)} (Keyboard: → • Shift+→ = 1 Bar)`}
          aria-label="Step Forward"
        >
          ▶
        </button>
      </div>
    </div>
  </div>
);

interface RightOverrideStackProps {
  voiceLeading: InessaSnapshot['voiceLeading'];
  audio: InessaSnapshot['audio'];
  dispatch: (cmd: InessaCommand) => void;
}

export const RightOverrideStack: React.FC<RightOverrideStackProps> = ({
  voiceLeading,
  audio,
  dispatch,
}) => {
  const volPct = Math.round(audio.volume * 100);
  const isSilent = audio.muted || volPct === 0;

  return (
    <div className="hw-right-wing-stack">
      <div className={`hw-master-vol-bezel ${isSilent ? 'is-muted' : ''}`}>
        <RotaryKnob
          label="MASTER"
          value={audio.volume}
          defaultValue={0.86}
          muted={isSilent}
          compact
          valueLabel={audio.muted ? 'MUTED' : `${volPct}%`}
          description="MASTER AUDIO OUT — Standalone piano output level (independent of DAW WebMIDI out). Drag vertically to dial 0–100%, tap MASTER to mute/unmute, double-click for 86%."
          onLabelClick={() => dispatch({ type: 'SET_AUDIO_CONFIG', muted: !audio.muted })}
          onChangeValue={(val) =>
            dispatch({
              type: 'SET_AUDIO_CONFIG',
              volume: val,
              muted: val < 0.005 ? true : false,
            })
          }
        />
      </div>

      <div className="hw-mode-stack is-compact-four" aria-label="Engine Override Modes">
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
          title={
            voiceLeading.latchPrev === 'LATCH'
              ? 'LATCH ON: Armed bar stays locked in-place while you audition & replace chords (click for PREV)'
              : voiceLeading.latchPrev === 'PREV'
                ? 'PREV ON: Audition pads without overwriting bars (click for OFF)'
                : 'OFF: Normal step-write auto-advances bar (click to arm LATCH bar-lock)'
          }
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
    </div>
  );
};
