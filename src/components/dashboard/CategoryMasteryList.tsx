import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { categories } from '@/data/categories';
import type { CategoryReadingProgress } from '@/lib/readingProgress';

interface CategoryMasteryListProps {
  categoryProgress: CategoryReadingProgress[];
}

export function CategoryMasteryList({ categoryProgress }: CategoryMasteryListProps) {
  const categoryIconMap = new Map(categories.map((c) => [c.slug, c.icon]));

  return (
    <div className="rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-7">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h3 className="font-bold text-ink">Category Mastery</h3>
          <p className="text-xs text-muted">Reading progress across technology domains</p>
        </div>
        <Link
          to="/categories"
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
        >
          All categories
          <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {categoryProgress.map((item) => {
          const Icon = categoryIconMap.get(item.categorySlug);

          return (
            <Link
              key={item.categorySlug}
              to={`/categories/${item.categorySlug}`}
              className="group flex flex-col justify-between rounded-2xl border border-line/80 bg-surface p-3.5 transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-soft"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {Icon && (
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: `${item.accent}1f`,
                        color: item.accent,
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                  )}
                  <span className="truncate text-sm font-semibold text-ink group-hover:text-accent transition-colors">
                    {item.categoryTitle}
                  </span>
                </div>
                <span className="text-xs font-semibold text-ink shrink-0">
                  {item.percent}%
                </span>
              </div>

              {/* Progress bar */}
              <div className="mt-3">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{
                      width: `${item.percent}%`,
                      backgroundColor: item.accent,
                    }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
                  <span>
                    {item.completedTopics} of {item.totalTopics} completed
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
