import React, { useEffect, useRef, useState } from 'react';
import { unifiedScheduler } from '../../audio/scheduler';
import { projectArpPattern16 } from '../../engine/arpEngine';
import type { BarSlot, InessaSnapshot } from '../../types/state';

interface ArpPatternCanvasProps {
  snapshot: InessaSnapshot;
  activeBar: BarSlot;
  compact?: boolean;
}

const ABS_MIN_MIDI = 24; // C1
const ABS_MAX_MIDI = 91; // G6
const DEFAULT_MIN_MIDI = 36; // C2
const DEFAULT_MAX_MIDI = 84; // C6
const KEYBOARD_W = 34;
const HEADER_H = 16;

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

function voiceColorForArpStep(
  midi: number,
  voicing: readonly number[],
  fallbackVoiceIdx: number
): string {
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
}

export const ArpPatternCanvas: React.FC<ArpPatternCanvasProps> = ({
  snapshot,
  activeBar,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pitchRange, setPitchRange] = useState<{ min: number; max: number }>({
    min: DEFAULT_MIN_MIDI,
    max: DEFAULT_MAX_MIDI,
  });
  const [sizeTick, setSizeTick] = useState(0);
  const [cursor, setCursor] = useState<'pointer' | 'ns-resize' | 'grabbing'>('pointer');

  const keyDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    initMin: number;
    initMax: number;
    moved: boolean;
    clickedMidi: number;
  } | null>(null);

  // ResizeObserver so dragging the machined split grabber redraws smoothly at exact DPR
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setSizeTick((t) => t + 1);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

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

  const pattern = projectArpPattern16(
    previewVoicing,
    snapshot.arp.composer,
    snapshot.arp.glyphId,
    snapshot.modMatrix.spread.effective,
    snapshot.modMatrix.dissonance.effective
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(70, Math.floor(rect.height));

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // OLED Deep Background
    ctx.fillStyle = '#080d16';
    ctx.fillRect(0, 0, w, h);

    const gridW = Math.max(40, w - KEYBOARD_W);
    const gridH = Math.max(30, h - HEADER_H);
    const colW = gridW / 16;
    const totalNotes = Math.max(12, pitchRange.max - pitchRange.min + 1);
    const rowH = gridH / totalNotes;

    // 1. Vertical Piano Keyboard Strip + Pitch Rows
    for (let m = pitchRange.min; m <= pitchRange.max; m++) {
      const y = HEADER_H + (pitchRange.max - m) * rowH;
      const black = isBlackKey(m);

      ctx.fillStyle = black ? 'rgba(6, 10, 18, 0.58)' : 'rgba(20, 30, 48, 0.28)';
      ctx.fillRect(KEYBOARD_W, y, gridW, Math.max(1, rowH));

      if (m % 12 === 0) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
        ctx.fillRect(KEYBOARD_W, y + rowH - 0.8, gridW, 0.8);
      }

      ctx.fillStyle = black ? '#111622' : '#d6deec';
      ctx.fillRect(0, y, black ? KEYBOARD_W * 0.62 : KEYBOARD_W - 2, Math.max(1, rowH - 0.25));

      if (m % 12 === 0 && rowH >= 2.2) {
        ctx.fillStyle = '#0b101a';
        ctx.font = '700 7.5px "JetBrains Mono", monospace';
        ctx.fillText(`C${Math.floor(m / 12) - 1}`, 16, y + Math.min(rowH + 1, 8));
      }
    }

    // 2. Step Header Bar (1..16)
    ctx.fillStyle = '#0d1421';
    ctx.fillRect(0, 0, w, HEADER_H);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 7px "JetBrains Mono", monospace';
    ctx.fillText('ARP', 6, 10.5);

    for (let i = 0; i < 16; i++) {
      const x = KEYBOARD_W + i * colW;
      const isStep = snapshot.transport.playing && snapshot.arp.stepIdx === i;
      if (isStep) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
        ctx.fillRect(x, HEADER_H, colW, gridH);
      }
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(245, 158, 11, 0.26)' : 'rgba(148, 163, 184, 0.10)';
      ctx.stroke();

      if (!compact || colW >= 13 || i % 2 === 0) {
        ctx.font = `${isStep ? 800 : 600} 8px "JetBrains Mono", monospace`;
        ctx.fillStyle = isStep ? '#fef08a' : '#7c8da6';
        ctx.fillText(`${i + 1}`, x + 3, 11);
      }
    }

    // 3. Ghost SATB Chord-Tone Reference Rails
    for (let v = 0; v < previewVoicing.length; v++) {
      const chordMidi = previewVoicing[v];
      if (chordMidi < pitchRange.min || chordMidi > pitchRange.max) continue;
      const railY = HEADER_H + (pitchRange.max - chordMidi) * rowH;
      const railH = Math.max(3, rowH * 1.35);
      const railColor = VOICE_COLORS[Math.min(v, VOICE_COLORS.length - 1)];
      ctx.save();
      ctx.fillStyle = railColor;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(KEYBOARD_W, railY - railH * 0.15, gridW, railH);
      ctx.globalAlpha = 0.42;
      ctx.fillRect(KEYBOARD_W, railY - railH * 0.15, 3, railH);
      ctx.restore();
    }

    // 4. 16 SATB Color-Coordinated ARP Notes
    for (let i = 0; i < 16; i++) {
      const pt = pattern[i];
      if (pt.midi === null) continue;
      if (pt.midi < pitchRange.min || pt.midi > pitchRange.max) continue;
      const x = KEYBOARD_W + i * colW + 1.5;
      const y = HEADER_H + (pitchRange.max - pt.midi) * rowH;
      const noteW = Math.max(3.5, (colW - 3) * snapshot.arp.gate);
      const noteH = Math.max(4.5, Math.min(14, rowH * 1.9));
      const isCurrentStep = snapshot.transport.playing && snapshot.arp.stepIdx === i;
      const noteColor = voiceColorForArpStep(pt.midi, previewVoicing, pt.voiceIdx);

      ctx.save();
      const ny = y - noteH * 0.25;
      if (isCurrentStep) {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.28)';
        ctx.fillRect(x - 1.5, ny - 1.5, noteW + 3, noteH + 3);
      }
      ctx.fillStyle = noteColor;
      ctx.globalAlpha = isCurrentStep ? 1.0 : 0.92;
      ctx.fillRect(x, ny, noteW, noteH);
      if (isCurrentStep) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.3;
        ctx.strokeRect(x + 0.5, ny + 0.5, Math.max(2, noteW - 1), noteH - 1);
      }
      ctx.restore();
    }

    // 5. Live Playhead Step Line
    if (snapshot.transport.playing) {
      const px = KEYBOARD_W + snapshot.arp.stepIdx * colW + colW * 0.5;
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, HEADER_H);
      ctx.lineTo(px, h);
      ctx.stroke();
    }

    ctx.restore();
  }, [snapshot, activeBar, previewVoicing, pattern, pitchRange, sizeTick, compact]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const gridH = Math.max(30, rect.height - HEADER_H);
    const totalNotes = Math.max(12, pitchRange.max - pitchRange.min + 1);
    const midiAtY = Math.max(
      ABS_MIN_MIDI,
      Math.min(ABS_MAX_MIDI, Math.round(pitchRange.max - ((py - HEADER_H) / gridH) * totalNotes))
    );

    // Piano strip: drag to vertical zoom (L/R) & scroll (U/D), click to audition key
    if (px < KEYBOARD_W && py >= HEADER_H) {
      e.currentTarget.setPointerCapture(e.pointerId);
      keyDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        initMin: pitchRange.min,
        initMax: pitchRange.max,
        moved: false,
        clickedMidi: midiAtY,
      };
      setCursor('grabbing');
      return;
    }

    // Click any step on the ARP grid to audition that step's exact pitch!
    if (px >= KEYBOARD_W && py >= HEADER_H) {
      const colW = (rect.width - KEYBOARD_W) / 16;
      const stepIdx = Math.max(0, Math.min(15, Math.floor((px - KEYBOARD_W) / colW)));
      const pt = pattern[stepIdx];
      if (pt && pt.midi !== null) {
        unifiedScheduler.auditionNote(pt.midi, 96, 0.25);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const drag = keyDragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;

      const initSpan = drag.initMax - drag.initMin;
      const initCenter = (drag.initMin + drag.initMax) * 0.5;
      // Right = zoom in (smaller span), Left = zoom out
      const scale = Math.pow(2, -dx / 95);
      const nextSpan = Math.max(14, Math.min(ABS_MAX_MIDI - ABS_MIN_MIDI, Math.round(initSpan * scale)));
      const shiftSemis = Math.round((dy / Math.max(60, rect.height - HEADER_H)) * nextSpan);
      let nextMin = Math.round(initCenter - nextSpan * 0.5 + shiftSemis);
      let nextMax = nextMin + nextSpan;
      if (nextMin < ABS_MIN_MIDI) {
        nextMin = ABS_MIN_MIDI;
        nextMax = Math.min(ABS_MAX_MIDI, nextMin + nextSpan);
      }
      if (nextMax > ABS_MAX_MIDI) {
        nextMax = ABS_MAX_MIDI;
        nextMin = Math.max(ABS_MIN_MIDI, nextMax - nextSpan);
      }
      setPitchRange({ min: nextMin, max: nextMax });
      return;
    }

    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const nextCursor = px < KEYBOARD_W && py >= HEADER_H ? 'ns-resize' : 'pointer';
    if (cursor !== nextCursor) setCursor(nextCursor);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = keyDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    keyDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setCursor('pointer');
    if (!drag.moved) {
      unifiedScheduler.auditionNote(drag.clickedMidi, 92, 0.3);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX - rect.left < KEYBOARD_W) {
      setPitchRange({ min: DEFAULT_MIN_MIDI, max: DEFAULT_MAX_MIDI });
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className="oled-roll-canvas"
      style={{ cursor, touchAction: 'none' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleDoubleClick}
      title="ARP Pattern (16 steps) • Drag Piano Keys L/R to zoom, U/D to scroll (double-click resets) • Click step to audition"
    />
  );
};
