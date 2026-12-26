import type { RevisionStore } from './revisionService.ts';
import {
  addDaysToLocalDateKey,
  diffLocalDays,
  toLocalDateKey,
  type LocalDateKey,
} from './dateUtils.ts';
import { slugToUUID } from './uuid.ts';
import {
  READING_IDLE_TIMEOUT_MS,
  READING_PROGRESS_THRESHOLDS,
  SHORT_NOTE_MIN_DWELL_MS,
  SHORT_NOTE_OVERFLOW_PX,
} from './readingProgress.ts';

export type ActivityIntensityLevel = 0 | 1 | 2 | 3 | 4;

/**
 * Centralized minimum calendar display date for the Learning Activity heatmap.
 * Controls visual calendar bounds only; does not alter reading_tracking_started_at
 * or underlying historical revision/activity records.
 */
export const LEARNING_ACTIVITY_MIN_DISPLAY_DATE: LocalDateKey = '2026-12-01';
export const LEARNING_ACTIVITY_INITIAL_END_DATE: LocalDateKey = '2027-11-30';

/**
 * Isolated configurable intensity thresholds for the 5-level heatmap.
 */
export const ACTIVITY_INTENSITY_THRESHOLDS = {
  level1Min: 1,
  level2Min: 2,
  level3Min: 4,
  level4Min: 7,
} as const;

/**
 * Thresholds for meaningful prospective reading & completion tracking.
 */
export const MEANINGFUL_READING_CONFIG = {
  minDwellMsScrollable: 20_000,
  minDwellMsShortNote: SHORT_NOTE_MIN_DWELL_MS,
  minScrollDelta: 0.12,
  minAbsoluteProgress: 0.2,
  idleTimeoutMs: READING_IDLE_TIMEOUT_MS,
  completionThreshold: READING_PROGRESS_THRESHOLDS.completedMin,
  shortNoteOverflowPx: SHORT_NOTE_OVERFLOW_PX,
} as const;

export type LearningActivityEventType =
  | 'reading_session'
  | 'note_completed'
  | 'topic_learned'
  | 'topic_revised'
  | 'note_created'
  | 'note_refactored';

export const LEARNING_ACTIVITY_EVENT_TYPES: readonly LearningActivityEventType[] = [
  'reading_session',
  'note_completed',
  'topic_learned',
  'topic_revised',
  'note_created',
  'note_refactored',
] as const;

const LEARNING_ACTIVITY_EVENT_TYPE_SET = new Set<string>(LEARNING_ACTIVITY_EVENT_TYPES);

export function isValidLearningActivityEventType(
  value: unknown
): value is LearningActivityEventType {
  return typeof value === 'string' && LEARNING_ACTIVITY_EVENT_TYPE_SET.has(value);
}

const VALID_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidLocalDateKey(value: unknown): value is LocalDateKey {
  if (typeof value !== 'string' || !VALID_DATE_KEY_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export interface LearningActivityEvent {
  id: string;
  noteId: string;
  slug: string;
  noteTitle?: string;
  eventType: LearningActivityEventType;
  activityDate: LocalDateKey;
  occurredAt: number;
}

export interface ActivityDayItem {
  id: string;
  kind: 'revision' | 'reading' | 'completion';
  noteId: string;
  slug: string;
  noteTitle?: string;
  occurredAt: number;
  remarks?: string;
  wasAlsoRead?: boolean;
}

export interface ActivityDaySummary {
  dateKey: LocalDateKey;
  totalActivities: number;
  readingCount: number;
  revisionCount: number;
  completionCount: number;
  learnedCount?: number;
  createdCount?: number;
  refactoredCount?: number;
  level: ActivityIntensityLevel;
  isFuture: boolean;
  hasFullTracking: boolean;
  isHistoryUnavailable: boolean;
  items: ActivityDayItem[];
}

export type ActivityPeriodSelection = 'rolling_12m' | number;

export interface ActivityMonthLabel {
  label: string;
  weekIndex: number;
}

export interface ActivityCalendarData {
  period: ActivityPeriodSelection;
  availableYears: number[];
  todayKey: LocalDateKey;
  startDateKey: LocalDateKey;
  endDateKey: LocalDateKey;
  minDisplayDateKey: LocalDateKey;
  isInitialDisplayWindow: boolean;
  isFullTwelveMonthWindow: boolean;
  readingTrackingStartedAt: LocalDateKey;
  weeks: Array<Array<ActivityDaySummary | null>>;
  monthLabels: ActivityMonthLabel[];
  totalActivities: number;
  activeDays: number;
  totalRevisions: number;
  totalReadings: number;
  totalCompletions: number;
}

export function getActivityIntensityLevel(totalActivities: number): ActivityIntensityLevel {
  if (totalActivities >= ACTIVITY_INTENSITY_THRESHOLDS.level4Min) return 4;
  if (totalActivities >= ACTIVITY_INTENSITY_THRESHOLDS.level3Min) return 3;
  if (totalActivities >= ACTIVITY_INTENSITY_THRESHOLDS.level2Min) return 2;
  if (totalActivities >= ACTIVITY_INTENSITY_THRESHOLDS.level1Min) return 1;
  return 0;
}

function getLocalWeekday(dateKey: LocalDateKey): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay(); // 0=Sun..6=Sat
}

function getMonthShortLabel(dateKey: LocalDateKey): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0).toLocaleDateString('en-US', {
    month: 'short',
  });
}

export function extractAvailableActivityYears(params: {
  revisions: RevisionStore;
  events: LearningActivityEvent[];
  minDisplayDate?: LocalDateKey;
  now?: number;
  timeZone?: string;
}): number[] {
  const {
    revisions,
    events,
    minDisplayDate = LEARNING_ACTIVITY_MIN_DISPLAY_DATE,
    now = Date.now(),
    timeZone,
  } = params;
  const currentYear = Number(toLocalDateKey(now, timeZone).slice(0, 4));
  const minYear = Number(minDisplayDate.slice(0, 4));
  const initialEndDate = addDaysToLocalDateKey(minDisplayDate, 364);
  const initialEndYear = Number(initialEndDate.slice(0, 4));
  const maxYear = Math.max(minYear, currentYear, initialEndYear);

  const years = new Set<number>();
  for (let year = minYear; year <= maxYear; year += 1) {
    years.add(year);
  }

  for (const records of Object.values(revisions)) {
    for (const record of records) {
      const year = Number(toLocalDateKey(record.revisedAt, timeZone).slice(0, 4));
      if (Number.isFinite(year) && year >= minYear && year <= maxYear) {
        years.add(year);
      }
    }
  }

  for (const event of events) {
    const year = Number(event.activityDate.slice(0, 4));
    if (Number.isFinite(year) && year >= minYear && year <= maxYear) {
      years.add(year);
    }
  }

  return Array.from(years).sort((a, b) => a - b);
}

interface DayBucket {
  readingByNoteId: Map<string, LearningActivityEvent>;
  completionByNoteId: Map<string, LearningActivityEvent>;
  learnedByNoteId: Map<string, LearningActivityEvent>;
  revisedByNoteId: Map<string, LearningActivityEvent>;
  createdByNoteId: Map<string, LearningActivityEvent>;
  refactoredByNoteId: Map<string, LearningActivityEvent>;
  revisions: ActivityDayItem[];
}

/**
 * Shared canonical daily activity aggregation over all valid Learning Activity
 * events and revision history up to `todayKey`. Used by both the Learning Activity
 * heatmap and Neural Streak so they share a single source of truth.
 */
export function buildCanonicalActivityBuckets(params: {
  revisions: RevisionStore;
  events: LearningActivityEvent[];
  todayKey: LocalDateKey;
  timeZone?: string;
}): Map<LocalDateKey, DayBucket> {
  const { revisions, events, todayKey, timeZone } = params;
  const buckets = new Map<LocalDateKey, DayBucket>();

  const ensureBucket = (dateKey: LocalDateKey): DayBucket => {
    let b = buckets.get(dateKey);
    if (!b) {
      b = {
        readingByNoteId: new Map(),
        completionByNoteId: new Map(),
        learnedByNoteId: new Map(),
        revisedByNoteId: new Map(),
        createdByNoteId: new Map(),
        refactoredByNoteId: new Map(),
        revisions: [],
      };
      buckets.set(dateKey, b);
    }
    return b;
  };

  for (const event of events) {
    if (!event.noteId || !isValidLocalDateKey(event.activityDate)) continue;
    if (!isValidLearningActivityEventType(event.eventType)) continue;
    if (event.activityDate > todayKey) continue; // Future dates never qualify
    const bucket = ensureBucket(event.activityDate);

    if (event.eventType === 'reading_session') {
      if (!bucket.readingByNoteId.has(event.noteId)) {
        bucket.readingByNoteId.set(event.noteId, event);
      }
    } else if (event.eventType === 'note_completed') {
      if (!bucket.completionByNoteId.has(event.noteId)) {
        bucket.completionByNoteId.set(event.noteId, event);
      }
    } else if (event.eventType === 'topic_learned') {
      if (!bucket.learnedByNoteId.has(event.noteId)) {
        bucket.learnedByNoteId.set(event.noteId, event);
      }
    } else if (event.eventType === 'topic_revised') {
      if (!bucket.revisedByNoteId.has(event.noteId)) {
        bucket.revisedByNoteId.set(event.noteId, event);
      }
    } else if (event.eventType === 'note_created') {
      if (!bucket.createdByNoteId.has(event.noteId)) {
        bucket.createdByNoteId.set(event.noteId, event);
      }
    } else if (event.eventType === 'note_refactored') {
      if (!bucket.refactoredByNoteId.has(event.noteId)) {
        bucket.refactoredByNoteId.set(event.noteId, event);
      }
    }
  }

  for (const [slug, records] of Object.entries(revisions)) {
    if (!records || records.length === 0) continue;
    for (const record of records) {
      if (typeof record.revisedAt !== 'number' || !Number.isFinite(record.revisedAt)) continue;
      const dateKey = toLocalDateKey(record.revisedAt, timeZone);
      if (!isValidLocalDateKey(dateKey) || dateKey > todayKey) continue;
      const bucket = ensureBucket(dateKey);
      bucket.revisions.push({
        id: record.id,
        kind: 'revision',
        noteId: record.noteId ?? slugToUUID(slug),
        slug,
        occurredAt: record.revisedAt,
        remarks: record.remarks,
      });
    }
  }

  return buckets;
}

/**
 * Extracts the canonical set of active `YYYY-MM-DD` calendar dates across all
 * qualifying Learning Activity event types and revision history.
 */
export function extractCanonicalActiveDateKeys(params: {
  revisions: RevisionStore;
  events: LearningActivityEvent[];
  todayKey: LocalDateKey;
  timeZone?: string;
}): Set<LocalDateKey> {
  const buckets = buildCanonicalActivityBuckets(params);
  const activeDates = new Set<LocalDateKey>();

  for (const [dateKey, bucket] of buckets.entries()) {
    const hasActivity =
      bucket.readingByNoteId.size > 0 ||
      bucket.completionByNoteId.size > 0 ||
      bucket.learnedByNoteId.size > 0 ||
      bucket.revisedByNoteId.size > 0 ||
      bucket.createdByNoteId.size > 0 ||
      bucket.refactoredByNoteId.size > 0 ||
      bucket.revisions.length > 0;

    if (hasActivity) {
      activeDates.add(dateKey);
    }
  }

  return activeDates;
}

export interface VisibleCalendarSlice {
  weeks: Array<Array<ActivityDaySummary | null>>;
  monthLabels: ActivityMonthLabel[];
  startWeekIndex: number;
  endWeekIndex: number;
  visibleStartDateKey: LocalDateKey;
  visibleEndDateKey: LocalDateKey;
  isTruncated: boolean;
}

export const HEATMAP_LAYOUT_CONSTANTS = {
  cellSizePx: 10,
  cellGapPx: 3,
  weekdayAxisWidthPx: 30, // 24px label column + 6px gap
  rightLabelAllowancePx: 14, // prevents clipping final month label / hover ring
} as const;

/**
 * Computes how many complete weekly columns fit cleanly in `containerWidthPx`
 * without shrinking cells or causing horizontal overflow.
 */
export function computeFittingWeekCount(containerWidthPx: number): number {
  if (!Number.isFinite(containerWidthPx) || containerWidthPx <= 0) {
    return 12;
  }
  const { cellSizePx, cellGapPx, weekdayAxisWidthPx, rightLabelAllowancePx } =
    HEATMAP_LAYOUT_CONSTANTS;
  const availableForWeeks =
    containerWidthPx - weekdayAxisWidthPx - rightLabelAllowancePx;
  if (availableForWeeks <= cellSizePx) return 1;
  return Math.max(
    1,
    Math.floor((availableForWeeks + cellGapPx) / (cellSizePx + cellGapPx))
  );
}

/**
 * Computes month labels over an arbitrary week slice so labels stay aligned
 * with the visible columns and never clip at the left/right edges.
 */
function computeMonthLabelsForWeeks(
  weeks: Array<Array<ActivityDaySummary | null>>
): ActivityMonthLabel[] {
  const monthLabels: ActivityMonthLabel[] = [];
  let lastLabeledMonth = '';

  for (let w = 0; w < weeks.length; w++) {
    const week = weeks[w];
    const firstDayInWeek = week.find((cell) => cell !== null)?.dateKey ?? null;
    const monthProbe =
      week.find((cell) => cell !== null && cell.dateKey.endsWith('-01'))?.dateKey ??
      firstDayInWeek;

    if (!monthProbe) continue;

    const monthKey = monthProbe.slice(0, 7);
    if (monthKey !== lastLabeledMonth) {
      const isPartialFirstWeek =
        w === 0 &&
        firstDayInWeek !== null &&
        Number(firstDayInWeek.slice(8, 10)) > 20;
      if (!isPartialFirstWeek) {
        monthLabels.push({
          label: getMonthShortLabel(monthProbe),
          weekIndex: w,
        });
      }
      lastLabeledMonth = monthKey;
    }
  }

  return monthLabels;
}

/**
 * Slices a complete calendar into the visible weekly columns that fit `maxWeeks`
 * while preserving the initial start date when today is within range, and sliding
 * forward as needed so today's cell always remains visible.
 */
export function sliceVisibleCalendarWeeks(
  calendar: ActivityCalendarData,
  maxWeeks: number
): VisibleCalendarSlice {
  const totalWeeks = calendar.weeks.length;
  if (totalWeeks === 0) {
    return {
      weeks: [],
      monthLabels: [],
      startWeekIndex: 0,
      endWeekIndex: 0,
      visibleStartDateKey: calendar.startDateKey,
      visibleEndDateKey: calendar.endDateKey,
      isTruncated: false,
    };
  }

  const visibleCount = Math.min(totalWeeks, Math.max(1, maxWeeks));
  if (visibleCount >= totalWeeks) {
    return {
      weeks: calendar.weeks,
      monthLabels: calendar.monthLabels,
      startWeekIndex: 0,
      endWeekIndex: totalWeeks,
      visibleStartDateKey: calendar.startDateKey,
      visibleEndDateKey: calendar.endDateKey,
      isTruncated: false,
    };
  }

  const todayWeekIndex = calendar.weeks.findIndex((week) =>
    week.some((day) => day?.dateKey === calendar.todayKey)
  );

  let startWeekIndex = 0;
  let endWeekIndex = visibleCount;

  if (todayWeekIndex >= 0) {
    if (todayWeekIndex >= visibleCount) {
      endWeekIndex = Math.min(totalWeeks, todayWeekIndex + 1);
      startWeekIndex = Math.max(0, endWeekIndex - visibleCount);
    }
  } else if (calendar.todayKey > calendar.endDateKey) {
    // Viewing a completed past year: show the trailing weeks of that year
    endWeekIndex = totalWeeks;
    startWeekIndex = Math.max(0, totalWeeks - visibleCount);
  }

  const slicedWeeks = calendar.weeks.slice(startWeekIndex, endWeekIndex);
  const monthLabels = computeMonthLabelsForWeeks(slicedWeeks);

  const flatVisible = slicedWeeks
    .flat()
    .filter((d): d is ActivityDaySummary => d !== null);
  const visibleStartDateKey =
    flatVisible.length > 0 ? flatVisible[0].dateKey : calendar.startDateKey;
  const visibleEndDateKey =
    flatVisible.length > 0
      ? flatVisible[flatVisible.length - 1].dateKey
      : calendar.endDateKey;

  return {
    weeks: slicedWeeks,
    monthLabels,
    startWeekIndex,
    endWeekIndex,
    visibleStartDateKey,
    visibleEndDateKey,
    isTruncated: true,
  };
}

export function buildActivityCalendar(params: {
  revisions: RevisionStore;
  events: LearningActivityEvent[];
  readingTrackingStartedAt?: LocalDateKey | null;
  minDisplayDate?: LocalDateKey;
  period?: ActivityPeriodSelection;
  now?: number;
  timeZone?: string;
}): ActivityCalendarData {
  const {
    revisions,
    events,
    readingTrackingStartedAt,
    minDisplayDate = LEARNING_ACTIVITY_MIN_DISPLAY_DATE,
    period = 'rolling_12m',
    now = Date.now(),
    timeZone,
  } = params;

  const todayKey = toLocalDateKey(now, timeZone);
  const effectiveTrackingStart =
    readingTrackingStartedAt && readingTrackingStartedAt <= todayKey
      ? readingTrackingStartedAt
      : todayKey;

  const availableYears = extractAvailableActivityYears({
    revisions,
    events,
    minDisplayDate,
    now,
    timeZone,
  });

  // Initial 12-month window runs fixed from minDisplayDate through initialEndDate (365 days).
  // Once todayKey passes initialEndDate, continue with the rolling 12-month window.
  const initialEndDate = addDaysToLocalDateKey(minDisplayDate, 364);
  const isInitialDisplayWindow = todayKey <= initialEndDate;
  const spanSinceMinDays = diffLocalDays(todayKey, minDisplayDate) + 1;
  const isFullTwelveMonthWindow = spanSinceMinDays >= 365;

  // Determine window start and end keys, clamped to >= minDisplayDate
  let windowStartKey: LocalDateKey;
  let windowEndKey: LocalDateKey;

  if (period === 'rolling_12m') {
    if (isInitialDisplayWindow) {
      windowStartKey = minDisplayDate;
      windowEndKey = initialEndDate;
    } else {
      windowEndKey = todayKey;
      const rawStart = addDaysToLocalDateKey(windowEndKey, -364);
      const startWeekday = getLocalWeekday(rawStart);
      const alignedRollingStart = addDaysToLocalDateKey(rawStart, -startWeekday);
      windowStartKey =
        alignedRollingStart < minDisplayDate ? minDisplayDate : alignedRollingStart;
    }
  } else {
    const year = period;
    const yearStart: LocalDateKey = `${year}-01-01`;
    windowStartKey = yearStart < minDisplayDate ? minDisplayDate : yearStart;
    windowEndKey = `${year}-12-31`;
  }

  // Bucket events by local calendar date, ignoring future dates strictly
  const buckets = buildCanonicalActivityBuckets({
    revisions,
    events,
    todayKey,
    timeZone,
  });

  const buildDaySummary = (dateKey: LocalDateKey): ActivityDaySummary => {
    const isFuture = dateKey > todayKey;
    const hasFullTracking = !isFuture && dateKey >= effectiveTrackingStart;

    if (isFuture) {
      return {
        dateKey,
        totalActivities: 0,
        readingCount: 0,
        revisionCount: 0,
        completionCount: 0,
        level: 0,
        isFuture: true,
        hasFullTracking: false,
        isHistoryUnavailable: false,
        items: [],
      };
    }

    const bucket = buckets.get(dateKey);
    if (!bucket) {
      return {
        dateKey,
        totalActivities: 0,
        readingCount: 0,
        revisionCount: 0,
        completionCount: 0,
        level: 0,
        isFuture: false,
        hasFullTracking,
        isHistoryUnavailable: !hasFullTracking,
        items: [],
      };
    }

    const items: ActivityDayItem[] = [];
    const readingAndCompletionNoteIds = new Set<string>([
      ...bucket.readingByNoteId.keys(),
      ...bucket.completionByNoteId.keys(),
    ]);

    for (const noteId of readingAndCompletionNoteIds) {
      const readEvt = bucket.readingByNoteId.get(noteId);
      const compEvt = bucket.completionByNoteId.get(noteId);

      if (compEvt) {
        items.push({
          id: compEvt.id,
          kind: 'completion',
          noteId,
          slug: compEvt.slug,
          noteTitle: compEvt.noteTitle ?? readEvt?.noteTitle,
          occurredAt: compEvt.occurredAt,
          wasAlsoRead: Boolean(readEvt),
        });
      } else if (readEvt) {
        items.push({
          id: readEvt.id,
          kind: 'reading',
          noteId,
          slug: readEvt.slug,
          noteTitle: readEvt.noteTitle,
          occurredAt: readEvt.occurredAt,
        });
      }
    }

    for (const rev of bucket.revisions) {
      items.push(rev);
    }

    items.sort((a, b) => b.occurredAt - a.occurredAt);

    const readingCount = bucket.readingByNoteId.size;
    const completionCount = bucket.completionByNoteId.size;
    const learnedCount = bucket.learnedByNoteId.size;
    const createdCount = bucket.createdByNoteId.size;
    const refactoredCount = bucket.refactoredByNoteId.size;
    const revisionCount = bucket.revisions.length;
    // Deduplicate reading + completion for the same note on the same day
    const totalActivities =
      readingAndCompletionNoteIds.size +
      revisionCount +
      learnedCount +
      createdCount +
      refactoredCount;

    return {
      dateKey,
      totalActivities,
      readingCount,
      revisionCount,
      completionCount,
      learnedCount,
      createdCount,
      refactoredCount,
      level: getActivityIntensityLevel(totalActivities),
      isFuture: false,
      hasFullTracking,
      isHistoryUnavailable: !hasFullTracking && totalActivities === 0,
      items,
    };
  };

  // Build weekly grid aligned Sunday..Saturday
  const gridStartKey = addDaysToLocalDateKey(
    windowStartKey,
    -getLocalWeekday(windowStartKey)
  );
  const endWeekday = getLocalWeekday(windowEndKey);
  const gridEndKey = addDaysToLocalDateKey(windowEndKey, 6 - endWeekday);
  const totalDays = diffLocalDays(gridEndKey, gridStartKey) + 1;
  const totalWeeks = Math.ceil(totalDays / 7);

  const weeks: Array<Array<ActivityDaySummary | null>> = [];
  const monthLabels: ActivityMonthLabel[] = [];
  let lastLabeledMonth = '';

  let totalActivities = 0;
  let activeDays = 0;
  let totalRevisions = 0;
  let totalReadings = 0;
  let totalCompletions = 0;

  for (let w = 0; w < totalWeeks; w++) {
    const week: Array<ActivityDaySummary | null> = [];
    let firstInWindowDateInWeek: LocalDateKey | null = null;

    for (let d = 0; d < 7; d++) {
      const dateKey = addDaysToLocalDateKey(gridStartKey, w * 7 + d);
      if (dateKey < windowStartKey || dateKey > windowEndKey) {
        week.push(null);
        continue;
      }

      if (!firstInWindowDateInWeek) {
        firstInWindowDateInWeek = dateKey;
      }

      const summary = buildDaySummary(dateKey);
      week.push(summary);

      if (!summary.isFuture) {
        totalActivities += summary.totalActivities;
        totalRevisions += summary.revisionCount;
        totalReadings += summary.readingCount;
        totalCompletions += summary.completionCount;
        if (summary.totalActivities > 0) {
          activeDays += 1;
        }
      }
    }

    weeks.push(week);

    // Add month label when month starts in this week (prefer day 1 or first week of month)
    const monthProbe =
      week.find((cell) => cell !== null && cell.dateKey.endsWith('-01'))?.dateKey ??
      firstInWindowDateInWeek;

    if (monthProbe) {
      const monthKey = monthProbe.slice(0, 7);
      if (monthKey !== lastLabeledMonth) {
        const label = getMonthShortLabel(monthProbe);
        // Avoid crowded label on column 0 if only 1-2 days of that month appear before the 1st
        const isPartialFirstWeek =
          w === 0 &&
          firstInWindowDateInWeek !== null &&
          Number(firstInWindowDateInWeek.slice(8, 10)) > 20;
        if (!isPartialFirstWeek) {
          monthLabels.push({ label, weekIndex: w });
        }
        lastLabeledMonth = monthKey;
      }
    }
  }

  return {
    period,
    availableYears,
    todayKey,
    startDateKey: windowStartKey,
    endDateKey: windowEndKey,
    minDisplayDateKey: minDisplayDate,
    isInitialDisplayWindow,
    isFullTwelveMonthWindow,
    readingTrackingStartedAt: effectiveTrackingStart,
    weeks,
    monthLabels,
    totalActivities,
    activeDays,
    totalRevisions,
    totalReadings,
    totalCompletions,
  };
}
