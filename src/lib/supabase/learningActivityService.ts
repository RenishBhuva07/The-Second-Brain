import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './client.ts';
import { logDiagnostic } from '../diagnosticLogger.ts';
import type { Database } from '../../types/database.ts';
import {
  beginSyncOperation,
  endSyncOperation,
  getCurrentSyncSession,
  isPersonalDataSyncEnabled,
  isSyncSessionRevoked,
  registerExternalQueueRecovery,
  resolveNoteUuid,
  updateExternalPendingCount,
} from './personalDataService.ts';
import { toLocalDateKey, type LocalDateKey } from '../dateUtils.ts';
import {
  isValidLearningActivityEventType,
  isValidLocalDateKey,
  type LearningActivityEvent,
  type LearningActivityEventType,
} from '../learningActivity.ts';
import { generateRandomUUID } from '../uuid.ts';

const EVENTS_KEY_PREFIX = 'second-brain.learning-activity.events.';
const QUEUE_KEY_PREFIX = 'second-brain.learning-activity.queue.';
const TRACKING_START_KEY_PREFIX = 'second-brain.learning-activity.tracking-start.';

export interface QueuedActivityOp {
  key: string;
  userId: string;
  event: LearningActivityEvent;
  timestamp: number;
  retryCount: number;
}

const activityListeners = new Set<() => void>();

export function subscribeLearningActivity(listener: () => void): () => void {
  activityListeners.add(listener);
  return () => {
    activityListeners.delete(listener);
  };
}

function notifyLearningActivityChanged(): void {
  for (const listener of activityListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

function normalizeScopeId(userId?: string | null): string {
  return userId && userId.trim() ? userId.trim() : 'local';
}

export function buildActivityDedupeKey(
  userId: string,
  noteId: string,
  activityDate: LocalDateKey,
  eventType: LearningActivityEventType
): string {
  return `${userId}:${noteId}:${activityDate}:${eventType}`;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable or quota exceeded
  }
}

function isMissingSchemaObjectError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    error.code === 'PGRST205' ||
    Boolean(error.message?.includes('does not exist')) ||
    Boolean(error.message?.includes('Could not find the'))
  );
}

// ============================================================================
// USER-SCOPED LOCAL EVENT CACHE
// ============================================================================

export function loadLocalLearningActivityEvents(userId?: string | null): LearningActivityEvent[] {
  const scope = normalizeScopeId(userId);
  const raw = readJsonStorage<unknown>(`${EVENTS_KEY_PREFIX}${scope}`, []);
  if (!Array.isArray(raw)) return [];

  const deduped = new Map<string, LearningActivityEvent>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<LearningActivityEvent>;
    if (
      typeof candidate.noteId !== 'string' ||
      !candidate.noteId.trim() ||
      typeof candidate.slug !== 'string' ||
      !candidate.slug.trim() ||
      !isValidLearningActivityEventType(candidate.eventType) ||
      !isValidLocalDateKey(candidate.activityDate)
    ) {
      continue;
    }

    const dedupeKey = buildActivityDedupeKey(
      scope,
      candidate.noteId,
      candidate.activityDate,
      candidate.eventType
    );

    if (!deduped.has(dedupeKey)) {
      deduped.set(dedupeKey, {
        id: typeof candidate.id === 'string' && candidate.id ? candidate.id : generateRandomUUID(),
        noteId: candidate.noteId,
        slug: candidate.slug,
        ...(typeof candidate.noteTitle === 'string' && candidate.noteTitle
          ? { noteTitle: candidate.noteTitle }
          : {}),
        eventType: candidate.eventType,
        activityDate: candidate.activityDate,
        occurredAt:
          typeof candidate.occurredAt === 'number' && Number.isFinite(candidate.occurredAt)
            ? candidate.occurredAt
            : Date.now(),
      });
    }
  }

  return Array.from(deduped.values()).sort((a, b) => b.occurredAt - a.occurredAt);
}

export function saveLocalLearningActivityEvents(
  userId: string | null | undefined,
  events: LearningActivityEvent[]
): void {
  const scope = normalizeScopeId(userId);
  writeJsonStorage(`${EVENTS_KEY_PREFIX}${scope}`, events);
}

export function mergeLearningActivityEvents(
  userId: string,
  primary: LearningActivityEvent[],
  secondary: LearningActivityEvent[]
): LearningActivityEvent[] {
  const map = new Map<string, LearningActivityEvent>();
  for (const evt of [...primary, ...secondary]) {
    const key = buildActivityDedupeKey(userId, evt.noteId, evt.activityDate, evt.eventType);
    if (!map.has(key)) {
      map.set(key, evt);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.occurredAt - a.occurredAt);
}

// ============================================================================
// EXPLICIT READING TRACKING START DATE (USER-SCOPED + user_settings)
// ============================================================================

export function loadLocalReadingTrackingStartDate(userId?: string | null): LocalDateKey | null {
  const scope = normalizeScopeId(userId);
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(`${TRACKING_START_KEY_PREFIX}${scope}`);
    if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    return null;
  } catch {
    return null;
  }
}

export function saveLocalReadingTrackingStartDate(
  userId: string | null | undefined,
  dateKey: LocalDateKey
): void {
  const scope = normalizeScopeId(userId);
  if (typeof window === 'undefined' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
  try {
    window.localStorage.setItem(`${TRACKING_START_KEY_PREFIX}${scope}`, dateKey);
  } catch {
    // Ignore storage error
  }
}

export async function ensureReadingTrackingStartDate(
  userId: string,
  client: SupabaseClient<Database> = supabase,
  now: number = Date.now()
): Promise<LocalDateKey> {
  const todayKey = toLocalDateKey(now);
  const localStored = loadLocalReadingTrackingStartDate(userId);
  const session = getCurrentSyncSession();

  try {
    const { data, error } = await client
      .from('user_settings')
      .select('reading_tracking_started_at')
      .eq('user_id', userId)
      .maybeSingle();

    const latestSession = getCurrentSyncSession();
    if (
      latestSession.epoch !== session.epoch ||
      (latestSession.userId !== null && latestSession.userId !== userId)
    ) {
      return localStored ?? todayKey;
    }

    if (error) {
      if (!isMissingSchemaObjectError(error)) {
        logDiagnostic('warn', 'ACTIVITY_START_DATE_READ_FAILED', 'Failed to read learning activity tracking start date.', {
          err: error,
          meta: { resourceType: 'learning_activity', operation: 'fetch' },
        });
      }
      const resolved = localStored ?? todayKey;
      saveLocalReadingTrackingStartDate(userId, resolved);
      return resolved;
    }

    const remoteVal = data?.reading_tracking_started_at;
    if (remoteVal && /^\d{4}-\d{2}-\d{2}$/.test(remoteVal)) {
      const earliest =
        localStored && localStored < remoteVal ? localStored : remoteVal;
      saveLocalReadingTrackingStartDate(userId, earliest);
      return earliest;
    }

    const initialDate = localStored ?? todayKey;
    saveLocalReadingTrackingStartDate(userId, initialDate);

    const nowIso = new Date().toISOString();
    let persistErr: { code?: string; message: string } | null = null;
    let persistedDate: string | null | undefined = null;
    let needsFallbackRead = false;

    if (data !== null) {
      // Row already exists without a valid tracking start date: update only if
      // still null so neither existing color_scheme nor a concurrent device's
      // initialization of reading_tracking_started_at is overwritten.
      const { data: updatedRow, error: updateErr } = await client
        .from('user_settings')
        .update({
          reading_tracking_started_at: initialDate,
          updated_at: nowIso,
        })
        .eq('user_id', userId)
        .is('reading_tracking_started_at', null)
        .select('reading_tracking_started_at')
        .maybeSingle();
      persistErr = updateErr;
      persistedDate = updatedRow?.reading_tracking_started_at;
      needsFallbackRead = !updateErr && !updatedRow;
    } else {
      // No row existed at read time: insert with Arctic Rebel default only if still
      // absent (ignoreDuplicates prevents overwriting a concurrent settings write).
      const { data: insertedRow, error: insertErr } = await client
        .from('user_settings')
        .upsert(
          {
            user_id: userId,
            reading_tracking_started_at: initialDate,
            color_scheme: 'arctic',
            updated_at: nowIso,
          },
          { onConflict: 'user_id', ignoreDuplicates: true }
        )
        .select('reading_tracking_started_at')
        .maybeSingle();
      persistErr = insertErr;
      persistedDate = insertedRow?.reading_tracking_started_at;

      if (!insertErr && !insertedRow) {
        // Concurrent insert won the race: backfill reading_tracking_started_at
        // only if still null, without touching color_scheme.
        const { data: backfillRow, error: backfillErr } = await client
          .from('user_settings')
          .update({
            reading_tracking_started_at: initialDate,
            updated_at: nowIso,
          })
          .eq('user_id', userId)
          .is('reading_tracking_started_at', null)
          .select('reading_tracking_started_at')
          .maybeSingle();
        persistErr = backfillErr;
        persistedDate = backfillRow?.reading_tracking_started_at;
        needsFallbackRead = !backfillErr && !backfillRow;
      }
    }

    if (needsFallbackRead) {
      const { data: latestRow } = await client
        .from('user_settings')
        .select('reading_tracking_started_at')
        .eq('user_id', userId)
        .maybeSingle();
      persistedDate = latestRow?.reading_tracking_started_at;
    }

    if (persistErr && !isMissingSchemaObjectError(persistErr)) {
      logDiagnostic('warn', 'ACTIVITY_START_DATE_WRITE_FAILED', 'Failed to persist learning activity tracking start date.', {
        err: persistErr,
        meta: { resourceType: 'learning_activity', operation: 'persist' },
      });
    }

    if (persistedDate && /^\d{4}-\d{2}-\d{2}$/.test(persistedDate)) {
      const earliest =
        localStored && localStored < persistedDate ? localStored : persistedDate;
      saveLocalReadingTrackingStartDate(userId, earliest);
      return earliest;
    }

    return initialDate;
  } catch {
    const fallback = localStored ?? todayKey;
    saveLocalReadingTrackingStartDate(userId, fallback);
    return fallback;
  }
}

// ============================================================================
// USER-SCOPED OFFLINE QUEUE & IDEMPOTENT SYNC
// ============================================================================

export function loadPendingActivityQueue(userId: string): QueuedActivityOp[] {
  const scope = normalizeScopeId(userId);
  const raw = readJsonStorage<unknown>(`${QUEUE_KEY_PREFIX}${scope}`, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (op): op is QueuedActivityOp =>
      Boolean(op) &&
      typeof op === 'object' &&
      typeof (op as QueuedActivityOp).key === 'string' &&
      (op as QueuedActivityOp).userId === userId &&
      Boolean((op as QueuedActivityOp).event)
  );
}

function savePendingActivityQueue(userId: string, queue: QueuedActivityOp[]): void {
  const scope = normalizeScopeId(userId);
  if (typeof window === 'undefined') return;
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(`${QUEUE_KEY_PREFIX}${scope}`);
    } else {
      window.localStorage.setItem(`${QUEUE_KEY_PREFIX}${scope}`, JSON.stringify(queue.slice(-100)));
    }
  } catch {
    // Storage unavailable
  }
  updateExternalPendingCount('learning-activity', queue.length);
}

function enqueuePendingActivityEvent(userId: string, event: LearningActivityEvent): void {
  const key = buildActivityDedupeKey(userId, event.noteId, event.activityDate, event.eventType);
  const existing = loadPendingActivityQueue(userId).filter((op) => op.key !== key);
  existing.push({
    key,
    userId,
    event,
    timestamp: Date.now(),
    retryCount: 0,
  });
  savePendingActivityQueue(userId, existing);
}

export async function fetchRemoteLearningActivityEvents(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<LearningActivityEvent[]> {
  const session = getCurrentSyncSession();
  const localEvents = loadLocalLearningActivityEvents(userId);
  beginSyncOperation();

  try {
    const { data, error } = await client
      .from('user_learning_activity_events')
      .select('id, note_id, slug, note_title, event_type, activity_date, occurred_at')
      .eq('user_id', userId)
      .order('occurred_at', { ascending: false });

    const latestSession = getCurrentSyncSession();
    if (
      latestSession.epoch !== session.epoch ||
      (latestSession.userId !== null && latestSession.userId !== userId)
    ) {
      endSyncOperation(false, false, null, false);
      return localEvents;
    }

    if (error) {
      const schemaMissing = isMissingSchemaObjectError(error);
      if (!schemaMissing) {
        logDiagnostic('warn', 'ACTIVITY_EVENTS_FETCH_FAILED', 'Failed to fetch remote learning activity events.', {
          err: error,
          meta: { resourceType: 'learning_activity', operation: 'fetch', fallbackUsed: true },
        });
      }
      endSyncOperation(!schemaMissing, false, schemaMissing ? null : error.message, false);
      return localEvents;
    }

    const remoteEvents: LearningActivityEvent[] = (data || []).map((row) => ({
      id: row.id,
      noteId: row.note_id,
      slug: row.slug,
      ...(row.note_title ? { noteTitle: row.note_title } : {}),
      eventType: row.event_type as LearningActivityEventType,
      activityDate: row.activity_date,
      occurredAt: new Date(row.occurred_at).getTime(),
    }));

    const queued = loadPendingActivityQueue(userId).map((q) => q.event);
    const merged = mergeLearningActivityEvents(userId, remoteEvents, queued);
    saveLocalLearningActivityEvents(userId, merged);
    endSyncOperation(false);
    return merged;
  } catch (err) {
    logDiagnostic('warn', 'ACTIVITY_EVENTS_QUERY_ERROR', 'Error querying learning activity events.', {
      err,
      meta: { resourceType: 'learning_activity', operation: 'query', fallbackUsed: true },
    });
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to fetch learning activity');
    return localEvents;
  }
}

export async function upsertRemoteLearningActivityEvent(
  userId: string,
  event: LearningActivityEvent,
  client: SupabaseClient<Database> = supabase
): Promise<{ synced: boolean; schemaMissing?: boolean }> {
  if (!userId || !event.noteId) return { synced: false };

  beginSyncOperation();
  try {
    const { error } = await client.from('user_learning_activity_events').upsert(
      {
        id: event.id,
        user_id: userId,
        note_id: event.noteId,
        slug: event.slug,
        note_title: event.noteTitle ?? null,
        event_type: event.eventType as 'reading_session' | 'note_completed',
        activity_date: event.activityDate,
        occurred_at: new Date(event.occurredAt).toISOString(),
      },
      {
        onConflict: 'user_id,note_id,activity_date,event_type',
        ignoreDuplicates: true,
      }
    );

    if (error) {
      const schemaMissing = isMissingSchemaObjectError(error);
      if (!schemaMissing) {
        logDiagnostic('warn', 'ACTIVITY_EVENT_UPSERT_QUEUED', 'Learning activity event upsert failed; queued for retry.', {
          err: error,
          meta: { resourceType: 'learning_activity', operation: 'upsert', retryQueued: true },
        });
      }
      enqueuePendingActivityEvent(userId, event);
      // Do not raise global error state when migration table is not yet deployed
      endSyncOperation(!schemaMissing, false, schemaMissing ? null : error.message);
      return { synced: false, schemaMissing };
    }

    endSyncOperation(false);
    return { synced: true };
  } catch (err) {
    logDiagnostic('warn', 'ACTIVITY_EVENT_SYNC_ERROR', 'Error syncing learning activity event; queued for retry.', {
      err,
      meta: { resourceType: 'learning_activity', operation: 'sync', retryQueued: true },
    });
    enqueuePendingActivityEvent(userId, event);
    endSyncOperation(true, false, err instanceof Error ? err.message : 'Failed to sync learning activity');
    return { synced: false };
  }
}

export async function retryPendingLearningActivityEvents(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<void> {
  if (!userId || !isPersonalDataSyncEnabled() || isSyncSessionRevoked()) return;
  const queue = loadPendingActivityQueue(userId);
  updateExternalPendingCount('learning-activity', queue.length);
  if (queue.length === 0) return;

  const remaining: QueuedActivityOp[] = [];
  for (const op of queue) {
    const activeUserId = getCurrentSyncSession().userId;
    if (isSyncSessionRevoked() || (activeUserId && activeUserId !== userId)) {
      remaining.push(op);
      continue;
    }
    if (op.userId !== userId) continue;
    if (op.retryCount > 0) {
      const backoffMs = Math.min(30_000, 1000 * Math.pow(2, op.retryCount));
      if (Date.now() - op.timestamp < backoffMs) {
        remaining.push(op);
        continue;
      }
    }

    const res = await upsertRemoteLearningActivityEvent(userId, op.event, client);
    if (!res.synced) {
      const nextRetry = op.retryCount + 1;
      if (res.schemaMissing || nextRetry < 5) {
        remaining.push({
          ...op,
          retryCount: res.schemaMissing ? op.retryCount : nextRetry,
          timestamp: Date.now(),
        });
      }
    }
  }

  savePendingActivityQueue(userId, remaining);
}

/**
 * Records a meaningful reading session or note completion idempotently.
 * Deduplicates locally by `(userId, noteId, activityDate, eventType)` before queueing remote sync.
 */
export async function recordLearningActivityEvent(params: {
  userId?: string | null;
  noteId?: string | null;
  slug: string;
  noteTitle?: string;
  eventType: LearningActivityEventType;
  occurredAt?: number;
  timeZone?: string;
  isAuthenticated?: boolean;
  client?: SupabaseClient<Database>;
}): Promise<{ recorded: boolean; event: LearningActivityEvent | null }> {
  const {
    userId,
    noteId,
    slug,
    noteTitle,
    eventType,
    occurredAt = Date.now(),
    timeZone,
    isAuthenticated = false,
    client = supabase,
  } = params;

  const resolvedNoteId = resolveNoteUuid(slug, noteId);
  if (!resolvedNoteId || !slug) {
    return { recorded: false, event: null };
  }

  const scope = normalizeScopeId(userId);
  const activityDate = toLocalDateKey(occurredAt, timeZone);
  const existing = loadLocalLearningActivityEvents(scope);
  const dedupeKey = buildActivityDedupeKey(scope, resolvedNoteId, activityDate, eventType);

  const alreadyExists = existing.some(
    (e) => buildActivityDedupeKey(scope, e.noteId, e.activityDate, e.eventType) === dedupeKey
  );

  if (alreadyExists) {
    return { recorded: false, event: null };
  }

  const newEvent: LearningActivityEvent = {
    id: generateRandomUUID(),
    noteId: resolvedNoteId,
    slug,
    ...(noteTitle ? { noteTitle } : {}),
    eventType,
    activityDate,
    occurredAt,
  };

  saveLocalLearningActivityEvents(scope, [newEvent, ...existing]);

  // Ensure tracking start date exists locally
  if (!loadLocalReadingTrackingStartDate(scope)) {
    saveLocalReadingTrackingStartDate(scope, activityDate);
  }

  notifyLearningActivityChanged();

  if (isAuthenticated && userId && isPersonalDataSyncEnabled()) {
    await upsertRemoteLearningActivityEvent(userId, newEvent, client);
  }

  return { recorded: true, event: newEvent };
}

registerExternalQueueRecovery('learning-activity', (userId, client) =>
  retryPendingLearningActivityEvents(userId, client)
);

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const activeUserId = getCurrentSyncSession().userId;
    if (activeUserId && isPersonalDataSyncEnabled() && !isSyncSessionRevoked()) {
      retryPendingLearningActivityEvents(activeUserId).catch((err) =>
        logDiagnostic('warn', 'ACTIVITY_ONLINE_RETRY_FAILED', 'Auto-retry on online failed for learning activity.', {
          err,
          meta: { resourceType: 'learning_activity', operation: 'sync' },
        })
      );
    }
  });
}
