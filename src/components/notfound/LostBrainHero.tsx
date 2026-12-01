import { useCallback, useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { useSettings } from '@/context/SettingsContext';

interface LostBrainHeroProps {
  isReconnecting: boolean;
  onReconnectChange: (active: boolean) => void;
  reducedMotion: boolean;
}

/**
 * Interactive Hero centerpiece for the 404 page:
 * - Oversized, layered outlined "404" backdrop with pointer parallax depth
 * - Original transparent brain logo without any square background or box shadow
 * - Organic synaptic reconnection animations on hover, tap, and idle attempts
 */
export function LostBrainHero({
  isReconnecting,
  onReconnectChange,
  reducedMotion,
}: LostBrainHeroProps) {
  const { settings, resolvedTheme } = useSettings();
  const isDark = resolvedTheme === 'dark';
  const currentScheme = settings.colorScheme;
  const [tapPulseKey, setTapPulseKey] = useState(0);

  // Exact transparent brand logo matching HeroBrainElement
  const logoSrc = `/logo-${currentScheme}-transparent.png`;

  // Smooth normalized pointer coordinates (-1..1) for layered parallax
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const springConfig = { stiffness: 110, damping: 20, mass: 0.6 };
  const smoothX = useSpring(pointerX, springConfig);
  const smoothY = useSpring(pointerY, springConfig);

  // Depth layers: back echo moves less, foreground brain moves most
  const echoX = useTransform(smoothX, [-1, 1], [-3, 9]);
  const echoY = useTransform(smoothY, [-1, 1], [-1, 7]);
  const outlineX = useTransform(smoothX, [-1, 1], [-13, 13]);
  const outlineY = useTransform(smoothY, [-1, 1], [-8, 8]);
  const brainX = useTransform(smoothX, [-1, 1], [10, -10]);
  const brainY = useTransform(smoothY, [-1, 1], [7, -7]);

  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined') {
      pointerX.set(0);
      pointerY.set(0);
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      pointerX.set(nx);
      pointerY.set(ny);
    };

    const handlePointerLeave = () => {
      pointerX.set(0);
      pointerY.set(0);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('mouseleave', handlePointerLeave, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('mouseleave', handlePointerLeave);
    };
  }, [pointerX, pointerY, reducedMotion]);

  const handleTap = useCallback(() => {
    onReconnectChange(true);
    setTapPulseKey((k) => k + 1);
    window.setTimeout(() => {
      onReconnectChange(false);
    }, 1150);
  }, [onReconnectChange]);

  // Pure radial-gradient glows avoid CSS filter: blur() / drop-shadow(),
  // preventing iOS WebKit square backing boxes behind transparent PNGs.
  const outerCoronaBackground =
    currentScheme === 'arctic'
      ? isDark
        ? 'radial-gradient(circle at center, rgba(244, 63, 88, 0.24) 0%, rgba(228, 0, 43, 0.12) 38%, rgba(156, 198, 224, 0.06) 58%, transparent 74%)'
        : 'radial-gradient(circle at center, rgba(228, 0, 43, 0.16) 0%, rgba(228, 0, 43, 0.07) 40%, rgba(156, 198, 224, 0.06) 58%, transparent 74%)'
      : isDark
      ? 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.26) 0%, rgba(244, 63, 88, 0.10) 40%, rgba(129, 140, 248, 0.06) 58%, transparent 74%)'
      : 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.16) 0%, rgba(228, 0, 43, 0.06) 40%, rgba(129, 140, 248, 0.05) 58%, transparent 74%)';

  const innerCoreBackground =
    currentScheme === 'arctic'
      ? isDark
        ? 'radial-gradient(circle at center, rgba(244, 63, 88, 0.26) 0%, rgba(244, 63, 88, 0.08) 46%, transparent 72%)'
        : 'radial-gradient(circle at center, rgba(228, 0, 43, 0.14) 0%, rgba(228, 0, 43, 0.04) 46%, transparent 72%)'
      : isDark
      ? 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.24) 0%, rgb(var(--color-accent) / 0.08) 46%, transparent 72%)'
      : 'radial-gradient(circle at center, rgb(var(--color-accent) / 0.14) 0%, rgb(var(--color-accent) / 0.04) 46%, transparent 72%)';

  const primaryStroke = isDark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(23, 23, 37, 0.13)';
  const echoStroke =
    currentScheme === 'arctic'
      ? isDark
        ? 'rgba(244, 63, 88, 0.14)'
        : 'rgba(228, 0, 43, 0.12)'
      : isDark
      ? 'rgba(161, 138, 255, 0.15)'
      : 'rgba(128, 103, 245, 0.13)';

  return (
    <div className="relative flex w-full max-w-2xl items-center justify-center py-2 sm:py-4">
      {/* 1. Ambient Radial Glow (pure gradient, zero blur filter) */}
      <motion.div
        animate={
          reducedMotion
            ? { opacity: isDark ? 0.65 : 0.5 }
            : {
                scale: isReconnecting ? 1.12 : [1, 1.07, 1],
                opacity: isReconnecting
                  ? isDark
                    ? 0.95
                    : 0.85
                  : isDark
                  ? [0.55, 0.82, 0.55]
                  : [0.42, 0.68, 0.42],
              }
        }
        transition={
          isReconnecting
            ? { duration: 0.45, ease: 'easeOut' }
            : { duration: 4.8, repeat: Infinity, ease: 'easeInOut' }
        }
        style={{ background: outerCoronaBackground }}
        className="pointer-events-none absolute left-1/2 top-1/2 h-[270px] w-[270px] -translate-x-1/2 -translate-y-1/2 rounded-full sm:h-[360px] sm:w-[360px]"
        aria-hidden="true"
      />

      {/* 2. Oversized Outlined 404 Typography Layer (Behind Brain) */}
      <div
        className="pointer-events-none relative flex items-center justify-center select-none"
        aria-hidden="true"
      >
        {/* Echo Depth Layer */}
        <motion.span
          style={{
            x: reducedMotion ? 0 : echoX,
            y: reducedMotion ? 0 : echoY,
            WebkitTextStroke: `1px ${echoStroke}`,
            color: 'transparent',
          }}
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          className="absolute font-sans text-[clamp(6.8rem,23vw,15.5rem)] font-extrabold leading-[0.88] tracking-[-0.04em]"
        >
          404
        </motion.span>

        {/* Primary Crisp Outlined 404 */}
        <motion.span
          style={{
            x: reducedMotion ? 0 : outlineX,
            y: reducedMotion ? 0 : outlineY,
            WebkitTextStroke: `1.5px ${primaryStroke}`,
            color: 'transparent',
          }}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{
            opacity: isReconnecting ? 0.95 : 0.85,
            scale: isReconnecting ? 1.015 : 1,
          }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="font-sans text-[clamp(6.8rem,23vw,15.5rem)] font-extrabold leading-[0.88] tracking-[-0.04em]"
        >
          404
        </motion.span>

        {/* 3. Foreground Interactive Brain Core (Centered over the '0' of 404) */}
        <motion.button
          type="button"
          onClick={handleTap}
          onMouseEnter={() => onReconnectChange(true)}
          onMouseLeave={() => onReconnectChange(false)}
          onFocus={() => onReconnectChange(true)}
          onBlur={() => onReconnectChange(false)}
          aria-label="Brain core — hover or tap to trigger neural reconnection"
          style={{
            x: reducedMotion ? 0 : brainX,
            y: reducedMotion ? 0 : brainY,
          }}
          initial={{ opacity: 0, scale: 0.88 }}
          animate={{
            opacity: 1,
            scale: isReconnecting ? 1.045 : 1,
          }}
          whileTap={reducedMotion ? undefined : { scale: 0.96 }}
          transition={{
            opacity: { duration: 0.75, ease: [0.16, 1, 0.3, 1] },
            scale: { type: 'spring', stiffness: 260, damping: 20 },
          }}
          className="pointer-events-auto group absolute z-10 flex cursor-pointer items-center justify-center rounded-full bg-transparent p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {/* Floating inner wrapper */}
          <motion.div
            animate={
              reducedMotion
                ? undefined
                : {
                    y: [0, -6, 0],
                  }
            }
            transition={{
              duration: 4.8,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className="relative flex items-center justify-center"
          >
            {/* Inner radial highlight behind brain (no box shadow, no blur filter) */}
            <div
              style={{ background: innerCoreBackground }}
              className="pointer-events-none absolute -inset-8 rounded-full transition-opacity duration-300"
              aria-hidden="true"
            />

            {/* Synaptic Reconnection Filaments SVG Overlay (Pure lines, zero bounding box) */}
            <svg
              viewBox="0 0 220 220"
              className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
              aria-hidden="true"
            >
              {/* Subtle severed bridge arc across corpus callosum */}
              <motion.path
                d="M 86 84 C 102 74, 118 74, 134 84"
                fill="none"
                stroke="rgb(var(--color-accent))"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeDasharray="4 5"
                initial={{ pathLength: 0.35, opacity: 0.2 }}
                animate={
                  reducedMotion
                    ? { pathLength: 0.65, opacity: isReconnecting ? 0.85 : 0.3 }
                    : isReconnecting
                    ? { pathLength: 1, opacity: 0.95, strokeDashoffset: [0, -18] }
                    : {
                        pathLength: [0.3, 0.72, 0.3],
                        opacity: [0.16, 0.55, 0.16],
                      }
                }
                transition={
                  isReconnecting
                    ? { duration: 0.55, ease: 'easeOut' }
                    : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }
                }
              />

              {/* Secondary lower reconnection filament */}
              <motion.path
                d="M 82 126 C 102 138, 118 138, 138 126"
                fill="none"
                stroke="rgb(var(--color-accent))"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeDasharray="3 6"
                initial={{ pathLength: 0.25, opacity: 0.15 }}
                animate={
                  reducedMotion
                    ? { pathLength: 0.6, opacity: isReconnecting ? 0.8 : 0.25 }
                    : isReconnecting
                    ? { pathLength: 1, opacity: 0.9 }
                    : {
                        pathLength: [0.2, 0.65, 0.2],
                        opacity: [0.12, 0.45, 0.12],
                      }
                }
                transition={
                  isReconnecting
                    ? { duration: 0.6, ease: 'easeOut' }
                    : { duration: 4.1, delay: 0.6, repeat: Infinity, ease: 'easeInOut' }
                }
              />

              {/* Reconnecting energy pulse ring on tap / hover */}
              {!reducedMotion && (isReconnecting || tapPulseKey > 0) && (
                <motion.circle
                  key={`pulse-${tapPulseKey}-${isReconnecting ? 'on' : 'off'}`}
                  cx="110"
                  cy="104"
                  r="48"
                  fill="none"
                  stroke="rgb(var(--color-accent))"
                  strokeWidth="1.25"
                  style={{ transformOrigin: '110px 104px' }}
                  initial={{ scale: 0.9, opacity: isReconnecting ? 0.55 : 0 }}
                  animate={
                    isReconnecting
                      ? { scale: [0.92, 1.95], opacity: [0.5, 0] }
                      : { scale: 0.92, opacity: 0 }
                  }
                  transition={
                    isReconnecting
                      ? { duration: 1.35, repeat: Infinity, ease: 'easeOut' }
                      : { duration: 0.3 }
                  }
                />
              )}

              {/* Pulsing red/accent severed synapse nodes */}
              {[
                { cx: 86, cy: 84, delay: 0 },
                { cx: 134, cy: 84, delay: 0.4 },
                { cx: 82, cy: 126, delay: 0.8 },
                { cx: 138, cy: 126, delay: 1.2 },
              ].map((node, idx) => (
                <motion.circle
                  key={idx}
                  cx={node.cx}
                  cy={node.cy}
                  r={isReconnecting ? 3.2 : 2.2}
                  fill="rgb(var(--color-accent))"
                  animate={
                    reducedMotion
                      ? { opacity: isReconnecting ? 0.95 : 0.45 }
                      : {
                          opacity: isReconnecting ? [0.7, 1, 0.7] : [0.2, 0.78, 0.2],
                          scale: isReconnecting ? [1, 1.35, 1] : [0.9, 1.15, 0.9],
                        }
                  }
                  transition={{
                    duration: isReconnecting ? 1.1 : 2.6,
                    delay: node.delay,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                />
              ))}
            </svg>

            {/* The Original Transparent Brain Logo (Zero Box, Zero Shadow) */}
            <img
              src={logoSrc}
              alt="The Second Brain"
              draggable={false}
              className="relative z-10 h-[132px] w-[132px] bg-transparent object-contain select-none pointer-events-none sm:h-[168px] sm:w-[168px] md:h-[188px] md:w-[188px]"
            />
          </motion.div>
        </motion.button>
      </div>
    </div>
  );
}
