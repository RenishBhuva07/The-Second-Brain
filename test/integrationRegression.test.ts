import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Global localStorage mock for tests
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

import { slugToUUID } from '../src/lib/uuid.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import { searchTopics, updateSearchIndex } from '../src/lib/search.ts';
import { calculateLibraryReadingStats } from '../src/lib/readingProgress.ts';
import {
  addTopicRevision,
  computeRevisionOverviewStats,
  type RevisionStore,
} from '../src/lib/revisionService.ts';
import { cascadeCleanupNoteStorage } from '../src/lib/cascadeCleanup.ts';
import {
  addFavoriteSlug,
  loadStoredFavorites,
  saveStoredFavorites,
} from '../src/lib/favorites.ts';
import { readStorage, writeStorage } from '../src/lib/storage.ts';
import type { Note } from '../src/types/content.ts';

function loadAllBuiltinMdxNotes(): Note[] {
  const contentDir = path.resolve('src/content');
  const files = fs.readdirSync(contentDir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.mdx'));

  const notes: Note[] = [];
  for (const relPath of files) {
    const fullPath = path.join(contentDir, relPath);
    const raw = fs.readFileSync(fullPath, 'utf8');

    const slugMatch = raw.match(/slug:\s*['"]([^'"]+)['"]/);
    const titleMatch = raw.match(/title:\s*['"]([^'"]+)['"]/);
    const categoryMatch = raw.match(/category:\s*['"]([^'"]+)['"]/);
    const subcategoryMatch = raw.match(/subcategory:\s*['"]([^'"]+)['"]/);
    const descMatch = raw.match(/description:\s*['"]([^'"]+)['"]/);
    const readingTimeMatch = raw.match(/readingTime:\s*(\d+)/);

    const slug = slugMatch ? slugMatch[1] : path.basename(relPath, '.mdx');
    const title = titleMatch ? titleMatch[1] : slug;
    const category = categoryMatch ? categoryMatch[1] : 'general';
    const subcategory = subcategoryMatch ? subcategoryMatch[1] : undefined;
    const description = descMatch ? descMatch[1] : '';
    const readingTime = readingTimeMatch ? parseInt(readingTimeMatch[1], 10) : 5;
    const id = slugToUUID(slug);

    notes.push({
      id,
      meta: {
        id,
        slug,
        title,
        category,
        subcategory,
        description,
        tags: [category],
        readingTime,
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
        source: 'builtin',
      },
      content: raw,
      plainText: raw,
      codeExamples: 1,
      toc: [],
    });
  }

  return notes;
}

const all27BuiltinNotes = loadAllBuiltinMdxNotes();

test('1. Data Integrity: all 27 original MDX notes load with deterministic RFC 4122 v5 UUIDs', () => {
  assert.equal(all27BuiltinNotes.length, 27, 'Must have exactly 27 built-in MDX topics in src/content');

  const seenSlugs = new Set<string>();
  const seenIds = new Set<string>();

  for (const topic of all27BuiltinNotes) {
    assert.ok(topic.id, `Topic ${topic.meta.slug} must have an ID`);
    assert.equal(topic.meta.source, 'builtin', `Topic ${topic.meta.slug} must have source 'builtin'`);
    assert.ok(topic.meta.title, `Topic ${topic.meta.slug} must have a title`);
    assert.ok(topic.meta.category, `Topic ${topic.meta.slug} must have a category`);
    assert.ok(Array.isArray(topic.meta.tags), `Topic ${topic.meta.slug} must have tags array`);
    assert.ok(typeof topic.meta.readingTime === 'number', `Topic ${topic.meta.slug} must have readingTime`);

    // Verify UUID is deterministic from slug
    const expectedId = slugToUUID(topic.meta.slug);
    assert.equal(topic.id, expectedId, `Topic ${topic.meta.slug} UUID must match deterministic slugToUUID output`);

    // Verify uniqueness
    assert.ok(!seenSlugs.has(topic.meta.slug), `Duplicate slug detected: ${topic.meta.slug}`);
    assert.ok(!seenIds.has(topic.id), `Duplicate ID detected: ${topic.id}`);

    seenSlugs.add(topic.meta.slug);
    seenIds.add(topic.id);
  }
});

test('2. UUID Determinism: regenerating UUID for any slug produces identical UUIDs across runs', () => {
  const sampleSlugs = [
    'javascript-closures',
    'react-rendering',
    'nodejs-event-loop',
    'dsa-binary-search',
    'typescript-generics',
  ];

  for (const slug of sampleSlugs) {
    const first = slugToUUID(slug);
    const second = slugToUUID(slug);
    const third = slugToUUID(slug);
    assert.equal(first, second);
    assert.equal(second, third);
  }
});

test('3. Restoration Workflow: restoring a deleted built-in note removes tombstone and restores visibility', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(all27BuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const targetSlug = all27BuiltinNotes[0].meta.slug;
  const initialTotal = (await compositeRepo.getAllNotes()).length;
  assert.equal(initialTotal, 27);

  // 1. Delete the built-in note (creates tombstone)
  await compositeRepo.deleteNote(targetSlug);
  const afterDeleteNotes = await compositeRepo.getAllNotes();
  assert.equal(afterDeleteNotes.length, 26);
  assert.equal(await compositeRepo.getNoteBySlug(targetSlug), null);

  // 2. Restore the built-in note
  const restored = await compositeRepo.restoreNote(targetSlug);
  assert.equal(restored, true);

  // 3. Verify it is visible again
  const afterRestoreNotes = await compositeRepo.getAllNotes();
  assert.equal(afterRestoreNotes.length, 27);
  const restoredNote = await compositeRepo.getNoteBySlug(targetSlug);
  assert.ok(restoredNote);
  assert.equal(restoredNote.meta.slug, targetSlug);
});

test('4. End-to-End COW & Tombstone Lifecycle on Built-in Notes', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(all27BuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const targetNote = all27BuiltinNotes[1];
  const targetId = targetNote.id;

  // Update built-in note (triggers COW)
  const cowNote = await compositeRepo.updateNote(targetId, {
    title: 'Customized Built-in Title',
    content: '## Overridden content\nCustom notes here.',
  });
  assert.equal(cowNote.id, targetId);
  assert.equal(cowNote.meta.source, 'user');
  assert.equal(cowNote.meta.title, 'Customized Built-in Title');

  // Verify composite repo serves overridden note
  const retrievedOverridden = await compositeRepo.getNoteById(targetId);
  assert.equal(retrievedOverridden?.meta.title, 'Customized Built-in Title');

  // Built-in repository source remains untouched!
  const originalInBuiltin = await builtinRepo.getNoteById(targetId);
  assert.equal(originalInBuiltin?.meta.title, targetNote.meta.title);

  // Now delete the overridden note (should delete local override AND create tombstone)
  await compositeRepo.deleteNote(targetId);

  // Note should not be returned by compositeRepo
  const afterDelete = await compositeRepo.getNoteById(targetId);
  assert.equal(afterDelete, null);
  const allAfterDelete = await compositeRepo.getAllNotes();
  assert.equal(allAfterDelete.some((n) => n.id === targetId), false);
});

test('5. Reading progress calculation works accurately with mixed note sources', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(all27BuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  // Add a user note
  const userNote = await compositeRepo.createNote({
    title: 'User Architecture Guide',
    slug: 'user-architecture-guide',
    category: 'system-design',
    tags: ['Architecture'],
    content: 'Word '.repeat(400),
    readingTime: 3,
  });

  const allNotes = await compositeRepo.getAllNotes();
  assert.equal(allNotes.length, 28);

  const sampleProgressMap = {
    [all27BuiltinNotes[0].meta.slug]: 1.0, // Completed
    [userNote.meta.slug]: 0.5,             // In progress
  };

  const stats = calculateLibraryReadingStats(allNotes, sampleProgressMap);
  assert.equal(stats.totalTopics, 28);
  assert.equal(stats.completedTopics, 1);
  assert.equal(stats.inProgressTopics, 1);
  assert.equal(stats.unstartedTopics, 26);
  assert.ok(stats.overallPercent > 0);
});

test('6. Revision calculations work seamlessly on user and built-in notes', async () => {
  let store: RevisionStore = {};

  const slugBuiltin = all27BuiltinNotes[0].meta.slug;
  const slugUser = 'custom-user-note';

  // Mark revisions
  const res1 = addTopicRevision(store, slugBuiltin, { remarks: 'Revised closures' });
  store = res1.updatedStore;

  const res2 = addTopicRevision(store, slugUser, { remarks: 'Revised custom note' });
  store = res2.updatedStore;

  const stats = computeRevisionOverviewStats(store);
  assert.equal(stats.totalRevisions, 2);
  assert.equal(stats.uniqueTopicsRevised, 2);
});

test('7. Search Index updates reactively when creating, modifying, and deleting notes', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(all27BuiltinNotes);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  let currentNotes = await compositeRepo.getAllNotes();
  updateSearchIndex(currentNotes);

  // Search for unique term that doesn't exist yet
  assert.equal(searchTopics('ZylophoneQueryTerm', currentNotes).length, 0);

  // Create a note containing this term
  const newNote = await compositeRepo.createNote({
    title: 'ZylophoneQueryTerm Deep Dive',
    slug: 'zylophone-query-term',
    category: 'javascript',
    tags: ['ZylophoneTag'],
    content: 'Explaining ZylophoneQueryTerm in detail.',
  });

  currentNotes = await compositeRepo.getAllNotes();
  updateSearchIndex(currentNotes);

  const found = searchTopics('ZylophoneQueryTerm', currentNotes);
  assert.equal(found.length, 1);
  assert.equal(found[0].meta.slug, newNote.meta.slug);

  // Delete the note
  await compositeRepo.deleteNote(newNote.id);
  currentNotes = await compositeRepo.getAllNotes();
  updateSearchIndex(currentNotes);

  const foundAfterDelete = searchTopics('ZylophoneQueryTerm', currentNotes);
  assert.equal(foundAfterDelete.length, 0);
});

test('8. Favorites & Bookmarks remain strictly independent', () => {
  storage.clear();
  const slug = 'test-independent-features';

  // 1. Add favorite
  let favs = addFavoriteSlug([], slug);
  saveStoredFavorites(favs);

  // 2. Add bookmark
  const userData = { bookmarks: [slug], recent: [] };
  writeStorage('second-brain.user-data', userData);

  // Verify both exist independently
  assert.deepEqual(loadStoredFavorites(), [slug]);
  assert.deepEqual(readStorage('second-brain.user-data', { bookmarks: [] }).bookmarks, [slug]);

  // Remove favorite - bookmark must remain untouched!
  favs = [];
  saveStoredFavorites(favs);
  assert.deepEqual(loadStoredFavorites(), []);
  assert.deepEqual(readStorage('second-brain.user-data', { bookmarks: [] }).bookmarks, [slug]);

  // Cascade cleanup removes both when note is deleted
  cascadeCleanupNoteStorage(slug);
  assert.deepEqual(readStorage('second-brain.user-data', { bookmarks: [] }).bookmarks, []);
});
