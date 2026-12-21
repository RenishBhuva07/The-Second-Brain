import { Star, Library } from 'lucide-react';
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

export function FavoritesPage() {
  const { getNoteBySlug, loading: notesLoading, hasAuthoritativeLoad } = useNotes();
  const { isBookmarked, toggleBookmark } = useUserData();
  const {
    favorites,
    isFavorited,
    toggleFavorite,
    isHydrated: isFavoritesHydrated,
    isSyncing: isFavoritesSyncing,
  } = useFavorites();

  useEffect(() => {
    document.title = 'Favorites · The Second Brain';
  }, []);

  const savedFavorites = useMemo(
    () =>
      favorites
        .map((slug) => getNoteBySlug(slug))
        .filter((topic): topic is NonNullable<typeof topic> => topic !== undefined),
    [favorites, getNoteBySlug],
  );

  const isInitialLoading =
    ((!isFavoritesHydrated || Boolean(isFavoritesSyncing)) &&
      savedFavorites.length === 0 &&
      favorites.length === 0) ||
    (favorites.length > 0 && savedFavorites.length === 0 && (notesLoading || !hasAuthoritativeLoad));

  const {
    filterValue: learningStatus,
    setFilterValue: setLearningStatus,
    clearFilter: clearLearningStatus,
    options: learningStatusOptions,
    filteredTopics: filteredFavorites,
  } = useLearningStatusFilter(savedFavorites);

  return (
    <>
      <PageWatermarkBackground variant="favorites" />
      <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Quick access"
        title="Favorites"
        description="Topics you particularly like, value, or want quick access to. Stored on this device and persists across reloads."
        actions={
          savedFavorites.length > 0 ? (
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
          count={favorites.length > 0 ? Math.min(favorites.length, 3) : 3}
          label="Loading favorites"
        />
      ) : savedFavorites.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No favorites yet"
          description="Your favorite topics will appear here. Add a topic to Favorites for quick access."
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
      ) : filteredFavorites.length === 0 ? (
        (() => {
          const emptyCopy = getLearningStatusEmptyState(learningStatus, true);
          return (
            <EmptyState
              icon={Star}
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
          {filteredFavorites.map((topic, index) => (
            <TopicCard
              key={topic.meta.slug}
              topic={topic}
              index={index}
              bookmarked={isBookmarked(topic.meta.slug)}
              onToggleBookmark={toggleBookmark}
              favorited={isFavorited(topic.meta.slug)}
              onToggleFavorite={toggleFavorite}
              watermark="favorite"
            />
          ))}
        </div>
      )}
      </div>
    </>
  );
}
