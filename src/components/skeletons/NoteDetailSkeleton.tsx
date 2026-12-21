import { Skeleton } from '@/components/ui/Skeleton';

/**
 * Route and cold custom-note hydration skeleton for TopicPage.
 * Respects `--reading-width` preference and mirrors NoteHero, prose/code blocks,
 * and the desktop Table of Contents rail without fake note content.
 */
export function NoteDetailSkeleton({
  label = 'Loading note',
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      className="mx-auto flex w-full justify-center gap-8 xl:gap-12"
    >
      <span className="sr-only">{label}</span>

      <article
        aria-hidden="true"
        className="w-full min-w-0"
        style={{ maxWidth: 'var(--reading-width, 46rem)' }}
      >
        {/* NoteHero */}
        <header className="mb-8 border-b border-line pb-5">
          {/* Breadcrumbs */}
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-12 rounded-md" />
            <Skeleton className="h-4 w-3 rounded-md" />
            <Skeleton className="h-4 w-24 rounded-md" />
            <Skeleton className="h-4 w-3 rounded-md" />
            <Skeleton className="h-4 w-32 rounded-md" />
          </div>

          {/* Category Badge */}
          <div className="mt-5">
            <Skeleton className="h-6 w-28 rounded-full" />
          </div>

          {/* Title & Description */}
          <div className="mt-3 space-y-2.5">
            <Skeleton className="h-9 w-3/4 rounded-lg" />
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-5/6 rounded-md" />
          </div>

          {/* Metadata Row */}
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Skeleton className="h-4 w-20 rounded-md" />
            <Skeleton className="h-4 w-24 rounded-md" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>

          {/* Tags */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Skeleton className="h-5 w-14 rounded-md" />
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-12 rounded-md" />
          </div>

          {/* Action Toolbar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <Skeleton className="h-9 w-36 rounded-[10px]" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-9 rounded-xl" />
              <Skeleton className="h-9 w-9 rounded-xl" />
              <Skeleton className="h-9 w-9 rounded-xl" />
            </div>
          </div>
        </header>

        {/* Representative Prose & Code Regions */}
        <div className="space-y-6">
          <div className="space-y-2.5">
            <Skeleton className="h-6 w-48 rounded-md" />
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-11/12 rounded-md" />
            <Skeleton className="h-4 w-4/5 rounded-md" />
          </div>

          <Skeleton className="h-36 w-full rounded-2xl border border-line/60" />

          <div className="space-y-2.5">
            <Skeleton className="h-6 w-40 rounded-md" />
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-5/6 rounded-md" />
          </div>
        </div>
      </article>

      {/* Desktop TOC Rail */}
      <aside aria-hidden="true" className="hidden w-56 shrink-0 xl:block">
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className="h-3.5 w-40 rounded-md" />
          <Skeleton className="h-3.5 w-32 rounded-md" />
          <Skeleton className="h-3.5 w-36 rounded-md" />
          <Skeleton className="h-3.5 w-28 rounded-md" />
        </div>
      </aside>
    </div>
  );
}
