import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { RevisionOverviewStats, RevisionRecord, TopicRevisionInfo } from '@/types/revision';
import {
  addTopicRevision,
  computeRevisionOverviewStats,
  deleteTopicRevision,
  getTopicRevisionInfo,
  loadRevisionStore,
  saveRevisionStore,
  type RevisionStore,
} from '@/lib/revisionService';

interface RevisionContextValue {
  revisions: RevisionStore;
  getTopicRevisions: (slug: string) => TopicRevisionInfo;
  markAsRevised: (slug: string, remarks?: string) => Promise<RevisionRecord>;
  deleteRevision: (slug: string, revisionId: string) => Promise<boolean>;
  overviewStats: RevisionOverviewStats;
}

const RevisionContext = createContext<RevisionContextValue | null>(null);

export function RevisionProvider({ children }: { children: ReactNode }) {
  const [revisions, setRevisions] = useState<RevisionStore>(loadRevisionStore);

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
      // Async interface allows seamless migration to Supabase/backend later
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

  const overviewStats = useMemo(() => {
    return computeRevisionOverviewStats(revisions);
  }, [revisions]);

  const value = useMemo<RevisionContextValue>(
    () => ({
      revisions,
      getTopicRevisions,
      markAsRevised,
      deleteRevision,
      overviewStats,
    }),
    [revisions, getTopicRevisions, markAsRevised, deleteRevision, overviewStats]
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
