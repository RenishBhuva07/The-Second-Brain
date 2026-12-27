import { supabase } from './supabase/client.ts';
import { notifyNeuralChronicleChanged } from './supabase/neuralChronicleService.ts';
import { toLocalDateKey } from './dateUtils.ts';
import { getNotesDb } from './notesIndexedDb.ts';
import { readStorage, writeStorage } from './storage.ts';

export type LearningSource = 'manual' | 'legacy_revision';

export interface NoteLearningState {
  noteId: string;
  slug: string;
  learnedAt: number; // UTC ms
  learningSource: LearningSource;
  operationId?: string;
  contentVersionAtLearn?: number | null;
}

export type LearningStateMap = Record<string, NoteLearningState>; // keyed by noteId

export type CausalLifecycleMutation =
  | {
      mutationId: string;
      kind: 'mark_learned';
      userId: string;
      noteId: string;
      slug: string;
      noteTitle?: string;
      learnedAt: number;
      activityDate: string;
      operationId: string;
      contentVersion?: number | null;
      createdAt: number;
    }
  | {
      mutationId: string;
      kind: 'record_revision';
      userId: string;
      revisionId: string;
      noteId: string;
      slug: string;
      noteTitle?: string;
      revisedAt: number;
      activityDate: string;
      remarks?: string;
      createdAt: number;
    }
  | {
      mutationId: string;
      kind: 'delete_learning_state';
      userId: string;
      noteId: string;
      deletedAt: number;
      createdAt: number;
    };

type LegacyCausalLifecycleMutation =
  | CausalLifecycleMutation
  | {
      mutationId: string;
      kind: 'unmark_learned';
      userId: string;
      noteId: string;
      expectedOperationId?: string;
      createdAt: number;
    };

const LEARNING_STATE_CACHE_PREFIX = 'second-brain.learning-states';
const LIFECYCLE_QUEUE_PREFIX = 'second-brain.lifecycle-queue';
const MAX_QUEUE_LENGTH = 200;

function getCacheKey(userId?: string | null): string {
  return userId ? `${LEARNING_STATE_CACHE_PREFIX}.${userId}` : LEARNING_STATE_CACHE_PREFIX;
}

function getQueueKey(userId: string): string {
  return `${LIFECYCLE_QUEUE_PREFIX}.${userId}`;
}

export function loadLocalLearningStates(userId?: string | null): LearningStateMap {
  return readStorage<LearningStateMap>(getCacheKey(userId), {});
}

export function saveLocalLearningStates(
  states: LearningStateMap,
  userId?: string | null
): void {
  writeStorage(getCacheKey(userId), states);
}

export async function loadLifecycleMutationQueue(
  userId: string
): Promise<CausalLifecycleMutation[]> {
  const dbQueue = await getNotesDb().getLifecycleQueue<CausalLifecycleMutation>(userId);
  const legacyQueue = readStorage<CausalLifecycleMutation[]>(getQueueKey(userId), []);
  if (legacyQueue.length > 0) {
    const seen = new Set(dbQueue.map((item) => item.mutationId));
    const merged = [
      ...dbQueue,
      ...legacyQueue.filter((item) => !seen.has(item.mutationId)),
    ].slice(-MAX_QUEUE_LENGTH);
    await getNotesDb().saveLifecycleQueue(userId, merged);
    writeStorage(getQueueKey(userId), []);
    return merged;
  }
  return dbQueue;
}

export async function saveLifecycleMutationQueue(
  userId: string,
  queue: CausalLifecycleMutation[]
): Promise<void> {
  await getNotesDb().saveLifecycleQueue(userId, queue.slice(-MAX_QUEUE_LENGTH));
}

export async function enqueueLifecycleMutation(
  userId: string,
  mutation: CausalLifecycleMutation
): Promise<CausalLifecycleMutation[]> {
  const queue = await loadLifecycleMutationQueue(userId);
  if (queue.some((item) => item.mutationId === mutation.mutationId)) {
    return queue;
  }
  const next = [...queue, mutation].slice(-MAX_QUEUE_LENGTH);
  await saveLifecycleMutationQueue(userId, next);
  return next;
}

export async function fetchRemoteLearningStates(userId: string): Promise<LearningStateMap> {
  if (!supabase) return {};

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const { data, error } = await sb
    .from('user_note_learning_states')
    .select('note_id, slug, learned_at, learning_source, operation_id, content_version_at_learn')
    .eq('user_id', userId);

  if (error) {
    throw error;
  }

  const map: LearningStateMap = {};
  for (const row of data ?? []) {
    if (!row.note_id) continue;
    map[row.note_id] = {
      noteId: row.note_id,
      slug: row.slug,
      learnedAt: new Date(row.learned_at).getTime(),
      learningSource: row.learning_source === 'legacy_revision' ? 'legacy_revision' : 'manual',
      operationId: row.operation_id ?? undefined,
      contentVersionAtLearn: row.content_version_at_learn ?? null,
    };
  }
  return map;
}

export async function markNoteAsLearnedRemote(params: {
  noteId: string;
  slug: string;
  learnedAt: number;
  activityDate?: string;
  operationId: string;
  contentVersion?: number | null;
  noteTitle?: string;
}): Promise<NoteLearningState> {
  if (!supabase) {
    return {
      noteId: params.noteId,
      slug: params.slug,
      learnedAt: params.learnedAt,
      learningSource: 'manual',
      operationId: params.operationId,
      contentVersionAtLearn: params.contentVersion ?? null,
    };
  }

  const activityDate = params.activityDate ?? toLocalDateKey(params.learnedAt);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('mark_note_as_learned', {
    p_note_id: params.noteId,
    p_slug: params.slug,
    p_activity_date: activityDate,
    p_learned_at: new Date(params.learnedAt).toISOString(),
    p_operation_id: params.operationId,
    p_content_version: params.contentVersion ?? null,
    p_note_title: params.noteTitle ?? null,
  });

  if (error) throw error;

  if (!data?.already_learned) {
    notifyNeuralChronicleChanged();
  }

  return {
    noteId: data.note_id,
    slug: data.slug,
    learnedAt: new Date(data.learned_at).getTime(),
    learningSource: data.learning_source === 'legacy_revision' ? 'legacy_revision' : 'manual',
    operationId: data.operation_id ?? params.operationId,
    contentVersionAtLearn: data.content_version_at_learn ?? null,
  };
}

export async function deleteNoteLearningStateRemote(noteId: string): Promise<{ deleted: boolean }> {
  if (!supabase) {
    return { deleted: true };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('delete_note_learning_state', {
    p_note_id: noteId,
  });

  if (error) throw error;
  if (data?.deleted) {
    notifyNeuralChronicleChanged();
  }
  return { deleted: Boolean(data?.deleted) };
}

/**
 * Removes any pending offline learn/revision mutations for a note that was
 * intentionally unlearned via Learning & Revision History, preventing stale
 * offline requests from recreating the deleted learning state.
 */
export async function purgeQueuedLearnMutationsForNote(
  userId: string,
  noteId: string,
  deletedAt: number = Date.now()
): Promise<void> {
  const queue = (await loadLifecycleMutationQueue(userId)) as LegacyCausalLifecycleMutation[];
  if (queue.length === 0) return;
  const filtered = queue.filter(
    (item) =>
      !(
        item.noteId === noteId &&
        (item.kind === 'mark_learned' || item.kind === 'record_revision') &&
        item.createdAt <= deletedAt
      )
  ) as CausalLifecycleMutation[];
  await saveLifecycleMutationQueue(userId, filtered);
}

export async function recordStudyRevisionRemote(params: {
  id: string;
  noteId: string;
  topicSlug: string;
  revisedAt: number;
  activityDate?: string;
  remarks?: string;
  noteTitle?: string;
}): Promise<void> {
  if (!supabase) return;

  const activityDate = params.activityDate ?? toLocalDateKey(params.revisedAt);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc('record_study_revision', {
    p_id: params.id,
    p_note_id: params.noteId,
    p_topic_slug: params.topicSlug,
    p_revised_at: new Date(params.revisedAt).toISOString(),
    p_activity_date: activityDate,
    p_remarks: params.remarks ?? null,
    p_note_title: params.noteTitle ?? null,
  });

  if (error) throw error;
  notifyNeuralChronicleChanged();
}

/**
 * Replays queued causal lifecycle mutations in exact chronological order.
 * Stops on transient network/server errors; drops obsolete legacy `unmark_learned`
 * operations and permanently invalid mutations so they don't block the queue.
 */
export async function flushLifecycleMutationQueue(userId: string): Promise<number> {
  if (!supabase) return 0;
  const queue = (await loadLifecycleMutationQueue(userId)) as LegacyCausalLifecycleMutation[];
  if (queue.length === 0) return 0;

  const remaining: CausalLifecycleMutation[] = [];
  let blocked = false;

  for (const item of queue) {
    if ((item as { kind: string }).kind === 'unmark_learned') {
      // Undo Learning was retired; discard obsolete queued operations safely.
      continue;
    }

    const activeItem = item as CausalLifecycleMutation;
    if (blocked) {
      remaining.push(activeItem);
      continue;
    }

    try {
      if (activeItem.kind === 'mark_learned') {
        // Skip if a later delete_learning_state for this note exists in the queue
        const supersededByDelete = queue.some(
          (later) =>
            later.kind === 'delete_learning_state' &&
            later.noteId === activeItem.noteId &&
            later.deletedAt >= activeItem.learnedAt
        );
        if (supersededByDelete) {
          continue;
        }
        await markNoteAsLearnedRemote({
          noteId: activeItem.noteId,
          slug: activeItem.slug,
          learnedAt: activeItem.learnedAt,
          activityDate: activeItem.activityDate,
          operationId: activeItem.operationId,
          contentVersion: activeItem.contentVersion,
          noteTitle: activeItem.noteTitle,
        });
      } else if (activeItem.kind === 'delete_learning_state') {
        await deleteNoteLearningStateRemote(activeItem.noteId);
      } else if (activeItem.kind === 'record_revision') {
        await recordStudyRevisionRemote({
          id: activeItem.revisionId,
          noteId: activeItem.noteId,
          topicSlug: activeItem.slug,
          revisedAt: activeItem.revisedAt,
          activityDate: activeItem.activityDate,
          remarks: activeItem.remarks,
          noteTitle: activeItem.noteTitle,
        });
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      const msg = (err as { message?: string })?.message ?? '';
      // Permanent lifecycle rejections should not block subsequent valid mutations
      if (
        code === 'P0001' ||
        code === 'P0002' ||
        code === '23505' ||
        msg.includes('note_not_learned')
      ) {
        continue;
      }
      // Transient error: keep this and all subsequent mutations in causal order
      blocked = true;
      remaining.push(activeItem);
    }
  }

  await saveLifecycleMutationQueue(userId, remaining);
  return remaining.length;
}
