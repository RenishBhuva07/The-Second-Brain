import { Skeleton } from '@/components/ui/Skeleton';

interface CategoryCardSkeletonProps {
  /** Number of placeholder category cards to render. */
  count?: number;
  /** Screen-reader announcement for the loading region. */
  label?: string;
}

/**
 * Geometry-accurate skeleton for CategoriesPage cards.
 * Matches CategoriesPage's p-6 card container, icon box, title, description,
 * topic/subcategory count line, and 3 progress bars.
 */
export function CategoryCardSkeleton({
  count = 6,
  label = 'Loading categories',
}: CategoryCardSkeletonProps) {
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
          className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-soft"
        >
          <div>
            <div className="flex items-start justify-between">
              <Skeleton className="h-12 w-12 rounded-xl" />
              <Skeleton className="h-5 w-5 rounded-md" />
            </div>
            <Skeleton className="mt-4 h-6 w-1/2 rounded-md" />
            <div className="mt-2 space-y-2">
              <Skeleton className="h-3.5 w-full rounded-md" />
              <Skeleton className="h-3.5 w-4/5 rounded-md" />
            </div>
          </div>

          <div className="mt-4">
            <Skeleton className="h-3.5 w-36 rounded-md" />

            <div className="mt-3.5 space-y-2.5 border-t border-line/70 pt-3.5">
              {[0, 1, 2].map((bar) => (
                <div key={bar}>
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-3 w-14 rounded-md" />
                    <Skeleton className="h-3 w-8 rounded-md" />
                  </div>
                  <Skeleton className="mt-1.5 h-1.5 w-full rounded-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
