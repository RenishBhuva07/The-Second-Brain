import { memo, type ReactNode } from 'react';
import {
  BLUEPRINT_VIEWBOX,
  BP_INK,
  BP_MUTED,
  type CategoryArtworkVariant,
} from './types';

interface BlueprintCanvasProps {
  uid: string;
  accent: string;
  variant: CategoryArtworkVariant;
  className?: string;
  /** Optional extra <defs> (e.g. domain-specific <clipPath>s) scoped with `uid`. */
  defs?: ReactNode;
  children: ReactNode;
}

/**
 * Shared Neural Blueprint SVG canvas.
 * Provides a fine clipped micro-circuit dot pattern (`nb-dots-${uid}`) and
 * subtle volume gradient (`nb-vol-${uid}`), without any full-canvas CAD grids
 * or text labels so every domain composition reads as pure bespoke artwork.
 */
export const BlueprintCanvas = memo(function BlueprintCanvas({
  uid,
  accent,
  variant,
  className = '',
  defs,
  children,
}: BlueprintCanvasProps) {
  const dotsId = `nb-dots-${uid}`;
  const volGradId = `nb-vol-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={BLUEPRINT_VIEWBOX[variant]}
      preserveAspectRatio="xMaxYMid slice"
      fill="none"
      focusable="false"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <pattern id={dotsId} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="8" cy="8" r="0.85" fill={accent} fillOpacity="0.45" />
          <path
            d="M 16 0 L 0 0 0 16"
            stroke={BP_MUTED}
            strokeWidth="0.35"
            strokeOpacity="0.22"
            fill="none"
          />
        </pattern>

        <linearGradient id={volGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={accent} stopOpacity="0.14" />
          <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
        </linearGradient>

        {defs}
      </defs>

      {children}
    </svg>
  );
});

interface BlueprintNodeProps {
  cx: number;
  cy: number;
  r: number;
  stroke?: string;
  surfaceFill: string;
  innerRing?: boolean;
  coreFill?: string;
  strokeWidth?: number;
}

/**
 * Precision hollow multi-ring node matching NeuralConsciousnessArtwork's
 * node craft: solid surface knockout + crisp outer ring + optional inner ring & core.
 */
export function BlueprintNode({
  cx,
  cy,
  r,
  stroke = BP_INK,
  surfaceFill,
  innerRing = true,
  coreFill,
  strokeWidth = 2.1,
}: BlueprintNodeProps) {
  return (
    <g>
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={surfaceFill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      {innerRing && (
        <circle
          cx={cx}
          cy={cy}
          r={Number((r * 0.52).toFixed(1))}
          stroke={stroke}
          strokeWidth="1.05"
          strokeOpacity="0.72"
        />
      )}
      {coreFill && (
        <circle
          cx={cx}
          cy={cy}
          r={Number((r * 0.25).toFixed(1))}
          fill={coreFill}
        />
      )}
    </g>
  );
}

interface BlueprintViaMatrixProps {
  originX: number;
  originY: number;
  cols?: number;
  rows?: number;
  step?: number;
  fill?: string;
  opacity?: number;
}

/** Micro-via dot matrix accent matching NeuralConsciousnessArtwork's digital hemisphere. */
export function BlueprintViaMatrix({
  originX,
  originY,
  cols = 3,
  rows = 3,
  step = 13,
  fill = BP_MUTED,
  opacity = 0.5,
}: BlueprintViaMatrixProps) {
  const dots: Array<{ x: number; y: number }> = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      dots.push({ x: originX + c * step, y: originY + r * step });
    }
  }
  return (
    <g opacity={opacity}>
      {dots.map((d, idx) => (
        <circle key={idx} cx={d.x} cy={d.y} r="1.45" fill={fill} />
      ))}
    </g>
  );
}
