import { Brain, Flame, Library, Sparkles } from 'lucide-react';
import { MetricWatermark } from '@/components/ui/CardWatermark';
import { useCategoryEvaluation } from '@/hooks/useCategoryEvaluation';
import { formatLocalDateKey } from '@/lib/dateUtils';
import {
  computeNeuralStreak,
  type NeuralStreakDay,
  type NeuralStreakMetrics,
} from '@/lib/neuralStreak';
import type { LibraryReadingStats } from '@/lib/readingProgress';
import type { RetentionMetrics } from '@/types/revision';

interface MasteryHudProps {
  readingStats: LibraryReadingStats;
  retentionMetrics?: RetentionMetrics;
  neuralStreak?: NeuralStreakMetrics;
  isStreakLoading?: boolean;
  totalBookmarks?: number;
  totalRevisions?: number;
  isProgressLoading?: boolean;
  progressSyncError?: string | null;
  hasProgressFallback?: boolean;
  onRetryProgressSync?: () => void;
}

const WEEKDAY_FULL_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

function buildDayTooltip(day: NeuralStreakDay): string {
  const weekday = WEEKDAY_FULL_NAMES[day.weekdayIndex] ?? day.shortLabel;
  const formattedDate = formatLocalDateKey(day.date, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (day.isFuture) {
    return `${weekday}, ${formattedDate} · Upcoming`;
  }
  if (day.isToday) {
    return day.active
      ? `${weekday}, ${formattedDate} · Active today`
      : `${weekday}, ${formattedDate} · Today (not active yet)`;
  }
  return day.active
    ? `${weekday}, ${formattedDate} · Active`
    : `${weekday}, ${formattedDate} · No activity`;
}

export function MasteryHud({
  readingStats,
  retentionMetrics,
  neuralStreak: neuralStreakProp,
  isStreakLoading = false,
  isProgressLoading = false,
  progressSyncError = null,
  hasProgressFallback = true,
  onRetryProgressSync,
}: MasteryHudProps) {
  const { overallPercent, completedTopics, totalTopics } = readingStats;
  const neuralStreak =
    neuralStreakProp ??
    computeNeuralStreak({
      revisions: {},
      events: [],
    });
  const fallbackStreakDays = retentionMetrics?.streakDays ?? 0;
  const displayStreak = neuralStreakProp
    ? neuralStreak.currentStreak
    : fallbackStreakDays;
  const showPendingStreak =
    isStreakLoading && displayStreak === 0 && neuralStreak.totalActiveDays === 0;
  const { global: globalEval, isLoading: isEvaluationLoading } = useCategoryEvaluation();
  const isBusy = isProgressLoading || isEvaluationLoading;
  const showUnavailableError = Boolean(!isBusy && progressSyncError && !hasProgressFallback);

  const handleFocusLearningActivity = () => {
    if (typeof document === 'undefined') return;
    const target = document.getElementById('learning-activity-heading');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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

      {/* 4. Neural Streak */}
      <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-3.5 shadow-soft transition-all hover:border-amber-500/40 hover:shadow-lift sm:p-5">
        <MetricWatermark icon={Flame} colorClassName="text-amber-500" />
        <div className="relative z-10 flex h-full flex-col">
          <div className="flex min-h-[2rem] items-start justify-between gap-2 text-muted sm:min-h-0 sm:items-center">
            <span className="text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted sm:text-xs sm:tracking-wider">
              Neural Streak
            </span>
            <button
              type="button"
              onClick={handleFocusLearningActivity}
              title="View Learning Activity calendar"
              aria-label="Focus Learning Activity calendar"
              className="rounded-md p-0.5 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Flame
                className={`h-4 w-4 shrink-0 ${
                  displayStreak > 0 || neuralStreak.activeToday ? 'text-amber-500' : 'text-muted'
                }`}
              />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <p className="text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400 tabular-nums sm:text-3xl">
                {showPendingStreak ? '—' : displayStreak}
              </p>
              <span className="whitespace-nowrap text-xs font-medium text-muted">
                {displayStreak === 1 ? 'day' : 'days'} streak
              </span>
            </div>

            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                showPendingStreak
                  ? 'bg-surface-2 text-muted'
                  : neuralStreak.status === 'active_today'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : neuralStreak.status === 'continue_today'
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                      : 'bg-surface-2 text-muted'
              }`}
            >
              {showPendingStreak
                ? 'Syncing…'
                : neuralStreak.status === 'active_today'
                  ? 'Active today'
                  : neuralStreak.status === 'continue_today'
                    ? 'Continue today'
                    : 'Start today'}
            </span>
          </div>

          {/* Current calendar week (Sunday -> Saturday) */}
          <div
            role="list"
            aria-label="Current week learning activity"
            className="mt-2.5 grid grid-cols-7 gap-0.5 sm:gap-1"
          >
            {neuralStreak.currentWeekDays.map((day) => {
              const tooltip = buildDayTooltip(day);
              const flameClassName = day.active
                ? 'fill-amber-500 text-amber-600 dark:fill-amber-400 dark:text-amber-500'
                : day.isToday
                  ? 'fill-none text-amber-500 dark:text-amber-400'
                  : day.isFuture
                    ? 'fill-none text-muted/35'
                    : 'fill-none text-muted/65';

              return (
                <div
                  key={day.date}
                  role="listitem"
                  title={tooltip}
                  aria-label={tooltip}
                  className="flex min-w-0 flex-col items-center justify-center gap-0.5"
                >
                  <Flame
                    aria-hidden="true"
                    strokeWidth={2}
                    className={`h-4 w-4 shrink-0 sm:h-[18px] sm:w-[18px] ${flameClassName}`}
                  />
                  <span
                    className={`text-[10px] leading-none ${
                      day.isToday
                        ? 'font-bold text-amber-600 dark:text-amber-400'
                        : day.isFuture
                          ? 'font-medium text-muted/60'
                          : 'font-medium text-muted'
                    }`}
                  >
                    {day.shortLabel}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`h-0.5 w-3 rounded-full ${
                      day.isToday ? 'bg-amber-500 dark:bg-amber-400' : 'bg-transparent'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-[11px] leading-snug text-muted sm:text-xs">
            <span>Personal best</span>
            <span className="font-semibold text-ink tabular-nums">
              {showPendingStreak
                ? '—'
                : `${neuralStreak.longestStreak} ${
                    neuralStreak.longestStreak === 1 ? 'day' : 'days'
                  }`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
