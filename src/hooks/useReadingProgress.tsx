import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '@/context/SettingsContext';
import {
  READING_MOUNT_STABILIZATION_MS,
  advanceActiveReadingDwellMs,
  computeContentReadingProgress,
  computeRequiredShortNoteDwellMs,
  resolvePersistableReadingProgress,
} from '@/lib/readingProgress';

export interface UseReadingProgressOptions {
  contentRef?: RefObject<HTMLElement | null>;
  plainText?: string;
  readingTime?: number;
  enabled?: boolean;
}

export interface ReadingProgressTrackerResult {
  progress: number;
  persistableProgress: number | null;
  isShortNote: boolean;
  isStabilized: boolean;
  shortNoteCompleted: boolean;
  activeDwellMs: number;
}

function getStickyHeaderHeight(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  // MobileTopBar is sticky (h-14 = 56px) below Tailwind's lg (1024px) breakpoint
  if (window.innerWidth >= 1024) return 0;
  const stickyHeader = document.querySelector('header.sticky');
  if (stickyHeader instanceof HTMLElement) {
    return stickyHeader.getBoundingClientRect().height || 56;
  }
  return 56;
}

/**
 * Measures reading progress relative to the actual note content container
 * (excluding supplementary footer sections such as Neural Challenges, Neural Links,
 * Related concepts, and Previous/Next navigation) and supports engagement-gated
 * completion for short notes that fit inside the viewport.
 */
export function useReadingProgressState(
  options: UseReadingProgressOptions = {}
): ReadingProgressTrackerResult {
  const {
    contentRef,
    plainText,
    readingTime,
    enabled = true,
  } = options;

  const [scrollProgress, setScrollProgress] = useState(0);
  const [isShortNote, setIsShortNote] = useState(false);
  const [isStabilized, setIsStabilized] = useState(false);
  const [hasUserScrolled, setHasUserScrolled] = useState(false);
  const [shortNoteCompleted, setShortNoteCompleted] = useState(false);
  const [activeDwellMs, setActiveDwellMs] = useState(0);

  const isStabilizedRef = useRef(false);
  const isShortNoteRef = useRef(false);
  const shortNoteCompletedRef = useRef(false);
  const hasUserScrolledRef = useRef(false);
  const activeDwellMsRef = useRef(0);
  const lastInteractionAtRef = useRef(Date.now());
  const lastMeasuredScrollYRef = useRef(0);

  const requiredShortNoteDwellMs = computeRequiredShortNoteDwellMs(plainText, readingTime);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let ticking = false;
    isStabilizedRef.current = false;
    isShortNoteRef.current = false;
    shortNoteCompletedRef.current = false;
    hasUserScrolledRef.current = false;
    activeDwellMsRef.current = 0;
    lastInteractionAtRef.current = Date.now();
    lastMeasuredScrollYRef.current = window.scrollY || document.documentElement.scrollTop || 0;

    setScrollProgress(0);
    setIsShortNote(false);
    setIsStabilized(false);
    setHasUserScrolled(false);
    setShortNoteCompleted(false);
    setActiveDwellMs(0);

    const measure = () => {
      const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 1;
      const documentScrollHeight = document.documentElement.scrollHeight || viewportHeight;
      const contentEl = contentRef?.current;

      if (contentEl) {
        const rect = contentEl.getBoundingClientRect();
        const contentTop = rect.top + scrollY;
        const contentBottom = rect.bottom + scrollY;
        const result = computeContentReadingProgress({
          scrollY,
          viewportHeight,
          documentScrollHeight,
          contentTop,
          contentBottom,
          stickyHeaderHeight: getStickyHeaderHeight(),
        });
        isShortNoteRef.current = result.isShortNote;
        setIsShortNote(result.isShortNote);
        setScrollProgress(result.progress);
      } else {
        const total = documentScrollHeight - viewportHeight;
        const shortNote = total <= 80;
        isShortNoteRef.current = shortNote;
        setIsShortNote(shortNote);
        setScrollProgress(total > 0 ? Math.min(1, Math.max(0, scrollY / total)) : 0);
      }

      if (isStabilizedRef.current && Math.abs(scrollY - lastMeasuredScrollYRef.current) > 2) {
        hasUserScrolledRef.current = true;
        setHasUserScrolled(true);
      }
      lastMeasuredScrollYRef.current = scrollY;
      ticking = false;
    };

    const scheduleMeasure = () => {
      if (!ticking) {
        window.requestAnimationFrame(measure);
        ticking = true;
      }
    };

    const markInteraction = () => {
      lastInteractionAtRef.current = Date.now();
    };

    const onScroll = () => {
      markInteraction();
      scheduleMeasure();
    };

    const onMediaLoad = () => {
      scheduleMeasure();
    };

    const stabilizeTimer = window.setTimeout(() => {
      isStabilizedRef.current = true;
      lastMeasuredScrollYRef.current = window.scrollY || document.documentElement.scrollTop || 0;
      setIsStabilized(true);
      measure();
    }, READING_MOUNT_STABILIZATION_MS);

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('focus', markInteraction);

    const interactionEvents = ['pointerdown', 'keydown', 'mousemove', 'touchstart', 'wheel'] as const;
    for (const evtName of interactionEvents) {
      window.addEventListener(evtName, markInteraction, { passive: true });
    }
    document.addEventListener('visibilitychange', markInteraction);

    const observedContentEl = contentRef?.current;
    if (observedContentEl) {
      observedContentEl.addEventListener('load', onMediaLoad, true);
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        scheduleMeasure();
      });
      if (observedContentEl) {
        resizeObserver.observe(observedContentEl);
      }
      if (document.body) {
        resizeObserver.observe(document.body);
      }
    }

    const dwellInterval = window.setInterval(() => {
      const nextDwell = advanceActiveReadingDwellMs({
        currentDwellMs: activeDwellMsRef.current,
        tickMs: 1000,
        isVisible: document.visibilityState === 'visible',
        isStabilized: isStabilizedRef.current,
        enabled,
        nowMs: Date.now(),
        lastInteractionAtMs: lastInteractionAtRef.current,
      });
      if (nextDwell === activeDwellMsRef.current) return;

      activeDwellMsRef.current = nextDwell;
      setActiveDwellMs(nextDwell);

      if (
        isShortNoteRef.current &&
        !shortNoteCompletedRef.current &&
        nextDwell >= requiredShortNoteDwellMs
      ) {
        shortNoteCompletedRef.current = true;
        setShortNoteCompleted(true);
      }
    }, 1000);

    return () => {
      window.clearTimeout(stabilizeTimer);
      window.clearInterval(dwellInterval);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('focus', markInteraction);
      for (const evtName of interactionEvents) {
        window.removeEventListener(evtName, markInteraction);
      }
      document.removeEventListener('visibilitychange', markInteraction);
      if (observedContentEl) {
        observedContentEl.removeEventListener('load', onMediaLoad, true);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, [contentRef, enabled, requiredShortNoteDwellMs]);

  const effectiveProgress = shortNoteCompleted ? 1 : scrollProgress;

  const persistableProgress = resolvePersistableReadingProgress({
    enabled,
    isStabilized,
    shortNoteCompleted,
    scrollProgress,
    hasUserScrolled,
    activeDwellMs,
  });

  return {
    progress: effectiveProgress,
    persistableProgress,
    isShortNote,
    isStabilized,
    shortNoteCompleted,
    activeDwellMs,
  };
}

/**
 * Backward-compatible hook returning the current normalized reading progress (0..1).
 */
export function useReadingProgress(options: UseReadingProgressOptions = {}): number {
  return useReadingProgressState(options).progress;
}

export function ReadingProgressBar({ progress }: { progress: number }) {
  const { settings } = useSettings();
  const collapsed = settings.sidebarCollapsed;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed top-0 right-0 z-40 h-[3px] pointer-events-none transition-[left,opacity] duration-300 ease-out left-0 ${
        collapsed ? 'lg:left-[76px]' : 'lg:left-[264px]'
      } ${progress > 0 ? 'opacity-100' : 'opacity-0'}`}
      role="progressbar"
      aria-label="Reading progress"
      aria-valuenow={Math.round(progress * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Background track */}
      <div className="absolute inset-0 bg-line/30" />
      {/* Progress fill */}
      <div
        className="relative h-full bg-accent shadow-[0_0_8px_rgb(var(--color-accent)/0.6)] transition-[width] duration-150 ease-out"
        style={{ width: `${progress * 100}%` }}
      />
    </div>,
    document.body
  );
}
