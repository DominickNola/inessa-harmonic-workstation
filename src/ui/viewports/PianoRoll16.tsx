import React, { useEffect, useRef, useState } from 'react';
import { COMPOSER_PROFILES, projectArpPattern16 } from '../../engine/arpEngine';
import { getGlyphMeta } from '../../engine/contourTable';
import {
  DEGREE_TEMPLATES,
  getDegreeColorFamily,
  getHarmonicColorFamily,
  getPrimaryNextEdges,
  HARMONIC_COLOR_HEX,
  midiToNoteName,
  NOTE_NAMES,
} from '../../engine/harmonyLut';
import {
  computeMelodySwellNorm,
  encodeDynamicLevel,
  MelodyRoleCode,
  projectMelodyBarEvents,
} from '../../engine/melodyEngine';
import { durationRatioToSixteenths } from '../../engine/satbRhythms';
import type { ArpRate, InessaCommand, InessaSnapshot } from '../../types/state';

interface PianoRoll16Props {
  snapshot: InessaSnapshot;
  dispatch: (cmd: InessaCommand) => void;
}

const MIN_MIDI = 24; // C1
const MAX_MIDI = 91; // G6 (covers C1-C5 SATB + upper Composer Melody lead line)
const TOTAL_NOTES = MAX_MIDI - MIN_MIDI + 1;
const KEYBOARD_W = 36;
const LOOP_RAIL_H = 12;
const BAR_HEADER_H = 16;
const HEADER_H = LOOP_RAIL_H + BAR_HEADER_H;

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

type LoopDragMode = 'start' | 'end' | 'move';

export const PianoRoll16: React.FC<PianoRoll16Props> = ({ snapshot, dispatch }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loopDragRef = useRef<{
    pointerId: number;
    mode: LoopDragMode;
    startClientX: number;
    initLoopStart: number;
    initLoopEnd: number;
    colW: number;
  } | null>(null);
  const [canvasCursor, setCanvasCursor] = useState<'pointer' | 'ew-resize' | 'grab' | 'grabbing'>('pointer');
  const showArpOverlay = snapshot.interaction.railMode === 'ARP' && snapshot.arp.active;

  const totalBars = snapshot.chords.bars.length;
  const focusBarIdx = snapshot.transport.playing
    ? snapshot.transport.step
    : snapshot.interaction.writeCursorBar;
  const pageIdx = Math.floor(Math.max(0, Math.min(totalBars - 1, focusBarIdx)) / 16);
  const pageStart = pageIdx * 16;
  const pageEnd = Math.min(totalBars, pageStart + 16);
  const totalPages = Math.max(1, Math.ceil(totalBars / 16));

  const activeBar = snapshot.chords.bars[focusBarIdx] ?? snapshot.chords.bars[0];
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

    // 1. Vertical Piano Keyboard Reference (C1–C6)
    const rowH = gridH / TOTAL_NOTES;
    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      const y = HEADER_H + (MAX_MIDI - m) * rowH;
      const black = isBlackKey(m);

      ctx.fillStyle = black ? 'rgba(6, 10, 18, 0.55)' : 'rgba(20, 30, 48, 0.28)';
      ctx.fillRect(KEYBOARD_W, y, gridW, Math.max(1, rowH));

      if (m % 12 === 0) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.fillRect(KEYBOARD_W, y + rowH - 0.8, gridW, 0.8);
      }

      ctx.fillStyle = black ? '#111622' : '#d6deec';
      ctx.fillRect(0, y, black ? KEYBOARD_W * 0.62 : KEYBOARD_W - 2, Math.max(1, rowH - 0.25));

      if (m % 12 === 0) {
        ctx.fillStyle = '#0b101a';
        ctx.font = '600 8px "JetBrains Mono", monospace';
        ctx.fillText(`C${Math.floor(m / 12) - 1}`, 18, y + rowH + 1);
      }
    }

    // 2A. Top Loop Brace & Draggable Left/Right Loop Triangles (y: 0..LOOP_RAIL_H)
    const loopEnabled = snapshot.transport.loopEnabled;
    const loopStart = Math.max(0, Math.min(totalBars - 1, snapshot.transport.loopStart));
    const loopEnd = Math.max(loopStart + 1, Math.min(totalBars, snapshot.transport.loopEnd));

    ctx.fillStyle = '#070b13';
    ctx.fillRect(0, 0, w, LOOP_RAIL_H);
    ctx.fillStyle = '#0d1421';
    ctx.fillRect(0, LOOP_RAIL_H, w, BAR_HEADER_H);

    // Subtle divider between Loop Rail and Bar Numbers
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, LOOP_RAIL_H + 0.5);
    ctx.lineTo(w, LOOP_RAIL_H + 0.5);
    ctx.stroke();

    // Left corner clickable LOOP toggle badge (x: 0..KEYBOARD_W)
    ctx.save();
    ctx.fillStyle = loopEnabled ? 'rgba(245, 158, 11, 0.24)' : 'rgba(51, 65, 85, 0.35)';
    ctx.fillRect(1, 1, KEYBOARD_W - 2, LOOP_RAIL_H - 2);
    ctx.font = '800 7px "JetBrains Mono", monospace';
    ctx.fillStyle = loopEnabled ? '#fbbf24' : '#64748b';
    ctx.fillText('LOOP', 6, 8.8);
    ctx.restore();

    if (!showArpOverlay) {
      const visStartBar = Math.max(pageStart, loopStart);
      const visEndBar = Math.min(pageStart + 16, loopEnd);
      if (visEndBar > visStartBar) {
        const lx = KEYBOARD_W + (visStartBar - pageStart) * colW;
        const rx = KEYBOARD_W + (visEndBar - pageStart) * colW;
        const braceW = Math.max(4, rx - lx);

        ctx.save();
        // Horizontal Loop Brace fill + top/bottom rails
        ctx.fillStyle = loopEnabled
          ? 'rgba(245, 158, 11, 0.26)'
          : 'rgba(100, 116, 139, 0.2)';
        ctx.fillRect(lx, 1, braceW, LOOP_RAIL_H - 2);

        ctx.fillStyle = loopEnabled ? '#fbbf24' : '#64748b';
        ctx.fillRect(lx, 1, braceW, 1.8);
        ctx.fillRect(lx, LOOP_RAIL_H - 2.2, braceW, 1.2);

        // Left Loop Triangle Flag (◣ pointing right/inward at loopStart)
        if (loopStart >= pageStart && loopStart < pageStart + 16) {
          ctx.shadowColor = loopEnabled ? '#f59e0b' : 'transparent';
          ctx.shadowBlur = loopEnabled ? 6 : 0;
          ctx.fillStyle = loopEnabled ? '#fef08a' : '#94a3b8';
          ctx.beginPath();
          ctx.moveTo(lx, 1);
          ctx.lineTo(lx + 10, 1);
          ctx.lineTo(lx, LOOP_RAIL_H - 1);
          ctx.closePath();
          ctx.fill();
        }

        // Right Loop Triangle Flag (◢ pointing left/inward at loopEnd)
        if (loopEnd > pageStart && loopEnd <= pageStart + 16) {
          ctx.shadowColor = loopEnabled ? '#f59e0b' : 'transparent';
          ctx.shadowBlur = loopEnabled ? 6 : 0;
          ctx.fillStyle = loopEnabled ? '#fef08a' : '#94a3b8';
          ctx.beginPath();
          ctx.moveTo(rx, 1);
          ctx.lineTo(rx - 10, 1);
          ctx.lineTo(rx, LOOP_RAIL_H - 1);
          ctx.closePath();
          ctx.fill();
        }

        // Centered loop span readout inside brace when wide enough
        if (braceW >= 54) {
          ctx.shadowBlur = 0;
          ctx.font = '700 7px "JetBrains Mono", monospace';
          ctx.fillStyle = loopEnabled ? '#fef3c7' : '#94a3b8';
          const spanLabel = `${loopStart + 1}–${loopEnd}`;
          const tw = ctx.measureText(spanLabel).width;
          ctx.fillText(spanLabel, lx + (braceW - tw) * 0.5, 8.8);
        }
        ctx.restore();
      }
    }

    // 2B. Column Headers & Vertical Bar Dividers for active 16-bar page (y: LOOP_RAIL_H..HEADER_H)
    for (let i = 0; i < 16; i++) {
      const barNum = pageStart + i;
      const x = KEYBOARD_W + i * colW;
      const hasBar = barNum < totalBars;
      const isCursorCol = !showArpOverlay && snapshot.interaction.writeCursorBar === barNum;
      const isPlayCol =
        !showArpOverlay &&
        hasBar &&
        snapshot.transport.step === barNum &&
        (snapshot.transport.playing || snapshot.transport.step !== snapshot.interaction.writeCursorBar);
      const isOutsideLoop =
        !showArpOverlay && loopEnabled && hasBar && (barNum < loopStart || barNum >= loopEnd);
      const assistGlow = snapshot.interaction.composeAssistActive;

      if (!hasBar) {
        ctx.fillStyle = 'rgba(4, 7, 13, 0.55)';
        ctx.fillRect(x, HEADER_H, colW, gridH);
      } else {
        if (isCursorCol) {
          // Illuminated column wash for the armed edit bar
          ctx.fillStyle = assistGlow ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.12)';
          ctx.fillRect(x, HEADER_H, colW, gridH);
        }
        if (isPlayCol) {
          // Live moving functional-tension gradient shell tracking each played/jammed chord (leaves armed bar title untouched!)
          const playSlot = snapshot.chords.bars[barNum];
          const playFn = playSlot && playSlot.voicingMidi.length > 0
            ? HARMONIC_COLOR_HEX[getHarmonicColorFamily(playSlot.functionTag)]
            : null;
          const shellRgb = playFn ? playFn.rgb : '56, 189, 248';
          const grad = ctx.createLinearGradient(x, HEADER_H, x, h);
          grad.addColorStop(0, `rgba(${shellRgb}, 0.34)`);
          grad.addColorStop(0.55, `rgba(${shellRgb}, 0.16)`);
          grad.addColorStop(1, `rgba(${shellRgb}, 0.05)`);
          ctx.fillStyle = grad;
          ctx.fillRect(x, HEADER_H, colW, gridH);
          // Crisp luminous shell rim
          ctx.save();
          ctx.strokeStyle = `rgba(${shellRgb}, 0.80)`;
          ctx.lineWidth = 1.25;
          ctx.strokeRect(x + 0.6, HEADER_H + 0.6, colW - 1.2, gridH - 1.2);
          ctx.restore();
        }
      }

      if (isOutsideLoop) {
        // Subtle shadow veil outside the active loop region so the loop spotlight pops!
        ctx.fillStyle = 'rgba(2, 5, 10, 0.42)';
        ctx.fillRect(x, LOOP_RAIL_H, colW, BAR_HEADER_H + gridH);
      }

      ctx.beginPath();
      ctx.moveTo(x, LOOP_RAIL_H);
      ctx.lineTo(x, h);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(148, 163, 184, 0.28)' : 'rgba(148, 163, 184, 0.10)';
      ctx.stroke();

      if (hasBar && isCursorCol) {
        // Glowing left & right column locator borders
        ctx.save();
        ctx.strokeStyle = assistGlow ? 'rgba(52, 211, 153, 0.65)' : 'rgba(251, 191, 36, 0.65)';
        ctx.lineWidth = 1.25;
        ctx.strokeRect(x + 0.6, HEADER_H + 0.5, colW - 1.2, gridH - 1);

        // Bright backlit hardware locator pill on the bar header number!
        ctx.shadowColor = assistGlow ? '#10b981' : '#f59e0b';
        ctx.shadowBlur = 10;
        ctx.fillStyle = assistGlow ? '#34d399' : '#fbbf24';
        ctx.fillRect(x + 1, LOOP_RAIL_H + 1, Math.max(8, colW - 2), BAR_HEADER_H - 2);
        // Ultra-bright top highlight strip
        ctx.shadowBlur = 0;
        ctx.fillStyle = assistGlow ? '#d1fae5' : '#fef3c7';
        ctx.fillRect(x + 1, LOOP_RAIL_H + 1, Math.max(8, colW - 2), 2);
        ctx.restore();
      }

      if (hasBar) {
        const barSlot = snapshot.chords.bars[barNum];
        const hasNotes = barSlot.voicingMidi.length > 0 || (barSlot.noteEvents?.length ?? 0) > 0;
        const label = showArpOverlay ? `${i + 1}` : hasNotes ? `${barNum + 1} ${barSlot.roman}` : `${barNum + 1}`;
        const fontSize = label.length >= 6 ? 7.5 : 8.5;
        const barColor =
          hasNotes && !showArpOverlay
            ? HARMONIC_COLOR_HEX[getHarmonicColorFamily(barSlot.functionTag)].bright
            : '#7c8da6';
        // Subtle functional tension hairline along bottom of populated bar header
        if (hasNotes && !showArpOverlay && !isCursorCol && !isOutsideLoop) {
          ctx.fillStyle = barColor;
          ctx.globalAlpha = isPlayCol ? 0.95 : 0.45;
          ctx.fillRect(x + 2, HEADER_H - 2, Math.max(6, colW - 4), 1.5);
          ctx.globalAlpha = 1;
        }
        ctx.font = `${isCursorCol || isPlayCol ? 800 : 600} ${fontSize}px "JetBrains Mono", monospace`;
        ctx.fillStyle = isCursorCol
          ? '#041218'
          : isOutsideLoop
            ? '#475569'
            : isPlayCol
              ? '#ffffff'
              : hasNotes && !showArpOverlay
                ? barColor
                : '#7c8da6';
        ctx.fillText(label, x + 3, LOOP_RAIL_H + 11.5, Math.max(12, colW - 5));
      }
    }

    // Crisp vertical gold loop boundary markers down the grid when loop is narrower than full song
    if (!showArpOverlay && loopEnabled && (loopStart > 0 || loopEnd < totalBars)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      if (loopStart >= pageStart && loopStart < pageStart + 16) {
        const lx = KEYBOARD_W + (loopStart - pageStart) * colW;
        ctx.beginPath();
        ctx.moveTo(lx, LOOP_RAIL_H);
        ctx.lineTo(lx, h);
        ctx.stroke();
      }
      if (loopEnd > pageStart && loopEnd <= pageStart + 16) {
        const rx = KEYBOARD_W + (loopEnd - pageStart) * colW;
        ctx.beginPath();
        ctx.moveTo(rx, LOOP_RAIL_H);
        ctx.lineTo(rx, h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Helper: map any ARP note pitch to the active chord's exact SATB register color
    // Exact chord-tone matches inherit that voice's color; octave-shifted notes inherit the
    // nearest SATB register band of the chord so the same pitch register has the same color
    // on both the 16-bar screen and the ARP screen.
    const voiceColorForArpStep = (
      midi: number,
      voicing: readonly number[],
      fallbackVoiceIdx: number
    ): string => {
      if (voicing.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let v = 0; v < voicing.length; v++) {
          const dist = Math.abs(midi - voicing[v]);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = v;
          }
        }
        return VOICE_COLORS[Math.min(bestIdx, VOICE_COLORS.length - 1)];
      }
      const safeFallback = fallbackVoiceIdx >= 0 ? fallbackVoiceIdx : 0;
      return VOICE_COLORS[Math.min(safeFallback, VOICE_COLORS.length - 1)];
    };

    // 3A. ARP PATTERN MODE (16 SATB Color-Coordinated Steps + Ghost Chord Reference Rails)
    if (showArpOverlay) {
      const previewVoicing =
        activeBar.voicingMidi.length > 0
          ? activeBar.voicingMidi
          : snapshot.chords.voicingMidi.length > 0
            ? snapshot.chords.voicingMidi
            : [
                48 + snapshot.key.tonicPc,
                48 + snapshot.key.tonicPc + (snapshot.key.mode === 'major' ? 4 : 3),
                48 + snapshot.key.tonicPc + 7,
                60 + snapshot.key.tonicPc,
              ];

      // Subtle SATB chord-tone reference rails matching the original chord's register colors
      for (let v = 0; v < previewVoicing.length; v++) {
        const chordMidi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, previewVoicing[v]));
        const railY = HEADER_H + (MAX_MIDI - chordMidi) * rowH;
        const railH = Math.max(3.5, rowH * 1.65);
        const railColor = VOICE_COLORS[Math.min(v, VOICE_COLORS.length - 1)];
        ctx.save();
        ctx.fillStyle = railColor;
        ctx.globalAlpha = 0.14;
        ctx.fillRect(KEYBOARD_W, railY - railH * 0.2, gridW, railH);
        ctx.globalAlpha = 0.38;
        ctx.fillRect(KEYBOARD_W, railY - railH * 0.2, 3, railH);
        ctx.restore();
      }

      const pattern = projectArpPattern16(
        previewVoicing,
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
        const noteColor = voiceColorForArpStep(pt.midi, previewVoicing, pt.voiceIdx);

        ctx.save();
        ctx.shadowColor = isCurrentStep ? '#fef08a' : noteColor;
        ctx.shadowBlur = isCurrentStep ? 14 : 9;
        ctx.fillStyle = noteColor;
        ctx.globalAlpha = isCurrentStep ? 1.0 : 0.92;
        ctx.fillRect(x, y - noteH * 0.3, noteW, noteH);
        if (isCurrentStep) {
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(x + 0.5, y - noteH * 0.3 + 0.5, Math.max(2, noteW - 1), noteH - 1);
        }
        ctx.restore();
      }
    } else {
      // 3B. EXACT IMPORTED MIDI ROLL OR 16-BAR SATB VOICING ROLL
      const globalDur = snapshot.modMatrix.duration.effective;
      for (let i = 0; i < 16; i++) {
        const barNum = pageStart + i;
        if (barNum >= totalBars) break;
        const slot = snapshot.chords.bars[barNum];
        const barX = KEYBOARD_W + i * colW;
        const isCurrentBar = snapshot.transport.step === barNum;

        if (slot.noteEvents && slot.noteEvents.length > 0) {
          // Render exact imported MIDI notes at their real sub-bar timing & duration!
          for (let n = 0; n < slot.noteEvents.length; n++) {
            const ev = slot.noteEvents[n];
            const midi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, ev.midi));
            const startFrac = (ev.startSubdiv + ev.subFrac) / 16;
            const nx = barX + startFrac * colW;
            const maxSpanW = Math.max(3, (16 - i - startFrac) * colW - 1);
            const noteW = Math.min(maxSpanW, Math.max(2.5, (ev.durSixteenths / 16) * colW));
            const y = HEADER_H + (MAX_MIDI - midi) * rowH;
            const noteH = Math.max(3.5, rowH * 1.65);

            // Unified SATB pitch-register color mapping: Bass sky -> Tenor indigo -> Alto violet -> Soprano cyan
            const color =
              midi < 48
                ? VOICE_COLORS[0]
                : midi < 60
                  ? VOICE_COLORS[1]
                  : midi < 72
                    ? VOICE_COLORS[2]
                    : VOICE_COLORS[3];

            ctx.fillStyle = color;
            ctx.globalAlpha = isCurrentBar ? 0.96 : 0.78;
            ctx.fillRect(nx, y - noteH * 0.2, noteW, noteH);
          }
          ctx.globalAlpha = 1;
        } else {
          // Native SATB block voicings (each bar renders at its own persisted fractional width: 1/16..1/1)
          const barDurFrac = durationRatioToSixteenths(slot.duration ?? globalDur) / 16;
          const x = barX + 1.5;
          const noteW = Math.max(2.5, (colW - 3) * Math.min(0.96, barDurFrac));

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

      // 3C. PEARL-GOLD COMPOSER MELODY LEAD LINE (Ch 7) — 16-bar phrases, 16th flourishes & 1B/4B/8B/16B velocity swell curve!
      if (snapshot.melody.active) {
        // Subtle translucent phrasing swell ribbon along bottom of Piano Roll (1B = user's per-bar pp-ff; 4B/8B/16B = auto swell!)
        const arcBars = snapshot.melody.arcBars;
        const ribbonBaseY = h - 4;
        const ribbonAmp = Math.min(26, gridH * 0.16);
        ctx.save();
        ctx.beginPath();
        const totalSamples = 16 * 4; // quarter-bar smooth resolution
        for (let s = 0; s <= totalSamples; s++) {
          const barOffset = Math.floor(s / 4);
          const sub = (s % 4) * 4;
          const bIdx = pageStart + Math.min(15, barOffset);
          let swell: number;
          if (arcBars === 1) {
            const barSlot = snapshot.chords.bars[Math.min(totalBars - 1, bIdx)];
            const dyn = barSlot?.dynamic ?? snapshot.voiceLeading.dynamic;
            swell = encodeDynamicLevel(dyn) / 5;
          } else {
            swell = computeMelodySwellNorm(
              s === totalSamples ? pageStart + 15 : bIdx,
              s === totalSamples ? 15 : sub,
              arcBars
            );
          }
          const sx = KEYBOARD_W + (s / totalSamples) * gridW;
          const sy = ribbonBaseY - swell * ribbonAmp;
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // Soft fill under swell curve
        ctx.lineTo(KEYBOARD_W + gridW, ribbonBaseY);
        ctx.lineTo(KEYBOARD_W, ribbonBaseY);
        ctx.closePath();
        const swellGrad = ctx.createLinearGradient(0, ribbonBaseY - ribbonAmp, 0, ribbonBaseY);
        swellGrad.addColorStop(0, 'rgba(250, 204, 21, 0.16)');
        swellGrad.addColorStop(1, 'rgba(250, 204, 21, 0.01)');
        ctx.fillStyle = swellGrad;
        ctx.fill();
        ctx.restore();

        let prevCenterX: number | null = null;
        let prevCenterY: number | null = null;
        let prevBarEndSub = -999;

        for (let i = 0; i < 16; i++) {
          const barNum = pageStart + i;
          if (barNum >= totalBars) break;
          const curSlot = snapshot.chords.bars[barNum];
          if (curSlot.voicingMidi.length === 0) continue;
          const effLoopStart = loopEnabled ? loopStart : 0;
          const effLoopEnd = loopEnabled ? loopEnd : totalBars;
          const prevIdx = barNum > effLoopStart ? barNum - 1 : effLoopEnd - 1;
          const nextIdx = barNum + 1 >= effLoopEnd ? effLoopStart : barNum + 1;
          const prevSlot = snapshot.chords.bars[prevIdx];
          const nextSlot = snapshot.chords.bars[nextIdx];
          const isCurrentBar = snapshot.transport.step === barNum;

          const melEvents = projectMelodyBarEvents({
            barIdx: barNum,
            curVoicing: curSlot.voicingMidi,
            prevVoicing: prevSlot && prevSlot.voicingMidi.length > 0 ? prevSlot.voicingMidi : null,
            nextVoicing: nextSlot && nextSlot.voicingMidi.length > 0 ? nextSlot.voicingMidi : null,
            composer: snapshot.melody.composer,
            motion: snapshot.melody.motion,
            arcBars: snapshot.melody.arcBars,
            glyphId: snapshot.chords.glyphId,
            tonicPc: snapshot.key.tonicPc,
            mode: snapshot.key.mode,
            minorVariant: snapshot.key.minorVariant,
            barDurRatio: curSlot.duration ?? globalDur,
            dissonanceEff: curSlot.dissonance ?? snapshot.modMatrix.dissonance.effective,
            dynamic: curSlot.dynamic ?? snapshot.voiceLeading.dynamic,
          });

          const barX = KEYBOARD_W + i * colW;
          for (let m = 0; m < melEvents.length; m++) {
            const ev = melEvents[m];
            const clampedMidi = Math.max(MIN_MIDI, Math.min(MAX_MIDI, ev.midi));
            const nx = barX + (ev.startSubdiv / 16) * colW;
            const maxSpanW = Math.max(3, (16 - i - ev.startSubdiv / 16) * colW - 1);
            const noteW = Math.min(maxSpanW, Math.max(2.6, (ev.durSixteenths / 16) * colW));
            const y = HEADER_H + (MAX_MIDI - clampedMidi) * rowH;
            const velNorm = Math.max(0.25, Math.min(1, ev.velocity / 122));
            const noteH = Math.max(3.8, rowH * (1.55 + velNorm * 0.72));
            const cy = y + noteH * 0.25;
            const absSub = i * 16 + ev.startSubdiv;

            // Connect singing legato phrase contour across adjacent notes (breaks cleanly on phrase breaths!)
            if (prevCenterX !== null && prevCenterY !== null && absSub - prevBarEndSub <= 5) {
              ctx.save();
              ctx.strokeStyle = `rgba(253, 230, 138, ${(0.20 + ev.swellNorm * 0.34).toFixed(2)})`;
              ctx.lineWidth = 1.1 + ev.swellNorm * 0.55;
              ctx.beginPath();
              ctx.moveTo(prevCenterX, prevCenterY);
              ctx.lineTo(nx, cy);
              ctx.stroke();
              ctx.restore();
            }

            const isSus = ev.roleCode === MelodyRoleCode.SUSPENSION;
            const isAntic = ev.roleCode === MelodyRoleCode.ANTICIPATION;
            const isFlourish = ev.roleCode === MelodyRoleCode.FLOURISH;
            const isOrnament =
              ev.roleCode === MelodyRoleCode.PASSING || ev.roleCode === MelodyRoleCode.NEIGHBOR;

            ctx.save();
            ctx.shadowColor = isSus
              ? '#fb7185'
              : isFlourish
                ? '#fef08a'
                : isAntic
                  ? '#ffffff'
                  : '#fbbf24';
            ctx.shadowBlur = isCurrentBar ? 13 : (isFlourish ? 8 : 5) + ev.swellNorm * 6;
            ctx.fillStyle = isSus
              ? '#fda4af' // Rose-pearl highlight for genuine 4-3 / 9-8 / 7-6 suspensions
              : isFlourish
                ? '#fffbeb' // Champagne-pearl sparkle for 16th-note classical flourishes!
                : isAntic
                  ? '#fef9c3' // White-gold spark for anticipations
                  : isOrnament
                    ? '#fcd34d' // Warm amber-gold for passing/neighbor tones
                    : '#fde68a'; // Radiant pearl-gold for singing chord-tone lead
            ctx.globalAlpha = isCurrentBar ? 1.0 : 0.62 + velNorm * 0.36;
            ctx.fillRect(nx, y - noteH * 0.28, noteW, noteH);

            // Crisp specular top glint scaled by swell intensity
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = isCurrentBar ? 0.9 : 0.38 + ev.swellNorm * 0.45;
            ctx.fillRect(nx, y - noteH * 0.28, noteW, 1.1);
            ctx.restore();

            prevCenterX = nx + noteW;
            prevCenterY = cy;
            prevBarEndSub = absSub + Math.ceil(ev.durSixteenths);
          }
        }
      }
    }

    // 4. Active Playhead Line
    if (snapshot.transport.playing) {
      if (showArpOverlay) {
        const px = KEYBOARD_W + snapshot.arp.stepIdx * colW + colW * 0.5;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, HEADER_H);
        ctx.lineTo(px, h);
        ctx.stroke();
      } else if (snapshot.transport.step >= pageStart && snapshot.transport.step < pageStart + 16) {
        const localStep = snapshot.transport.step - pageStart;
        const fracBar =
          localStep +
          (snapshot.transport.beat - 1) / 4 +
          snapshot.transport.subTick / 400;
        const px = KEYBOARD_W + fracBar * colW;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, HEADER_H);
        ctx.lineTo(px, h);
        ctx.stroke();
      }
    }

    ctx.restore();
  }, [snapshot, showArpOverlay, pageStart, totalBars]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const colW = (rect.width - KEYBOARD_W) / 16;

    // 1. Top Loop Rail interaction (LOOP toggle, Left/Right triangles, or sliding brace)
    if (!showArpOverlay && py <= LOOP_RAIL_H + 3) {
      if (px < KEYBOARD_W) {
        dispatch({
          type: 'SET_LOOP_RANGE',
          loopEnabled: !snapshot.transport.loopEnabled,
        });
        return;
      }

      const loopStart = Math.max(0, Math.min(totalBars - 1, snapshot.transport.loopStart));
      const loopEnd = Math.max(loopStart + 1, Math.min(totalBars, snapshot.transport.loopEnd));
      const lx = KEYBOARD_W + (loopStart - pageStart) * colW;
      const rx = KEYBOARD_W + (loopEnd - pageStart) * colW;

      let mode: LoopDragMode;
      const hitPad = Math.max(12, Math.min(18, colW * 0.42));

      if (Math.abs(px - lx) <= hitPad && Math.abs(px - lx) <= Math.abs(px - rx)) {
        mode = 'start';
      } else if (Math.abs(px - rx) <= hitPad) {
        mode = 'end';
      } else if (px > lx && px < rx) {
        mode = 'move';
      } else if (px < lx) {
        mode = 'start';
        const clickedBar = Math.max(0, Math.min(loopEnd - 1, pageStart + Math.floor((px - KEYBOARD_W) / colW)));
        dispatch({ type: 'SET_LOOP_RANGE', loopStart: clickedBar, loopEnd, loopEnabled: true });
      } else {
        mode = 'end';
        const clickedEnd = Math.max(
          loopStart + 1,
          Math.min(totalBars, pageStart + Math.ceil((px - KEYBOARD_W) / colW))
        );
        dispatch({ type: 'SET_LOOP_RANGE', loopStart, loopEnd: clickedEnd, loopEnabled: true });
      }

      e.currentTarget.setPointerCapture(e.pointerId);
      loopDragRef.current = {
        pointerId: e.pointerId,
        mode,
        startClientX: e.clientX,
        initLoopStart: loopStart,
        initLoopEnd: loopEnd,
        colW,
      };
      setCanvasCursor(mode === 'move' ? 'grabbing' : 'ew-resize');
      return;
    }

    // 2. Bar Header & Piano Roll click -> arm bar for Composer Mode / Write Cursor
    const x = px - KEYBOARD_W;
    if (x < 0) return;
    const localCol = Math.max(0, Math.min(15, Math.floor(x / colW)));
    const barIdx = Math.max(0, Math.min(totalBars - 1, pageStart + localCol));
    dispatch({ type: 'SET_WRITE_CURSOR', barIdx });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const drag = loopDragRef.current;

    if (drag && drag.pointerId === e.pointerId) {
      const colW = drag.colW > 0 ? drag.colW : (rect.width - KEYBOARD_W) / 16;
      const barAtCursor = pageStart + Math.round((px - KEYBOARD_W) / colW);

      if (drag.mode === 'start') {
        const nextStart = Math.max(0, Math.min(drag.initLoopEnd - 1, barAtCursor));
        dispatch({
          type: 'SET_LOOP_RANGE',
          loopStart: nextStart,
          loopEnd: drag.initLoopEnd,
          loopEnabled: true,
        });
      } else if (drag.mode === 'end') {
        const nextEnd = Math.max(drag.initLoopStart + 1, Math.min(totalBars, barAtCursor));
        dispatch({
          type: 'SET_LOOP_RANGE',
          loopStart: drag.initLoopStart,
          loopEnd: nextEnd,
          loopEnabled: true,
        });
      } else {
        const span = drag.initLoopEnd - drag.initLoopStart;
        const deltaBars = Math.round((e.clientX - drag.startClientX) / colW);
        const nextStart = Math.max(0, Math.min(totalBars - span, drag.initLoopStart + deltaBars));
        dispatch({
          type: 'SET_LOOP_RANGE',
          loopStart: nextStart,
          loopEnd: nextStart + span,
          loopEnabled: true,
        });
      }
      return;
    }

    // Hover cursor feedback on the Loop Rail
    if (!showArpOverlay && py <= LOOP_RAIL_H + 3 && px >= KEYBOARD_W) {
      const colW = (rect.width - KEYBOARD_W) / 16;
      const loopStart = Math.max(0, Math.min(totalBars - 1, snapshot.transport.loopStart));
      const loopEnd = Math.max(loopStart + 1, Math.min(totalBars, snapshot.transport.loopEnd));
      const lx = KEYBOARD_W + (loopStart - pageStart) * colW;
      const rx = KEYBOARD_W + (loopEnd - pageStart) * colW;
      const hitPad = Math.max(12, Math.min(18, colW * 0.42));
      if (Math.abs(px - lx) <= hitPad || Math.abs(px - rx) <= hitPad) {
        if (canvasCursor !== 'ew-resize') setCanvasCursor('ew-resize');
      } else if (px > lx && px < rx) {
        if (canvasCursor !== 'grab') setCanvasCursor('grab');
      } else if (canvasCursor !== 'pointer') {
        setCanvasCursor('pointer');
      }
    } else if (canvasCursor !== 'pointer') {
      setCanvasCursor('pointer');
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = loopDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    loopDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setCanvasCursor('pointer');
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (showArpOverlay) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const py = e.clientY - rect.top;
    if (py <= LOOP_RAIL_H + 3) {
      dispatch({ type: 'SET_LOOP_RANGE', loopStart: 0, loopEnd: totalBars, loopEnabled: true });
    }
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
              CHD
            </button>
            <button
              type="button"
              className={`oled-mini-btn ${snapshot.arp.active ? 'is-amber' : ''}`}
              onClick={() => dispatch({ type: 'TOGGLE_ARP_ACTIVE' })}
              title="Toggle Arpeggiator On/Off"
            >
              ARP
            </button>
            <button
              type="button"
              className={`oled-mini-btn ${snapshot.melody.active ? 'is-gold' : ''}`}
              onClick={() => dispatch({ type: 'TOGGLE_MELODY_ACTIVE' })}
              title="Toggle Composer Melody Engine (Ch 7) On/Off"
            >
              MEL
            </button>
          </div>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">ARP CMP</span>
          <button
            type="button"
            className={`oled-mini-btn ${snapshot.arp.composer !== 'CONTOUR' ? 'is-amber' : ''}`}
            onClick={() => dispatch({ type: 'CYCLE_ARP_COMPOSER' })}
            title={`ARP Composer (Ch 6): ${snapshot.arp.composer} — ${COMPOSER_PROFILES[snapshot.arp.composer].technique}`}
          >
            {snapshot.arp.composer}
          </button>
        </div>

        <div className="oled-inline-row">
          <span className="oled-k">MEL</span>
          <div className="oled-mini-group">
            <button
              type="button"
              className={`oled-mini-btn ${snapshot.melody.active ? 'is-gold' : ''}`}
              onClick={() => dispatch({ type: 'CYCLE_MELODY_COMPOSER' })}
              title={`Independent Melody Composer (Ch 7): ${snapshot.melody.composer} — Click to cycle all 16 composers strictly for Melody without changing Chords/Arp!`}
            >
              {COMPOSER_PROFILES[snapshot.melody.composer].shortLabel}
            </button>
            <button
              type="button"
              className={`oled-mini-btn ${snapshot.melody.active ? 'is-gold' : ''}`}
              onClick={() => dispatch({ type: 'CYCLE_MELODY_MOTION' })}
              title="Cycle Melody Motion: ARCH -> CONTRARY -> OBLIQUE -> WEAVE -> GLYPH"
            >
              {snapshot.melody.motion === 'CONTRARY'
                ? 'CNTR'
                : snapshot.melody.motion === 'OBLIQUE'
                  ? 'OBLQ'
                  : snapshot.melody.motion}
            </button>
            <button
              type="button"
              className={`oled-mini-btn ${snapshot.melody.active ? 'is-gold' : ''}`}
              onClick={() => dispatch({ type: 'CYCLE_MELODY_ARC' })}
              title={`Melody Swell Arc: ${
                snapshot.melody.arcBars === 1 ? '1B (Per-Bar Manual pp–ff)' : `${snapshot.melody.arcBars} Bars`
              } — Click to cycle 1B -> 4B -> 8B -> 16B`}
            >
              {snapshot.melody.arcBars}B
            </button>
          </div>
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
          <span>
            MEL: {snapshot.melody.active ? `${snapshot.melody.motion} ${snapshot.melody.arcBars}B (Ch7)` : 'OFF'} • DYN: {(activeBar.dynamic ?? snapshot.voiceLeading.dynamic).toUpperCase()}
          </span>
          <span>
            CHD: G{snapshot.chords.glyphId} {chordGlyph?.shortLabel} • DIS: {disGlyph ? `G${disGlyph.id}` : 'OFF'}
          </span>
        </div>
      </aside>

      {/* Main Piano Roll / Arp Pattern Canvas */}
      <div className="oled-canvas-center">
        <canvas
          ref={canvasRef}
          className="oled-roll-canvas"
          style={{ cursor: canvasCursor, touchAction: 'none' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          title={`Top rail: drag Left/Right loop triangles (double-click to reset) • Below: click bars ${pageStart + 1}-${pageEnd} to arm`}
        />
      </div>

      {/* Screen C: Live Harmonic Audit & Persistent Illuminated Composer Assistant (locked vertically to COMPOSE dock) */}
      {(() => {
        const isBarEmpty =
          activeBar.voicingMidi.length === 0 && (activeBar.noteEvents?.length ?? 0) === 0;
        const assistLive = snapshot.interaction.composeAssistActive || isBarEmpty;
        const tonicName = NOTE_NAMES[snapshot.key.tonicPc & 11];
        const rootRoman = snapshot.key.mode === 'major' ? 'I' : 'i';
        const prevBarSlot =
          activeBar.barIdx > 0 ? snapshot.chords.bars[activeBar.barIdx - 1] : null;
        const prevHasNotes = Boolean(prevBarSlot && prevBarSlot.voicingMidi.length > 0);
        const refDeg = !isBarEmpty
          ? activeBar.degreeIdx
          : prevHasNotes && prevBarSlot
            ? prevBarSlot.degreeIdx
            : 0;
        const romanFor = (deg: number) => {
          const tpl = DEGREE_TEMPLATES[deg & 7];
          if (snapshot.key.mode === 'major') return tpl.romanMajor;
          return snapshot.key.minorVariant === 'harmonic' ? tpl.romanMinorHarm : tpl.romanMinorNat;
        };
        const seenLabels = new Set<string>();
        const strictNext = getPrimaryNextEdges(refDeg).filter((e) => {
          const lbl = romanFor(e.toDegree);
          if (seenLabels.has(lbl)) return false;
          seenLabels.add(lbl);
          return true;
        });
        const isCadenceNext = ((activeBar.barIdx + (isBarEmpty ? 0 : 1)) & 3) === 3;
        const writtenCount = snapshot.chords.bars.reduce(
          (acc, b) => acc + (b.voicingMidi.length > 0 || (b.noteEvents?.length ?? 0) > 0 ? 1 : 0),
          0
        );

        return (
          <aside className={`oled-side-panel is-right ${assistLive ? 'is-assistant-live' : ''}`}>
            <div className="oled-panel-head oled-panel-head-row">
              <span>
                BAR {activeBar.barIdx + 1}/{totalBars}
              </span>
              {totalPages > 1 ? (
                <div className="oled-page-nav" title="Page through 16-bar song banks">
                  <button
                    type="button"
                    className="oled-mini-btn"
                    onClick={() =>
                      dispatch({
                        type: 'SET_WRITE_CURSOR',
                        barIdx: Math.max(0, (pageIdx - 1) * 16),
                      })
                    }
                  >
                    ◀
                  </button>
                  <span className="oled-page-lbl">
                    {pageStart + 1}–{pageEnd}
                  </span>
                  <button
                    type="button"
                    className="oled-mini-btn"
                    onClick={() =>
                      dispatch({
                        type: 'SET_WRITE_CURSOR',
                        barIdx: Math.min(totalBars - 1, (pageIdx + 1) * 16),
                      })
                    }
                  >
                    ▶
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`oled-assist-pill ${assistLive ? 'is-on' : ''}`}
                  onClick={() =>
                    dispatch({
                      type: 'SET_COMPOSE_ASSIST',
                      active: !snapshot.interaction.composeAssistActive,
                    })
                  }
                  title="Toggle persistent Compose Assistant overlay in Screen C"
                >
                  ✦ {assistLive ? 'ASSIST ON' : 'ASSIST'}
                </button>
              )}
            </div>

            {/* TOP STRIP: Live Chord Info (compact when Compose Assistant is active so Assistant persists below!) */}
            {!isBarEmpty && (
              <div className={`oled-chord-zone ${assistLive ? 'is-compact' : ''}`}>
                <div className="oled-audit-roman">
                  <span className="audit-sym">{activeBar.roman}</span>
                  <span className={`audit-fn fn-${getHarmonicColorFamily(activeBar.functionTag)}`}>
                    {activeBar.functionTag}
                  </span>
                </div>

                <div className="oled-audit-notes">
                  {activeBar.voicingMidi.map((m, idx) => (
                    <span
                      key={idx}
                      className="audit-note-chip"
                      style={{ borderColor: VOICE_COLORS[Math.min(idx, 4)] }}
                    >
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

                {!assistLive && <p className="oled-audit-text">{activeBar.auditText}</p>}
              </div>
            )}

            {/* PERSISTENT COMPOSER ASSISTANT ZONE (stays lit & visible across every chord change!) */}
            {assistLive ? (
              isBarEmpty && writtenCount === 0 ? (
                <div className="oled-guide-list">
                  <div className="oled-guide-step">
                    <span className="oled-step-num">1</span>
                    <div className="oled-step-body">
                      <strong>CHOOSE BAR:</strong> Click 1–16 on roll (<strong>Bar {activeBar.barIdx + 1}</strong> armed).
                    </div>
                  </div>
                  <div className="oled-guide-step">
                    <span className="oled-step-num">2</span>
                    <div className="oled-step-body">
                      <strong>MOTION (Left):</strong> Pick voice flow —{' '}
                      <span className="hl-cyan">{snapshot.voiceLeading.motion}</span>.
                    </div>
                  </div>
                  <div className="oled-guide-step">
                    <span className="oled-step-num">3</span>
                    <div className="oled-step-body">
                      <strong>KNOBS (Down Left):</strong> Set <strong>DURATION</strong> (1/16–1/1),{' '}
                      <strong>SPREAD</strong>, <strong>CADENCE</strong> &amp; <strong>DISS</strong>.
                    </div>
                  </div>
                  <div className="oled-guide-step is-final">
                    <span className="oled-step-num">4</span>
                    <div className="oled-step-body">
                      <strong>TAP <span className="hl-cyan">C3 → R</span> ({rootRoman}):</strong> Drops{' '}
                      <strong>{tonicName}</strong> root — then follow{' '}
                      <span className="hl-green">lit corridors</span>!
                    </div>
                  </div>
                </div>
              ) : (
                <div className="oled-assist-deck">
                  <div className="oled-assist-status">
                    <span className="oled-assist-dot" />
                    <span>
                      {isBarEmpty
                        ? `BAR ${activeBar.barIdx + 1} ARMED (${writtenCount}/16 WRITTEN)`
                        : isCadenceNext
                          ? `CADENCE NEXT • BAR ${Math.min(totalBars, activeBar.barIdx + 2)}`
                          : `ASSISTANT LIVE • ${writtenCount}/${totalBars} BARS`}
                    </span>
                  </div>

                  <div className="oled-assist-tip">
                    {isBarEmpty ? (
                      <>
                        Tap a <span className="hl-green">lit corridor</span> below for{' '}
                        <strong>Bar {activeBar.barIdx + 1}</strong>, tweak{' '}
                        <span className="hl-cyan">SPREAD/DISS</span>, or hit <strong>▶</strong>.
                      </>
                    ) : isCadenceNext ? (
                      <>
                        Phrase ending ahead — land on <strong style={{ color: '#fb7185' }}>V7</strong> or resolve to{' '}
                        <span className="hl-green">{rootRoman}</span> for a textbook cadence!
                      </>
                    ) : (
                      <>
                        Follow <span className="hl-green">T</span> ·{' '}
                        <strong style={{ color: '#fde047' }}>SD</strong> ·{' '}
                        <strong style={{ color: '#fb7185' }}>D</strong> tension corridors — or press{' '}
                        <strong>▶</strong>!
                      </>
                    )}
                  </div>

                  <div className="oled-next-compass is-assist">
                    <span className="oled-next-head">
                      {isCadenceNext ? 'CADENCE TARGETS' : 'NEXT LIT CORRIDORS'}
                    </span>
                    <div className="oled-next-chips">
                      {strictNext.map((edge) => (
                        <span
                          key={edge.toDegree}
                          className={`oled-next-chip fn-${getDegreeColorFamily(edge.toDegree)} ${
                            edge.cadenceType ? 'is-cadence' : ''
                          }`}
                          title={edge.reason}
                        >
                          {romanFor(edge.toDegree)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )
            ) : (
              <div className="oled-next-compass">
                <span className="oled-next-head">
                  {isCadenceNext ? 'CADENCE TARGET (NEXT BAR)' : 'NEXT LIT CORRIDORS'}
                </span>
                <div className="oled-next-chips">
                  {strictNext.map((edge) => (
                    <span
                      key={edge.toDegree}
                      className={`oled-next-chip fn-${getDegreeColorFamily(edge.toDegree)} ${
                        edge.cadenceType ? 'is-cadence' : ''
                      }`}
                      title={edge.reason}
                    >
                      {romanFor(edge.toDegree)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </aside>
        );
      })()}
    </div>
  );
};
