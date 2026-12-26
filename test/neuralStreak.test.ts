import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeNeuralStreak,
  computeNeuralStreakFromActiveDates,
  NEURAL_WEEKDAY_SHORT_LABELS,
} from '../src/lib/neuralStreak.ts';
import {
  buildActivityCalendar,
  extractCanonicalActiveDateKeys,
  LEARNING_ACTIVITY_EVENT_TYPES,
  type LearningActivityEvent,
} from '../src/lib/learningActivity.ts';
import {
  loadLocalLearningActivityEvents,
  mergeLearningActivityEvents,
  saveLocalLearningActivityEvents,
} from '../src/lib/supabase/learningActivityService.ts';
import type { RevisionStore } from '../src/lib/revisionService.ts';

function makeEvent(
  dateKey: string,
  eventType: LearningActivityEvent['eventType'] = 'reading_session',
  noteId = 'note-1',
  slug = 'test-note'
): LearningActivityEvent {
  const [y, m, d] = dateKey.split('-').map(Number);
  return {
    id: `${noteId}-${dateKey}-${eventType}`,
    noteId,
    slug,
    eventType,
    activityDate: dateKey,
    occurredAt: new Date(y, (m || 1) - 1, d || 1, 10, 0, 0).getTime(),
  };
}

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

test('1. Zero recorded activity returns 0 current and longest streak with start_today status', () => {
  const result = computeNeuralStreak({
    revisions: {},
    events: [],
    todayKey: '2026-12-25',
  });

  assert.equal(result.currentStreak, 0);
  assert.equal(result.longestStreak, 0);
  assert.equal(result.activeToday, false);
  assert.equal(result.status, 'start_today');
  assert.equal(result.totalActiveDays, 0);
  assert.equal(result.lastActiveDate, null);
  assert.equal(result.currentWeekDays.length, 7);
});

test('2. First activity today produces 1-day current and longest streak with active_today status', () => {
  const result = computeNeuralStreak({
    revisions: {},
    events: [makeEvent('2026-12-25', 'reading_session')],
    todayKey: '2026-12-25',
  });

  assert.equal(result.currentStreak, 1);
  assert.equal(result.longestStreak, 1);
  assert.equal(result.activeToday, true);
  assert.equal(result.status, 'active_today');
  assert.equal(result.lastActiveDate, '2026-12-25');
});

test('3. All six qualifying Learning Activity event types contribute to Neural Streak', () => {
  const dates = [
    '2026-12-20',
    '2026-12-21',
    '2026-12-22',
    '2026-12-23',
    '2026-12-24',
    '2026-12-25',
  ];
  assert.equal(LEARNING_ACTIVITY_EVENT_TYPES.length, 6);

  const events = LEARNING_ACTIVITY_EVENT_TYPES.map((eventType, index) =>
    makeEvent(dates[index], eventType, `note-${index}`, `slug-${index}`)
  );

  const result = computeNeuralStreak({
    revisions: {},
    events,
    todayKey: '2026-12-25',
  });

  assert.equal(result.currentStreak, 6);
  assert.equal(result.longestStreak, 6);
  assert.equal(result.totalActiveDays, 6);
});

test('4. Multiple activities on the same calendar day deduplicate to 1 active day', () => {
  const events: LearningActivityEvent[] = [
    makeEvent('2026-12-25', 'reading_session', 'n1', 's1'),
    makeEvent('2026-12-25', 'note_completed', 'n1', 's1'),
    makeEvent('2026-12-25', 'topic_learned', 'n2', 's2'),
    makeEvent('2026-12-25', 'note_created', 'n3', 's3'),
    makeEvent('2026-12-25', 'note_refactored', 'n4', 's4'),
  ];
  const revisions: RevisionStore = {
    s1: [
      {
        id: 'rev-1',
        topicSlug: 's1',
        revisedAt: new Date(2026, 11, 25, 14, 30, 0).getTime(),
      },
      {
        id: 'rev-2',
        topicSlug: 's1',
        revisedAt: new Date(2026, 11, 25, 18, 0, 0).getTime(),
      },
    ],
  };

  const result = computeNeuralStreak({
    revisions,
    events,
    todayKey: '2026-12-25',
  });

  assert.equal(result.currentStreak, 1);
  assert.equal(result.longestStreak, 1);
  assert.equal(result.totalActiveDays, 1);
});

test('5. Mandatory Dec 15-25, 2026 fixture yields 11-day streak and Dec 21-27 Monday-first weekly states', () => {
  const dec15To25 = [
    '2026-12-15',
    '2026-12-16',
    '2026-12-17',
    '2026-12-18',
    '2026-12-19',
    '2026-12-20',
    '2026-12-21',
    '2026-12-22',
    '2026-12-23',
    '2026-12-24',
    '2026-12-25',
  ];
  const events = dec15To25.map((d, i) =>
    makeEvent(d, LEARNING_ACTIVITY_EVENT_TYPES[i % LEARNING_ACTIVITY_EVENT_TYPES.length], `n-${i}`, `s-${i}`)
  );

  const result = computeNeuralStreak({
    revisions: {},
    events,
    todayKey: '2026-12-25',
  });

  assert.equal(result.currentStreak, 11);
  assert.equal(result.activeToday, true);
  assert.equal(result.status, 'active_today');
  assert.equal(result.longestStreak, 11);
  assert.equal(result.totalActiveDays, 11);

  assert.deepEqual(
    result.currentWeekDays.map((d) => d.date),
    [
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]
  );
  assert.deepEqual(
    result.currentWeekDays.map((d) => d.shortLabel),
    [...NEURAL_WEEKDAY_SHORT_LABELS]
  );

  // 5 active days (Dec 21-25), Dec 25 (Fr, index 4) is today, Dec 26-27 (Sa-Su) are future & inactive
  assert.equal(result.currentWeekDays.filter((d) => d.active).length, 5);
  assert.equal(result.currentWeekDays[4].isToday, true);
  assert.equal(result.currentWeekDays[4].active, true);
  assert.equal(result.currentWeekDays[5].isFuture, true);
  assert.equal(result.currentWeekDays[5].active, false);
  assert.equal(result.currentWeekDays[6].isFuture, true);
  assert.equal(result.currentWeekDays[6].active, false);
});

test('6. Yesterday-only activity preserves current streak with continue_today status', () => {
  const events = [
    makeEvent('2026-12-22', 'reading_session'),
    makeEvent('2026-12-23', 'topic_learned'),
    makeEvent('2026-12-24', 'note_completed'),
  ];

  const result = computeNeuralStreak({
    revisions: {},
    events,
    todayKey: '2026-12-25',
  });

  assert.equal(result.currentStreak, 3);
  assert.equal(result.longestStreak, 3);
  assert.equal(result.activeToday, false);
  assert.equal(result.status, 'continue_today');
  assert.equal(result.currentWeekDays[4].isToday, true);
  assert.equal(result.currentWeekDays[4].active, false);
});

test('7. Missed complete calendar day resets current streak to 0 while preserving longest streak', () => {
  const events = [
    makeEvent('2026-12-10', 'reading_session'),
    makeEvent('2026-12-11', 'reading_session'),
    makeEvent('2026-12-12', 'reading_session'),
    makeEvent('2026-12-13', 'reading_session'),
    makeEvent('2026-12-14', 'reading_session'),
    // Dec 15-24 missed, Dec 24 missed -> Dec 25 has no activity either
  ];

  const result = computeNeuralStreak({
    revisions: {},
    events,
    todayKey: '2026-12-25',
  });

  assert.equal(result.currentStreak, 0);
  assert.equal(result.longestStreak, 5);
  assert.equal(result.status, 'start_today');

  // Even when a new 2-day streak starts later, longestStreak remains 5
  const later = computeNeuralStreak({
    revisions: {},
    events: [
      ...events,
      makeEvent('2026-12-24', 'reading_session'),
      makeEvent('2026-12-25', 'reading_session'),
    ],
    todayKey: '2026-12-25',
  });
  assert.equal(later.currentStreak, 2);
  assert.equal(later.longestStreak, 5);
});

test('8. Invalid and future dates are excluded from streak and active counts', () => {
  const activeDates = new Set<string>([
    '2026-12-24',
    '2026-12-25',
    '2026-12-26', // future
    '2027-01-01', // future
    'not-a-date',
    '2026-02-30', // invalid calendar date via canonical extractor
  ]);

  const metrics = computeNeuralStreakFromActiveDates({
    activeDates,
    todayKey: '2026-12-25',
  });

  assert.equal(metrics.currentStreak, 2);
  assert.equal(metrics.longestStreak, 2);

  const canonical = extractCanonicalActiveDateKeys({
    revisions: {},
    events: [
      makeEvent('2026-12-25', 'reading_session'),
      makeEvent('2026-12-26', 'reading_session'),
      makeEvent('2026-02-30', 'reading_session'),
      makeEvent('invalid', 'reading_session'),
    ],
    todayKey: '2026-12-25',
  });
  assert.deepEqual(Array.from(canonical), ['2026-12-25']);
});

test('9. Month-boundary, year-boundary, Monday week-rollover, and midnight rollover behave accurately', () => {
  // Week spanning Mon Dec 28, 2026 -> Sun Jan 3, 2027
  const events = [
    makeEvent('2026-12-29', 'reading_session'),
    makeEvent('2026-12-30', 'reading_session'),
    makeEvent('2026-12-31', 'reading_session'),
    makeEvent('2027-01-01', 'reading_session'),
  ];

  // At 23:59 on Dec 31 (before midnight rollover)
  const dec31 = computeNeuralStreak({
    revisions: {},
    events: events.slice(0, 3),
    todayKey: '2026-12-31',
  });
  assert.equal(dec31.currentStreak, 3);
  assert.deepEqual(
    dec31.currentWeekDays.map((d) => d.date),
    [
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]
  );

  // Midnight rollover into Jan 1, 2027 before today's activity
  const jan1BeforeActivity = computeNeuralStreak({
    revisions: {},
    events: events.slice(0, 3),
    todayKey: '2027-01-01',
  });
  assert.equal(jan1BeforeActivity.currentStreak, 3);
  assert.equal(jan1BeforeActivity.status, 'continue_today');

  // After Jan 1 activity
  const jan1AfterActivity = computeNeuralStreak({
    revisions: {},
    events,
    todayKey: '2027-01-01',
  });
  assert.equal(jan1AfterActivity.currentStreak, 4);
  assert.equal(jan1AfterActivity.status, 'active_today');

  // Week rollover from Sunday Jan 3 to Monday Jan 4 does not reset streak
  const mondayJan4 = computeNeuralStreak({
    revisions: {},
    events: [
      ...events,
      makeEvent('2027-01-02', 'topic_revised'),
      makeEvent('2027-01-03', 'note_completed'),
    ],
    todayKey: '2027-01-04',
  });
  assert.equal(mondayJan4.currentStreak, 6);
  assert.equal(mondayJan4.currentWeekDays[0].date, '2027-01-04');
  assert.equal(mondayJan4.currentWeekDays[0].isToday, true);
  assert.equal(mondayJan4.currentWeekDays[6].date, '2027-01-10');
  assert.equal(mondayJan4.currentWeekDays[6].isFuture, true);
});

test('10. Local cache preserves all 6 event types and merges offline + remote without inflation', () => {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const localStorage = makeMemoryStorage();
  (globalThis as Record<string, unknown>).window = { localStorage };

  try {
    const allSix = LEARNING_ACTIVITY_EVENT_TYPES.map((type, idx) =>
      makeEvent('2026-12-25', type, `note-${idx}`, `slug-${idx}`)
    );
    const invalidType = {
      ...makeEvent('2026-12-25', 'reading_session', 'bad-note', 'bad-slug'),
      eventType: 'unknown_event',
    } as unknown as LearningActivityEvent;

    saveLocalLearningActivityEvents('user-1', [...allSix, invalidType]);
    const loaded = loadLocalLearningActivityEvents('user-1');

    assert.equal(loaded.length, 6);
    assert.deepEqual(
      new Set(loaded.map((e) => e.eventType)),
      new Set(LEARNING_ACTIVITY_EVENT_TYPES)
    );

    const merged = mergeLearningActivityEvents('user-1', loaded, allSix);
    assert.equal(merged.length, 6);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('11. Legacy RevisionStore compatibility & independence from heatmap period filters', () => {
  const revisions: RevisionStore = {
    'legacy-topic': [
      {
        id: 'r1',
        topicSlug: 'legacy-topic',
        revisedAt: new Date(2026, 11, 23, 9, 0, 0).getTime(),
      },
      {
        id: 'r2',
        topicSlug: 'legacy-topic',
        revisedAt: new Date(2026, 11, 24, 9, 0, 0).getTime(),
      },
    ],
  };
  const events = [makeEvent('2026-12-25', 'reading_session')];

  const streak = computeNeuralStreak({
    revisions,
    events,
    todayKey: '2026-12-25',
  });
  assert.equal(streak.currentStreak, 3);

  // Even if heatmap is filtered to 2027, canonical streak still sees 2026 dates
  const calendar2027 = buildActivityCalendar({
    revisions,
    events,
    readingTrackingStartedAt: '2026-12-01',
    period: 2027,
    now: new Date(2026, 11, 25, 12, 0, 0).getTime(),
  });
  assert.equal(calendar2027.activeDays, 0);
  assert.equal(streak.currentStreak, 3);
});
