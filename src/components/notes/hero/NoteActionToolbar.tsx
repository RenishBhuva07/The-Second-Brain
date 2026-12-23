import { NoteManagementActions } from './NoteManagementActions';
import { NoteRevisionActions } from './NoteRevisionActions';

interface NoteActionToolbarProps {
  topicSlug: string;
  topicTitle: string;
  favorited: boolean;
  bookmarked: boolean;
  onToggleFavorite: () => void;
  onToggleBookmark: () => void;
  onCopyMarkdown?: () => Promise<boolean>;
  onEdit: () => void;
  onDelete: () => void;
  onRestorePreviousVersion?: () => void;
  deleteTitle?: string;
  isLearned?: boolean;
  isLearningHydrated?: boolean;
  onMarkLearned?: () => Promise<void>;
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
  onCopyMarkdown,
  onEdit,
  onDelete,
  onRestorePreviousVersion,
  deleteTitle,
  isLearned,
  isLearningHydrated,
  onMarkLearned,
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
        onCopyMarkdown={onCopyMarkdown}
        onEdit={onEdit}
        onDelete={onDelete}
        onRestorePreviousVersion={onRestorePreviousVersion}
        deleteTitle={deleteTitle}
      />

      <NoteRevisionActions
        topicSlug={topicSlug}
        topicTitle={topicTitle}
        isLearned={isLearned}
        isLearningHydrated={isLearningHydrated}
        onMarkLearned={onMarkLearned}
        onRevise={onRevise}
        onOpenHistory={onOpenHistory}
      />
    </div>
  );
}
