import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLearningHistoryTimeline } from '../src/lib/learningHistory.ts';

test('buildLearningHistoryTimeline: learned note with zero revisions shows single initial learning event', () => {
  const learnedAt = Date.parse('2026-12-01T10:00:00.000Z');
  const timeline = buildLearningHistoryTimeline({
    slug: 'binary-search',
    revisionInfo: { revisionCount: 0, lastRevisedAt: null, history: [] },
    isLearned: true,
    learnedAt,
    learningSource: 'manual',
  });

  assert.equal(timeline.length, 1);
  assert.equal(timeline[0].type, 'initial_learning');
  if (timeline[0].type === 'initial_learning') {
    assert.equal(timeline[0].isLegacy, false);
    assert.equal(timeline[0].description, 'Topic marked as learned');
    assert.equal(timeline[0].timestamp, learnedAt);
  }
});

test('buildLearningHistoryTimeline: orders newest first and numbers revisions chronologically', () => {
  const t1 = Date.parse('2026-12-01T12:00:00.000Z');
  const t2 = Date.parse('2026-12-02T12:00:00.000Z');
  const t3 = Date.parse('2026-12-03T12:00:00.000Z');

  const timeline = buildLearningHistoryTimeline({
    slug: 'merge-sort',
    revisionInfo: {
      revisionCount: 2,
      lastRevisedAt: t3,
      history: [
        { id: 'rev-2', revisedAt: t3, remarks: 'Second pass' },
        { id: 'rev-1', revisedAt: t2, remarks: 'First pass' },
      ],
    },
    isLearned: true,
    learnedAt: t1,
    learningSource: 'manual',
  });

  assert.equal(timeline.length, 3);
  assert.equal(timeline[0].type, 'revision');
  assert.equal(timeline[1].type, 'revision');
  assert.equal(timeline[2].type, 'initial_learning');

  if (timeline[0].type === 'revision' && timeline[1].type === 'revision') {
    assert.equal(timeline[0].revisionNumber, 2);
    assert.equal(timeline[1].revisionNumber, 1);
  }
});

test('buildLearningHistoryTimeline: legacy_revision source is clearly distinguished', () => {
  const t1 = Date.parse('2026-11-20T09:00:00.000Z');
  const timeline = buildLearningHistoryTimeline({
    slug: 'quick-sort',
    revisionInfo: {
      revisionCount: 1,
      lastRevisedAt: t1,
      history: [{ id: 'rev-1', revisedAt: t1 }],
    },
    isLearned: true,
    learnedAt: t1,
    learningSource: 'legacy_revision',
  });

  const initial = timeline.find((e) => e.type === 'initial_learning');
  assert.ok(initial);
  if (initial.type === 'initial_learning') {
    assert.equal(initial.isLegacy, true);
    assert.equal(initial.description, 'Learning inferred from revision history');
  }
});
