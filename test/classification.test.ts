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

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';
import type { Category, Note } from '../src/types/content.ts';
import { categories, getCategory } from '../src/data/categories.ts';
import {
  buildCategoryTaxonomy,
  computeCategoryMetrics,
  countActiveSubcategoriesByCategory,
  findNearMatchSubcategories,
  getRelatedCategories,
  getSubcategoryKey,
  getSubcategorySuggestions,
  normalizeSubcategory,
  resolveSubcategoryLabel,
  resolveSubcategoryPatch,
  UNCATEGORIZED_KEY,
  UNCATEGORIZED_LABEL,
} from '../src/lib/classification.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { SupabasePersonalNoteRepository } from '../src/repositories/SupabasePersonalNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';

function makeNote(
  slug: string,
  category: string,
  overrides: Partial<Note['meta']> & { codeExamples?: number } = {}
): Note {
  const { codeExamples = 1, ...metaOverrides } = overrides;
  return {
    id: metaOverrides.id ?? `00000000-0000-4000-8000-${slug.slice(0, 12).padEnd(12, '0').replace(/[^0-9a-f]/gi, 'a')}`,
    meta: {
      id: metaOverrides.id ?? `id-${slug}`,
      slug,
      title: metaOverrides.title ?? slug,
      category,
      subcategory: metaOverrides.subcategory,
      description: 'Test note description',
      tags: metaOverrides.tags ?? [category],
      readingTime: metaOverrides.readingTime ?? 5,
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
      source: metaOverrides.source ?? 'user',
      isArchived: metaOverrides.isArchived ?? false,
    },
    plainText: 'Body text',
    codeExamples,
    toc: [],
    content: '## Body\n\nBody text',
  };
}

test('1. DSA taxonomy includes all 23 curated recommendations and keeps Searching & Sorting separate', () => {
  const dsa = getCategory('dsa') as Category;
  assert.ok(dsa);
  assert.equal(dsa.subcategories.length, 23);
  assert.ok(dsa.subcategories.includes('Complexity Analysis'));
  assert.ok(dsa.subcategories.includes('Searching Algorithms'));
  assert.ok(dsa.subcategories.includes('Sorting Algorithms'));
  assert.ok(!dsa.subcategories.includes('Searching and Sorting'));
});

test('2. Normalization prevents case and whitespace duplicates while avoiding silent fuzzy merging', () => {
  const dsa = getCategory('dsa') as Category;
  assert.equal(normalizeSubcategory('  Complexity   Analysis  '), 'Complexity Analysis');
  assert.equal(normalizeSubcategory('   \t  '), undefined);
  assert.equal(normalizeSubcategory(null), undefined);

  assert.equal(getSubcategoryKey('  Dynamic   Programming '), 'dynamic programming');

  const existing = [
    makeNote('my-custom-1', 'dsa', { subcategory: 'Segment Trees' }),
  ];

  // Curated match snaps to curated casing
  assert.equal(resolveSubcategoryLabel(dsa, '  complexity   analysis ', existing), 'Complexity Analysis');
  // Existing custom match snaps to existing custom casing
  assert.equal(resolveSubcategoryLabel(dsa, 'segment   trees', existing), 'Segment Trees');
  // Distinct semantic terms are NOT silently merged
  assert.equal(resolveSubcategoryLabel(dsa, 'Complexity', existing), 'Complexity');
  assert.equal(resolveSubcategoryLabel(dsa, 'Searching and Sorting', existing), 'Searching and Sorting');
});

test('3. buildCategoryTaxonomy: dynamic subcategories, empty curated hiding, Uncategorized, and sum == All invariant', () => {
  const dsa = getCategory('dsa') as Category;
  const notes: Note[] = [
    makeNote('n1', 'dsa', { subcategory: 'Complexity Analysis', source: 'builtin' }),
    makeNote('n2', 'dsa', { subcategory: '  complexity   analysis  ', source: 'user' }),
    makeNote('n3', 'dsa', { subcategory: 'Sorting Algorithms', source: 'user' }),
    makeNote('n4', 'dsa', { subcategory: 'Segment Trees', source: 'user' }), // custom dynamic subcategory
    makeNote('n5', 'dsa', { subcategory: undefined, source: 'user' }), // uncategorized
    makeNote('n6', 'dsa', { subcategory: '   ', source: 'user' }), // whitespace -> uncategorized
    makeNote('n-archived', 'dsa', { subcategory: 'Graphs', isArchived: true }), // excluded!
    makeNote('n-other', 'react', { subcategory: 'Hooks' }), // wrong category, excluded!
  ];

  const taxonomy = buildCategoryTaxonomy(dsa, notes);

  assert.equal(taxonomy.totalCount, 6);
  const sumCounts = taxonomy.focusAreas.reduce((sum, fa) => sum + fa.count, 0);
  assert.equal(sumCounts, taxonomy.totalCount, 'Sum of all focus-area counts must equal All');

  // Empty curated subcategories (e.g. Arrays and Strings, Graphs) must NOT appear on category page
  assert.equal(taxonomy.focusAreas.some((fa) => fa.label === 'Arrays and Strings'), false);
  assert.equal(taxonomy.focusAreas.some((fa) => fa.label === 'Graphs'), false);

  // Curated active areas appear in curated order, followed by dynamic custom sorted alphabetically, then Uncategorized
  assert.deepEqual(
    taxonomy.focusAreas.map((fa) => ({ label: fa.label, count: fa.count, key: fa.key })),
    [
      { label: 'Complexity Analysis', count: 2, key: 'complexity analysis' },
      { label: 'Sorting Algorithms', count: 1, key: 'sorting algorithms' },
      { label: 'Segment Trees', count: 1, key: 'segment trees' },
      { label: UNCATEGORIZED_LABEL, count: 2, key: UNCATEGORIZED_KEY },
    ]
  );

  // Uncategorized does NOT appear when all notes have subcategories
  const allCategorized = notes.slice(0, 4);
  const categorizedTaxonomy = buildCategoryTaxonomy(dsa, allCategorized);
  assert.equal(categorizedTaxonomy.focusAreas.some((fa) => fa.key === UNCATEGORIZED_KEY), false);
  assert.equal(
    categorizedTaxonomy.focusAreas.reduce((s, f) => s + f.count, 0),
    categorizedTaxonomy.totalCount
  );
});

test('4. Editor suggestions combine curated (including empty) and active custom subcategories with counts & near-matches', () => {
  const dsa = getCategory('dsa') as Category;
  const notes: Note[] = [
    makeNote('n1', 'dsa', { subcategory: 'Complexity Analysis' }),
    makeNote('n2', 'dsa', { subcategory: 'complexity analysis' }),
    makeNote('n3', 'dsa', { subcategory: 'Fenwick Trees' }),
    makeNote('n4', 'dsa', { subcategory: 'Fenwick Trees', isArchived: true }),
  ];

  const suggestions = getSubcategorySuggestions(dsa, notes);

  const complexity = suggestions.find((s) => s.label === 'Complexity Analysis');
  assert.ok(complexity);
  assert.equal(complexity.count, 2);
  assert.equal(complexity.isCurated, true);

  // Empty curated subcategory remains available in editor suggestions with count 0
  const arrays = suggestions.find((s) => s.label === 'Arrays and Strings');
  assert.ok(arrays);
  assert.equal(arrays.count, 0);
  assert.equal(arrays.isCurated, true);

  // Active custom subcategory is included with live non-archived count
  const fenwick = suggestions.find((s) => s.label === 'Fenwick Trees');
  assert.ok(fenwick);
  assert.equal(fenwick.count, 1);
  assert.equal(fenwick.isCurated, false);

  // Near-match advisory suggestions (without mutating input)
  const nearComplexity = findNearMatchSubcategories('Complexity', suggestions);
  assert.ok(nearComplexity.some((s) => s.label === 'Complexity Analysis'));

  const nearSorting = findNearMatchSubcategories('Sorting', suggestions);
  assert.ok(nearSorting.some((s) => s.label === 'Sorting Algorithms'));

  // Exact match produces no redundant near-match banner
  assert.deepEqual(findNearMatchSubcategories('Complexity Analysis', suggestions), []);
});

test('5. Live category metrics and active subcategory counts use live non-archived notes', () => {
  const notes: Note[] = [
    makeNote('d1', 'dsa', { subcategory: 'Complexity Analysis', readingTime: 9, codeExamples: 2 }),
    makeNote('d2', 'dsa', { subcategory: 'Sorting Algorithms', readingTime: 6, codeExamples: 3 }),
    makeNote('d3', 'dsa', { subcategory: 'Custom Topic', readingTime: 4, codeExamples: 1 }),
    makeNote('d4', 'dsa', { subcategory: 'Archived Topic', readingTime: 20, codeExamples: 10, isArchived: true }),
    makeNote('r1', 'react', { subcategory: 'Hooks', readingTime: 8, codeExamples: 2 }),
  ];

  const dsaMetrics = computeCategoryMetrics(notes, 'dsa');
  assert.deepEqual(dsaMetrics, {
    topicsCount: 3,
    totalReadingTime: 19,
    codeExamples: 6,
  });

  const subCounts = countActiveSubcategoriesByCategory(notes, categories);
  assert.equal(subCounts.get('dsa'), 3);
  assert.equal(subCounts.get('react'), 1);
  assert.equal(subCounts.get('typescript'), 0);

  const dsa = getCategory('dsa') as Category;
  const dsaRelated = getRelatedCategories(dsa, categories, notes);
  assert.equal(dsaRelated.length, 0);

  const js = getCategory('javascript') as Category;
  const jsRelated = getRelatedCategories(js, categories, notes);
  assert.equal(jsRelated.length, 3);
  assert.ok(jsRelated.every((c) => c.slug !== 'javascript'));
});

test('6. resolveSubcategoryPatch enforces omit=preserve, null/empty=clear, value=normalize', () => {
  assert.equal(resolveSubcategoryPatch('Complexity Analysis', undefined), 'Complexity Analysis');
  assert.equal(resolveSubcategoryPatch('Complexity Analysis', null), undefined);
  assert.equal(resolveSubcategoryPatch('Complexity Analysis', ''), undefined);
  assert.equal(resolveSubcategoryPatch('Complexity Analysis', '   '), undefined);
  assert.equal(resolveSubcategoryPatch('Complexity Analysis', '  Sorting   Algorithms '), 'Sorting Algorithms');
});

test('7. LocalNoteRepository & CompositeNoteRepository: CRUD, COW, archived override hiding, and subcategory clearing', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const canonicalNotes: Note[] = [
    makeNote('dsa-time-complexity-big-o', 'dsa', {
      id: 'fe9ba7de-98c9-5aa7-8bbc-40304c62b5e0',
      title: 'Time Complexity and Big O Notation',
      subcategory: 'Complexity',
      source: 'builtin',
    }),
    makeNote('dsa-sorting-algorithms', 'dsa', {
      id: '9acf8836-f970-52e8-875d-038710616cc3',
      title: 'Sorting Algorithms',
      subcategory: 'Searching and Sorting',
      source: 'builtin',
    }),
  ];
  const builtinRepo = new BuiltinNoteRepository(canonicalNotes);
  const composite = new CompositeNoteRepository(builtinRepo, localRepo);

  // Create user note with whitespace subcategory
  const created = await composite.createNote({
    title: 'Segment Trees',
    category: 'dsa',
    subcategory: '  Range   Queries  ',
    description: 'Tree DS',
    content: '## Segment Trees',
  });
  assert.equal(created.meta.subcategory, 'Range Queries');

  // Partial update omitting subcategory preserves existing value
  const afterPartial = await composite.updateNote(created.id, { title: 'Segment Trees v2' });
  assert.equal(afterPartial.meta.subcategory, 'Range Queries');

  // Explicit null clears subcategory
  const afterClear = await composite.updateNote(created.id, { subcategory: null });
  assert.equal(afterClear.meta.subcategory, undefined);

  // COW partial update preserves canonical subcategory
  const cowPartial = await composite.updateNote('dsa-time-complexity-big-o', {
    title: 'Time Complexity (Edited)',
  });
  assert.equal(cowPartial.meta.source, 'user');
  assert.equal(cowPartial.meta.subcategory, 'Complexity');

  // COW explicit clear removes subcategory
  const cowCleared = await composite.updateNote('dsa-time-complexity-big-o', {
    subcategory: null,
  });
  assert.equal(cowCleared.meta.subcategory, undefined);

  // Archiving an override hides it from getAllNotes()
  await composite.updateNote('dsa-sorting-algorithms', { isArchived: true });
  const allAfterArchive = await composite.getAllNotes();
  assert.equal(allAfterArchive.some((n) => n.meta.slug === 'dsa-sorting-algorithms'), false);

  // Deleting custom note removes it cleanly
  assert.equal(await composite.deleteNote(created.id), true);
  assert.equal(await composite.getNoteById(created.id), null);
});

test('8. SupabasePersonalNoteRepository: RPC & fallback preserve omitted subcategory, clear explicit null/empty, and filter archived overrides', async () => {
  const TEST_USER_ID = '11111111-2222-3333-4444-555555555555';
  const canonicalId = 'fe9ba7de-98c9-5aa7-8bbc-40304c62b5e0';
  const canonicalNotes: Note[] = [
    makeNote('dsa-time-complexity-big-o', 'dsa', {
      id: canonicalId,
      title: 'Time Complexity and Big O Notation',
      subcategory: 'Complexity Analysis',
      source: 'builtin',
    }),
  ];

  type MockRow = Record<string, unknown>;
  const tables: Record<string, MockRow[]> = {
    user_notes: [],
    user_note_overrides: [],
    user_note_tombstones: [],
  };

  let useFallbackRpcError = false;
  const rpcSubcategoryCalls: Array<{
    p_subcategory: string | null | undefined;
    p_clear_subcategory: boolean | undefined;
  }> = [];

  const createQuery = (tableName: string) => {
    const eqFilters: Array<{ col: string; val: unknown }> = [];
    let orCond: string | null = null;
    let action: 'select' | 'insert' | 'update' = 'select';
    let payload: MockRow | null = null;

    const filterRows = () => {
      let rows = [...(tables[tableName] || [])];
      for (const f of eqFilters) rows = rows.filter((r) => r[f.col] === f.val);
      if (orCond) {
        const parts = orCond.split(',');
        rows = rows.filter((r) =>
          parts.some((p) => {
            const [col, , val] = p.split('.');
            return String(r[col]) === val;
          })
        );
      }
      return rows;
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        eqFilters.push({ col, val });
        return builder;
      },
      or: (cond: string) => {
        orCond = cond;
        return builder;
      },
      insert: (rec: MockRow) => {
        action = 'insert';
        payload = rec;
        return builder;
      },
      update: (rec: MockRow) => {
        action = 'update';
        payload = rec;
        return builder;
      },
      delete: () => builder,
      maybeSingle: async () => {
        if (action === 'insert' || action === 'update') {
          return (builder.single as () => Promise<unknown>)();
        }
        return { data: filterRows()[0] ?? null, error: null };
      },
      single: async () => {
        if (action === 'insert' && payload) {
          tables[tableName].push(payload);
          return { data: payload, error: null };
        }
        if (action === 'update' && payload) {
          const rows = tables[tableName];
          const match = filterRows()[0];
          if (match) {
            const idx = rows.indexOf(match);
            rows[idx] = { ...match, ...payload };
            return { data: rows[idx], error: null };
          }
          return { data: null, error: null };
        }
        return { data: filterRows()[0] ?? null, error: null };
      },
      then: (resolve: (value: { data: MockRow[]; error: null }) => unknown) =>
        Promise.resolve({ data: filterRows(), error: null }).then(resolve),
    };
    return builder;
  };

  const mockClient = {
    from: (table: string) => createQuery(table),
    rpc: async (fn: string, params: Record<string, unknown>) => {
      if (fn !== 'save_note_with_version') return { data: null, error: null };
      if (useFallbackRpcError) {
        return { data: null, error: { code: 'PGRST202', message: 'RPC unavailable' } };
      }
      const pTarget = String(params.p_target_id_or_slug ?? '');
      const pTitle = params.p_title as string | null | undefined;
      const pSubcategory = params.p_subcategory as string | null | undefined;
      const pClearSubcategory = Boolean(params.p_clear_subcategory);
      const pIsArchived = params.p_is_archived as boolean | undefined;
      rpcSubcategoryCalls.push({
        p_subcategory: pSubcategory,
        p_clear_subcategory: params.p_clear_subcategory as boolean | undefined,
      });
      const applyRpcSubcategory = (existingSub: unknown) => {
        if (pClearSubcategory) return null;
        if (pSubcategory !== null && pSubcategory !== undefined) {
          return normalizeSubcategory(pSubcategory) ?? null;
        }
        return existingSub ?? null;
      };
      const now = new Date().toISOString();
      const userRow = tables.user_notes.find(
        (r) => r.id === pTarget || r.slug === pTarget
      );
      if (userRow) {
        if (pTitle) userRow.title = pTitle;
        userRow.subcategory = applyRpcSubcategory(userRow.subcategory);
        if (pIsArchived !== undefined) userRow.is_archived = pIsArchived;
        userRow.version = Number(userRow.version || 1) + 1;
        userRow.updated_at = now;
        return { data: userRow, error: null };
      }
      const overrideRow = tables.user_note_overrides.find(
        (r) => r.canonical_note_id === pTarget || r.slug === pTarget
      );
      if (overrideRow) {
        if (pTitle) overrideRow.title = pTitle;
        overrideRow.subcategory = applyRpcSubcategory(overrideRow.subcategory);
        if (pIsArchived !== undefined) overrideRow.is_archived = pIsArchived;
        overrideRow.version = Number(overrideRow.version || 1) + 1;
        overrideRow.updated_at = now;
        return { data: overrideRow, error: null };
      }
      const can = canonicalNotes.find(
        (c) => c.id === pTarget || c.meta.slug === pTarget
      );
      if (can) {
        const rec: MockRow = {
          id: 'ovr-1',
          user_id: TEST_USER_ID,
          canonical_note_id: can.id,
          slug: can.meta.slug,
          title: pTitle || can.meta.title,
          category: can.meta.category,
          subcategory: applyRpcSubcategory(can.meta.subcategory),
          description: can.meta.description,
          tags: can.meta.tags,
          reading_time: can.meta.readingTime,
          featured: false,
          order_index: null,
          related_slugs: [],
          content_blocks: [],
          plain_text: can.plainText,
          code_examples: 1,
          toc: [],
          raw_markdown: can.content,
          is_archived: Boolean(pIsArchived),
          version: 2,
          client_updated_at: now,
          created_at: now,
          updated_at: now,
        };
        tables.user_note_overrides.push(rec);
        return { data: rec, error: null };
      }
      return { data: null, error: { code: 'P0002', message: 'Note not found' } };
    },
  } as unknown as SupabaseClient<Database>;

  const repo = new SupabasePersonalNoteRepository({
    client: mockClient,
    canonicalRepo: new BuiltinNoteRepository(canonicalNotes),
    userId: TEST_USER_ID,
  });

  // 1. Create custom note with unnormalized subcategory
  const created = await repo.createNote({
    title: 'Trie Basics',
    category: 'dsa',
    subcategory: '  Tries  ',
    description: 'Prefix trees',
    content: '## Tries',
  });
  assert.equal(created.meta.subcategory, 'Tries');

  // 2. RPC partial update omitting subcategory sends p_subcategory=null, p_clear_subcategory=false and preserves 'Tries'
  const rpcPartial = await repo.updateNote(created.id, { title: 'Trie Basics Updated' });
  assert.deepEqual(rpcSubcategoryCalls[0], { p_subcategory: null, p_clear_subcategory: false });
  assert.equal(rpcPartial.meta.subcategory, 'Tries');

  // 3. RPC explicit null sends p_subcategory=null, p_clear_subcategory=true and clears subcategory
  const rpcCleared = await repo.updateNote(created.id, { subcategory: null });
  assert.deepEqual(rpcSubcategoryCalls[1], { p_subcategory: null, p_clear_subcategory: true });
  assert.equal(rpcCleared.meta.subcategory, undefined);

  // 3b. RPC whitespace-only string clears subcategory cleanly
  await repo.updateNote(created.id, { subcategory: '   Trees  ' });
  const rpcEmptyCleared = await repo.updateNote(created.id, { subcategory: '   ' });
  assert.deepEqual(rpcSubcategoryCalls[3], { p_subcategory: null, p_clear_subcategory: true });
  assert.equal(rpcEmptyCleared.meta.subcategory, undefined);

  // 4. Fallback path: restore subcategory, preserve on partial update, clear on null
  useFallbackRpcError = true;
  const fallbackSet = await repo.updateNote(created.id, { subcategory: '  Trees  ' });
  assert.equal(fallbackSet.meta.subcategory, 'Trees');

  const fallbackPartial = await repo.updateNote(created.id, { title: 'Trie v3' });
  assert.equal(fallbackPartial.meta.subcategory, 'Trees');

  const fallbackCleared = await repo.updateNote(created.id, { subcategory: null });
  assert.equal(fallbackCleared.meta.subcategory, undefined);

  // 5. COW partial update preserves canonical subcategory, and archived override is excluded from getAllNotes
  useFallbackRpcError = false;
  const cowUpdated = await repo.updateNote(canonicalId, { title: 'Big O (Updated)' });
  assert.equal(cowUpdated.meta.subcategory, 'Complexity Analysis');

  await repo.updateNote(canonicalId, { isArchived: true });
  const visibleNotes = await repo.getAllNotes();
  assert.equal(visibleNotes.some((n) => n.id === canonicalId), false);
});
