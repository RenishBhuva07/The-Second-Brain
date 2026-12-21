import { Skeleton } from '@/components/ui/Skeleton';

interface RecentViewSkeletonProps {
  /** Number of placeholder rows to render. */
  count?: number;
  /** Screen-reader announcement for the loading region. */
  label?: string;
}

/**
 * Geometry-accurate skeleton for Recently Viewed reading-history rows.
 * Matches RecentPage's row padding, vertical accent strip, title/category lines,
 * reading progress bar, and right-aligned percentage label.
 */
export function RecentViewSkeleton({
  count = 4,
  label = 'Loading recently viewed notes',
}: RecentViewSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
    >
      <span className="sr-only">{label}</span>
      <ol className="space-y-3" aria-hidden="true">
        {Array.from({ length: count }, (_, idx) => (
          <li
            key={idx}
            className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:px-5"
          >
            <Skeleton className="h-10 w-1.5 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-5 w-48 max-w-[75%] rounded-md" />
              <Skeleton className="mt-1.5 h-3.5 w-36 max-w-[55%] rounded-md" />
              <Skeleton className="mt-2.5 h-1 max-w-48 rounded-full" />
            </div>
            <Skeleton className="h-3.5 w-12 shrink-0 rounded-md" />
          </li>
        ))}
      </ol>
    </div>
  );
}
