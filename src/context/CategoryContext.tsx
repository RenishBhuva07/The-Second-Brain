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
import type {
  CreateNeuralGoalInput,
  NeuralReference,
  ResolvedCategory,
  UpdateUserCategoryInput,
  UserCategoryRecord,
} from '@/types/category';
import { setDynamicCategories } from '@/data/categories';
import {
  buildBuiltinCategoryRecords,
  createFallbackResolvedCategory,
  setDynamicCategorySnapshot,
  sortCategoryRecords,
  toResolvedCategory,
} from '@/lib/categoryRegistry';
import {
  activateNeuralGoalRecord,
  archiveUserCategoryRecord,
  deactivateNeuralGoalRecord,
  deletePlannedGoalRecord,
  fetchAndSyncUserCategories,
  fetchCachedUserCategories,
  getPendingCategoryOps,
  LOCAL_CATEGORY_USER_ID,
  reorderNeuralGoalsRecords,
  restoreUserCategoryRecord,
  createNeuralGoalRecord,
  updateUserCategoryRecord,
  type DeactivateNeuralGoalOptions,
} from '@/lib/supabase/categoryService';

export interface CategoryContextValue {
  records: UserCategoryRecord[];
  activeCategories: ResolvedCategory[];
  plannedGoals: UserCategoryRecord[];
  activatedGoals: UserCategoryRecord[];
  archivedGoals: UserCategoryRecord[];
  isLoading: boolean;
  isHydrated: boolean;
  syncError: string | null;
  hasPendingOps: boolean;
  getCategoryBySlug: (slug: string) => ResolvedCategory | undefined;
  getCategoryRecordById: (id: string) => UserCategoryRecord | undefined;
  getCategoryRecordBySlug: (slug: string) => UserCategoryRecord | undefined;
  resolveCategoryMeta: (slug: string) => ResolvedCategory;
  createGoal: (input: CreateNeuralGoalInput) => Promise<UserCategoryRecord>;
  updateCategory: (id: string, patch: UpdateUserCategoryInput) => Promise<UserCategoryRecord>;
  updateCategoryReferences: (id: string, references: NeuralReference[]) => Promise<UserCategoryRecord>;
  activateGoal: (id: string) => Promise<UserCategoryRecord>;
  deactivateGoal: (id: string, options?: DeactivateNeuralGoalOptions) => Promise<UserCategoryRecord>;
  archiveCategory: (id: string) => Promise<UserCategoryRecord>;
  restoreCategory: (id: string) => Promise<UserCategoryRecord>;
  deleteGoal: (id: string) => Promise<void>;
  reorderGoals: (orderedIds: string[]) => Promise<void>;
  refreshCategories: () => Promise<void>;
}

export const CategoryContext = createContext<CategoryContextValue | null>(null);

const BROADCAST_CHANNEL_NAME = 'second-brain.categories';

export function CategoryProvider({ children }: { children: ReactNode }) {
  const auth = useContext(AuthContext);
  const isAuthenticated = auth ? auth.isAuthenticated : true;
  const effectiveUserId = auth ? (auth.user?.id ?? null) : LOCAL_CATEGORY_USER_ID;

  const [records, setRecords] = useState<UserCategoryRecord[]>(() =>
    effectiveUserId ? buildBuiltinCategoryRecords(effectiveUserId) : []
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isHydrated, setIsHydrated] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [hasPendingOps, setHasPendingOps] = useState(false);

  const recordsRef = useRef<UserCategoryRecord[]>(records);
  recordsRef.current = records;

  const sessionKeyRef = useRef<string>('');
  const inFlightActivationsRef = useRef<Map<string, Promise<UserCategoryRecord>>>(new Map());
  const inFlightDeactivationsRef = useRef<Map<string, Promise<UserCategoryRecord>>>(new Map());

  const currentSessionKey = isAuthenticated && effectiveUserId ? effectiveUserId : '__locked__';

  const applyRecords = useCallback((next: UserCategoryRecord[], userId: string | null) => {
    const sorted = sortCategoryRecords(next);
    recordsRef.current = sorted;
    setRecords(sorted);
    setDynamicCategorySnapshot(sorted);
    setDynamicCategories(sorted.map(toResolvedCategory));
    if (userId) {
      setHasPendingOps(getPendingCategoryOps(userId).length > 0);
    } else {
      setHasPendingOps(false);
    }
  }, []);

  const broadcastChange = useCallback(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage({ type: 'categories-updated', at: Date.now() });
      ch.close();
    } catch {
      // ignore BroadcastChannel errors
    }
  }, []);

  const refreshCategories = useCallback(async () => {
    if (!isAuthenticated || !effectiveUserId) {
      applyRecords([], null);
      setIsLoading(false);
      setIsHydrated(false);
      return;
    }

    const userIdAtStart = effectiveUserId;
    setIsLoading(true);
    setSyncError(null);

    try {
      const cached = await fetchCachedUserCategories(userIdAtStart);
      if (sessionKeyRef.current !== userIdAtStart) return;
      if (cached.length > 0) {
        applyRecords(cached, userIdAtStart);
      }

      const synced = await fetchAndSyncUserCategories(userIdAtStart);
      if (sessionKeyRef.current !== userIdAtStart) return;
      applyRecords(synced, userIdAtStart);
      setIsHydrated(true);
    } catch (err) {
      if (sessionKeyRef.current !== userIdAtStart) return;
      setSyncError(err instanceof Error ? err.message : 'Failed to sync categories.');
      setIsHydrated(true);
    } finally {
      if (sessionKeyRef.current === userIdAtStart) {
        setIsLoading(false);
      }
    }
  }, [isAuthenticated, effectiveUserId, applyRecords]);

  useEffect(() => {
    if (sessionKeyRef.current !== currentSessionKey) {
      sessionKeyRef.current = currentSessionKey;
      inFlightActivationsRef.current.clear();
      inFlightDeactivationsRef.current.clear();
      if (!isAuthenticated || !effectiveUserId) {
        applyRecords([], null);
        setIsLoading(false);
        setIsHydrated(false);
        setSyncError(null);
      } else {
        applyRecords(buildBuiltinCategoryRecords(effectiveUserId), effectiveUserId);
      }
    }
    if (isAuthenticated && effectiveUserId) {
      void refreshCategories();
    }
  }, [currentSessionKey, isAuthenticated, effectiveUserId, applyRecords, refreshCategories]);

  // Multi-tab & reconnect sync
  useEffect(() => {
    if (!isAuthenticated || !effectiveUserId) return;

    const handleOnline = () => {
      void refreshCategories();
    };
    window.addEventListener('online', handleOnline);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        channel.onmessage = () => {
          void fetchCachedUserCategories(effectiveUserId).then((cached) => {
            if (sessionKeyRef.current === effectiveUserId) {
              applyRecords(cached, effectiveUserId);
            }
          });
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      channel?.close();
    };
  }, [isAuthenticated, effectiveUserId, refreshCategories, applyRecords]);

  const activeCategories = useMemo(
    () => records.filter((r) => r.status === 'active').map(toResolvedCategory),
    [records]
  );

  const plannedGoals = useMemo(
    () => records.filter((r) => r.status === 'planned'),
    [records]
  );

  const activatedGoals = useMemo(
    () => records.filter((r) => r.status === 'active'),
    [records]
  );

  const archivedGoals = useMemo(
    () => records.filter((r) => r.status === 'archived'),
    [records]
  );

  const getCategoryBySlug = useCallback(
    (slug: string): ResolvedCategory | undefined => {
      const normalized = slug.trim().toLowerCase();
      if (!normalized) return undefined;
      const found = records.find(
        (r) => r.slug.toLowerCase() === normalized && r.status === 'active'
      );
      return found ? toResolvedCategory(found) : undefined;
    },
    [records]
  );

  const resolveCategoryMeta = useCallback(
    (slug: string): ResolvedCategory => {
      const normalized = slug.trim().toLowerCase();
      const found = normalized
        ? records.find((r) => r.slug.toLowerCase() === normalized)
        : undefined;
      return found ? toResolvedCategory(found) : createFallbackResolvedCategory(slug);
    },
    [records]
  );

  const createGoal = useCallback(
    async (input: CreateNeuralGoalInput): Promise<UserCategoryRecord> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      const created = await createNeuralGoalRecord(effectiveUserId, input, recordsRef.current);
      applyRecords([...recordsRef.current, created], effectiveUserId);
      broadcastChange();
      return created;
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const updateCategory = useCallback(
    async (id: string, patch: UpdateUserCategoryInput): Promise<UserCategoryRecord> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      const updated = await updateUserCategoryRecord(effectiveUserId, id, patch, recordsRef.current);
      applyRecords(
        recordsRef.current.map((r) => (r.id === id ? updated : r)),
        effectiveUserId
      );
      broadcastChange();
      return updated;
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const activateGoal = useCallback(
    async (id: string): Promise<UserCategoryRecord> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      const existingFlight = inFlightActivationsRef.current.get(id);
      if (existingFlight) return existingFlight;

      const promise = activateNeuralGoalRecord(effectiveUserId, id, recordsRef.current)
        .then((activated) => {
          applyRecords(
            recordsRef.current.map((r) => (r.id === id ? activated : r)),
            effectiveUserId
          );
          broadcastChange();
          return activated;
        })
        .finally(() => {
          inFlightActivationsRef.current.delete(id);
        });

      inFlightActivationsRef.current.set(id, promise);
      return promise;
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const deactivateGoal = useCallback(
    async (id: string, options?: DeactivateNeuralGoalOptions): Promise<UserCategoryRecord> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      const existingFlight = inFlightDeactivationsRef.current.get(id);
      if (existingFlight) return existingFlight;

      const promise = deactivateNeuralGoalRecord(
        effectiveUserId,
        id,
        recordsRef.current,
        options
      )
        .then((deactivated) => {
          applyRecords(
            recordsRef.current.map((r) => (r.id === id ? deactivated : r)),
            effectiveUserId
          );
          broadcastChange();
          return deactivated;
        })
        .finally(() => {
          inFlightDeactivationsRef.current.delete(id);
        });

      inFlightDeactivationsRef.current.set(id, promise);
      return promise;
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const archiveCategory = useCallback(
    async (id: string): Promise<UserCategoryRecord> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      const archived = await archiveUserCategoryRecord(effectiveUserId, id, recordsRef.current);
      applyRecords(
        recordsRef.current.map((r) => (r.id === id ? archived : r)),
        effectiveUserId
      );
      broadcastChange();
      return archived;
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const restoreCategory = useCallback(
    async (id: string): Promise<UserCategoryRecord> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      const restored = await restoreUserCategoryRecord(effectiveUserId, id, recordsRef.current);
      applyRecords(
        recordsRef.current.map((r) => (r.id === id ? restored : r)),
        effectiveUserId
      );
      broadcastChange();
      return restored;
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const deleteGoal = useCallback(
    async (id: string): Promise<void> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      await deletePlannedGoalRecord(effectiveUserId, id, recordsRef.current);
      applyRecords(
        recordsRef.current.filter((r) => r.id !== id),
        effectiveUserId
      );
      broadcastChange();
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const reorderGoals = useCallback(
    async (orderedIds: string[]): Promise<void> => {
      if (!effectiveUserId) throw new Error('Authentication required.');
      const reordered = await reorderNeuralGoalsRecords(
        effectiveUserId,
        orderedIds,
        recordsRef.current
      );
      applyRecords(reordered, effectiveUserId);
      broadcastChange();
    },
    [effectiveUserId, applyRecords, broadcastChange]
  );

  const getCategoryRecordById = useCallback(
    (id: string): UserCategoryRecord | undefined => records.find((r) => r.id === id),
    [records]
  );

  const getCategoryRecordBySlug = useCallback(
    (slug: string): UserCategoryRecord | undefined => {
      const normalized = slug.trim().toLowerCase();
      if (!normalized) return undefined;
      return records.find((r) => r.slug.toLowerCase() === normalized);
    },
    [records]
  );

  const updateCategoryReferences = useCallback(
    async (id: string, references: NeuralReference[]): Promise<UserCategoryRecord> => {
      return updateCategory(id, { references });
    },
    [updateCategory]
  );

  const value = useMemo<CategoryContextValue>(
    () => ({
      records,
      activeCategories,
      plannedGoals,
      activatedGoals,
      archivedGoals,
      isLoading,
      isHydrated,
      syncError,
      hasPendingOps,
      getCategoryBySlug,
      getCategoryRecordById,
      getCategoryRecordBySlug,
      resolveCategoryMeta,
      createGoal,
      updateCategory,
      updateCategoryReferences,
      activateGoal,
      deactivateGoal,
      archiveCategory,
      restoreCategory,
      deleteGoal,
      reorderGoals,
      refreshCategories,
    }),
    [
      records,
      activeCategories,
      plannedGoals,
      activatedGoals,
      archivedGoals,
      isLoading,
      isHydrated,
      syncError,
      hasPendingOps,
      getCategoryBySlug,
      getCategoryRecordById,
      getCategoryRecordBySlug,
      resolveCategoryMeta,
      createGoal,
      updateCategory,
      updateCategoryReferences,
      activateGoal,
      deactivateGoal,
      archiveCategory,
      restoreCategory,
      deleteGoal,
      reorderGoals,
      refreshCategories,
    ]
  );

  return <CategoryContext.Provider value={value}>{children}</CategoryContext.Provider>;
}

const FALLBACK_BUILTIN_RECORDS = buildBuiltinCategoryRecords(LOCAL_CATEGORY_USER_ID);
const FALLBACK_ACTIVE_CATEGORIES = FALLBACK_BUILTIN_RECORDS.map(toResolvedCategory);

export function useCategories(): CategoryContextValue {
  const ctx = useContext(CategoryContext);
  if (ctx) return ctx;

  // Safe fallback for isolated tests or components rendered outside CategoryProvider
  return {
    records: FALLBACK_BUILTIN_RECORDS,
    activeCategories: FALLBACK_ACTIVE_CATEGORIES,
    plannedGoals: [],
    activatedGoals: FALLBACK_BUILTIN_RECORDS,
    archivedGoals: [],
    isLoading: false,
    isHydrated: true,
    syncError: null,
    hasPendingOps: false,
    getCategoryBySlug: (slug: string) =>
      FALLBACK_ACTIVE_CATEGORIES.find((c) => c.slug.toLowerCase() === slug.trim().toLowerCase()),
    getCategoryRecordById: (id: string) => FALLBACK_BUILTIN_RECORDS.find((r) => r.id === id),
    getCategoryRecordBySlug: (slug: string) =>
      FALLBACK_BUILTIN_RECORDS.find((r) => r.slug.toLowerCase() === slug.trim().toLowerCase()),
    resolveCategoryMeta: (slug: string) =>
      FALLBACK_ACTIVE_CATEGORIES.find((c) => c.slug.toLowerCase() === slug.trim().toLowerCase()) ??
      createFallbackResolvedCategory(slug),
    createGoal: async () => {
      throw new Error('CategoryProvider is required.');
    },
    updateCategory: async () => {
      throw new Error('CategoryProvider is required.');
    },
    updateCategoryReferences: async () => {
      throw new Error('CategoryProvider is required.');
    },
    activateGoal: async () => {
      throw new Error('CategoryProvider is required.');
    },
    deactivateGoal: async () => {
      throw new Error('CategoryProvider is required.');
    },
    archiveCategory: async () => {
      throw new Error('CategoryProvider is required.');
    },
    restoreCategory: async () => {
      throw new Error('CategoryProvider is required.');
    },
    deleteGoal: async () => {
      throw new Error('CategoryProvider is required.');
    },
    reorderGoals: async () => {
      throw new Error('CategoryProvider is required.');
    },
    refreshCategories: async () => {},
  };
}
