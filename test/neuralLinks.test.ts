import test from 'node:test';
import assert from 'node:assert/strict';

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
import { parseMarkdownToStructuredBlocks, structuredBlocksToMarkdown } from '../src/lib/mdxConverter.ts';
import {
  buildBacklinksIndex,
  extractNoteLinksFromMarkdown,
  extractTargetNoteIdsFromNote,
  formatNoteLinkTag,
  removeNoteLinkInMarkdown,
  replaceNoteLinkInMarkdown,
} from '../src/lib/neuralLinks.ts';
import { countCodeExamples, extractHeadings, toPlainText } from '../src/lib/noteUtils.ts';
import type { Note } from '../src/types/content.ts';
import type { NoteLinkBlock } from '../src/types/structuredContent.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';

function createBuiltinNotesFixture(): Note[] {
  const sortingId = slugToUUID('dsa-sorting-algorithms');
  const bigOId = slugToUUID('dsa-time-complexity-big-o');

  return [
    {
      id: sortingId,
      meta: {
        id: sortingId,
        slug: 'dsa-sorting-algorithms',
        title: 'Sorting Algorithms',
        category: 'dsa',
        subcategory: 'Searching and Sorting',
        description: 'Bubble, merge and quick sort overview.',
        tags: ['Algorithms', 'Sorting'],
        readingTime: 9,
        createdAt: '2026-11-16',
        updatedAt: '2026-11-16',
        source: 'builtin',
        version: 1,
      },
      content: '## Bubble sort: the teaching sort\n\nSimple quadratic sort.\n\n## Merge sort: guaranteed O(n log n)\n\nDivide and merge.',
      plainText: 'Bubble sort: the teaching sort Simple quadratic sort. Merge sort: guaranteed O(n log n) Divide and merge.',
      codeExamples: 0,
      toc: [
        { id: 'bubble-sort-the-teaching-sort', text: 'Bubble sort: the teaching sort', level: 2 },
        { id: 'merge-sort-guaranteed-on-log-n', text: 'Merge sort: guaranteed O(n log n)', level: 2 },
      ],
      contentBlocks: [
        { type: 'heading', level: 2, id: 'bubble-sort-the-teaching-sort', text: 'Bubble sort: the teaching sort' },
        { type: 'paragraph', text: 'Simple quadratic sort.' },
        { type: 'heading', level: 2, id: 'merge-sort-guaranteed-on-log-n', text: 'Merge sort: guaranteed O(n log n)' },
        { type: 'paragraph', text: 'Divide and merge.' },
      ],
    },
    {
      id: bigOId,
      meta: {
        id: bigOId,
        slug: 'dsa-time-complexity-big-o',
        title: 'Time Complexity & Big-O',
        category: 'dsa',
        description: 'Asymptotic complexity notation.',
        tags: ['Complexity'],
        readingTime: 6,
        createdAt: '2026-11-16',
        updatedAt: '2026-11-16',
        source: 'builtin',
        version: 1,
      },
      content: '## Big-O Basics\n\nGrowth rates.',
      plainText: 'Big-O Basics Growth rates.',
      codeExamples: 0,
      toc: [{ id: 'big-o-basics', text: 'Big-O Basics', level: 2 }],
      contentBlocks: [
        { type: 'heading', level: 2, id: 'big-o-basics', text: 'Big-O Basics' },
        { type: 'paragraph', text: 'Growth rates.' },
      ],
    },
  ];
}

function parseOrFilter(orString: string, row: Record<string, unknown>): boolean {
  return orString.split(',').some((cond) => {
    const match = cond.match(/^([^.]+)\.eq\.(.+)$/);
    if (!match) return false;
    const [, col, val] = match;
    return String(row[col]) === String(val);
  });
}

function createMockSupabaseClient(builtinNotes: Note[]) {
  const tables: Record<string, Record<string, unknown>[]> = {
    canonical_notes: [],
    user_notes: [],
    user_note_overrides: [],
    user_note_tombstones: [],
  };

  const createQuery = (tableName: string) => {
    const eqFilters: Array<{ col: string; val: unknown }> = [];
    let orFilterString: string | null = null;
    let pendingAction: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: Record<string, unknown> | null = null;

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

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        eqFilters.push({ col, val });
        return builder;
      },
      or: (cond: string) => {
        orFilterString = cond;
        return builder;
      },
      order: () => builder,
      insert: (record: Record<string, unknown>) => {
        pendingAction = 'insert';
        payload = record;
        return builder;
      },
      update: (record: Record<string, unknown>) => {
        pendingAction = 'update';
        payload = record;
        return builder;
      },
      upsert: (record: Record<string, unknown>) => {
        pendingAction = 'upsert';
        const list = tables[tableName] || [];
        const idx = list.findIndex((r) => r.user_id === record.user_id && r.note_id === record.note_id);
        if (idx >= 0) list[idx] = { ...list[idx], ...record };
        else list.push({ ...record });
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
        if (pendingAction === 'insert' && payload) {
          tables[tableName] = tables[tableName] || [];
          tables[tableName].push(payload);
          return { data: payload, error: null };
        }
        if (pendingAction === 'update' && payload) {
          const list = tables[tableName] || [];
          let updatedRow: Record<string, unknown> | null = null;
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
      then: (resolve: (val: { data: unknown; error: null }) => unknown) => {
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

  const TEST_USER_ID = '11111111-2222-3333-4444-555555555555';

  return {
    from: (table: string) => createQuery(table),
    rpc: async (fn: string, params: Record<string, unknown>) => {
      if (fn === 'save_note_with_revision') {
        const target = String(params.p_target_id_or_slug);
        const now = new Date().toISOString();

        const userNotes = tables.user_notes;
        const uIdx = userNotes.findIndex((r) => r.id === target || r.slug === target);
        if (uIdx >= 0) {
          const rec = userNotes[uIdx];
          if (params.p_title != null) rec.title = params.p_title;
          if (params.p_slug != null) rec.slug = params.p_slug;
          if (params.p_raw_markdown !== undefined) rec.raw_markdown = params.p_raw_markdown;
          if (params.p_plain_text !== undefined) rec.plain_text = params.p_plain_text;
          rec.version = Number(rec.version || 1) + 1;
          rec.updated_at = now;
          return { data: { ...rec }, error: null };
        }

        const overrides = tables.user_note_overrides;
        const oIdx = overrides.findIndex((r) => r.canonical_note_id === target || r.slug === target);
        if (oIdx >= 0) {
          const rec = overrides[oIdx];
          if (params.p_title != null) rec.title = params.p_title;
          if (params.p_slug != null) rec.slug = params.p_slug;
          if (params.p_raw_markdown !== undefined) rec.raw_markdown = params.p_raw_markdown;
          if (params.p_plain_text !== undefined) rec.plain_text = params.p_plain_text;
          rec.version = Number(rec.version || 1) + 1;
          rec.updated_at = now;
          return { data: { ...rec }, error: null };
        }

        const can = builtinNotes.find((c) => c.id === target || c.meta.slug === target);
        if (can) {
          const rec: Record<string, unknown> = {
            id: 'ovr-' + can.id,
            canonical_note_id: can.id,
            user_id: TEST_USER_ID,
            slug: params.p_slug ?? can.meta.slug,
            title: params.p_title ?? can.meta.title,
            category: can.meta.category,
            subcategory: can.meta.subcategory || null,
            description: params.p_description ?? can.meta.description,
            tags: params.p_tags ?? can.meta.tags,
            reading_time: params.p_reading_time ?? can.meta.readingTime,
            featured: can.meta.featured || false,
            order_index: can.meta.order || null,
            related_slugs: can.meta.related || [],
            content_blocks: [], // intentionally omitted by RPC to match real SQL migration!
            plain_text: params.p_plain_text ?? can.plainText,
            raw_markdown: params.p_raw_markdown ?? can.content,
            code_examples: 0,
            toc: can.toc || [],
            is_archived: false,
            version: 2,
            created_at: now,
            updated_at: now,
          };
          overrides.push(rec);
          return { data: { ...rec }, error: null };
        }
      }
      return { data: null, error: null };
    },
    _getTables: () => tables,
  } as unknown as SupabaseClient<Database> & { _getTables: () => Record<string, Record<string, unknown>[]> };
}

test('1. NoteLink parsing, formatting, editing, and removal helpers', () => {
  const idA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const idB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  const tag1 = formatNoteLinkTag(idA, 'Bubble Sort — Complete Guide');
  assert.equal(tag1, `<NoteLink targetNoteId="${idA}" label="Bubble Sort — Complete Guide" />`);

  const tag2 = formatNoteLinkTag(idB);
  assert.equal(tag2, `<NoteLink targetNoteId="${idB}" />`);

  const markdown = [
    '## Bubble sort',
    'Quick explanation.',
    tag1,
    '## Merge sort',
    '```tsx',
    '<NoteLink targetNoteId="ignored-inside-code-fence" />',
    '```',
    tag2,
  ].join('\n\n');

  const extracted = extractNoteLinksFromMarkdown(markdown);
  assert.equal(extracted.length, 2, 'Must ignore <NoteLink> inside fenced code blocks');
  assert.equal(extracted[0].targetNoteId, idA);
  assert.equal(extracted[0].label, 'Bubble Sort — Complete Guide');
  assert.equal(extracted[1].targetNoteId, idB);
  assert.equal(extracted[1].label, undefined);

  // Edit first link
  const edited = replaceNoteLinkInMarkdown(markdown, 0, idA, 'Updated Label');
  const extractedAfterEdit = extractNoteLinksFromMarkdown(edited);
  assert.equal(extractedAfterEdit[0].label, 'Updated Label');
  assert.equal(extractedAfterEdit[1].targetNoteId, idB);

  // Remove first link without disturbing second link or code fence
  const removed = removeNoteLinkInMarkdown(edited, 0);
  const extractedAfterRemove = extractNoteLinksFromMarkdown(removed);
  assert.equal(extractedAfterRemove.length, 1);
  assert.equal(extractedAfterRemove[0].targetNoteId, idB);
  assert.ok(removed.includes('Quick explanation.'));
  assert.ok(removed.includes('## Merge sort'));
});

test('2. Structured Content Blocks round-trip for NoteLink blocks', () => {
  const targetId = slugToUUID('dsa-time-complexity-big-o');
  const md = `## Overview\n\nCheck complexity details below.\n\n<NoteLink targetNoteId="${targetId}" label="Big-O Guide" />\n\nMore prose.`;

  const blocks = parseMarkdownToStructuredBlocks(md);
  const linkBlock = blocks.find((b): b is NoteLinkBlock => b.type === 'noteLink');
  assert.ok(linkBlock, 'Parsed blocks must include NoteLinkBlock');
  assert.equal(linkBlock.targetNoteId, targetId);
  assert.equal(linkBlock.label, 'Big-O Guide');

  // Round-trip back to editable markdown (e.g. for production canonical editing)
  const reconstructed = structuredBlocksToMarkdown(blocks);
  assert.ok(reconstructed.includes(`targetNoteId="${targetId}"`));
  assert.ok(reconstructed.includes('label="Big-O Guide"'));
  assert.ok(reconstructed.includes('## Overview'));
});

test('3. Connect user-created note to built-in note and built-in note to user note via Copy-on-Write', async () => {
  const builtins = createBuiltinNotesFixture();
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(builtins);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const sortingId = builtins[0].id;
  const bigOId = builtins[1].id;

  // User creates detailed Bubble Sort note linking back to built-in Big-O note
  const bubbleNote = await compositeRepo.createNote({
    title: 'Bubble Sort — Complete Guide',
    category: 'dsa',
    description: 'Implementation, dry run, optimization, and complexity.',
    content: `## Implementation\n\nSwap adjacent pairs.\n\n<NoteLink targetNoteId="${bigOId}" />`,
  });

  // Verify user note persisted structured contentBlocks with noteLink
  assert.ok(bubbleNote.contentBlocks?.some((b) => b.type === 'noteLink' && b.targetNoteId === bigOId));

  // Edit built-in Sorting Algorithms via Copy-on-Write to connect to Bubble Sort
  const updatedSorting = await compositeRepo.updateNote(sortingId, {
    content: `## Bubble sort: the teaching sort\n\nSimple quadratic sort.\n\n<NoteLink targetNoteId="${bubbleNote.id}" label="Bubble Sort — Complete Guide" />`,
  });

  assert.equal(updatedSorting.id, sortingId);
  assert.equal(updatedSorting.meta.source, 'user');
  assert.ok(updatedSorting.contentBlocks?.some((b) => b.type === 'noteLink' && b.targetNoteId === bubbleNote.id));

  // Builtin original remains untouched
  const pristineSorting = await builtinRepo.getNoteById(sortingId);
  assert.equal(pristineSorting?.meta.source, 'builtin');
  assert.equal(extractTargetNoteIdsFromNote(pristineSorting!).length, 0);

  // Reload from fresh repository using same IndexedDB/memory DB
  const reloadedComposite = new CompositeNoteRepository(builtinRepo, new LocalNoteRepository(db));
  const effectiveNotes = await reloadedComposite.getAllNotes();
  const backlinks = buildBacklinksIndex(effectiveNotes);

  // Bubble Sort shows Sorting Algorithms in Linked From
  const bubbleBacklinks = backlinks.get(bubbleNote.id) ?? [];
  assert.equal(bubbleBacklinks.length, 1);
  assert.equal(bubbleBacklinks[0].id, sortingId);

  // Big-O shows Bubble Sort in Linked From
  const bigOBacklinks = backlinks.get(bigOId) ?? [];
  assert.equal(bigOBacklinks.length, 1);
  assert.equal(bigOBacklinks[0].id, bubbleNote.id);
});

test('4. Deduplicates multiple links from same source note, prevents self-links, and handles renames', async () => {
  const builtins = createBuiltinNotesFixture();
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(builtins);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const mergeNote = await compositeRepo.createNote({
    title: 'Merge Sort Guide',
    category: 'dsa',
    description: 'Divide and conquer sorting.',
    content: '## Merge Sort\n\nDetails.',
  });

  // Source note links to mergeNote TWICE and also tries a self-link
  const sourceNote = await compositeRepo.createNote({
    title: 'Algorithm Study Plan',
    category: 'dsa',
    description: 'Study order.',
    content: `## Week 1\n\n<NoteLink targetNoteId="${mergeNote.id}" />\n\n## Week 2\n\n<NoteLink targetNoteId="${mergeNote.id}" label="Review Merge Sort" />`,
  });

  // Add self-link too
  await compositeRepo.updateNote(sourceNote.id, {
    content: `## Week 1\n\n<NoteLink targetNoteId="${mergeNote.id}" />\n\n<NoteLink targetNoteId="${sourceNote.id}" />\n\n<NoteLink targetNoteId="${mergeNote.id}" label="Review Merge Sort" />`,
  });

  // Rename target note (both title AND slug)
  await compositeRepo.updateNote(mergeNote.id, {
    title: 'Merge Sort — Deep Dive',
    slug: 'merge-sort-deep-dive',
  });

  const allNotes = await compositeRepo.getAllNotes();
  const renamedTarget = allNotes.find((n) => n.id === mergeNote.id);
  assert.ok(renamedTarget);
  assert.equal(renamedTarget.meta.title, 'Merge Sort — Deep Dive');
  assert.equal(renamedTarget.meta.slug, 'merge-sort-deep-dive');

  // Backlinks deduplicated (only 1 entry for sourceNote) and self-link excluded
  const backlinks = buildBacklinksIndex(allNotes);
  assert.equal((backlinks.get(mergeNote.id) ?? []).length, 1);
  assert.equal((backlinks.get(mergeNote.id) ?? [])[0].id, sourceNote.id);
  assert.equal((backlinks.get(sourceNote.id) ?? []).length, 0);

  // Connection still resolves by permanent UUID after target rename
  const effectiveSource = allNotes.find((n) => n.id === sourceNote.id)!;
  const targetIds = extractTargetNoteIdsFromNote(effectiveSource);
  assert.deepEqual(targetIds, [mergeNote.id]);
});

test('5. Respects deleted, hidden (tombstoned), restored, and reset notes in backlinks', async () => {
  const builtins = createBuiltinNotesFixture();
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(builtins);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const sortingId = builtins[0].id;
  const bigOId = builtins[1].id;

  const quickSort = await compositeRepo.createNote({
    title: 'Quick Sort Guide',
    category: 'dsa',
    description: 'Pivot partitioning.',
    content: '## Quick Sort',
  });

  // Sorting Algorithms (COW) links to Quick Sort
  await compositeRepo.updateNote(sortingId, {
    content: `## Quick Sort\n\n<NoteLink targetNoteId="${quickSort.id}" />`,
  });

  let backlinks = buildBacklinksIndex(await compositeRepo.getAllNotes());
  assert.equal((backlinks.get(quickSort.id) ?? []).length, 1);

  // Reset COW override on Sorting Algorithms -> reverts to canonical and removes backlink
  await compositeRepo.resetNote(sortingId);
  backlinks = buildBacklinksIndex(await compositeRepo.getAllNotes());
  assert.equal((backlinks.get(quickSort.id) ?? []).length, 0);

  // Re-link Sorting Algorithms via COW, then hide (tombstone) it -> backlink disappears
  await compositeRepo.updateNote(sortingId, {
    content: `## Quick Sort\n\n<NoteLink targetNoteId="${quickSort.id}" />`,
  });
  assert.equal((buildBacklinksIndex(await compositeRepo.getAllNotes()).get(quickSort.id) ?? []).length, 1);

  await compositeRepo.deleteNote(sortingId);
  backlinks = buildBacklinksIndex(await compositeRepo.getAllNotes());
  assert.equal((backlinks.get(quickSort.id) ?? []).length, 0);

  // Restore Sorting Algorithms -> canonical note is visible again
  await compositeRepo.restoreNote(sortingId);
  const restoredNotes = await compositeRepo.getAllNotes();
  assert.ok(restoredNotes.some((n) => n.id === sortingId));

  // Quick Sort itself was never deleted when connections changed
  const quickStillExists = await compositeRepo.getNoteById(quickSort.id);
  assert.ok(quickStillExists);

  // Quick Sort links to Big-O; hiding & restoring Big-O updates backlink visibility cleanly
  await compositeRepo.updateNote(quickSort.id, {
    content: `<NoteLink targetNoteId="${bigOId}" />`,
  });
  backlinks = buildBacklinksIndex(await compositeRepo.getAllNotes());
  assert.equal((backlinks.get(bigOId) ?? []).length, 1);

  await compositeRepo.deleteNote(bigOId);
  backlinks = buildBacklinksIndex(await compositeRepo.getAllNotes());
  assert.equal((backlinks.get(bigOId) ?? []).length, 0);

  await compositeRepo.restoreNote(bigOId);
  backlinks = buildBacklinksIndex(await compositeRepo.getAllNotes());
  assert.equal((backlinks.get(bigOId) ?? []).length, 1);

  // Deleting Quick Sort removes it from Big-O backlinks
  await compositeRepo.deleteNote(quickSort.id);
  backlinks = buildBacklinksIndex(await compositeRepo.getAllNotes());
  assert.equal((backlinks.get(bigOId) ?? []).length, 0);
});

test('6. SupabasePersonalNoteRepository persists NoteLink blocks in content_blocks JSONB across RPC and COW', async () => {
  const builtins = createBuiltinNotesFixture();
  const client = createMockSupabaseClient(builtins);
  const canonicalRepo = new BuiltinNoteRepository(builtins);
  const TEST_USER_ID = '11111111-2222-3333-4444-555555555555';

  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  const sortingId = builtins[0].id;

  // 1. Create custom note -> content_blocks JSONB populated
  const bubbleNote = await repo.createNote({
    title: 'Bubble Sort — Complete Guide',
    category: 'dsa',
    description: 'Detailed guide.',
    content: `## Dry Run\n\nStep-by-step.\n\n<NoteLink targetNoteId="${sortingId}" />`,
  });

  const userRows = client._getTables().user_notes;
  assert.equal(userRows.length, 1);
  assert.ok(Array.isArray(userRows[0].content_blocks));
  assert.ok(
    (userRows[0].content_blocks as NoteLinkBlock[]).some(
      (b) => b.type === 'noteLink' && b.targetNoteId === sortingId
    ),
    'user_notes.content_blocks must persist NoteLinkBlock'
  );

  // 2. Update built-in Sorting Algorithms via COW (RPC + content_blocks sync)
  const overridden = await repo.updateNote(sortingId, {
    content: `## Bubble sort: the teaching sort\n\n<NoteLink targetNoteId="${bubbleNote.id}" label="Bubble Sort — Complete Guide" />`,
  });

  assert.ok(
    overridden.contentBlocks?.some((b) => b.type === 'noteLink' && b.targetNoteId === bubbleNote.id),
    'Returned COW note must contain NoteLinkBlock in contentBlocks'
  );

  const overrideRows = client._getTables().user_note_overrides;
  assert.equal(overrideRows.length, 1);
  assert.ok(
    (overrideRows[0].content_blocks as NoteLinkBlock[]).some(
      (b) =>
        b.type === 'noteLink' &&
        b.targetNoteId === bubbleNote.id &&
        b.label === 'Bubble Sort — Complete Guide'
    ),
    'user_note_overrides.content_blocks must persist NoteLinkBlock'
  );

  // 3. Simulate fresh reload / second device by creating a new repository instance with empty cache
  const device2Repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });
  const device2Notes = await device2Repo.getAllNotes();
  const device2Backlinks = buildBacklinksIndex(device2Notes);

  assert.equal((device2Backlinks.get(bubbleNote.id) ?? []).length, 1);
  assert.equal((device2Backlinks.get(bubbleNote.id) ?? [])[0].id, sortingId);
  assert.equal((device2Backlinks.get(sortingId) ?? []).length, 1);
  assert.equal((device2Backlinks.get(sortingId) ?? [])[0].id, bubbleNote.id);
});

test('7. NoteUtils (TOC, plainText, codeExamples) remain unaffected by NoteLink tags', () => {
  const targetId = slugToUUID('dsa-sorting-algorithms');
  const md = `## Bubble Sort\n\nSwaps adjacent items.\n\n<NoteLink targetNoteId="${targetId}" label="Bubble Guide" />\n\n\`\`\`js\nconsole.log(1);\n\`\`\``;

  const headings = extractHeadings(md);
  assert.equal(headings.length, 1);
  assert.equal(headings[0].text, 'Bubble Sort');

  assert.equal(countCodeExamples(md), 1);
  const plain = toPlainText(md);
  assert.ok(plain.includes('Swaps adjacent items.'));
  assert.ok(!plain.includes('targetNoteId'));
});

test('8. Consistency & recovery when save_note_with_revision succeeds but content_blocks sync fails', async () => {
  const builtins = createBuiltinNotesFixture();
  const baseClient = createMockSupabaseClient(builtins);
  const canonicalRepo = new BuiltinNoteRepository(builtins);
  const TEST_USER_ID = '11111111-2222-3333-4444-555555555555';

  // Wrap mock client to inject controlled failures on content_blocks .update(...) calls
  let failMode: 'none' | 'db_error' | 'network_throw' | 'transient_once' = 'none';
  let updateCallCount = 0;

  const client = {
    rpc: baseClient.rpc.bind(baseClient),
    _getTables: baseClient._getTables.bind(baseClient),
    from: (table: string) => {
      const q = baseClient.from(table) as unknown as Record<string, (...args: unknown[]) => unknown>;
      const origUpdate = q.update;
      q.update = (record: Record<string, unknown>) => {
        const res = origUpdate.call(q, record) as Record<string, unknown>;
        if ('content_blocks' in record) {
          updateCallCount++;
          if (failMode === 'db_error') {
            res.single = async () => ({
              data: null,
              error: { code: '57014', message: 'statement timeout on content_blocks' },
            });
          } else if (failMode === 'network_throw') {
            res.single = async () => {
              throw new Error('Network connection lost');
            };
          } else if (failMode === 'transient_once' && updateCallCount === 1) {
            res.single = async () => {
              throw new Error('Transient fetch failure');
            };
          }
        }
        return res;
      };
      return q;
    },
  } as unknown as SupabaseClient<Database> & { _getTables: () => Record<string, Record<string, unknown>[]> };

  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  const sortingId = builtins[0].id;
  const bigOId = builtins[1].id;

  // Create initial note with NO links
  const customNote = await repo.createNote({
    title: 'Consistency Test Note',
    category: 'dsa',
    description: 'Tests RPC + content_blocks consistency.',
    content: '## Initial Section\n\nNo links yet.',
  });

  // A. Transient failure recovers automatically via retry without failing save
  failMode = 'transient_once';
  updateCallCount = 0;
  const recovered = await repo.updateNote(customNote.id, {
    content: `## Linked Section\n\n<NoteLink targetNoteId="${bigOId}" label="Big-O" />`,
  });
  assert.equal(updateCallCount, 2, 'Should retry transient content_blocks sync failure');
  assert.ok(recovered.contentBlocks?.some((b) => b.type === 'noteLink' && b.targetNoteId === bigOId));

  // B. Persistent DB error throws (no silent success), and reload reconciles from raw_markdown
  failMode = 'db_error';
  await assert.rejects(
    async () => {
      await repo.updateNote(customNote.id, {
        content: `## Updated Section\n\n<NoteLink targetNoteId="${sortingId}" label="Sorting" />`,
      });
    },
    /synchronizing structured blocks failed/
  );

  // Confirm DB row still has stale content_blocks (pointing to bigOId), while raw_markdown has sortingId
  const rawRow = client._getTables().user_notes.find((r) => r.id === customNote.id)!;
  assert.ok(String(rawRow.raw_markdown).includes(sortingId));
  assert.ok(
    (rawRow.content_blocks as NoteLinkBlock[]).some((b) => b.targetNoteId === bigOId),
    'DB content_blocks intentionally stale after simulated failure'
  );

  // Simulate reload on fresh repository -> reconcileContentBlocks must derive from raw_markdown
  failMode = 'none';
  const reloadedRepo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });
  const reloadedNotes = await reloadedRepo.getAllNotes();
  const reloadedNote = reloadedNotes.find((n) => n.id === customNote.id)!;
  assert.deepEqual(
    extractTargetNoteIdsFromNote(reloadedNote),
    [sortingId],
    'Reconciled note must reflect raw_markdown Neural Link, not stale content_blocks'
  );
  const backlinksAfterDbErr = buildBacklinksIndex(reloadedNotes);
  assert.equal((backlinksAfterDbErr.get(sortingId) ?? []).length, 1);
  assert.equal((backlinksAfterDbErr.get(bigOId) ?? []).length, 0);

  // C. Network throw when REMOVING all Neural Links -> reload must NOT resurrect stale link
  failMode = 'network_throw';
  await assert.rejects(
    async () => {
      await reloadedRepo.updateNote(customNote.id, {
        content: '## Updated Section\n\nLink removed cleanly.',
      });
    },
    /synchronizing structured blocks failed/
  );

  failMode = 'none';
  const device2Repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });
  const device2Notes = await device2Repo.getAllNotes();
  const device2Note = device2Notes.find((n) => n.id === customNote.id)!;
  assert.deepEqual(extractTargetNoteIdsFromNote(device2Note), []);
  assert.equal((buildBacklinksIndex(device2Notes).get(sortingId) ?? []).length, 0);

  // D. PostgreSQL JSONB key-reordered blocks match raw_markdown without false mismatch,
  // and metadata-only COW edit preserves canonical contentBlocks
  await device2Repo.updateNote(sortingId, { title: 'Sorting Algorithms (Renamed)' });
  const overrideRow = client._getTables().user_note_overrides.find(
    (r) => r.canonical_note_id === sortingId
  )!;
  assert.ok(Array.isArray(overrideRow.content_blocks) && overrideRow.content_blocks.length > 0);

  // Simulate PostgreSQL JSONB reordering keys on user_notes row
  const userRow = client._getTables().user_notes.find((r) => r.id === customNote.id)!;
  userRow.raw_markdown = `## Reordered\n\n<NoteLink targetNoteId="${bigOId}" label="Big-O" />`;
  userRow.content_blocks = [
    { text: 'Reordered', level: 2, id: 'reordered', type: 'heading' },
    { label: 'Big-O', targetNoteId: bigOId, type: 'noteLink' },
  ];
  const device3Repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });
  const device3Notes = await device3Repo.getAllNotes();
  const reorderedNote = device3Notes.find((n) => n.id === customNote.id)!;
  assert.deepEqual(extractTargetNoteIdsFromNote(reorderedNote), [bigOId]);
});
