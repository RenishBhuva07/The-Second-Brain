import { memo, useId } from 'react';

interface NeuralMemoryArtworkProps {
  className?: string;
}

const SAPPHIRE_STROKE = 'var(--nm-sapphire, rgb(37 99 235))';
const SAPPHIRE_SUB_STROKE = 'var(--nm-sapphire-2, rgb(2 132 199))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 420;

// Primary architectural bookmark silhouette with rounded top shoulders & V-notch base
const PRIMARY_BOOKMARK_PATH =
  'M 358 258 L 582 258 C 594 258, 602 266, 602 278 L 602 586 L 470 502 L 338 586 L 338 278 C 338 266, 346 258, 358 258 Z';

// Outer memory-echo layered bookmark outline
const OUTER_LAYER_BOOKMARK_PATH =
  'M 342 242 L 598 242 C 612 242, 620 250, 620 264 L 620 606 L 470 520 L 320 606 L 320 264 C 320 250, 328 242, 342 242 Z';

// Recessed archival layer offset slightly upward
const ARCHIVAL_BACK_BOOKMARK_PATH =
  'M 366 226 L 574 226 C 588 226, 598 234, 608 242';

// Inner blueprint margin frame inside primary bookmark
const INNER_MARGIN_PATH =
  'M 364 276 L 576 276 C 581 276, 584 279, 584 284 L 584 554 L 470 482 L 356 554 L 356 284 C 356 279, 359 276, 364 276 Z';

// Right-half clip path for subtle PCB dot-grid substrate
const RIGHT_HALF_CLIP_PATH = 'M 470 258 L 602 258 L 602 586 L 470 502 Z';

// Central checkmark emblem inside precision ring at (470, 384)
const CHECKMARK_PRIMARY = 'M 436 385 L 459 408 L 506 359';
const CHECKMARK_ECHO = 'M 442 397 L 459 414 L 510 365';

// Indexed information lines inside the bookmark
const INDEXED_INFO_LINES: ReadonlyArray<{ d: string; accent?: boolean }> = [
  { d: 'M 378 298 L 444 298', accent: true },
  { d: 'M 496 298 L 562 298', accent: true },
  { d: 'M 378 468 L 438 468' },
  { d: 'M 502 468 L 562 468' },
  { d: 'M 378 484 L 424 484' },
  { d: 'M 516 484 L 562 484' },
];

const CONSTRUCTION_LINES: readonly string[] = [
  // Primary orthogonal axes
  `M ${CX} 48 L ${CX} 792`,
  `M 76 ${CY} L 864 ${CY}`,
  // 45-degree geometric diagonals
  'M 218 168 L 722 672',
  'M 218 672 L 722 168',
  // Bookmark shoulder & notch tangent lines
  'M 338 258 L 246 166',
  'M 602 258 L 694 166',
  'M 338 586 L 260 664',
  'M 602 586 L 680 664',
];

const ORBITAL_RINGS: ReadonlyArray<{
  r: number;
  stroke: string;
  width: number;
  dash?: string;
  opacity: number;
}> = [
  { r: 356, stroke: MUTED_STROKE, width: 0.9, dash: '10 12 2 12', opacity: 0.44 },
  { r: 310, stroke: SAPPHIRE_SUB_STROKE, width: 0.95, opacity: 0.46 },
  { r: 258, stroke: SAPPHIRE_STROKE, width: 1.35, dash: '7 9', opacity: 0.68 },
  { r: 198, stroke: MUTED_STROKE, width: 0.85, opacity: 0.45 },
  { r: 128, stroke: SAPPHIRE_SUB_STROKE, width: 0.85, dash: '3 7', opacity: 0.46 },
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
  { d: 'M 320 340 L 246 340 L 214 372 L 116 372' },
  { d: 'M 320 352 L 252 352 L 220 384 L 140 384', secondary: true },
  { d: 'M 320 478 L 238 478 L 202 514 L 106 514' },
  { d: 'M 238 478 L 210 450 L 142 450', secondary: true },
  // Right stepped circuit buses
  { d: 'M 620 340 L 694 340 L 726 308 L 836 308' },
  { d: 'M 620 352 L 700 352 L 732 320 L 816 320', secondary: true },
  { d: 'M 620 478 L 702 478 L 738 514 L 842 514' },
  { d: 'M 702 478 L 730 450 L 802 450', secondary: true },
  // Upper neural filaments
  { d: 'M 392 242 L 392 192 L 358 158 L 294 158' },
  { d: 'M 548 242 L 548 192 L 582 158 L 646 158' },
  { d: 'M 470 226 L 470 112', secondary: true },
  // Lower neural filaments
  { d: 'M 384 568 L 384 624 L 348 660 L 284 660' },
  { d: 'M 556 568 L 556 624 L 592 660 L 656 660' },
  { d: 'M 470 520 L 470 728', secondary: true },
];

const SYNAPTIC_BRIDGES: readonly string[] = [
  'M 470 162 L 392 192',
  'M 470 162 L 548 192',
  'M 212 420 L 246 340',
  'M 212 420 L 238 478',
  'M 728 420 L 694 340',
  'M 728 420 L 702 478',
  'M 470 678 L 384 624',
  'M 470 678 L 556 624',
  'M 288 238 L 338 278',
  'M 652 238 L 602 278',
  'M 288 602 L 338 586',
  'M 652 602 L 602 586',
];

const PRIMARY_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [
  // Cardinal orbital nodes (r = 258)
  { x: 470, y: 162, r: 10 },
  { x: 470, y: 678, r: 10 },
  { x: 212, y: 420, r: 10 },
  { x: 728, y: 420, r: 10 },
  // Diagonal orbital nodes (r = 258)
  { x: 288, y: 238, r: 8.5 },
  { x: 652, y: 238, r: 8.5 },
  { x: 288, y: 602, r: 8.5 },
  { x: 652, y: 602, r: 8.5 },
];

const JUNCTION_NODES: ReadonlyArray<{ x: number; y: number; r: number; primary?: boolean }> = [
  // Bookmark top & notch anchor nodes
  { x: 470, y: 258, r: 5.5, primary: true },
  { x: 470, y: 502, r: 5.5, primary: true },
  // Trace bend junctions
  { x: 392, y: 192, r: 4.5 },
  { x: 548, y: 192, r: 4.5 },
  { x: 384, y: 624, r: 4.5 },
  { x: 556, y: 624, r: 4.5 },
  { x: 246, y: 340, r: 4 },
  { x: 238, y: 478, r: 4 },
  { x: 694, y: 340, r: 4 },
  { x: 702, y: 478, r: 4 },
  // Outer orbital intersections
  { x: 470, y: 110, r: 4.8 },
  { x: 470, y: 730, r: 4.8 },
  { x: 160, y: 420, r: 4.8 },
  { x: 780, y: 420, r: 4.8 },
];

const TERMINAL_POINTS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 116, y: 372, r: 3.5 },
  { x: 140, y: 384, r: 2.8 },
  { x: 106, y: 514, r: 3.5 },
  { x: 142, y: 450, r: 2.8 },
  { x: 836, y: 308, r: 3.5 },
  { x: 816, y: 320, r: 2.8 },
  { x: 842, y: 514, r: 3.5 },
  { x: 802, y: 450, r: 2.8 },
  { x: 294, y: 158, r: 3.2 },
  { x: 646, y: 158, r: 3.2 },
  { x: 284, y: 660, r: 3.2 },
  { x: 656, y: 660, r: 3.2 },
  // Bookmark corner accent terminals
  { x: 378, y: 298, r: 2.4 },
  { x: 562, y: 298, r: 2.4 },
];

/**
 * Bespoke Neural Memory SVG illustration for the Bookmarks page watermark:
 * a layered sapphire-blue bookmark emblem with a central verification checkmark,
 * blueprint margins, concentric orbital rings, and outward PCB-style neural pathways.
 */
export const NeuralMemoryArtwork = memo(function NeuralMemoryArtwork({
  className = '',
}: NeuralMemoryArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const rightClipId = `nm-right-clip-${uid}`;
  const axisGradId = `nm-axis-grad-${uid}`;
  const pcbGridId = `nm-pcb-grid-${uid}`;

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
          x1="470"
          y1="242"
          x2="470"
          y2="520"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={SAPPHIRE_STROKE} stopOpacity="0.14" />
          <stop offset="30%" stopColor={SAPPHIRE_STROKE} stopOpacity="0.72" />
          <stop offset="70%" stopColor={SAPPHIRE_SUB_STROKE} stopOpacity="0.62" />
          <stop offset="100%" stopColor={SAPPHIRE_SUB_STROKE} stopOpacity="0.14" />
        </linearGradient>

        <pattern id={pcbGridId} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="9" cy="9" r="0.8" fill={SAPPHIRE_SUB_STROKE} fillOpacity="0.32" />
          <path
            d="M 18 0 L 0 0 0 18"
            stroke={SAPPHIRE_SUB_STROKE}
            strokeWidth="0.35"
            strokeOpacity="0.18"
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
              stroke={tick.major ? SAPPHIRE_SUB_STROKE : MUTED_STROKE}
              strokeWidth={tick.major ? '1.1' : '0.75'}
              opacity={tick.major ? 0.54 : 0.34}
            />
          ))}
        </g>

        {/* Synaptic bridges between bookmark anchors and orbital ring */}
        <g stroke={SAPPHIRE_SUB_STROKE} strokeWidth="1" strokeLinecap="round" opacity="0.48">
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
              stroke={trace.secondary ? SAPPHIRE_SUB_STROKE : SAPPHIRE_STROKE}
              strokeWidth={trace.secondary ? '1.05' : '1.45'}
              opacity={trace.secondary ? 0.52 : 0.78}
            />
          ))}
        </g>
      </g>

      {/* LAYER 2: Layered Sapphire Bookmark Architecture */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Subtle bookmark substrate & right-half PCB grid */}
        <path d={PRIMARY_BOOKMARK_PATH} fill={SAPPHIRE_STROKE} fillOpacity="0.042" />
        <path
          d={PRIMARY_BOOKMARK_PATH}
          fill={`url(#${pcbGridId})`}
          clipPath={`url(#${rightClipId})`}
        />

        {/* Recessed archival layer & outer memory-echo outline */}
        <path
          d={ARCHIVAL_BACK_BOOKMARK_PATH}
          stroke={SAPPHIRE_SUB_STROKE}
          strokeWidth="1.15"
          strokeDasharray="6 6"
          opacity="0.46"
        />
        <path
          d={OUTER_LAYER_BOOKMARK_PATH}
          stroke={SAPPHIRE_SUB_STROKE}
          strokeWidth="1.45"
          opacity="0.54"
        />

        {/* Primary bookmark silhouette */}
        <path d={PRIMARY_BOOKMARK_PATH} stroke={SAPPHIRE_STROKE} strokeWidth="3.2" />

        {/* Inner blueprint margin */}
        <path d={INNER_MARGIN_PATH} stroke={SAPPHIRE_SUB_STROKE} strokeWidth="1.05" opacity="0.58" />

        {/* Subtle vertical memory axis */}
        <line
          x1={CX}
          y1={246}
          x2={CX}
          y2={308}
          stroke={`url(#${axisGradId})`}
          strokeWidth="1.4"
        />
        <line
          x1={CX}
          y1={460}
          x2={CX}
          y2={518}
          stroke={`url(#${axisGradId})`}
          strokeWidth="1.4"
        />

        {/* Central verification checkmark emblem & precision ring */}
        <circle
          cx={CX}
          cy={384}
          r={68}
          stroke={SAPPHIRE_SUB_STROKE}
          strokeWidth="1.2"
          opacity="0.52"
        />
        <circle
          cx={CX}
          cy={384}
          r={56}
          stroke={MUTED_STROKE}
          strokeWidth="0.85"
          strokeDasharray="4 6"
          opacity="0.45"
        />
        <path d={CHECKMARK_ECHO} stroke={SAPPHIRE_SUB_STROKE} strokeWidth="1.35" opacity="0.48" />
        <path d={CHECKMARK_PRIMARY} stroke={SAPPHIRE_STROKE} strokeWidth="3.4" />

        {/* Subtle indexed information lines */}
        {INDEXED_INFO_LINES.map((line, idx) => (
          <path
            key={idx}
            d={line.d}
            stroke={line.accent ? SAPPHIRE_STROKE : MUTED_STROKE}
            strokeWidth={line.accent ? '1.6' : '1.3'}
            opacity={line.accent ? 0.68 : 0.56}
          />
        ))}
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
              stroke={SAPPHIRE_STROKE}
              strokeWidth="2"
              opacity="0.92"
            />
            <circle cx={n.x} cy={n.y} r={n.r * 0.36} fill={SAPPHIRE_STROKE} opacity="0.85" />
          </g>
        ))}

        {JUNCTION_NODES.map((n, idx) => (
          <circle
            key={`jn-${idx}`}
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={CANVAS_FILL}
            stroke={n.primary ? SAPPHIRE_STROKE : SAPPHIRE_SUB_STROKE}
            strokeWidth="1.6"
            opacity="0.88"
          />
        ))}

        {TERMINAL_POINTS.map((t, idx) => (
          <circle
            key={`tp-${idx}`}
            cx={t.x}
            cy={t.y}
            r={t.r}
            fill={SAPPHIRE_STROKE}
            opacity="0.82"
          />
        ))}
      </g>
    </svg>
  );
});
