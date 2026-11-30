import test from 'node:test';
import assert from 'node:assert/strict';

import { slugToUUID } from '../src/lib/uuid.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { SupabaseNoteRepository } from '../src/repositories/SupabaseNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import type { Note } from '../src/types/content.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';

// Helper to create mock canonical notes
function createSampleCanonicalNotes(): Note[] {
  const sampleSlugs = [
    { slug: 'javascript-closures', title: 'JavaScript Closures', category: 'javascript' },
    { slug: 'react-hooks', title: 'React Hooks', category: 'react' },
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
      contentBlocks: [
        {
          id: `${s.slug}-h2`,
          type: 'heading',
          level: 2,
          text: s.title,
        },
        {
          id: `${s.slug}-p1`,
          type: 'paragraph',
          content: 'Sample content.',
        },
      ],
      codeExamples: 1,
      toc: [{ id: s.slug, text: s.title, level: 2 as const }],
      Content: (() => null) as unknown as Note['Content'],
    };
  });
}

// Mock Supabase client factory
function createMockSupabaseClient(mockRows: unknown[] | null, shouldFail = false) {
  return {
    from: () => ({
      select: () => {
        if (shouldFail) {
          return Promise.resolve({ data: null, error: new Error('Network timeout') });
        }
        return Promise.resolve({ data: mockRows, error: null });
      },
    }),
  } as unknown as SupabaseClient<Database>;
}

test('1. SupabaseNoteRepository maps database rows to Note model with contentBlocks', async () => {
  const mockRow = {
    id: slugToUUID('test-slug'),
    slug: 'test-slug',
    title: 'Test Note',
    category: 'javascript',
    description: 'Test Description',
    tags: ['test', 'js'],
    reading_time: 4,
    order_index: 1,
    toc: [{ id: 'intro', text: 'Introduction', level: 2 }],
    content_blocks: [
      { id: 'b1', type: 'heading', level: 2, text: 'Introduction' },
      { id: 'b2', type: 'paragraph', content: 'This is test content.' },
    ],
    metadata: {
      plainText: 'Introduction This is test content.',
      codeExamples: 0,
      createdAt: '2026-11-20',
      updatedAt: '2026-11-25',
    },
    version: 1,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-25T00:00:00Z',
  };

  const mockClient = createMockSupabaseClient([mockRow]);
  const fallbackRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabaseNoteRepository(mockClient, { fallbackRepo });

  const notes = await repo.getAllNotes();
  assert.equal(notes.length, 1);
  const note = notes[0];

  assert.equal(note.id, mockRow.id);
  assert.equal(note.meta.slug, 'test-slug');
  assert.equal(note.meta.title, 'Test Note');
  assert.equal(note.meta.source, 'builtin');
  assert.equal(note.meta.readingTime, 4);
  assert.equal(note.contentBlocks?.length, 2);
  assert.equal(note.contentBlocks?.[0].type, 'heading');
  assert.equal(note.toc.length, 1);
  assert.equal(note.toc[0].text, 'Introduction');
});

test('2. SupabaseNoteRepository implements cache with TTL and promise de-duplication', async () => {
  let queryCount = 0;
  const mockClient = {
    from: () => ({
      select: () => {
        queryCount++;
        return Promise.resolve({
          data: [
            {
              id: slugToUUID('cached-slug'),
              slug: 'cached-slug',
              title: 'Cached Note',
              category: 'react',
              description: 'Cached Description',
              tags: ['react'],
              reading_time: 3,
              order_index: 1,
              toc: [],
              content_blocks: [{ id: 'p1', type: 'paragraph', content: 'Cached' }],
              metadata: { plainText: 'Cached', codeExamples: 0 },
              version: 1,
              created_at: '2026-11-20T00:00:00Z',
              updated_at: '2026-11-20T00:00:00Z',
            },
          ],
          error: null,
        });
      },
    }),
  } as unknown as SupabaseClient<Database>;

  const fallbackRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabaseNoteRepository(mockClient, { fallbackRepo, cacheTtlMs: 1000 }); // 1s TTL

  // Parallel fetches should be de-duplicated via inFlightPromise
  const [res1, res2, res3] = await Promise.all([
    repo.getAllNotes(),
    repo.getAllNotes(),
    repo.getNoteBySlug('cached-slug'),
  ]);

  assert.equal(queryCount, 1, 'Concurrent calls must share single in-flight network query');
  assert.equal(res1.length, 1);
  assert.equal(res2.length, 1);
  assert.equal(res3?.meta.slug, 'cached-slug');

  // Sequential fetch within TTL should use cache
  const res4 = await repo.getNoteById(slugToUUID('cached-slug'));
  assert.equal(queryCount, 1, 'Sequential call within TTL must hit cache without network query');
  assert.equal(res4?.meta.title, 'Cached Note');

  // Invalidate cache
  repo.invalidateCache();
  const res5 = await repo.getAllNotes();
  assert.equal(queryCount, 2, 'Call after invalidateCache must query network again');
  assert.equal(res5.length, 1);
});

test('3. SupabaseNoteRepository falls back to BuiltinNoteRepository on failure or empty data', async () => {
  const fallbackNotes = createSampleCanonicalNotes();
  const fallbackRepo = new BuiltinNoteRepository(fallbackNotes);

  // Failure case
  const failingClient = createMockSupabaseClient(null, true);
  const repoWithFailure = new SupabaseNoteRepository(failingClient, { fallbackRepo });

  const notesFromFallback = await repoWithFailure.getAllNotes();
  assert.equal(notesFromFallback.length, 2, 'Must fall back to built-in notes on Supabase error');
  assert.equal(notesFromFallback[0].meta.slug, 'javascript-closures');

  // Empty data case
  const emptyClient = createMockSupabaseClient([]);
  const repoWithEmpty = new SupabaseNoteRepository(emptyClient, { fallbackRepo });

  const notesFromEmpty = await repoWithEmpty.getAllNotes();
  assert.equal(notesFromEmpty.length, 2, 'Must fall back to built-in notes when Supabase returns empty');
});

test('4. SupabaseNoteRepository enforces read-only canonical invariant', async () => {
  const fallbackRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabaseNoteRepository(createMockSupabaseClient([]), { fallbackRepo });

  await assert.rejects(
    async () => repo.createNote({ title: 'New', category: 'react', content: 'test' }),
    /read-only/
  );

  await assert.rejects(
    async () => repo.updateNote('some-id', { title: 'Updated' }),
    /read-only/
  );

  await assert.rejects(
    async () => repo.deleteNote('some-id'),
    /read-only/
  );
});

test('5. CompositeNoteRepository with Supabase: preserves Copy-on-Write overrides locally', async () => {
  const sampleNotes = createSampleCanonicalNotes();
  const canonicalRepo = new BuiltinNoteRepository(sampleNotes); // acts as canonical repo
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const compositeRepo = new CompositeNoteRepository(canonicalRepo, localRepo);

  const initialNotes = await compositeRepo.getAllNotes();
  assert.equal(initialNotes.length, 2);

  // Edit canonical note 'javascript-closures'
  const updatedNote = await compositeRepo.updateNote('javascript-closures', {
    title: 'Customized Closures',
    content: 'My custom closure notes.',
  });

  assert.equal(updatedNote.meta.title, 'Customized Closures');
  assert.equal(updatedNote.meta.source, 'user');

  // Verify that CompositeNoteRepository returns the customized version
  const notesAfterEdit = await compositeRepo.getAllNotes();
  assert.equal(notesAfterEdit.length, 2, 'Total note count should remain 2');
  const foundEdited = notesAfterEdit.find((n) => n.meta.slug === 'javascript-closures');
  assert.equal(foundEdited?.meta.title, 'Customized Closures');
  assert.equal(foundEdited?.meta.source, 'user');

  // Verify that the canonical repository was NOT modified
  const originalCanonical = await canonicalRepo.getNoteBySlug('javascript-closures');
  assert.equal(originalCanonical?.meta.title, 'JavaScript Closures');
  assert.equal(originalCanonical?.meta.source, 'builtin');
});

test('6. CompositeNoteRepository with Supabase: preserves deletion tombstones and restoration', async () => {
  const sampleNotes = createSampleCanonicalNotes();
  const canonicalRepo = new BuiltinNoteRepository(sampleNotes);
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const compositeRepo = new CompositeNoteRepository(canonicalRepo, localRepo);

  // Delete 'react-hooks'
  const deleted = await compositeRepo.deleteNote('react-hooks');
  assert.equal(deleted, true);

  // Verify note is hidden from getAllNotes and getNoteBySlug
  const notes = await compositeRepo.getAllNotes();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].meta.slug, 'javascript-closures');

  const fetchedHidden = await compositeRepo.getNoteBySlug('react-hooks');
  assert.equal(fetchedHidden, null);

  // Tombstone exists
  const tombstones = await compositeRepo.getTombstones();
  assert.equal(tombstones.length, 1);
  assert.equal(tombstones[0].slug, 'react-hooks');

  // Restore note
  const restored = await compositeRepo.restoreNote('react-hooks');
  assert.equal(restored, true);

  const notesAfterRestore = await compositeRepo.getAllNotes();
  assert.equal(notesAfterRestore.length, 2);
  assert.equal(await compositeRepo.getNoteBySlug('react-hooks') !== null, true);
});

test('7. CompositeNoteRepository with Supabase: user-created notes coexist with canonical notes', async () => {
  const sampleNotes = createSampleCanonicalNotes();
  const canonicalRepo = new BuiltinNoteRepository(sampleNotes);
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const compositeRepo = new CompositeNoteRepository(canonicalRepo, localRepo);

  const newNote = await compositeRepo.createNote({
    title: 'My Custom Architecture',
    category: 'architecture',
    content: 'Notes on system design.',
  });

  assert.equal(newNote.meta.source, 'user');

  const allNotes = await compositeRepo.getAllNotes();
  assert.equal(allNotes.length, 3);
  assert.equal(allNotes.some((n) => n.meta.slug === 'my-custom-architecture'), true);
  assert.equal(allNotes.some((n) => n.meta.slug === 'javascript-closures'), true);
  assert.equal(allNotes.some((n) => n.meta.slug === 'react-hooks'), true);
});
