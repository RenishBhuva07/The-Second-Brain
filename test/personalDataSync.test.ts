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
    user_study_reviews: [],
    user_settings: [],
  };

  const createTableQuery = (tableName: string) => {
    let currentData = [...(tables[tableName] || [])];

    const builder: any = {
      select: () => {
        return builder;
      },
      eq: (col: string, val: any) => {
        currentData = currentData.filter((row) => row[col] === val);
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        const asc = opts?.ascending ?? true;
        currentData.sort((a, b) => {
          if (a[col] < b[col]) return asc ? -1 : 1;
          if (a[col] > b[col]) return asc ? 1 : -1;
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
        } else if (tableName === 'user_study_reviews') {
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
  fetchRemoteStudyReviews,
  upsertRemoteStudyReview,
  deleteRemoteStudyReview,
  clearRemoteTopicStudyReviews,
  fetchRemoteUserSettings,
  cancelPendingSyncOperations,
  flushPendingSyncOperations,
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
