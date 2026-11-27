import { Link } from 'react-router-dom';
import {
  RotateCcw,
  BookCheck,
  CalendarCheck,
  TrendingUp,
  Sparkles,
  ArrowRight,
  Flame,
} from 'lucide-react';
import type { RevisionOverviewStats } from '@/types/revision';
import { libraryTopics } from '@/lib/contentRegistry';
import { formatRelativeTime } from '@/lib/format';

interface RevisionOverviewProps {
  stats: RevisionOverviewStats;
}

const topicsMap = new Map(libraryTopics.map((t) => [t.meta.slug, t]));

export function RevisionOverview({ stats }: RevisionOverviewProps) {
  const { totalRevisions, uniqueTopicsRevised, revisionsToday, revisionsThisWeek, mostRevised } =
    stats;

  return (
    <section aria-labelledby="revision-overview-heading" className="mt-12">
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="revision-overview-heading" className="text-xl font-bold text-ink">
              Revision Tracker
            </h2>
          </div>
        </div>
        <span className="text-xs font-medium text-muted">
          Active recall &amp; retention progress
        </span>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <div className="mb-3 flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Revisions</span>
            <RotateCcw className="h-4 w-4 text-accent" />
          </div>
          <p className="text-3xl font-bold tracking-tight text-ink">{totalRevisions}</p>
          <p className="mt-1 text-xs text-muted">Sessions completed</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <div className="mb-3 flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Topics Revised</span>
            <BookCheck className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="text-3xl font-bold tracking-tight text-ink">{uniqueTopicsRevised}</p>
          <p className="mt-1 text-xs text-muted">Unique notes reviewed</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <div className="mb-3 flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Today</span>
            <CalendarCheck className="h-4 w-4 text-sky-500" />
          </div>
          <p className="text-3xl font-bold tracking-tight text-ink">{revisionsToday}</p>
          <p className="mt-1 text-xs text-muted">Revisions completed today</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <div className="mb-3 flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">This Week</span>
            <TrendingUp className="h-4 w-4 text-purple-500" />
          </div>
          <p className="text-3xl font-bold tracking-tight text-ink">{revisionsThisWeek}</p>
          <p className="mt-1 text-xs text-muted">Revisions past 7 days</p>
        </div>
      </div>

      {/* Most Revised Topics */}
      {mostRevised.length > 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-5 shadow-soft">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-semibold text-ink">Most Revised Topics</h3>
            </div>
            <span className="text-xs text-muted">Top mastered concepts</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mostRevised.map((item, index) => {
              const topic = topicsMap.get(item.slug);
              if (!topic) return null;

              return (
                <Link
                  key={item.slug}
                  to={`/notes/${item.slug}`}
                  className="group flex flex-col justify-between rounded-xl border border-line bg-surface-2 p-3.5 transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:bg-surface hover:shadow-soft"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Rank #{index + 1}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-accent/10 px-2 py-0.5 text-xs font-bold text-accent">
                        <RotateCcw className="h-3 w-3" />
                        {item.count} {item.count === 1 ? 'revision' : 'revisions'}
                      </span>
                    </div>
                    <p className="mt-2 font-semibold text-ink group-hover:text-accent transition-colors line-clamp-1">
                      {topic.meta.title}
                    </p>
                    <p className="mt-1 line-clamp-1 text-xs text-muted">
                      {topic.meta.description}
                    </p>
                  </div>
                  {item.lastRevisedAt && (
                    <p className="mt-3 text-[11px] text-muted border-t border-line/60 pt-2">
                      Last revised: {formatRelativeTime(item.lastRevisedAt)}
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
