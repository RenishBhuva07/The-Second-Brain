/**
 * Privacy-first diagnostic logging utility for The Second Brain (client runtime).
 *
 * Enforces:
 * - Stable, typed diagnostic event codes
 * - Fixed human-readable messages
 * - Explicitly allowlisted and validated metadata (keys and values)
 * - Finite safe error categorization (never logs raw error objects, stacks, causes, or unrestricted messages)
 * - Environment-aware devOnly filtering
 * - Zero external dependencies and zero global console overrides
 */

export type DiagnosticSeverity = 'error' | 'warn' | 'info';

export type SafeErrorCategory =
  | 'AUTH_UNAUTHORIZED'
  | 'AUTH_FORBIDDEN'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT_ERROR'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'INDEXEDDB_ERROR'
  | 'DATABASE_ERROR'
  | 'SCHEMA_MISSING'
  | 'VALIDATION_ERROR'
  | 'CONFLICT_ERROR'
  | 'NOT_FOUND'
  | 'WEBAUTHN_ERROR'
  | 'RENDER_ERROR'
  | 'UNKNOWN_ERROR';

export type DiagnosticEventCode =
  // Auth
  | 'AUTH_STATUS_FETCH_FAILED'
  | 'AUTH_SESSION_RETRIEVAL_FAILED'
  | 'AUTH_LOCK_WORKSPACE_FAILED'
  | 'AUTH_SIGNOUT_FAILED'
  | 'AUTH_GLOBAL_SIGNOUT_FAILED'
  | 'AUTH_SESSION_VALIDATED'
  | 'AUTH_SESSION_VALIDATION_DEGRADED'
  | 'AUTH_SESSION_REFRESH_RECOVERABLE_FAILURE'
  | 'AUTH_SESSION_CONFIRMED_REVOKED'
  | 'AUTH_WORKSPACE_LOCKED'
  | 'AUTH_SIGNED_OUT'
  | 'AUTH_SYNC_RECOVERY_TRIGGERED'
  | 'AUTH_PIN_LOGIN_SUCCEEDED'
  | 'AUTH_PASSKEY_LOGIN_SUCCEEDED'
  | 'AUTH_LOGOUT_REQUESTED'
  | 'AUTH_SERVER_REVOCATION_CONFIRMED'
  | 'AUTH_LOCAL_TERMINATION_SERVER_UNCONFIRMED'
  | 'AUTH_GLOBAL_LOGOUT_COMPLETED'
  | 'AUTH_LIFECYCLE_INCONSISTENCY'
  | 'NEURAL_DEVICES_FETCH_FAILED'
  // Contexts & UI
  | 'NOTES_LOAD_FAILED'
  | 'FAVORITES_HYDRATION_SKIPPED'
  | 'FAVORITES_WRITE_DEFERRED'
  | 'FAVORITES_REMOTE_WRITE_FAILED'
  | 'FAVORITES_ADD_QUEUED'
  | 'FAVORITES_REMOVE_QUEUED'
  | 'USER_DATA_HYDRATION_FAILED'
  | 'USER_DATA_BOOKMARK_FAILED'
  | 'SETTINGS_HYDRATION_FAILED'
  | 'MIGRATION_LOCAL_INSPECT_FAILED'
  | 'MIGRATION_EXECUTION_FAILED'
  | 'WORKSPACE_BOOTSTRAP_FAILED'
  | 'NOTE_DELETE_FAILED'
  | 'NOTE_PREVIEW_RENDER_FAILED'
  | 'NOTE_SAVE_FAILED'
  | 'LEARNING_ACTIVITY_HYDRATION_SKIPPED'
  | 'CONTENT_META_INCOMPLETE'
  // Repositories & Cascade Cleanup
  | 'NOTE_VERSIONS_FETCH_FAILED'
  | 'CANONICAL_NOTES_FALLBACK'
  | 'COMPOSITE_NOTES_FETCH_FALLBACK'
  | 'COMPOSITE_NOTE_SLUG_FALLBACK'
  | 'COMPOSITE_NOTE_ID_FALLBACK'
  | 'CASCADE_CLEANUP_FAVORITES_FAILED'
  | 'CASCADE_CLEANUP_USER_DATA_FAILED'
  | 'CASCADE_CLEANUP_PROGRESS_FAILED'
  | 'CASCADE_CLEANUP_REVISIONS_FAILED'
  | 'CASCADE_CLEANUP_REMOTE_FAILED'
  // Learning Activity Service
  | 'ACTIVITY_START_DATE_READ_FAILED'
  | 'ACTIVITY_START_DATE_WRITE_FAILED'
  | 'ACTIVITY_EVENTS_FETCH_FAILED'
  | 'ACTIVITY_EVENTS_QUERY_ERROR'
  | 'ACTIVITY_EVENT_UPSERT_QUEUED'
  | 'ACTIVITY_EVENT_SYNC_ERROR'
  | 'ACTIVITY_ONLINE_RETRY_FAILED'
  // Personal Data Sync Service
  | 'SYNC_QUEUE_PERSIST_FAILED'
  | 'SYNC_EXTERNAL_RECOVERY_FAILED'
  | 'SYNC_ONLINE_RETRY_FAILED'
  | 'SYNC_FAVORITES_FETCH_FAILED'
  | 'SYNC_FAVORITES_QUERY_ERROR'
  | 'SYNC_FAVORITE_UPSERT_FAILED'
  | 'SYNC_FAVORITE_SAVE_ERROR'
  | 'SYNC_FAVORITE_DELETE_FAILED'
  | 'SYNC_FAVORITE_DELETE_ERROR'
  | 'SYNC_FAVORITES_CLEAR_FAILED'
  | 'SYNC_FAVORITES_CLEAR_ERROR'
  | 'SYNC_BOOKMARKS_FETCH_FAILED'
  | 'SYNC_BOOKMARKS_QUERY_ERROR'
  | 'SYNC_BOOKMARK_UPSERT_FAILED'
  | 'SYNC_BOOKMARK_SAVE_ERROR'
  | 'SYNC_BOOKMARK_DELETE_FAILED'
  | 'SYNC_BOOKMARK_DELETE_ERROR'
  | 'SYNC_RECENT_VIEWS_FETCH_FAILED'
  | 'SYNC_RECENT_VIEWS_QUERY_ERROR'
  | 'SYNC_RECENT_VIEW_UPSERT_FAILED'
  | 'SYNC_RECENT_VIEW_SAVE_ERROR'
  | 'SYNC_RECENT_VIEW_DELETE_FAILED'
  | 'SYNC_RECENT_VIEW_DELETE_ERROR'
  | 'SYNC_PROGRESS_FETCH_FAILED'
  | 'SYNC_PROGRESS_QUERY_ERROR'
  | 'SYNC_PROGRESS_RPC_FAILED'
  | 'SYNC_PROGRESS_RPC_ERROR'
  | 'SYNC_PROGRESS_RENAME_FAILED'
  | 'SYNC_PROGRESS_SAVE_FAILED'
  | 'SYNC_PROGRESS_SAVE_ERROR'
  | 'SYNC_PROGRESS_DELETE_FAILED'
  | 'SYNC_PROGRESS_DELETE_ERROR'
  | 'SYNC_REVIEWS_FETCH_FAILED'
  | 'SYNC_REVIEWS_QUERY_ERROR'
  | 'SYNC_REVIEW_UPSERT_FAILED'
  | 'SYNC_REVIEW_SAVE_ERROR'
  | 'SYNC_REVIEW_DELETE_FAILED'
  | 'SYNC_REVIEW_DELETE_ERROR'
  | 'SYNC_REVIEWS_CLEAR_FAILED'
  | 'SYNC_REVIEWS_CLEAR_ERROR'
  | 'SYNC_SETTINGS_FETCH_FAILED'
  | 'SYNC_SETTINGS_QUERY_ERROR'
  | 'SYNC_SETTINGS_SAVE_FAILED'
  | 'SYNC_SETTINGS_SAVE_ERROR'
  // Migration & Roadmap Services
  | 'MIGRATION_LOCK_RPC_FALLBACK'
  | 'MIGRATION_LOCK_FALLBACK'
  | 'MIGRATION_COMPLETION_RPC_FALLBACK'
  | 'ROADMAP_CACHE_READ_FAILED'
  | 'ROADMAP_FETCH_FAILED'
  | 'ROADMAP_CACHE_WRITE_FAILED'
  | 'ROADMAP_FETCH_ERROR'
  | 'ROADMAP_ONLINE_RETRY_FAILED';

export type DiagnosticResourceType =
  | 'auth'
  | 'session'
  | 'notes'
  | 'note_versions'
  | 'favorites'
  | 'bookmarks'
  | 'recent_views'
  | 'reading_progress'
  | 'study_reviews'
  | 'settings'
  | 'learning_activity'
  | 'roadmap'
  | 'migration'
  | 'content_registry'
  | 'sync_queue'
  | 'preview';

export interface DiagnosticMetadata {
  resourceType?: DiagnosticResourceType;
  operation?: 'fetch' | 'upsert' | 'delete' | 'clear' | 'query' | 'rpc' | 'hydrate' | 'persist' | 'restore' | 'render' | 'sync' | 'cleanup' | 'lock' | 'signout';
  statusCode?: number;
  errorCategory?: SafeErrorCategory;
  fallbackUsed?: boolean;
  retryQueued?: boolean;
  offline?: boolean;
}

export interface DiagnosticOptions {
  err?: unknown;
  meta?: DiagnosticMetadata;
  devOnly?: boolean;
}

const ALLOWED_RESOURCE_TYPES = new Set<string>([
  'auth',
  'session',
  'notes',
  'note_versions',
  'favorites',
  'bookmarks',
  'recent_views',
  'reading_progress',
  'study_reviews',
  'settings',
  'learning_activity',
  'roadmap',
  'migration',
  'content_registry',
  'sync_queue',
  'preview',
]);

const ALLOWED_OPERATIONS = new Set<string>([
  'fetch',
  'upsert',
  'delete',
  'clear',
  'query',
  'rpc',
  'hydrate',
  'persist',
  'restore',
  'render',
  'sync',
  'cleanup',
  'lock',
  'signout',
]);

const ALLOWED_ERROR_CATEGORIES = new Set<string>([
  'AUTH_UNAUTHORIZED',
  'AUTH_FORBIDDEN',
  'RATE_LIMITED',
  'NETWORK_ERROR',
  'TIMEOUT_ERROR',
  'STORAGE_QUOTA_EXCEEDED',
  'INDEXEDDB_ERROR',
  'DATABASE_ERROR',
  'SCHEMA_MISSING',
  'VALIDATION_ERROR',
  'CONFLICT_ERROR',
  'NOT_FOUND',
  'WEBAUTHN_ERROR',
  'RENDER_ERROR',
  'UNKNOWN_ERROR',
]);

function isDevRuntime(): boolean {
  try {
    return typeof import.meta !== 'undefined' && Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
}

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

/**
 * Maps an unknown thrown value or SDK error object to a finite SafeErrorCategory.
 * Never calls String(err), err.toString(), JSON.stringify(err), or extracts raw err.message.
 */
export function categorizeError(err: unknown): SafeErrorCategory {
  if (err === null || err === undefined) {
    return 'UNKNOWN_ERROR';
  }

  const statusVal = safeReadProp(err, 'status') ?? safeReadProp(err, 'statusCode');
  if (typeof statusVal === 'number' && Number.isInteger(statusVal)) {
    if (statusVal === 401) return 'AUTH_UNAUTHORIZED';
    if (statusVal === 403) return 'AUTH_FORBIDDEN';
    if (statusVal === 404) return 'NOT_FOUND';
    if (statusVal === 409) return 'CONFLICT_ERROR';
    if (statusVal === 422 || statusVal === 400) return 'VALIDATION_ERROR';
    if (statusVal === 429) return 'RATE_LIMITED';
    if (statusVal >= 500 && statusVal <= 599) return 'DATABASE_ERROR';
  }

  const codeVal = safeReadProp(err, 'code');
  if (typeof codeVal === 'string') {
    const codeUpper = codeVal.toUpperCase();
    if (codeUpper === 'UNAUTHORIZED' || codeUpper === 'PGRST301') return 'AUTH_UNAUTHORIZED';
    if (codeUpper === 'FORBIDDEN' || codeUpper === '42501') return 'AUTH_FORBIDDEN';
    if (codeUpper === 'PGRST202' || codeUpper === '42883' || codeUpper === '42P01') return 'SCHEMA_MISSING';
    if (codeUpper === 'PGRST116') return 'NOT_FOUND';
    if (codeUpper === '23505') return 'CONFLICT_ERROR';
    if (codeUpper === '22P02' || codeUpper === '23502' || codeUpper === '23514') return 'VALIDATION_ERROR';
    if (codeUpper === 'NETWORK_ERROR' || codeUpper === 'ECONNREFUSED' || codeUpper === 'ENOTFOUND') return 'NETWORK_ERROR';
    if (codeUpper === 'ETIMEDOUT' || codeUpper === 'ABORT_ERR') return 'TIMEOUT_ERROR';
    if (codeUpper === 'WEBAUTHN_CONFIG_ERROR') return 'WEBAUTHN_ERROR';
  }

  const nameVal = safeReadProp(err, 'name');
  if (typeof nameVal === 'string') {
    if (nameVal === 'QuotaExceededError') return 'STORAGE_QUOTA_EXCEEDED';
    if (nameVal === 'AbortError' || nameVal === 'TimeoutError') return 'TIMEOUT_ERROR';
    if (nameVal === 'DOMException') return 'INDEXEDDB_ERROR';
    if (nameVal === 'AuthApiError' || nameVal === 'AuthSessionMissingError') return 'AUTH_UNAUTHORIZED';
    if (nameVal === 'TypeError') return 'NETWORK_ERROR';
  }

  return 'UNKNOWN_ERROR';
}

/**
 * Validates both keys and values of diagnostic metadata, omitting any unrecognized
 * or potentially sensitive values.
 */
export function sanitizeDiagnosticMetadata(
  meta: DiagnosticMetadata | undefined,
  err?: unknown
): Record<string, string | number | boolean> {
  const sanitized: Record<string, string | number | boolean> = {};

  if (err !== undefined) {
    sanitized.errorCategory = categorizeError(err);
  }

  if (!meta || typeof meta !== 'object') {
    return sanitized;
  }

  try {
    if (typeof meta.resourceType === 'string' && ALLOWED_RESOURCE_TYPES.has(meta.resourceType)) {
      sanitized.resourceType = meta.resourceType;
    }
    if (typeof meta.operation === 'string' && ALLOWED_OPERATIONS.has(meta.operation)) {
      sanitized.operation = meta.operation;
    }
    if (
      typeof meta.statusCode === 'number' &&
      Number.isInteger(meta.statusCode) &&
      meta.statusCode >= 100 &&
      meta.statusCode <= 599
    ) {
      sanitized.statusCode = meta.statusCode;
    }
    if (typeof meta.errorCategory === 'string' && ALLOWED_ERROR_CATEGORIES.has(meta.errorCategory)) {
      sanitized.errorCategory = meta.errorCategory;
    }
    if (typeof meta.fallbackUsed === 'boolean') {
      sanitized.fallbackUsed = meta.fallbackUsed;
    }
    if (typeof meta.retryQueued === 'boolean') {
      sanitized.retryQueued = meta.retryQueued;
    }
    if (typeof meta.offline === 'boolean') {
      sanitized.offline = meta.offline;
    }
  } catch {
    // Never throw on malformed metadata
  }

  return sanitized;
}

/**
 * Emits a privacy-safe diagnostic log with a stable event code, fixed message,
 * and strictly validated metadata.
 */
export function logDiagnostic(
  severity: DiagnosticSeverity,
  eventCode: DiagnosticEventCode,
  message: string,
  options?: DiagnosticOptions
): void {
  try {
    if (options?.devOnly && !isDevRuntime()) {
      return;
    }

    const safeMeta = sanitizeDiagnosticMetadata(options?.meta, options?.err);
    const hasMeta = Object.keys(safeMeta).length > 0;
    const prefix = `[${eventCode}] ${message}`;

    if (typeof console === 'undefined') {
      return;
    }

    if (severity === 'error' && typeof console.error === 'function') {
      if (hasMeta) {
        console.error(prefix, safeMeta);
      } else {
        console.error(prefix);
      }
    } else if (severity === 'warn' && typeof console.warn === 'function') {
      if (hasMeta) {
        console.warn(prefix, safeMeta);
      } else {
        console.warn(prefix);
      }
    } else if (severity === 'info' && typeof console.info === 'function') {
      if (hasMeta) {
        console.info(prefix, safeMeta);
      } else {
        console.info(prefix);
      }
    }
  } catch {
    // Diagnostics must never interfere with application business logic
  }
}
