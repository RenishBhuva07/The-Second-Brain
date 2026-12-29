import { useContext, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Brain } from 'lucide-react';
import { SettingsContext } from '@/context/SettingsContext';
import {
  CELEBRATION_BUDGETS,
  CELEBRATION_DIMENSIONS,
  CELEBRATION_EASING,
  CELEBRATION_SPRINGS,
  CELEBRATION_TIMINGS,
  type NeuralCelebrationEvent,
} from '@/lib/celebrations/celebrationConfig';
import { NeuralParticles } from './NeuralParticles';
import { NeuralFormation } from './NeuralFormation';

interface NeuralIgnitionProps {
  celebration: NeuralCelebrationEvent;
  onComplete?: (id: string) => void;
}

const SYNAPTIC_RINGS = [
  { id: 'inner', delayOffset: 0, duration: 0.44, maxScale: 1.55, strokeWidth: 1.4, opacity: 0.72, tone: 'red' as const },
  { id: 'mid', delayOffset: 0.055, duration: 0.52, maxScale: 2.15, strokeWidth: 1.0, opacity: 0.52, tone: 'silver' as const },
  { id: 'outer', delayOffset: 0.11, duration: 0.58, maxScale: 2.75, strokeWidth: 0.75, opacity: 0.34, tone: 'emerald' as const },
];

function getThemePalette(colorScheme: 'classic' | 'arctic', isDark: boolean) {
  if (colorScheme === 'arctic') {
    return {
      red: isDark ? 'rgb(244 63 88)' : 'rgb(228 0 43)',
      emerald: 'rgb(var(--color-success))',
      gold: isDark ? '#F3D58D' : '#D4A84F',
      silver: isDark ? 'rgb(156 198 224)' : 'rgb(74 134 172)',
      ink: 'rgb(var(--color-ink))',
      coreGradient: isDark
        ? 'radial-gradient(circle at center, rgba(255,255,255,0.92) 0%, rgba(244,63,88,0.68) 38%, rgba(156,198,224,0.18) 68%, transparent 100%)'
        : 'radial-gradient(circle at center, rgba(255,255,255,0.95) 0%, rgba(228,0,43,0.52) 40%, rgba(74,134,172,0.14) 70%, transparent 100%)',
    };
  }

  return {
    red: isDark ? 'rgb(244 63 94)' : 'rgb(225 45 72)',
    emerald: 'rgb(var(--color-success))',
    gold: isDark ? '#F3D58D' : '#C99B3B',
    silver: isDark ? 'rgb(184 168 255)' : 'rgb(118 96 226)',
    ink: 'rgb(var(--color-ink))',
    coreGradient: isDark
      ? 'radial-gradient(circle at center, rgba(255,255,255,0.92) 0%, rgba(244,63,94,0.6) 36%, rgba(161,138,255,0.22) 68%, transparent 100%)'
      : 'radial-gradient(circle at center, rgba(255,255,255,0.95) 0%, rgba(225,45,72,0.48) 38%, rgba(128,103,245,0.16) 70%, transparent 100%)',
  };
}

/**
 * NeuralIgnition
 * Viewport-centered 5-stage (~1,620 ms) celebration sequence:
 * 1. Neural energy core activation
 * 2. Synaptic ripples & coherent neural particles
 * 3. Dual-hemisphere neural formation
 * 4. Knowledge acquired emerald state
 * 5. Consolidation & clean dissolve
 */
export function NeuralIgnition({ celebration, onComplete }: NeuralIgnitionProps) {
  const shouldReduceMotion = useReducedMotion();
  const settingsCtx = useContext(SettingsContext);
  const colorScheme = settingsCtx?.settings.colorScheme ?? 'arctic';
  const isDark = settingsCtx?.resolvedTheme === 'dark';

  const isMobile =
    typeof window !== 'undefined' &&
    window.innerWidth < CELEBRATION_BUDGETS.mobileBreakpointPx;
  const formationSize = isMobile
    ? CELEBRATION_DIMENSIONS.formationSizeMobilePx
    : CELEBRATION_DIMENSIONS.formationSizeDesktopPx;

  const palette = useMemo(
    () => getThemePalette(colorScheme, isDark),
    [colorScheme, isDark]
  );

  if (shouldReduceMotion) {
    return (
      <motion.div
        data-testid="neural-ignition-root"
        data-reduced-motion="true"
        className="pointer-events-none flex flex-col items-center gap-2.5"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 1, 0] }}
        transition={{
          duration: CELEBRATION_TIMINGS.reducedMotionDurationMs / 1000,
          times: [0, 0.18, 0.78, 1],
          ease: 'easeInOut',
        }}
        onAnimationComplete={() => onComplete?.(celebration.id)}
      >
        <div
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/35 bg-surface/95 text-emerald-500 shadow-soft dark:border-emerald-400/30 dark:text-emerald-300"
        >
          <Brain className="h-6 w-6" />
        </div>
        <KnowledgeAcquiredBadge
          reducedMotion
          isDark={isDark}
          colors={{
            red: palette.red,
            silver: palette.silver,
            emerald: palette.emerald,
          }}
        />
      </motion.div>
    );
  }

  const totalSec = CELEBRATION_TIMINGS.totalDurationMs / 1000;
  const coreSize = Math.round(formationSize * 0.28);
  const rippleBaseSize = Math.round(formationSize * 0.38);

  return (
    <motion.div
      data-testid="neural-ignition-root"
      data-reduced-motion="false"
      className="pointer-events-none relative flex flex-col items-center justify-center"
      initial={{ opacity: 1 }}
      animate={{ opacity: [1, 1, 0] }}
      transition={{
        duration: totalSec,
        times: [0, CELEBRATION_TIMINGS.stage5StartSec / totalSec, 1],
        ease: CELEBRATION_EASING.gentleInOut,
      }}
      onAnimationComplete={() => onComplete?.(celebration.id)}
    >
      <div
        className="relative flex items-center justify-center"
        style={{ width: formationSize, height: formationSize }}
      >
        {/* Stage 1: Compact luminous energy core at viewport center */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full"
          style={{
            width: coreSize,
            height: coreSize,
            background: palette.coreGradient,
          }}
          initial={{ scale: 0.25, opacity: 0 }}
          animate={{ scale: [0.25, 1.3, 0.6], opacity: [0, 0.92, 0] }}
          transition={{
            scale: { ...CELEBRATION_SPRINGS.coreExpand },
            opacity: {
              duration: 0.36,
              times: [0, 0.25, 1],
              ease: CELEBRATION_EASING.organicOut,
            },
          }}
        />

        {/* Stage 2: Slender expanding synaptic ripples */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute flex items-center justify-center"
          style={{ width: rippleBaseSize, height: rippleBaseSize }}
        >
          {SYNAPTIC_RINGS.map((ring) => (
            <motion.svg
              key={ring.id}
              viewBox="0 0 64 64"
              className="absolute inset-0 h-full w-full overflow-visible"
              initial={{ scale: 0.35, opacity: 0 }}
              animate={{
                scale: [0.35, ring.maxScale * 0.72, ring.maxScale],
                opacity: [0, ring.opacity, 0],
              }}
              transition={{
                duration: ring.duration,
                delay: CELEBRATION_TIMINGS.stage2StartSec + ring.delayOffset,
                ease: CELEBRATION_EASING.organicOut,
                times: [0, 0.22, 1],
              }}
            >
              <circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                stroke={palette[ring.tone]}
                strokeWidth={ring.strokeWidth}
                strokeLinecap="round"
              />
            </motion.svg>
          ))}
        </div>

        {/* Stage 2 -> 3: Coherent neural particles */}
        <NeuralParticles
          celebrationId={celebration.id}
          size={formationSize}
          isMobile={isMobile}
          colors={{
            red: palette.red,
            emerald: palette.emerald,
            gold: palette.gold,
            silver: palette.silver,
          }}
        />

        {/* Stage 3: Dual-hemisphere neural formation */}
        <NeuralFormation
          celebrationId={celebration.id}
          size={formationSize}
          colors={{
            red: palette.red,
            emerald: palette.emerald,
            gold: palette.gold,
            silver: palette.silver,
            ink: palette.ink,
          }}
        />
      </div>

      {/* Stage 4: Signature 3D Glass Achievement Badge */}
      <div className="mt-3 flex justify-center px-4">
        <KnowledgeAcquiredBadge
          isDark={isDark}
          colors={{
            red: palette.red,
            silver: palette.silver,
            emerald: palette.emerald,
          }}
        />
      </div>
    </motion.div>
  );
}

function KnowledgeAcquiredBadge({
  reducedMotion = false,
  isDark = false,
  colors,
}: {
  reducedMotion?: boolean;
  isDark?: boolean;
  colors: {
    red: string;
    silver: string;
    emerald: string;
  };
}) {
  const borderGradient = `linear-gradient(135deg, ${colors.red} 0%, ${colors.silver} 50%, ${colors.emerald} 100%)`;
  const textGradient = isDark
    ? 'linear-gradient(90deg, rgb(248 250 252) 0%, rgb(156 198 224) 55%, rgb(110 231 183) 100%)'
    : 'linear-gradient(90deg, rgb(23 23 37) 0%, rgb(51 92 129) 55%, rgb(4 120 87) 100%)';

  return (
    <motion.div
      role="status"
      aria-live="polite"
      className="pointer-events-none select-none rounded-2xl p-[1px]"
      style={{
        background: borderGradient,
        boxShadow: isDark
          ? '0 10px 24px -10px rgba(0, 0, 0, 0.65), 0 2px 8px -2px rgba(16, 185, 129, 0.16)'
          : '0 10px 24px -10px rgba(15, 23, 42, 0.2), 0 2px 8px -2px rgba(16, 185, 129, 0.14)',
      }}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={{
        duration: reducedMotion ? 0.2 : CELEBRATION_TIMINGS.stage4DurationSec,
        delay: reducedMotion ? 0 : CELEBRATION_TIMINGS.stage4StartSec,
        ease: CELEBRATION_EASING.organicOut,
      }}
    >
      <div
        className={[
          'relative overflow-hidden rounded-[15px] px-5 py-2.5 sm:px-6 sm:py-3',
          isDark
            ? 'bg-surface/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-1.5px_2px_rgba(0,0,0,0.45)]'
            : 'bg-surface/92 shadow-[inset_0_1px_0_rgba(255,255,255,0.92),inset_0_-1.5px_2px_rgba(100,116,139,0.14)]',
        ].join(' ')}
      >
        {/* Restrained upper-edge specular highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 top-[1px] h-[42%] rounded-t-[13px] bg-gradient-to-b from-white/55 via-white/10 to-transparent dark:from-white/15 dark:via-white/5 dark:to-transparent"
        />
        <p
          className="relative z-10 whitespace-nowrap bg-clip-text text-base font-semibold tracking-tight text-transparent sm:text-[19px]"
          style={{ backgroundImage: textGradient }}
        >
          A New Connection Formed.
        </p>
      </div>
    </motion.div>
  );
}
