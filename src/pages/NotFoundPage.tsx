import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Brain } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { LostNeuralCanvas } from '@/components/notfound/LostNeuralCanvas';
import { LostBrainHero } from '@/components/notfound/LostBrainHero';
import { MagneticButton } from '@/components/notfound/MagneticButton';
import {
  canNavigateBackInApp,
  resolveBrainHomeTarget,
} from '@/lib/notFoundNavigation';

export function NotFoundPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isInitialized } = useAuth();
  const { settings, resolvedTheme } = useSettings();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [isReconnecting, setIsReconnecting] = useState(false);

  const isDark = resolvedTheme === 'dark';
  const isArctic = settings.colorScheme === 'arctic';

  useEffect(() => {
    document.title = '404 · Lost in Thought · The Second Brain';
  }, []);

  const handleBackToBrain = useCallback(() => {
    const target = resolveBrainHomeTarget(isInitialized ? isAuthenticated : false);
    navigate(target, { state: null });
  }, [isAuthenticated, isInitialized, navigate]);

  const handleGoBack = useCallback(() => {
    const historyState = typeof window !== 'undefined' ? window.history.state : null;
    if (canNavigateBackInApp(historyState)) {
      navigate(-1);
      return;
    }
    const fallback = resolveBrainHomeTarget(isInitialized ? isAuthenticated : false);
    navigate(fallback, { replace: true, state: null });
  }, [isAuthenticated, isInitialized, navigate]);

  const primaryBtnTextClass = isDark && !isArctic ? 'text-canvas' : 'text-white';

  return (
    <main className="relative flex min-h-screen min-h-[100dvh] w-full flex-col items-center justify-between overflow-x-hidden bg-canvas px-4 py-6 sm:px-6 sm:py-8 text-ink selection:bg-accent/20">
      {/* 1. Edge-to-Edge Interactive Neural Fracture & Reconnection Canvas */}
      <LostNeuralCanvas
        colorScheme={settings.colorScheme}
        isDark={isDark}
        isReconnecting={isReconnecting}
        reducedMotion={prefersReducedMotion}
      />

      {/* 2. Subtle Atmospheric Radial Blooms (zero blur filters for clean WebKit rendering) */}
      <div
        style={{
          background: isArctic
            ? isDark
              ? 'radial-gradient(ellipse at center, rgba(244, 63, 88, 0.14) 0%, rgba(228, 0, 43, 0.04) 45%, transparent 72%)'
              : 'radial-gradient(ellipse at center, rgba(228, 0, 43, 0.08) 0%, transparent 68%)'
            : isDark
            ? 'radial-gradient(ellipse at center, rgba(161, 138, 255, 0.14) 0%, rgba(124, 104, 230, 0.04) 45%, transparent 72%)'
            : 'radial-gradient(ellipse at center, rgba(128, 103, 245, 0.08) 0%, transparent 68%)',
        }}
        className="pointer-events-none fixed -top-44 left-1/2 -z-0 h-[520px] w-[720px] -translate-x-1/2 rounded-full"
        aria-hidden="true"
      />
      <div
        style={{
          background: isArctic
            ? isDark
              ? 'radial-gradient(ellipse at center, rgba(156, 198, 224, 0.10) 0%, transparent 68%)'
              : 'radial-gradient(ellipse at center, rgba(156, 198, 224, 0.12) 0%, transparent 68%)'
            : isDark
            ? 'radial-gradient(ellipse at center, rgba(129, 140, 248, 0.10) 0%, transparent 68%)'
            : 'radial-gradient(ellipse at center, rgba(184, 168, 255, 0.10) 0%, transparent 68%)',
        }}
        className="pointer-events-none fixed -bottom-44 left-1/2 -z-0 h-[460px] w-[660px] -translate-x-1/2 rounded-full"
        aria-hidden="true"
      />

      {/* Top spacer to keep main composition optically balanced */}
      <div className="h-2 sm:h-4" aria-hidden="true" />

      {/* 3. Main Centered Composition */}
      <motion.section
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 my-auto flex w-full max-w-3xl flex-col items-center text-center"
      >
        {/* Hero: Oversized Outlined 404 + Reconnecting Brain Logo */}
        <LostBrainHero
          isReconnecting={isReconnecting}
          onReconnectChange={setIsReconnecting}
          reducedMotion={prefersReducedMotion}
        />

        {/* Uppercase Signal Indicator */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.14, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="mt-4 flex items-center justify-center gap-2.5 sm:mt-5"
        >
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full bg-accent ${
              prefersReducedMotion ? '' : 'animate-pulse'
            }`}
            aria-hidden="true"
          />
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.34em] text-accent sm:text-xs">
            NEURAL CONNECTION LOST
          </p>
        </motion.div>

        {/* Main Editorial Heading */}
        <motion.h1
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="mt-3 font-brand text-[clamp(2.4rem,6.4vw,4.35rem)] font-bold leading-[1.06] tracking-tight text-ink select-none"
        >
          Lost in thought.
        </motion.h1>

        {/* Poetic Two-Line Description */}
        <motion.p
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="mt-3.5 max-w-md px-2 text-sm leading-relaxed text-muted sm:text-base"
        >
          Even the brightest minds lose their way sometimes.
          <br className="hidden sm:inline" />{' '}
          This thought doesn&apos;t exist in your universe.
        </motion.p>

        {/* Interactive Magnetic Action Buttons */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.38, duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="mt-8 flex flex-wrap items-center justify-center gap-3.5 sm:gap-4"
        >
          <MagneticButton
            onClick={handleBackToBrain}
            reducedMotion={prefersReducedMotion}
            ariaLabel={
              isAuthenticated
                ? 'Back to My Brain dashboard'
                : 'Back to My Brain unlock screen'
            }
            className={`group relative inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-accent px-6 py-3.5 text-sm font-semibold ${primaryBtnTextClass} shadow-soft transition-all duration-300 hover:brightness-110 hover:shadow-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas`}
          >
            <Brain
              className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[-6deg]"
              aria-hidden="true"
            />
            <span>Back to My Brain</span>
          </MagneticButton>

          <MagneticButton
            onClick={handleGoBack}
            reducedMotion={prefersReducedMotion}
            ariaLabel="Go back to previous page"
            className="group relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-line/85 bg-surface/55 px-6 py-3.5 text-sm font-medium text-ink backdrop-blur-md shadow-soft transition-all duration-300 hover:border-accent/45 hover:bg-surface/85 hover:shadow-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <ArrowLeft
              className="h-4 w-4 shrink-0 text-muted transition-transform duration-300 group-hover:-translate-x-1 group-hover:text-accent"
              aria-hidden="true"
            />
            <span>Go Back</span>
          </MagneticButton>
        </motion.div>
      </motion.section>

      {/* 4. Minimal Editorial Footer */}
      <motion.footer
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.48, duration: 0.6 }}
        className="relative z-10 pt-6 text-center"
      >
        <p className="font-mono text-xs tracking-wide text-muted/75 select-none">
          404 &middot; Neural pathway not found
        </p>
      </motion.footer>
    </main>
  );
}
