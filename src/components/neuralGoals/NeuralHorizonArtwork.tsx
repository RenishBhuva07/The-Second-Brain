import { memo, useId } from 'react';

interface NeuralHorizonArtworkProps {
  className?: string;
}

const HORIZON_STROKE = 'var(--ng-horizon, rgb(220 38 68))';
const HORIZON_SUB_STROKE = 'var(--ng-horizon-2, rgb(190 72 92))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 420;

// Destination horizon node coordinates (upper-right)
const HORIZON_TARGET = { x: 696, y: 224 };

// Directional learning trajectory from lower-left through central junction to upper-right horizon
const TRAJECTORY_PATH =
  `M 96 694 L 196 622 L 296 558 L 386 536 L ${CX} ${CY} L 582 326 L ${HORIZON_TARGET.x} ${HORIZON_TARGET.y}`;

const TRAJECTORY_NODES: ReadonlyArray<{
  x: number;
  y: number;
  r: number;
  destination?: boolean;
}> = [
  { x: 96, y: 694, r: 7.5 },
  { x: 196, y: 622, r: 8.5 },
  { x: 296, y: 558, r: 9.5 },
  { x: 386, y: 536, r: 9 },
  { x: 582, y: 326, r: 9 },
  { x: HORIZON_TARGET.x, y: HORIZON_TARGET.y, r: 10.5, destination: true },
];

const CONSTRUCTION_LINES: readonly string[] = [
  // Primary orthogonal axes
  `M ${CX} 56 L ${CX} 784`,
  `M 150 ${CY} L 790 ${CY}`,
  // 45-degree geometric diagonals
  'M 218 168 L 722 672',
  'M 218 672 L 722 168',
];

const ORBITAL_RINGS: ReadonlyArray<{
  r: number;
  stroke: string;
  width: number;
  dash?: string;
  opacity: number;
}> = [
  { r: 356, stroke: MUTED_STROKE, width: 0.9, dash: '10 12', opacity: 0.42 },
  { r: 310, stroke: HORIZON_SUB_STROKE, width: 1.05, dash: '26 10 8 10', opacity: 0.56 },
  { r: 234, stroke: HORIZON_STROKE, width: 1.85, opacity: 0.72 },
  { r: 154, stroke: MUTED_STROKE, width: 0.9, opacity: 0.44 },
  { r: 74, stroke: HORIZON_STROKE, width: 2.0, opacity: 0.78 },
];

// Precision compass ticks along the r=338 outer ring every 10 degrees
const ORBITAL_TICKS = Array.from({ length: 36 }, (_, idx) => {
  const angle = (idx * 10 * Math.PI) / 180;
  const major = idx % 3 === 0;
  const rInner = major ? 332 : 335;
  const rOuter = major ? 344 : 341;
  return {
    x1: Number((CX + Math.cos(angle) * rInner).toFixed(1)),
    y1: Number((CY + Math.sin(angle) * rInner).toFixed(1)),
    x2: Number((CX + Math.cos(angle) * rOuter).toFixed(1)),
    y2: Number((CY + Math.sin(angle) * rOuter).toFixed(1)),
    major,
  };
});

// Secondary dashed neural connections across orbital intersections
const SECONDARY_CONNECTIONS: ReadonlyArray<{ d: string; accent?: boolean }> = [
  { d: 'M 296 420 L 386 638 L 576 240 L 676 420' },
  { d: `M ${CX} ${CY} L 676 420`, accent: true },
  { d: 'M 676 420 L 784 366', accent: true },
];

// Stepped PCB-style circuit pathways extending outward from the orbital framework
const CIRCUIT_PATHWAYS: ReadonlyArray<{ d: string; secondary?: boolean }> = [
  // Upper-left stepped bus
  { d: 'M 334 246 L 194 246 L 194 148 L 86 148' },
  { d: 'M 334 256 L 204 256 L 204 158 L 116 158', secondary: true },
  // Lower-left stepped bus
  { d: 'M 296 558 L 178 558 L 178 604 L 112 604', secondary: true },
  // Upper-right horizon bus
  { d: `M 608 264 L 722 264 L 722 152 L 844 152` },
  { d: 'M 622 274 L 732 274 L 732 162 L 820 162', secondary: true },
  // Lower-right stepped bus
  { d: 'M 618 594 L 742 594 L 742 686 L 848 686' },
  { d: 'M 618 604 L 732 604 L 732 696 L 824 696', secondary: true },
];

const ORBITAL_JUNCTION_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 334, y: 246, r: 6.5 },
  { x: 576, y: 240, r: 6.5 },
  { x: 296, y: 420, r: 6.5 },
  { x: 676, y: 420, r: 6.5 },
  { x: 386, y: 638, r: 6.5 },
  { x: 618, y: 594, r: 6.5 },
  { x: 784, y: 366, r: 6 },
];

const TERMINAL_POINTS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 86, y: 148, r: 3.2 },
  { x: 112, y: 604, r: 2.8 },
  { x: 844, y: 152, r: 3.2 },
  { x: 848, y: 686, r: 3.2 },
];

/**
 * Bespoke Neural Horizon SVG illustration for the Neural Goals overview page watermark:
 * a precision orbital target intersected by a diagonal learning trajectory progressing
 * from lower-left milestones through the central junction toward a future horizon node.
 */
export const NeuralHorizonArtwork = memo(function NeuralHorizonArtwork({
  className = '',
}: NeuralHorizonArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const trajectoryGradId = `nhz-traj-grad-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="40 36 860 770"
      preserveAspectRatio="xMaxYMin meet"
      fill="none"
      focusable="false"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={trajectoryGradId}
          x1="96"
          y1="694"
          x2={HORIZON_TARGET.x}
          y2={HORIZON_TARGET.y}
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={HORIZON_SUB_STROKE} stopOpacity="0.65" />
          <stop offset="52%" stopColor={HORIZON_STROKE} stopOpacity="0.92" />
          <stop offset="100%" stopColor={HORIZON_STROKE} stopOpacity="0.96" />
        </linearGradient>
      </defs>

      {/* LAYER 1: Outer Orbital Atmosphere, Construction Axes & PCB Pathways */}
      <g className="nc-outer-atmosphere">
        <g strokeLinecap="round" opacity="0.72">
          {CONSTRUCTION_LINES.map((d, idx) => (
            <path
              key={idx}
              d={d}
              stroke={MUTED_STROKE}
              strokeWidth={idx < 2 ? '0.95' : '0.8'}
              opacity={idx < 2 ? 0.52 : 0.38}
            />
          ))}
        </g>

        <g strokeLinecap="round">
          {ORBITAL_RINGS.map((ring, idx) => (
            <circle
              key={idx}
              cx={CX}
              cy={CY}
              r={ring.r}
              stroke={ring.stroke}
              strokeWidth={ring.width}
              strokeDasharray={ring.dash}
              opacity={ring.opacity}
            />
          ))}

          {ORBITAL_TICKS.map((tick, idx) => (
            <line
              key={idx}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={tick.major ? HORIZON_SUB_STROKE : MUTED_STROKE}
              strokeWidth={tick.major ? '1.05' : '0.75'}
              opacity={tick.major ? 0.48 : 0.34}
            />
          ))}
        </g>

        {/* Secondary dashed neural intersections */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {SECONDARY_CONNECTIONS.map((conn, idx) => (
            <path
              key={idx}
              d={conn.d}
              stroke={conn.accent ? HORIZON_SUB_STROKE : MUTED_STROKE}
              strokeWidth={conn.accent ? '1.15' : '0.95'}
              strokeDasharray="5 7"
              opacity={conn.accent ? 0.56 : 0.42}
            />
          ))}
        </g>

        {/* Outward stepped PCB-style circuit pathways */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {CIRCUIT_PATHWAYS.map((trace, idx) => (
            <path
              key={idx}
              d={trace.d}
              stroke={MUTED_STROKE}
              strokeWidth={trace.secondary ? '0.85' : '1.2'}
              opacity={trace.secondary ? 0.34 : 0.54}
            />
          ))}
        </g>
      </g>

      {/* LAYER 2: Directional Learning Trajectory & Destination Horizon Target */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Primary trajectory path */}
        <path
          d={TRAJECTORY_PATH}
          stroke={`url(#${trajectoryGradId})`}
          strokeWidth="2.8"
        />

        {/* Destination horizon precision reticle */}
        <circle
          cx={HORIZON_TARGET.x}
          cy={HORIZON_TARGET.y}
          r={26}
          stroke={HORIZON_STROKE}
          strokeWidth="1.25"
          strokeDasharray="6 6"
          opacity="0.72"
        />
        <g stroke={HORIZON_STROKE} strokeWidth="1.35" opacity="0.78">
          <line
            x1={HORIZON_TARGET.x}
            y1={HORIZON_TARGET.y - 36}
            x2={HORIZON_TARGET.x}
            y2={HORIZON_TARGET.y - 18}
          />
          <line
            x1={HORIZON_TARGET.x}
            y1={HORIZON_TARGET.y + 18}
            x2={HORIZON_TARGET.x}
            y2={HORIZON_TARGET.y + 36}
          />
          <line
            x1={HORIZON_TARGET.x - 36}
            y1={HORIZON_TARGET.y}
            x2={HORIZON_TARGET.x - 18}
            y2={HORIZON_TARGET.y}
          />
          <line
            x1={HORIZON_TARGET.x + 18}
            y1={HORIZON_TARGET.y}
            x2={HORIZON_TARGET.x + 36}
            y2={HORIZON_TARGET.y}
          />
        </g>
      </g>

      {/* LAYER 3: Central Neural Junction, Milestone Nodes & Terminal Points */}
      <g>
        {/* Central orbital junction */}
        <circle
          cx={CX}
          cy={CY}
          r={24}
          fill={CANVAS_FILL}
          stroke={HORIZON_STROKE}
          strokeWidth="2.4"
          opacity="0.95"
        />
        <circle
          cx={CX}
          cy={CY}
          r={14}
          stroke={HORIZON_SUB_STROKE}
          strokeWidth="1.3"
          opacity="0.78"
        />
        <circle cx={CX} cy={CY} r={5.5} fill={HORIZON_STROKE} opacity="0.92" />

        {/* Trajectory milestone nodes */}
        {TRAJECTORY_NODES.map((n, idx) => (
          <g key={`tn-${idx}`}>
            <circle
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill={CANVAS_FILL}
              stroke={HORIZON_STROKE}
              strokeWidth={n.destination ? '2.4' : '2.1'}
              opacity="0.95"
            />
            <circle
              cx={n.x}
              cy={n.y}
              r={n.destination ? 3.8 : 3.2}
              fill={HORIZON_STROKE}
              opacity="0.9"
            />
          </g>
        ))}

        {/* Supporting orbital junction nodes */}
        {ORBITAL_JUNCTION_NODES.map((n, idx) => (
          <circle
            key={`ojn-${idx}`}
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={CANVAS_FILL}
            stroke={MUTED_STROKE}
            strokeWidth="1.35"
            opacity="0.78"
          />
        ))}

        {/* PCB circuit terminal points */}
        {TERMINAL_POINTS.map((t, idx) => (
          <circle
            key={`tp-${idx}`}
            cx={t.x}
            cy={t.y}
            r={t.r}
            fill={MUTED_STROKE}
            opacity="0.68"
          />
        ))}
      </g>
    </svg>
  );
});
