/**
 * Neural Dialogue — The Art of Articulation
 * Exclusive decorative SVG watermark for the Neural Interview block.
 * Combines two interconnected conversation bubbles, neural network nodes/connections,
 * orbital geometry, circuit traces, and a central articulation node with a
 * directional fade so primary content remains crisp and readable.
 */
export function NeuralDialogueWatermark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 200"
      fill="none"
      aria-hidden="true"
      data-testid="neural-dialogue-watermark"
      style={{
        maskImage:
          'linear-gradient(245deg, rgba(0,0,0,1) 20%, rgba(0,0,0,0.65) 60%, rgba(0,0,0,0) 96%)',
        WebkitMaskImage:
          'linear-gradient(245deg, rgba(0,0,0,1) 20%, rgba(0,0,0,0.65) 60%, rgba(0,0,0,0) 96%)',
      }}
      className={`pointer-events-none select-none text-accent opacity-[0.11] dark:opacity-[0.14] ${className}`}
    >
      {/* Delicate orbital geometry */}
      <circle
        cx="216"
        cy="86"
        r="78"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeDasharray="5 6"
        opacity="0.7"
      />
      <ellipse
        cx="216"
        cy="86"
        rx="98"
        ry="46"
        transform="rotate(-18 216 86)"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.5"
      />

      {/* Circuit-inspired traces */}
      <path
        d="M52 44 H104 L124 64 H158"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.65"
      />
      <path
        d="M286 154 H244 L224 134"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.65"
      />
      <path
        d="M216 8 V36 M302 86 H274"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Primary Speech Bubble */}
      <path
        d="M126 50 C126 38.95 134.95 30 146 30 H206 C217.05 30 226 38.95 226 50 V82 C226 93.05 217.05 102 206 102 H166 L144 120 V102 C133.9 100.2 126 91.9 126 82 Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />

      {/* Interconnected Secondary Speech Bubble */}
      <path
        d="M190 82 H252 C261.94 82 270 90.06 270 100 V126 C270 135.94 261.94 144 252 144 H238 V159 L218 144 H190 C180.06 144 172 135.94 172 126 V100 C172 90.06 180.06 82 190 82 Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
        opacity="0.9"
      />

      {/* Neural network connections */}
      <path
        d="M158 64 L190 82 L214 66 L242 104 M190 82 L212 114 L248 118 M158 64 L178 106 L212 114"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.8"
      />

      {/* Peripheral neural nodes */}
      <circle cx="52" cy="44" r="3" fill="currentColor" opacity="0.65" />
      <circle cx="158" cy="64" r="3.6" fill="currentColor" />
      <circle cx="214" cy="66" r="3.6" fill="currentColor" />
      <circle cx="242" cy="104" r="3.4" fill="currentColor" opacity="0.9" />
      <circle cx="248" cy="118" r="2.8" fill="currentColor" opacity="0.75" />
      <circle cx="212" cy="114" r="3.5" fill="currentColor" opacity="0.95" />
      <circle cx="178" cy="106" r="3" fill="currentColor" opacity="0.75" />
      <circle cx="286" cy="154" r="3" fill="currentColor" opacity="0.65" />

      {/* Central articulation node */}
      <circle cx="190" cy="82" r="8" stroke="currentColor" strokeWidth="1.4" opacity="0.85" />
      <circle cx="190" cy="82" r="4" fill="currentColor" />
    </svg>
  );
}
