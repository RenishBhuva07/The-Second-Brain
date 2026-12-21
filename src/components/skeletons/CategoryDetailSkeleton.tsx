import { Skeleton } from '@/components/ui/Skeleton';
import { NoteCardSkeleton } from '@/components/skeletons/NoteCardSkeleton';

/**
 * Route and record-hydration skeleton for CategoryDetailPage.
 * Mirrors breadcrumbs, CategoryHero card (icon, title, description, reading bar,
 * 3 metric cards), tabs row, and note cards grid.
 */
export function CategoryDetailSkeleton({
  label = 'Loading category',
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      className="relative z-10 mx-auto max-w-6xl pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]"
    >
      <span className="sr-only">{label}</span>

      {/* Breadcrumbs */}
      <div aria-hidden="true" className="mb-4 flex items-center gap-2">
        <Skeleton className="h-4 w-20 rounded-md" />
        <Skeleton className="h-4 w-3 rounded-md" />
        <Skeleton className="h-4 w-28 rounded-md" />
      </div>

      {/* CategoryHero Card */}
      <div
        aria-hidden="true"
        className="mb-6 overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-8 w-56 max-w-full rounded-lg" />
            <div className="mt-2.5 space-y-2">
              <Skeleton className="h-4 w-full max-w-2xl rounded-md" />
              <Skeleton className="h-4 w-3/4 max-w-xl rounded-md" />
            </div>

            {/* Reading progress bar */}
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3.5 w-28 rounded-md" />
                <Skeleton className="h-3.5 w-10 rounded-md" />
              </div>
              <Skeleton className="mt-2 h-2 w-full rounded-full" />
            </div>

            {/* 3 Evaluation Metric Sub-Cards */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-line/80 bg-surface-2/40 p-2.5"
                >
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-3 w-16 rounded-md" />
                    <Skeleton className="h-3 w-8 rounded-md" />
                  </div>
                  <Skeleton className="mt-2 h-1.5 w-full rounded-full" />
                  <Skeleton className="mt-1.5 h-3 w-20 rounded-md" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Row */}
      <div aria-hidden="true" className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
        <Skeleton className="h-9 w-36 rounded-xl" />
      </div>

      {/* Notes Grid */}
      <NoteCardSkeleton count={3} label={label} />
    </div>
  );
}
