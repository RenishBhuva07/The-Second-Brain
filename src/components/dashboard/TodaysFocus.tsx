import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Brain,
  CalendarCheck,
  CheckCircle2,
  Compass,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react';
import { getCategory } from '@/data/categories';
import { useTodaysFocus } from '@/hooks/useTodaysFocus';
import type { TodaysFocusItem } from '@/lib/todaysFocus';

function getTierBadge(item: TodaysFocusItem) {
  switch (item.tier) {
    case 'overdue_revision':
      return {
        label: item.reasonLabel,
        icon: AlertCircle,
        className: 'bg-danger/10 text-danger',
      };
    case 'due_today_revision':
      return {
        label: 'Due today',
        icon: CalendarCheck,
        className: 'bg-warning/15 text-warning',
      };
    case 'unfinished_reading':
      return {
        label: `Unfinished · ${Math.round(item.readingProgress * 100)}%`,
        icon: BookOpen,
        className: 'bg-accent/12 text-accent',
      };
    case 'ready_to_learn':
      return {
        label: 'Ready to Learn',
        icon: Sparkles,
        className: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
      };
    case 'connected_unread':
    case 'library_unread':
      return {
        label: 'Recommended',
        icon: Sparkles,
        className: 'bg-surface-2 text-muted',
      };
  }
}

export function TodaysFocus() {
  const { plan, loading, error, pendingRevisionNoteIds, markFocusItemRevised } =
    useTodaysFocus();

  const { items, completedToday, primaryActionItem, subtitle, status, summary } = plan;

  return (
    <section
      aria-labelledby="todays-focus-heading"
      className="mt-8 rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 id="todays-focus-heading" className="text-lg font-bold tracking-tight text-ink">
              Today&apos;s Focus
            </h2>
            {!loading && !error && (summary.overdueCount + summary.dueTodayCount > 0 || summary.completedTodayCount > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {summary.overdueCount + summary.dueTodayCount > 0 && (
                  <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-semibold text-warning">
                    {summary.overdueCount + summary.dueTodayCount}{' '}
                    {summary.overdueCount + summary.dueTodayCount === 1 ? 'revision' : 'revisions'} due
                  </span>
                )}
                {summary.completedTodayCount > 0 && (
                  <span className="rounded-full bg-success/12 px-2.5 py-0.5 text-[11px] font-semibold text-success">
                    {summary.completedTodayCount} done today
                  </span>
                )}
              </div>
            )}
          </div>
          <p className="mt-1 text-xs text-muted sm:text-sm">
            {loading ? 'Preparing your daily learning priorities...' : error ? 'Could not prepare daily focus.' : subtitle}
          </p>
        </div>

        {/* Contextual Primary Action */}
        {!loading && !error && (
          <div className="shrink-0">
            {primaryActionItem ? (
              <Link
                to={`/notes/${primaryActionItem.note.meta.slug}`}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-canvas shadow-soft transition hover:opacity-90 active:scale-95 sm:text-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Start Learning</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Link
                to="/notes"
                className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-accent/40 hover:text-accent"
              >
                <span>Explore Library</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2" aria-busy="true">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-2xl border border-line/70 bg-surface-2/60"
            />
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2.5 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty Library State */}
      {!loading && !error && status === 'empty' && (
        <div className="mt-4 rounded-2xl border border-dashed border-line bg-surface-2/40 px-4 py-5 text-center">
          <p className="text-sm font-semibold text-ink">No notes in your library yet</p>
          <p className="mt-1 text-xs text-muted">
            Create or restore a note to populate Today&apos;s Focus automatically.
          </p>
        </div>
      )}

      {/* Caught-Up State */}
      {!loading && !error && status === 'caught_up' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/25 bg-success/[0.06] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-ink">You&apos;re all caught up for today.</p>
              <p className="text-xs text-muted">
                No revisions are due today and all recent notes are complete.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Active Focus Items */}
      {!loading && !error && items.length > 0 && (
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {items.map((item) => {
            const category = getCategory(item.note.meta.category);
            const badge = getTierBadge(item);
            const BadgeIcon = badge.icon;
            const isRevision =
              item.tier === 'overdue_revision' || item.tier === 'due_today_revision';
            const isPending = pendingRevisionNoteIds.has(item.noteId);

            return (
              <li
                key={item.noteId}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-line bg-canvas/50 px-3.5 py-3 transition hover:border-accent/40 hover:bg-surface"
              >
                <Link
                  to={`/notes/${item.note.meta.slug}`}
                  className="min-w-0 flex-1 focus:outline-none"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                    >
                      <BadgeIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{badge.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted truncate">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: category?.accent ?? 'rgb(var(--color-accent))' }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{category?.title ?? item.note.meta.category}</span>
                    </span>
                  </div>

                  <p className="mt-1.5 truncate text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                    {item.note.meta.title}
                  </p>

                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {isRevision && item.readingState === 'in_progress'
                      ? `${Math.round(item.readingProgress * 100)}% read · ${item.note.meta.readingTime} min`
                      : item.tier === 'connected_unread' || item.tier === 'library_unread'
                        ? `${item.reasonLabel} · ${item.note.meta.readingTime} min read`
                        : `${item.note.meta.readingTime} min read`}
                  </p>
                </Link>

                <div className="flex shrink-0 items-center gap-1.5">
                  {isRevision && (
                    <button
                      type="button"
                      onClick={() => void markFocusItemRevised(item.note)}
                      disabled={isPending}
                      aria-label={`Mark ${item.note.meta.title} as revised`}
                      title="Mark as revised"
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-accent hover:text-accent active:scale-95 disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      {isPending ? (
                        <Loader2 className="h-3 w-3 animate-spin text-accent" aria-hidden="true" />
                      ) : (
                        <Brain className="h-3 w-3 text-accent" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">{isPending ? 'Saving' : 'Revise'}</span>
                    </button>
                  )}
                  <Link
                    to={`/notes/${item.note.meta.slug}`}
                    aria-label={`Open ${item.note.meta.title}`}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-accent"
                  >
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Completed Today Strip */}
      {!loading && !error && completedToday.length > 0 && (
        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            Completed today:
          </span>
          {completedToday.slice(0, 4).map((done) => (
            <Link
              key={done.noteId}
              to={`/notes/${done.note.meta.slug}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 text-[11px] font-medium text-ink transition hover:border-accent/40 hover:text-accent"
            >
              <span className="max-w-[160px] truncate">{done.note.meta.title}</span>
            </Link>
          ))}
          {completedToday.length > 4 && (
            <span className="text-[11px] text-muted">+{completedToday.length - 4} more</span>
          )}
        </div>
      )}
    </section>
  );
}
