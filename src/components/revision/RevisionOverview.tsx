import { Link } from 'react-router-dom';
import {
  Brain,
  BookCheck,
  CalendarCheck,
  TrendingUp,
  Flame,
} from 'lucide-react';
import type { RevisionOverviewStats } from '@/types/revision';
import { useNotes } from '@/context/NotesContext';
import { formatRelativeTime } from '@/lib/format';
import {
  CrownRankBadge3D,
  MasteredConceptsBadge,
} from '@/components/ui/RichBadge';
import { LearningStatusBadges } from '@/components/ui/LearningStatusBadge';
import { CategoryBadge } from '@/components/ui/CategoryBadge';
import { RankWatermark } from '@/components/ui/CardWatermark';

interface RevisionOverviewProps {
  stats: RevisionOverviewStats;
}

export function RevisionOverview({ stats }: RevisionOverviewProps) {
  const { getNoteBySlug } = useNotes();
  const { totalRevisions, uniqueTopicsRevised, revisionsToday, revisionsThisWeek, mostRevised } =
    stats;

  return (
    <section aria-labelledby="revision-overview-heading" className="mt-12">
      <div className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Brain className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="revision-overview-heading" className="text-xl font-bold text-ink">
              Revision Tracker
            </h2>
          </div>
        </div>
        <span className="text-xs font-medium text-muted">
          Revision &amp; retention progress
        </span>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <div className="mb-3 flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Revisions</span>
            <Brain className="h-4 w-4 text-accent" />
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
          <p className="mt-1 text-xs text-muted">Unique notes revised</p>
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
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
                <Flame className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-ink">Most Revised Topics</h3>
                <p className="text-xs text-muted">Concepts with highest revision cadence</p>
              </div>
            </div>
            {/* 3D Strip Ribbon Highlight Badge */}
            <MasteredConceptsBadge />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {mostRevised.map((item, index) => {
              const topic = getNoteBySlug(item.slug);
              if (!topic) return null;

              const rank = index + 1;
              const isMastered = item.count >= 5;
              const isProficient = item.count >= 3;

              const rankLabel =
                isMastered
                  ? `Rank #${rank} Master`
                  : isProficient
                  ? `Rank #${rank} Expert`
                  : `Rank #${rank}`;

              return (
                <Link
                  key={item.slug}
                  to={`/notes/${item.slug}`}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line/90 bg-surface p-5 shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift"
                >
                  <RankWatermark rank={rank} />

                  <div className="relative z-10">
                    {/* Top Row: 3D Crown Rank Badge & Category Badge */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CrownRankBadge3D rank={rank} label={rankLabel} size="sm" />
                      <CategoryBadge category={topic.meta.category} />
                    </div>

                    {/* Learning Status Row */}
                    <div className="mt-2.5">
                      <LearningStatusBadges
                        isLearned={item.count > 0}
                        revisionCount={item.count}
                      />
                    </div>

                    <p className="mt-2 font-semibold text-ink transition-colors group-hover:text-accent line-clamp-1">
                      {topic.meta.title}
                    </p>
                    <p className="mt-1.5 line-clamp-2 text-xs text-muted leading-relaxed">
                      {topic.meta.description}
                    </p>
                  </div>

                  {item.lastRevisedAt && (
                    <div className="relative z-10 mt-4 flex items-center justify-between border-t border-line/60 pt-2.5 text-[11px] text-muted">
                      <span>Last revised: {formatRelativeTime(item.lastRevisedAt)}</span>
                      <span className="font-medium text-accent/80 group-hover:text-accent">
                        {topic.meta.readingTime} min read
                      </span>
                    </div>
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
