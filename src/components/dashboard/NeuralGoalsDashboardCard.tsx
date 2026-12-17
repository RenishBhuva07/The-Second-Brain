import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronRight, Plus, Telescope } from 'lucide-react';
import { CategoryWatermark } from '@/components/categories/CategoryWatermark';
import { useCategories } from '@/context/CategoryContext';
import { resolveCategoryIcon } from '@/lib/categoryIcons';
import { selectTopUpcomingGoals } from '@/lib/categoryRegistry';
import type { GoalPriority } from '@/types/category';

const PRIORITY_PILL: Record<GoalPriority, { label: string; className: string }> = {
  high: {
    label: 'High',
    className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  medium: {
    label: 'Medium',
    className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  low: {
    label: 'Low',
    className: 'bg-surface-2 text-muted',
  },
};

export function NeuralGoalsDashboardCard() {
  const { plannedGoals } = useCategories();

  const highPriorityCount = useMemo(
    () => plannedGoals.filter((g) => g.priority === 'high').length,
    [plannedGoals]
  );

  const topUpcoming = useMemo(
    () => selectTopUpcomingGoals(plannedGoals, 3),
    [plannedGoals]
  );

  return (
    <div className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-7">
      <CategoryWatermark icon={Telescope} accent="#8067F5" variant="compact" />

      <div className="relative z-10 mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
            <Telescope className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-bold text-ink">Neural Goals</h3>
            <p className="text-xs text-muted">
              {plannedGoals.length} planned
              {highPriorityCount > 0 ? ` · ${highPriorityCount} high priority` : ''}
            </p>
          </div>
        </div>

        <Link
          to="/neural-goals"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-accent hover:underline"
        >
          <span>View All</span>
          <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        </Link>
      </div>

      {topUpcoming.length === 0 ? (
        <div className="relative z-10 rounded-2xl border border-dashed border-line bg-surface-2/40 p-4 text-center">
          <p className="text-xs text-muted">
            No planned learning goals yet. Capture what you want to explore next.
          </p>
          <Link
            to="/neural-goals"
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent/40 hover:text-accent"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Goal</span>
          </Link>
        </div>
      ) : (
        <div className="relative z-10 space-y-2.5">
          {topUpcoming.map((goal) => {
            const Icon = resolveCategoryIcon(goal.icon);
            const priorityPill = PRIORITY_PILL[goal.priority];

            return (
              <Link
                key={goal.id}
                to="/neural-goals"
                className="group flex items-center justify-between gap-3 rounded-2xl border border-line/80 bg-surface p-3 transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-soft"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: `${goal.accentColor}1f`,
                      color: goal.accentColor,
                    }}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="truncate text-xs font-semibold text-ink transition-colors group-hover:text-accent">
                    {goal.name}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${priorityPill.className}`}
                  >
                    {priorityPill.label}
                  </span>
                  <ChevronRight
                    className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
