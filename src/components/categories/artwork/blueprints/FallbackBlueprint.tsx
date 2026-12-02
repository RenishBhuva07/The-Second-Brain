import { memo } from 'react';
import {
  BlueprintCanvas,
  BlueprintNode,
  BlueprintViaMatrix,
} from '../BlueprintPrimitives';
import { BP_INK, BP_MUTED, type DomainBlueprintProps } from '../types';

const FALLBACK_NODES: ReadonlyArray<{ x: number; y: number; r: number; accent?: boolean }> = [
  { x: 684, y: 392, r: 22, accent: true },
  { x: 544, y: 248, r: 12 },
  { x: 684, y: 184, r: 14, accent: true },
  { x: 836, y: 256, r: 12, accent: true },
  { x: 512, y: 404, r: 12 },
  { x: 874, y: 416, r: 13, accent: true },
  { x: 568, y: 558, r: 12 },
  { x: 764, y: 586, r: 13, accent: true },
];

/**
 * Safe Neural Blueprint sculpture fallback for unknown or future category slugs.
 */
export const FallbackBlueprint = memo(function FallbackBlueprint({
  uid,
  accent,
  surfaceFill,
  variant,
}: DomainBlueprintProps) {
  const coreClipId = `fb-core-${uid}`;
  const dotsId = `nb-dots-${uid}`;

  return (
    <BlueprintCanvas
      uid={uid}
      accent={accent}
      variant={variant}
      className="h-full w-full"
      defs={
        <clipPath id={coreClipId}>
          <circle cx="684" cy="392" r="168" />
        </clipPath>
      }
    >
      <g strokeLinecap="round">
        <circle cx="684" cy="392" r="326" stroke={BP_MUTED} strokeWidth="1" strokeDasharray="9 10 2 10" opacity="0.54" />
        <circle cx="684" cy="392" r="438" stroke={accent} strokeWidth="1.15" strokeDasharray="5 12" opacity="0.46" />
      </g>

      <circle cx="684" cy="392" r="172" fill={accent} fillOpacity="0.045" />
      <circle cx="684" cy="392" r="168" fill={`url(#${dotsId})`} clipPath={`url(#${coreClipId})`} stroke={BP_INK} strokeWidth="2.4" opacity="0.82" />

      <g strokeLinecap="round">
        <BlueprintViaMatrix originX={928} originY={314} cols={4} rows={3} fill={accent} opacity={0.46} />
        <line x1="684" y1="184" x2="684" y2="-30" stroke={accent} strokeWidth="1.7" />
        <line x1="874" y1="416" x2="1220" y2="416" stroke={accent} strokeWidth="2.1" />
        <line x1="764" y1="586" x2="764" y2="830" stroke={BP_INK} strokeWidth="1.7" />
        <path d="M 544 248 L 684 184 L 836 256 L 874 416 L 764 586 L 568 558 L 512 404 Z" stroke={BP_INK} strokeWidth="1.6" opacity="0.72" />
        <path d="M 684 184 L 684 392 L 874 416" stroke={accent} strokeWidth="2.3" />
        <path d="M 544 248 L 684 392 L 764 586" stroke={accent} strokeWidth="2.0" />
        <path d="M 512 404 L 684 392 L 836 256" stroke={BP_INK} strokeWidth="1.5" opacity="0.68" />
      </g>

      {FALLBACK_NODES.map((n, idx) => (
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
    </BlueprintCanvas>
  );
});
