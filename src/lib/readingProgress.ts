import { readStorage, writeStorage } from './storage.ts';
import type { Category, Topic } from '../types/content.ts';

const STORAGE_KEY = 'second-brain.reading-progress';

let memoryCache: Record<string, number> | null = null;

export function getReadingProgress(): Record<string, number> {
  if (memoryCache !== null) return memoryCache;
  memoryCache = readStorage<Record<string, number>>(STORAGE_KEY, {});
  return memoryCache;
}

export function saveReadingProgress(slug: string, progress: number): void {
  const clamped = Math.min(1, Math.max(0, progress));
  const current = getReadingProgress();
  const next = { ...current, [slug]: clamped };
  memoryCache = next;
  writeStorage(STORAGE_KEY, next);
}

export function resetReadingProgressCache(): void {
  memoryCache = null;
}

export function removeReadingProgress(slug: string): void {
  const current = getReadingProgress();
  if (slug in current) {
    const rest = { ...current };
    delete rest[slug];
    memoryCache = rest;
    writeStorage(STORAGE_KEY, rest);
  }
}

export interface LibraryReadingStats {
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  unstartedTopics: number;
  overallPercent: number;
  totalReadingTimeMinutes: number;
  minutesRead: number;
  estimatedMinutesRemaining: number;
}

export function calculateLibraryReadingStats(
  topics: Topic[],
  progressMap: Record<string, number> = getReadingProgress()
): LibraryReadingStats {
  const totalTopics = topics.length;
  let completedTopics = 0;
  let inProgressTopics = 0;
  let unstartedTopics = 0;
  let totalReadingTimeMinutes = 0;
  let minutesRead = 0;
  let estimatedMinutesRemaining = 0;

  for (const topic of topics) {
    const readingTime = topic.meta.readingTime || 5;
    totalReadingTimeMinutes += readingTime;
    const progress = progressMap[topic.meta.slug] ?? 0;

    if (progress >= 0.9) {
      completedTopics += 1;
      minutesRead += readingTime;
    } else if (progress > 0.05) {
      inProgressTopics += 1;
      minutesRead += Math.round(readingTime * progress);
      estimatedMinutesRemaining += Math.max(1, Math.round(readingTime * (1 - progress)));
    } else {
      unstartedTopics += 1;
      estimatedMinutesRemaining += readingTime;
    }
  }

  const overallPercent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    completedTopics,
    inProgressTopics,
    unstartedTopics,
    overallPercent,
    totalReadingTimeMinutes,
    minutesRead,
    estimatedMinutesRemaining,
  };
}

export interface CategoryReadingProgress {
  categorySlug: string;
  categoryTitle: string;
  accent: string;
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  percent: number;
}

export function getCategoryReadingProgress(
  category: Category,
  topics: Topic[],
  progressMap: Record<string, number> = getReadingProgress()
): CategoryReadingProgress {
  const categoryTopics = topics.filter(
    (t) => !t.meta.isArchived && t.meta.category === category.slug
  );
  const totalTopics = categoryTopics.length;
  let completedTopics = 0;
  let inProgressTopics = 0;

  for (const topic of categoryTopics) {
    const rawProgress = progressMap[topic.meta.slug];
    const progress =
      typeof rawProgress === 'number' && Number.isFinite(rawProgress)
        ? Math.min(1, Math.max(0, rawProgress))
        : 0;
    if (progress >= 0.9) {
      completedTopics += 1;
    } else if (progress > 0.05) {
      inProgressTopics += 1;
    }
  }

  const rawPercent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
  const percent = Math.min(100, Math.max(0, Number.isFinite(rawPercent) ? rawPercent : 0));

  return {
    categorySlug: category.slug,
    categoryTitle: category.title,
    accent: category.accent,
    totalTopics,
    completedTopics,
    inProgressTopics,
    percent,
  };
}
