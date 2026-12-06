import type { Category, Topic } from '../types/content.ts';
import type { LearningStateMap } from './learningStateService.ts';
import {
  evaluateNoteRevisionSchedule,
  type RevisionStore,
} from './revisionService.ts';
import {
  classifyReadingProgressState,
  isReadingCompleted,
} from './readingProgress.ts';
import { toLocalDateKey, type LocalDateKey } from './dateUtils.ts';

export interface RevisionDepthDistribution {
  notLearnedCount: number;
  readyToLearnCount: number;
  learnedZeroRevisionsCount: number;
  revisedBuckets: Record<number, number>;
  maxRevisionCount: number;
  totalRevisions: number;
  avgRevisionsPerLearned: number | null;
  avgRevisionsPerRevised: number | null;
}

export interface RetentionHealthSummary {
  retentionHealthPercent: number | null;
  upToDateCount: number;
  upcomingCount: number;
  dueTodayCount: number;
  overdueCount: number;
}

export interface CategoryEvaluation {
  categorySlug: string;
  categoryTitle: string;
  accent: string;
  totalTopics: number;
  readingCompletedCount: number;
  readingInProgressCount: number;
  readingNotStartedCount: number;
  readingPercent: number;
  learnedCount: number;
  learningPercent: number;
  revisedTopicsCount: number;
  revisionCoveragePercent: number;
  revisionDepth: RevisionDepthDistribution;
  retentionHealth: RetentionHealthSummary;
}

export interface GlobalEvaluationSummary {
  totalTopics: number;
  readingCompletedCount: number;
  readingPercent: number;
  learnedCount: number;
  learningPercent: number;
  revisedTopicsCount: number;
  revisionCoveragePercent: number;
  retentionHealth: RetentionHealthSummary;
  avgRevisionsPerLearned: number | null;
  avgRevisionsPerRevised: number | null;
}

export interface CategoryEvaluationContext {
  readingProgress: Readonly<Record<string, number>>;
  learningStates: LearningStateMap;
  revisions: RevisionStore;
  now?: number;
  todayKey?: LocalDateKey;
  timeZone?: string;
}

function roundPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  const raw = Math.round((numerator / denominator) * 100);
  return Math.min(100, Math.max(0, Number.isFinite(raw) ? raw : 0));
}

function roundAverage(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Number((numerator / denominator).toFixed(2));
}

function resolveLearningState(
  topic: Topic,
  learningStates: LearningStateMap
): { isLearned: boolean; learnedAt: number | null } {
  const noteId = topic.id || topic.meta.slug;
  const byId = learningStates[noteId];
  if (byId) {
    return { isLearned: true, learnedAt: byId.learnedAt };
  }
  const bySlug = learningStates[topic.meta.slug];
  if (bySlug) {
    return { isLearned: true, learnedAt: bySlug.learnedAt };
  }
  return { isLearned: false, learnedAt: null };
}

function evaluateTopics(
  eligibleTopics: readonly Topic[],
  context: CategoryEvaluationContext
): Omit<CategoryEvaluation, 'categorySlug' | 'categoryTitle' | 'accent'> {
  const now = context.now ?? Date.now();
  const todayKey = context.todayKey ?? toLocalDateKey(now, context.timeZone);
  const totalTopics = eligibleTopics.length;

  let readingCompletedCount = 0;
  let readingInProgressCount = 0;
  let readingNotStartedCount = 0;
  let learnedCount = 0;
  let revisedTopicsCount = 0;
  let notLearnedCount = 0;
  let readyToLearnCount = 0;
  let learnedZeroRevisionsCount = 0;
  let totalRevisions = 0;
  let maxRevisionCount = 0;
  const revisedBuckets: Record<number, number> = {};

  let upcomingCount = 0;
  let dueTodayCount = 0;
  let overdueCount = 0;

  for (const topic of eligibleTopics) {
    const progress = context.readingProgress[topic.meta.slug] ?? 0;
    const readingState = classifyReadingProgressState(progress);
    const completedReading = isReadingCompleted(progress);

    if (readingState === 'completed') {
      readingCompletedCount += 1;
    } else if (readingState === 'in_progress') {
      readingInProgressCount += 1;
    } else {
      readingNotStartedCount += 1;
    }

    const { isLearned, learnedAt } = resolveLearningState(topic, context.learningStates);
    if (!isLearned) {
      notLearnedCount += 1;
      if (completedReading) {
        readyToLearnCount += 1;
      }
      continue;
    }

    learnedCount += 1;
    const records = context.revisions[topic.meta.slug] ?? [];
    const revCount = records.length;

    if (revCount <= 0) {
      learnedZeroRevisionsCount += 1;
    } else {
      revisedTopicsCount += 1;
      totalRevisions += revCount;
      revisedBuckets[revCount] = (revisedBuckets[revCount] ?? 0) + 1;
      if (revCount > maxRevisionCount) {
        maxRevisionCount = revCount;
      }
    }

    const schedule = evaluateNoteRevisionSchedule({
      records,
      learnedAt,
      now,
      todayKey,
      timeZone: context.timeZone,
    });

    if (schedule) {
      if (schedule.urgency === 'overdue') {
        overdueCount += 1;
      } else if (schedule.urgency === 'due_today') {
        dueTodayCount += 1;
      } else {
        upcomingCount += 1;
      }
    } else {
      upcomingCount += 1;
    }
  }

  const upToDateCount = upcomingCount + dueTodayCount;
  const retentionHealthPercent =
    learnedCount > 0 ? roundPercent(upToDateCount, learnedCount) : null;

  return {
    totalTopics,
    readingCompletedCount,
    readingInProgressCount,
    readingNotStartedCount,
    readingPercent: roundPercent(readingCompletedCount, totalTopics),
    learnedCount,
    learningPercent: roundPercent(learnedCount, totalTopics),
    revisedTopicsCount,
    revisionCoveragePercent: roundPercent(revisedTopicsCount, totalTopics),
    revisionDepth: {
      notLearnedCount,
      readyToLearnCount,
      learnedZeroRevisionsCount,
      revisedBuckets,
      maxRevisionCount,
      totalRevisions,
      avgRevisionsPerLearned: roundAverage(totalRevisions, learnedCount),
      avgRevisionsPerRevised: roundAverage(totalRevisions, revisedTopicsCount),
    },
    retentionHealth: {
      retentionHealthPercent,
      upToDateCount,
      upcomingCount,
      dueTodayCount,
      overdueCount,
    },
  };
}

/**
 * Evaluates a single category using only active, non-archived notes.
 */
export function evaluateCategory(
  category: Category,
  topics: readonly Topic[],
  context: CategoryEvaluationContext
): CategoryEvaluation {
  const eligibleTopics = topics.filter(
    (t) => !t.meta.isArchived && t.meta.category === category.slug
  );
  const metrics = evaluateTopics(eligibleTopics, context);

  return {
    categorySlug: category.slug,
    categoryTitle: category.title,
    accent: category.accent,
    ...metrics,
  };
}

/**
 * Evaluates all categories and computes global metrics from total eligible notes
 * (never an unweighted average of category percentages).
 */
export function evaluateAllCategories(
  categories: readonly Category[],
  topics: readonly Topic[],
  context: CategoryEvaluationContext
): {
  categories: CategoryEvaluation[];
  global: GlobalEvaluationSummary;
} {
  const activeTopics = topics.filter((t) => !t.meta.isArchived);
  const categoryEvaluations = categories.map((category) =>
    evaluateCategory(category, activeTopics, context)
  );
  const globalMetrics = evaluateTopics(activeTopics, context);

  return {
    categories: categoryEvaluations,
    global: {
      totalTopics: globalMetrics.totalTopics,
      readingCompletedCount: globalMetrics.readingCompletedCount,
      readingPercent: globalMetrics.readingPercent,
      learnedCount: globalMetrics.learnedCount,
      learningPercent: globalMetrics.learningPercent,
      revisedTopicsCount: globalMetrics.revisedTopicsCount,
      revisionCoveragePercent: globalMetrics.revisionCoveragePercent,
      retentionHealth: globalMetrics.retentionHealth,
      avgRevisionsPerLearned: globalMetrics.revisionDepth.avgRevisionsPerLearned,
      avgRevisionsPerRevised: globalMetrics.revisionDepth.avgRevisionsPerRevised,
    },
  };
}
