import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const HEX_CX = 682;
const HEX_CY = 386;

function hexPath(cx: number, cy: number, r: number, rotDeg = 0): string {
  const rot = (rotDeg * Math.PI) / 180;
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2 + rot;
    return `${Number((cx + r * Math.cos(a)).toFixed(1))} ${Number((cy + r * Math.sin(a)).toFixed(1))}`;
  });
  return `M ${pts[0]} L ${pts.slice(1).join(' L ')} Z`;
}

const STREAM_CIRCUITS: ReadonlyArray<{ d: string; w: number; accent?: boolean; dashed?: string }> = [
  { d: 'M 210 318 L 368 318 L 434 386 L 474 386', w: 2.2, accent: true },
  { d: 'M 210 330 L 362 330 L 428 396 L 474 396', w: 1.1 },
  { d: 'M 240 462 L 380 462 L 438 404 L 474 404', w: 1.9 },
  { d: 'M 890 386 L 998 386 L 1068 316 L 1220 316', w: 2.4, accent: true },
  { d: 'M 890 398 L 1004 398 L 1074 328 L 1220 328', w: 1.15 },
  { d: 'M 862 490 L 968 490 L 1044 566 L 1220 566', w: 2.2, accent: true },
  { d: 'M 862 502 L 962 502 L 1038 578 L 1220 578', w: 1.1, dashed: '6 5' },
  { d: 'M 682 146 L 682 52 L 742 -30', w: 1.9, accent: true },
  { d: 'M 694 152 L 694 58 L 754 -30', w: 1.05 },
  { d: 'M 682 626 L 682 720 L 628 774 L 628 830', w: 1.9 },
  { d: 'M 694 620 L 694 714 L 748 768 L 748 830', w: 1.2, accent: true },
];

const WORKER_CLUSTER: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: 504, y: 178, r: 12 },
  { x: 682, y: 146, r: 14, accent: true },
  { x: 862, y: 178, r: 12, accent: true },
  { x: 966, y: 268, r: 11 },
  { x: 890, y: 386, r: 13, accent: true },
  { x: 862, y: 490, r: 12, accent: true },
  { x: 682, y: 626, r: 13 },
  { x: 474, y: 386, r: 13, accent: true },
  { x: 504, y: 594, r: 11 },
  { x: HEX_CX, y: HEX_CY, r: 22, accent: true },
];

/**
 * Neural Blueprint Sculpture — Node.js:
 * A monumental concentric hexagonal runtime core with clipped circuit substrate,
 * radial worker-pool struts, multi-lane I/O buses, and flowing stream ribbons
 * extending past the viewport boundaries.
 */
export const NodeJsBlueprint = memo(function NodeJsBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const hexClipId = `node-hex-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={hexClipId}>
          <path d={hexPath(HEX_CX, HEX_CY, 206)} />
        </clipPath>
      }
    >
      {/* LAYER 1: Outer Event-Driven Telemetry Halos */}
      <g strokeLinecap="round">
        <circle
          cx={HEX_CX}
          cy={HEX_CY}
          r="334"
          stroke={BP_MUTED}
          strokeWidth="1"
          strokeDasharray="9 10 2 10"
          opacity="0.54"
        />
        <circle
          cx={HEX_CX}
          cy={HEX_CY}
          r="438"
          stroke={accent}
          strokeWidth="1.15"
          strokeDasharray="5 12"
          opacity="0.46"
        />
        {/* Sweeping outer stream ribbons */}
        <path
          d="M 280 620 C 480 680, 860 680, 1220 500"
          stroke={accent}
          strokeWidth="1.45"
          strokeDasharray="8 6"
          opacity="0.62"
        />
      </g>

      {/* LAYER 2: Concentric Hexagonal Reactor Shells */}
      <g strokeLinejoin="round">
        <path d={hexPath(HEX_CX, HEX_CY, 240)} fill={accent} fillOpacity="0.045" stroke={BP_INK} strokeWidth="2.9" opacity="0.88" />
        <path d={hexPath(HEX_CX, HEX_CY, 206)} fill={`url(#${dotsId})`} clipPath={`url(#${hexClipId})`} stroke={accent} strokeWidth="1.6" opacity="0.78" />
        <path d={hexPath(HEX_CX, HEX_CY, 146, 30)} fill={surfaceFill} fillOpacity="0.55" stroke={BP_INK} strokeWidth="1.5" strokeDasharray="6 4" />
        <path d={hexPath(HEX_CX, HEX_CY, 90)} fill={accent} fillOpacity="0.1" stroke={accent} strokeWidth="2.2" />

        {/* Radial structural struts linking inner and outer hex vertices */}
        <g clipPath={`url(#${hexClipId})`} strokeLinecap="round">
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (Math.PI / 3) * i - Math.PI / 2;
            return (
              <line
                key={i}
                x1={Number((HEX_CX + 90 * Math.cos(a)).toFixed(1))}
                y1={Number((HEX_CY + 90 * Math.sin(a)).toFixed(1))}
                x2={Number((HEX_CX + 240 * Math.cos(a)).toFixed(1))}
                y2={Number((HEX_CY + 240 * Math.sin(a)).toFixed(1))}
                stroke={i % 2 === 0 ? accent : BP_INK}
                strokeWidth={i % 2 === 0 ? '1.8' : '1.2'}
                opacity="0.75"
              />
            );
          })}
        </g>
      </g>

      {/* LAYER 3: Multi-Lane Processing Circuits, Worker Struts & Via Matrices */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <BlueprintViaMatrix originX={962} originY={418} cols={4} rows={3} fill={accent} opacity={0.48} />
        <BlueprintViaMatrix originX={362} originY={232} cols={3} rows={3} fill={BP_MUTED} opacity={0.44} />

        {/* Worker pool connections */}
        <path d="M 504 178 L 682 146 L 862 178 L 966 268 L 890 386" stroke={BP_INK} strokeWidth="1.4" opacity="0.65" />
        <path d="M 504 178 L 474 386 L 504 594 L 682 626 L 862 490" stroke={BP_MUTED} strokeWidth="1.2" strokeDasharray="4 5" opacity="0.68" />

        {STREAM_CIRCUITS.map((c, idx) => (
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

      {/* LAYER 4: Precision Hexagonal & Worker Nodes */}
      <g>
        {WORKER_CLUSTER.map((n, idx) => (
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
