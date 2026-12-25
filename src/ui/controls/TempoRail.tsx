import React, { useEffect, useRef } from 'react';
import type { InessaCommand, InessaSnapshot } from '../../types/state';
import { RotaryKnob } from './RotaryKnob';

interface TempoRailProps {
  bpm: number;
  ppmFine: number; // -1..+1 (+/- 4.00 BPM at 0.02 BPM CDJ steps)
  phaseOffsetMs: number;
  nudgeBend: -1 | 0 | 1;
  cdjIntercept: InessaSnapshot['transport']['cdjIntercept'];
  onToggleCdjIntercept: () => void;
  dispatch: (cmd: InessaCommand) => void;
}

const MIN_BPM = 40;
const MAX_BPM = 220;
const CORRELATOR_FULL_MS = 20; // ±20ms full-scale DJ pocket meter (15-20ms = trainwreck edge!)

function getPhaseZone(absMs: number): 'sync' | 'pocket' | 'warn' | 'danger' {
  if (absMs <= 3.0) return 'sync';
  if (absMs <= 10.0) return 'pocket';
  if (absMs <= 16.0) return 'warn';
  return 'danger';
}

export const TempoRail: React.FC<TempoRailProps> = ({
  bpm,
  ppmFine,
  phaseOffsetMs,
  nudgeBend,
  cdjIntercept,
  onToggleCdjIntercept,
  dispatch,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const holdActiveRef = useRef<{ dir: -1 | 1; engagedBend: boolean; shiftKey: boolean } | null>(null);
  const globalCleanupRef = useRef<(() => void) | null>(null);

  const stopNudgeHold = (commitShortTap: boolean) => {
    if (globalCleanupRef.current) {
      globalCleanupRef.current();
      globalCleanupRef.current = null;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    const active = holdActiveRef.current;
    holdActiveRef.current = null;
    if (!active) return;

    if (active.engagedBend) {
      dispatch({ type: 'SET_NUDGE_BEND', bend: 0 });
    } else if (commitShortTap) {
      // Short DJ tap: ±1.0ms (Shift+Tap = surgical ±0.5ms) — double-tap safe!
      const stepMs = active.shiftKey ? 0.5 : 1.0;
      dispatch({ type: 'NUDGE_PHASE', deltaMs: active.dir * stepMs });
    }
  };

  useEffect(() => {
    return () => {
      if (globalCleanupRef.current) globalCleanupRef.current();
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
      if (holdIntervalRef.current !== null) window.clearInterval(holdIntervalRef.current);
    };
  }, []);

  const startNudgePress = (dir: -1 | 1, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/iframe pointer capture restrictions
    }
    stopNudgeHold(false);
    holdActiveRef.current = { dir, engagedBend: false, shiftKey: e.shiftKey };

    // Global safety net: guarantees hold interval & jog-bend ALWAYS stop even if pointer releases outside iframe/window
    const onGlobalRelease = () => stopNudgeHold(false);
    window.addEventListener('pointerup', onGlobalRelease);
    window.addEventListener('pointercancel', onGlobalRelease);
    window.addEventListener('mouseup', onGlobalRelease);
    window.addEventListener('blur', onGlobalRelease);
    globalCleanupRef.current = () => {
      window.removeEventListener('pointerup', onGlobalRelease);
      window.removeEventListener('pointercancel', onGlobalRelease);
      window.removeEventListener('mouseup', onGlobalRelease);
      window.removeEventListener('blur', onGlobalRelease);
    };

    // After 220ms hold, engage true CDJ momentary jog-bend (±2.5% tempo bend + controllable 12.5ms/s slide)
    holdTimerRef.current = window.setTimeout(() => {
      const cur = holdActiveRef.current;
      if (!cur) return;
      cur.engagedBend = true;
      dispatch({ type: 'SET_NUDGE_BEND', bend: dir });
      holdIntervalRef.current = window.setInterval(() => {
        dispatch({ type: 'NUDGE_PHASE', deltaMs: dir * 0.5 }); // 0.5ms per 40ms = 12.5ms/sec smooth slide
      }, 40);
    }, 220);
  };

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
  const fineBpmVal = ppmFine * 4;
  const fineDisplay =
    fineBpmVal >= 0 ? `+${fineBpmVal.toFixed(2)}` : fineBpmVal.toFixed(2);
  const effBpmVal = Math.max(40, Math.min(228, bpm + fineBpmVal));

  const absPhase = Math.abs(phaseOffsetMs);
  const phaseZone = getPhaseZone(absPhase);
  const leftFillPct =
    phaseOffsetMs < 0 ? Math.min(100, (absPhase / CORRELATOR_FULL_MS) * 100) : 0;
  const rightFillPct =
    phaseOffsetMs > 0 ? Math.min(100, (absPhase / CORRELATOR_FULL_MS) * 100) : 0;
  const phaseLabel =
    absPhase < 0.05
      ? '0.0ms'
      : `${phaseOffsetMs > 0 ? '+' : ''}${phaseOffsetMs.toFixed(1)}ms ↺`;

  return (
    <div className="hw-tempo-rail">
      <RotaryKnob
        label="PPM FINE"
        value={(ppmFine + 1) / 2}
        bipolar
        onChangeValue={(v) => dispatch({ type: 'SET_PPM_FINE', value: v * 2 - 1 })}
      />
      <div
        className="hw-fine-readout"
        onClick={() => dispatch({ type: 'SET_PPM_FINE', value: 0 })}
        title={`Pioneer CDJ 0.02 BPM Fine Pitch Trim (${fineDisplay} BPM • Effective: ${effBpmVal.toFixed(2)} BPM) — Click to zero`}
      >
        {fineDisplay}
      </div>

      <div className="hw-fader-block">
        <div className="hw-fader-label">PITCH / BPM</div>
        <div className="hw-fader-bpm-val">
          {Math.abs(fineBpmVal) >= 0.01 ? effBpmVal.toFixed(2) : bpm}
        </div>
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

      {/* Slim CDJ Packet Intercept Status & Persistent Phase Offset Reset Telemetry */}
      <div className="hw-phase-bar">
        <button
          type="button"
          className={`hw-cdj-pill ${
            cdjIntercept.enabled
              ? cdjIntercept.connected
                ? 'is-live'
                : 'is-armed'
              : ''
          }`}
          onClick={onToggleCdjIntercept}
          title={
            cdjIntercept.enabled
              ? `CDJ Packet Intercept ACTIVE (${cdjIntercept.inputName}${
                  cdjIntercept.externalBpm ? ` • ${cdjIntercept.externalBpm.toFixed(2)} BPM` : ''
                } • ${cdjIntercept.strippedLockCount} bar/beat locks stripped) — Passes Play/Stop & BPM transparently while keeping phase unlocked. Click to scan/toggle.`
              : 'CDJ Packet Intercept OFF — Click to enable transparent CDJ clock intercept (strips hard bar/beat locks, relays Play/Stop & nudged phase)'
          }
        >
          <span className="hw-cdj-dot" />
          <span>CDJ</span>
        </button>

        <button
          type="button"
          className={`hw-phase-reset-pill zone-${phaseZone}`}
          onClick={() => dispatch({ type: 'RESET_PHASE_OFFSET' })}
          title={`Persistent Phase Offset: ${
            phaseOffsetMs >= 0 ? `+${phaseOffsetMs.toFixed(1)}` : phaseOffsetMs.toFixed(1)
          } ms (±20ms pocket scale: 0–3ms Emerald Lock, 3–10ms Cyan, 10–16ms Amber, 16–20ms+ Red) — Click to reset to 0.0ms`}
        >
          {phaseLabel}
        </button>
      </div>

      {/* Recessed OLED ±20ms Phase Correlator integrated right behind < NUDGE | NUDGE > */}
      <div
        className="hw-nudge-correlator-bezel"
        aria-label="CDJ Phase Correlator and Nudge Controls (±20ms)"
      >
        <button
          type="button"
          className={`hw-nudge-btn is-left ${nudgeBend === -1 ? 'is-bending' : ''}`}
          onPointerDown={(e) => startNudgePress(-1, e)}
          onPointerUp={() => stopNudgeHold(true)}
          onPointerCancel={() => stopNudgeHold(false)}
          onLostPointerCapture={() => stopNudgeHold(false)}
          title="< NUDGE (Pull Back / Retard): Tap = -1.0ms (Shift = -0.5ms) • Hold = CDJ jog-bend (-2.5%)"
        >
          <div className="hw-phase-oled-bg" aria-hidden="true">
            <div className="hw-phase-ticks">
              <span />
              <span />
              <span />
            </div>
            {leftFillPct > 0 && (
              <div
                className={`hw-phase-fill is-from-right zone-${phaseZone}`}
                style={{ width: `${leftFillPct}%` }}
              />
            )}
          </div>
          <span className="hw-nudge-arrow">◀</span>
          <span className="hw-nudge-txt">&lt; NUDGE</span>
        </button>

        <div
          className={`hw-phase-center-seam ${
            phaseZone === 'sync'
              ? 'is-locked'
              : phaseZone === 'pocket'
                ? 'is-pocket'
                : phaseZone === 'warn'
                  ? 'is-warn'
                  : 'is-danger'
          }`}
          title="0.0 ms Phase Sync Center"
        />

        <button
          type="button"
          className={`hw-nudge-btn is-right ${nudgeBend === 1 ? 'is-bending' : ''}`}
          onPointerDown={(e) => startNudgePress(1, e)}
          onPointerUp={() => stopNudgeHold(true)}
          onPointerCancel={() => stopNudgeHold(false)}
          onLostPointerCapture={() => stopNudgeHold(false)}
          title="NUDGE > (Push Forward / Advance): Tap = +1.0ms (Shift = +0.5ms) • Hold = CDJ jog-bend (+2.5%)"
        >
          <div className="hw-phase-oled-bg" aria-hidden="true">
            <div className="hw-phase-ticks">
              <span />
              <span />
              <span />
            </div>
            {rightFillPct > 0 && (
              <div
                className={`hw-phase-fill is-from-left zone-${phaseZone}`}
                style={{ width: `${rightFillPct}%` }}
              />
            )}
          </div>
          <span className="hw-nudge-arrow">▶</span>
          <span className="hw-nudge-txt">NUDGE &gt;</span>
        </button>
      </div>
    </div>
  );
};
