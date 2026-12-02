import { useContext, useEffect, useRef } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { MEANINGFUL_READING_CONFIG } from '@/lib/learningActivity';
import { recordLearningActivityEvent } from '@/lib/supabase/learningActivityService';

export interface UseReadingActivityTrackerParams {
  noteId: string;
  slug: string;
  noteTitle: string;
  progress: number;
  persistedProgress: number;
  isShortNote?: boolean;
  isUserDataSyncing?: boolean;
}

/**
 * Prospectively records meaningful reading sessions and genuine note completions
 * without counting refreshes, idle time, hidden tabs, or accidental opens.
 */
export function useReadingActivityTracker({
  noteId,
  slug,
  noteTitle,
  progress,
  persistedProgress,
  isShortNote: providedIsShortNote,
  isUserDataSyncing = false,
}: UseReadingActivityTrackerParams): void {
  const auth = useContext(AuthContext);
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userId = auth?.user?.id ?? null;

  const activeDwellMsRef = useRef(0);
  const lastInteractionAtRef = useRef(Date.now());
  const mountStabilizedRef = useRef(false);
  const initialProgressRef = useRef<number | null>(null);
  const maxProgressRef = useRef(0);
  const scrollInteractionsRef = useRef(0);
  const sessionRecordedRef = useRef(false);

  // Tracks whether the note was ALREADY completed before this reading session
  const persistedProgressRef = useRef(persistedProgress);
  persistedProgressRef.current = persistedProgress;
  const wasAlreadyCompletedRef = useRef(
    persistedProgress >= MEANINGFUL_READING_CONFIG.completionThreshold
  );
  const latestProgressRef = useRef(progress);
  latestProgressRef.current = progress;
  const isShortNoteOverrideRef = useRef(providedIsShortNote);
  isShortNoteOverrideRef.current = providedIsShortNote;

  // Reset per-note session state whenever note changes
  useEffect(() => {
    activeDwellMsRef.current = 0;
    lastInteractionAtRef.current = Date.now();
    mountStabilizedRef.current = false;
    initialProgressRef.current = null;
    maxProgressRef.current = 0;
    scrollInteractionsRef.current = 0;
    sessionRecordedRef.current = false;
    wasAlreadyCompletedRef.current =
      persistedProgressRef.current >= MEANINGFUL_READING_CONFIG.completionThreshold;
  }, [noteId, slug]);

  // Sync baseline completion status if remote user data finishes hydrating while incomplete locally
  useEffect(() => {
    if (!isUserDataSyncing && persistedProgress >= MEANINGFUL_READING_CONFIG.completionThreshold) {
      if (scrollInteractionsRef.current === 0 && activeDwellMsRef.current < 5_000) {
        wasAlreadyCompletedRef.current = true;
      }
    }
  }, [isUserDataSyncing, persistedProgress]);

  // Track user interactions & active visible dwell time
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const markInteraction = () => {
      lastInteractionAtRef.current = Date.now();
    };

    const handleScroll = () => {
      markInteraction();
      if (mountStabilizedRef.current) {
        scrollInteractionsRef.current += 1;
      }
    };

    const stabilizeTimer = window.setTimeout(() => {
      mountStabilizedRef.current = true;
      initialProgressRef.current = latestProgressRef.current;
      maxProgressRef.current = latestProgressRef.current;
    }, 350);

    const interactionEvents = ['pointerdown', 'keydown', 'mousemove', 'touchstart', 'wheel'] as const;
    for (const evtName of interactionEvents) {
      window.addEventListener(evtName, markInteraction, { passive: true });
    }
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('visibilitychange', markInteraction);

    const tickInterval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastInteractionAtRef.current > MEANINGFUL_READING_CONFIG.idleTimeoutMs) {
        return;
      }

      activeDwellMsRef.current += 1000;

      if (sessionRecordedRef.current || !mountStabilizedRef.current) return;

      const overflowPx =
        document.documentElement.scrollHeight - window.innerHeight;
      const isShortNote =
        isShortNoteOverrideRef.current !== undefined
          ? isShortNoteOverrideRef.current
          : overflowPx <= MEANINGFUL_READING_CONFIG.shortNoteOverflowPx;

      const baseline = initialProgressRef.current ?? 0;
      const progressDelta = maxProgressRef.current - baseline;

      const qualified = isShortNote
        ? activeDwellMsRef.current >= MEANINGFUL_READING_CONFIG.minDwellMsShortNote
        : activeDwellMsRef.current >= MEANINGFUL_READING_CONFIG.minDwellMsScrollable &&
          (progressDelta >= MEANINGFUL_READING_CONFIG.minScrollDelta ||
            (scrollInteractionsRef.current >= 2 &&
              maxProgressRef.current >= MEANINGFUL_READING_CONFIG.minAbsoluteProgress));

      if (qualified) {
        sessionRecordedRef.current = true;
        void recordLearningActivityEvent({
          userId,
          noteId,
          slug,
          noteTitle,
          eventType: 'reading_session',
          isAuthenticated,
        });
      }
    }, 1000);

    return () => {
      window.clearTimeout(stabilizeTimer);
      window.clearInterval(tickInterval);
      for (const evtName of interactionEvents) {
        window.removeEventListener(evtName, markInteraction);
      }
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('visibilitychange', markInteraction);
    };
  }, [noteId, slug, noteTitle, userId, isAuthenticated]);

  // Track genuine transition from incomplete (< 0.9) to completed (>= 0.9)
  useEffect(() => {
    if (progress > maxProgressRef.current) {
      maxProgressRef.current = progress;
    }

    if (
      wasAlreadyCompletedRef.current ||
      !mountStabilizedRef.current ||
      progress < MEANINGFUL_READING_CONFIG.completionThreshold
    ) {
      return;
    }

    // Require genuine user engagement during this visit (prevents instant scroll restoration triggers)
    const hasGenuineEngagement =
      scrollInteractionsRef.current >= 1 || activeDwellMsRef.current >= 5_000;

    if (!hasGenuineEngagement) return;

    wasAlreadyCompletedRef.current = true;
    void recordLearningActivityEvent({
      userId,
      noteId,
      slug,
      noteTitle,
      eventType: 'note_completed',
      isAuthenticated,
    });
  }, [progress, noteId, slug, noteTitle, userId, isAuthenticated]);
}
