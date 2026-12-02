import test from 'node:test';
import assert from 'node:assert/strict';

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

import { slugToUUID } from '../src/lib/uuid.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { SupabasePersonalNoteRepository } from '../src/repositories/SupabasePersonalNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import {
  arePracticeProblemsEqual,
  extractPracticeProblemsFromBlocks,
  generateTitleFromLeetCodeSlug,
  isSafeLeetCodeUrl,
  mergePracticeProblemsIntoBlocks,
  normalizeLeetCodeUrl,
  normalizePracticeProblems,
  parseLeetCodeUrl,
  stripNeuralChallengesBlocks,
  validateNeuralChallengeDrafts,
  type NeuralChallengeDraft,
} from '../src/lib/neuralChallenges.ts';
import {
  invalidateSyncSession,
  setActiveSyncSession,
  setRemoteNotePersistenceEnabled,
} from '../src/lib/supabase/personalDataService.ts';
import type { Note } from '../src/types/content.ts';
import type { ContentBlock } from '../src/types/structuredContent.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';

function createBuiltinNotesFixture(): Note[] {
  const slug = 'dsa-sliding-window';
  const id = slugToUUID(slug);
  return [
    {
      id,
      meta: {
        id,
        slug,
        title: 'Sliding Window Technique',
        category: 'dsa',
        description: 'Fixed and variable sliding window patterns.',
        tags: ['DSA', 'Algorithms'],
        readingTime: 6,
        createdAt: '2026-11-10',
        updatedAt: '2026-11-10',
        source: 'builtin',
        version: 1,
      },
      content: '## Core Intuition\n\nExpand right, shrink left.',
      plainText: 'Core Intuition Expand right, shrink left.',
      codeExamples: 0,
      toc: [{ id: 'core-intuition', text: 'Core Intuition', level: 2 }],
      contentBlocks: [
        { type: 'heading', level: 2, id: 'core-intuition', text: 'Core Intuition' },
        { type: 'paragraph', text: 'Expand right, shrink left.' },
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

function createMockSupabaseClient(
  builtinNotes: Note[],
  options: { failContentBlocksSync?: boolean } = {}
) {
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
        const idx = list.findIndex(
          (r) => r.user_id === record.user_id && r.note_id === record.note_id
        );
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
          if (
            options.failContentBlocksSync &&
            Object.prototype.hasOwnProperty.call(payload, 'content_blocks')
          ) {
            return {
              data: null,
              error: { code: '500', message: 'Simulated content_blocks sync failure' },
            };
          }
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
        const oIdx = overrides.findIndex(
          (r) => r.canonical_note_id === target || r.slug === target
        );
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
          const newOv = {
            id: `ov-${can.id}`,
            user_id: TEST_USER_ID,
            canonical_note_id: can.id,
            slug: params.p_slug || can.meta.slug,
            title: params.p_title || can.meta.title,
            category: can.meta.category,
            subcategory: can.meta.subcategory || null,
            description: params.p_description ?? can.meta.description,
            tags: params.p_tags ?? can.meta.tags,
            reading_time: can.meta.readingTime,
            featured: false,
            order_index: null,
            related_slugs: [],
            content_blocks: [],
            plain_text: params.p_plain_text ?? can.plainText,
            raw_markdown: params.p_raw_markdown ?? can.plainText,
            code_examples: 0,
            toc: [],
            is_archived: false,
            version: 2,
            created_at: now,
            updated_at: now,
          };
          overrides.push(newOv);
          return { data: { ...newOv }, error: null };
        }

        return { data: null, error: { code: 'P0001', message: 'Note not found' } };
      }
      return { data: null, error: { code: 'PGRST202', message: 'RPC not found' } };
    },
    _tables: tables,
    _userId: TEST_USER_ID,
  } as unknown as SupabaseClient<Database> & {
    _tables: Record<string, Record<string, unknown>[]>;
    _userId: string;
  };
}

test('1. LeetCode URL parsing, normalization, and title generation', () => {
  assert.equal(
    generateTitleFromLeetCodeSlug('longest-substring-without-repeating-characters'),
    'Longest Substring Without Repeating Characters'
  );

  const cases = [
    {
      input: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/description/',
      expectedUrl: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/',
      expectedTitle: 'Longest Substring Without Repeating Characters',
    },
    {
      input: 'https://www.leetcode.com/problems/two-sum/solutions/12345/clean-solution/?envType=daily-question#approach',
      expectedUrl: 'https://leetcode.com/problems/two-sum/',
      expectedTitle: 'Two Sum',
    },
    {
      input: 'http://leetcode.com/problems/minimum-window-substring/editorial/',
      expectedUrl: 'https://leetcode.com/problems/minimum-window-substring/',
      expectedTitle: 'Minimum Window Substring',
    },
    {
      input: 'https://leetcode.com/problems/3sum/submissions/?lang=ts',
      expectedUrl: 'https://leetcode.com/problems/3sum/',
      expectedTitle: '3sum',
    },
    {
      input: 'leetcode.com/problems/valid-parentheses',
      expectedUrl: 'https://leetcode.com/problems/valid-parentheses/',
      expectedTitle: 'Valid Parentheses',
    },
  ];

  for (const c of cases) {
    const parsed = parseLeetCodeUrl(c.input);
    assert.equal(parsed.valid, true, `Expected valid for ${c.input}`);
    assert.equal(parsed.normalizedUrl, c.expectedUrl);
    assert.equal(parsed.generatedTitle, c.expectedTitle);
    assert.equal(normalizeLeetCodeUrl(c.input), c.expectedUrl);
    assert.equal(isSafeLeetCodeUrl(c.input), true);
  }
});

test('2. LeetCode URL validation rejects malicious, invalid, and unsupported URLs', () => {
  const invalidInputs = [
    '',
    '   ',
    'javascript:alert(1)',
    'javascript:leetcode.com/problems/two-sum/',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'https://evil-leetcode.com/problems/two-sum/',
    'https://leetcode.com.attacker.com/problems/two-sum/',
    'https://user:pass@leetcode.com/problems/two-sum/',
    'https://leetcode.com:8443/problems/two-sum/',
    'https://leetcode.com/explore/featured/',
    'https://leetcode.com/problems/',
    'https://leetcode.com/problemset/all/',
    'https://leetcode.com/problems/two sum/',
    'https://google.com/search?q=two-sum',
    'not-a-url',
  ];

  for (const bad of invalidInputs) {
    const parsed = parseLeetCodeUrl(bad);
    assert.equal(parsed.valid, false, `Expected invalid for "${bad}"`);
    assert.equal(normalizeLeetCodeUrl(bad), null);
    assert.equal(isSafeLeetCodeUrl(bad), false);
  }
});

test('3. Draft validation catches duplicates, invalid numbers, missing fields, and preserves long titles', () => {
  const drafts: NeuralChallengeDraft[] = [
    {
      id: 'd1',
      url: 'https://leetcode.com/problems/two-sum/description/?envType=study-plan',
      title: 'Two Sum — Custom Long Title For Practicing Hash Map Lookups In Constant Time',
      problemNumber: '1',
      difficulty: 'easy',
      titleManuallyEdited: true,
    },
    {
      id: 'd2',
      url: 'https://www.leetcode.com/problems/two-sum/solutions/',
      title: 'Two Sum',
      problemNumber: '0',
      difficulty: '',
      titleManuallyEdited: false,
    },
    {
      id: 'd3',
      url: 'https://evil.com/problems/hack/',
      title: '   ',
      problemNumber: '3.5',
      difficulty: 'hard',
      titleManuallyEdited: false,
    },
  ];

  const result = validateNeuralChallengeDrafts(drafts);
  assert.equal(result.isValid, false);
  assert.ok(result.errorsById.d1?.url?.includes('Duplicate'));
  assert.ok(result.errorsById.d2?.url?.includes('Duplicate'));
  assert.ok(result.errorsById.d2?.problemNumber);
  assert.ok(result.errorsById.d2?.difficulty);
  assert.ok(result.errorsById.d3?.url);
  assert.ok(result.errorsById.d3?.title);
  assert.ok(result.errorsById.d3?.problemNumber);

  // Fixing d2 and d3 validates cleanly with normalized URLs and preserved order
  const validDrafts: NeuralChallengeDraft[] = [
    drafts[0],
    {
      id: 'd2',
      url: 'https://leetcode.com/problems/3sum/description/',
      title: '3Sum',
      problemNumber: '15',
      difficulty: 'medium',
      titleManuallyEdited: true,
    },
  ];

  const validResult = validateNeuralChallengeDrafts(validDrafts);
  assert.equal(validResult.isValid, true);
  assert.equal(validResult.challenges.length, 2);
  assert.equal(validResult.challenges[0].url, 'https://leetcode.com/problems/two-sum/');
  assert.equal(
    validResult.challenges[0].title,
    'Two Sum — Custom Long Title For Practicing Hash Map Lookups In Constant Time'
  );
  assert.equal(validResult.challenges[1].problemNumber, 15);
  assert.equal(validResult.challenges[1].difficulty, 'medium');
});

test('4. JSONB block extraction, stripping, merging, and backward compatibility', () => {
  assert.deepEqual(extractPracticeProblemsFromBlocks(undefined), []);
  assert.deepEqual(extractPracticeProblemsFromBlocks([]), []);
  assert.deepEqual(normalizePracticeProblems(null), []);

  const bodyBlocks: ContentBlock[] = [
    { type: 'heading', level: 2, id: 'intro', text: 'Intro' },
    { type: 'paragraph', text: 'Hello' },
  ];

  const problems = [
    {
      problemNumber: 3,
      title: 'Longest Substring Without Repeating Characters',
      difficulty: 'medium' as const,
      url: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/description/',
    },
    {
      problemNumber: 1,
      title: 'Two Sum',
      difficulty: 'easy' as const,
      url: 'https://leetcode.com/problems/two-sum/',
    },
  ];

  const merged = mergePracticeProblemsIntoBlocks(bodyBlocks, problems);
  assert.equal(merged.length, 3);
  assert.equal(merged[2].type, 'neuralChallenges');

  const extracted = extractPracticeProblemsFromBlocks(merged);
  assert.equal(extracted.length, 2);
  assert.equal(
    extracted[0].url,
    'https://leetcode.com/problems/longest-substring-without-repeating-characters/'
  );
  assert.equal(extracted[1].problemNumber, 1);

  const stripped = stripNeuralChallengesBlocks(merged);
  assert.equal(stripped.length, 2);
  assert.deepEqual(stripped, bodyBlocks);

  // Empty problems removes the neuralChallenges block completely
  const cleared = mergePracticeProblemsIntoBlocks(merged, []);
  assert.equal(cleared.length, 2);
  assert.equal(arePracticeProblemsEqual(extracted, extracted), true);
  assert.equal(arePracticeProblemsEqual(extracted, [extracted[1], extracted[0]]), false);
});

test('5. LocalNoteRepository & CompositeNoteRepository persist, reorder, remove, and COW challenges', async () => {
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const builtinNotes = createBuiltinNotesFixture();
  const builtinRepo = new BuiltinNoteRepository(builtinNotes);
  const composite = new CompositeNoteRepository(builtinRepo, localRepo);

  const created = await composite.createNote({
    title: 'Two Pointers',
    slug: 'two-pointers',
    category: 'dsa',
    description: 'Opposite direction pointers.',
    content: '## Pattern\n\nUse left and right indices.',
    practiceProblems: [
      {
        problemNumber: 1,
        title: 'Two Sum',
        difficulty: 'easy',
        url: 'https://leetcode.com/problems/two-sum/description/',
      },
      {
        problemNumber: 76,
        title: 'Minimum Window Substring',
        difficulty: 'hard',
        url: 'https://leetcode.com/problems/minimum-window-substring/',
      },
    ],
  });

  assert.equal(created.practiceProblems?.length, 2);
  assert.equal(created.practiceProblems?.[0].url, 'https://leetcode.com/problems/two-sum/');

  // Reorder and edit
  const updated = await composite.updateNote(created.id, {
    practiceProblems: [
      {
        problemNumber: 76,
        title: 'Minimum Window Substring',
        difficulty: 'hard',
        url: 'https://leetcode.com/problems/minimum-window-substring/',
      },
    ],
  });
  assert.equal(updated.practiceProblems?.length, 1);
  assert.equal(updated.practiceProblems?.[0].problemNumber, 76);

  // Copy-on-Write for canonical note preserves pristine builtin note
  const canId = builtinNotes[0].id;
  const overridden = await composite.updateNote(canId, {
    practiceProblems: [
      {
        problemNumber: 3,
        title: 'Longest Substring Without Repeating Characters',
        difficulty: 'medium',
        url: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/',
      },
    ],
  });
  assert.equal(overridden.practiceProblems?.length, 1);
  assert.equal(overridden.practiceProblems?.[0].problemNumber, 3);

  const pristine = await builtinRepo.getNoteById(canId);
  assert.equal(pristine?.practiceProblems, undefined);
});

test('6. SupabasePersonalNoteRepository persists challenges via JSONB and reconciles safely', async () => {
  storage.clear();
  const builtinNotes = createBuiltinNotesFixture();
  const builtinRepo = new BuiltinNoteRepository(builtinNotes);
  const mockClient = createMockSupabaseClient(builtinNotes);
  setActiveSyncSession(mockClient._userId);
  setRemoteNotePersistenceEnabled(true);

  const repo = new SupabasePersonalNoteRepository({
    client: mockClient,
    userId: mockClient._userId,
    canonicalRepo: builtinRepo,
  });

  // 1. Create custom note with challenges
  const created = await repo.createNote({
    title: 'Prefix Sums',
    slug: 'prefix-sums',
    category: 'dsa',
    description: 'Range sum queries in O(1).',
    content: '## Idea\n\nPrecompute cumulative sums.',
    practiceProblems: [
      {
        problemNumber: 560,
        title: 'Subarray Sum Equals K',
        difficulty: 'medium',
        url: 'https://leetcode.com/problems/subarray-sum-equals-k/description/?envType=list',
      },
      {
        problemNumber: 303,
        title: 'Range Sum Query - Immutable',
        difficulty: 'easy',
        url: 'https://leetcode.com/problems/range-sum-query-immutable/',
      },
    ],
  });

  assert.equal(created.practiceProblems?.length, 2);
  assert.equal(
    created.practiceProblems?.[0].url,
    'https://leetcode.com/problems/subarray-sum-equals-k/'
  );
  assert.equal(created.contentBlocks?.some((b) => b.type === 'neuralChallenges'), false);

  // Reload from Supabase
  repo.invalidateCache();
  const reloaded = await repo.getNoteBySlug('prefix-sums');
  assert.ok(reloaded);
  assert.equal(reloaded.practiceProblems?.length, 2);
  assert.equal(reloaded.practiceProblems?.[1].problemNumber, 303);
  assert.equal(reloaded.contentBlocks?.some((b) => b.type === 'heading'), true);

  // 2. Partial title update preserves existing challenges
  const renamed = await repo.updateNote(created.id, { title: 'Prefix Sums (Updated)' });
  assert.equal(renamed.meta.title, 'Prefix Sums (Updated)');
  assert.equal(renamed.practiceProblems?.length, 2);

  // 3. Reorder & update challenges without changing markdown
  const reordered = await repo.updateNote(created.id, {
    practiceProblems: [
      {
        problemNumber: 303,
        title: 'Range Sum Query - Immutable',
        difficulty: 'easy',
        url: 'https://leetcode.com/problems/range-sum-query-immutable/',
      },
    ],
  });
  assert.equal(reordered.practiceProblems?.length, 1);
  assert.equal(reordered.practiceProblems?.[0].problemNumber, 303);

  // 4. Clear all challenges
  const cleared = await repo.updateNote(created.id, { practiceProblems: [] });
  assert.equal(cleared.practiceProblems, undefined);

  // 5. COW override on canonical note with challenges
  const canSlug = builtinNotes[0].meta.slug;
  const cow = await repo.updateNote(canSlug, {
    practiceProblems: [
      {
        problemNumber: 3,
        title: 'Longest Substring Without Repeating Characters',
        difficulty: 'medium',
        url: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/',
      },
    ],
  });
  assert.equal(cow.practiceProblems?.length, 1);
  assert.equal(cow.practiceProblems?.[0].problemNumber, 3);

  repo.invalidateCache();
  const cowReloaded = await repo.getNoteBySlug(canSlug);
  assert.equal(cowReloaded?.practiceProblems?.length, 1);
  assert.equal(cowReloaded?.contentBlocks?.some((b) => b.type === 'heading'), true);

  // 6. Failure propagation when content_blocks sync fails
  const failingClient = createMockSupabaseClient(builtinNotes, { failContentBlocksSync: true });
  const failingRepo = new SupabasePersonalNoteRepository({
    client: failingClient,
    userId: failingClient._userId,
    canonicalRepo: builtinRepo,
  });
  await assert.rejects(
    () =>
      failingRepo.updateNote(canSlug, {
        practiceProblems: [
          {
            problemNumber: 1,
            title: 'Two Sum',
            difficulty: 'easy',
            url: 'https://leetcode.com/problems/two-sum/',
          },
        ],
      }),
    /synchronizing structured blocks failed/i
  );

  invalidateSyncSession();
});
