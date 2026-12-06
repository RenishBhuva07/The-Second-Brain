import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Topic } from '@/types/content';
import { useRevision } from '@/context/RevisionContext';
import { useUserData } from '@/context/UserDataContext';
import {
  buildLearningStatusOptions,
  classifyNoteLearningStatus,
  isValidLearningStatusFilter,
  matchesLearningStatusFilter,
  type LearningStatusFilterValue,
  type LearningStatusOption,
} from '@/lib/learningStatus';

const STATUS_QUERY_PARAM = 'status';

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
  const [searchParams, setSearchParams] = useSearchParams();
  const rawStatus = searchParams.get(STATUS_QUERY_PARAM);
  const filterValue: LearningStatusFilterValue = isValidLearningStatusFilter(rawStatus)
    ? rawStatus
    : 'all';

  const setFilterValue = useCallback(
    (nextValue: LearningStatusFilterValue) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextValue === 'all') {
            next.delete(STATUS_QUERY_PARAM);
          } else {
            next.set(STATUS_QUERY_PARAM, nextValue);
          }
          return next;
        },
        { replace: false }
      );
    },
    [setSearchParams]
  );

  const { isNoteLearned, isLearningHydrated, getTopicRevisions } = useRevision();
  const { readingProgress, isHydrated: isUserDataHydrated } = useUserData();

  const isHydrated = isLearningHydrated && isUserDataHydrated;

  const classifiedTopics = useMemo(() => {
    return topicsBeforeStatusFilter.map((topic) => {
      const progress = readingProgress[topic.meta.slug] ?? 0;
      const classification = classifyNoteLearningStatus({
        isHydrated,
        isLearned: isNoteLearned(topic.id || topic.meta.slug),
        readingProgress: progress,
        revisionCount: getTopicRevisions(topic.meta.slug).revisionCount,
      });
      return { topic, classification, progress };
    });
  }, [topicsBeforeStatusFilter, isHydrated, isNoteLearned, readingProgress, getTopicRevisions]);

  const options = useMemo(
    () =>
      buildLearningStatusOptions(
        classifiedTopics.map((item) => ({
          classification: item.classification,
          readingProgress: item.progress,
        })),
        filterValue
      ),
    [classifiedTopics, filterValue]
  );

  const filteredTopics = useMemo(() => {
    if (filterValue === 'all') return topicsBeforeStatusFilter;
    return classifiedTopics
      .filter((item) => matchesLearningStatusFilter(item.classification, filterValue, item.progress))
      .map((item) => item.topic);
  }, [classifiedTopics, filterValue, topicsBeforeStatusFilter]);

  const clearFilter = useCallback(() => setFilterValue('all'), [setFilterValue]);

  return {
    filterValue,
    setFilterValue,
    clearFilter,
    options,
    filteredTopics,
  };
}
