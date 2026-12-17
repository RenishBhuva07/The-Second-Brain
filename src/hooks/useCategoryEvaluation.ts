import { useContext, useEffect, useMemo, useState } from 'react';
import { useCategories } from '@/context/CategoryContext';
import { NotesContext } from '@/context/NotesContext';
import { UserDataContext } from '@/context/UserDataContext';
import { RevisionContext } from '@/context/RevisionContext';
import { msUntilNextLocalMidnight, toLocalDateKey } from '@/lib/dateUtils';
import {
  evaluateAllCategories,
  type CategoryEvaluation,
  type GlobalEvaluationSummary,
} from '@/lib/categoryEvaluation';

export interface UseCategoryEvaluationResult {
  categories: CategoryEvaluation[];
  bySlug: Map<string, CategoryEvaluation>;
  global: GlobalEvaluationSummary;
  isHydrated: boolean;
  isLoading: boolean;
}

/**
 * Reactive, single-source-of-truth hook for category and global learning evaluation.
 * Automatically recalculates across local midnight, tab resume, and state mutations.
 */
export function useCategoryEvaluation(): UseCategoryEvaluationResult {
  const { activeCategories } = useCategories();
  const notesCtx = useContext(NotesContext);
  const userDataCtx = useContext(UserDataContext);
  const revisionCtx = useContext(RevisionContext);

  const notes = useMemo(() => notesCtx?.notes ?? [], [notesCtx?.notes]);
  const notesLoading = notesCtx?.loading ?? false;
  const readingProgress = useMemo(
    () => userDataCtx?.readingProgress ?? {},
    [userDataCtx?.readingProgress]
  );
  const isUserDataHydrated = userDataCtx?.isHydrated ?? true;
  const learningStates = useMemo(
    () => revisionCtx?.learningStates ?? {},
    [revisionCtx?.learningStates]
  );
  const revisions = useMemo(
    () => revisionCtx?.revisions ?? {},
    [revisionCtx?.revisions]
  );
  const isLearningHydrated = revisionCtx?.isLearningHydrated ?? true;

  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey(Date.now()));
  const [clockTick, setClockTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const refreshClock = () => {
      const now = Date.now();
      setTodayKey(toLocalDateKey(now));
      setClockTick(now);
    };

    const timerId = window.setTimeout(
      refreshClock,
      Math.max(1000, msUntilNextLocalMidnight(Date.now()) + 150)
    );

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshClock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', refreshClock);

    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', refreshClock);
    };
  }, [todayKey]);

  const isHydrated = isUserDataHydrated && isLearningHydrated && !notesLoading;

  const evaluation = useMemo(() => {
    return evaluateAllCategories(activeCategories, notes, {
      readingProgress,
      learningStates,
      revisions,
      now: clockTick,
      todayKey,
    });
  }, [activeCategories, notes, readingProgress, learningStates, revisions, clockTick, todayKey]);

  const bySlug = useMemo(
    () => new Map(evaluation.categories.map((item) => [item.categorySlug, item])),
    [evaluation.categories]
  );

  return {
    categories: evaluation.categories,
    bySlug,
    global: evaluation.global,
    isHydrated,
    isLoading: !isHydrated,
  };
}
