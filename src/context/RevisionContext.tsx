import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  DueRevisionItem,
  RetentionMetrics,
  RevisionOverviewStats,
  RevisionRecord,
  TopicRevisionInfo,
} from '@/types/revision';
import {
  addTopicRevision,
  computeDueRevisionItems,
  computeRetentionMetrics,
  computeRevisionOverviewStats,
  deleteTopicRevision,
  getTopicRevisionInfo,
  loadRevisionStore,
  saveRevisionStore,
  type RevisionStore,
} from '@/lib/revisionService';
import {
  deleteNoteLearningStateRemote,
  enqueueLifecycleMutation,
  fetchRemoteLearningStates,
  flushLifecycleMutationQueue,
  loadLocalLearningStates,
  markNoteAsLearnedRemote,
  purgeQueuedLearnMutationsForNote,
  recordStudyRevisionRemote,
  saveLocalLearningStates,
  type LearningStateMap,
  type NoteLearningState,
} from '@/lib/learningStateService';
import { toLocalDateKey } from '@/lib/dateUtils';
import { useUserData } from '@/context/UserDataContext';
import { AuthContext } from './AuthContext';
import {
  clearRemoteTopicStudyReviews,
  deleteRemoteStudyReview,
  fetchRemoteStudyReviews,
  isPersonalDataSyncEnabled,
  isPhase5MigrationCompleted,
} from '@/lib/supabase/personalDataService';

export interface MarkAsLearnedInput {
  noteId: string;
  slug: string;
  noteTitle?: string;
  contentVersion?: number | null;
}

export interface RevisionContextValue {
  revisions: RevisionStore;
  learningStates: LearningStateMap;
  isLearningHydrated: boolean;
  isNoteLearned: (noteIdOrSlug: string) => boolean;
  getLearningState: (noteIdOrSlug: string) => NoteLearningState | null;
  markAsLearned: (input: MarkAsLearnedInput) => Promise<{ state: NoteLearningState; operationId: string; transitioned: boolean }>;
  deleteLearningState: (noteId: string) => Promise<boolean>;
  getTopicRevisions: (slug: string) => TopicRevisionInfo;
  markAsRevised: (slug: string, remarks?: string, noteId?: string | null, noteTitle?: string) => Promise<RevisionRecord>;
  deleteRevision: (slug: string, revisionId: string) => Promise<boolean>;
  clearTopicRevisions: (slug: string) => void;
  overviewStats: RevisionOverviewStats;
  dueRevisions: DueRevisionItem[];
  retentionMetrics: RetentionMetrics;
  isSyncing?: boolean;
}

export const RevisionContext = createContext<RevisionContextValue | null>(null);

export function RevisionProvider({ children }: { children: ReactNode }) {
  const [revisions, setRevisions] = useState<RevisionStore>(loadRevisionStore);
  const [learningStates, setLearningStates] = useState<LearningStateMap>(() =>
    loadLocalLearningStates(null)
  );
  const [isLearningHydrated, setIsLearningHydrated] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const hasHydratedRef = useRef(false);

  const auth = useContext(AuthContext);
  const userId = auth?.user?.id ?? null;
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const { recent } = useUserData();

  const revisionsRef = useRef(revisions);
  revisionsRef.current = revisions;
  const learningStatesRef = useRef(learningStates);
  learningStatesRef.current = learningStates;

  const hydrateFromRemote = useCallback(async (uid: string) => {
    setIsSyncing(true);
    try {
      await flushLifecycleMutationQueue(uid);
      const [remoteRevisions, remoteLearning] = await Promise.all([
        fetchRemoteStudyReviews(uid),
        fetchRemoteLearningStates(uid),
      ]);
      setRevisions(remoteRevisions);
      saveRevisionStore(remoteRevisions);
      setLearningStates(remoteLearning);
      saveLocalLearningStates(remoteLearning, uid);
      setIsLearningHydrated(true);
    } catch {
      // Keep local cache on offline/network error
      setIsLearningHydrated(true);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      hasHydratedRef.current = false;
      setLearningStates(loadLocalLearningStates(null));
      setIsLearningHydrated(true);
      return;
    }

    if (hasHydratedRef.current) return;
    hasHydratedRef.current = true;

    const cachedLearning = loadLocalLearningStates(userId);
    if (Object.keys(cachedLearning).length > 0) {
      setLearningStates(cachedLearning);
    }

    if (isPersonalDataSyncEnabled() && isPhase5MigrationCompleted()) {
      void hydrateFromRemote(userId);
    } else {
      setIsLearningHydrated(true);
    }
  }, [isAuthenticated, userId, hydrateFromRemote]);

  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    const onOnline = () => {
      void hydrateFromRemote(userId);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [isAuthenticated, userId, hydrateFromRemote]);

  const learningStatesBySlug = useMemo(() => {
    const map = new Map<string, NoteLearningState>();
    for (const state of Object.values(learningStates)) {
      map.set(state.slug, state);
    }
    return map;
  }, [learningStates]);

  const getLearningState = useCallback(
    (noteIdOrSlug: string): NoteLearningState | null => {
      return learningStates[noteIdOrSlug] ?? learningStatesBySlug.get(noteIdOrSlug) ?? null;
    },
    [learningStates, learningStatesBySlug]
  );

  const isNoteLearned = useCallback(
    (noteIdOrSlug: string): boolean => {
      return getLearningState(noteIdOrSlug) !== null;
    },
    [getLearningState]
  );

  const markAsLearned = useCallback(
    async (input: MarkAsLearnedInput) => {
      const existing = learningStatesRef.current[input.noteId];
      if (existing) {
        return {
          state: existing,
          operationId: existing.operationId ?? crypto.randomUUID(),
          transitioned: false,
        };
      }

      const now = Date.now();
      const operationId = crypto.randomUUID();
      const activityDate = toLocalDateKey(now);
      const optimisticState: NoteLearningState = {
        noteId: input.noteId,
        slug: input.slug,
        learnedAt: now,
        learningSource: 'manual',
        operationId,
        contentVersionAtLearn: input.contentVersion ?? null,
      };

      const nextMap: LearningStateMap = {
        ...learningStatesRef.current,
        [input.noteId]: optimisticState,
      };
      setLearningStates(nextMap);
      saveLocalLearningStates(nextMap, userId);

      if (isAuthenticated && userId && isPersonalDataSyncEnabled()) {
        try {
          const synced = await markNoteAsLearnedRemote({
            noteId: input.noteId,
            slug: input.slug,
            learnedAt: now,
            activityDate,
            operationId,
            contentVersion: input.contentVersion,
            noteTitle: input.noteTitle,
          });
          const reconciled: LearningStateMap = {
            ...learningStatesRef.current,
            [input.noteId]: synced,
          };
          setLearningStates(reconciled);
          saveLocalLearningStates(reconciled, userId);
          return {
            state: synced,
            operationId: synced.operationId ?? operationId,
            transitioned: true,
          };
        } catch {
          enqueueLifecycleMutation(userId, {
            mutationId: crypto.randomUUID(),
            kind: 'mark_learned',
            userId,
            noteId: input.noteId,
            slug: input.slug,
            noteTitle: input.noteTitle,
            learnedAt: now,
            activityDate,
            operationId,
            contentVersion: input.contentVersion,
            createdAt: now,
          });
        }
      }

      return { state: optimisticState, operationId, transitioned: true };
    },
    [isAuthenticated, userId]
  );

  const deleteLearningState = useCallback(
    async (noteId: string): Promise<boolean> => {
      const existing = learningStatesRef.current[noteId];
      if (!existing) return false;

      const existingRevisions = revisionsRef.current[existing.slug] ?? [];
      if (existingRevisions.length > 0) {
        return false;
      }

      const previousMap = learningStatesRef.current;
      const nextMap = { ...previousMap };
      delete nextMap[noteId];
      setLearningStates(nextMap);
      saveLocalLearningStates(nextMap, userId);

      const deletedAt = Date.now();
      if (userId) {
        await purgeQueuedLearnMutationsForNote(userId, noteId, deletedAt);
      }

      if (isAuthenticated && userId && isPersonalDataSyncEnabled()) {
        try {
          const result = await deleteNoteLearningStateRemote(noteId);
          return result.deleted;
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          if (code === 'P0001') {
            setLearningStates(previousMap);
            saveLocalLearningStates(previousMap, userId);
            return false;
          }
          await enqueueLifecycleMutation(userId, {
            mutationId: crypto.randomUUID(),
            kind: 'delete_learning_state',
            userId,
            noteId,
            deletedAt,
            createdAt: deletedAt,
          });
        }
      }

      return true;
    },
    [isAuthenticated, userId]
  );

  const getTopicRevisions = useCallback(
    (slug: string): TopicRevisionInfo => {
      return getTopicRevisionInfo(revisions, slug);
    },
    [revisions]
  );

  const markAsRevised = useCallback(
    async (
      slug: string,
      remarks?: string,
      noteId?: string | null,
      noteTitle?: string
    ): Promise<RevisionRecord> => {
      const learningState =
        (noteId ? learningStatesRef.current[noteId] : undefined) ??
        learningStatesBySlug.get(slug);

      if (!learningState) {
        throw new Error('Cannot revise a note before it has been marked as learned.');
      }

      const resolvedNoteId = noteId ?? learningState.noteId;
      const previousStore = revisionsRef.current;
      const { updatedStore: nextStore, newRecord: created } = addTopicRevision(
        previousStore,
        slug,
        { remarks }
      );
      created.noteId = resolvedNoteId;

      setRevisions(nextStore);
      saveRevisionStore(nextStore);

      if (isAuthenticated && userId && isPersonalDataSyncEnabled()) {
        const activityDate = toLocalDateKey(created.revisedAt);
        try {
          await recordStudyRevisionRemote({
            id: created.id,
            noteId: resolvedNoteId,
            topicSlug: slug,
            revisedAt: created.revisedAt,
            activityDate,
            remarks: created.remarks,
            noteTitle,
          });
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          if (code === 'P0001') {
            setRevisions(previousStore);
            saveRevisionStore(previousStore);
            throw err;
          }
          enqueueLifecycleMutation(userId, {
            mutationId: crypto.randomUUID(),
            kind: 'record_revision',
            userId,
            revisionId: created.id,
            noteId: resolvedNoteId,
            slug,
            noteTitle,
            revisedAt: created.revisedAt,
            activityDate,
            remarks: created.remarks,
            createdAt: Date.now(),
          });
        }
      }

      return created;
    },
    [isAuthenticated, userId, learningStatesBySlug]
  );

  const deleteRevision = useCallback(
    async (slug: string, revisionId: string): Promise<boolean> => {
      const previousStore = revisionsRef.current;
      const { updatedStore: nextStore, deleted } = deleteTopicRevision(
        previousStore,
        slug,
        revisionId
      );
      if (!deleted) return false;

      setRevisions(nextStore);
      saveRevisionStore(nextStore);

      if (isAuthenticated && userId && isPersonalDataSyncEnabled()) {
        deleteRemoteStudyReview(userId, revisionId).catch(() => {
          setRevisions(previousStore);
          saveRevisionStore(previousStore);
        });
      }
      return true;
    },
    [isAuthenticated, userId]
  );

  const clearTopicRevisions = useCallback(
    (slug: string) => {
      const previousStore = revisionsRef.current;
      const nextStore = { ...previousStore };
      delete nextStore[slug];
      setRevisions(nextStore);
      saveRevisionStore(nextStore);

      if (isAuthenticated && userId && isPersonalDataSyncEnabled()) {
        clearRemoteTopicStudyReviews(userId, slug).catch(() => {
          setRevisions(previousStore);
          saveRevisionStore(previousStore);
        });
      }
    },
    [isAuthenticated, userId]
  );

  const learnedAtBySlug = useMemo(() => {
    const map: Record<string, number> = {};
    for (const state of Object.values(learningStates)) {
      map[state.slug] = state.learnedAt;
    }
    return map;
  }, [learningStates]);

  const overviewStats = useMemo(() => computeRevisionOverviewStats(revisions), [revisions]);
  const dueRevisions = useMemo(
    () =>
      computeDueRevisionItems({
        store: revisions,
        learnedAtBySlug,
        recentViews: recent,
        limit: 6,
      }),
    [revisions, learnedAtBySlug, recent]
  );
  const retentionMetrics = useMemo(
    () =>
      computeRetentionMetrics({
        store: revisions,
        learnedAtBySlug,
        recentViews: recent,
      }),
    [revisions, learnedAtBySlug, recent]
  );

  const value = useMemo<RevisionContextValue>(
    () => ({
      revisions,
      learningStates,
      isLearningHydrated,
      isNoteLearned,
      getLearningState,
      markAsLearned,
      deleteLearningState,
      getTopicRevisions,
      markAsRevised,
      deleteRevision,
      clearTopicRevisions,
      overviewStats,
      dueRevisions,
      retentionMetrics,
      isSyncing,
    }),
    [
      revisions,
      learningStates,
      isLearningHydrated,
      isNoteLearned,
      getLearningState,
      markAsLearned,
      deleteLearningState,
      getTopicRevisions,
      markAsRevised,
      deleteRevision,
      clearTopicRevisions,
      overviewStats,
      dueRevisions,
      retentionMetrics,
      isSyncing,
    ]
  );

  return <RevisionContext.Provider value={value}>{children}</RevisionContext.Provider>;
}

export function useRevision(): RevisionContextValue {
  const ctx = useContext(RevisionContext);
  if (!ctx) {
    throw new Error('useRevision must be used within a RevisionProvider');
  }
  return ctx;
}
