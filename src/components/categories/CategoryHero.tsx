import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Clock,
  Code2,
  Bookmark,
  Sparkles,
  Star,
  ArrowRight,
  Shuffle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { Category, Topic } from '@/types/content';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useCategoryEvaluation } from '@/hooks/useCategoryEvaluation';
import { classifyReadingProgressState } from '@/lib/readingProgress';
import { formatRevisionCountLabel, type LearningStatusFilterValue } from '@/lib/learningStatus';
import {
  buildCategoryTaxonomy,
  computeCategoryMetrics,
  type CategoryTaxonomy,
} from '@/lib/classification';
import { CategoryVisualDispatcher } from './visuals/CategoryVisualDispatcher';
import { CategoryArtwork } from './artwork/CategoryArtwork';

interface CategoryHeroProps {
  category: Category;
  topics: Topic[];
  taxonomy?: CategoryTaxonomy;
  selectedSubcategory: string;
  onSelectSubcategory: (subcategory: string) => void;
  onSelectStatusFilter?: (filter: LearningStatusFilterValue) => void;
}

export function CategoryHero({
  category,
  topics,
  taxonomy: providedTaxonomy,
  selectedSubcategory,
  onSelectSubcategory,
  onSelectStatusFilter,
}: CategoryHeroProps) {
  const [depthExpanded, setDepthExpanded] = useState(false);
  const {
    isBookmarked,
    readingProgress,
    isProgressLoading,
    progressSyncError,
    hasProgressFallback,
    retryProgressSync,
  } = useUserData();
  const showUnavailableError = Boolean(progressSyncError && !hasProgressFallback);
  const { isFavorited } = useFavorites();
  const { bySlug, isLoading: isEvaluationLoading } = useCategoryEvaluation();

  const taxonomy = useMemo(
    () => providedTaxonomy ?? buildCategoryTaxonomy(category, topics),
    [providedTaxonomy, category, topics]
  );

  const activeTopics = taxonomy.allTopics;
  const stats = useMemo(() => computeCategoryMetrics(activeTopics), [activeTopics]);

  const categoryEval = bySlug.get(category.slug);
  const totalTopicsCount = categoryEval?.totalTopics ?? activeTopics.length;
  const completedCount = categoryEval?.readingCompletedCount ?? 0;
  const inProgressCount = categoryEval?.readingInProgressCount ?? 0;
  const progressPercent = categoryEval?.readingPercent ?? 0;
  const learnedCount = categoryEval?.learnedCount ?? 0;
  const learningPercent = categoryEval?.learningPercent ?? 0;
  const revisedCount = categoryEval?.revisedTopicsCount ?? 0;
  const revisionCoveragePercent = categoryEval?.revisionCoveragePercent ?? 0;
  const retentionHealth = categoryEval?.retentionHealth;
  const revisionDepth = categoryEval?.revisionDepth;

  // Calculate bookmarked topics in this category
  const bookmarkedCount = useMemo(() => {
    return activeTopics.filter((t) => isBookmarked(t.meta.slug)).length;
  }, [activeTopics, isBookmarked]);

  // Calculate favorited topics in this category
  const favoritedCount = useMemo(() => {
    return activeTopics.filter((t) => isFavorited(t.meta.slug)).length;
  }, [activeTopics, isFavorited]);

  // Next topic to read: first in-progress topic, else first not-started topic, else first topic
  const nextTopic = useMemo(() => {
    if (activeTopics.length === 0) return undefined;
    const inProgress = activeTopics.find(
      (t) => classifyReadingProgressState(readingProgress[t.meta.slug]) === 'in_progress'
    );
    if (inProgress) return inProgress;
    const notStarted = activeTopics.find(
      (t) => classifyReadingProgressState(readingProgress[t.meta.slug]) === 'not_started'
    );
    return notStarted ?? activeTopics[0];
  }, [activeTopics, readingProgress]);

  // Random topic for shuffle
  const randomTopic = useMemo(() => {
    if (activeTopics.length === 0) return undefined;
    const randomIndex = Math.floor(Math.random() * activeTopics.length);
    return activeTopics[randomIndex];
  }, [activeTopics]);

  return (
    <header className="relative mb-12 overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-soft transition-all duration-300 sm:p-8">
      {/* Ambient background glow & technical grid pattern */}
      <div
        className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full blur-3xl opacity-20"
        style={{ backgroundColor: category.accent }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full blur-3xl opacity-15"
        style={{ backgroundColor: category.accent }}
        aria-hidden="true"
      />
      <CategoryArtwork category={category.slug} variant="hero" accent={category.accent} />

      <div className="relative z-10 grid gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left Column: Editorial & Telemetry (7 columns) */}
        <div className="flex min-w-0 flex-col justify-between lg:col-span-7">
          <div>
            {/* Top Identity Badge */}
            <div className="flex items-center gap-3">
              <span
                className="inline-flex shrink-0 rounded-2xl p-3.5 shadow-xs"
                style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
              >
                <category.icon className="h-7 w-7" aria-hidden="true" />
              </span>
              <div>
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                  Knowledge Domain
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">
                  {category.title}
                </h1>
              </div>
            </div>

            {/* Description */}
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
              {category.description}
            </p>

            {/* Telemetry Metric Badges */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-ink">
                <BookOpen className="h-3.5 w-3.5" style={{ color: category.accent }} />
                {activeTopics.length} {activeTopics.length === 1 ? 'topic' : 'topics'}
              </span>

              {stats.totalReadingTime > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-ink">
                  <Clock className="h-3.5 w-3.5 text-muted" />
                  ~{stats.totalReadingTime} min read
                </span>
              )}

              {stats.codeExamples > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-ink">
                  <Code2 className="h-3.5 w-3.5 text-muted" />
                  {stats.codeExamples} code {stats.codeExamples === 1 ? 'example' : 'examples'}
                </span>
              )}

              {favoritedCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-amber-500">
                  <Star className="h-3.5 w-3.5 fill-current" />
                  {favoritedCount} favorited
                </span>
              )}

              {bookmarkedCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-accent">
                  <Bookmark className="h-3.5 w-3.5 fill-current" />
                  {bookmarkedCount} saved
                </span>
              )}
            </div>

            {/* Learning Progress Bar */}
            {totalTopicsCount > 0 && (
              <div className="mt-5 max-w-md">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-muted flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: category.accent }} />
                    {isProgressLoading ? (
                      <span>Syncing reading progress…</span>
                    ) : showUnavailableError ? (
                      <span className="text-rose-500 dark:text-rose-400">
                        Unable to sync reading progress
                      </span>
                    ) : (
                      <span>
                        {completedCount} of {totalTopicsCount}{' '}
                        {totalTopicsCount === 1 ? 'topic' : 'topics'} completed
                        {inProgressCount > 0 ? ` · ${inProgressCount} in progress` : ''}
                      </span>
                    )}
                  </span>
                  {showUnavailableError ? (
                    <button
                      type="button"
                      onClick={() => void retryProgressSync()}
                      className="font-semibold text-accent hover:underline"
                    >
                      Retry
                    </button>
                  ) : (
                    <span className="font-semibold text-ink tabular-nums">
                      {isProgressLoading || isEvaluationLoading ? '—' : `${progressPercent}%`}
                    </span>
                  )}
                </div>
                <div
                  className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-label={`${category.title} reading progress`}
                  aria-valuenow={isProgressLoading || isEvaluationLoading || showUnavailableError ? 0 : progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{
                      width:
                        isProgressLoading || isEvaluationLoading
                          ? '35%'
                          : showUnavailableError
                            ? '0%'
                            : `${progressPercent}%`,
                    }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className={`h-full rounded-full ${isProgressLoading || isEvaluationLoading ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                    style={{ backgroundColor: category.accent }}
                  />
                </div>

                {/* Independent Category Evaluation Metrics */}
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {/* Learning Progress (Emerald) */}
                  <button
                    type="button"
                    onClick={() => onSelectStatusFilter?.('all_learned')}
                    className="rounded-xl border border-line/80 bg-surface-2/40 p-2.5 text-left transition hover:border-emerald-500/40"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-muted">Learned</span>
                      <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {isEvaluationLoading ? '—' : `${learningPercent}%`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className={`h-full rounded-full bg-emerald-500 transition-all duration-500 ${isEvaluationLoading ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                        style={{ width: isEvaluationLoading ? '35%' : `${learningPercent}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[10px] text-muted tabular-nums">
                      {isEvaluationLoading ? 'Syncing…' : `${learnedCount} of ${totalTopicsCount}`}
                    </p>
                  </button>

                  {/* Revision Coverage (Purple) */}
                  <button
                    type="button"
                    onClick={() => onSelectStatusFilter?.('all_revised')}
                    className="rounded-xl border border-line/80 bg-surface-2/40 p-2.5 text-left transition hover:border-purple-500/40"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-muted">Revised</span>
                      <span className="font-semibold tabular-nums text-purple-600 dark:text-purple-400">
                        {isEvaluationLoading ? '—' : `${revisionCoveragePercent}%`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className={`h-full rounded-full bg-purple-500 transition-all duration-500 ${isEvaluationLoading ? 'animate-pulse motion-reduce:animate-none opacity-40' : ''}`}
                        style={{ width: isEvaluationLoading ? '35%' : `${revisionCoveragePercent}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[10px] text-muted tabular-nums">
                      {isEvaluationLoading ? 'Syncing…' : `${revisedCount} of ${totalTopicsCount}`}
                    </p>
                  </button>

                  {/* Retention Health (Schedule Adherence) */}
                  <div className="rounded-xl border border-line/80 bg-surface-2/40 p-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-muted">Retention Health</span>
                      <span className="font-semibold tabular-nums text-ink">
                        {isEvaluationLoading
                          ? '—'
                          : retentionHealth?.retentionHealthPercent === null || retentionHealth?.retentionHealthPercent === undefined
                            ? 'N/A'
                            : `${retentionHealth.retentionHealthPercent}%`}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {retentionHealth?.upcomingCount ?? 0} upcoming
                      </span>
                      <span className="text-muted">·</span>
                      <span className="text-amber-600 dark:text-amber-400">
                        {retentionHealth?.dueTodayCount ?? 0} due
                      </span>
                      <span className="text-muted">·</span>
                      <span className="text-rose-600 dark:text-rose-400">
                        {retentionHealth?.overdueCount ?? 0} overdue
                      </span>
                    </div>
                  </div>
                </div>

                {/* Expandable Revision Depth Panel (collapsed by default) */}
                {revisionDepth && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => setDepthExpanded((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted hover:text-ink transition"
                    >
                      {depthExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      <span>Revision Depth & Distribution</span>
                    </button>

                    {depthExpanded && (
                      <div className="mt-2 rounded-xl border border-line bg-surface-2/40 p-3 text-xs">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectStatusFilter?.('not_learned')}
                            className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-muted hover:text-ink"
                          >
                            Not Learned ({revisionDepth.notLearnedCount})
                          </button>
                          {revisionDepth.readyToLearnCount > 0 && (
                            <button
                              type="button"
                              onClick={() => onSelectStatusFilter?.('ready_to_learn')}
                              className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-600 dark:text-sky-400"
                            >
                              Ready to Learn ({revisionDepth.readyToLearnCount})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectStatusFilter?.('learned')}
                            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                          >
                            Not Yet Revised ({revisionDepth.learnedZeroRevisionsCount})
                          </button>
                          {Object.entries(revisionDepth.revisedBuckets)
                            .map(([k, count]) => [Number(k), count] as const)
                            .sort(([a], [b]) => a - b)
                            .map(([revNum, count]) => (
                              <button
                                key={revNum}
                                type="button"
                                onClick={() => onSelectStatusFilter?.(`revised_${revNum}`)}
                                className="rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1 text-[11px] font-medium text-purple-600 dark:text-purple-400"
                              >
                                {formatRevisionCountLabel(revNum)} ({count})
                              </button>
                            ))}
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] text-muted tabular-nums">
                          <span>
                            Avg / Learned:{' '}
                            <strong className="text-ink">
                              {revisionDepth.avgRevisionsPerLearned === null
                                ? 'N/A'
                                : revisionDepth.avgRevisionsPerLearned}
                            </strong>
                          </span>
                          <span>
                            Avg / Revised:{' '}
                            <strong className="text-ink">
                              {revisionDepth.avgRevisionsPerRevised === null
                                ? 'N/A'
                                : revisionDepth.avgRevisionsPerRevised}
                            </strong>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {progressSyncError && hasProgressFallback && (
                  <p className="mt-1 flex items-center justify-between text-[11px] text-muted">
                    <span>Showing last synced progress</span>
                    <button
                      type="button"
                      onClick={() => void retryProgressSync()}
                      className="font-medium text-accent hover:underline"
                    >
                      Retry sync
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Subcategories Filter Chips */}
          <div className="mt-6 pt-5 border-t border-line">
            <div className="flex items-center gap-2 mb-2.5">
              <Sparkles className="h-3.5 w-3.5 text-muted" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                Subtopics & Focus Areas
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSelectSubcategory('all')}
                className={`max-w-full rounded-lg px-3 py-1 text-left font-mono text-xs font-medium break-words transition ${
                  selectedSubcategory === 'all'
                    ? 'bg-ink text-canvas shadow-xs font-semibold'
                    : 'border border-line bg-surface hover:bg-surface-2 text-muted hover:text-ink'
                }`}
              >
                All ({taxonomy.totalCount})
              </button>
              {taxonomy.focusAreas.map((area) => {
                const isSelected = selectedSubcategory === area.key;
                return (
                  <button
                    key={area.key}
                    type="button"
                    onClick={() => onSelectSubcategory(area.key)}
                    className={`max-w-full rounded-lg px-3 py-1 text-left font-mono text-xs font-medium break-words transition ${
                      isSelected
                        ? 'text-white shadow-xs font-semibold'
                        : 'border border-line bg-surface hover:bg-surface-2 text-muted hover:text-ink'
                    }`}
                    style={{
                      backgroundColor: isSelected ? category.accent : undefined,
                    }}
                  >
                    {area.label} ({area.count})
                  </button>
                );
              })}
            </div>

            {/* Quick Action CTAs */}
            {activeTopics.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center gap-3">
                {nextTopic && (
                  <Link
                    to={`/notes/${nextTopic.meta.slug}`}
                    className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 active:scale-98"
                    style={{ backgroundColor: category.accent }}
                  >
                    <span>
                      {completedCount === 0 && inProgressCount === 0
                        ? 'Start Learning'
                        : 'Continue Reading'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}

                {randomTopic && (
                  <Link
                    to={`/notes/${randomTopic.meta.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:bg-surface-2 active:scale-98"
                  >
                    <Shuffle className="h-3.5 w-3.5 text-muted" />
                    <span>Surprise Me</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Bespoke Visual Canvas (5 columns) */}
        <div className="mt-6 flex min-h-[280px] min-w-0 flex-col lg:col-span-5 lg:mt-0">
          <CategoryVisualDispatcher slug={category.slug} accent={category.accent} />
        </div>
      </div>
    </header>
  );
}
