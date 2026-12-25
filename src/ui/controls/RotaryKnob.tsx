import React, { useRef, useState } from 'react';
import type { KnobDestination, ModDestination } from '../../types/state';
import { KnobOledGraphic, type KnobVisualKind } from './KnobOledGraphic';

interface RotaryKnobProps {
  label: string;
  value: number;                 // 0..1 normalized (for bipolar, map -1..1 -> 0..1)
  effectiveValue?: number;       // 0..1 with active glyph modulation offset
  glyphId?: number | null;
  bipolar?: boolean;
  valueLabel?: string;           // Live musical readout under knob (e.g. "OPEN 22st", "PULL 72%")
  minLabel?: string;             // Left arc endpoint micro-hint (e.g. "CLOSE")
  maxLabel?: string;             // Right arc endpoint micro-hint (e.g. "WIDE")
  description?: string;          // Plain-English tooltip explaining what this knob does
  visualKind?: KnobVisualKind;   // Optional live OLED graphic micro-display behind knob
  modulatableDest?: KnobDestination;
  armedDestination?: ModDestination | null;
  defaultValue?: number;         // Double-click reset target (defaults to 0.5)
  muted?: boolean;               // Optional dimmed/muted visual state (e.g. Master Vol)
  compact?: boolean;             // Compact bezel sizing for upper-right Master knob
  onLabelClick?: () => void;     // Optional direct label click (e.g. instant Mute toggle)
  onChangeValue: (val: number) => void;
  onArmDest?: (dest: ModDestination | null) => void;
}

const START_ANGLE = -135;
const END_ANGLE = 135;
const DRAG_DEADBAND_PX = 4;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const a1 = Math.min(startAngle, endAngle);
  const a2 = Math.max(startAngle, endAngle);
  if (Math.abs(a2 - a1) < 0.5) return '';
  const start = polarToCartesian(cx, cy, r, a2);
  const end = polarToCartesian(cx, cy, r, a1);
  const largeArc = a2 - a1 <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Hardware Backlit Rotary Encoder with Directional Arc + Modulation Offset Arc + Live OLED Micro-Display.
 * Enforces strict 4px drag deadband so live vertical knob drags NEVER silently arm/re-patch modulation.
 */
export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  effectiveValue,
  glyphId = null,
  bipolar = false,
  valueLabel,
  minLabel,
  maxLabel,
  description,
  visualKind,
  modulatableDest,
  armedDestination,
  defaultValue = 0.5,
  muted = false,
  compact = false,
  onLabelClick,
  onChangeValue,
  onArmDest,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startVal: number;
    didDrag: boolean;
    wasArmedBefore: boolean;
  } | null>(null);

  const isArmed = Boolean(modulatableDest && armedDestination === modulatableDest);
  const clamped = Math.max(0, Math.min(1, value));
  const eff = effectiveValue !== undefined ? Math.max(0, Math.min(1, effectiveValue)) : clamped;

  const baseAngle = START_ANGLE + clamped * (END_ANGLE - START_ANGLE);
  const effAngle = START_ANGLE + eff * (END_ANGLE - START_ANGLE);
  const zeroAngle = bipolar ? 0 : START_ANGLE;

  const trackPath = describeArc(28, 28, 23, START_ANGLE, END_ANGLE);
  const valueArcPath = describeArc(28, 28, 23, zeroAngle, baseAngle);
  const modArcPath =
    glyphId !== null && Math.abs(effAngle - baseAngle) > 1.5
      ? describeArc(28, 28, 23, baseAngle, effAngle)
      : '';

  const pointerPos = polarToCartesian(28, 28, 13.5, baseAngle);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const wasArmedBefore = isArmed;
    setIsDragging(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startVal: clamped,
      didDrag: false,
      wasArmedBefore,
    };

    if (modulatableDest && onArmDest && !wasArmedBefore) {
      onArmDest(modulatableDest);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = d.startY - e.clientY;
    if (!d.didDrag && Math.abs(dy) <= DRAG_DEADBAND_PX) return;

    if (!d.didDrag) {
      d.didDrag = true;
      if (modulatableDest && onArmDest) {
        onArmDest(null);
      }
    }

    const nextVal = Math.max(0, Math.min(1, d.startVal + dy / 120));
    onChangeValue(nextVal);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!d.didDrag && d.wasArmedBefore && modulatableDest && onArmDest) {
      onArmDest(null);
    }
  };

  const handleDoubleClick = () => {
    onChangeValue(defaultValue);
  };

  const tooltipText = description
    ? `${description}${modulatableDest ? ' • Drag vertically to adjust, double-click to center, or tap label to link a Glyph 1–16.' : ''}`
    : modulatableDest
      ? 'Tap to arm for Touch-to-Touch Glyph assignment (1-16), or drag knob vertically to adjust'
      : label;

  return (
    <div
      className={`hw-knob-unit ${visualKind ? 'has-oled-bg' : ''} ${compact ? 'is-compact' : ''} ${
        muted ? 'is-muted' : ''
      } ${isArmed ? 'is-armed' : ''} ${isDragging ? 'is-dragging' : ''}`}
      title={tooltipText}
    >
      {visualKind && (
        <KnobOledGraphic
          kind={visualKind}
          effective={eff}
          isActive={isArmed || isDragging || glyphId !== null}
        />
      )}
      <button
        type="button"
        className={`hw-knob-label ${modulatableDest || onLabelClick ? 'is-armable' : ''} ${isArmed ? 'is-armed' : ''} ${
          muted ? 'is-muted' : ''
        }`}
        onClick={() => {
          if (onLabelClick) {
            onLabelClick();
          } else if (modulatableDest && onArmDest) {
            onArmDest(isArmed ? null : modulatableDest);
          }
        }}
        title={tooltipText}
      >
        <span>{label}</span>
        {glyphId !== null && <span className="hw-knob-glyph-pill">G{glyphId}</span>}
      </button>

      <div
        className="hw-knob-dial"
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        <svg viewBox="0 0 56 56" className="hw-knob-svg">
          {/* Background recessed arc */}
          <path d={trackPath} className="hw-knob-track" />
          {/* Base directional backlit arc */}
          {valueArcPath && (
            <path
              d={valueArcPath}
              className={`hw-knob-arc ${isArmed ? 'is-armed' : ''} ${muted ? 'is-muted' : ''}`}
            />
          )}
          {/* Active modulation offset arc */}
          {modArcPath && <path d={modArcPath} className="hw-knob-mod-arc" />}
          {/* Machined anodized cap */}
          <circle cx="28" cy="28" r="17.5" className="hw-knob-cap-outer" />
          <circle cx="28" cy="28" r="14.5" className="hw-knob-cap-inner" />
          {/* Position indicator line */}
          <line
            x1="28"
            y1="28"
            x2={pointerPos.x}
            y2={pointerPos.y}
            className={`hw-knob-needle ${isArmed ? 'is-armed' : ''} ${muted ? 'is-muted' : ''}`}
          />
        </svg>
      </div>

      {(valueLabel || minLabel || maxLabel) && (
        <div className="hw-knob-readout">
          {minLabel && <span className="hw-knob-end">{minLabel}</span>}
          {valueLabel && <span className={`hw-knob-val ${muted ? 'is-muted' : ''}`}>{valueLabel}</span>}
          {maxLabel && <span className="hw-knob-end">{maxLabel}</span>}
        </div>
      )}
    </div>
  );
};
