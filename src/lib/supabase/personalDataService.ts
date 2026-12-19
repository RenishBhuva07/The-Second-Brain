import type { SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './client.ts';
import type { Database } from '../../types/database.ts';
import type { Settings } from '../../context/SettingsContext.tsx';
import type { RecentView } from '../../context/UserDataContext.tsx';
import type { RevisionRecord } from '../../types/revision.ts';
import type { RevisionStore } from '../revisionService.ts';
import { slugToUUID } from '../uuid.ts';

// Storage keys controlling activation and migration status
export const MIGRATION_COMPLETED_KEY = 'second-brain.migration.completed';
export const SYNC_PERSONAL_DATA_STORAGE_KEY = 'second-brain.sync.personal-data-enabled';
export const SYNC_REMOTE_NOTES_STORAGE_KEY = 'second-brain.sync.remote-notes-enabled';
export const UNSYNCHRONIZED_OPS_STORAGE_KEY = 'second-brain.sync.unsynchronized-ops';

/**
 * Checks whether remote persistence of custom notes and canonical overrides is enabled.
 * Authoritative: enabled by default for authenticated sessions.
 */
export function isRemoteNotePersistenceEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const explicitlyDisabled = localStorage.getItem(SYNC_REMOTE_NOTES_STORAGE_KEY) === 'false';
    if (explicitlyDisabled) return false;
    return true;
  } catch {
    return true;
  }
}

/**
 * Programmatically enables or disables remote note CRUD persistence.
 */
export function setRemoteNotePersistenceEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      localStorage.setItem(SYNC_REMOTE_NOTES_STORAGE_KEY, 'true');
    } else {
      localStorage.setItem(SYNC_REMOTE_NOTES_STORAGE_KEY, 'false');
    }
  } catch {
    // Storage access unavailable
  }
}

/**
 * Checks whether Phase 5 migration has been successfully completed and verified.
 * Once completed, Supabase becomes the primary authoritative source of truth.
 */
export function isPhase5MigrationCompleted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(MIGRATION_COMPLETED_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Programmatically marks Phase 5 migration status.
 */
export function setPhase5MigrationCompleted(completed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (completed) {
      localStorage.setItem(MIGRATION_COMPLETED_KEY, 'true');
    } else {
      localStorage.removeItem(MIGRATION_COMPLETED_KEY);
    }
  } catch {
    // Storage access unavailable
  }
}

/**
 * Checks whether remote synchronization of personal data is actively enabled.
 * Authoritative: enabled by default for authenticated workspace sessions.
 */
export function isPersonalDataSyncEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const explicitlyDisabled = localStorage.getItem(SYNC_PERSONAL_DATA_STORAGE_KEY) === 'false';
    if (explicitlyDisabled) return false;
    return true;
  } catch {
    return true;
  }
}

/**
 * Programmatically enables or disables remote personal data synchronization.
 */
export function setPersonalDataSyncEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      localStorage.setItem(SYNC_PERSONAL_DATA_STORAGE_KEY, 'true');
    } else {
      localStorage.setItem(SYNC_PERSONAL_DATA_STORAGE_KEY, 'false');
    }
  } catch {
    // Storage access unavailable
  }
}

// ============================================================================
// SESSION GENERATION, AUTH BRIDGE & STALE REQUEST INVALIDATION
// ============================================================================

let currentSessionEpoch = 0;
let currentSessionUserId: string | null = null;
let authRevokedLock = false;

type AuthErrorHandler = (context: { code?: string; message?: string }) => Promise<void> | void;
type SessionVerifier = (options?: { urgent?: boolean }) => Promise<boolean>;

let authErrorHandler: AuthErrorHandler | null = null;
let sessionVerifier: SessionVerifier | null = null;

export function registerAuthErrorHandler(handler: AuthErrorHandler | null): void {
  authErrorHandler = handler;
}

export function registerSessionVerifier(verifier: SessionVerifier | null): void {
  sessionVerifier = verifier;
}

export function isPotentialAuthOrRlsError(err: unknown): boolean {
  if (!err) return false;
  const obj = typeof err === 'object' ? (err as { code?: unknown; status?: unknown; message?: unknown }) : null;
  const code = typeof obj?.code === 'string' ? obj.code : '';
  const status = typeof obj?.status === 'number' ? obj.status : 0;
  const msg = (
    err instanceof Error
      ? err.message
      : typeof obj?.message === 'string'
        ? obj.message
        : String(err)
  ).toLowerCase();

  return (
    code === '42501' ||
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    status === 401 ||
    status === 403 ||
    msg.includes('row-level security') ||
    msg.includes('jwt') ||
    msg.includes('unauthorized') ||
    msg.includes('auth session missing') ||
    msg.includes('session was revoked') ||
    msg.includes('session_revoked')
  );
}

export async function reportAuthOrRlsError(err: unknown): Promise<void> {
  if (!isPotentialAuthOrRlsError(err)) return;
  const obj = typeof err === 'object' && err !== null ? (err as { code?: unknown; message?: unknown }) : null;
  const code = typeof obj?.code === 'string' ? obj.code : undefined;
  const message =
    err instanceof Error
      ? err.message
      : typeof obj?.message === 'string'
        ? obj.message
        : undefined;
  if (authErrorHandler) {
    await authErrorHandler({ code, message });
  }
}

/**
 * Verifies with the centralized auth layer before accepting a suspicious empty dataset.
 * Returns true if session is confirmed valid (or offline/temporarily unverifiable when not revoked),
 * false if session is confirmed revoked/unauthorized.
 */
export async function verifySessionAuthorization(urgent = true): Promise<boolean> {
  if (authRevokedLock) return false;
  if (!sessionVerifier) return Boolean(currentSessionUserId);
  return sessionVerifier({ urgent });
}

export function isSyncSessionRevoked(): boolean {
  return authRevokedLock;
}

/**
 * Sets the active authenticated sync session.
 * Increments epoch to immediately invalidate any stale in-flight responses.
 */
export function setActiveSyncSession(userId: string | null): void {
  currentSessionEpoch += 1;
  currentSessionUserId = userId;
  authRevokedLock = false;
  if (userId) {
    if (globalSyncStatus === 'auth_revoked') {
      globalSyncStatus = 'synced';
      lastSyncError = null;
    }
  }
  notifySyncStatusChange();
}

/**
 * Invalidates the current session on lock, sign-out, or confirmed revocation.
 */
export function invalidateSyncSession(options?: { revoked?: boolean; errorMessage?: string | null }): void {
  currentSessionEpoch += 1;
  currentSessionUserId = null;
  const revoked = Boolean(options?.revoked);
  authRevokedLock = revoked;
  globalSyncStatus = revoked ? 'auth_revoked' : 'synced';
  inFlightCount = 0;
  lastSyncedAt = null;
  lastSyncError = revoked
    ? options?.errorMessage ?? 'Your session has ended. Please sign in again.'
    : null;
  notifySyncStatusChange();
}

/**
 * Returns current session state for guard checks.
 */
export function getCurrentSyncSession(): { epoch: number; userId: string | null } {
  return { epoch: currentSessionEpoch, userId: currentSessionUserId };
}

// ============================================================================
// SYNC STATUS & REACTIVE NOTIFICATIONS
// ============================================================================

export type SyncStatus =
  | 'synced'
  | 'syncing'
  | 'pending'
  | 'offline'
  | 'error'
  | 'auth_revoked';

export interface SyncStatusDetails {
  status: SyncStatus;
  hasConfirmedSync: boolean;
  lastSyncedAt: number | null;
  lastFailedAt: number | null;
  pendingCount: number;
  errorMessage: string | null;
  isOffline: boolean;
  isConfigured: boolean;
  isSyncEnabled: boolean;
  isAuthenticated: boolean;
  isAuthRevoked: boolean;
}

let globalSyncStatus: 'synced' | 'error' | 'auth_revoked' = 'synced';
const syncStatusListeners = new Set<(status: SyncStatus) => void>();
const syncDetailsListeners = new Set<(details: SyncStatusDetails) => void>();
let inFlightCount = 0;
let lastSyncedAt: number | null = null;
let lastFailedAt: number | null = null;
let lastSyncError: string | null = null;
const externalPendingCounts = new Map<string, number>();

export function updateExternalPendingCount(source: string, count: number): void {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (safeCount === 0) {
    externalPendingCounts.delete(source);
  } else {
    externalPendingCounts.set(source, safeCount);
  }
  notifySyncStatusChange();
}

function computeTotalPendingCount(): number {
  let count = unsynchronizedQueue.length;
  count += progressPendingPayloads.size;
  if (settingsPendingPayload) count += 1;
  for (const ext of externalPendingCounts.values()) {
    count += ext;
  }
  return count;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function getSyncStatusDetails(): SyncStatusDetails {
  const isOffline = isBrowserOffline();
  const isConfigured = isSupabaseConfigured();
  const isSyncEnabled = isPersonalDataSyncEnabled();
  const isAuthenticated = Boolean(currentSessionUserId) && !authRevokedLock;
  const isAuthRevoked = authRevokedLock || globalSyncStatus === 'auth_revoked';
  const pendingCount = computeTotalPendingCount();
  const hasConfirmedSync = lastSyncedAt !== null;

  let status: SyncStatus;
  if (isAuthRevoked) {
    status = 'auth_revoked';
  } else if (isOffline) {
    status = 'offline';
  } else if (inFlightCount > 0) {
    status = 'syncing';
  } else if (globalSyncStatus === 'error' || lastSyncError !== null) {
    status = 'error';
  } else if (pendingCount > 0) {
    status = 'pending';
  } else if (hasConfirmedSync) {
    status = 'synced';
  } else {
    status = 'offline';
  }

  return {
    status,
    hasConfirmedSync,
    lastSyncedAt,
    lastFailedAt,
    pendingCount,
    errorMessage: lastSyncError,
    isOffline,
    isConfigured,
    isSyncEnabled,
    isAuthenticated,
    isAuthRevoked,
  };
}

export function getSyncStatus(): SyncStatus {
  return getSyncStatusDetails().status;
}

export function getSyncStatusSnapshot(): SyncStatus {
  return getSyncStatus();
}

export function getSyncStatusDetailsSnapshot(): SyncStatusDetails {
  return getSyncStatusDetails();
}

export function subscribeSyncStatus(listener: (status: SyncStatus) => void): () => void {
  syncStatusListeners.add(listener);
  listener(getSyncStatus());
  return () => {
    syncStatusListeners.delete(listener);
  };
}

export function subscribeSyncStatusDetails(listener: (details: SyncStatusDetails) => void): () => void {
  syncDetailsListeners.add(listener);
  listener(getSyncStatusDetails());
  return () => {
    syncDetailsListeners.delete(listener);
  };
}

function notifySyncStatusChange(): void {
  const details = getSyncStatusDetails();
  for (const listener of syncStatusListeners) {
    try {
      listener(details.status);
    } catch {
      // Ignore listener error
    }
  }
  for (const listener of syncDetailsListeners) {
    try {
      listener(details);
    } catch {
      // Ignore listener error
    }
  }
}

export function beginSyncOperation(): void {
  inFlightCount += 1;
  notifySyncStatusChange();
}

export function endSyncOperation(
  failed = false,
  isPermanentError = false,
  errorMessage?: string | null,
  recordSuccess = true
): void {
  inFlightCount = Math.max(0, inFlightCount - 1);
  if (failed || isPermanentError) {
    lastFailedAt = Date.now();
    if (errorMessage) {
      lastSyncError = errorMessage;
    } else if (!lastSyncError) {
      lastSyncError = 'Failed to synchronize changes with Supabase.';
    }
    if (globalSyncStatus !== 'auth_revoked' && (isPermanentError || !isBrowserOffline())) {
      globalSyncStatus = 'error';
    }
  } else {
    if (recordSuccess) {
      lastSyncedAt = Date.now();
      lastSyncError = null;
      if (globalSyncStatus !== 'auth_revoked') {
        globalSyncStatus = 'synced';
      }
    } else if (unsynchronizedQueue.length === 0 && globalSyncStatus !== 'auth_revoked') {
      globalSyncStatus = 'synced';
    }
  }
  notifySyncStatusChange();
}

// ============================================================================
// UNSYNCHRONIZED QUEUE & RETRY MECHANISM
// ============================================================================

export interface UnsynchronizedOp {
  id: string;
  key: string;
  type:
    | 'favorite_upsert'
    | 'favorite_delete'
    | 'bookmark_upsert'
    | 'bookmark_delete'
    | 'recent_view_upsert'
    | 'reading_progress_upsert'
    | 'study_review_upsert'
    | 'study_review_delete'
    | 'settings_upsert';
  userId: string;
  payload: any;
  timestamp: number;
  retryCount: number;
}

function getOpKey(type: UnsynchronizedOp['type'], payload: any): string {
  switch (type) {
    case 'favorite_upsert':
    case 'favorite_delete':
    case 'bookmark_upsert':
    case 'bookmark_delete':
    case 'recent_view_upsert':
    case 'reading_progress_upsert':
      return `${type}:${payload?.slug}`;
    case 'study_review_upsert':
      return `${type}:${payload?.record?.id}`;
    case 'study_review_delete':
      return `${type}:${payload?.revisionId}`;
    case 'settings_upsert':
      return `${type}:settings`;
    default:
      return `${type}:${Date.now()}`;
  }
}

function loadUnsynchronizedQueue(): UnsynchronizedOp[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(UNSYNCHRONIZED_OPS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveUnsynchronizedQueue(queue: UnsynchronizedOp[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (queue.length === 0) {
      localStorage.removeItem(UNSYNCHRONIZED_OPS_STORAGE_KEY);
    } else {
      localStorage.setItem(UNSYNCHRONIZED_OPS_STORAGE_KEY, JSON.stringify(queue));
    }
  } catch (err) {
    console.warn('[PersonalDataService] Failed to persist unsynchronized queue to localStorage:', err);
  }
  notifySyncStatusChange();
}

let unsynchronizedQueue: UnsynchronizedOp[] = loadUnsynchronizedQueue();

export function reloadUnsynchronizedQueueFromStorage(): void {
  unsynchronizedQueue = loadUnsynchronizedQueue();
  notifySyncStatusChange();
}

export function getUnsynchronizedOpsCount(): number {
  return unsynchronizedQueue.length;
}

export function queueFailedOperation(
  type: UnsynchronizedOp['type'],
  userId: string,
  payload: any
): void {
  const key = getOpKey(type, payload);
  // Deduplicate against existing operations for the same target entity,
  // preserving monotonic progress high-water mark for reading_progress_upsert.
  const existingOp = unsynchronizedQueue.find((op) => op.userId === userId && op.key === key);
  const filtered = unsynchronizedQueue.filter((op) => !(op.userId === userId && op.key === key));

  let effectivePayload = payload;
  if (
    type === 'reading_progress_upsert' &&
    existingOp?.payload &&
    typeof existingOp.payload.progress === 'number' &&
    typeof payload?.progress === 'number'
  ) {
    effectivePayload = {
      ...payload,
      progress: Math.max(existingOp.payload.progress, payload.progress),
      noteId: payload.noteId ?? existingOp.payload.noteId ?? null,
    };
  }

  const op: UnsynchronizedOp = {
    id: `sync_fail_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    key,
    type,
    userId,
    payload: effectivePayload,
    timestamp: Date.now(),
    retryCount: 0,
  };
  filtered.push(op);
  unsynchronizedQueue = filtered;
  saveUnsynchronizedQueue(unsynchronizedQueue);
}

/**
 * Retries all unsynchronized operations in order with bounded exponential backoff.
 * Preserves recoverable operations across failures (never silently drops after 5 retries)
 * and pauses immediately if authorization is revoked or uncertain.
 */
export async function retryUnsynchronizedOperations(
  client: SupabaseClient<Database> = supabase
): Promise<void> {
  if (unsynchronizedQueue.length === 0) return;
  if (!currentSessionUserId || authRevokedLock) return;

  const remaining: UnsynchronizedOp[] = [];
  let pauseRemaining = false;
  let hadFailure = false;
  beginSyncOperation();

  try {
    for (const op of [...unsynchronizedQueue]) {
      if (pauseRemaining || authRevokedLock || op.userId !== currentSessionUserId) {
        remaining.push(op);
        continue;
      }

      // Check exponential backoff window: min(30s, 1s * 2^min(retryCount, 5))
      if (op.retryCount > 0) {
        const backoffMs = Math.min(30000, 1000 * Math.pow(2, Math.min(op.retryCount, 5)));
        if (Date.now() - op.timestamp < backoffMs) {
          remaining.push(op);
          continue;
        }
      }

      try {
        let success = false;
        switch (op.type) {
          case 'favorite_upsert':
            success = await upsertRemoteFavorite(op.userId, op.payload.slug, op.payload.noteId, client, true);
            break;
          case 'favorite_delete':
            success = await deleteRemoteFavorite(op.userId, op.payload.slug, client, true);
            break;
          case 'bookmark_upsert':
            success = await upsertRemoteBookmark(op.userId, op.payload.slug, op.payload.noteId, client, true);
            break;
          case 'bookmark_delete':
            success = await deleteRemoteBookmark(op.userId, op.payload.slug, client, true);
            break;
          case 'recent_view_upsert':
            success = await upsertRemoteRecentView(op.userId, op.payload.slug, op.payload.viewedAt, op.payload.noteId, client, true);
            break;
          case 'reading_progress_upsert': {
            const persisted = await executeUpsertReadingProgress(
              op.userId,
              op.payload.slug,
              op.payload.progress,
              op.payload.noteId,
              client,
              true
            );
            success = persisted !== null;
            break;
          }
          case 'study_review_upsert':
            success = await upsertRemoteStudyReview(op.userId, op.payload.record, client, true);
            break;
          case 'study_review_delete':
            success = await deleteRemoteStudyReview(op.userId, op.payload.revisionId, client, true);
            break;
          case 'settings_upsert':
            success = await executeUpsertUserSettings(
              op.userId,
              op.payload.settings,
              op.payload.sidebarExpandedCategories,
              client,
              true
            );
            break;
        }

        if (!success) {
          hadFailure = true;
          op.retryCount += 1;
          op.timestamp = Date.now();
          remaining.push(op);
          if (authRevokedLock) {
            pauseRemaining = true;
          }
        }
      } catch (err) {
        hadFailure = true;
        if (isPotentialAuthOrRlsError(err)) {
          void reportAuthOrRlsError(err);
          pauseRemaining = true;
        }
        op.retryCount += 1;
        op.timestamp = Date.now();
        remaining.push(op);
      }
    }

    unsynchronizedQueue = remaining;
    saveUnsynchronizedQueue(unsynchronizedQueue);
  } finally {
    endSyncOperation(hadFailure || remaining.length > 0, false, undefined, !hadFailure && remaining.length === 0);
  }
}

// Auto-retry on browser online event and refresh sync status on connectivity transitions
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    notifySyncStatusChange();
    if (isPersonalDataSyncEnabled()) {
      retryUnsynchronizedOperations().catch((err) =>
        console.warn('[PersonalDataService] Auto-retry on online failed:', err)
      );
    }
  });
  window.addEventListener('offline', () => {
    notifySyncStatusChange();
  });
}

// ============================================================================
// UUID RESOLUTION & VALIDATION
// ============================================================================

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function toValidUuidOrNull(id?: string | null): string | null {
  if (!id) return null;
  return UUID_REGEX.test(id) ? id : null;
}

export function resolveNoteUuid(slug: string, candidateId?: string | null): string | null {
  const validCandidate = toValidUuidOrNull(candidateId);
  if (validCandidate) return validCandidate;
  if (!slug) return null;
  try {
    return slugToUUID(slug);
  } catch {
    return null;
  }
}

// ============================================================================
// DEBOUNCED QUEUE MANAGERS & FLUSH HANDLERS
// ============================================================================

interface PendingProgressWrite {
  userId: string;
  slug: string;
  progress: number;
  noteId?: string | null;
}

const progressPendingPayloads = new Map<string, PendingProgressWrite>();
const progressDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const progressInFlight = new Map<string, Promise<void>>();

interface PendingSettingsWrite {
  userId: string;
  settings: Settings;
  sidebarExpandedCategories?: string[];
}

let settingsPendingPayload: PendingSettingsWrite | null = null;
let settingsDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let settingsInFlight: Promise<void> | null = null;

/**
 * Safely flushes all pending debounced writes before intentional lock or sign-out.
 * Ensures recent user changes are not lost when closing the session.
 */
export async function flushPendingSyncOperations(
  client: SupabaseClient<Database> = supabase
): Promise<void> {
  const flushPromises: Promise<void>[] = [];

  // 1. Flush pending reading progress
  for (const [slug, timer] of progressDebounceTimers.entries()) {
    clearTimeout(timer);
    const payload = progressPendingPayloads.get(slug);
    if (payload) {
      flushPromises.push(
        executeUpsertReadingProgress(
          payload.userId,
          payload.slug,
          payload.progress,
          payload.noteId,
          client
        ).then(() => undefined)
      );
    }
  }
  progressDebounceTimers.clear();
  progressPendingPayloads.clear();

  // Await in-flight progress writes
  for (const p of progressInFlight.values()) {
    flushPromises.push(p);
  }
  progressInFlight.clear();

  // 2. Flush pending settings
  if (settingsDebounceTimer && settingsPendingPayload) {
    clearTimeout(settingsDebounceTimer);
    settingsDebounceTimer = null;
    flushPromises.push(
      executeUpsertUserSettings(
        settingsPendingPayload.userId,
        settingsPendingPayload.settings,
        settingsPendingPayload.sidebarExpandedCategories,
        client
      ).then(() => undefined)
    );
    settingsPendingPayload = null;
  }

  if (settingsInFlight) {
    flushPromises.push(settingsInFlight);
    settingsInFlight = null;
  }

  // Await all flush writes with settled error suppression
  await Promise.allSettled(flushPromises);
}

/**
 * Cancels all pending timers without executing them (used only during hard reset).
 */
export function cancelPendingSyncOperations(): void {
  for (const timer of progressDebounceTimers.values()) {
    clearTimeout(timer);
  }
  progressDebounceTimers.clear();
  progressPendingPayloads.clear();
  progressInFlight.clear();

  if (settingsDebounceTimer) {
    clearTimeout(settingsDebounceTimer);
    settingsDebounceTimer = null;
  }
  settingsPendingPayload = null;
  settingsInFlight = null;
  notifySyncStatusChange();
}

// ============================================================================
// 1. FAVORITES SYNCHRONIZATION (user_favorites)
// ============================================================================

export async function fetchRemoteFavorites(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<string[]> {
  const session = getCurrentSyncSession();
  beginSyncOperation();
  try {
    const { data, error } = await client
      .from('user_favorites')
      .select('slug')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    // Guard against stale response from a prior session
    if (session.epoch !== currentSessionEpoch || currentSessionUserId !== userId) {
      endSyncOperation(false, false, null, false);
      return [];
    }

    if (error) {
      console.warn('[PersonalDataService] Failed to fetch remote favorites:', error.message);
      endSyncOperation(true, false, error.message);
      return [];
    }

    endSyncOperation(false);
    return (data || []).map((row) => row.slug);
  } catch (err) {
    console.warn('[PersonalDataService] Error querying user_favorites:', err);
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to fetch favorites');
    return [];
  }
}

export async function upsertRemoteFavorite(
  userId: string,
  slug: string,
  noteId?: string | null,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (!userId || !slug || authRevokedLock) return false;
  beginSyncOperation();
  try {
    const resolvedId = resolveNoteUuid(slug, noteId);
    const { error } = await client.from('user_favorites').upsert(
      {
        user_id: userId,
        slug,
        note_id: resolvedId,
      },
      { onConflict: 'user_id,slug' }
    );

    if (error) {
      console.warn('[PersonalDataService] Failed to upsert remote favorite:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('favorite_upsert', userId, { slug, noteId });
      }
      endSyncOperation(true, false, error.message);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error saving remote favorite:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('favorite_upsert', userId, { slug, noteId });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to save favorite');
    return false;
  }
}

export async function deleteRemoteFavorite(
  userId: string,
  slug: string,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (!userId || !slug || authRevokedLock) return false;
  beginSyncOperation();
  try {
    const { error } = await client
      .from('user_favorites')
      .delete()
      .eq('user_id', userId)
      .eq('slug', slug);

    if (error) {
      console.warn('[PersonalDataService] Failed to delete remote favorite:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('favorite_delete', userId, { slug });
      }
      endSyncOperation(true, false, error.message);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error deleting remote favorite:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('favorite_delete', userId, { slug });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to delete favorite');
    return false;
  }
}

export async function clearAllRemoteFavorites(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<boolean> {
  if (!userId) return false;
  try {
    const { error } = await client
      .from('user_favorites')
      .delete()
      .eq('user_id', userId);

    if (error) {
      console.warn('[PersonalDataService] Failed to clear remote favorites:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error clearing remote favorites:', err);
    return false;
  }
}

// ============================================================================
// 2. BOOKMARKS SYNCHRONIZATION (user_bookmarks)
// ============================================================================

export async function fetchRemoteBookmarks(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<string[]> {
  const session = getCurrentSyncSession();
  beginSyncOperation();
  try {
    const { data, error } = await client
      .from('user_bookmarks')
      .select('slug')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (session.epoch !== currentSessionEpoch || currentSessionUserId !== userId) {
      endSyncOperation(false, false, null, false);
      return [];
    }

    if (error) {
      console.warn('[PersonalDataService] Failed to fetch remote bookmarks:', error.message);
      endSyncOperation(true, false, error.message);
      return [];
    }

    endSyncOperation(false);
    return (data || []).map((row) => row.slug);
  } catch (err) {
    console.warn('[PersonalDataService] Error querying user_bookmarks:', err);
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to fetch bookmarks');
    return [];
  }
}

export async function upsertRemoteBookmark(
  userId: string,
  slug: string,
  noteId?: string | null,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (!userId || !slug || authRevokedLock) return false;
  beginSyncOperation();
  try {
    const resolvedId = resolveNoteUuid(slug, noteId);
    const { error } = await client.from('user_bookmarks').upsert(
      {
        user_id: userId,
        slug,
        note_id: resolvedId,
      },
      { onConflict: 'user_id,slug' }
    );

    if (error) {
      console.warn('[PersonalDataService] Failed to upsert remote bookmark:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('bookmark_upsert', userId, { slug, noteId });
      }
      endSyncOperation(true, false, error.message);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error saving remote bookmark:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('bookmark_upsert', userId, { slug, noteId });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to save bookmark');
    return false;
  }
}

export async function deleteRemoteBookmark(
  userId: string,
  slug: string,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (!userId || !slug || authRevokedLock) return false;
  beginSyncOperation();
  try {
    const { error } = await client
      .from('user_bookmarks')
      .delete()
      .eq('user_id', userId)
      .eq('slug', slug);

    if (error) {
      console.warn('[PersonalDataService] Failed to delete remote bookmark:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('bookmark_delete', userId, { slug });
      }
      endSyncOperation(true, false, error.message);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error deleting remote bookmark:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('bookmark_delete', userId, { slug });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to delete bookmark');
    return false;
  }
}

// ============================================================================
// 3. RECENT VIEWS SYNCHRONIZATION (user_recent_views)
// ============================================================================

export const MAX_RECENT_VIEWS_LIMIT = 5;

export async function fetchRemoteRecentViews(
  userId: string,
  limit: number = MAX_RECENT_VIEWS_LIMIT,
  client: SupabaseClient<Database> = supabase
): Promise<RecentView[]> {
  const session = getCurrentSyncSession();
  beginSyncOperation();
  try {
    const effectiveLimit = Math.min(Math.max(1, limit), MAX_RECENT_VIEWS_LIMIT);
    const { data, error } = await client
      .from('user_recent_views')
      .select('slug, viewed_at, note_id')
      .eq('user_id', userId)
      .order('viewed_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(effectiveLimit);

    if (session.epoch !== currentSessionEpoch || currentSessionUserId !== userId) {
      endSyncOperation(false, false, null, false);
      return [];
    }

    if (error) {
      console.warn('[PersonalDataService] Failed to fetch remote recent views:', error.message);
      endSyncOperation(true, false, error.message);
      return [];
    }

    endSyncOperation(false);
    return (data || []).map((row) => ({
      slug: row.slug,
      viewedAt: new Date(row.viewed_at).getTime(),
      noteId: row.note_id ?? undefined,
    }));
  } catch (err) {
    console.warn('[PersonalDataService] Error querying user_recent_views:', err);
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to fetch recent views');
    return [];
  }
}

export async function upsertRemoteRecentView(
  userId: string,
  slug: string,
  viewedAtMs: number,
  noteId?: string | null,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (!userId || !slug || authRevokedLock) return false;
  beginSyncOperation();
  try {
    const resolvedId = resolveNoteUuid(slug, noteId);
    const { error } = await client.rpc('record_recent_view', {
      p_slug: slug,
      p_viewed_at: new Date(viewedAtMs).toISOString(),
      p_note_id: resolvedId ?? undefined,
    });

    if (error) {
      if (error.code === 'P0002') {
        // Note no longer exists remotely; do not keep retrying
        endSyncOperation(false);
        return false;
      }
      console.warn('[PersonalDataService] Failed to record remote recent view:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('recent_view_upsert', userId, { slug, viewedAt: viewedAtMs, noteId });
      }
      endSyncOperation(true, false, error.message);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error saving remote recent view:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('recent_view_upsert', userId, { slug, viewedAt: viewedAtMs, noteId });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to save recent view');
    return false;
  }
}

export async function deleteRemoteRecentView(
  userId: string,
  slug: string,
  client: SupabaseClient<Database> = supabase
): Promise<boolean> {
  if (!userId || !slug) return false;
  beginSyncOperation();
  try {
    const { error } = await client
      .from('user_recent_views')
      .delete()
      .eq('user_id', userId)
      .eq('slug', slug);

    if (error) {
      console.warn('[PersonalDataService] Failed to delete remote recent view:', error.message);
      endSyncOperation(true);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error deleting remote recent view:', err);
    endSyncOperation(true);
    return false;
  }
}

// ============================================================================
// 4. READING PROGRESS SYNCHRONIZATION (user_reading_progress)
// ============================================================================

export interface RemoteReadingProgressRecord {
  slug: string;
  noteId: string | null;
  progress: number;
  updatedAt?: string;
}

export interface FetchRemoteReadingProgressResult {
  records: RemoteReadingProgressRecord[];
  failed: boolean;
  stale?: boolean;
  errorMessage?: string;
}

export async function fetchRemoteReadingProgressRecords(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<FetchRemoteReadingProgressResult> {
  const session = getCurrentSyncSession();
  beginSyncOperation();
  try {
    const { data, error } = await client
      .from('user_reading_progress')
      .select('slug, note_id, progress, updated_at')
      .eq('user_id', userId);

    if (session.epoch !== currentSessionEpoch || currentSessionUserId !== userId) {
      endSyncOperation(false, false, null, false);
      return { records: [], failed: true, stale: true };
    }

    if (error) {
      console.warn('[PersonalDataService] Failed to fetch remote reading progress:', error.message);
      endSyncOperation(true, false, error.message);
      return { records: [], failed: true, errorMessage: error.message };
    }

    const records: RemoteReadingProgressRecord[] = (data || []).map((row) => ({
      slug: row.slug,
      noteId: row.note_id ?? null,
      progress: Number(row.progress),
      updatedAt: row.updated_at,
    }));
    endSyncOperation(false);
    return { records, failed: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch reading progress';
    console.warn('[PersonalDataService] Error querying user_reading_progress:', err);
    endSyncOperation(true, false, message);
    return { records: [], failed: true, errorMessage: message };
  }
}

export async function fetchRemoteReadingProgress(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<Record<string, number>> {
  const { records } = await fetchRemoteReadingProgressRecords(userId, client);
  const result: Record<string, number> = {};
  for (const row of records) {
    const existing = result[row.slug] ?? 0;
    result[row.slug] = Math.max(existing, Number.isFinite(row.progress) ? row.progress : 0);
  }
  return result;
}

async function executeUpsertReadingProgress(
  userId: string,
  slug: string,
  progress: number,
  noteId?: string | null,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<number | null> {
  if (authRevokedLock) return null;
  beginSyncOperation();
  try {
    const clampedProgress = Math.min(1, Math.max(0, Number(progress.toFixed(4))));
    const validNoteId = toValidUuidOrNull(noteId);
    const resolvedId = resolveNoteUuid(slug, validNoteId);

    // 1. Prefer atomic database-level monotonic RPC (GREATEST + slug-rename safe)
    if (typeof (client as unknown as { rpc?: unknown }).rpc === 'function') {
      try {
        const { data: rpcData, error: rpcError } = await client.rpc('upsert_reading_progress', {
          p_slug: slug,
          p_progress: clampedProgress,
          p_note_id: resolvedId ?? undefined,
        });

        if (!rpcError && rpcData && typeof rpcData === 'object') {
          const persisted = Number((rpcData as { progress?: unknown }).progress ?? clampedProgress);
          endSyncOperation(false);
          return Number.isFinite(persisted) ? persisted : clampedProgress;
        }

        if (
          rpcError &&
          rpcError.code !== 'PGRST202' &&
          rpcError.code !== '42883' &&
          !rpcError.message?.includes('upsert_reading_progress')
        ) {
          console.warn('[PersonalDataService] Failed to save reading progress via RPC:', rpcError.message);
          void reportAuthOrRlsError(rpcError);
          if (!skipQueue) {
            queueFailedOperation('reading_progress_upsert', userId, { slug, progress: clampedProgress, noteId: resolvedId });
          }
          endSyncOperation(true, false, rpcError.message);
          return null;
        }
      } catch (rpcErr: unknown) {
        const msg = rpcErr instanceof Error ? rpcErr.message : String(rpcErr ?? '');
        if (!msg.includes('PGRST202') && !msg.includes('42883') && !msg.includes('upsert_reading_progress')) {
          console.warn('[PersonalDataService] RPC reading progress error:', rpcErr);
          void reportAuthOrRlsError(rpcErr);
          if (!skipQueue) {
            queueFailedOperation('reading_progress_upsert', userId, { slug, progress: clampedProgress, noteId: resolvedId });
          }
          endSyncOperation(true, false, msg || 'Failed to save reading progress');
          return null;
        }
      }
    }

    // 2. Safe monotonic fallback (reads existing row first so concurrent devices never regress progress)
    const { data: existingBySlug } = await client
      .from('user_reading_progress')
      .select('slug, note_id, progress')
      .eq('user_id', userId)
      .eq('slug', slug)
      .maybeSingle();

    let existingRow = existingBySlug as { slug: string; note_id: string | null; progress: number } | null;

    if (!existingRow && validNoteId) {
      const { data: existingByNoteId } = await client
        .from('user_reading_progress')
        .select('slug, note_id, progress')
        .eq('user_id', userId)
        .eq('note_id', validNoteId)
        .maybeSingle();

      existingRow = (existingByNoteId as { slug: string; note_id: string | null; progress: number } | null) ?? null;
    }

    const existingProgress = existingRow ? Number(existingRow.progress) || 0 : 0;
    const monotonicProgress = Math.max(existingProgress, clampedProgress);

    // If note was renamed (matched by note_id at old slug), update slug in place without duplicating
    if (existingRow && existingRow.slug !== slug && validNoteId) {
      const { error: renameErr } = await client
        .from('user_reading_progress')
        .update({
          slug,
          progress: monotonicProgress,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('slug', existingRow.slug);

      if (renameErr) {
        console.warn('[PersonalDataService] Failed to migrate renamed reading progress:', renameErr.message);
        queueFailedOperation('reading_progress_upsert', userId, { slug, progress: monotonicProgress, noteId: resolvedId });
        endSyncOperation(true, false, renameErr.message);
        return null;
      }
      endSyncOperation(false);
      return monotonicProgress;
    }

    // Skip unnecessary remote write if existing row already has >= progress and valid note_id
    if (
      existingRow &&
      existingProgress >= clampedProgress &&
      (!resolvedId || existingRow.note_id === resolvedId)
    ) {
      endSyncOperation(false);
      return existingProgress;
    }

    const { error } = await client.from('user_reading_progress').upsert(
      {
        user_id: userId,
        slug,
        progress: monotonicProgress,
        updated_at: new Date().toISOString(),
        note_id: resolvedId ?? existingRow?.note_id ?? null,
      },
      { onConflict: 'user_id,slug' }
    );

    if (error) {
      console.warn('[PersonalDataService] Failed to save reading progress:', error.message);
      queueFailedOperation('reading_progress_upsert', userId, { slug, progress: monotonicProgress, noteId: resolvedId });
      endSyncOperation(true, false, error.message);
      return null;
    } else {
      endSyncOperation(false);
      return monotonicProgress;
    }
  } catch (err) {
    console.warn('[PersonalDataService] Error saving reading progress:', err);
    queueFailedOperation('reading_progress_upsert', userId, { slug, progress, noteId });
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to save reading progress');
    return null;
  }
}

export function queueDebouncedReadingProgress(
  userId: string,
  slug: string,
  progress: number,
  noteId?: string | null,
  delayMs = 600,
  client: SupabaseClient<Database> = supabase
): void {
  if (!userId || !slug) return;

  const clamped = Math.min(1, Math.max(0, Number(progress.toFixed(4))));
  const existingPending = progressPendingPayloads.get(slug);
  const nextProgress = existingPending
    ? Math.max(existingPending.progress, clamped)
    : clamped;
  const nextNoteId = noteId ?? existingPending?.noteId;

  progressPendingPayloads.set(slug, {
    userId,
    slug,
    progress: nextProgress,
    noteId: nextNoteId,
  });
  notifySyncStatusChange();

  const existingTimer = progressDebounceTimers.get(slug);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  const timer = setTimeout(async () => {
    progressDebounceTimers.delete(slug);
    const payload = progressPendingPayloads.get(slug);
    progressPendingPayloads.delete(slug);

    if (!payload) return;

    const currentPromise = progressInFlight.get(slug) || Promise.resolve();
    const nextPromise = currentPromise
      .then(() =>
        executeUpsertReadingProgress(
          payload.userId,
          payload.slug,
          payload.progress,
          payload.noteId,
          client
        ).then(() => undefined)
      )
      .finally(() => {
        if (progressInFlight.get(slug) === nextPromise) {
          progressInFlight.delete(slug);
        }
      });

    progressInFlight.set(slug, nextPromise);
  }, delayMs);

  progressDebounceTimers.set(slug, timer);
}

/**
 * Immediately flushes pending debounced reading progress writes (e.g. on note switch,
 * route navigation, page visibility hidden, or pagehide) so progress is never silently lost.
 */
export async function flushPendingReadingProgress(
  slug?: string,
  client: SupabaseClient<Database> = supabase
): Promise<void> {
  const flushPromises: Promise<void>[] = [];
  const targetSlugs = slug ? [slug] : Array.from(progressDebounceTimers.keys());

  for (const targetSlug of targetSlugs) {
    const timer = progressDebounceTimers.get(targetSlug);
    if (timer) {
      clearTimeout(timer);
      progressDebounceTimers.delete(targetSlug);
    }
    const payload = progressPendingPayloads.get(targetSlug);
    progressPendingPayloads.delete(targetSlug);
    if (payload) {
      const currentPromise = progressInFlight.get(targetSlug) || Promise.resolve();
      const nextPromise = currentPromise
        .then(() =>
          executeUpsertReadingProgress(
            payload.userId,
            payload.slug,
            payload.progress,
            payload.noteId,
            client
          ).then(() => undefined)
        )
        .finally(() => {
          if (progressInFlight.get(targetSlug) === nextPromise) {
            progressInFlight.delete(targetSlug);
          }
        });
      progressInFlight.set(targetSlug, nextPromise);
      flushPromises.push(nextPromise);
    }
  }

  if (slug) {
    const inFlight = progressInFlight.get(slug);
    if (inFlight) flushPromises.push(inFlight);
  } else {
    for (const p of progressInFlight.values()) {
      flushPromises.push(p);
    }
  }

  await Promise.allSettled(flushPromises);
}

export function getPendingReadingProgressMap(): Record<string, number> {
  const pending: Record<string, number> = {};
  for (const [slug, payload] of progressPendingPayloads.entries()) {
    pending[slug] = Math.max(pending[slug] ?? 0, payload.progress);
  }
  return pending;
}

export async function deleteRemoteReadingProgress(
  userId: string,
  slug: string,
  client: SupabaseClient<Database> = supabase
): Promise<boolean> {
  if (!userId || !slug) return false;
  const existingTimer = progressDebounceTimers.get(slug);
  if (existingTimer) {
    clearTimeout(existingTimer);
    progressDebounceTimers.delete(slug);
  }
  progressPendingPayloads.delete(slug);

  try {
    const { error } = await client
      .from('user_reading_progress')
      .delete()
      .eq('user_id', userId)
      .eq('slug', slug);

    if (error) {
      console.warn('[PersonalDataService] Failed to delete remote reading progress:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error deleting reading progress:', err);
    return false;
  }
}

// ============================================================================
// 5. NOTE REVISION HISTORY (user_note_revisions)
// ============================================================================

export async function fetchRemoteStudyReviews(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<RevisionStore> {
  const session = getCurrentSyncSession();
  beginSyncOperation();
  try {
    const { data, error } = await client
      .from('user_note_revisions')
      .select('id, topic_slug, revised_at, remarks, note_id')
      .eq('user_id', userId)
      .order('revised_at', { ascending: false });

    if (session.epoch !== currentSessionEpoch || currentSessionUserId !== userId) {
      endSyncOperation(false, false, null, false);
      return {};
    }

    if (error) {
      console.warn('[PersonalDataService] Failed to fetch remote study reviews:', error.message);
      endSyncOperation(true, false, error.message);
      return {};
    }

    const store: RevisionStore = {};

    for (const row of data || []) {
      const slug = row.topic_slug;
      if (!slug) continue;

      const record: RevisionRecord = {
        id: row.id,
        topicSlug: slug,
        revisedAt: new Date(row.revised_at).getTime(),
        remarks: row.remarks ?? undefined,
        noteId: row.note_id ?? undefined,
      };

      if (!store[slug]) {
        store[slug] = [];
      }
      store[slug].push(record);
    }

    for (const slug of Object.keys(store)) {
      store[slug].sort((a, b) => b.revisedAt - a.revisedAt);
    }

    endSyncOperation(false);
    return store;
  } catch (err) {
    console.warn('[PersonalDataService] Error querying user_note_revisions:', err);
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to fetch note revisions');
    return {};
  }
}

export async function upsertRemoteStudyReview(
  userId: string,
  record: RevisionRecord,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (!userId || !record || !record.topicSlug || authRevokedLock) return false;
  beginSyncOperation();
  try {
    const resolvedId = resolveNoteUuid(record.topicSlug, record.noteId);
    const { error } = await client.from('user_note_revisions').upsert(
      {
        id: record.id,
        user_id: userId,
        topic_slug: record.topicSlug,
        revised_at: new Date(record.revisedAt).toISOString(),
        remarks: record.remarks ?? null,
        note_id: resolvedId,
      },
      { onConflict: 'id' }
    );

    if (error) {
      console.warn('[PersonalDataService] Failed to upsert remote study review:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('study_review_upsert', userId, { record });
      }
      endSyncOperation(true, false, error.message);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error saving study review:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('study_review_upsert', userId, { record });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to save study review');
    return false;
  }
}

export async function deleteRemoteStudyReview(
  userId: string,
  revisionId: string,
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (!userId || !revisionId || authRevokedLock) return false;
  beginSyncOperation();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (client as any).rpc('delete_study_revision', {
      p_id: revisionId,
    });

    if (error) {
      console.warn('[PersonalDataService] Failed to delete remote study review:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('study_review_delete', userId, { revisionId });
      }
      endSyncOperation(true, false, error.message);
      return false;
    }
    endSyncOperation(false);
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error deleting study review:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('study_review_delete', userId, { revisionId });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to delete study review');
    return false;
  }
}

export async function clearRemoteTopicStudyReviews(
  userId: string,
  topicSlug: string,
  client: SupabaseClient<Database> = supabase
): Promise<boolean> {
  if (!userId || !topicSlug) return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (client as any).rpc('clear_topic_study_reviews', {
      p_topic_slug: topicSlug,
    });

    if (error) {
      console.warn('[PersonalDataService] Failed to clear remote topic reviews:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[PersonalDataService] Error clearing topic reviews:', err);
    return false;
  }
}

// ============================================================================
// 6. APPLICATION SETTINGS & SIDEBAR STATE (user_settings)
// ============================================================================

export interface RemoteSettingsData {
  settings: Partial<Settings>;
  sidebarExpandedCategories: string[];
  updatedAt?: string;
}

/**
 * Drops a queued `settings_upsert` for `userId` if remote `user_settings.updated_at`
 * is strictly newer than the queued local change, preventing stale settings from
 * overwriting newer settings saved on another device.
 */
export function reconcileQueuedSettingsWithRemote(
  userId: string,
  remoteUpdatedAt?: string | null
): boolean {
  if (!userId || !remoteUpdatedAt) return false;
  const remoteMs = new Date(remoteUpdatedAt).getTime();
  if (!Number.isFinite(remoteMs)) return false;

  const before = unsynchronizedQueue.length;
  const filtered = unsynchronizedQueue.filter(
    (op) => !(op.userId === userId && op.type === 'settings_upsert' && op.timestamp < remoteMs)
  );
  if (filtered.length !== before) {
    unsynchronizedQueue = filtered;
    saveUnsynchronizedQueue(unsynchronizedQueue);
    return true;
  }
  return false;
}

export async function fetchRemoteUserSettings(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<RemoteSettingsData | null> {
  const session = getCurrentSyncSession();
  beginSyncOperation();
  try {
    const { data, error } = await client
      .from('user_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (session.epoch !== currentSessionEpoch || currentSessionUserId !== userId) {
      endSyncOperation(false, false, null, false);
      return null;
    }

    if (error) {
      console.warn('[PersonalDataService] Failed to fetch remote user settings:', error.message);
      void reportAuthOrRlsError(error);
      endSyncOperation(true, false, error.message);
      return null;
    }

    endSyncOperation(false);
    if (!data) return null;

    reconcileQueuedSettingsWithRemote(userId, data.updated_at);

    return {
      settings: {
        theme: data.theme as Settings['theme'],
        colorScheme: data.color_scheme as Settings['colorScheme'],
        fontSize: data.font_size as Settings['fontSize'],
        readingWidth: data.reading_width as Settings['readingWidth'],
        codeSize: data.code_size as Settings['codeSize'],
        sidebarCollapsed: data.sidebar_collapsed,
      },
      sidebarExpandedCategories: Array.isArray(data.sidebar_expanded_categories)
        ? data.sidebar_expanded_categories
        : [],
      updatedAt: data.updated_at,
    };
  } catch (err) {
    console.warn('[PersonalDataService] Error querying user_settings:', err);
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to fetch user settings');
    return null;
  }
}

async function executeUpsertUserSettings(
  userId: string,
  settings: Settings,
  sidebarExpandedCategories?: string[],
  client: SupabaseClient<Database> = supabase,
  skipQueue = false
): Promise<boolean> {
  if (authRevokedLock) {
    if (!skipQueue) {
      queueFailedOperation('settings_upsert', userId, { settings, sidebarExpandedCategories });
    }
    return false;
  }
  const sessionAtStart = getCurrentSyncSession();
  beginSyncOperation();
  try {
    const expandedCategories =
      sidebarExpandedCategories ??
      settings.sidebarExpandedCategories ??
      [];

    const { error } = await client.from('user_settings').upsert(
      {
        user_id: userId,
        theme: settings.theme,
        color_scheme: settings.colorScheme,
        font_size: settings.fontSize,
        reading_width: settings.readingWidth,
        code_size: settings.codeSize,
        sidebar_collapsed: settings.sidebarCollapsed,
        sidebar_expanded_categories: expandedCategories,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (sessionAtStart.epoch !== currentSessionEpoch || currentSessionUserId !== userId) {
      endSyncOperation(false, false, null, false);
      return false;
    }

    if (error) {
      console.warn('[PersonalDataService] Failed to save user settings:', error.message);
      void reportAuthOrRlsError(error);
      if (!skipQueue) {
        queueFailedOperation('settings_upsert', userId, { settings, sidebarExpandedCategories });
      }
      endSyncOperation(true, false, error.message);
      return false;
    } else {
      endSyncOperation(false);
      return true;
    }
  } catch (err) {
    console.warn('[PersonalDataService] Error saving user settings:', err);
    void reportAuthOrRlsError(err);
    if (!skipQueue) {
      queueFailedOperation('settings_upsert', userId, { settings, sidebarExpandedCategories });
    }
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to save user settings');
    return false;
  }
}

export function queueDebouncedUserSettings(
  userId: string,
  settings: Settings,
  sidebarExpandedCategories?: string[],
  delayMs = 500,
  client: SupabaseClient<Database> = supabase
): void {
  if (!userId) return;

  settingsPendingPayload = { userId, settings, sidebarExpandedCategories };
  notifySyncStatusChange();

  if (settingsDebounceTimer) {
    clearTimeout(settingsDebounceTimer);
  }

  settingsDebounceTimer = setTimeout(async () => {
    settingsDebounceTimer = null;
    const payload = settingsPendingPayload;
    settingsPendingPayload = null;

    if (!payload) return;

    const currentPromise = settingsInFlight || Promise.resolve();
    const nextPromise = currentPromise
      .then(() =>
        executeUpsertUserSettings(payload.userId, payload.settings, payload.sidebarExpandedCategories, client).then(
          () => undefined
        )
      )
      .finally(() => {
        if (settingsInFlight === nextPromise) {
          settingsInFlight = null;
        }
      });
    settingsInFlight = nextPromise;
  }, delayMs);
}
