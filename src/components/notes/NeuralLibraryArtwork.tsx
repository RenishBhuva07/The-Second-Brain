import { memo, useId } from 'react';

interface NeuralLibraryArtworkProps {
  className?: string;
}

const PRIMARY_STROKE = 'var(--nc-organic, rgb(var(--color-ink)))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const ACCENT_STROKE = 'var(--nc-digital, rgb(var(--color-accent)))';
const ACCENT_SUB_STROKE = 'var(--nc-digital-2, rgb(var(--color-accent-2)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 420;

const LEFT_PAGE_PATH =
  'M 470 302 C 424 268, 338 264, 266 292 L 266 528 C 338 504, 424 508, 470 542 Z';
const RIGHT_PAGE_PATH =
  'M 470 302 C 516 268, 602 264, 674 292 L 674 528 C 602 504, 516 508, 470 542 Z';

const LEFT_PAGE_INNER_PATH =
  'M 452 316 C 412 288, 342 284, 284 306 L 284 510 C 342 490, 412 494, 452 522';
const RIGHT_PAGE_INNER_PATH =
  'M 488 316 C 528 288, 598 284, 656 306 L 656 510 C 598 490, 528 494, 488 522';

const BOOK_COVERS_AND_SPINE: readonly string[] = [
  // Outer hardcover binding & base cradle
  'M 260 286 L 248 292 L 248 544 L 456 566 L 470 574 L 484 566 L 692 544 L 692 292 L 680 286',
  // Stacked page edges (left)
  'M 266 528 L 258 534 C 332 512, 420 516, 470 548',
  'M 258 534 L 252 540 C 328 520, 418 524, 470 554',
  // Stacked page edges (right)
  'M 674 528 L 682 534 C 608 512, 520 516, 470 548',
  'M 682 534 L 688 540 C 612 520, 522 524, 470 554',
];

const LEFT_INDEX_LINES: ReadonlyArray<{ d: string; accent?: boolean }> = [
  { d: 'M 304 334 C 346 318, 398 318, 434 334', accent: true },
  { d: 'M 304 362 C 344 348, 392 348, 428 362' },
  { d: 'M 304 390 C 348 376, 400 376, 434 390' },
  { d: 'M 304 418 C 340 406, 384 406, 418 418' },
  { d: 'M 304 448 C 348 434, 400 434, 434 448', accent: true },
  { d: 'M 304 476 C 344 464, 390 464, 424 476' },
];

const RIGHT_INDEX_LINES: ReadonlyArray<{ d: string; accent?: boolean }> = [
  { d: 'M 506 334 C 542 318, 594 318, 636 334', accent: true },
  { d: 'M 512 362 C 548 348, 596 348, 636 362' },
  { d: 'M 506 390 C 540 376, 592 376, 636 390' },
  { d: 'M 522 418 C 556 406, 600 406, 636 418' },
  { d: 'M 506 448 C 540 434, 592 434, 636 448', accent: true },
  { d: 'M 516 476 C 550 464, 596 464, 636 476' },
];

const CONSTRUCTION_LINES: readonly string[] = [
  // Primary orthogonal axes
  `M ${CX} 48 L ${CX} 792`,
  `M 76 ${CY} L 864 ${CY}`,
  // 45-degree geometric diagonals
  'M 218 168 L 722 672',
  'M 218 672 L 722 168',
  // Subtle tangent framing lines
  'M 266 292 L 198 224',
  'M 674 292 L 742 224',
  'M 266 528 L 198 596',
  'M 674 528 L 742 596',
];

const ORBITAL_RINGS: ReadonlyArray<{
  r: number;
  stroke: string;
  width: number;
  dash?: string;
  opacity: number;
}> = [
  { r: 356, stroke: MUTED_STROKE, width: 0.9, dash: '10 12 2 12', opacity: 0.44 },
  { r: 310, stroke: ACCENT_SUB_STROKE, width: 0.95, opacity: 0.46 },
  { r: 258, stroke: ACCENT_STROKE, width: 1.35, dash: '7 9', opacity: 0.68 },
  { r: 198, stroke: MUTED_STROKE, width: 0.85, opacity: 0.45 },
  { r: 128, stroke: ACCENT_SUB_STROKE, width: 0.85, dash: '3 7', opacity: 0.46 },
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
  { d: 'M 248 354 L 198 354 L 174 378 L 106 378' },
  { d: 'M 248 364 L 204 364 L 180 388 L 128 388', secondary: true },
  { d: 'M 248 478 L 188 478 L 154 512 L 96 512' },
  { d: 'M 188 478 L 164 454 L 120 454', secondary: true },
  // Right stepped circuit buses
  { d: 'M 692 346 L 748 346 L 782 312 L 852 312' },
  { d: 'M 692 356 L 754 356 L 788 322 L 832 322', secondary: true },
  { d: 'M 692 468 L 756 468 L 792 504 L 854 504' },
  { d: 'M 756 468 L 782 442 L 828 442', secondary: true },
  // Upper neural filaments
  { d: 'M 362 274 L 362 218 L 328 184 L 280 184' },
  { d: 'M 578 274 L 578 218 L 612 184 L 660 184' },
  { d: 'M 470 292 L 470 112', secondary: true },
  // Lower neural filaments
  { d: 'M 354 552 L 354 612 L 318 648 L 270 648' },
  { d: 'M 586 552 L 586 612 L 622 648 L 670 648' },
  { d: 'M 470 574 L 470 728', secondary: true },
];

const SYNAPTIC_BRIDGES: readonly string[] = [
  'M 470 162 L 362 218',
  'M 470 162 L 578 218',
  'M 212 420 L 248 354',
  'M 212 420 L 248 478',
  'M 728 420 L 692 346',
  'M 728 420 L 692 468',
  'M 470 678 L 354 612',
  'M 470 678 L 586 612',
  'M 288 238 L 362 274',
  'M 652 238 L 578 274',
  'M 288 602 L 354 552',
  'M 652 602 L 586 552',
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
  // Spine apex & base terminals
  { x: 470, y: 302, r: 5.5, primary: true },
  { x: 470, y: 542, r: 5.5, primary: true },
  // Trace bend junctions
  { x: 362, y: 218, r: 4.5 },
  { x: 578, y: 218, r: 4.5 },
  { x: 354, y: 612, r: 4.5 },
  { x: 586, y: 612, r: 4.5 },
  { x: 198, y: 354, r: 4 },
  { x: 188, y: 478, r: 4 },
  { x: 748, y: 346, r: 4 },
  { x: 756, y: 468, r: 4 },
  // Outer orbital intersections
  { x: 470, y: 110, r: 4.8 },
  { x: 470, y: 730, r: 4.8 },
  { x: 160, y: 420, r: 4.8 },
  { x: 780, y: 420, r: 4.8 },
];

const TERMINAL_POINTS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 106, y: 378, r: 3.5 },
  { x: 128, y: 388, r: 2.8 },
  { x: 96, y: 512, r: 3.5 },
  { x: 120, y: 454, r: 2.8 },
  { x: 852, y: 312, r: 3.5 },
  { x: 832, y: 322, r: 2.8 },
  { x: 854, y: 504, r: 3.5 },
  { x: 828, y: 442, r: 2.8 },
  { x: 280, y: 184, r: 3.2 },
  { x: 660, y: 184, r: 3.2 },
  { x: 270, y: 648, r: 3.2 },
  { x: 670, y: 648, r: 3.2 },
  // Book index accent dots
  { x: 304, y: 334, r: 2.6 },
  { x: 304, y: 448, r: 2.6 },
  { x: 636, y: 334, r: 2.6 },
  { x: 636, y: 448, r: 2.6 },
];

/**
 * Bespoke Neural Library SVG illustration for the All Notes page watermark:
 * a symmetrical open knowledge book anchored within concentric orbital rings,
 * geometric construction axes, and outward circuit-board neural pathways.
 */
export const NeuralLibraryArtwork = memo(function NeuralLibraryArtwork({
  className = '',
}: NeuralLibraryArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const rightClipId = `nl-right-clip-${uid}`;
  const spineGradId = `nl-spine-grad-${uid}`;
  const pcbGridId = `nl-pcb-grid-${uid}`;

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
          <path d={RIGHT_PAGE_PATH} />
        </clipPath>

        <linearGradient
          id={spineGradId}
          x1="470"
          y1="290"
          x2="470"
          y2="564"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={ACCENT_STROKE} stopOpacity="0.15" />
          <stop offset="28%" stopColor={ACCENT_STROKE} stopOpacity="0.88" />
          <stop offset="72%" stopColor={ACCENT_SUB_STROKE} stopOpacity="0.72" />
          <stop offset="100%" stopColor={ACCENT_SUB_STROKE} stopOpacity="0.15" />
        </linearGradient>

        <pattern id={pcbGridId} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="9" cy="9" r="0.8" fill={ACCENT_SUB_STROKE} fillOpacity="0.34" />
          <path
            d="M 18 0 L 0 0 0 18"
            stroke={ACCENT_SUB_STROKE}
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
              opacity={idx < 2 ? 0.55 : 0.38}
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
              stroke={tick.major ? ACCENT_SUB_STROKE : MUTED_STROKE}
              strokeWidth={tick.major ? '1.1' : '0.75'}
              opacity={tick.major ? 0.55 : 0.35}
            />
          ))}
        </g>

        {/* Synaptic bridges between book anchors and orbital ring */}
        <g stroke={ACCENT_SUB_STROKE} strokeWidth="1" strokeLinecap="round" opacity="0.48">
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
              stroke={trace.secondary ? ACCENT_SUB_STROKE : ACCENT_STROKE}
              strokeWidth={trace.secondary ? '1.05' : '1.45'}
              opacity={trace.secondary ? 0.52 : 0.78}
            />
          ))}
        </g>
      </g>

      {/* LAYER 2: Symmetrical Open Book Architecture */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Subtle page substrates */}
        <path d={LEFT_PAGE_PATH} fill={PRIMARY_STROKE} fillOpacity="0.03" />
        <path d={RIGHT_PAGE_PATH} fill={ACCENT_STROKE} fillOpacity="0.045" />
        <path d={RIGHT_PAGE_PATH} fill={`url(#${pcbGridId})`} clipPath={`url(#${rightClipId})`} />

        {/* Hardcover binding & stacked page edges */}
        <g stroke={PRIMARY_STROKE}>
          <path d={BOOK_COVERS_AND_SPINE[0]} strokeWidth="2.1" opacity="0.68" />
          {BOOK_COVERS_AND_SPINE.slice(1).map((d, idx) => (
            <path key={idx} d={d} strokeWidth="1.25" opacity="0.54" />
          ))}
        </g>

        {/* Primary open book page outlines */}
        <path d={LEFT_PAGE_PATH} stroke={PRIMARY_STROKE} strokeWidth="3.1" />
        <path d={RIGHT_PAGE_PATH} stroke={PRIMARY_STROKE} strokeWidth="3.1" />

        {/* Inner page blueprint margins */}
        <path d={LEFT_PAGE_INNER_PATH} stroke={MUTED_STROKE} strokeWidth="1" opacity="0.55" />
        <path d={RIGHT_PAGE_INNER_PATH} stroke={ACCENT_SUB_STROKE} strokeWidth="1" opacity="0.58" />

        {/* Central spine axis & gutter creases */}
        <line
          x1={CX}
          y1={296}
          x2={CX}
          y2={554}
          stroke={`url(#${spineGradId})`}
          strokeWidth="2.4"
        />
        <line x1={463} y1={310} x2={463} y2={534} stroke={MUTED_STROKE} strokeWidth="0.8" opacity="0.45" />
        <line x1={477} y1={310} x2={477} y2={534} stroke={MUTED_STROKE} strokeWidth="0.8" opacity="0.45" />

        {/* Indexed knowledge lines on left and right pages */}
        {LEFT_INDEX_LINES.map((line, idx) => (
          <path
            key={`l-${idx}`}
            d={line.d}
            stroke={line.accent ? ACCENT_STROKE : MUTED_STROKE}
            strokeWidth={line.accent ? '1.85' : '1.45'}
            opacity={line.accent ? 0.72 : 0.62}
          />
        ))}
        {RIGHT_INDEX_LINES.map((line, idx) => (
          <path
            key={`r-${idx}`}
            d={line.d}
            stroke={line.accent ? ACCENT_STROKE : MUTED_STROKE}
            strokeWidth={line.accent ? '1.85' : '1.45'}
            opacity={line.accent ? 0.72 : 0.62}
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
              stroke={ACCENT_STROKE}
              strokeWidth="2"
              opacity="0.92"
            />
            <circle cx={n.x} cy={n.y} r={n.r * 0.36} fill={ACCENT_STROKE} opacity="0.85" />
          </g>
        ))}

        {JUNCTION_NODES.map((n, idx) => (
          <circle
            key={`jn-${idx}`}
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={CANVAS_FILL}
            stroke={n.primary ? PRIMARY_STROKE : ACCENT_STROKE}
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
            fill={ACCENT_STROKE}
            opacity="0.82"
          />
        ))}
      </g>
    </svg>
  );
});
