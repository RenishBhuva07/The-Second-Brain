/* eslint-disable @typescript-eslint/no-explicit-any */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNSYNCHRONIZED_OPS_STORAGE_KEY,
  getSyncStatusDetailsSnapshot,
  getUnsynchronizedOpsCount,
  invalidateSyncSession,
  queueFailedOperation,
  recoverPendingSynchronization,
  registerAuthErrorHandler,
  registerSessionVerifier,
  reloadUnsynchronizedQueueFromStorage,
  retryUnsynchronizedOperations,
  setActiveSyncSession,
  updateExternalPendingCount,
} from '../src/lib/supabase/personalDataService.ts';
import {
  loadPendingActivityQueue,
  upsertRemoteLearningActivityEvent,
} from '../src/lib/supabase/learningActivityService.ts';
import {
  ROADMAP_PENDING_OPS_STORAGE_KEY,
  getPendingRoadmapOps,
} from '../src/lib/supabase/roadmapService.ts';
import type { Settings } from '../src/context/SettingsContext.tsx';

const TEST_SETTINGS: Settings = {
  theme: 'dark',
  colorScheme: 'classic',
  fontSize: 'medium',
  readingWidth: 'comfortable',
  codeSize: 'medium',
  sidebarCollapsed: false,
  sidebarExpandedCategories: ['react'],
  singleKeyNavigation: true,
};

function setupMockBrowser(options?: { throwOnSetItem?: boolean }) {
  const store = new Map<string, string>();
  const listeners = new Map<string, Array<(e: unknown) => void>>();

  const localStorageMock = {
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (options?.throwOnSetItem) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };

  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: localStorageMock,
      sessionStorage: localStorageMock,
      addEventListener: (event: string, fn: (e: unknown) => void) => {
        const arr = listeners.get(event) || [];
        arr.push(fn);
        listeners.set(event, arr);
      },
      removeEventListener: (event: string, fn: (e: unknown) => void) => {
        const arr = listeners.get(event) || [];
        listeners.set(
          event,
          arr.filter((f) => f !== fn)
        );
      },
      dispatchEvent: (event: { type: string; [key: string]: unknown }) => {
        for (const fn of listeners.get(event.type) || []) {
          fn(event);
        }
        return true;
      },
    },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: localStorageMock,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true },
    configurable: true,
    writable: true,
  });

  return { store, localStorageMock, listeners };
}

function resetTestState() {
  registerAuthErrorHandler(null);
  registerSessionVerifier(null);
  updateExternalPendingCount('learning-activity', 0);
  updateExternalPendingCount('roadmaps', 0);
  invalidateSyncSession();
  reloadUnsynchronizedQueueFromStorage();
}

test('1. Automatic queue recovery after reauthentication without an online event', async () => {
  setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'react-hooks' });
  queueFailedOperation('favorite_upsert', 'owner-a', { slug: 'ts-generics' });
  assert.equal(getUnsynchronizedOpsCount(), 2);

  // Revoke session, then reauthenticate without firing any browser 'online' event
  invalidateSyncSession({ revoked: true });
  let verifierCalls = 0;
  registerSessionVerifier(async () => {
    verifierCalls += 1;
    return true;
  });

  let upserts = 0;
  const client: any = {
    from: () => ({
      upsert: async () => {
        upserts += 1;
        return { error: null };
      },
    }),
  };

  setActiveSyncSession('owner-a');
  await recoverPendingSynchronization({ client });

  assert.equal(verifierCalls, 1);
  assert.equal(upserts, 2);
  assert.equal(getUnsynchronizedOpsCount(), 0);
  assert.equal(getSyncStatusDetailsSnapshot().status, 'synced');
});

test('2. Server authorization is required before queue replay', async () => {
  setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'react-hooks' });

  let upserts = 0;
  const client: any = {
    from: () => ({
      upsert: async () => {
        upserts += 1;
        return { error: null };
      },
    }),
  };

  // Even after setActiveSyncSession, if server verifier rejects, replay must NOT execute
  registerSessionVerifier(async () => false);
  await recoverPendingSynchronization({ client });

  assert.equal(upserts, 0);
  assert.equal(getUnsynchronizedOpsCount(), 1);
});

test('3. Remote settings reconciliation drops stale queued settings before replay', async () => {
  setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  queueFailedOperation('settings_upsert', 'owner-a', {
    settings: TEST_SETTINGS,
    sidebarExpandedCategories: ['react'],
  });
  assert.equal(getUnsynchronizedOpsCount(), 1);

  const remoteNewerIso = new Date(Date.now() + 60_000).toISOString();
  let upsertCalled = false;
  const client: any = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              theme: 'light',
              color_scheme: 'arctic',
              font_size: 'large',
              reading_width: 'wide',
              code_size: 'medium',
              sidebar_collapsed: false,
              sidebar_expanded_categories: ['dsa'],
              updated_at: remoteNewerIso,
            },
            error: null,
          }),
        }),
      }),
      upsert: async () => {
        upsertCalled = true;
        return { error: null };
      },
    }),
  };

  registerSessionVerifier(async () => true);
  await recoverPendingSynchronization({ client });

  assert.equal(upsertCalled, false, 'Stale local settings must not overwrite newer remote settings');
  assert.equal(getUnsynchronizedOpsCount(), 0);
});

test('4. Automatic recovery resumes learning activity and roadmap queues', async () => {
  const { store } = setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  let failRemote = true;
  const mockClient: any = {
    from: (table: string) => {
      if (table === 'user_learning_activity_events') {
        return {
          upsert: async () =>
            failRemote ? { error: { message: 'offline' } } : { error: null },
        };
      }
      return {
        upsert: async () => ({ error: null }),
      };
    },
    rpc: async () => ({ data: { id: 'rm-1', user_id: 'owner-a', category_id: 'react', sections: [], version: 2, updated_at: new Date().toISOString() }, error: null }),
  };

  await upsertRemoteLearningActivityEvent(
    'owner-a',
    {
      id: '11111111-1111-4111-8111-111111111111',
      noteId: '22222222-2222-4222-8222-222222222222',
      slug: 'react-hooks',
      eventType: 'reading_session',
      activityDate: '2026-12-19',
      occurredAt: Date.now(),
    },
    mockClient
  );
  assert.equal(loadPendingActivityQueue('owner-a').length, 1);

  store.set(
    ROADMAP_PENDING_OPS_STORAGE_KEY,
    JSON.stringify([
      {
        id: 'rm-op-1',
        key: 'toggle:react:topic-1',
        type: 'toggle_completion',
        userId: 'owner-a',
        categoryId: 'react',
        payload: { topicId: 'topic-1', completed: true, completedAt: Date.now() },
        timestamp: Date.now(),
        retryCount: 0,
      },
    ])
  );

  failRemote = false;
  registerSessionVerifier(async () => true);
  await recoverPendingSynchronization({ client: mockClient });

  assert.equal(loadPendingActivityQueue('owner-a').length, 0);
  assert.equal(getPendingRoadmapOps('owner-a').length, 0);
});

test('5. Concurrent retry triggers use single-flight mutex and preserve ops added mid-replay', async () => {
  setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'note-1' });

  let upsertCalls = 0;
  let releaseFirstUpsert!: () => void;
  const firstUpsertGate = new Promise<void>((resolve) => {
    releaseFirstUpsert = resolve;
  });

  const client: any = {
    from: () => ({
      upsert: async () => {
        upsertCalls += 1;
        if (upsertCalls === 1) {
          await firstUpsertGate;
        }
        return { error: null };
      },
    }),
  };

  const p1 = retryUnsynchronizedOperations(client);
  const p2 = retryUnsynchronizedOperations(client);

  // Add a brand new op while p1 is in-flight
  queueFailedOperation('favorite_upsert', 'owner-a', { slug: 'note-2' });
  releaseFirstUpsert();

  await Promise.all([p1, p2]);
  // Wait a microtask for follow-up pass if scheduled
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(upsertCalls, 2, 'Each queued op must execute exactly once');
  assert.equal(getUnsynchronizedOpsCount(), 0);
});

test('6. Cross-tab storage reload and another account pending isolation', () => {
  const { store } = setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-b');

  // Simulate Tab 1 writing an op for owner-a into localStorage
  store.set(
    UNSYNCHRONIZED_OPS_STORAGE_KEY,
    JSON.stringify([
      {
        id: 'tab1-op',
        key: 'bookmark_upsert:closures',
        type: 'bookmark_upsert',
        userId: 'owner-a',
        payload: { slug: 'closures' },
        timestamp: Date.now(),
        retryCount: 0,
      },
    ])
  );

  reloadUnsynchronizedQueueFromStorage();
  assert.equal(getUnsynchronizedOpsCount(), 1);
  // Must NOT count owner-a's op in owner-b's pendingCount
  assert.equal(getSyncStatusDetailsSnapshot().pendingCount, 0);
});

test('7. Retry backoff skips ineligible ops without setting error status', async () => {
  const { store } = setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  // Pre-seed an op with retryCount=3 and recent timestamp (within 8s backoff window)
  store.set(
    UNSYNCHRONIZED_OPS_STORAGE_KEY,
    JSON.stringify([
      {
        id: 'backoff-op',
        key: 'bookmark_upsert:async-await',
        type: 'bookmark_upsert',
        userId: 'owner-a',
        payload: { slug: 'async-await' },
        timestamp: Date.now(),
        retryCount: 3,
      },
    ])
  );
  reloadUnsynchronizedQueueFromStorage();

  let upsertCalls = 0;
  const client: any = {
    from: () => ({
      upsert: async () => {
        upsertCalls += 1;
        return { error: null };
      },
    }),
  };

  await retryUnsynchronizedOperations(client);
  assert.equal(upsertCalls, 0);
  const details = getSyncStatusDetailsSnapshot();
  assert.equal(details.status, 'pending', 'Skipped backoff op must remain pending, not error');
  assert.equal(details.errorMessage, null);
});

test('8. P0002 recent_view_upsert drops only when authorized, preserves if unauthorized', async () => {
  setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  queueFailedOperation('recent_view_upsert', 'owner-a', {
    slug: 'deleted-note',
    viewedAt: Date.now(),
  });

  const p0002Client: any = {
    rpc: async () => ({ error: { code: 'P0002', message: 'note_not_found' } }),
  };

  // Case A: unauthorized verifier -> must NOT drop op
  registerSessionVerifier(async () => false);
  await retryUnsynchronizedOperations(p0002Client);
  assert.equal(getUnsynchronizedOpsCount(), 1);

  // Case B: authorized verifier -> P0002 is authoritatively obsolete, drop cleanly
  queueFailedOperation('recent_view_upsert', 'owner-a', {
    slug: 'deleted-note',
    viewedAt: Date.now(),
  });
  registerSessionVerifier(async () => true);
  await retryUnsynchronizedOperations(p0002Client);
  assert.equal(getUnsynchronizedOpsCount(), 0);
});

test('9. Reading-progress fallback respects skipQueue and prevents duplicate queue entries', async () => {
  setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  queueFailedOperation('reading_progress_upsert', 'owner-a', {
    slug: 'react-hooks',
    progress: 0.75,
  });

  const failingProgressClient: any = {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
      upsert: async () => ({ error: { message: 'network error' } }),
    }),
  };

  await retryUnsynchronizedOperations(failingProgressClient);
  assert.equal(getUnsynchronizedOpsCount(), 1, 'Must not duplicate op on fallback retry failure');
});

test('10. Session epoch change during queue replay aborts remaining ops and discards stale response', async () => {
  setupMockBrowser();
  resetTestState();
  setActiveSyncSession('owner-a');

  queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'note-1' });
  queueFailedOperation('favorite_upsert', 'owner-a', { slug: 'note-2' });

  let calls = 0;
  const client: any = {
    from: () => ({
      upsert: async () => {
        calls += 1;
        if (calls === 1) {
          // Simulate session switch mid-flight
          setActiveSyncSession('owner-b');
        }
        return { error: null };
      },
    }),
  };

  await retryUnsynchronizedOperations(client);
  assert.equal(calls, 1, 'Second op must not execute after session changed');
  assert.equal(getUnsynchronizedOpsCount(), 2, 'Stale response must not acknowledge ops after session switch');
});

test('11. Storage quota errors during queue persistence do not crash recovery', () => {
  setupMockBrowser({ throwOnSetItem: true });
  resetTestState();
  setActiveSyncSession('owner-a');

  assert.doesNotThrow(() => {
    queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'quota-test' });
  });
  assert.equal(getUnsynchronizedOpsCount(), 1);
});
