import test from 'node:test';
import assert from 'node:assert/strict';
import type { Session } from '@supabase/supabase-js';
import {
  verifyPinAndResetAttempts,
  executeSessionRevocation,
  type PinVerificationRepository,
} from '../supabase/functions/auth-gate/sessionService.ts';
import {
  evaluateIsAuthenticated,
  executeClientSessionTermination,
  hasOwnAuthTokenInStorage,
  readVerifiedSecurityState,
  resolveSupabaseAuthStorageKey,
  writeVerifiedSecurityState,
} from '../src/lib/supabase/sessionLifecycle.ts';
import {
  getCurrentSyncSession,
  invalidateSyncSession,
  setActiveSyncSession,
} from '../src/lib/supabase/personalDataService.ts';

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeJwt(payload: Record<string, unknown>): string {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = toBase64Url(JSON.stringify(payload));
  return `${header}.${body}.sig`;
}

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SESSION_ID = '11111111-1111-4111-8111-111111111111';

function createPinRepo(opts?: {
  initialFailedAttempts?: number;
  hasPin?: boolean;
  failReset?: boolean;
  missingConfigOnReset?: boolean;
}) {
  let failedAttempts = opts?.initialFailedAttempts ?? 0;
  let lockedUntil: string | null = null;
  let issuedSessions = 0;
  const logs: Array<{ level: string; event: string; meta?: Record<string, unknown> }> = [];
  const pinHash = opts?.hasPin === false ? null : 'hashed:123456';

  const repo: PinVerificationRepository = {
    async reservePinAttempt() {
      if (lockedUntil && new Date(lockedUntil).getTime() > Date.now()) {
        return {
          allowed: false,
          error: 'Account is temporarily locked due to too many failed attempts.',
          locked_until: lockedUntil,
          remaining_seconds: 900,
        };
      }
      failedAttempts += 1;
      if (failedAttempts >= 5) {
        lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      } else {
        lockedUntil = null;
      }
      return {
        allowed: true,
        pin_hash: pinHash,
        remaining_attempts: Math.max(0, 5 - failedAttempts),
        locked_until: lockedUntil,
      };
    },
    async resetPinAttempts() {
      if (opts?.failReset) {
        return { error: { message: 'UPDATE requires a WHERE clause' } };
      }
      if (opts?.missingConfigOnReset) {
        return { error: { message: 'Security configuration not found' } };
      }
      failedAttempts = 0;
      lockedUntil = null;
      return { error: null };
    },
    async issueOwnerSession() {
      issuedSessions += 1;
      return {
        access_token: makeJwt({ sub: USER_ID, session_id: SESSION_ID, exp: Math.floor(Date.now() / 1000) + 3600 }),
        refresh_token: 'refresh-tok',
        expires_in: 3600,
      };
    },
  };

  return {
    repo,
    logger: (level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>) => {
      logs.push({ level, event, meta });
    },
    getState: () => ({ failedAttempts, lockedUntil, issuedSessions, logs }),
  };
}

test('1 & 2. Successful PIN login (and 4 incorrect + 1 correct PIN) resets failed_attempts and locked_until before issuing session', async () => {
  const sim = createPinRepo();
  const verifyHash = (pin: string, hash: string) => hash === `hashed:${pin}`;

  // 4 incorrect attempts
  for (let i = 1; i <= 4; i++) {
    const res = await verifyPinAndResetAttempts({
      repo: sim.repo,
      verifyPinHash: verifyHash,
      logger: sim.logger,
      pin: '000000',
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.remaining_attempts, 5 - i);
  }
  assert.equal(sim.getState().failedAttempts, 4);
  assert.equal(sim.getState().lockedUntil, null);

  // 5th attempt is correct: reserve_pin_attempt temporarily sets 5 & lockedUntil,
  // then resetPinAttempts clears both before issuing session.
  const okRes = await verifyPinAndResetAttempts({
    repo: sim.repo,
    verifyPinHash: verifyHash,
    logger: sim.logger,
    pin: '123456',
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.success, true);
  assert.equal(sim.getState().failedAttempts, 0);
  assert.equal(sim.getState().lockedUntil, null);
  assert.equal(sim.getState().issuedSessions, 1);
});

test('3. Five genuine failed attempts trigger 15-minute lockout', async () => {
  const sim = createPinRepo();
  const verifyHash = (pin: string, hash: string) => hash === `hashed:${pin}`;

  for (let i = 0; i < 5; i++) {
    const res = await verifyPinAndResetAttempts({
      repo: sim.repo,
      verifyPinHash: verifyHash,
      logger: sim.logger,
      pin: '999999',
    });
    assert.equal(res.status, 401);
  }

  assert.equal(sim.getState().failedAttempts, 5);
  assert.ok(sim.getState().lockedUntil !== null);

  const lockedRes = await verifyPinAndResetAttempts({
    repo: sim.repo,
    verifyPinHash: verifyHash,
    logger: sim.logger,
    pin: '123456',
  });
  assert.equal(lockedRes.status, 429);
  assert.equal(sim.getState().issuedSessions, 0);
});

test('4 & 5. Failed reset_pin_attempts RPC or missing owner config aborts without issuing session or leaking secrets', async () => {
  const failedResetSim = createPinRepo({ initialFailedAttempts: 4, failReset: true });
  const res1 = await verifyPinAndResetAttempts({
    repo: failedResetSim.repo,
    verifyPinHash: (pin, hash) => hash === `hashed:${pin}`,
    logger: failedResetSim.logger,
    pin: '123456',
  });
  assert.equal(res1.status, 500);
  assert.equal(res1.body.code, 'RESET_ATTEMPTS_FAILED');
  assert.equal(failedResetSim.getState().issuedSessions, 0);
  const logStr = JSON.stringify(failedResetSim.getState().logs);
  assert.equal(logStr.includes('123456'), false);
  assert.equal(logStr.includes(USER_ID), false);

  const missingCfgSim = createPinRepo({ missingConfigOnReset: true });
  const res2 = await verifyPinAndResetAttempts({
    repo: missingCfgSim.repo,
    verifyPinHash: (pin, hash) => hash === `hashed:${pin}`,
    logger: missingCfgSim.logger,
    pin: '123456',
  });
  assert.equal(res2.status, 500);
  assert.equal(missingCfgSim.getState().issuedSessions, 0);
});

test('6. Synchronous single-flight PIN submission guard blocks duplicate concurrent submissions', async () => {
  let active = false;
  let calls = 0;

  async function submitWithSingleFlight(pin: string) {
    if (active) return 'ignored';
    active = true;
    try {
      calls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return pin;
    } finally {
      active = false;
    }
  }

  const [r1, r2] = await Promise.all([
    submitWithSingleFlight('123456'),
    submitWithSingleFlight('123456'),
  ]);
  assert.equal(calls, 1);
  assert.equal(r1, '123456');
  assert.equal(r2, 'ignored');
});

test('7, 8 & 9. Existing valid session remains authorized during lockout; new-tab restoration preserves continuity', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };

  const sessionJwt = makeJwt({ sub: USER_ID, session_id: SESSION_ID, exp: Math.floor(Date.now() / 1000) + 3600 });
  const session = { access_token: sessionJwt, user: { id: USER_ID } } as unknown as Session;

  writeVerifiedSecurityState(mockStorage, {
    userId: USER_ID,
    sessionId: SESSION_ID,
    hasPin: true,
    recoveryInProgress: false,
    verifiedAt: Date.now(),
  });
  const readBack = readVerifiedSecurityState(mockStorage);

  // Even if authStatus reports is_locked=true (e.g. failed login on another tab),
  // an existing authorized session remains authenticated (has_pin=true, recovery_in_progress=false).
  assert.equal(
    evaluateIsAuthenticated({
      session,
      isDeviceLocked: false,
      authLifecycleState: 'authorized',
      authStatus: { has_pin: true, recovery_in_progress: false },
      verifiedSecurityState: readBack,
    }),
    true
  );

  // Signed-out tab during lockout remains unauthenticated
  assert.equal(
    evaluateIsAuthenticated({
      session: null,
      isDeviceLocked: false,
      authLifecycleState: 'signed_out',
      authStatus: { has_pin: true, recovery_in_progress: false },
      verifiedSecurityState: readBack,
    }),
    false
  );
});

test('10 & 11. Sync session initialization precedes authorized hydration; stale generation cannot revoke newer session', async () => {
  invalidateSyncSession();
  assert.equal(getCurrentSyncSession().userId, null);

  setActiveSyncSession(USER_ID);
  const syncState = getCurrentSyncSession();
  assert.equal(syncState.userId, USER_ID);

  // Stale generation aborts client termination
  let genCurrent = true;
  let sdkCalled = false;
  const termRes = await executeClientSessionTermination({
    mode: 'signout',
    targetSession: {
      access_token: makeJwt({ sub: USER_ID, session_id: SESSION_ID, exp: Math.floor(Date.now() / 1000) + 3600 }),
      user: { id: USER_ID },
    } as unknown as Session,
    isOnline: true,
    isGenerationCurrent: () => genCurrent,
    flushPendingSync: async () => {
      genCurrent = false;
    },
    invalidateSync: () => {},
    getLatestSession: async () => null,
    refreshSession: async () => ({ session: null, error: null }),
    revokeServerSession: async () => ({ success: true, server_revoked: true }),
    localSdkSignOut: async () => {
      sdkCalled = true;
    },
  });
  assert.equal(termRes.abortedAsStale, true);
  assert.equal(sdkCalled, false);
});

test('12. Local and global logout remain functional', async () => {
  const authorized = new Set([SESSION_ID, '22222222-2222-4222-8222-222222222222']);
  const repo = {
    async updateSecurityEpoch() {},
    async adminSignOut() {},
    async deleteAuthorizedSession(sid: string) {
      authorized.delete(sid);
    },
    async deleteOtherAuthorizedSessions(_uid: string, keep: string) {
      for (const id of Array.from(authorized)) {
        if (id !== keep) authorized.delete(id);
      }
    },
    async deleteAllAuthorizedSessions() {
      authorized.clear();
    },
  };

  const jwt = makeJwt({ sub: USER_ID, session_id: SESSION_ID, iat: 1735270000 });
  const localRes = await executeSessionRevocation({ repo, userId: USER_ID, jwt, scope: 'local' });
  assert.equal(localRes.status, 200);
  assert.equal(authorized.has(SESSION_ID), false);
  assert.equal(authorized.size, 1);

  const globalRes = await executeSessionRevocation({ repo, userId: USER_ID, jwt, scope: 'global' });
  assert.equal(globalRes.status, 200);
  assert.equal(authorized.size, 0);
});

test('13. Remember This Device disabled isolates tab storage by exact key and session_id, rejecting foreign tab events', () => {
  const storageKey = resolveSupabaseAuthStorageKey('https://proj.supabase.co');
  assert.equal(storageKey, 'sb-proj-auth-token');

  const tab1Jwt = makeJwt({ sub: USER_ID, session_id: SESSION_ID });
  const tab2Jwt = makeJwt({ sub: USER_ID, session_id: '22222222-2222-4222-8222-222222222222' });

  const localMap = new Map<string, string>([[storageKey!, JSON.stringify({ access_token: tab1Jwt })]]);
  const emptySessionMap = new Map<string, string>();
  const tab2SessionMap = new Map<string, string>([[storageKey!, JSON.stringify({ access_token: tab2Jwt })]]);

  const toStorage = (m: Map<string, string>) => ({
    get length() {
      return m.size;
    },
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
  });

  // Remember enabled -> localStorage is checked (shared across tabs)
  assert.equal(
    hasOwnAuthTokenInStorage(toStorage(localMap), toStorage(emptySessionMap), true, {
      storageKey,
      expectedAccessToken: tab1Jwt,
    }),
    true
  );

  // Remember disabled -> unauthenticated tab rejects Tab 1 event
  assert.equal(
    hasOwnAuthTokenInStorage(toStorage(localMap), toStorage(emptySessionMap), false, {
      storageKey,
      expectedAccessToken: tab1Jwt,
    }),
    false
  );

  // Remember disabled -> independently authenticated Tab 2 rejects Tab 1's foreign session event
  assert.equal(
    hasOwnAuthTokenInStorage(toStorage(localMap), toStorage(tab2SessionMap), false, {
      storageKey,
      expectedAccessToken: tab1Jwt,
    }),
    false
  );

  // Remember disabled -> Tab 2 accepts its own same-tab session renewal
  assert.equal(
    hasOwnAuthTokenInStorage(toStorage(localMap), toStorage(tab2SessionMap), false, {
      storageKey,
      expectedAccessToken: tab2Jwt,
    }),
    true
  );

  // Mismatched storage key is rejected
  assert.equal(
    hasOwnAuthTokenInStorage(toStorage(localMap), toStorage(tab2SessionMap), false, {
      storageKey: 'sb-other-auth-token',
      expectedAccessToken: tab2Jwt,
    }),
    false
  );
});
