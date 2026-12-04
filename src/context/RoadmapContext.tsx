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
import { AuthContext } from './AuthContext.tsx';
import {
  applyTopicCompletionUpdate,
  applyTopicNoteLinkUpdate,
} from '@/lib/roadmap';
import {
  fetchCachedCategoryRoadmap,
  fetchCategoryRoadmap,
  getPendingRoadmapOps,
  linkRoadmapTopicNote,
  LOCAL_ROADMAP_USER_ID,
  retryPendingRoadmapOperations,
  saveCategoryRoadmap,
  toggleRoadmapTopicCompletion,
} from '@/lib/supabase/roadmapService';
import type {
  CategoryRoadmap,
  RoadmapPendingLinkFailure,
  RoadmapRequiredAnchor,
  RoadmapSection,
} from '@/types/roadmap';

const FOCUS_REFRESH_THROTTLE_MS = 30_000;

export interface RoadmapContextValue {
  getRoadmap: (categoryId: string) => CategoryRoadmap | null;
  isLoadingCategory: (categoryId: string) => boolean;
  isHydratedCategory: (categoryId: string) => boolean;
  isSyncingCategory: (categoryId: string) => boolean;
  getCategoryError: (categoryId: string) => string | null;
  hasPendingOpsForCategory: (categoryId: string) => boolean;
  conflictNoticeByCategory: Record<string, string | null>;
  dismissConflictNotice: (categoryId: string) => void;
  pendingLinkFailure: RoadmapPendingLinkFailure | null;
  retryPendingLink: () => Promise<boolean>;
  dismissPendingLinkFailure: () => void;
  recordPendingLinkFailure: (failure: RoadmapPendingLinkFailure) => void;
  loadCategoryRoadmap: (categoryId: string, options?: { force?: boolean }) => Promise<CategoryRoadmap | null>;
  saveRoadmapSections: (
    categoryId: string,
    sections: RoadmapSection[],
    options?: {
      baseSections?: RoadmapSection[] | null;
      requiredAnchor?: RoadmapRequiredAnchor | null;
    }
  ) => Promise<{
    ok: boolean;
    roadmap: CategoryRoadmap | null;
    errorMessage: string | null;
    conflictDetected?: boolean;
  }>;
  toggleTopicCompletion: (
    categoryId: string,
    topicId: string,
    completed?: boolean
  ) => Promise<void>;
  linkTopicNote: (
    categoryId: string,
    topicId: string,
    noteId: string | null
  ) => Promise<{ ok: boolean; errorMessage: string | null }>;
  retryCategorySync: (categoryId: string) => Promise<void>;
}

export const RoadmapContext = createContext<RoadmapContextValue | null>(null);

export function RoadmapProvider({ children }: { children: ReactNode }) {
  const auth = useContext(AuthContext);
  const hasAuthProvider = auth !== null;
  const isAuthenticated = auth ? auth.isAuthenticated : true;
  const effectiveUserId = auth ? (auth.user?.id ?? null) : LOCAL_ROADMAP_USER_ID;

  const [roadmapsByCategory, setRoadmapsByCategory] = useState<
    Record<string, CategoryRoadmap | null>
  >({});
  const [loadingByCategory, setLoadingByCategory] = useState<Record<string, boolean>>({});
  const [hydratedByCategory, setHydratedByCategory] = useState<Record<string, boolean>>({});
  const [syncingByCategory, setSyncingByCategory] = useState<Record<string, boolean>>({});
  const [errorByCategory, setErrorByCategory] = useState<Record<string, string | null>>({});
  const [conflictNoticeByCategory, setConflictNoticeByCategory] = useState<
    Record<string, string | null>
  >({});
  const [pendingLinkFailure, setPendingLinkFailure] = useState<RoadmapPendingLinkFailure | null>(
    null
  );

  const roadmapsRef = useRef<Record<string, CategoryRoadmap | null>>({});
  roadmapsRef.current = roadmapsByCategory;

  const inFlightLoadsRef = useRef<Map<string, Promise<CategoryRoadmap | null>>>(new Map());
  const lastFetchedAtRef = useRef<Map<string, number>>(new Map());
  const sessionKeyRef = useRef<string>('');

  const currentSessionKey = isAuthenticated && effectiveUserId ? effectiveUserId : '__locked__';

  // Reset all category roadmap state when user signs out, locks workspace, or switches accounts
  useEffect(() => {
    if (sessionKeyRef.current !== currentSessionKey) {
      sessionKeyRef.current = currentSessionKey;
      inFlightLoadsRef.current.clear();
      lastFetchedAtRef.current.clear();
      roadmapsRef.current = {};
      setRoadmapsByCategory({});
      setLoadingByCategory({});
      setHydratedByCategory({});
      setSyncingByCategory({});
      setErrorByCategory({});
      setConflictNoticeByCategory({});
      setPendingLinkFailure(null);
    }
  }, [currentSessionKey]);

  const loadCategoryRoadmap = useCallback(
    async (
      categoryId: string,
      options?: { force?: boolean }
    ): Promise<CategoryRoadmap | null> => {
      if (!categoryId || !isAuthenticated || !effectiveUserId) return null;

      const userIdAtStart = effectiveUserId;
      const cacheKey = `${userIdAtStart}::${categoryId}`;

      if (!options?.force) {
        const existingPromise = inFlightLoadsRef.current.get(cacheKey);
        if (existingPromise) return existingPromise;

        const lastFetched = lastFetchedAtRef.current.get(cacheKey);
        if (
          lastFetched &&
          Date.now() - lastFetched < 10_000 &&
          hydratedByCategory[categoryId]
        ) {
          return roadmapsRef.current[categoryId] ?? null;
        }
      }

      const loadPromise = (async () => {
        // Hydrate immediately from user-scoped IndexedDB cache if not yet in memory
        if (roadmapsRef.current[categoryId] === undefined) {
          setLoadingByCategory((prev) => ({ ...prev, [categoryId]: true }));
          const cached = await fetchCachedCategoryRoadmap(userIdAtStart, categoryId);
          if (sessionKeyRef.current !== userIdAtStart) return null;
          if (cached) {
            setRoadmapsByCategory((prev) => ({
              ...prev,
              [categoryId]: prev[categoryId] ?? cached,
            }));
          }
        }

        const res = await fetchCategoryRoadmap(
          userIdAtStart,
          categoryId,
          undefined,
          undefined,
          { isDefaultClient: true }
        );

        if (sessionKeyRef.current !== userIdAtStart || res.stale) {
          return null;
        }

        if (!res.failed) {
          lastFetchedAtRef.current.set(cacheKey, Date.now());
          setRoadmapsByCategory((prev) => ({ ...prev, [categoryId]: res.roadmap }));
          setHydratedByCategory((prev) => ({ ...prev, [categoryId]: true }));
          setErrorByCategory((prev) => ({ ...prev, [categoryId]: null }));
        } else {
          if (res.roadmap) {
            setRoadmapsByCategory((prev) => ({
              ...prev,
              [categoryId]: prev[categoryId] ?? res.roadmap,
            }));
          }
          setErrorByCategory((prev) => ({
            ...prev,
            [categoryId]: res.errorMessage || 'Unable to sync roadmap.',
          }));
        }

        setLoadingByCategory((prev) => ({ ...prev, [categoryId]: false }));
        return res.roadmap;
      })().finally(() => {
        if (inFlightLoadsRef.current.get(cacheKey) === loadPromise) {
          inFlightLoadsRef.current.delete(cacheKey);
        }
      });

      inFlightLoadsRef.current.set(cacheKey, loadPromise);
      return loadPromise;
    },
    [isAuthenticated, effectiveUserId, hydratedByCategory]
  );

  // Background revalidation on window focus / visibility return for already-loaded categories
  useEffect(() => {
    if (!hasAuthProvider || !isAuthenticated || !effectiveUserId || typeof window === 'undefined') {
      return;
    }

    const handleResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const loadedCategories = Object.keys(roadmapsRef.current);
      if (loadedCategories.length === 0) return;

      for (const catId of loadedCategories) {
        const lastAt = lastFetchedAtRef.current.get(`${effectiveUserId}::${catId}`) ?? 0;
        if (Date.now() - lastAt >= FOCUS_REFRESH_THROTTLE_MS) {
          void loadCategoryRoadmap(catId, { force: true });
        }
      }
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [hasAuthProvider, isAuthenticated, effectiveUserId, loadCategoryRoadmap]);

  const saveRoadmapSections = useCallback(
    async (
      categoryId: string,
      sections: RoadmapSection[],
      options?: {
        baseSections?: RoadmapSection[] | null;
        requiredAnchor?: RoadmapRequiredAnchor | null;
      }
    ): Promise<{
      ok: boolean;
      roadmap: CategoryRoadmap | null;
      errorMessage: string | null;
      conflictDetected?: boolean;
    }> => {
      if (!isAuthenticated || !effectiveUserId) {
        return { ok: false, roadmap: null, errorMessage: 'Workspace is locked.' };
      }

      const existing = roadmapsRef.current[categoryId] ?? null;
      const expectedVersion = existing && existing.version > 0 ? existing.version : null;

      setSyncingByCategory((prev) => ({ ...prev, [categoryId]: true }));
      setErrorByCategory((prev) => ({ ...prev, [categoryId]: null }));

      const res = await saveCategoryRoadmap(effectiveUserId, categoryId, sections, {
        expectedVersion,
        baseSections: options?.baseSections ?? existing?.sections ?? null,
        requiredAnchor: options?.requiredAnchor ?? null,
      });

      if (sessionKeyRef.current !== effectiveUserId) {
        return { ok: false, roadmap: null, errorMessage: 'Session changed.' };
      }

      setSyncingByCategory((prev) => ({ ...prev, [categoryId]: false }));

      if (res.roadmap) {
        setRoadmapsByCategory((prev) => ({ ...prev, [categoryId]: res.roadmap }));
        setHydratedByCategory((prev) => ({ ...prev, [categoryId]: true }));
      }

      if (res.conflictResolved) {
        const noticeText =
          res.conflictDetails && res.conflictDetails.length > 0
            ? res.conflictDetails.join(' ')
            : 'Merged concurrent updates from another device without losing your changes.';
        setConflictNoticeByCategory((prev) => ({
          ...prev,
          [categoryId]: noticeText,
        }));
      }

      if (res.failed) {
        setErrorByCategory((prev) => ({
          ...prev,
          [categoryId]: res.errorMessage || 'Failed to save roadmap changes.',
        }));
        return {
          ok: false,
          roadmap: res.roadmap,
          errorMessage: res.errorMessage,
          conflictDetected: res.conflictDetected,
        };
      }

      lastFetchedAtRef.current.set(`${effectiveUserId}::${categoryId}`, Date.now());
      return { ok: true, roadmap: res.roadmap, errorMessage: null };
    },
    [isAuthenticated, effectiveUserId]
  );

  const toggleTopicCompletion = useCallback(
    async (categoryId: string, topicId: string, completedOverride?: boolean): Promise<void> => {
      if (!isAuthenticated || !effectiveUserId) return;

      const current = roadmapsRef.current[categoryId];
      if (!current) return;

      let targetCompleted = completedOverride;
      if (targetCompleted === undefined) {
        for (const section of current.sections) {
          const found = section.topics.find((t) => t.id === topicId);
          if (found) {
            targetCompleted = !found.completed;
            break;
          }
        }
      }
      if (targetCompleted === undefined) return;

      const completedAt = targetCompleted ? new Date().toISOString() : undefined;
      const optimistic = applyTopicCompletionUpdate(
        current,
        topicId,
        targetCompleted,
        completedAt
      );

      // Immediate optimistic UI update
      setRoadmapsByCategory((prev) => ({ ...prev, [categoryId]: optimistic }));
      setSyncingByCategory((prev) => ({ ...prev, [categoryId]: true }));
      setErrorByCategory((prev) => ({ ...prev, [categoryId]: null }));

      const res = await toggleRoadmapTopicCompletion(
        effectiveUserId,
        categoryId,
        topicId,
        targetCompleted,
        {
          completedAt,
          currentRoadmap: current,
        }
      );

      if (sessionKeyRef.current !== effectiveUserId) return;

      setSyncingByCategory((prev) => ({ ...prev, [categoryId]: false }));

      if (!res.failed && res.roadmap) {
        setRoadmapsByCategory((prev) => ({ ...prev, [categoryId]: res.roadmap }));
        lastFetchedAtRef.current.set(`${effectiveUserId}::${categoryId}`, Date.now());
      } else if (res.failed) {
        setErrorByCategory((prev) => ({
          ...prev,
          [categoryId]:
            res.errorMessage || 'Saved locally. Sync will retry automatically.',
        }));
      }
    },
    [isAuthenticated, effectiveUserId]
  );

  const linkTopicNote = useCallback(
    async (
      categoryId: string,
      topicId: string,
      noteId: string | null
    ): Promise<{ ok: boolean; errorMessage: string | null }> => {
      if (!isAuthenticated || !effectiveUserId) {
        return { ok: false, errorMessage: 'Workspace is locked.' };
      }

      const current = roadmapsRef.current[categoryId];
      if (!current) {
        return { ok: false, errorMessage: 'Roadmap not found for this category.' };
      }

      const optimistic = applyTopicNoteLinkUpdate(current, topicId, noteId);
      setRoadmapsByCategory((prev) => ({ ...prev, [categoryId]: optimistic }));
      setSyncingByCategory((prev) => ({ ...prev, [categoryId]: true }));
      setErrorByCategory((prev) => ({ ...prev, [categoryId]: null }));

      const res = await linkRoadmapTopicNote(effectiveUserId, categoryId, topicId, noteId, {
        currentRoadmap: current,
      });

      if (sessionKeyRef.current !== effectiveUserId) {
        return { ok: false, errorMessage: 'Session changed.' };
      }

      setSyncingByCategory((prev) => ({ ...prev, [categoryId]: false }));

      if (!res.failed && res.roadmap) {
        setRoadmapsByCategory((prev) => ({ ...prev, [categoryId]: res.roadmap }));
        lastFetchedAtRef.current.set(`${effectiveUserId}::${categoryId}`, Date.now());
        setPendingLinkFailure((prev) =>
          prev && prev.categoryId === categoryId && prev.topicId === topicId ? null : prev
        );
        return { ok: true, errorMessage: null };
      }

      const errMsg = res.errorMessage || 'Failed to link note to roadmap topic.';
      setErrorByCategory((prev) => ({ ...prev, [categoryId]: errMsg }));
      return { ok: false, errorMessage: errMsg };
    },
    [isAuthenticated, effectiveUserId]
  );

  const retryPendingLink = useCallback(async (): Promise<boolean> => {
    if (!pendingLinkFailure) return true;
    const { categoryId, topicId, noteId } = pendingLinkFailure;
    const result = await linkTopicNote(categoryId, topicId, noteId);
    if (result.ok) {
      setPendingLinkFailure(null);
      return true;
    }
    setPendingLinkFailure((prev) =>
      prev ? { ...prev, errorMessage: result.errorMessage || prev.errorMessage } : null
    );
    return false;
  }, [pendingLinkFailure, linkTopicNote]);

  const dismissPendingLinkFailure = useCallback(() => {
    setPendingLinkFailure(null);
  }, []);

  const recordPendingLinkFailure = useCallback((failure: RoadmapPendingLinkFailure) => {
    setPendingLinkFailure(failure);
  }, []);

  const retryCategorySync = useCallback(
    async (categoryId: string): Promise<void> => {
      if (!isAuthenticated || !effectiveUserId) return;
      setSyncingByCategory((prev) => ({ ...prev, [categoryId]: true }));
      setErrorByCategory((prev) => ({ ...prev, [categoryId]: null }));
      try {
        await retryPendingRoadmapOperations(effectiveUserId, categoryId);
        await loadCategoryRoadmap(categoryId, { force: true });
      } finally {
        setSyncingByCategory((prev) => ({ ...prev, [categoryId]: false }));
      }
    },
    [isAuthenticated, effectiveUserId, loadCategoryRoadmap]
  );

  const dismissConflictNotice = useCallback((categoryId: string) => {
    setConflictNoticeByCategory((prev) => ({ ...prev, [categoryId]: null }));
  }, []);

  const getRoadmap = useCallback(
    (categoryId: string) => roadmapsByCategory[categoryId] ?? null,
    [roadmapsByCategory]
  );

  const isLoadingCategory = useCallback(
    (categoryId: string) => Boolean(loadingByCategory[categoryId]),
    [loadingByCategory]
  );

  const isHydratedCategory = useCallback(
    (categoryId: string) => Boolean(hydratedByCategory[categoryId]),
    [hydratedByCategory]
  );

  const isSyncingCategory = useCallback(
    (categoryId: string) => Boolean(syncingByCategory[categoryId]),
    [syncingByCategory]
  );

  const getCategoryError = useCallback(
    (categoryId: string) => errorByCategory[categoryId] ?? null,
    [errorByCategory]
  );

  const hasPendingOpsForCategory = useCallback(
    (categoryId: string) =>
      Boolean(effectiveUserId && getPendingRoadmapOps(effectiveUserId, categoryId).length > 0),
    [effectiveUserId]
  );

  const value = useMemo<RoadmapContextValue>(
    () => ({
      getRoadmap,
      isLoadingCategory,
      isHydratedCategory,
      isSyncingCategory,
      getCategoryError,
      hasPendingOpsForCategory,
      conflictNoticeByCategory,
      dismissConflictNotice,
      pendingLinkFailure,
      retryPendingLink,
      dismissPendingLinkFailure,
      recordPendingLinkFailure,
      loadCategoryRoadmap,
      saveRoadmapSections,
      toggleTopicCompletion,
      linkTopicNote,
      retryCategorySync,
    }),
    [
      getRoadmap,
      isLoadingCategory,
      isHydratedCategory,
      isSyncingCategory,
      getCategoryError,
      hasPendingOpsForCategory,
      conflictNoticeByCategory,
      dismissConflictNotice,
      pendingLinkFailure,
      retryPendingLink,
      dismissPendingLinkFailure,
      recordPendingLinkFailure,
      loadCategoryRoadmap,
      saveRoadmapSections,
      toggleTopicCompletion,
      linkTopicNote,
      retryCategorySync,
    ]
  );

  return <RoadmapContext.Provider value={value}>{children}</RoadmapContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRoadmap(): RoadmapContextValue {
  const ctx = useContext(RoadmapContext);
  if (!ctx) {
    throw new Error('useRoadmap must be used within a RoadmapProvider');
  }
  return ctx;
}
