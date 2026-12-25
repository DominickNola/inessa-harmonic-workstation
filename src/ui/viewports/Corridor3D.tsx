import React, { useEffect, useRef } from 'react';
import { unifiedScheduler } from '../../audio/scheduler';
import { COMPOSER_PROFILES, projectArpPattern16 } from '../../engine/arpEngine';
import { getGlyphMeta } from '../../engine/contourTable';
import { getHarmonicColorFamily, HARMONIC_COLOR_HEX } from '../../engine/harmonyLut';
import { MelodyRoleCode, projectMelodyBarEvents } from '../../engine/melodyEngine';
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

interface BarMelodyProfile {
  leadMidi: number;
  hasSus: boolean;
  hasFlourish: boolean;
  points: { subFrac: number; midi: number; role: MelodyRoleCode }[];
}

const VOICE_COLORS = [
  '#38bdf8', // Bass (sky-blue floor foundation)
  '#818cf8', // Tenor (indigo lower-mid)
  '#c084fc', // Alto (violet upper-mid)
  '#22d3ee', // Soprano (bright cyan high vault)
];

const ARCH_SEGMENTS = 14; // Smooth cathedral dome curve (0..pi)
const SLICE_STEP_Z = 0.86;
const MIN_PITCH_MIDI = 32;
const MAX_PITCH_MIDI = 88;

function midiToNormY(midi: number): number {
  return Math.max(0, Math.min(1, (midi - MIN_PITCH_MIDI) / (MAX_PITCH_MIDI - MIN_PITCH_MIDI)));
}

/**
 * 3D+1 Vertical-Perspective Harmonic Cathedral Tunnel & Living Dissonance Dome.
 *
 * - Vertical Pitch Axis (UP = soaring melody/soprano, DOWN = bass floor):
 *   The camera rides smoothly UP & DOWN along the Melody/Soprano track looking straight
 *   down the arched tunnel into the glowing vanishing portal.
 * - Living Dissonance Dome Roof overhead:
 *   Concentric cathedral vault arches colored by each bar's 5-color functional tension.
 *   Consonance opens a lofty serene dome; high dissonance compresses & ridges the ceiling
 *   with burning amber/crimson harmonic tension ribs right in front of you.
 * - Pure O(1) projection (~220 vertices/frame, <0.4ms on Canvas 2D), hardware audio-crystal
 *   playhead lock, cached melody/arp profiles, and zero CPU shadowBlur!
 */
export const Corridor3D: React.FC<Corridor3DProps> = ({
  snapshot,
  isPopout = false,
  onOrbitChange,
  onPresetChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<InessaSnapshot>(snapshot);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseYaw: number;
    basePitch: number;
  } | null>(null);

  // Keep latest immutable snapshot in ref so the 60-FPS rAF flight loop causes ZERO React re-renders!
  snapshotRef.current = snapshot;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;
    const startClockMs = performance.now();
    let prevNowMs = startClockMs;
    let smoothBarPos = snapshotRef.current.transport.step;
    let smoothMelodyMidi = 64;
    let wasPlaying = snapshotRef.current.transport.playing;

    // Cross-frame melody profile cache: drops 18*60 = 1,080 projectMelodyBarEvents/sec to 0/sec during playback!
    let melCacheKey = '';
    let melCacheBarsRef: readonly unknown[] | null = null;
    const melCacheMap = new Map<number, BarMelodyProfile>();

    // Cross-frame arp pattern cache: drops 60 projectArpPattern16/sec to 0/sec between bar changes!
    let arpCacheKey = '';
    let arpCachePattern: ReturnType<typeof projectArpPattern16> | null = null;

    // Cache canvas layout bounds via ResizeObserver so 60-FPS rAF NEVER calls getBoundingClientRect() (0 forced reflows!)
    const initialRect = canvas.getBoundingClientRect();
    let cachedW = Math.max(320, Math.floor(initialRect.width));
    let cachedH = Math.max(150, Math.floor(initialRect.height));
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const cr = entries[0]?.contentRect;
            if (!cr) return;
            cachedW = Math.max(320, Math.floor(cr.width));
            cachedH = Math.max(150, Math.floor(cr.height));
          })
        : null;
    ro?.observe(canvas);

    const drawFrame = (nowMs: number) => {
      const snap = snapshotRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = cachedW;
      const h = cachedH;

      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = window.requestAnimationFrame(drawFrame);
        return;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const { corridorView, chords, transport, modMatrix, voiceLeading, melody, arp } = snap;
      const K = 16;
      const preset = corridorView.cameraPreset;
      const yaw = corridorView.orbitYaw;
      const pitch = corridorView.orbitPitch;
      const totalBars = Math.max(1, chords.bars.length);
      const tSec = (nowMs - startClockMs) * 0.001;
      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - prevNowMs) * 0.001));
      prevNowMs = nowMs;

      const loopEnabled = transport.loopEnabled;
      const loopStart = loopEnabled ? Math.max(0, Math.min(totalBars - 1, transport.loopStart)) : 0;
      const loopEnd = loopEnabled ? Math.max(loopStart + 1, Math.min(totalBars, transport.loopEnd)) : totalBars;
      const loopLen = Math.max(1, loopEnd - loopStart);

      const activeBarIdx = Math.max(0, Math.min(totalBars - 1, transport.step));
      const effBpm = Math.max(40, Math.min(228, transport.bpm + transport.ppmFine * 4));
      const barsPerSec = effBpm / 240; // 4 beats per bar -> BPM / 240 bars/sec

      // Hardware audio-crystal 60-FPS clock (in-chassis) with seamless PLL fallback for external pop-out windows!
      const liveAudioBarPos = !isPopout && transport.playing ? unifiedScheduler.getLivePlayheadBarPos() : null;
      if (liveAudioBarPos !== null) {
        smoothBarPos = liveAudioBarPos;
      } else {
        const rawSubFrac = transport.playing ? (transport.beat - 1) * 0.25 + transport.subTick / 400 : 0;
        const targetBarPos = activeBarIdx + rawSubFrac;

        if (!transport.playing || !wasPlaying) {
          smoothBarPos = targetBarPos;
        } else {
          smoothBarPos += dtSec * barsPerSec;
          while (smoothBarPos >= loopEnd) smoothBarPos -= loopLen;
          while (smoothBarPos < loopStart) smoothBarPos += loopLen;

          let err = targetBarPos - smoothBarPos;
          if (err > loopLen * 0.5) err -= loopLen;
          if (err < -loopLen * 0.5) err += loopLen;

          if (Math.abs(err) > 1.25) {
            smoothBarPos = targetBarPos;
          } else {
            smoothBarPos += err * Math.min(1, dtSec * 3.6);
            while (smoothBarPos >= loopEnd) smoothBarPos -= loopLen;
            while (smoothBarPos < loopStart) smoothBarPos += loopLen;
          }
        }
      }
      wasPlaying = transport.playing;

      // Derive BOTH integer anchor bar and fractional Z-slide from the exact same continuous smoothBarPos
      // so bar transitions & loop wraps are 100% seamless with zero jump!
      const visualBarIdx = ((Math.floor(smoothBarPos) % totalBars) + totalBars) % totalBars;
      const fracInBar = smoothBarPos - Math.floor(smoothBarPos);
      const advanceBar = (base: number, offset: number): number => {
        if (loopEnabled && base >= loopStart && base < loopEnd) {
          return loopStart + (((base - loopStart + offset) % loopLen) + loopLen) % loopLen;
        }
        return (((base + offset) % totalBars) + totalBars) % totalBars;
      };

      const activeSlot = chords.bars[visualBarIdx] ?? chords.bars[activeBarIdx] ?? chords.bars[0];
      const activeFnColor = HARMONIC_COLOR_HEX[getHarmonicColorFamily(activeSlot.functionTag)];

      // 1. Atmospheric Cathedral Tunnel Backdrop with Glowing Vanishing Portal
      const portalY = h * (preset === 2 ? 0.44 : 0.47);
      const bgGrad = ctx.createRadialGradient(w * 0.5, portalY, 4, w * 0.5, portalY, Math.max(w, h) * 0.72);
      bgGrad.addColorStop(0, `rgba(${activeFnColor.rgb}, 0.28)`);
      bgGrad.addColorStop(0.22, '#161b2c');
      bgGrad.addColorStop(0.58, '#080c16');
      bgGrad.addColorStop(1, '#03050a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Cached bar melody lookup (recomputed ONLY when bars/melody/key/duration/loop actually change -> 0/sec during play!)
      const globalDur = modMatrix.duration.effective;
      const nextMelCacheKey = `${melody.active ? 1 : 0}|${melody.composer}|${melody.motion}|${melody.arcBars}|${chords.glyphId}|${snap.key.tonicPc}|${snap.key.mode}|${snap.key.minorVariant}|${Math.round(globalDur * 100)}|${voiceLeading.dynamic}|${loopStart}|${loopEnd}`;
      if (melCacheBarsRef !== chords.bars || melCacheKey !== nextMelCacheKey) {
        melCacheBarsRef = chords.bars;
        melCacheKey = nextMelCacheKey;
        melCacheMap.clear();
      }

      const getBarMelodyProfile = (barIdx: number): BarMelodyProfile => {
        const cached = melCacheMap.get(barIdx);
        if (cached) return cached;

        const slot = chords.bars[barIdx];
        if (!slot) {
          const empty: BarMelodyProfile = { leadMidi: 64, hasSus: false, hasFlourish: false, points: [] };
          melCacheMap.set(barIdx, empty);
          return empty;
        }

        let result: BarMelodyProfile;
        if (melody.active) {
          if (slot.melodyEvents && slot.melodyEvents.length > 0) {
            let sum = 0;
            const pts = slot.melodyEvents.map((e) => {
              sum += e.midi;
              return { subFrac: (e.startSubdiv + e.subFrac) / 16, midi: e.midi, role: MelodyRoleCode.CHORD_TONE };
            });
            result = {
              leadMidi: sum / slot.melodyEvents.length,
              hasSus: false,
              hasFlourish: pts.length >= 4,
              points: pts,
            };
            melCacheMap.set(barIdx, result);
            return result;
          }
          if (slot.voicingMidi.length > 0) {
            const prevIdx = barIdx > loopStart ? barIdx - 1 : loopEnd - 1;
            const nextIdx = barIdx + 1 >= loopEnd ? loopStart : barIdx + 1;
            const prevSlot = chords.bars[prevIdx];
            const nextSlot = chords.bars[nextIdx];
            const evs = projectMelodyBarEvents({
              barIdx,
              curVoicing: slot.voicingMidi,
              prevVoicing: prevSlot && prevSlot.voicingMidi.length > 0 ? prevSlot.voicingMidi : null,
              nextVoicing: nextSlot && nextSlot.voicingMidi.length > 0 ? nextSlot.voicingMidi : null,
              composer: melody.composer,
              motion: melody.motion,
              arcBars: melody.arcBars,
              glyphId: chords.glyphId,
              tonicPc: snap.key.tonicPc,
              mode: snap.key.mode,
              minorVariant: snap.key.minorVariant,
              barDurRatio: slot.duration ?? globalDur,
              dissonanceEff: slot.disTarget ?? slot.dissonance ?? modMatrix.dissonance.effective,
              dynamic: slot.dynamic ?? voiceLeading.dynamic,
              noteEvents: slot.noteEvents,
            });
            if (evs.length > 0) {
              let sum = 0;
              let hasSus = false;
              let hasFlourish = false;
              const pts = evs.map((e) => {
                sum += e.midi;
                if (e.roleCode === MelodyRoleCode.SUSPENSION) hasSus = true;
                if (e.roleCode === MelodyRoleCode.FLOURISH) hasFlourish = true;
                return { subFrac: e.startSubdiv / 16, midi: e.midi, role: e.roleCode };
              });
              result = { leadMidi: sum / evs.length, hasSus, hasFlourish, points: pts };
              melCacheMap.set(barIdx, result);
              return result;
            }
          }
        }

        const topMidi =
          slot.voicingMidi.length > 0
            ? slot.voicingMidi[slot.voicingMidi.length - 1]
            : 60 + snap.key.tonicPc;
        result = {
          leadMidi: topMidi,
          hasSus: false,
          hasFlourish: false,
          points: [{ subFrac: 0, midi: topMidi, role: MelodyRoleCode.CHORD_TONE }],
        };
        melCacheMap.set(barIdx, result);
        return result;
      };

      // Camera rides smoothly UP & DOWN along the active melody altitude with critically-damped glide!
      const curMel = getBarMelodyProfile(visualBarIdx);
      const nextBarIdx = advanceBar(visualBarIdx, 1);
      const nextMel = getBarMelodyProfile(nextBarIdx);
      const targetMelodyMidi =
        melody.active && melody.lastNoteMidi !== null && transport.playing
          ? melody.lastNoteMidi
          : curMel.leadMidi * (1 - fracInBar) + nextMel.leadMidi * fracInBar;
      smoothMelodyMidi += (targetMelodyMidi - smoothMelodyMidi) * (1 - Math.exp(-dtSec * 5.5));
      const melodyRideY = -0.82 + midiToNormY(smoothMelodyMidi) * 1.55;

      // Camera Presets:
      // C1 = MELODY RIDE (60-FPS first-person UP/DOWN flight riding the melody straight into the Dissonance Dome!)
      // C2 = HIGH DOME (Elevated vaulted cathedral perspective with gentle breathing hover)
      // C3 = FREE DRONE (100% UNMOORED from bars! Swoops deep DOWN through the 16 arches, banks up under the Dissonance Dome roof, and glides smoothly BACK out!)
      const droneDepthWave = 0.5 - 0.5 * Math.cos(tSec * 0.42); // Smooth 0 -> 1 -> 0 flight down & back (~15s round trip)
      const droneSwayX = Math.sin(tSec * 0.62) * 1.05;
      const droneArcY = Math.sin(tSec * 0.42) * 0.52 + Math.cos(tSec * 0.84) * 0.16;
      const droneLookYaw = Math.sin(tSec * 0.31) * 0.36;
      const droneLookPitch = 0.11 + Math.sin(tSec * 0.55) * 0.14;

      const camOffsetX =
        preset === 3 ? droneSwayX : preset === 2 ? -1.35 + Math.sin(tSec * 0.45) * 0.28 : 0;
      const camOffsetY =
        preset === 3
          ? -0.22 + droneArcY + melodyRideY * 0.22
          : preset === 2
            ? melodyRideY * 0.32 + 0.5 + Math.sin(tSec * 0.6) * 0.08
            : melodyRideY * 0.58 - 0.08;
      const camSlideZ =
        preset === 3
          ? -0.35 + droneDepthWave * 8.6 // Flies deep down through the cathedral dome and smoothly pulls back out!
          : fracInBar * SLICE_STEP_Z;
      const camYaw = yaw + (preset === 3 ? droneLookYaw : 0);
      const camPitch = pitch + (preset === 3 ? droneLookPitch : preset === 2 ? -0.14 : 0.03);

      const fovY = h * (isPopout ? 0.96 : 1.08);
      const fovX = Math.max(fovY * 1.08, w * (isPopout ? 0.50 : 0.42));
      const cx = w * 0.5;
      const cy = h * (preset === 3 ? 0.54 : 0.52);

      const cosY = Math.cos(camYaw);
      const sinY = Math.sin(camYaw);
      const cosP = Math.cos(camPitch);
      const sinP = Math.sin(camPitch);

      const project = (p: Vec3): Pt2 | null => {
        const tx = p.x - camOffsetX;
        const ty = p.y - camOffsetY;
        const tz = p.z - camSlideZ;

        // In C3 Free Drone, rotate directly around the flying camera lens (true FPV drone steering!);
        // In C1/C2, orbit gracefully around mid-tunnel Z=4.4.
        const pivotZ = preset === 3 ? 0 : 4.4;
        const rz0 = tz - pivotZ;
        const rx = tx * cosY - rz0 * sinY;
        const rz1 = tx * sinY + rz0 * cosY;

        const ry = ty * cosP - rz1 * sinP;
        const rz = ty * sinP + rz1 * cosP + pivotZ;

        const depth = rz + (preset === 3 ? 1.55 : 1.95);
        if (depth < 0.25) return null;
        const scaleX = fovX / depth;
        const scaleY = fovY / depth;
        return {
          x: cx + rx * scaleX,
          y: cy - ry * scaleY,
          scale: scaleY,
        };
      };

      const disGlyphMeta = getGlyphMeta(modMatrix.dissonance.glyphId);
      const wallStyle = disGlyphMeta?.wallStyle ?? 'ramp';

    // Build K+1 lookahead tunnel slices starting at visualBarIdx so upcoming bars rush seamlessly toward you!
    interface TunnelSlice {
      sliceIdx: number;
      barIdx: number;
      z: number;
      halfW: number;
      floorY: number;
      domePeakY: number;
      disVal: number;
      roman: string;
      fnRgb: string;
      fnBright: string;
      isCurrent: boolean;
      archPts: (Pt2 | null)[];
      fl: Pt2 | null;
      fr: Pt2 | null;
      voicePts: (Pt2 | null)[];
      melodyMainPt: Pt2 | null;
      melodySubPts: { pt: Pt2; role: MelodyRoleCode; midi: number }[];
      melodyMidi: number;
      hasSus: boolean;
      hasFlourish: boolean;
    }

      const pageBase = preset === 3 ? Math.floor(activeBarIdx / 16) * 16 : visualBarIdx;
      const slices: TunnelSlice[] = [];
      for (let i = 0; i < K; i++) {
        const barIdx = preset === 3 ? (pageBase + i) % totalBars : advanceBar(pageBase, i);
        const bar = chords.bars[barIdx];
        const z = i * SLICE_STEP_Z + 0.55;

        // Dissonance drives the LIVING DOME ROOF overhead! (Locked to barIdx so sculpted geometry never shifts on bar transitions!)
        let disMod = Math.max(bar.disTarget, bar.tension / 6);
        if (wallStyle === 'saw') {
          disMod = disMod * (0.68 + 0.45 * ((barIdx % 3) / 2));
        } else if (wallStyle === 'gate') {
          disMod = barIdx % 2 === 0 ? Math.min(1, disMod * 1.2) : disMod * 0.45;
        } else if (wallStyle === 'sine' || wallStyle === 'lobe') {
          disMod = disMod * (0.76 + 0.34 * Math.sin(barIdx * 0.9));
        } else if (wallStyle === 'step') {
          disMod = Math.floor(disMod * 4) / 4;
        }
        disMod = Math.max(0.06, Math.min(1, disMod));

        // Spread widens the cathedral base; Dissonance pulls & sculpts the overhead dome ceiling down toward you!
        const spreadEff = bar.spread ?? modMatrix.spread.effective;
        const halfW = 2.05 + spreadEff * 0.75 + disMod * 0.32;
        const floorY = -1.12;
        // Consonance = lofty 2.05m vaulted cathedral ceiling; High Dissonance = intense low pressing dome (1.08m)!
        const domeRadiusY = 2.05 - disMod * 0.88;
        const domePeakY = floorY + domeRadiusY;

        const fnFamily = getHarmonicColorFamily(bar.functionTag);
        const fnHex = HARMONIC_COLOR_HEX[fnFamily];

        // Semicircular / Gothic-Dissonance Dome Arch across θ = π (left floor) -> π/2 (roof apex) -> 0 (right floor)
        const archPts: (Pt2 | null)[] = new Array(ARCH_SEGMENTS + 1);
        for (let a = 0; a <= ARCH_SEGMENTS; a++) {
          const t = a / ARCH_SEGMENTS; // 0 (left) -> 0.5 (apex) -> 1 (right)
          const theta = Math.PI * (1 - t); // π -> 0
          const sinT = Math.sin(theta);
          const cosT = Math.cos(theta);

          // Harmonic dissonance ripple sculpted right into the dome roof!
          const roofWeight = Math.pow(sinT, 1.35);
          const tensionRidge =
            disMod > 0.25
              ? Math.sin(t * Math.PI * 6 + barIdx * 0.7) * (disMod - 0.22) * 0.22 * roofWeight
              : 0;
          // High tension pinches apex slightly into a dramatic gothic cathedral arch
          const gothicApex = Math.pow(sinT, 1.0 + disMod * 0.45);
          const ax = cosT * halfW;
          const ay = floorY + gothicApex * domeRadiusY - tensionRidge;
          archPts[a] = project({ x: ax, y: ay, z });
        }

        // 4-Voice SATB vertical altitude nodes (stacked UP-DOWN inside the tunnel, gently spread laterally so all 4 shine!)
        const voicePts: (Pt2 | null)[] = [];
        const voicing = bar.voicingMidi;
        const vCount = Math.min(4, voicing.length);
        for (let v = 0; v < vCount; v++) {
          const normY = midiToNormY(voicing[v]);
          const vy = floorY + 0.14 + normY * (domeRadiusY * 0.78);
          // Subtle cathedral nave symmetry (Bass centered on floor, Tenor/Alto flanking slightly, Soprano high center)
          const vx = v === 0 ? 0 : v === 1 ? -0.46 : v === 2 ? 0.46 : 0;
          voicePts.push(project({ x: vx, y: vy, z }));
        }

        // Melody Highway spine right down the center (UP-DOWN vertical pitch track!)
        const melProf = getBarMelodyProfile(barIdx);
        const melNorm = midiToNormY(melProf.leadMidi);
        const melY = floorY + 0.22 + melNorm * (domeRadiusY * 0.80);
        const melodyMainPt = project({ x: 0, y: melY, z });

        const melodySubPts: { pt: Pt2; role: MelodyRoleCode; midi: number }[] = [];
        for (let p = 0; p < melProf.points.length; p++) {
          const mp = melProf.points[p];
          const pz = z + mp.subFrac * SLICE_STEP_Z;
          const py = floorY + 0.22 + midiToNormY(mp.midi) * (domeRadiusY * 0.80);
          const proj = project({ x: 0, y: py, z: pz });
          if (proj) melodySubPts.push({ pt: proj, role: mp.role, midi: mp.midi });
        }

        slices.push({
          sliceIdx: i,
          barIdx,
          z,
          halfW,
          floorY,
          domePeakY,
          disVal: disMod,
          roman: bar.roman,
          fnRgb: fnHex.rgb,
          fnBright: fnHex.bright,
          isCurrent: preset === 3 ? barIdx === activeBarIdx : i === 0,
          archPts,
          fl: archPts[0],
          fr: archPts[ARCH_SEGMENTS],
          voicePts,
          melodyMainPt,
          melodySubPts,
          melodyMidi: melProf.leadMidi,
          hasSus: melProf.hasSus,
          hasFlourish: melProf.hasFlourish,
        });
      }

      // 2. Luminous Vanishing Portal Sun/Arch at Tunnel Horizon (back of tunnel)
      const farSlice = slices[K - 1];
      if (farSlice && farSlice.fl && farSlice.fr) {
        const farApex = farSlice.archPts[Math.floor(ARCH_SEGMENTS / 2)];
        if (farApex) {
          const px = (farSlice.fl.x + farSlice.fr.x) * 0.5;
          const py = (farSlice.fl.y + farApex.y) * 0.52;
          const pr = Math.max(18, Math.abs(farSlice.fr.x - farSlice.fl.x) * 0.72);
          ctx.save();
          const sunGrad = ctx.createRadialGradient(px, py, 2, px, py, pr);
          sunGrad.addColorStop(0, `rgba(254, 240, 138, 0.52)`);
          sunGrad.addColorStop(0.35, `rgba(${activeFnColor.rgb}, 0.24)`);
          sunGrad.addColorStop(1, 'rgba(5, 8, 15, 0)');
          ctx.fillStyle = sunGrad;
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 3. Render Cathedral Tunnel Back-to-Front (Arched Dissonance Dome Roof + Longitudinal Vault Ribs + Bass Floor)
      for (let i = K - 1; i >= 0; i--) {
        const s = slices[i];
        const relZ = Math.max(0, s.z - camSlideZ);
        const depthAlpha = Math.max(0.14, 1 - relZ / (K * SLICE_STEP_Z + 1.2));

        // Longitudinal vault purlins & translucent dissonance dome skin connecting slice i -> i-1
        if (i > 0) {
          const next = slices[i - 1];

          // Translucent glowing Dissonance Dome roof wash across top crown segments (a = 3..11)
          const crownStart = 3;
          const crownEnd = ARCH_SEGMENTS - 3;
          const a0 = s.archPts[crownStart];
          const b0 = next.archPts[crownStart];
          if (a0 && b0) {
            ctx.save();
            ctx.beginPath();
            for (let a = crownStart; a <= crownEnd; a++) {
              const pt = s.archPts[a];
              if (!pt) continue;
              if (a === crownStart) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            }
            for (let a = crownEnd; a >= crownStart; a--) {
              const pt = next.archPts[a];
              if (pt) ctx.lineTo(pt.x, pt.y);
            }
            ctx.closePath();
            // High dissonance shifts the dome roof glow from cool sapphire/emerald into hot amber/crimson plasma!
            const domeColor =
              s.disVal > 0.68
                ? `rgba(244, 63, 94, ${(0.12 + s.disVal * 0.14) * depthAlpha})`
                : s.disVal > 0.42
                  ? `rgba(251, 191, 36, ${(0.09 + s.disVal * 0.11) * depthAlpha})`
                  : `rgba(${s.fnRgb}, ${(0.07 + s.disVal * 0.08) * depthAlpha})`;
            ctx.fillStyle = domeColor;
            ctx.fill();
            ctx.restore();
          }

          // Longitudinal vaulted ribs receding straight into the horizon (every 2nd arch segment + apex!)
          for (let a = 0; a <= ARCH_SEGMENTS; a += 2) {
            const p1 = s.archPts[a];
            const p2 = next.archPts[a];
            if (!p1 || !p2) continue;
            const isApex = a === Math.floor(ARCH_SEGMENTS / 2);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = isApex
              ? s.disVal > 0.62
                ? `rgba(251, 113, 133, ${0.72 * depthAlpha})`
                : `rgba(253, 224, 71, ${0.62 * depthAlpha})`
              : `rgba(${s.fnRgb}, ${(a === 0 || a === ARCH_SEGMENTS ? 0.48 : 0.28) * depthAlpha})`;
            ctx.lineWidth = isApex ? 1.5 : 0.9;
            ctx.stroke();
          }
        }

        // Concentric Arched Cathedral Rib (Full 180° Dome Arch glowing with functional tension!)
        ctx.save();
        ctx.beginPath();
        let started = false;
        for (let a = 0; a <= ARCH_SEGMENTS; a++) {
          const pt = s.archPts[a];
          if (!pt) continue;
          if (!started) {
            ctx.moveTo(pt.x, pt.y);
            started = true;
          } else {
            ctx.lineTo(pt.x, pt.y);
          }
        }
        if (started) {
          const archStroke = s.isCurrent
            ? s.fnBright
            : s.disVal > 0.72
              ? `rgba(251, 113, 133, ${0.85 * depthAlpha})`
              : `rgba(${s.fnRgb}, ${(0.45 + s.disVal * 0.4) * depthAlpha})`;
          if (s.isCurrent || relZ < 2.2) {
            ctx.strokeStyle = s.disVal > 0.72 ? '#fb7185' : s.fnBright;
            ctx.globalAlpha = s.isCurrent ? 0.24 : 0.14;
            ctx.lineWidth = s.isCurrent ? 7.2 : 4.2;
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
          ctx.strokeStyle = archStroke;
          ctx.lineWidth = s.isCurrent ? 2.4 : 1.05 + depthAlpha * 0.9;
          ctx.stroke();
        }
        ctx.restore();

        // Floor transverse bar-gate line + floating Roman/Bar readout
        if (s.fl && s.fr) {
          ctx.beginPath();
          ctx.moveTo(s.fl.x, s.fl.y);
          ctx.lineTo(s.fr.x, s.fr.y);
          ctx.strokeStyle = s.isCurrent
            ? `rgba(${s.fnRgb}, 0.92)`
            : `rgba(${s.fnRgb}, ${0.24 * depthAlpha})`;
          ctx.lineWidth = s.isCurrent ? 2.0 : 0.9;
          ctx.stroke();

          if (s.isCurrent || s.barIdx % 2 === 0) {
            const midX = (s.fl.x + s.fr.x) * 0.5;
            const midY = (s.fl.y + s.fr.y) * 0.5;
            const fs = Math.max(7.5, Math.min(11, Math.round(s.fl.scale * 0.036)));
            ctx.font = `${s.isCurrent ? 800 : 600} ${fs}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.fillStyle = s.isCurrent ? '#ffffff' : `rgba(226, 232, 240, ${0.72 * depthAlpha})`;
            ctx.fillText(`${s.barIdx + 1} ${s.roman}`, midX, midY + fs + 1);
          }
        }
      }

      // 4. Longitudinal Floor Rails (Bass highway receding into the portal)
      const railNearZ = Math.max(0.45, camSlideZ - 0.65);
      for (let r = -2; r <= 2; r++) {
        const xPos = r * 0.72;
        const pNear = project({ x: xPos, y: -1.12, z: railNearZ });
        const pFar = project({ x: xPos, y: -1.12, z: K * SLICE_STEP_Z });
        if (pNear && pFar) {
          ctx.beginPath();
          ctx.moveTo(pNear.x, pNear.y);
          ctx.lineTo(pFar.x, pFar.y);
          ctx.strokeStyle = r === 0 ? 'rgba(56, 189, 248, 0.34)' : 'rgba(148, 163, 184, 0.12)';
          ctx.lineWidth = r === 0 ? 1.15 : 0.8;
          ctx.stroke();
        }
      }

      // 5. 4-Voice SATB Vertical-Altitude Strands flying down the tunnel (UP-DOWN voice-leading ribbons!)
      for (let v = 0; v < 4; v++) {
        const pts: Pt2[] = [];
        for (let i = 0; i < K; i++) {
          const pt = slices[i].voicePts[v];
          if (pt) pts.push(pt);
        }
        if (pts.length < 2) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1];
          const curr = pts[i];
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        ctx.strokeStyle = VOICE_COLORS[v];
        ctx.globalAlpha = v === 0 || v === 3 ? 0.16 : 0.10;
        ctx.lineWidth = v === 0 || v === 3 ? 4.8 : 3.2;
        ctx.stroke();
        ctx.globalAlpha = v === 0 || v === 3 ? 0.58 : 0.36;
        ctx.lineWidth = v === 0 || v === 3 ? 1.7 : 1.15;
        ctx.stroke();
        ctx.restore();
      }

      // 6. RADIANT PEARL-GOLD MELODY HIGHWAY (The Vertical Spine You Ride Along!)
      const allMelPts: { pt: Pt2; role: MelodyRoleCode; midi: number; isFront: boolean }[] = [];
      for (let i = 0; i < K; i++) {
        const s = slices[i];
        for (let p = 0; p < s.melodySubPts.length; p++) {
          const mp = s.melodySubPts[p];
          allMelPts.push({ ...mp, isFront: s.isCurrent });
        }
      }

      if (allMelPts.length >= 2) {
        ctx.save();
        const grad = ctx.createLinearGradient(
          allMelPts[0].pt.x,
          allMelPts[0].pt.y,
          allMelPts[allMelPts.length - 1].pt.x,
          allMelPts[allMelPts.length - 1].pt.y
        );
        grad.addColorStop(0, '#fffbeb');
        grad.addColorStop(0.28, '#fde047');
        grad.addColorStop(0.75, '#f59e0b');
        grad.addColorStop(1, 'rgba(251, 191, 36, 0.25)');

        // Vertical drop-shadow struts from Melody down to floor (locked to barIdx so they never flash on bar wraps!)
        for (let i = 0; i < K; i++) {
          const s = slices[i];
          if (s.barIdx % 2 !== 0 || !s.melodyMainPt || !s.fl || !s.fr) continue;
          const relZ = Math.max(0, s.z - camSlideZ);
          const strutAlpha = Math.max(0.08, 0.34 - (relZ / (K * SLICE_STEP_Z)) * 0.28);
          const floorMidX = (s.fl.x + s.fr.x) * 0.5;
          const floorMidY = (s.fl.y + s.fr.y) * 0.5;
          ctx.beginPath();
          ctx.moveTo(s.melodyMainPt.x, s.melodyMainPt.y);
          ctx.lineTo(floorMidX, floorMidY);
          ctx.strokeStyle = `rgba(253, 224, 71, ${strutAlpha})`;
          ctx.lineWidth = 0.85;
          ctx.setLineDash([2, 3]);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // Singing golden melody ribbon curve (multi-pass neon glow — ZERO CPU shadowBlur!)
        ctx.beginPath();
        ctx.moveTo(allMelPts[0].pt.x, allMelPts[0].pt.y);
        for (let i = 1; i < allMelPts.length; i++) {
          const prev = allMelPts[i - 1].pt;
          const curr = allMelPts[i].pt;
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
        }
        const lastPt = allMelPts[allMelPts.length - 1].pt;
        ctx.lineTo(lastPt.x, lastPt.y);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.lineWidth = melody.active ? 9.5 : 7.0;
        ctx.stroke();
        ctx.strokeStyle = grad;
        ctx.lineWidth = melody.active ? 3.2 : 2.3;
        ctx.stroke();
        ctx.restore();

        // Draw luminous Melody Note Orbs (2-pass halo + core — ZERO CPU shadowBlur!)
        ctx.save();
        for (let i = allMelPts.length - 1; i >= 0; i--) {
          const item = allMelPts[i];
          const isSus = item.role === MelodyRoleCode.SUSPENSION;
          const isFlourish = item.role === MelodyRoleCode.FLOURISH;
          const r =
            Math.max(2.0, Math.min(7.5, item.pt.scale * (isFlourish ? 0.015 : 0.021))) *
            (item.isFront ? 1.3 : 1);

          ctx.globalAlpha = item.isFront ? 0.28 : 0.18;
          ctx.fillStyle = isSus ? '#fb7185' : '#facc15';
          ctx.beginPath();
          ctx.arc(item.pt.x, item.pt.y, r * (item.isFront ? 2.25 : 1.85), 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = 1;
          ctx.fillStyle = isSus ? '#fda4af' : isFlourish ? '#ffffff' : '#fef08a';
          ctx.beginPath();
          ctx.arc(item.pt.x, item.pt.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 7. Live ARP Ring Pulses orbiting the active cathedral gate arch when ARP is active! (Cached per bar!)
      const activeArchSlice = slices.find((sl) => sl.isCurrent) ?? slices[0];
      if (arp.active && activeArchSlice) {
        const activeVoicing =
          activeSlot.voicingMidi.length > 0
            ? activeSlot.voicingMidi
            : [48 + snap.key.tonicPc, 55 + snap.key.tonicPc, 60 + snap.key.tonicPc];
        const nextArpKey = `${activeVoicing.join(',')}|${arp.composer}|${arp.glyphId}|${Math.round(modMatrix.spread.effective * 100)}|${Math.round(modMatrix.dissonance.effective * 100)}`;
        if (arpCacheKey !== nextArpKey || !arpCachePattern) {
          arpCacheKey = nextArpKey;
          arpCachePattern = projectArpPattern16(
            activeVoicing,
            arp.composer,
            arp.glyphId,
            modMatrix.spread.effective,
            modMatrix.dissonance.effective
          );
        }
        const pattern = arpCachePattern;
        const s0 = activeArchSlice;
        ctx.save();
        for (let step = 0; step < 16; step++) {
          const pt = pattern[step];
          if (pt.midi === null) continue;
          const archFrac = (step + 0.5) / 16;
          const theta = Math.PI * (1 - archFrac);
          const ax = Math.cos(theta) * (s0.halfW * 0.92);
          const ay = s0.floorY + Math.sin(theta) * ((s0.domePeakY - s0.floorY) * 0.92);
          const proj = project({ x: ax, y: ay, z: s0.z });
          if (!proj) continue;
          const isStepNow = transport.playing && arp.stepIdx === step;
          const col = VOICE_COLORS[Math.max(0, Math.min(3, pt.voiceIdx))];
          const baseR = isStepNow ? 5.5 : 2.6;

          ctx.globalAlpha = isStepNow ? 0.32 : 0.18;
          ctx.fillStyle = isStepNow ? '#fde047' : col;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, baseR * 2.1, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = 1;
          ctx.fillStyle = isStepNow ? '#ffffff' : col;
          ctx.beginPath();
          ctx.arc(proj.x, proj.y, baseR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 8. Crisp HUD Telemetry Overlays
      const camLabel =
        preset === 1 ? 'C1: MELODY RIDE' : preset === 2 ? 'C2: HIGH DOME' : 'C3: FREE DRONE';
      ctx.textAlign = 'left';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
      ctx.fillText(`TUNNEL: ${camLabel}`, 12, 17);
      ctx.fillStyle = activeSlot.disTarget > 0.62 ? '#fda4af' : 'rgba(251, 191, 36, 0.92)';
      ctx.fillText(
        `DOME ROOF: DISSONANCE ${Math.round(Math.max(activeSlot.disTarget, activeSlot.tension / 6) * 100)}%${
          disGlyphMeta ? ` (G${disGlyphMeta.id} ${disGlyphMeta.shortLabel})` : ''
        }`,
        12,
        29
      );
      ctx.fillStyle = '#fde68a';
      ctx.fillText(
        `UP/DOWN SPINE: ${melody.active ? `MELODY (${melody.composer} • ${melody.motion})` : 'SOPRANO LEAD'}`,
        12,
        41
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = activeFnColor.bright;
      ctx.fillText(`${activeSlot.functionTag} • BAR ${transport.bar}/${totalBars} • ${chords.activeRoman}`, w - 12, 17);
      ctx.fillStyle = 'rgba(192, 132, 252, 0.92)';
      ctx.fillText(
        `MOTION: ${voiceLeading.motion}${voiceLeading.wedgeExch !== 'OFF' ? ` / ${voiceLeading.wedgeExch}` : ''}`,
        w - 12,
        29
      );
      if (arp.active) {
        const comp = COMPOSER_PROFILES[arp.composer];
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(`ARCH ARP: ${comp.label} • ${arp.rate}`, w - 12, 41);
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [isPopout]);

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
        title="Vertical Melody Tunnel & Dissonance Dome • Drag to steer/orbit • Double-click to reset to C1 Melody Ride"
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
              {p === 1 ? '1: MELODY RIDE' : p === 2 ? '2: HIGH DOME' : '3: FREE DRONE'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
