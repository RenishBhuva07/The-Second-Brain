import { useContext, useId } from 'react';
import { createPortal } from 'react-dom';
import { SettingsContext } from '@/context/SettingsContext';

export type NeuralPulseVariant = 'fullscreen' | 'overlay' | 'compact';

export interface NeuralPulseLoaderProps {
  /**
   * 'fullscreen': Centered full-viewport loader over safe bg-canvas for pre-auth cold startup.
   * 'overlay': Fully transparent, pointer-events-none floating overlay portaled to document.body
   *            and centered in the main content region.
   * 'compact': Centered inline/content-region loader without backdrop.
   */
  variant?: NeuralPulseVariant;
  /**
   * Screen-reader-only status announcement. Never rendered visually.
   */
  label?: string;
  className?: string;
}

/**
 * Unified, text-free animated neon brain loader ("Neural Pulse").
 * Uses semantic CSS theme tokens so it adapts automatically across
 * Classic Light/Dark (violet) and Arctic Rebel Light/Dark (crimson).
 */
export function NeuralPulseLoader({
  variant = 'overlay',
  label = 'Loading',
  className = '',
}: NeuralPulseLoaderProps) {
  const uid = useId().replace(/:/g, '');
  const settingsCtx = useContext(SettingsContext);
  const sidebarCollapsed = settingsCtx?.settings.sidebarCollapsed ?? false;

  const auraGradId = `np-aura-${uid}`;
  const axisGradId = `np-axis-${uid}`;
  const glowFilterId = `np-glow-${uid}`;

  const containerClasses =
    variant === 'fullscreen'
      ? 'flex min-h-screen w-full items-center justify-center bg-canvas px-4'
      : variant === 'overlay'
        ? `pointer-events-none fixed inset-x-0 top-14 bottom-0 z-[25] flex items-center justify-center bg-transparent transition-[padding] duration-300 ease-out motion-reduce:transition-none lg:top-0 ${
            sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[264px]'
          }`
        : 'flex min-h-[40vh] w-full items-center justify-center bg-transparent';

  const sizeClasses =
    variant === 'fullscreen'
      ? 'h-24 w-24 sm:h-[124px] sm:w-[124px]'
      : variant === 'overlay'
        ? 'h-20 w-20 sm:h-24 sm:w-24'
        : 'h-16 w-16';

  const content = (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`${containerClasses} ${className}`.trim()}
    >
      <span className="sr-only">{label}</span>

      <div className={`relative flex items-center justify-center ${sizeClasses}`}>
        {/* Restrained ambient neon aura */}
        <div
          aria-hidden="true"
          className="neural-pulse-aura pointer-events-none absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgb(var(--color-accent) / 0.24) 0%, rgb(var(--color-accent-2) / 0.09) 46%, transparent 72%)',
          }}
        />

        <svg
          viewBox="0 0 120 120"
          fill="none"
          aria-hidden="true"
          focusable="false"
          className="relative z-10 h-full w-full overflow-visible"
        >
          <defs>
            <radialGradient id={auraGradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgb(var(--color-accent))" stopOpacity="0.24" />
              <stop offset="65%" stopColor="rgb(var(--color-accent-2))" stopOpacity="0.08" />
              <stop offset="100%" stopColor="rgb(var(--color-accent))" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={axisGradId} x1="60" y1="20" x2="60" y2="100" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="rgb(var(--color-accent))" stopOpacity="0.32" />
              <stop offset="50%" stopColor="rgb(var(--color-accent))" stopOpacity="1" />
              <stop offset="100%" stopColor="rgb(var(--color-accent))" stopOpacity="0.32" />
            </linearGradient>
            <filter id={glowFilterId} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle core aura */}
          <circle cx="60" cy="60" r="48" fill={`url(#${auraGradId})`} />

          {/* Central Corpus Callosum Axis */}
          <line
            x1="60"
            y1="22"
            x2="60"
            y2="98"
            stroke={`url(#${axisGradId})`}
            strokeWidth="1.7"
            strokeLinecap="round"
            className="neural-pulse-breathe"
          />
          <circle cx="60" cy="24" r="1.9" fill="rgb(var(--color-accent))" className="neural-pulse-node-1" />
          <circle cx="60" cy="60" r="2.3" fill="rgb(var(--color-accent))" className="neural-pulse-node-2" />
          <circle cx="60" cy="96" r="1.9" fill="rgb(var(--color-accent))" className="neural-pulse-node-3" />

          {/* ============================================================== */}
          {/* LEFT: Organic Hemisphere (Anatomical silhouette + sulci folds) */}
          {/* ============================================================== */}
          <g className="neural-pulse-organic">
            {/* Outer organic lobe */}
            <path
              d="M56 24 C47 22, 36 25, 29 33 C23 40, 20 50, 22 60 C19 67, 21 76, 27 83 C32 90, 41 96, 51 96 C54 96, 56 94, 56 91 Z"
              stroke="rgb(var(--color-ink))"
              strokeOpacity="0.82"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Upper frontal fold */}
            <path
              d="M52 33 C43 32, 35 37, 32 45 C37 47, 43 46, 48 42"
              stroke="rgb(var(--color-muted))"
              strokeOpacity="0.85"
              strokeWidth="1.65"
              strokeLinecap="round"
            />
            {/* Mid parietal fold */}
            <path
              d="M27 56 C33 53, 41 55, 47 60 C50 62, 53 62, 55 60"
              stroke="rgb(var(--color-muted))"
              strokeOpacity="0.85"
              strokeWidth="1.65"
              strokeLinecap="round"
            />
            {/* Temporal / lower fold */}
            <path
              d="M28 73 C34 70, 42 72, 46 78 C48 82, 44 87, 37 86"
              stroke="rgb(var(--color-muted))"
              strokeOpacity="0.8"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Inner vertical sulcus */}
            <path
              d="M42 46 C40 53, 42 62, 47 68"
              stroke="rgb(var(--color-muted))"
              strokeOpacity="0.7"
              strokeWidth="1.45"
              strokeLinecap="round"
            />
          </g>

          {/* ============================================================== */}
          {/* RIGHT: Digital Hemisphere (Neon circuit pathways + junctions)  */}
          {/* ============================================================== */}
          <g filter={`url(#${glowFilterId})`}>
            {/* Base digital silhouette */}
            <path
              d="M64 24 C73 22, 84 25, 91 33 C97 40, 100 50, 98 60 C101 67, 99 76, 93 83 C88 90, 79 96, 69 96 C66 96, 64 94, 64 91 Z"
              stroke="rgb(var(--color-accent))"
              strokeOpacity="0.68"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Animated traveling neon outline */}
            <path
              d="M64 24 C73 22, 84 25, 91 33 C97 40, 100 50, 98 60 C101 67, 99 76, 93 83 C88 90, 79 96, 69 96 C66 96, 64 94, 64 91 Z"
              stroke="rgb(var(--color-accent))"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="neural-pulse-trace"
            />

            {/* Precision internal circuit pathways */}
            <path
              d="M64 38 H75 L82 32"
              stroke="rgb(var(--color-accent-2))"
              strokeOpacity="0.88"
              strokeWidth="1.55"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="neural-pulse-circuit-1"
            />
            <path
              d="M64 56 H78 L86 48 H94"
              stroke="rgb(var(--color-accent))"
              strokeOpacity="0.95"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="neural-pulse-circuit-2"
            />
            <path
              d="M64 72 H74 L81 79 H90"
              stroke="rgb(var(--color-accent-2))"
              strokeOpacity="0.88"
              strokeWidth="1.55"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="neural-pulse-circuit-3"
            />
            <path
              d="M78 56 V68 L72 74"
              stroke="rgb(var(--color-accent))"
              strokeOpacity="0.78"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Neural junction nodes with staggered activation */}
            <circle cx="82" cy="32" r="2.35" fill="rgb(var(--color-accent))" className="neural-pulse-node-1" />
            <circle cx="78" cy="56" r="2.45" fill="rgb(var(--color-accent-2))" className="neural-pulse-node-2" />
            <circle cx="94" cy="48" r="2.15" fill="rgb(var(--color-accent))" className="neural-pulse-node-3" />
            <circle cx="90" cy="79" r="2.25" fill="rgb(var(--color-accent))" className="neural-pulse-node-2" />
            <circle cx="72" cy="74" r="1.95" fill="rgb(var(--color-accent-2))" className="neural-pulse-node-1" />
          </g>
        </svg>
      </div>
    </div>
  );

  if (variant === 'overlay' && typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }

  return content;
}
