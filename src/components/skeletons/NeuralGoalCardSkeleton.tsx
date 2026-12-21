import { Skeleton } from '@/components/ui/Skeleton';

interface NeuralGoalCardSkeletonProps {
  /** Number of placeholder goal cards to render in the grid. */
  count?: number;
  /** Screen-reader announcement for the loading region. */
  label?: string;
}

/**
 * Geometry-accurate skeleton for NeuralGoalCard grids.
 * Mirrors NeuralGoalCard's p-6 container, icon box, status badge, menu trigger,
 * title, metadata pills, reference count pill, and full-width footer button.
 */
export function NeuralGoalCardSkeleton({
  count = 3,
  label = 'Loading Neural Goals',
}: NeuralGoalCardSkeletonProps) {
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
          className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-soft"
        >
          <div>
            {/* Top Row: Icon + Status Badge + Menu Button */}
            <div className="flex items-start justify-between gap-2">
              <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-8 w-8 rounded-lg" />
              </div>
            </div>

            {/* Title */}
            <Skeleton className="mt-4 h-6 w-2/3 rounded-md" />

            {/* Metadata Pills (Priority, Timeline, Target Date) */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>

            {/* References Pill */}
            <div className="mt-3">
              <Skeleton className="h-6 w-24 rounded-lg" />
            </div>
          </div>

          {/* Footer CTA */}
          <div className="mt-5 border-t border-line/70 pt-4">
            <Skeleton className="h-9 w-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}
