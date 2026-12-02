import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FolderTree, Layers } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { CategoryWatermark } from '@/components/categories/CategoryWatermark';
import { categories } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { countActiveSubcategoriesByCategory } from '@/lib/classification';
import { useCategoryReadingProgress } from '@/hooks/useCategoryReadingProgress';

export function CategoriesPage() {
  const { notes } = useNotes();
  const {
    isProgressLoading,
    progressSyncError,
    hasProgressFallback,
    retryProgressSync,
  } = useUserData();
  const categoryProgress = useCategoryReadingProgress();
  const showUnavailableError = Boolean(!isProgressLoading && progressSyncError && !hasProgressFallback);

  const progressBySlug = useMemo(
    () => new Map(categoryProgress.map((item) => [item.categorySlug, item])),
    [categoryProgress]
  );

  const subcategoryCountsBySlug = useMemo(
    () => countActiveSubcategoriesByCategory(notes, categories),
    [notes]
  );

  useEffect(() => {
    document.title = 'Categories · The Second Brain';
  }, []);

  return (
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
        {categories.map((category) => {
          const progress = progressBySlug.get(category.slug);
          const totalTopics = progress?.totalTopics ?? 0;
          const completedTopics = progress?.completedTopics ?? 0;
          const percent = progress?.percent ?? 0;
          const activeSubcategoryCount = subcategoryCountsBySlug.get(category.slug) ?? 0;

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

                <div className="mt-3.5 border-t border-line/70 pt-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-muted">Reading progress</span>
                    <span className="font-semibold tabular-nums text-ink">
                      {isProgressLoading || showUnavailableError ? '—' : `${percent}%`}
                    </span>
                  </div>
                  <div
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
                    role="progressbar"
                    aria-label={`${category.title} reading progress`}
                    aria-valuenow={isProgressLoading || showUnavailableError ? 0 : percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                        isProgressLoading ? 'animate-pulse opacity-40' : ''
                      }`}
                      style={{
                        width: `${isProgressLoading || showUnavailableError ? 0 : percent}%`,
                        backgroundColor: category.accent,
                      }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted">
                    {isProgressLoading
                      ? 'Syncing reading progress…'
                      : showUnavailableError
                        ? 'Unable to sync progress'
                        : `${completedTopics} of ${totalTopics} ${totalTopics === 1 ? 'topic' : 'topics'} completed`}
                  </p>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
