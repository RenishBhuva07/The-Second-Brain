import test from 'node:test';
import assert from 'node:assert/strict';
import type { Session } from '@supabase/supabase-js';
import {
  cleanupPinChangeSessions,
  decodeJwtPayload,
  executeSessionRevocation,
  extractValidatedJwtClaims,
  type SessionRevocationRepository,
} from '../supabase/functions/auth-gate/sessionService.ts';
import {
  executeClientSessionTermination,
  isJwtExpiredOrExpiring,
} from '../src/lib/supabase/sessionLifecycle.ts';
import { logDiagnostic } from '../src/lib/diagnosticLogger.ts';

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

const SESSION_A = '11111111-1111-4111-8111-111111111111';
const SESSION_B = '22222222-2222-4222-8222-222222222222';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function createMockRepo(initialSessions: Array<{ session_id: string; user_id: string }>) {
  const authorized = new Map(initialSessions.map((s) => [s.session_id, { ...s }]));
  const authSessions = new Set(initialSessions.map((s) => s.session_id));
  const logs: Array<{ level: string; event: string; meta?: Record<string, unknown> }> = [];
  let epochUpdates = 0;
  let failAdminSignOut = false;
  let failDbCleanup = false;

  const repo: SessionRevocationRepository = {
    async updateSecurityEpoch() {
      epochUpdates += 1;
    },
    async adminSignOut(jwt, scope) {
      if (failAdminSignOut) {
        throw new Error('Auth admin signOut unavailable');
      }
      const claims = extractValidatedJwtClaims(jwt);
      const sid = claims.ok ? claims.sessionId : null;
      if (scope === 'local' && sid) {
        authSessions.delete(sid);
      } else if (scope === 'others' && sid) {
        for (const id of Array.from(authSessions)) {
          if (id !== sid) authSessions.delete(id);
        }
      } else if (scope === 'global') {
        authSessions.clear();
      }
    },
    async deleteAuthorizedSession(sessionId) {
      if (failDbCleanup) throw new Error('DB delete failed');
      authorized.delete(sessionId);
    },
    async deleteOtherAuthorizedSessions(userId, keepSessionId) {
      if (failDbCleanup) throw new Error('DB delete others failed');
      for (const [id, row] of authorized.entries()) {
        if (row.user_id === userId && id !== keepSessionId) {
          authorized.delete(id);
        }
      }
    },
    async deleteAllAuthorizedSessions(userId) {
      if (failDbCleanup) throw new Error('DB delete all failed');
      for (const [id, row] of authorized.entries()) {
        if (row.user_id === userId) {
          authorized.delete(id);
        }
      }
    },
  };

  return {
    repo,
    authorized,
    authSessions,
    logs,
    logger: (level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>) => {
      logs.push({ level, event, meta });
    },
    getEpochUpdates: () => epochUpdates,
    setFailAdminSignOut: (v: boolean) => {
      failAdminSignOut = v;
    },
    setFailDbCleanup: (v: boolean) => {
      failDbCleanup = v;
    },
  };
}

test('AUTH-023/024/025: decodeJwtPayload and extractValidatedJwtClaims handle Base64URL (-/_), UTF-8, and reject malformed/missing claims', () => {
  // Payload engineered to produce '-' and '_' in base64url and UTF-8 text
  const jwtWithBase64UrlChars = makeJwt({
    sub: USER_ID,
    session_id: SESSION_A,
    iat: 1735270000,
    note: '>>>???<<<_utf8_✓',
  });
  assert.ok(
    jwtWithBase64UrlChars.includes('-') || jwtWithBase64UrlChars.includes('_'),
    'Test JWT should exercise base64url - or _ characters'
  );

  const decoded = decodeJwtPayload(jwtWithBase64UrlChars);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.payload.session_id, SESSION_A);
    assert.equal(decoded.payload.note, '>>>???<<<_utf8_✓');
  }

  const validClaims = extractValidatedJwtClaims(jwtWithBase64UrlChars, {
    requireSessionId: true,
    requireIat: true,
  });
  assert.equal(validClaims.ok, true);
  if (validClaims.ok) {
    assert.equal(validClaims.sessionId, SESSION_A);
    assert.equal(validClaims.iat, 1735270000);
  }

  // Malformed tokens
  assert.equal(decodeJwtPayload('').ok, false);
  assert.equal(decodeJwtPayload('only.two').ok, false);
  assert.equal(decodeJwtPayload('a.!!!invalid!!!.c').ok, false);
  assert.equal(decodeJwtPayload(`a.${toBase64Url('[1,2,3]')}.c`).ok, false);

  // Missing session_id when required
  const noSidJwt = makeJwt({ sub: USER_ID, iat: 1735270000 });
  const missingSid = extractValidatedJwtClaims(noSidJwt, { requireSessionId: true });
  assert.equal(missingSid.ok, false);
  if (!missingSid.ok) {
    assert.equal(missingSid.code, 'MISSING_SESSION_ID');
  }

  // Invalid session_id format
  const badSidJwt = makeJwt({ sub: USER_ID, session_id: 'not-a-uuid', iat: 1735270000 });
  const badSid = extractValidatedJwtClaims(badSidJwt, { requireSessionId: true });
  assert.equal(badSid.ok, false);
  if (!badSid.ok) {
    assert.equal(badSid.code, 'INVALID_SESSION_ID');
  }

  // Missing iat when required
  const noIatJwt = makeJwt({ sub: USER_ID, session_id: SESSION_A });
  const missingIat = extractValidatedJwtClaims(noIatJwt, { requireIat: true });
  assert.equal(missingIat.ok, false);
  if (!missingIat.ok) {
    assert.equal(missingIat.code, 'MISSING_IAT_CLAIM');
  }
});

test('AUTH-026/032/033: executeSessionRevocation targets exact scope, rejects missing session_id, and reports partial failure', async () => {
  const mock = createMockRepo([
    { session_id: SESSION_A, user_id: USER_ID },
    { session_id: SESSION_B, user_id: USER_ID },
  ]);

  const jwtA = makeJwt({ sub: USER_ID, session_id: SESSION_A, iat: 1735270000, pad: '>>>???' });

  // Local revocation removes only SESSION_A, preserving SESSION_B
  const localRes = await executeSessionRevocation({
    repo: mock.repo,
    logger: mock.logger,
    userId: USER_ID,
    jwt: jwtA,
    scope: 'local',
  });
  assert.equal(localRes.status, 200);
  assert.equal(localRes.body.server_revoked, true);
  assert.equal(mock.authorized.has(SESSION_A), false);
  assert.equal(mock.authorized.has(SESSION_B), true);
  assert.equal(mock.authSessions.has(SESSION_A), false);
  assert.equal(mock.authSessions.has(SESSION_B), true);

  // Missing session_id on local revocation is rejected
  const noSidRes = await executeSessionRevocation({
    repo: mock.repo,
    logger: mock.logger,
    userId: USER_ID,
    jwt: makeJwt({ sub: USER_ID }),
    scope: 'local',
  });
  assert.equal(noSidRes.status, 401);
  assert.equal(noSidRes.body.server_revoked, false);

  // Partial failure: adminSignOut fails -> still cleans owner_authorized_sessions and returns 502 incomplete
  mock.setFailAdminSignOut(true);
  const jwtB = makeJwt({ sub: USER_ID, session_id: SESSION_B, iat: 1735270000 });
  const partialRes = await executeSessionRevocation({
    repo: mock.repo,
    logger: mock.logger,
    userId: USER_ID,
    jwt: jwtB,
    scope: 'local',
  });
  assert.equal(partialRes.status, 502);
  assert.equal(partialRes.body.server_revoked, false);
  assert.equal(partialRes.body.db_cleanup_ok, true);
  assert.equal(mock.authorized.has(SESSION_B), false);

  // Global revocation
  const mockGlobal = createMockRepo([
    { session_id: SESSION_A, user_id: USER_ID },
    { session_id: SESSION_B, user_id: USER_ID },
  ]);
  const globalRes = await executeSessionRevocation({
    repo: mockGlobal.repo,
    logger: mockGlobal.logger,
    userId: USER_ID,
    jwt: jwtA,
    scope: 'global',
  });
  assert.equal(globalRes.status, 200);
  assert.equal(mockGlobal.authorized.size, 0);
  assert.equal(mockGlobal.authSessions.size, 0);
  assert.equal(mockGlobal.getEpochUpdates(), 1);
});

test('AUTH-027: cleanupPinChangeSessions revokes other auth sessions and owner_authorized_sessions while preserving caller', async () => {
  const mock = createMockRepo([
    { session_id: SESSION_A, user_id: USER_ID },
    { session_id: SESSION_B, user_id: USER_ID },
  ]);
  const jwtA = makeJwt({ sub: USER_ID, session_id: SESSION_A, iat: 1735270000, pad: '>>>???' });

  const res = await cleanupPinChangeSessions({
    repo: mock.repo,
    logger: mock.logger,
    userId: USER_ID,
    callerJwt: jwtA,
    isRecovery: false,
  });

  assert.equal(res.complete, true);
  assert.equal(mock.authorized.has(SESSION_A), true);
  assert.equal(mock.authorized.has(SESSION_B), false);
  assert.equal(mock.authSessions.has(SESSION_A), true);
  assert.equal(mock.authSessions.has(SESSION_B), false);
});

test('AUTH-014/015/016/017/018/022: executeClientSessionTermination handles valid, expired, offline, and stale-generation flows', async () => {
  const nowMs = 1_700_000_000_000;
  const validExp = Math.floor(nowMs / 1000) + 600;
  const expiredExp = Math.floor(nowMs / 1000) - 60;

  const validJwt = makeJwt({ sub: USER_ID, session_id: SESSION_A, exp: validExp });
  const expiredJwt = makeJwt({ sub: USER_ID, session_id: SESSION_A, exp: expiredExp });
  const renewedJwt = makeJwt({ sub: USER_ID, session_id: SESSION_A, exp: validExp + 3600 });

  assert.equal(isJwtExpiredOrExpiring(validJwt, 30, nowMs), false);
  assert.equal(isJwtExpiredOrExpiring(expiredJwt, 30, nowMs), true);

  // 1. AUTH-015: Expired access token triggers refresh before server revocation
  let revokedWithToken: string | null = null;
  let sdkSignedOutScope: string | null = null;
  const expiredRes = await executeClientSessionTermination({
    mode: 'signout',
    targetSession: { access_token: expiredJwt, user: { id: USER_ID } } as unknown as Session,
    isOnline: true,
    isGenerationCurrent: () => true,
    flushPendingSync: async () => {},
    invalidateSync: () => {},
    getLatestSession: async () => null,
    refreshSession: async () => ({
      session: { access_token: renewedJwt, user: { id: USER_ID } } as unknown as Session,
      error: null,
    }),
    revokeServerSession: async (_scope, token) => {
      revokedWithToken = token;
      return { success: true, server_revoked: true };
    },
    localSdkSignOut: async (sc) => {
      sdkSignedOutScope = sc;
    },
  });
  assert.equal(expiredRes.completed, true);
  assert.equal(expiredRes.serverRevoked, true);
  assert.equal(expiredRes.tokenRenewed, true);
  assert.equal(revokedWithToken, renewedJwt);
  assert.equal(sdkSignedOutScope, 'local');

  // 2. AUTH-018: Offline lock enforces local signOut without claiming server revocation
  let offlineRevokeCalled = false;
  let offlineSdkScope: string | null = null;
  const offlineRes = await executeClientSessionTermination({
    mode: 'lock',
    targetSession: { access_token: validJwt, user: { id: USER_ID } } as unknown as Session,
    isOnline: false,
    isGenerationCurrent: () => true,
    flushPendingSync: async () => {},
    invalidateSync: () => {},
    getLatestSession: async () => null,
    refreshSession: async () => ({ session: null, error: null }),
    revokeServerSession: async () => {
      offlineRevokeCalled = true;
      return { success: true, server_revoked: true };
    },
    localSdkSignOut: async (sc) => {
      offlineSdkScope = sc;
    },
  });
  assert.equal(offlineRevokeCalled, false);
  assert.equal(offlineRes.serverRevoked, false);
  assert.equal(offlineSdkScope, 'local');

  // 3. AUTH-022: Stale generation aborts before touching newer session
  let currentGen = true;
  let staleSdkSignOutCalled = false;
  const staleRes = await executeClientSessionTermination({
    mode: 'signout',
    targetSession: { access_token: expiredJwt, user: { id: USER_ID } } as unknown as Session,
    isOnline: true,
    isGenerationCurrent: () => currentGen,
    flushPendingSync: async () => {
      // Simulate newer login completing while flush is running
      currentGen = false;
    },
    invalidateSync: () => {},
    getLatestSession: async () => null,
    refreshSession: async () => ({ session: null, error: null }),
    revokeServerSession: async () => ({ success: true, server_revoked: true }),
    localSdkSignOut: async () => {
      staleSdkSignOutCalled = true;
    },
  });
  assert.equal(staleRes.abortedAsStale, true);
  assert.equal(staleRes.completed, false);
  assert.equal(staleSdkSignOutCalled, false);

  // 4. AUTH-017: Server revocation failure falls back to local signOut and reports serverRevoked=false
  let failedServerSdkScope: string | null = null;
  const failRes = await executeClientSessionTermination({
    mode: 'signout_all',
    targetSession: { access_token: validJwt, user: { id: USER_ID } } as unknown as Session,
    isOnline: true,
    isGenerationCurrent: () => true,
    flushPendingSync: async () => {},
    invalidateSync: () => {},
    getLatestSession: async () => null,
    refreshSession: async () => ({ session: null, error: null }),
    revokeServerSession: async () => ({ success: false, server_revoked: false, error: '502' }),
    localSdkSignOut: async (sc) => {
      failedServerSdkScope = sc;
    },
  });
  assert.equal(failRes.serverRevoked, false);
  assert.equal(failedServerSdkScope, 'local');
});

test('AUTH-030/041/042/044: repeated controlled login/logout cycles do not accumulate sessions and diagnostics never leak secrets', async () => {
  const mock = createMockRepo([]);
  const capturedLogs: string[] = [];
  const origInfo = console.info;
  console.info = (...args: unknown[]) => {
    capturedLogs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  };

  try {
    for (let i = 0; i < 5; i++) {
      const sid = `11111111-1111-4111-8111-11111111110${i}`;
      mock.authorized.set(sid, { session_id: sid, user_id: USER_ID });
      mock.authSessions.add(sid);
      const jwt = makeJwt({ sub: USER_ID, session_id: sid, iat: 1735270000 + i, pad: '>>>???' });

      const res = await executeSessionRevocation({
        repo: mock.repo,
        logger: mock.logger,
        userId: USER_ID,
        jwt,
        scope: 'local',
      });
      assert.equal(res.status, 200);
      logDiagnostic('info', 'AUTH_SERVER_REVOCATION_CONFIRMED', 'Server session revocation confirmed.', {
        meta: { resourceType: 'session', operation: 'signout' },
      });
    }

    assert.equal(mock.authorized.size, 0);
    assert.equal(mock.authSessions.size, 0);

    const joined = capturedLogs.join('\n') + JSON.stringify(mock.logs);
    assert.equal(joined.includes('11111111-1111-4111-8111'), false);
    assert.equal(joined.includes('Bearer '), false);
  } finally {
    console.info = origInfo;
  }
});

test('Final Simplification: global signOut clears local SDK with scope=local after server revocation (no redundant global SDK logout)', async () => {
  const validJwt = makeJwt({
    sub: USER_ID,
    session_id: SESSION_A,
    exp: Math.floor(Date.now() / 1000) + 600,
  });

  const sdkScopes: string[] = [];
  const res = await executeClientSessionTermination({
    mode: 'signout_all',
    targetSession: { access_token: validJwt, user: { id: USER_ID } } as unknown as Session,
    isOnline: true,
    isGenerationCurrent: () => true,
    flushPendingSync: async () => {},
    invalidateSync: () => {},
    getLatestSession: async () => null,
    refreshSession: async () => ({ session: null, error: null }),
    revokeServerSession: async (scope) => {
      assert.equal(scope, 'global');
      return { success: true, server_revoked: true };
    },
    localSdkSignOut: async (sc) => {
      sdkScopes.push(sc);
    },
  });

  assert.equal(res.serverRevoked, true);
  assert.equal(res.scope, 'global');
  assert.deepEqual(sdkScopes, ['local']);
});
