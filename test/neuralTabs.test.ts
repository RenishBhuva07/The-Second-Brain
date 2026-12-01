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
import {
  parseMarkdownToStructuredBlocks,
  structuredBlocksToMarkdown,
} from '../src/lib/mdxConverter.ts';
import {
  extractNeuralTabsFromMarkdown,
  findTabIdForHeading,
  findTabMatchForQuery,
  formatNeuralTabsMarkdown,
  removeNeuralTabsInMarkdown,
  replaceNeuralTabsInMarkdown,
} from '../src/lib/neuralTabs.ts';
import {
  buildBacklinksIndex,
  extractNoteLinksFromMarkdown,
  extractTargetNoteIdsFromNote,
  removeNoteLinkInMarkdown,
  replaceNoteLinkInMarkdown,
} from '../src/lib/neuralLinks.ts';
import { countCodeExamples, extractHeadings, toPlainText } from '../src/lib/noteUtils.ts';
import { searchTopics, updateSearchIndex } from '../src/lib/search.ts';
import type { Note } from '../src/types/content.ts';
import type { NeuralTabsBlock } from '../src/types/structuredContent.ts';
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
      content:
        '## Bubble sort: the teaching sort\n\nSimple quadratic sort.\n\n## Merge sort: guaranteed O(n log n)\n\nDivide and merge.',
      plainText:
        'Bubble sort: the teaching sort Simple quadratic sort. Merge sort: guaranteed O(n log n) Divide and merge.',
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
            content_blocks: [],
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

const BUBBLE_SORT_TABS_MD = `## Bubble Sort Implementation

<NeuralTabs>

<TabItem label="Basic Approach">

Standard Bubble Sort without early termination.

\`\`\`javascript
function bubbleSort(arr) {
  const n = arr.length;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < n - 1 - i; j++) {
      if (arr[j] > arr[j + 1]) {
        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
      }
    }
  }
  return arr;
}
\`\`\`

**Time Complexity:** O(n²)

</TabItem>

<TabItem label="Optimized Approach">

Bubble Sort with early termination.

\`\`\`javascript
function bubbleSort(arr) {
  const n = arr.length;
  for (let i = 0; i < n - 1; i++) {
    let swapped = false;
    for (let j = 0; j < n - 1 - i; j++) {
      if (arr[j] > arr[j + 1]) {
        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return arr;
}
\`\`\`

**Best Case:** O(n)

</TabItem>

</NeuralTabs>`;

test('1. Bubble Sort NeuralTabs Markdown parses into structured neuralTabs block', () => {
  const blocks = parseMarkdownToStructuredBlocks(BUBBLE_SORT_TABS_MD);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, 'heading');

  const tabsBlock = blocks[1] as NeuralTabsBlock;
  assert.equal(tabsBlock.type, 'neuralTabs');
  assert.equal(tabsBlock.items.length, 2);

  assert.equal(tabsBlock.items[0].id, 'basic-approach');
  assert.equal(tabsBlock.items[0].label, 'Basic Approach');
  assert.equal(tabsBlock.items[0].contentBlocks[0].type, 'paragraph');
  assert.equal(tabsBlock.items[0].contentBlocks[1].type, 'code_block');
  assert.equal(tabsBlock.items[0].contentBlocks[2].type, 'paragraph');

  assert.equal(tabsBlock.items[1].id, 'optimized-approach');
  assert.equal(tabsBlock.items[1].label, 'Optimized Approach');
  assert.ok(
    tabsBlock.items[1].contentBlocks.some(
      (b) => b.type === 'code_block' && b.code.includes('let swapped = false')
    )
  );
});

test('2. Add, rename, reorder, and remove tabs preserve unrelated content and stable tab IDs', () => {
  const initialMd = formatNeuralTabsMarkdown([
    { id: 'tab-1', label: 'Basic Approach', rawBody: 'Basic code here.' },
    { id: 'tab-2', label: 'Optimized Approach', rawBody: 'Optimized code here.' },
  ]);
  const fullMd = `## Intro\n\nKeep me intact.\n\n${initialMd}\n\n## Outro\n\nAlso intact.`;

  const extracted = extractNeuralTabsFromMarkdown(fullMd);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].items.length, 2);
  assert.equal(extracted[0].items[0].id, 'tab-1');
  assert.equal(extracted[0].items[1].id, 'tab-2');

  // Rename Tab 1, reorder Tab 2 before Tab 1, and add Tab 3
  const updated = replaceNeuralTabsInMarkdown(fullMd, 0, [
    { id: 'tab-2', label: 'Early Termination', rawBody: 'Optimized code here.' },
    { id: 'tab-1', label: 'Naive Loop', rawBody: 'Basic code here.' },
    { id: 'tab-3', label: 'Recursive', rawBody: 'Recursive code here.' },
  ]);

  const after = extractNeuralTabsFromMarkdown(updated);
  assert.equal(after.length, 1);
  assert.deepEqual(
    after[0].items.map((i) => ({ id: i.id, label: i.label, rawBody: i.rawBody })),
    [
      { id: 'tab-2', label: 'Early Termination', rawBody: 'Optimized code here.' },
      { id: 'tab-1', label: 'Naive Loop', rawBody: 'Basic code here.' },
      { id: 'tab-3', label: 'Recursive', rawBody: 'Recursive code here.' },
    ]
  );
  assert.ok(updated.includes('Keep me intact.'));
  assert.ok(updated.includes('Also intact.'));

  // Remove the tab group cleanly
  const removed = removeNeuralTabsInMarkdown(updated, 0);
  assert.equal(extractNeuralTabsFromMarkdown(removed).length, 0);
  assert.ok(removed.includes('Keep me intact.'));
  assert.ok(removed.includes('Also intact.'));
});

test('3. Multiple independent NeuralTabs blocks and rich content types round-trip cleanly', () => {
  const bigOId = slugToUUID('dsa-time-complexity-big-o');
  const md = [
    '<NeuralTabs>',
    '<TabItem id="js" label="JavaScript">',
    '### Complexity',
    '',
    '- Step 1',
    '- Step 2',
    '',
    '<Callout type="tip" title="Tip">',
    'Use early exit.',
    '</Callout>',
    '',
    `<NoteLink targetNoteId="${bigOId}" label="Big-O" />`,
    '</TabItem>',
    '<TabItem id="py" label="Python">',
    '### Complexity',
    '',
    '| Case | Time |',
    '|---|---|',
    '| Best | O(n) |',
    '',
    '<FormulaBlock tex="O(n^2)" />',
    '</TabItem>',
    '</NeuralTabs>',
    '',
    '<NeuralTabs>',
    '<TabItem id="iter" label="Iterative">',
    'Iterative version.',
    '</TabItem>',
    '<TabItem id="rec" label="Recursive">',
    'Recursive version.',
    '</TabItem>',
    '</NeuralTabs>',
  ].join('\n');

  const blocks = parseMarkdownToStructuredBlocks(md);
  const tabGroups = blocks.filter((b): b is NeuralTabsBlock => b.type === 'neuralTabs');
  assert.equal(tabGroups.length, 2, 'Must parse two independent NeuralTabs blocks');

  // Verify unique heading anchors across tabs in group 1
  const h1 = tabGroups[0].items[0].contentBlocks.find((b) => b.type === 'heading');
  const h2 = tabGroups[0].items[1].contentBlocks.find((b) => b.type === 'heading');
  assert.ok(h1 && h1.type === 'heading');
  assert.ok(h2 && h2.type === 'heading');
  assert.equal(h1.id, 'complexity');
  assert.equal(h2.id, 'complexity-2', 'Duplicate heading in second tab must receive unique anchor');

  // Round-trip Markdown -> JSONB -> Markdown -> JSONB
  const roundTrippedMd = structuredBlocksToMarkdown(blocks);
  const reparsedBlocks = parseMarkdownToStructuredBlocks(roundTrippedMd);
  assert.deepEqual(
    JSON.parse(JSON.stringify(reparsedBlocks)),
    JSON.parse(JSON.stringify(blocks)),
    'Round-trip JSONB -> Markdown -> JSONB must be lossless'
  );
});

test('4. Fenced code blocks containing literal NeuralTabs or TabItem syntax do not break parsing', () => {
  const md = [
    '```markdown',
    '<NeuralTabs>',
    '<TabItem label="Inside Top Fence">Ignored</TabItem>',
    '</NeuralTabs>',
    '```',
    '',
    '<NeuralTabs>',
    '<TabItem id="docs" label="Docs Example">',
    'Use this syntax:',
    '',
    '```jsx',
    '<NeuralTabs>',
    '  <TabItem label="Nested Literal">',
    '    Hello',
    '  </TabItem>',
    '</NeuralTabs>',
    '```',
    '',
    'And `<CodeBlock code={"</TabItem></NeuralTabs>"} />` inline or as JSX:',
    '',
    '<CodeBlock language="jsx" code={`<NeuralTabs><TabItem label="x">y</TabItem></NeuralTabs>`} />',
    '</TabItem>',
    '<TabItem id="live" label="Live Demo">',
    'Second tab works cleanly.',
    '</TabItem>',
    '</NeuralTabs>',
  ].join('\n');

  const occurrences = extractNeuralTabsFromMarkdown(md);
  assert.equal(occurrences.length, 1, 'Top-level fenced code block must be ignored');
  assert.equal(occurrences[0].closed, true);
  assert.equal(occurrences[0].items.length, 2);
  assert.equal(occurrences[0].items[0].id, 'docs');
  assert.equal(occurrences[0].items[1].id, 'live');

  const blocks = parseMarkdownToStructuredBlocks(md);
  assert.equal(blocks[0].type, 'code_block');
  const tabsBlock = blocks[1] as NeuralTabsBlock;
  assert.equal(tabsBlock.type, 'neuralTabs');
  assert.equal(tabsBlock.items[0].contentBlocks.some((b) => b.type === 'code_block'), true);
  assert.equal(tabsBlock.items[1].contentBlocks.length, 1);
});

test('5. Malformed, incomplete, and nested NeuralTabs syntax is handled safely without crashing', () => {
  const incompleteMd = '<NeuralTabs>\n\n<TabItem label="Half Typed">\nWorking on it...\n';
  const incompleteBlocks = parseMarkdownToStructuredBlocks(incompleteMd);
  assert.equal(incompleteBlocks.length, 1);
  assert.equal(incompleteBlocks[0].type, 'neuralTabs');
  assert.equal((incompleteBlocks[0] as NeuralTabsBlock).items.length, 1);
  assert.equal((incompleteBlocks[0] as NeuralTabsBlock).items[0].label, 'Half Typed');

  const selfClosingMd = '<NeuralTabs />';
  const selfClosingBlocks = parseMarkdownToStructuredBlocks(selfClosingMd);
  assert.equal(selfClosingBlocks.length, 1);
  assert.equal((selfClosingBlocks[0] as NeuralTabsBlock).items.length, 0);

  // Nested NeuralTabs inside TabItem must not create nested neuralTabs blocks
  const nestedMd = [
    '<NeuralTabs>',
    '<TabItem label="Outer">',
    'Before nested.',
    '',
    '<NeuralTabs>',
    '<TabItem label="Inner">Inner text</TabItem>',
    '</NeuralTabs>',
    '</TabItem>',
    '<TabItem label="Second">Second text</TabItem>',
    '</NeuralTabs>',
  ].join('\n');

  const nestedBlocks = parseMarkdownToStructuredBlocks(nestedMd);
  const outerTabs = nestedBlocks[0] as NeuralTabsBlock;
  assert.equal(outerTabs.type, 'neuralTabs');
  assert.equal(outerTabs.items.length, 2);
  assert.equal(
    outerTabs.items[0].contentBlocks.some((b) => b.type === 'neuralTabs'),
    false,
    'Nested neuralTabs block must be prevented'
  );
});

test('6. Neural Links and backlinks inside active and inactive tabs work and update on tab removal', async () => {
  const builtins = createBuiltinNotesFixture();
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinRepo = new BuiltinNoteRepository(builtins);
  const compositeRepo = new CompositeNoteRepository(builtinRepo, localRepo);

  const sortingId = builtins[0].id;
  const bigOId = builtins[1].id;

  const tabbedNote = await compositeRepo.createNote({
    title: 'Bubble Sort Deep Dive',
    category: 'dsa',
    description: 'Comparing approaches.',
    content: [
      '<NeuralTabs>',
      `<TabItem id="basic" label="Basic">\n\nBasic implementation.\n\n<NoteLink targetNoteId="${sortingId}" label="Sorting Overview" />\n\n</TabItem>`,
      `<TabItem id="opt" label="Optimized">\n\nOptimized implementation.\n\n<NoteLink targetNoteId="${bigOId}" label="Big-O Guide" />\n<NoteLink targetNoteId="${bigOId}" label="Duplicate Big-O" />\n\n</TabItem>`,
      '</NeuralTabs>',
    ].join('\n\n'),
  });

  // Backlinks derived from both Tab 1 (active) and Tab 2 (inactive), deduplicated
  const allNotes = await compositeRepo.getAllNotes();
  let backlinks = buildBacklinksIndex(allNotes);
  assert.equal(backlinks.get(sortingId)?.length, 1);
  assert.equal(backlinks.get(bigOId)?.length, 1, 'Inactive tab Neural Link must produce backlink without duplicates');

  // Neural Link editing and removal helpers work inside tabs
  const linkOccs = extractNoteLinksFromMarkdown(tabbedNote.content!);
  assert.equal(linkOccs.length, 3);
  const editedLinkMd = replaceNoteLinkInMarkdown(tabbedNote.content!, 1, bigOId, 'Updated Big-O');
  assert.ok(editedLinkMd.includes('label="Updated Big-O"'));
  const removedOneLinkMd = removeNoteLinkInMarkdown(editedLinkMd, 2);
  assert.equal(extractNoteLinksFromMarkdown(removedOneLinkMd).length, 2);

  // Removing the "Optimized" tab removes its Neural Link and updates backlinks after saving
  const withoutOptTab = replaceNeuralTabsInMarkdown(tabbedNote.content!, 0, [
    {
      id: 'basic',
      label: 'Basic',
      rawBody: `Basic implementation.\n\n<NoteLink targetNoteId="${sortingId}" label="Sorting Overview" />`,
    },
    {
      id: 'dry-run',
      label: 'Dry Run',
      rawBody: 'Step-by-step trace.',
    },
  ]);

  await compositeRepo.updateNote(tabbedNote.id, { content: withoutOptTab });
  const updatedNotes = await compositeRepo.getAllNotes();
  backlinks = buildBacklinksIndex(updatedNotes);
  assert.equal(backlinks.get(sortingId)?.length, 1);
  assert.equal((backlinks.get(bigOId) ?? []).length, 0, 'Removing tab with Neural Link must clear its backlink after save');
});

test('7. Search indexing, TOC heading uniqueness, and tab reveal work across all tabs', async () => {
  const builtins = createBuiltinNotesFixture();
  const db = createMemoryNotesDb();
  const compositeRepo = new CompositeNoteRepository(
    new BuiltinNoteRepository(builtins),
    new LocalNoteRepository(db)
  );

  const md = [
    '## Overview',
    '',
    '<NeuralTabs>',
    '<TabItem id="basic-tab" label="Basic Bubble">',
    '',
    '### Complexity Notes',
    '',
    'Quadratic comparisons.',
    '',
    '</TabItem>',
    '<TabItem id="opt-tab" label="Optimized Swapped Flag">',
    '',
    '### Complexity Notes',
    '',
    'Uses earlyTerminationToken when already sorted.',
    '',
    '</TabItem>',
    '</NeuralTabs>',
  ].join('\n');

  const note = await compositeRepo.createNote({
    title: 'Tab Search Note',
    category: 'dsa',
    description: 'Testing search inside inactive tabs.',
    content: md,
  });

  // Search indexes content and labels from inactive tabs
  const allNotes = await compositeRepo.getAllNotes();
  updateSearchIndex(allNotes);

  const codeMatch = searchTopics('earlyTerminationToken', allNotes);
  assert.equal(codeMatch.length, 1);
  assert.equal(codeMatch[0].id, note.id);

  const labelMatch = searchTopics('Swapped Flag', allNotes);
  assert.equal(labelMatch.length, 1);

  // Heading anchors are unique across tabs
  const headings = extractHeadings(md);
  assert.deepEqual(
    headings.map((h) => h.id),
    ['overview', 'complexity-notes', 'complexity-notes-2']
  );
  assert.deepEqual(note.toc.map((h) => h.id), ['overview', 'complexity-notes', 'complexity-notes-2']);

  // Tab reveal helpers locate the exact tab for heading or search query
  const tabsBlock = note.contentBlocks?.find((b): b is NeuralTabsBlock => b.type === 'neuralTabs');
  assert.ok(tabsBlock);
  assert.equal(findTabIdForHeading(tabsBlock.items, 'complexity-notes-2'), 'opt-tab');
  assert.deepEqual(findTabMatchForQuery(note, 'earlyTerminationToken'), { tabId: 'opt-tab' });
  assert.deepEqual(findTabMatchForQuery(note, 'Complexity Notes'), {
    tabId: 'basic-tab',
    headingId: 'complexity-notes',
  });
});

test('8. Supabase persistence, Copy-on-Write, cross-device reload, and stale reconciliation', async () => {
  const builtins = createBuiltinNotesFixture();
  const mockSupabase = createMockSupabaseClient(builtins);
  const builtinRepo = new BuiltinNoteRepository(builtins);
  const userId = '11111111-2222-3333-4444-555555555555';

  const device1Repo = new SupabasePersonalNoteRepository({
    client: mockSupabase,
    userId,
    canonicalRepo: builtinRepo,
  });

  // 1. Create custom note with NeuralTabs
  const created = await device1Repo.createNote({
    title: 'Cross Device Tabs',
    category: 'dsa',
    description: 'Sync check.',
    content: BUBBLE_SORT_TABS_MD,
  });
  assert.ok(created.contentBlocks?.some((b) => b.type === 'neuralTabs'));

  // 2. Copy-on-Write on built-in Sorting Algorithms note
  const sortingId = builtins[0].id;
  const overridden = await device1Repo.updateNote(sortingId, {
    content: BUBBLE_SORT_TABS_MD,
  });
  assert.equal(overridden.id, sortingId);
  assert.equal(overridden.meta.source, 'user');
  assert.ok(overridden.contentBlocks?.some((b) => b.type === 'neuralTabs'));

  // Pristine builtin untouched
  const pristine = await builtinRepo.getNoteById(sortingId);
  assert.equal(pristine?.contentBlocks?.some((b) => b.type === 'neuralTabs'), false);

  // 3. Cross-device reload on a fresh repository instance
  const device2Repo = new SupabasePersonalNoteRepository({
    client: mockSupabase,
    userId,
    canonicalRepo: builtinRepo,
  });
  const device2Note = await device2Repo.getNoteById(created.id);
  assert.ok(device2Note);
  const tabsOnDevice2 = device2Note.contentBlocks?.find(
    (b): b is NeuralTabsBlock => b.type === 'neuralTabs'
  );
  assert.ok(tabsOnDevice2);
  assert.equal(tabsOnDevice2.items.length, 2);
  assert.equal(tabsOnDevice2.items[0].label, 'Basic Approach');
  assert.equal(tabsOnDevice2.items[1].label, 'Optimized Approach');

  // 4. Stale content_blocks reconciliation (simulating interrupted save where raw_markdown updated first)
  const tables = mockSupabase._getTables();
  const userRow = tables.user_notes.find((r) => r.id === created.id)!;
  userRow.raw_markdown = formatNeuralTabsMarkdown([
    { id: 'tab-a', label: 'Recovered Tab A', rawBody: 'Fresh markdown A' },
    { id: 'tab-b', label: 'Recovered Tab B', rawBody: 'Fresh markdown B' },
  ]);
  // Leave userRow.content_blocks stale intentionally
  device2Repo.invalidateCache();
  const reconciled = await device2Repo.getNoteById(created.id);
  const reconciledTabs = reconciled?.contentBlocks?.find(
    (b): b is NeuralTabsBlock => b.type === 'neuralTabs'
  );
  assert.ok(reconciledTabs);
  assert.deepEqual(
    reconciledTabs.items.map((it) => ({ id: it.id, label: it.label })),
    [
      { id: 'tab-a', label: 'Recovered Tab A' },
      { id: 'tab-b', label: 'Recovered Tab B' },
    ]
  );

  // 5. Verify plainText and codeExamples work cleanly with NeuralTabs
  assert.ok(toPlainText(BUBBLE_SORT_TABS_MD).includes('Optimized Approach'));
  assert.equal(countCodeExamples(BUBBLE_SORT_TABS_MD), 2);
  assert.equal(extractTargetNoteIdsFromNote(reconciled!).length, 0);
});
