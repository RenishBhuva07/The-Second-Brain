import { useId } from 'react';

interface NeuralAscensionArtworkProps {
  className?: string;
}

const ORBIT_STROKE = 'var(--np-orbit, rgb(var(--color-accent) / 0.16))';
const PATHWAY_STROKE = 'var(--np-pathway, rgb(var(--color-accent) / 0.25))';
const NODE_STROKE = 'var(--np-node, rgb(var(--color-accent) / 0.36))';
const APEX_COLOR = 'var(--np-apex, rgb(var(--color-accent) / 0.55))';

const CREST_CX = 148;
const CREST_CY = 132;

const MILESTONE_NODES: ReadonlyArray<{ cx: number; cy: number; r: number }> = [
  { cx: 58, cy: 222, r: 4 },
  { cx: 82, cy: 198, r: 4.5 },
  { cx: 106, cy: 174, r: 5 },
];

/**
 * Decorative Neural Ascension — The Mastery Crest SVG emblem for the dashboard
 * footer. Combines concentric mastery rings, a central bullseye destination,
 * and an ascending neural-circuit arrow with progressive milestone nodes.
 */
export function NeuralAscensionArtwork({
  className = '',
}: NeuralAscensionArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const haloGradId = `np-crest-halo-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 280 280"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`pointer-events-none select-none ${className}`.trim()}
    >
      <defs>
        {/* Feathered canvas-coloured halo softens competing z-0 watermark lines */}
        <radialGradient id={haloGradId} cx="52%" cy="48%" r="50%">
          <stop offset="0%" stopColor="rgb(var(--color-canvas))" stopOpacity="0.9" />
          <stop offset="52%" stopColor="rgb(var(--color-canvas))" stopOpacity="0.65" />
          <stop offset="82%" stopColor="rgb(var(--color-canvas))" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx={CREST_CX} cy={CREST_CY} r="134" fill={`url(#${haloGradId})`} />

      {/* Outer precision orbital ring & cardinal measurement ticks */}
      <circle
        cx={CREST_CX}
        cy={CREST_CY}
        r="112"
        stroke={ORBIT_STROKE}
        strokeWidth="1"
        strokeDasharray="3 7"
      />
      <g stroke={ORBIT_STROKE} strokeWidth="1" strokeLinecap="round">
        <line x1={CREST_CX} y1="12" x2={CREST_CX} y2="20" />
        <line x1={CREST_CX} y1="244" x2={CREST_CX} y2="252" />
        <line x1="28" y1={CREST_CY} x2="36" y2={CREST_CY} />
        <line x1="260" y1={CREST_CY} x2="268" y2={CREST_CY} />
      </g>

      {/* Concentric mastery rings surrounding the central bullseye */}
      <circle
        cx={CREST_CX}
        cy={CREST_CY}
        r="74"
        stroke={ORBIT_STROKE}
        strokeWidth="1.15"
      />
      <circle
        cx={CREST_CX}
        cy={CREST_CY}
        r="48"
        stroke={PATHWAY_STROKE}
        strokeWidth="1.3"
        strokeDasharray="10 5"
      />
      <circle
        cx={CREST_CX}
        cy={CREST_CY}
        r="24"
        stroke={APEX_COLOR}
        strokeWidth="1.45"
      />

      {/* Subtle orbital junction accent */}
      <circle cx="200" cy="80" r="2.5" fill={NODE_STROKE} />

      {/* Central bullseye destination symbolizing mastery */}
      <circle
        cx={CREST_CX}
        cy={CREST_CY}
        r="9"
        stroke={APEX_COLOR}
        strokeWidth="1.75"
        fill="rgb(var(--color-canvas))"
      />
      <circle cx={CREST_CX} cy={CREST_CY} r="3.8" fill={APEX_COLOR} />

      {/* Ascending neural trajectory & arrow toward the central bullseye */}
      <path
        d="M 58 222 L 82 198 L 94 198 L 106 186 L 106 174 L 139 141"
        stroke={APEX_COLOR}
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 127 141 L 139 141 L 139 153"
        stroke={APEX_COLOR}
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Progressive learning milestone nodes along the ascending path */}
      {MILESTONE_NODES.map((node) => (
        <circle
          key={`${node.cx}-${node.cy}`}
          cx={node.cx}
          cy={node.cy}
          r={node.r}
          stroke={NODE_STROKE}
          strokeWidth="1.6"
          fill="rgb(var(--color-canvas))"
        />
      ))}
    </svg>
  );
}
