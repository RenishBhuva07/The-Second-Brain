import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAllCategories,
  evaluateCategory,
} from '../src/lib/categoryEvaluation.ts';
import type { Category, Topic } from '../src/types/content.ts';
import type { LearningStateMap } from '../src/lib/learningStateService.ts';
import type { RevisionStore } from '../src/lib/revisionService.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

function makeCategory(slug: string, title = slug): Category {
  return {
    slug,
    title,
    description: `${title} description`,
    accent: '#3b82f6',
    icon: (() => null) as unknown as Category['icon'],
  };
}

function makeTopic(id: string, slug: string, category = 'react', isArchived = false): Topic {
  return {
    id,
    meta: {
      title: slug,
      slug,
      category,
      subcategory: 'Core',
      readingTime: 5,
      isArchived,
    },
    content: '',
    plainText: '',
  } as unknown as Topic;
}

test('empty and single-note categories return safe values and null retention/averages when unlearned', () => {
  const cat = makeCategory('empty');
  const emptyEval = evaluateCategory(cat, [], {
    readingProgress: {},
    learningStates: {},
    revisions: {},
  });

  assert.equal(emptyEval.totalTopics, 0);
  assert.equal(emptyEval.readingPercent, 0);
  assert.equal(emptyEval.learningPercent, 0);
  assert.equal(emptyEval.revisionCoveragePercent, 0);
  assert.equal(emptyEval.retentionHealth.retentionHealthPercent, null);
  assert.equal(emptyEval.revisionDepth.avgRevisionsPerLearned, null);
  assert.equal(emptyEval.revisionDepth.avgRevisionsPerRevised, null);

  const singleTopic = makeTopic('id-1', 'hooks', 'empty');
  const singleEval = evaluateCategory(cat, [singleTopic], {
    readingProgress: { hooks: 1 },
    learningStates: {},
    revisions: {},
  });

  assert.equal(singleEval.totalTopics, 1);
  assert.equal(singleEval.readingPercent, 100);
  assert.equal(singleEval.learningPercent, 0);
  assert.equal(singleEval.revisionDepth.readyToLearnCount, 1);
  assert.equal(singleEval.retentionHealth.retentionHealthPercent, null);
});

test('40-topic dataset produces exact expected metrics, averages, and dynamic buckets', () => {
  const cat = makeCategory('react', 'React');
  const topics: Topic[] = [];
  const readingProgress: Record<string, number> = {};
  const learningStates: LearningStateMap = {};
  const revisions: RevisionStore = {};

  const now = new Date('2026-12-06T12:00:00').getTime();

  for (let i = 1; i <= 40; i += 1) {
    const id = `note-${i}`;
    const slug = `topic-${i}`;
    topics.push(makeTopic(id, slug, 'react'));
    if (i <= 30) {
      readingProgress[slug] = 1;
    }
  }

  // 20 learned topics: 16 up-to-date, 4 overdue
  for (let i = 1; i <= 20; i += 1) {
    const id = `note-${i}`;
    const slug = `topic-${i}`;
    const isOverdue = i > 16;
    learningStates[id] = {
      noteId: id,
      slug,
      learnedAt: isOverdue ? now - 5 * DAY_MS : now,
      learningSource: i === 1 ? 'legacy_revision' : 'manual',
    };
  }

  // 12 revised topics: 5x1, 3x2, 2x3, 1x4, 1x5 (total = 26 revisions)
  const revCounts = [
    1, 1, 1, 1, 1,
    2, 2, 2,
    3, 3,
    4,
    5,
  ];
  revCounts.forEach((count, idx) => {
    const slug = `topic-${idx + 1}`;
    revisions[slug] = Array.from({ length: count }, (_, k) => ({
      id: `rev-${idx}-${k}`,
      topicSlug: slug,
      revisedAt: now - k * 1000,
    }));
  });

  const result = evaluateCategory(cat, topics, {
    readingProgress,
    learningStates,
    revisions,
    now,
  });

  assert.equal(result.totalTopics, 40);
  assert.equal(result.readingPercent, 75);
  assert.equal(result.learningPercent, 50);
  assert.equal(result.revisionCoveragePercent, 30);
  assert.equal(result.revisionDepth.learnedZeroRevisionsCount, 8);
  assert.equal(result.revisionDepth.revisedBuckets[1], 5);
  assert.equal(result.revisionDepth.revisedBuckets[2], 3);
  assert.equal(result.revisionDepth.revisedBuckets[3], 2);
  assert.equal(result.revisionDepth.revisedBuckets[4], 1);
  assert.equal(result.revisionDepth.revisedBuckets[5], 1);
  assert.equal(result.revisionDepth.totalRevisions, 26);
  assert.equal(result.revisionDepth.avgRevisionsPerLearned, 1.3);
  assert.equal(result.revisionDepth.avgRevisionsPerRevised, 2.17);
  assert.equal(result.retentionHealth.upToDateCount, 16);
  assert.equal(result.retentionHealth.overdueCount, 4);
  assert.equal(result.retentionHealth.retentionHealthPercent, 80);
});

test('repeated revisions of one topic (>5) do not inflate coverage and create dynamic buckets', () => {
  const cat = makeCategory('dsa', 'DSA');
  const topics = [
    makeTopic('d1', 'sorting', 'dsa'),
    makeTopic('d2', 'graphs', 'dsa'),
    makeTopic('d3', 'archived-note', 'dsa', true), // excluded
  ];
  const now = new Date('2026-12-06T12:00:00').getTime();

  const result = evaluateCategory(cat, topics, {
    readingProgress: {}, // learned without completed reading
    learningStates: {
      d1: { noteId: 'd1', slug: 'sorting', learnedAt: now, learningSource: 'manual' },
    },
    revisions: {
      sorting: Array.from({ length: 7 }, (_, i) => ({
        id: `r-${i}`,
        topicSlug: 'sorting',
        revisedAt: now - i * 1000,
      })),
    },
    now,
  });

  assert.equal(result.totalTopics, 2);
  assert.equal(result.readingPercent, 0);
  assert.equal(result.learningPercent, 50);
  assert.equal(result.revisionCoveragePercent, 50);
  assert.equal(result.revisionDepth.maxRevisionCount, 7);
  assert.equal(result.revisionDepth.revisedBuckets[7], 1);
});

test('global metrics aggregate across total eligible notes rather than unweighted category averages', () => {
  const catA = makeCategory('a', 'A');
  const catB = makeCategory('b', 'B');
  const topics = [
    makeTopic('a1', 'a1', 'a'),
    makeTopic('b1', 'b1', 'b'),
    makeTopic('b2', 'b2', 'b'),
    makeTopic('b3', 'b3', 'b'),
  ];

  const { global } = evaluateAllCategories([catA, catB], topics, {
    readingProgress: { a1: 1 }, // 100% of A, 0% of B -> unweighted avg would be 50%, true global is 25%
    learningStates: {},
    revisions: {},
  });

  assert.equal(global.totalTopics, 4);
  assert.equal(global.readingPercent, 25);
});
