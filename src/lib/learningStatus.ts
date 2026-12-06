import { isReadingCompleted } from './readingProgress.ts';

export type LearningStatusFilterValue =
  | 'all'
  | 'reading_completed'
  | 'not_learned'
  | 'ready_to_learn'
  | 'all_learned'
  | 'learned'
  | 'all_revised'
  | `revised_${number}`;

export type NoteLearningClassification =
  | 'hydrating'
  | 'not_learned'
  | 'ready_to_learn'
  | 'learned'
  | `revised_${number}`;

export interface LearningStatusOption {
  value: LearningStatusFilterValue;
  label: string;
  count: number;
}

export interface ClassifyLearningStatusInput {
  isHydrated: boolean;
  isLearned: boolean;
  readingProgress: number;
  revisionCount: number;
}

/**
 * Classifies a note into its authoritative learning & revision status.
 * Never classifies unhydrated data as Not Learned.
 */
export function classifyNoteLearningStatus(
  input: ClassifyLearningStatusInput
): NoteLearningClassification {
  if (!input.isHydrated) {
    return 'hydrating';
  }

  if (!input.isLearned) {
    return isReadingCompleted(input.readingProgress) ? 'ready_to_learn' : 'not_learned';
  }

  if (input.revisionCount <= 0) {
    return 'learned';
  }

  return `revised_${input.revisionCount}`;
}

export function isValidLearningStatusFilter(
  value: string | null | undefined
): value is LearningStatusFilterValue {
  if (!value) return false;
  if (
    value === 'all' ||
    value === 'reading_completed' ||
    value === 'not_learned' ||
    value === 'ready_to_learn' ||
    value === 'all_learned' ||
    value === 'learned' ||
    value === 'all_revised'
  ) {
    return true;
  }
  if (value.startsWith('revised_')) {
    const n = Number.parseInt(value.slice('revised_'.length), 10);
    return Number.isFinite(n) && n >= 1 && `revised_${n}` === value;
  }
  return false;
}

export function matchesLearningStatusFilter(
  classification: NoteLearningClassification,
  filter: LearningStatusFilterValue,
  readingProgress?: number
): boolean {
  if (filter === 'all') return true;
  if (classification === 'hydrating') return false;

  if (filter === 'reading_completed') {
    return typeof readingProgress === 'number'
      ? isReadingCompleted(readingProgress)
      : classification === 'ready_to_learn';
  }

  if (filter === 'not_learned') {
    return classification === 'not_learned' || classification === 'ready_to_learn';
  }

  if (filter === 'all_learned') {
    return classification === 'learned' || classification.startsWith('revised_');
  }

  if (filter === 'all_revised') {
    return classification.startsWith('revised_');
  }

  return classification === filter;
}

export function formatRevisionCountLabel(count: number): string {
  return count === 1 ? 'Revised 1 Time' : `Revised ${count} Times`;
}

/**
 * Builds Learning Status dropdown options with accurate counts from the
 * provided classifications (which should already reflect all other active filters).
 */
export function buildLearningStatusOptions(
  classifications: NoteLearningClassification[]
): LearningStatusOption[] {
  let notLearnedCount = 0;
  let readyToLearnCount = 0;
  let learnedZeroRevCount = 0;
  const revisedCounts = new Map<number, number>();
  let maxRevisionCount = 5;

  for (const status of classifications) {
    if (status === 'hydrating') continue;
    if (status === 'not_learned') {
      notLearnedCount += 1;
    } else if (status === 'ready_to_learn') {
      notLearnedCount += 1;
      readyToLearnCount += 1;
    } else if (status === 'learned') {
      learnedZeroRevCount += 1;
    } else if (status.startsWith('revised_')) {
      const n = Number.parseInt(status.slice('revised_'.length), 10);
      if (Number.isFinite(n) && n >= 1) {
        revisedCounts.set(n, (revisedCounts.get(n) ?? 0) + 1);
        if (n > maxRevisionCount) maxRevisionCount = n;
      }
    }
  }

  const options: LearningStatusOption[] = [
    { value: 'all', label: 'All Notes', count: classifications.length },
    { value: 'not_learned', label: 'Not Learned', count: notLearnedCount },
    { value: 'ready_to_learn', label: 'Ready to Learn', count: readyToLearnCount },
    {
      value: 'all_learned',
      label: 'All Learned',
      count: learnedZeroRevCount + Array.from(revisedCounts.values()).reduce((a, b) => a + b, 0),
    },
    { value: 'learned', label: 'Learned (0 Revisions)', count: learnedZeroRevCount },
    {
      value: 'all_revised',
      label: 'All Revised',
      count: Array.from(revisedCounts.values()).reduce((a, b) => a + b, 0),
    },
  ];

  for (let n = 1; n <= maxRevisionCount; n += 1) {
    const count = revisedCounts.get(n) ?? 0;
    if (n <= 5 || count > 0) {
      options.push({
        value: `revised_${n}`,
        label: formatRevisionCountLabel(n),
        count,
      });
    }
  }

  return options;
}
