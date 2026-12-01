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
import { getReadingProgress, saveReadingProgress as persistReadingProgress } from '@/lib/readingProgress';
import { AuthContext } from './AuthContext';
import {
  cancelPendingSyncOperations,
  deleteRemoteBookmark,
  deleteRemoteReadingProgress,
  deleteRemoteRecentView,
  fetchRemoteBookmarks,
  fetchRemoteReadingProgress,
  fetchRemoteRecentViews,
  isPersonalDataSyncEnabled,
  isPhase5MigrationCompleted,
  MAX_RECENT_VIEWS_LIMIT,
  queueDebouncedReadingProgress,
  upsertRemoteBookmark,
  upsertRemoteRecentView,
} from '@/lib/supabase/personalDataService';

const STORAGE_KEY = 'second-brain.user-data';
const MAX_RECENT = MAX_RECENT_VIEWS_LIMIT;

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
  removeTopicUserData: (slug: string) => void;
  isSyncing?: boolean;
}

const UserDataContext = createContext<UserDataContextValue | null>(null);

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
  const [data, setData] = useState<UserData>(loadUserData);
  const [readingProgress, setReadingProgress] = useState<Record<string, number>>(getReadingProgress);
  const [isSyncing, setIsSyncing] = useState(false);
  const hasHydratedRef = useRef(false);
  const deletedBookmarksRef = useRef<Set<string>>(new Set());
  const deletedRecentRef = useRef<Set<string>>(new Set());

  const auth = useContext(AuthContext);
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userId = auth?.user?.id;

  // Synchronize across browser tabs
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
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
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Handle remote hydration when authenticated
  useEffect(() => {
    if (!isAuthenticated || !userId) {
      if (!isAuthenticated) {
        hasHydratedRef.current = false;
        cancelPendingSyncOperations();
      }
      return;
    }

    if (hasHydratedRef.current) return;
    hasHydratedRef.current = true;

    let isMounted = true;
    setIsSyncing(true);

    Promise.all([
      fetchRemoteBookmarks(userId),
      fetchRemoteRecentViews(userId, MAX_RECENT),
      fetchRemoteReadingProgress(userId),
    ])
      .then(([remoteBookmarks, remoteRecent, remoteProgress]) => {
        if (!isMounted) return;

        // Authoritative source: remote data is the authoritative truth
        setData({
          bookmarks: remoteBookmarks,
          recent: remoteRecent,
        });
        setReadingProgress(remoteProgress);
      })
      .catch((err) => {
        console.warn('[UserDataContext] Notice: Remote user data hydration skipped:', err);
      })
      .finally(() => {
        if (isMounted) setIsSyncing(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, userId]);

  const isBookmarked = useCallback(
    (slug: string) => data.bookmarks.includes(slug),
    [data.bookmarks]
  );

  const toggleBookmark = useCallback(
    (slug: string, noteId?: string | null) => {
      const willBeBookmarked = !data.bookmarks.includes(slug);
      const previousData = { ...data };

      if (willBeBookmarked) {
        deletedBookmarksRef.current.delete(slug);
      } else {
        deletedBookmarksRef.current.add(slug);
      }

      setData((previous) => ({
        ...previous,
        bookmarks: willBeBookmarked
          ? [slug, ...previous.bookmarks.filter((b) => b !== slug)]
          : previous.bookmarks.filter((bookmark) => bookmark !== slug),
      }));

      // Optimistic remote write with rollback tracking
      if (isAuthenticated && userId) {
        const action = willBeBookmarked
          ? upsertRemoteBookmark(userId, slug, noteId)
          : deleteRemoteBookmark(userId, slug);

        action.catch((err) => {
          console.error('[UserDataContext] Remote bookmark error:', err);
          setData(previousData);
        });
      }
    },
    [data, isAuthenticated, userId]
  );

  const recordView = useCallback(
    (slug: string, noteId?: string | null) => {
      const now = Date.now();
      deletedRecentRef.current.delete(slug);

      setData((previous) => ({
        ...previous,
        recent: [
          { slug, viewedAt: now, ...(noteId ? { noteId } : {}) },
          ...previous.recent.filter((entry) => entry.slug !== slug),
        ].slice(0, MAX_RECENT),
      }));

      // Optimistic remote write
      if (isAuthenticated && userId) {
        upsertRemoteRecentView(userId, slug, now, noteId);
      }
    },
    [isAuthenticated, userId]
  );

  const saveProgress = useCallback(
    (slug: string, progress: number, noteId?: string | null) => {
      const clamped = Math.min(1, Math.max(0, progress));
      setReadingProgress((prev) => ({
        ...prev,
        [slug]: clamped,
      }));

      // Debounced remote write (600ms per slug)
      if (isAuthenticated && userId) {
        queueDebouncedReadingProgress(userId, slug, clamped, noteId);
      }
    },
    [isAuthenticated, userId]
  );

  const getProgress = useCallback(
    (slug: string) => readingProgress[slug] ?? 0,
    [readingProgress]
  );

  const removeTopicUserData = useCallback(
    (slug: string) => {
      deletedBookmarksRef.current.add(slug);
      deletedRecentRef.current.add(slug);

      setData((previous) => ({
        bookmarks: previous.bookmarks.filter((bookmark) => bookmark !== slug),
        recent: previous.recent.filter((entry) => entry.slug !== slug),
      }));

      setReadingProgress((prev) => {
        if (!(slug in prev)) return prev;
        const rest = { ...prev };
        delete rest[slug];
        return rest;
      });

      // Optimistic remote deletes
      if (isAuthenticated && userId) {
        deleteRemoteBookmark(userId, slug);
        deleteRemoteRecentView(userId, slug);
        deleteRemoteReadingProgress(userId, slug);
      }
    },
    [isAuthenticated, userId]
  );

  const value = useMemo<UserDataContextValue>(
    () => ({
      ...data,
      readingProgress,
      isBookmarked,
      toggleBookmark,
      recordView,
      saveProgress,
      getProgress,
      removeTopicUserData,
      isSyncing,
    }),
    [
      data,
      readingProgress,
      isBookmarked,
      toggleBookmark,
      recordView,
      saveProgress,
      getProgress,
      removeTopicUserData,
      isSyncing,
    ]
  );

  return <UserDataContext.Provider value={value}>{children}</UserDataContext.Provider>;
}

export function useUserData(): UserDataContextValue {
  const context = useContext(UserDataContext);
  if (!context) throw new Error('useUserData must be used inside UserDataProvider');
  return context;
}
