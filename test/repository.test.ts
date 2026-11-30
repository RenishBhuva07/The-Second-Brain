import test from 'node:test';
import assert from 'node:assert/strict';

import { slugToUUID, generateRandomUUID } from '../src/lib/uuid.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import type { Note } from '../src/types/content.ts';

// UUID v5 regex: 8-4-4-4-12, version 5, variant [89ab]
const UUID_V5_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createSampleBuiltinNotes(): Note[] {
  const sampleSlugs = [
    { slug: 'javascript-closures', title: 'JavaScript Closures', category: 'javascript' },
    { slug: 'javascript-promises', title: 'JavaScript Promises', category: 'javascript' },
    { slug: 'react-hooks', title: 'React Hooks', category: 'react' },
    { slug: 'react-reconciliation', title: 'Reconciliation', category: 'react' },
  ];

  return sampleSlugs.map((s) => {
    const id = slugToUUID(s.slug);
    return {
      id,
      meta: {
        id,
        source: 'builtin' as const,
        slug: s.slug,
        title: s.title,
        category: s.category,
        description: `Description for ${s.title}`,
        tags: [s.category, 'sample'],
        readingTime: 5,
        createdAt: '2026-11-01',
        updatedAt: '2026-11-01',
      },
      content: `## ${s.title}\n\nSample content.`,
      plainText: `${s.title} Sample content.`,
      codeExamples: 1,
      toc: [{ id: s.slug, text: s.title, level: 2 as const }],
      Content: (() => null) as unknown as Note['Content'],
    };
  });
}

test('1. Deterministic UUID generation: produces valid RFC 4122 v5 UUIDs', () => {
  const slug = 'javascript-closures';
  const uuid1 = slugToUUID(slug);
  const uuid2 = slugToUUID(slug);

  assert.match(uuid1, UUID_V5_REGEX, 'UUID must match RFC 4122 v5 format');
  assert.equal(uuid1, uuid2, 'Deterministic UUID must return identical result for the same slug');

  const differentUuid = slugToUUID('react-virtual-dom');
  assert.notEqual(uuid1, differentUuid, 'Different slugs must produce different UUIDs');
});

test('2. Random UUID generation: produces valid RFC 4122 v4 UUIDs', () => {
  const id1 = generateRandomUUID();
  const id2 = generateRandomUUID();

  assert.match(id1, UUID_V4_REGEX, 'Random UUID must match RFC 4122 v4 format');
  assert.notEqual(id1, id2, 'Successive random UUIDs must be distinct');
});

test('3. BuiltinNoteRepository: read-only access and slug/id lookups', async () => {
  const sampleNotes = createSampleBuiltinNotes();
  const repo = new BuiltinNoteRepository(sampleNotes);

  const all = await repo.getAllNotes();
  assert.equal(all.length, sampleNotes.length);

  const bySlug = await repo.getNoteBySlug('javascript-closures');
  assert.ok(bySlug);
  assert.equal(bySlug.meta.title, 'JavaScript Closures');
  assert.equal(bySlug.meta.source, 'builtin');

  const byId = await repo.getNoteById(bySlug.id);
  assert.ok(byId);
  assert.equal(byId.meta.slug, 'javascript-closures');

  // Verify write operations are disallowed
  await assert.rejects(
    () => repo.createNote({ title: 'New', category: 'javascript', description: '', content: '' }),
    /read-only/
  );
  await assert.rejects(
    () => repo.updateNote(bySlug.id, { title: 'Updated' }),
    /read-only/
  );
  await assert.rejects(
    () => repo.deleteNote(bySlug.id),
    /read-only/
  );
});

test('4. LocalNoteRepository: creates user note without serializing React components', async () => {
  const db = createMemoryNotesDb();
  const repo = new LocalNoteRepository(db);

  const created = await repo.createNote({
    title: 'Custom User Guide',
    category: 'javascript',
    description: 'A custom guide for closures and scope.',
    content: '## Overview\n\nHere is some code:\n```javascript\nconst a = 10;\n```\n## Deep Dive\n\nMore details.',
    tags: ['guide', 'custom'],
  });

  assert.ok(created.id);
  assert.match(created.id, UUID_V4_REGEX);
  assert.equal(created.meta.source, 'user');
  assert.equal(created.meta.slug, 'custom-user-guide');
  assert.equal(created.codeExamples, 1);
  assert.equal(created.toc.length, 2);
  assert.equal(created.toc[0].text, 'Overview');
  assert.equal(created.toc[1].text, 'Deep Dive');
  assert.equal(created.Content, undefined, 'User notes must have undefined Content (never serialized)');

  // Verify stored in DB is strictly serializable
  const stored = await db.getUserNoteById(created.id);
  assert.ok(stored);
  assert.equal(typeof stored.id, 'string');
  assert.equal(typeof stored.content, 'string');
  assert.equal('Content' in stored, false, 'No Content property should exist in stored data');
});

test('5. LocalNoteRepository: update and delete operations', async () => {
  const db = createMemoryNotesDb();
  const repo = new LocalNoteRepository(db);

  const created = await repo.createNote({
    title: 'Initial Title',
    category: 'react',
    description: 'Initial description',
    content: '## Section One\n\nInitial content.',
  });

  const updated = await repo.updateNote(created.id, {
    title: 'Updated Title',
    content: '## New Section\n\nUpdated content with code:\n```typescript\nconst x = 1;\n```',
  });

  assert.equal(updated.meta.title, 'Updated Title');
  assert.equal(updated.codeExamples, 1);
  assert.equal(updated.toc[0].text, 'New Section');

  const fetched = await repo.getNoteById(created.id);
  assert.ok(fetched);
  assert.equal(fetched.meta.title, 'Updated Title');

  const deleted = await repo.deleteNote(created.id);
  assert.equal(deleted, true);

  const missing = await repo.getNoteById(created.id);
  assert.equal(missing, null);
});

test('6. CompositeNoteRepository: merges built-in and user notes seamlessly', async () => {
  const builtinNotes = createSampleBuiltinNotes();
  const builtinRepo = new BuiltinNoteRepository(builtinNotes);
  const localDb = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(localDb);
  const composite = new CompositeNoteRepository(builtinRepo, localRepo);

  const initialAll = await composite.getAllNotes();
  assert.equal(initialAll.length, 4);

  // Create a new user note
  const userNote = await composite.createNote({
    title: 'My Custom Pattern',
    category: 'javascript',
    description: 'User patterns',
    content: '## Pattern\n\nContent here',
  });

  const allWithUser = await composite.getAllNotes();
  assert.equal(allWithUser.length, 5);

  const fetchedUser = await composite.getNoteBySlug(userNote.meta.slug);
  assert.ok(fetchedUser);
  assert.equal(fetchedUser.meta.source, 'user');
});

test('7. CompositeNoteRepository: auto-resolves slug collisions', async () => {
  const builtinNotes = createSampleBuiltinNotes();
  const builtinRepo = new BuiltinNoteRepository(builtinNotes);
  const localDb = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(localDb);
  const composite = new CompositeNoteRepository(builtinRepo, localRepo);

  // Attempt to create a note with the same title/slug as an existing built-in note
  const note1 = await composite.createNote({
    title: 'JavaScript Closures', // Existing slug is 'javascript-closures'
    category: 'javascript',
    description: 'Collision test',
    content: '## Closures collision',
  });

  assert.equal(note1.meta.slug, 'javascript-closures-1');

  // Attempt to create another note with the same title
  const note2 = await composite.createNote({
    title: 'JavaScript Closures',
    category: 'javascript',
    description: 'Second collision test',
    content: '## Closures collision 2',
  });

  assert.equal(note2.meta.slug, 'javascript-closures-2');
});

test('8. CompositeNoteRepository: Copy-on-Write (COW) when updating built-in notes', async () => {
  const builtinNotes = createSampleBuiltinNotes();
  const builtinRepo = new BuiltinNoteRepository(builtinNotes);
  const localDb = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(localDb);
  const composite = new CompositeNoteRepository(builtinRepo, localRepo);

  // Update a built-in note
  const updated = await composite.updateNote('javascript-closures', {
    description: 'Overridden custom description by user',
    content: '## Modified Closures\n\nOverridden content.',
  });

  assert.equal(updated.meta.source, 'user');
  assert.equal(updated.meta.description, 'Overridden custom description by user');

  // The composite repository returns the override
  const fetchedComposite = await composite.getNoteBySlug('javascript-closures');
  assert.ok(fetchedComposite);
  assert.equal(fetchedComposite.meta.description, 'Overridden custom description by user');

  // The underlying BuiltinNoteRepository remains intact and untouched!
  const pristineBuiltin = await builtinRepo.getNoteBySlug('javascript-closures');
  assert.ok(pristineBuiltin);
  assert.equal(pristineBuiltin.meta.description, 'Description for JavaScript Closures');
  assert.equal(pristineBuiltin.meta.source, 'builtin');
});

test('9. CompositeNoteRepository: Tombstone hides built-in notes without touching files', async () => {
  const builtinNotes = createSampleBuiltinNotes();
  const builtinRepo = new BuiltinNoteRepository(builtinNotes);
  const localDb = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(localDb);
  const composite = new CompositeNoteRepository(builtinRepo, localRepo);

  // Delete the built-in note 'react-hooks'
  const deleted = await composite.deleteNote('react-hooks');
  assert.equal(deleted, true);

  // Composite repo should now hide it
  const hiddenNote = await composite.getNoteBySlug('react-hooks');
  assert.equal(hiddenNote, null);

  const allNotes = await composite.getAllNotes();
  assert.equal(allNotes.some((n) => n.meta.slug === 'react-hooks'), false);
  assert.equal(allNotes.length, 3); // 4 minus 1 tombstoned

  // The underlying built-in repository is still intact
  const original = await builtinRepo.getNoteBySlug('react-hooks');
  assert.ok(original);
  assert.equal(original.meta.title, 'React Hooks');
});

test('10. BuiltinNoteRepository and CompositeNoteRepository: default constructor loads all 27 notes from contentRegistry', async () => {
  const { libraryTopics } = await import('../src/lib/contentRegistry.ts');
  assert.equal(libraryTopics.length, 27, 'contentRegistry must discover and load all 27 MDX files');

  const defaultBuiltin = new BuiltinNoteRepository();
  const builtinNotes = await defaultBuiltin.getAllNotes();
  assert.equal(builtinNotes.length, 27, 'BuiltinNoteRepository must return all 27 notes with default constructor');

  const defaultComposite = new CompositeNoteRepository();
  const compositeNotes = await defaultComposite.getAllNotes();
  assert.equal(compositeNotes.length, 27, 'CompositeNoteRepository must return all 27 notes with default constructor');
});
