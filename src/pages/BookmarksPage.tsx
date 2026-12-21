import { Bookmark, Library } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, PageHeader } from '@/components/ui/PageHeader';
import { TopicCard } from '@/components/notes/TopicCard';
import { NoteCardSkeleton } from '@/components/skeletons/NoteCardSkeleton';
import { LearningStatusFilter } from '@/components/notes/LearningStatusFilter';
import { useLearningStatusFilter } from '@/hooks/useLearningStatusFilter';
import { getLearningStatusEmptyState } from '@/lib/learningStatus';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useNotes } from '@/context/NotesContext';
import { useEffect, useMemo } from 'react';
import { PageWatermarkBackground } from '@/components/layout/PageWatermarkBackground';

export function BookmarksPage() {
  const { getNoteBySlug, loading: notesLoading, hasAuthoritativeLoad } = useNotes();
  const { bookmarks, isBookmarked, toggleBookmark, isHydrated: isUserDataHydrated } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();

  useEffect(() => {
    document.title = 'Bookmarks · The Second Brain';
  }, []);

  const saved = useMemo(
    () => bookmarks.map((slug) => getNoteBySlug(slug)).filter((topic) => topic !== undefined),
    [bookmarks, getNoteBySlug],
  );

  const isInitialLoading =
    (!isUserDataHydrated && saved.length === 0) ||
    (bookmarks.length > 0 && saved.length === 0 && (notesLoading || !hasAuthoritativeLoad));

  const {
    filterValue: learningStatus,
    setFilterValue: setLearningStatus,
    clearFilter: clearLearningStatus,
    options: learningStatusOptions,
    filteredTopics: filteredBookmarks,
  } = useLearningStatusFilter(saved);

  return (
    <>
      <PageWatermarkBackground variant="bookmarks" />
      <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Saved for later"
        title="Bookmarks"
        description="Topics you have saved. Bookmarks are stored on this device and survive reloads."
        actions={
          saved.length > 0 ? (
            <LearningStatusFilter
              value={learningStatus}
              options={learningStatusOptions}
              onChange={setLearningStatus}
            />
          ) : undefined
        }
      />

      {isInitialLoading ? (
        <NoteCardSkeleton
          count={bookmarks.length > 0 ? Math.min(bookmarks.length, 3) : 3}
          label="Loading bookmarks"
        />
      ) : saved.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No bookmarks yet"
          description="Tap the bookmark icon on any note and it will be waiting for you here."
          action={
            <Link
              to="/notes"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-canvas transition hover:opacity-90"
            >
              <Library className="h-4 w-4" aria-hidden="true" />
              Browse the library
            </Link>
          }
        />
      ) : filteredBookmarks.length === 0 ? (
        (() => {
          const emptyCopy = getLearningStatusEmptyState(learningStatus, true);
          return (
            <EmptyState
              icon={Bookmark}
              title={emptyCopy.title}
              description={emptyCopy.description}
              action={
                <button
                  type="button"
                  onClick={clearLearningStatus}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90"
                >
                  Clear filter
                </button>
              }
            />
          );
        })()
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredBookmarks.map((topic, index) => (
            <TopicCard
              key={topic.meta.slug}
              topic={topic}
              index={index}
              bookmarked={isBookmarked(topic.meta.slug)}
              onToggleBookmark={toggleBookmark}
              favorited={isFavorited(topic.meta.slug)}
              onToggleFavorite={toggleFavorite}
              watermark="bookmark"
            />
          ))}
        </div>
      )}
      </div>
    </>
  );
}
