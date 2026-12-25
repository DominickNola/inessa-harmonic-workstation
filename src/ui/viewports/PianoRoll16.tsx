import React, { useCallback, useEffect, useRef, useState } from 'react';
import { unifiedScheduler } from '../../audio/scheduler';
import { COMPOSER_PROFILES } from '../../engine/arpEngine';
import { getGlyphMeta } from '../../engine/contourTable';
import {
  DEGREE_TEMPLATES,
  getChordTeachingBrief,
  getDegreeColorFamily,
  getEdgeFlightWhy,
  getHarmonicColorFamily,
  getPrimaryNextEdges,
  HARMONIC_COLOR_HEX,
  lookupTransitionEdge,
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
import { findPrecedingChordRef } from '../../engine/stateMachine';
import type {
  ArpRate,
  BarNoteEdit,
  InessaCommand,
  InessaSnapshot,
  MidiNoteEvent,
  RollViewMode,
} from '../../types/state';
import { ArpPatternCanvas } from './ArpPatternCanvas';

interface PianoRoll16Props {
  snapshot: InessaSnapshot;
  dispatch: (cmd: InessaCommand) => void;
}

const ABS_MIN_MIDI = 24; // C1
const ABS_MAX_MIDI = 91; // G6
const DEFAULT_ROLL_CAM = { viewStartBar: 0, visBars: 16, minMidi: 24, maxMidi: 91 };
const DEFAULT_MEL_CAM = { viewStartBar: 0, visBars: 16, minMidi: 52, maxMidi: 86 };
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
  '#fb7185', // Upper Extension / 6th voice 13th (rose)
];

const ARP_RATES: readonly ArpRate[] = ['1/8', '1/16', '1/32'];
const RATE_DIVS = [0.5, 1, 2] as const;

interface RollCamera {
  viewStartBar: number;
  visBars: number;
  minMidi: number;
  maxMidi: number;
}

type EditableNoteKind = 'melody' | 'chord' | 'imported';

interface RenderedNoteBox {
  id: string;
  kind: EditableNoteKind;
  barIdx: number;
  noteIdx: number;
  midi: number;
  startSubdiv: number;
  subFrac: number;
  durSixteenths: number;
  velocity: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragSession =
  | {
      kind: 'loop';
      pointerId: number;
      mode: 'start' | 'end' | 'move';
      startClientX: number;
      initLoopStart: number;
      initLoopEnd: number;
      pxPerBar: number;
    }
  | {
      kind: 'piano';
      pointerId: number;
      startX: number;
      startY: number;
      initMin: number;
      initMax: number;
      moved: boolean;
      clickedMidi: number;
    }
  | {
      kind: 'ruler';
      pointerId: number;
      startX: number;
      startY: number;
      initViewStartBar: number;
      initVisBars: number;
      anchorBar: number;
      anchorFracX: number;
      moved: boolean;
      lastSeekKey: string;
    }
  | {
      kind: 'marquee';
      pointerId: number;
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      additive: boolean;
      baseSelection: Set<string>;
      moved: boolean;
    }
  | {
      kind: 'moveNotes';
      pointerId: number;
      startX: number;
      startY: number;
      deltaSemis: number;
      deltaSubs: number;
      lastAuditionMidi: number;
      moved: boolean;
      notes: readonly RenderedNoteBox[];
    }
  | {
      kind: 'resizeNote';
      pointerId: number;
      startX: number;
      note: RenderedNoteBox;
      newDurSixteenths: number;
      moved: boolean;
    };

function isBlackKey(midi: number): boolean {
  const pc = midi % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

function makeNoteId(kind: EditableNoteKind, barIdx: number, noteIdx: number): string {
  return `${kind}:${barIdx}:${noteIdx}`;
}

interface BarMelodyDisplayItem {
  midi: number;
  startSubdiv: number;
  subFrac: number;
  durSixteenths: number;
  velocity: number;
  roleCode: MelodyRoleCode;
  swellNorm: number;
}

/** Deterministic melody resolution for any bar: uses Copy-on-Edit custom melodyEvents if present, else live O(1) generative */
function getEffectiveBarMelody(
  snapshot: InessaSnapshot,
  barNum: number,
  globalDur: number
): { isCustom: boolean; items: readonly BarMelodyDisplayItem[] } {
  const totalBars = snapshot.chords.bars.length;
  const curSlot = snapshot.chords.bars[barNum];
  if (!curSlot) return { isCustom: false, items: [] };

  if (curSlot.melodyEvents !== undefined) {
    return {
      isCustom: true,
      items: curSlot.melodyEvents.map((ev) => ({
        midi: ev.midi,
        startSubdiv: ev.startSubdiv,
        subFrac: ev.subFrac,
        durSixteenths: ev.durSixteenths,
        velocity: ev.velocity,
        roleCode: MelodyRoleCode.CHORD_TONE,
        swellNorm: Math.max(0.2, Math.min(1, ev.velocity / 122)),
      })),
    };
  }

  if (curSlot.voicingMidi.length === 0) return { isCustom: false, items: [] };
  const loopEnabled = snapshot.transport.loopEnabled;
  const effLoopStart = loopEnabled ? Math.max(0, Math.min(totalBars - 1, snapshot.transport.loopStart)) : 0;
  const effLoopEnd = loopEnabled ? Math.max(effLoopStart + 1, Math.min(totalBars, snapshot.transport.loopEnd)) : totalBars;
  const prevIdx = barNum > effLoopStart ? barNum - 1 : effLoopEnd - 1;
  const nextIdx = barNum + 1 >= effLoopEnd ? effLoopStart : barNum + 1;
  const prevSlot = snapshot.chords.bars[prevIdx];
  const nextSlot = snapshot.chords.bars[nextIdx];

  const projected = projectMelodyBarEvents({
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
    noteEvents: curSlot.noteEvents,
  });

  return {
    isCustom: false,
    items: projected.map((ev) => ({
      midi: ev.midi,
      startSubdiv: ev.startSubdiv,
      subFrac: 0,
      durSixteenths: ev.durSixteenths,
      velocity: ev.velocity,
      roleCode: ev.roleCode,
      swellNorm: ev.swellNorm,
    })),
  };
}

function toPlainMidiEvents(items: readonly BarMelodyDisplayItem[]): MidiNoteEvent[] {
  return items.map((it) => ({
    midi: it.midi,
    startSubdiv: it.startSubdiv,
    subFrac: it.subFrac,
    durSixteenths: it.durSixteenths,
    velocity: it.velocity,
  }));
}

export const PianoRoll16: React.FC<PianoRoll16Props> = ({ snapshot, dispatch }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<InessaSnapshot>(snapshot);
  snapshotRef.current = snapshot;
  const splitStageRef = useRef<HTMLDivElement | null>(null);
  const noteBoxesRef = useRef<RenderedNoteBox[]>([]);
  const dragRef = useRef<DragSession | null>(null);

  const rollView: RollViewMode = snapshot.corridorView.rollView;
  const splitOrientation = snapshot.corridorView.splitOrientation;
  const followPlayhead = snapshot.corridorView.followPlayhead;
  const isMelFocus = rollView === 'MEL';
  const isSplit = rollView === 'SPLIT';
  const isArpOnly = rollView === 'ARP';

  const totalBars = snapshot.chords.bars.length;
  const focusBarIdx = snapshot.transport.playing
    ? snapshot.transport.step
    : snapshot.interaction.writeCursorBar;
  const pageIdx = Math.floor(Math.max(0, Math.min(totalBars - 1, focusBarIdx)) / 16);
  const pageStart = pageIdx * 16;
  const pageEnd = Math.min(totalBars, pageStart + 16);
  const totalPages = Math.max(1, Math.ceil(totalBars / 16));

  // Independent per-view cameras (Guardrails #1 & #5: never reset on note edit or Undo!)
  const [rollCam, setRollCam] = useState<RollCamera>(DEFAULT_ROLL_CAM);
  const [melCam, setMelCam] = useState<RollCamera>(DEFAULT_MEL_CAM);
  const cam = isMelFocus ? melCam : rollCam;
  const setCam = isMelFocus ? setMelCam : setRollCam;

  // Independent remembered split ratios for Side-by-Side (◫) and Top/Bottom (⊟)
  const [splitRatioH, setSplitRatioH] = useState(60);
  const [splitRatioV, setSplitRatioV] = useState(62);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  // Follow Playhead auto-pause (Guardrail #1: never fights manual scroll/scrub/drag)
  const [followPaused, setFollowPaused] = useState(false);

  // Interactive note selection + live drag visual repaint counter + resize observer counter
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [interactionTick, setInteractionTick] = useState(0);
  const [sizeTick, setSizeTick] = useState(0);
  const [canvasCursor, setCanvasCursor] = useState<string>('default');

  const activeBar = snapshot.chords.bars[focusBarIdx] ?? snapshot.chords.bars[0];
  const disGlyph = getGlyphMeta(snapshot.modMatrix.dissonance.glyphId);
  const chordGlyph = getGlyphMeta(snapshot.chords.glyphId);
  const globalDur = snapshot.modMatrix.duration.effective;

  const activeCustomMelCount = snapshot.chords.bars.reduce(
    (acc, b) => acc + (b.melodyEvents !== undefined ? 1 : 0),
    0
  );
  const armedBarObj = snapshot.chords.bars[snapshot.interaction.writeCursorBar] ?? activeBar;
  const isArmedBarCustomMel = armedBarObj?.melodyEvents !== undefined;

  // Clear Follow auto-pause cleanly on Stop so next Play resumes following automatically
  useEffect(() => {
    if (!snapshot.transport.playing && followPaused) {
      setFollowPaused(false);
    }
  }, [snapshot.transport.playing, followPaused]);

  // Auto-frame Focused MEL Editor vertically onto the actual melody register on mode entry (Guardrail #5)
  const prevRollViewRef = useRef<RollViewMode>(rollView);
  useEffect(() => {
    if (rollView !== prevRollViewRef.current) {
      prevRollViewRef.current = rollView;
      setSelectedIds(new Set());
      if (rollView === 'MEL') {
        let minM = 999;
        let maxM = -1;
        for (let b = pageStart; b < pageEnd; b++) {
          const { items } = getEffectiveBarMelody(snapshot, b, globalDur);
          for (let i = 0; i < items.length; i++) {
            if (items[i].midi < minM) minM = items[i].midi;
            if (items[i].midi > maxM) maxM = items[i].midi;
          }
        }
        if (maxM >= minM) {
          let lo = Math.max(36, minM - 5);
          let hi = Math.min(ABS_MAX_MIDI, maxM + 5);
          if (hi - lo < 22) {
            const pad = Math.ceil((22 - (hi - lo)) / 2);
            lo = Math.max(36, lo - pad);
            hi = Math.min(ABS_MAX_MIDI, hi + pad);
          }
          setMelCam((prev) => ({ ...prev, minMidi: lo, maxMidi: hi }));
        }
      }
    }
  }, [rollView, pageStart, pageEnd, snapshot, globalDur]);

  // Clamp viewStartBar safely if totalBars shrinks (e.g., switching from imported song back to 16 bars)
  useEffect(() => {
    const clampCam = (prev: RollCamera): RollCamera => {
      const vis = Math.max(2, Math.min(Math.min(16, totalBars), prev.visBars));
      const maxStart = Math.max(0, totalBars - vis);
      const start = Math.max(0, Math.min(maxStart, prev.viewStartBar));
      if (vis === prev.visBars && start === prev.viewStartBar) return prev;
      return { ...prev, visBars: vis, viewStartBar: start };
    };
    setRollCam(clampCam);
    setMelCam(clampCam);
  }, [totalBars]);

  // Sync page jumps on multi-page imported songs when unzoomed (visBars >= 16)
  useEffect(() => {
    if (totalBars <= 16) return;
    setCam((prev) => {
      if (prev.visBars < 15.9) return prev;
      if (Math.abs(prev.viewStartBar - pageStart) < 0.01) return prev;
      return { ...prev, viewStartBar: Math.min(Math.max(0, totalBars - prev.visBars), pageStart) };
    });
  }, [pageStart, totalBars, setCam]);

  // Follow Playhead when zoomed in (Guardrail #1: only advances when FOLLOW is ON and not paused by manual user pan/scrub)
  useEffect(() => {
    if (!followPlayhead || followPaused || !snapshot.transport.playing || isArpOnly) return;
    const playBar =
      snapshot.transport.step +
      (snapshot.transport.beat - 1) / 4 +
      snapshot.transport.subTick / 400;

    setCam((prev) => {
      if (prev.visBars >= totalBars - 0.05) return prev;
      const rightEdge = prev.viewStartBar + prev.visBars * 0.8;
      if (playBar < prev.viewStartBar || playBar > rightEdge) {
        const targetStart = Math.max(
          0,
          Math.min(totalBars - prev.visBars, playBar - prev.visBars * 0.16)
        );
        if (Math.abs(targetStart - prev.viewStartBar) < 0.02) return prev;
        return { ...prev, viewStartBar: targetStart };
      }
      return prev;
    });
  }, [
    followPlayhead,
    followPaused,
    snapshot.transport.playing,
    snapshot.transport.step,
    snapshot.transport.beat,
    snapshot.transport.subTick,
    totalBars,
    isArpOnly,
    setCam,
  ]);

  // ResizeObserver so dragging the machined split grabber redraws smoothly at exact DPR without losing zoom
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setSizeTick((t) => t + 1);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [isArpOnly, isSplit, splitOrientation]);

  // Delete all selected notes in ONE atomic Undoable command (Guardrails #2, #3, #7)
  const deleteSelectedNotes = useCallback(() => {
    if (selectedIds.size === 0) return;
    const boxesById = new Map<string, RenderedNoteBox>();
    for (const box of noteBoxesRef.current) {
      boxesById.set(box.id, box);
    }

    const melDelByBar = new Map<number, Set<number>>();
    const chordDelByBar = new Map<number, Set<number>>();
    const impDelByBar = new Map<number, Set<number>>();

    selectedIds.forEach((id) => {
      const box = boxesById.get(id);
      if (!box) return;
      if (box.kind === 'melody') {
        let s = melDelByBar.get(box.barIdx);
        if (!s) {
          s = new Set();
          melDelByBar.set(box.barIdx, s);
        }
        s.add(box.noteIdx);
      } else if (box.kind === 'chord') {
        let s = chordDelByBar.get(box.barIdx);
        if (!s) {
          s = new Set();
          chordDelByBar.set(box.barIdx, s);
        }
        s.add(box.noteIdx);
      } else if (box.kind === 'imported') {
        let s = impDelByBar.get(box.barIdx);
        if (!s) {
          s = new Set();
          impDelByBar.set(box.barIdx, s);
        }
        s.add(box.noteIdx);
      }
    });

    const touchedBars = new Set<number>([
      ...melDelByBar.keys(),
      ...chordDelByBar.keys(),
      ...impDelByBar.keys(),
    ]);
    if (touchedBars.size === 0) return;

    const edits: BarNoteEdit[] = [];
    touchedBars.forEach((barIdx) => {
      const bar = snapshot.chords.bars[barIdx];
      if (!bar) return;

      let voicingMidi: readonly number[] | undefined;
      let noteEvents: readonly MidiNoteEvent[] | undefined;
      let melodyEvents: readonly MidiNoteEvent[] | undefined;

      const chordDel = chordDelByBar.get(barIdx);
      if (chordDel && chordDel.size > 0) {
        voicingMidi = bar.voicingMidi.filter((_, idx) => !chordDel.has(idx));
      }

      const impDel = impDelByBar.get(barIdx);
      if (impDel && impDel.size > 0 && bar.noteEvents) {
        noteEvents = bar.noteEvents.filter((_, idx) => !impDel.has(idx));
      }

      const melDel = melDelByBar.get(barIdx);
      if (melDel && melDel.size > 0) {
        // Per-bar Copy-on-Edit: freeze ONLY this bar's melody and drop deleted indices!
        const { items } = getEffectiveBarMelody(snapshot, barIdx, globalDur);
        melodyEvents = toPlainMidiEvents(items.filter((_, idx) => !melDel.has(idx)));
      }

      edits.push({ barIdx, voicingMidi, noteEvents, melodyEvents });
    });

    if (edits.length > 0) {
      dispatch({ type: 'BATCH_EDIT_NOTES', edits });
      unifiedScheduler.flushMidiOnLiveEdit();
      setSelectedIds(new Set());
    }
  }, [selectedIds, snapshot, globalDur, dispatch]);

  // Global keyboard handler for Delete/Backspace & Escape (Guardrail #2: respects active input/button focus!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isArpOnly) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          deleteSelectedNotes();
        }
      } else if (e.key === 'Escape') {
        if (dragRef.current) {
          dragRef.current = null;
          setCanvasCursor('default');
          setInteractionTick((t) => t + 1);
        } else if (selectedIds.size > 0) {
          setSelectedIds(new Set());
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isArpOnly, selectedIds, deleteSelectedNotes]);

  const isZoomed =
    cam.visBars < Math.min(16, totalBars) - 0.05 ||
    (isMelFocus
      ? cam.minMidi !== DEFAULT_MEL_CAM.minMidi || cam.maxMidi !== DEFAULT_MEL_CAM.maxMidi
      : cam.minMidi !== DEFAULT_ROLL_CAM.minMidi || cam.maxMidi !== DEFAULT_ROLL_CAM.maxMidi);

  const resetZoom = () => {
    if (isMelFocus) {
      let minM = 999;
      let maxM = -1;
      for (let b = pageStart; b < pageEnd; b++) {
        const { items } = getEffectiveBarMelody(snapshot, b, globalDur);
        for (let i = 0; i < items.length; i++) {
          if (items[i].midi < minM) minM = items[i].midi;
          if (items[i].midi > maxM) maxM = items[i].midi;
        }
      }
      const lo = maxM >= minM ? Math.max(36, minM - 5) : DEFAULT_MEL_CAM.minMidi;
      const hi = maxM >= minM ? Math.min(ABS_MAX_MIDI, Math.max(lo + 22, maxM + 5)) : DEFAULT_MEL_CAM.maxMidi;
      setMelCam({ viewStartBar: pageStart, visBars: Math.min(16, totalBars), minMidi: lo, maxMidi: hi });
    } else {
      setRollCam({
        viewStartBar: pageStart,
        visBars: Math.min(16, totalBars),
        minMidi: DEFAULT_ROLL_CAM.minMidi,
        maxMidi: DEFAULT_ROLL_CAM.maxMidi,
      });
    }
    setFollowPaused(false);
  };

  // =========================================================================
  // MAIN CANVAS RENDERER (ROLL, SPLIT Primary, and Focused MEL Editor)
  // =========================================================================
  useEffect(() => {
    if (isArpOnly) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const gridW = Math.max(60, w - KEYBOARD_W);
    const gridH = Math.max(40, h - HEADER_H);
    const pxPerBar = gridW / cam.visBars;
    const totalPitchRows = Math.max(12, cam.maxMidi - cam.minMidi + 1);
    const rowH = gridH / totalPitchRows;

    const barToX = (barFrac: number) => KEYBOARD_W + (barFrac - cam.viewStartBar) * pxPerBar;
    const midiToY = (m: number) => HEADER_H + (cam.maxMidi - m) * rowH;

    // 0. OLED Deep Background
    ctx.fillStyle = isMelFocus ? '#0a0e18' : '#090e17';
    ctx.fillRect(0, 0, w, h);

    // 1. Vertical Piano Keyboard Strip + Pitch Rows (clipped cleanly to grid height)
    for (let m = cam.minMidi; m <= cam.maxMidi; m++) {
      const y = midiToY(m);
      const black = isBlackKey(m);

      ctx.fillStyle = black ? 'rgba(6, 10, 18, 0.56)' : 'rgba(20, 30, 48, 0.28)';
      ctx.fillRect(KEYBOARD_W, y, gridW, Math.max(1, rowH));

      if (m % 12 === 0) {
        ctx.fillStyle = isMelFocus ? 'rgba(250, 204, 21, 0.20)' : 'rgba(56, 189, 248, 0.18)';
        ctx.fillRect(KEYBOARD_W, y + rowH - 0.8, gridW, 0.8);
      }

      ctx.fillStyle = black ? '#111622' : '#d6deec';
      ctx.fillRect(0, y, black ? KEYBOARD_W * 0.62 : KEYBOARD_W - 2, Math.max(1, rowH - 0.25));

      if (m % 12 === 0 && rowH >= 2.2) {
        ctx.fillStyle = '#0b101a';
        ctx.font = '700 7.5px "JetBrains Mono", monospace';
        ctx.fillText(`C${Math.floor(m / 12) - 1}`, 18, y + Math.min(rowH, 9));
      }
    }

    // 2. Top Loop Rail & Bar Header Background
    const loopEnabled = snapshot.transport.loopEnabled;
    const loopStart = Math.max(0, Math.min(totalBars - 1, snapshot.transport.loopStart));
    const loopEnd = Math.max(loopStart + 1, Math.min(totalBars, snapshot.transport.loopEnd));

    ctx.fillStyle = '#070b13';
    ctx.fillRect(0, 0, w, LOOP_RAIL_H);
    ctx.fillStyle = '#0d1421';
    ctx.fillRect(0, LOOP_RAIL_H, w, BAR_HEADER_H);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, LOOP_RAIL_H + 0.5);
    ctx.lineTo(w, LOOP_RAIL_H + 0.5);
    ctx.stroke();

    // Left corner clickable LOOP badge + KEYS zoom micro-icon
    ctx.save();
    ctx.fillStyle = loopEnabled ? 'rgba(245, 158, 11, 0.24)' : 'rgba(51, 65, 85, 0.35)';
    ctx.fillRect(1, 1, KEYBOARD_W - 2, LOOP_RAIL_H - 2);
    ctx.font = '800 7px "JetBrains Mono", monospace';
    ctx.fillStyle = loopEnabled ? '#fbbf24' : '#64748b';
    ctx.fillText('LOOP', 6, 8.8);
    ctx.fillStyle = '#64748b';
    ctx.font = '700 6.5px "JetBrains Mono", monospace';
    ctx.fillText('↕KEY', 6, LOOP_RAIL_H + 10.5);
    ctx.restore();

    // Clip horizontal timeline rendering strictly to x >= KEYBOARD_W
    ctx.save();
    ctx.beginPath();
    ctx.rect(KEYBOARD_W, 0, gridW, h);
    ctx.clip();

    // 2A. Loop Brace & Draggable Triangles (mapped through zoomed barToX!)
    const lxRaw = barToX(loopStart);
    const rxRaw = barToX(loopEnd);
    const lx = Math.max(KEYBOARD_W, lxRaw);
    const rx = Math.min(w, rxRaw);
    if (rx > lx) {
      const braceW = Math.max(4, rx - lx);
      ctx.save();
      ctx.fillStyle = loopEnabled ? 'rgba(245, 158, 11, 0.26)' : 'rgba(100, 116, 139, 0.2)';
      ctx.fillRect(lx, 1, braceW, LOOP_RAIL_H - 2);
      ctx.fillStyle = loopEnabled ? '#fbbf24' : '#64748b';
      ctx.fillRect(lx, 1, braceW, 1.8);
      ctx.fillRect(lx, LOOP_RAIL_H - 2.2, braceW, 1.2);

      if (lxRaw >= KEYBOARD_W - 2 && lxRaw <= w + 2) {
        ctx.shadowColor = loopEnabled ? '#f59e0b' : 'transparent';
        ctx.shadowBlur = loopEnabled ? 6 : 0;
        ctx.fillStyle = loopEnabled ? '#fef08a' : '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(lxRaw, 1);
        ctx.lineTo(lxRaw + 10, 1);
        ctx.lineTo(lxRaw, LOOP_RAIL_H - 1);
        ctx.closePath();
        ctx.fill();
      }
      if (rxRaw >= KEYBOARD_W - 2 && rxRaw <= w + 2) {
        ctx.shadowColor = loopEnabled ? '#f59e0b' : 'transparent';
        ctx.shadowBlur = loopEnabled ? 6 : 0;
        ctx.fillStyle = loopEnabled ? '#fef08a' : '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(rxRaw, 1);
        ctx.lineTo(rxRaw - 10, 1);
        ctx.lineTo(rxRaw, LOOP_RAIL_H - 1);
        ctx.closePath();
        ctx.fill();
      }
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

    // 2B. Visible Bar Columns, Zoom-Adaptive Beat/16th Sub-Grid & Clean Ableton Bar Headers (NO full-bar highlight boxes!)
    const firstVisBar = Math.max(0, Math.floor(cam.viewStartBar));
    const lastVisBar = Math.min(totalBars - 1, Math.ceil(cam.viewStartBar + cam.visBars));
    const renderStartBar = Math.max(0, firstVisBar - 3);
    const showBeats = pxPerBar >= 52;
    const showSixteenths = pxPerBar >= 112;
    const caretAbsSub =
      snapshot.interaction.writeCursorBar * 16 + snapshot.interaction.writeCursorSubdiv;

    for (let barNum = firstVisBar; barNum <= lastVisBar; barNum++) {
      const x = barToX(barNum);
      const barSlot = snapshot.chords.bars[barNum];
      const isCaretBar =
        !snapshot.transport.playing && snapshot.interaction.writeCursorBar === barNum;
      const isOutsideLoop = loopEnabled && (barNum < loopStart || barNum >= loopEnd);
      const isCustomMelBar = barSlot.melodyEvents !== undefined;

      if (isOutsideLoop) {
        ctx.fillStyle = 'rgba(2, 5, 10, 0.42)';
        ctx.fillRect(x, LOOP_RAIL_H, pxPerBar, BAR_HEADER_H + gridH);
      }

      // Zoom-adaptive beat (1/4) and 16th-note (1/16) gridlines
      if (showBeats) {
        for (let b = 1; b < 4; b++) {
          const bx = x + (b / 4) * pxPerBar;
          ctx.beginPath();
          ctx.moveTo(bx, HEADER_H);
          ctx.lineTo(bx, h);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
          ctx.stroke();
        }
      }
      if (showSixteenths) {
        for (let s = 1; s < 16; s++) {
          if (s % 4 === 0) continue;
          const sx = x + (s / 16) * pxPerBar;
          ctx.beginPath();
          ctx.moveTo(sx, HEADER_H);
          ctx.lineTo(sx, h);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
          ctx.stroke();
        }
      }

      // Main vertical bar divider
      ctx.beginPath();
      ctx.moveTo(x, LOOP_RAIL_H);
      ctx.lineTo(x, h);
      ctx.strokeStyle = barNum % 4 === 0 ? 'rgba(148, 163, 184, 0.30)' : 'rgba(148, 163, 184, 0.12)';
      ctx.stroke();

      const hasNotes = barSlot.voicingMidi.length > 0 || (barSlot.noteEvents?.length ?? 0) > 0;
      const customDot = isCustomMelBar ? '✎ ' : '';
      const romanText =
        barSlot.leadInRoman && pxPerBar >= 52
          ? `${barSlot.leadInRoman}→${barSlot.roman}`
          : barSlot.roman;
      const label = hasNotes ? `${customDot}${barNum + 1} ${romanText}` : `${customDot}${barNum + 1}`;
      const fontSize = pxPerBar < 34 ? 7.5 : label.length >= 7 ? 7.5 : 8.5;
      const barColor = hasNotes
        ? HARMONIC_COLOR_HEX[getHarmonicColorFamily(barSlot.functionTag)].bright
        : '#7c8da6';

      if ((hasNotes || isCaretBar) && !isOutsideLoop) {
        ctx.fillStyle = isCustomMelBar
          ? '#fde047'
          : hasNotes
            ? barColor
            : snapshot.interaction.stepArmed
              ? '#fb7185'
              : '#38bdf8';
        ctx.globalAlpha = isCaretBar || isCustomMelBar ? 0.92 : 0.48;
        ctx.fillRect(x + 2, HEADER_H - 2, Math.max(6, pxPerBar - 4), 1.5);
        ctx.globalAlpha = 1;
      }

      ctx.font = `${isCaretBar ? 800 : 600} ${fontSize}px "JetBrains Mono", monospace`;
      ctx.fillStyle = isOutsideLoop
        ? '#475569'
        : isCaretBar
          ? '#f8fafc'
          : isCustomMelBar
            ? '#fef08a'
            : hasNotes
              ? barColor
              : '#7c8da6';
      ctx.fillText(label, x + 3, LOOP_RAIL_H + 11.5, Math.max(10, pxPerBar - 5));
    }

    // Loop vertical dashed guides
    if (loopEnabled && (loopStart > 0 || loopEnd < totalBars)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.56)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      if (lxRaw >= KEYBOARD_W && lxRaw <= w) {
        ctx.beginPath();
        ctx.moveTo(lxRaw, LOOP_RAIL_H);
        ctx.lineTo(lxRaw, h);
        ctx.stroke();
      }
      if (rxRaw >= KEYBOARD_W && rxRaw <= w) {
        ctx.beginPath();
        ctx.moveTo(rxRaw, LOOP_RAIL_H);
        ctx.lineTo(rxRaw, h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Collect Interactive Note Hit-Test Boxes (drawn cleanly in layer order, including cross-bar tails!)
    const nextBoxes: RenderedNoteBox[] = [];

    // 3A. SATB CHORDS OR IMPORTED / SUB-BAR / CROSS-BAR MIDI LAYER
    // In Focused MEL mode: render SATB chord tones strictly as crisp NON-SELECTABLE translucent reference rails (Guardrail #5!)
    for (let barNum = renderStartBar; barNum <= lastVisBar; barNum++) {
      const slot = snapshot.chords.bars[barNum];
      const barX = barToX(barNum);

      if (isMelFocus) {
        if (slot.noteEvents && slot.noteEvents.length > 0) {
          for (let n = 0; n < slot.noteEvents.length; n++) {
            const ev = slot.noteEvents[n];
            const startFrac = (ev.startSubdiv + ev.subFrac) / 16;
            const nx = barX + startFrac * pxPerBar;
            const railW = Math.max(3, (ev.durSixteenths / 16) * pxPerBar);
            if (nx + railW < KEYBOARD_W || nx > w) continue;
            const color =
              ev.midi < 48
                ? VOICE_COLORS[0]
                : ev.midi < 60
                  ? VOICE_COLORS[1]
                  : ev.midi < 72
                    ? VOICE_COLORS[2]
                    : VOICE_COLORS[3];
            for (let oct = 0; oct <= 1; oct++) {
              const m = ev.midi + oct * 12;
              if (m < cam.minMidi || m > cam.maxMidi) continue;
              const y = midiToY(m);
              const railH = Math.max(2.6, Math.min(9, rowH * 0.85));
              ctx.save();
              ctx.fillStyle = color;
              ctx.globalAlpha = oct === 0 ? 0.19 : 0.09;
              ctx.fillRect(nx, y + (rowH - railH) * 0.5, railW, railH);
              ctx.globalAlpha = oct === 0 ? 0.42 : 0.22;
              ctx.fillRect(nx, y + (rowH - railH) * 0.5, 2.5, railH);
              ctx.restore();
            }
          }
        } else {
          if (barNum < firstVisBar) continue;
          // Non-selectable SATB harmonic guide rails (plus octave-up ghost guides so melody targets pop!)
          for (let v = 0; v < slot.voicingMidi.length; v++) {
            const baseMidi = slot.voicingMidi[v];
            const color = VOICE_COLORS[Math.min(v, VOICE_COLORS.length - 1)];
            for (let oct = 0; oct <= 1; oct++) {
              const m = baseMidi + oct * 12;
              if (m < cam.minMidi || m > cam.maxMidi) continue;
              const y = midiToY(m);
              const railH = Math.max(2.6, Math.min(9, rowH * 0.85));
              ctx.save();
              ctx.fillStyle = color;
              ctx.globalAlpha = oct === 0 ? 0.19 : 0.09;
              ctx.fillRect(barX + 1, y + (rowH - railH) * 0.5, Math.max(4, pxPerBar - 2), railH);
              ctx.globalAlpha = oct === 0 ? 0.42 : 0.22;
              ctx.fillRect(barX + 1, y + (rowH - railH) * 0.5, 2.5, railH);
              ctx.restore();
            }
          }
        }
        continue;
      }

      if (slot.noteEvents && slot.noteEvents.length > 0) {
        for (let n = 0; n < slot.noteEvents.length; n++) {
          const ev = slot.noteEvents[n];
          if (ev.midi < cam.minMidi || ev.midi > cam.maxMidi) continue;
          const startFrac = (ev.startSubdiv + ev.subFrac) / 16;
          const nx = barX + startFrac * pxPerBar;
          const noteW = Math.max(3, (ev.durSixteenths / 16) * pxPerBar);
          if (nx + noteW < KEYBOARD_W || nx > w) continue;
          const y = midiToY(ev.midi);
          const noteH = Math.max(4, Math.min(16, rowH * 1.55));
          const color =
            ev.midi < 48
              ? VOICE_COLORS[0]
              : ev.midi < 60
                ? VOICE_COLORS[1]
                : ev.midi < 72
                  ? VOICE_COLORS[2]
                  : VOICE_COLORS[3];
          const id = makeNoteId('imported', barNum, n);
          const isSel = selectedIds.has(id);
          const evAbsStart = barNum * 16 + ev.startSubdiv;
          const evAbsEnd = evAbsStart + ev.durSixteenths;
          const isAtCaret =
            !snapshot.transport.playing &&
            caretAbsSub >= evAbsStart &&
            caretAbsSub < evAbsEnd - 0.02;

          ctx.save();
          const ny = y - noteH * 0.18;
          ctx.fillStyle = color;
          ctx.globalAlpha = isSel ? 1.0 : isAtCaret ? 0.98 : 0.80;
          ctx.fillRect(nx, ny, noteW, noteH);
          if (isAtCaret && !isSel) {
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = 0.55;
            ctx.fillRect(nx, ny, noteW, 1.25);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
            ctx.lineWidth = 1;
            ctx.strokeRect(nx + 0.5, ny + 0.5, Math.max(2, noteW - 1), Math.max(2, noteH - 1));
          }
          if (isSel) {
            ctx.globalAlpha = 1;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(nx + 0.5, ny + 0.5, Math.max(2, noteW - 1), Math.max(2, noteH - 1));
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(nx + noteW - 2.5, ny + 1, 2.5, Math.max(2, noteH - 2));
          }
          ctx.restore();

          nextBoxes.push({
            id,
            kind: 'imported',
            barIdx: barNum,
            noteIdx: n,
            midi: ev.midi,
            startSubdiv: ev.startSubdiv,
            subFrac: ev.subFrac,
            durSixteenths: ev.durSixteenths,
            velocity: ev.velocity,
            x: nx,
            y: ny,
            w: noteW,
            h: noteH,
          });
        }
      } else {
        const barDur16 = durationRatioToSixteenths(slot.duration ?? globalDur);
        const barDurFrac = barDur16 / 16;
        const nx = barX + 1.5;
        const noteW = Math.max(3.5, (pxPerBar - 3) * Math.min(0.96, barDurFrac));
        if (nx + noteW < KEYBOARD_W || nx > w) continue;
        const evAbsStart = barNum * 16;
        const isAtCaret =
          !snapshot.transport.playing &&
          caretAbsSub >= evAbsStart &&
          caretAbsSub < evAbsStart + Math.max(1, barDur16);

        for (let v = 0; v < slot.voicingMidi.length; v++) {
          const midi = slot.voicingMidi[v];
          if (midi < cam.minMidi || midi > cam.maxMidi) continue;
          const y = midiToY(midi);
          const noteH = Math.max(4.5, Math.min(18, rowH * 1.75));
          const color = VOICE_COLORS[Math.min(v, VOICE_COLORS.length - 1)];
          const id = makeNoteId('chord', barNum, v);
          const isSel = selectedIds.has(id);
          const ny = y - noteH * 0.22;

          ctx.save();
          ctx.fillStyle = color;
          ctx.globalAlpha = isSel ? 1.0 : isAtCaret ? 0.98 : 0.74;
          ctx.fillRect(nx, ny, noteW, noteH);
          if (isAtCaret && !isSel) {
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = 0.50;
            ctx.fillRect(nx, ny, noteW, 1.25);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
            ctx.lineWidth = 1;
            ctx.strokeRect(nx + 0.5, ny + 0.5, Math.max(2, noteW - 1), Math.max(2, noteH - 1));
          }
          if (isSel) {
            ctx.globalAlpha = 1;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(nx + 0.5, ny + 0.5, Math.max(2, noteW - 1), Math.max(2, noteH - 1));
          }
          ctx.restore();

          nextBoxes.push({
            id,
            kind: 'chord',
            barIdx: barNum,
            noteIdx: v,
            midi,
            startSubdiv: 0,
            subFrac: 0,
            durSixteenths: Math.round(barDur16),
            velocity: 92,
            x: nx,
            y: ny,
            w: noteW,
            h: noteH,
          });
        }
      }
    }

    // 3B. PEARL-GOLD COMPOSER MELODY LEAD LINE (Ch 7 — Generative O(1) + Copy-on-Edit Custom Bars!)
    if (snapshot.melody.active || isMelFocus) {
      // Phrasing swell ribbon along bottom of Piano Roll
      const arcBars = snapshot.melody.arcBars;
      const ribbonBaseY = h - 4;
      const ribbonAmp = Math.min(24, gridH * 0.14);
      ctx.save();
      ctx.beginPath();
      const samples = 64;
      for (let s = 0; s <= samples; s++) {
        const barPos = cam.viewStartBar + (s / samples) * cam.visBars;
        const bIdx = Math.max(0, Math.min(totalBars - 1, Math.floor(barPos)));
        const sub = Math.max(0, Math.min(15, Math.floor((barPos - bIdx) * 16)));
        let swell: number;
        if (arcBars === 1) {
          const barSlot = snapshot.chords.bars[bIdx];
          const dyn = barSlot?.dynamic ?? snapshot.voiceLeading.dynamic;
          swell = encodeDynamicLevel(dyn) / 5;
        } else {
          swell = computeMelodySwellNorm(bIdx, sub, arcBars);
        }
        const sx = KEYBOARD_W + (s / samples) * gridW;
        const sy = ribbonBaseY - swell * ribbonAmp;
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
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
      let prevAbsEndSub = -999;

      for (let barNum = renderStartBar; barNum <= lastVisBar; barNum++) {
        const { isCustom, items } = getEffectiveBarMelody(snapshot, barNum, globalDur);
        const barX = barToX(barNum);

        for (let m = 0; m < items.length; m++) {
          const ev = items[m];
          if (ev.midi < cam.minMidi || ev.midi > cam.maxMidi) continue;
          const startFrac = (ev.startSubdiv + ev.subFrac) / 16;
          const nx = barX + startFrac * pxPerBar;
          const noteW = Math.max(4, (ev.durSixteenths / 16) * pxPerBar);
          if (nx + noteW < KEYBOARD_W || nx > w) continue;
          const y = midiToY(ev.midi);
          const velNorm = Math.max(0.25, Math.min(1, ev.velocity / 122));
          const noteH = isMelFocus
            ? Math.max(6, Math.min(18, rowH * (0.85 + velNorm * 0.25)))
            : Math.max(4.2, Math.min(15, rowH * (1.45 + velNorm * 0.6)));
          const cy = y + noteH * 0.25;
          const absSub = barNum * 16 + ev.startSubdiv;
          const id = makeNoteId('melody', barNum, m);
          const isSel = selectedIds.has(id);
          const isAtCaret =
            !snapshot.transport.playing &&
            caretAbsSub >= absSub &&
            caretAbsSub < absSub + ev.durSixteenths;

          // Singing legato phrase line
          if (prevCenterX !== null && prevCenterY !== null && absSub - prevAbsEndSub <= 5) {
            ctx.save();
            ctx.strokeStyle = `rgba(253, 230, 138, ${(0.22 + ev.swellNorm * 0.34).toFixed(2)})`;
            ctx.lineWidth = 1.1 + ev.swellNorm * 0.5;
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
          const ny = y - noteH * 0.24;
          if (isAtCaret || isSel) {
            ctx.fillStyle = isSel ? 'rgba(255, 255, 255, 0.22)' : isSus ? 'rgba(251, 113, 133, 0.24)' : 'rgba(251, 191, 36, 0.24)';
            ctx.fillRect(nx - 1.5, ny - 1.5, noteW + 3, noteH + 3);
          }
          ctx.fillStyle = isSus
            ? '#fda4af'
            : isFlourish
              ? '#fffbeb'
              : isAntic
                ? '#fef9c3'
                : isCustom
                  ? '#facc15' // Rich gold for Copy-on-Edit custom melody notes!
                  : isOrnament
                    ? '#fcd34d'
                    : '#fde68a';
          ctx.globalAlpha = isSel || isAtCaret ? 1.0 : 0.68 + velNorm * 0.30;
          ctx.fillRect(nx, ny, noteW, noteH);

          // Specular top edge
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = isSel || isAtCaret ? 0.92 : 0.40 + ev.swellNorm * 0.42;
          ctx.fillRect(nx, ny, noteW, 1.15);

          // Pitch label inside wide zoomed-in melody notes
          if (noteW >= 24 && noteH >= 9) {
            ctx.fillStyle = '#1c1917';
            ctx.globalAlpha = 0.88;
            ctx.font = '800 7.5px "JetBrains Mono", monospace';
            ctx.fillText(midiToNoteName(ev.midi), nx + 2.5, ny + noteH - 2, noteW - 4);
          }

          // Crisp white selection frame + right-edge resize handle bar
          if (isSel) {
            ctx.globalAlpha = 1;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(nx + 0.5, ny + 0.5, Math.max(2, noteW - 1), noteH - 1);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(nx + noteW - 2.5, ny + 1, 2.5, Math.max(2, noteH - 2));
          }
          ctx.restore();

          nextBoxes.push({
            id,
            kind: 'melody',
            barIdx: barNum,
            noteIdx: m,
            midi: ev.midi,
            startSubdiv: ev.startSubdiv,
            subFrac: ev.subFrac,
            durSixteenths: ev.durSixteenths,
            velocity: ev.velocity,
            x: nx,
            y: ny,
            w: noteW,
            h: noteH,
          });

          prevCenterX = nx + noteW;
          prevCenterY = cy;
          prevAbsEndSub = absSub + Math.ceil(ev.durSixteenths);
        }
      }
    }

    noteBoxesRef.current = nextBoxes;

    // 4. Live Drag Previews (Marquee Box, Note Move Ghosts, or Note Resize Ghost)
    const activeDrag = dragRef.current;
    if (activeDrag && activeDrag.kind === 'marquee' && activeDrag.moved) {
      const mx = Math.min(activeDrag.startX, activeDrag.curX);
      const my = Math.min(activeDrag.startY, activeDrag.curY);
      const mw = Math.abs(activeDrag.curX - activeDrag.startX);
      const mh = Math.abs(activeDrag.curY - activeDrag.startY);
      ctx.save();
      ctx.fillStyle = isMelFocus ? 'rgba(250, 204, 21, 0.16)' : 'rgba(56, 189, 248, 0.16)';
      ctx.strokeStyle = isMelFocus ? '#fde047' : '#38bdf8';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeRect(mx + 0.5, my + 0.5, mw, mh);
      ctx.restore();
    } else if (activeDrag && activeDrag.kind === 'moveNotes' && activeDrag.moved) {
      ctx.save();
      for (const n of activeDrag.notes) {
        const nextMidi = Math.max(ABS_MIN_MIDI, Math.min(ABS_MAX_MIDI, n.midi + activeDrag.deltaSemis));
        const shiftSubs = n.kind === 'chord' ? 0 : activeDrag.deltaSubs;
        const absSub = Math.max(0, Math.min(totalBars * 16 - 1, n.barIdx * 16 + n.startSubdiv + shiftSubs));
        const gx = barToX((absSub + n.subFrac) / 16);
        const gy = midiToY(nextMidi) - n.h * 0.22;
        ctx.fillStyle = n.kind === 'melody' ? 'rgba(253, 224, 71, 0.45)' : 'rgba(56, 189, 248, 0.45)';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.fillRect(gx, gy, n.w, n.h);
        ctx.strokeRect(gx + 0.5, gy + 0.5, Math.max(2, n.w - 1), n.h - 1);
      }
      ctx.restore();
    } else if (activeDrag && activeDrag.kind === 'resizeNote' && activeDrag.moved) {
      const n = activeDrag.note;
      const gw = Math.max(4, (activeDrag.newDurSixteenths / 16) * pxPerBar);
      ctx.save();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.42)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.fillRect(n.x, n.y, gw, n.h);
      ctx.strokeRect(n.x + 0.5, n.y + 0.5, gw - 1, n.h - 1);
      ctx.restore();
    }

    // 5. Amber Capture Buffer Diamonds along Loop Rail (shows exactly which bars have jammed chords waiting for ✦ CAP!)
    if (snapshot.interaction.captureBuffer.length > 0) {
      const capBars = new Set<number>();
      for (const t of snapshot.interaction.captureBuffer) {
        if (t.fromLiveJam) capBars.add(t.barIdx);
      }
      if (capBars.size > 0) {
        ctx.save();
        ctx.fillStyle = '#fbbf24';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 5;
        capBars.forEach((bIdx) => {
          const cx = barToX(bIdx + 0.5);
          if (cx < KEYBOARD_W || cx > w) return;
          const cy = LOOP_RAIL_H * 0.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 3.2);
          ctx.lineTo(cx + 3.2, cy);
          ctx.lineTo(cx, cy + 3.2);
          ctx.lineTo(cx - 3.2, cy);
          ctx.closePath();
          ctx.fill();
        });
        ctx.restore();
      }
    }

    ctx.restore(); // unclip horizontal grid
    ctx.restore();
  }, [
    snapshot.chords.bars,
    snapshot.chords.glyphId,
    snapshot.key,
    snapshot.transport.playing ? pageStart : snapshot.transport.step,
    snapshot.transport.playing,
    snapshot.transport.loopEnabled,
    snapshot.transport.loopStart,
    snapshot.transport.loopEnd,
    snapshot.interaction.writeCursorBar,
    snapshot.interaction.writeCursorSubdiv,
    snapshot.interaction.stepArmed,
    snapshot.interaction.composeAssistActive,
    snapshot.interaction.captureBuffer,
    snapshot.melody.active,
    snapshot.melody.composer,
    snapshot.melody.motion,
    snapshot.melody.arcBars,
    snapshot.voiceLeading.dynamic,
    snapshot.transport.playing ? 0 : snapshot.modMatrix.dissonance.effective,
    isArpOnly,
    isMelFocus,
    cam,
    totalBars,
    globalDur,
    selectedIds,
    interactionTick,
    sizeTick,
  ]);

  // Dedicated featherweight 60-FPS Ableton Playhead / Insert Marker Overlay driven by hardware AudioContext.currentTime!
  // Zero full-bar highlight boxes, zero base-canvas redraws during playback, zero getBoundingClientRect() reflows!
  const stoppedPlayheadKey = snapshot.transport.playing
    ? 'PLAYING'
    : `${snapshot.interaction.writeCursorBar}:${snapshot.interaction.writeCursorSubdiv}:${snapshot.interaction.stepArmed ? 1 : 0}:${snapshot.transport.step}:${snapshot.transport.beat}:${snapshot.transport.subTick}`;

  useEffect(() => {
    if (isArpOnly) return;
    const overlay = playheadCanvasRef.current;
    if (!overlay) return;
    let rafId = 0;

    const initRect = overlay.getBoundingClientRect();
    let cachedW = Math.max(200, Math.floor(initRect.width));
    let cachedH = Math.max(100, Math.floor(initRect.height));
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const cr = entries[0]?.contentRect;
            if (!cr) return;
            cachedW = Math.max(200, Math.floor(cr.width));
            cachedH = Math.max(100, Math.floor(cr.height));
          })
        : null;
    ro?.observe(overlay);

    const drawPlayhead = () => {
      const snap = snapshotRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = cachedW;
      const h = cachedH;

      if (overlay.width !== Math.floor(w * dpr) || overlay.height !== Math.floor(h * dpr)) {
        overlay.width = Math.floor(w * dpr);
        overlay.height = Math.floor(h * dpr);
      }

      const ctx = overlay.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const isPlaying = snap.transport.playing;
      const livePos = isPlaying ? unifiedScheduler.getLivePlayheadBarPos() : null;
      const playBarFrac = isPlaying
        ? livePos !== null
          ? livePos
          : snap.transport.step + (snap.transport.beat - 1) / 4 + snap.transport.subTick / 400
        : snap.interaction.writeCursorBar + snap.interaction.writeCursorSubdiv / 16;

      const gridW = Math.max(60, w - KEYBOARD_W);
      const pxPerBar = gridW / cam.visBars;
      const playX = KEYBOARD_W + (playBarFrac - cam.viewStartBar) * pxPerBar;

      if (playX >= KEYBOARD_W && playX <= w) {
        const armed = snap.interaction.stepArmed;
        const haloStroke = isPlaying
          ? 'rgba(245, 158, 11, 0.28)'
          : armed
            ? 'rgba(244, 63, 94, 0.24)'
            : 'rgba(56, 189, 248, 0.22)';
        const coreStroke = isPlaying ? '#fbbf24' : armed ? '#fb7185' : '#38bdf8';
        const capFill = isPlaying ? '#fef08a' : armed ? '#ffe4e6' : '#bae6fd';

        // 2-pass luminous Ableton vertical Playhead / Insert Marker line (zero CPU shadowBlur!)
        ctx.strokeStyle = haloStroke;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(playX, LOOP_RAIL_H);
        ctx.lineTo(playX, h);
        ctx.stroke();

        ctx.strokeStyle = coreStroke;
        ctx.lineWidth = isPlaying ? 1.65 : 1.55;
        if (!isPlaying && !armed) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(playX, LOOP_RAIL_H);
        ctx.lineTo(playX, h);
        ctx.stroke();
        if (!isPlaying && !armed) ctx.setLineDash([]);

        // Crisp downward Ableton Insert Marker / Playhead triangle in bar header
        ctx.fillStyle = capFill;
        ctx.beginPath();
        ctx.moveTo(playX - 4.2, LOOP_RAIL_H);
        ctx.lineTo(playX + 4.2, LOOP_RAIL_H);
        ctx.lineTo(playX, LOOP_RAIL_H + 5.5);
        ctx.closePath();
        ctx.fill();
      }

      if (isPlaying) {
        rafId = window.requestAnimationFrame(drawPlayhead);
      }
    };

    drawPlayhead();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [isArpOnly, isMelFocus, isSplit, splitOrientation, cam, sizeTick, stoppedPlayheadKey]);

  // =========================================================================
  // HIT-TESTING & DIRECT DAW INTERACTION (Guardrails #1–#7)
  // =========================================================================
  const hitTestNote = (px: number, py: number): { note: RenderedNoteBox; isResizeEdge: boolean } | null => {
    const boxes = noteBoxesRef.current;
    // Iterate backwards so top-drawn melody notes win over underlying chord blocks
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i];
      const padY = b.h < 7 ? 2.5 : 1;
      if (px >= b.x - 1 && px <= b.x + b.w + 2 && py >= b.y - padY && py <= b.y + b.h + padY) {
        const canResize = b.kind === 'melody' || b.kind === 'imported';
        const isResizeEdge = canResize && b.w >= 9 && b.x + b.w - px <= 6;
        return { note: b, isResizeEdge };
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const gridW = Math.max(60, rect.width - KEYBOARD_W);
    const gridH = Math.max(40, rect.height - HEADER_H);
    const pxPerBar = gridW / cam.visBars;
    const totalPitchRows = Math.max(12, cam.maxMidi - cam.minMidi + 1);
    const barAtX = (x: number) => cam.viewStartBar + ((x - KEYBOARD_W) / gridW) * cam.visBars;
    const midiAtY = (y: number) =>
      Math.max(
        ABS_MIN_MIDI,
        Math.min(ABS_MAX_MIDI, Math.round(cam.maxMidi - ((y - HEADER_H) / gridH) * totalPitchRows))
      );

    // ZONE 1: TOP LOOP RAIL (y <= LOOP_RAIL_H + 2)
    if (py <= LOOP_RAIL_H + 2) {
      if (px < KEYBOARD_W) {
        dispatch({ type: 'SET_LOOP_RANGE', loopEnabled: !snapshot.transport.loopEnabled });
        return;
      }
      const loopStart = Math.max(0, Math.min(totalBars - 1, snapshot.transport.loopStart));
      const loopEnd = Math.max(loopStart + 1, Math.min(totalBars, snapshot.transport.loopEnd));
      const lx = KEYBOARD_W + (loopStart - cam.viewStartBar) * pxPerBar;
      const rx = KEYBOARD_W + (loopEnd - cam.viewStartBar) * pxPerBar;
      const hitPad = Math.max(11, Math.min(18, pxPerBar * 0.42));

      let mode: 'start' | 'end' | 'move';
      if (Math.abs(px - lx) <= hitPad && Math.abs(px - lx) <= Math.abs(px - rx)) {
        mode = 'start';
      } else if (Math.abs(px - rx) <= hitPad) {
        mode = 'end';
      } else if (px > lx && px < rx) {
        mode = 'move';
      } else if (px < lx) {
        mode = 'start';
        const clickedBar = Math.max(0, Math.min(loopEnd - 1, Math.floor(barAtX(px))));
        dispatch({ type: 'SET_LOOP_RANGE', loopStart: clickedBar, loopEnd, loopEnabled: true });
      } else {
        mode = 'end';
        const clickedEnd = Math.max(loopStart + 1, Math.min(totalBars, Math.ceil(barAtX(px))));
        dispatch({ type: 'SET_LOOP_RANGE', loopStart, loopEnd: clickedEnd, loopEnabled: true });
      }

      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'loop',
        pointerId: e.pointerId,
        mode,
        startClientX: e.clientX,
        initLoopStart: loopStart,
        initLoopEnd: loopEnd,
        pxPerBar,
      };
      setCanvasCursor(mode === 'move' ? 'grabbing' : 'ew-resize');
      return;
    }

    // ZONE 2: PIANO KEYBOARD STRIP (x < KEYBOARD_W, y >= HEADER_H) -> Vertical Zoom & Scroll ONLY!
    if (px < KEYBOARD_W) {
      if (py < HEADER_H) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'piano',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        initMin: cam.minMidi,
        initMax: cam.maxMidi,
        moved: false,
        clickedMidi: midiAtY(py),
      };
      setCanvasCursor('grabbing');
      return;
    }

    // ZONE 3: BAR NUMBER RULER (LOOP_RAIL_H < y <= HEADER_H) -> Arm Bar / Horizontal Zoom (U/D) / Timeline Scrub (L/R)
    if (py <= HEADER_H) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const anchorBar = Math.max(0, Math.min(totalBars, barAtX(px)));
      const anchorFracX = Math.max(0, Math.min(1, (px - KEYBOARD_W) / gridW));
      dragRef.current = {
        kind: 'ruler',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        initViewStartBar: cam.viewStartBar,
        initVisBars: cam.visBars,
        anchorBar,
        anchorFracX,
        moved: false,
        lastSeekKey: '',
      };
      setCanvasCursor('ew-resize');
      return;
    }

    // ZONE 4: NOTE GRID -> Hit Note (Select/Move/Resize) OR Empty Grid (Marquee Box-Select ONLY!)
    const hit = hitTestNote(px, py);
    if (hit) {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (hit.isResizeEdge) {
        setSelectedIds(new Set([hit.note.id]));
        dragRef.current = {
          kind: 'resizeNote',
          pointerId: e.pointerId,
          startX: e.clientX,
          note: hit.note,
          newDurSixteenths: hit.note.durSixteenths,
          moved: false,
        };
        setCanvasCursor('ew-resize');
        return;
      }

      // Click / Shift+Click selection + immediate zero-latency Salamander audition (Guardrail #4)
      unifiedScheduler.auditionNote(hit.note.midi, hit.note.velocity, 0.25);

      let nextSel: Set<string>;
      if (e.shiftKey) {
        nextSel = new Set(selectedIds);
        if (nextSel.has(hit.note.id)) nextSel.delete(hit.note.id);
        else nextSel.add(hit.note.id);
      } else if (selectedIds.has(hit.note.id)) {
        nextSel = new Set(selectedIds);
      } else {
        nextSel = new Set([hit.note.id]);
      }
      setSelectedIds(nextSel);

      const moveList = noteBoxesRef.current.filter((b) => nextSel.has(b.id));
      dragRef.current = {
        kind: 'moveNotes',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        deltaSemis: 0,
        deltaSubs: 0,
        lastAuditionMidi: hit.note.midi,
        moved: false,
        notes: moveList.length > 0 ? moveList : [hit.note],
      };
      setCanvasCursor('grabbing');
      return;
    }

    // Empty grid: start Marquee Box-Select (Guardrail #2: never accidentally creates notes on drag!)
    e.currentTarget.setPointerCapture(e.pointerId);
    const baseSel = e.shiftKey ? new Set(selectedIds) : new Set<string>();
    if (!e.shiftKey && selectedIds.size > 0) {
      setSelectedIds(new Set());
    }
    dragRef.current = {
      kind: 'marquee',
      pointerId: e.pointerId,
      startX: px,
      startY: py,
      curX: px,
      curY: py,
      additive: e.shiftKey,
      baseSelection: baseSel,
      moved: false,
    };
    setCanvasCursor('crosshair');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const gridW = Math.max(60, rect.width - KEYBOARD_W);
    const gridH = Math.max(40, rect.height - HEADER_H);
    const pxPerBar = gridW / cam.visBars;
    const totalPitchRows = Math.max(12, cam.maxMidi - cam.minMidi + 1);
    const drag = dragRef.current;

    if (drag && drag.pointerId === e.pointerId) {
      if (drag.kind === 'loop') {
        const barAtCursor = Math.round(cam.viewStartBar + ((px - KEYBOARD_W) / gridW) * cam.visBars);
        if (drag.mode === 'start') {
          const nextStart = Math.max(0, Math.min(drag.initLoopEnd - 1, barAtCursor));
          dispatch({ type: 'SET_LOOP_RANGE', loopStart: nextStart, loopEnd: drag.initLoopEnd, loopEnabled: true });
        } else if (drag.mode === 'end') {
          const nextEnd = Math.max(drag.initLoopStart + 1, Math.min(totalBars, barAtCursor));
          dispatch({ type: 'SET_LOOP_RANGE', loopStart: drag.initLoopStart, loopEnd: nextEnd, loopEnabled: true });
        } else {
          const span = drag.initLoopEnd - drag.initLoopStart;
          const deltaBars = Math.round((e.clientX - drag.startClientX) / Math.max(12, drag.pxPerBar));
          const nextStart = Math.max(0, Math.min(totalBars - span, drag.initLoopStart + deltaBars));
          dispatch({ type: 'SET_LOOP_RANGE', loopStart: nextStart, loopEnd: nextStart + span, loopEnabled: true });
        }
        return;
      }

      if (drag.kind === 'piano') {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;

        const initSpan = drag.initMax - drag.initMin;
        const initCenter = (drag.initMin + drag.initMax) * 0.5;
        // Drag right = zoom IN vertically (taller piano keys), left = zoom OUT
        const zoomFactor = Math.pow(2, -dx / 95);
        const nextSpan = Math.max(14, Math.min(ABS_MAX_MIDI - ABS_MIN_MIDI, Math.round(initSpan * zoomFactor)));
        const shiftSemis = Math.round((dy / Math.max(60, gridH)) * nextSpan);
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
        setCam((prev) => ({ ...prev, minMidi: nextMin, maxMidi: nextMax }));
        return;
      }

      if (drag.kind === 'ruler') {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          drag.moved = true;
          if (!followPaused) setFollowPaused(true); // Guardrail #1: auto-pause FOLLOW on manual scrub/zoom!
        }

        // Ableton-style Bar Ruler: drag DOWN zooms IN horizontally, UP zooms OUT; drag LEFT/RIGHT scrubs & pans!
        const zoomScale = Math.pow(2, -dy / 85);
        const maxVis = Math.min(16, totalBars);
        const nextVis = Math.max(2, Math.min(maxVis, drag.initVisBars * zoomScale));
        const deltaBarsPan = -(dx / gridW) * nextVis;
        const zoomedStart = drag.anchorBar - drag.anchorFracX * nextVis;
        const nextStart = Math.max(0, Math.min(totalBars - nextVis, zoomedStart + deltaBarsPan));
        setCam((prev) => ({ ...prev, visBars: nextVis, viewStartBar: nextStart }));

        // Scrub playhead cleanly on horizontal drag (snapped to beat or 16th when deeply zoomed)
        if (drag.moved && Math.abs(dx) >= Math.abs(dy) * 0.6) {
          const scrubBarFrac = Math.max(
            0,
            Math.min(totalBars - 0.01, nextStart + ((px - KEYBOARD_W) / gridW) * nextVis)
          );
          const targetBar = Math.floor(scrubBarFrac);
          const rawSub = Math.floor((scrubBarFrac - targetBar) * 16);
          const snappedSub = nextVis <= 5 ? rawSub : (rawSub >> 2) * 4;
          const seekKey = `${targetBar}:${snappedSub}`;
          if (seekKey !== drag.lastSeekKey) {
            drag.lastSeekKey = seekKey;
            dispatch({ type: 'SEEK_POSITION', barIdx: targetBar, subdiv: snappedSub });
            if (snapshot.transport.playing) {
              unifiedScheduler.jumpToBar(targetBar, snappedSub);
            }
          }
        }
        return;
      }

      if (drag.kind === 'marquee') {
        drag.curX = px;
        drag.curY = py;
        if (Math.abs(px - drag.startX) > 4 || Math.abs(py - drag.startY) > 4) {
          drag.moved = true;
        }
        if (drag.moved) {
          const x0 = Math.min(drag.startX, drag.curX);
          const x1 = Math.max(drag.startX, drag.curX);
          const y0 = Math.min(drag.startY, drag.curY);
          const y1 = Math.max(drag.startY, drag.curY);
          const nextSel = new Set(drag.baseSelection);
          for (const box of noteBoxesRef.current) {
            if (box.x + box.w >= x0 && box.x <= x1 && box.y + box.h >= y0 && box.y <= y1) {
              nextSel.add(box.id);
            }
          }
          setSelectedIds(nextSel);
          setInteractionTick((t) => t + 1);
        }
        return;
      }

      if (drag.kind === 'moveNotes') {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          drag.moved = true;
          if (!followPaused && snapshot.transport.playing) setFollowPaused(true);
        }
        const rowH = gridH / totalPitchRows;
        const dSemis = Math.round(-dy / Math.max(3, rowH));
        const dSubs = Math.round((dx / pxPerBar) * 16);
        if (dSemis !== drag.deltaSemis || dSubs !== drag.deltaSubs) {
          drag.deltaSemis = dSemis;
          drag.deltaSubs = dSubs;
          const leadNote = drag.notes[0];
          const previewMidi = Math.max(ABS_MIN_MIDI, Math.min(ABS_MAX_MIDI, leadNote.midi + dSemis));
          if (previewMidi !== drag.lastAuditionMidi) {
            drag.lastAuditionMidi = previewMidi;
            unifiedScheduler.auditionNote(previewMidi, leadNote.velocity, 0.22);
          }
          setInteractionTick((t) => t + 1);
        }
        return;
      }

      if (drag.kind === 'resizeNote') {
        const dx = e.clientX - drag.startX;
        if (Math.abs(dx) > 3) drag.moved = true;
        const dSubs = Math.round((dx / pxPerBar) * 16);
        const maxTimelineDur = Math.min(64, Math.max(1, (totalBars - drag.note.barIdx) * 16 - drag.note.startSubdiv));
        const nextDur = Math.max(0.5, Math.min(maxTimelineDur, drag.note.durSixteenths + dSubs));
        if (nextDur !== drag.newDurSixteenths) {
          drag.newDurSixteenths = nextDur;
          setInteractionTick((t) => t + 1);
        }
        return;
      }
    }

    // Hover cursor feedback across strict gesture zones
    if (py <= LOOP_RAIL_H + 2 && px >= KEYBOARD_W) {
      const loopStart = Math.max(0, Math.min(totalBars - 1, snapshot.transport.loopStart));
      const loopEnd = Math.max(loopStart + 1, Math.min(totalBars, snapshot.transport.loopEnd));
      const lx = KEYBOARD_W + (loopStart - cam.viewStartBar) * pxPerBar;
      const rx = KEYBOARD_W + (loopEnd - cam.viewStartBar) * pxPerBar;
      const hitPad = Math.max(11, Math.min(18, pxPerBar * 0.42));
      const nextCur =
        Math.abs(px - lx) <= hitPad || Math.abs(px - rx) <= hitPad
          ? 'ew-resize'
          : px > lx && px < rx
            ? 'grab'
            : 'pointer';
      if (canvasCursor !== nextCur) setCanvasCursor(nextCur);
      return;
    }
    if (px < KEYBOARD_W && py >= HEADER_H) {
      if (canvasCursor !== 'ns-resize') setCanvasCursor('ns-resize');
      return;
    }
    if (py <= HEADER_H && px >= KEYBOARD_W) {
      if (canvasCursor !== 'ew-resize') setCanvasCursor('ew-resize');
      return;
    }
    const hit = hitTestNote(px, py);
    const nextCur = hit ? (hit.isResizeEdge ? 'ew-resize' : 'grab') : 'crosshair';
    if (canvasCursor !== nextCur) setCanvasCursor(nextCur);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setCanvasCursor('default');

    if (drag.kind === 'piano') {
      if (!drag.moved) {
        unifiedScheduler.auditionNote(drag.clickedMidi, 94, 0.32);
      }
      return;
    }

    if (drag.kind === 'ruler') {
      if (!drag.moved) {
        const rect = e.currentTarget.getBoundingClientRect();
        const gridW = Math.max(60, rect.width - KEYBOARD_W);
        const pxPerBar = gridW / cam.visBars;
        const targetBar = Math.max(0, Math.min(totalBars - 1, Math.floor(drag.anchorBar)));
        const rawSub = Math.max(0, Math.min(15, Math.floor((drag.anchorBar - targetBar) * 16)));
        const snappedSub = pxPerBar >= 112 ? rawSub : pxPerBar >= 52 ? (rawSub >> 2) * 4 : 0;
        dispatch({ type: 'SET_WRITE_CURSOR', barIdx: targetBar, subdiv: snappedSub });
        if (snapshot.transport.playing) {
          unifiedScheduler.jumpToBar(targetBar, snappedSub);
        } else {
          dispatch({ type: 'SEEK_POSITION', barIdx: targetBar, subdiv: snappedSub });
        }
      }
      return;
    }

    if (drag.kind === 'marquee') {
      if (!drag.moved) {
        // Simple click on empty grid: place Ableton Insert Marker cleanly (snaps to beat/16th when zoomed in, or bar downbeat at 16-bar overview)
        const rect = e.currentTarget.getBoundingClientRect();
        const gridW = Math.max(60, rect.width - KEYBOARD_W);
        const pxPerBar = gridW / cam.visBars;
        const barFrac = Math.max(
          0,
          Math.min(totalBars - 0.001, cam.viewStartBar + ((drag.startX - KEYBOARD_W) / gridW) * cam.visBars)
        );
        const clickedBar = Math.max(0, Math.min(totalBars - 1, Math.floor(barFrac)));
        const rawSub = Math.max(0, Math.min(15, Math.floor((barFrac - clickedBar) * 16)));
        const snappedSub = pxPerBar >= 112 ? rawSub : pxPerBar >= 52 ? (rawSub >> 2) * 4 : 0;
        dispatch({ type: 'SET_WRITE_CURSOR', barIdx: clickedBar, subdiv: snappedSub });
      }
      setInteractionTick((t) => t + 1);
      return;
    }

    if (drag.kind === 'moveNotes') {
      if (drag.moved && (drag.deltaSemis !== 0 || drag.deltaSubs !== 0)) {
        const editsMap = new Map<
          number,
          {
            voicingMidi?: number[];
            noteEvents?: MidiNoteEvent[];
            melodyEvents?: MidiNoteEvent[];
          }
        >();

        const ensureMelBar = (bIdx: number): MidiNoteEvent[] => {
          let entry = editsMap.get(bIdx);
          if (!entry) {
            entry = {};
            editsMap.set(bIdx, entry);
          }
          if (!entry.melodyEvents) {
            const { items } = getEffectiveBarMelody(snapshot, bIdx, globalDur);
            entry.melodyEvents = toPlainMidiEvents(items);
          }
          return entry.melodyEvents;
        };

        // Group moved melody notes: remove from source bars first, then append to destination bars (supports cross-bar moves!)
        const movedMel = drag.notes.filter((n) => n.kind === 'melody');
        if (movedMel.length > 0) {
          const removeIdxByBar = new Map<number, Set<number>>();
          for (const n of movedMel) {
            let s = removeIdxByBar.get(n.barIdx);
            if (!s) {
              s = new Set();
              removeIdxByBar.set(n.barIdx, s);
            }
            s.add(n.noteIdx);
          }
          removeIdxByBar.forEach((idxs, bIdx) => {
            const arr = ensureMelBar(bIdx);
            editsMap.get(bIdx)!.melodyEvents = arr.filter((_, idx) => !idxs.has(idx));
          });
          for (const n of movedMel) {
            const absSub = Math.max(0, Math.min(totalBars * 16 - 1, n.barIdx * 16 + n.startSubdiv + drag.deltaSubs));
            const dstBar = Math.floor(absSub / 16);
            const dstSub = absSub % 16;
            const maxTimelineDur = Math.max(1, (totalBars - dstBar) * 16 - dstSub);
            const dstArr = ensureMelBar(dstBar);
            dstArr.push({
              midi: Math.max(ABS_MIN_MIDI, Math.min(ABS_MAX_MIDI, n.midi + drag.deltaSemis)),
              startSubdiv: dstSub,
              subFrac: n.subFrac,
              durSixteenths: Math.min(maxTimelineDur, n.durSixteenths),
              velocity: n.velocity,
            });
          }
        }

        // Move native chord pitches vertically
        const movedChords = drag.notes.filter((n) => n.kind === 'chord');
        if (movedChords.length > 0 && drag.deltaSemis !== 0) {
          const byBar = new Map<number, RenderedNoteBox[]>();
          for (const n of movedChords) {
            const list = byBar.get(n.barIdx) ?? [];
            list.push(n);
            byBar.set(n.barIdx, list);
          }
          byBar.forEach((list, bIdx) => {
            const bar = snapshot.chords.bars[bIdx];
            if (!bar) return;
            const entry = editsMap.get(bIdx) ?? {};
            const nextV = [...bar.voicingMidi];
            for (const n of list) {
              if (n.noteIdx >= 0 && n.noteIdx < nextV.length) {
                nextV[n.noteIdx] = Math.max(ABS_MIN_MIDI, Math.min(ABS_MAX_MIDI, nextV[n.noteIdx] + drag.deltaSemis));
              }
            }
            entry.voicingMidi = nextV;
            editsMap.set(bIdx, entry);
          });
        }

        // Move imported / sub-bar / cross-bar MIDI notes (pitch + time, preserving cross-bar duration!)
        const movedImp = drag.notes.filter((n) => n.kind === 'imported');
        if (movedImp.length > 0) {
          const removeIdxByBar = new Map<number, Set<number>>();
          for (const n of movedImp) {
            let s = removeIdxByBar.get(n.barIdx);
            if (!s) {
              s = new Set();
              removeIdxByBar.set(n.barIdx, s);
            }
            s.add(n.noteIdx);
          }
          const ensureImpBar = (bIdx: number): MidiNoteEvent[] => {
            let entry = editsMap.get(bIdx);
            if (!entry) {
              entry = {};
              editsMap.set(bIdx, entry);
            }
            if (!entry.noteEvents) {
              entry.noteEvents = [...(snapshot.chords.bars[bIdx]?.noteEvents ?? [])];
            }
            return entry.noteEvents;
          };
          removeIdxByBar.forEach((idxs, bIdx) => {
            const arr = ensureImpBar(bIdx);
            editsMap.get(bIdx)!.noteEvents = arr.filter((_, idx) => !idxs.has(idx));
          });
          for (const n of movedImp) {
            const absSub = Math.max(0, Math.min(totalBars * 16 - 1, n.barIdx * 16 + n.startSubdiv + drag.deltaSubs));
            const dstBar = Math.floor(absSub / 16);
            const dstSub = absSub % 16;
            const maxTimelineDur = Math.max(1, (totalBars - dstBar) * 16 - dstSub);
            const dstArr = ensureImpBar(dstBar);
            dstArr.push({
              midi: Math.max(ABS_MIN_MIDI, Math.min(ABS_MAX_MIDI, n.midi + drag.deltaSemis)),
              startSubdiv: dstSub,
              subFrac: n.subFrac,
              durSixteenths: Math.min(maxTimelineDur, n.durSixteenths),
              velocity: n.velocity,
            });
          }
        }

        const edits: BarNoteEdit[] = [];
        editsMap.forEach((val, barIdx) => {
          edits.push({
            barIdx,
            voicingMidi: val.voicingMidi,
            noteEvents: val.noteEvents,
            melodyEvents: val.melodyEvents,
          });
        });
        if (edits.length > 0) {
          dispatch({ type: 'BATCH_EDIT_NOTES', edits });
          unifiedScheduler.flushMidiOnLiveEdit();
          setSelectedIds(new Set());
        }
      }
      setInteractionTick((t) => t + 1);
      return;
    }

    if (drag.kind === 'resizeNote') {
      if (drag.moved && Math.abs(drag.newDurSixteenths - drag.note.durSixteenths) > 0.05) {
        const n = drag.note;
        if (n.kind === 'melody') {
          const { items } = getEffectiveBarMelody(snapshot, n.barIdx, globalDur);
          const nextEvs = toPlainMidiEvents(items);
          if (n.noteIdx >= 0 && n.noteIdx < nextEvs.length) {
            nextEvs[n.noteIdx] = { ...nextEvs[n.noteIdx], durSixteenths: drag.newDurSixteenths };
            dispatch({ type: 'BATCH_EDIT_NOTES', edits: [{ barIdx: n.barIdx, melodyEvents: nextEvs }] });
          }
        } else if (n.kind === 'imported') {
          const bar = snapshot.chords.bars[n.barIdx];
          if (bar?.noteEvents && n.noteIdx < bar.noteEvents.length) {
            const nextEvs = [...bar.noteEvents];
            nextEvs[n.noteIdx] = { ...nextEvs[n.noteIdx], durSixteenths: drag.newDurSixteenths };
            dispatch({ type: 'BATCH_EDIT_NOTES', edits: [{ barIdx: n.barIdx, noteEvents: nextEvs }] });
          }
        }
      }
      setInteractionTick((t) => t + 1);
    }
  };

  // Double-click actions: Loop Rail = reset loop; Piano/Ruler = reset zoom; Empty Grid = draw note!
  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const gridW = Math.max(60, rect.width - KEYBOARD_W);
    const gridH = Math.max(40, rect.height - HEADER_H);
    const totalPitchRows = Math.max(12, cam.maxMidi - cam.minMidi + 1);

    if (py <= LOOP_RAIL_H + 2) {
      dispatch({ type: 'SET_LOOP_RANGE', loopStart: 0, loopEnd: totalBars, loopEnabled: true });
      return;
    }
    if (px < KEYBOARD_W) {
      setCam((prev) => ({
        ...prev,
        minMidi: isMelFocus ? DEFAULT_MEL_CAM.minMidi : DEFAULT_ROLL_CAM.minMidi,
        maxMidi: isMelFocus ? DEFAULT_MEL_CAM.maxMidi : DEFAULT_ROLL_CAM.maxMidi,
      }));
      return;
    }
    if (py <= HEADER_H) {
      setCam((prev) => ({ ...prev, viewStartBar: pageStart, visBars: Math.min(16, totalBars) }));
      setFollowPaused(false);
      return;
    }

    // Double-click empty grid -> Draw new note & audition immediately!
    if (hitTestNote(px, py)) return;
    const barFrac = Math.max(0, Math.min(totalBars - 0.01, cam.viewStartBar + ((px - KEYBOARD_W) / gridW) * cam.visBars));
    const barIdx = Math.floor(barFrac);
    const startSubdiv = Math.max(0, Math.min(15, Math.floor((barFrac - barIdx) * 16)));
    const maxTimelineDur = Math.max(1, (totalBars - barIdx) * 16 - startSubdiv);
    const midi = Math.max(
      ABS_MIN_MIDI,
      Math.min(ABS_MAX_MIDI, Math.round(cam.maxMidi - ((py - HEADER_H) / gridH) * totalPitchRows))
    );

    if (isMelFocus) {
      const { items } = getEffectiveBarMelody(snapshot, barIdx, globalDur);
      const nextEvs = toPlainMidiEvents(items);
      nextEvs.push({
        midi,
        startSubdiv,
        subFrac: 0,
        durSixteenths: Math.min(2, maxTimelineDur),
        velocity: 96,
      });
      dispatch({ type: 'BATCH_EDIT_NOTES', edits: [{ barIdx, melodyEvents: nextEvs }] });
      unifiedScheduler.auditionNote(midi, 96, 0.28);
    } else {
      const bar = snapshot.chords.bars[barIdx];
      if (!bar) return;
      if (bar.noteEvents && bar.noteEvents.length > 0) {
        const nextEvs = [
          ...bar.noteEvents,
          { midi, startSubdiv, subFrac: 0, durSixteenths: Math.min(2, maxTimelineDur), velocity: 92 },
        ];
        dispatch({ type: 'BATCH_EDIT_NOTES', edits: [{ barIdx, noteEvents: nextEvs }] });
      } else {
        const nextV = [...bar.voicingMidi, midi];
        dispatch({ type: 'BATCH_EDIT_NOTES', edits: [{ barIdx, voicingMidi: nextV }] });
      }
      unifiedScheduler.auditionNote(midi, 92, 0.3);
    }
  };

  // Smooth Wheel / Trackpad Zoom & Pan (Guardrail #6)
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const gridW = Math.max(60, rect.width - KEYBOARD_W);

    if (e.ctrlKey || e.metaKey) {
      // Horizontal zoom around cursor X
      e.preventDefault();
      const anchorFrac = Math.max(0, Math.min(1, (px - KEYBOARD_W) / gridW));
      const factor = e.deltaY > 0 ? 1.14 : 0.88;
      setCam((prev) => {
        const anchorBar = prev.viewStartBar + anchorFrac * prev.visBars;
        const maxVis = Math.min(16, totalBars);
        const nextVis = Math.max(2, Math.min(maxVis, prev.visBars * factor));
        const nextStart = Math.max(0, Math.min(totalBars - nextVis, anchorBar - anchorFrac * nextVis));
        return { ...prev, visBars: nextVis, viewStartBar: nextStart };
      });
      return;
    }

    if (e.altKey) {
      // Vertical pitch zoom
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.12 : 0.89;
      setCam((prev) => {
        const span = prev.maxMidi - prev.minMidi;
        const center = (prev.minMidi + prev.maxMidi) * 0.5;
        const nextSpan = Math.max(14, Math.min(ABS_MAX_MIDI - ABS_MIN_MIDI, Math.round(span * factor)));
        let nextMin = Math.round(center - nextSpan * 0.5);
        let nextMax = nextMin + nextSpan;
        if (nextMin < ABS_MIN_MIDI) {
          nextMin = ABS_MIN_MIDI;
          nextMax = Math.min(ABS_MAX_MIDI, nextMin + nextSpan);
        }
        if (nextMax > ABS_MAX_MIDI) {
          nextMax = ABS_MAX_MIDI;
          nextMin = Math.max(ABS_MIN_MIDI, nextMax - nextSpan);
        }
        return { ...prev, minMidi: nextMin, maxMidi: nextMax };
      });
      return;
    }

    // Horizontal timeline pan (trackpad swipe or Shift+Wheel)
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      if (cam.visBars < totalBars - 0.05) {
        e.preventDefault();
        if (!followPaused) setFollowPaused(true);
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        setCam((prev) => {
          const shift = (delta / gridW) * prev.visBars * 0.7;
          const nextStart = Math.max(0, Math.min(totalBars - prev.visBars, prev.viewStartBar + shift));
          return { ...prev, viewStartBar: nextStart };
        });
      }
      return;
    }

    // Vertical pitch scroll when vertically zoomed in
    if (cam.maxMidi - cam.minMidi < ABS_MAX_MIDI - ABS_MIN_MIDI) {
      e.preventDefault();
      const dir = e.deltaY > 0 ? -2 : 2;
      setCam((prev) => {
        const span = prev.maxMidi - prev.minMidi;
        let nextMin = prev.minMidi + dir;
        let nextMax = nextMin + span;
        if (nextMin < ABS_MIN_MIDI) {
          nextMin = ABS_MIN_MIDI;
          nextMax = nextMin + span;
        }
        if (nextMax > ABS_MAX_MIDI) {
          nextMax = ABS_MAX_MIDI;
          nextMin = nextMax - span;
        }
        return { ...prev, minMidi: nextMin, maxMidi: nextMax };
      });
    }
  };

  // Machined Split-Pane Resize Grabber Handler (clamped 28%..72%, independent H/V ratios!)
  const handleGrabberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const stage = splitStageRef.current;
    if (!stage) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingSplit(true);

    const onMove = (ev: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      if (splitOrientation === 'SIDE') {
        const pct = ((ev.clientX - rect.left) / Math.max(120, rect.width)) * 100;
        setSplitRatioH(Math.max(28, Math.min(72, Math.round(pct * 10) / 10)));
      } else {
        const pct = ((ev.clientY - rect.top) / Math.max(90, rect.height)) * 100;
        setSplitRatioV(Math.max(28, Math.min(72, Math.round(pct * 10) / 10)));
      }
    };

    const onUp = () => {
      setIsDraggingSplit(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleGrabberDoubleClick = () => {
    if (splitOrientation === 'SIDE') setSplitRatioH(60);
    else setSplitRatioV(62);
  };

  const activeSplitPct = splitOrientation === 'SIDE' ? splitRatioH : splitRatioV;

  return (
    <div className="oled-roll-layout">
      {/* Left Inline Control Wing (Zero nested menus) */}
      <aside className="oled-side-panel">
        <div className="oled-panel-head">
          <span>
            {isArpOnly
              ? 'ARP LAYER • ACTIVE'
              : isSplit
                ? `SPLIT ${splitOrientation === 'SIDE' ? '◫' : '⊟'} • LIVE`
                : isMelFocus
                  ? 'MELODY EDITOR • Ch7'
                  : 'INDEPENDENT CLOCKS'}
          </span>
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

        <div className="oled-inline-row is-group-break">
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
            MEL: {snapshot.melody.active ? `${snapshot.melody.motion} ${snapshot.melody.arcBars}B` : 'OFF'}
            {activeCustomMelCount > 0 ? ` (${activeCustomMelCount}✎)` : ''} • {(activeBar.dynamic ?? snapshot.voiceLeading.dynamic).toUpperCase()}
          </span>
          <span>
            CHD: G{snapshot.chords.glyphId} {chordGlyph?.shortLabel} • DIS: {disGlyph ? `G${disGlyph.id}` : 'OFF'}
          </span>
        </div>
      </aside>

      {/* Center Bay: Recessed 21px DAW View Toolbar + Full/Split/Mel/Arp Canvas Stage */}
      <div className="oled-canvas-center">
        <div className="oled-roll-toolbar">
          <div className="oled-roll-tb-left">
            <div className="oled-view-seg" role="tablist" aria-label="Piano Roll View Mode">
              <button
                type="button"
                className={`oled-view-tab ${rollView === 'ROLL' ? 'is-on-roll' : ''}`}
                onClick={() => dispatch({ type: 'SET_ROLL_VIEW', mode: 'ROLL' })}
                title="Full 16-Bar Piano Roll (SATB + Melody)"
              >
                ROLL
              </button>
              <button
                type="button"
                className={`oled-view-tab ${isSplit ? 'is-on-split' : ''}`}
                onClick={() => dispatch({ type: 'SET_ROLL_VIEW', mode: 'SPLIT' })}
                title={
                  isSplit
                    ? `Split Active (${splitOrientation === 'SIDE' ? 'Side-by-Side ◫' : 'Top/Bottom ⊟'}) — Click again to flip orientation! Drag metal divider to resize.`
                    : 'Shared Piano Roll + Live 16-Step ARP Split Screen (click again when active to flip Side-by-Side ◫ ↔ Top/Bottom ⊟)'
                }
              >
                SPLIT {splitOrientation === 'SIDE' ? '◫' : '⊟'}
              </button>
              <button
                type="button"
                className={`oled-view-tab ${isMelFocus ? 'is-on-mel' : ''}`}
                onClick={() => dispatch({ type: 'SET_ROLL_VIEW', mode: 'MEL' })}
                title="Focused Melody Editor (Ch 7) — Auto-framed melody register with protected SATB chord-tone rails & per-bar Copy-on-Edit"
              >
                MEL
              </button>
              <button
                type="button"
                className={`oled-view-tab ${isArpOnly ? 'is-on-arp' : ''}`}
                onClick={() => dispatch({ type: 'SET_ROLL_VIEW', mode: 'ARP' })}
                title="Dedicated 16-Step ARP Pattern Sequencer"
              >
                ARP
              </button>
            </div>

            {!isArpOnly && (
              <button
                type="button"
                className={`oled-tb-pill ${
                  followPlayhead ? (followPaused ? 'is-follow-paused' : 'is-follow-on') : ''
                }`}
                onClick={() => {
                  if (followPlayhead && followPaused) {
                    setFollowPaused(false);
                  } else {
                    dispatch({ type: 'TOGGLE_FOLLOW_PLAYHEAD' });
                    setFollowPaused(false);
                  }
                }}
                title={
                  followPlayhead
                    ? followPaused
                      ? 'Follow Playhead paused by manual pan/scrub — Click to resume tracking'
                      : 'Follow Playhead ON (auto-pauses whenever you manually pan or scrub)'
                    : 'Enable Follow Playhead while zoomed in'
                }
              >
                {followPlayhead ? (followPaused ? 'FOLLOW ⏸' : 'FOLLOW ↦') : 'FOLLOW'}
              </button>
            )}

            {!isArpOnly && isZoomed && (
              <button
                type="button"
                className="oled-tb-pill is-zoom-hot"
                onClick={resetZoom}
                title="Reset horizontal & vertical piano zoom back to 1:1 (or double-click piano/ruler)"
              >
                1:1
              </button>
            )}
          </div>

          <div className="oled-roll-tb-mid">
            {!isArpOnly && selectedIds.size > 0 && (
              <button
                type="button"
                className="oled-tb-pill is-danger"
                onClick={deleteSelectedNotes}
                title="Delete selected MIDI notes (Keyboard: Delete / Backspace • Undo: Cmd/Ctrl+Z)"
              >
                DEL ({selectedIds.size})
              </button>
            )}

            {!isArpOnly && (isMelFocus || isArmedBarCustomMel) && activeCustomMelCount > 0 && (
              <button
                type="button"
                className="oled-tb-pill is-custom-mel"
                onClick={() =>
                  dispatch({
                    type: 'RESET_BAR_MELODY',
                    barIdx: isArmedBarCustomMel ? snapshot.interaction.writeCursorBar : undefined,
                  })
                }
                title={
                  isArmedBarCustomMel
                    ? `Bar ${snapshot.interaction.writeCursorBar + 1} has custom edited melody — Click to revert Bar ${snapshot.interaction.writeCursorBar + 1} back to live generative Melody`
                    : `${activeCustomMelCount} bar(s) have custom edited melodies — Click to revert all bars back to live generative Melody`
                }
              >
                {isArmedBarCustomMel
                  ? `↺ B${snapshot.interaction.writeCursorBar + 1} AUTO`
                  : `↺ ALL AUTO (${activeCustomMelCount})`}
              </button>
            )}
          </div>

          <div className="oled-roll-tb-right">
            <span className="oled-tb-hint">
              {isArpOnly ? (
                <>
                  <strong>KEYS</strong> ZOOM • <strong>CLICK STEP</strong> AUDITION
                </>
              ) : selectedIds.size > 0 ? (
                <>
                  <strong>DEL</strong> ERASE • <strong>DRAG</strong> MOVE • <strong>ESC</strong> CLEAR
                </>
              ) : isMelFocus ? (
                <>
                  <strong>DBL-CLICK</strong> DRAW • <strong>DRAG</strong> BOX/MOVE • <strong>KEYS</strong> ZOOM
                </>
              ) : (
                <>
                  <strong>KEYS</strong> ZOOM • <strong>RULER</strong> SCRUB/ZOOM • <strong>DRAG</strong> BOX
                </>
              )}
            </span>
          </div>
        </div>

        {/* Dynamic Stage: Full ROLL / Full MEL / Full ARP / Shared SPLIT (SIDE ◫ or STACK ⊟) with Machined Grabber */}
        <div
          ref={splitStageRef}
          className={`oled-split-stage ${isSplit ? (splitOrientation === 'SIDE' ? 'is-side' : 'is-stack') : ''}`}
        >
          {isArpOnly ? (
            <div className="oled-pane-full">
              <ArpPatternCanvas snapshot={snapshot} activeBar={activeBar} />
            </div>
          ) : isSplit ? (
            <>
              <div
                className="oled-pane-primary"
                style={{ flex: `0 0 ${activeSplitPct}%` }}
              >
                <canvas
                  ref={canvasRef}
                  className="oled-roll-canvas"
                  style={{ cursor: canvasCursor, touchAction: 'none' }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onDoubleClick={handleDoubleClick}
                  onWheel={handleWheel}
                  title="Piano Roll • Drag Piano Keys to zoom pitch • Drag Bar Ruler to zoom/scrub timeline • Drag grid to marquee-select • Delete key erases"
                />
                <canvas
                  ref={playheadCanvasRef}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'none',
                    zIndex: 2,
                  }}
                />
              </div>

              <div
                className={`oled-split-grabber ${isDraggingSplit ? 'is-dragging' : ''}`}
                onPointerDown={handleGrabberPointerDown}
                onDoubleClick={handleGrabberDoubleClick}
                title={`Drag to resize ${splitOrientation === 'SIDE' ? 'Left/Right' : 'Top/Bottom'} split (Double-click resets to default)`}
              >
                <div className="oled-split-knurl">
                  <span />
                  <span />
                  <span />
                </div>
              </div>

              <div className="oled-pane-secondary" style={{ flex: '1 1 0' }}>
                <span className="oled-pane-badge is-arp">
                  ARP • {COMPOSER_PROFILES[snapshot.arp.composer].shortLabel} {snapshot.arp.rate}
                </span>
                <ArpPatternCanvas snapshot={snapshot} activeBar={activeBar} compact />
              </div>
            </>
          ) : (
            <div className="oled-pane-full">
              {isMelFocus && (
                <span className="oled-pane-badge is-mel">
                  MEL FOCUS • {COMPOSER_PROFILES[snapshot.melody.composer].shortLabel} • {snapshot.melody.motion} {snapshot.melody.arcBars}B
                </span>
              )}
              <canvas
                ref={canvasRef}
                className="oled-roll-canvas"
                style={{ cursor: canvasCursor, touchAction: 'none' }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onDoubleClick={handleDoubleClick}
                onWheel={handleWheel}
                title={
                  isMelFocus
                    ? 'Focused Melody Editor • Double-click grid to draw note • Drag notes to move • Drag right edge to resize • Drag grid to marquee-select • Delete key erases'
                    : 'Piano Roll • Drag Piano Keys to zoom pitch • Drag Bar Ruler to zoom/scrub timeline • Drag grid to marquee-select • Delete key erases'
                }
              />
              <canvas
                ref={playheadCanvasRef}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  pointerEvents: 'none',
                  zIndex: 2,
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Screen C: Live Harmonic Audit & Persistent Illuminated Composer Assistant (locked vertically to COMPOSE dock) */}
      {(() => {
        const curBarIdx = activeBar.barIdx;
        const curSub = snapshot.transport.playing ? 0 : snapshot.interaction.writeCursorSubdiv;
        const hasChordAtCaret =
          activeBar.noteEvents && activeBar.noteEvents.length > 0
            ? activeBar.noteEvents.some((ev) => ev.startSubdiv === curSub)
            : curSub === 0 && activeBar.voicingMidi.length > 0;
        const isBarEmpty =
          activeBar.voicingMidi.length === 0 && (activeBar.noteEvents?.length ?? 0) === 0;
        const isSlotEmpty = snapshot.transport.playing ? isBarEmpty : !hasChordAtCaret;
        const assistLive = snapshot.interaction.composeAssistActive || isSlotEmpty;
        const tonicName = NOTE_NAMES[snapshot.key.tonicPc & 11];
        const rootRoman = snapshot.key.mode === 'major' ? 'I' : 'i';
        const prevRef = findPrecedingChordRef(
          snapshot.chords.bars,
          curBarIdx,
          curSub,
          snapshot.key.tonicPc,
          snapshot.key.mode === 'major'
        );
        const refDeg = !isSlotEmpty
          ? activeBar.degreeIdx
          : prevRef
            ? prevRef.degreeIdx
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
        const isCadenceNext = ((activeBar.barIdx + (isSlotEmpty ? 0 : 1)) & 3) === 3;
        const writtenCount = snapshot.chords.bars.reduce(
          (acc, b) => acc + (b.voicingMidi.length > 0 || (b.noteEvents?.length ?? 0) > 0 ? 1 : 0),
          0
        );
        const posLabel =
          !snapshot.transport.playing && curSub > 0
            ? `POS ${curBarIdx + 1}.${(curSub >> 2) + 1}${curSub & 3 ? `.${(curSub & 3) + 1}` : ''}/${totalBars}`
            : `BAR ${curBarIdx + 1}/${totalBars}`;

        return (
          <aside className={`oled-side-panel is-right ${assistLive ? 'is-assistant-live' : ''}`}>
            <div className="oled-panel-head oled-panel-head-row">
              <span>{posLabel}</span>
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

            {!isSlotEmpty && !isBarEmpty && (() => {
              const fnFamily = getHarmonicColorFamily(activeBar.functionTag);
              const voiceTags = ['B', 'T', 'A', 'S', '9', '13'];
              const icvDigits = activeBar.icv
                .replace(/[^0-9]/g, '')
                .split('')
                .slice(0, 6)
                .map((ch) => Number(ch) || 0);
              const spanSt =
                activeBar.voicingMidi.length >= 2
                  ? activeBar.voicingMidi[activeBar.voicingMidi.length - 1] - activeBar.voicingMidi[0]
                  : 0;
              const brief = getChordTeachingBrief(
                activeBar.degreeIdx,
                snapshot.key.tonicPc,
                snapshot.key.mode,
                snapshot.key.minorVariant
              );
              const prevEdge =
                prevRef ? lookupTransitionEdge(prevRef.degreeIdx, activeBar.degreeIdx) : null;
              const prevSummary =
                prevRef
                  ? `${prevRef.barSlot.roman}→${activeBar.roman}${prevEdge?.cadenceType ? ` · ${prevEdge.cadenceType}` : ''}`
                  : `${snapshot.voiceLeading.motion}`;

              return (
                <div className={`oled-chord-zone oled-starship-deck ${assistLive ? 'is-compact' : ''}`}>
                  <span className={`oled-fn-rail fn-${fnFamily}`} aria-hidden="true" />

                  <div className="oled-starship-top">
                    <div className="oled-starship-id">
                      <span className="audit-sym">{activeBar.roman}</span>
                      <span className={`audit-fn fn-${fnFamily}`}>{activeBar.functionTag}</span>
                    </div>
                    <span className={`audit-badge ${activeBar.parallelClean ? 'is-clean' : 'is-warn'}`}>
                      {activeBar.parallelClean ? '✓ 0 PAR' : '⚠ PAR'}
                    </span>
                  </div>

                  <div className="oled-starship-voices">
                    {activeBar.voicingMidi.slice(0, 4).map((m, idx) => (
                      <span
                        key={idx}
                        className="oled-voice-cell"
                        style={{ borderColor: `${VOICE_COLORS[Math.min(idx, 5)]}88` }}
                      >
                        <span
                          className="oled-voice-tag"
                          style={{ color: VOICE_COLORS[Math.min(idx, 5)] }}
                        >
                          {voiceTags[idx]}
                        </span>
                        <span className="oled-voice-note">{midiToNoteName(m)}</span>
                      </span>
                    ))}
                  </div>

                  <div
                    className="oled-icv-strip"
                    title={`Interval Class Vector ${activeBar.icv} (ic1..ic6) • Outer voicing span ${spanSt} semitones`}
                  >
                    <div className="oled-icv-left">
                      <span className="oled-icv-eq" aria-hidden="true">
                        {(icvDigits.length === 6 ? icvDigits : [0, 0, 0, 0, 0, 0]).map((d, i) => (
                          <span
                            key={i}
                            className={`oled-icv-bar ${d === 0 ? 'is-zero' : ''}`}
                            style={{ height: `${d === 0 ? 2 : Math.min(10, 3 + d * 2.4)}px` }}
                          />
                        ))}
                      </span>
                      <span className="oled-icv-code">ICV {activeBar.icv}</span>
                    </div>
                    <span className="oled-span-meta">
                      {spanSt > 0 ? `${spanSt}st` : '—'}
                    </span>
                  </div>

                  {!assistLive && (
                    <div className="oled-theory-brief" title={activeBar.auditText}>
                      <div className="oled-theory-kicker">
                        <span>{brief.gravityLabel}</span>
                        <span className="oled-theory-prev">{prevSummary}</span>
                      </div>
                      <p className="oled-theory-copy">{brief.tendencyNote}</p>
                    </div>
                  )}
                </div>
              );
            })()}

            {assistLive ? (
              isSlotEmpty && writtenCount === 0 ? (
                <div className="oled-guide-list">
                  <div className="oled-guide-step">
                    <span className="oled-step-num">1</span>
                    <div className="oled-step-body">
                      <strong>DROP CHORD:</strong> Tap <span className="hl-cyan">C3 → R</span> ({rootRoman}) to place{' '}
                      <strong>{tonicName}</strong> at playhead.
                    </div>
                  </div>
                  <div className="oled-guide-step">
                    <span className="oled-step-num">2</span>
                    <div className="oled-step-body">
                      <strong>SCULPT IRT:</strong> Shape <strong>DURATION</strong>, <strong>SPREAD</strong>,{' '}
                      <strong>DISS</strong> &amp; <span className="hl-cyan">{snapshot.voiceLeading.motion}</span> live.
                    </div>
                  </div>
                  <div className="oled-guide-step">
                    <span className="oled-step-num">3</span>
                    <div className="oled-step-body">
                      <strong>STEP ▶ (DUR):</strong> Jump to end of placed MIDI note to light the{' '}
                      <span className="hl-green">Future Chord Map</span>!
                    </div>
                  </div>
                  <div className="oled-guide-step is-final">
                    <span className="oled-step-num">4</span>
                    <div className="oled-step-body">
                      <strong>SMART AUTO:</strong> Hit <strong>AUTO</strong> anytime to fill empty or loop-bracketed bars.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="oled-assist-deck">
                  <div className="oled-assist-status">
                    <span className="oled-assist-dot" />
                    <span>
                      {isSlotEmpty
                        ? `${posLabel} ARMED (${writtenCount}/${totalBars} WRITTEN)`
                        : isCadenceNext
                          ? `CADENCE NEXT • BAR ${Math.min(totalBars, activeBar.barIdx + 2)}`
                          : `ASSISTANT LIVE • ${writtenCount}/${totalBars} BARS`}
                    </span>
                  </div>

                  <div className="oled-assist-tip">
                    {isSlotEmpty ? (
                      <>
                        Future map live from <strong>{romanFor(refDeg)}</strong> — tap a{' '}
                        <span className="hl-green">lit corridor</span> below or hit <strong>AUTO</strong>!
                      </>
                    ) : isCadenceNext ? (
                      <>
                        Phrase ending ahead — step <strong>▶</strong> then land on{' '}
                        <strong style={{ color: '#fb7185' }}>V7</strong> or <span className="hl-green">{rootRoman}</span>!
                      </>
                    ) : (
                      <>
                        Sculpt <span className="hl-cyan">DURATION/SPREAD/DISS/MOTION</span> live — then press{' '}
                        <strong>▶</strong> for future map!
                      </>
                    )}
                  </div>

                  <div className="oled-vector-deck is-assist">
                    <div className="oled-vector-head">
                      <span>{isCadenceNext ? 'CADENCE VECTORS' : 'NEXT CORRIDORS · WHY'}</span>
                    </div>
                    <div className="oled-vector-list">
                      {strictNext.slice(0, 3).map((edge) => {
                        const info = getEdgeFlightWhy(
                          refDeg,
                          edge.toDegree,
                          snapshot.key.tonicPc,
                          snapshot.key.mode,
                          snapshot.key.minorVariant
                        );
                        return (
                          <div
                            key={edge.toDegree}
                            className={`oled-vector-row fn-${getDegreeColorFamily(edge.toDegree)} ${
                              edge.cadenceType ? 'is-cadence' : ''
                            }`}
                            title={edge.reason}
                          >
                            <span className="oled-vector-sym">{romanFor(edge.toDegree)}</span>
                            <span className="oled-vector-tag">{info.tag}</span>
                            <span className="oled-vector-why">{info.why}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )
            ) : (
              <div className="oled-vector-deck">
                <div className="oled-vector-head">
                  <span>{isCadenceNext ? '◎ CADENCE TARGETS' : 'NEXT VECTORS · WHY'}</span>
                  <span className="oled-vector-sub">FUNC PATH</span>
                </div>
                <div className="oled-vector-list">
                  {strictNext.slice(0, 4).map((edge) => {
                    const info = getEdgeFlightWhy(
                      refDeg,
                      edge.toDegree,
                      snapshot.key.tonicPc,
                      snapshot.key.mode,
                      snapshot.key.minorVariant
                    );
                    return (
                      <div
                        key={edge.toDegree}
                        className={`oled-vector-row fn-${getDegreeColorFamily(edge.toDegree)} ${
                          edge.cadenceType ? 'is-cadence' : ''
                        }`}
                        title={edge.reason}
                      >
                        <span className="oled-vector-sym">{romanFor(edge.toDegree)}</span>
                        <span className="oled-vector-tag">{info.tag}</span>
                        <span className="oled-vector-why">{info.why}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
        );
      })()}
    </div>
  );
};
