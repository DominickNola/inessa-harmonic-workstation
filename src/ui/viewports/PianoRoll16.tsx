import React, { useEffect, useRef } from 'react';
import { COMPOSER_PROFILES, projectArpPattern16 } from '../../engine/arpEngine';
import { getGlyphMeta } from '../../engine/contourTable';
import { midiToNoteName } from '../../engine/harmonyLut';
import type { ArpRate, InessaCommand, InessaSnapshot } from '../../types/state';

interface PianoRoll16Props {
  snapshot: InessaSnapshot;
  dispatch: (cmd: InessaCommand) => void;
}

const MIN_MIDI = 24; // C1
const MAX_MIDI = 84; // C6 (covers C1-C5 + upper arp/soprano)
const TOTAL_NOTES = MAX_MIDI - MIN_MIDI + 1;
const KEYBOARD_W = 36;
const HEADER_H = 18;

const VOICE_COLORS = [
  '#38bdf8', // Bass (cyan-blue)
  '#818cf8', // Tenor (indigo)
  '#c084fc', // Alto (violet)
  '#22d3ee', // Soprano (bright cyan)
  '#f59e0b', // Extension / 5th voice (amber)
];

function isBlackKey(midi: number): boolean {
  const pc = midi % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

const ARP_RATES: readonly ArpRate[] = ['1/8', '1/16', '1/32'];
const RATE_DIVS = [0.5, 1, 2] as const;

export const PianoRoll16: React.FC<PianoRoll16Props> = ({ snapshot, dispatch }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const showArpOverlay = snapshot.interaction.railMode === 'ARP' && snapshot.arp.active;

  const activeBar = snapshot.chords.bars[snapshot.transport.step] ?? snapshot.chords.bars[0];
  const arpGlyph = getGlyphMeta(snapshot.arp.glyphId);
  const disGlyph = getGlyphMeta(snapshot.modMatrix.dissonance.glyphId);
  const chordGlyph = getGlyphMeta(snapshot.chords.glyphId);

  // Strict performance constraint: redraw ONLY on state/note mutation or playhead tick
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(140, Math.floor(rect.height));

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // OLED Deep Background
    ctx.fillStyle = '#090e17';
    ctx.fillRect(0, 0, w, h);

    const gridW = w - KEYBOARD_W;
    const gridH = h - HEADER_H;
    const colW = gridW / 16;

    // 1. Vertical Piano Keyboard Reference (C1–C5+)
    const rowH = gridH / TOTAL_NOTES;
    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      const y = HEADER_H + (MAX_MIDI - m) * rowH;
      const black = isBlackKey(m);

      // Subtle pitch row guide
      ctx.fillStyle = black ? 'rgba(6, 10, 18, 0.55)' : 'rgba(20, 30, 48, 0.28)';
      ctx.fillRect(KEYBOARD_W, y, gridW, Math.max(1, rowH));

      // Octave C line
      if (m % 12 === 0) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.fillRect(KEYBOARD_W, y + rowH - 0.8, gridW, 0.8);
      }

      // Keyboard key graphic
      ctx.fillStyle = black ? '#111622' : '#d6deec';
      ctx.fillRect(0, y, black ? KEYBOARD_W * 0.62 : KEYBOARD_W - 2, Math.max(1, rowH - 0.25));

      if (m % 12 === 0) {
        ctx.fillStyle = '#0b101a';
        ctx.font = '600 8px "JetBrains Mono", monospace';
        ctx.fillText(`C${Math.floor(m / 12) - 1}`, 18, y + rowH + 1);
      }
    }

    // 2. Column Headers & Vertical Bar Dividers (1..16)
    ctx.fillStyle = '#0d1421';
    ctx.fillRect(0, 0, w, HEADER_H);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;

    for (let i = 0; i < 16; i++) {
      const x = KEYBOARD_W + i * colW;
      const isPlayCol = snapshot.transport.playing && snapshot.transport.step === i;
      const isCursorCol = snapshot.interaction.writeCursorBar === i;

      if (isPlayCol) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.fillRect(x, HEADER_H, colW, gridH);
      } else if (isCursorCol) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
        ctx.fillRect(x, HEADER_H, colW, gridH);
      }

      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(148, 163, 184, 0.28)' : 'rgba(148, 163, 184, 0.10)';
      ctx.stroke();

      // Bar number & Roman numeral label
      const barSlot = snapshot.chords.bars[i];
      const label = showArpOverlay ? `${i + 1}` : `${i + 1} ${barSlot.roman}`;
      const fontSize = label.length >= 6 ? 7.5 : 8.5;
      ctx.font = `${isCursorCol ? 700 : 500} ${fontSize}px "JetBrains Mono", monospace`;
      ctx.fillStyle = isPlayCol ? '#38bdf8' : isCursorCol ? '#fbbf24' : '#7c8da6';
      ctx.fillText(label, x + 2.5, 12, Math.max(12, colW - 4));
    }

    // 3A. ARP PATTERN MODE (16 Glowing Steps)
    if (showArpOverlay) {
      const pattern = projectArpPattern16(
        snapshot.chords.voicingMidi,
        snapshot.arp.composer,
        snapshot.arp.glyphId,
        snapshot.modMatrix.spread.effective,
        snapshot.modMatrix.dissonance.effective
      );

      for (let i = 0; i < 16; i++) {
        const pt = pattern[i];
        if (pt.midi === null) continue;
        const clampedMidi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, pt.midi));
        const x = KEYBOARD_W + i * colW + 2;
        const y = HEADER_H + (MAX_MIDI - clampedMidi) * rowH;
        const noteW = Math.max(4, (colW - 4) * snapshot.arp.gate);
        const noteH = Math.max(5, rowH * 2.1);
        const isCurrentStep = snapshot.transport.playing && snapshot.arp.stepIdx === i;

        ctx.save();
        ctx.shadowColor = isCurrentStep ? '#fef08a' : '#c084fc';
        ctx.shadowBlur = isCurrentStep ? 14 : 8;
        ctx.fillStyle = isCurrentStep ? '#fde047' : '#d8b4fe';
        ctx.fillRect(x, y - noteH * 0.3, noteW, noteH);
        ctx.restore();
      }
    } else {
      // 3B. 16-BAR CHORD & SATB VOICING ROLL
      const durRatio = Math.max(0.2, snapshot.modMatrix.duration.effective);
      for (let b = 0; b < 16; b++) {
        const slot = snapshot.chords.bars[b];
        const x = KEYBOARD_W + b * colW + 1.5;
        const noteW = Math.max(6, (colW - 3) * Math.min(0.96, durRatio + 0.14));
        const isCurrentBar = snapshot.transport.step === b;

        for (let v = 0; v < slot.voicingMidi.length; v++) {
          const midi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, slot.voicingMidi[v]));
          const y = HEADER_H + (MAX_MIDI - midi) * rowH;
          const noteH = Math.max(4.5, rowH * 1.9);
          const color = VOICE_COLORS[Math.min(v, VOICE_COLORS.length - 1)];

          ctx.save();
          ctx.fillStyle = color;
          ctx.globalAlpha = isCurrentBar ? 0.96 : 0.72;
          if (isCurrentBar) {
            ctx.shadowColor = color;
            ctx.shadowBlur = 8;
          }
          ctx.fillRect(x, y - noteH * 0.25, noteW, noteH);
          ctx.restore();
        }
      }
    }

    // 4. Active Playhead Line
    if (snapshot.transport.playing) {
      const fracBar =
        snapshot.transport.step +
        (snapshot.transport.beat - 1) / 4 +
        snapshot.transport.subTick / 400;
      const px = showArpOverlay
        ? KEYBOARD_W + snapshot.arp.stepIdx * colW + colW * 0.5
        : KEYBOARD_W + fracBar * colW;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, HEADER_H);
      ctx.lineTo(px, h);
      ctx.stroke();
    }

    ctx.restore();
  }, [snapshot, showArpOverlay]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - KEYBOARD_W;
    if (x < 0) return;
    const colW = (rect.width - KEYBOARD_W) / 16;
    const barIdx = Math.max(0, Math.min(15, Math.floor(x / colW)));
    dispatch({ type: 'SET_WRITE_CURSOR', barIdx });
  };

  return (
    <div className="oled-roll-layout">
      {/* Left Inline Control Wing (Zero nested menus) */}
      <aside className="oled-side-panel">
        <div className="oled-panel-head">
          <span>{showArpOverlay ? 'ARP LAYER • ACTIVE' : 'INDEPENDENT CLOCKS'}</span>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">LAYERS</span>
          <div className="oled-mini-group">
            <button
              type="button"
              className={`oled-mini-btn ${snapshot.chords.active ? 'is-cyan' : ''}`}
              onClick={() => dispatch({ type: 'TOGGLE_CHORDS_ACTIVE' })}
              title="Toggle Block Chords On/Off"
            >
              CHD {snapshot.chords.active ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              className={`oled-mini-btn ${snapshot.arp.active ? 'is-amber' : ''}`}
              onClick={() => dispatch({ type: 'TOGGLE_ARP_ACTIVE' })}
              title="Toggle Arpeggiator On/Off"
            >
              ARP {snapshot.arp.active ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">COMP</span>
          <button
            type="button"
            className={`oled-mini-btn ${snapshot.arp.composer !== 'CONTOUR' ? 'is-amber' : ''}`}
            onClick={() => dispatch({ type: 'CYCLE_ARP_COMPOSER' })}
            title={COMPOSER_PROFILES[snapshot.arp.composer].technique}
          >
            {snapshot.arp.composer}
          </button>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">DBASS</span>
          <button
            type="button"
            className={`oled-mini-btn ${snapshot.chords.doubleBass !== 'OFF' ? 'is-cyan' : ''}`}
            onClick={() => dispatch({ type: 'CYCLE_DOUBLE_BASS' })}
            title="Cycle Double Bass: OFF -> 8VB (Octave Piano Bass) -> ARCO (Bowed Contrabass)"
          >
            {snapshot.chords.doubleBass}
          </button>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">RATE</span>
          <div className="oled-mini-group">
            {ARP_RATES.map((r) => (
              <button
                key={r}
                type="button"
                className={`oled-mini-btn ${snapshot.arp.rate === r ? 'is-cyan' : ''}`}
                onClick={() => dispatch({ type: 'SET_ARP_PARAMS', rate: r })}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">GATE</span>
          <button
            type="button"
            className="oled-mini-btn"
            onClick={() =>
              dispatch({
                type: 'SET_ARP_PARAMS',
                gate: snapshot.arp.gate >= 0.9 ? 0.35 : Math.round((snapshot.arp.gate + 0.15) * 100) / 100,
              })
            }
          >
            {Math.round(snapshot.arp.gate * 100)}%
          </button>
        </div>

        <div className="oled-divider" />

        <div className="oled-inline-row">
          <span className="oled-k">CHD CLK</span>
          <div className="oled-mini-group">
            {RATE_DIVS.map((d) => (
              <button
                key={d}
                type="button"
                className={`oled-mini-btn ${snapshot.chords.rateDiv === d ? 'is-cyan' : ''}`}
                onClick={() => dispatch({ type: 'SET_MOD_RATE', dest: 'chords', rateDiv: d })}
              >
                {d}x
              </button>
            ))}
          </div>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">DIS CLK</span>
          <div className="oled-mini-group">
            {RATE_DIVS.map((d) => (
              <button
                key={d}
                type="button"
                className={`oled-mini-btn ${snapshot.modMatrix.dissonance.rateDiv === d ? 'is-amber' : ''}`}
                onClick={() => dispatch({ type: 'SET_MOD_RATE', dest: 'dissonance', rateDiv: d })}
              >
                {d}x
              </button>
            ))}
          </div>
        </div>

        <div className="oled-micro-stat">
          <span>CHD: G{snapshot.chords.glyphId} {chordGlyph?.shortLabel}</span>
          <span>ARP: G{snapshot.arp.glyphId} {arpGlyph?.shortLabel}</span>
          <span>DIS: {disGlyph ? `G${disGlyph.id} ${disGlyph.shortLabel}` : 'STATIC'}</span>
        </div>
      </aside>

      {/* Main 16-Bar Piano Roll / Arp Pattern Canvas */}
      <div className="oled-canvas-center">
        <canvas
          ref={canvasRef}
          className="oled-roll-canvas"
          onClick={handleCanvasClick}
          title="Click any bar (1-16) to move the Write Cursor"
        />
      </div>

      {/* Right Live Voice-Leading & ICV Audit Wing */}
      <aside className="oled-side-panel is-right">
        <div className="oled-panel-head">
          <span>HARMONIC AUDIT • BAR {activeBar.barIdx + 1}</span>
        </div>

        <div className="oled-audit-roman">
          <span className="audit-sym">{activeBar.roman}</span>
          <span className="audit-fn">{activeBar.functionTag}</span>
        </div>

        <div className="oled-audit-notes">
          {activeBar.voicingMidi.map((m, idx) => (
            <span key={idx} className="audit-note-chip" style={{ borderColor: VOICE_COLORS[Math.min(idx, 4)] }}>
              {midiToNoteName(m)}
            </span>
          ))}
        </div>

        <div className="oled-audit-badges">
          <span className="audit-badge is-icv">ICV {activeBar.icv}</span>
          <span className={`audit-badge ${activeBar.parallelClean ? 'is-clean' : 'is-warn'}`}>
            {activeBar.parallelClean ? '✓ 0 PARALLELS' : '⚠ PARALLEL'}
          </span>
        </div>

        <p className="oled-audit-text">{activeBar.auditText}</p>
      </aside>
    </div>
  );
};
