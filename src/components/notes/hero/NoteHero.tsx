import type { Crumb } from '@/components/ui/PageHeader';
import { NoteBreadcrumbs } from './NoteBreadcrumbs';
import { NoteCategoryBadge } from './NoteCategoryBadge';
import { NoteHeading } from './NoteHeading';
import { NoteMetadata } from './NoteMetadata';
import { NoteTags } from './NoteTags';
import { NoteActionToolbar } from './NoteActionToolbar';

export interface NoteHeroProps {
  breadcrumbs: Crumb[];
  categorySlug: string;
  categoryTitle: string;
  subcategory?: string;
  categoryAccent?: string;
  title: string;
  description?: string;
  readingTime: number;
  updatedAt: string;
  revisionCount: number;
  tags: string[];
  topicSlug: string;
  favorited: boolean;
  bookmarked: boolean;
  deleteTitle?: string;
  onToggleFavorite: () => void;
  onToggleBookmark: () => void;
  onCopyMarkdown?: () => Promise<boolean>;
  onEdit: () => void;
  onDelete: () => void;
  onRestorePreviousVersion?: () => void;
  onRevise: (slug: string, remarks?: string) => Promise<unknown>;
  isLearned?: boolean;
  isLearningHydrated?: boolean;
  onMarkLearned?: () => Promise<void>;
  onOpenRevisionHistory: () => void;
}

export function NoteHero({
  breadcrumbs,
  categorySlug,
  categoryTitle,
  subcategory,
  categoryAccent,
  title,
  description,
  readingTime,
  updatedAt,
  revisionCount,
  tags,
  topicSlug,
  favorited,
  bookmarked,
  deleteTitle,
  onToggleFavorite,
  onToggleBookmark,
  onCopyMarkdown,
  onEdit,
  onDelete,
  onRestorePreviousVersion,
  onRevise,
  isLearned,
  isLearningHydrated,
  onMarkLearned,
  onOpenRevisionHistory,
}: NoteHeroProps) {
  return (
    <header className="note-hero-container mb-8 border-b border-line pb-5">
      <NoteBreadcrumbs items={breadcrumbs} />

      <div className="mt-5">
        <NoteCategoryBadge
          categorySlug={categorySlug}
          categoryTitle={categoryTitle}
          subcategory={subcategory}
          accent={categoryAccent}
        />
      </div>

      <div className="mt-3">
        <NoteHeading title={title} description={description} />
      </div>

      <div className="mt-4">
        <NoteMetadata
          topicSlug={topicSlug}
          readingTime={readingTime}
          updatedAt={updatedAt}
          revisionCount={revisionCount}
          isLearned={isLearned}
          onOpenRevisionHistory={onOpenRevisionHistory}
        />
      </div>

      {tags.length > 0 && (
        <div className="mt-3">
          <NoteTags tags={tags} />
        </div>
      )}

      <div className="mt-4">
        <NoteActionToolbar
          topicSlug={topicSlug}
          topicTitle={title}
          favorited={favorited}
          bookmarked={bookmarked}
          onToggleFavorite={onToggleFavorite}
          onToggleBookmark={onToggleBookmark}
          onCopyMarkdown={onCopyMarkdown}
          onEdit={onEdit}
          onDelete={onDelete}
          onRestorePreviousVersion={onRestorePreviousVersion}
          deleteTitle={deleteTitle}
          isLearned={isLearned}
          isLearningHydrated={isLearningHydrated}
          onMarkLearned={onMarkLearned}
          onRevise={onRevise}
          onOpenHistory={onOpenRevisionHistory}
        />
      </div>
    </header>
  );
}
