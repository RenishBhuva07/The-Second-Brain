import { memo } from 'react';

interface NeuralEchoArtworkProps {
  className?: string;
}

const INDIGO_STROKE = 'var(--ne-indigo, rgb(99 102 241))';
const INDIGO_SUB_STROKE = 'var(--ne-indigo-2, rgb(129 140 248))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 420;

// Counter-clockwise reverse history arc (r=234) sweeping from 180deg (236, 420)
// around bottom, right, and top to ~232deg (326, 236)
const REVERSE_CLOCK_ARC = 'M 236 420 A 234 234 0 1 0 326 236';
// Crisp geometric arrowhead pointing counter-clockwise at the top-left arc end
const REVERSE_ARROWHEAD = 'M 326 196 L 326 236 L 366 236';

// Subtle layered echo arcs with decreasing prominence
const ECHO_ARCS: ReadonlyArray<{ d: string; opacity: number; dash?: string }> = [
  { d: 'M 212 420 A 258 258 0 0 0 470 678', opacity: 0.34, dash: '8 8' },
  { d: 'M 470 144 A 276 276 0 0 1 746 420', opacity: 0.24, dash: '5 9' },
];

// Clock hands: 12 o'clock minute hand & ~4 o'clock hour hand
const MINUTE_HAND = `M ${CX} ${CY} L ${CX} 302`;
const HOUR_HAND = `M ${CX} ${CY} L 548 474`;

const CONSTRUCTION_LINES: readonly string[] = [
  // Primary orthogonal axes
  `M ${CX} 48 L ${CX} 792`,
  `M 76 ${CY} L 864 ${CY}`,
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
  { r: 356, stroke: MUTED_STROKE, width: 0.9, dash: '8 12', opacity: 0.4 },
  { r: 310, stroke: INDIGO_SUB_STROKE, width: 0.95, opacity: 0.36 },
  { r: 274, stroke: MUTED_STROKE, width: 0.85, dash: '3 9', opacity: 0.42 },
  { r: 148, stroke: INDIGO_SUB_STROKE, width: 1.5, opacity: 0.62 },
];

// Clock calibration marks along r=310 every 15 degrees
const CLOCK_TICKS = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx * 15 * Math.PI) / 180;
  const major = idx % 2 === 0;
  const rInner = major ? 302 : 306;
  const rOuter = major ? 318 : 314;
  return {
    x1: Number((CX + Math.cos(angle) * rInner).toFixed(1)),
    y1: Number((CY + Math.sin(angle) * rInner).toFixed(1)),
    x2: Number((CX + Math.cos(angle) * rOuter).toFixed(1)),
    y2: Number((CY + Math.sin(angle) * rOuter).toFixed(1)),
    major,
  };
});

// Historical timeline pathway progressing from lower-left through clock center to right
const HISTORY_TIMELINE_PATH = `M 104 686 L 202 616 L 282 616 L 356 542 L 404 494 L ${CX} ${CY}`;
const FUTURE_CONTINUITY_PATH = 'M 618 420 L 684 336 L 794 336';

const CIRCUIT_PATHWAYS: ReadonlyArray<{ d: string; secondary?: boolean }> = [
  // Upper-left stepped circuit bus
  { d: 'M 326 236 L 202 236 L 202 154 L 116 154' },
  // Left horizontal stepped bus
  { d: 'M 236 420 L 182 420 L 182 496 L 88 496' },
  { d: 'M 236 432 L 192 432 L 192 508 L 118 508', secondary: true },
  // Right stepped bus
  { d: 'M 704 420 L 768 420 L 768 386 L 844 386' },
  // Lower-right stepped bus
  { d: 'M 636 586 L 748 586 L 748 686 L 848 686' },
];

const MEMORY_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  // Timeline nodes
  { x: 104, y: 686, r: 7.5, accent: true },
  { x: 202, y: 616, r: 7.5, accent: true },
  { x: 282, y: 616, r: 7.5, accent: true },
  { x: 356, y: 542, r: 7.5, accent: true },
  { x: 404, y: 494, r: 7, accent: true },
  // Right continuity nodes
  { x: 684, y: 336, r: 7.5, accent: true },
  { x: 794, y: 336, r: 7.5, accent: true },
  // Cardinal dial junctions (12, 3, 6, 9 o'clock)
  { x: CX, y: 272, r: 6.5 },
  { x: 618, y: CY, r: 6.5 },
  { x: CX, y: 568, r: 6.5 },
  { x: 322, y: CY, r: 6.5 },
  // Outer arc junctions
  { x: CX, y: 654, r: 6.5 },
  { x: 680, y: CY, r: 6.5 },
];

const TERMINAL_POINTS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 116, y: 154, r: 3 },
  { x: 88, y: 496, r: 3 },
  { x: 844, y: 386, r: 3 },
  { x: 848, y: 686, r: 3 },
  { x: CX, y: 186, r: 3.2 },
  { x: 236, y: CY, r: 3.2 },
];

/**
 * Bespoke Neural Echo SVG illustration for the Recently Viewed page watermark:
 * a precision history clock with a reverse-direction temporal arc, dial hands,
 * concentric memory orbits, and historical timeline pathways.
 */
export const NeuralEchoArtwork = memo(function NeuralEchoArtwork({
  className = '',
}: NeuralEchoArtworkProps) {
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
      {/* LAYER 1: Temporal Orbits, Calibration Marks & Construction Axes */}
      <g className="nc-outer-atmosphere">
        <g strokeLinecap="round" opacity="0.72">
          {CONSTRUCTION_LINES.map((d, idx) => (
            <path
              key={idx}
              d={d}
              stroke={MUTED_STROKE}
              strokeWidth={idx < 2 ? '0.95' : '0.8'}
              opacity={idx < 2 ? 0.5 : 0.36}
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

          {CLOCK_TICKS.map((tick, idx) => (
            <line
              key={idx}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={tick.major ? INDIGO_SUB_STROKE : MUTED_STROKE}
              strokeWidth={tick.major ? '1.15' : '0.8'}
              opacity={tick.major ? 0.52 : 0.34}
            />
          ))}
        </g>

        {/* Layered echo arcs */}
        <g stroke={INDIGO_SUB_STROKE} strokeWidth="1.15" strokeLinecap="round">
          {ECHO_ARCS.map((arc, idx) => (
            <path
              key={idx}
              d={arc.d}
              strokeDasharray={arc.dash}
              opacity={arc.opacity}
            />
          ))}
        </g>

        {/* Outward stepped PCB circuit branches */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {CIRCUIT_PATHWAYS.map((trace, idx) => (
            <path
              key={idx}
              d={trace.d}
              stroke={MUTED_STROKE}
              strokeWidth={trace.secondary ? '0.85' : '1.15'}
              opacity={trace.secondary ? 0.34 : 0.54}
            />
          ))}
        </g>
      </g>

      {/* LAYER 2: History Clock, Reverse Arc & Timeline Pathways */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Historical timeline pathway */}
        <path
          d={HISTORY_TIMELINE_PATH}
          stroke={INDIGO_STROKE}
          strokeWidth="2.1"
          strokeDasharray="9 9"
          opacity="0.78"
        />
        <path
          d={FUTURE_CONTINUITY_PATH}
          stroke={INDIGO_STROKE}
          strokeWidth="1.65"
          opacity="0.72"
        />

        {/* Reverse-direction circular arrow */}
        <path d={REVERSE_CLOCK_ARC} stroke={INDIGO_STROKE} strokeWidth="3.2" opacity="0.92" />
        <path d={REVERSE_ARROWHEAD} stroke={INDIGO_STROKE} strokeWidth="3.2" opacity="0.92" />

        {/* Clock hands */}
        <path d={MINUTE_HAND} stroke={INDIGO_STROKE} strokeWidth="3.4" opacity="0.95" />
        <path d={HOUR_HAND} stroke={INDIGO_STROKE} strokeWidth="3.4" opacity="0.95" />
      </g>

      {/* LAYER 3: Central Neural Junction, Memory Nodes & Terminal Points */}
      <g>
        {/* Central clock hub */}
        <circle
          cx={CX}
          cy={CY}
          r={16}
          fill={CANVAS_FILL}
          stroke={INDIGO_STROKE}
          strokeWidth="2.6"
          opacity="0.96"
        />
        <circle cx={CX} cy={CY} r={5} fill={INDIGO_STROKE} opacity="0.92" />

        {MEMORY_NODES.map((n, idx) => (
          <circle
            key={`mn-${idx}`}
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={CANVAS_FILL}
            stroke={n.accent ? INDIGO_STROKE : INDIGO_SUB_STROKE}
            strokeWidth={n.accent ? '2.1' : '1.5'}
            opacity={n.accent ? '0.92' : '0.78'}
          />
        ))}

        {TERMINAL_POINTS.map((t, idx) => (
          <circle
            key={`tp-${idx}`}
            cx={t.x}
            cy={t.y}
            r={t.r}
            fill={INDIGO_SUB_STROKE}
            opacity="0.74"
          />
        ))}
      </g>
    </svg>
  );
});
