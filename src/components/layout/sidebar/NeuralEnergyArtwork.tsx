import { memo } from 'react';

/**
 * Miniature static Neural Energy artwork rendered inside active navigation items.
 * Positioned toward the right edge so the icon and label remain completely unobstructed.
 */
export const NeuralEnergyArtwork = memo(function NeuralEnergyArtwork() {
  return (
    <svg
      viewBox="0 0 180 44"
      fill="none"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-0 h-full w-full select-none text-white"
    >
      {/* Concentric orbital arcs on the right side */}
      <circle
        cx="162"
        cy="22"
        r="24"
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeWidth="0.9"
      />
      <circle
        cx="162"
        cy="22"
        r="15"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="0.9"
      />

      {/* Delicate synaptic circuit pathway */}
      <path
        d="M112 43 L134 15 H162 L179 26"
        stroke="currentColor"
        strokeOpacity="0.24"
        strokeWidth="1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M142 1 L156 15"
        stroke="currentColor"
        strokeOpacity="0.14"
        strokeWidth="0.85"
        strokeLinecap="round"
      />

      {/* Illuminated synaptic junction points */}
      <circle cx="134" cy="15" r="2.2" fill="currentColor" fillOpacity="0.55" />
      <circle cx="162" cy="22" r="1.6" fill="currentColor" fillOpacity="0.35" />
    </svg>
  );
});
