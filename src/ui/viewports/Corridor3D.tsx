import React, { useEffect, useRef } from 'react';
import { COMPOSER_PROFILES, projectArpPattern16 } from '../../engine/arpEngine';
import { getGlyphMeta, sampleContour } from '../../engine/contourTable';
import type { CameraPreset, InessaSnapshot } from '../../types/state';

interface Corridor3DProps {
  snapshot: InessaSnapshot;
  isPopout?: boolean;
  onOrbitChange?: (yaw: number, pitch: number) => void;
  onPresetChange?: (preset: CameraPreset) => void;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Pt2 {
  x: number;
  y: number;
  scale: number;
}

/**
 * Pure Canvas Perspective Wireframe Projection of the 3D+1 Harmonic Manifold.
 * Projects K=16 lookahead slices down the Z-axis directly over CONTOUR_TABLE & immutable BarSlot[].
 * Zero runtime geometry re-meshing on audio ticks; supports 3 camera presets + mouse/touch orbit drag.
 */
export const Corridor3D: React.FC<Corridor3DProps> = ({
  snapshot,
  isPopout = false,
  onOrbitChange,
  onPresetChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseYaw: number;
    basePitch: number;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(150, Math.floor(rect.height));

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Deep Atmospheric Manifold Backdrop
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.52, 8, w * 0.5, h * 0.5, w * 0.62);
    bgGrad.addColorStop(0, '#0f1b2e');
    bgGrad.addColorStop(0.55, '#090f1b');
    bgGrad.addColorStop(1, '#05080f');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const { corridorView, chords, transport, modMatrix, voiceLeading } = snapshot;
    const K = 16;
    const preset = corridorView.cameraPreset;
    const yaw = corridorView.orbitYaw;
    const pitch = corridorView.orbitPitch;

    // Chase-cam progress slides smoothly forward with playhead
    const playProgress = transport.playing
      ? transport.step + (transport.beat - 1) * 0.25 + transport.subTick / 400
      : transport.step;

    const camOffsetZ = preset === 3 ? playProgress * 0.45 : 0;
    const camOffsetX = preset === 2 ? -2.6 : 0;
    const camOffsetY = preset === 2 ? 0.55 : 0;

    // Anamorphic widescreen projection so the 3D manifold spans the full wide OLED cleanly
    const fovY = h * (isPopout ? 0.94 : 1.06);
    const fovX = Math.max(fovY * 1.15, w * (isPopout ? 0.54 : 0.43));
    const cx = w * 0.5;
    const cy = h * 0.54;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const project = (p: Vec3): Pt2 | null => {
      // Translate relative to camera anchor
      const tx = p.x - camOffsetX;
      const ty = p.y - camOffsetY;
      const tz = p.z - camOffsetZ;

      // Rotate around center Z=4.6 for smooth isometric orbit
      const pivotZ = 4.6;
      const rz0 = tz - pivotZ;
      const rx = tx * cosY - rz0 * sinY;
      const rz1 = tx * sinY + rz0 * cosY;

      const ry = ty * cosP - rz1 * sinP;
      const rz = ty * sinP + rz1 * cosP + pivotZ;

      const depth = rz + 2.15;
      if (depth < 0.35) return null;
      const scaleX = fovX / depth;
      const scaleY = fovY / depth;
      return {
        x: cx + rx * scaleX,
        y: cy - ry * scaleY,
        scale: scaleY,
      };
    };

    // Pre-extract 16 Z-slice geometries directly from immutable snapshot (O(1) per slice)
    const disGlyphMeta = getGlyphMeta(modMatrix.dissonance.glyphId);
    const wallStyle = disGlyphMeta?.wallStyle ?? 'ramp';

    interface SliceGeo {
      idx: number;
      z: number;
      halfW: number;
      floorY: number;
      ceilY: number;
      regY: number;
      disVal: number;
      roman: string;
      isCurrent: boolean;
      fl: Pt2 | null;
      fr: Pt2 | null;
      ml1: Pt2 | null;
      mr1: Pt2 | null;
      ml2: Pt2 | null;
      mr2: Pt2 | null;
      cl: Pt2 | null;
      cr: Pt2 | null;
      leftNode: Pt2 | null;
      rightNode: Pt2 | null;
    }

    const showArpOnRight =
      snapshot.arp.active ||
      snapshot.interaction.railMode === 'ARP' ||
      snapshot.interaction.armedDestination === 'arp';

    const arpPreviewVoicing =
      chords.voicingMidi.length > 0
        ? chords.voicingMidi
        : [
            48 + snapshot.key.tonicPc,
            48 + snapshot.key.tonicPc + (snapshot.key.mode === 'major' ? 4 : 3),
            48 + snapshot.key.tonicPc + 7,
            60 + snapshot.key.tonicPc,
          ];
    const arpSteps = showArpOnRight
      ? projectArpPattern16(
          arpPreviewVoicing,
          snapshot.arp.composer,
          snapshot.arp.glyphId,
          modMatrix.spread.effective,
          modMatrix.dissonance.effective
        )
      : null;

    const totalBars = Math.max(1, chords.bars.length);
    const pageBase = preset === 3 ? transport.step : Math.floor(transport.step / 16) * 16;
    const slices: SliceGeo[] = [];
    for (let i = 0; i < K; i++) {
      const barIdx = (pageBase + i) % totalBars;
      const bar = chords.bars[barIdx];
      const z = i * 0.84 + 0.32;

      // Dramatic corridor width & alcove geometry driven by disTarget[n] + active glyph wallStyle
      let wallMod = bar.disTarget;
      if (wallStyle === 'saw') {
        wallMod = bar.disTarget * (0.58 + 0.62 * ((i % 3) / 2));
      } else if (wallStyle === 'gate') {
        wallMod = i % 2 === 0 ? bar.disTarget * 1.18 : bar.disTarget * 0.34;
      } else if (wallStyle === 'sine' || wallStyle === 'lobe') {
        wallMod = bar.disTarget * (0.72 + 0.42 * Math.sin(i * 0.95));
      } else if (wallStyle === 'step') {
        wallMod = Math.floor(bar.disTarget * 4) / 4;
      }

      // Spans from intimate consonant channel (1.25) to full edge-to-edge widescreen canyon (3.75+) at max dissonance
      const halfW = 1.25 + wallMod * 2.35;
      const floorY = -1.04 - (1 - bar.regTarget) * 0.16;
      const ceilY = 0.86 + bar.regTarget * 0.72;
      const mid1Y = floorY + (ceilY - floorY) * 0.33;
      const mid2Y = floorY + (ceilY - floorY) * 0.67;
      const regY = floorY + 0.24 + bar.regTarget * (ceilY - floorY - 0.34);

      let rightNorm = bar.disTarget;
      if (showArpOnRight && arpSteps) {
        const st = arpSteps[i & 15];
        rightNorm =
          snapshot.arp.composer === 'CONTOUR'
            ? sampleContour(snapshot.arp.glyphId, i & 15)
            : st.midi !== null
              ? st.normY
              : sampleContour(snapshot.arp.glyphId, i & 15);
      }
      const rightY = floorY + 0.2 + rightNorm * (ceilY - floorY - 0.34);

      const isCurrent = barIdx === transport.step;

      slices.push({
        idx: barIdx,
        z,
        halfW,
        floorY,
        ceilY,
        regY,
        disVal: rightNorm,
        roman: bar.roman,
        isCurrent,
        fl: project({ x: -halfW, y: floorY, z }),
        fr: project({ x: halfW, y: floorY, z }),
        ml1: project({ x: -halfW, y: mid1Y, z }),
        mr1: project({ x: halfW, y: mid1Y, z }),
        ml2: project({ x: -halfW, y: mid2Y, z }),
        mr2: project({ x: halfW, y: mid2Y, z }),
        cl: project({ x: -halfW, y: ceilY, z }),
        cr: project({ x: halfW, y: ceilY, z }),
        leftNode: project({ x: -halfW * 0.84, y: regY, z }),
        rightNode: project({ x: halfW * 0.84, y: rightY, z }),
      });
    }

    // 2. Render Perspective Floor Grid & Terraced Corridor Walls (Back-to-Front)
    for (let i = K - 1; i >= 0; i--) {
      const s = slices[i];
      const depthAlpha = Math.max(0.14, 1 - i / (K + 2));

      // Floor transverse rib
      if (s.fl && s.fr) {
        ctx.beginPath();
        ctx.moveTo(s.fl.x, s.fl.y);
        ctx.lineTo(s.fr.x, s.fr.y);
        ctx.strokeStyle = s.isCurrent
          ? 'rgba(56, 189, 248, 0.82)'
          : `rgba(56, 189, 248, ${0.22 * depthAlpha})`;
        ctx.lineWidth = s.isCurrent ? 1.9 : 0.9;
        ctx.stroke();

        // Bar depth ticks along floor center
        if (i === 0 || i === 1 || i === 3 || i === 7 || i === 11 || i === 15) {
          const midX = (s.fl.x + s.fr.x) * 0.5;
          const midY = (s.fl.y + s.fr.y) * 0.5;
          ctx.fillStyle = s.isCurrent ? '#38bdf8' : `rgba(148, 163, 184, ${0.62 * depthAlpha})`;
          ctx.font = `600 ${Math.max(7, Math.min(10, Math.round(s.fl.scale * 0.036)))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.fillText(`BAR ${s.idx + 1}`, midX, midY + 9);
        }
      }

      // Left Wall vertical rib (Cyan / Indigo)
      if (s.fl && s.cl) {
        ctx.beginPath();
        ctx.moveTo(s.fl.x, s.fl.y);
        ctx.lineTo(s.cl.x, s.cl.y);
        ctx.strokeStyle = s.isCurrent
          ? 'rgba(34, 211, 238, 0.96)'
          : `rgba(56, 189, 248, ${0.46 * depthAlpha})`;
        ctx.lineWidth = s.isCurrent ? 2.1 : 1.1;
        ctx.stroke();
      }

      // Right Wall vertical rib (Amber / Violet tension)
      if (s.fr && s.cr) {
        ctx.beginPath();
        ctx.moveTo(s.fr.x, s.fr.y);
        ctx.lineTo(s.cr.x, s.cr.y);
        ctx.strokeStyle = s.isCurrent
          ? 'rgba(251, 191, 36, 0.96)'
          : `rgba(245, 158, 11, ${0.46 * depthAlpha})`;
        ctx.lineWidth = s.isCurrent ? 2.1 : 1.1;
        ctx.stroke();
      }

      // Connect longitudinal rails + terraced wall strata to next slice (i -> i - 1)
      if (i > 0) {
        const next = slices[i - 1];
        const drawSeg = (a: Pt2 | null, b: Pt2 | null, stroke: string, width = 1.15) => {
          if (!a || !b) return;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = stroke;
          ctx.lineWidth = width;
          ctx.stroke();
        };

        // Left wall floor, mid strata 1 & 2, ceiling
        drawSeg(s.fl, next.fl, `rgba(56, 189, 248, ${0.52 * depthAlpha})`, 1.25);
        drawSeg(s.ml1, next.ml1, `rgba(56, 189, 248, ${0.28 * depthAlpha})`, 0.95);
        drawSeg(s.ml2, next.ml2, `rgba(129, 140, 248, ${0.32 * depthAlpha})`, 0.95);
        drawSeg(s.cl, next.cl, `rgba(129, 140, 248, ${0.58 * depthAlpha})`, 1.35);

        // Right wall floor, mid strata 1 & 2, ceiling (warm amber/gold)
        drawSeg(s.fr, next.fr, `rgba(245, 158, 11, ${0.5 * depthAlpha})`, 1.25);
        drawSeg(s.mr1, next.mr1, `rgba(245, 158, 11, ${0.28 * depthAlpha})`, 0.95);
        drawSeg(s.mr2, next.mr2, `rgba(251, 146, 60, ${0.34 * depthAlpha})`, 0.95);
        drawSeg(s.cr, next.cr, `rgba(251, 146, 60, ${0.6 * depthAlpha})`, 1.35);

        // Translucent geometric wall quad wash for physical corridor depth
        if (s.fl && next.fl && next.cl && s.cl) {
          ctx.beginPath();
          ctx.moveTo(s.fl.x, s.fl.y);
          ctx.lineTo(next.fl.x, next.fl.y);
          ctx.lineTo(next.cl.x, next.cl.y);
          ctx.lineTo(s.cl.x, s.cl.y);
          ctx.closePath();
          ctx.fillStyle = `rgba(34, 211, 238, ${0.06 * depthAlpha})`;
          ctx.fill();
        }
        if (s.fr && next.fr && next.cr && s.cr) {
          ctx.beginPath();
          ctx.moveTo(s.fr.x, s.fr.y);
          ctx.lineTo(next.fr.x, next.fr.y);
          ctx.lineTo(next.cr.x, next.cr.y);
          ctx.lineTo(s.cr.x, s.cr.y);
          ctx.closePath();
          ctx.fillStyle = `rgba(245, 158, 11, ${0.06 * depthAlpha})`;
          ctx.fill();
        }
      }
    }

    // Longitudinal floor rails spanning full widescreen corridor
    for (let r = -3; r <= 3; r++) {
      const xPos = r * 0.72;
      const pNear = project({ x: xPos, y: -1.1, z: 0.32 });
      const pFar = project({ x: xPos, y: -1.1, z: K * 0.84 });
      if (pNear && pFar) {
        ctx.beginPath();
        ctx.moveTo(pNear.x, pNear.y);
        ctx.lineTo(pFar.x, pFar.y);
        ctx.strokeStyle = r === 0 ? 'rgba(56, 189, 248, 0.28)' : 'rgba(148, 163, 184, 0.13)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    }

    // 3. Draw Left & Right Glowing Harmonic Trajectory Curves
    const drawTrajectoryRibbon = (
      pts: (Pt2 | null)[],
      strokeGradColors: [string, string],
      glowColor: string
    ) => {
      const valid = pts.filter((p): p is Pt2 => p !== null);
      if (valid.length < 2) return;
      ctx.save();
      const grad = ctx.createLinearGradient(valid[0].x, valid[0].y, valid[valid.length - 1].x, valid[valid.length - 1].y);
      grad.addColorStop(0, strokeGradColors[0]);
      grad.addColorStop(1, strokeGradColors[1]);

      ctx.beginPath();
      ctx.moveTo(valid[0].x, valid[0].y);
      for (let i = 1; i < valid.length; i++) {
        const prev = valid[i - 1];
        const curr = valid[i];
        const midX = (prev.x + curr.x) * 0.5;
        const midY = (prev.y + curr.y) * 0.5;
        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
      }
      const last = valid[valid.length - 1];
      ctx.lineTo(last.x, last.y);

      ctx.shadowColor = glowColor;
      ctx.shadowBlur = 12;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    };

    drawTrajectoryRibbon(
      slices.map((s) => s.leftNode),
      ['#22d3ee', '#a855f7'],
      '#38bdf8'
    );
    drawTrajectoryRibbon(
      slices.map((s) => s.rightNode),
      showArpOnRight ? ['#fde047', '#f97316'] : ['#fbbf24', '#c084fc'],
      '#f59e0b'
    );

    // 4. Draw Glowing Harmonic Nodes & Floating Roman / ARP Labels (Back-to-Front)
    for (let i = K - 1; i >= 0; i--) {
      const s = slices[i];
      const depthAlpha = Math.max(0.22, 1 - i / (K + 1));

      if (s.leftNode) {
        const r = Math.max(2.5, Math.min(8.5, s.leftNode.scale * 0.024)) * (s.isCurrent ? 1.35 : 1);
        ctx.save();
        ctx.beginPath();
        ctx.arc(s.leftNode.x, s.leftNode.y, r, 0, Math.PI * 2);
        ctx.fillStyle = s.isCurrent ? '#e0f2fe' : '#38bdf8';
        ctx.shadowColor = '#22d3ee';
        ctx.shadowBlur = s.isCurrent ? 18 : 10;
        ctx.fill();
        ctx.restore();

        if (i < 6 || s.isCurrent) {
          ctx.fillStyle = s.isCurrent ? '#ffffff' : `rgba(224, 242, 254, ${0.9 * depthAlpha})`;
          ctx.font = `700 ${Math.max(9, Math.min(13, Math.round(s.leftNode.scale * 0.044)))}px "Inter", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(s.roman, s.leftNode.x, s.leftNode.y - r - 6);
        }
      }

      if (s.rightNode) {
        const isArpStepNow =
          showArpOnRight && transport.playing && snapshot.arp.active && snapshot.arp.stepIdx === (i & 15);
        const r =
          Math.max(2.5, Math.min(8, s.rightNode.scale * 0.022)) *
          (isArpStepNow ? 1.5 : s.isCurrent ? 1.3 : 1);
        ctx.save();
        ctx.beginPath();
        ctx.arc(s.rightNode.x, s.rightNode.y, r, 0, Math.PI * 2);
        ctx.fillStyle = isArpStepNow ? '#ffffff' : s.isCurrent ? '#fef3c7' : showArpOnRight ? '#fde047' : '#fbbf24';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = isArpStepNow || s.isCurrent ? 16 : 9;
        ctx.fill();
        ctx.restore();

        if (i < 5 || s.isCurrent || isArpStepNow) {
          ctx.fillStyle = `rgba(254, 243, 199, ${0.86 * depthAlpha})`;
          ctx.font = `600 ${Math.max(8, Math.min(11, Math.round(s.rightNode.scale * 0.036)))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          const rightLabel = showArpOnRight ? `A${(i & 15) + 1}` : `D${Math.round(s.disVal * 99)}`;
          ctx.fillText(rightLabel, s.rightNode.x, s.rightNode.y - r - 9);
        }
      }
    }

    // 5. Crisp HUD Telemetry Overlays
    ctx.textAlign = 'left';
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.fillText(
      `VIEW: FRONT-FACING 3D MANIFOLD (CAM ${preset})`,
      12,
      18
    );
    ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
    ctx.fillText(
      `CORRIDOR WIDTH: DISSONANCE (${disGlyphMeta ? `GLYPH ${disGlyphMeta.id} ${disGlyphMeta.shortLabel}` : 'STATIC'})`,
      12,
      30
    );
    ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.fillText(
      `LEFT RIBBON: CHORD CONTOUR (GLYPH ${chords.glyphId})`,
      12,
      42
    );
    if (showArpOnRight) {
      const arpGlyphMeta = getGlyphMeta(snapshot.arp.glyphId);
      ctx.fillStyle = '#fde047';
      ctx.fillText(
        `RIGHT RIBBON: ARP (${snapshot.arp.composer === 'CONTOUR' ? `GLYPH ${snapshot.arp.glyphId} ${arpGlyphMeta?.shortLabel ?? ''}` : snapshot.arp.composer})`,
        12,
        54
      );
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.fillText('O(1) LADDER PROJECTION', w - 12, 18);
    ctx.fillStyle = 'rgba(192, 132, 252, 0.92)';
    ctx.fillText(
      `VOICE-LEADING: ${voiceLeading.motion}${voiceLeading.wedgeExch !== 'OFF' ? ` / ${voiceLeading.wedgeExch}` : ''}`,
      w - 12,
      30
    );
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`STEP: BAR ${transport.bar}/${totalBars} • ${chords.activeRoman}`, w - 12, 42);
    if (snapshot.arp.active) {
      const comp = COMPOSER_PROFILES[snapshot.arp.composer];
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`ARP: ${comp.label} • ${comp.technique}`, w - 12, 54);
    }

    ctx.restore();
  }, [snapshot, isPopout]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onOrbitChange) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseYaw: snapshot.corridorView.orbitYaw,
      basePitch: snapshot.corridorView.orbitPitch,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || !onOrbitChange) return;
    const dx = (e.clientX - d.startX) / 180;
    const dy = (e.clientY - d.startY) / 180;
    onOrbitChange(d.baseYaw + dx, d.basePitch + dy);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  return (
    <div className={`corridor-wrap ${isPopout ? 'is-popout' : ''}`}>
      <canvas
        ref={canvasRef}
        className="corridor-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onPresetChange?.(1)}
        title="Drag to orbit 16 Z-slices • Double-click to reset camera"
      />
      {isPopout && onPresetChange && (
        <div className="popout-cam-bar">
          {([1, 2, 3] as CameraPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              className={`oled-seg-btn ${snapshot.corridorView.cameraPreset === p ? 'is-on-amber' : ''}`}
              onClick={() => onPresetChange(p)}
            >
              {p === 1 ? '1: TUNNEL' : p === 2 ? '2: ISO ORBIT' : '3: CHASE CAM'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
