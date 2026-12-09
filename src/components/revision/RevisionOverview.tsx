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
import { MetricWatermark, RankWatermark } from '@/components/ui/CardWatermark';
import {
  DASHBOARD_CARD_SURFACE_CLASSES,
  DashboardCardFooter,
} from '@/components/dashboard/DashboardCardPrimitives';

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
        <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <MetricWatermark icon={Brain} variant="revision" colorClassName="text-rose-500" />
          <div className="relative z-10">
            <div className="mb-3 flex items-center justify-between text-muted">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Revisions</span>
              <Brain className="h-4 w-4 text-accent" />
            </div>
            <p className="text-3xl font-bold tracking-tight text-ink">{totalRevisions}</p>
            <p className="mt-1 text-xs text-muted">Sessions completed</p>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <MetricWatermark icon={BookCheck} variant="revision" colorClassName="text-emerald-500" />
          <div className="relative z-10">
            <div className="mb-3 flex items-center justify-between text-muted">
              <span className="text-xs font-semibold uppercase tracking-wider">Topics Revised</span>
              <BookCheck className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="text-3xl font-bold tracking-tight text-ink">{uniqueTopicsRevised}</p>
            <p className="mt-1 text-xs text-muted">Unique notes revised</p>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <MetricWatermark icon={CalendarCheck} variant="revision" colorClassName="text-sky-500" />
          <div className="relative z-10">
            <div className="mb-3 flex items-center justify-between text-muted">
              <span className="text-xs font-semibold uppercase tracking-wider">Today</span>
              <CalendarCheck className="h-4 w-4 text-sky-500" />
            </div>
            <p className="text-3xl font-bold tracking-tight text-ink">{revisionsToday}</p>
            <p className="mt-1 text-xs text-muted">Revisions completed today</p>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-accent/40">
          <MetricWatermark icon={TrendingUp} variant="revision" colorClassName="text-purple-500" />
          <div className="relative z-10">
            <div className="mb-3 flex items-center justify-between text-muted">
              <span className="text-xs font-semibold uppercase tracking-wider">This Week</span>
              <TrendingUp className="h-4 w-4 text-purple-500" />
            </div>
            <p className="text-3xl font-bold tracking-tight text-ink">{revisionsThisWeek}</p>
            <p className="mt-1 text-xs text-muted">Revisions past 7 days</p>
          </div>
        </div>
      </div>

      {/* Most Revised Topics */}
      {(() => {
        const rankedTopics = mostRevised
          .map((item, index) => ({
            item,
            topic: getNoteBySlug(item.slug),
            rank: index + 1,
          }))
          .filter(
            (entry): entry is { item: (typeof mostRevised)[number]; topic: NonNullable<ReturnType<typeof getNoteBySlug>>; rank: number } =>
              Boolean(entry.topic)
          );

        if (rankedTopics.length === 0) return null;

        const isSingleFeatured = rankedTopics.length === 1;
        const gridColsClass =
          rankedTopics.length === 1
            ? 'grid-cols-1'
            : rankedTopics.length === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3';

        return (
          <div className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5">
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

            <div className={`grid gap-4 sm:gap-5 ${gridColsClass}`}>
              {rankedTopics.map(({ item, topic, rank }) => {
                const isMastered = item.count >= 5;
                const isProficient = item.count >= 3;

                const rankLabel = isMastered
                  ? `Rank #${rank} Master`
                  : isProficient
                    ? `Rank #${rank} Expert`
                    : `Rank #${rank}`;

                return (
                  <Link
                    key={item.slug}
                    to={`/notes/${item.slug}`}
                    className={`${DASHBOARD_CARD_SURFACE_CLASSES} border-line/90`}
                  >
                    <RankWatermark rank={rank} />

                    <div className="relative z-10 flex-1">
                      {isSingleFeatured ? (
                        <>
                          {/* Featured Row 1: Rank badge left, Learning & Revision badges right */}
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <CrownRankBadge3D rank={rank} label={rankLabel} size="sm" />
                            <LearningStatusBadges
                              isLearned={item.count > 0}
                              revisionCount={item.count}
                            />
                          </div>

                          {/* Featured Row 2: Category badge */}
                          <div className="mt-3">
                            <CategoryBadge category={topic.meta.category} />
                          </div>
                        </>
                      ) : (
                        <>
                          {/* Multi-column Row 1: Rank badge & Category badge */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <CrownRankBadge3D rank={rank} label={rankLabel} size="sm" />
                            <CategoryBadge category={topic.meta.category} />
                          </div>

                          {/* Multi-column Row 2: Learning & Revision badges */}
                          <div className="mt-3">
                            <LearningStatusBadges
                              isLearned={item.count > 0}
                              revisionCount={item.count}
                            />
                          </div>
                        </>
                      )}

                      <h4
                        className={`mt-3.5 font-semibold leading-snug text-ink transition-colors group-hover:text-accent ${
                          isSingleFeatured ? 'text-base sm:text-lg' : 'text-base'
                        }`}
                      >
                        {topic.meta.title}
                      </h4>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted sm:text-sm">
                        {topic.meta.description}
                      </p>
                    </div>

                    {item.lastRevisedAt && (
                      <DashboardCardFooter className="text-[11px] sm:text-xs">
                        <span>Last revised: {formatRelativeTime(item.lastRevisedAt)}</span>
                        <span className="shrink-0 font-medium text-accent/80 group-hover:text-accent">
                          {topic.meta.readingTime} min read
                        </span>
                      </DashboardCardFooter>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })()}
    </section>
  );
}
