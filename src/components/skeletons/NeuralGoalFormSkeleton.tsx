import { Skeleton } from '@/components/ui/Skeleton';

/**
 * Route and record-hydration skeleton for NeuralGoalCreatePage and NeuralGoalEditPage.
 * Mirrors breadcrumbs, PageHeader, and the NeuralGoalForm card without pre-populating fake data.
 */
export function NeuralGoalFormSkeleton({
  label = 'Loading neural goal form',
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
        <Skeleton className="h-4 w-28 rounded-md" />
      </div>

      {/* PageHeader */}
      <div aria-hidden="true" className="mb-8 space-y-2">
        <Skeleton className="h-3.5 w-24 rounded-md" />
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>

      {/* Form Card */}
      <div
        aria-hidden="true"
        className="space-y-6 rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Skeleton className="h-4 w-24 rounded-md" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-20 rounded-md" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="space-y-2">
              <Skeleton className="h-4 w-20 rounded-md" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <Skeleton className="h-4 w-32 rounded-md" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>

        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Skeleton className="h-10 w-24 rounded-xl" />
          <Skeleton className="h-10 w-32 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
