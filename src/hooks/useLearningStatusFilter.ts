import { useCallback, useMemo, useState } from 'react';
import type { Topic } from '@/types/content';
import { useRevision } from '@/context/RevisionContext';
import { useUserData } from '@/context/UserDataContext';
import {
  buildLearningStatusOptions,
  classifyNoteLearningStatus,
  matchesLearningStatusFilter,
  type LearningStatusFilterValue,
  type LearningStatusOption,
} from '@/lib/learningStatus';

export interface UseLearningStatusFilterResult<T extends Topic> {
  filterValue: LearningStatusFilterValue;
  setFilterValue: (value: LearningStatusFilterValue) => void;
  clearFilter: () => void;
  options: LearningStatusOption[];
  filteredTopics: T[];
}

export function useLearningStatusFilter<T extends Topic>(
  topicsBeforeStatusFilter: T[]
): UseLearningStatusFilterResult<T> {
  const [filterValue, setFilterValue] = useState<LearningStatusFilterValue>('all');
  const { isNoteLearned, isLearningHydrated, getTopicRevisions } = useRevision();
  const { readingProgress, isHydrated: isUserDataHydrated } = useUserData();

  const isHydrated = isLearningHydrated && isUserDataHydrated;

  const classifiedTopics = useMemo(() => {
    return topicsBeforeStatusFilter.map((topic) => {
      const classification = classifyNoteLearningStatus({
        isHydrated,
        isLearned: isNoteLearned(topic.id || topic.meta.slug),
        readingProgress: readingProgress[topic.meta.slug] ?? 0,
        revisionCount: getTopicRevisions(topic.meta.slug).revisionCount,
      });
      return { topic, classification };
    });
  }, [topicsBeforeStatusFilter, isHydrated, isNoteLearned, readingProgress, getTopicRevisions]);

  const options = useMemo(
    () => buildLearningStatusOptions(classifiedTopics.map((item) => item.classification)),
    [classifiedTopics]
  );

  const filteredTopics = useMemo(() => {
    if (filterValue === 'all') return topicsBeforeStatusFilter;
    return classifiedTopics
      .filter((item) => matchesLearningStatusFilter(item.classification, filterValue))
      .map((item) => item.topic);
  }, [classifiedTopics, filterValue, topicsBeforeStatusFilter]);

  const clearFilter = useCallback(() => setFilterValue('all'), []);

  return {
    filterValue,
    setFilterValue,
    clearFilter,
    options,
    filteredTopics,
  };
}
