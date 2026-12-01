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
import { useUserData } from '@/context/UserDataContext';
import { AuthContext } from './AuthContext';
import {
  clearRemoteTopicStudyReviews,
  deleteRemoteStudyReview,
  fetchRemoteStudyReviews,
  isPersonalDataSyncEnabled,
  isPhase5MigrationCompleted,
  upsertRemoteStudyReview,
} from '@/lib/supabase/personalDataService';

export interface RevisionContextValue {
  revisions: RevisionStore;
  getTopicRevisions: (slug: string) => TopicRevisionInfo;
  markAsRevised: (slug: string, remarks?: string, noteId?: string | null) => Promise<RevisionRecord>;
  deleteRevision: (slug: string, revisionId: string) => Promise<boolean>;
  clearTopicRevisions: (slug: string) => void;
  overviewStats: RevisionOverviewStats;
  dueRevisions: DueRevisionItem[];
  retentionMetrics: RetentionMetrics;
  isSyncing?: boolean;
}

const RevisionContext = createContext<RevisionContextValue | null>(null);

export function RevisionProvider({ children }: { children: ReactNode }) {
  const [revisions, setRevisions] = useState<RevisionStore>(loadRevisionStore);
  const [isSyncing, setIsSyncing] = useState(false);
  const hasHydratedRef = useRef(false);
  const deletedRevisionIdsRef = useRef<Set<string>>(new Set());
  const deletedTopicsRef = useRef<Set<string>>(new Set());

  const auth = useContext(AuthContext);
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userId = auth?.user?.id;

  const { recent } = useUserData();

  // Hydrate from Supabase when authenticated
  useEffect(() => {
    if (!isAuthenticated || !userId) {
      if (!isAuthenticated) {
        hasHydratedRef.current = false;
      }
      return;
    }

    if (hasHydratedRef.current) return;
    hasHydratedRef.current = true;

    let isMounted = true;
    setIsSyncing(true);

    fetchRemoteStudyReviews(userId)
      .then((remoteStore) => {
        if (!isMounted) return;
        // Authoritative source: Supabase is the single source of truth
        setRevisions(remoteStore);
      })
      .catch((err) => {
        console.warn('[RevisionContext] Notice: Remote study reviews hydration skipped:', err);
      })
      .finally(() => {
        if (isMounted) setIsSyncing(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, userId]);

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
      noteId?: string | null
    ): Promise<RevisionRecord> => {
      let created: RevisionRecord;
      const previousRevisions = { ...revisions };

      setRevisions((prev) => {
        const { updatedStore, newRecord } = addTopicRevision(prev, slug, { remarks });
        if (noteId) {
          newRecord.noteId = noteId;
        }
        created = newRecord;
        return updatedStore;
      });

      // Optimistic remote write with rollback tracking
      if (isAuthenticated && userId) {
        upsertRemoteStudyReview(userId, created!).then((success) => {
          if (!success) {
            console.warn('[RevisionContext] Remote review queued for offline retry.');
          }
        }).catch((err) => {
          console.error('[RevisionContext] Remote study review error:', err);
          setRevisions(previousRevisions);
        });
      }

      return created!;
    },
    [revisions, isAuthenticated, userId]
  );

  const deleteRevision = useCallback(
    async (slug: string, revisionId: string): Promise<boolean> => {
      let isDeleted = false;
      const previousRevisions = { ...revisions };
      deletedRevisionIdsRef.current.add(revisionId);

      setRevisions((prev) => {
        const { updatedStore, deleted } = deleteTopicRevision(prev, slug, revisionId);
        isDeleted = deleted;
        return updatedStore;
      });

      // Optimistic remote delete
      if (isAuthenticated && userId) {
        deleteRemoteStudyReview(userId, revisionId).then((success) => {
          if (!success) {
            console.warn('[RevisionContext] Remote delete review queued for offline retry.');
          }
        }).catch(() => {
          setRevisions(previousRevisions);
        });
      }

      return isDeleted;
    },
    [revisions, isAuthenticated, userId]
  );

  const clearTopicRevisions = useCallback(
    (slug: string) => {
      deletedTopicsRef.current.add(slug);
      const previousRevisions = { ...revisions };

      setRevisions((prev) => {
        if (!(slug in prev)) return prev;
        const rest = { ...prev };
        delete rest[slug];
        return rest;
      });

      // Optimistic remote clear for topic
      if (isAuthenticated && userId) {
        clearRemoteTopicStudyReviews(userId, slug).catch(() => {
          setRevisions(previousRevisions);
        });
      }
    },
    [revisions, isAuthenticated, userId]
  );

  const overviewStats = useMemo(() => {
    return computeRevisionOverviewStats(revisions);
  }, [revisions]);

  const dueRevisions = useMemo(() => {
    return computeDueRevisionItems({
      store: revisions,
      recentViews: recent,
      limit: 6,
    });
  }, [revisions, recent]);

  const retentionMetrics = useMemo(() => {
    return computeRetentionMetrics({
      store: revisions,
      recentViews: recent,
    });
  }, [revisions, recent]);

  const value = useMemo<RevisionContextValue>(
    () => ({
      revisions,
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
  const context = useContext(RevisionContext);
  if (!context) {
    throw new Error('useRevision must be used inside a RevisionProvider');
  }
  return context;
}
