import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Setup isolated mock window & localStorage before importing services
const storage = new Map<string, string>();
const mockLocalStorage = {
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
};

(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
  matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { localStorage: unknown }).localStorage = mockLocalStorage;

import {
  applyTopicCompletionUpdate,
  applyTopicNoteLinkUpdate,
  calculateRoadmapStats,
  calculateSectionStats,
  filterRoadmapSections,
  formatRoadmapSectionNumber,
  getNextRoadmapTopic,
  insertSectionAtIndex,
  insertSectionsAtAnchor,
  insertTopicAtIndex,
  insertTopicsAtAnchor,
  isValidRoadmapSections,
  mergeConcurrentRoadmapEdits,
  mergeConcurrentRoadmapEditsDetailed,
  mergeRoadmapSections,
  moveTopicBetweenSections,
  parseRoadmapMarkdown,
  reconcileMarkdownEditsWithExisting,
  reorderSectionsById,
  reorderTopicInSectionById,
  serializeRoadmapToMarkdown,
  stripSectionNumberPrefix,
} from '../src/lib/roadmap.ts';
import {
  canRedoRoadmap,
  canUndoRoadmap,
  createRoadmapHistory,
  pushRoadmapHistory,
  redoRoadmapHistory,
  undoRoadmapHistory,
} from '../src/lib/roadmapHistory.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import {
  clearPendingRoadmapOps,
  fetchCategoryRoadmap,
  getPendingRoadmapOps,
  linkRoadmapTopicNote,
  retryPendingRoadmapOperations,
  saveCategoryRoadmap,
  toggleRoadmapTopicCompletion,
} from '../src/lib/supabase/roadmapService.ts';
import { setActiveSyncSession } from '../src/lib/supabase/personalDataService.ts';
import { getReadingProgress } from '../src/lib/readingProgress.ts';
import type { CategoryRoadmap, RoadmapSection } from '../src/types/roadmap.ts';

// ============================================================================
// MOCK SUPABASE CLIENT WITH ATOMIC RPCs & CONCURRENCY SIMULATION
// ============================================================================

interface MockRoadmapRow {
  id: string;
  user_id: string;
  category_id: string;
  sections: RoadmapSection[];
  version: number;
  created_at: string;
  updated_at: string;
}

function createMockRoadmapSupabase(initialRows: MockRoadmapRow[] = []) {
  const rows: MockRoadmapRow[] = structuredClone(initialRows);
  let authenticatedUserId = 'user-owner-1';
  let forceNextError: { message: string; code?: string } | null = null;
  let forceNextLinkError: { message: string; code?: string } | null = null;

  const client: any = {
    from: (table: string) => {
      assert.equal(table, 'user_category_roadmaps');
      let filtered = [...rows];
      const builder: any = {
        select: () => builder,
        eq: (col: string, val: string) => {
          filtered = filtered.filter((r) => (r as unknown as Record<string, unknown>)[col] === val);
          return builder;
        },
        maybeSingle: async () => {
          if (forceNextError) {
            const err = forceNextError;
            forceNextError = null;
            return { data: null, error: err };
          }
          // Enforce RLS simulation: only return rows belonging to authenticatedUserId
          const visible = filtered.filter((r) => r.user_id === authenticatedUserId);
          return { data: visible[0] ? structuredClone(visible[0]) : null, error: null };
        },
      };
      return builder;
    },
    rpc: async (fn: string, args: Record<string, any>) => {
      if (forceNextError) {
        const err = forceNextError;
        forceNextError = null;
        return { data: null, error: err };
      }

      if (fn === 'save_category_roadmap') {
        const categoryId = String(args.p_category_id || '').trim();
        const sections = structuredClone(args.p_sections || []);
        const expectedVersion = args.p_expected_version ?? null;
        const idx = rows.findIndex(
          (r) => r.user_id === authenticatedUserId && r.category_id === categoryId
        );

        if (idx === -1) {
          if (expectedVersion !== null && expectedVersion > 0) {
            return {
              data: null,
              error: { code: 'P0002', message: 'Concurrency conflict: Roadmap removed.' },
            };
          }
          const now = new Date().toISOString();
          const created: MockRoadmapRow = {
            id: `rm-${rows.length + 1}`,
            user_id: authenticatedUserId,
            category_id: categoryId,
            sections,
            version: 1,
            created_at: now,
            updated_at: now,
          };
          rows.push(created);
          return { data: structuredClone(created), error: null };
        }

        const existing = rows[idx];
        if (expectedVersion !== null && existing.version !== expectedVersion) {
          return {
            data: null,
            error: {
              code: 'P0002',
              message: `Concurrency conflict: Roadmap version has changed (current: ${existing.version}, expected: ${expectedVersion}).`,
            },
          };
        }

        const updated: MockRoadmapRow = {
          ...existing,
          sections,
          version: existing.version + 1,
          updated_at: new Date().toISOString(),
        };
        rows[idx] = updated;
        return { data: structuredClone(updated), error: null };
      }

      if (fn === 'toggle_roadmap_topic_completion') {
        const categoryId = String(args.p_category_id || '').trim();
        const topicId = String(args.p_topic_id || '').trim();
        const completed = Boolean(args.p_completed);
        const completedAt = args.p_completed_at || new Date().toISOString();

        const idx = rows.findIndex(
          (r) => r.user_id === authenticatedUserId && r.category_id === categoryId
        );
        if (idx === -1) {
          return { data: null, error: { code: 'P0002', message: 'Roadmap not found' } };
        }

        const existing = rows[idx];
        let found = false;
        const nextSections = existing.sections.map((sec) => ({
          ...sec,
          topics: sec.topics.map((t) => {
            if (t.id !== topicId) return t;
            found = true;
            const copy = { ...t, completed };
            if (completed) copy.completedAt = completedAt;
            else delete copy.completedAt;
            return copy;
          }),
        }));

        if (!found) {
          return { data: null, error: { code: 'P0002', message: 'Topic not found' } };
        }

        const updated: MockRoadmapRow = {
          ...existing,
          sections: nextSections,
          version: existing.version + 1,
          updated_at: new Date().toISOString(),
        };
        rows[idx] = updated;
        return { data: structuredClone(updated), error: null };
      }

      if (fn === 'link_roadmap_topic_note') {
        if (forceNextLinkError) {
          const err = forceNextLinkError;
          forceNextLinkError = null;
          return { data: null, error: err };
        }
        const categoryId = String(args.p_category_id || '').trim();
        const topicId = String(args.p_topic_id || '').trim();
        const noteId = args.p_note_id ? String(args.p_note_id).trim() : null;

        const idx = rows.findIndex(
          (r) => r.user_id === authenticatedUserId && r.category_id === categoryId
        );
        if (idx === -1) {
          return { data: null, error: { code: 'P0002', message: 'Roadmap not found' } };
        }

        const existing = rows[idx];
        let found = false;
        const nextSections = existing.sections.map((sec) => ({
          ...sec,
          topics: sec.topics.map((t) => {
            if (t.id !== topicId) return t;
            found = true;
            const copy = { ...t };
            if (noteId) copy.noteId = noteId;
            else delete copy.noteId;
            return copy;
          }),
        }));
        if (!found) {
          return { data: null, error: { code: 'P0002', message: 'Topic not found' } };
        }
        const updated: MockRoadmapRow = {
          ...existing,
          sections: nextSections,
          version: existing.version + 1,
          updated_at: new Date().toISOString(),
        };
        rows[idx] = updated;
        return { data: structuredClone(updated), error: null };
      }

      throw new Error(`Unknown RPC: ${fn}`);
    },
    _setUser: (uid: string) => {
      authenticatedUserId = uid;
    },
    _failNext: (message: string, code?: string) => {
      forceNextError = { message, code };
    },
    _failNextLink: (message: string, code?: string) => {
      forceNextLinkError = { message, code };
    },
    _getRows: () => rows,
  };

  return client;
}

// ============================================================================
// 1. MARKDOWN PARSING, UNICODE, DUPLICATE DETECTION & SERIALIZATION
// ============================================================================

test('parseRoadmapMarkdown parses ChatGPT roadmap with numbered headings, [x]/[X]/[ ], Unicode, and CRLF', () => {
  const sample = [
    '```markdown',
    '## 1. Sorting',
    '',
    '- [x] Bubble Sort',
    '- [X] Selection Sort',
    '- [ ] Insertion Sort',
    '',
    '## 2. Arrays & Hashing',
    '- [ ] Kadane’s Algorithm',
    '- [ ] Boyer–Moore Majority Vote',
    '- [ ] 2-SAT & Bitmasking (O(N log N))',
    '```',
  ].join('\r\n');

  const res = parseRoadmapMarkdown(sample, { nowIso: '2026-12-04T12:00:00.000Z' });
  assert.equal(res.isValid, true);
  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
  assert.equal(res.stats.sectionCount, 2);
  assert.equal(res.stats.topicCount, 6);
  assert.equal(res.stats.completedCount, 2);
  assert.equal(res.stats.remainingCount, 4);

  assert.equal(res.sections[0].title, 'Sorting');
  assert.equal(res.sections[1].title, 'Arrays & Hashing');
  assert.equal(res.sections[0].topics[0].completed, true);
  assert.equal(res.sections[0].topics[0].completedAt, '2026-12-04T12:00:00.000Z');
  assert.equal(res.sections[0].topics[1].completed, true);
  assert.equal(res.sections[0].topics[2].completed, false);
  assert.equal(res.sections[0].topics[2].completedAt, undefined);
  assert.equal(res.sections[1].topics[0].title, 'Kadane’s Algorithm');
  assert.equal(res.sections[1].topics[1].title, 'Boyer–Moore Majority Vote');
  assert.equal(res.sections[1].topics[2].title, '2-SAT & Bitmasking (O(N log N))');
  assert.equal(isValidRoadmapSections(res.sections), true);
});

test('stripSectionNumberPrefix avoids duplicate numbering while preserving titles starting with numbers', () => {
  assert.equal(stripSectionNumberPrefix('1. Sorting'), 'Sorting');
  assert.equal(stripSectionNumberPrefix('02. Searching and Selection'), 'Searching and Selection');
  assert.equal(stripSectionNumberPrefix('3) Graphs'), 'Graphs');
  assert.equal(stripSectionNumberPrefix('Section 4: Dynamic Programming'), 'Dynamic Programming');
  assert.equal(stripSectionNumberPrefix('2-SAT Algorithms'), '2-SAT Algorithms');
  assert.equal(stripSectionNumberPrefix('2026 Learning Goals'), '2026 Learning Goals');
});

test('parseRoadmapMarkdown detects same-section duplicates without merging same names across different sections', () => {
  const md = `
## 1. Arrays
- [ ] Prefix Sum
- [ ] prefix   sum
- [ ] Sliding Window

## 2. Trees
- [ ] Prefix Sum
- [ ] Tree DP
`;
  const res = parseRoadmapMarkdown(md);
  assert.equal(res.isValid, true);
  assert.equal(res.sections[0].topics.length, 2);
  assert.equal(res.sections[1].topics.length, 2);
  assert.equal(res.sections[1].topics[0].title, 'Prefix Sum');
  assert.ok(
    res.warnings.some((w) => w.message.includes('Duplicate topic')),
    'Should warn about duplicate within the same section'
  );
});

test('parseRoadmapMarkdown validates malformed checkboxes, plain bullets, and empty input with feedback', () => {
  const emptyRes = parseRoadmapMarkdown('   \n  ');
  assert.equal(emptyRes.isValid, false);
  assert.ok(emptyRes.errors.length > 0);

  const invalidRes = parseRoadmapMarkdown(`
## 1. Sorting
- Bubble Sort
- [?] Merge Sort
Random prose line
- [ ] Quick Sort
`);
  assert.equal(invalidRes.isValid, true);
  assert.equal(invalidRes.sections[0].topics.length, 1);
  assert.equal(invalidRes.sections[0].topics[0].title, 'Quick Sort');
  assert.equal(invalidRes.warnings.length, 3);
  assert.ok(invalidRes.warnings[0].message.includes('missing a checklist marker'));
  assert.ok(invalidRes.warnings[1].message.includes('Unsupported checkbox syntax'));
  assert.ok(invalidRes.warnings[2].message.includes('Unrecognized Markdown line'));
});

test('serializeRoadmapToMarkdown round-trips cleanly and re-import preserves IDs, links, and timestamps', () => {
  const existing: RoadmapSection[] = [
    {
      id: 'sec-1',
      title: 'Sorting',
      topics: [
        {
          id: 'top-1',
          title: 'Bubble Sort',
          completed: true,
          noteId: 'note-uuid-1',
          completedAt: '2026-12-01T10:00:00.000Z',
        },
        {
          id: 'top-2',
          title: 'Merge Sort',
          completed: false,
          noteId: 'note-uuid-2',
        },
      ],
    },
  ];

  const md = serializeRoadmapToMarkdown(existing);
  assert.equal(
    md,
    '## 1. Sorting\n\n- [x] Bubble Sort\n- [ ] Merge Sort\n'
  );

  const reParsed = parseRoadmapMarkdown(md);
  const merged = mergeRoadmapSections(existing, reParsed.sections, 'merge');
  assert.equal(merged.addedSections, 0);
  assert.equal(merged.addedTopics, 0);
  assert.equal(merged.sections[0].id, 'sec-1');
  assert.equal(merged.sections[0].topics[0].id, 'top-1');
  assert.equal(merged.sections[0].topics[0].noteId, 'note-uuid-1');
  assert.equal(merged.sections[0].topics[0].completedAt, '2026-12-01T10:00:00.000Z');
  assert.equal(merged.sections[0].topics[1].id, 'top-2');
  assert.equal(merged.sections[0].topics[1].noteId, 'note-uuid-2');
  assert.equal(merged.sections[0].topics[1].completed, false);
});

// ============================================================================
// 2. MERGE, APPEND, REPLACE & BULK RECONCILIATION
// ============================================================================

test('mergeRoadmapSections handles merge, append, and replace strategies safely', () => {
  const existing: RoadmapSection[] = [
    {
      id: 'sec-sort',
      title: 'Sorting',
      topics: [
        {
          id: 't-bubble',
          title: 'Bubble Sort',
          completed: true,
          noteId: 'note-1',
          completedAt: '2026-12-01T00:00:00.000Z',
        },
        { id: 't-merge', title: 'Merge Sort', completed: false },
      ],
    },
  ];

  const imported = parseRoadmapMarkdown(`
## 1. Sorting
- [ ] Bubble Sort
- [x] Merge Sort
- [ ] Quick Sort

## 2. Graphs
- [ ] BFS
`).sections;

  // Append keeps existing untouched, adds Quick Sort + Graphs
  const appended = mergeRoadmapSections(existing, imported, 'append');
  assert.equal(appended.sections.length, 2);
  assert.equal(appended.sections[0].topics.length, 3);
  assert.equal(appended.sections[0].topics[0].completed, true);
  assert.equal(appended.sections[0].topics[1].completed, false);
  assert.equal(appended.sections[0].topics[2].title, 'Quick Sort');

  // Merge preserves Bubble Sort's completed/noteId/timestamp, marks Merge Sort completed, adds Quick Sort + Graphs
  const merged = mergeRoadmapSections(existing, imported, 'merge');
  assert.equal(merged.sections[0].topics[0].id, 't-bubble');
  assert.equal(merged.sections[0].topics[0].completed, true);
  assert.equal(merged.sections[0].topics[0].noteId, 'note-1');
  assert.equal(merged.sections[0].topics[1].id, 't-merge');
  assert.equal(merged.sections[0].topics[1].completed, true);
  assert.ok(merged.sections[0].topics[1].completedAt);

  // Replace swaps roadmap completely
  const replaced = mergeRoadmapSections(existing, imported, 'replace');
  assert.equal(replaced.sections.length, 2);
  assert.notEqual(replaced.sections[0].id, 'sec-sort');
  assert.equal(replaced.sections[0].topics[0].completed, false);
});

test('reconcileMarkdownEditsWithExisting preserves IDs and links during bulk Markdown editing', () => {
  const existing: RoadmapSection[] = [
    {
      id: 'sec-1',
      title: 'Sorting',
      topics: [
        { id: 'top-1', title: 'Bubble Sort', completed: false, noteId: 'note-bubble' },
        { id: 'top-2', title: 'Quick Sort', completed: true, completedAt: '2026-12-02T00:00:00.000Z' },
      ],
    },
  ];

  const edited = parseRoadmapMarkdown(`
## 1. Sorting
- [ ] Quick Sort
- [x] Bubble Sort
- [ ] Heap Sort
`).sections;

  const reconciled = reconcileMarkdownEditsWithExisting(existing, edited);
  assert.equal(reconciled[0].id, 'sec-1');
  assert.equal(reconciled[0].topics[0].id, 'top-2');
  assert.equal(reconciled[0].topics[0].completed, false);
  assert.equal(reconciled[0].topics[0].completedAt, undefined);
  assert.equal(reconciled[0].topics[1].id, 'top-1');
  assert.equal(reconciled[0].topics[1].noteId, 'note-bubble');
  assert.equal(reconciled[0].topics[1].completed, true);
  assert.ok(reconciled[0].topics[1].completedAt);
  assert.equal(reconciled[0].topics[2].title, 'Heap Sort');
});

// ============================================================================
// 3. PROGRESS, NEXT TOPIC, FILTERS & INDEPENDENT COMPLETION
// ============================================================================

test('calculateRoadmapStats, calculateSectionStats, getNextRoadmapTopic, and empty safety', () => {
  // Empty roadmap: zero division safety
  const emptyStats = calculateRoadmapStats([]);
  assert.equal(emptyStats.totalTopics, 0);
  assert.equal(emptyStats.completedTopics, 0);
  assert.equal(emptyStats.remainingTopics, 0);
  assert.equal(emptyStats.percent, 0);
  assert.equal(Number.isNaN(emptyStats.percent), false);
  assert.equal(getNextRoadmapTopic([]), null);

  const sections: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't1', title: 'Bubble Sort', completed: true, completedAt: '2026-12-01T00:00:00Z' },
        { id: 't2', title: 'Merge Sort', completed: false, noteId: 'note-merge' },
      ],
    },
    {
      id: 's2',
      title: 'Searching',
      topics: [{ id: 't3', title: 'Binary Search', completed: false }],
    },
  ];

  const stats = calculateRoadmapStats(sections);
  assert.equal(stats.totalTopics, 3);
  assert.equal(stats.completedTopics, 1);
  assert.equal(stats.remainingTopics, 2);
  assert.equal(stats.percent, 33);
  assert.equal(stats.completedSections, 0);

  const s1Stats = calculateSectionStats(sections[0]);
  assert.equal(s1Stats.completedTopics, 1);
  assert.equal(s1Stats.totalTopics, 2);
  assert.equal(s1Stats.percent, 50);

  const next = getNextRoadmapTopic(sections);
  assert.ok(next);
  assert.equal(next.topic.id, 't2');
  assert.equal(next.section.id, 's1');

  // Complete all -> next is null
  const allDone = sections.map((s) => ({
    ...s,
    topics: s.topics.map((t) => ({ ...t, completed: true })),
  }));
  assert.equal(getNextRoadmapTopic(allDone), null);
  assert.equal(calculateRoadmapStats(allDone).percent, 100);
});

test('filterRoadmapSections matches topic & section titles, preserves order and full section stats', () => {
  const sections: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't1', title: 'Bubble Sort', completed: true },
        { id: 't2', title: 'Quick Sort', completed: false },
      ],
    },
    {
      id: 's2',
      title: 'Graphs',
      topics: [
        { id: 't3', title: 'BFS', completed: false },
        { id: 't4', title: 'DFS', completed: true },
      ],
    },
  ];

  const pendingOnly = filterRoadmapSections(sections, '', 'pending');
  assert.equal(pendingOnly.length, 2);
  assert.equal(pendingOnly[0].visibleTopics.map((t) => t.id).join(','), 't2');
  // Full stats remain unaffected by active filter
  assert.equal(pendingOnly[0].fullStats.completedTopics, 1);
  assert.equal(pendingOnly[0].fullStats.totalTopics, 2);

  // Matching section title reveals all matching topics inside that section
  const graphSearch = filterRoadmapSections(sections, 'graphs', 'all');
  assert.equal(graphSearch.length, 1);
  assert.equal(graphSearch[0].originalSectionNumber, 2);
  assert.equal(graphSearch[0].visibleTopics.length, 2);
  assert.equal(graphSearch[0].sectionTitleMatched, true);
});

test('completion toggle updates single topic independently and clears timestamp on uncheck without affecting reading progress', () => {
  const roadmap: CategoryRoadmap = {
    id: 'rm-1',
    userId: 'user-1',
    categoryId: 'dsa',
    version: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    sections: [
      {
        id: 's1',
        title: 'Sorting',
        topics: [
          { id: 't1', title: 'Bubble Sort', completed: false, noteId: 'note-1' },
          { id: 't2', title: 'Quick Sort', completed: false },
        ],
      },
    ],
  };

  const checked = applyTopicCompletionUpdate(roadmap, 't1', true, '2026-12-04T10:00:00.000Z');
  assert.equal(checked.sections[0].topics[0].completed, true);
  assert.equal(checked.sections[0].topics[0].completedAt, '2026-12-04T10:00:00.000Z');
  assert.equal(checked.sections[0].topics[1].completed, false);
  // Note link preserved and reading progress untouched
  assert.equal(checked.sections[0].topics[0].noteId, 'note-1');
  assert.deepEqual(getReadingProgress('user-1'), {});

  // Linking a note does NOT automatically mark topic as completed
  const linked = applyTopicNoteLinkUpdate(roadmap, 't2', 'note-2');
  assert.equal(linked.sections[0].topics[1].noteId, 'note-2');
  assert.equal(linked.sections[0].topics[1].completed, false);

  // Unchecking clears completedAt
  const unchecked = applyTopicCompletionUpdate(checked, 't1', false);
  assert.equal(unchecked.sections[0].topics[0].completed, false);
  assert.equal(unchecked.sections[0].topics[0].completedAt, undefined);
});

// ============================================================================
// 4. SUPABASE REPOSITORY, CONCURRENT UPDATES, RETRIES & ISOLATION
// ============================================================================

test('empty category visit returns null without creating a DB row; saving creates row', async () => {
  mockLocalStorage.clear();
  clearPendingRoadmapOps();
  setActiveSyncSession('user-owner-1');

  const db = createMemoryNotesDb();
  const client = createMockRoadmapSupabase();

  const initial = await fetchCategoryRoadmap('user-owner-1', 'dsa', client, db);
  assert.equal(initial.roadmap, null);
  assert.equal(initial.failed, false);
  assert.equal(client._getRows().length, 0);

  const saved = await saveCategoryRoadmap(
    'user-owner-1',
    'dsa',
    [{ id: 's1', title: 'Sorting', topics: [{ id: 't1', title: 'Bubble Sort', completed: false }] }],
    { client, db }
  );
  assert.equal(saved.failed, false);
  assert.equal(saved.roadmap?.version, 1);
  assert.equal(client._getRows().length, 1);
});

test('concurrent cross-device topic completion updates do not overwrite each other', async () => {
  mockLocalStorage.clear();
  clearPendingRoadmapOps();
  setActiveSyncSession('user-owner-1');

  const baseSections: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't-bubble', title: 'Bubble Sort', completed: false },
        { id: 't-quick', title: 'Quick Sort', completed: false },
      ],
    },
  ];

  const client = createMockRoadmapSupabase([
    {
      id: 'rm-dsa',
      user_id: 'user-owner-1',
      category_id: 'dsa',
      sections: baseSections,
      version: 1,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    },
  ]);

  const dbDeviceA = createMemoryNotesDb();
  const dbDeviceB = createMemoryNotesDb();

  // Both devices hydrate version 1
  const devAInitial = await fetchCategoryRoadmap('user-owner-1', 'dsa', client, dbDeviceA);
  const devBInitial = await fetchCategoryRoadmap('user-owner-1', 'dsa', client, dbDeviceB);

  // Device A checks Bubble Sort, Device B concurrently checks Quick Sort
  const resA = await toggleRoadmapTopicCompletion('user-owner-1', 'dsa', 't-bubble', true, {
    currentRoadmap: devAInitial.roadmap,
    client,
    db: dbDeviceA,
  });
  const resB = await toggleRoadmapTopicCompletion('user-owner-1', 'dsa', 't-quick', true, {
    currentRoadmap: devBInitial.roadmap,
    client,
    db: dbDeviceB,
  });

  assert.equal(resA.failed, false);
  assert.equal(resB.failed, false);
  assert.equal(resB.roadmap?.version, 3);
  assert.equal(resB.roadmap?.sections[0].topics[0].completed, true);
  assert.equal(resB.roadmap?.sections[0].topics[1].completed, true);
});

test('structural save conflict triggers 3-way merge preserving remote concurrent topic completion', async () => {
  mockLocalStorage.clear();
  clearPendingRoadmapOps();
  setActiveSyncSession('user-owner-1');

  const v1Sections: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't1', title: 'Bubble Sort', completed: false },
        { id: 't2', title: 'Quick Sort', completed: false },
      ],
    },
  ];

  const client = createMockRoadmapSupabase([
    {
      id: 'rm-dsa',
      user_id: 'user-owner-1',
      category_id: 'dsa',
      sections: v1Sections,
      version: 1,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    },
  ]);

  const db = createMemoryNotesDb();

  // Another device checks Bubble Sort first (server advances to version 2)
  await toggleRoadmapTopicCompletion('user-owner-1', 'dsa', 't1', true, { client, db });

  // Current device had stale expectedVersion: 1 and renames Quick Sort + adds Merge Sort
  const localEdited: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't1', title: 'Bubble Sort', completed: false },
        { id: 't2', title: 'Quick Sort (In-Place)', completed: false },
        { id: 't3', title: 'Merge Sort', completed: false },
      ],
    },
  ];

  const saveRes = await saveCategoryRoadmap('user-owner-1', 'dsa', localEdited, {
    expectedVersion: 1,
    baseSections: v1Sections,
    client,
    db,
  });

  assert.equal(saveRes.failed, false);
  assert.equal(saveRes.conflictResolved, true);
  assert.equal(saveRes.roadmap?.version, 3);
  // Preserved Bubble Sort completion from remote AND kept local rename + new topic
  assert.equal(saveRes.roadmap?.sections[0].topics[0].completed, true);
  assert.equal(saveRes.roadmap?.sections[0].topics[1].title, 'Quick Sort (In-Place)');
  assert.equal(saveRes.roadmap?.sections[0].topics[2].title, 'Merge Sort');

  // Verify mergeConcurrentRoadmapEdits handles concurrent remote topic additions
  const mergedDirect = mergeConcurrentRoadmapEdits(v1Sections, localEdited, [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't1', title: 'Bubble Sort', completed: true, completedAt: '2026-12-04T01:00:00Z' },
        { id: 't2', title: 'Quick Sort', completed: false },
        { id: 't-remote', title: 'Heap Sort', completed: false },
      ],
    },
  ]);
  assert.ok(mergedDirect[0].topics.some((t) => t.id === 't-remote'));
});

test('failed sync queues optimistic updates and recovers on retry; failed note link preserves state and retries safely', async () => {
  mockLocalStorage.clear();
  clearPendingRoadmapOps();
  setActiveSyncSession('user-owner-1');

  const db = createMemoryNotesDb();
  const client = createMockRoadmapSupabase([
    {
      id: 'rm-js',
      user_id: 'user-owner-1',
      category_id: 'javascript',
      sections: [
        {
          id: 's1',
          title: 'Async',
          topics: [{ id: 't1', title: 'Event Loop', completed: false }],
        },
      ],
      version: 1,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    },
  ]);

  const initial = await fetchCategoryRoadmap('user-owner-1', 'javascript', client, db);

  // Simulate network failure on checkbox toggle
  client._failNext('Network unavailable');
  const failedToggle = await toggleRoadmapTopicCompletion('user-owner-1', 'javascript', 't1', true, {
    currentRoadmap: initial.roadmap,
    client,
    db,
  });

  assert.equal(failedToggle.failed, true);
  assert.equal(failedToggle.queued, true);
  assert.equal(failedToggle.roadmap?.sections[0].topics[0].completed, true);
  assert.equal(getPendingRoadmapOps('user-owner-1', 'javascript').length, 1);

  // Retry succeeds
  const retryResult = await retryPendingRoadmapOperations('user-owner-1', 'javascript', client, db);
  assert.equal(retryResult.succeeded, 1);
  assert.equal(retryResult.failed, 0);
  assert.equal(getPendingRoadmapOps('user-owner-1', 'javascript').length, 0);

  // Simulate link failure after note creation, then retry
  client._failNextLink('Temporary RPC timeout');
  const failedLink = await linkRoadmapTopicNote('user-owner-1', 'javascript', 't1', 'created-note-id', {
    client,
    db,
  });
  assert.equal(failedLink.failed, true);
  assert.equal(getPendingRoadmapOps('user-owner-1', 'javascript').length, 1);

  const linkRetry = await retryPendingRoadmapOperations('user-owner-1', 'javascript', client, db);
  assert.equal(linkRetry.succeeded, 1);
  const refreshed = await fetchCategoryRoadmap('user-owner-1', 'javascript', client, db);
  assert.equal(refreshed.roadmap?.sections[0].topics[0].noteId, 'created-note-id');
});

test('category isolation and user data isolation prevent cross-category and cross-user leaks', async () => {
  mockLocalStorage.clear();
  clearPendingRoadmapOps();
  setActiveSyncSession('user-owner-1');

  const db = createMemoryNotesDb();
  const client = createMockRoadmapSupabase([
    {
      id: 'rm-dsa',
      user_id: 'user-owner-1',
      category_id: 'dsa',
      sections: [
        { id: 's1', title: 'Sorting', topics: [{ id: 't1', title: 'Quick Sort', completed: true }] },
      ],
      version: 1,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    },
    {
      id: 'rm-other-user',
      user_id: 'user-other-2',
      category_id: 'dsa',
      sections: [
        { id: 's2', title: 'Secret', topics: [{ id: 't2', title: 'Private Topic', completed: false }] },
      ],
      version: 1,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    },
  ]);

  const dsa = await fetchCategoryRoadmap('user-owner-1', 'dsa', client, db);
  const react = await fetchCategoryRoadmap('user-owner-1', 'react', client, db);
  assert.equal(dsa.roadmap?.categoryId, 'dsa');
  assert.equal(react.roadmap, null);

  // User 1 cannot access User 2's roadmap
  setActiveSyncSession('user-owner-1');
  const forbidden = await fetchCategoryRoadmap('user-other-2', 'dsa', client, db);
  assert.equal(forbidden.roadmap, null);
});

test('large roadmap with 150+ topics parses, filters, and computes stats quickly', () => {
  const lines: string[] = [];
  for (let s = 1; s <= 15; s++) {
    lines.push(`## ${s}. Module ${s}`);
    for (let t = 1; t <= 12; t++) {
      const checked = (s + t) % 3 === 0 ? 'x' : ' ';
      lines.push(`- [${checked}] Topic ${s}.${t}`);
    }
    lines.push('');
  }

  const start = performance.now();
  const parsed = parseRoadmapMarkdown(lines.join('\n'));
  const stats = calculateRoadmapStats(parsed.sections);
  const filtered = filterRoadmapSections(parsed.sections, '10.5', 'all');
  const elapsedMs = performance.now() - start;

  assert.equal(parsed.isValid, true);
  assert.equal(stats.totalTopics, 180);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].visibleTopics.length, 1);
  assert.ok(elapsedMs < 250, `Expected 180-topic operations under 250ms, took ${elapsedMs}ms`);
});

// ============================================================================
// 5. SQL MIGRATION & ARCHITECTURE GUARDRAILS
// ============================================================================

test('Supabase migration 20261204000000_user_category_roadmaps.sql enforces schema, RLS, and atomic RPCs', () => {
  const migrationPath = path.join(
    process.cwd(),
    'supabase',
    'migrations',
    '20261204000000_user_category_roadmaps.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.user_category_roadmaps'));
  assert.ok(sql.includes('CONSTRAINT unique_user_category_roadmap UNIQUE (user_id, category_id)'));
  assert.ok(sql.includes('is_valid_roadmap_sections'));
  assert.ok(sql.includes('tr_user_category_roadmaps_updated_at'));
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('REVOKE ALL ON public.user_category_roadmaps FROM PUBLIC, anon'));
  assert.ok(sql.includes('auth.uid() = user_id AND public.is_owner()'));
  assert.ok(sql.includes('FOR SELECT'));
  assert.ok(sql.includes('FOR INSERT'));
  assert.ok(sql.includes('FOR UPDATE'));
  assert.ok(sql.includes('FOR DELETE'));
  assert.ok(sql.includes('save_category_roadmap'));
  assert.ok(sql.includes('toggle_roadmap_topic_completion'));
  assert.ok(sql.includes('link_roadmap_topic_note'));
});

test('CategoryHero remains preserved and CategoryDetailPage renders CategoryPageTabs below CategoryHero', () => {
  const categoryPageSrc = fs.readFileSync(
    path.join(process.cwd(), 'src', 'pages', 'CategoryDetailPage.tsx'),
    'utf8'
  );
  const heroIndex = categoryPageSrc.indexOf('<CategoryHero');
  const tabsIndex = categoryPageSrc.indexOf('<CategoryPageTabs');
  const roadmapIndex = categoryPageSrc.indexOf('<NeuralRoadmapView');

  assert.ok(heroIndex > 0, 'CategoryHero must be rendered');
  assert.ok(tabsIndex > heroIndex, 'CategoryPageTabs must be placed below CategoryHero');
  assert.ok(roadmapIndex > tabsIndex, 'NeuralRoadmapView must be placed below CategoryPageTabs');
});

// ============================================================================
// 6. DYNAMIC ORDERING, INSERTION, MOVE, UNDO/REDO & INTELLIGENT IMPORT
// ============================================================================

test('dynamic section numbering formats 01..99 and 100+ and preserves meaningful numeric titles', () => {
  assert.equal(formatRoadmapSectionNumber(1), '01');
  assert.equal(formatRoadmapSectionNumber(9), '09');
  assert.equal(formatRoadmapSectionNumber(10), '10');
  assert.equal(formatRoadmapSectionNumber(99), '99');
  assert.equal(formatRoadmapSectionNumber(100), '100');
  assert.equal(formatRoadmapSectionNumber(125), '125');

  // Numbered and unnumbered headings normalize identically
  assert.equal(stripSectionNumberPrefix('3. Array Operations and Manipulation'), 'Array Operations and Manipulation');
  assert.equal(stripSectionNumberPrefix('15. Array Operations and Manipulation'), 'Array Operations and Manipulation');
  assert.equal(stripSectionNumberPrefix('Array Operations and Manipulation'), 'Array Operations and Manipulation');

  // Meaningful numeric titles preserved intact
  assert.equal(stripSectionNumberPrefix('2-SAT'), '2-SAT');
  assert.equal(stripSectionNumberPrefix('0–1 BFS'), '0–1 BFS');
  assert.equal(stripSectionNumberPrefix('2D Prefix Sum'), '2D Prefix Sum');
  assert.equal(stripSectionNumberPrefix('3D Geometry'), '3D Geometry');
  assert.equal(stripSectionNumberPrefix('0/1 Knapsack'), '0/1 Knapsack');
  assert.equal(stripSectionNumberPrefix('5. 0/1 Knapsack'), '0/1 Knapsack');
});

test('insertSectionAtIndex, insertTopicAtIndex, reorderSectionsById, and moveTopicBetweenSections preserve stable IDs and detect duplicates', () => {
  const initial: RoadmapSection[] = [
    {
      id: 'sec-1',
      title: 'Sorting',
      topics: [
        { id: 't-1', title: 'Bubble Sort', completed: true, noteId: 'n-1', completedAt: '2026-12-01T00:00:00Z' },
        { id: 't-2', title: 'Quick Sort', completed: false },
      ],
    },
    {
      id: 'sec-2',
      title: 'Empty Area',
      topics: [],
    },
  ];

  // Insert section at beginning, middle, and end
  const insStart = insertSectionAtIndex(initial, 0, 'Complexity');
  assert.equal(insStart.sections[0].title, 'Complexity');
  assert.equal(insStart.sections[1].id, 'sec-1');

  const insMid = insertSectionAtIndex(insStart.sections, 2, 'Searching');
  assert.equal(insMid.sections.map((s) => s.title).join(','), 'Complexity,Sorting,Searching,Empty Area');

  // Reorder sections preserves section & topic UUIDs
  const reordered = reorderSectionsById(insMid.sections, 'sec-2', 'sec-1');
  assert.equal(reordered[1].id, 'sec-2');
  assert.equal(reordered[2].id, 'sec-1');
  assert.equal(reordered[2].topics[0].id, 't-1');
  assert.equal(reordered[2].topics[0].noteId, 'n-1');

  // Insert topic at beginning, middle, end + duplicate check
  const topStart = insertTopicAtIndex(initial, 'sec-1', 0, 'Counting Sort');
  assert.equal(topStart.duplicateError, undefined);
  assert.equal(topStart.sections[0].topics[0].title, 'Counting Sort');
  assert.equal(topStart.sections[0].topics[0].completed, false);

  const dupTop = insertTopicAtIndex(topStart.sections, 'sec-1', 1, '  bubble   sort ');
  assert.ok(dupTop.duplicateError);
  assert.equal(dupTop.sections[0].topics.length, 3);

  // Reorder topics within section
  const topicReordered = reorderTopicInSectionById(
    topStart.sections,
    'sec-1',
    't-2',
    't-1'
  );
  assert.equal(topicReordered[0].topics.map((t) => t.id).slice(1).join(','), 't-2,t-1');

  // Move topic into empty section preserves ID, completion, timestamp, and noteId
  const movedIntoEmpty = moveTopicBetweenSections(
    topicReordered,
    'sec-1',
    't-1',
    'sec-2',
    0
  );
  assert.equal(movedIntoEmpty.conflictError, undefined);
  assert.equal(movedIntoEmpty.sections[1].topics.length, 1);
  assert.equal(movedIntoEmpty.sections[1].topics[0].id, 't-1');
  assert.equal(movedIntoEmpty.sections[1].topics[0].completed, true);
  assert.equal(movedIntoEmpty.sections[1].topics[0].noteId, 'n-1');
  assert.equal(movedIntoEmpty.sections[1].topics[0].completedAt, '2026-12-01T00:00:00Z');

  // Duplicate conflict when moving into section that already has same normalized title
  const withSameName = insertTopicAtIndex(movedIntoEmpty.sections, 'sec-1', 0, 'Bubble Sort').sections;
  const conflictMove = moveTopicBetweenSections(withSameName, 'sec-2', 't-1', 'sec-1');
  assert.ok(conflictMove.conflictError);
  assert.equal(conflictMove.sections[1].topics.length, 1);
});

test('Next Topic recalculates immediately when an incomplete topic is inserted before current Next Topic', () => {
  const sections: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't1', title: 'Bubble Sort', completed: true },
        { id: 't2', title: 'Merge Sort', completed: false },
      ],
    },
  ];
  assert.equal(getNextRoadmapTopic(sections)?.topic.id, 't2');

  const withInserted = insertTopicAtIndex(sections, 's1', 1, 'Insertion Sort').sections;
  assert.equal(getNextRoadmapTopic(withInserted)?.topic.title, 'Insertion Sort');
});

test('Undo and Redo history restores previous organizational states deterministically', () => {
  const s0: RoadmapSection[] = [
    { id: 's1', title: 'Sorting', topics: [{ id: 't1', title: 'Bubble Sort', completed: false }] },
    { id: 's2', title: 'Graphs', topics: [] },
  ];

  let hist = createRoadmapHistory(s0);
  assert.equal(canUndoRoadmap(hist), false);
  assert.equal(canRedoRoadmap(hist), false);

  const s1 = insertSectionAtIndex(hist.present, 1, 'Searching').sections;
  hist = pushRoadmapHistory(hist, s1);
  const s2 = reorderSectionsById(hist.present, 's2', 's1');
  hist = pushRoadmapHistory(hist, s2);

  assert.equal(hist.present.length, 3);
  assert.equal(hist.present[0].id, 's2');
  assert.equal(canUndoRoadmap(hist), true);

  hist = undoRoadmapHistory(hist);
  assert.equal(hist.present.map((s) => s.title).join(','), 'Sorting,Searching,Graphs');
  assert.equal(canRedoRoadmap(hist), true);

  hist = undoRoadmapHistory(hist);
  assert.equal(hist.present.length, 2);
  assert.equal(canUndoRoadmap(hist), false);

  hist = redoRoadmapHistory(hist);
  assert.equal(hist.present.map((s) => s.title).join(','), 'Sorting,Searching,Graphs');
});

test('topic-only Markdown import inserts into chosen section at start, after topic anchor, or end with duplicate feedback', () => {
  const parsed = parseRoadmapMarkdown(`
- [ ] Array Reversal
- [x] Left Rotation by K Elements
- [ ] Move Zeroes to End
`);
  assert.equal(parsed.isValid, true);
  assert.equal(parsed.isTopicOnly, true);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.topicOnlyItems.length, 3);
  assert.equal(parsed.topicOnlyItems[1].completed, true);

  const existing: RoadmapSection[] = [
    {
      id: 'sec-arr',
      title: 'Arrays',
      topics: [
        { id: 't-a', title: 'Prefix Sum', completed: true },
        { id: 't-b', title: 'Move Zeroes to End', completed: false },
        { id: 't-c', title: 'Kadane', completed: false },
      ],
    },
  ];

  const afterAnchor = insertTopicsAtAnchor(
    existing,
    'sec-arr',
    parsed.topicOnlyItems,
    { type: 'after', anchorId: 't-a' }
  );
  assert.equal(afterAnchor.missingAnchor, false);
  assert.deepEqual(afterAnchor.skippedDuplicates, ['Move Zeroes to End']);
  assert.deepEqual(
    afterAnchor.sections[0].topics.map((t) => t.title),
    ['Prefix Sum', 'Array Reversal', 'Left Rotation by K Elements', 'Move Zeroes to End', 'Kadane']
  );

  const missingAnchor = insertTopicsAtAnchor(
    existing,
    'sec-arr',
    parsed.topicOnlyItems,
    { type: 'after', anchorId: 'deleted-topic-id' }
  );
  assert.equal(missingAnchor.missingAnchor, true);
});

test('concurrent synchronization scenarios 1-5 preserve metadata, detect conflicting reorders, never resurrect deleted topics, and reject missing anchors', async () => {
  // Scenario 1 & 2: Reorder sections + cross-section move on A, concurrent completion + note link on B
  const base: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't-bubble', title: 'Bubble Sort', completed: false },
        { id: 't-move', title: 'Quickselect', completed: false },
      ],
    },
    {
      id: 's2',
      title: 'Searching',
      topics: [{ id: 't-bin', title: 'Binary Search', completed: false }],
    },
  ];

  // Device A reorders sections (s2 before s1) and moves Quickselect into s2
  const devA: RoadmapSection[] = [
    {
      id: 's2',
      title: 'Searching',
      topics: [
        { id: 't-bin', title: 'Binary Search', completed: false },
        { id: 't-move', title: 'Quickselect', completed: false },
      ],
    },
    {
      id: 's1',
      title: 'Sorting',
      topics: [{ id: 't-bubble', title: 'Bubble Sort', completed: false }],
    },
  ];

  // Device B completes Bubble Sort and links a note to Quickselect
  const devB: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't-bubble', title: 'Bubble Sort', completed: true, completedAt: '2026-12-04T09:00:00Z' },
        { id: 't-move', title: 'Quickselect', completed: false, noteId: 'note-qs-id' },
      ],
    },
    {
      id: 's2',
      title: 'Searching',
      topics: [{ id: 't-bin', title: 'Binary Search', completed: false }],
    },
  ];

  const merge12 = mergeConcurrentRoadmapEditsDetailed(base, devA, devB);
  assert.equal(merge12.hasConflict, false);
  assert.equal(merge12.sections[0].id, 's2');
  assert.equal(merge12.sections[0].topics[1].id, 't-move');
  assert.equal(merge12.sections[0].topics[1].noteId, 'note-qs-id');
  assert.equal(merge12.sections[1].topics[0].completed, true);

  // Scenario 3: Device A inserts new section, Device B adds topic to existing section
  const devAInsert: RoadmapSection[] = [
    ...base,
    { id: 's-new', title: 'Graphs', topics: [{ id: 't-bfs', title: 'BFS', completed: false }] },
  ];
  const devBTopic: RoadmapSection[] = [
    {
      ...base[0],
      topics: [...base[0].topics, { id: 't-heap', title: 'Heap Sort', completed: false }],
    },
    base[1],
  ];
  const merge3 = mergeConcurrentRoadmapEditsDetailed(base, devAInsert, devBTopic);
  assert.equal(merge3.sections.length, 3);
  assert.ok(merge3.sections[0].topics.some((t) => t.id === 't-heap'));
  assert.equal(merge3.sections[2].id, 's-new');

  // Scenario 4: Conflicting reorder of same section detected & deterministically resolved
  const devAReorder: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't-move', title: 'Quickselect', completed: false },
        { id: 't-bubble', title: 'Bubble Sort', completed: false },
      ],
    },
    base[1],
  ];
  const devBReorder: RoadmapSection[] = [
    {
      id: 's2',
      title: 'Searching',
      topics: [{ id: 't-bin', title: 'Binary Search', completed: false }],
    },
    base[0],
  ];
  // Both reorder top-level sections differently
  const devASecReorder = [base[1], base[0]];
  const devBSecReorder = [
    { id: 's-extra', title: 'Extra', topics: [] },
    base[0],
    base[1],
  ];
  const merge4a = mergeConcurrentRoadmapEditsDetailed(base, devASecReorder, devBSecReorder);
  // Only devA reordered shared [s1, s2] -> [s2, s1] while devB inserted s-extra -> no conflict!
  assert.equal(merge4a.hasConflict, false);

  const devBAlsoReordered = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't-bubble', title: 'Bubble Sort', completed: false },
        { id: 't-move', title: 'Quickselect', completed: false },
      ],
    },
    base[1],
  ];
  // Add a 3rd topic to test conflicting internal topic permutations
  const base3: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [
        { id: 't1', title: 'A', completed: false },
        { id: 't2', title: 'B', completed: false },
        { id: 't3', title: 'C', completed: false },
      ],
    },
  ];
  const local3: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [base3[0].topics[2], base3[0].topics[0], base3[0].topics[1]],
    },
  ];
  const remote3: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [base3[0].topics[1], base3[0].topics[2], base3[0].topics[0]],
    },
  ];
  const merge4Conflict = mergeConcurrentRoadmapEditsDetailed(base3, local3, remote3);
  assert.equal(merge4Conflict.hasConflict, true);
  assert.ok(merge4Conflict.conflicts[0].includes('Topic order'));
  void devAReorder;
  void devBReorder;
  void devBAlsoReordered;

  // Scenario 5: Device A deletes topic remotely; Device B moves/updates that deleted topic -> not resurrected
  const remoteDeleted: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [{ id: 't-bubble', title: 'Bubble Sort', completed: false }],
    },
    base[1],
  ];
  const localMovedDeleted: RoadmapSection[] = [
    {
      id: 's1',
      title: 'Sorting',
      topics: [{ id: 't-bubble', title: 'Bubble Sort', completed: false }],
    },
    {
      id: 's2',
      title: 'Searching',
      topics: [
        { id: 't-bin', title: 'Binary Search', completed: false },
        { id: 't-move', title: 'Quickselect (Updated)', completed: true },
      ],
    },
  ];
  const merge5 = mergeConcurrentRoadmapEditsDetailed(base, localMovedDeleted, remoteDeleted);
  assert.equal(merge5.hasConflict, true);
  assert.equal(
    merge5.sections.flatMap((s) => s.topics).some((t) => t.id === 't-move'),
    false,
    'Deleted topic must not be silently resurrected'
  );
  assert.ok(merge5.conflicts.some((c) => c.includes('deleted on another device')));

  // Missing insertion anchor rejected during saveCategoryRoadmap conflict check
  mockLocalStorage.clear();
  clearPendingRoadmapOps();
  setActiveSyncSession('user-owner-1');
  const db = createMemoryNotesDb();
  const client = createMockRoadmapSupabase([
    {
      id: 'rm-anchor',
      user_id: 'user-owner-1',
      category_id: 'dsa',
      sections: [
        { id: 'sec-1', title: 'Sorting', topics: [] },
        { id: 'sec-3', title: 'Trees', topics: [] },
      ],
      version: 2,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    },
  ]);

  const anchorSave = await saveCategoryRoadmap(
    'user-owner-1',
    'dsa',
    [{ id: 'sec-1', title: 'Sorting', topics: [] }, { id: 'sec-new', title: 'New', topics: [] }],
    {
      expectedVersion: 1,
      requiredAnchor: { kind: 'section', id: 'sec-deleted', label: 'Removed Section' },
      client,
      db,
    }
  );
  assert.equal(anchorSave.failed, true);
  assert.equal(anchorSave.conflictDetected, true);
  assert.ok(anchorSave.errorMessage?.includes('Removed Section'));
});

test('Section 21 Real-World Acceptance Scenario: 21 DSA sections + Insert at Position + Drag/Move/Undo/Cancel/Sync/Export', async () => {
  mockLocalStorage.clear();
  clearPendingRoadmapOps();
  setActiveSyncSession('user-owner-1');

  // Build 21 existing DSA sections with 200+ topics across them, with completed notes & note links
  const existingTitles = [
    'Sorting',
    'Searching and Selection',
    'Arrays and Hashing',
    'Two Pointers and Sliding Window',
    'Prefix Sum and Difference Array',
    'Linked Lists',
    'Stacks and Monotonic Stack',
    'Queues and Deque',
    'Recursion and Backtracking',
    'Bit Manipulation',
    'Trees and BST',
    'Heaps and Priority Queues',
    'Tries',
    'Graphs Fundamentals',
    'Shortest Paths',
    'Minimum Spanning Tree',
    'Dynamic Programming 1D',
    'Dynamic Programming 2D',
    'Greedy Algorithms',
    'Divide and Conquer',
    'Segment Trees and Fenwick Trees',
  ];
  assert.equal(existingTitles.length, 21);

  const initialSections: RoadmapSection[] = existingTitles.map((title, sIdx) => ({
    id: `dsa-sec-${sIdx + 1}`,
    title,
    topics: Array.from({ length: 10 }, (_, tIdx) => ({
      id: `dsa-t-${sIdx + 1}-${tIdx + 1}`,
      title: `${title} Topic ${tIdx + 1}`,
      completed: sIdx === 0 && tIdx < 3,
      ...(sIdx === 0 && tIdx === 0
        ? { completedAt: '2026-12-01T10:00:00.000Z', noteId: 'note-sorting-1' }
        : {}),
      ...(sIdx === 2 && tIdx === 0 ? { noteId: 'note-arrays-1' } : {}),
    })),
  }));
  assert.equal(calculateRoadmapStats(initialSections).totalTopics, 210);

  const client = createMockRoadmapSupabase([
    {
      id: 'rm-dsa-prod-sim',
      user_id: 'user-owner-1',
      category_id: 'dsa',
      sections: initialSections,
      version: 1,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
    },
  ]);
  const dbDevice1 = createMemoryNotesDb();
  const dbDevice2 = createMemoryNotesDb();

  const d1 = await fetchCategoryRoadmap('user-owner-1', 'dsa', client, dbDevice1);
  assert.equal(d1.roadmap?.sections.length, 21);

  // Import the exact Markdown from Section 21
  const imported = parseRoadmapMarkdown(`
## Array Operations and Manipulation

- [ ] Array Reversal
- [ ] Left Rotation by One Element
- [ ] Right Rotation by One Element
- [ ] Left Rotation by K Elements
- [ ] Right Rotation by K Elements
- [ ] Move Zeroes to End
- [ ] Remove Duplicates from Sorted Array
`);
  assert.equal(imported.isValid, true);
  assert.equal(imported.sections[0].title, 'Array Operations and Manipulation');
  assert.equal(imported.stats.topicCount, 7);

  // Insert at Position after "Searching and Selection" (`dsa-sec-2`)
  const inserted = insertSectionsAtAnchor(d1.roadmap!.sections, imported.sections, {
    type: 'after',
    anchorId: 'dsa-sec-2',
  });
  assert.equal(inserted.missingAnchor, false);

  // 1-5: Verify numbering, count=22, preserved completions & linked notes
  assert.equal(inserted.sections.length, 22);
  assert.equal(formatRoadmapSectionNumber(3), '03');
  assert.equal(inserted.sections[2].title, 'Array Operations and Manipulation');
  assert.equal(inserted.sections[3].title, 'Arrays and Hashing');
  assert.equal(inserted.sections[3].id, 'dsa-sec-3');
  assert.equal(inserted.sections[3].topics[0].noteId, 'note-arrays-1');
  assert.equal(inserted.sections[0].topics[0].completed, true);
  assert.equal(inserted.sections[0].topics[0].noteId, 'note-sorting-1');

  // 6-9: Organize Mode Undo/Cancel/Reorder/Cross-section move
  let orgHist = createRoadmapHistory(inserted.sections);
  const newSecId = inserted.sections[2].id;
  // Reorder topics inside new section
  const firstTopicId = inserted.sections[2].topics[0].id;
  const thirdTopicId = inserted.sections[2].topics[2].id;
  orgHist = pushRoadmapHistory(
    orgHist,
    reorderTopicInSectionById(orgHist.present, newSecId, thirdTopicId, firstTopicId)
  );
  assert.equal(orgHist.present[2].topics[0].title, 'Right Rotation by One Element');

  // Move a topic to Arrays and Hashing (`dsa-sec-3`)
  const moveRes = moveTopicBetweenSections(
    orgHist.present,
    newSecId,
    thirdTopicId,
    'dsa-sec-3',
    0
  );
  assert.equal(moveRes.conflictError, undefined);
  orgHist = pushRoadmapHistory(orgHist, moveRes.sections);
  assert.equal(orgHist.present[3].topics[0].id, thirdTopicId);

  // Drag complete new section to position 0
  orgHist = pushRoadmapHistory(
    orgHist,
    reorderSectionsById(orgHist.present, newSecId, 'dsa-sec-1')
  );
  assert.equal(orgHist.present[0].id, newSecId);

  // Undo restores previous order; Undo back to inserted state
  orgHist = undoRoadmapHistory(orgHist);
  assert.equal(orgHist.present[0].id, 'dsa-sec-1');

  // 10-12: Save to Supabase, refresh on Device 1, sync on Device 2
  const saveRes = await saveCategoryRoadmap('user-owner-1', 'dsa', orgHist.present, {
    expectedVersion: d1.roadmap!.version,
    baseSections: d1.roadmap!.sections,
    client,
    db: dbDevice1,
  });
  assert.equal(saveRes.failed, false);
  assert.equal(saveRes.roadmap?.sections.length, 22);

  const d1Refreshed = await fetchCategoryRoadmap('user-owner-1', 'dsa', client, dbDevice1);
  const d2Synced = await fetchCategoryRoadmap('user-owner-1', 'dsa', client, dbDevice2);
  assert.deepEqual(
    d1Refreshed.roadmap?.sections.map((s) => s.title),
    d2Synced.roadmap?.sections.map((s) => s.title)
  );

  // 13: Export Markdown reflects updated dynamic section numbering
  const exported = serializeRoadmapToMarkdown(d2Synced.roadmap!.sections);
  assert.ok(exported.includes('## 1. Sorting'));
  assert.ok(exported.includes('## 3. Array Operations and Manipulation'));
  assert.ok(exported.includes('## 4. Arrays and Hashing'));
  assert.ok(exported.includes('## 22. Segment Trees and Fenwick Trees'));

  // 14: Existing reading progress remains completely untouched
  assert.deepEqual(getReadingProgress('user-owner-1'), {});
});
