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
import { readStorage, writeStorage } from '@/lib/storage';
import {
  clampReadingProgress,
  getReadingProgress,
  getReadingProgressStorageKey,
  hasReadingProgressCache,
  mergeMonotonicProgress,
  mergeProgressMaps,
  removeReadingProgress,
  saveReadingProgress as persistReadingProgress,
  syncReadingProgressCache,
} from '@/lib/readingProgress';
import { AuthContext } from './AuthContext';
import { NotesContext } from './NotesContext';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import {
  cancelPendingSyncOperations,
  deleteRemoteBookmark,
  deleteRemoteReadingProgress,
  deleteRemoteRecentView,
  fetchRemoteBookmarks,
  fetchRemoteReadingProgressRecords,
  fetchRemoteRecentViews,
  flushPendingReadingProgress,
  getPendingReadingProgressMap,
  MAX_RECENT_VIEWS_LIMIT,
  queueDebouncedReadingProgress,
  upsertRemoteBookmark,
  upsertRemoteRecentView,
  type RemoteReadingProgressRecord,
} from '@/lib/supabase/personalDataService';

const STORAGE_KEY = 'second-brain.user-data';
const MAX_RECENT = MAX_RECENT_VIEWS_LIMIT;
const FOCUS_REFRESH_THROTTLE_MS = 30_000;

export interface RecentView {
  slug: string;
  viewedAt: number;
  noteId?: string;
}

interface UserData {
  bookmarks: string[];
  recent: RecentView[];
}

export interface UserDataContextValue extends UserData {
  readingProgress: Record<string, number>;
  isBookmarked: (slug: string) => boolean;
  toggleBookmark: (slug: string, noteId?: string | null) => void;
  recordView: (slug: string, noteId?: string | null) => void;
  saveProgress: (slug: string, progress: number, noteId?: string | null) => void;
  getProgress: (slug: string) => number;
  flushPendingProgress: (slug?: string) => Promise<void>;
  retryProgressSync: () => Promise<void>;
  removeTopicUserData: (slug: string) => void;
  isSyncing?: boolean;
  isProgressLoading: boolean;
  isHydrated: boolean;
  progressSyncError: string | null;
  hasProgressFallback: boolean;
}

export const UserDataContext = createContext<UserDataContextValue | null>(null);

function loadUserData(): UserData {
  const stored = readStorage<Partial<UserData>>(STORAGE_KEY, {});
  return {
    bookmarks: Array.isArray(stored.bookmarks)
      ? stored.bookmarks.filter((slug): slug is string => typeof slug === 'string')
      : [],
    recent: Array.isArray(stored.recent)
      ? stored.recent.filter(
          (entry): entry is RecentView =>
            typeof entry?.slug === 'string' && typeof entry.viewedAt === 'number'
        )
      : [],
  };
}

export function UserDataProvider({ children }: { children: ReactNode }) {
  const auth = useContext(AuthContext);
  const notesCtx = useContext(NotesContext);
  const hasAuthProvider = auth !== null;
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userId = auth?.user?.id ?? null;

  const [data, setData] = useState<UserData>(() =>
    isAuthenticated ? { bookmarks: [], recent: [] } : loadUserData()
  );
  const [readingProgress, setReadingProgress] = useState<Record<string, number>>(() =>
    isAuthenticated && userId ? {} : getReadingProgress(userId)
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [isHydrated, setIsHydrated] = useState<boolean>(() => !hasAuthProvider);
  const [hasCompletedInitialLoad, setHasCompletedInitialLoad] = useState<boolean>(
    () => !hasAuthProvider
  );
  const [progressSyncError, setProgressSyncError] = useState<string | null>(null);
  const [hasProgressFallback, setHasProgressFallback] = useState<boolean>(
    () => !hasAuthProvider || hasReadingProgressCache(userId)
  );

  const hasHydratedRef = useRef(false);
  const notesCtxRef = useRef(notesCtx);
  notesCtxRef.current = notesCtx;
  const readingProgressRef = useRef<Record<string, number>>(readingProgress);
  const remoteRecordsRef = useRef<RemoteReadingProgressRecord[] | null>(null);
  const sessionPendingProgressRef = useRef<Map<string, number>>(new Map());
  const noteIdToSlugRef = useRef<Map<string, string>>(new Map());
  const deletedBookmarksRef = useRef<Set<string>>(new Set());
  const deletedRecentRef = useRef<Set<string>>(new Set());
  const lastFocusRefreshAtRef = useRef<number>(0);

  const applyReadingProgress = useCallback((nextMap: Record<string, number>) => {
    readingProgressRef.current = nextMap;
    setReadingProgress(nextMap);
  }, []);

  const resolveRecordsToSlugMap = useCallback(
    (records: RemoteReadingProgressRecord[]): Record<string, number> => {
      const mapped: Record<string, number> = {};
      const currentNotesCtx = notesCtxRef.current;
      for (const row of records) {
        const resolvedNote = row.noteId ? currentNotesCtx?.getNoteById(row.noteId) : undefined;
        const targetSlug = resolvedNote?.meta.slug ?? row.slug;
        if (!targetSlug) continue;
        mapped[targetSlug] = mergeMonotonicProgress(mapped[targetSlug], row.progress);
      }
      return mapped;
    },
    []
  );

  // Keep user-scoped storage synchronized across browser tabs when unauthenticated or same-user cached
  useEffect(() => {
    const expectedProgressKey = getReadingProgressStorageKey(userId);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && !isAuthenticated) {
        if (!event.newValue) {
          setData({ bookmarks: [], recent: [] });
        } else {
          try {
            const parsed = JSON.parse(event.newValue);
            if (parsed && typeof parsed === 'object') {
              setData({
                bookmarks: Array.isArray(parsed.bookmarks)
                  ? parsed.bookmarks.filter((s: unknown): s is string => typeof s === 'string')
                  : [],
                recent: Array.isArray(parsed.recent)
                  ? parsed.recent.filter(
                      (r: unknown): r is RecentView =>
                        typeof (r as RecentView)?.slug === 'string' &&
                        typeof (r as RecentView)?.viewedAt === 'number'
                    )
                  : [],
              });
            }
          } catch {
            // Ignore malformed JSON from other sources
          }
        }
      } else if (event.key === expectedProgressKey) {
        if (!event.newValue) {
          if (!isAuthenticated) {
            applyReadingProgress({});
          }
        } else {
          try {
            const parsed = JSON.parse(event.newValue) as Record<string, number>;
            if (parsed && typeof parsed === 'object') {
              applyReadingProgress(
                mergeProgressMaps(readingProgressRef.current, parsed)
              );
            }
          } catch {
            // Ignore malformed JSON
          }
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isAuthenticated, userId, applyReadingProgress]);

  // Handle remote hydration when authenticated or reset when locked/signed out.
  // IMPORTANT: Depends only on authentication identity primitives (`isAuthenticated`, `userId`, `hasAuthProvider`)
  // so NotesContext/AuthContext reference updates never cancel an in-flight hydration!
  useEffect(() => {
    if (!isAuthenticated || !userId) {
      hasHydratedRef.current = false;
      remoteRecordsRef.current = null;
      sessionPendingProgressRef.current.clear();
      cancelPendingSyncOperations();

      if (!hasAuthProvider) {
        // Standalone/test local mode without AuthProvider
        setData(loadUserData());
        applyReadingProgress(getReadingProgress(null));
        setIsHydrated(true);
        setHasCompletedInitialLoad(true);
        setProgressSyncError(null);
        setHasProgressFallback(true);
      } else {
        // Locked or signed-out state
        setData({ bookmarks: [], recent: [] });
        applyReadingProgress({});
        setIsHydrated(false);
        setHasCompletedInitialLoad(false);
        setProgressSyncError(null);
        setHasProgressFallback(false);
      }
      setIsSyncing(false);
      return;
    }

    if (hasHydratedRef.current) return;
    hasHydratedRef.current = true;

    let isCancelled = false;
    const cachedExists = hasReadingProgressCache(userId);
    const cachedMap = cachedExists ? getReadingProgress(userId) : {};

    // Preserve last synchronized user-scoped cache during initial load if available
    if (cachedExists && Object.keys(readingProgressRef.current).length === 0) {
      applyReadingProgress(cachedMap);
    }
    setHasProgressFallback(cachedExists);
    setHasCompletedInitialLoad(false);
    setIsHydrated(false);
    setProgressSyncError(null);
    setIsSyncing(true);

    Promise.all([
      fetchRemoteBookmarks(userId),
      fetchRemoteRecentViews(userId, MAX_RECENT),
      fetchRemoteReadingProgressRecords(userId),
    ])
      .then(([remoteBookmarks, remoteRecent, remoteProgressResult]) => {
        if (isCancelled) return;

        setData({
          bookmarks: remoteBookmarks,
          recent: remoteRecent,
        });

        const sessionPendingObj: Record<string, number> = {};
        for (const [slug, val] of sessionPendingProgressRef.current.entries()) {
          sessionPendingObj[slug] = Math.max(sessionPendingObj[slug] ?? 0, val);
        }
        const queuedPending = getPendingReadingProgressMap();

        if (!remoteProgressResult.failed) {
          // Authoritative source: Supabase wins (including empty `[]`); preserve only in-session pending writes
          remoteRecordsRef.current = remoteProgressResult.records;
          const remoteMap = resolveRecordsToSlugMap(remoteProgressResult.records);
          const mergedWithInSession = mergeProgressMaps(
            mergeProgressMaps(remoteMap, sessionPendingObj),
            queuedPending
          );
          syncReadingProgressCache(mergedWithInSession, userId);
          applyReadingProgress(mergedWithInSession);
          sessionPendingProgressRef.current.clear();
          lastFocusRefreshAtRef.current = Date.now();
          setHasProgressFallback(true);
          setProgressSyncError(null);
          setIsHydrated(true);
          setHasCompletedInitialLoad(true);
        } else if (!remoteProgressResult.stale) {
          // Network/Supabase failure: preserve user-scoped cache if available, expose retryable error
          const fallbackCached = hasReadingProgressCache(userId) ? getReadingProgress(userId) : {};
          const mergedFallback = mergeProgressMaps(
            mergeProgressMaps(fallbackCached, sessionPendingObj),
            queuedPending
          );
          if (Object.keys(mergedFallback).length > 0 || hasReadingProgressCache(userId)) {
            applyReadingProgress(mergedFallback);
            setHasProgressFallback(true);
          } else {
            setHasProgressFallback(false);
          }
          setProgressSyncError(
            remoteProgressResult.errorMessage || 'Unable to synchronize reading progress.'
          );
          setIsHydrated(false);
          setHasCompletedInitialLoad(true);
        }
      })
      .catch((err) => {
        logDiagnostic('warn', 'USER_DATA_HYDRATION_FAILED', 'Remote user data hydration failed; checking local fallback.', {
          err,
          meta: { resourceType: 'reading_progress', operation: 'hydrate', fallbackUsed: true },
        });
        if (isCancelled) return;
        const fallbackExists = hasReadingProgressCache(userId);
        if (fallbackExists) {
          applyReadingProgress(getReadingProgress(userId));
        }
        setHasProgressFallback(fallbackExists);
        setProgressSyncError(
          err instanceof Error ? err.message : 'Unable to synchronize reading progress.'
        );
        setIsHydrated(false);
        setHasCompletedInitialLoad(true);
      })
      .finally(() => {
        if (!isCancelled) {
          setIsSyncing(false);
        } else {
          // If unmounted or user switched mid-flight, allow next mount/run to hydrate cleanly
          hasHydratedRef.current = false;
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [isAuthenticated, userId, hasAuthProvider, applyReadingProgress, resolveRecordsToSlugMap]);

  // Background refresh / explicit retry without wiping valid progress or showing loading skeletons
  const refreshRemoteReadingProgress = useCallback(async () => {
    if (!isAuthenticated || !userId) return;

    try {
      const res = await fetchRemoteReadingProgressRecords(userId);
      if (res.failed) {
        if (!res.stale) {
          setProgressSyncError(res.errorMessage || 'Unable to synchronize reading progress.');
        }
        return;
      }

      remoteRecordsRef.current = res.records;
      const remoteMap = resolveRecordsToSlugMap(res.records);
      const queued = getPendingReadingProgressMap();
      const merged = mergeProgressMaps(remoteMap, queued);
      syncReadingProgressCache(merged, userId);
      applyReadingProgress(merged);
      lastFocusRefreshAtRef.current = Date.now();
      setHasProgressFallback(true);
      setProgressSyncError(null);
      setIsHydrated(true);
      setHasCompletedInitialLoad(true);
    } catch (err) {
      setProgressSyncError(
        err instanceof Error ? err.message : 'Unable to synchronize reading progress.'
      );
    }
  }, [isAuthenticated, userId, resolveRecordsToSlugMap, applyReadingProgress]);

  const retryProgressSync = useCallback(async () => {
    if (!isAuthenticated || !userId) return;
    setIsSyncing(true);
    setProgressSyncError(null);
    try {
      await refreshRemoteReadingProgress();
    } finally {
      setIsSyncing(false);
    }
  }, [isAuthenticated, userId, refreshRemoteReadingProgress]);

  // Reconcile note slug renames AND late-loaded NotesContext UUID mappings without extra fetches
  useEffect(() => {
    const activeNotes = notesCtx?.notes;
    if (!activeNotes || activeNotes.length === 0) return;

    const currentById = new Map<string, string>();
    const renamedEntries: Array<{ noteId: string; oldSlug: string; newSlug: string }> = [];

    for (const note of activeNotes) {
      currentById.set(note.id, note.meta.slug);
      const previousSlug = noteIdToSlugRef.current.get(note.id);
      if (previousSlug && previousSlug !== note.meta.slug) {
        renamedEntries.push({
          noteId: note.id,
          oldSlug: previousSlug,
          newSlug: note.meta.slug,
        });
      }
    }

    noteIdToSlugRef.current = currentById;

    const nextProgress = { ...readingProgressRef.current };
    let progressChanged = false;

    // Reconcile any remote records whose note_id maps to a renamed slug in newly loaded notes
    if (remoteRecordsRef.current && remoteRecordsRef.current.length > 0) {
      for (const row of remoteRecordsRef.current) {
        if (!row.noteId) continue;
        const currentSlug = currentById.get(row.noteId);
        if (currentSlug && currentSlug !== row.slug) {
          const val = mergeMonotonicProgress(nextProgress[currentSlug], row.progress);
          if (nextProgress[currentSlug] !== val) {
            nextProgress[currentSlug] = val;
            progressChanged = true;
          }
        }
      }
    }

    for (const { noteId, oldSlug, newSlug } of renamedEntries) {
      if (oldSlug in nextProgress) {
        const val = mergeMonotonicProgress(nextProgress[newSlug], nextProgress[oldSlug]);
        delete nextProgress[oldSlug];
        nextProgress[newSlug] = val;
        progressChanged = true;

        removeReadingProgress(oldSlug, userId);
        persistReadingProgress(newSlug, val, userId);

        if (isAuthenticated && userId) {
          queueDebouncedReadingProgress(userId, newSlug, val, noteId, 100);
        }
      }
    }

    if (progressChanged) {
      if (isAuthenticated && userId) {
        syncReadingProgressCache(nextProgress, userId);
      }
      applyReadingProgress(nextProgress);
    }
  }, [notesCtx?.notes, isAuthenticated, userId, applyReadingProgress]);

  // Flush pending progress on tab hide / page unload, and refresh cross-device progress on focus
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingReadingProgress();
      } else if (
        document.visibilityState === 'visible' &&
        isAuthenticated &&
        userId &&
        hasHydratedRef.current
      ) {
        const now = Date.now();
        if (now - lastFocusRefreshAtRef.current >= FOCUS_REFRESH_THROTTLE_MS) {
          lastFocusRefreshAtRef.current = now;
          void refreshRemoteReadingProgress();
        }
      }
    };

    const handlePageHide = () => {
      void flushPendingReadingProgress();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isAuthenticated, userId, refreshRemoteReadingProgress]);

  const isBookmarked = useCallback(
    (slug: string) => data.bookmarks.includes(slug),
    [data.bookmarks]
  );

  const toggleBookmark = useCallback(
    (slug: string, noteId?: string | null) => {
      const willBeBookmarked = !data.bookmarks.includes(slug);
      const previousData = { ...data };
      const resolvedNoteId = noteId ?? notesCtxRef.current?.getNoteBySlug(slug)?.id ?? null;

      if (willBeBookmarked) {
        deletedBookmarksRef.current.delete(slug);
      } else {
        deletedBookmarksRef.current.add(slug);
      }

      const nextData: UserData = {
        ...data,
        bookmarks: willBeBookmarked
          ? [slug, ...data.bookmarks.filter((b) => b !== slug)]
          : data.bookmarks.filter((bookmark) => bookmark !== slug),
      };
      setData(nextData);
      if (!isAuthenticated) {
        writeStorage(STORAGE_KEY, nextData);
      }

      // Optimistic remote write with rollback tracking
      if (isAuthenticated && userId) {
        const action = willBeBookmarked
          ? upsertRemoteBookmark(userId, slug, resolvedNoteId)
          : deleteRemoteBookmark(userId, slug);

        action.catch((err) => {
          logDiagnostic('error', 'USER_DATA_BOOKMARK_FAILED', 'Failed to persist remote bookmark.', {
            err,
            meta: { resourceType: 'bookmarks', operation: 'upsert' },
          });
          setData(previousData);
        });
      }
    },
    [data, isAuthenticated, userId]
  );

  const recordView = useCallback(
    (slug: string, noteId?: string | null) => {
      const now = Date.now();
      const resolvedNoteId = noteId ?? notesCtxRef.current?.getNoteBySlug(slug)?.id ?? null;
      deletedRecentRef.current.delete(slug);

      setData((previous) => {
        const next: UserData = {
          ...previous,
          recent: [
            { slug, viewedAt: now, ...(resolvedNoteId ? { noteId: resolvedNoteId } : {}) },
            ...previous.recent.filter((entry) => entry.slug !== slug),
          ].slice(0, MAX_RECENT),
        };
        if (!isAuthenticated) {
          writeStorage(STORAGE_KEY, next);
        }
        return next;
      });

      // Optimistic remote write
      if (isAuthenticated && userId) {
        void upsertRemoteRecentView(userId, slug, now, resolvedNoteId);
      }
    },
    [isAuthenticated, userId]
  );

  const saveProgress = useCallback(
    (slug: string, progress: number, noteId?: string | null) => {
      if (!slug) return;
      const incoming = clampReadingProgress(progress);
      const existing = readingProgressRef.current[slug] ?? 0;

      // Monotonic high-water mark: never reduce previously achieved reading progress
      // and skip unnecessary writes when progress has not increased.
      if (incoming <= existing) {
        return;
      }

      const nextValue = mergeMonotonicProgress(existing, incoming);
      const resolvedNoteId = noteId ?? notesCtxRef.current?.getNoteBySlug(slug)?.id ?? null;

      if (isAuthenticated && !isHydrated) {
        const prevPending = sessionPendingProgressRef.current.get(slug) ?? 0;
        sessionPendingProgressRef.current.set(slug, Math.max(prevPending, nextValue));
      }

      const nextMap = {
        ...readingProgressRef.current,
        [slug]: nextValue,
      };
      applyReadingProgress(nextMap);
      persistReadingProgress(slug, nextValue, userId);
      setHasProgressFallback(true);

      // Debounced remote write (600ms per slug, flushed on route/note switch or visibility hide)
      if (isAuthenticated && userId) {
        queueDebouncedReadingProgress(userId, slug, nextValue, resolvedNoteId);
      }
    },
    [isAuthenticated, isHydrated, userId, applyReadingProgress]
  );

  const getProgress = useCallback(
    (slug: string) => readingProgress[slug] ?? 0,
    [readingProgress]
  );

  const flushPendingProgress = useCallback(async (slug?: string) => {
    await flushPendingReadingProgress(slug);
  }, []);

  const removeTopicUserData = useCallback(
    (slug: string) => {
      deletedBookmarksRef.current.add(slug);
      deletedRecentRef.current.add(slug);
      sessionPendingProgressRef.current.delete(slug);

      setData((previous) => {
        const next: UserData = {
          bookmarks: previous.bookmarks.filter((bookmark) => bookmark !== slug),
          recent: previous.recent.filter((entry) => entry.slug !== slug),
        };
        if (!isAuthenticated) {
          writeStorage(STORAGE_KEY, next);
        }
        return next;
      });

      if (slug in readingProgressRef.current) {
        const rest = { ...readingProgressRef.current };
        delete rest[slug];
        applyReadingProgress(rest);
      }
      removeReadingProgress(slug, userId);

      // Optimistic remote deletes
      if (isAuthenticated && userId) {
        void deleteRemoteBookmark(userId, slug);
        void deleteRemoteRecentView(userId, slug);
        void deleteRemoteReadingProgress(userId, slug);
      }
    },
    [isAuthenticated, userId, applyReadingProgress]
  );

  const isProgressLoading = Boolean(isAuthenticated && userId && !hasCompletedInitialLoad);

  const value = useMemo<UserDataContextValue>(
    () => ({
      ...data,
      readingProgress,
      isBookmarked,
      toggleBookmark,
      recordView,
      saveProgress,
      getProgress,
      flushPendingProgress,
      retryProgressSync,
      removeTopicUserData,
      isSyncing,
      isProgressLoading,
      isHydrated,
      progressSyncError,
      hasProgressFallback,
    }),
    [
      data,
      readingProgress,
      isBookmarked,
      toggleBookmark,
      recordView,
      saveProgress,
      getProgress,
      flushPendingProgress,
      retryProgressSync,
      removeTopicUserData,
      isSyncing,
      isProgressLoading,
      isHydrated,
      progressSyncError,
      hasProgressFallback,
    ]
  );

  return <UserDataContext.Provider value={value}>{children}</UserDataContext.Provider>;
}

export function useUserData(): UserDataContextValue {
  const context = useContext(UserDataContext);
  if (!context) throw new Error('useUserData must be used inside UserDataProvider');
  return context;
}
