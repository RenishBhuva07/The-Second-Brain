import type { RevisionRecord, TopicRevisionInfo } from '@/types/revision';

export type LearningHistoryEvent =
  | {
      type: 'initial_learning';
      id: string;
      timestamp: number;
      isLegacy: boolean;
      description: string;
    }
  | {
      type: 'revision';
      id: string;
      revisionNumber: number;
      timestamp: number;
      remarks?: string;
    };

export interface BuildLearningHistoryInput {
  slug: string;
  revisionInfo: TopicRevisionInfo;
  isLearned: boolean;
  learnedAt?: number | null;
  learningSource?: 'manual' | 'legacy_revision' | null;
}

/**
 * Builds a unified, newest-first chronological learning & revision timeline
 * from the authoritative learning state and study review records without
 * duplicating persisted data.
 */
export function buildLearningHistoryTimeline({
  slug,
  revisionInfo,
  isLearned,
  learnedAt,
  learningSource,
}: BuildLearningHistoryInput): LearningHistoryEvent[] {
  const events: LearningHistoryEvent[] = [];

  // Sort revisions oldest -> newest to assign stable Revision #1..#N numbers
  const chronologicalRevisions: RevisionRecord[] = [...revisionInfo.history].sort(
    (a, b) => a.revisedAt - b.revisedAt
  );

  chronologicalRevisions.forEach((entry, index) => {
    events.push({
      type: 'revision',
      id: entry.id,
      revisionNumber: index + 1,
      timestamp: entry.revisedAt,
      remarks: entry.remarks,
    });
  });

  if (isLearned && typeof learnedAt === 'number' && Number.isFinite(learnedAt)) {
    const isLegacy = learningSource === 'legacy_revision';
    events.push({
      type: 'initial_learning',
      id: `initial-learning:${slug}`,
      timestamp: learnedAt,
      isLegacy,
      description: isLegacy
        ? 'Learning inferred from revision history'
        : 'Topic marked as learned',
    });
  }

  // Return newest first
  return events.sort((a, b) => b.timestamp - a.timestamp);
}
