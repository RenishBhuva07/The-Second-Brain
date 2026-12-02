import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { categories } from '@/data/categories';
import { CategoryWatermark } from '@/components/categories/CategoryWatermark';
import type { CategoryReadingProgress } from '@/lib/readingProgress';

interface CategoryMasteryListProps {
  categoryProgress: CategoryReadingProgress[];
  isLoading?: boolean;
  syncError?: string | null;
  hasFallback?: boolean;
  onRetrySync?: () => void;
}

export function CategoryMasteryList({
  categoryProgress,
  isLoading = false,
  syncError = null,
  hasFallback = true,
  onRetrySync,
}: CategoryMasteryListProps) {
  const categoryIconMap = new Map(categories.map((c) => [c.slug, c.icon]));
  const showUnavailableError = Boolean(!isLoading && syncError && !hasFallback);

  return (
    <div className="rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-7">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-ink">Category Progress</h3>
          <p className="text-xs text-muted">
            {syncError && hasFallback
              ? 'Showing last synced progress'
              : 'Reading progress across technology domains'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {syncError && onRetrySync && (
            <button
              type="button"
              onClick={onRetrySync}
              className="text-xs font-semibold text-accent hover:underline"
            >
              Retry
            </button>
          )}
          <Link
            to="/categories"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-accent hover:underline"
          >
            <span>All categories</span>
            <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {categoryProgress.map((item) => {
          const Icon = categoryIconMap.get(item.categorySlug);

          return (
            <Link
              key={item.categorySlug}
              to={`/categories/${item.categorySlug}`}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line/80 bg-surface p-3.5 transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-soft"
            >
              {Icon && (
                <CategoryWatermark icon={Icon} accent={item.accent} variant="compact" />
              )}

              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  {Icon && (
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: `${item.accent}1f`,
                        color: item.accent,
                      }}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  )}
                  <span
                    className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-accent"
                    title={item.categoryTitle}
                  >
                    {item.categoryTitle}
                  </span>
                </div>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">
                  {isLoading || showUnavailableError ? '—' : `${item.percent}%`}
                </span>
              </div>

              {/* Progress bar */}
              <div className="relative z-10 mt-3">
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-label={`${item.categoryTitle} reading progress`}
                  aria-valuenow={isLoading || showUnavailableError ? 0 : item.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                      isLoading ? 'animate-pulse opacity-40' : ''
                    }`}
                    style={{
                      width: `${isLoading || showUnavailableError ? 0 : item.percent}%`,
                      backgroundColor: item.accent,
                    }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                  <span>
                    {isLoading
                      ? `Syncing ${item.totalTopics} ${item.totalTopics === 1 ? 'topic' : 'topics'}…`
                      : showUnavailableError
                        ? 'Sync unavailable'
                        : `${item.completedTopics} of ${item.totalTopics} completed`}
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
