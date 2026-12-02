import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const CORE_CX = 696;
const CORE_CY = 392;

const STRUCTURAL_RAYS: ReadonlyArray<{ d: string; w: number; accent?: boolean; dashed?: string }> = [
  { d: 'M 210 218 L 382 292 L 504 338', w: 1.8 },
  { d: 'M 190 392 L 504 392', w: 2.4, accent: true },
  { d: 'M 210 566 L 382 492 L 504 446', w: 1.8 },
  { d: 'M 260 326 L 504 366', w: 1.1, dashed: '6 5' },
  { d: 'M 260 458 L 504 418', w: 1.1, dashed: '6 5' },
  { d: 'M 888 338 L 1018 268 L 1220 268', w: 2.3, accent: true },
  { d: 'M 888 392 L 1220 392', w: 2.1 },
  { d: 'M 888 446 L 1018 516 L 1220 516', w: 2.3, accent: true },
  { d: 'M 888 458 L 1012 528 L 1220 528', w: 1.1 },
  { d: 'M 696 146 L 696 -30', w: 1.8, accent: true },
  { d: 'M 708 152 L 708 -30', w: 1.05 },
  { d: 'M 696 638 L 696 830', w: 1.8 },
  { d: 'M 708 632 L 708 830', w: 1.05, accent: true },
];

const HATCH_SLICE: readonly string[] = [
  'M 548 258 L 578 228',
  'M 548 274 L 594 228',
  'M 548 290 L 610 228',
  'M 782 556 L 844 494',
  'M 798 556 L 844 510',
  'M 814 556 L 844 526',
];

const LATTICE_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: CORE_CX, y: CORE_CY, r: 22, accent: true },
  { x: 504, y: 392, r: 13, accent: true },
  { x: 888, y: 392, r: 13, accent: true },
  { x: 696, y: 200, r: 13 },
  { x: 696, y: 584, r: 13 },
  { x: 548, y: 244, r: 11 },
  { x: 844, y: 244, r: 12, accent: true },
  { x: 548, y: 540, r: 12, accent: true },
  { x: 844, y: 540, r: 11 },
  { x: 382, y: 292, r: 9 },
  { x: 382, y: 492, r: 9 },
  { x: 1018, y: 268, r: 11, accent: true },
  { x: 1018, y: 516, r: 11, accent: true },
];

/**
 * Neural Blueprint Sculpture — TypeScript:
 * An intricate nested geometric containment sculpture combining chamfered
 * structural octagons, rotated intersection diamonds, type-narrowing optical rays,
 * generic angle-bracket wings, and precision hatching.
 */
export const TypeScriptBlueprint = memo(function TypeScriptBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const frameClipId = `ts-frame-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={frameClipId}>
          <rect x="548" y="244" width="296" height="296" rx="18" />
        </clipPath>
      }
    >
      {/* LAYER 1: Outer Architectural Halos & Generic < > Structural Wings */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <circle cx={CORE_CX} cy={CORE_CY} r="334" stroke={BP_MUTED} strokeWidth="1" strokeDasharray="9 10 2 10" opacity="0.54" />
        <circle cx={CORE_CX} cy={CORE_CY} r="446" stroke={accent} strokeWidth="1.15" strokeDasharray="5 12" opacity="0.46" />

        {/* Sculptural < > generic containment wings */}
        <path d="M 466 232 L 368 392 L 466 552" stroke={BP_INK} strokeWidth="2.4" opacity="0.55" />
        <path d="M 484 252 L 398 392 L 484 532" stroke={accent} strokeWidth="1.2" opacity="0.68" />
        <path d="M 926 232 L 1024 392 L 926 552" stroke={BP_INK} strokeWidth="2.4" opacity="0.55" />
        <path d="M 908 252 L 994 392 L 908 532" stroke={accent} strokeWidth="1.2" opacity="0.68" />
      </g>

      {/* LAYER 2: Nested Containment Frames & Rotated Intersection Diamond */}
      <g>
        {/* Outer containment square */}
        <rect
          x="504"
          y="200"
          width="384"
          height="384"
          rx="24"
          fill={accent}
          fillOpacity="0.042"
          stroke={BP_INK}
          strokeWidth="2.8"
          opacity="0.88"
        />
        {/* Inner micro-dotted containment square */}
        <rect
          x="548"
          y="244"
          width="296"
          height="296"
          rx="18"
          fill={`url(#${dotsId})`}
          clipPath={`url(#${frameClipId})`}
          stroke={accent}
          strokeWidth="1.6"
          opacity="0.78"
        />

        {/* Rotated 45-deg union/intersection plane */}
        <polygon
          points={`${CORE_CX},146 942,${CORE_CY} ${CORE_CX},638 450,${CORE_CY}`}
          fill={surfaceFill}
          fillOpacity="0.38"
          stroke={accent}
          strokeWidth="2.1"
        />
        <polygon
          points={`${CORE_CX},228 860,${CORE_CY} ${CORE_CX},556 532,${CORE_CY}`}
          fill={accent}
          fillOpacity="0.06"
          stroke={BP_INK}
          strokeWidth="1.35"
          strokeDasharray="6 4"
        />
      </g>

      {/* LAYER 3: Fine Sculptural Hatching & Optical Narrowing Rays */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <g clipPath={`url(#${frameClipId})`} stroke={BP_MUTED} strokeWidth="0.9" opacity="0.65">
          {HATCH_SLICE.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <BlueprintViaMatrix originX={962} originY={312} cols={4} rows={3} fill={accent} opacity={0.46} />
        <BlueprintViaMatrix originX={392} originY={336} cols={3} rows={3} fill={BP_MUTED} opacity={0.42} />

        {/* Internal cross-lattice axes */}
        <line x1="548" y1="244" x2="844" y2="540" stroke={BP_MUTED} strokeWidth="1.05" strokeDasharray="4 6" opacity="0.65" />
        <line x1="844" y1="244" x2="548" y2="540" stroke={BP_MUTED} strokeWidth="1.05" strokeDasharray="4 6" opacity="0.65" />

        {STRUCTURAL_RAYS.map((r, idx) => (
          <path
            key={idx}
            d={r.d}
            stroke={r.accent ? accent : BP_INK}
            strokeWidth={r.w}
            strokeDasharray={r.dashed}
            opacity={r.accent ? 0.92 : 0.7}
          />
        ))}
      </g>

      {/* LAYER 4: Precision Containment Junction Nodes */}
      <g>
        {LATTICE_NODES.map((n, idx) => (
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
