import type { SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './client.ts';
import { logDiagnostic } from '../diagnosticLogger.ts';
import {
  beginSyncOperation,
  endSyncOperation,
  getCurrentSyncSession,
  isPersonalDataSyncEnabled,
  isSyncSessionRevoked,
  registerExternalQueueRecovery,
  updateExternalPendingCount,
} from './personalDataService.ts';
import { getNotesDb, type INotesDb } from '../notesIndexedDb.ts';
import {
  applyTopicCompletionUpdate,
  applyTopicNoteLinkUpdate,
  doesAnchorExistInSections,
  mergeConcurrentRoadmapEditsDetailed,
  normalizeRoadmapSections,
} from '../roadmap.ts';
import { generateRandomUUID } from '../uuid.ts';
import type { Database, Json } from '../../types/database.ts';
import type {
  CategoryRoadmap,
  RoadmapRequiredAnchor,
  RoadmapSection,
} from '../../types/roadmap.ts';

export const LOCAL_ROADMAP_USER_ID = 'local-owner';
export const ROADMAP_PENDING_OPS_STORAGE_KEY = 'second-brain.roadmap.pending-ops';

type RoadmapRow = Database['public']['Tables']['user_category_roadmaps']['Row'];

export interface PendingRoadmapOp {
  id: string;
  key: string;
  type: 'toggle_completion' | 'link_note' | 'save_sections';
  userId: string;
  categoryId: string;
  payload: {
    topicId?: string;
    completed?: boolean;
    completedAt?: string;
    noteId?: string | null;
    sections?: RoadmapSection[];
    expectedVersion?: number | null;
    baseSections?: RoadmapSection[] | null;
  };
  timestamp: number;
  retryCount: number;
}

export interface FetchRoadmapResult {
  roadmap: CategoryRoadmap | null;
  failed: boolean;
  stale: boolean;
  fromCache: boolean;
  errorMessage: string | null;
}

export interface MutateRoadmapResult {
  roadmap: CategoryRoadmap | null;
  failed: boolean;
  queued: boolean;
  conflictResolved: boolean;
  conflictDetected: boolean;
  conflictDetails?: string[];
  errorMessage: string | null;
}

// Per-category serialized mutation queue to prevent out-of-order requests
const categoryMutationChains = new Map<string, Promise<unknown>>();

export function enqueueCategoryMutation<T>(
  userId: string,
  categoryId: string,
  task: () => Promise<T>
): Promise<T> {
  const key = `${userId}::${categoryId}`;
  const prev = categoryMutationChains.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next.finally(() => {
    if (categoryMutationChains.get(key) === tracked) {
      categoryMutationChains.delete(key);
    }
  });
  categoryMutationChains.set(key, tracked);
  return next;
}

// ============================================================================
// PENDING OFFLINE / RETRY QUEUE
// ============================================================================

let pendingRoadmapOps: PendingRoadmapOp[] = loadPendingRoadmapOps();

function loadPendingRoadmapOps(): PendingRoadmapOp[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ROADMAP_PENDING_OPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingRoadmapOps(ops: PendingRoadmapOp[]): void {
  pendingRoadmapOps = ops.slice(-100);
  if (typeof window !== 'undefined') {
    try {
      if (pendingRoadmapOps.length === 0) {
        window.localStorage.removeItem(ROADMAP_PENDING_OPS_STORAGE_KEY);
      } else {
        window.localStorage.setItem(
          ROADMAP_PENDING_OPS_STORAGE_KEY,
          JSON.stringify(pendingRoadmapOps)
        );
      }
    } catch {
      // Storage unavailable
    }
  }
  updateExternalPendingCount('roadmaps', pendingRoadmapOps.length);
}

function getPendingOpKey(
  type: PendingRoadmapOp['type'],
  categoryId: string,
  topicId?: string
): string {
  switch (type) {
    case 'toggle_completion':
      return `toggle:${categoryId}:${topicId ?? ''}`;
    case 'link_note':
      return `link:${categoryId}:${topicId ?? ''}`;
    case 'save_sections':
      return `save:${categoryId}`;
  }
}

export function getPendingRoadmapOps(userId?: string, categoryId?: string): PendingRoadmapOp[] {
  return pendingRoadmapOps.filter((op) => {
    if (userId && op.userId !== userId) return false;
    if (categoryId && op.categoryId !== categoryId) return false;
    return true;
  });
}

export function clearPendingRoadmapOps(userId?: string, categoryId?: string): void {
  if (!userId && !categoryId) {
    savePendingRoadmapOps([]);
    return;
  }
  savePendingRoadmapOps(
    pendingRoadmapOps.filter((op) => {
      if (userId && op.userId !== userId) return true;
      if (categoryId && op.categoryId !== categoryId) return true;
      return false;
    })
  );
}

function queuePendingRoadmapOp(
  type: PendingRoadmapOp['type'],
  userId: string,
  categoryId: string,
  payload: PendingRoadmapOp['payload']
): void {
  const key = getPendingOpKey(type, categoryId, payload.topicId);
  const filtered = pendingRoadmapOps.filter(
    (op) => !(op.userId === userId && op.key === key)
  );
  filtered.push({
    id: `roadmap_op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    key,
    type,
    userId,
    categoryId,
    payload,
    timestamp: Date.now(),
    retryCount: 0,
  });
  savePendingRoadmapOps(filtered);
}

function removePendingRoadmapOp(opId: string): void {
  savePendingRoadmapOps(pendingRoadmapOps.filter((op) => op.id !== opId));
}

// ============================================================================
// ROW MAPPING & HELPERS
// ============================================================================

export function mapRoadmapRowToModel(row: RoadmapRow | Record<string, unknown>): CategoryRoadmap {
  const r = row as RoadmapRow;
  return {
    id: r.id,
    userId: r.user_id,
    categoryId: r.category_id,
    sections: normalizeRoadmapSections(r.sections),
    version: typeof r.version === 'number' && Number.isFinite(r.version) ? r.version : 1,
    createdAt: r.created_at || new Date().toISOString(),
    updatedAt: r.updated_at || new Date().toISOString(),
  };
}

function isConcurrencyConflictError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  if (e.code === 'P0002') return true;
  if (typeof e.message === 'string' && e.message.toLowerCase().includes('concurrency conflict')) {
    return true;
  }
  return false;
}

function isRemoteSyncAvailable(userId: string, client?: SupabaseClient<Database>): boolean {
  if (!userId || userId === LOCAL_ROADMAP_USER_ID) return false;
  if (client) return isPersonalDataSyncEnabled();
  return isSupabaseConfigured() && isPersonalDataSyncEnabled();
}

function applyPendingOpsToRoadmap(
  base: CategoryRoadmap | null,
  userId: string,
  categoryId: string
): CategoryRoadmap | null {
  const ops = getPendingRoadmapOps(userId, categoryId);
  if (ops.length === 0) return base;

  let current = base;
  for (const op of ops) {
    if (op.type === 'save_sections' && op.payload.sections) {
      current = current
        ? {
            ...current,
            sections: normalizeRoadmapSections(op.payload.sections),
            updatedAt: new Date(op.timestamp).toISOString(),
          }
        : {
            id: generateRandomUUID(),
            userId,
            categoryId,
            sections: normalizeRoadmapSections(op.payload.sections),
            version: 0,
            createdAt: new Date(op.timestamp).toISOString(),
            updatedAt: new Date(op.timestamp).toISOString(),
          };
    } else if (op.type === 'toggle_completion' && current && op.payload.topicId) {
      current = applyTopicCompletionUpdate(
        current,
        op.payload.topicId,
        Boolean(op.payload.completed),
        op.payload.completedAt
      );
    } else if (op.type === 'link_note' && current && op.payload.topicId) {
      current = applyTopicNoteLinkUpdate(
        current,
        op.payload.topicId,
        op.payload.noteId ?? null
      );
    }
  }
  return current;
}

// ============================================================================
// FETCH / HYDRATION
// ============================================================================

export async function fetchCachedCategoryRoadmap(
  userId: string,
  categoryId: string,
  db: INotesDb = getNotesDb()
): Promise<CategoryRoadmap | null> {
  if (!userId || !categoryId) return null;
  try {
    const cached = await db.getCategoryRoadmap(userId, categoryId);
    return applyPendingOpsToRoadmap(cached, userId, categoryId);
  } catch (err) {
    logDiagnostic('warn', 'ROADMAP_CACHE_READ_FAILED', 'Failed to read cached category roadmap.', {
      err,
      meta: { resourceType: 'roadmap', operation: 'fetch' },
    });
    return null;
  }
}

export async function fetchCategoryRoadmap(
  userId: string,
  categoryId: string,
  client: SupabaseClient<Database> = supabase,
  db: INotesDb = getNotesDb(),
  options?: { isDefaultClient?: boolean }
): Promise<FetchRoadmapResult> {
  if (!userId || !categoryId) {
    return { roadmap: null, failed: false, stale: false, fromCache: false, errorMessage: null };
  }

  const useRemote = options?.isDefaultClient
    ? userId !== LOCAL_ROADMAP_USER_ID && isSupabaseConfigured() && isPersonalDataSyncEnabled()
    : isRemoteSyncAvailable(userId, client);

  if (!useRemote) {
    const local = await fetchCachedCategoryRoadmap(userId, categoryId, db);
    return {
      roadmap: local,
      failed: false,
      stale: false,
      fromCache: Boolean(local),
      errorMessage: null,
    };
  }

  const session = getCurrentSyncSession();
  beginSyncOperation();

  try {
    const { data, error } = await client
      .from('user_category_roadmaps')
      .select('*')
      .eq('user_id', userId)
      .eq('category_id', categoryId)
      .maybeSingle();

    if (
      session.userId !== null &&
      (session.epoch !== getCurrentSyncSession().epoch ||
        getCurrentSyncSession().userId !== userId)
    ) {
      endSyncOperation(false, false, null, false);
      return { roadmap: null, failed: false, stale: true, fromCache: false, errorMessage: null };
    }

    if (error) {
      logDiagnostic('warn', 'ROADMAP_FETCH_FAILED', 'Failed to fetch remote category roadmap.', {
        err: error,
        meta: { resourceType: 'roadmap', operation: 'fetch', fallbackUsed: true },
      });
      endSyncOperation(true, false, error.message);
      const cached = await fetchCachedCategoryRoadmap(userId, categoryId, db);
      return {
        roadmap: cached,
        failed: true,
        stale: false,
        fromCache: Boolean(cached),
        errorMessage: error.message,
      };
    }

    let roadmap = data ? mapRoadmapRowToModel(data) : null;
    roadmap = applyPendingOpsToRoadmap(roadmap, userId, categoryId);

    if (roadmap) {
      await db.putCategoryRoadmap(roadmap).catch((cacheErr) => {
        logDiagnostic('warn', 'ROADMAP_CACHE_WRITE_FAILED', 'Failed to update IndexedDB roadmap cache.', {
          err: cacheErr,
          meta: { resourceType: 'roadmap', operation: 'persist' },
        });
      });
    } else {
      await db.deleteCategoryRoadmap(userId, categoryId).catch(() => {});
    }

    endSyncOperation(false);
    return {
      roadmap,
      failed: false,
      stale: false,
      fromCache: false,
      errorMessage: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load roadmap.';
    logDiagnostic('warn', 'ROADMAP_FETCH_ERROR', 'Error fetching category roadmap.', {
      err,
      meta: { resourceType: 'roadmap', operation: 'fetch', fallbackUsed: true },
    });
    endSyncOperation(true, false, msg);
    const cached = await fetchCachedCategoryRoadmap(userId, categoryId, db);
    return {
      roadmap: cached,
      failed: true,
      stale: false,
      fromCache: Boolean(cached),
      errorMessage: msg,
    };
  }
}

// ============================================================================
// SAVE ROADMAP SECTIONS (WITH OPTIMISTIC CONCURRENCY & 3-WAY MERGE)
// ============================================================================

export async function saveCategoryRoadmap(
  userId: string,
  categoryId: string,
  sections: RoadmapSection[],
  options?: {
    expectedVersion?: number | null;
    baseSections?: RoadmapSection[] | null;
    requiredAnchor?: RoadmapRequiredAnchor | null;
    client?: SupabaseClient<Database>;
    db?: INotesDb;
  }
): Promise<MutateRoadmapResult> {
  const client = options?.client ?? supabase;
  const db = options?.db ?? getNotesDb();
  const normalizedSections = normalizeRoadmapSections(sections);

  return enqueueCategoryMutation(userId, categoryId, async () => {
    const existingLocal = await db.getCategoryRoadmap(userId, categoryId).catch(() => null);
    const nowIso = new Date().toISOString();

    const localSnapshot: CategoryRoadmap = {
      id: existingLocal?.id || generateRandomUUID(),
      userId,
      categoryId,
      sections: normalizedSections,
      version: existingLocal?.version ?? 1,
      createdAt: existingLocal?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const useRemote = options?.client
      ? isRemoteSyncAvailable(userId, options.client)
      : userId !== LOCAL_ROADMAP_USER_ID && isSupabaseConfigured() && isPersonalDataSyncEnabled();

    if (!useRemote) {
      const nextLocal: CategoryRoadmap = {
        ...localSnapshot,
        version: existingLocal ? existingLocal.version + 1 : 1,
      };
      await db.putCategoryRoadmap(nextLocal);
      return {
        roadmap: nextLocal,
        failed: false,
        queued: false,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: null,
      };
    }

    beginSyncOperation();
    try {
      const { data, error } = await client.rpc('save_category_roadmap', {
        p_category_id: categoryId,
        p_sections: normalizedSections as unknown as Json,
        p_expected_version: options?.expectedVersion ?? undefined,
      });

      if (!error && data) {
        const saved = mapRoadmapRowToModel(data as Record<string, unknown>);
        await db.putCategoryRoadmap(saved);
        clearPendingRoadmapOps(userId, categoryId);
        endSyncOperation(false);
        return {
          roadmap: saved,
          failed: false,
          queued: false,
          conflictResolved: false,
          conflictDetected: false,
          errorMessage: null,
        };
      }

      // Handle optimistic concurrency version conflict (P0002) via safe 3-way merge
      if (error && isConcurrencyConflictError(error)) {
        const { data: latestRow, error: fetchErr } = await client
          .from('user_category_roadmaps')
          .select('*')
          .eq('user_id', userId)
          .eq('category_id', categoryId)
          .maybeSingle();

        if (!fetchErr && latestRow) {
          const remoteRoadmap = mapRoadmapRowToModel(latestRow);

          // If an insertion anchor (section or topic) was deleted concurrently on another device,
          // do not silently insert into a wrong position; surface explicit conflict for re-selection.
          if (
            options?.requiredAnchor &&
            !doesAnchorExistInSections(remoteRoadmap.sections, options.requiredAnchor)
          ) {
            const anchorName = options.requiredAnchor.label
              ? `"${options.requiredAnchor.label}"`
              : 'the selected destination';
            const msg = `The insertion anchor (${anchorName}) was removed or changed on another device. Please review the latest roadmap and select a new destination.`;
            await db.putCategoryRoadmap(remoteRoadmap).catch(() => {});
            endSyncOperation(true, false, msg);
            return {
              roadmap: remoteRoadmap,
              failed: true,
              queued: false,
              conflictResolved: false,
              conflictDetected: true,
              conflictDetails: [msg],
              errorMessage: msg,
            };
          }

          const mergeResult = mergeConcurrentRoadmapEditsDetailed(
            options?.baseSections ?? existingLocal?.sections ?? null,
            normalizedSections,
            remoteRoadmap.sections
          );

          const { data: retryData, error: retryError } = await client.rpc('save_category_roadmap', {
            p_category_id: categoryId,
            p_sections: mergeResult.sections as unknown as Json,
            p_expected_version: remoteRoadmap.version,
          });

          if (!retryError && retryData) {
            const saved = mapRoadmapRowToModel(retryData as Record<string, unknown>);
            await db.putCategoryRoadmap(saved);
            clearPendingRoadmapOps(userId, categoryId);
            endSyncOperation(false);
            return {
              roadmap: saved,
              failed: false,
              queued: false,
              conflictResolved: true,
              conflictDetected: mergeResult.hasConflict,
              conflictDetails: mergeResult.conflicts,
              errorMessage: null,
            };
          }

          endSyncOperation(true, false, retryError?.message ?? 'Roadmap conflict detected.');
          return {
            roadmap: remoteRoadmap,
            failed: true,
            queued: false,
            conflictResolved: false,
            conflictDetected: true,
            conflictDetails: mergeResult.conflicts,
            errorMessage:
              retryError?.message ||
              'This roadmap was updated on another device. Latest state has been loaded.',
          };
        }
      }

      const errMsg = error?.message || 'Failed to save roadmap to Supabase.';
      await db.putCategoryRoadmap(localSnapshot).catch(() => {});
      queuePendingRoadmapOp('save_sections', userId, categoryId, {
        sections: normalizedSections,
        expectedVersion: options?.expectedVersion ?? null,
        baseSections: options?.baseSections ?? existingLocal?.sections ?? null,
      });
      endSyncOperation(true, false, errMsg);
      return {
        roadmap: localSnapshot,
        failed: true,
        queued: true,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: errMsg,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to save roadmap.';
      await db.putCategoryRoadmap(localSnapshot).catch(() => {});
      queuePendingRoadmapOp('save_sections', userId, categoryId, {
        sections: normalizedSections,
        expectedVersion: options?.expectedVersion ?? null,
        baseSections: options?.baseSections ?? existingLocal?.sections ?? null,
      });
      endSyncOperation(true, false, errMsg);
      return {
        roadmap: localSnapshot,
        failed: true,
        queued: true,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: errMsg,
      };
    }
  });
}

// ============================================================================
// ATOMIC TOPIC COMPLETION TOGGLE
// ============================================================================

export async function toggleRoadmapTopicCompletion(
  userId: string,
  categoryId: string,
  topicId: string,
  completed: boolean,
  options?: {
    completedAt?: string;
    currentRoadmap?: CategoryRoadmap | null;
    client?: SupabaseClient<Database>;
    db?: INotesDb;
  }
): Promise<MutateRoadmapResult> {
  const client = options?.client ?? supabase;
  const db = options?.db ?? getNotesDb();
  const completedAt = completed ? (options?.completedAt ?? new Date().toISOString()) : undefined;

  return enqueueCategoryMutation(userId, categoryId, async () => {
    const base =
      options?.currentRoadmap ?? (await db.getCategoryRoadmap(userId, categoryId).catch(() => null));
    const optimistic = base
      ? applyTopicCompletionUpdate(base, topicId, completed, completedAt)
      : null;

    if (optimistic) {
      await db.putCategoryRoadmap(optimistic).catch(() => {});
    }

    const useRemote = options?.client
      ? isRemoteSyncAvailable(userId, options.client)
      : userId !== LOCAL_ROADMAP_USER_ID && isSupabaseConfigured() && isPersonalDataSyncEnabled();

    if (!useRemote) {
      const localNext = optimistic
        ? { ...optimistic, version: (base?.version ?? 0) + 1 }
        : null;
      if (localNext) {
        await db.putCategoryRoadmap(localNext).catch(() => {});
      }
      return {
        roadmap: localNext,
        failed: false,
        queued: false,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: null,
      };
    }

    beginSyncOperation();
    try {
      const { data, error } = await client.rpc('toggle_roadmap_topic_completion', {
        p_category_id: categoryId,
        p_topic_id: topicId,
        p_completed: completed,
        p_completed_at: completedAt ?? undefined,
      });

      if (!error && data) {
        const saved = mapRoadmapRowToModel(data as Record<string, unknown>);
        await db.putCategoryRoadmap(saved);
        // Remove any older queued toggle for this same topic
        savePendingRoadmapOps(
          pendingRoadmapOps.filter(
            (op) =>
              !(
                op.userId === userId &&
                op.key === getPendingOpKey('toggle_completion', categoryId, topicId)
              )
          )
        );
        endSyncOperation(false);
        return {
          roadmap: saved,
          failed: false,
          queued: false,
          conflictResolved: false,
          conflictDetected: false,
          errorMessage: null,
        };
      }

      // If remote row does not exist yet (e.g., created offline earlier), try saving full roadmap
      if (error && isConcurrencyConflictError(error) && optimistic) {
        const { data: saveData, error: saveError } = await client.rpc('save_category_roadmap', {
          p_category_id: categoryId,
          p_sections: optimistic.sections as unknown as Json,
          p_expected_version: undefined,
        });

        if (!saveError && saveData) {
          const saved = mapRoadmapRowToModel(saveData as Record<string, unknown>);
          await db.putCategoryRoadmap(saved);
          endSyncOperation(false);
          return {
            roadmap: saved,
            failed: false,
            queued: false,
            conflictResolved: true,
            conflictDetected: false,
            errorMessage: null,
          };
        }
      }

      const errMsg = error?.message || 'Failed to sync topic completion.';
      queuePendingRoadmapOp('toggle_completion', userId, categoryId, {
        topicId,
        completed,
        completedAt,
      });
      endSyncOperation(true, false, errMsg);
      return {
        roadmap: optimistic,
        failed: true,
        queued: true,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: errMsg,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to sync topic completion.';
      queuePendingRoadmapOp('toggle_completion', userId, categoryId, {
        topicId,
        completed,
        completedAt,
      });
      endSyncOperation(true, false, errMsg);
      return {
        roadmap: optimistic,
        failed: true,
        queued: true,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: errMsg,
      };
    }
  });
}

// ============================================================================
// ATOMIC TOPIC NOTE LINK / UNLINK
// ============================================================================

export async function linkRoadmapTopicNote(
  userId: string,
  categoryId: string,
  topicId: string,
  noteId: string | null,
  options?: {
    currentRoadmap?: CategoryRoadmap | null;
    client?: SupabaseClient<Database>;
    db?: INotesDb;
  }
): Promise<MutateRoadmapResult> {
  const client = options?.client ?? supabase;
  const db = options?.db ?? getNotesDb();

  return enqueueCategoryMutation(userId, categoryId, async () => {
    const base =
      options?.currentRoadmap ?? (await db.getCategoryRoadmap(userId, categoryId).catch(() => null));
    const optimistic = base ? applyTopicNoteLinkUpdate(base, topicId, noteId) : null;

    if (optimistic) {
      await db.putCategoryRoadmap(optimistic).catch(() => {});
    }

    const useRemote = options?.client
      ? isRemoteSyncAvailable(userId, options.client)
      : userId !== LOCAL_ROADMAP_USER_ID && isSupabaseConfigured() && isPersonalDataSyncEnabled();

    if (!useRemote) {
      const localNext = optimistic
        ? { ...optimistic, version: (base?.version ?? 0) + 1 }
        : null;
      if (localNext) {
        await db.putCategoryRoadmap(localNext).catch(() => {});
      }
      return {
        roadmap: localNext,
        failed: false,
        queued: false,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: null,
      };
    }

    beginSyncOperation();
    try {
      const { data, error } = await client.rpc('link_roadmap_topic_note', {
        p_category_id: categoryId,
        p_topic_id: topicId,
        p_note_id: noteId ?? undefined,
      });

      if (!error && data) {
        const saved = mapRoadmapRowToModel(data as Record<string, unknown>);
        await db.putCategoryRoadmap(saved);
        savePendingRoadmapOps(
          pendingRoadmapOps.filter(
            (op) =>
              !(
                op.userId === userId &&
                op.key === getPendingOpKey('link_note', categoryId, topicId)
              )
          )
        );
        endSyncOperation(false);
        return {
          roadmap: saved,
          failed: false,
          queued: false,
          conflictResolved: false,
          conflictDetected: false,
          errorMessage: null,
        };
      }

      const errMsg = error?.message || 'Failed to update topic note link.';
      queuePendingRoadmapOp('link_note', userId, categoryId, { topicId, noteId });
      endSyncOperation(true, false, errMsg);
      return {
        roadmap: optimistic,
        failed: true,
        queued: true,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: errMsg,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to update topic note link.';
      queuePendingRoadmapOp('link_note', userId, categoryId, { topicId, noteId });
      endSyncOperation(true, false, errMsg);
      return {
        roadmap: optimistic,
        failed: true,
        queued: true,
        conflictResolved: false,
        conflictDetected: false,
        errorMessage: errMsg,
      };
    }
  });
}

// ============================================================================
// RETRY PENDING QUEUE
// ============================================================================

export async function retryPendingRoadmapOperations(
  userId: string,
  categoryId?: string,
  client: SupabaseClient<Database> = supabase,
  db: INotesDb = getNotesDb()
): Promise<{ succeeded: number; failed: number }> {
  pendingRoadmapOps = loadPendingRoadmapOps();
  const ops = getPendingRoadmapOps(userId, categoryId);
  updateExternalPendingCount(
    'roadmaps',
    pendingRoadmapOps.filter((op) => op.userId === userId).length
  );
  if (ops.length === 0 || isSyncSessionRevoked()) return { succeeded: 0, failed: 0 };

  let succeeded = 0;
  let failed = 0;

  for (const op of ops) {
    const activeUserId = getCurrentSyncSession().userId;
    if (isSyncSessionRevoked() || (activeUserId && activeUserId !== userId)) {
      break;
    }
    removePendingRoadmapOp(op.id);
    if (op.type === 'save_sections' && op.payload.sections) {
      const res = await saveCategoryRoadmap(op.userId, op.categoryId, op.payload.sections, {
        expectedVersion: op.payload.expectedVersion,
        baseSections: op.payload.baseSections,
        client,
        db,
      });
      if (res.failed) failed += 1;
      else succeeded += 1;
    } else if (op.type === 'toggle_completion' && op.payload.topicId) {
      const res = await toggleRoadmapTopicCompletion(
        op.userId,
        op.categoryId,
        op.payload.topicId,
        Boolean(op.payload.completed),
        {
          completedAt: op.payload.completedAt,
          client,
          db,
        }
      );
      if (res.failed) failed += 1;
      else succeeded += 1;
    } else if (op.type === 'link_note' && op.payload.topicId) {
      const res = await linkRoadmapTopicNote(
        op.userId,
        op.categoryId,
        op.payload.topicId,
        op.payload.noteId ?? null,
        {
          client,
          db,
        }
      );
      if (res.failed) failed += 1;
      else succeeded += 1;
    }
  }

  return { succeeded, failed };
}

registerExternalQueueRecovery('roadmaps', async (userId, client) => {
  await retryPendingRoadmapOperations(userId, undefined, client);
});

// Auto-retry pending roadmap operations on reconnect
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const { userId } = getCurrentSyncSession();
    if (userId && isPersonalDataSyncEnabled() && !isSyncSessionRevoked()) {
      retryPendingRoadmapOperations(userId).catch((err) => {
        logDiagnostic('warn', 'ROADMAP_ONLINE_RETRY_FAILED', 'Auto-retry on reconnect failed for roadmap operations.', {
          err,
          meta: { resourceType: 'roadmap', operation: 'sync' },
        });
      });
    }
  });
}
