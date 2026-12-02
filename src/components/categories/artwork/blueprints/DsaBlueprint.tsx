import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const CANOPY_OUTER =
  'M 680 112 C 562 112, 466 198, 452 318 C 440 420, 498 518, 594 568 C 646 594, 714 594, 766 568 C 862 518, 920 420, 908 318 C 894 198, 798 112, 680 112 Z';
const CANOPY_INNER =
  'M 680 132 C 576 132, 488 210, 474 318 C 464 410, 516 498, 604 544 C 650 568, 710 568, 756 544 C 844 498, 896 410, 886 318 C 872 210, 784 132, 680 132 Z';

const FRACTAL_CHORDS: ReadonlyArray<{ d: string; w: number; accent?: boolean }> = [
  { d: 'M 680 162 L 568 258 L 510 368', w: 2.0 },
  { d: 'M 680 162 L 792 258 L 850 368', w: 2.5, accent: true },
  { d: 'M 568 258 L 628 368 L 580 474', w: 1.8 },
  { d: 'M 792 258 L 732 368 L 780 474', w: 2.4, accent: true },
  { d: 'M 680 162 L 680 390 L 680 546', w: 2.2, accent: true },
  { d: 'M 510 368 L 628 368 L 732 368 L 850 368', w: 1.75 },
  { d: 'M 580 474 L 680 546 L 780 474', w: 1.9, accent: true },
  { d: 'M 568 258 L 792 258', w: 1.25 },
  { d: 'M 628 368 L 680 460 L 732 368', w: 1.65 },
];

const COMPANION_ARCS: readonly string[] = [
  'M 680 162 C 620 220, 588 292, 568 258',
  'M 680 162 C 740 220, 772 292, 792 258',
  'M 510 368 C 530 434, 554 468, 580 474',
  'M 850 368 C 830 434, 806 468, 780 474',
  'M 540 226 C 600 186, 760 186, 820 226',
  'M 514 418 C 588 498, 772 498, 846 418',
];

const HATCH_LINES: readonly string[] = [
  'M 500 264 L 516 278',
  'M 494 276 L 510 290',
  'M 490 288 L 506 302',
  'M 488 300 L 504 314',
  'M 848 264 L 864 278',
  'M 854 276 L 870 290',
  'M 858 288 L 874 302',
  'M 860 300 L 876 314',
  'M 604 510 L 616 524',
  'M 616 516 L 628 530',
  'M 744 510 L 732 524',
  'M 756 516 L 744 530',
];

const COMPUTATIONAL_BUSES: readonly string[] = [
  'M 886 286 L 948 286 L 992 242 L 1220 242',
  'M 886 296 L 954 296 L 998 252 L 1220 252',
  'M 886 306 L 960 306 L 1004 262 L 1220 262',
  'M 850 368 L 966 368 L 1018 420 L 1220 420',
  'M 850 378 L 960 378 L 1012 430 L 1220 430',
  'M 780 474 L 872 474 L 938 540 L 1220 540',
  'M 780 484 L 866 484 L 932 550 L 1220 550',
  'M 680 546 L 680 650 L 748 718 L 748 830',
  'M 690 546 L 690 644 L 758 712 L 758 830',
  'M 680 112 L 680 -30',
  'M 692 114 L 692 -30',
];

const OUTER_FILAMENTS: ReadonlyArray<{ d: string; nodes: ReadonlyArray<{ x: number; y: number; r: number }>; accent?: boolean }> = [
  { d: 'M 480 220 C 410 160, 330 130, 220 120', nodes: [{ x: 344, y: 140, r: 3.4 }, { x: 220, y: 120, r: 2.4 }] },
  { d: 'M 454 344 C 360 330, 270 340, 175 376', nodes: [{ x: 288, y: 342, r: 3.4 }, { x: 175, y: 376, r: 2.2 }], accent: true },
  { d: 'M 498 476 C 414 520, 330 562, 232 588', nodes: [{ x: 356, y: 548, r: 3.2 }, { x: 232, y: 588, r: 2.2 }] },
  { d: 'M 848 168 L 916 100 L 1040 100 L 1160 40', nodes: [{ x: 916, y: 100, r: 3.6 }, { x: 1040, y: 100, r: 2.8 }], accent: true },
  { d: 'M 862 508 L 948 594 L 1068 594 L 1185 680', nodes: [{ x: 948, y: 594, r: 3.6 }, { x: 1068, y: 594, r: 2.8 }], accent: true },
];

const MAIN_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: 680, y: 162, r: 14, accent: true },
  { x: 568, y: 258, r: 11 },
  { x: 792, y: 258, r: 12, accent: true },
  { x: 510, y: 368, r: 10 },
  { x: 628, y: 368, r: 10 },
  { x: 732, y: 368, r: 11, accent: true },
  { x: 850, y: 368, r: 12, accent: true },
  { x: 580, y: 474, r: 10 },
  { x: 680, y: 390, r: 15, accent: true },
  { x: 780, y: 474, r: 11, accent: true },
  { x: 680, y: 546, r: 13, accent: true },
  { x: 992, y: 242, r: 9, accent: true },
  { x: 1018, y: 420, r: 10, accent: true },
  { x: 938, y: 540, r: 10 },
  { x: 1084, y: 334, r: 12, accent: true },
  { x: 1094, y: 668, r: 11, accent: true },
  { x: 520, y: 660, r: 10 },
];

const SECONDARY_VIAS: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: 680, y: 460, r: 5 },
  { x: 948, y: 286, r: 4.5, accent: true },
  { x: 966, y: 368, r: 4.8 },
  { x: 872, y: 474, r: 4.5, accent: true },
  { x: 748, y: 718, r: 5.2, accent: true },
  { x: 1020, y: 162, r: 4.6 },
  { x: 1138, y: 484, r: 5, accent: true },
  { x: 604, y: 632, r: 4.6 },
  { x: 854, y: 696, r: 5, accent: true },
];

const GRAPH_CHORDS: ReadonlyArray<{ d: string; accent?: boolean }> = [
  { d: 'M 992 242 L 1084 334 L 1018 420', accent: true },
  { d: 'M 1084 334 L 1220 334', accent: true },
  { d: 'M 1018 420 L 1138 484 L 1094 668' },
  { d: 'M 938 540 L 1094 668 L 1220 710', accent: true },
  { d: 'M 680 546 L 604 632 L 520 660 L 420 760' },
  { d: 'M 780 474 L 854 696 L 970 820', accent: true },
  { d: 'M 604 632 L 748 718 L 854 696' },
];

/**
 * Neural Blueprint Reference Sculpture — Data Structures & Algorithms:
 * An asymmetric computational intelligence sculpture fusing a recursive fractal-tree
 * canopy, mathematical orbital astrolabe rings, 45-degree routed algorithmic buses,
 * and an edge-bleeding geodesic graph network.
 */
export const DsaBlueprint = memo(function DsaBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const canopyClipId = `dsa-canopy-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={canopyClipId}>
          <path d={CANOPY_INNER} />
        </clipPath>
      }
    >
      {/* LAYER 1: Outer Mathematical Orbital Astrolabe & Branching Filaments (bleeds past edges) */}
      <g strokeLinecap="round">
        <circle
          cx="680"
          cy="380"
          r="330"
          stroke={BP_MUTED}
          strokeWidth="1.0"
          strokeDasharray="9 10 2 10"
          opacity="0.58"
        />
        <circle
          cx="680"
          cy="380"
          r="438"
          stroke={accent}
          strokeWidth="1.15"
          strokeDasharray="5 12"
          opacity="0.52"
        />
        <circle
          cx="680"
          cy="380"
          r="538"
          stroke={BP_INK}
          strokeWidth="0.95"
          strokeDasharray="14 14"
          opacity="0.34"
        />
        {/* Golden-ratio logarithmic asymptotic sweep */}
        <path
          d="M 290 660 C 440 620, 560 510, 680 390 C 800 270, 960 175, 1220 148"
          stroke={accent}
          strokeWidth="1.4"
          strokeDasharray="7 7"
          opacity="0.62"
        />

        {OUTER_FILAMENTS.map((f, idx) => (
          <g key={idx} opacity="0.68">
            <path
              d={f.d}
              stroke={f.accent ? accent : BP_MUTED}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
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

      {/* LAYER 2: Algorithmic Canopy Base Substrate & Micro-Pattern */}
      <g>
        <path d={CANOPY_OUTER} fill={accent} fillOpacity="0.045" />
        <path d={CANOPY_INNER} fill={`url(#${dotsId})`} clipPath={`url(#${canopyClipId})`} />
        <path d={CANOPY_OUTER} stroke={BP_INK} strokeWidth="3.0" strokeLinejoin="round" opacity="0.88" />
        <path d={CANOPY_INNER} stroke={accent} strokeWidth="1.5" strokeLinejoin="round" opacity="0.72" />
      </g>

      {/* LAYER 3: Fine Sculptural Hatching & Companion Curves */}
      <g clipPath={`url(#${canopyClipId})`} strokeLinecap="round">
        <g stroke={BP_MUTED} strokeWidth="0.8" opacity="0.62">
          {HATCH_LINES.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>
        <g stroke={BP_MUTED} strokeWidth="0.95" opacity="0.7">
          {COMPANION_ARCS.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>
      </g>

      {/* LAYER 4: Routed Computational Buses, Geodesic Chords & Via Matrices */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <BlueprintViaMatrix originX={888} originY={198} cols={4} rows={3} fill={accent} opacity={0.48} />
        <BlueprintViaMatrix originX={520} originY={584} cols={3} rows={3} fill={BP_MUTED} opacity={0.44} />

        <g stroke={BP_MUTED} strokeWidth="1.1" opacity="0.74">
          {COMPUTATIONAL_BUSES.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <g>
          {GRAPH_CHORDS.map((c, idx) => (
            <path
              key={idx}
              d={c.d}
              stroke={c.accent ? accent : BP_INK}
              strokeWidth={c.accent ? 2.1 : 1.45}
              opacity={c.accent ? 0.88 : 0.65}
            />
          ))}
        </g>
      </g>

      {/* LAYER 5: Primary Recursive Fractal Chords & Precision Multi-Ring Nodes */}
      <g strokeLinecap="round" strokeLinejoin="round">
        {FRACTAL_CHORDS.map((c, idx) => (
          <path
            key={idx}
            d={c.d}
            stroke={c.accent ? accent : BP_INK}
            strokeWidth={c.w}
            opacity={c.accent ? 0.94 : 0.82}
          />
        ))}

        {SECONDARY_VIAS.map((n, idx) => (
          <circle
            key={idx}
            cx={n.x}
            cy={n.y}
            r={n.r}
            fill={surfaceFill}
            stroke={n.accent ? accent : BP_INK}
            strokeWidth="1.5"
          />
        ))}

        {MAIN_NODES.map((n, idx) => (
          <BlueprintNode
            key={idx}
            cx={n.x}
            cy={n.y}
            r={n.r}
            stroke={n.accent ? accent : BP_INK}
            surfaceFill={surfaceFill}
            coreFill={n.accent ? accent : BP_INK}
            strokeWidth={n.accent ? 2.4 : 2.0}
          />
        ))}
      </g>
    </BlueprintCanvas>
  );
});
