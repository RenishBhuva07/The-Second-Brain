import test from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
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
  },
};

import { categories } from '../src/data/categories.ts';
import {
  READING_PROGRESS_THRESHOLDS,
  advanceActiveReadingDwellMs,
  calculateLibraryReadingStats,
  classifyReadingProgressState,
  computeContentReadingProgress,
  computeRequiredShortNoteDwellMs,
  getCategoryReadingProgress,
  getReadingProgress,
  getReadingProgressStorageKey,
  isReadingCompleted,
  mergeMonotonicProgress,
  mergeProgressMaps,
  removeReadingProgress,
  resetReadingProgressCache,
  resolvePersistableReadingProgress,
  saveReadingProgress,
  syncReadingProgressCache,
} from '../src/lib/readingProgress.ts';
import type { Category, Note } from '../src/types/content.ts';

function makeNote(slug: string, category: string, extra?: Partial<Note['meta']>): Note {
  return {
    id: extra?.id ?? `id-${slug}`,
    meta: {
      id: extra?.id ?? `id-${slug}`,
      slug,
      title: slug,
      category,
      description: 'Test note',
      tags: [category],
      readingTime: 5,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      source: 'builtin',
      ...extra,
    },
    plainText: 'Test content',
    codeExamples: 0,
    toc: [],
  };
}

test('getCategoryReadingProgress computes completed, in-progress, and percentage using >= 0.9 threshold', () => {
  const jsCategory = categories.find((c) => c.slug === 'javascript') as Category;
  const notes: Note[] = [
    makeNote('js-1', 'javascript'),
    makeNote('js-2', 'javascript'),
    makeNote('js-3', 'javascript'),
    makeNote('js-4', 'javascript'),
    makeNote('js-5', 'javascript'),
    makeNote('js-6', 'javascript'),
    makeNote('js-7', 'javascript'),
    makeNote('js-8', 'javascript'),
    makeNote('react-1', 'react'),
  ];

  const progressMap: Record<string, number> = {
    'js-1': 0.9,  // completed
    'js-2': 1.0,  // completed
    'js-3': 0.89, // in progress (< 0.9)
    'js-4': 0.1,  // in progress (> 0.05)
    'js-5': 0.05, // unstarted (<= 0.05)
    'react-1': 1.0,
  };

  const result = getCategoryReadingProgress(jsCategory, notes, progressMap);

  assert.equal(result.categorySlug, 'javascript');
  assert.equal(result.categoryTitle, 'JavaScript');
  assert.equal(result.accent, jsCategory.accent);
  assert.equal(result.totalTopics, 8);
  assert.equal(result.completedTopics, 2);
  assert.equal(result.inProgressTopics, 2);
  assert.equal(result.percent, 25);
});

test('getCategoryReadingProgress safely handles empty categories and zero progress', () => {
  const dsaCategory = categories.find((c) => c.slug === 'dsa') as Category;

  const emptyResult = getCategoryReadingProgress(dsaCategory, [], {});
  assert.equal(emptyResult.totalTopics, 0);
  assert.equal(emptyResult.completedTopics, 0);
  assert.equal(emptyResult.inProgressTopics, 0);
  assert.equal(emptyResult.percent, 0);
  assert.equal(Number.isNaN(emptyResult.percent), false);

  const zeroProgressResult = getCategoryReadingProgress(
    dsaCategory,
    [makeNote('dsa-1', 'dsa'), makeNote('dsa-2', 'dsa')],
    {}
  );
  assert.equal(zeroProgressResult.totalTopics, 2);
  assert.equal(zeroProgressResult.completedTopics, 0);
  assert.equal(zeroProgressResult.percent, 0);
});

test('getCategoryReadingProgress clamps invalid or out-of-range progress values safely', () => {
  const tsCategory = categories.find((c) => c.slug === 'typescript') as Category;
  const notes = [makeNote('ts-1', 'typescript'), makeNote('ts-2', 'typescript')];

  const result = getCategoryReadingProgress(tsCategory, notes, {
    'ts-1': 2.5,
    'ts-2': Number.NaN,
  });

  assert.equal(result.completedTopics, 1);
  assert.equal(result.inProgressTopics, 0);
  assert.equal(result.percent, 50);

  const allOver = getCategoryReadingProgress(tsCategory, notes, {
    'ts-1': 5,
    'ts-2': Infinity,
  });
  assert.ok(allOver.percent <= 100);
  assert.ok(allOver.percent >= 0);
});

test('getCategoryReadingProgress updates when notes are created, deleted, completed, or moved', () => {
  const reactCategory = categories.find((c) => c.slug === 'react') as Category;
  const nodeCategory = categories.find((c) => c.slug === 'nodejs') as Category;

  const initialNotes = [makeNote('r-1', 'react'), makeNote('r-2', 'react')];
  const progressMap = { 'r-1': 1, 'r-2': 0.2 };

  assert.equal(getCategoryReadingProgress(reactCategory, initialNotes, progressMap).percent, 50);

  // Note completed
  const afterComplete = { ...progressMap, 'r-2': 0.95 };
  assert.equal(getCategoryReadingProgress(reactCategory, initialNotes, afterComplete).percent, 100);

  // Note created in react
  const afterCreate = [...initialNotes, makeNote('r-3', 'react'), makeNote('r-4', 'react')];
  assert.equal(getCategoryReadingProgress(reactCategory, afterCreate, afterComplete).percent, 50);

  // Note moved from react to nodejs
  const afterMove = afterCreate.map((note) =>
    note.meta.slug === 'r-2'
      ? { ...note, meta: { ...note.meta, category: 'nodejs' } }
      : note
  );
  assert.equal(getCategoryReadingProgress(reactCategory, afterMove, afterComplete).totalTopics, 3);
  assert.equal(getCategoryReadingProgress(reactCategory, afterMove, afterComplete).completedTopics, 1);
  assert.equal(getCategoryReadingProgress(nodeCategory, afterMove, afterComplete).totalTopics, 1);
  assert.equal(getCategoryReadingProgress(nodeCategory, afterMove, afterComplete).completedTopics, 1);
  assert.equal(getCategoryReadingProgress(nodeCategory, afterMove, afterComplete).percent, 100);

  // Note deleted
  const afterDelete = afterMove.filter((note) => note.meta.slug !== 'r-1');
  assert.equal(getCategoryReadingProgress(reactCategory, afterDelete, afterComplete).totalTopics, 2);
  assert.equal(getCategoryReadingProgress(reactCategory, afterDelete, afterComplete).completedTopics, 0);
  assert.equal(getCategoryReadingProgress(reactCategory, afterDelete, afterComplete).percent, 0);
});

test('every configured category defines a unique slug, accent, and icon component', () => {
  const slugs = new Set<string>();
  for (const category of categories) {
    assert.ok(category.slug);
    assert.equal(slugs.has(category.slug), false);
    slugs.add(category.slug);
    assert.ok(category.accent.startsWith('#'));
    assert.ok(category.icon, `Category ${category.slug} must define an icon`);
  }
});

test('centralized reading states classify boundaries and sum to total active notes', () => {
  assert.equal(READING_PROGRESS_THRESHOLDS.notStartedMax, 0.05);
  assert.equal(READING_PROGRESS_THRESHOLDS.completedMin, 0.9);

  assert.equal(classifyReadingProgressState(0), 'not_started');
  assert.equal(classifyReadingProgressState(0.05), 'not_started');
  assert.equal(classifyReadingProgressState(0.0501), 'in_progress');
  assert.equal(classifyReadingProgressState(0.8999), 'in_progress');
  assert.equal(classifyReadingProgressState(0.9), 'completed');
  assert.equal(classifyReadingProgressState(1), 'completed');
  assert.equal(isReadingCompleted(0.89), false);
  assert.equal(isReadingCompleted(0.9), true);

  const dsaCategory = categories.find((c) => c.slug === 'dsa') as Category;
  const notes = [
    makeNote('dsa-1', 'dsa'),
    makeNote('dsa-2', 'dsa'),
    makeNote('dsa-3', 'dsa', { source: 'user', id: '11111111-1111-4111-8111-111111111111' }),
    makeNote('dsa-4', 'dsa'),
    makeNote('dsa-5', 'dsa'),
    makeNote('dsa-archived', 'dsa', { isArchived: true }),
  ];
  const progressMap = {
    'dsa-1': 0,
    'dsa-2': 0.05,
    'dsa-3': 0.45,
    'dsa-4': 0.9,
    'dsa-5': 1.0,
    'dsa-archived': 1.0,
  };

  const catResult = getCategoryReadingProgress(dsaCategory, notes, progressMap);
  assert.equal(catResult.totalTopics, 5);
  assert.equal(catResult.completedTopics, 2);
  assert.equal(catResult.inProgressTopics, 1);
  assert.equal(catResult.notStartedTopics, 2);
  assert.equal(
    catResult.completedTopics + catResult.inProgressTopics + catResult.notStartedTopics,
    catResult.totalTopics
  );
  assert.equal(catResult.percent, 40);

  const libStats = calculateLibraryReadingStats(notes, progressMap);
  assert.equal(libStats.totalTopics, 5);
  assert.equal(libStats.completedTopics, 2);
  assert.equal(libStats.inProgressTopics, 1);
  assert.equal(libStats.unstartedTopics, 2);
  assert.equal(libStats.overallPercent, 40);
});

test('monotonic reading progress preserves completion on reopen, refresh, and upward scroll', () => {
  storage.clear();
  resetReadingProgressCache();

  const userId = 'owner-user-1';
  // Initial open at 0
  assert.equal(saveReadingProgress('dsa-big-o', 0, userId), 0);
  // Partial read
  assert.equal(saveReadingProgress('dsa-big-o', 0.45, userId), 0.45);
  // Upward scroll must never reduce progress
  assert.equal(saveReadingProgress('dsa-big-o', 0.2, userId), 0.45);
  // Reach completion
  assert.equal(saveReadingProgress('dsa-big-o', 0.95, userId), 0.95);
  // Reopening or refreshing at scrollY = 0 must preserve 0.95
  assert.equal(saveReadingProgress('dsa-big-o', 0, userId), 0.95);
  assert.equal(getReadingProgress(userId)['dsa-big-o'], 0.95);

  // Scoped cache isolation & authoritative sync
  assert.equal(getReadingProgressStorageKey(userId), 'second-brain.reading-progress.owner-user-1');
  assert.equal(getReadingProgress('other-user')['dsa-big-o'], undefined);

  syncReadingProgressCache({ 'dsa-big-o': 1 }, userId);
  assert.equal(getReadingProgress(userId)['dsa-big-o'], 1);

  assert.equal(mergeMonotonicProgress(0.92, 0.1), 0.92);
  assert.deepEqual(mergeProgressMaps({ a: 0.9, b: 0.3 }, { a: 0.1, b: 0.8, c: 0.5 }), {
    a: 0.9,
    b: 0.8,
    c: 0.5,
  });

  removeReadingProgress('dsa-big-o', userId);
  assert.equal(getReadingProgress(userId)['dsa-big-o'], undefined);
});

test('content-scoped measurement ignores supplementary sections and handles short notes & hidden tabs', () => {
  // Note body ends at 1400px, while Neural Challenges + Links + Related + Nav extend document to 2600px
  // In a 900px viewport, scrolling to 500px brings contentBottom (1400) fully into view (500 + 900 = 1400)
  const mid = computeContentReadingProgress({
    scrollY: 250,
    viewportHeight: 900,
    documentScrollHeight: 2600,
    contentTop: 300,
    contentBottom: 1400,
  });
  assert.equal(mid.isShortNote, false);
  assert.equal(mid.progress, 0.5);

  const endOfContent = computeContentReadingProgress({
    scrollY: 500,
    viewportHeight: 900,
    documentScrollHeight: 2600,
    contentTop: 300,
    contentBottom: 1400,
  });
  assert.equal(endOfContent.progress, 1);

  // Short note whose NoteBody fits inside viewport (contentBottom 780 <= viewportHeight 900)
  // even though supplementary sections push documentScrollHeight to 1800px
  const shortWithFooter = computeContentReadingProgress({
    scrollY: 0,
    viewportHeight: 900,
    documentScrollHeight: 1800,
    contentTop: 300,
    contentBottom: 780,
  });
  assert.equal(shortWithFooter.isShortNote, true);
  assert.equal(shortWithFooter.progress, 0);

  // Short-note dwell scales with content length (15s minimum, 30s cap; never 3s)
  assert.equal(computeRequiredShortNoteDwellMs('Short text with ten words only here right now.', 1), 15_000);
  const mediumWords = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
  assert.equal(computeRequiredShortNoteDwellMs(mediumWords, 1), 21_600);
  const manyWords = Array.from({ length: 500 }, (_, i) => `word${i}`).join(' ');
  assert.equal(computeRequiredShortNoteDwellMs(manyWords, 3), 30_000);

  // Dwell advances only when enabled, stabilized, tab visible, and not idle
  let dwell = 0;
  dwell = advanceActiveReadingDwellMs({
    currentDwellMs: dwell,
    tickMs: 1000,
    isVisible: false, // hidden tab pauses dwell
    isStabilized: true,
    enabled: true,
    nowMs: 10_000,
    lastInteractionAtMs: 9_000,
  });
  assert.equal(dwell, 0);

  dwell = advanceActiveReadingDwellMs({
    currentDwellMs: dwell,
    tickMs: 1000,
    isVisible: true,
    isStabilized: true,
    enabled: true,
    nowMs: 60_000,
    lastInteractionAtMs: 1_000, // idle > 45s pauses dwell
  });
  assert.equal(dwell, 0);

  dwell = advanceActiveReadingDwellMs({
    currentDwellMs: dwell,
    tickMs: 1000,
    isVisible: true,
    isStabilized: true,
    enabled: true,
    nowMs: 10_000,
    lastInteractionAtMs: 9_000,
  });
  assert.equal(dwell, 1000);

  // Guard against false completions during loading / unstabilized mount / automatic hash scroll
  assert.equal(
    resolvePersistableReadingProgress({
      enabled: false,
      isStabilized: true,
      shortNoteCompleted: true,
      scrollProgress: 1,
      hasUserScrolled: true,
      activeDwellMs: 20_000,
    }),
    null
  );
  assert.equal(
    resolvePersistableReadingProgress({
      enabled: true,
      isStabilized: false,
      shortNoteCompleted: false,
      scrollProgress: 0.95,
      hasUserScrolled: false,
      activeDwellMs: 0,
    }),
    null
  );
  assert.equal(
    resolvePersistableReadingProgress({
      enabled: true,
      isStabilized: true,
      shortNoteCompleted: false,
      scrollProgress: 0.95,
      hasUserScrolled: false,
      activeDwellMs: 1_000, // automatic hash jump without interaction/dwell
    }),
    null
  );
  assert.equal(
    resolvePersistableReadingProgress({
      enabled: true,
      isStabilized: true,
      shortNoteCompleted: false,
      scrollProgress: 0.95,
      hasUserScrolled: true,
      activeDwellMs: 1_000,
    }),
    0.95
  );
  assert.equal(
    resolvePersistableReadingProgress({
      enabled: true,
      isStabilized: true,
      shortNoteCompleted: true,
      scrollProgress: 0,
      hasUserScrolled: false,
      activeDwellMs: 15_000,
    }),
    1
  );
});

test('percentage rounding and empty categories remain safe and deterministic', () => {
  const dsaCategory = categories.find((c) => c.slug === 'dsa') as Category;
  const threeNotes = [makeNote('d1', 'dsa'), makeNote('d2', 'dsa'), makeNote('d3', 'dsa')];
  assert.equal(getCategoryReadingProgress(dsaCategory, threeNotes, { d1: 1 }).percent, 33);
  assert.equal(getCategoryReadingProgress(dsaCategory, threeNotes, { d1: 1, d2: 1 }).percent, 67);
  assert.equal(getCategoryReadingProgress(dsaCategory, [], { d1: 1 }).percent, 0);
});

test('canonical notes, personal notes, and Copy-on-Write overrides retain consistent progress', () => {
  const dsaCategory = categories.find((c) => c.slug === 'dsa') as Category;
  const canonical = makeNote('sorting-algorithms', 'dsa', { source: 'builtin' });
  const personal = makeNote('my-trie-note', 'dsa', {
    source: 'user',
    id: '22222222-2222-4222-8222-222222222222',
  });
  const cowOverride = makeNote('sorting-algorithms', 'dsa', {
    source: 'user',
    id: canonical.id,
  });

  const progressMap = {
    'sorting-algorithms': 1,
    'my-trie-note': 0.91,
  };

  const beforeCow = getCategoryReadingProgress(dsaCategory, [canonical, personal], progressMap);
  const afterCow = getCategoryReadingProgress(dsaCategory, [cowOverride, personal], progressMap);

  assert.equal(beforeCow.completedTopics, 2);
  assert.equal(beforeCow.percent, 100);
  assert.deepEqual(afterCow, beforeCow);
});
