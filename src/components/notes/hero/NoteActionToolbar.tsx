import { NoteManagementActions } from './NoteManagementActions';
import { NoteRevisionActions } from './NoteRevisionActions';

interface NoteActionToolbarProps {
  topicSlug: string;
  topicTitle: string;
  favorited: boolean;
  bookmarked: boolean;
  onToggleFavorite: () => void;
  onToggleBookmark: () => void;
  onEdit: () => void;
  onDelete: () => void;
  deleteTitle?: string;
  onRevise: (slug: string, remarks?: string) => Promise<unknown>;
  onOpenHistory: () => void;
}

export function NoteActionToolbar({
  topicSlug,
  topicTitle,
  favorited,
  bookmarked,
  onToggleFavorite,
  onToggleBookmark,
  onEdit,
  onDelete,
  deleteTitle,
  onRevise,
  onOpenHistory,
}: NoteActionToolbarProps) {
  return (
    <div className="note-hero-toolbar flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
      <NoteManagementActions
        favorited={favorited}
        bookmarked={bookmarked}
        onToggleFavorite={onToggleFavorite}
        onToggleBookmark={onToggleBookmark}
        onEdit={onEdit}
        onDelete={onDelete}
        deleteTitle={deleteTitle}
      />

      <NoteRevisionActions
        topicSlug={topicSlug}
        topicTitle={topicTitle}
        onRevise={onRevise}
        onOpenHistory={onOpenHistory}
      />
    </div>
  );
}
