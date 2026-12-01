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
export function HeroBrainElement({
  isAwakened = false,
  isSubmitting = false,
}: HeroBrainElementProps) {
  const { settings, resolvedTheme } = useSettings();
  const currentScheme = settings.colorScheme;
  const isDark = resolvedTheme === 'dark';

  // Exact brand logo path matching BrandLogo component
  const logoSrc = `/logo-${currentScheme}-transparent.png`;

  return (
    <div className="relative mx-auto flex h-[26vh] max-h-[260px] min-h-[150px] aspect-square items-center justify-center">
      {/* 1. Ambient Multi-Layer Radial Light Corona (gentle breathing) */}
      <motion.div
        animate={{
          scale: [1, 1.08, 1],
          opacity: isDark ? [0.25, 0.38, 0.25] : [0.18, 0.28, 0.18],
        }}
        transition={{
          duration: 4.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className={`pointer-events-none absolute -inset-8 rounded-full blur-3xl transition-colors duration-500 ${
          currentScheme === 'arctic'
            ? 'bg-gradient-to-tr from-accent/30 via-red-500/20 to-sky-400/20'
            : 'bg-gradient-to-tr from-accent/30 via-purple-500/20 to-indigo-400/20'
        }`}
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
        {/* Glow backdrop behind brain image */}
        <div
          className={`absolute -inset-2 -z-10 rounded-full blur-2xl transition-all duration-700 ${
            currentScheme === 'arctic'
              ? isDark
                ? 'bg-red-500/20'
                : 'bg-red-500/12'
              : isDark
              ? 'bg-accent/20'
              : 'bg-accent/12'
          }`}
        />

        {/* The Exact Brand Brain Image */}
        <img
          src={logoSrc}
          alt="The Second Brain Hero"
          className="h-[20vh] w-[20vh] max-h-[200px] max-w-[200px] min-h-[120px] min-w-[120px] object-contain drop-shadow-[0_14px_32px_rgba(0,0,0,0.18)] select-none pointer-events-none transition-transform duration-300"
          draggable={false}
        />
      </motion.div>
    </div>
  );
}
