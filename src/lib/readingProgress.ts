import { readStorage, writeStorage } from '@/lib/storage';

const STORAGE_KEY = 'second-brain.reading-progress';
const LEGACY_STORAGE_KEY = 'notely.reading-progress';

export function getReadingProgress(): Record<string, number> {
  const current = readStorage<Record<string, number> | null>(STORAGE_KEY, null);
  if (current !== null) return current;
  return readStorage<Record<string, number>>(LEGACY_STORAGE_KEY, {});
}

export function saveReadingProgress(slug: string, progress: number): void {
  const next = { ...getReadingProgress(), [slug]: Math.min(1, Math.max(0, progress)) };
  writeStorage(STORAGE_KEY, next);
}
