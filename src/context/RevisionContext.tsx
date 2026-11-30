import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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

interface RevisionContextValue {
  revisions: RevisionStore;
  getTopicRevisions: (slug: string) => TopicRevisionInfo;
  markAsRevised: (slug: string, remarks?: string) => Promise<RevisionRecord>;
  deleteRevision: (slug: string, revisionId: string) => Promise<boolean>;
  clearTopicRevisions: (slug: string) => void;
  overviewStats: RevisionOverviewStats;
  dueRevisions: DueRevisionItem[];
  retentionMetrics: RetentionMetrics;
}

const RevisionContext = createContext<RevisionContextValue | null>(null);

export function RevisionProvider({ children }: { children: ReactNode }) {
  const [revisions, setRevisions] = useState<RevisionStore>(loadRevisionStore);
  const { recent } = useUserData();

  useEffect(() => {
    saveRevisionStore(revisions);
  }, [revisions]);

  const getTopicRevisions = useCallback(
    (slug: string): TopicRevisionInfo => {
      return getTopicRevisionInfo(revisions, slug);
    },
    [revisions]
  );

  const markAsRevised = useCallback(
    async (slug: string, remarks?: string): Promise<RevisionRecord> => {
      let created: RevisionRecord;
      setRevisions((prev) => {
        const { updatedStore, newRecord } = addTopicRevision(prev, slug, { remarks });
        created = newRecord;
        return updatedStore;
      });
      return created!;
    },
    []
  );

  const deleteRevision = useCallback(
    async (slug: string, revisionId: string): Promise<boolean> => {
      let isDeleted = false;
      setRevisions((prev) => {
        const { updatedStore, deleted } = deleteTopicRevision(prev, slug, revisionId);
        isDeleted = deleted;
        return updatedStore;
      });
      return isDeleted;
    },
    []
  );

  const clearTopicRevisions = useCallback((slug: string) => {
    setRevisions((prev) => {
      if (!(slug in prev)) return prev;
      const rest = { ...prev };
      delete rest[slug];
      return rest;
    });
  }, []);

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
