/**
 * Privacy-first diagnostic logging utility for Supabase Edge Functions (Deno runtime).
 *
 * Follows the exact same privacy contract as src/lib/diagnosticLogger.ts:
 * - Stable diagnostic event codes
 * - Fixed messages
 * - Explicitly validated metadata keys & values
 * - Finite safe error categorization (no raw error objects, no unrestricted error.message)
 * - No user IDs, session IDs, device labels, tokens, or PII
 */

export type EdgeDiagnosticSeverity = 'error' | 'warn' | 'info';

export type EdgeErrorCategory =
  | 'AUTH_UNAUTHORIZED'
  | 'AUTH_FORBIDDEN'
  | 'RATE_LIMITED'
  | 'DATABASE_ERROR'
  | 'VALIDATION_ERROR'
  | 'WEBAUTHN_VERIFY_FAILED'
  | 'WEBAUTHN_CONFIG_ERROR'
  | 'SESSION_ERROR'
  | 'UNKNOWN_ERROR';

const ALLOWED_EDGE_ERROR_CATEGORIES = new Set<string>([
  'AUTH_UNAUTHORIZED',
  'AUTH_FORBIDDEN',
  'RATE_LIMITED',
  'DATABASE_ERROR',
  'VALIDATION_ERROR',
  'WEBAUTHN_VERIFY_FAILED',
  'WEBAUTHN_CONFIG_ERROR',
  'SESSION_ERROR',
  'UNKNOWN_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'SERVER_ERROR',
  'INVALID_TOKEN',
  'MISSING_SESSION_ID',
  'INVALID_SESSION_ID',
  'MISSING_IAT_CLAIM',
]);

const ALLOWED_ENUM_STRINGS = new Set<string>([
  'registration',
  'authentication',
  'local',
  'others',
  'global',
  'internal',
  'usb',
  'nfc',
  'ble',
  'hybrid',
  'platform',
  'not_found',
  'expired',
  'already_consumed',
  'purpose_mismatch',
  'origin_or_rp_id_mismatch',
  'verified_false',
  'counter_rejected',
  'invalid_payload',
]);

const ALLOWED_BOOL_KEYS = new Set<string>([
  'has_id',
  'has_raw_id',
  'has_client_data',
  'has_attestation',
  'has_device_label',
  'has_session_id',
  'has_challenge_id',
  'rp_id_match',
  'origin_match',
]);

const ALLOWED_INT_KEYS = new Set<string>([
  'deleted_count',
  'remaining_seconds',
  'excluded_count',
  'allowed_count',
  'status_code',
  'counter',
  'new_counter',
]);

function safeReadProp(obj: unknown, key: string): unknown {
  try {
    if (typeof obj === 'object' && obj !== null && key in obj) {
      return (obj as Record<string, unknown>)[key];
    }
  } catch {
    // Ignore proxy/getter exceptions
  }
  return undefined;
}

export function categorizeEdgeError(err: unknown): EdgeErrorCategory {
  if (err === null || err === undefined) {
    return 'UNKNOWN_ERROR';
  }

  const statusVal = safeReadProp(err, 'status') ?? safeReadProp(err, 'statusCode');
  if (typeof statusVal === 'number' && Number.isInteger(statusVal)) {
    if (statusVal === 401) return 'AUTH_UNAUTHORIZED';
    if (statusVal === 403) return 'AUTH_FORBIDDEN';
    if (statusVal === 429) return 'RATE_LIMITED';
    if (statusVal === 400 || statusVal === 422) return 'VALIDATION_ERROR';
    if (statusVal >= 500 && statusVal <= 599) return 'DATABASE_ERROR';
  }

  const codeVal = safeReadProp(err, 'code') ?? safeReadProp(err, 'errorCode');
  if (typeof codeVal === 'string') {
    const upper = codeVal.toUpperCase();
    if (upper === 'UNAUTHORIZED' || upper === 'UNAUTHORIZED_SESSION') return 'AUTH_UNAUTHORIZED';
    if (upper === 'FORBIDDEN') return 'AUTH_FORBIDDEN';
    if (upper === 'WEBAUTHN_CONFIG_ERROR') return 'WEBAUTHN_CONFIG_ERROR';
    if (upper === '23505' || upper === '42501' || upper === '42883') return 'DATABASE_ERROR';
  }

  const nameVal = safeReadProp(err, 'name');
  if (typeof nameVal === 'string') {
    if (nameVal === 'WebAuthnConfigError') return 'WEBAUTHN_CONFIG_ERROR';
    if (nameVal === 'AuthApiError') return 'SESSION_ERROR';
  }

  return 'UNKNOWN_ERROR';
}

export function sanitizeEdgeMetadata(
  meta: Record<string, unknown> | undefined,
  err?: unknown
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};

  if (err !== undefined) {
    out.error_category = categorizeEdgeError(err);
  }

  if (!meta || typeof meta !== 'object') {
    return out;
  }

  try {
    for (const [key, val] of Object.entries(meta)) {
      if (ALLOWED_BOOL_KEYS.has(key) && typeof val === 'boolean') {
        out[key] = val;
        continue;
      }
      if (
        ALLOWED_INT_KEYS.has(key) &&
        typeof val === 'number' &&
        Number.isInteger(val) &&
        val >= 0 &&
        val <= 1_000_000_000
      ) {
        out[key] = val;
        continue;
      }
      if (
        (key === 'purpose' || key === 'reason' || key === 'scope') &&
        typeof val === 'string' &&
        ALLOWED_ENUM_STRINGS.has(val)
      ) {
        out[key] = val;
        continue;
      }
      if (key === 'error_category' && typeof val === 'string') {
        out.error_category = ALLOWED_EDGE_ERROR_CATEGORIES.has(val) ? val : 'UNKNOWN_ERROR';
        continue;
      }
      if (key === 'transports' && Array.isArray(val)) {
        const safeTransports = val.filter(
          (t): t is string => typeof t === 'string' && ALLOWED_ENUM_STRINGS.has(t)
        );
        if (safeTransports.length > 0) {
          out.transports = safeTransports.join(',');
        }
      }
    }
  } catch {
    // Never throw on malformed metadata
  }

  return out;
}

export function logEdgeDiagnostic(
  level: EdgeDiagnosticSeverity,
  scope: string,
  event: string,
  meta?: Record<string, unknown>,
  err?: unknown
): void {
  try {
    const safeMeta = sanitizeEdgeMetadata(meta, err);
    const payload = JSON.stringify({
      scope,
      event,
      timestamp: new Date().toISOString(),
      ...safeMeta,
    });

    if (level === 'error') {
      console.error(payload);
    } else if (level === 'warn') {
      console.warn(payload);
    } else {
      console.info(payload);
    }
  } catch {
    // Never break request handling on logging failure
  }
}
