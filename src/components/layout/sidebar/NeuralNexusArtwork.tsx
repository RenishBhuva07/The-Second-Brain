import { memo } from 'react';

/**
 * Static, full-panel Neural Nexus SVG artwork for the Library navigation panel.
 * Distributes delicate orbital geometry, synaptic pathways, and sparse neural
 * nodes across upper and lower regions while keeping the central label area clean.
 */
export const NeuralNexusArtwork = memo(function NeuralNexusArtwork() {
  return (
    <svg
      viewBox="0 0 240 240"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none h-full w-full select-none"
      style={{ opacity: 'var(--ncd-nexus-opacity)' }}
    >
      {/* Upper-right orbital rings entering from edge */}
      <circle
        cx="216"
        cy="34"
        r="58"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.9"
        strokeOpacity="0.65"
      />
      <circle
        cx="216"
        cy="34"
        r="40"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.85"
        strokeDasharray="3 5"
        strokeOpacity="0.7"
      />

      {/* Lower-right orbital nexus */}
      <circle
        cx="198"
        cy="204"
        r="56"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.85"
        strokeDasharray="4 5"
        strokeOpacity="0.55"
      />
      <circle
        cx="198"
        cy="204"
        r="34"
        stroke="var(--ncd-nexus-secondary)"
        strokeWidth="0.95"
        strokeOpacity="0.75"
      />
      <circle
        cx="198"
        cy="204"
        r="16"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.9"
        strokeOpacity="0.8"
      />

      {/* Sweeping lower orbital arcs */}
      <path
        d="M-10 218 Q106 164 246 214"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.9"
        strokeOpacity="0.55"
      />
      <path
        d="M-8 232 Q108 178 244 228"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.8"
        strokeOpacity="0.4"
      />

      {/* Upper-left synaptic circuit branch */}
      <path
        d="M4 62 H42 L64 84 H104"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.95"
        strokeOpacity="0.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6 108 H30 L48 126 H92 L112 106 H146"
        stroke="var(--ncd-nexus-primary)"
        strokeWidth="0.85"
        strokeOpacity="0.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Lower-right synaptic branch */}
      <path
        d="M138 236 V202 L162 178 H212"
        stroke="var(--ncd-nexus-secondary)"
        strokeWidth="0.9"
        strokeOpacity="0.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Sparse neural junction points & 4-point star nodes */}
      <circle cx="42" cy="62" r="2.2" fill="var(--ncd-nexus-primary)" />
      <circle cx="104" cy="84" r="2" fill="var(--ncd-nexus-primary)" />
      <circle cx="112" cy="106" r="2" fill="var(--ncd-nexus-primary)" />
      <circle cx="198" cy="204" r="2.4" fill="var(--ncd-nexus-primary)" />
      <circle cx="162" cy="178" r="2.2" fill="var(--ncd-nexus-secondary)" />
      <circle cx="60" cy="196" r="1.8" fill="var(--ncd-nexus-primary)" />
      <path
        d="M72 34 L73.6 38.4 L78 40 L73.6 41.6 L72 46 L70.4 41.6 L66 40 L70.4 38.4 Z"
        fill="var(--ncd-nexus-primary)"
        fillOpacity="0.85"
      />
      <path
        d="M192 162 L193.4 165.6 L197 167 L193.4 168.4 L192 172 L190.6 168.4 L187 167 L190.6 165.6 Z"
        fill="var(--ncd-nexus-secondary)"
        fillOpacity="0.9"
      />
    </svg>
  );
});
