import { Skeleton } from '@/components/ui/Skeleton';

/**
 * Route and record-hydration skeleton for NeuralGoalDetailPage.
 * Mirrors breadcrumbs, goal header card, metadata pills, and references panel.
 */
export function NeuralGoalDetailSkeleton({
  label = 'Loading neural goal',
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      className="mx-auto max-w-4xl pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]"
    >
      <span className="sr-only">{label}</span>

      {/* Breadcrumbs */}
      <div aria-hidden="true" className="mb-4 flex items-center gap-2">
        <Skeleton className="h-4 w-24 rounded-md" />
        <Skeleton className="h-4 w-3 rounded-md" />
        <Skeleton className="h-4 w-32 rounded-md" />
      </div>

      {/* Hero Card */}
      <div
        aria-hidden="true"
        className="rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
            <div>
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
              <Skeleton className="mt-3 h-7 w-52 rounded-lg" />
              <div className="mt-3 flex flex-wrap gap-2">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
        </div>
      </div>

      {/* References Section */}
      <div
        aria-hidden="true"
        className="mt-6 rounded-3xl border border-line bg-surface p-6 shadow-soft"
      >
        <Skeleton className="h-5 w-36 rounded-md" />
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
