import React, { useEffect, useRef } from 'react';
import { unifiedScheduler } from '../audio/scheduler';
import {
  getActiveBracketHarmonicRhythm,
  HARMONIC_RHYTHM_DESCRIPTIONS,
  resolveHarmonicRhythmRange,
} from '../engine/harmonicRhythm';
import type { HarmonicRhythmId, InessaCommand, InessaSnapshot, SatbVoiceKey } from '../types/state';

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

/** Crisp miniature 36x10 rhythmic/contour visual clue rendered inside each SATB key */
const SatbPatternGlyph: React.FC<{ pattern: string }> = ({ pattern }) => {
  switch (pattern) {
    case 'OFF':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-off" aria-hidden="true">
          <line x1="2" y1="5" x2="34" y2="5" strokeDasharray="2 3" strokeWidth="1.2" />
        </svg>
      );
    case 'PEDAL':
    case 'SUSTAIN':
    case 'HOLD':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="3.2" width="32" height="3.6" rx="1.6" />
        </svg>
      );
    case 'OCTAVE':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="5.8" width="3.5" height="3.2" rx="0.8" />
          <rect x="6.2" y="1.4" width="3.5" height="3.2" rx="0.8" />
          <rect x="10.4" y="5.8" width="3.5" height="3.2" rx="0.8" />
          <rect x="14.6" y="1.4" width="3.5" height="3.2" rx="0.8" />
          <rect x="18.8" y="5.8" width="3.5" height="3.2" rx="0.8" />
          <rect x="23" y="1.4" width="3.5" height="3.2" rx="0.8" />
          <rect x="27.2" y="5.8" width="3.5" height="3.2" rx="0.8" />
          <rect x="31.4" y="1.4" width="3.2" height="3.2" rx="0.8" />
        </svg>
      );
    case 'HABANERA':
      // Dotted-quarter (3) + eighth (1) + quarter (2) + quarter (2)
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="3" width="11" height="4" rx="1.2" />
          <rect x="15" y="1.8" width="3.5" height="5.2" rx="1" />
          <rect x="20.5" y="3" width="6" height="4" rx="1.2" />
          <rect x="28.2" y="3" width="6" height="4" rx="1.2" />
        </svg>
      );
    case 'OSTINATO':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="1.2" width="3.2" height="7.6" rx="0.8" />
          <rect x="6.4" y="4.8" width="3" height="4" rx="0.8" opacity="0.6" />
          <rect x="10.6" y="4.8" width="3" height="4" rx="0.8" opacity="0.6" />
          <rect x="14.8" y="1.2" width="3.2" height="7.6" rx="0.8" />
          <rect x="19.2" y="4.8" width="3" height="4" rx="0.8" opacity="0.6" />
          <rect x="23.4" y="4.8" width="3" height="4" rx="0.8" opacity="0.6" />
          <rect x="27.6" y="1.2" width="3.2" height="7.6" rx="0.8" />
          <rect x="32" y="4.8" width="2.8" height="4" rx="0.8" opacity="0.6" />
        </svg>
      );
    case 'WALK':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="6.6" width="6.8" height="2.4" rx="1" />
          <rect x="10.4" y="5" width="6.8" height="2.4" rx="1" />
          <rect x="18.8" y="3.2" width="6.8" height="2.4" rx="1" />
          <rect x="27.2" y="1.4" width="6.8" height="2.4" rx="1" />
        </svg>
      );
    case 'STRIDE':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <circle cx="5" cy="7.5" r="1.1" opacity="0.35" />
          <rect x="10" y="2.4" width="7.2" height="4.8" rx="1.2" />
          <circle cx="21" cy="7.5" r="1.1" opacity="0.35" />
          <rect x="26" y="2.4" width="7.2" height="4.8" rx="1.2" />
        </svg>
      );
    case 'PULSE':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="2.6" width="6" height="4.8" rx="1.1" />
          <rect x="10.5" y="3.2" width="6" height="3.6" rx="1.1" opacity="0.72" />
          <rect x="19" y="2.6" width="6" height="4.8" rx="1.1" />
          <rect x="27.5" y="3.2" width="6" height="3.6" rx="1.1" opacity="0.72" />
        </svg>
      );
    case 'ALBERTI':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <polyline points="2,8 7,2 12,5 17,2 22,8 27,2 32,5 35,2" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'OFFBEAT':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="6" y="2.4" width="3.5" height="5" rx="1" />
          <rect x="14.5" y="2.4" width="3.5" height="5" rx="1" />
          <rect x="23" y="2.4" width="3.5" height="5" rx="1" />
          <rect x="31" y="2.4" width="3.5" height="5" rx="1" />
        </svg>
      );
    case 'COUNTER':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="9" y="3" width="9" height="3.8" rx="1.4" />
          <rect x="22" y="1.6" width="11" height="3.8" rx="1.4" />
        </svg>
      );
    case 'TREMOLO':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <polyline points="2,7 5,2.5 8,7 11,2.5 14,7 17,2.5 20,7 23,2.5 26,7 29,2.5 32,7 34,2.5" fill="none" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'MOZART':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <polyline points="2,8 6,3 10,6 14,3 18,8 22,2 26,5.5 30,2 34,7" fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'BEETHOVEN':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <polyline points="2,8 6,5.5 10,2.5 14,8 18,5.5 22,2.5 26,8 30,5.5 34,2.5" fill="none" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'DEBUSSY':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <path d="M2,7.5 C8,1 14,1.5 19,5.5 C24,9 29,2 34,2.5" fill="none" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'WAGNER':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <path d="M2,8.5 L12,6.5 L22,4.2 L34,1.5" fill="none" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'BERLIOZ':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <polyline points="2,8 8,2 14,7.5 20,1.5 26,7 34,2" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      // CONTOUR arp wave
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <path d="M2,7.5 Q10,1 18,5 T34,2.5" fill="none" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
};

/** Crisp miniature 36x10 groove glyph for the SSL Harmonic Rhythm key */
const HarmonicRhythmGlyph: React.FC<{ rhythm: HarmonicRhythmId }> = ({ rhythm }) => {
  switch (rhythm) {
    case '1-BAR':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="3.2" width="32" height="3.6" rx="1.5" opacity="0.65" />
        </svg>
      );
    case 'CADENCE':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="3.2" width="14" height="3.6" rx="1.2" opacity="0.78" />
          <rect x="18" y="2.4" width="7.2" height="5.2" rx="1.1" />
          <rect x="26.8" y="1.6" width="7.2" height="6.8" rx="1.1" />
        </svg>
      );
    case 'PUSH &4':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="3.5" width="10.5" height="3.4" rx="1.1" opacity="0.72" />
          <rect x="14.2" y="1.8" width="10.5" height="5.4" rx="1.2" />
          <rect x="26.5" y="1.4" width="7.5" height="6.2" rx="1.2" />
        </svg>
      );
    case '3+1':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="3" width="23.5" height="4" rx="1.4" opacity="0.82" />
          <rect x="27.5" y="1.6" width="6.5" height="6.8" rx="1.2" />
        </svg>
      );
    case 'HALF-TM':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="2.2" width="32" height="5.6" rx="2.4" />
        </svg>
      );
    case '2× CHOR':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="2.4" width="14.5" height="5.2" rx="1.3" />
          <rect x="19.5" y="2.4" width="14.5" height="5.2" rx="1.3" />
        </svg>
      );
    case 'HOUSE':
      // Classic 1 · &2 · 4 syncopated stabs
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="1.6" width="5.2" height="6.8" rx="1.1" />
          <rect x="14.5" y="2.6" width="5.2" height="5.2" rx="1.1" opacity="0.82" />
          <rect x="27.5" y="1.8" width="5.5" height="6.4" rx="1.1" />
        </svg>
      );
    case 'TECHNO':
      // Accelerating 1/4 -> 1/8 -> 1/16 roll + Beat-4 Drop Breath!
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg" aria-hidden="true">
          <rect x="2" y="5.6" width="4.2" height="3.2" rx="0.8" opacity="0.65" />
          <rect x="8" y="4.6" width="3.2" height="4.2" rx="0.8" opacity="0.78" />
          <rect x="12.6" y="3.8" width="2.4" height="5.0" rx="0.7" opacity="0.86" />
          <rect x="16.2" y="3.0" width="2.0" height="5.8" rx="0.6" opacity="0.92" />
          <rect x="19.2" y="2.2" width="1.8" height="6.6" rx="0.6" />
          <rect x="21.8" y="1.6" width="1.8" height="7.2" rx="0.6" />
          <rect x="24.4" y="1.2" width="1.8" height="7.6" rx="0.6" />
          <line x1="28.5" y1="5" x2="34" y2="5" strokeDasharray="1.8 2" strokeWidth="1.2" opacity="0.45" />
        </svg>
      );
    case 'GLYPH':
      return (
        <svg viewBox="0 0 36 10" className="ssl-pat-svg is-stroke" aria-hidden="true">
          <path d="M2,7.8 C8,7.2 12,1.6 18,2.2 C24,2.8 28,7.6 34,2.0" fill="none" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
};

export const TransportStrip: React.FC<TransportStripProps> = ({
  snapshot,
  canUndo,
  onPlay,
  onStop,
  dispatch,
}) => {
  const { transport, satbPatterns, chords } = snapshot;
  const barLcdRef = useRef<HTMLSpanElement | null>(null);
  const beatLcdRef = useRef<HTMLSpanElement | null>(null);
  const subLcdRef = useRef<HTMLSpanElement | null>(null);

  // Direct hardware audio-crystal LCD clock during playback (0 React renders for 16th-note subtick updates!)
  useEffect(() => {
    if (!transport.playing) {
      if (barLcdRef.current) barLcdRef.current.textContent = pad3(transport.bar);
      if (beatLcdRef.current) beatLcdRef.current.textContent = String(transport.beat);
      if (subLcdRef.current) subLcdRef.current.textContent = pad2(transport.subTick);
      return;
    }

    let rafId = 0;
    let lastBar = -1;
    let lastBeat = -1;
    let lastSub = -1;

    const syncLcd = () => {
      const pos = unifiedScheduler.getLivePlayheadBarPos();
      if (pos !== null) {
        const barIdx = Math.floor(pos);
        const sub16 = Math.max(0, Math.min(15, Math.floor((pos - barIdx) * 16)));
        const barNum = barIdx + 1;
        const beatNum = (sub16 >> 2) + 1;
        const subNum = (sub16 & 3) * 25;

        if (barNum !== lastBar && barLcdRef.current) {
          barLcdRef.current.textContent = pad3(barNum);
          lastBar = barNum;
        }
        if (beatNum !== lastBeat && beatLcdRef.current) {
          beatLcdRef.current.textContent = String(beatNum);
          lastBeat = beatNum;
        }
        if (subNum !== lastSub && subLcdRef.current) {
          subLcdRef.current.textContent = pad2(subNum);
          lastSub = subNum;
        }
      }
      rafId = window.requestAnimationFrame(syncLcd);
    };

    rafId = window.requestAnimationFrame(syncLcd);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [transport.playing, transport.bar, transport.beat, transport.subTick]);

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
    <div className="ssl-console-bar" aria-label="SSL Transport, 4-Voice SATB Patterns, and Compose Console">
      {/* SECTION 1: AUTHENTIC SSL FROSTED-WHITE BACKLIT TRANSPORT CLUSTER (◄◄  ►►  ■  ▶  ●) */}
      <div className="ssl-section ssl-transport-cluster">
        <button
          type="button"
          className="ssl-cap ssl-cap-nav"
          onClick={() => dispatch({ type: 'SCRUB_BAR', delta: -1 })}
          title="Rewind / Previous Bar"
          aria-label="Previous Bar"
        >
          <svg viewBox="0 0 18 14" className="ssl-cap-svg" aria-hidden="true">
            <polygon points="9,2 2,7 9,12" />
            <polygon points="16,2 9,7 16,12" />
          </svg>
        </button>

        <button
          type="button"
          className="ssl-cap ssl-cap-nav"
          onClick={() => dispatch({ type: 'SCRUB_BAR', delta: 1 })}
          title="Forward / Next Bar"
          aria-label="Next Bar"
        >
          <svg viewBox="0 0 18 14" className="ssl-cap-svg" aria-hidden="true">
            <polygon points="2,2 9,7 2,12" />
            <polygon points="9,2 16,7 9,12" />
          </svg>
        </button>

        <button
          type="button"
          className={`ssl-cap ssl-cap-stop ${!transport.playing ? 'is-stopped' : ''}`}
          onClick={onStop}
          title="Stop & Reset Bar (Spacebar)"
          aria-label="Stop"
        >
          <svg viewBox="0 0 14 14" className="ssl-cap-svg" aria-hidden="true">
            <rect x="3" y="3" width="8" height="8" rx="0.6" />
          </svg>
        </button>

        <button
          type="button"
          className={`ssl-cap ssl-cap-play ${transport.playing ? 'is-playing' : ''}`}
          onClick={onPlay}
          title="Play (Spacebar)"
          aria-label="Play"
        >
          <svg viewBox="0 0 14 14" className="ssl-cap-svg" aria-hidden="true">
            <polygon points="3.5,2 12,7 3.5,12" />
          </svg>
        </button>

        <button
          type="button"
          className={`ssl-cap ssl-cap-rec ${transport.recording ? 'is-armed' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_REC' })}
          title="Record Arm"
          aria-label="Record Arm"
        >
          <svg viewBox="0 0 14 14" className="ssl-cap-svg is-rec-dot" aria-hidden="true">
            <circle cx="7" cy="7" r="4.2" />
          </svg>
        </button>

        <div className="ssl-vsep" />

        <button
          type="button"
          className={`ssl-key ssl-undo ${canUndo ? 'is-ready' : 'is-empty'}`}
          onClick={() => dispatch({ type: 'UNDO' })}
          disabled={!canUndo}
          title="Undo last edit (Cmd/Ctrl+Z)"
        >
          UNDO
        </button>
      </div>

      {/* SECTION 2: RECESSED GLASS TIME/BAR LCD */}
      <div className="ssl-lcd-well">
        <div className="ssl-lcd-glass">
          <span ref={barLcdRef} className="lcd-bar">{pad3(transport.bar)}</span>
          <span className="lcd-sep">.</span>
          <span ref={beatLcdRef} className="lcd-beat">{transport.beat}</span>
          <span className="lcd-sep">.</span>
          <span ref={subLcdRef} className="lcd-sub">{pad2(transport.subTick)}</span>
        </div>
      </div>

      {/* SECTION 3: HARMONIC RHYTHM (HR) + 4-VOICE SATB CONSOLE + BRIGHT GRAPHICAL COMPOSE MODULE */}
      <div className="ssl-section ssl-satb-deck" aria-label="Harmonic Rhythm & 4-Voice SATB Register Pattern Console">
        {(() => {
          const activeRhythm = getActiveBracketHarmonicRhythm(snapshot);
          const isHot = activeRhythm !== '1-BAR';
          const { startBar, endBar, isSubBracket } = resolveHarmonicRhythmRange(snapshot);
          const scopeLabel = isSubBracket
            ? `Bracket Bars ${startBar + 1}–${endBar}`
            : `All ${chords.bars.length} Bars`;
          return (
            <div
              className={`ssl-satb-key voice-hr ${isHot ? 'is-pattern-hot' : ''}`}
              onContextMenu={(e) => {
                e.preventDefault();
                dispatch({ type: 'RESET_HARMONIC_RHYTHM' });
              }}
            >
              <div className="ssl-satb-top">
                <button
                  type="button"
                  className={`ssl-satb-led ${isHot ? 'is-on' : 'is-off'}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'RESET_HARMONIC_RHYTHM' });
                  }}
                  title={
                    isHot
                      ? `Reset Harmonic Rhythm on ${scopeLabel} back to 1-BAR (original chords)`
                      : `Harmonic Rhythm (${scopeLabel}): 1-BAR default`
                  }
                  aria-label="Reset Harmonic Rhythm to 1-BAR"
                />
                <span className="ssl-satb-code">HR</span>
                <span className="ssl-pat-glyph-wrap" title={`Harmonic Rhythm (${scopeLabel}): ${activeRhythm}`}>
                  <HarmonicRhythmGlyph rhythm={activeRhythm} />
                </span>
              </div>
              <button
                type="button"
                className="ssl-satb-pattern-btn"
                onClick={() => dispatch({ type: 'CYCLE_HARMONIC_RHYTHM' })}
                title={`Harmonic Rhythm [${scopeLabel}]: ${activeRhythm} — ${HARMONIC_RHYTHM_DESCRIPTIONS[activeRhythm]} (Click to cycle · Right-click or LED to reset to 1-BAR · Undoable)`}
              >
                {activeRhythm}
              </button>
            </div>
          );
        })()}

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
                <span className="ssl-pat-glyph-wrap" title={`${item.fullName} Rhythm: ${item.pattern}`}>
                  <SatbPatternGlyph pattern={item.pattern} />
                </span>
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

        {/* HALF-SIZED SATB FULL OFF / RESTORE KEY (matches bottom ↺ RESET PAT colorway) */}
        {(() => {
          const allSatbOff =
            satbPatterns.bass === 'OFF' &&
            satbPatterns.tenor === 'OFF' &&
            satbPatterns.alto === 'OFF' &&
            satbPatterns.soprano === 'OFF';
          return (
            <button
              type="button"
              className={`ssl-satb-off-btn ${allSatbOff ? 'is-all-off' : 'is-lit'}`}
              onClick={() => dispatch({ type: 'TOGGLE_SATB_ALL_OFF' })}
              title={
                allSatbOff
                  ? 'All SATB voices are OFF — click to restore B/T/A/S back to PEDAL/SUSTAIN/SUSTAIN/HOLD'
                  : 'SATB Full OFF — mute Bass, Tenor, Alto & Soprano voices at once (click again to restore)'
              }
            >
              <span>SATB</span>
              <span>{allSatbOff ? 'ON' : 'OFF'}</span>
            </button>
          );
        })()}

        {/* BRIGHT GRAPHICAL COMPOSE MODULE (aligned dead-flush with Screen C above!) */}
        {(() => {
          const performLocked = transport.playing && !snapshot.interaction.stepArmed;
          const totalBars = chords.bars.length;
          const writtenBars = chords.bars.reduce(
            (acc, b) => acc + (b.voicingMidi.length > 0 || (b.noteEvents?.length ?? 0) > 0 ? 1 : 0),
            0
          );
          const isSubLoop =
            transport.loopEnabled && (transport.loopStart > 0 || transport.loopEnd < totalBars);
          const autoTip = performLocked
            ? 'Perform Lock active (● ARM is OFF while playing) — turn ● ARM ON or stop playback to use Smart AUTO'
            : isSubLoop
              ? `SMART AUTO (Loop Bracket ${transport.loopStart + 1}–${transport.loopEnd}): Punch-in regenerate ONLY inside loop bracket, preserving outside bars (Undoable)`
              : writtenBars > 0 && writtenBars < totalBars
                ? `SMART AUTO (Co-Composer): Fill ONLY the ${totalBars - writtenBars} empty bars, preserving your ${writtenBars} composed bar(s) (Undoable)`
                : 'SMART AUTO: Generate a brand-new strictly voice-led 16-bar progression (Undoable)';
          const freshTip = performLocked
            ? 'Perform Lock active (● ARM is OFF while playing) — turn ● ARM ON or stop playback to clear deck'
            : 'FRESH: Reset board to a blank 16-bar roll on Bar 1 and wake the Compose Assistant (Undoable)';

          return (
            <div
              className={`ssl-compose-box ${snapshot.interaction.composeAssistActive ? 'is-assistant-live' : ''}`}
              aria-label="Compose Fresh or Smart Auto MIDI Progression"
            >
              <div className="ssl-compose-head">
                <svg viewBox="0 0 14 14" className="ssl-compose-icon" aria-hidden="true">
                  <path d="M7 1 L8.5 5.2 L13 6.8 L8.5 8.4 L7 13 L5.5 8.4 L1 6.8 L5.5 5.2 Z" />
                </svg>
                <span>COMPOSE ASSISTANT</span>
              </div>
              <div className="ssl-compose-btns">
                <button
                  type="button"
                  className="ssl-compose-sub is-fresh"
                  disabled={performLocked}
                  onClick={() => dispatch({ type: 'COMPOSE_FRESH' })}
                  title={freshTip}
                >
                  FRESH
                </button>
                <button
                  type="button"
                  className="ssl-compose-sub is-auto"
                  disabled={performLocked}
                  onClick={() => dispatch({ type: 'COMPOSE_AUTO' })}
                  title={autoTip}
                >
                  AUTO
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
