import React from 'react';
import { durationRatioToSixteenths } from '../../engine/satbRhythms';

export type KnobVisualKind = 'duration' | 'spread' | 'cadence' | 'dissonance';

interface KnobOledGraphicProps {
  kind: KnobVisualKind;
  effective: number; // 0..1
  isActive: boolean;
}

/**
 * Pure zero-CPU reactive SVG OLED micro-display rendered directly behind each left-bay rotary knob.
 * Visually illustrates DURATION (1/16–1/1 bar), SPREAD (4-color SATB voice fan),
 * CADENCE (harmonic gravity pull into Tonic), and DISSONANCE (pure sine -> tritone interference).
 */
export const KnobOledGraphic: React.FC<KnobOledGraphicProps> = ({
  kind,
  effective,
  isActive,
}) => {
  const eff = Math.max(0, Math.min(1, effective));

  if (kind === 'duration') {
    const sixteenths = durationRatioToSixteenths(eff);
    const barX = 6;
    const maxW = 84;
    const barW = Math.max(4.5, (sixteenths / 16) * maxW);
    const tailEnd = Math.min(barX + maxW, barX + barW + 8);
    return (
      <svg
        viewBox="0 0 96 78"
        className={`hw-knob-oled-svg is-duration ${isActive ? 'is-hot' : ''}`}
        aria-hidden="true"
      >
        {/* 16-step beat grid ticks across the glass */}
        {Array.from({ length: 17 }, (_, idx) => {
          const x = barX + (idx / 16) * maxW;
          const isQuarter = idx % 4 === 0;
          return (
            <line
              key={idx}
              x1={x}
              y1={isQuarter ? 16 : 22}
              x2={x}
              y2={isQuarter ? 62 : 56}
              stroke={isQuarter ? 'rgba(56, 189, 248, 0.28)' : 'rgba(148, 163, 184, 0.13)'}
              strokeWidth={isQuarter ? 0.9 : 0.6}
            />
          );
        })}
        {/* Stretched fractional chord sustain block + subtle ADSR decay tail */}
        <path
          d={`M ${barX} 26 L ${barX + barW} 26 L ${tailEnd} 39 L ${barX + barW} 52 L ${barX} 52 Z`}
          fill="rgba(56, 189, 248, 0.22)"
          stroke="#38bdf8"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Crisp leading attack edge */}
        <line x1={barX} y1={22} x2={barX} y2={56} stroke="#7dd3fc" strokeWidth="1.8" />
        {/* End-of-note gate marker */}
        <line
          x1={barX + barW}
          y1={24}
          x2={barX + barW}
          y2={54}
          stroke="#bae6fd"
          strokeWidth="1.2"
          strokeDasharray="2 1.5"
        />
      </svg>
    );
  }

  if (kind === 'spread') {
    // 4 SATB voices fanning apart vertically around cy=39 in exact SATB colors
    const cy = 39;
    const halfSpan = 8 + eff * 21; // 8px tight close-voicing -> 29px concert-grand wide
    const voiceYs = [
      cy + halfSpan,          // Bass (bottom)
      cy + halfSpan * 0.34,   // Tenor
      cy - halfSpan * 0.34,   // Alto
      cy - halfSpan,          // Soprano (top)
    ];
    const voiceColors = ['#38bdf8', '#818cf8', '#c084fc', '#22d3ee'];
    const bow = 3 + eff * 6;
    return (
      <svg
        viewBox="0 0 96 78"
        className={`hw-knob-oled-svg is-spread ${isActive ? 'is-hot' : ''}`}
        aria-hidden="true"
      >
        {/* Outer vertical interval span brackets on left & right */}
        <line
          x1="9"
          y1={voiceYs[3]}
          x2="9"
          y2={voiceYs[0]}
          stroke="rgba(148, 163, 184, 0.28)"
          strokeWidth="0.9"
          strokeDasharray="2 2"
        />
        <line
          x1="87"
          y1={voiceYs[3]}
          x2="87"
          y2={voiceYs[0]}
          stroke="rgba(148, 163, 184, 0.28)"
          strokeWidth="0.9"
          strokeDasharray="2 2"
        />
        {/* 4 color-coded SATB voice beams fanning outward */}
        {voiceYs.map((y, idx) => {
          const midOffset = idx === 3 ? -bow * 0.35 : idx === 0 ? bow * 0.35 : 0;
          return (
            <g key={idx}>
              <path
                d={`M 7 ${y.toFixed(1)} Q 48 ${(y + midOffset).toFixed(1)} 89 ${y.toFixed(1)}`}
                fill="none"
                stroke={voiceColors[idx]}
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity={0.85}
              />
              <circle cx="9" cy={y} r="1.7" fill={voiceColors[idx]} />
              <circle cx="87" cy={y} r="1.7" fill={voiceColors[idx]} />
            </g>
          );
        })}
      </svg>
    );
  }

  if (kind === 'cadence') {
    // Magnetic harmonic gravity pulling trajectory curves into glowing right-hand Tonic Pillar
    const pull = eff;
    const pillarX = 86;
    const cy = 39;
    const upperStartY = 17 + (1 - pull) * 14;
    const lowerStartY = 61 - (1 - pull) * 14;
    const ctrlX = 44 + pull * 26;
    const midWave = (1 - pull) * 10;
    const pillarColor = pull > 0.72 ? '#34d399' : '#38bdf8';
    return (
      <svg
        viewBox="0 0 96 78"
        className={`hw-knob-oled-svg is-cadence ${isActive ? 'is-hot' : ''}`}
        aria-hidden="true"
      >
        {/* Subtle gravity well rings around tonic resolution anchor */}
        <circle
          cx={pillarX}
          cy={cy}
          r={6 + pull * 10}
          fill="none"
          stroke={pillarColor}
          strokeWidth="0.8"
          opacity={0.18 + pull * 0.32}
        />
        <circle
          cx={pillarX}
          cy={cy}
          r={3 + pull * 5}
          fill="none"
          stroke={pillarColor}
          strokeWidth="1"
          opacity={0.28 + pull * 0.4}
        />
        {/* Upper & lower voice-leading gravity arcs converging to Tonic */}
        <path
          d={`M 7 ${upperStartY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${(upperStartY + pull * 10).toFixed(1)} ${pillarX - 2} ${cy}`}
          fill="none"
          stroke={pillarColor}
          strokeWidth="1.25"
          opacity={0.35 + pull * 0.55}
        />
        <path
          d={`M 7 ${lowerStartY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${(lowerStartY - pull * 10).toFixed(1)} ${pillarX - 2} ${cy}`}
          fill="none"
          stroke={pillarColor}
          strokeWidth="1.25"
          opacity={0.35 + pull * 0.55}
        />
        {/* Center trajectory line (floating wave at 0% -> laser-locked arrow at 100%) */}
        <path
          d={`M 7 ${cy} Q 30 ${(cy - midWave).toFixed(1)} 52 ${cy} T ${pillarX - 3} ${cy}`}
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="1.4"
          strokeDasharray={pull < 0.3 ? '3 2.5' : undefined}
          opacity={0.82}
        />
        {/* Glowing Tonic Resolution Pillar on right edge */}
        <line
          x1={pillarX}
          y1="16"
          x2={pillarX}
          y2="62"
          stroke={pillarColor}
          strokeWidth={1.6 + pull * 1.4}
          strokeLinecap="round"
          opacity={0.35 + pull * 0.65}
        />
        <circle cx={pillarX} cy={cy} r={2.4 + pull * 1.2} fill={pillarColor} />
      </svg>
    );
  }

  // kind === 'dissonance' — Pure consonant sine -> rich overtones -> jagged tritone interference
  const pts: string[] = [];
  const samples = 38;
  const amp = 10 + eff * 11;
  const harmonic2 = Math.max(0, (eff - 0.18) / 0.82);
  const grit = Math.max(0, (eff - 0.55) / 0.45);
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = 5 + t * 86;
    const env = Math.sin(t * Math.PI); // gentle edge taper inside OLED cell
    const wave =
      Math.sin(t * Math.PI * 3) * 0.65 +
      Math.sin(t * Math.PI * 7.5) * 0.42 * harmonic2 +
      Math.sin(t * Math.PI * 17.2) * 0.46 * grit;
    const y = 39 - wave * amp * (0.35 + 0.65 * env);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const waveColor =
    eff < 0.3
      ? '#34d399'
      : eff < 0.65
        ? '#fbbf24'
        : eff < 0.85
          ? '#fb923c'
          : '#f43f5e';

  return (
    <svg
      viewBox="0 0 96 78"
      className={`hw-knob-oled-svg is-dissonance ${isActive ? 'is-hot' : ''}`}
      aria-hidden="true"
    >
      {/* Center zero-crossing reference line */}
      <line
        x1="5"
        y1="39"
        x2="91"
        y2="39"
        stroke="rgba(148, 163, 184, 0.16)"
        strokeWidth="0.7"
        strokeDasharray="2 2"
      />
      {/* Harmonic consonance -> tritone beating waveform */}
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={waveColor}
        strokeWidth={1.4 + grit * 0.45}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.9}
      />
    </svg>
  );
};
