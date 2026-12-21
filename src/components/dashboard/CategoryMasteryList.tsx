import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useCategories } from '@/context/CategoryContext';
import { CategoryWatermark } from '@/components/categories/CategoryWatermark';
import { useCategoryEvaluation } from '@/hooks/useCategoryEvaluation';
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
  const { activeCategories } = useCategories();
  const categoryIconMap = new Map(activeCategories.map((c) => [c.slug, c.icon]));
  const { bySlug: evalBySlug, isLoading: isEvaluationLoading } = useCategoryEvaluation();
  const isBusy = isLoading || isEvaluationLoading;
  const showUnavailableError = Boolean(!isBusy && syncError && !hasFallback);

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
          const catEval = evalBySlug.get(item.categorySlug);
          const isEmptyCategory = (catEval?.totalTopics ?? item.totalTopics) === 0;
          const readingPct = catEval && catEval.totalTopics > 0 ? catEval.readingPercent : item.percent;
          const learningPct = catEval?.learningPercent ?? 0;
          const revisionPct = catEval?.revisionCoveragePercent ?? 0;
          const overdueCount = catEval?.retentionHealth.overdueCount ?? 0;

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
                {!isBusy && overdueCount > 0 && (
                  <span className="shrink-0 rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    {overdueCount} overdue
                  </span>
                )}
              </div>

              {/* Compact 3-metric comparison */}
              <div className="relative z-10 mt-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-12 shrink-0 text-[10px] font-medium text-muted">Read</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ${isBusy ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                      style={{
                        width: isBusy ? '35%' : showUnavailableError ? '0px' : `${readingPct}%`,
                        backgroundColor: item.accent,
                      }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-right text-[10px] font-semibold tabular-nums text-ink">
                    {isBusy || showUnavailableError || isEmptyCategory ? '—' : `${readingPct}%`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-12 shrink-0 text-[10px] font-medium text-muted">Learn</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className={`h-full rounded-full bg-emerald-500 transition-[width] duration-500 ${isBusy ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                      style={{
                        width: isBusy ? '35%' : showUnavailableError || isEmptyCategory ? '0px' : `${learningPct}%`,
                      }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-right text-[10px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {isBusy || showUnavailableError || isEmptyCategory ? '—' : `${learningPct}%`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-12 shrink-0 text-[10px] font-medium text-muted">Revise</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className={`h-full rounded-full bg-purple-500 transition-[width] duration-500 ${isBusy ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                      style={{
                        width: isBusy ? '35%' : showUnavailableError || isEmptyCategory ? '0px' : `${revisionPct}%`,
                      }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-right text-[10px] font-semibold tabular-nums text-purple-600 dark:text-purple-400">
                    {isBusy || showUnavailableError || isEmptyCategory ? '—' : `${revisionPct}%`}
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
