import test from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, value);
  },
  removeItem: (key: string) => {
    storage.delete(key);
  },
  clear: () => {
    storage.clear();
  },
};

(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { localStorage: unknown }).localStorage = mockLocalStorage;

import {
  ACTIVITY_INTENSITY_THRESHOLDS,
  LEARNING_ACTIVITY_INITIAL_END_DATE,
  LEARNING_ACTIVITY_MIN_DISPLAY_DATE,
  buildActivityCalendar,
  computeFittingWeekCount,
  extractAvailableActivityYears,
  getActivityIntensityLevel,
  sliceVisibleCalendarWeeks,
  type LearningActivityEvent,
} from '../src/lib/learningActivity.ts';
import {
  ensureReadingTrackingStartDate,
  loadLocalLearningActivityEvents,
  loadPendingActivityQueue,
  recordLearningActivityEvent,
  retryPendingLearningActivityEvents,
} from '../src/lib/supabase/learningActivityService.ts';
import { computeLearningStreak, type RevisionStore } from '../src/lib/revisionService.ts';
import { slugToUUID } from '../src/lib/uuid.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';

const NOW = new Date(2026, 11, 1, 15, 0, 0).getTime(); // 2026-12-01 local

function findDay(calendar: ReturnType<typeof buildActivityCalendar>, dateKey: string) {
  for (const week of calendar.weeks) {
    for (const day of week) {
      if (day?.dateKey === dateKey) return day;
    }
  }
  return null;
}

test('Intensity thresholds map counts to levels 0-4 accurately', () => {
  assert.equal(ACTIVITY_INTENSITY_THRESHOLDS.level1Min, 1);
  assert.equal(getActivityIntensityLevel(0), 0);
  assert.equal(getActivityIntensityLevel(1), 1);
  assert.equal(getActivityIntensityLevel(2), 2);
  assert.equal(getActivityIntensityLevel(3), 2);
  assert.equal(getActivityIntensityLevel(4), 3);
  assert.equal(getActivityIntensityLevel(6), 3);
  assert.equal(getActivityIntensityLevel(7), 4);
  assert.equal(getActivityIntensityLevel(12), 4);
});

test('Deduplicates reading + completion for same note on same day while counting revisions independently', () => {
  const noteAId = slugToUUID('js-closures');
  const noteBId = slugToUUID('react-hooks');

  const events: LearningActivityEvent[] = [
    {
      id: 'e1',
      noteId: noteAId,
      slug: 'js-closures',
      noteTitle: 'JavaScript Closures',
      eventType: 'reading_session',
      activityDate: '2026-12-01',
      occurredAt: NOW - 60_000,
    },
    {
      id: 'e2',
      noteId: noteAId,
      slug: 'js-closures',
      noteTitle: 'JavaScript Closures',
      eventType: 'note_completed',
      activityDate: '2026-12-01',
      occurredAt: NOW - 30_000,
    },
    // Duplicate reading_session on same note/date should not double count
    {
      id: 'e3',
      noteId: noteAId,
      slug: 'js-closures',
      noteTitle: 'JavaScript Closures',
      eventType: 'reading_session',
      activityDate: '2026-12-01',
      occurredAt: NOW - 10_000,
    },
  ];

  const revisions: RevisionStore = {
    'js-closures': [{ id: 'rev-1', topicSlug: 'js-closures', revisedAt: NOW - 5_000, noteId: noteAId }],
    'react-hooks': [{ id: 'rev-2', topicSlug: 'react-hooks', revisedAt: NOW - 4_000, noteId: noteBId }],
  };

  const calendar = buildActivityCalendar({
    revisions,
    events,
    readingTrackingStartedAt: '2026-12-01',
    period: 'rolling_12m',
    now: NOW,
  });

  const today = findDay(calendar, '2026-12-01');
  assert.ok(today);
  // 1 deduplicated reading+completion for noteA + 2 revisions = 3 total activities
  assert.equal(today.totalActivities, 3);
  assert.equal(today.readingCount, 1);
  assert.equal(today.completionCount, 1);
  assert.equal(today.revisionCount, 2);
  assert.equal(today.level, 2);
  assert.equal(today.hasFullTracking, true);
  assert.equal(today.isHistoryUnavailable, false);
});

test('Distinguishes pre-tracking historical revision days from verified zero-activity days and blocks future dates', () => {
  const revisions: RevisionStore = {
    'old-rev': [
      {
        id: 'rev-old',
        topicSlug: 'old-rev',
        revisedAt: new Date(2026, 10, 10, 12, 0, 0).getTime(),
      },
    ],
  };

  const futureEvent: LearningActivityEvent = {
    id: 'e-future',
    noteId: slugToUUID('future-note'),
    slug: 'future-note',
    eventType: 'reading_session',
    activityDate: '2026-12-10',
    occurredAt: NOW + 9 * 86_400_000,
  };

  const calendar = buildActivityCalendar({
    revisions,
    events: [futureEvent],
    readingTrackingStartedAt: '2026-11-25',
    minDisplayDate: '2026-11-01',
    period: 2026,
    now: NOW,
  });

  // Pre-tracking day with NO revision -> unavailable history
  const preTrackingEmpty = findDay(calendar, '2026-11-05');
  assert.ok(preTrackingEmpty);
  assert.equal(preTrackingEmpty.isHistoryUnavailable, true);
  assert.equal(preTrackingEmpty.hasFullTracking, false);
  assert.equal(preTrackingEmpty.totalActivities, 0);

  // Pre-tracking day WITH historical revision -> preserved and shown
  const preTrackingRev = findDay(calendar, '2026-11-10');
  assert.ok(preTrackingRev);
  assert.equal(preTrackingRev.isHistoryUnavailable, false);
  assert.equal(preTrackingRev.hasFullTracking, false);
  assert.equal(preTrackingRev.revisionCount, 1);
  assert.equal(preTrackingRev.totalActivities, 1);

  // Post-tracking day with 0 activities -> verified inactive day
  const postTrackingEmpty = findDay(calendar, '2026-11-26');
  assert.ok(postTrackingEmpty);
  assert.equal(postTrackingEmpty.isHistoryUnavailable, false);
  assert.equal(postTrackingEmpty.hasFullTracking, true);
  assert.equal(postTrackingEmpty.totalActivities, 0);

  // Future date -> never displays activity
  const futureDay = findDay(calendar, '2026-12-10');
  assert.ok(futureDay);
  assert.equal(futureDay.isFuture, true);
  assert.equal(futureDay.totalActivities, 0);
  assert.equal(futureDay.level, 0);
});

test('User-scoped local caches, offline queue isolation, and idempotent retry work without cross-user leakage', async () => {
  mockLocalStorage.clear();

  const noteId = slugToUUID('ts-generics');
  const upserts: Array<{ table: string; payload: unknown; options: unknown }> = [];
  let failRemote = true;

  const mockClient = {
    from(table: string) {
      return {
        upsert(payload: unknown, options: unknown) {
          upserts.push({ table, payload, options });
          if (failRemote) {
            return Promise.resolve({ error: { code: '503', message: 'Network error' } });
          }
          return Promise.resolve({ error: null });
        },
        select() {
          return {
            eq() {
              return {
                maybeSingle() {
                  return Promise.resolve({
                    data: { reading_tracking_started_at: '2026-11-28' },
                    error: null,
                  });
                },
              };
            },
          };
        },
      };
    },
  } as unknown as SupabaseClient<Database>;

  const res1 = await recordLearningActivityEvent({
    userId: 'user-A',
    noteId,
    slug: 'ts-generics',
    noteTitle: 'TypeScript Generics',
    eventType: 'reading_session',
    occurredAt: NOW,
    isAuthenticated: true,
    client: mockClient,
  });
  assert.equal(res1.recorded, true);

  // Duplicate on same day/user/note/type is prevented locally
  const resDup = await recordLearningActivityEvent({
    userId: 'user-A',
    noteId,
    slug: 'ts-generics',
    noteTitle: 'TypeScript Generics',
    eventType: 'reading_session',
    occurredAt: NOW + 5000,
    isAuthenticated: true,
    client: mockClient,
  });
  assert.equal(resDup.recorded, false);

  // User B cache and queue remain completely isolated
  assert.equal(loadLocalLearningActivityEvents('user-A').length, 1);
  assert.equal(loadLocalLearningActivityEvents('user-B').length, 0);
  assert.equal(loadPendingActivityQueue('user-A').length, 1);
  assert.equal(loadPendingActivityQueue('user-B').length, 0);

  // Check Supabase upsert conflict target uses user_id,note_id,activity_date,event_type
  assert.deepEqual(upserts[0].options, {
    onConflict: 'user_id,note_id,activity_date,event_type',
    ignoreDuplicates: true,
  });

  // Simulate back online & retry
  failRemote = false;
  await retryPendingLearningActivityEvents('user-A', mockClient);
  assert.equal(loadPendingActivityQueue('user-A').length, 0);

  // Ensure explicit tracking start date loads from user_settings
  const startDate = await ensureReadingTrackingStartDate('user-A', mockClient, NOW);
  assert.equal(startDate, '2026-11-28');
});

test('ensureReadingTrackingStartDate initializes new users with Arctic Rebel and preserves existing/concurrent settings', async () => {
  const freshStorage = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => freshStorage.get(k) ?? null,
      setItem: (k: string, v: string) => freshStorage.set(k, String(v)),
      removeItem: (k: string) => freshStorage.delete(k),
    },
  };

  try {
    // 1. Brand-new user (no user_settings row): inserts with color_scheme: 'arctic' and ignoreDuplicates: true
    let row: Record<string, unknown> | null = null;
    const upsertCalls: Array<{ payload: Record<string, unknown>; options: unknown }> = [];
    const updateCalls: Array<{ payload: Record<string, unknown>; isNullCheck: string | null }> = [];

    const makeClient = (onBeforeUpsert?: () => void) =>
      ({
        from() {
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle() {
                      return Promise.resolve({ data: row, error: null });
                    },
                  };
                },
              };
            },
            upsert(payload: Record<string, unknown>, options: { ignoreDuplicates?: boolean }) {
              if (onBeforeUpsert) onBeforeUpsert();
              upsertCalls.push({ payload, options });
              let inserted: Record<string, unknown> | null = null;
              if (!row) {
                row = { ...payload };
                inserted = { ...row };
              } else if (!options?.ignoreDuplicates) {
                row = { ...row, ...payload };
                inserted = { ...row };
              }
              return {
                select() {
                  return {
                    maybeSingle() {
                      return Promise.resolve({ data: inserted, error: null });
                    },
                  };
                },
              };
            },
            update(payload: Record<string, unknown>) {
              return {
                eq() {
                  return {
                    is(col: string) {
                      updateCalls.push({ payload, isNullCheck: col });
                      let updated: Record<string, unknown> | null = null;
                      if (row && row[col] == null) {
                        row = { ...row, ...payload };
                        updated = { ...row };
                      }
                      return {
                        select() {
                          return {
                            maybeSingle() {
                              return Promise.resolve({ data: updated, error: null });
                            },
                          };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      }) as unknown as SupabaseClient<Database>;

    const d1 = await ensureReadingTrackingStartDate('new-user', makeClient(), NOW);
    assert.equal(d1, '2026-12-01');
    assert.equal(row?.color_scheme, 'arctic');
    assert.equal(row?.reading_tracking_started_at, '2026-12-01');
    assert.deepEqual(upsertCalls[0].options, { onConflict: 'user_id', ignoreDuplicates: true });

    // 2. Existing user with saved Classic preference and null reading_tracking_started_at
    freshStorage.clear();
    upsertCalls.length = 0;
    updateCalls.length = 0;
    row = { user_id: 'classic-user', color_scheme: 'classic', reading_tracking_started_at: null };

    const d2 = await ensureReadingTrackingStartDate('classic-user', makeClient(), NOW);
    assert.equal(d2, '2026-12-01');
    assert.equal(upsertCalls.length, 0);
    assert.equal(updateCalls.length, 1);
    assert.equal('color_scheme' in updateCalls[0].payload, false);
    assert.equal(updateCalls[0].isNullCheck, 'reading_tracking_started_at');
    assert.equal(row.color_scheme, 'classic');
    assert.equal(row.reading_tracking_started_at, '2026-12-01');

    // 3. Concurrent update race: existing row has null on select, another device sets date before update
    freshStorage.clear();
    upsertCalls.length = 0;
    updateCalls.length = 0;
    row = { user_id: 'concurrent-update-user', color_scheme: 'classic', reading_tracking_started_at: null };

    let selectCount = 0;
    const concurrentUpdateClient = {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle() {
                    selectCount += 1;
                    const snapshot = row ? { ...row } : null;
                    // Simulate another device initializing reading_tracking_started_at right after initial SELECT
                    if (selectCount === 1 && row) {
                      row.reading_tracking_started_at = '2026-11-15';
                    }
                    return Promise.resolve({ data: snapshot, error: null });
                  },
                };
              },
            };
          },
          update(payload: Record<string, unknown>) {
            return {
              eq() {
                return {
                  is(col: string) {
                    updateCalls.push({ payload, isNullCheck: col });
                    let updated: Record<string, unknown> | null = null;
                    if (row && row[col] == null) {
                      row = { ...row, ...payload };
                      updated = { ...row };
                    }
                    return {
                      select() {
                        return {
                          maybeSingle() {
                            return Promise.resolve({ data: updated, error: null });
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
    } as unknown as SupabaseClient<Database>;

    const dConcurrent = await ensureReadingTrackingStartDate('concurrent-update-user', concurrentUpdateClient, NOW);
    assert.equal(dConcurrent, '2026-11-15');
    assert.equal(selectCount, 2);
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].isNullCheck, 'reading_tracking_started_at');
    assert.equal('color_scheme' in updateCalls[0].payload, false);
    assert.equal(row.color_scheme, 'classic');
    assert.equal(row.reading_tracking_started_at, '2026-11-15');

    // 4. Concurrent insert race (another writer inserts Classic with null date before upsert)
    freshStorage.clear();
    upsertCalls.length = 0;
    updateCalls.length = 0;
    row = null;

    const raceClient = makeClient(() => {
      row = { user_id: 'race-user', color_scheme: 'classic', reading_tracking_started_at: null };
    });
    const d3 = await ensureReadingTrackingStartDate('race-user', raceClient, NOW);
    assert.equal(d3, '2026-12-01');
    assert.equal(row?.color_scheme, 'classic');
    assert.equal(row?.reading_tracking_started_at, '2026-12-01');
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].isNullCheck, 'reading_tracking_started_at');

    // 5. Concurrent insert race (another writer inserts Classic with an earlier date '2026-11-10')
    freshStorage.clear();
    upsertCalls.length = 0;
    updateCalls.length = 0;
    row = null;

    const raceWithDateClient = makeClient(() => {
      row = { user_id: 'race-date-user', color_scheme: 'classic', reading_tracking_started_at: '2026-11-10' };
    });
    const d4 = await ensureReadingTrackingStartDate('race-date-user', raceWithDateClient, NOW);
    assert.equal(d4, '2026-11-10');
    assert.equal(row?.color_scheme, 'classic');
    assert.equal(row?.reading_tracking_started_at, '2026-11-10');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('Study Streak calculation remains unchanged and independent of Learning Activity events', () => {
  const revisions: RevisionStore = {
    'js-closures': [{ id: 'r1', topicSlug: 'js-closures', revisedAt: NOW }],
  };
  assert.equal(computeLearningStreak({ store: revisions, recentViews: [], now: NOW }), 1);
});

test('Default 12-month calendar renders full 365-day window Dec 1, 2026 through Nov 30, 2027 with future cells', () => {
  assert.equal(LEARNING_ACTIVITY_MIN_DISPLAY_DATE, '2026-12-01');
  assert.equal(LEARNING_ACTIVITY_INITIAL_END_DATE, '2027-11-30');

  const noteId = slugToUUID('js-closures');
  const revisions: RevisionStore = {
    'pre-min': [
      {
        id: 'r-2025',
        topicSlug: 'pre-min',
        revisedAt: new Date(2025, 4, 10, 12, 0, 0).getTime(),
      },
    ],
    'js-closures': [{ id: 'r-today', topicSlug: 'js-closures', revisedAt: NOW, noteId }],
  };

  // Year list ignores years before 2026 and derives both 2026 and 2027 from the display range
  const years = extractAvailableActivityYears({
    revisions,
    events: [],
    now: NOW,
  });
  assert.deepEqual(years, [2026, 2027]);

  // Initial 12-month window renders all 365 days from 2026-12-01 through 2027-11-30
  const rolling = buildActivityCalendar({
    revisions,
    events: [],
    readingTrackingStartedAt: '2026-12-01',
    period: 'rolling_12m',
    now: NOW,
  });
  assert.equal(rolling.startDateKey, '2026-12-01');
  assert.equal(rolling.endDateKey, '2027-11-30');
  assert.equal(rolling.isInitialDisplayWindow, true);
  assert.equal(rolling.weeks.length, 53);

  // Count non-null calendar cells: exact 365 days
  const renderedDays = rolling.weeks.flat().filter((d) => d !== null);
  assert.equal(renderedDays.length, 365);

  // No cells before Dec 1, 2026 or after Nov 30, 2027
  assert.equal(findDay(rolling, '2026-11-30'), null);
  assert.equal(findDay(rolling, '2027-12-01'), null);

  // Partial first week (Dec 1, 2026 is Tuesday -> index 2; Sun/Mon null)
  assert.equal(rolling.weeks[0][0], null);
  assert.equal(rolling.weeks[0][1], null);
  assert.equal(rolling.weeks[0][2]?.dateKey, '2026-12-01');

  // Partial last week (Nov 30, 2027 is Tuesday -> index 2; Wed..Sat null)
  const lastWeek = rolling.weeks[rolling.weeks.length - 1];
  assert.equal(lastWeek[2]?.dateKey, '2027-11-30');
  assert.equal(lastWeek[3], null);

  // All 12 month labels Dec 2026 -> Nov 2027
  assert.deepEqual(
    rolling.monthLabels.map((m) => m.label),
    ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']
  );

  // Future dates render with Level 0 and never inflate activity stats
  const futureCell = findDay(rolling, '2026-12-15');
  assert.ok(futureCell);
  assert.equal(futureCell.isFuture, true);
  assert.equal(futureCell.level, 0);
  assert.equal(futureCell.totalActivities, 0);
  assert.equal(rolling.totalActivities, 1);
  assert.equal(rolling.activeDays, 1);

  // Explicit 2026 year filter also clamps start to 2026-12-01
  const year2026 = buildActivityCalendar({
    revisions,
    events: [],
    readingTrackingStartedAt: '2026-12-01',
    period: 2026,
    now: NOW,
  });
  assert.equal(year2026.startDateKey, '2026-12-01');
  assert.equal(year2026.endDateKey, '2026-12-31');
  assert.equal(findDay(year2026, '2026-11-30'), null);
  assert.ok(findDay(year2026, '2026-12-01'));
  assert.ok(findDay(year2026, '2026-12-31'));

  // Explicit 2027 year filter renders complete Jan 1 - Dec 31, 2027 without fabricating activity
  const year2027 = buildActivityCalendar({
    revisions,
    events: [],
    readingTrackingStartedAt: '2026-12-01',
    period: 2027,
    now: NOW,
  });
  assert.deepEqual(year2027.availableYears, [2026, 2027]);
  assert.equal(year2027.startDateKey, '2027-01-01');
  assert.equal(year2027.endDateKey, '2027-12-31');
  assert.equal(year2027.totalActivities, 0);
  assert.equal(year2027.activeDays, 0);
  const year2027Days = year2027.weeks.flat().filter((d) => d !== null);
  assert.equal(year2027Days.length, 365);
  assert.ok(year2027Days.every((d) => d.isFuture && d.level === 0 && d.totalActivities === 0));
  assert.deepEqual(
    year2027.monthLabels.map((m) => m.label),
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  );
  // Jan 1, 2027 is Friday (weekday 5) -> Sun..Thu are null
  assert.equal(year2027.weeks[0][4], null);
  assert.equal(year2027.weeks[0][5]?.dateKey, '2027-01-01');
  // Dec 31, 2027 is Friday (weekday 5) -> Sat is null
  const last2027Week = year2027.weeks[year2027.weeks.length - 1];
  assert.equal(last2027Week[5]?.dateKey, '2027-12-31');
  assert.equal(last2027Week[6], null);
});

test('Calendar transitions automatically to rolling 12-month window after initial period and handles leap years', () => {
  // 2028-02-29 (leap day, after initial Nov 30, 2027 end date)
  const leapDay = new Date(2028, 1, 29, 12, 0, 0).getTime();
  const calendar = buildActivityCalendar({
    revisions: {},
    events: [],
    readingTrackingStartedAt: '2026-12-01',
    period: 'rolling_12m',
    now: leapDay,
  });

  assert.equal(calendar.isInitialDisplayWindow, false);
  assert.equal(calendar.isFullTwelveMonthWindow, true);
  assert.deepEqual(calendar.availableYears, [2026, 2027, 2028]);
  assert.equal(calendar.endDateKey, '2028-02-29');
  assert.ok(findDay(calendar, '2028-02-29'));
  assert.ok(calendar.startDateKey >= '2027-02-28');
  assert.ok(calendar.weeks.length >= 52);
});

test('Responsive week slicing fits container width without horizontal scroll while keeping today visible and stats intact', () => {
  const noteId = slugToUUID('js-closures');
  const revisions: RevisionStore = {
    'js-closures': [{ id: 'r1', topicSlug: 'js-closures', revisedAt: NOW, noteId }],
  };

  const fullCalendar = buildActivityCalendar({
    revisions,
    events: [],
    readingTrackingStartedAt: '2026-12-01',
    period: 'rolling_12m',
    now: NOW,
  });

  // Full desktop width (e.g., 735px inner container) fits all 53 weeks
  const desktopWeeks = computeFittingWeekCount(735);
  assert.ok(desktopWeeks >= 53);
  const desktopSlice = sliceVisibleCalendarWeeks(fullCalendar, desktopWeeks);
  assert.equal(desktopSlice.isTruncated, false);
  assert.equal(desktopSlice.weeks.length, 53);
  assert.equal(desktopSlice.visibleStartDateKey, '2026-12-01');
  assert.equal(desktopSlice.visibleEndDateKey, '2027-11-30');

  // Narrower container (e.g., 520px) shows fewer complete weeks starting at Dec 1, 2026
  const tabletWeeks = computeFittingWeekCount(520);
  assert.ok(tabletWeeks > 20 && tabletWeeks < 53);
  const tabletSlice = sliceVisibleCalendarWeeks(fullCalendar, tabletWeeks);
  assert.equal(tabletSlice.isTruncated, true);
  assert.equal(tabletSlice.weeks.length, tabletWeeks);
  assert.equal(tabletSlice.visibleStartDateKey, '2026-12-01');
  assert.ok(
    tabletSlice.weeks.some((w) => w.some((d) => d?.dateKey === fullCalendar.todayKey))
  );
  // Underlying statistics are never altered by responsive slicing
  assert.equal(fullCalendar.totalActivities, 1);
  assert.equal(fullCalendar.activeDays, 1);

  // Mobile width (e.g., 310px) later in the year (Aug 15, 2027) slides window so today remains visible
  const aug2027Now = new Date(2027, 7, 15, 12, 0, 0).getTime();
  const augCalendar = buildActivityCalendar({
    revisions,
    events: [],
    readingTrackingStartedAt: '2026-12-01',
    period: 'rolling_12m',
    now: aug2027Now,
  });
  const mobileWeeks = computeFittingWeekCount(310);
  assert.ok(mobileWeeks >= 15 && mobileWeeks < 25);
  const mobileSlice = sliceVisibleCalendarWeeks(augCalendar, mobileWeeks);
  assert.equal(mobileSlice.isTruncated, true);
  assert.equal(mobileSlice.weeks.length, mobileWeeks);
  assert.ok(
    mobileSlice.weeks.some((w) => w.some((d) => d?.dateKey === '2027-08-15'))
  );
});
