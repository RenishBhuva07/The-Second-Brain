import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { useNotes } from '@/context/NotesContext';
import { useRevision } from '@/context/RevisionContext';
import { useUserData } from '@/context/UserDataContext';
import { msUntilNextLocalMidnight, toLocalDateKey } from '@/lib/dateUtils';
import {
  loadLocalLearningActivityEvents,
  subscribeLearningActivity,
} from '@/lib/supabase/learningActivityService';
import {
  buildTodaysFocusPlan,
  DEFAULT_TODAYS_FOCUS_LIMIT,
  type TodaysFocusPlan,
} from '@/lib/todaysFocus';
import type { Note } from '@/types/content';

export interface UseTodaysFocusOptions {
  limit?: number;
  completedReadingTodayNoteIds?: ReadonlySet<string>;
}

export interface UseTodaysFocusResult {
  plan: TodaysFocusPlan;
  loading: boolean;
  error: string | null;
  pendingRevisionNoteIds: ReadonlySet<string>;
  markFocusItemRevised: (note: Note) => Promise<boolean>;
}

export function useTodaysFocus(options: UseTodaysFocusOptions = {}): UseTodaysFocusResult {
  const { limit = DEFAULT_TODAYS_FOCUS_LIMIT, completedReadingTodayNoteIds } = options;
  const auth = useContext(AuthContext);
  const userId = auth?.user?.id ?? null;
  const { notes, loading: notesLoading } = useNotes();
  const { revisions, learningStates, markAsRevised, isSyncing: revisionsSyncing } = useRevision();
  const { recent, readingProgress, isSyncing: userDataSyncing } = useUserData();

  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey(Date.now()));
  const [activityNonce, setActivityNonce] = useState(0);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const pendingRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return subscribeLearningActivity(() => {
      setActivityNonce((n) => n + 1);
    });
  }, []);

  const derivedCompletedTodayIds = useMemo<ReadonlySet<string>>(() => {
    if (completedReadingTodayNoteIds) return completedReadingTodayNoteIds;
    void activityNonce;
    const events = loadLocalLearningActivityEvents(userId);
    const ids = new Set<string>();
    for (const evt of events) {
      if (evt.eventType === 'note_completed' && evt.activityDate === todayKey) {
        ids.add(evt.noteId);
      }
    }
    return ids;
  }, [completedReadingTodayNoteIds, userId, todayKey, activityNonce]);

  // Automatically detect local calendar date rollover without requiring a page refresh
  useEffect(() => {
    const syncDateKey = () => {
      const nextKey = toLocalDateKey(Date.now());
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
    };

    const scheduleMidnightTimer = () => {
      const delay = msUntilNextLocalMidnight(Date.now());
      return window.setTimeout(() => {
        syncDateKey();
      }, delay);
    };

    let timerId = scheduleMidnightTimer();

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      syncDateKey();
      window.clearTimeout(timerId);
      timerId = scheduleMidnightTimer();
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [todayKey]);

  const { plan, computeError } = useMemo<{
    plan: TodaysFocusPlan;
    computeError: string | null;
  }>(() => {
    try {
      // Anchor `now` to the tracked local date key when computing
      const [y, m, d] = todayKey.split('-').map(Number);
      const nowForToday =
        toLocalDateKey(Date.now()) === todayKey
          ? Date.now()
          : new Date(y, (m || 1) - 1, d || 1, 12, 0, 0).getTime();

      return {
        plan: buildTodaysFocusPlan({
          learnedNoteIds: new Set(Object.keys(learningStates)),
          notes,
          revisions,
          recent,
          readingProgress,
          completedReadingTodayNoteIds: derivedCompletedTodayIds,
          now: nowForToday,
          limit,
        }),
        computeError: null,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to calculate daily focus plan.';
      return {
        plan: {
          todayKey,
          subtitle: 'Unable to load daily focus right now.',
          status: 'empty',
          items: [],
          overdueRevisions: [],
          dueTodayRevisions: [],
          unfinishedNotes: [],
          recommendedNote: null,
          completedToday: [],
          primaryActionItem: null,
          summary: {
            overdueCount: 0,
            dueTodayCount: 0,
            unfinishedCount: 0,
            completedTodayCount: 0,
            hasRecommended: false,
          },
        },
        computeError: message,
      };
    }
  }, [notes, revisions, recent, readingProgress, derivedCompletedTodayIds, todayKey, limit]);

  const markFocusItemRevised = useCallback(
    async (note: Note): Promise<boolean> => {
      if (!note?.id || !note?.meta?.slug) return false;
      // Guard against duplicate revision submissions while one is in flight
      if (pendingRef.current.has(note.id)) {
        return false;
      }

      pendingRef.current.add(note.id);
      setPendingIds(new Set(pendingRef.current));
      setMutationError(null);

      try {
        await markAsRevised(note.meta.slug, undefined, note.id);
        return true;
      } catch (err) {
        setMutationError(
          err instanceof Error ? err.message : 'Failed to record revision session.'
        );
        return false;
      } finally {
        pendingRef.current.delete(note.id);
        setPendingIds(new Set(pendingRef.current));
      }
    },
    [markAsRevised]
  );

  const loading =
    Boolean(notesLoading && notes.length === 0) ||
    Boolean((revisionsSyncing || userDataSyncing) && notes.length === 0);

  return {
    plan,
    loading,
    error: mutationError ?? computeError,
    pendingRevisionNoteIds: pendingIds,
    markFocusItemRevised,
  };
}
