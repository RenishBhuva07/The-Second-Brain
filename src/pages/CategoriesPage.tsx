import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FolderTree, Layers } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { CategoryWatermark } from '@/components/categories/CategoryWatermark';
import { useCategories } from '@/context/CategoryContext';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { countActiveSubcategoriesByCategory } from '@/lib/classification';
import { useCategoryEvaluation } from '@/hooks/useCategoryEvaluation';
import { PageWatermarkBackground } from '@/components/layout/PageWatermarkBackground';

export function CategoriesPage() {
  const { activeCategories } = useCategories();
  const { notes } = useNotes();
  const {
    isProgressLoading,
    progressSyncError,
    hasProgressFallback,
    retryProgressSync,
  } = useUserData();
  const { bySlug: evalBySlug, isLoading: isEvaluationLoading } = useCategoryEvaluation();
  const showUnavailableError = Boolean(!isProgressLoading && progressSyncError && !hasProgressFallback);

  const subcategoryCountsBySlug = useMemo(
    () => countActiveSubcategoriesByCategory(notes, activeCategories),
    [notes, activeCategories]
  );

  useEffect(() => {
    document.title = 'Categories · The Second Brain';
  }, []);

  return (
    <>
      <PageWatermarkBackground variant="atlas" />
      <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Browse"
        title="Categories"
        description="Your knowledge library is organized by technology. Pick a category to see its topics."
        actions={
          progressSyncError ? (
            <button
              type="button"
              onClick={() => void retryProgressSync()}
              className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-accent shadow-soft transition hover:border-accent/40"
            >
              {hasProgressFallback ? 'Offline progress · Retry sync' : 'Sync failed · Retry'}
            </button>
          ) : undefined
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {activeCategories.map((category) => {
          const catEval = evalBySlug.get(category.slug);
          const totalTopics = catEval?.totalTopics ?? 0;
          const isEmptyCategory = totalTopics === 0;
          const readingPercent = catEval?.readingPercent ?? 0;
          const learningPercent = catEval?.learningPercent ?? 0;
          const revisionPercent = catEval?.revisionCoveragePercent ?? 0;
          const overdueCount = catEval?.retentionHealth.overdueCount ?? 0;
          const activeSubcategoryCount = subcategoryCountsBySlug.get(category.slug) ?? 0;
          const isBusy = isProgressLoading || isEvaluationLoading;

          return (
            <Link
              key={category.slug}
              to={`/categories/${category.slug}`}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
            >
              <CategoryWatermark icon={category.icon} accent={category.accent} variant="browse" />

              <div className="relative z-10">
                <div className="flex items-start justify-between">
                  <span
                    className="inline-flex rounded-xl p-3"
                    style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
                  >
                    <category.icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <ArrowRight
                    className="h-5 w-5 text-muted transition group-hover:translate-x-1 group-hover:text-accent"
                    aria-hidden="true"
                  />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-ink transition-colors group-hover:text-accent">
                  {category.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{category.description}</p>
              </div>

              <div className="relative z-10 mt-4">
                <p className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted">
                  <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {totalTopics} {totalTopics === 1 ? 'topic' : 'topics'}
                  </span>
                  {activeSubcategoryCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <FolderTree className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {activeSubcategoryCount}{' '}
                        {activeSubcategoryCount === 1 ? 'subcategory' : 'subcategories'}
                      </span>
                    </>
                  )}
                </p>

                <div className="mt-3.5 space-y-2 border-t border-line/70 pt-3.5">
                  {/* Reading */}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-muted">Reading</span>
                      <span className="font-semibold tabular-nums text-ink">
                        {isBusy || showUnavailableError || isEmptyCategory ? '—' : `${readingPercent}%`}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ease-out ${isBusy ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                        style={{
                          width: isBusy ? '35%' : showUnavailableError || isEmptyCategory ? '0px' : `${readingPercent}%`,
                          backgroundColor: category.accent,
                        }}
                      />
                    </div>
                  </div>

                  {/* Learning */}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-muted">Learning</span>
                      <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {isBusy || showUnavailableError || isEmptyCategory ? '—' : `${learningPercent}%`}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className={`h-full rounded-full bg-emerald-500 transition-[width] duration-500 ease-out ${isBusy ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                        style={{
                          width: isBusy ? '35%' : showUnavailableError || isEmptyCategory ? '0px' : `${learningPercent}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Revision */}
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-muted">Revision</span>
                      <div className="flex items-center gap-1.5">
                        {!isBusy && overdueCount > 0 && (
                          <span className="rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                            {overdueCount} overdue
                          </span>
                        )}
                        <span className="font-semibold tabular-nums text-purple-600 dark:text-purple-400">
                          {isBusy || showUnavailableError || isEmptyCategory ? '—' : `${revisionPercent}%`}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className={`h-full rounded-full bg-purple-500 transition-[width] duration-500 ease-out ${isBusy ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                        style={{
                          width: isBusy ? '35%' : showUnavailableError || isEmptyCategory ? '0px' : `${revisionPercent}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      </div>
    </>
  );
}
