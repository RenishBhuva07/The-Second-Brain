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
import { getCategoryReadingProgress } from '../src/lib/readingProgress.ts';
import type { Category, Note } from '../src/types/content.ts';

function makeNote(slug: string, category: string): Note {
  return {
    id: `id-${slug}`,
    meta: {
      id: `id-${slug}`,
      slug,
      title: slug,
      category,
      description: 'Test note',
      tags: [category],
      readingTime: 5,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      source: 'builtin',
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
