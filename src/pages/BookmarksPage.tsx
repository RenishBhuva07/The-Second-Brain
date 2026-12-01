import { Bookmark, Library } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, PageHeader } from '@/components/ui/PageHeader';
import { TopicCard } from '@/components/notes/TopicCard';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useNotes } from '@/context/NotesContext';
import { useEffect, useMemo } from 'react';

export function BookmarksPage() {
  const { getNoteBySlug } = useNotes();
  const { bookmarks, isBookmarked, toggleBookmark } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();

  useEffect(() => {
    document.title = 'Bookmarks · The Second Brain';
  }, []);

  const saved = useMemo(
    () => bookmarks.map((slug) => getNoteBySlug(slug)).filter((topic) => topic !== undefined),
    [bookmarks, getNoteBySlug],
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Saved for later"
        title="Bookmarks"
        description="Topics you have saved. Bookmarks are stored on this device and survive reloads."
      />

      {saved.length === 0 ? (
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
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {saved.map((topic, index) => (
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
  );
}
