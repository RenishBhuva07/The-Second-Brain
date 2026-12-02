import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const ATOM_CX = 676;
const ATOM_CY = 368;

const FIBER_BRANCHES: ReadonlyArray<{ d: string; w: number; accent?: boolean; dashed?: string }> = [
  { d: 'M 676 400 C 676 468, 608 498, 540 538', w: 2.2 },
  { d: 'M 676 400 C 676 468, 744 498, 812 538', w: 2.6, accent: true },
  { d: 'M 540 538 C 490 584, 456 626, 434 688', w: 1.7 },
  { d: 'M 540 538 C 580 584, 604 628, 618 696', w: 1.7 },
  { d: 'M 812 538 C 768 588, 746 630, 734 704', w: 2.1, accent: true },
  { d: 'M 812 538 C 864 584, 916 616, 976 648', w: 2.3, accent: true },
  { d: 'M 976 648 L 1068 648 L 1138 718 L 1220 718', w: 1.9, accent: true },
  { d: 'M 976 660 L 1062 660 L 1132 730 L 1220 730', w: 1.1 },
  { d: 'M 812 538 L 964 538 L 1036 466 L 1220 466', w: 1.8 },
  { d: 'M 812 526 L 958 526 L 1030 454 L 1220 454', w: 1.05, dashed: '5 5' },
  { d: 'M 676 80 L 676 -30', w: 1.6, accent: true },
  { d: 'M 688 86 L 688 -30', w: 1.0 },
  { d: 'M 734 704 L 734 830', w: 1.7, accent: true },
];

const ORBITAL_FILAMENTS: ReadonlyArray<{ d: string; nodes: ReadonlyArray<{ x: number; y: number; r: number }>; accent?: boolean }> = [
  { d: 'M 426 248 C 350 206, 286 196, 200 212', nodes: [{ x: 312, y: 204, r: 3.3 }, { x: 200, y: 212, r: 2.3 }], accent: true },
  { d: 'M 408 380 C 332 390, 260 416, 188 458', nodes: [{ x: 296, y: 404, r: 3.2 }, { x: 188, y: 458, r: 2.2 }] },
  { d: 'M 918 232 L 998 152 L 1110 152 L 1220 96', nodes: [{ x: 998, y: 152, r: 3.6 }, { x: 1110, y: 152, r: 2.6 }], accent: true },
];

const FIBER_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: ATOM_CX, y: ATOM_CY, r: 24, accent: true },
  { x: 918, y: 232, r: 11, accent: true },
  { x: 434, y: 248, r: 10 },
  { x: 800, y: 162, r: 11, accent: true },
  { x: 552, y: 574, r: 10 },
  { x: 540, y: 538, r: 12 },
  { x: 812, y: 538, r: 14, accent: true },
  { x: 434, y: 688, r: 9 },
  { x: 618, y: 696, r: 9 },
  { x: 734, y: 704, r: 11, accent: true },
  { x: 976, y: 648, r: 12, accent: true },
  { x: 1036, y: 466, r: 10 },
];

/**
 * Neural Blueprint Sculpture — React.js:
 * A dimensional reactive atomic core with multi-shell elliptical orbitals,
 * clipped nucleus micro-matrix, cascading component fiber constellation,
 * and upward reconciliation feedback loops.
 */
export const ReactBlueprint = memo(function ReactBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const nucleusClipId = `react-nuc-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={nucleusClipId}>
          <circle cx={ATOM_CX} cy={ATOM_CY} r="94" />
        </clipPath>
      }
    >
      {/* LAYER 1: Outer Orbital Halos & Radiating Filaments */}
      <g strokeLinecap="round">
        <circle
          cx={ATOM_CX}
          cy={ATOM_CY}
          r="312"
          stroke={BP_MUTED}
          strokeWidth="1"
          strokeDasharray="9 10 2 10"
          opacity="0.54"
        />
        <circle
          cx={ATOM_CX}
          cy={ATOM_CY}
          r="426"
          stroke={accent}
          strokeWidth="1.15"
          strokeDasharray="5 12"
          opacity="0.46"
        />
        {ORBITAL_FILAMENTS.map((f, idx) => (
          <g key={idx} opacity="0.68">
            <path d={f.d} stroke={f.accent ? accent : BP_MUTED} strokeWidth="1.2" strokeLinejoin="round" />
            {f.nodes.map((n, nIdx) => (
              <circle
                key={nIdx}
                cx={n.x}
                cy={n.y}
                r={n.r}
                fill={surfaceFill}
                stroke={f.accent ? accent : BP_INK}
                strokeWidth="1.2"
              />
            ))}
          </g>
        ))}
      </g>

      {/* LAYER 2: Clipped Atomic Nucleus Substrate & Triple-Shell Orbitals */}
      <g>
        <circle cx={ATOM_CX} cy={ATOM_CY} r="98" fill={accent} fillOpacity="0.06" />
        <circle cx={ATOM_CX} cy={ATOM_CY} r="94" fill={`url(#${dotsId})`} clipPath={`url(#${nucleusClipId})`} />
        <circle cx={ATOM_CX} cy={ATOM_CY} r="94" stroke={BP_INK} strokeWidth="1.4" opacity="0.6" />

        <g transform={`translate(${ATOM_CX} ${ATOM_CY})`}>
          {/* Primary bold orbital shells */}
          <ellipse rx="272" ry="96" stroke={accent} strokeWidth="2.8" opacity="0.9" />
          <ellipse rx="272" ry="96" transform="rotate(60)" stroke={BP_INK} strokeWidth="2.2" opacity="0.78" />
          <ellipse rx="272" ry="96" transform="rotate(-60)" stroke={accent} strokeWidth="2.4" strokeDasharray="16 8" opacity="0.86" />

          {/* Companion inner orbital echo lines */}
          <ellipse rx="242" ry="80" stroke={BP_MUTED} strokeWidth="0.95" opacity="0.62" />
          <ellipse rx="242" ry="80" transform="rotate(60)" stroke={accent} strokeWidth="0.95" opacity="0.58" />
          <ellipse rx="242" ry="80" transform="rotate(-60)" stroke={BP_MUTED} strokeWidth="0.95" opacity="0.62" />
        </g>
      </g>

      {/* LAYER 3: Cascading Fiber Constellation & Reconciler Feedback Arcs */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <BlueprintViaMatrix originX={962} originY={336} cols={4} rows={3} fill={accent} opacity={0.46} />
        <BlueprintViaMatrix originX={460} originY={472} cols={3} rows={3} fill={BP_MUTED} opacity={0.42} />

        {/* Upward state feedback loop curving from fiber leaf back to nucleus */}
        <path
          d="M 976 648 C 1100 584, 1110 310, 918 232"
          stroke={accent}
          strokeWidth="1.6"
          strokeDasharray="7 6"
          opacity="0.72"
        />

        {FIBER_BRANCHES.map((b, idx) => (
          <path
            key={idx}
            d={b.d}
            stroke={b.accent ? accent : BP_INK}
            strokeWidth={b.w}
            strokeDasharray={b.dashed}
            opacity={b.accent ? 0.92 : 0.72}
          />
        ))}
      </g>

      {/* LAYER 4: Precision Orbital & Fiber Nodes */}
      <g>
        {FIBER_NODES.map((n, idx) => (
          <BlueprintNode
            key={idx}
            cx={n.x}
            cy={n.y}
            r={n.r}
            stroke={n.accent ? accent : BP_INK}
            surfaceFill={surfaceFill}
            coreFill={n.accent ? accent : BP_INK}
            strokeWidth={n.r > 18 ? 2.8 : 2.0}
          />
        ))}
      </g>
    </BlueprintCanvas>
  );
});
