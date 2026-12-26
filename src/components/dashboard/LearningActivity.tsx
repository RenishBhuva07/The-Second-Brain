import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Brain,
  Calendar,
  CheckCircle2,
  EyeOff,
  X,
} from 'lucide-react';
import { getCategory } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import {
  useLearningActivity,
  type UseLearningActivityResult,
} from '@/hooks/useLearningActivity';
import { formatDateTime } from '@/lib/format';
import { formatLocalDateKey, type LocalDateKey } from '@/lib/dateUtils';
import type {
  ActivityCalendarData,
  ActivityDaySummary,
  ActivityPeriodSelection,
  VisibleCalendarSlice,
} from '@/lib/learningActivity';
import { LearningActivityHeatmap } from './LearningActivityHeatmap';
import { NeuralFlameWatermark } from './NeuralFlameWatermark';
import { Skeleton } from '@/components/ui/Skeleton';

const SHORT_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
};

function formatRangeSummaryLabel(
  calendar: ActivityCalendarData,
  period: ActivityPeriodSelection
): string {
  if (period === 'rolling_12m') {
    if (!calendar.isInitialDisplayWindow && calendar.isFullTwelveMonthWindow) {
      return 'in the last 12 months';
    }
    return `from ${formatLocalDateKey(calendar.startDateKey, SHORT_DATE_FORMAT)} to ${formatLocalDateKey(
      calendar.endDateKey,
      SHORT_DATE_FORMAT
    )}`;
  }

  const yearStart = `${period}-01-01`;
  if (calendar.startDateKey > yearStart) {
    return `from ${formatLocalDateKey(calendar.startDateKey, SHORT_DATE_FORMAT)} to ${formatLocalDateKey(
      calendar.endDateKey,
      SHORT_DATE_FORMAT
    )}`;
  }

  return `in ${period}`;
}

interface LearningActivityProps {
  activity?: UseLearningActivityResult;
}

export function LearningActivity({ activity }: LearningActivityProps = {}) {
  const { getNoteById, getNoteBySlug } = useNotes();
  const fallbackActivity = useLearningActivity({ autoHydrate: !activity });
  const { calendar, period, setPeriod, loading } = activity ?? fallbackActivity;
  const [selectedDateKey, setSelectedDateKey] = useState<LocalDateKey | null>(null);
  const [visibleSlice, setVisibleSlice] = useState<VisibleCalendarSlice | null>(null);

  // Locate selected day summary in current calendar window
  let selectedDay: ActivityDaySummary | null = null;
  if (selectedDateKey) {
    for (const week of calendar.weeks) {
      const match = week.find((d) => d?.dateKey === selectedDateKey);
      if (match) {
        selectedDay = match;
        break;
      }
    }
  }

  // Close day details panel on Escape
  useEffect(() => {
    if (!selectedDateKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDateKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDateKey]);

  const handleSelectDate = (day: ActivityDaySummary) => {
    if (day.isFuture) return;
    setSelectedDateKey((prev) => (prev === day.dateKey ? null : day.dateKey));
  };

  const handlePeriodChange = (next: ActivityPeriodSelection) => {
    setPeriod(next);
    setSelectedDateKey(null);
  };

  return (
    <section
      aria-labelledby="learning-activity-heading"
      className="relative overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6"
    >
      <NeuralFlameWatermark />

      <div className="relative z-10">
        {/* Header & Period Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 id="learning-activity-heading" className="text-xl font-bold text-ink">
              Learning Activity
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            <strong className="font-semibold text-ink">{calendar.totalActivities}</strong>{' '}
            learning {calendar.totalActivities === 1 ? 'activity' : 'activities'} across{' '}
            <strong className="font-semibold text-ink">{calendar.activeDays}</strong>{' '}
            active {calendar.activeDays === 1 ? 'day' : 'days'}{' '}
            {formatRangeSummaryLabel(calendar, period)}
            {visibleSlice?.isTruncated && (
              <span>
                {' '}
                (showing{' '}
                {formatLocalDateKey(visibleSlice.visibleStartDateKey, {
                  month: 'short',
                  year: 'numeric',
                })}{' '}
                –{' '}
                {formatLocalDateKey(visibleSlice.visibleEndDateKey, {
                  month: 'short',
                  year: 'numeric',
                })}
                )
              </span>
            )}
          </p>
        </div>

        {/* Year / Period Selector */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0" role="group" aria-label="Activity timeframe">
          <button
            type="button"
            onClick={() => handlePeriodChange('rolling_12m')}
            aria-pressed={period === 'rolling_12m'}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              period === 'rolling_12m'
                ? 'bg-accent text-canvas shadow-soft'
                : 'border border-line bg-surface-2/70 text-muted hover:border-accent/40 hover:text-ink'
            }`}
          >
            12 Months
          </button>
          {calendar.availableYears.map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => handlePeriodChange(year)}
              aria-pressed={period === year}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                period === year
                  ? 'bg-accent text-canvas shadow-soft'
                  : 'border border-line bg-surface-2/70 text-muted hover:border-accent/40 hover:text-ink'
              }`}
            >
              {year}
            </button>
          ))}
        </div>
      </div>

      {/* Heatmap Body */}
      <div className="mt-5">
        {loading && calendar.totalActivities === 0 ? (
          <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading learning activity">
            <span className="sr-only">Loading learning activity</span>
            <Skeleton className="h-32 rounded-2xl bg-surface-2/60" />
          </div>
        ) : (
          <LearningActivityHeatmap
            calendar={calendar}
            selectedDateKey={selectedDateKey}
            onSelectDate={handleSelectDate}
            onVisibleRangeChange={setVisibleSlice}
          />
        )}
      </div>

      {/* Lightweight Selected Date Details Panel */}
      {selectedDay && (
        <div
          role="region"
          aria-label={`Activity details for ${formatLocalDateKey(selectedDay.dateKey)}`}
          className="mt-4 rounded-2xl border border-line bg-canvas/70 p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-accent shrink-0" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold text-ink">
                  {formatLocalDateKey(selectedDay.dateKey)}
                </h3>
                <p className="text-xs text-muted">
                  {selectedDay.isHistoryUnavailable
                    ? `Reading history was not tracked prior to ${formatLocalDateKey(
                        calendar.readingTrackingStartedAt,
                        { month: 'short', day: 'numeric', year: 'numeric' }
                      )}.`
                    : selectedDay.totalActivities === 0
                      ? 'No recorded reading or revision activity on this date.'
                      : `${selectedDay.readingCount} reading · ${selectedDay.revisionCount} revision${
                          selectedDay.completionCount > 0
                            ? ` · ${selectedDay.completionCount} completed`
                            : ''
                        }`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedDateKey(null)}
              aria-label="Close activity details"
              className="rounded-lg p-1 text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {selectedDay.items.length > 0 && (
            <ul className="mt-3 space-y-2 border-t border-line/70 pt-3">
              {selectedDay.items.map((item) => {
                const resolvedNote =
                  getNoteById(item.noteId) ?? getNoteBySlug(item.slug);
                const isAvailable = Boolean(resolvedNote && !resolvedNote.meta.isArchived);
                const category = resolvedNote
                  ? getCategory(resolvedNote.meta.category)
                  : undefined;

                const kindBadge =
                  item.kind === 'revision'
                    ? {
                        label: 'Revision',
                        icon: Brain,
                        className: 'bg-accent/12 text-accent',
                      }
                    : item.kind === 'completion'
                      ? {
                          label: item.wasAlsoRead ? 'Read & Completed' : 'Completed',
                          icon: CheckCircle2,
                          className: 'bg-success/12 text-success',
                        }
                      : {
                          label: 'Read Session',
                          icon: BookOpen,
                          className: 'bg-surface-2 text-ink',
                        };

                const KindIcon = kindBadge.icon;

                if (!isAvailable || !resolvedNote) {
                  return (
                    <li
                      key={`${item.kind}-${item.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-line bg-surface-2/50 px-3 py-2.5 opacity-80"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${kindBadge.className}`}
                        >
                          <KindIcon className="h-3 w-3" aria-hidden="true" />
                          <span>{kindBadge.label}</span>
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-muted">
                            {item.noteTitle ?? 'Deleted or unavailable note'}
                          </p>
                          <p className="text-[11px] text-muted">
                            {formatDateTime(item.occurredAt)}
                          </p>
                        </div>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-muted border border-line">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        <span>Unavailable</span>
                      </span>
                    </li>
                  );
                }

                return (
                  <li key={`${item.kind}-${item.id}`}>
                    <Link
                      to={`/notes/${resolvedNote.meta.slug}`}
                      className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 transition hover:border-accent/40"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${kindBadge.className}`}
                        >
                          <KindIcon className="h-3 w-3" aria-hidden="true" />
                          <span>{kindBadge.label}</span>
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-ink transition-colors group-hover:text-accent">
                            {resolvedNote.meta.title}
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            {category?.title ?? resolvedNote.meta.category} ·{' '}
                            {formatDateTime(item.occurredAt)}
                            {item.remarks ? ` · "${item.remarks}"` : ''}
                          </p>
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      </div>
    </section>
  );
}
