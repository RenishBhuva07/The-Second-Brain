import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLearningStatusOptions,
  classifyNoteLearningStatus,
  getLearningStatusEmptyState,
  getLearningStatusLabel,
  matchesLearningStatusFilter,
} from '../src/lib/learningStatus.ts';
import { computeDueRevisionItems } from '../src/lib/revisionService.ts';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

test('classifyNoteLearningStatus handles hydrating, unlearned, ready_to_learn, learned, and revised_N', () => {
  assert.equal(
    classifyNoteLearningStatus({
      isHydrated: false,
      isLearned: false,
      readingProgress: 0,
      revisionCount: 0,
    }),
    'hydrating'
  );

  assert.equal(
    classifyNoteLearningStatus({
      isHydrated: true,
      isLearned: false,
      readingProgress: 0.5,
      revisionCount: 0,
    }),
    'not_learned'
  );

  assert.equal(
    classifyNoteLearningStatus({
      isHydrated: true,
      isLearned: false,
      readingProgress: 0.95,
      revisionCount: 0,
    }),
    'ready_to_learn'
  );

  assert.equal(
    classifyNoteLearningStatus({
      isHydrated: true,
      isLearned: true,
      readingProgress: 0.1,
      revisionCount: 0,
    }),
    'learned'
  );

  assert.equal(
    classifyNoteLearningStatus({
      isHydrated: true,
      isLearned: true,
      readingProgress: 1,
      revisionCount: 7,
    }),
    'revised_7'
  );
});

test('matchesLearningStatusFilter matches exact revision counts and includes ready_to_learn in not_learned', () => {
  assert.equal(matchesLearningStatusFilter('ready_to_learn', 'not_learned'), true);
  assert.equal(matchesLearningStatusFilter('ready_to_learn', 'ready_to_learn'), true);
  assert.equal(matchesLearningStatusFilter('ready_to_learn', 'learned'), false);
  assert.equal(matchesLearningStatusFilter('revised_2', 'revised_1'), false);
  assert.equal(matchesLearningStatusFilter('revised_2', 'revised_2'), true);
  assert.equal(matchesLearningStatusFilter('hydrating', 'not_learned'), false);
});

test('buildLearningStatusOptions dynamically includes higher revision counts', () => {
  const options = buildLearningStatusOptions([
    'not_learned',
    'ready_to_learn',
    'learned',
    'revised_1',
    'revised_7',
  ]);

  const byValue = new Map(options.map((o) => [o.value, o]));
  assert.equal(byValue.get('all')?.count, 5);
  assert.equal(byValue.get('not_read')?.count, 4);
  assert.equal(byValue.get('reading_completed')?.count, 1);
  assert.equal(byValue.get('all_learned')?.count, 3);
  assert.equal(byValue.get('all_revised')?.count, 2);
  assert.equal(byValue.get('revised_1')?.label, '1 Revision');
  assert.equal(byValue.get('revised_1')?.count, 1);
  assert.equal(byValue.get('revised_7')?.label, '7 Revisions');
  assert.equal(byValue.get('revised_7')?.count, 1);
});

test('computeDueRevisionItems excludes unlearned notes and fixes midnight urgency gap', () => {
  const now = new Date(2026, 11, 6, 1, 0, 0).getTime(); // Dec 6, 01:00 AM
  const learnedAtLateDec4 = new Date(2026, 11, 4, 23, 0, 0).getTime(); // Dec 4, 11:00 PM -> due Dec 5, 11:00 PM

  const items = computeDueRevisionItems({
    store: {},
    learnedAtBySlug: { 'learned-note': learnedAtLateDec4 },
    recentViews: [{ slug: 'unlearned-viewed-note', viewedAt: learnedAtLateDec4 }],
    now,
    limit: 10,
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].topicSlug, 'learned-note');
  assert.equal(items[0].urgency, 'overdue');
  assert.equal(items[0].dueDate, learnedAtLateDec4 + ONE_DAY_MS);
});

import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import { buildActivityCalendar } from '../src/lib/learningActivity.ts';
import { toLocalDateKey } from '../src/lib/dateUtils.ts';
import type { CausalLifecycleMutation } from '../src/lib/learningStateService.ts';

test('MemoryNotesDb lifecycle queue preserves causal FIFO order and deduplicates', async () => {
  const db = createMemoryNotesDb();
  const userId = 'user-1';
  const mutations: CausalLifecycleMutation[] = [
    {
      mutationId: 'm1',
      kind: 'mark_learned',
      userId,
      noteId: 'note-1',
      slug: 'note-1',
      learnedAt: 1000,
      activityDate: '2026-12-06',
      operationId: 'op-1',
      createdAt: 1000,
    },
    {
      mutationId: 'm2',
      kind: 'unmark_learned',
      userId,
      noteId: 'note-1',
      expectedOperationId: 'op-1',
      createdAt: 2000,
    },
    {
      mutationId: 'm3',
      kind: 'mark_learned',
      userId,
      noteId: 'note-1',
      slug: 'note-1',
      learnedAt: 3000,
      activityDate: '2026-12-06',
      operationId: 'op-2',
      createdAt: 3000,
    },
    {
      mutationId: 'm4',
      kind: 'record_revision',
      userId,
      revisionId: 'rev-1',
      noteId: 'note-1',
      slug: 'note-1',
      revisedAt: 4000,
      activityDate: '2026-12-06',
      createdAt: 4000,
    },
  ];

  await db.saveLifecycleQueue(userId, mutations);
  const loaded = await db.getLifecycleQueue<CausalLifecycleMutation>(userId);
  assert.deepEqual(
    loaded.map((m) => m.mutationId),
    ['m1', 'm2', 'm3', 'm4']
  );
});

test('buildActivityCalendar aggregates all 5 activity categories without double-counting', () => {
  const todayMs = new Date(2026, 11, 6, 12, 0, 0).getTime();
  const dateKey = toLocalDateKey(todayMs);

  const calendar = buildActivityCalendar({
    events: [
      {
        id: 'e1',
        userId: 'u1',
        noteId: 'n1',
        slug: 'n1',
        noteTitle: 'Note 1',
        eventType: 'reading_session',
        activityDate: dateKey,
        occurredAt: todayMs,
      },
      {
        id: 'e2',
        userId: 'u1',
        noteId: 'n1',
        slug: 'n1',
        noteTitle: 'Note 1',
        eventType: 'note_completed',
        activityDate: dateKey,
        occurredAt: todayMs + 1000,
      },
      {
        id: 'e3',
        userId: 'u1',
        noteId: 'n1',
        slug: 'n1',
        noteTitle: 'Note 1',
        eventType: 'topic_learned',
        activityDate: dateKey,
        occurredAt: todayMs + 2000,
      },
      {
        id: 'e4',
        userId: 'u1',
        noteId: 'n2',
        slug: 'n2',
        noteTitle: 'Note 2',
        eventType: 'note_created',
        activityDate: dateKey,
        occurredAt: todayMs + 3000,
      },
      {
        id: 'e5',
        userId: 'u1',
        noteId: 'n2',
        slug: 'n2',
        noteTitle: 'Note 2',
        eventType: 'note_refactored',
        activityDate: dateKey,
        occurredAt: todayMs + 4000,
      },
    ],
    revisions: {
      n1: [{ id: 'rev-1', topicSlug: 'n1', revisedAt: todayMs + 5000, noteId: 'n1' }],
    },
    period: 2026,
    nowMs: todayMs,
    readingTrackingStartDate: dateKey,
  });

  const day = calendar.weeks
    .flat()
    .find((cell) => cell !== null && cell.dateKey === dateKey);
  assert.ok(day);
  assert.equal(day.readingCount, 1);
  assert.equal(day.learnedCount, 1);
  assert.equal(day.revisionCount, 1);
  assert.equal(day.createdCount, 1);
  assert.equal(day.refactoredCount, 1);
  // reading_session + note_completed for n1 deduplicate to 1, plus 1 learned + 1 revision + 1 created + 1 refactored = 5
  assert.equal(day.totalActivities, 5);
});

test('buildLearningStatusOptions uses simplified flat list, labels, and dynamic revision counts', () => {
  const options = buildLearningStatusOptions([
    { classification: 'not_learned', readingProgress: 0.2 },
    { classification: 'ready_to_learn', readingProgress: 0.95 },
    { classification: 'learned', readingProgress: 0.1 },
    { classification: 'revised_1', readingProgress: 1 },
    { classification: 'revised_10', readingProgress: 0.9 },
  ]);

  assert.deepEqual(
    options.map((o) => o.value),
    ['all', 'not_read', 'reading_completed', 'all_learned', 'all_revised', 'revised_1', 'revised_10']
  );

  const byValue = new Map(options.map((o) => [o.value, o]));
  assert.equal(byValue.get('all')?.label, 'All Notes');
  assert.equal(byValue.get('not_read')?.label, 'Not Read Yet');
  assert.equal(byValue.get('not_read')?.count, 2);
  assert.equal(byValue.get('reading_completed')?.label, 'Read');
  assert.equal(byValue.get('reading_completed')?.count, 3);
  assert.equal(byValue.get('all_learned')?.label, 'Learned');
  assert.equal(byValue.get('all_learned')?.count, 3);
  assert.equal(byValue.get('all_revised')?.label, 'Revised');
  assert.equal(byValue.get('all_revised')?.count, 2);
  assert.equal(byValue.get('revised_1')?.label, '1 Revision');
  assert.equal(byValue.get('revised_10')?.label, '10 Revisions');
  assert.equal(byValue.has('revised_2'), false);
});

test('buildLearningStatusOptions keeps selected zero-count exact revision filter visible', () => {
  const options = buildLearningStatusOptions(['not_learned', 'learned'], 'revised_3');
  const byValue = new Map(options.map((o) => [o.value, o]));
  assert.equal(byValue.get('revised_3')?.count, 0);
  assert.equal(byValue.get('revised_3')?.label, '3 Revisions');
});

test('31-note example dataset satisfies all count invariants and revised_1 matching', () => {
  const classifications = [
    ...Array.from({ length: 23 }, () => ({ classification: 'not_learned' as const, readingProgress: 0.4 })),
    ...Array.from({ length: 7 }, () => ({ classification: 'ready_to_learn' as const, readingProgress: 0.95 })),
    { classification: 'revised_1' as const, readingProgress: 1 },
  ];

  const options = buildLearningStatusOptions(classifications);
  const byValue = new Map(options.map((o) => [o.value, o]));

  assert.equal(byValue.get('all')?.count, 31);
  assert.equal(byValue.get('not_read')?.count, 23);
  assert.equal(byValue.get('reading_completed')?.count, 8);
  assert.equal(byValue.get('all_learned')?.count, 1);
  assert.equal(byValue.get('all_revised')?.count, 1);
  assert.equal(byValue.get('revised_1')?.count, 1);

  assert.equal(matchesLearningStatusFilter('revised_1', 'all_learned'), true);
  assert.equal(matchesLearningStatusFilter('revised_1', 'all_revised'), true);
  assert.equal(matchesLearningStatusFilter('revised_1', 'revised_1'), true);
  assert.equal(matchesLearningStatusFilter('revised_1', 'learned'), false);
  assert.equal(matchesLearningStatusFilter('not_learned', 'not_read', 0.4), true);
  assert.equal(matchesLearningStatusFilter('revised_1', 'reading_completed', 1), true);
});

test('getLearningStatusLabel and getLearningStatusEmptyState return contextual copy', () => {
  assert.equal(getLearningStatusLabel('not_read'), 'Not Read Yet');
  assert.equal(getLearningStatusLabel('reading_completed'), 'Read');
  assert.equal(getLearningStatusLabel('all_learned'), 'Learned');
  assert.equal(getLearningStatusLabel('learned'), 'Not Yet Revised');
  assert.equal(getLearningStatusLabel('all_revised'), 'Revised');
  assert.equal(getLearningStatusLabel('revised_4'), '4 Revisions');

  const emptyLearned = getLearningStatusEmptyState('all_learned', false);
  assert.equal(emptyLearned.title, 'No learned notes yet');
  const emptyFiltered = getLearningStatusEmptyState('revised_2', true);
  assert.match(emptyFiltered.description, /current filters/);
});
