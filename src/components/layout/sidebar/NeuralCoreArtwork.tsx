import { memo } from 'react';

/**
 * Neural Core — The Control Center.
 *
 * Precision-engineered microprocessor and control-system engraving anchored
 * toward the right-hand side of the Settings & Collapse Sidebar container.
 * Uses restrained steel-blue, silver, and theme-aware accent tones while
 * keeping left-aligned action labels and keyboard shortcuts completely legible.
 */
export const NeuralCoreArtwork = memo(function NeuralCoreArtwork() {
  return (
    <svg
      viewBox="0 0 244 88"
      fill="none"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none h-full w-full select-none"
      style={{ opacity: 'var(--ncd-core-opacity)' }}
    >
      {/* Subtle engineering blueprint alignment sightlines */}
      <path
        d="M 104 44 H 242 M 196 4 V 84"
        stroke="var(--ncd-core-tertiary)"
        strokeWidth="0.55"
        strokeDasharray="2 4"
        strokeOpacity="0.45"
      />
      <path
        d="M 158 6 L 234 82 M 234 6 L 158 82"
        stroke="var(--ncd-core-tertiary)"
        strokeWidth="0.5"
        strokeDasharray="1.5 4.5"
        strokeOpacity="0.3"
      />

      {/* Precision concentric calibration rings around central core */}
      <circle
        cx="196"
        cy="44"
        r="34"
        stroke="var(--ncd-core-tertiary)"
        strokeWidth="0.7"
        strokeDasharray="3 5"
        strokeOpacity="0.5"
      />
      <circle
        cx="196"
        cy="44"
        r="24"
        stroke="var(--ncd-core-primary)"
        strokeWidth="0.8"
        strokeOpacity="0.45"
      />

      {/* Structured computational bus traces extending leftward */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M 178 34 H 154 L 142 22 H 106"
          stroke="var(--ncd-core-primary)"
          strokeWidth="0.85"
          strokeOpacity="0.62"
        />
        <path
          d="M 174 44 H 124 L 112 36 H 82"
          stroke="var(--ncd-core-secondary)"
          strokeWidth="0.9"
          strokeOpacity="0.68"
        />
        <path
          d="M 178 54 H 150 L 136 68 H 96"
          stroke="var(--ncd-core-primary)"
          strokeWidth="0.85"
          strokeOpacity="0.58"
        />
        {/* Right-edge outgoing traces */}
        <path
          d="M 214 34 H 232 L 240 26"
          stroke="var(--ncd-core-tertiary)"
          strokeWidth="0.75"
          strokeOpacity="0.55"
        />
        <path
          d="M 214 54 H 232 L 240 62"
          stroke="var(--ncd-core-tertiary)"
          strokeWidth="0.75"
          strokeOpacity="0.55"
        />
      </g>

      {/* Microprocessor outer chamfered package */}
      <path
        d="M 183 27 H 209 L 213 31 V 57 L 209 61 H 183 L 179 57 V 31 Z"
        stroke="var(--ncd-core-primary)"
        strokeWidth="1.05"
        strokeOpacity="0.82"
        fill="var(--ncd-core-primary)"
        fillOpacity="0.06"
      />

      {/* IC pins (top, bottom, left, right) */}
      <path
        d="M 188 22 V 27 M 196 22 V 27 M 204 22 V 27 M 188 61 V 66 M 196 61 V 66 M 204 61 V 66 M 174 36 H 179 M 174 44 H 179 M 174 52 H 179 M 213 36 H 218 M 213 44 H 218 M 213 52 H 218"
        stroke="var(--ncd-core-primary)"
        strokeWidth="0.9"
        strokeOpacity="0.72"
        strokeLinecap="round"
      />

      {/* Inner silicon die & precision cross-grid */}
      <rect
        x="186"
        y="34"
        width="20"
        height="20"
        rx="2.5"
        stroke="var(--ncd-core-secondary)"
        strokeWidth="0.95"
        strokeOpacity="0.82"
      />
      <rect
        x="191.5"
        y="39.5"
        width="9"
        height="9"
        rx="1.5"
        stroke="var(--ncd-core-primary)"
        strokeWidth="0.8"
        strokeOpacity="0.75"
      />
      <circle cx="196" cy="44" r="2.1" fill="var(--ncd-core-secondary)" fillOpacity="0.9" />

      {/* Micro-via junction nodes */}
      <circle cx="142" cy="22" r="1.5" fill="var(--ncd-core-primary)" fillOpacity="0.75" />
      <circle cx="124" cy="44" r="1.7" fill="var(--ncd-core-secondary)" fillOpacity="0.82" />
      <circle cx="136" cy="68" r="1.5" fill="var(--ncd-core-primary)" fillOpacity="0.7" />
      <circle cx="106" cy="22" r="1.3" fill="var(--ncd-core-tertiary)" fillOpacity="0.7" />
    </svg>
  );
});
