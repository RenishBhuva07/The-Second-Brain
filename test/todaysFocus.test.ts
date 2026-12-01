import test from 'node:test';
import assert from 'node:assert/strict';

import { buildTodaysFocusPlan, classifyReadingState } from '../src/lib/todaysFocus.ts';
import { diffLocalDays, toLocalDateKey } from '../src/lib/dateUtils.ts';
import type { Note } from '../src/types/content.ts';
import type { RevisionStore } from '../src/lib/revisionService.ts';
import type { RecentView } from '../src/context/UserDataContext.tsx';

function makeNote(overrides: Partial<Note> & { id: string; slug: string; title: string }): Note {
  const { id, slug, title, ...rest } = overrides;
  return {
    id,
    meta: {
      id,
      slug,
      title,
      category: 'javascript',
      description: `${title} description`,
      tags: ['JS'],
      readingTime: 6,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'builtin',
      ...(rest.meta ?? {}),
    },
    plainText: rest.plainText ?? title,
    codeExamples: rest.codeExamples ?? 0,
    toc: rest.toc ?? [],
    contentBlocks: rest.contentBlocks,
    content: rest.content,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Fixed anchor: 2026-12-01 14:00:00 local time
const NOW = new Date(2026, 11, 1, 14, 0, 0).getTime();

test('classifyReadingState respects existing reading progress thresholds', () => {
  assert.equal(classifyReadingState(0), 'unread');
  assert.equal(classifyReadingState(0.05), 'unread');
  assert.equal(classifyReadingState(0.06), 'in_progress');
  assert.equal(classifyReadingState(0.5), 'in_progress');
  assert.equal(classifyReadingState(0.899), 'in_progress');
  assert.equal(classifyReadingState(0.9), 'completed');
  assert.equal(classifyReadingState(1), 'completed');
});

test('Prioritizes overdue revisions (oldest first), due today, unfinished recent, and 1 connected unread note', () => {
  const nOverdueOld = makeNote({ id: 'id-1', slug: 'overdue-old', title: 'Overdue Old' });
  const nOverdueNew = makeNote({ id: 'id-2', slug: 'overdue-new', title: 'Overdue New' });
  const nDueToday = makeNote({ id: 'id-3', slug: 'due-today', title: 'Due Today' });
  const nUnfinished = makeNote({
    id: 'id-4',
    slug: 'unfinished-note',
    title: 'Unfinished Note',
    contentBlocks: [
      {
        type: 'neuralTabs',
        items: [
          {
            id: 'tab-1',
            label: 'Links',
            contentBlocks: [{ type: 'noteLink', targetNoteId: 'id-5' }],
          },
        ],
      },
    ],
  });
  const nConnectedUnread = makeNote({ id: 'id-5', slug: 'connected-unread', title: 'Connected Unread' });
  const nUpcoming = makeNote({ id: 'id-6', slug: 'upcoming-note', title: 'Upcoming Note' });

  const revisions: RevisionStore = {
    // 1st revision interval for next review = 3 days (getRevisionIntervalDays(2) = 3)
    // Revised 6 days ago -> due 3 days ago (overdue)
    'overdue-old': [{ id: 'r1', topicSlug: 'overdue-old', revisedAt: NOW - 6 * DAY_MS }],
    // Revised 4 days ago -> due 1 day ago (overdue)
    'overdue-new': [{ id: 'r2', topicSlug: 'overdue-new', revisedAt: NOW - 4 * DAY_MS }],
    // Revised 3 days ago -> due today
    'due-today': [{ id: 'r3', topicSlug: 'due-today', revisedAt: NOW - 3 * DAY_MS }],
    // Revised 1 day ago -> due in 2 days (upcoming - must NOT appear as overdue or due today)
    'upcoming-note': [{ id: 'r4', topicSlug: 'upcoming-note', revisedAt: NOW - 1 * DAY_MS }],
  };

  const recent: RecentView[] = [
    { slug: 'unfinished-note', viewedAt: NOW - 2 * 60 * 60 * 1000 },
    { slug: 'upcoming-note', viewedAt: NOW - 1 * 60 * 60 * 1000 },
  ];

  const readingProgress: Record<string, number> = {
    'unfinished-note': 0.45,
    'upcoming-note': 0.95,
    'connected-unread': 0.02, // <= 0.05 -> unread
  };

  const plan = buildTodaysFocusPlan({
    notes: [nOverdueNew, nOverdueOld, nDueToday, nUnfinished, nConnectedUnread, nUpcoming],
    revisions,
    recent,
    readingProgress,
    now: NOW,
    limit: 5,
  });

  assert.equal(plan.status, 'active');
  assert.deepEqual(
    plan.items.map((i) => i.noteId),
    ['id-1', 'id-2', 'id-3', 'id-4', 'id-5']
  );
  assert.equal(plan.items[0].tier, 'overdue_revision');
  assert.equal(plan.items[1].tier, 'overdue_revision');
  assert.equal(plan.items[2].tier, 'due_today_revision');
  assert.equal(plan.items[3].tier, 'unfinished_reading');
  assert.equal(plan.items[4].tier, 'connected_unread');
  assert.equal(plan.primaryActionItem?.noteId, 'id-1');
  assert.ok(!plan.items.some((i) => i.noteId === 'id-6'));
});

test('Deduplicates by stable note ID while preserving reading progress on overdue revision items', () => {
  const nBoth = makeNote({ id: 'stable-id-1', slug: 'both-note', title: 'Both Note' });
  const revisions: RevisionStore = {
    'both-note': [{ id: 'r1', topicSlug: 'both-note', revisedAt: NOW - 5 * DAY_MS }],
  };
  const recent: RecentView[] = [{ slug: 'both-note', viewedAt: NOW - 3600_000 }];
  const readingProgress = { 'both-note': 0.55 };

  const plan = buildTodaysFocusPlan({
    notes: [nBoth],
    revisions,
    recent,
    readingProgress,
    now: NOW,
  });

  assert.equal(plan.items.length, 1);
  assert.equal(plan.items[0].noteId, 'stable-id-1');
  assert.equal(plan.items[0].tier, 'overdue_revision');
  assert.equal(plan.items[0].readingState, 'in_progress');
  assert.equal(plan.items[0].readingProgress, 0.55);
});

test('Excludes archived notes and treats revisions completed today as completedToday', () => {
  const nRevisedToday = makeNote({ id: 'id-done', slug: 'done-today', title: 'Done Today' });
  const nArchived = makeNote({
    id: 'id-arch',
    slug: 'archived-note',
    title: 'Archived Note',
    meta: {
      id: 'id-arch',
      slug: 'archived-note',
      title: 'Archived Note',
      category: 'javascript',
      description: '',
      tags: [],
      readingTime: 5,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'user',
      isArchived: true,
    },
  });

  const revisions: RevisionStore = {
    'done-today': [{ id: 'r-today', topicSlug: 'done-today', revisedAt: NOW - 1000 }],
    'archived-note': [{ id: 'r-arch', topicSlug: 'archived-note', revisedAt: NOW - 10 * DAY_MS }],
  };

  const plan = buildTodaysFocusPlan({
    notes: [nRevisedToday, nArchived],
    revisions,
    recent: [],
    readingProgress: { 'done-today': 1 },
    now: NOW,
  });

  assert.equal(plan.status, 'caught_up');
  assert.equal(plan.items.length, 0);
  assert.equal(plan.completedToday.length, 1);
  assert.equal(plan.completedToday[0].noteId, 'id-done');
  assert.equal(plan.subtitle, "You're all caught up for today.");
});

test('Empty library returns empty status without fabricating tasks', () => {
  const plan = buildTodaysFocusPlan({
    notes: [],
    revisions: {},
    recent: [],
    readingProgress: {},
    now: NOW,
  });

  assert.equal(plan.status, 'empty');
  assert.equal(plan.items.length, 0);
  assert.equal(plan.primaryActionItem, null);
});

test('Local calendar date rollover flips due_today into overdue without stale classification', () => {
  const note = makeNote({ id: 'id-tz', slug: 'tz-note', title: 'TZ Note' });
  // Revised on 2026-11-28 22:00 local -> 2nd review interval = 3 days -> due 2026-12-01 22:00
  const revisedAt = new Date(2026, 10, 28, 22, 0, 0).getTime();
  const revisions: RevisionStore = {
    'tz-note': [{ id: 'r-tz', topicSlug: 'tz-note', revisedAt }],
  };

  const day1 = new Date(2026, 11, 1, 9, 0, 0).getTime();
  const planDay1 = buildTodaysFocusPlan({
    notes: [note],
    revisions,
    recent: [],
    readingProgress: { 'tz-note': 1 },
    now: day1,
  });
  assert.equal(planDay1.items[0].tier, 'due_today_revision');

  // Next local day at 00:05 AM (even though < 24h from 22:00 due timestamp!)
  const day2 = new Date(2026, 11, 2, 0, 5, 0).getTime();
  const planDay2 = buildTodaysFocusPlan({
    notes: [note],
    revisions,
    recent: [],
    readingProgress: { 'tz-note': 1 },
    now: day2,
  });
  assert.equal(planDay2.items[0].tier, 'overdue_revision');
  assert.equal(planDay2.items[0].revision?.daysOverdue, 1);
});

test('Timezone-aware toLocalDateKey handles UTC vs Asia/Kolkata boundary', () => {
  const utcTs = Date.UTC(2026, 11, 1, 20, 0, 0); // 20:00 UTC -> Dec 2 01:30 in IST
  assert.equal(toLocalDateKey(utcTs, 'UTC'), '2026-12-01');
  assert.equal(toLocalDateKey(utcTs, 'Asia/Kolkata'), '2026-12-02');
  assert.equal(diffLocalDays('2026-12-02', '2026-12-01'), 1);
});
