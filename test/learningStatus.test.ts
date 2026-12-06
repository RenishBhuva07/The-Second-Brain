import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLearningStatusOptions,
  classifyNoteLearningStatus,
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
  assert.equal(byValue.get('not_learned')?.count, 2);
  assert.equal(byValue.get('ready_to_learn')?.count, 1);
  assert.equal(byValue.get('learned')?.count, 1);
  assert.equal(byValue.get('revised_1')?.count, 1);
  assert.equal(byValue.get('revised_7')?.label, 'Revised 7 Times');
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
