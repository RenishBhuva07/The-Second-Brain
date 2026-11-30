import test from 'node:test';
import assert from 'node:assert/strict';

import { searchTopics, updateSearchIndex } from '../src/lib/search.ts';
import { slugToUUID } from '../src/lib/uuid.ts';
import type { Note } from '../src/types/content.ts';

function createMockNote(slug: string, title: string, category: string, plainText: string): Note {
  const id = slugToUUID(slug);
  return {
    id,
    meta: {
      id,
      source: 'builtin',
      slug,
      title,
      category,
      description: `Description of ${title}`,
      tags: [category, 'mock'],
      readingTime: 3,
      createdAt: '2026-11-20',
      updatedAt: '2026-11-20',
    },
    plainText,
    codeExamples: 0,
    toc: [],
  };
}

test('1. Dynamic search: indexes initial notes', () => {
  const notes: Note[] = [
    createMockNote('dynamic-react-rendering', 'Dynamic React Rendering', 'react', 'Learn about reconciliation and virtual DOM.'),
    createMockNote('nodejs-worker-threads', 'Node.js Worker Threads', 'nodejs', 'Multithreading and CPU-bound concurrency in Node.'),
  ];

  updateSearchIndex(notes);

  const results = searchTopics('reconciliation');
  assert.equal(results.length, 1);
  assert.equal(results[0].meta.slug, 'dynamic-react-rendering');
});

test('2. Dynamic search: re-indexing on note creation finds new notes', () => {
  const initialNotes: Note[] = [
    createMockNote('topic-one', 'First Topic', 'javascript', 'Initial content'),
  ];
  updateSearchIndex(initialNotes);

  assert.equal(searchTopics('Kubernetes').length, 0);

  // Simulate note creation and re-indexing
  const updatedNotes: Note[] = [
    ...initialNotes,
    createMockNote('kubernetes-orchestration', 'Kubernetes Orchestration', 'system-design', 'Container orchestration and pods scaling.'),
  ];
  updateSearchIndex(updatedNotes);

  const results = searchTopics('Kubernetes');
  assert.equal(results.length, 1);
  assert.equal(results[0].meta.slug, 'kubernetes-orchestration');
});

test('3. Dynamic search: re-indexing on note deletion excludes deleted note', () => {
  const notes: Note[] = [
    createMockNote('note-a', 'Alpha Note', 'javascript', 'Unique keyword xylophone in note A'),
    createMockNote('note-b', 'Beta Note', 'javascript', 'Content in note B'),
  ];
  updateSearchIndex(notes);

  assert.equal(searchTopics('xylophone').length, 1);

  // Simulate note deletion and re-indexing
  const remaining = notes.filter((n) => n.meta.slug !== 'note-a');
  updateSearchIndex(remaining);

  const results = searchTopics('xylophone');
  assert.equal(results.length, 0);
});

test('4. Dynamic search: accepts custom notes override parameter', () => {
  const globalNotes = [createMockNote('global-1', 'Global Topic', 'javascript', 'Global text')];
  updateSearchIndex(globalNotes);

  const customNotes = [createMockNote('custom-1', 'Custom Query Note', 'react', 'Special isolated text')];

  const results = searchTopics('Special', customNotes);
  assert.equal(results.length, 1);
  assert.equal(results[0].meta.slug, 'custom-1');
});
