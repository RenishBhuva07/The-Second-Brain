import { readStorage, writeStorage } from '@/lib/storage';
import type { Category, Topic } from '@/types/content';

const STORAGE_KEY = 'second-brain.reading-progress';
const LEGACY_STORAGE_KEY = 'notely.reading-progress';

let memoryCache: Record<string, number> | null = null;

export function getReadingProgress(): Record<string, number> {
  if (memoryCache !== null) return memoryCache;
  const current = readStorage<Record<string, number> | null>(STORAGE_KEY, null);
  memoryCache = current !== null ? current : readStorage<Record<string, number>>(LEGACY_STORAGE_KEY, {});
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
  const categoryTopics = topics.filter((t) => t.meta.category === category.slug);
  const totalTopics = categoryTopics.length;
  let completedTopics = 0;
  let inProgressTopics = 0;

  for (const topic of categoryTopics) {
    const progress = progressMap[topic.meta.slug] ?? 0;
    if (progress >= 0.9) {
      completedTopics += 1;
    } else if (progress > 0.05) {
      inProgressTopics += 1;
    }
  }

  const percent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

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
