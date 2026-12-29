import test from 'node:test';
import assert from 'node:assert/strict';

// Set up mock window and localStorage
const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => { storage.clear(); },
};

(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
  matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { localStorage: unknown }).localStorage = mockLocalStorage;

import { slugToUUID } from '../src/lib/uuid.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { SupabasePersonalNoteRepository } from '../src/repositories/SupabasePersonalNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import type { Note } from '../src/types/content.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';
import {
  setActiveSyncSession,
  invalidateSyncSession,
  setRemoteNotePersistenceEnabled,
} from '../src/lib/supabase/personalDataService.ts';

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
        version: 1,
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

function parseOrFilter(orString: string, row: Record<string, any>): boolean {
  // e.g. "id.eq.123,slug.eq.123" or "canonical_note_id.eq.123,slug.eq.123" or "note_id.eq.123,slug.eq.123"
  const conditions = orString.split(',');
  return conditions.some((cond) => {
    const match = cond.match(/^([^.]+)\.eq\.(.+)$/);
    if (!match) return false;
    const [, col, val] = match;
    return String(row[col]) === String(val);
  });
}

function createMockSupabaseClient() {
  const tables: Record<string, any[]> = {
    canonical_notes: [],
    user_notes: [],
    user_note_overrides: [],
    user_note_tombstones: [],
  };

  const createQuery = (tableName: string) => {
    let currentData = [...(tables[tableName] || [])];
    const eqFilters: Array<{ col: string; val: any }> = [];
    let orFilterString: string | null = null;
    let pendingAction: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: any = null;

    const refreshData = () => {
      let res = [...(tables[tableName] || [])];
      for (const f of eqFilters) {
        res = res.filter((r) => r[f.col] === f.val);
      }
      if (orFilterString) {
        res = res.filter((r) => parseOrFilter(orFilterString!, r));
      }
      return res;
    };

    const builder: any = {
      select: () => {
        return builder;
      },
      eq: (col: string, val: any) => {
        eqFilters.push({ col, val });
        currentData = currentData.filter((r) => r[col] === val);
        return builder;
      },
      or: (cond: string) => {
        orFilterString = cond;
        currentData = currentData.filter((r) => parseOrFilter(cond, r));
        return builder;
      },
      order: () => builder,
      insert: (record: any) => {
        pendingAction = 'insert';
        payload = record;
        return builder;
      },
      update: (record: any) => {
        pendingAction = 'update';
        payload = record;
        return builder;
      },
      upsert: (record: any, _options?: any) => {
        pendingAction = 'upsert';
        payload = record;
        const list = tables[tableName] || [];
        let idx = -1;
        if (tableName === 'user_note_tombstones') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.note_id === record.note_id);
        } else if (tableName === 'user_note_overrides') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.canonical_note_id === record.canonical_note_id);
        }
        if (idx >= 0) {
          list[idx] = { ...list[idx], ...record };
        } else {
          list.push({ ...record });
        }
        tables[tableName] = list;
        return Promise.resolve({ data: record, error: null });
      },
      delete: () => {
        pendingAction = 'delete';
        return builder;
      },
      maybeSingle: async () => {
        const fresh = refreshData();
        return { data: fresh[0] ?? null, error: null };
      },
      single: async () => {
        if (pendingAction === 'insert') {
          tables[tableName] = tables[tableName] || [];
          tables[tableName].push(payload);
          return { data: payload, error: null };
        }
        if (pendingAction === 'update') {
          const list = tables[tableName] || [];
          let updatedRow: any = null;
          for (let i = 0; i < list.length; i++) {
            const matchesEq = eqFilters.every((f) => list[i][f.col] === f.val);
            const matchesOr = !orFilterString || parseOrFilter(orFilterString, list[i]);
            if (matchesEq && matchesOr) {
              list[i] = { ...list[i], ...payload };
              updatedRow = list[i];
              break;
            }
          }
          return { data: updatedRow, error: null };
        }
        const fresh = refreshData();
        return { data: fresh[0] ?? null, error: null };
      },
      then: (resolve: any) => {
        if (pendingAction === 'delete') {
          const list = tables[tableName] || [];
          tables[tableName] = list.filter((row) => {
            const matchesEq = eqFilters.every((f) => row[f.col] === f.val);
            const matchesOr = !orFilterString || parseOrFilter(orFilterString, row);
            return !(matchesEq && matchesOr);
          });
          return Promise.resolve({ data: null, error: null }).then(resolve);
        }
        const fresh = refreshData();
        return Promise.resolve({ data: fresh, error: null }).then(resolve);
      },
    };

    return builder;
  };

  return {
    from: (table: string) => createQuery(table),
    rpc: async (fn: string, params: any) => {
      if (fn === 'save_note_with_version') {
        const serialized = JSON.parse(JSON.stringify(params));
        const {
          p_target_id_or_slug,
          p_expected_version = null,
          p_title = null,
          p_slug = null,
          p_category = null,
          p_subcategory = null,
          p_clear_subcategory = false,
          p_description = null,
          p_tags = null,
          p_reading_time = null,
          p_featured = null,
          p_order_index = null,
          p_related_slugs = null,
          p_raw_markdown = null,
          p_plain_text = null,
          p_code_examples = null,
          p_toc = null,
          p_is_archived = null,
          p_content_blocks = null,
        } = serialized;
        const now = new Date().toISOString();
        // Check if user note
        const userNotes = tables['user_notes'] || [];
        const uIdx = userNotes.findIndex(r => r.id === p_target_id_or_slug || r.slug === p_target_id_or_slug);
        if (uIdx >= 0) {
          const rec = userNotes[uIdx];
          if (p_expected_version !== null && rec.version !== p_expected_version) {
            return {
              data: null,
              error: {
                code: 'P0002',
                message: `Concurrency conflict: Note version has changed (current: ${rec.version}, expected: ${p_expected_version}).`,
              },
            };
          }
          if (p_title !== null && p_title.trim() !== '') rec.title = p_title;
          if (p_slug !== null && p_slug.trim() !== '') rec.slug = p_slug;
          if (p_category !== null && p_category.trim() !== '') rec.category = p_category;
          if (p_clear_subcategory || (p_subcategory !== null && p_subcategory.trim() === '')) {
            rec.subcategory = null;
          } else if (p_subcategory !== null) {
            rec.subcategory = p_subcategory.trim();
          }
          if (p_description !== null) rec.description = p_description;
          if (p_tags !== null) rec.tags = p_tags;
          if (p_reading_time !== null) rec.reading_time = p_reading_time;
          if (p_featured !== null) rec.featured = p_featured;
          if (p_order_index !== null) rec.order_index = p_order_index;
          if (p_related_slugs !== null) rec.related_slugs = p_related_slugs;
          if (p_plain_text !== null) rec.plain_text = p_plain_text;
          if (p_raw_markdown !== null) rec.raw_markdown = p_raw_markdown;
          if (p_code_examples !== null) rec.code_examples = p_code_examples;
          if (p_toc !== null) rec.toc = p_toc;
          if (p_is_archived !== null) rec.is_archived = p_is_archived;
          if (p_content_blocks !== null) rec.content_blocks = p_content_blocks;
          rec.version = (rec.version || 1) + 1;
          rec.updated_at = now;
          return { data: { ...rec }, error: null };
        }

        // Check if existing override
        const overrides = tables['user_note_overrides'] || [];
        const oIdx = overrides.findIndex(r => r.canonical_note_id === p_target_id_or_slug || r.slug === p_target_id_or_slug);
        if (oIdx >= 0) {
          const rec = overrides[oIdx];
          if (p_expected_version !== null && rec.version !== p_expected_version) {
            return {
              data: null,
              error: {
                code: 'P0002',
                message: `Concurrency conflict: Override version has changed (current: ${rec.version}, expected: ${p_expected_version}).`,
              },
            };
          }
          if (p_title !== null && p_title.trim() !== '') rec.title = p_title;
          if (p_description !== null) rec.description = p_description;
          if (p_tags !== null) rec.tags = p_tags;
          if (p_reading_time !== null) rec.reading_time = p_reading_time;
          if (p_featured !== null) rec.featured = p_featured;
          if (p_related_slugs !== null) rec.related_slugs = p_related_slugs;
          if (p_plain_text !== null) rec.plain_text = p_plain_text;
          if (p_raw_markdown !== null) rec.raw_markdown = p_raw_markdown;
          if (p_content_blocks !== null) rec.content_blocks = p_content_blocks;
          rec.version = (rec.version || 1) + 1;
          rec.updated_at = now;
          return { data: { ...rec }, error: null };
        }

        // Check canonical note (COW)
        const canonicalNotes = createSampleCanonicalNotes();
        const can = canonicalNotes.find(c => c.id === p_target_id_or_slug || c.meta.slug === p_target_id_or_slug);
        if (can) {
          const rec = {
            id: 'ovr-' + can.id,
            canonical_note_id: can.id,
            user_id: TEST_USER_ID,
            slug: can.meta.slug,
            title: p_title !== null ? p_title : can.meta.title,
            category: can.meta.category,
            subcategory: can.meta.subcategory || null,
            description: p_description !== null ? p_description : can.meta.description,
            tags: p_tags !== null ? p_tags : can.meta.tags,
            reading_time: p_reading_time !== null ? p_reading_time : can.meta.readingTime,
            featured: p_featured !== null ? p_featured : (can.meta.featured || false),
            order_index: can.meta.order || null,
            related_slugs: p_related_slugs !== null ? p_related_slugs : (can.meta.related || []),
            content_blocks: p_content_blocks !== null ? p_content_blocks : (can.contentBlocks || []),
            plain_text: p_plain_text !== null ? p_plain_text : can.plainText,
            raw_markdown: p_raw_markdown !== null ? p_raw_markdown : can.content,
            code_examples: 1,
            toc: can.toc || [],
            is_archived: false,
            version: (can.meta.version || 1) + 1,
            created_at: now,
            updated_at: now,
          };
          overrides.push(rec);
          tables['user_note_overrides'] = overrides;
          return { data: { ...rec }, error: null };
        }

        return { data: null, error: { code: 'P0002', message: 'Target note not found' } };
      }
      return { data: null, error: null };
    },
    _getTables: () => tables,
  } as unknown as SupabaseClient<Database> & { _getTables: () => Record<string, any[]> };
}

const TEST_USER_ID = '11111111-2222-3333-4444-555555555555';

test('1. SupabasePersonalNoteRepository: creates custom note in user_notes with full metadata', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  const created = await repo.createNote({
    title: 'Distributed Consensus',
    category: 'system-design',
    description: 'Raft and Paxos overview',
    content: '## Overview\n\nConsensus algorithms maintain agreement.\n\n```typescript\nconst term = 1;\n```',
    tags: ['distributed', 'consensus'],
  });

  assert.equal(created.meta.title, 'Distributed Consensus');
  assert.equal(created.meta.slug, 'distributed-consensus');
  assert.equal(created.meta.source, 'user');
  assert.equal(created.meta.userId, TEST_USER_ID);
  assert.equal(created.meta.category, 'system-design');
  assert.equal(created.meta.version, 1);
  assert.equal(created.codeExamples, 1);
  assert.equal(created.toc.length, 1);
  assert.equal(created.toc[0].text, 'Overview');
  assert.ok(created.plainText.includes('Consensus algorithms'));

  // Verify in remote mock table
  const userNotes = client._getTables().user_notes;
  assert.equal(userNotes.length, 1);
  assert.equal(userNotes[0].slug, 'distributed-consensus');
  assert.equal(userNotes[0].user_id, TEST_USER_ID);
});

test('2. SupabasePersonalNoteRepository: prevents slug collisions with canonical notes', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  // Attempt to create a note with the same slug as a canonical note
  await assert.rejects(
    async () => {
      await repo.createNote({
        title: 'JavaScript Closures',
        category: 'javascript',
        content: 'Some content',
      });
    },
    /reserved by a canonical note/
  );
});

test('3. SupabasePersonalNoteRepository: auto-resolves slug collision with existing user note', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  const note1 = await repo.createNote({
    title: 'My Custom Note',
    category: 'web-development',
    content: 'First note',
  });
  assert.equal(note1.meta.slug, 'my-custom-note');

  // Second note with the same title should get suffix '-1'
  const note2 = await repo.createNote({
    title: 'My Custom Note',
    category: 'web-development',
    content: 'Second note',
  });
  assert.equal(note2.meta.slug, 'my-custom-note-1');
});

test('4. SupabasePersonalNoteRepository: Copy-on-Write (COW) when editing canonical notes', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  // Edit canonical note 'javascript-closures'
  const updated = await repo.updateNote('javascript-closures', {
    title: 'JavaScript Closures (Deep Dive)',
    content: '## Modified Closures\n\nLexical scoping explained.',
  });

  assert.equal(updated.meta.title, 'JavaScript Closures (Deep Dive)');
  assert.equal(updated.meta.source, 'user');
  assert.equal(updated.meta.version, 2);

  // Canonical repository must remain unmodified
  const originalCanonical = await canonicalRepo.getNoteBySlug('javascript-closures');
  assert.equal(originalCanonical?.meta.title, 'JavaScript Closures');
  assert.equal(originalCanonical?.meta.source, 'builtin');

  // Verify stored in user_note_overrides
  const overrides = client._getTables().user_note_overrides;
  assert.equal(overrides.length, 1);
  assert.equal(overrides[0].canonical_note_id, originalCanonical?.id);
  assert.equal(overrides[0].title, 'JavaScript Closures (Deep Dive)');
});

test('5. SupabasePersonalNoteRepository: hiding canonical note records tombstone and restores on restoreNote', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  // Delete canonical note 'react-hooks'
  const deleted = await repo.deleteNote('react-hooks');
  assert.equal(deleted, true);

  // Note should no longer appear in getAllNotes or getNoteBySlug
  const notes = await repo.getAllNotes();
  assert.equal(notes.some((n) => n.meta.slug === 'react-hooks'), false);
  const bySlug = await repo.getNoteBySlug('react-hooks');
  assert.equal(bySlug, null);

  // Tombstone exists
  const tombstones = await repo.getTombstones();
  assert.equal(tombstones.length, 1);
  assert.equal(tombstones[0].slug, 'react-hooks');

  // Restore note
  const restored = await repo.restoreNote('react-hooks');
  assert.equal(restored, true);

  // Verify visible again
  const notesAfter = await repo.getAllNotes();
  assert.equal(notesAfter.some((n) => n.meta.slug === 'react-hooks'), true);
  const bySlugAfter = await repo.getNoteBySlug('react-hooks');
  assert.ok(bySlugAfter);
  assert.equal(bySlugAfter.meta.title, 'React Hooks');
});

test('6. SupabasePersonalNoteRepository: resetNote reverts edited canonical note back to original', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  // Edit canonical note
  await repo.updateNote('javascript-closures', {
    title: 'Customized Title',
    content: 'Customized content',
  });

  const beforeReset = await repo.getNoteBySlug('javascript-closures');
  assert.equal(beforeReset?.meta.title, 'Customized Title');

  // Reset note
  const resetSuccess = await repo.resetNote('javascript-closures');
  assert.equal(resetSuccess, true);

  // Note should be back to original canonical content
  const afterReset = await repo.getNoteBySlug('javascript-closures');
  assert.equal(afterReset?.meta.title, 'JavaScript Closures');
  assert.equal(afterReset?.meta.source, 'builtin');
  assert.equal(client._getTables().user_note_overrides.length, 0);
});

test('7. SupabasePersonalNoteRepository: composes canonical, user notes, overrides, and tombstones', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes()); // has 2 canonical notes
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  // 1. Create a custom note
  await repo.createNote({
    title: 'Algorithms 101',
    category: 'dsa',
    content: 'Binary Search',
  });

  // 2. Override one canonical note
  await repo.updateNote('javascript-closures', {
    title: 'Closures Overridden',
    content: 'Overridden Closures',
  });

  // 3. Delete the other canonical note (tombstone)
  await repo.deleteNote('react-hooks');

  // Composed collection should have:
  // - 'algorithms-101' (custom note)
  // - 'javascript-closures' (overridden note)
  // - 'react-hooks' should be omitted
  const allNotes = await repo.getAllNotes();
  assert.equal(allNotes.length, 2);

  const closuresNote = allNotes.find((n) => n.meta.slug === 'javascript-closures');
  assert.ok(closuresNote);
  assert.equal(closuresNote.meta.title, 'Closures Overridden');

  const dsaNote = allNotes.find((n) => n.meta.slug === 'algorithms-101');
  assert.ok(dsaNote);
  assert.equal(dsaNote.meta.title, 'Algorithms 101');

  assert.equal(allNotes.some((n) => n.meta.slug === 'react-hooks'), false);
});

test('8. SupabasePersonalNoteRepository: unauthorized query throws error if session is missing', async () => {
  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    // No userId provided
  });

  invalidateSyncSession();

  await assert.rejects(
    async () => repo.getAllNotes(),
    /Unauthorized/
  );
});

test('9. CompositeNoteRepository with remote persistence enabled: dual-writes to local and remote', async () => {
  storage.clear();
  setRemoteNotePersistenceEnabled(true);

  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository(createSampleCanonicalNotes());
  const localDb = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(localDb);
  const remotePersonalRepo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  const compositeRepo = new CompositeNoteRepository(canonicalRepo, localRepo, remotePersonalRepo);

  // Create note
  const created = await compositeRepo.createNote({
    title: 'Dual Write Note',
    category: 'typescript',
    content: 'Content in both local and remote',
  });

  assert.equal(created.meta.slug, 'dual-write-note');

  // Verify in local IndexedDB
  const localNote = await localRepo.getNoteBySlug('dual-write-note');
  assert.ok(localNote);
  assert.equal(localNote.meta.title, 'Dual Write Note');

  // Verify in remote Supabase table
  const remoteNotes = client._getTables().user_notes;
  assert.equal(remoteNotes.length, 1);
  assert.equal(remoteNotes[0].slug, 'dual-write-note');

  // Reset toggle
  storage.clear();
});

test('10. Unified mode: reads builtin+custom from user_notes, soft-deletes & restores builtin, hard-deletes custom', async () => {
  const client = createMockSupabaseClient();
  client._getTables().user_notes.push({
    id: '11111111-1111-4111-8111-111111111111',
    user_id: TEST_USER_ID,
    source: 'builtin',
    slug: 'react-hooks',
    title: 'React Hooks',
    category: 'react',
    subcategory: null,
    description: 'Built-in migrated note',
    tags: ['react'],
    reading_time: 5,
    featured: false,
    order_index: 1,
    related_slugs: [],
    content_blocks: [{ type: 'paragraph', children: [{ text: 'Hooks' }] }],
    plain_text: 'Hooks',
    code_examples: 0,
    toc: [],
    raw_markdown: 'Hooks',
    is_archived: false,
    deleted_at: null,
    version: 2,
    client_updated_at: '2026-12-01T00:00:00Z',
    created_at: '2026-11-29T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  });

  // Pass an empty canonicalRepo to prove unifiedMode never queries canonical_notes
  const emptyCanonicalRepo = new BuiltinNoteRepository([]);
  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo: emptyCanonicalRepo,
    userId: TEST_USER_ID,
    unifiedMode: true,
  });

  // 1. Reads migrated builtin note directly from user_notes
  const initialNotes = await repo.getAllNotes();
  assert.equal(initialNotes.length, 1);
  assert.equal(initialNotes[0].meta.source, 'builtin');
  assert.equal(initialNotes[0].id, '11111111-1111-4111-8111-111111111111');

  // 2. Creates custom note with source: 'custom'
  const created = await repo.createNote({
    title: 'Unified Custom Note',
    category: 'react',
    content: '# Custom',
  });
  assert.equal(created.meta.source, 'user');
  const tableRows = client._getTables().user_notes;
  assert.equal(tableRows.length, 2);
  assert.equal(tableRows[1].source, 'custom');

  // 3. Soft-deletes builtin note via deleted_at (preserves row) and restores it
  await repo.deleteNote('react-hooks');
  let afterDelete = await repo.getAllNotes();
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].meta.slug, 'unified-custom-note');

  const tombstones = await repo.getTombstones();
  assert.equal(tombstones.length, 1);
  assert.equal(tombstones[0].slug, 'react-hooks');

  await repo.restoreNote('react-hooks');
  const afterRestore = await repo.getAllNotes();
  assert.equal(afterRestore.length, 2);

  // 4. Hard-deletes custom note
  await repo.deleteNote('unified-custom-note');
  const finalNotes = await repo.getAllNotes();
  assert.equal(finalNotes.length, 1);
  assert.equal(client._getTables().user_notes.length, 1);
  assert.equal(client._getTables().user_note_overrides.length, 0);
  assert.equal(client._getTables().user_note_tombstones.length, 0);
});

test('P0 data integrity: partial updates preserve unrelated metadata, support explicit clears, and enforce optimistic concurrency', async () => {
  const rpcPayloads: Record<string, unknown>[] = [];
  let secondaryBlockUpdates = 0;

  const baseClient = createMockSupabaseClient();
  const client = {
    from: (table: string) => {
      const q = baseClient.from(table);
      if (table === 'user_notes') {
        const origUpdate = q.update;
        q.update = (payload: Record<string, unknown>) => {
          if (payload && 'content_blocks' in payload) {
            secondaryBlockUpdates++;
          }
          return origUpdate(payload);
        };
      }
      return q;
    },
    rpc: async (fn: string, params: Record<string, unknown>) => {
      if (fn === 'save_note_with_version') {
        rpcPayloads.push(JSON.parse(JSON.stringify(params)) as Record<string, unknown>);
      }
      return baseClient.rpc(fn, params);
    },
    _getTables: baseClient._getTables,
  };

  const repo = new SupabasePersonalNoteRepository({
    client: client as unknown as ConstructorParameters<typeof SupabasePersonalNoteRepository>[0]['client'],
    userId: TEST_USER_ID,
    canonicalRepo: {
      getAllNotes: async () => [],
      getNoteBySlug: async () => null,
      getNoteById: async () => null,
    } as unknown as ConstructorParameters<typeof SupabasePersonalNoteRepository>[0]['canonicalRepo'],
    unifiedMode: true,
  });

  // 1. Create note with populated metadata
  const created = await repo.createNote({
    title: 'Metadata Integrity Test',
    slug: 'metadata-integrity-test',
    category: 'dsa',
    subcategory: 'Sorting Algorithms',
    description: 'METADATA_INTEGRITY_SENTINEL',
    tags: ['integrity-test-a', 'integrity-test-b'],
    readingTime: 14,
    featured: true,
    related: ['time-complexity-big-o'],
    content: '## Intro\n\nInitial body',
    practiceProblems: [
      {
        title: 'Two Sum',
        url: 'https://leetcode.com/problems/two-sum/',
        problemNumber: 1,
        difficulty: 'easy',
      },
    ],
  });

  assert.equal(created.meta.version, 1);
  assert.equal(created.meta.description, 'METADATA_INTEGRITY_SENTINEL');
  assert.deepEqual(created.meta.tags, ['integrity-test-a', 'integrity-test-b']);
  assert.equal(created.meta.readingTime, 14);
  assert.equal(created.meta.featured, true);
  assert.deepEqual(created.meta.related, ['time-complexity-big-o']);

  // Warm cache so atomic p_content_blocks path is exercised
  await repo.getAllNotes();

  // 2. Partial Markdown-only update (e.g. Neural Interview mutation) preserves all metadata & challenges atomically
  const afterMd = await repo.updateNote(created.id, {
    content: '## Intro\n\nUpdated with <NeuralInterview />',
    expectedVersion: 1,
  });
  assert.equal(afterMd.meta.version, 2);
  assert.equal(afterMd.meta.description, 'METADATA_INTEGRITY_SENTINEL');
  assert.deepEqual(afterMd.meta.tags, ['integrity-test-a', 'integrity-test-b']);
  assert.equal(afterMd.meta.readingTime, 14);
  assert.equal(afterMd.meta.featured, true);
  assert.deepEqual(afterMd.meta.related, ['time-complexity-big-o']);
  assert.equal(afterMd.meta.subcategory, 'Sorting Algorithms');
  assert.equal(afterMd.practiceProblems?.length, 1);
  assert.equal(secondaryBlockUpdates, 0, 'content_blocks should be persisted atomically in save_note_with_version');
  assert.equal(rpcPayloads[0].p_description, null);
  assert.equal(rpcPayloads[0].p_tags, null);
  assert.equal(rpcPayloads[0].p_expected_version, 1);

  // 3. Metadata-only updates preserve Markdown and unrelated metadata
  const afterDesc = await repo.updateNote(created.id, {
    description: 'Updated summary only',
    expectedVersion: 2,
  });
  assert.equal(afterDesc.meta.version, 3);
  assert.equal(afterDesc.meta.description, 'Updated summary only');
  assert.deepEqual(afterDesc.meta.tags, ['integrity-test-a', 'integrity-test-b']);
  assert.equal(afterDesc.content, '## Intro\n\nUpdated with <NeuralInterview />');

  const afterTags = await repo.updateNote(created.id, {
    tags: ['only-new-tag'],
    expectedVersion: 3,
  });
  assert.equal(afterTags.meta.version, 4);
  assert.deepEqual(afterTags.meta.tags, ['only-new-tag']);
  assert.equal(afterTags.meta.description, 'Updated summary only');

  // 4. Explicit clearing & falsy/zero writes work intentionally
  const afterExplicitClear = await repo.updateNote(created.id, {
    description: '',
    tags: [],
    subcategory: null,
    featured: false,
    readingTime: 0,
    expectedVersion: 4,
  });
  assert.equal(afterExplicitClear.meta.version, 5);
  assert.equal(afterExplicitClear.meta.description, '');
  assert.deepEqual(afterExplicitClear.meta.tags, []);
  assert.equal(afterExplicitClear.meta.subcategory, undefined);
  assert.equal(afterExplicitClear.meta.featured, false);

  // 5. Stale expectedVersion is rejected without mutating DB or advancing version
  await assert.rejects(
    () =>
      repo.updateNote(created.id, {
        description: 'STALE_OVERWRITE',
        expectedVersion: 2,
      }),
    /Concurrency conflict/
  );
  const currentRow = client._getTables().user_notes.find((r: Record<string, unknown>) => r.id === created.id);
  assert.equal(currentRow.version, 5);
  assert.equal(currentRow.description, '');

  // 6. Omitting expectedVersion on a cached note still enforces cachedNote.meta.version
  await repo.getAllNotes();
  // Simulate concurrent remote update bumping DB version from 5 -> 6 behind cache's back
  currentRow.version = 6;
  await assert.rejects(
    () => repo.updateNote(created.id, { description: 'UNVERSIONED_STALE_WRITE' }),
    /Concurrency conflict/
  );
  assert.equal(currentRow.version, 6);
  assert.equal(currentRow.description, '');
});

test('CompositeNoteRepository: IndexedDB cache sync failure does not fail committed remote update', async () => {
  const client = createMockSupabaseClient();
  const remoteRepo = new SupabasePersonalNoteRepository({
    client: client as unknown as ConstructorParameters<typeof SupabasePersonalNoteRepository>[0]['client'],
    userId: TEST_USER_ID,
    canonicalRepo: {
      getAllNotes: async () => [],
      getNoteBySlug: async () => null,
      getNoteById: async () => null,
    } as unknown as ConstructorParameters<typeof SupabasePersonalNoteRepository>[0]['canonicalRepo'],
    unifiedMode: true,
  });

  const created = await remoteRepo.createNote({
    title: 'Cache Failure Resilience',
    slug: 'cache-failure-resilience',
    category: 'dsa',
    description: 'Initial desc',
    tags: ['tag1'],
    content: '## Body',
  });

  const failingLocalRepo = {
    saveOverride: async () => {
      throw new Error('IndexedDB quota exceeded');
    },
    getNoteById: async () => null,
    getNoteBySlug: async () => null,
  };

  const composite = new CompositeNoteRepository(
    new BuiltinNoteRepository([]),
    failingLocalRepo as unknown as ConstructorParameters<typeof CompositeNoteRepository>[1],
    remoteRepo
  );

  const updated = await composite.updateNote(created.id, {
    content: '## Updated Body',
    expectedVersion: 1,
  });
  assert.equal(updated.meta.version, 2);
  assert.equal(updated.meta.description, 'Initial desc');
  assert.deepEqual(updated.meta.tags, ['tag1']);
});
