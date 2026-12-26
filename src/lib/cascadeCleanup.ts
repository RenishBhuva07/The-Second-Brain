import { readStorage, writeStorage } from './storage.ts';
import { loadStoredFavorites, saveStoredFavorites } from './favorites.ts';
import { logDiagnostic } from './diagnosticLogger.ts';

export const USER_DATA_STORAGE_KEY = 'second-brain.user-data';
export const READING_PROGRESS_STORAGE_KEY = 'second-brain.reading-progress';
export const REVISION_STORAGE_KEY = 'second-brain.revisions';

export interface CascadeCleanupResult {
  slug: string;
  removedFromBookmarks: boolean;
  removedFromFavorites: boolean;
  removedFromReadingProgress: boolean;
  removedFromRevisions: boolean;
}

/**
 * Performs cascade cleanup across all persistent storage buckets for a given note slug:
 * 1. Bookmarks (second-brain.user-data)
 * 2. Recent history (second-brain.user-data)
 * 3. Favorites (second-brain.favorites)
 * 4. Reading Progress (second-brain.reading-progress)
 * 5. Revision Tracking History (second-brain.revisions)
 */
export function cascadeCleanupNoteStorage(slug: string): CascadeCleanupResult {
  const result: CascadeCleanupResult = {
    slug,
    removedFromBookmarks: false,
    removedFromFavorites: false,
    removedFromReadingProgress: false,
    removedFromRevisions: false,
  };

  if (!slug) return result;

  // 1. Favorites
  try {
    const favs = loadStoredFavorites();
    if (favs.includes(slug)) {
      saveStoredFavorites(favs.filter((s) => s !== slug));
      result.removedFromFavorites = true;
    }
  } catch (err) {
    logDiagnostic('error', 'CASCADE_CLEANUP_FAVORITES_FAILED', 'Failed to clean up local favorites for deleted note.', {
      err,
      meta: { resourceType: 'favorites', operation: 'cleanup' },
    });
  }

  // 2. Bookmarks & Recent views in User Data
  try {
    const userData = readStorage<{
      bookmarks?: string[];
      recent?: { slug: string; viewedAt: number }[];
    }>(USER_DATA_STORAGE_KEY, {});

    let userDataChanged = false;
    if (Array.isArray(userData.bookmarks) && userData.bookmarks.includes(slug)) {
      userData.bookmarks = userData.bookmarks.filter((b) => b !== slug);
      userDataChanged = true;
      result.removedFromBookmarks = true;
    }
    if (Array.isArray(userData.recent) && userData.recent.some((r) => r.slug === slug)) {
      userData.recent = userData.recent.filter((r) => r.slug !== slug);
      userDataChanged = true;
    }
    if (userDataChanged) {
      writeStorage(USER_DATA_STORAGE_KEY, userData);
    }
  } catch (err) {
    logDiagnostic('error', 'CASCADE_CLEANUP_USER_DATA_FAILED', 'Failed to clean up local bookmarks/recent views for deleted note.', {
      err,
      meta: { resourceType: 'bookmarks', operation: 'cleanup' },
    });
  }

  // 3. Reading Progress
  try {
    const readingProgress = readStorage<Record<string, number>>(
      READING_PROGRESS_STORAGE_KEY,
      {}
    );
    if (slug in readingProgress) {
      const restProgress = { ...readingProgress };
      delete restProgress[slug];
      writeStorage(READING_PROGRESS_STORAGE_KEY, restProgress);
      result.removedFromReadingProgress = true;
    }
  } catch (err) {
    logDiagnostic('error', 'CASCADE_CLEANUP_PROGRESS_FAILED', 'Failed to clean up local reading progress for deleted note.', {
      err,
      meta: { resourceType: 'reading_progress', operation: 'cleanup' },
    });
  }

  // 4. Revisions
  try {
    const revisions = readStorage<Record<string, unknown>>(REVISION_STORAGE_KEY, {});
    if (slug in revisions) {
      const restRevisions = { ...revisions };
      delete restRevisions[slug];
      writeStorage(REVISION_STORAGE_KEY, restRevisions);
      result.removedFromRevisions = true;
    }
  } catch (err) {
    logDiagnostic('error', 'CASCADE_CLEANUP_REVISIONS_FAILED', 'Failed to clean up local study revisions for deleted note.', {
      err,
      meta: { resourceType: 'study_reviews', operation: 'cleanup' },
    });
  }

  return result;
}

/**
 * Performs cascade cleanup across remote Supabase personal data tables for a given note slug.
 * Respects controlled activation and avoids duplicating database-level cascade triggers.
 */
export async function cascadeCleanupRemoteStorage(
  userId: string,
  slug: string,
  options?: { isRemoteDbNote?: boolean }
): Promise<void> {
  if (!userId || !slug) return;
  // If the note was deleted directly from public.user_notes in Supabase,
  // database trigger tr_cascade_user_note_deletion automatically handles cascade cleanup.
  if (options?.isRemoteDbNote) return;

  try {
    const {
      deleteRemoteBookmark,
      deleteRemoteFavorite,
      deleteRemoteReadingProgress,
      deleteRemoteRecentView,
      clearRemoteTopicStudyReviews,
      isPersonalDataSyncEnabled,
    } = await import('./supabase/personalDataService.ts');

    if (!isPersonalDataSyncEnabled()) return;

    await Promise.allSettled([
      deleteRemoteFavorite(userId, slug),
      deleteRemoteBookmark(userId, slug),
      deleteRemoteRecentView(userId, slug),
      deleteRemoteReadingProgress(userId, slug),
      clearRemoteTopicStudyReviews(userId, slug),
    ]);
  } catch (err) {
    logDiagnostic('warn', 'CASCADE_CLEANUP_REMOTE_FAILED', 'Remote cascade cleanup encountered an error.', {
      err,
      meta: { resourceType: 'notes', operation: 'cleanup' },
    });
  }
}

