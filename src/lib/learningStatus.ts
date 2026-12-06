import { isReadingCompleted } from './readingProgress.ts';

export type LearningStatusFilterValue =
  | 'all'
  | 'not_read'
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
    value === 'not_read' ||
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

  if (filter === 'not_read') {
    return typeof readingProgress === 'number'
      ? !isReadingCompleted(readingProgress)
      : classification === 'not_learned';
  }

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
  return count === 1 ? '1 Revision' : `${count} Revisions`;
}

export function getLearningStatusLabel(filter: LearningStatusFilterValue): string {
  switch (filter) {
    case 'all':
      return 'All Notes';
    case 'not_read':
      return 'Not Read Yet';
    case 'reading_completed':
      return 'Read';
    case 'not_learned':
      return 'Not Learned';
    case 'ready_to_learn':
      return 'Ready to Learn';
    case 'all_learned':
      return 'Learned';
    case 'learned':
      return 'Not Yet Revised';
    case 'all_revised':
      return 'Revised';
    default: {
      if (filter.startsWith('revised_')) {
        const n = Number.parseInt(filter.slice('revised_'.length), 10);
        if (Number.isFinite(n) && n >= 1) {
          return formatRevisionCountLabel(n);
        }
      }
      return 'All Notes';
    }
  }
}

export interface LearningStatusEmptyStateCopy {
  title: string;
  description: string;
}

export function getLearningStatusEmptyState(
  filter: LearningStatusFilterValue,
  hasOtherFilters = false
): LearningStatusEmptyStateCopy {
  const scopeNote = hasOtherFilters
    ? ' Try adjusting your search or other active filters.'
    : '';

  switch (filter) {
    case 'not_read':
      return {
        title: 'No unread notes found',
        description: hasOtherFilters
          ? `No unread notes match your current filters.${scopeNote}`
          : 'You have completed reading all notes in this view.',
      };
    case 'reading_completed':
      return {
        title: 'No read notes yet',
        description: hasOtherFilters
          ? `No completed-reading notes match your current filters.${scopeNote}`
          : 'Finish reading a topic to see it here.',
      };
    case 'all_learned':
      return {
        title: hasOtherFilters ? 'No matching learned notes' : 'No learned notes yet',
        description: hasOtherFilters
          ? `No learned notes match your current filters.${scopeNote}`
          : 'Mark a topic as learned to start building your knowledge.',
      };
    case 'learned':
      return {
        title: hasOtherFilters ? 'No matching unrevised notes' : 'No learned notes awaiting revision',
        description: hasOtherFilters
          ? `No learned notes awaiting their first revision match your current filters.${scopeNote}`
          : 'No learned notes awaiting their first revision.',
      };
    case 'all_revised':
      return {
        title: 'No revised notes found',
        description: hasOtherFilters
          ? `No revised notes match your current filters.${scopeNote}`
          : 'Revise a learned topic to start tracking your revision history.',
      };
    case 'ready_to_learn':
      return {
        title: 'No notes are currently ready to learn',
        description: hasOtherFilters
          ? `No ready-to-learn notes match your current filters.${scopeNote}`
          : 'Continue reading your unfinished topics.',
      };
    case 'not_learned':
      return {
        title: 'No unlearned notes found',
        description: hasOtherFilters
          ? `No unlearned notes match your current filters.${scopeNote}`
          : 'Every note in this view has already been marked as learned.',
      };
    default: {
      if (filter.startsWith('revised_')) {
        const n = Number.parseInt(filter.slice('revised_'.length), 10);
        if (Number.isFinite(n) && n >= 1) {
          const times = n === 1 ? '1 time' : `${n} times`;
          return {
            title: `No notes revised ${times}`,
            description: hasOtherFilters
              ? `No notes matching your current filters have been revised exactly ${times}.${scopeNote}`
              : `No notes have been revised exactly ${times}.`,
          };
        }
      }
      return {
        title: 'No matching notes',
        description: hasOtherFilters
          ? 'No notes match your current search and filter criteria.'
          : 'No notes found in this view.',
      };
    }
  }
}

export type LearningStatusOptionInput =
  | NoteLearningClassification
  | { classification: NoteLearningClassification; readingProgress?: number };

/**
 * Builds Learning Status dropdown options with accurate counts from the
 * provided items (which should already reflect all other active filters).
 */
export function buildLearningStatusOptions(
  items: LearningStatusOptionInput[],
  activeFilter?: LearningStatusFilterValue
): LearningStatusOption[] {
  let notReadCount = 0;
  let readCount = 0;
  let learnedCount = 0;
  let revisedCount = 0;
  const revisedCounts = new Map<number, number>();

  for (const item of items) {
    const status = typeof item === 'string' ? item : item.classification;
    const progress = typeof item === 'string' ? undefined : item.readingProgress;
    if (status === 'hydrating') continue;

    const completedReading =
      typeof progress === 'number' ? isReadingCompleted(progress) : status === 'ready_to_learn';
    if (completedReading) {
      readCount += 1;
    } else {
      notReadCount += 1;
    }

    if (status === 'learned') {
      learnedCount += 1;
    } else if (status.startsWith('revised_')) {
      const n = Number.parseInt(status.slice('revised_'.length), 10);
      if (Number.isFinite(n) && n >= 1) {
        learnedCount += 1;
        revisedCount += 1;
        revisedCounts.set(n, (revisedCounts.get(n) ?? 0) + 1);
      }
    }
  }

  const options: LearningStatusOption[] = [
    { value: 'all', label: 'All Notes', count: items.length },
    { value: 'not_read', label: 'Not Read Yet', count: notReadCount },
    { value: 'reading_completed', label: 'Read', count: readCount },
    { value: 'all_learned', label: 'Learned', count: learnedCount },
    { value: 'all_revised', label: 'Revised', count: revisedCount },
  ];

  // Keep a selected exact revision filter visible even if its count becomes zero
  if (activeFilter && activeFilter.startsWith('revised_')) {
    const selectedN = Number.parseInt(activeFilter.slice('revised_'.length), 10);
    if (Number.isFinite(selectedN) && selectedN >= 1 && !revisedCounts.has(selectedN)) {
      revisedCounts.set(selectedN, 0);
    }
  }

  const sortedRevisionCounts = Array.from(revisedCounts.keys()).sort((a, b) => a - b);
  for (const n of sortedRevisionCounts) {
    options.push({
      value: `revised_${n}`,
      label: formatRevisionCountLabel(n),
      count: revisedCounts.get(n) ?? 0,
    });
  }

  return options;
}
