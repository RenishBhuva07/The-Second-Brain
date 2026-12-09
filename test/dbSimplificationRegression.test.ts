import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Ensure browser-like globals exist before importing services
const memoryStorage = new Map<string, string>();
if (typeof globalThis.localStorage?.setItem !== 'function') {
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => memoryStorage.get(k) ?? null,
      setItem: (k: string, v: string) => memoryStorage.set(k, v),
      removeItem: (k: string) => memoryStorage.delete(k),
      clear: () => memoryStorage.clear(),
    },
    configurable: true,
    writable: true,
  });
}

import { SupabasePersonalNoteRepository } from '../src/repositories/SupabasePersonalNoteRepository.ts';
import {
  MAX_RECENT_VIEWS_LIMIT,
  setActiveSyncSession,
  upsertRemoteRecentView,
  fetchRemoteRecentViews,
  fetchRemoteStudyReviews,
  upsertRemoteStudyReview,
  deleteRemoteStudyReview,
} from '../src/lib/supabase/personalDataService.ts';
import * as learningStateService from '../src/lib/learningStateService.ts';

function createStatefulSupabaseMock() {
  const userId = '11111111-1111-4111-8111-111111111111';
  const tables: Record<string, any[]> = {
    user_notes: [],
    note_versions: [],
    user_note_revisions: [],
    user_recent_views: [],
  };

  function createQuery(tableName: string) {
    let rows = [...(tables[tableName] || [])];
    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: any = null;
    const filters: Array<(r: any) => boolean> = [];
    const orders: Array<{ col: string; ascending: boolean }> = [];

    const builder: any = {
      select: () => builder,
      insert: (data: any) => {
        op = 'insert';
        payload = data;
        return builder;
      },
      update: (data: any) => {
        op = 'update';
        payload = data;
        return builder;
      },
      upsert: (data: any, opts?: { onConflict?: string }) => {
        op = 'upsert';
        payload = { data, onConflict: opts?.onConflict };
        return builder;
      },
      delete: () => {
        op = 'delete';
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (r[col] ?? null) === val);
        return builder;
      },
      or: (expr: string) => {
        const parts = expr.split(',').map((p) => {
          const [col, , val] = p.split('.');
          return { col, val };
        });
        filters.push((r) => parts.some((p) => String(r[p.col]) === p.val));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orders.push({ col, ascending: opts?.ascending !== false });
        return builder;
      },
      limit: (n: number) => {
        rows = rows.slice(0, n);
        return builder;
      },
      single: async () => {
        const res = await builder._exec();
        return { data: Array.isArray(res.data) ? res.data[0] ?? null : res.data, error: res.error };
      },
      maybeSingle: async () => {
        const res = await builder._exec();
        return { data: Array.isArray(res.data) ? res.data[0] ?? null : res.data, error: res.error };
      },
      _exec: async () => {
        const table = tables[tableName] || (tables[tableName] = []);
        if (op === 'insert') {
          const items = Array.isArray(payload) ? payload : [payload];
          const inserted = items.map((item) => ({
            id: item.id || crypto.randomUUID(),
            created_at: item.created_at || new Date().toISOString(),
            updated_at: item.updated_at || new Date().toISOString(),
            version: item.version ?? 1,
            ...item,
          }));
          table.push(...inserted);
          return { data: inserted, error: null };
        }
        if (op === 'update') {
          const updated: any[] = [];
          for (let i = 0; i < table.length; i++) {
            if (filters.every((fn) => fn(table[i]))) {
              table[i] = { ...table[i], ...payload };
              updated.push(table[i]);
            }
          }
          return { data: updated, error: null };
        }
        if (op === 'upsert') {
          const items = Array.isArray(payload.data) ? payload.data : [payload.data];
          for (const item of items) {
            const idx = table.findIndex((r) => r.id === item.id);
            if (idx >= 0) table[idx] = { ...table[idx], ...item };
            else table.push(item);
          }
          return { data: items, error: null };
        }
        if (op === 'delete') {
          tables[tableName] = table.filter((r) => !filters.every((fn) => fn(r)));
          return { data: null, error: null };
        }
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        if (orders.length > 0) {
          matched.sort((a, b) => {
            for (const o of orders) {
              const av = a[o.col];
              const bv = b[o.col];
              if (av === bv) continue;
              const cmp = av < bv ? -1 : 1;
              return o.ascending ? cmp : -cmp;
            }
            return 0;
          });
        }
        return { data: matched, error: null };
      },
      then: (resolve: any) => builder._exec().then(resolve),
    };

    return builder;
  }

  return {
    _tables: tables,
    _userId: userId,
    from: (tableName: string) => createQuery(tableName),
    rpc: async (fnName: string, params: any) => {
      if (fnName === 'save_note_with_version') {
        const note = tables.user_notes.find(
          (n) => n.user_id === userId && !n.deleted_at && (n.id === params.p_target_id_or_slug || n.slug === params.p_target_id_or_slug)
        );
        if (!note) return { data: null, error: { code: 'P0002', message: 'Note not found' } };
        if (params.p_expected_version != null && note.version !== params.p_expected_version) {
          return { data: null, error: { code: 'P0002', message: 'Concurrency conflict' } };
        }

        const nextTitle = params.p_title ?? note.title;
        const nextSlug = params.p_slug ?? note.slug;
        const nextRaw = params.p_raw_markdown ?? note.raw_markdown;
        const nextBlocks = params.p_content_blocks ?? note.content_blocks;
        const unchanged =
          nextTitle === note.title &&
          nextSlug === note.slug &&
          nextRaw === note.raw_markdown &&
          JSON.stringify(nextBlocks) === JSON.stringify(note.content_blocks);

        if (unchanged) {
          return { data: { ...note }, error: null };
        }

        // Single-snapshot UPSERT into note_versions
        const existingSnapIdx = tables.note_versions.findIndex(
          (v) => v.user_id === userId && v.note_id === note.id
        );
        const snapshot = {
          id: existingSnapIdx >= 0 ? tables.note_versions[existingSnapIdx].id : crypto.randomUUID(),
          user_id: userId,
          note_id: note.id,
          version: note.version,
          title: note.title,
          slug: note.slug,
          category: note.category,
          subcategory: note.subcategory,
          description: note.description,
          tags: note.tags,
          reading_time: note.reading_time,
          featured: note.featured,
          order_index: note.order_index,
          related_slugs: note.related_slugs,
          content_blocks: note.content_blocks,
          plain_text: note.plain_text,
          raw_markdown: note.raw_markdown,
          code_examples: note.code_examples,
          toc: note.toc,
          is_archived: note.is_archived,
          remarks: params.p_remarks ?? null,
          created_at: new Date().toISOString(),
        };
        if (existingSnapIdx >= 0) tables.note_versions[existingSnapIdx] = snapshot;
        else tables.note_versions.push(snapshot);

        Object.assign(note, {
          title: nextTitle,
          slug: nextSlug,
          raw_markdown: nextRaw,
          plain_text: params.p_plain_text ?? note.plain_text,
          content_blocks: nextBlocks,
          version: note.version + 1,
          updated_at: new Date().toISOString(),
        });
        return { data: { ...note }, error: null };
      }

      if (fnName === 'get_note_version_history') {
        const matches = tables.note_versions
          .filter((v) => v.user_id === userId && (v.note_id === params.p_note_id_or_slug || v.slug === params.p_note_id_or_slug))
          .sort((a, b) => b.version - a.version);
        return { data: matches, error: null };
      }

      if (fnName === 'restore_previous_note_version') {
        const note = tables.user_notes.find(
          (n) => n.user_id === userId && !n.deleted_at && (n.id === params.p_target_id_or_slug || n.slug === params.p_target_id_or_slug)
        );
        const snap = tables.note_versions.find((v) => v.user_id === userId && v.note_id === note?.id);
        if (!note || !snap) return { data: null, error: { code: 'P0002', message: 'No previous version' } };
        if (params.p_expected_version != null && note.version !== params.p_expected_version) {
          return { data: null, error: { code: 'P0002', message: 'Concurrency conflict' } };
        }

        const displaced = { ...note };
        const prevTitle = snap.title;
        const prevSlug = snap.slug;
        const prevRaw = snap.raw_markdown;
        const prevPlain = snap.plain_text;
        const prevBlocks = snap.content_blocks;
        // Update note_versions to displaced current
        Object.assign(snap, {
          version: displaced.version,
          title: displaced.title,
          slug: displaced.slug,
          raw_markdown: displaced.raw_markdown,
          plain_text: displaced.plain_text,
          content_blocks: displaced.content_blocks,
          remarks: `Before restoring version ${snap.version}`,
        });
        // Restore note with incremented version
        Object.assign(note, {
          title: prevTitle,
          slug: prevSlug,
          raw_markdown: prevRaw,
          plain_text: prevPlain,
          content_blocks: prevBlocks,
          version: displaced.version + 1,
        });
        return { data: { ...note }, error: null };
      }

      if (fnName === 'record_recent_view') {
        const viewedAt = params.p_viewed_at || new Date().toISOString();
        const existing = tables.user_recent_views.find((r) => r.user_id === userId && r.slug === params.p_slug);
        if (existing) {
          if (new Date(viewedAt).getTime() > new Date(existing.viewed_at).getTime()) {
            existing.viewed_at = viewedAt;
          }
        } else {
          const newerCount = tables.user_recent_views.filter(
            (r) => r.user_id === userId && new Date(r.viewed_at).getTime() > new Date(viewedAt).getTime()
          ).length;
          if (newerCount >= 5) {
            return { data: { skipped_stale: true }, error: null };
          }
          tables.user_recent_views.push({
            id: crypto.randomUUID(),
            user_id: userId,
            slug: params.p_slug,
            note_id: params.p_note_id ?? null,
            viewed_at: viewedAt,
          });
        }
        tables.user_recent_views.sort(
          (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime() || b.id.localeCompare(a.id)
        );
        tables.user_recent_views = tables.user_recent_views.slice(0, 5);
        return { data: tables.user_recent_views[0], error: null };
      }

      if (fnName === 'delete_study_revision') {
        tables.user_note_revisions = tables.user_note_revisions.filter((r) => r.id !== params.p_id);
        return { data: true, error: null };
      }

      return { data: null, error: null };
    },
  };
}

test('1. Migration SQL contains all 5 approved structural & naming changes', () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261210000000_final_db_simplification_and_naming.sql'
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');

  assert.match(sql, /ALTER TABLE public\.note_revisions RENAME TO note_versions;/);
  assert.match(sql, /ADD CONSTRAINT unique_user_note_version UNIQUE \(user_id, note_id\);/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.save_note_with_version\(/);
  assert.match(sql, /ON CONFLICT \(user_id, note_id\) DO UPDATE SET/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.restore_previous_note_version\(/);
  assert.match(sql, /ALTER TABLE public\.user_study_reviews RENAME TO user_note_revisions;/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.record_recent_view\(/);
  assert.match(sql, /CREATE TRIGGER tr_enforce_max_five_recent_views/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.unmark_note_as_learned\(UUID, TEXT\);/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.delete_note_learning_state\(/);
  assert.match(sql, /DROP TABLE IF EXISTS public\.user_note_undone_operations;/);
  assert.doesNotMatch(sql, /DROP TABLE IF EXISTS public\.user_note_undone_operations\s+CASCADE/i);
});

test('2. note_versions retains at most one previous snapshot across create, edits, unchanged save, and restore', async () => {
  const client = createStatefulSupabaseMock();
  setActiveSyncSession(client._userId);
  const repo = new SupabasePersonalNoteRepository({
    client: client as any,
    canonicalRepo: {
      getAllNotes: async () => [],
      getNoteById: async () => undefined,
      getNoteBySlug: async () => undefined,
    } as any,
    userId: client._userId,
    unifiedMode: true,
  });

  // Create V1: no snapshot
  const created = await repo.createNote({
    title: 'Versioned Note',
    slug: 'versioned-note',
    category: 'dsa',
    content: '# V1 content',
    description: 'V1',
    tags: ['dsa'],
  });
  assert.equal(created.meta.version, 1);
  assert.equal(client._tables.note_versions.length, 0);

  // First meaningful edit (V1 -> V2): creates 1 snapshot (V1)
  const v2 = await repo.updateNote(created.id, { content: '# V2 content', title: 'Versioned Note' });
  assert.equal(v2.meta.version, 2);
  assert.equal(client._tables.note_versions.length, 1);
  assert.equal(client._tables.note_versions[0].version, 1);
  assert.equal(client._tables.note_versions[0].raw_markdown, '# V1 content');

  // Second meaningful edit (V2 -> V3): replaces V1 snapshot with V2
  const v3 = await repo.updateNote(created.id, { content: '# V3 content', title: 'Versioned Note' });
  assert.equal(v3.meta.version, 3);
  assert.equal(client._tables.note_versions.length, 1);
  assert.equal(client._tables.note_versions[0].version, 2);
  assert.equal(client._tables.note_versions[0].raw_markdown, '# V2 content');

  // Unchanged save: preserves V2 snapshot and V3 version
  const unchanged = await repo.updateNote(created.id, { content: '# V3 content', title: 'Versioned Note' });
  assert.equal(unchanged.meta.version, 3);
  assert.equal(client._tables.note_versions.length, 1);
  assert.equal(client._tables.note_versions[0].version, 2);

  // getNoteVersions returns the single previous snapshot
  const versions = await repo.getNoteVersions(created.id);
  assert.equal(versions.length, 1);
  assert.equal(versions[0].version, 2);

  // Reversible restoration: V3 with snapshot V2 -> V4 with V2 content, snapshot becomes V3
  const restored = await repo.restorePreviousVersion(created.id, 3);
  assert.equal(restored.meta.version, 4);
  assert.equal(restored.content, '# V2 content');
  assert.equal(client._tables.note_versions.length, 1);
  assert.equal(client._tables.note_versions[0].version, 3);
  assert.equal(client._tables.note_versions[0].raw_markdown, '# V3 content');

  // Reversing the restore: V4 -> V5 with V3 content, snapshot becomes V4
  const reversed = await repo.restorePreviousVersion(created.id, 4);
  assert.equal(reversed.meta.version, 5);
  assert.equal(reversed.content, '# V3 content');
  assert.equal(client._tables.note_versions.length, 1);
  assert.equal(client._tables.note_versions[0].version, 4);
});

test('3. user_recent_views enforces max 5 unique records and rejects stale offline events', async () => {
  assert.equal(MAX_RECENT_VIEWS_LIMIT, 5);
  const client = createStatefulSupabaseMock();
  setActiveSyncSession(client._userId);
  const base = Date.UTC(2026, 11, 8, 10, 0, 0);

  for (let i = 1; i <= 6; i++) {
    const ok = await upsertRemoteRecentView(client._userId, `note-${i}`, base + i * 1000, null, client as any);
    assert.equal(ok, true);
  }

  let recent = await fetchRemoteRecentViews(client._userId, MAX_RECENT_VIEWS_LIMIT, client as any);
  assert.equal(recent.length, 5);
  assert.deepEqual(
    recent.map((r) => r.slug),
    ['note-6', 'note-5', 'note-4', 'note-3', 'note-2']
  );

  // Reopen note-2 -> moves to most recent without duplicating
  await upsertRemoteRecentView(client._userId, 'note-2', base + 10_000, null, client as any);
  recent = await fetchRemoteRecentViews(client._userId, MAX_RECENT_VIEWS_LIMIT, client as any);
  assert.equal(recent.length, 5);
  assert.equal(recent[0].slug, 'note-2');

  // Stale offline event older than the 5th newest entry does not evict newer views
  await upsertRemoteRecentView(client._userId, 'stale-note', base - 50_000, null, client as any);
  recent = await fetchRemoteRecentViews(client._userId, MAX_RECENT_VIEWS_LIMIT, client as any);
  assert.equal(recent.length, 5);
  assert.equal(recent.some((r) => r.slug === 'stale-note'), false);
});

test('4. Undo Learning is removed and user_note_revisions + legacy queue cleanup work', async () => {
  // unmarkNoteAsLearnedRemote must not exist
  assert.equal('unmarkNoteAsLearnedRemote' in learningStateService, false);

  const client = createStatefulSupabaseMock();
  setActiveSyncSession(client._userId);
  const revRecord = {
    id: 'rev-1',
    topicSlug: 'two-pointers',
    revisedAt: Date.now(),
    remarks: 'Practiced sliding window',
    noteId: '22222222-2222-4222-8222-222222222222',
  };

  await upsertRemoteStudyReview(client._userId, revRecord, client as any);
  assert.equal(client._tables.user_note_revisions.length, 1);

  const fetched = await fetchRemoteStudyReviews(client._userId, client as any);
  assert.equal(fetched['two-pointers']?.length, 1);
  assert.equal(fetched['two-pointers']?.[0].remarks, 'Practiced sliding window');

  const deleted = await deleteRemoteStudyReview(client._userId, 'rev-1', client as any);
  assert.equal(deleted, true);
  assert.equal(client._tables.user_note_revisions.length, 0);

  // Legacy unmark_learned in offline queue is safely discarded without throwing
  const queueKey = `second-brain.lifecycle-queue.${client._userId}`;
  localStorage.setItem(
    queueKey,
    JSON.stringify([
      {
        mutationId: 'legacy-undo-1',
        kind: 'unmark_learned',
        userId: client._userId,
        noteId: '22222222-2222-4222-8222-222222222222',
        expectedOperationId: 'op-1',
        createdAt: Date.now(),
      },
    ])
  );
  const remainingCount = await learningStateService.flushLifecycleMutationQueue(client._userId);
  assert.equal(remainingCount, 0);

  // Stale offline mark_learned created before history deletion is purged and cannot recreate state
  const noteId = '33333333-3333-4333-8333-333333333333';
  const now = Date.now();
  await learningStateService.enqueueLifecycleMutation(client._userId, {
    mutationId: 'stale-learn-1',
    kind: 'mark_learned',
    userId: client._userId,
    noteId,
    slug: 'deleted-learned-note',
    learnedAt: now - 5000,
    activityDate: '2026-12-08',
    operationId: 'op-stale-1',
    createdAt: now - 5000,
  });
  await learningStateService.purgeQueuedLearnMutationsForNote(client._userId, noteId, now);
  const afterPurge = await learningStateService.loadLifecycleMutationQueue(client._userId);
  assert.equal(afterPurge.some((m) => m.noteId === noteId), false);
});
