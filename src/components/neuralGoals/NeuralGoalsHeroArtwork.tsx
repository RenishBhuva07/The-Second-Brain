import { memo, useId } from 'react';
import { BP_INK, BP_MUTED } from '@/components/categories/artwork/types';

/**
 * Technical Neural Blueprint illustration for the Neural Goals hero,
 * representing future knowledge horizons, ambition, and discovery.
 */
export const NeuralGoalsHeroArtwork = memo(function NeuralGoalsHeroArtwork({
  className = '',
}: {
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const gridId = `ng-grid-${uid}`;
  const glowId = `ng-glow-${uid}`;

  return (
    <svg
      viewBox="0 0 640 360"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <pattern id={gridId} width="28" height="28" patternUnits="userSpaceOnUse">
          <path
            d="M 28 0 L 0 0 0 28"
            stroke="currentColor"
            strokeWidth="0.6"
            opacity="0.08"
          />
        </pattern>
        <radialGradient id={glowId} cx="62%" cy="48%" r="48%">
          <stop offset="0%" stopColor="rgb(var(--color-accent))" stopOpacity="0.18" />
          <stop offset="100%" stopColor="rgb(var(--color-accent))" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="640" height="360" fill={`url(#${gridId})`} />
      <rect width="640" height="360" fill={`url(#${glowId})`} />

      {/* Outer orbital horizon rings */}
      <g strokeLinecap="round">
        <circle
          cx="410"
          cy="182"
          r="142"
          stroke={BP_MUTED}
          strokeWidth="1"
          strokeDasharray="6 10"
          opacity="0.45"
        />
        <circle
          cx="410"
          cy="182"
          r="102"
          stroke="rgb(var(--color-accent))"
          strokeWidth="1.2"
          strokeDasharray="4 8"
          opacity="0.55"
        />
        <circle
          cx="410"
          cy="182"
          r="58"
          stroke={BP_INK}
          strokeWidth="1.5"
          opacity="0.4"
        />
      </g>

      {/* Ascending discovery trajectory */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M 140 276 C 220 250, 290 212, 410 182 L 538 88"
          stroke="rgb(var(--color-accent))"
          strokeWidth="2"
          opacity="0.82"
        />
        <path
          d="M 210 120 L 315 154 L 410 182 L 490 244"
          stroke={BP_INK}
          strokeWidth="1.3"
          strokeDasharray="4 5"
          opacity="0.55"
        />
        <path
          d="M 410 60 L 410 304 M 288 182 L 532 182"
          stroke={BP_MUTED}
          strokeWidth="0.9"
          opacity="0.35"
        />
      </g>

      {/* Constellation nodes */}
      {[
        { cx: 140, cy: 276, r: 5, accent: false },
        { cx: 210, cy: 120, r: 6, accent: false },
        { cx: 315, cy: 154, r: 7, accent: true },
        { cx: 410, cy: 182, r: 11, accent: true },
        { cx: 490, cy: 244, r: 6, accent: false },
        { cx: 538, cy: 88, r: 8, accent: true },
      ].map((node, i) => (
        <g key={i}>
          <circle
            cx={node.cx}
            cy={node.cy}
            r={node.r + 4}
            fill={node.accent ? 'rgb(var(--color-accent))' : BP_INK}
            opacity={node.accent ? 0.14 : 0.08}
          />
          <circle
            cx={node.cx}
            cy={node.cy}
            r={node.r}
            fill="rgb(var(--color-surface))"
            stroke={node.accent ? 'rgb(var(--color-accent))' : BP_INK}
            strokeWidth={node.r > 9 ? 2.4 : 1.7}
          />
          <circle
            cx={node.cx}
            cy={node.cy}
            r={Math.max(2, node.r * 0.35)}
            fill={node.accent ? 'rgb(var(--color-accent))' : BP_INK}
          />
        </g>
      ))}
    </svg>
  );
});
