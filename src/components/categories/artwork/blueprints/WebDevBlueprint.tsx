import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const RENDER_CHORDS: ReadonlyArray<{ d: string; w: number; accent?: boolean; dashed?: string }> = [
  { d: 'M 696 296 C 642 342, 608 380, 578 424', w: 1.75 },
  { d: 'M 696 296 C 750 342, 784 380, 814 424', w: 2.3, accent: true },
  { d: 'M 578 424 C 546 472, 526 510, 512 560', w: 1.55 },
  { d: 'M 578 424 C 618 472, 638 510, 650 560', w: 1.55 },
  { d: 'M 814 424 C 776 472, 756 510, 744 560', w: 2.0, accent: true },
  { d: 'M 814 424 C 864 472, 910 510, 964 548', w: 2.2, accent: true },
  { d: 'M 964 548 L 1068 548 L 1138 618 L 1220 618', w: 2.0, accent: true },
  { d: 'M 964 560 L 1062 560 L 1132 630 L 1220 630', w: 1.1 },
  { d: 'M 956 346 L 1220 346', w: 2.1, accent: true },
  { d: 'M 956 358 L 1220 358', w: 1.05, dashed: '6 5' },
  { d: 'M 696 146 L 696 -30', w: 1.7, accent: true },
  { d: 'M 744 560 L 744 830', w: 1.7, accent: true },
  { d: 'M 512 560 L 512 830', w: 1.3 },
];

const DOM_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: 696, y: 296, r: 15, accent: true },
  { x: 578, y: 424, r: 12 },
  { x: 814, y: 424, r: 13, accent: true },
  { x: 512, y: 560, r: 10 },
  { x: 650, y: 560, r: 10 },
  { x: 744, y: 560, r: 11, accent: true },
  { x: 964, y: 548, r: 12, accent: true },
  { x: 956, y: 346, r: 11, accent: true },
  { x: 452, y: 214, r: 9 },
  { x: 484, y: 214, r: 9 },
  { x: 516, y: 214, r: 9, accent: true },
];

/**
 * Neural Blueprint Sculpture — Web Development:
 * A dimensional layered browser & compositor sculpture with sweeping meridian
 * network waveforms, offset viewport planes, clipped micro-dot surface fields,
 * and a crystalline rendering node constellation.
 */
export const WebDevBlueprint = memo(function WebDevBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const planeClipId = `web-plane-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={planeClipId}>
          <rect x="424" y="182" width="532" height="398" rx="22" />
        </clipPath>
      }
    >
      {/* LAYER 1: Global Meridian Network Waveforms & Orbital Arcs */}
      <g strokeLinecap="round">
        <circle cx="696" cy="384" r="342" stroke={BP_MUTED} strokeWidth="1" strokeDasharray="9 10 2 10" opacity="0.54" />
        <circle cx="696" cy="384" r="448" stroke={accent} strokeWidth="1.15" strokeDasharray="5 12" opacity="0.46" />
        <path
          d="M 220 264 C 410 64, 920 64, 1220 218"
          stroke={accent}
          strokeWidth="1.65"
          strokeDasharray="8 6"
          opacity="0.72"
        />
        <path
          d="M 240 292 C 420 104, 900 104, 1220 250"
          stroke={BP_INK}
          strokeWidth="1.1"
          opacity="0.52"
        />
      </g>

      {/* LAYER 2: Multi-Plane Layered Compositor / Viewport Frames */}
      <g>
        {/* Back compositor plane */}
        <rect
          x="468"
          y="146"
          width="532"
          height="398"
          rx="22"
          stroke={BP_MUTED}
          strokeWidth="1.25"
          strokeDasharray="7 6"
          opacity="0.62"
        />
        {/* Primary viewport sculpture */}
        <rect
          x="424"
          y="182"
          width="532"
          height="398"
          rx="22"
          fill={surfaceFill}
          fillOpacity="0.65"
          stroke={BP_INK}
          strokeWidth="2.8"
          opacity="0.88"
        />
        {/* Clipped micro-pattern & top chrome divider */}
        <rect
          x="424"
          y="182"
          width="532"
          height="398"
          rx="22"
          fill={`url(#${dotsId})`}
          clipPath={`url(#${planeClipId})`}
        />
        <line x1="424" y1="244" x2="956" y2="244" stroke={BP_INK} strokeWidth="1.6" opacity="0.72" />

        {/* Architectural golden-ratio column subdivisions */}
        <g clipPath={`url(#${planeClipId})`} stroke={BP_MUTED} strokeWidth="0.95" strokeDasharray="4 6" opacity="0.65">
          <line x1="604" y1="244" x2="604" y2="580" />
          <line x1="794" y1="244" x2="794" y2="580" />
        </g>

        {/* Right glass panel accent inside viewport */}
        <rect
          x="836"
          y="272"
          width="92"
          height="268"
          rx="12"
          fill={accent}
          fillOpacity="0.08"
          stroke={accent}
          strokeWidth="1.6"
        />
      </g>

      {/* LAYER 3: Rendering Constellation & Via Matrices */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <BlueprintViaMatrix originX={854} originY={296} cols={3} rows={4} fill={accent} opacity={0.48} />
        <BlueprintViaMatrix originX={452} originY={278} cols={3} rows={3} fill={BP_MUTED} opacity={0.44} />

        {RENDER_CHORDS.map((c, idx) => (
          <path
            key={idx}
            d={c.d}
            stroke={c.accent ? accent : BP_INK}
            strokeWidth={c.w}
            strokeDasharray={c.dashed}
            opacity={c.accent ? 0.92 : 0.7}
          />
        ))}
      </g>

      {/* LAYER 4: Precision DOM & Chrome Junction Nodes */}
      <g>
        {DOM_NODES.map((n, idx) => (
          <BlueprintNode
            key={idx}
            cx={n.x}
            cy={n.y}
            r={n.r}
            stroke={n.accent ? accent : BP_INK}
            surfaceFill={surfaceFill}
            coreFill={n.accent ? accent : BP_INK}
            strokeWidth={n.r > 13 ? 2.4 : 1.8}
          />
        ))}
      </g>
    </BlueprintCanvas>
  );
});
