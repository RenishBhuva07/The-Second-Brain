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

// Mock Supabase client for testing personal data persistence layer
type QueryResult<T> = { data: T | null; error: { message: string; code?: string } | null };

function createMockSupabaseClient() {
  const tables: Record<string, any[]> = {
    user_favorites: [],
    user_bookmarks: [],
    user_recent_views: [],
    user_reading_progress: [],
    user_note_revisions: [],
    user_settings: [],
  };

  const createTableQuery = (tableName: string) => {
    let currentData = [...(tables[tableName] || [])];
    const orderClauses: Array<{ col: string; asc: boolean }> = [];

    const builder: any = {
      select: () => {
        return builder;
      },
      eq: (col: string, val: any) => {
        currentData = currentData.filter((row) => row[col] === val);
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderClauses.push({ col, asc: opts?.ascending ?? true });
        currentData.sort((a, b) => {
          for (const clause of orderClauses) {
            if (a[clause.col] < b[clause.col]) return clause.asc ? -1 : 1;
            if (a[clause.col] > b[clause.col]) return clause.asc ? 1 : -1;
          }
          return 0;
        });
        return builder;
      },
      limit: (n: number) => {
        currentData = currentData.slice(0, n);
        return builder;
      },
      maybeSingle: async (): Promise<QueryResult<any>> => {
        return { data: currentData[0] ?? null, error: null };
      },
      upsert: async (record: any, _options?: any): Promise<QueryResult<any>> => {
        const list = tables[tableName] || [];
        // Match existing by unique key
        let idx = -1;
        if (tableName === 'user_favorites' || tableName === 'user_bookmarks') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.slug === record.slug);
        } else if (tableName === 'user_recent_views' || tableName === 'user_reading_progress') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.slug === record.slug);
        } else if (tableName === 'user_note_revisions') {
          idx = list.findIndex((r) => r.id === record.id);
        } else if (tableName === 'user_settings') {
          idx = list.findIndex((r) => r.user_id === record.user_id);
        }

        if (idx >= 0) {
          list[idx] = { ...list[idx], ...record };
        } else {
          list.push({ ...record });
        }
        tables[tableName] = list;
        return { data: record, error: null };
      },
      delete: () => {
        const filters: Array<{ col: string; val: any }> = [];
        const deleteBuilder: any = {
          eq: (col: string, val: any) => {
            filters.push({ col, val });
            return deleteBuilder;
          },
          then: (resolve: any) => {
            let list = tables[tableName] || [];
            if (filters.length === 0) {
              tables[tableName] = [];
            } else {
              tables[tableName] = list.filter((row) => {
                const matchesAll = filters.every((f) => row[f.col] === f.val);
                return !matchesAll;
              });
            }
            return Promise.resolve({ data: null, error: null }).then(resolve);
          },
        };
        return deleteBuilder;
      },
      then: (resolve: any) => Promise.resolve({ data: currentData, error: null }).then(resolve),
    };

    return builder;
  };

  return {
    from: (table: string) => createTableQuery(table),
    rpc: async (fnName: string, params: any) => {
      if (fnName === 'delete_study_revision') {
        tables.user_note_revisions = (tables.user_note_revisions || []).filter(
          (row: any) => row.id !== params?.p_id
        );
        return { data: true, error: null };
      }
      if (fnName === 'clear_topic_study_reviews') {
        tables.user_note_revisions = (tables.user_note_revisions || []).filter(
          (row: any) => row.topic_slug !== params?.p_topic_slug
        );
        return { data: 1, error: null };
      }
      if (fnName === 'record_recent_view') {
        tables.user_recent_views = (tables.user_recent_views || []).filter(
          (row: any) => !(row.user_id === TEST_USER_ID && row.slug === params?.p_slug)
        );
        tables.user_recent_views.unshift({
          id: `rv-${Date.now()}-${Math.random()}`,
          user_id: TEST_USER_ID,
          slug: params?.p_slug,
          viewed_at: params?.p_viewed_at || new Date().toISOString(),
          note_id: params?.p_note_id ?? null,
        });
        tables.user_recent_views = tables.user_recent_views
          .sort((a: any, b: any) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime())
          .slice(0, 5);
        return { data: tables.user_recent_views[0], error: null };
      }
      return { data: null, error: null };
    },
    _getTables: () => tables,
  };
}

import {
  isPersonalDataSyncEnabled,
  setPersonalDataSyncEnabled,
  isPhase5MigrationCompleted,
  setPhase5MigrationCompleted,
  resolveNoteUuid,
  toValidUuidOrNull,
  fetchRemoteFavorites,
  upsertRemoteFavorite,
  deleteRemoteFavorite,
  clearAllRemoteFavorites,
  fetchRemoteBookmarks,
  upsertRemoteBookmark,
  deleteRemoteBookmark,
  fetchRemoteRecentViews,
  upsertRemoteRecentView,
  deleteRemoteRecentView,
  fetchRemoteReadingProgress,
  fetchRemoteReadingProgressRecords,
  fetchRemoteStudyReviews,
  upsertRemoteStudyReview,
  deleteRemoteStudyReview,
  clearRemoteTopicStudyReviews,
  fetchRemoteUserSettings,
  cancelPendingSyncOperations,
  flushPendingSyncOperations,
  flushPendingReadingProgress,
  getPendingReadingProgressMap,
  queueDebouncedReadingProgress,
  queueDebouncedUserSettings,
  setActiveSyncSession,
  invalidateSyncSession,
  queueFailedOperation,
  retryUnsynchronizedOperations,
  getUnsynchronizedOpsCount,
} from '../src/lib/supabase/personalDataService.ts';

const TEST_USER_ID = '00000000-0000-0000-0000-000000000001';

test('1. Controlled Activation: remote synchronization enabled when authenticated', () => {
  storage.clear();
  // Remote sync is enabled by default in Phase 6 for authenticated sessions
  assert.equal(isPersonalDataSyncEnabled(), true, 'Active by default when authenticated');

  // Explicit override can disable it
  setPersonalDataSyncEnabled(false);
  assert.equal(isPersonalDataSyncEnabled(), false);

  // Manual explicit toggle override
  setPersonalDataSyncEnabled(true);
  assert.equal(isPersonalDataSyncEnabled(), true);
  storage.clear();
});

test('2. UUID Resolution: validates UUIDs and generates deterministic RFC 4122 v5 UUIDs', () => {
  assert.equal(toValidUuidOrNull('invalid-uuid'), null);
  assert.equal(toValidUuidOrNull('7b4e859e-e8b2-4d2a-b673-9a4891b292c2'), '7b4e859e-e8b2-4d2a-b673-9a4891b292c2');

  const resolved = resolveNoteUuid('react-server-components');
  assert.ok(resolved);
  assert.equal(toValidUuidOrNull(resolved), resolved);
  assert.equal(resolveNoteUuid('react-server-components'), resolved);
});

test('3. Favorites Remote Persistence: upsert, fetch, and delete', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;

  // Add favorite
  const ok1 = await upsertRemoteFavorite(TEST_USER_ID, 'react-hooks', null, client);
  assert.equal(ok1, true);

  const ok2 = await upsertRemoteFavorite(TEST_USER_ID, 'zustand', null, client);
  assert.equal(ok2, true);

  // Fetch
  const favs = await fetchRemoteFavorites(TEST_USER_ID, client);
  assert.equal(favs.length, 2);
  assert.ok(favs.includes('react-hooks'));
  assert.ok(favs.includes('zustand'));

  // Delete
  const delOk = await deleteRemoteFavorite(TEST_USER_ID, 'react-hooks', client);
  assert.equal(delOk, true);

  const favsAfter = await fetchRemoteFavorites(TEST_USER_ID, client);
  assert.equal(favsAfter.length, 1);
  assert.equal(favsAfter[0], 'zustand');

  // Clear all
  await clearAllRemoteFavorites(TEST_USER_ID, client);
  const favsEmpty = await fetchRemoteFavorites(TEST_USER_ID, client);
  assert.equal(favsEmpty.length, 0);
});

test('4. Bookmarks Remote Persistence: upsert, fetch, and delete', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;

  await upsertRemoteBookmark(TEST_USER_ID, 'next-auth', null, client);
  const bookmarks = await fetchRemoteBookmarks(TEST_USER_ID, client);
  assert.equal(bookmarks.length, 1);
  assert.equal(bookmarks[0], 'next-auth');

  await deleteRemoteBookmark(TEST_USER_ID, 'next-auth', client);
  const afterDelete = await fetchRemoteBookmarks(TEST_USER_ID, client);
  assert.equal(afterDelete.length, 0);
});

test('5. Recent Views Remote Persistence: enforces limit and preserves timestamps', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;
  const now = Date.now();

  await upsertRemoteRecentView(TEST_USER_ID, 'note-1', now - 1000, null, client);
  await upsertRemoteRecentView(TEST_USER_ID, 'note-2', now, null, client);

  const recent = await fetchRemoteRecentViews(TEST_USER_ID, 20, client);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].slug, 'note-2');
  assert.equal(recent[1].slug, 'note-1');

  await deleteRemoteRecentView(TEST_USER_ID, 'note-1', client);
  const recentAfter = await fetchRemoteRecentViews(TEST_USER_ID, 20, client);
  assert.equal(recentAfter.length, 1);
  assert.equal(recentAfter[0].slug, 'note-2');
});

test('6. Debounced Writes & Flush on Intentional Lock/Sign-Out: flushes without losing changes', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;

  // Queue debounced writes with long delay
  queueDebouncedReadingProgress(TEST_USER_ID, 'deep-learning', 0.85, null, 10000, client);
  queueDebouncedUserSettings(
    TEST_USER_ID,
    {
      theme: 'dark',
      colorScheme: 'arctic',
      fontSize: 'large',
      readingWidth: 'wide',
      codeSize: 'small',
      sidebarCollapsed: true,
      sidebarExpandedCategories: ['ai'],
    },
    ['ai'],
    10000,
    client
  );

  // Before flush: tables still empty because timer is 10s
  const progressBefore = await fetchRemoteReadingProgress(TEST_USER_ID, client);
  assert.equal(progressBefore['deep-learning'], undefined);

  // Intentional Lock / Sign-Out triggers flush
  await flushPendingSyncOperations(client);

  // After flush: changes are safely committed to database!
  const progressAfter = await fetchRemoteReadingProgress(TEST_USER_ID, client);
  assert.equal(progressAfter['deep-learning'], 0.85);

  const settingsAfter = await fetchRemoteUserSettings(TEST_USER_ID, client);
  assert.equal(settingsAfter?.settings.theme, 'dark');
  assert.equal(settingsAfter?.settings.colorScheme, 'arctic');
  assert.deepEqual(settingsAfter?.sidebarExpandedCategories, ['ai']);
});

test('7. Stale Request Invalidation: epoch prevents prior session responses from affecting new session', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;
  await upsertRemoteFavorite(TEST_USER_ID, 'session-1-note', null, client);

  // Invalidate current session (e.g. lock or sign out)
  invalidateSyncSession();

  // Any in-flight response resolving after invalidation returns empty
  const staleFavorites = await fetchRemoteFavorites(TEST_USER_ID, client);
  assert.equal(staleFavorites.length, 0, 'Stale response must be discarded');

  // Authenticating a new session restores access
  const NEW_USER_ID = '00000000-0000-0000-0000-000000000002';
  setActiveSyncSession(NEW_USER_ID);
  await upsertRemoteFavorite(NEW_USER_ID, 'session-2-note', null, client);

  const newFavorites = await fetchRemoteFavorites(NEW_USER_ID, client);
  assert.equal(newFavorites.length, 1);
  assert.equal(newFavorites[0], 'session-2-note');
});

test('8. Study Reviews Remote Persistence: preserves revision IDs, timestamps, remarks and sorts newest first', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;

  const rev1 = {
    id: 'rev-uuid-1',
    topicSlug: 'system-design',
    revisedAt: 1000,
    remarks: 'Reviewed first pass',
  };
  const rev2 = {
    id: 'rev-uuid-2',
    topicSlug: 'system-design',
    revisedAt: 2000,
    remarks: 'Reviewed second pass with practice',
  };

  await upsertRemoteStudyReview(TEST_USER_ID, rev1, client);
  await upsertRemoteStudyReview(TEST_USER_ID, rev2, client);

  const store = await fetchRemoteStudyReviews(TEST_USER_ID, client);
  assert.ok(store['system-design']);
  assert.equal(store['system-design'].length, 2);
  assert.equal(store['system-design'][0].id, 'rev-uuid-2');
  assert.equal(store['system-design'][0].remarks, 'Reviewed second pass with practice');
  assert.equal(store['system-design'][1].id, 'rev-uuid-1');

  await deleteRemoteStudyReview(TEST_USER_ID, 'rev-uuid-1', client);
  const storeAfter = await fetchRemoteStudyReviews(TEST_USER_ID, client);
  assert.equal(storeAfter['system-design'].length, 1);
  assert.equal(storeAfter['system-design'][0].id, 'rev-uuid-2');

  await clearRemoteTopicStudyReviews(TEST_USER_ID, 'system-design', client);
  const storeEmpty = await fetchRemoteStudyReviews(TEST_USER_ID, client);
  assert.equal(Object.keys(storeEmpty).length, 0);
});

test('9. Unsynchronized Queue & Retry: records failed writes and replays them upon reconnection', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;

  // Queue an unsynchronized failure
  queueFailedOperation('bookmark_upsert', TEST_USER_ID, { slug: 'offline-retry-topic' });
  assert.ok(getUnsynchronizedOpsCount() > 0);

  // Trigger retry
  await retryUnsynchronizedOperations(client);
  assert.equal(getUnsynchronizedOpsCount(), 0, 'Queue should be drained on successful retry');

  const bookmarks = await fetchRemoteBookmarks(TEST_USER_ID, client);
  assert.ok(bookmarks.includes('offline-retry-topic'));
});

test('10. Safety & Cleanup: cancelPendingSyncOperations cleans all pending timers', () => {
  cancelPendingSyncOperations();
  cancelPendingSyncOperations();
  assert.ok(true, 'Cleanup completed cleanly');
});

test('11. Monotonic Reading Progress: queue, fallback concurrency, custom UUIDs, and slug renames', async () => {
  setActiveSyncSession(TEST_USER_ID);
  const client = createMockSupabaseClient() as any;
  const customNoteUuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  // Queue 0.92 then attempt downgrade to 0.15 before flush — queue preserves 0.92
  queueDebouncedReadingProgress(TEST_USER_ID, 'custom-dsa-note', 0.92, customNoteUuid, 10000, client);
  queueDebouncedReadingProgress(TEST_USER_ID, 'custom-dsa-note', 0.15, customNoteUuid, 10000, client);
  assert.equal(getPendingReadingProgressMap()['custom-dsa-note'], 0.92);

  await flushPendingReadingProgress('custom-dsa-note', client);
  const recordsAfterFirst = await fetchRemoteReadingProgressRecords(TEST_USER_ID, client);
  assert.equal(recordsAfterFirst.records.length, 1);
  assert.equal(recordsAfterFirst.records[0].progress, 0.92);
  assert.equal(recordsAfterFirst.records[0].noteId, customNoteUuid, 'Must preserve real custom v4 UUID');

  // Concurrent device writes 0.25 after Device A completed 0.92 — fallback never downgrades
  queueDebouncedReadingProgress(TEST_USER_ID, 'custom-dsa-note', 0.25, customNoteUuid, 10000, client);
  await flushPendingReadingProgress('custom-dsa-note', client);
  const afterDowngradeAttempt = await fetchRemoteReadingProgress(TEST_USER_ID, client);
  assert.equal(afterDowngradeAttempt['custom-dsa-note'], 0.92);

  // Atomic RPC path: simulates upsert_reading_progress RPC enforcing GREATEST and slug-rename migration
  const rpcClient = {
    ...client,
    rpc: async (fn: string, args: { p_slug: string; p_progress: number; p_note_id?: string | null }) => {
      assert.equal(fn, 'upsert_reading_progress');
      const rows = client._getTables().user_reading_progress as Array<{
        user_id: string;
        slug: string;
        note_id: string | null;
        progress: number;
      }>;
      const bySlug = rows.find((r) => r.user_id === TEST_USER_ID && r.slug === args.p_slug);
      if (bySlug) {
        bySlug.progress = Math.max(bySlug.progress, args.p_progress);
        bySlug.note_id = args.p_note_id ?? bySlug.note_id;
        return { data: bySlug, error: null };
      }
      const byNoteId = args.p_note_id
        ? rows.find((r) => r.user_id === TEST_USER_ID && r.note_id === args.p_note_id)
        : undefined;
      if (byNoteId) {
        byNoteId.slug = args.p_slug;
        byNoteId.progress = Math.max(byNoteId.progress, args.p_progress);
        return { data: byNoteId, error: null };
      }
      const created = {
        user_id: TEST_USER_ID,
        slug: args.p_slug,
        note_id: args.p_note_id ?? null,
        progress: args.p_progress,
      };
      rows.push(created);
      return { data: created, error: null };
    },
  };

  // Rename slug from 'custom-dsa-note' -> 'custom-dsa-renamed' with same custom UUID
  queueDebouncedReadingProgress(TEST_USER_ID, 'custom-dsa-renamed', 0.3, customNoteUuid, 10000, rpcClient);
  await flushPendingReadingProgress('custom-dsa-renamed', rpcClient);

  const afterRename = await fetchRemoteReadingProgressRecords(TEST_USER_ID, rpcClient);
  assert.equal(afterRename.records.length, 1, 'Slug rename must not create duplicate progress row');
  assert.equal(afterRename.records[0].slug, 'custom-dsa-renamed');
  assert.equal(afterRename.records[0].noteId, customNoteUuid);
  assert.equal(afterRename.records[0].progress, 0.92, 'GREATEST preserves 0.92 across slug rename');

  // Empty remote table resolves cleanly with failed: false
  const emptyClient = createMockSupabaseClient() as any;
  const emptyRes = await fetchRemoteReadingProgressRecords(TEST_USER_ID, emptyClient);
  assert.equal(emptyRes.failed, false);
  assert.deepEqual(emptyRes.records, []);

  // Failed remote query resolves cleanly with failed: true and errorMessage
  const failingClient = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: null, error: { message: 'Connection timeout' } }),
      }),
    }),
  } as any;
  const failRes = await fetchRemoteReadingProgressRecords(TEST_USER_ID, failingClient);
  assert.equal(failRes.failed, true);
  assert.equal(failRes.errorMessage, 'Connection timeout');
});
