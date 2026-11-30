import test from 'node:test';
import assert from 'node:assert/strict';

// Mock localStorage in global scope for testing persistence
const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => { storage.clear(); },
};
(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
};

import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import { generateSlug, stripMdxMeta, estimateReadingTime } from '../src/lib/noteUtils.ts';
import {
  cascadeCleanupNoteStorage,
  USER_DATA_STORAGE_KEY,
  READING_PROGRESS_STORAGE_KEY,
  REVISION_STORAGE_KEY,
} from '../src/lib/cascadeCleanup.ts';
import {
  loadStoredFavorites,
  saveStoredFavorites,
} from '../src/lib/favorites.ts';
import { readStorage, writeStorage } from '../src/lib/storage.ts';
import type { Note } from '../src/types/content.ts';

const mockBuiltinNotes: Note[] = [
  {
    id: '11111111-1111-5111-8111-111111111111',
    meta: {
      id: '11111111-1111-5111-8111-111111111111',
      slug: 'javascript-closures',
      title: 'JavaScript Closures',
      description: 'How closures capture variables.',
      category: 'javascript',
      subcategory: 'Functions',
      tags: ['JavaScript', 'Closures'],
      readingTime: 5,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      source: 'builtin',
    },
    content: 'export const meta = { slug: "javascript-closures" };\n\n## What a closure is\nA closure captures variables.',
  },
  {
    id: '22222222-2222-5222-8222-222222222222',
    meta: {
      id: '22222222-2222-5222-8222-222222222222',
      slug: 'react-rendering',
      title: 'React Rendering',
      description: 'How React renders components.',
      category: 'react',
      tags: ['React'],
      readingTime: 4,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      source: 'builtin',
    },
    content: '## React Rendering\nComponents return JSX.',
  },
];

test('1. Note Utils: slug generation, MDX meta stripping and reading time', () => {
  assert.equal(generateSlug('My Custom Note! (v2)'), 'my-custom-note-v2');
  assert.equal(generateSlug(''), 'untitled-note');

  const rawMdx = `export const meta = {\n  slug: 'test',\n  title: 'Test'\n};\n\n## Actual Content\nHello world`;
  assert.equal(stripMdxMeta(rawMdx), '## Actual Content\nHello world');

  const plainMdx = '## Title\nSimple text content without meta header.';
  assert.equal(stripMdxMeta(plainMdx), plainMdx);

  assert.ok(estimateReadingTime('word '.repeat(300)) >= 2);
});

test('2. CRUD: create a new user note with custom fields and tags', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(mockBuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const created = await compositeRepo.createNote({
    title: 'Custom State Machines',
    slug: 'custom-state-machines',
    description: 'A deep dive into hierarchical state machines in TypeScript.',
    category: 'typescript',
    subcategory: 'Architecture',
    tags: ['State Machines', 'TypeScript'],
    content: '## State Machines\n\n<Callout type="tip" title="Tip">\nFSMs prevent impossible states.\n</Callout>',
    readingTime: 6,
  });

  assert.equal(created.meta.title, 'Custom State Machines');
  assert.equal(created.meta.slug, 'custom-state-machines');
  assert.equal(created.meta.source, 'user');
  assert.equal(created.meta.category, 'typescript');
  assert.equal(created.meta.subcategory, 'Architecture');
  assert.deepEqual(created.meta.tags, ['State Machines', 'TypeScript']);

  // Check it is retrievable
  const found = await compositeRepo.getNoteBySlug('custom-state-machines');
  assert.ok(found);
  assert.equal(found.id, created.id);
  assert.equal(found.meta.title, 'Custom State Machines');
});

test('3. CRUD: automatic slug collision resolution on note creation', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(mockBuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  // Try creating a note with existing slug 'javascript-closures'
  const note1 = await compositeRepo.createNote({
    title: 'Another JavaScript Closures Note',
    slug: 'javascript-closures',
    category: 'javascript',
    tags: ['JS'],
    content: 'My custom notes on closures',
  });

  assert.equal(note1.meta.slug, 'javascript-closures-1');

  // Try creating another one
  const note2 = await compositeRepo.createNote({
    title: 'Yet Another Closures',
    slug: 'javascript-closures',
    category: 'javascript',
    tags: ['JS'],
    content: 'Third note',
  });

  assert.equal(note2.meta.slug, 'javascript-closures-2');
});

test('4. CRUD: update user note fields and content', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(mockBuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const note = await compositeRepo.createNote({
    title: 'Initial Title',
    slug: 'initial-slug',
    category: 'javascript',
    tags: ['Tag1'],
    content: 'Initial content',
  });

  const updated = await compositeRepo.updateNote(note.id, {
    title: 'Updated Title',
    tags: ['Tag1', 'Tag2'],
    content: 'Updated content with new sections',
  });

  assert.equal(updated.meta.title, 'Updated Title');
  assert.deepEqual(updated.meta.tags, ['Tag1', 'Tag2']);
  assert.equal(updated.content, 'Updated content with new sections');

  const fetched = await compositeRepo.getNoteById(note.id);
  assert.equal(fetched?.meta.title, 'Updated Title');
});

test('5. Copy-on-Write (COW): updating a built-in note creates local override without altering built-in source', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(mockBuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const builtinId = mockBuiltinNotes[0].id;
  const originalBuiltin = await builtinRepo.getNoteById(builtinId);
  assert.equal(originalBuiltin?.meta.title, 'JavaScript Closures');
  assert.equal(originalBuiltin?.meta.source, 'builtin');

  // Perform update via Composite repository
  const overridden = await compositeRepo.updateNote(builtinId, {
    title: 'JavaScript Closures (Annotated)',
    content: '## My Custom Notes on Closures\nPersonal annotations added.',
  });

  assert.equal(overridden.id, builtinId);
  assert.equal(overridden.meta.title, 'JavaScript Closures (Annotated)');
  assert.equal(overridden.meta.source, 'user');

  // Builtin repository remains 100% pristine and unmodified!
  const pristineBuiltin = await builtinRepo.getNoteById(builtinId);
  assert.equal(pristineBuiltin?.meta.title, 'JavaScript Closures');
  assert.equal(pristineBuiltin?.meta.source, 'builtin');

  // Composite repository returns the overridden note
  const compositeView = await compositeRepo.getNoteById(builtinId);
  assert.equal(compositeView?.meta.title, 'JavaScript Closures (Annotated)');
});

test('6. Tombstones: deleting a built-in note hides it through tombstone', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(mockBuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const builtinSlug = 'react-rendering';
  const initial = await compositeRepo.getNoteBySlug(builtinSlug);
  assert.ok(initial);

  // Delete built-in note
  const deleted = await compositeRepo.deleteNote(builtinSlug);
  assert.equal(deleted, true);

  // Verify hidden from composite views
  const hidden = await compositeRepo.getNoteBySlug(builtinSlug);
  assert.equal(hidden, null);

  const allNotes = await compositeRepo.getAllNotes();
  assert.equal(allNotes.some((n) => n.meta.slug === builtinSlug), false);

  // Verify built-in repository was untouched
  const stillInBuiltin = await builtinRepo.getNoteBySlug(builtinSlug);
  assert.ok(stillInBuiltin);
});

test('7. Cascade Cleanup: removes note from bookmarks, favorites, reading progress, and revisions', () => {
  const targetSlug = 'test-topic-to-delete';
  const otherSlug = 'other-topic-preserved';

  // Seed storage
  saveStoredFavorites([targetSlug, otherSlug]);
  writeStorage(USER_DATA_STORAGE_KEY, {
    bookmarks: [targetSlug, otherSlug],
    recent: [
      { slug: targetSlug, viewedAt: Date.now() },
      { slug: otherSlug, viewedAt: Date.now() },
    ],
  });
  writeStorage(READING_PROGRESS_STORAGE_KEY, {
    [targetSlug]: 0.85,
    [otherSlug]: 0.4,
  });
  writeStorage(REVISION_STORAGE_KEY, {
    [targetSlug]: [
      { id: 'rev-1', topicSlug: targetSlug, revisedAt: Date.now() },
    ],
    [otherSlug]: [
      { id: 'rev-2', topicSlug: otherSlug, revisedAt: Date.now() },
    ],
  });

  // Verify seeds
  assert.deepEqual(loadStoredFavorites(), [targetSlug, otherSlug]);

  // Execute cascade cleanup
  const result = cascadeCleanupNoteStorage(targetSlug);
  assert.equal(result.slug, targetSlug);
  assert.equal(result.removedFromFavorites, true);
  assert.equal(result.removedFromBookmarks, true);
  assert.equal(result.removedFromReadingProgress, true);
  assert.equal(result.removedFromRevisions, true);

  // Verify targetSlug is completely gone from all 4 stores
  const favsAfter = loadStoredFavorites();
  assert.deepEqual(favsAfter, [otherSlug]);

  const userDataAfter = readStorage<{ bookmarks: string[]; recent: { slug: string }[] }>(
    USER_DATA_STORAGE_KEY,
    { bookmarks: [], recent: [] }
  );
  assert.deepEqual(userDataAfter.bookmarks, [otherSlug]);
  assert.deepEqual(userDataAfter.recent.map((r) => r.slug), [otherSlug]);

  const progressAfter = readStorage<Record<string, number>>(READING_PROGRESS_STORAGE_KEY, {});
  assert.equal(targetSlug in progressAfter, false);
  assert.equal(progressAfter[otherSlug], 0.4);

  const revisionsAfter = readStorage<Record<string, unknown[]>>(REVISION_STORAGE_KEY, {});
  assert.equal(targetSlug in revisionsAfter, false);
  assert.ok(otherSlug in revisionsAfter);
});
