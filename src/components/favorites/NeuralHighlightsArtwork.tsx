import { memo, useId } from 'react';

interface NeuralHighlightsArtworkProps {
  className?: string;
}

const AMBER_STROKE = 'var(--nh-amber, rgb(217 119 6))';
const AMBER_SUB_STROKE = 'var(--nh-amber-2, rgb(180 130 32))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 420;

interface Point {
  x: number;
  y: number;
}

function buildStarVertices(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
): { outer: Point[]; inner: Point[]; path: string } {
  const outer: Point[] = [];
  const inner: Point[] = [];
  const all: Point[] = [];

  for (let i = 0; i < 10; i++) {
    const angle = ((-90 + i * 36) * Math.PI) / 180;
    const r = i % 2 === 0 ? outerR : innerR;
    const pt = {
      x: Number((cx + Math.cos(angle) * r).toFixed(1)),
      y: Number((cy + Math.sin(angle) * r).toFixed(1)),
    };
    all.push(pt);
    if (i % 2 === 0) {
      outer.push(pt);
    } else {
      inner.push(pt);
    }
  }

  const path =
    all.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ') + ' Z';

  return { outer, inner, path };
}

const PRIMARY_STAR = buildStarVertices(CX, CY, 214, 96);
const INNER_STAR = buildStarVertices(CX, CY, 176, 79);
const MICRO_STAR = buildStarVertices(CX, CY, 118, 53);

// Pentagram chord connections between the five primary star vertices
const PENTAGRAM_CHORDS: readonly string[] = [
  `M ${PRIMARY_STAR.outer[0].x} ${PRIMARY_STAR.outer[0].y} L ${PRIMARY_STAR.outer[2].x} ${PRIMARY_STAR.outer[2].y}`,
  `M ${PRIMARY_STAR.outer[2].x} ${PRIMARY_STAR.outer[2].y} L ${PRIMARY_STAR.outer[4].x} ${PRIMARY_STAR.outer[4].y}`,
  `M ${PRIMARY_STAR.outer[4].x} ${PRIMARY_STAR.outer[4].y} L ${PRIMARY_STAR.outer[1].x} ${PRIMARY_STAR.outer[1].y}`,
  `M ${PRIMARY_STAR.outer[1].x} ${PRIMARY_STAR.outer[1].y} L ${PRIMARY_STAR.outer[3].x} ${PRIMARY_STAR.outer[3].y}`,
  `M ${PRIMARY_STAR.outer[3].x} ${PRIMARY_STAR.outer[3].y} L ${PRIMARY_STAR.outer[0].x} ${PRIMARY_STAR.outer[0].y}`,
];

// Right-half clip path for subtle PCB dot-grid substrate inside the primary star
const RIGHT_HALF_CLIP_PATH = `M ${CX} 180 L 720 180 L 720 660 L ${CX} 660 Z`;

const CONSTRUCTION_LINES: readonly string[] = [
  // Primary orthogonal axes
  `M ${CX} 48 L ${CX} 792`,
  `M 76 ${CY} L 864 ${CY}`,
  // 45-degree geometric diagonals
  'M 218 168 L 722 672',
  'M 218 672 L 722 168',
  // Star-tip radial construction extensions
  `M ${PRIMARY_STAR.outer[1].x} ${PRIMARY_STAR.outer[1].y} L 762 325`,
  `M ${PRIMARY_STAR.outer[4].x} ${PRIMARY_STAR.outer[4].y} L 178 325`,
  `M ${PRIMARY_STAR.outer[2].x} ${PRIMARY_STAR.outer[2].y} L 658 678`,
  `M ${PRIMARY_STAR.outer[3].x} ${PRIMARY_STAR.outer[3].y} L 282 678`,
];

const ORBITAL_RINGS: ReadonlyArray<{
  r: number;
  stroke: string;
  width: number;
  dash?: string;
  opacity: number;
}> = [
  { r: 356, stroke: MUTED_STROKE, width: 0.9, dash: '10 12 2 12', opacity: 0.44 },
  { r: 310, stroke: AMBER_SUB_STROKE, width: 0.95, opacity: 0.46 },
  { r: 258, stroke: AMBER_STROKE, width: 1.35, dash: '7 9', opacity: 0.68 },
  { r: 198, stroke: MUTED_STROKE, width: 0.85, opacity: 0.42 },
  { r: 128, stroke: AMBER_SUB_STROKE, width: 0.85, dash: '3 7', opacity: 0.46 },
];

// Precision compass ticks along the r=310 orbital ring every 15 degrees
const ORBITAL_TICKS = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx * 15 * Math.PI) / 180;
  const rInner = idx % 2 === 0 ? 304 : 307;
  const rOuter = idx % 2 === 0 ? 316 : 313;
  return {
    x1: Number((CX + Math.cos(angle) * rInner).toFixed(1)),
    y1: Number((CY + Math.sin(angle) * rInner).toFixed(1)),
    x2: Number((CX + Math.cos(angle) * rOuter).toFixed(1)),
    y2: Number((CY + Math.sin(angle) * rOuter).toFixed(1)),
    major: idx % 2 === 0,
  };
});

const CIRCUIT_PATHWAYS: ReadonlyArray<{ d: string; secondary?: boolean }> = [
  // Left stepped circuit buses
  { d: 'M 288 238 L 222 238 L 182 198 L 96 198' },
  { d: 'M 288 250 L 228 250 L 188 210 L 122 210', secondary: true },
  { d: 'M 212 420 L 154 420 L 118 456 L 76 456' },
  { d: 'M 244 484 L 188 484 L 156 516 L 104 516', secondary: true },
  // Right stepped circuit buses
  { d: 'M 652 238 L 718 238 L 758 198 L 848 198' },
  { d: 'M 652 250 L 712 250 L 752 210 L 826 210', secondary: true },
  { d: 'M 728 420 L 788 420 L 824 384 L 866 384' },
  { d: 'M 686 488 L 752 488 L 788 524 L 854 524' },
  { d: 'M 752 488 L 780 460 L 832 460', secondary: true },
  // Upper & lower vertical neural filaments
  { d: `M ${CX} 162 L ${CX} 102 L 506 66 L 574 66` },
  { d: `M ${CX} 205 L ${CX} 112`, secondary: true },
  { d: 'M 344 594 L 344 652 L 308 688 L 246 688' },
  { d: 'M 596 594 L 596 652 L 632 688 L 694 688' },
  { d: `M ${CX} 678 L ${CX} 748`, secondary: true },
];

const SYNAPTIC_BRIDGES: readonly string[] = [
  `M ${CX} 162 L ${PRIMARY_STAR.outer[0].x} ${PRIMARY_STAR.outer[0].y}`,
  `M 728 420 L ${PRIMARY_STAR.outer[1].x} ${PRIMARY_STAR.outer[1].y}`,
  `M 212 420 L ${PRIMARY_STAR.outer[4].x} ${PRIMARY_STAR.outer[4].y}`,
  `M 652 602 L ${PRIMARY_STAR.outer[2].x} ${PRIMARY_STAR.outer[2].y}`,
  `M 288 602 L ${PRIMARY_STAR.outer[3].x} ${PRIMARY_STAR.outer[3].y}`,
  'M 288 238 L 413.6 342.3',
  'M 652 238 L 526.4 342.3',
  `M ${CX} 678 L ${PRIMARY_STAR.inner[2].x} ${PRIMARY_STAR.inner[2].y}`,
];

const PRIMARY_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [
  // Cardinal orbital nodes (r = 258)
  { x: CX, y: 162, r: 9.5 },
  { x: CX, y: 678, r: 9.5 },
  { x: 212, y: 420, r: 9.5 },
  { x: 728, y: 420, r: 9.5 },
  // Diagonal orbital nodes (r = 258)
  { x: 288, y: 238, r: 8 },
  { x: 652, y: 238, r: 8 },
  { x: 288, y: 602, r: 8 },
  { x: 652, y: 602, r: 8 },
];

const STAR_TIP_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = PRIMARY_STAR.outer.map(
  (pt) => ({
    x: pt.x,
    y: pt.y,
    r: 6.5,
  })
);

const JUNCTION_NODES: ReadonlyArray<{ x: number; y: number; r: number; primary?: boolean }> = [
  // Inner star valley junctions
  ...PRIMARY_STAR.inner.map((pt) => ({ x: pt.x, y: pt.y, r: 3.6 })),
  // Trace bend junctions
  { x: 222, y: 238, r: 4.2 },
  { x: 718, y: 238, r: 4.2 },
  { x: 154, y: 420, r: 4.2 },
  { x: 788, y: 420, r: 4.2 },
  { x: 752, y: 488, r: 4.2 },
  { x: 344, y: 652, r: 4.2 },
  { x: 596, y: 652, r: 4.2 },
  // Outer orbital intersections
  { x: CX, y: 110, r: 4.6, primary: true },
  { x: CX, y: 730, r: 4.6, primary: true },
  { x: 160, y: 420, r: 4.6 },
  { x: 780, y: 420, r: 4.6 },
];

const TERMINAL_POINTS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 96, y: 198, r: 3.4 },
  { x: 122, y: 210, r: 2.6 },
  { x: 76, y: 456, r: 3.4 },
  { x: 104, y: 516, r: 2.8 },
  { x: 848, y: 198, r: 3.4 },
  { x: 826, y: 210, r: 2.6 },
  { x: 866, y: 384, r: 3.4 },
  { x: 854, y: 524, r: 3.4 },
  { x: 832, y: 460, r: 2.8 },
  { x: 574, y: 66, r: 3.2 },
  { x: 246, y: 688, r: 3.2 },
  { x: 694, y: 688, r: 3.2 },
  { x: CX, y: 748, r: 3 },
];

/**
 * Bespoke Neural Highlights SVG illustration for the Favorites page watermark:
 * a precision five-point star integrated into a neural blueprint with concentric
 * orbital rings, geometric construction axes, and stepped PCB circuit pathways.
 */
export const NeuralHighlightsArtwork = memo(function NeuralHighlightsArtwork({
  className = '',
}: NeuralHighlightsArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const rightClipId = `nh-right-clip-${uid}`;
  const axisGradId = `nh-axis-grad-${uid}`;
  const pcbGridId = `nh-pcb-grid-${uid}`;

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
        <clipPath id={rightClipId}>
          <path d={RIGHT_HALF_CLIP_PATH} />
        </clipPath>

        <linearGradient
          id={axisGradId}
          x1={CX}
          y1="205"
          x2={CX}
          y2="610"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={AMBER_STROKE} stopOpacity="0.16" />
          <stop offset="32%" stopColor={AMBER_STROKE} stopOpacity="0.78" />
          <stop offset="68%" stopColor={AMBER_SUB_STROKE} stopOpacity="0.64" />
          <stop offset="100%" stopColor={AMBER_SUB_STROKE} stopOpacity="0.14" />
        </linearGradient>

        <pattern id={pcbGridId} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="9" cy="9" r="0.8" fill={AMBER_SUB_STROKE} fillOpacity="0.3" />
          <path
            d="M 18 0 L 0 0 0 18"
            stroke={AMBER_SUB_STROKE}
            strokeWidth="0.35"
            strokeOpacity="0.16"
            fill="none"
          />
        </pattern>
      </defs>

      {/* LAYER 1: Outer Orbital Atmosphere & Geometric Construction Axes */}
      <g className="nc-outer-atmosphere">
        <g strokeLinecap="round" opacity="0.72">
          {CONSTRUCTION_LINES.map((d, idx) => (
            <path
              key={idx}
              d={d}
              stroke={MUTED_STROKE}
              strokeWidth={idx < 2 ? '0.95' : '0.75'}
              strokeDasharray={idx >= 4 ? '4 8' : undefined}
              opacity={idx < 2 ? 0.52 : 0.36}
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
              stroke={tick.major ? AMBER_SUB_STROKE : MUTED_STROKE}
              strokeWidth={tick.major ? '1.1' : '0.75'}
              opacity={tick.major ? 0.54 : 0.34}
            />
          ))}
        </g>

        {/* Synaptic bridges between star anchors and orbital ring */}
        <g stroke={AMBER_SUB_STROKE} strokeWidth="1" strokeLinecap="round" opacity="0.48">
          {SYNAPTIC_BRIDGES.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        {/* Outward stepped circuit-board pathways */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {CIRCUIT_PATHWAYS.map((trace, idx) => (
            <path
              key={idx}
              d={trace.d}
              stroke={trace.secondary ? AMBER_SUB_STROKE : AMBER_STROKE}
              strokeWidth={trace.secondary ? '1.05' : '1.45'}
              opacity={trace.secondary ? 0.52 : 0.78}
            />
          ))}
        </g>
      </g>

      {/* LAYER 2: Five-Point Star Neural Blueprint */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Subtle star substrate & right-half PCB grid */}
        <path d={PRIMARY_STAR.path} fill={AMBER_STROKE} fillOpacity="0.038" />
        <path
          d={PRIMARY_STAR.path}
          fill={`url(#${pcbGridId})`}
          clipPath={`url(#${rightClipId})`}
        />

        {/* Pentagram construction chords */}
        <g stroke={MUTED_STROKE} strokeWidth="0.9" opacity="0.45">
          {PENTAGRAM_CHORDS.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        {/* Inner star contours for geometric depth */}
        <path
          d={INNER_STAR.path}
          stroke={AMBER_SUB_STROKE}
          strokeWidth="1.45"
          opacity="0.58"
        />
        <path
          d={MICRO_STAR.path}
          stroke={MUTED_STROKE}
          strokeWidth="0.9"
          strokeDasharray="4 6"
          opacity="0.48"
        />

        {/* Radial neural connections from center to all five star tips & valleys */}
        {PRIMARY_STAR.outer.map((pt, idx) => (
          <line
            key={`tip-ray-${idx}`}
            x1={CX}
            y1={CY}
            x2={pt.x}
            y2={pt.y}
            stroke={idx === 0 ? `url(#${axisGradId})` : AMBER_SUB_STROKE}
            strokeWidth="1.2"
            opacity="0.62"
          />
        ))}
        {PRIMARY_STAR.inner.map((pt, idx) => (
          <line
            key={`valley-ray-${idx}`}
            x1={CX}
            y1={CY}
            x2={pt.x}
            y2={pt.y}
            stroke={MUTED_STROKE}
            strokeWidth="0.85"
            opacity="0.42"
          />
        ))}

        {/* Primary five-point star outline */}
        <path d={PRIMARY_STAR.path} stroke={AMBER_STROKE} strokeWidth="3.2" />

        {/* Central neural junction precision rings */}
        <circle
          cx={CX}
          cy={CY}
          r={42}
          stroke={AMBER_SUB_STROKE}
          strokeWidth="0.95"
          strokeDasharray="3 6"
          opacity="0.48"
        />
        <circle
          cx={CX}
          cy={CY}
          r={16}
          fill={CANVAS_FILL}
          stroke={AMBER_STROKE}
          strokeWidth="2.1"
          opacity="0.95"
        />
        <circle
          cx={CX}
          cy={CY}
          r={9}
          stroke={AMBER_SUB_STROKE}
          strokeWidth="1.15"
          opacity="0.72"
        />
        <circle cx={CX} cy={CY} r={3.6} fill={AMBER_STROKE} opacity="0.88" />
      </g>

      {/* LAYER 3: Neural Nodes, Junctions & Circuit Terminals */}
      <g>
        {PRIMARY_NODES.map((n, idx) => (
          <g key={`pn-${idx}`}>
            <circle
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill={CANVAS_FILL}
              stroke={AMBER_STROKE}
              strokeWidth="2"
              opacity="0.92"
            />
            <circle cx={n.x} cy={n.y} r={n.r * 0.36} fill={AMBER_STROKE} opacity="0.85" />
          </g>
        ))}

        {STAR_TIP_NODES.map((n, idx) => (
          <g key={`stn-${idx}`}>
            <circle
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill={CANVAS_FILL}
              stroke={AMBER_STROKE}
              strokeWidth="2"
              opacity="0.94"
            />
            <circle cx={n.x} cy={n.y} r={2.2} fill={AMBER_STROKE} opacity="0.85" />
          </g>
        ))}

        {JUNCTION_NODES.map((n, idx) => (
          <circle
            key={`jn-${idx}`}
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={CANVAS_FILL}
            stroke={n.primary ? AMBER_STROKE : AMBER_SUB_STROKE}
            strokeWidth="1.5"
            opacity="0.86"
          />
        ))}

        {TERMINAL_POINTS.map((t, idx) => (
          <circle
            key={`tp-${idx}`}
            cx={t.x}
            cy={t.y}
            r={t.r}
            fill={AMBER_STROKE}
            opacity="0.82"
          />
        ))}
      </g>
    </svg>
  );
});
