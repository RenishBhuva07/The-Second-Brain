import { memo } from 'react';

/**
 * Static, full-panel Neural Atlas SVG artwork for the Knowledge navigation panel.
 * Represents an interconnected intellectual universe positioned predominantly
 * toward the right side with delicate branching pathways extending into the
 * background, preserving left-side label and category readability.
 * Uses xMaxYMin slice so expansion/collapse of categories never stretches or
 * distorts the geometry.
 */
export const NeuralAtlasArtwork = memo(function NeuralAtlasArtwork() {
  return (
    <svg
      viewBox="0 0 240 320"
      fill="none"
      preserveAspectRatio="xMaxYMin slice"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none h-full w-full select-none"
      style={{ opacity: 'var(--ncd-atlas-opacity)' }}
    >
      {/* Faint technical construction lines */}
      <path
        d="M124 8 V312"
        stroke="var(--ncd-atlas-tertiary)"
        strokeWidth="0.6"
        strokeDasharray="2 5"
        strokeOpacity="0.45"
      />
      <path
        d="M96 116 H236 M118 228 H236"
        stroke="var(--ncd-atlas-tertiary)"
        strokeWidth="0.55"
        strokeDasharray="2 4"
        strokeOpacity="0.35"
      />

      {/* Upper-right orbital atlas rings */}
      <circle
        cx="212"
        cy="48"
        r="46"
        stroke="var(--ncd-atlas-primary)"
        strokeWidth="0.85"
        strokeOpacity="0.55"
      />
      <circle
        cx="212"
        cy="48"
        r="30"
        stroke="var(--ncd-atlas-secondary)"
        strokeWidth="0.8"
        strokeDasharray="3 4"
        strokeOpacity="0.6"
      />
      <circle
        cx="212"
        cy="48"
        r="13"
        stroke="var(--ncd-atlas-primary)"
        strokeWidth="0.85"
        strokeOpacity="0.7"
      />

      {/* Mid-right secondary orbital node */}
      <circle
        cx="196"
        cy="176"
        r="28"
        stroke="var(--ncd-atlas-tertiary)"
        strokeWidth="0.75"
        strokeDasharray="4 4"
        strokeOpacity="0.5"
      />
      <circle
        cx="196"
        cy="176"
        r="14"
        stroke="var(--ncd-atlas-primary)"
        strokeWidth="0.85"
        strokeOpacity="0.6"
      />

      {/* Branching knowledge pathways & structured circuit geometry */}
      <path
        d="M132 34 H164 L182 48 H212"
        stroke="var(--ncd-atlas-primary)"
        strokeWidth="0.9"
        strokeOpacity="0.68"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M148 92 L174 68 H198 L224 94"
        stroke="var(--ncd-atlas-secondary)"
        strokeWidth="0.85"
        strokeOpacity="0.58"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M112 152 H146 L168 176 H196 L224 148"
        stroke="var(--ncd-atlas-primary)"
        strokeWidth="0.85"
        strokeOpacity="0.58"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M196 176 V218 L172 242 H136"
        stroke="var(--ncd-atlas-tertiary)"
        strokeWidth="0.8"
        strokeOpacity="0.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M172 242 L198 268 H228"
        stroke="var(--ncd-atlas-secondary)"
        strokeWidth="0.8"
        strokeOpacity="0.52"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Interconnected atlas nodes & small intersection points */}
      <circle cx="212" cy="48" r="2.4" fill="var(--ncd-atlas-secondary)" fillOpacity="0.88" />
      <circle cx="164" cy="34" r="2" fill="var(--ncd-atlas-primary)" fillOpacity="0.8" />
      <circle cx="182" cy="48" r="1.8" fill="var(--ncd-atlas-primary)" fillOpacity="0.75" />
      <circle cx="174" cy="68" r="2" fill="var(--ncd-atlas-secondary)" fillOpacity="0.78" />
      <circle cx="146" cy="152" r="1.9" fill="var(--ncd-atlas-primary)" fillOpacity="0.72" />
      <circle cx="196" cy="176" r="2.4" fill="var(--ncd-atlas-primary)" fillOpacity="0.85" />
      <circle cx="172" cy="242" r="2.1" fill="var(--ncd-atlas-secondary)" fillOpacity="0.78" />
      <circle cx="198" cy="268" r="1.9" fill="var(--ncd-atlas-primary)" fillOpacity="0.72" />
    </svg>
  );
});
