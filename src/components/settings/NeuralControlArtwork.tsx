import { memo } from 'react';

interface NeuralControlArtworkProps {
  className?: string;
}

const STEEL_STROKE = 'var(--nct-steel, rgb(71 118 158))';
const STEEL_SUB_STROKE = 'var(--nct-steel-2, rgb(100 148 184))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 420;

// Precision-engineered 16-tooth gear outline around (470, 420)
function buildGearPath(
  cx: number,
  cy: number,
  teeth: number,
  outerR: number,
  rootR: number
): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];

  for (let i = 0; i < teeth; i++) {
    const base = -Math.PI / 2 + i * step;
    const angles = [
      { a: base - step * 0.28, r: rootR },
      { a: base - step * 0.16, r: outerR },
      { a: base + step * 0.16, r: outerR },
      { a: base + step * 0.28, r: rootR },
    ];
    for (const pt of angles) {
      const x = (cx + Math.cos(pt.a) * pt.r).toFixed(1);
      const y = (cy + Math.sin(pt.a) * pt.r).toFixed(1);
      pts.push(`${pts.length === 0 ? 'M' : 'L'} ${x} ${y}`);
    }
  }
  return `${pts.join(' ')} Z`;
}

const GEAR_PATH = buildGearPath(CX, CY, 16, 232, 198);

// Central processor IC pins (3 per side)
const PROCESSOR_PINS: readonly string[] = [
  // Top pins
  'M 444 342 L 444 364',
  'M 470 342 L 470 364',
  'M 496 342 L 496 364',
  // Bottom pins
  'M 444 476 L 444 498',
  'M 470 476 L 470 498',
  'M 496 476 L 496 498',
  // Left pins
  'M 392 394 L 414 394',
  'M 392 420 L 414 420',
  'M 392 446 L 414 446',
  // Right pins
  'M 526 394 L 548 394',
  'M 526 420 L 548 420',
  'M 526 446 L 548 446',
];

// Decorative horizontal adjustment tracks with slider nodes (left side)
const SLIDER_TRACKS: ReadonlyArray<{ y: number; x1: number; x2: number; knobX: number }> = [
  { y: 318, x1: 180, x2: 292, knobX: 224 },
  { y: 374, x1: 180, x2: 292, knobX: 262 },
  { y: 430, x1: 180, x2: 292, knobX: 234 },
];

const CONSTRUCTION_LINES: readonly string[] = [
  `M ${CX} 56 L ${CX} 784`,
  `M 110 ${CY} L 830 ${CY}`,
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
  { r: 314, stroke: STEEL_SUB_STROKE, width: 0.95, opacity: 0.42 },
  { r: 164, stroke: STEEL_SUB_STROKE, width: 1.4, opacity: 0.64 },
  { r: 126, stroke: MUTED_STROKE, width: 1.0, dash: '5 8', opacity: 0.56 },
];

// Calibration ticks along r=314 every 15 degrees
const CALIBRATION_TICKS = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx * 15 * Math.PI) / 180;
  const major = idx % 2 === 0;
  const rInner = major ? 306 : 310;
  const rOuter = major ? 322 : 318;
  return {
    x1: Number((CX + Math.cos(angle) * rInner).toFixed(1)),
    y1: Number((CY + Math.sin(angle) * rInner).toFixed(1)),
    x2: Number((CX + Math.cos(angle) * rOuter).toFixed(1)),
    y2: Number((CY + Math.sin(angle) * rOuter).toFixed(1)),
    major,
  };
});

// Connected control circuit pathways
const CONTROL_CIRCUITS: ReadonlyArray<{ d: string; accent?: boolean }> = [
  // Left slider bus down to core
  { d: 'M 180 318 L 138 318 L 138 564 L 328 564 L 414 476', accent: true },
  // Top-right stepped bus from gear crown
  { d: 'M 496 342 L 496 206 L 644 206 L 644 160 L 758 160', accent: true },
  // Right horizontal control bus
  { d: 'M 548 420 L 732 420 L 732 362 L 798 362', accent: true },
  // Outer slate blueprint traces
  { d: 'M 332 256 L 208 256 L 208 168 L 116 168' },
  { d: 'M 250 420 L 166 420 L 166 374' },
  { d: 'M 618 574 L 740 574 L 740 676 L 836 676' },
];

const JUNCTION_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: CX, y: 120, r: 6.5, accent: true },
  { x: CX, y: 720, r: 6.5, accent: true },
  { x: 644, y: 206, r: 6, accent: true },
  { x: 758, y: 160, r: 6, accent: true },
  { x: 684, y: CY, r: 6, accent: true },
  { x: 732, y: 362, r: 6, accent: true },
  { x: 798, y: 362, r: 6, accent: true },
  { x: 138, y: 564, r: 6, accent: true },
  { x: 328, y: 564, r: 6, accent: true },
  { x: 266, y: CY, r: 5.5 },
];

/**
 * Bespoke Neural Control SVG illustration for the Settings page watermark:
 * a precision-engineered gear housing a central neural processor core,
 * decorative slider tracks, calibration ticks, and stepped control circuits.
 */
export const NeuralControlArtwork = memo(function NeuralControlArtwork({
  className = '',
}: NeuralControlArtworkProps) {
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
      {/* LAYER 1: Orbital Framework, Calibration Ticks & Construction Axes */}
      <g className="nc-outer-atmosphere">
        <g strokeLinecap="round" opacity="0.72">
          {CONSTRUCTION_LINES.map((d, idx) => (
            <path
              key={idx}
              d={d}
              stroke={MUTED_STROKE}
              strokeWidth={idx < 2 ? '0.95' : '0.8'}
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

          {CALIBRATION_TICKS.map((tick, idx) => (
            <line
              key={idx}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={tick.major ? STEEL_SUB_STROKE : MUTED_STROKE}
              strokeWidth={tick.major ? '1.15' : '0.8'}
              opacity={tick.major ? 0.52 : 0.34}
            />
          ))}
        </g>

        {/* Control & blueprint circuit pathways */}
        <g strokeLinecap="round" strokeLinejoin="round">
          {CONTROL_CIRCUITS.map((trace, idx) => (
            <path
              key={idx}
              d={trace.d}
              stroke={trace.accent ? STEEL_STROKE : MUTED_STROKE}
              strokeWidth={trace.accent ? '1.65' : '1.1'}
              opacity={trace.accent ? 0.74 : 0.48}
            />
          ))}
        </g>
      </g>

      {/* LAYER 2: Precision Gear, Processor Core & Decorative Slider Tracks */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Outer precision gear */}
        <path
          d={GEAR_PATH}
          fill={STEEL_STROKE}
          fillOpacity="0.032"
          stroke={STEEL_STROKE}
          strokeWidth="2.8"
          opacity="0.88"
        />

        {/* Central neural processor package */}
        <g stroke={STEEL_STROKE} strokeWidth="2.2" opacity="0.9">
          {PROCESSOR_PINS.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>
        <rect
          x={CX - 56}
          y={CY - 56}
          width={112}
          height={112}
          rx={18}
          fill={CANVAS_FILL}
          stroke={STEEL_STROKE}
          strokeWidth="2.6"
          opacity="0.94"
        />

        {/* Central control core rings */}
        <circle
          cx={CX}
          cy={CY}
          r={22}
          stroke={STEEL_STROKE}
          strokeWidth="2"
          opacity="0.88"
        />
        <circle
          cx={CX}
          cy={CY}
          r={10}
          stroke={STEEL_SUB_STROKE}
          strokeWidth="1.4"
          opacity="0.82"
        />
        <circle cx={CX} cy={CY} r={4} fill={STEEL_STROKE} opacity="0.9" />

        {/* Decorative adjustment tracks & slider knobs */}
        {SLIDER_TRACKS.map((track, idx) => (
          <g key={`slider-${idx}`}>
            <line
              x1={track.x1}
              y1={track.y}
              x2={track.x2}
              y2={track.y}
              stroke={STEEL_STROKE}
              strokeWidth="1.8"
              opacity="0.72"
            />
            <rect
              x={track.knobX - 10}
              y={track.y - 10}
              width={20}
              height={20}
              rx={5}
              fill={CANVAS_FILL}
              stroke={STEEL_STROKE}
              strokeWidth="2.1"
              opacity="0.92"
            />
          </g>
        ))}
      </g>

      {/* LAYER 3: Junction Nodes */}
      <g>
        {JUNCTION_NODES.map((n, idx) => (
          <circle
            key={`jn-${idx}`}
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={CANVAS_FILL}
            stroke={n.accent ? STEEL_STROKE : STEEL_SUB_STROKE}
            strokeWidth={n.accent ? '1.9' : '1.4'}
            opacity={n.accent ? '0.9' : '0.78'}
          />
        ))}
      </g>
    </svg>
  );
});
