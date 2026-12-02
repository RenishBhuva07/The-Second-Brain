import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const NEXUS_CX = 648;
const NEXUS_CY = 392;

const MESH_ARCS: ReadonlyArray<{ d: string; w: number; accent?: boolean; dashed?: string }> = [
  { d: 'M 220 392 L 516 392', w: 2.0, accent: true },
  { d: 'M 260 278 C 380 278, 434 344, 530 374', w: 1.5 },
  { d: 'M 260 506 C 380 506, 434 440, 530 410', w: 1.5 },
  { d: 'M 648 392 C 742 320, 816 244, 962 244', w: 2.5, accent: true },
  { d: 'M 648 392 L 962 392', w: 2.1 },
  { d: 'M 648 392 C 742 464, 816 544, 962 544', w: 2.5, accent: true },
  { d: 'M 762 212 C 846 212, 888 244, 962 244', w: 1.6 },
  { d: 'M 762 572 C 846 572, 888 544, 962 544', w: 1.6 },
  { d: 'M 1018 244 L 1220 244', w: 2.2, accent: true },
  { d: 'M 1018 256 L 1220 256', w: 1.1 },
  { d: 'M 1018 392 L 1220 392', w: 1.8 },
  { d: 'M 1018 544 L 1220 544', w: 2.2, accent: true },
  { d: 'M 1018 556 L 1220 556', w: 1.1, dashed: '6 5' },
  { d: 'M 648 164 L 648 -30', w: 1.7, accent: true },
  { d: 'M 962 178 L 962 -30', w: 1.3 },
  { d: 'M 648 620 L 648 830', w: 1.7 },
  { d: 'M 962 608 L 962 830', w: 1.5, accent: true },
];

const CLUSTER_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: NEXUS_CX, y: NEXUS_CY, r: 22, accent: true },
  { x: 524, y: 392, r: 12, accent: true },
  { x: 648, y: 238, r: 13 },
  { x: 648, y: 546, r: 13 },
  { x: 762, y: 212, r: 12, accent: true },
  { x: 762, y: 572, r: 12, accent: true },
  { x: 804, y: 392, r: 11 },
  { x: 1094, y: 244, r: 10, accent: true },
  { x: 1094, y: 544, r: 10, accent: true },
];

function SculptedCylinder({
  cx,
  cy,
  accent,
  surfaceFill,
  primary,
}: {
  cx: number;
  cy: number;
  accent: string;
  surfaceFill: string;
  primary?: boolean;
}) {
  const stroke = primary ? accent : BP_INK;
  return (
    <g>
      <path
        d={`M ${cx - 56} ${cy - 32} L ${cx - 56} ${cy + 32} A 56 18 0 0 0 ${cx + 56} ${cy + 32} L ${cx + 56} ${cy - 32} Z`}
        fill={primary ? accent : surfaceFill}
        fillOpacity={primary ? 0.08 : 0.72}
        stroke={stroke}
        strokeWidth={primary ? 2.4 : 1.8}
      />
      <ellipse cx={cx} cy={cy - 32} rx="56" ry="18" fill={surfaceFill} stroke={stroke} strokeWidth={primary ? 2.4 : 1.8} />
      <path d={`M ${cx - 56} ${cy - 8} A 56 18 0 0 0 ${cx + 56} ${cy - 8}`} stroke={stroke} strokeWidth="1.05" strokeOpacity="0.58" />
      <path d={`M ${cx - 56} ${cy + 14} A 56 18 0 0 0 ${cx + 56} ${cy + 14}`} stroke={stroke} strokeWidth="1.05" strokeOpacity="0.45" />
    </g>
  );
}

/**
 * Neural Blueprint Sculpture — System Design:
 * A dimensional distributed infrastructure ecosystem with concentric availability-zone
 * arcs, a radial load-distributing nexus, clustered service mesh struts, and
 * sculpted cylindrical replication towers extending off the viewport boundaries.
 */
export const SystemDesignBlueprint = memo(function SystemDesignBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const hubClipId = `sd-hub-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={hubClipId}>
          <circle cx={NEXUS_CX} cy={NEXUS_CY} r="134" />
        </clipPath>
      }
    >
      {/* LAYER 1: Concentric Distributed Availability-Zone Arcs */}
      <g strokeLinecap="round">
        <circle cx={NEXUS_CX} cy={NEXUS_CY} r="228" stroke={BP_MUTED} strokeWidth="1.05" strokeDasharray="9 10 2 10" opacity="0.56" />
        <circle cx={NEXUS_CX} cy={NEXUS_CY} r="338" stroke={accent} strokeWidth="1.2" strokeDasharray="6 12" opacity="0.5" />
        <circle cx={NEXUS_CX} cy={NEXUS_CY} r="452" stroke={BP_INK} strokeWidth="0.95" strokeDasharray="12 14" opacity="0.34" />
      </g>

      {/* LAYER 2: Load-Distributing Nexus Substrate & Replication Loop */}
      <g>
        <circle cx={NEXUS_CX} cy={NEXUS_CY} r="138" fill={accent} fillOpacity="0.048" />
        <circle cx={NEXUS_CX} cy={NEXUS_CY} r="134" fill={`url(#${dotsId})`} clipPath={`url(#${hubClipId})`} />
        <circle cx={NEXUS_CX} cy={NEXUS_CY} r="134" stroke={BP_INK} strokeWidth="2.2" opacity="0.82" />
        <circle cx={NEXUS_CX} cy={NEXUS_CY} r="94" stroke={accent} strokeWidth="1.35" strokeDasharray="7 5" opacity="0.75" />

        {/* Diamond routing core */}
        <polygon
          points={`${NEXUS_CX},${NEXUS_CY - 68} ${NEXUS_CX + 68},${NEXUS_CY} ${NEXUS_CX},${NEXUS_CY + 68} ${NEXUS_CX - 68},${NEXUS_CY}`}
          fill={surfaceFill}
          fillOpacity="0.72"
          stroke={accent}
          strokeWidth="2.1"
        />

        {/* Inter-tower replication arcs */}
        <path
          d="M 1018 276 C 1094 314, 1094 352, 1018 378"
          stroke={accent}
          strokeWidth="1.7"
          strokeDasharray="5 4"
          opacity="0.8"
        />
        <path
          d="M 1018 416 C 1094 452, 1094 494, 1018 524"
          stroke={BP_INK}
          strokeWidth="1.5"
          strokeDasharray="5 4"
          opacity="0.7"
        />
      </g>

      {/* LAYER 3: Mesh Pathways & Via Matrices */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <BlueprintViaMatrix originX={836} originY={292} cols={4} rows={3} fill={accent} opacity={0.46} />
        <BlueprintViaMatrix originX={420} originY={464} cols={3} rows={3} fill={BP_MUTED} opacity={0.42} />

        {/* Cross-mesh diamond struts */}
        <path d="M 648 238 L 762 212 L 804 392 L 762 572 L 648 546 L 524 392 Z" stroke={BP_INK} strokeWidth="1.35" opacity="0.62" />

        {MESH_ARCS.map((m, idx) => (
          <path
            key={idx}
            d={m.d}
            stroke={m.accent ? accent : BP_INK}
            strokeWidth={m.w}
            strokeDasharray={m.dashed}
            opacity={m.accent ? 0.92 : 0.7}
          />
        ))}
      </g>

      {/* LAYER 4: Sculpted Cylindrical Data Cluster Towers & Hub Nodes */}
      <g>
        <SculptedCylinder cx={962} cy={244} accent={accent} surfaceFill={surfaceFill} primary />
        <SculptedCylinder cx={962} cy={392} accent={accent} surfaceFill={surfaceFill} />
        <SculptedCylinder cx={962} cy={544} accent={accent} surfaceFill={surfaceFill} primary />

        {CLUSTER_NODES.map((n, idx) => (
          <BlueprintNode
            key={idx}
            cx={n.x}
            cy={n.y}
            r={n.r}
            stroke={n.accent ? accent : BP_INK}
            surfaceFill={surfaceFill}
            coreFill={n.accent ? accent : BP_INK}
            strokeWidth={n.r > 18 ? 2.6 : 2.0}
          />
        ))}
      </g>
    </BlueprintCanvas>
  );
});
