import { Link } from 'react-router-dom';
import { Brain, Flame, Library, Sparkles, TrendingUp } from 'lucide-react';
import { MetricWatermark } from '@/components/ui/CardWatermark';
import { useCategoryEvaluation } from '@/hooks/useCategoryEvaluation';
import type { LibraryReadingStats } from '@/lib/readingProgress';
import type { RetentionMetrics } from '@/types/revision';

interface MasteryHudProps {
  readingStats: LibraryReadingStats;
  retentionMetrics: RetentionMetrics;
  totalBookmarks: number;
  totalRevisions: number;
  isProgressLoading?: boolean;
  progressSyncError?: string | null;
  hasProgressFallback?: boolean;
  onRetryProgressSync?: () => void;
}

export function MasteryHud({
  readingStats,
  retentionMetrics,
  totalBookmarks,
  totalRevisions,
  isProgressLoading = false,
  progressSyncError = null,
  hasProgressFallback = true,
  onRetryProgressSync,
}: MasteryHudProps) {
  const { overallPercent, completedTopics, totalTopics } = readingStats;
  const { streakDays } = retentionMetrics;
  const { global: globalEval, isLoading: isEvaluationLoading } = useCategoryEvaluation();
  const isBusy = isProgressLoading || isEvaluationLoading;
  const showUnavailableError = Boolean(!isBusy && progressSyncError && !hasProgressFallback);

  return (
    <section aria-label="Learning momentum and library stats" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {/* 1. Knowledge Coverage */}
      <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift">
        <MetricWatermark icon={Library} colorClassName="text-accent" />
        <div className="relative z-10">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Library Coverage</span>
            <Library className="h-4 w-4 text-accent transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-bold tracking-tight text-ink">
              {isProgressLoading || showUnavailableError ? '—' : `${overallPercent}%`}
            </p>
            <span className="text-xs font-medium text-muted">read</span>
          </div>
          {/* Progress bar */}
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className={`h-full rounded-full bg-accent transition-all duration-500 ease-out ${
                isProgressLoading ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''
              }`}
              style={{
                width: isProgressLoading ? '35%' : showUnavailableError ? '0%' : `${overallPercent}%`,
              }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
            <span>
              {isProgressLoading
                ? 'Syncing reading progress…'
                : showUnavailableError
                  ? 'Unable to sync progress'
                  : `${completedTopics} of ${totalTopics} notes completed`}
            </span>
            {progressSyncError && onRetryProgressSync && (
              <button
                type="button"
                onClick={onRetryProgressSync}
                className="shrink-0 font-semibold text-accent hover:underline"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. Library Learning & Revision Coverage */}
      <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-emerald-500/40 hover:shadow-lift">
        <MetricWatermark icon={Sparkles} colorClassName="text-emerald-500" />
        <div className="relative z-10">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Library Learning</span>
            <Sparkles className="h-4 w-4 text-emerald-500 transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
              {isBusy || showUnavailableError ? '—' : `${globalEval.learningPercent}%`}
            </p>
            <span className="text-xs font-medium text-muted">learned</span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className={`h-full rounded-full bg-emerald-500 transition-all duration-500 ease-out ${
                isBusy ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''
              }`}
              style={{
                width: isBusy ? '35%' : showUnavailableError ? '0%' : `${globalEval.learningPercent}%`,
              }}
            />
          </div>
          <p className="mt-2 text-xs text-muted tabular-nums">
            {isBusy
              ? 'Syncing learning states…'
              : `${globalEval.learnedCount} learned · ${globalEval.revisionCoveragePercent}% revised`}
          </p>
        </div>
      </div>

      {/* 3. Schedule Adherence */}
      <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-purple-500/40 hover:shadow-lift">
        <MetricWatermark icon={Brain} colorClassName="text-purple-500" />
        <div className="relative z-10">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Schedule Adherence</span>
            <Brain className="h-4 w-4 text-purple-500 transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-bold tracking-tight text-ink">
              {isBusy || showUnavailableError
                ? '—'
                : globalEval.retentionHealth.retentionHealthPercent === null
                  ? 'N/A'
                  : `${globalEval.retentionHealth.retentionHealthPercent}%`}
            </p>
            <span className="rounded-full bg-purple-500/10 px-2 py-0.5 text-[10px] font-semibold text-purple-600 dark:text-purple-400">
              Retention
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted tabular-nums">
            <span className="text-emerald-600 dark:text-emerald-400">
              {globalEval.retentionHealth.upcomingCount} upcoming
            </span>
            <span>·</span>
            <span className="text-amber-600 dark:text-amber-400">
              {globalEval.retentionHealth.dueTodayCount} due
            </span>
            <span>·</span>
            <span className="text-rose-600 dark:text-rose-400">
              {globalEval.retentionHealth.overdueCount} overdue
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">On-schedule learned topics</p>
        </div>
      </div>

      {/* 4. Study Streak & Revisions */}
      <Link
        to="/bookmarks"
        className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift block"
      >
        <MetricWatermark icon={Flame} colorClassName="text-amber-500" />
        <div className="relative z-10">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Streak &amp; Saved</span>
            <Flame
              className={`h-4 w-4 transition-transform group-hover:scale-110 ${
                streakDays > 0 ? 'text-amber-500' : 'text-muted'
              }`}
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-bold tracking-tight text-ink">{streakDays}</p>
            <span className="text-xs font-medium text-muted">{streakDays === 1 ? 'day' : 'days'} streak</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
            <span>
              {totalRevisions} {totalRevisions === 1 ? 'revision' : 'revisions'} · {totalBookmarks} pinned
            </span>
          </div>
          <p className="mt-1 text-xs font-medium text-accent group-hover:underline">View bookmarks &rarr;</p>
        </div>
      </Link>
    </section>
  );
}
