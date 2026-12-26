import { useContext, useEffect, useMemo, useState } from 'react';
import { AuthContext } from '@/context/AuthContext';
import { useRevision } from '@/context/RevisionContext';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import { msUntilNextLocalMidnight, toLocalDateKey, type LocalDateKey } from '@/lib/dateUtils';
import {
  buildActivityCalendar,
  type ActivityCalendarData,
  type ActivityPeriodSelection,
  type LearningActivityEvent,
} from '@/lib/learningActivity';
import {
  computeNeuralStreak,
  type NeuralStreakMetrics,
} from '@/lib/neuralStreak';
import {
  ensureReadingTrackingStartDate,
  fetchRemoteLearningActivityEvents,
  loadLocalLearningActivityEvents,
  loadLocalReadingTrackingStartDate,
  retryPendingLearningActivityEvents,
  subscribeLearningActivity,
} from '@/lib/supabase/learningActivityService';

export interface UseLearningActivityOptions {
  autoHydrate?: boolean;
}

export interface UseLearningActivityResult {
  calendar: ActivityCalendarData;
  neuralStreak: NeuralStreakMetrics;
  period: ActivityPeriodSelection;
  setPeriod: (period: ActivityPeriodSelection) => void;
  loading: boolean;
  events: LearningActivityEvent[];
  trackingStartedAt: LocalDateKey;
  completedReadingTodayNoteIds: ReadonlySet<string>;
}

export function useLearningActivity(
  options: UseLearningActivityOptions = {}
): UseLearningActivityResult {
  const { autoHydrate = true } = options;
  const auth = useContext(AuthContext);
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userId = auth?.user?.id ?? null;

  const { revisions } = useRevision();

  const [period, setPeriod] = useState<ActivityPeriodSelection>('rolling_12m');
  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey(Date.now()));
  const [events, setEvents] = useState<LearningActivityEvent[]>(() =>
    loadLocalLearningActivityEvents(userId)
  );
  const [trackingStartedAt, setTrackingStartedAt] = useState<LocalDateKey>(
    () => loadLocalReadingTrackingStartDate(userId) ?? toLocalDateKey(Date.now())
  );
  const [loading, setLoading] = useState<boolean>(false);

  // Refresh local cache on userId switch or live recorded events
  useEffect(() => {
    setEvents(loadLocalLearningActivityEvents(userId));
    setTrackingStartedAt(
      loadLocalReadingTrackingStartDate(userId) ?? toLocalDateKey(Date.now())
    );

    return subscribeLearningActivity(() => {
      setEvents(loadLocalLearningActivityEvents(userId));
      const localStart = loadLocalReadingTrackingStartDate(userId);
      if (localStart) setTrackingStartedAt(localStart);
    });
  }, [userId]);

  // Hydrate remote events and tracking start date when authenticated
  useEffect(() => {
    if (!autoHydrate || !isAuthenticated || !userId) return;

    let isMounted = true;
    setLoading(true);

    Promise.all([
      fetchRemoteLearningActivityEvents(userId),
      ensureReadingTrackingStartDate(userId),
    ])
      .then(([remoteEvents, startDate]) => {
        if (!isMounted) return;
        setEvents(remoteEvents);
        setTrackingStartedAt(startDate);
        return retryPendingLearningActivityEvents(userId);
      })
      .catch((err) => {
        logDiagnostic('warn', 'LEARNING_ACTIVITY_HYDRATION_SKIPPED', 'Learning activity hydration skipped; using local data.', {
          err,
          meta: { resourceType: 'learning_activity', operation: 'hydrate', fallbackUsed: true },
        });
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [autoHydrate, isAuthenticated, userId]);

  // Keep todayKey updated across local midnight
  useEffect(() => {
    const syncDate = () => {
      const next = toLocalDateKey(Date.now());
      setTodayKey((prev) => (prev === next ? prev : next));
    };

    const timer = window.setTimeout(syncDate, msUntilNextLocalMidnight(Date.now()));
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') syncDate();
    };

    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [todayKey]);

  const calendar = useMemo<ActivityCalendarData>(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    const nowAnchor =
      toLocalDateKey(Date.now()) === todayKey
        ? Date.now()
        : new Date(y, (m || 1) - 1, d || 1, 12, 0, 0).getTime();

    return buildActivityCalendar({
      revisions,
      events,
      readingTrackingStartedAt: trackingStartedAt,
      period,
      now: nowAnchor,
    });
  }, [revisions, events, trackingStartedAt, period, todayKey]);

  const neuralStreak = useMemo<NeuralStreakMetrics>(
    () =>
      computeNeuralStreak({
        revisions,
        events,
        todayKey,
      }),
    [revisions, events, todayKey]
  );

  const completedReadingTodayNoteIds = useMemo<ReadonlySet<string>>(() => {
    const set = new Set<string>();
    for (const evt of events) {
      if (evt.eventType === 'note_completed' && evt.activityDate === todayKey) {
        set.add(evt.noteId);
      }
    }
    return set;
  }, [events, todayKey]);

  return {
    calendar,
    neuralStreak,
    period,
    setPeriod,
    loading,
    events,
    trackingStartedAt,
    completedReadingTodayNoteIds,
  };
}
