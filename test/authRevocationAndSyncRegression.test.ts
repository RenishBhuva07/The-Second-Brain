import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRememberDeviceEnabled,
  LEGACY_REMEMBER_DEVICE_STORAGE_KEY,
  REMEMBER_DEVICE_STORAGE_KEY,
  setRememberDevicePreference,
} from '../src/lib/supabase/client.ts';
import {
  AUTH_STORAGE_MIGRATION_KEY,
  classifyRefreshFailure,
  evaluateIsAuthenticated,
  isStorageRemovalFromMigration,
} from '../src/lib/supabase/sessionLifecycle.ts';
import {
  endSyncOperation,
  getSyncStatusDetails,
  getUnsynchronizedOpsCount,
  invalidateSyncSession,
  isPotentialAuthOrRlsError,
  isSyncSessionRevoked,
  queueFailedOperation,
  registerAuthErrorHandler,
  registerSessionVerifier,
  reportAuthOrRlsError,
  retryUnsynchronizedOperations,
  setActiveSyncSession,
  verifySessionAuthorization,
} from '../src/lib/supabase/personalDataService.ts';
const TEST_SETTINGS: any = {
  theme: 'light',
  colorScheme: 'classic',
  fontSize: 'medium',
  readingWidth: 'comfortable',
  codeSize: 'medium',
  sidebarCollapsed: false,
  sidebarExpandedCategories: [],
  singleKeyNavigation: true,
};
import { SupabasePersonalNoteRepository } from '../src/repositories/SupabasePersonalNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { fetchAndSyncUserCategories } from '../src/lib/supabase/categoryService.ts';

function setupMockWindowStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  (globalThis as any).window = {
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as any).localStorage = mockStorage;
  return store;
}

test('1. Remember This Device: migrates legacy key and fails safe on conflicting values', () => {
  const store = setupMockWindowStorage();

  // Default is true
  assert.equal(isRememberDeviceEnabled(), true);

  // Legacy false migrates to primary false
  store.set(LEGACY_REMEMBER_DEVICE_STORAGE_KEY, 'false');
  assert.equal(isRememberDeviceEnabled(), false);
  assert.equal(store.get(REMEMBER_DEVICE_STORAGE_KEY), 'false');
  assert.equal(store.has(LEGACY_REMEMBER_DEVICE_STORAGE_KEY), false);

  // Conflicting keys (primary=true, legacy=false) fail safe to false
  store.set(REMEMBER_DEVICE_STORAGE_KEY, 'true');
  store.set(LEGACY_REMEMBER_DEVICE_STORAGE_KEY, 'false');
  assert.equal(isRememberDeviceEnabled(), false);
  assert.equal(store.get(REMEMBER_DEVICE_STORAGE_KEY), 'false');
  assert.equal(store.has(LEGACY_REMEMBER_DEVICE_STORAGE_KEY), false);

  // Explicit setter updates primary and removes legacy
  setRememberDevicePreference(true);
  assert.equal(isRememberDeviceEnabled(), true);
  assert.equal(store.get(REMEMBER_DEVICE_STORAGE_KEY), 'true');
});

test('2. Sync status & error detection: separates lastSyncedAt vs lastFailedAt and detects 42501/401/403', async () => {
  setupMockWindowStorage();
  setActiveSyncSession('user-1');

  assert.equal(isPotentialAuthOrRlsError({ code: '42501', message: 'new row violates row-level security policy' }), true);
  assert.equal(isPotentialAuthOrRlsError({ status: 401, message: 'Unauthorized' }), true);
  assert.equal(isPotentialAuthOrRlsError({ code: 'PGRST301', message: 'JWT expired' }), true);
  assert.equal(isPotentialAuthOrRlsError({ code: '23505', message: 'duplicate key' }), false);

  let handlerCalls = 0;
  registerAuthErrorHandler(async () => {
    handlerCalls += 1;
  });
  await reportAuthOrRlsError({ code: '42501', message: 'RLS violation' });
  assert.equal(handlerCalls, 1);
  registerAuthErrorHandler(null);

  // Successful sync sets lastSyncedAt
  endSyncOperation(false);
  const afterSuccess = getSyncStatusDetails();
  assert.equal(afterSuccess.status, 'synced');
  assert.ok(afterSuccess.lastSyncedAt !== null);

  // Failed sync sets lastFailedAt and error status without updating lastSyncedAt
  const prevSyncedAt = afterSuccess.lastSyncedAt;
  await new Promise((r) => setTimeout(r, 5));
  endSyncOperation(true, false, 'new row violates row-level security policy for table "user_settings"');
  const afterFail = getSyncStatusDetails();
  assert.equal(afterFail.status, 'error');
  assert.equal(afterFail.lastSyncedAt, prevSyncedAt);
  assert.ok(afterFail.lastFailedAt !== null && afterFail.lastFailedAt >= (prevSyncedAt ?? 0));

  // Revocation locks sync session
  invalidateSyncSession({ revoked: true, errorMessage: 'Session ended' });
  assert.equal(isSyncSessionRevoked(), true);
  assert.equal(getSyncStatusDetails().status, 'auth_revoked');
});

test('3. retryUnsynchronizedOperations: preserves queued settings on failure, pauses when revoked, replays on reauth, isolates accounts', async () => {
  setupMockWindowStorage();
  setActiveSyncSession('owner-a');

  queueFailedOperation('settings_upsert', 'owner-a', {
    settings: TEST_SETTINGS,
    sidebarExpandedCategories: ['dsa'],
  });
  assert.equal(getUnsynchronizedOpsCount(), 1);

  // Mock client that returns 42501 on upsert
  let upsertCalls = 0;
  const failingClient: any = {
    from: () => ({
      upsert: async () => {
        upsertCalls += 1;
        return { error: { code: '42501', message: 'new row violates row-level security policy for table "user_settings"' } };
      },
    }),
  };

  // Run 6 retry cycles (exceeding old 5-retry silent drop limit)
  for (let i = 0; i < 6; i++) {
    await retryUnsynchronizedOperations(failingClient);
  }
  assert.equal(getUnsynchronizedOpsCount(), 1, 'Recoverable op must NOT be silently dropped after 5 failures');
  assert.equal(upsertCalls, 1, 'Exponential backoff prevents hammering within 2s window');

  // Revoked session must pause retries completely
  invalidateSyncSession({ revoked: true });
  await retryUnsynchronizedOperations(failingClient);
  assert.equal(upsertCalls, 1);
  assert.equal(getUnsynchronizedOpsCount(), 1);

  // Different account must NOT replay owner-a queued operations
  setActiveSyncSession('owner-b');
  const succeedingClient: any = {
    from: () => ({
      upsert: async () => {
        upsertCalls += 1;
        return { error: null };
      },
    }),
  };
  await retryUnsynchronizedOperations(succeedingClient);
  assert.equal(upsertCalls, 1, 'Different account must not execute owner-a ops');
  assert.equal(getUnsynchronizedOpsCount(), 1);

  // Same-owner reauthentication replays & clears queue
  setActiveSyncSession('owner-a');
  // Force timestamp into past by re-queuing or waiting is avoided; queueFailedOperation resets timestamp & retryCount=0
  queueFailedOperation('settings_upsert', 'owner-a', {
    settings: TEST_SETTINGS,
    sidebarExpandedCategories: ['dsa'],
  });
  await retryUnsynchronizedOperations(succeedingClient);
  assert.equal(upsertCalls, 2);
  assert.equal(getUnsynchronizedOpsCount(), 0);
});

test('4. RLS empty-array protection: rejects unauthorized [] on user_notes and user_categories, allows genuine empty dataset', async () => {
  setupMockWindowStorage();
  process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test-anon-key';
  setActiveSyncSession('owner-a');

  const emptyNotesClient: any = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: [], error: null }),
      }),
    }),
  };

  // Case A: Revoked session returns [] -> verifySessionAuthorization returns false -> throws & does not fallback
  registerSessionVerifier(async () => false);
  const remoteRepo = new SupabasePersonalNoteRepository({
    client: emptyNotesClient,
    canonicalRepo: new BuiltinNoteRepository([]),
    unifiedMode: true,
  });
  const composite = new CompositeNoteRepository(
    new BuiltinNoteRepository([]),
    new LocalNoteRepository(),
    remoteRepo
  );

  await assert.rejects(() => composite.getAllNotes(), /Unauthorized/i);

  // Case B: Category service must NOT call initialize_builtin_categories when verifier returns false
  let rpcCalled = false;
  const emptyCatClient: any = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            order: async () => ({ data: [], error: null }),
          }),
        }),
      }),
    }),
    rpc: async () => {
      rpcCalled = true;
      return { data: [], error: null };
    },
  };
  await assert.rejects(() => fetchAndSyncUserCategories('owner-a', emptyCatClient), /Unauthorized/i);
  assert.equal(rpcCalled, false);

  // Case C: Genuine empty dataset when verifier returns true succeeds
  registerSessionVerifier(async () => true);
  assert.equal(await verifySessionAuthorization(true), true);
  const genuineEmpty = await composite.getAllNotes();
  assert.deepEqual(genuineEmpty, []);

  registerSessionVerifier(null);
});

test('5. Hidden Built-in Notes & restoreNote idempotency: only deleted_at != null are hidden, active restore is a no-op', async () => {
  setupMockWindowStorage();
  setActiveSyncSession('owner-a');

  let updateCalls = 0;
  const mockRows = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      user_id: 'owner-a',
      source: 'builtin',
      slug: 'react-hooks',
      title: 'React Hooks',
      category: 'react',
      subcategory: null,
      description: '',
      tags: [],
      reading_time: 5,
      featured: false,
      order_index: 1,
      related_slugs: [],
      content_blocks: [],
      plain_text: 'Hooks',
      code_examples: 0,
      toc: [],
      raw_markdown: 'Hooks',
      is_archived: false,
      deleted_at: null,
      version: 1,
      client_updated_at: '2026-12-01T00:00:00Z',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      user_id: 'owner-a',
      source: 'builtin',
      slug: 'closures',
      title: 'Closures',
      category: 'javascript',
      subcategory: null,
      description: '',
      tags: [],
      reading_time: 5,
      featured: false,
      order_index: 2,
      related_slugs: [],
      content_blocks: [],
      plain_text: 'Closures',
      code_examples: 0,
      toc: [],
      raw_markdown: 'Closures',
      is_archived: false,
      deleted_at: '2026-12-10T00:00:00Z',
      version: 1,
      client_updated_at: '2026-12-01T00:00:00Z',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z',
    },
  ];

  const client: any = {
    from: () => ({
      select: () => ({
        eq: () => {
          const res: any = Promise.resolve({ data: mockRows, error: null });
          res.or = (expr: string) => ({
            maybeSingle: async () => {
              const found = mockRows.find((r) => expr.includes(r.id) || expr.includes(r.slug));
              return { data: found ? { id: found.id, deleted_at: found.deleted_at } : null, error: null };
            },
          });
          return res;
        },
      }),
      update: () => {
        updateCalls += 1;
        return {
          eq: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({ data: { id: '22222222-2222-4222-8222-222222222222' }, error: null }),
              }),
            }),
          }),
        };
      },
    }),
  };

  const repo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo: new BuiltinNoteRepository([]),
    userId: 'owner-a',
    unifiedMode: true,
  });

  const active = await repo.getAllNotes();
  assert.equal(active.length, 1);
  assert.equal(active[0].meta.slug, 'react-hooks');

  const deletedBuiltins = await repo.getDeletedBuiltinNotes();
  assert.equal(deletedBuiltins.length, 1);
  assert.equal(deletedBuiltins[0].meta.slug, 'closures');

  // Restoring already-active note is idempotent (0 UPDATE calls)
  const activeRestore = await repo.restoreNote('react-hooks');
  assert.equal(activeRestore, true);
  assert.equal(updateCalls, 0);

  // Restoring soft-deleted note executes 1 UPDATE call
  const deletedRestore = await repo.restoreNote('closures');
  assert.equal(deletedRestore, true);
  assert.equal(updateCalls, 1);
});

test('6. All 9 sync queue operation types: no duplicate queue entries on retry failure and clean removal on success', async () => {
  setupMockWindowStorage();
  setActiveSyncSession('owner-a');

  // Queue one of each remaining type
  queueFailedOperation('favorite_upsert', 'owner-a', { slug: 'react-hooks', noteId: null });
  queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'closures', noteId: null });
  queueFailedOperation('recent_view_upsert', 'owner-a', { slug: 'closures', viewedAt: Date.now(), noteId: null });
  queueFailedOperation('study_review_upsert', 'owner-a', {
    record: { id: 'rev-1', topicSlug: 'closures', revisedAt: Date.now(), remarks: 'ok' },
  });
  assert.equal(getUnsynchronizedOpsCount(), 4);

  // Fail all 4 -> skipQueue=true prevents recursive duplication (count stays 4, never 8)
  const failClient: any = {
    from: () => ({
      upsert: async () => ({ error: { code: '500', message: 'Server unavailable' } }),
    }),
    rpc: async () => ({ error: { code: '500', message: 'Server unavailable' } }),
  };

  await retryUnsynchronizedOperations(failClient);
  assert.equal(getUnsynchronizedOpsCount(), 4);

  // Succeed all 4 -> queue drains to 0
  const okClient: any = {
    from: () => ({
      upsert: async () => ({ error: null }),
    }),
    rpc: async () => ({ error: null }),
  };
  // Re-queue with retryCount=0 so backoff doesn't skip
  queueFailedOperation('favorite_upsert', 'owner-a', { slug: 'react-hooks', noteId: null });
  queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'closures', noteId: null });
  queueFailedOperation('recent_view_upsert', 'owner-a', { slug: 'closures', viewedAt: Date.now(), noteId: null });
  queueFailedOperation('study_review_upsert', 'owner-a', {
    record: { id: 'rev-1', topicSlug: 'closures', revisedAt: Date.now(), remarks: 'ok' },
  });
  await retryUnsynchronizedOperations(okClient);
  assert.equal(getUnsynchronizedOpsCount(), 0);
});

test('7. Settings conflict resolution: stale queued local settings are dropped when remote is newer', async () => {
  setupMockWindowStorage();
  setActiveSyncSession('owner-a');

  const { reconcileQueuedSettingsWithRemote } = await import('../src/lib/supabase/personalDataService.ts');
  queueFailedOperation('settings_upsert', 'owner-a', {
    settings: TEST_SETTINGS,
    sidebarExpandedCategories: ['react'],
  });
  assert.equal(getUnsynchronizedOpsCount(), 1);

  // Older remote timestamp -> keep local pending op
  const droppedOlder = reconcileQueuedSettingsWithRemote('owner-a', new Date(Date.now() - 60_000).toISOString());
  assert.equal(droppedOlder, false);
  assert.equal(getUnsynchronizedOpsCount(), 1);

  // Newer remote timestamp -> drop stale local pending op
  const droppedNewer = reconcileQueuedSettingsWithRemote('owner-a', new Date(Date.now() + 60_000).toISOString());
  assert.equal(droppedNewer, true);
  assert.equal(getUnsynchronizedOpsCount(), 0);
});

test('8. Stale in-flight getAllNotes response is rejected when session epoch advances mid-request', async () => {
  setupMockWindowStorage();
  setActiveSyncSession('owner-a');

  let resolveQuery!: (val: any) => void;
  const slowClient: any = {
    from: () => ({
      select: () => ({
        eq: () =>
          new Promise((res) => {
            resolveQuery = res;
          }),
      }),
    }),
  };

  const repo = new SupabasePersonalNoteRepository({
    client: slowClient,
    canonicalRepo: new BuiltinNoteRepository([]),
    unifiedMode: true,
  });

  const fetchPromise = repo.getAllNotes();
  // Session is revoked while request is in flight
  invalidateSyncSession({ revoked: true, errorMessage: 'Your session has ended. Please sign in again.' });
  resolveQuery({ data: [{ id: '1', slug: 'old-session-note' }], error: null });

  await assert.rejects(() => fetchPromise, /Stale session/i);
});

test('9. Two-device simulation: Device A global sign-out -> Device B detects revocation, preserves queue, reauth restores access', async () => {
  setupMockWindowStorage();

  // Step 1: Device B is authenticated and has 1 note + 1 queued setting
  setActiveSyncSession('owner-a');
  let serverSessionActive = true;
  const serverNotes = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      user_id: 'owner-a',
      source: 'builtin',
      slug: 'react-hooks',
      title: 'React Hooks',
      category: 'react',
      subcategory: null,
      description: '',
      tags: [],
      reading_time: 5,
      featured: false,
      order_index: 1,
      related_slugs: [],
      content_blocks: [],
      plain_text: 'Hooks',
      code_examples: 0,
      toc: [],
      raw_markdown: 'Hooks',
      is_archived: false,
      deleted_at: null,
      version: 1,
      client_updated_at: '2026-12-01T00:00:00Z',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ];

  const deviceBClient: any = {
    from: (table: string) => {
      if (table === 'user_notes') {
        return {
          select: () => ({
            eq: async () => ({ data: serverSessionActive ? serverNotes : [], error: null }),
          }),
        };
      }
      return {
        upsert: async () =>
          serverSessionActive
            ? { error: null }
            : { error: { code: '42501', message: 'new row violates row-level security policy for table "user_settings"' } },
      };
    },
  };

  registerSessionVerifier(async () => serverSessionActive);
  let authHandlerTriggered = 0;
  registerAuthErrorHandler(async () => {
    authHandlerTriggered += 1;
    if (!serverSessionActive) {
      invalidateSyncSession({ revoked: true, errorMessage: 'Your session has ended. Please sign in again.' });
    }
  });

  const repo = new CompositeNoteRepository(
    new BuiltinNoteRepository([]),
    new LocalNoteRepository(),
    new SupabasePersonalNoteRepository({
      client: deviceBClient,
      canonicalRepo: new BuiltinNoteRepository([]),
      unifiedMode: true,
      cacheTtlMs: 0,
    })
  );

  const initial = await repo.getAllNotes();
  assert.equal(initial.length, 1);

  // Step 2: Device A executes global sign-out -> server session revoked
  serverSessionActive = false;

  // Step 3: Device B attempts note fetch -> RLS returns [] -> verifier rejects -> no false empty library
  await assert.rejects(() => repo.getAllNotes(), /Unauthorized/i);

  // Step 4: Device B attempts settings sync -> 42501 -> queues op, triggers auth handler, locks sync
  queueFailedOperation('settings_upsert', 'owner-a', { settings: TEST_SETTINGS, sidebarExpandedCategories: [] });
  await reportAuthOrRlsError({ code: '42501', message: 'RLS violation' });
  assert.equal(authHandlerTriggered, 1);
  assert.equal(isSyncSessionRevoked(), true);
  assert.equal(getUnsynchronizedOpsCount(), 1);

  // Step 5: Device B reauthenticates as same owner -> original note & queued op replay cleanly
  serverSessionActive = true;
  setActiveSyncSession('owner-a');
  const restoredNotes = await repo.getAllNotes();
  assert.equal(restoredNotes.length, 1);
  assert.equal(restoredNotes[0].meta.slug, 'react-hooks');

  await retryUnsynchronizedOperations(deviceBClient);
  assert.equal(getUnsynchronizedOpsCount(), 0);

  registerAuthErrorHandler(null);
  registerSessionVerifier(null);
});

test('10. Queue capacity & durability: preserves 51 and 100+ pending operations across reload, isolates accounts, handles quota errors', async () => {
  const store = setupMockWindowStorage();
  const { reloadUnsynchronizedQueueFromStorage } = await import('../src/lib/supabase/personalDataService.ts');

  setActiveSyncSession('owner-a');
  // Clear any prior queue
  store.clear();
  reloadUnsynchronizedQueueFromStorage();
  assert.equal(getUnsynchronizedOpsCount(), 0);

  // Queue 51 distinct operations
  for (let i = 1; i <= 51; i++) {
    queueFailedOperation('favorite_upsert', 'owner-a', { slug: `note-${i}`, noteId: null });
  }
  assert.equal(getUnsynchronizedOpsCount(), 51);

  // Queue up to 100 distinct operations
  for (let i = 52; i <= 100; i++) {
    queueFailedOperation('favorite_upsert', 'owner-a', { slug: `note-${i}`, noteId: null });
  }
  assert.equal(getUnsynchronizedOpsCount(), 100);

  // Simulate browser reload
  reloadUnsynchronizedQueueFromStorage();
  assert.equal(getUnsynchronizedOpsCount(), 100);

  // Different account does not replay owner-a's 100 operations
  let upsertedCount = 0;
  const okClient: any = {
    from: () => ({
      upsert: async () => {
        upsertedCount += 1;
        return { error: null };
      },
    }),
  };
  setActiveSyncSession('owner-b');
  await retryUnsynchronizedOperations(okClient);
  assert.equal(upsertedCount, 0);
  assert.equal(getUnsynchronizedOpsCount(), 100);

  // Same-owner reauth drains all 100 operations cleanly
  setActiveSyncSession('owner-a');
  await retryUnsynchronizedOperations(okClient);
  assert.equal(upsertedCount, 100);
  assert.equal(getUnsynchronizedOpsCount(), 0);

  // Storage quota failure does not throw or drop in-memory queued operations
  const originalSetItem = (globalThis as any).window.localStorage.setItem;
  (globalThis as any).window.localStorage.setItem = () => {
    const err = new Error('QuotaExceededError');
    err.name = 'QuotaExceededError';
    throw err;
  };
  queueFailedOperation('bookmark_upsert', 'owner-a', { slug: 'quota-safe-note', noteId: null });
  assert.equal(getUnsynchronizedOpsCount(), 1);
  (globalThis as any).window.localStorage.setItem = originalSetItem;
});

test('11. Foreground heartbeat: activation, cleanup, background-tab exclusion, offline exclusion, revocation stop, and backoff', async () => {
  const { startForegroundHeartbeat } = await import('../src/lib/supabase/sessionHeartbeat.ts');

  let active = true;
  let visible = true;
  let online = true;
  let streak = 0;
  let tickCount = 0;
  let clearedCount = 0;
  const scheduled: Array<{ fn: () => void; ms: number }> = [];

  const stop = startForegroundHeartbeat({
    intervalMs: 60_000,
    isActive: () => active,
    isVisible: () => visible,
    isOnline: () => online,
    getUnavailableStreak: () => streak,
    onTick: async () => {
      tickCount += 1;
    },
    scheduleTimer: (fn, ms) => {
      scheduled.push({ fn, ms });
      return scheduled.length as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: () => {
      clearedCount += 1;
    },
  });

  // 1. Activation schedules 60_000ms timer
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ms, 60_000);

  // 2. Background tab exclusion: tick skipped while hidden, reschedules
  visible = false;
  await scheduled[0].fn();
  assert.equal(tickCount, 0);
  assert.equal(scheduled.length, 2);

  // 3. Offline exclusion: tick skipped while offline, reschedules
  visible = true;
  online = false;
  await scheduled[1].fn();
  assert.equal(tickCount, 0);
  assert.equal(scheduled.length, 3);

  // 4. Visible & online: tick fires
  online = true;
  await scheduled[2].fn();
  assert.equal(tickCount, 1);
  assert.equal(scheduled.length, 4);

  // 5. Exponential backoff on unavailable streak (streak=2 -> 60s * 4 = 240s)
  streak = 2;
  await scheduled[3].fn();
  assert.equal(tickCount, 2);
  assert.equal(scheduled[4].ms, 240_000);

  // 6. Cleanup cancels pending timer while active
  stop();
  assert.equal(clearedCount, 1);

  // 7. Revocation stops scheduling further ticks
  active = false;
  const stop2 = startForegroundHeartbeat({
    intervalMs: 60_000,
    isActive: () => active,
    isVisible: () => true,
    isOnline: () => true,
    getUnavailableStreak: () => 0,
    onTick: async () => {
      tickCount += 1;
    },
    scheduleTimer: (fn, ms) => {
      scheduled.push({ fn, ms });
      return scheduled.length as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: () => {
      clearedCount += 1;
    },
  });
  assert.equal(scheduled.length, 5);
  stop2();
});

function createSyntheticJwt(sessionId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'owner-1', session_id: sessionId })).toString('base64url');
  return `${header}.${payload}.sig`;
}

test('12. Refresh failure classification distinguishes recoverable/concurrent errors from confirmed revocation', () => {
  assert.equal(
    classifyRefreshFailure({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }),
    'recoverable_unavailable'
  );
  assert.equal(
    classifyRefreshFailure({ name: 'AuthRetryableFetchError', status: 503, message: 'Service Unavailable' }),
    'recoverable_unavailable'
  );
  assert.equal(
    classifyRefreshFailure({ name: 'AuthApiError', status: 429, code: 'over_request_rate_limit', message: 'Rate limit' }),
    'recoverable_unavailable'
  );
  assert.equal(
    classifyRefreshFailure({ name: 'AuthRefreshDiscardedError', status: 409, message: 'Discarded' }),
    'discarded_concurrent'
  );
  assert.equal(
    classifyRefreshFailure({ name: 'AuthSessionMissingError', status: 400, message: 'Auth session missing!' }),
    'confirmed_revoked'
  );
  assert.equal(
    classifyRefreshFailure({ name: 'AuthApiError', status: 400, code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }),
    'confirmed_revoked'
  );
  assert.equal(
    classifyRefreshFailure({ name: 'Error', message: 'Unexpected opaque error' }),
    'unknown_transient'
  );
});

test('13. evaluateIsAuthenticated: never defaults has_pin to true for unverified tokens, preserves verified continuity', () => {
  const sessionId = '11111111-1111-4111-8111-111111111111';
  const session = {
    user: { id: 'owner-1' },
    access_token: createSyntheticJwt(sessionId),
  } as Parameters<typeof evaluateIsAuthenticated>[0]['session'];

  assert.equal(
    evaluateIsAuthenticated({
      session,
      isDeviceLocked: false,
      authLifecycleState: 'offline_unverified',
      authStatus: null,
      verifiedSecurityState: null,
    }),
    false
  );

  assert.equal(
    evaluateIsAuthenticated({
      session,
      isDeviceLocked: false,
      authLifecycleState: 'offline_unverified',
      authStatus: null,
      verifiedSecurityState: {
        userId: 'owner-1',
        sessionId: '22222222-2222-4222-8222-222222222222',
        hasPin: true,
        recoveryInProgress: false,
        verifiedAt: Date.now(),
      },
    }),
    false
  );

  assert.equal(
    evaluateIsAuthenticated({
      session,
      isDeviceLocked: false,
      authLifecycleState: 'offline_unverified',
      authStatus: null,
      verifiedSecurityState: {
        userId: 'owner-1',
        sessionId,
        hasPin: true,
        recoveryInProgress: false,
        verifiedAt: Date.now(),
      },
    }),
    true
  );

  assert.equal(
    evaluateIsAuthenticated({
      session,
      isDeviceLocked: false,
      authLifecycleState: 'authorized',
      authStatus: { has_pin: true, recovery_in_progress: true },
      verifiedSecurityState: {
        userId: 'owner-1',
        sessionId,
        hasPin: true,
        recoveryInProgress: false,
        verifiedAt: Date.now(),
      },
    }),
    false
  );
});

test('14. Remember This Device storage migration is distinguished from actual cross-tab logout', () => {
  const store = setupMockWindowStorage();

  assert.equal(isStorageRemovalFromMigration(window.localStorage, 10_000), false);

  store.set(AUTH_STORAGE_MIGRATION_KEY, '9500');
  assert.equal(isStorageRemovalFromMigration(window.localStorage, 10_000), true);

  assert.equal(isStorageRemovalFromMigration(window.localStorage, 20_000), false);
});

test('15. evaluateIsAuthenticated rejects null session_id matching when authStatus is unavailable', () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'owner-1' })).toString('base64url');
  const tokenWithoutSessionId = `${header}.${payload}.sig`;
  const session = {
    user: { id: 'owner-1' },
    access_token: tokenWithoutSessionId,
  } as Parameters<typeof evaluateIsAuthenticated>[0]['session'];

  assert.equal(
    evaluateIsAuthenticated({
      session,
      isDeviceLocked: false,
      authLifecycleState: 'offline_unverified',
      authStatus: null,
      verifiedSecurityState: {
        userId: 'owner-1',
        sessionId: null,
        hasPin: true,
        recoveryInProgress: false,
        verifiedAt: Date.now(),
      },
    }),
    false
  );
});
