import { Bookmark, BookmarkCheck, Star } from 'lucide-react';
import { NoteMoreActions } from './NoteMoreActions';

interface NoteManagementActionsProps {
  favorited: boolean;
  bookmarked: boolean;
  onToggleFavorite: () => void;
  onToggleBookmark: () => void;
  onEdit: () => void;
  onDelete: () => void;
  deleteTitle?: string;
}

export function NoteManagementActions({
  favorited,
  bookmarked,
  onToggleFavorite,
  onToggleBookmark,
  onEdit,
  onDelete,
  deleteTitle,
}: NoteManagementActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onToggleFavorite}
        aria-pressed={favorited}
        aria-label={favorited ? 'Remove from favorites' : 'Add to favorites'}
        title={favorited ? 'Remove from favorites' : 'Add to favorites'}
        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-95 ${
          favorited
            ? 'border-amber-500/30 bg-amber-500/10 text-amber-500 hover:bg-amber-500/15'
            : 'border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink'
        }`}
      >
        <Star
          className={`h-4 w-4 shrink-0 ${favorited ? 'fill-amber-400 text-amber-500' : ''}`}
          aria-hidden="true"
        />
        <span>{favorited ? 'Favorited' : 'Favorite'}</span>
      </button>

      <button
        type="button"
        onClick={onToggleBookmark}
        aria-pressed={bookmarked}
        aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this note'}
        title={bookmarked ? 'Remove bookmark' : 'Bookmark this note'}
        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-95 ${
          bookmarked
            ? 'border-accent/30 bg-accent/10 text-accent hover:bg-accent/15'
            : 'border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink'
        }`}
      >
        {bookmarked ? (
          <BookmarkCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Bookmark className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span>{bookmarked ? 'Bookmarked' : 'Bookmark'}</span>
      </button>

      <NoteMoreActions onEdit={onEdit} onDelete={onDelete} deleteTitle={deleteTitle} />
    </div>
  );
}
