import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readStorage, writeStorage } from '@/lib/storage';
import { getReadingProgress, saveReadingProgress as persistReadingProgress } from '@/lib/readingProgress';

const STORAGE_KEY = 'second-brain.user-data';
const MAX_RECENT = 20;

export interface RecentView {
  slug: string;
  viewedAt: number;
}

interface UserData {
  bookmarks: string[];
  recent: RecentView[];
}

interface UserDataContextValue extends UserData {
  readingProgress: Record<string, number>;
  isBookmarked: (slug: string) => boolean;
  toggleBookmark: (slug: string) => void;
  recordView: (slug: string) => void;
  saveProgress: (slug: string, progress: number) => void;
  getProgress: (slug: string) => number;
  removeTopicUserData: (slug: string) => void;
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
            typeof entry?.slug === 'string' && typeof entry.viewedAt === 'number',
        )
      : [],
  };
}

export function UserDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<UserData>(loadUserData);
  const [readingProgress, setReadingProgress] = useState<Record<string, number>>(getReadingProgress);

  useEffect(() => {
    writeStorage(STORAGE_KEY, data);
  }, [data]);

  const isBookmarked = useCallback((slug: string) => data.bookmarks.includes(slug), [data.bookmarks]);

  const toggleBookmark = useCallback((slug: string) => {
    setData((previous) => ({
      ...previous,
      bookmarks: previous.bookmarks.includes(slug)
        ? previous.bookmarks.filter((bookmark) => bookmark !== slug)
        : [slug, ...previous.bookmarks],
    }));
  }, []);

  const recordView = useCallback((slug: string) => {
    setData((previous) => ({
      ...previous,
      recent: [{ slug, viewedAt: Date.now() }, ...previous.recent.filter((entry) => entry.slug !== slug)].slice(
        0,
        MAX_RECENT,
      ),
    }));
  }, []);

  const saveProgress = useCallback((slug: string, progress: number) => {
    persistReadingProgress(slug, progress);
    setReadingProgress((prev) => ({
      ...prev,
      [slug]: Math.min(1, Math.max(0, progress)),
    }));
  }, []);

  const getProgress = useCallback(
    (slug: string) => readingProgress[slug] ?? 0,
    [readingProgress]
  );

  const removeTopicUserData = useCallback((slug: string) => {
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
  }, []);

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
    }),
    [data, readingProgress, isBookmarked, toggleBookmark, recordView, saveProgress, getProgress, removeTopicUserData],
  );

  return <UserDataContext.Provider value={value}>{children}</UserDataContext.Provider>;
}

export function useUserData(): UserDataContextValue {
  const context = useContext(UserDataContext);
  if (!context) throw new Error('useUserData must be used inside UserDataProvider');
  return context;
}
