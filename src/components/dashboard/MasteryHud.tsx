import { Link } from 'react-router-dom';
import { Bookmark, Brain, Flame, Library, Sparkles, TrendingUp } from 'lucide-react';
import { MetricWatermark } from '@/components/ui/CardWatermark';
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
  const { retentionHealthScore, streakDays, masteredCount } = retentionMetrics;
  const showUnavailableError = Boolean(!isProgressLoading && progressSyncError && !hasProgressFallback);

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
                isProgressLoading ? 'animate-pulse opacity-40' : ''
              }`}
              style={{ width: `${isProgressLoading || showUnavailableError ? 0 : overallPercent}%` }}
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

      {/* 2. Retention Health */}
      <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift">
        <MetricWatermark icon={Brain} colorClassName="text-sky-500" />
        <div className="relative z-10">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Retention Health</span>
            <Brain className="h-4 w-4 text-sky-500 transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-bold tracking-tight text-ink">{retentionHealthScore}%</p>
            <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400">
              Revision
            </span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span>
              {masteredCount} {masteredCount === 1 ? 'concept' : 'concepts'} mastered
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">Based on spaced repetition cadence</p>
        </div>
      </div>

      {/* 3. Study Streak */}
      <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift">
        <MetricWatermark icon={Flame} colorClassName="text-amber-500" />
        <div className="relative z-10">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Study Streak</span>
            <Flame
              className={`h-4 w-4 transition-transform group-hover:scale-110 ${
                streakDays > 0 ? 'text-amber-500' : 'text-muted'
              }`}
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-bold tracking-tight text-ink">{streakDays}</p>
            <span className="text-xs font-medium text-muted">{streakDays === 1 ? 'day' : 'days'}</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
            <span>{streakDays > 0 ? 'Consistent learner' : 'Start your streak today'}</span>
          </div>
          <p className="mt-1 text-xs text-muted">Recorded reading &amp; revision activity</p>
        </div>
      </div>

      {/* 4. Bookmarks & Knowledge Bank */}
      <Link
        to="/bookmarks"
        className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift block"
      >
        <MetricWatermark icon={Bookmark} colorClassName="text-purple-500" />
        <div className="relative z-10">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">Saved Notes</span>
            <Bookmark className="h-4 w-4 text-purple-500 transition-transform group-hover:scale-110" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-bold tracking-tight text-ink">{totalBookmarks}</p>
            <span className="text-xs font-medium text-muted">pinned</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
            <span>{totalRevisions} total revision {totalRevisions === 1 ? 'session' : 'sessions'}</span>
          </div>
          <p className="mt-1 text-xs font-medium text-accent group-hover:underline">View bookmarks &rarr;</p>
        </div>
      </Link>
    </section>
  );
}
