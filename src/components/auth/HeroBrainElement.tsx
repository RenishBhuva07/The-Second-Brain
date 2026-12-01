import { motion } from 'framer-motion';
import { useSettings } from '@/context/SettingsContext';

interface HeroBrainElementProps {
  isAwakened?: boolean;
  isSubmitting?: boolean;
}

/**
 * HeroBrainElement
 * Reuses the exact existing black, white, and red/purple brand logo asset.
 * Scales it into a large central hero element (140px-160px) with:
 * - Breathing float animation (subtle floating, pulsing depth)
 * - Dynamic color-scheme-aware neural aura and radial glows
 * - Clean, standard presentation matching brand guidelines
 * - Full reduced-motion friendliness
 */
export function HeroBrainElement(props: HeroBrainElementProps) {
  void props;
  const { settings, resolvedTheme } = useSettings();
  const currentScheme = settings.colorScheme;
  const isDark = resolvedTheme === 'dark';

  // Exact brand logo path matching BrandLogo component
  const logoSrc = `/logo-${currentScheme}-transparent.png`;

  // Pure radial-gradient glows avoid CSS filter: blur() / drop-shadow(),
  // which iOS WebKit clips/rasterizes into a square backing box behind composited layers.
  const outerCoronaBackground =
    currentScheme === 'arctic'
      ? 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.28) 0%, rgba(239, 68, 68, 0.14) 36%, rgba(56, 189, 248, 0.08) 54%, transparent 72%)'
      : 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.30) 0%, rgba(168, 85, 247, 0.16) 36%, rgba(129, 140, 248, 0.08) 54%, transparent 72%)';

  const innerCoreBackground =
    currentScheme === 'arctic'
      ? isDark
        ? 'radial-gradient(circle at center, rgba(239, 68, 68, 0.24) 0%, rgba(239, 68, 68, 0.09) 42%, transparent 72%)'
        : 'radial-gradient(circle at center, rgba(239, 68, 68, 0.14) 0%, rgba(239, 68, 68, 0.05) 42%, transparent 72%)'
      : isDark
      ? 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.26) 0%, rgb(var(--color-accent) / 0.10) 42%, transparent 72%)'
      : 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.16) 0%, rgb(var(--color-accent) / 0.06) 42%, transparent 72%)';

  const ambientDepthShadow = isDark
    ? 'radial-gradient(ellipse at center, rgba(0, 0, 0, 0.28) 0%, rgba(0, 0, 0, 0.1) 44%, transparent 72%)'
    : 'radial-gradient(ellipse at center, rgba(16, 16, 30, 0.14) 0%, rgba(16, 16, 30, 0.04) 46%, transparent 72%)';

  return (
    <div className="relative mx-auto flex h-[26vh] max-h-[260px] min-h-[150px] aspect-square items-center justify-center">
      {/* 1. Ambient Multi-Layer Radial Light Corona (gentle breathing) */}
      <motion.div
        animate={{
          scale: [1, 1.08, 1],
          opacity: isDark ? [0.55, 0.85, 0.55] : [0.45, 0.72, 0.45],
        }}
        transition={{
          duration: 4.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        style={{ background: outerCoronaBackground }}
        className="pointer-events-none absolute -inset-12 rounded-full"
        aria-hidden="true"
      />

      {/* 2. Central Hero Brain Image with gentle float/breathing */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 10 }}
        animate={{
          opacity: 1,
          scale: 1,
          y: [0, -6, 0],
        }}
        transition={{
          opacity: { duration: 0.6, ease: [0.16, 1, 0.3, 1] },
          scale: { duration: 0.6, ease: [0.16, 1, 0.3, 1] },
          y: {
            duration: 4.8,
            repeat: Infinity,
            ease: 'easeInOut',
          },
        }}
        className="relative z-10 flex items-center justify-center"
      >
        {/* Organic radial glow backdrop behind brain image */}
        <div
          style={{ background: innerCoreBackground }}
          className="pointer-events-none absolute -inset-8 rounded-full"
          aria-hidden="true"
        />

        {/* Soft organic elliptical depth shadow beneath floating brain */}
        <div
          style={{ background: ambientDepthShadow }}
          className="pointer-events-none absolute -bottom-3 left-1/2 h-6 w-3/4 -translate-x-1/2 rounded-full"
          aria-hidden="true"
        />

        {/* The Exact Brand Brain Image */}
        <img
          src={logoSrc}
          alt="The Second Brain Hero"
          className="relative z-10 h-[20vh] w-[20vh] max-h-[200px] max-w-[200px] min-h-[120px] min-w-[120px] bg-transparent object-contain select-none pointer-events-none"
          draggable={false}
        />
      </motion.div>
    </div>
  );
}
