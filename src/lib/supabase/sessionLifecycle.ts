import type { Session } from '@supabase/supabase-js';

export type RefreshFailureClassification =
  | 'recoverable_unavailable'
  | 'discarded_concurrent'
  | 'confirmed_revoked'
  | 'unknown_transient';

export interface VerifiedSecurityState {
  userId: string;
  sessionId: string | null;
  hasPin: boolean;
  recoveryInProgress: boolean;
  verifiedAt: number;
}

export const AUTH_STORAGE_MIGRATION_KEY = 'second-brain.auth-storage-migration';
export const AUTH_VERIFIED_SECURITY_KEY = 'second-brain.auth-verified-security';
export const STORAGE_MIGRATION_WINDOW_MS = 3_000;

const RECOVERABLE_ERROR_CODES = new Set([
  'over_request_rate_limit',
  'request_timeout',
  'unexpected_failure',
]);

const CONFIRMED_REVOKED_ERROR_CODES = new Set([
  'refresh_token_not_found',
  'refresh_token_already_used',
  'session_not_found',
  'session_expired',
  'user_not_found',
  'user_banned',
  'bad_jwt',
]);

const RECOVERABLE_MESSAGE_PATTERNS = [
  'failed to fetch',
  'networkerror',
  'network request failed',
  'load failed',
  'timeout',
  'timed out',
  'econnreset',
  'econnrefused',
  'aborted',
  'service unavailable',
  'temporarily unavailable',
  'bad gateway',
  'gateway timeout',
  'too many requests',
  'rate limit',
];

const CONFIRMED_REVOKED_MESSAGE_PATTERNS = [
  'invalid refresh token',
  'refresh token not found',
  'already used',
  'session from session_id claim in jwt does not exist',
  'session not found',
  'session has been revoked',
  'session was revoked',
  'user not found',
  'user is banned',
  'auth session missing',
];

function decodeJwtPayloadClient(jwt?: string | null): Record<string, unknown> | null {
  if (!jwt || typeof jwt !== 'string') return null;
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const decoded = atob(base64 + pad);
    const parsed: unknown = JSON.parse(decoded);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Extracts the `session_id` claim from a Supabase JWT access token without
 * verifying signature (used only for client-side session binding).
 */
export function extractSessionIdFromJwt(jwt?: string | null): string | null {
  const payload = decodeJwtPayloadClient(jwt);
  return payload && typeof payload.session_id === 'string' && payload.session_id.length > 0
    ? payload.session_id
    : null;
}

/**
 * Checks whether a JWT access token is expired or within `bufferSeconds` of expiry.
 */
export function isJwtExpiredOrExpiring(
  jwt?: string | null,
  bufferSeconds = 30,
  nowMs = Date.now()
): boolean {
  const payload = decodeJwtPayloadClient(jwt);
  if (!payload || typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return true;
  }
  return payload.exp * 1000 <= nowMs + bufferSeconds * 1000;
}

export interface TerminateSessionDeps {
  mode: 'lock' | 'signout' | 'signout_all';
  targetSession: Session | null;
  isOnline: boolean;
  isGenerationCurrent: () => boolean;
  flushPendingSync: () => Promise<void>;
  invalidateSync: () => void;
  getLatestSession: () => Promise<Session | null>;
  refreshSession: () => Promise<{ session: Session | null; error: unknown }>;
  revokeServerSession: (
    scope: 'local' | 'global',
    accessToken: string
  ) => Promise<{ success: boolean; server_revoked?: boolean; error?: string }>;
  localSdkSignOut: (scope: 'local' | 'global') => Promise<void>;
}

export interface TerminateSessionResult {
  completed: boolean;
  abortedAsStale: boolean;
  serverRevoked: boolean;
  tokenRenewed: boolean;
  scope: 'local' | 'global';
  targetSessionId: string | null;
}

/**
 * Executes the ordered online session termination sequence:
 * 1. Identify exact target session & flush pending sync writes.
 * 2. Renew expired/expiring access token (deduplicating via storage check first).
 * 3. Confirm session identity & generation have not changed during renewal.
 * 4. Request and verify server-side revocation (`auth-gate` `revoke-session`).
 * 5. Complete local Supabase SDK sign-out (`scope: 'local'` or `'global'`).
 */
export async function executeClientSessionTermination(
  deps: TerminateSessionDeps
): Promise<TerminateSessionResult> {
  const scope: 'local' | 'global' = deps.mode === 'signout_all' ? 'global' : 'local';
  const targetUserId = deps.targetSession?.user?.id ?? null;
  const targetSessionId = extractSessionIdFromJwt(deps.targetSession?.access_token);

  try {
    await deps.flushPendingSync();
  } catch {
    // Best-effort flush; never block termination
  }

  if (!deps.isGenerationCurrent()) {
    return {
      completed: false,
      abortedAsStale: true,
      serverRevoked: false,
      tokenRenewed: false,
      scope,
      targetSessionId,
    };
  }

  deps.invalidateSync();

  let serverRevoked = false;
  let tokenRenewed = false;
  let activeToken = deps.targetSession?.access_token ?? null;

  if (deps.isOnline && activeToken) {
    if (isJwtExpiredOrExpiring(activeToken)) {
      try {
        const latest = await deps.getLatestSession();
        if (!deps.isGenerationCurrent()) {
          return {
            completed: false,
            abortedAsStale: true,
            serverRevoked: false,
            tokenRenewed: false,
            scope,
            targetSessionId,
          };
        }

        const latestToken = latest?.access_token ?? null;
        const latestSessionId = extractSessionIdFromJwt(latestToken);
        if (
          latest?.user?.id === targetUserId &&
          latestToken &&
          latestToken !== activeToken &&
          (!targetSessionId || latestSessionId === targetSessionId) &&
          !isJwtExpiredOrExpiring(latestToken)
        ) {
          activeToken = latestToken;
          tokenRenewed = true;
        } else {
          const refreshed = await deps.refreshSession();
          if (!deps.isGenerationCurrent()) {
            return {
              completed: false,
              abortedAsStale: true,
              serverRevoked: false,
              tokenRenewed: false,
              scope,
              targetSessionId,
            };
          }
          const refreshedToken = refreshed.session?.access_token ?? null;
          const refreshedSessionId = extractSessionIdFromJwt(refreshedToken);
          if (
            !refreshed.error &&
            refreshed.session?.user?.id === targetUserId &&
            refreshedToken &&
            (!targetSessionId || refreshedSessionId === targetSessionId)
          ) {
            activeToken = refreshedToken;
            tokenRenewed = true;
          } else {
            activeToken = null;
          }
        }
      } catch {
        activeToken = null;
      }
    }

    if (activeToken && deps.isGenerationCurrent()) {
      try {
        const revokeRes = await deps.revokeServerSession(scope, activeToken);
        serverRevoked = Boolean(revokeRes.success && revokeRes.server_revoked !== false);
      } catch {
        serverRevoked = false;
      }
    }
  }

  if (!deps.isGenerationCurrent()) {
    return {
      completed: false,
      abortedAsStale: true,
      serverRevoked,
      tokenRenewed,
      scope,
      targetSessionId,
    };
  }

  try {
    // Server-side revocation (including 'global') already ran via auth-gate;
    // clear local SDK storage/session without issuing a duplicate global logout request.
    await deps.localSdkSignOut('local');
  } catch {
    // Local termination must never fail to clear client access
  }

  return {
    completed: true,
    abortedAsStale: false,
    serverRevoked,
    tokenRenewed,
    scope,
    targetSessionId,
  };
}

/**
 * Classifies errors returned by `supabase.auth.refreshSession()` so transient
 * network, server, cooldown, or concurrent-refresh errors never trigger
 * destructive session revocation.
 */
export function classifyRefreshFailure(error: unknown): RefreshFailureClassification {
  if (!error || typeof error !== 'object') {
    return 'unknown_transient';
  }

  const errObj = error as {
    name?: unknown;
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };

  const name = typeof errObj.name === 'string' ? errObj.name : '';
  const status = typeof errObj.status === 'number' ? errObj.status : undefined;
  const code = typeof errObj.code === 'string' ? errObj.code.toLowerCase() : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof errObj.message === 'string'
        ? errObj.message.toLowerCase()
        : '';

  if (name === 'AuthSessionMissingError') {
    return 'confirmed_revoked';
  }

  if (name === 'AuthRefreshDiscardedError' || status === 409) {
    return 'discarded_concurrent';
  }

  if (
    name === 'AuthRetryableFetchError' ||
    status === 0 ||
    status === 408 ||
    status === 429 ||
    (status !== undefined && status >= 500 && status <= 599) ||
    RECOVERABLE_ERROR_CODES.has(code) ||
    RECOVERABLE_MESSAGE_PATTERNS.some((pattern) => message.includes(pattern))
  ) {
    return 'recoverable_unavailable';
  }

  if (
    CONFIRMED_REVOKED_ERROR_CODES.has(code) ||
    CONFIRMED_REVOKED_MESSAGE_PATTERNS.some((pattern) => message.includes(pattern))
  ) {
    return 'confirmed_revoked';
  }

  if (
    (name === 'AuthApiError' || name === 'AuthInvalidJwtError') &&
    (status === 400 || status === 401 || status === 403 || status === 404)
  ) {
    return 'confirmed_revoked';
  }

  return 'unknown_transient';
}

/**
 * Evaluates whether the workspace should be considered authenticated given the
 * current session, lifecycle state, server authStatus, and session-bound
 * previously verified security state.
 *
 * Security invariants:
 * - Never defaults `has_pin` to `true` when `authStatus` is unknown.
 * - Never grants access solely from local/unverified tokens.
 * - Requires either an active `authStatus` confirming `has_pin && !recovery_in_progress`,
 *   or an `authorized` / `offline_unverified` lifecycle state backed by a
 *   server-verified security state bound to the exact current `userId` and `sessionId`.
 */
export function evaluateIsAuthenticated(params: {
  session: Session | null;
  isDeviceLocked: boolean;
  authLifecycleState: string;
  authStatus: { has_pin: boolean; recovery_in_progress: boolean } | null;
  verifiedSecurityState: VerifiedSecurityState | null;
}): boolean {
  const { session, isDeviceLocked, authLifecycleState, authStatus, verifiedSecurityState } = params;

  if (!session?.user || isDeviceLocked) {
    return false;
  }

  if (authLifecycleState !== 'authorized' && authLifecycleState !== 'offline_unverified') {
    return false;
  }

  if (authStatus) {
    return Boolean(authStatus.has_pin && !authStatus.recovery_in_progress);
  }

  // authStatus is temporarily unavailable (null). Distinguish unknown state:
  // only allow continuity if this exact user & non-null session_id already passed
  // authoritative server verification.
  const currentSessionId = extractSessionIdFromJwt(session.access_token);
  if (
    verifiedSecurityState &&
    currentSessionId !== null &&
    verifiedSecurityState.userId === session.user.id &&
    verifiedSecurityState.sessionId === currentSessionId &&
    verifiedSecurityState.hasPin &&
    !verifiedSecurityState.recoveryInProgress
  ) {
    return true;
  }

  // If the current lifecycle state is directly 'authorized' (verify-session
  // just succeeded on the server, which checks pin_hash & recovery_in_progress),
  // we also know the security state is valid even if get-auth-status failed.
  return authLifecycleState === 'authorized';
}

/**
 * Checks whether a `localStorage` removal of an `sb-*-auth-token` key was
 * caused by a `Remember This Device` storage migration rather than a logout.
 */
export function isStorageRemovalFromMigration(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(AUTH_STORAGE_MIGRATION_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && nowMs - ts >= 0 && nowMs - ts <= STORAGE_MIGRATION_WINDOW_MS;
  } catch {
    return false;
  }
}

/**
 * Derives the exact Supabase auth storage key (`sb-<project-ref>-auth-token`)
 * used by `@supabase/supabase-js` for the given Supabase URL.
 */
export function resolveSupabaseAuthStorageKey(supabaseUrl?: string | null): string | null {
  if (!supabaseUrl || typeof supabaseUrl !== 'string') return null;
  try {
    const host = new URL(supabaseUrl).hostname;
    const ref = host.split('.')[0]?.trim();
    return ref ? `sb-${ref}-auth-token` : null;
  } catch {
    return null;
  }
}

/**
 * Checks whether the current tab's active auth storage (`localStorage` when
 * Remember This Device is enabled, `sessionStorage` when disabled) holds a
 * matching Supabase auth token at the active storage key.
 * When Remember This Device is disabled and `expectedAccessToken` is provided,
 * also verifies that the stored `session_id` matches the event's `session_id`
 * so a foreign tab's `GoTrueClient` BroadcastChannel event cannot overwrite
 * an unauthenticated or independently authenticated tab.
 */
export function hasOwnAuthTokenInStorage(
  local: Pick<Storage, 'length' | 'key' | 'getItem'> | null | undefined,
  session: Pick<Storage, 'length' | 'key' | 'getItem'> | null | undefined,
  rememberDevice: boolean,
  options?: {
    storageKey?: string | null;
    expectedAccessToken?: string | null;
  }
): boolean {
  const target = rememberDevice ? local : session;
  if (!target) return false;

  const readStoredRaw = (): string | null => {
    const explicitKey = options?.storageKey;
    if (explicitKey) {
      return target.getItem(explicitKey);
    }
    for (let i = 0; i < target.length; i++) {
      const key = target.key(i);
      if (key && key.startsWith('sb-') && key.includes('auth-token')) {
        const val = target.getItem(key);
        if (val) return val;
      }
    }
    return null;
  };

  try {
    const raw = readStoredRaw();
    if (!raw) return false;

    if (!rememberDevice && options?.expectedAccessToken) {
      const eventSessionId = extractSessionIdFromJwt(options.expectedAccessToken);
      try {
        const parsed = JSON.parse(raw) as { access_token?: unknown } | null;
        const storedAccessToken =
          parsed && typeof parsed.access_token === 'string' ? parsed.access_token : null;
        const storedSessionId = extractSessionIdFromJwt(storedAccessToken);
        if (!storedSessionId || !eventSessionId || storedSessionId !== eventSessionId) {
          return false;
        }
      } catch {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function readVerifiedSecurityState(
  storage: Pick<Storage, 'getItem'> | null | undefined
): VerifiedSecurityState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(AUTH_VERIFIED_SECURITY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VerifiedSecurityState>;
    if (
      typeof parsed.userId === 'string' &&
      parsed.userId.length > 0 &&
      typeof parsed.hasPin === 'boolean' &&
      typeof parsed.recoveryInProgress === 'boolean' &&
      typeof parsed.verifiedAt === 'number'
    ) {
      return {
        userId: parsed.userId,
        sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : null,
        hasPin: parsed.hasPin,
        recoveryInProgress: parsed.recoveryInProgress,
        verifiedAt: parsed.verifiedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeVerifiedSecurityState(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  state: VerifiedSecurityState | null
): void {
  if (!storage) return;
  try {
    if (!state) {
      storage.removeItem(AUTH_VERIFIED_SECURITY_KEY);
      return;
    }
    storage.setItem(AUTH_VERIFIED_SECURITY_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable
  }
}
