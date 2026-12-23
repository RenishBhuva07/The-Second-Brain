import { BookmarkActionButton, FavoriteActionButton } from '@/components/ui/NeuralActionButton';
import { CopyMarkdownButton } from './CopyMarkdownButton';
import { NoteMoreActions } from './NoteMoreActions';

interface NoteManagementActionsProps {
  favorited: boolean;
  bookmarked: boolean;
  onToggleFavorite: () => void;
  onToggleBookmark: () => void;
  onCopyMarkdown?: () => Promise<boolean>;
  onEdit: () => void;
  onDelete: () => void;
  onRestorePreviousVersion?: () => void;
  deleteTitle?: string;
}

export function NoteManagementActions({
  favorited,
  bookmarked,
  onToggleFavorite,
  onToggleBookmark,
  onCopyMarkdown,
  onEdit,
  onDelete,
  onRestorePreviousVersion,
  deleteTitle,
}: NoteManagementActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FavoriteActionButton
        favorited={favorited}
        presentation="full"
        onClick={onToggleFavorite}
        aria-label={favorited ? 'Remove from favorites' : 'Add to favorites'}
        title={favorited ? 'Remove from favorites' : 'Add to favorites'}
      />

      <BookmarkActionButton
        bookmarked={bookmarked}
        presentation="full"
        onClick={onToggleBookmark}
        aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this note'}
        title={bookmarked ? 'Remove bookmark' : 'Bookmark this note'}
      />

      {onCopyMarkdown && <CopyMarkdownButton onCopyMarkdown={onCopyMarkdown} />}

      <NoteMoreActions
        onEdit={onEdit}
        onDelete={onDelete}
        onRestorePreviousVersion={onRestorePreviousVersion}
        deleteTitle={deleteTitle}
      />
    </div>
  );
}
