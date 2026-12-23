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
    <section aria-label="Learning momentum and library stats" className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
      {/* 1. Knowledge Coverage */}
      <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-3.5 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift sm:p-5">
        <MetricWatermark icon={Library} colorClassName="text-accent" />
        <div className="relative z-10 flex h-full flex-col">
          <div className="flex min-h-[2rem] items-start justify-between gap-2 text-muted sm:min-h-0 sm:items-center">
            <span className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted sm:text-xs sm:tracking-wider">Library Coverage</span>
            <Library className="h-4 w-4 shrink-0 text-accent transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 sm:gap-2">
            <p className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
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
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] leading-snug text-muted sm:text-xs">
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
      <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-3.5 shadow-soft transition-all hover:border-emerald-500/40 hover:shadow-lift sm:p-5">
        <MetricWatermark icon={Sparkles} colorClassName="text-emerald-500" />
        <div className="relative z-10 flex h-full flex-col">
          <div className="flex min-h-[2rem] items-start justify-between gap-2 text-muted sm:min-h-0 sm:items-center">
            <span className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted sm:text-xs sm:tracking-wider">Library Learning</span>
            <Sparkles className="h-4 w-4 shrink-0 text-emerald-500 transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 sm:gap-2">
            <p className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 sm:text-3xl">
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
          <p className="mt-2 text-[11px] leading-snug text-muted tabular-nums sm:text-xs">
            {isBusy
              ? 'Syncing learning states…'
              : `${globalEval.learnedCount} learned · ${globalEval.revisionCoveragePercent}% revised`}
          </p>
        </div>
      </div>

      {/* 3. Schedule Adherence */}
      <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-3.5 shadow-soft transition-all hover:border-purple-500/40 hover:shadow-lift sm:p-5">
        <MetricWatermark icon={Brain} colorClassName="text-purple-500" />
        <div className="relative z-10 flex h-full flex-col">
          <div className="flex min-h-[2rem] items-start justify-between gap-2 text-muted sm:min-h-0 sm:items-center">
            <span className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted sm:text-xs sm:tracking-wider">Schedule Adherence</span>
            <Brain className="h-4 w-4 shrink-0 text-purple-500 transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 sm:gap-2">
            <p className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {isBusy || showUnavailableError
                ? '—'
                : globalEval.retentionHealth.retentionHealthPercent === null
                  ? 'N/A'
                  : `${globalEval.retentionHealth.retentionHealthPercent}%`}
            </p>
            <span className="shrink-0 rounded-full bg-purple-500/10 px-2 py-0.5 text-[10px] font-semibold text-purple-600 dark:text-purple-400">
              Retention
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-snug text-muted tabular-nums sm:text-xs">
            <span className="whitespace-nowrap text-emerald-600 dark:text-emerald-400">
              {globalEval.retentionHealth.upcomingCount} upcoming
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap text-amber-600 dark:text-amber-400">
              {globalEval.retentionHealth.dueTodayCount} due
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap text-rose-600 dark:text-rose-400">
              {globalEval.retentionHealth.overdueCount} overdue
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-muted sm:text-xs">On-schedule learned topics</p>
        </div>
      </div>

      {/* 4. Study Streak & Revisions */}
      <Link
        to="/bookmarks"
        className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-3.5 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift sm:p-5"
      >
        <MetricWatermark icon={Flame} colorClassName="text-amber-500" />
        <div className="relative z-10 flex h-full flex-col">
          <div className="flex min-h-[2rem] items-start justify-between gap-2 text-muted sm:min-h-0 sm:items-center">
            <span className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted sm:text-xs sm:tracking-wider">Streak &amp; Saved</span>
            <Flame
              className={`h-4 w-4 shrink-0 transition-transform group-hover:scale-110 ${
                streakDays > 0 ? 'text-amber-500' : 'text-muted'
              }`}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 sm:gap-2">
            <p className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{streakDays}</p>
            <span className="whitespace-nowrap text-xs font-medium text-muted">{streakDays === 1 ? 'day' : 'days'} streak</span>
          </div>
          <div className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-muted sm:items-center sm:text-xs">
            <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500 sm:mt-0" />
            <span>
              {totalRevisions} {totalRevisions === 1 ? 'revision' : 'revisions'} · {totalBookmarks} pinned
            </span>
          </div>
          <p className="mt-1 text-[11px] font-medium leading-snug text-accent group-hover:underline sm:text-xs">View bookmarks &rarr;</p>
        </div>
      </Link>
    </section>
  );
}
