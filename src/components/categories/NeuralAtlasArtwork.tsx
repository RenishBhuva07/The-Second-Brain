import { memo, useId } from 'react';

interface NeuralAtlasArtworkProps {
  className?: string;
}

const PRIMARY_STROKE = 'var(--na-primary, rgb(109 94 214))';
const SECONDARY_STROKE = 'var(--na-secondary, rgb(14 140 184))';
const TEAL_STROKE = 'var(--na-teal, rgb(20 156 144))';
const MUTED_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

const CX = 470;
const CY = 420;

function buildHexagonPath(cx: number, cy: number, r: number, offsetDeg = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = ((offsetDeg + i * 60) * Math.PI) / 180;
    const x = (cx + Math.cos(angle) * r).toFixed(1);
    const y = (cy + Math.sin(angle) * r).toFixed(1);
    pts.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
  }
  return `${pts.join(' ')} Z`;
}

// Three precisely layered geometric structures for the central knowledge hub
const HUB_OUTER_HEX = buildHexagonPath(CX, CY, 82, -90);
const HUB_MID_HEX = buildHexagonPath(CX, CY, 58, -60);
const HUB_INNER_HEX = buildHexagonPath(CX, CY, 36, -90);

interface DomainNode {
  x: number;
  y: number;
  angleDeg: number;
  stroke: string;
  innerRingX: number;
  innerRingY: number;
  branches: ReadonlyArray<{
    elbowX: number;
    elbowY: number;
    endX: number;
    endY: number;
    r: number;
  }>;
}

// Six primary domain nodes arranged symmetrically at 60-degree intervals around (470, 420)
const DOMAIN_NODES: readonly DomainNode[] = [-90, -30, 30, 90, 150, 210].map((deg, idx) => {
  const rad = (deg * Math.PI) / 180;
  const domainR = 206;
  const innerR = 126;
  const branchMidR = 278;
  const branchOuterR = 324;

  const x = Number((CX + Math.cos(rad) * domainR).toFixed(1));
  const y = Number((CY + Math.sin(rad) * domainR).toFixed(1));
  const innerRingX = Number((CX + Math.cos(rad) * innerR).toFixed(1));
  const innerRingY = Number((CY + Math.sin(rad) * innerR).toFixed(1));

  const leftRad = ((deg - 15) * Math.PI) / 180;
  const rightRad = ((deg + 15) * Math.PI) / 180;
  const leftElbowRad = ((deg - 7) * Math.PI) / 180;
  const rightElbowRad = ((deg + 7) * Math.PI) / 180;

  const stroke =
    idx % 3 === 0 ? PRIMARY_STROKE : idx % 3 === 1 ? SECONDARY_STROKE : TEAL_STROKE;

  return {
    x,
    y,
    angleDeg: deg,
    stroke,
    innerRingX,
    innerRingY,
    branches: [
      {
        elbowX: Number((CX + Math.cos(leftElbowRad) * branchMidR).toFixed(1)),
        elbowY: Number((CY + Math.sin(leftElbowRad) * branchMidR).toFixed(1)),
        endX: Number((CX + Math.cos(leftRad) * branchOuterR).toFixed(1)),
        endY: Number((CY + Math.sin(leftRad) * branchOuterR).toFixed(1)),
        r: 7.5,
      },
      {
        elbowX: Number((CX + Math.cos(rightElbowRad) * branchMidR).toFixed(1)),
        elbowY: Number((CY + Math.sin(rightElbowRad) * branchMidR).toFixed(1)),
        endX: Number((CX + Math.cos(rightRad) * branchOuterR).toFixed(1)),
        endY: Number((CY + Math.sin(rightRad) * branchOuterR).toFixed(1)),
        r: 7.5,
      },
    ],
  };
});

const CONSTRUCTION_LINES: readonly string[] = [
  // Orthogonal axes
  `M ${CX} 48 L ${CX} 792`,
  `M 76 ${CY} L 864 ${CY}`,
  // 60-degree & 120-degree hexagonal construction axes
  'M 148 234 L 792 606',
  'M 148 606 L 792 234',
];

const ORBITAL_RINGS: ReadonlyArray<{
  r: number;
  stroke: string;
  width: number;
  dash?: string;
  opacity: number;
}> = [
  { r: 356, stroke: MUTED_STROKE, width: 0.9, dash: '10 12 2 12', opacity: 0.42 },
  { r: 304, stroke: SECONDARY_STROKE, width: 0.95, opacity: 0.42 },
  { r: 206, stroke: PRIMARY_STROKE, width: 1.25, dash: '7 9', opacity: 0.54 },
  { r: 126, stroke: TEAL_STROKE, width: 0.95, dash: '4 6', opacity: 0.52 },
  { r: 102, stroke: MUTED_STROKE, width: 0.85, opacity: 0.42 },
];

// Precision compass ticks along r=304 every 15 degrees
const ORBITAL_TICKS = Array.from({ length: 24 }, (_, idx) => {
  const angle = (idx * 15 * Math.PI) / 180;
  const major = idx % 2 === 0;
  const rInner = major ? 298 : 301;
  const rOuter = major ? 310 : 307;
  return {
    x1: Number((CX + Math.cos(angle) * rInner).toFixed(1)),
    y1: Number((CY + Math.sin(angle) * rInner).toFixed(1)),
    x2: Number((CX + Math.cos(angle) * rOuter).toFixed(1)),
    y2: Number((CY + Math.sin(angle) * rOuter).toFixed(1)),
    major,
  };
});

// Outward stepped PCB circuit pathways
const CIRCUIT_PATHWAYS: ReadonlyArray<{ d: string; secondary?: boolean }> = [
  // Left stepped buses
  { d: 'M 192 260 L 146 260 L 116 230 L 68 230' },
  { d: 'M 192 270 L 152 270 L 122 240 L 88 240', secondary: true },
  { d: 'M 192 580 L 142 580 L 108 614 L 64 614' },
  { d: 'M 142 580 L 118 556 L 82 556', secondary: true },
  // Right stepped buses
  { d: 'M 748 260 L 796 260 L 828 228 L 876 228' },
  { d: 'M 748 270 L 790 270 L 822 238 L 860 238', secondary: true },
  { d: 'M 748 580 L 798 580 L 832 614 L 876 614' },
  // Top & bottom cardinal circuit buses
  { d: `M ${CX} 96 L ${CX} 62 L 508 62`, secondary: true },
  { d: `M ${CX} 744 L ${CX} 778 L 432 778`, secondary: true },
];

const TERMINAL_POINTS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 68, y: 230, r: 3.2 },
  { x: 64, y: 614, r: 3.2 },
  { x: 876, y: 228, r: 3.2 },
  { x: 876, y: 614, r: 3.2 },
  { x: 508, y: 62, r: 2.8 },
  { x: 432, y: 778, r: 2.8 },
];

/**
 * Bespoke Neural Atlas SVG illustration for the Categories page watermark:
 * a structured knowledge taxonomy featuring a three-layered central hub,
 * six primary domain nodes, hierarchical branch nodes, and orbital blueprint rings.
 */
export const NeuralAtlasArtwork = memo(function NeuralAtlasArtwork({
  className = '',
}: NeuralAtlasArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const hubGradId = `na-hub-grad-${uid}`;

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
          id={hubGradId}
          x1={CX - 82}
          y1={CY - 82}
          x2={CX + 82}
          y2={CY + 82}
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={PRIMARY_STROKE} stopOpacity="0.88" />
          <stop offset="50%" stopColor={SECONDARY_STROKE} stopOpacity="0.78" />
          <stop offset="100%" stopColor={TEAL_STROKE} stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* LAYER 1: Orbital Framework, Construction Axes & Stepped PCB Circuits */}
      <g className="nc-outer-atmosphere">
        <g strokeLinecap="round" opacity="0.72">
          {CONSTRUCTION_LINES.map((d, idx) => (
            <path
              key={idx}
              d={d}
              stroke={MUTED_STROKE}
              strokeWidth={idx < 2 ? '0.95' : '0.75'}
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

          {ORBITAL_TICKS.map((tick, idx) => (
            <line
              key={idx}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke={tick.major ? SECONDARY_STROKE : MUTED_STROKE}
              strokeWidth={tick.major ? '1.1' : '0.75'}
              opacity={tick.major ? 0.52 : 0.34}
            />
          ))}
        </g>

        <g strokeLinecap="round" strokeLinejoin="round">
          {CIRCUIT_PATHWAYS.map((trace, idx) => (
            <path
              key={idx}
              d={trace.d}
              stroke={trace.secondary ? MUTED_STROKE : SECONDARY_STROKE}
              strokeWidth={trace.secondary ? '0.9' : '1.25'}
              opacity={trace.secondary ? 0.38 : 0.58}
            />
          ))}
        </g>
      </g>

      {/* LAYER 2: Hierarchical Connections, Central Hub & Six Domain Nodes */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Radial pathways from central hub to primary domains & secondary branches */}
        {DOMAIN_NODES.map((node, idx) => (
          <g key={`dom-paths-${idx}`}>
            <line
              x1={CX}
              y1={CY}
              x2={node.x}
              y2={node.y}
              stroke={node.stroke}
              strokeWidth="1.5"
              opacity="0.62"
            />
            {node.branches.map((branch, bIdx) => (
              <path
                key={`br-${idx}-${bIdx}`}
                d={`M ${node.x} ${node.y} L ${branch.elbowX} ${branch.elbowY} L ${branch.endX} ${branch.endY}`}
                stroke={node.stroke}
                strokeWidth="1.2"
                opacity="0.52"
              />
            ))}
          </g>
        ))}

        {/* Three layered geometric structures forming the central knowledge hub */}
        <path
          d={HUB_OUTER_HEX}
          fill={PRIMARY_STROKE}
          fillOpacity="0.038"
          stroke={`url(#${hubGradId})`}
          strokeWidth="2.6"
        />
        <path
          d={HUB_MID_HEX}
          fill={CANVAS_FILL}
          fillOpacity="0.65"
          stroke={SECONDARY_STROKE}
          strokeWidth="1.65"
          opacity="0.82"
        />
        <path
          d={HUB_INNER_HEX}
          stroke={TEAL_STROKE}
          strokeWidth="1.4"
          opacity="0.78"
        />

        {/* Six primary domain rounded-square containers with layered info lines */}
        {DOMAIN_NODES.map((node, idx) => (
          <g key={`dom-card-${idx}`}>
            <rect
              x={node.x - 23}
              y={node.y - 23}
              width={46}
              height={46}
              rx={10}
              fill={CANVAS_FILL}
              stroke={node.stroke}
              strokeWidth="2.2"
              opacity="0.94"
            />
            <line
              x1={node.x - 11}
              y1={node.y - 8}
              x2={node.x + 11}
              y2={node.y - 8}
              stroke={node.stroke}
              strokeWidth="1.5"
              opacity="0.78"
            />
            <line
              x1={node.x - 11}
              y1={node.y}
              x2={node.x + 7}
              y2={node.y}
              stroke={MUTED_STROKE}
              strokeWidth="1.35"
              opacity="0.65"
            />
            <line
              x1={node.x - 11}
              y1={node.y + 8}
              x2={node.x + 11}
              y2={node.y + 8}
              stroke={MUTED_STROKE}
              strokeWidth="1.35"
              opacity="0.52"
            />
          </g>
        ))}
      </g>

      {/* LAYER 3: Central Junction, Branch Nodes & Circuit Terminals */}
      <g>
        {/* Central neural junction */}
        <circle
          cx={CX}
          cy={CY}
          r={13}
          fill={CANVAS_FILL}
          stroke={PRIMARY_STROKE}
          strokeWidth="2.2"
          opacity="0.95"
        />
        <circle cx={CX} cy={CY} r={4.5} fill={PRIMARY_STROKE} opacity="0.9" />

        {/* Inner orbit junction rings & outer branch topic nodes */}
        {DOMAIN_NODES.map((node, idx) => (
          <g key={`dom-nodes-${idx}`}>
            <circle
              cx={node.innerRingX}
              cy={node.innerRingY}
              r={4.8}
              fill={CANVAS_FILL}
              stroke={node.stroke}
              strokeWidth="1.5"
              opacity="0.86"
            />
            {node.branches.map((branch, bIdx) => (
              <g key={`bn-${idx}-${bIdx}`}>
                <circle
                  cx={branch.endX}
                  cy={branch.endY}
                  r={branch.r}
                  fill={CANVAS_FILL}
                  stroke={node.stroke}
                  strokeWidth="1.8"
                  opacity="0.9"
                />
                <circle
                  cx={branch.endX}
                  cy={branch.endY}
                  r={2.5}
                  fill={node.stroke}
                  opacity="0.84"
                />
              </g>
            ))}
          </g>
        ))}

        {TERMINAL_POINTS.map((t, idx) => (
          <circle
            key={`tp-${idx}`}
            cx={t.x}
            cy={t.y}
            r={t.r}
            fill={SECONDARY_STROKE}
            opacity="0.76"
          />
        ))}
      </g>
    </svg>
  );
});
