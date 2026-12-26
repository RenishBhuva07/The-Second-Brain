import {
  addDaysToLocalDateKey,
  diffLocalDays,
  toLocalDateKey,
  type LocalDateKey,
} from './dateUtils.ts';
import {
  extractCanonicalActiveDateKeys,
  type LearningActivityEvent,
} from './learningActivity.ts';
import type { RevisionStore } from './revisionService.ts';

export const NEURAL_WEEKDAY_SHORT_LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

export type NeuralStreakStatus = 'active_today' | 'continue_today' | 'start_today';

export interface NeuralStreakDay {
  date: LocalDateKey;
  weekdayIndex: number; // 0 (Monday) .. 6 (Sunday)
  shortLabel: (typeof NEURAL_WEEKDAY_SHORT_LABELS)[number];
  active: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export interface NeuralStreakMetrics {
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
  status: NeuralStreakStatus;
  totalActiveDays: number;
  lastActiveDate: LocalDateKey | null;
  todayKey: LocalDateKey;
  currentWeekDays: NeuralStreakDay[];
}

function getUtcWeekday(dateKey: LocalDateKey): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
}

/**
 * Computes Neural Streak metrics directly from a canonical set of active
 * `YYYY-MM-DD` calendar dates and an explicit reference `todayKey`.
 */
export function computeNeuralStreakFromActiveDates(params: {
  activeDates: ReadonlySet<LocalDateKey>;
  todayKey: LocalDateKey;
}): NeuralStreakMetrics {
  const { activeDates, todayKey } = params;

  // Exclude any future or malformed dates defensively
  const validDates: LocalDateKey[] = [];
  for (const dateKey of activeDates) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey <= todayKey) {
      validDates.push(dateKey);
    }
  }
  validDates.sort();

  const validSet = new Set<LocalDateKey>(validDates);
  const activeToday = validSet.has(todayKey);
  const yesterdayKey = addDaysToLocalDateKey(todayKey, -1);

  // 1. Current streak: start at today if active, otherwise preserve from yesterday
  let currentStreak = 0;
  let cursor: LocalDateKey | null = activeToday
    ? todayKey
    : validSet.has(yesterdayKey)
      ? yesterdayKey
      : null;

  while (cursor !== null && validSet.has(cursor)) {
    currentStreak += 1;
    cursor = addDaysToLocalDateKey(cursor, -1);
  }

  // 2. Longest recorded streak across all canonical active dates
  let longestStreak = 0;
  let running = 0;
  let prevDate: LocalDateKey | null = null;

  for (const dateKey of validDates) {
    if (prevDate !== null && diffLocalDays(dateKey, prevDate) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
    prevDate = dateKey;
  }

  // 3. Fixed Monday-first current calendar week (Mo..Su)
  const todayWeekday = getUtcWeekday(todayKey); // 0=Sun..6=Sat
  const mondayOffset = (todayWeekday + 6) % 7; // 0=Mon..6=Sun
  const weekStartKey = addDaysToLocalDateKey(todayKey, -mondayOffset);
  const currentWeekDays: NeuralStreakDay[] = [];

  for (let i = 0; i < 7; i += 1) {
    const date = addDaysToLocalDateKey(weekStartKey, i);
    const isFuture = date > todayKey;
    const isToday = date === todayKey;
    currentWeekDays.push({
      date,
      weekdayIndex: i,
      shortLabel: NEURAL_WEEKDAY_SHORT_LABELS[i],
      active: !isFuture && validSet.has(date),
      isToday,
      isFuture,
    });
  }

  const status: NeuralStreakStatus = activeToday
    ? 'active_today'
    : currentStreak > 0
      ? 'continue_today'
      : 'start_today';

  return {
    currentStreak,
    longestStreak,
    activeToday,
    status,
    totalActiveDays: validDates.length,
    lastActiveDate: validDates.length > 0 ? validDates[validDates.length - 1] : null,
    todayKey,
    currentWeekDays,
  };
}

/**
 * Computes Neural Streak metrics from canonical Learning Activity events
 * and revision history using the shared daily aggregation pipeline.
 */
export function computeNeuralStreak(params: {
  revisions: RevisionStore;
  events: LearningActivityEvent[];
  now?: number;
  todayKey?: LocalDateKey;
  timeZone?: string;
}): NeuralStreakMetrics {
  const { revisions, events, now = Date.now(), timeZone } = params;
  const todayKey = params.todayKey ?? toLocalDateKey(now, timeZone);

  const activeDates = extractCanonicalActiveDateKeys({
    revisions,
    events,
    todayKey,
    timeZone,
  });

  return computeNeuralStreakFromActiveDates({
    activeDates,
    todayKey,
  });
}
