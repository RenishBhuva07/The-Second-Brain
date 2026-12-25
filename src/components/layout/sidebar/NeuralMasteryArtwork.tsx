import { memo } from 'react';

/**
 * Static, full-panel Neural Ascension SVG artwork for the Mastery navigation panel.
 * Composition sits predominantly toward the right side to preserve left-side
 * navigation readability: ascending neural pathways, milestone nodes, a
 * precision directional arrow approaching concentric target rings, delicate
 * technical construction lines, and interconnected dialogue geometry.
 */
export const NeuralMasteryArtwork = memo(function NeuralMasteryArtwork() {
  return (
    <svg
      viewBox="0 0 240 132"
      fill="none"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none h-full w-full select-none"
      style={{ opacity: 'var(--ncd-mastery-opacity)' }}
    >
      {/* Delicate technical construction lines & calibration sightlines */}
      <path
        d="M104 126 L204 36"
        stroke="var(--ncd-mastery-tertiary)"
        strokeWidth="0.65"
        strokeDasharray="2 4"
        strokeOpacity="0.45"
      />
      <path
        d="M204 2 V12 M204 60 V70 M168 36 H178 M230 36 H239"
        stroke="var(--ncd-mastery-tertiary)"
        strokeWidth="0.7"
        strokeOpacity="0.5"
        strokeLinecap="round"
      />
      <path
        d="M126 126 H234"
        stroke="var(--ncd-mastery-tertiary)"
        strokeWidth="0.6"
        strokeOpacity="0.3"
      />

      {/* Concentric target rings (upper-right focal point) */}
      <circle
        cx="204"
        cy="36"
        r="34"
        stroke="var(--ncd-mastery-primary)"
        strokeWidth="0.8"
        strokeDasharray="3 4"
        strokeOpacity="0.55"
      />
      <circle
        cx="204"
        cy="36"
        r="22"
        stroke="var(--ncd-mastery-primary)"
        strokeWidth="0.95"
        strokeOpacity="0.72"
      />
      <circle
        cx="204"
        cy="36"
        r="11"
        stroke="var(--ncd-mastery-secondary)"
        strokeWidth="1"
        strokeOpacity="0.82"
      />
      <circle
        cx="204"
        cy="36"
        r="2.6"
        fill="var(--ncd-mastery-secondary)"
        fillOpacity="0.9"
      />

      {/* Ascending neural pathways */}
      <path
        d="M114 120 L138 98 H158 L178 72 L195 45"
        stroke="var(--ncd-mastery-primary)"
        strokeWidth="1.05"
        strokeOpacity="0.78"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M132 126 L154 108 H174 L192 84"
        stroke="var(--ncd-mastery-tertiary)"
        strokeWidth="0.85"
        strokeOpacity="0.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Directional arrow approaching target */}
      <path
        d="M188 47 L197 43 L194 52 Z"
        fill="var(--ncd-mastery-secondary)"
        fillOpacity="0.92"
      />

      {/* Connected milestone nodes along the ascending trajectory */}
      <circle
        cx="138"
        cy="98"
        r="2.1"
        fill="var(--ncd-mastery-primary)"
        fillOpacity="0.85"
      />
      <circle
        cx="158"
        cy="98"
        r="2.4"
        fill="var(--ncd-mastery-primary)"
        fillOpacity="0.9"
      />
      <circle
        cx="178"
        cy="72"
        r="4.5"
        stroke="var(--ncd-mastery-secondary)"
        strokeWidth="0.8"
        strokeOpacity="0.65"
      />
      <circle
        cx="178"
        cy="72"
        r="2.1"
        fill="var(--ncd-mastery-secondary)"
        fillOpacity="0.92"
      />

      {/* Subtle interconnected conversation geometry (interview preparation) */}
      <rect
        x="184"
        y="86"
        width="26"
        height="16"
        rx="4"
        stroke="var(--ncd-mastery-primary)"
        strokeWidth="0.85"
        strokeOpacity="0.65"
      />
      <path
        d="M192 102 L189 107 L197 102"
        stroke="var(--ncd-mastery-primary)"
        strokeWidth="0.85"
        strokeOpacity="0.65"
        strokeLinejoin="round"
      />
      <rect
        x="204"
        y="98"
        width="24"
        height="15"
        rx="4"
        stroke="var(--ncd-mastery-secondary)"
        strokeWidth="0.85"
        strokeOpacity="0.62"
      />
      <circle cx="192" cy="94" r="1.1" fill="var(--ncd-mastery-primary)" fillOpacity="0.75" />
      <circle cx="197" cy="94" r="1.1" fill="var(--ncd-mastery-primary)" fillOpacity="0.75" />
      <circle cx="202" cy="94" r="1.1" fill="var(--ncd-mastery-primary)" fillOpacity="0.75" />
      <path
        d="M210 105.5 H222"
        stroke="var(--ncd-mastery-secondary)"
        strokeWidth="0.8"
        strokeOpacity="0.55"
        strokeLinecap="round"
      />
    </svg>
  );
});
