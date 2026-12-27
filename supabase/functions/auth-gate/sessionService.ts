// ==============================================================================
// Auth-Gate Session Decoding, Revocation & PIN-Change Cleanup Service
// ==============================================================================
// Pure TypeScript service backing `auth-gate` Edge Function and Node integration
// tests. Enforces strict Base64URL JWT decoding, explicit claim validation,
// and consistent cleanup of both Supabase Auth sessions and `owner_authorized_sessions`.
// ==============================================================================

import { logEdgeDiagnostic } from './diagnosticLogger.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RevocationScope = 'local' | 'others' | 'global';

export interface JwtDecodeResult {
  ok: true;
  payload: Record<string, unknown>;
}

export interface JwtDecodeError {
  ok: false;
  code: 'INVALID_TOKEN';
  error: string;
}

export interface ValidatedJwtClaims {
  ok: true;
  sessionId: string | null;
  iat: number | null;
  sub: string | null;
  payload: Record<string, unknown>;
}

export interface ValidatedJwtClaimsError {
  ok: false;
  status: 401;
  code: 'INVALID_TOKEN' | 'MISSING_SESSION_ID' | 'INVALID_SESSION_ID' | 'MISSING_IAT_CLAIM';
  error: string;
}

export interface SessionRevocationRepository {
  updateSecurityEpoch(userId: string): Promise<void>;
  adminSignOut(jwt: string, scope: RevocationScope): Promise<void>;
  deleteAuthorizedSession(sessionId: string): Promise<void>;
  deleteOtherAuthorizedSessions(userId: string, keepSessionId: string): Promise<void>;
  deleteAllAuthorizedSessions(userId: string): Promise<void>;
}

export type SessionDiagnosticLogger = (
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>,
  err?: unknown
) => void;

export interface SessionServiceResponse {
  status: number;
  body: Record<string, unknown>;
}

function defaultSessionLogger(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>,
  err?: unknown
): void {
  logEdgeDiagnostic(level, 'auth-gate.session', event, meta, err);
}

/**
 * Decodes a JWT payload using strict Base64URL-to-UTF8 decoding.
 * Never throws; returns structured success/error.
 */
export function decodeJwtPayload(jwt: unknown): JwtDecodeResult | JwtDecodeError {
  if (typeof jwt !== 'string' || jwt.trim().length === 0) {
    return { ok: false, code: 'INVALID_TOKEN', error: 'Authentication token is missing' };
  }

  const parts = jwt.trim().split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    return { ok: false, code: 'INVALID_TOKEN', error: 'Malformed authentication token' };
  }

  const rawPayload = parts[1];
  if (!/^[A-Za-z0-9_-]+$/.test(rawPayload) || rawPayload.length % 4 === 1) {
    return { ok: false, code: 'INVALID_TOKEN', error: 'Malformed authentication token encoding' };
  }

  try {
    const base64 = rawPayload.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const binary = atob(base64 + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const jsonStr = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const parsed: unknown = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, code: 'INVALID_TOKEN', error: 'Invalid authentication token payload' };
    }
    return { ok: true, payload: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, code: 'INVALID_TOKEN', error: 'Failed to decode authentication token' };
  }
}

/**
 * Extracts and validates required claims from an already-authenticated JWT.
 */
export function extractValidatedJwtClaims(
  jwt: unknown,
  options?: { requireSessionId?: boolean; requireIat?: boolean }
): ValidatedJwtClaims | ValidatedJwtClaimsError {
  const decoded = decodeJwtPayload(jwt);
  if (!decoded.ok) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_TOKEN',
      error: decoded.error,
    };
  }

  const { payload } = decoded;
  const rawSessionId = payload.session_id;
  let sessionId: string | null = null;

  if (rawSessionId !== undefined && rawSessionId !== null && rawSessionId !== '') {
    if (typeof rawSessionId !== 'string' || !UUID_REGEX.test(rawSessionId)) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_SESSION_ID',
        error: 'Invalid workspace session identifier claim',
      };
    }
    sessionId = rawSessionId;
  } else if (options?.requireSessionId) {
    return {
      ok: false,
      status: 401,
      code: 'MISSING_SESSION_ID',
      error: 'Missing workspace session identifier claim',
    };
  }

  const rawIat = payload.iat;
  let iat: number | null = null;
  if (typeof rawIat === 'number' && Number.isFinite(rawIat) && rawIat > 0) {
    iat = rawIat;
  } else if (options?.requireIat) {
    return {
      ok: false,
      status: 401,
      code: 'MISSING_IAT_CLAIM',
      error: 'Missing or invalid token issued-at claim',
    };
  }

  const sub = typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null;

  return {
    ok: true,
    sessionId,
    iat,
    sub,
    payload,
  };
}

/**
 * Executes server-side session revocation across both Supabase Auth (`auth.sessions`)
 * and `public.owner_authorized_sessions`.
 */
export async function executeSessionRevocation(params: {
  repo: SessionRevocationRepository;
  logger?: SessionDiagnosticLogger;
  userId: string;
  jwt: string;
  scope: unknown;
}): Promise<SessionServiceResponse> {
  const log = params.logger ?? defaultSessionLogger;
  const rawScope = params.scope === undefined || params.scope === null ? 'local' : params.scope;

  if (rawScope !== 'local' && rawScope !== 'others' && rawScope !== 'global') {
    return {
      status: 400,
      body: {
        success: false,
        code: 'INVALID_REVOCATION_SCOPE',
        error: 'Invalid session revocation scope',
      },
    };
  }

  const scope: RevocationScope = rawScope;
  const claims = extractValidatedJwtClaims(params.jwt, {
    requireSessionId: scope !== 'global',
  });

  if (!claims.ok) {
    log('warn', 'auth.session.revocation_invalid_claims', {
      scope,
      error_category: claims.code,
    });
    return {
      status: claims.status,
      body: {
        success: false,
        server_revoked: false,
        code: claims.code,
        error: claims.error,
      },
    };
  }

  if (scope === 'global' || scope === 'others') {
    try {
      await params.repo.updateSecurityEpoch(params.userId);
    } catch (epochErr) {
      log('error', 'auth.session.epoch_update_failed', { scope }, epochErr);
      return {
        status: 500,
        body: {
          success: false,
          server_revoked: false,
          code: 'SERVER_REVOCATION_FAILED',
          error: 'Failed to update security epoch during revocation',
        },
      };
    }
  }

  let authSignOutOk = false;
  let dbCleanupOk = false;
  let signOutErr: unknown;
  let dbErr: unknown;

  try {
    await params.repo.adminSignOut(params.jwt, scope);
    authSignOutOk = true;
  } catch (err) {
    signOutErr = err;
    log('warn', 'auth.session.admin_signout_failed', { scope }, err);
  }

  try {
    if (scope === 'local' && claims.sessionId) {
      await params.repo.deleteAuthorizedSession(claims.sessionId);
    } else if (scope === 'others' && claims.sessionId) {
      await params.repo.deleteOtherAuthorizedSessions(params.userId, claims.sessionId);
    } else if (scope === 'global') {
      await params.repo.deleteAllAuthorizedSessions(params.userId);
    }
    dbCleanupOk = true;
  } catch (err) {
    dbErr = err;
    log('error', 'auth.session.authorized_cleanup_failed', { scope }, err);
  }

  if (authSignOutOk && dbCleanupOk) {
    log('info', 'auth.session.revocation_confirmed', {
      scope,
      has_session_id: Boolean(claims.sessionId),
    });
    return {
      status: 200,
      body: {
        success: true,
        server_revoked: true,
        scope,
        message: 'Session revoked successfully',
      },
    };
  }

  log('warn', 'auth.session.revocation_incomplete', {
    scope,
    has_session_id: Boolean(claims.sessionId),
  }, signOutErr ?? dbErr);

  return {
    status: authSignOutOk ? 500 : 502,
    body: {
      success: false,
      server_revoked: false,
      auth_signout_ok: authSignOutOk,
      db_cleanup_ok: dbCleanupOk,
      scope,
      code: 'SERVER_REVOCATION_INCOMPLETE',
      error: 'Server-side session revocation could not be fully confirmed',
    },
  };
}

/**
 * Revokes all other Supabase Auth sessions AND cleans up corresponding
 * `owner_authorized_sessions` rows after a PIN change or recovery.
 */
export async function cleanupPinChangeSessions(params: {
  repo: SessionRevocationRepository;
  logger?: SessionDiagnosticLogger;
  userId: string;
  callerJwt: string;
  isRecovery: boolean;
}): Promise<{ complete: boolean; authSignOutOk: boolean; dbCleanupOk: boolean }> {
  const log = params.logger ?? defaultSessionLogger;
  const claims = extractValidatedJwtClaims(params.callerJwt, {
    requireSessionId: !params.isRecovery,
  });

  if (!claims.ok) {
    log('warn', 'auth.pin.session_cleanup_invalid_claims', {
      scope: 'others',
      error_category: claims.code,
    });
    return { complete: false, authSignOutOk: false, dbCleanupOk: false };
  }

  let authSignOutOk = false;
  let dbCleanupOk = false;

  try {
    await params.repo.adminSignOut(params.callerJwt, 'others');
    authSignOutOk = true;
  } catch (err) {
    log('warn', 'auth.session.revoke_others_failed', { scope: 'others' }, err);
  }

  try {
    if (claims.sessionId) {
      await params.repo.deleteOtherAuthorizedSessions(params.userId, claims.sessionId);
    } else {
      await params.repo.deleteAllAuthorizedSessions(params.userId);
    }
    dbCleanupOk = true;
  } catch (err) {
    log('error', 'auth.pin.authorized_cleanup_failed', { scope: 'others' }, err);
  }

  if (authSignOutOk && dbCleanupOk) {
    log('info', 'auth.pin.session_cleanup_completed', {
      scope: 'others',
      has_session_id: Boolean(claims.sessionId),
    });
  }

  return {
    complete: authSignOutOk && dbCleanupOk,
    authSignOutOk,
    dbCleanupOk,
  };
}

export interface PinVerificationRepository {
  reservePinAttempt(): Promise<{
    allowed: boolean;
    pin_hash?: string | null;
    remaining_attempts?: number;
    locked_until?: string | null;
    remaining_seconds?: number;
    error?: string;
  }>;
  resetPinAttempts(): Promise<{ error: unknown | null }>;
  issueOwnerSession(): Promise<Record<string, unknown>>;
}

/**
 * Executes atomic PIN attempt reservation, constant-time/bcrypt comparison,
 * explicit reset_pin_attempts() verification, and session issuance.
 * Never issues an authorized session if resetPinAttempts() fails.
 */
export async function verifyPinAndResetAttempts(params: {
  repo: PinVerificationRepository;
  verifyPinHash: (pin: string, pinHash: string) => boolean;
  logger?: SessionDiagnosticLogger;
  pin: string;
}): Promise<SessionServiceResponse> {
  const log = params.logger ?? defaultSessionLogger;
  const cleanPin = String(params.pin || '').trim();

  if (!/^\d{6}$/.test(cleanPin)) {
    return {
      status: 400,
      body: { success: false, error: 'PIN must be exactly 6 numeric digits' },
    };
  }

  let reservation: Awaited<ReturnType<PinVerificationRepository['reservePinAttempt']>>;
  try {
    reservation = await params.repo.reservePinAttempt();
  } catch (err) {
    log('error', 'auth.pin.reserve_attempt_failed', undefined, err);
    return {
      status: 500,
      body: { success: false, error: 'Failed to process PIN attempt' },
    };
  }

  if (!reservation.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error: reservation.error || 'Account is temporarily locked due to failed attempts',
        locked_until: reservation.locked_until,
        remaining_seconds: reservation.remaining_seconds,
      },
    };
  }

  if (!reservation.pin_hash) {
    return {
      status: 400,
      body: { success: false, error: 'Owner PIN has not been initialized' },
    };
  }

  const isMatch = params.verifyPinHash(cleanPin, reservation.pin_hash);
  if (!isMatch) {
    return {
      status: 401,
      body: {
        success: false,
        error: 'Incorrect PIN',
        remaining_attempts: reservation.remaining_attempts,
        locked_until: reservation.locked_until,
      },
    };
  }

  const { error: resetErr } = await params.repo.resetPinAttempts();
  if (resetErr) {
    log('error', 'auth.pin.reset_attempts_failed', { error_category: 'DATABASE_ERROR' });
    return {
      status: 500,
      body: {
        success: false,
        code: 'RESET_ATTEMPTS_FAILED',
        error: 'Failed to finalize authentication state. Please try again.',
      },
    };
  }

  const session = await params.repo.issueOwnerSession();
  return {
    status: 200,
    body: { success: true, session },
  };
}
