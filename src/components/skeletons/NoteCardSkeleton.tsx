import { Skeleton } from '@/components/ui/Skeleton';

interface NoteCardSkeletonProps {
  /** Number of placeholder cards to render in the responsive grid. */
  count?: number;
  /** Screen-reader announcement for the loading region. */
  label?: string;
  /** Whether to include the reading-progress footer section (matches TopicCard showReadingProgress). */
  showReadingProgress?: boolean;
}

/**
 * Geometry-accurate skeleton for TopicCard grids (Bookmarks, Favorites).
 * Mirrors TopicCard's exact outer padding, header row, title, 2-line description,
 * tag pills, optional reading progress bar, and metadata footer without interactive controls.
 */
export function NoteCardSkeleton({
  count = 3,
  label = 'Loading notes',
  showReadingProgress = false,
}: NoteCardSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft"
        >
          {/* First Row: Category Badge (left) & Favorite/Bookmark Actions (top-right) */}
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <div className="flex shrink-0 items-center gap-1.5">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-8 w-8 rounded-lg" />
            </div>
          </div>

          {/* Title */}
          <Skeleton className="h-6 w-3/4 rounded-md" />

          {/* Description (2 lines) */}
          <div className="mt-2.5 space-y-2">
            <Skeleton className="h-3.5 w-full rounded-md" />
            <Skeleton className="h-3.5 w-5/6 rounded-md" />
          </div>

          {/* Tags */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Skeleton className="h-5 w-14 rounded-md" />
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-12 rounded-md" />
          </div>

          {/* Optional Reading Progress */}
          {showReadingProgress && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-3.5 w-24 rounded-md" />
                <Skeleton className="h-3.5 w-8 rounded-md" />
              </div>
              <Skeleton className="mt-2 h-1.5 w-full rounded-full" />
            </div>
          )}

          {/* Metadata Footer */}
          <div className="mt-4 flex items-center gap-4 border-t border-line pt-3">
            <Skeleton className="h-4 w-20 rounded-md" />
            <Skeleton className="h-4 w-20 rounded-md" />
            <Skeleton className="ml-auto h-4 w-16 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
