export interface RoadmapTopic {
  id: string;
  title: string;
  completed: boolean;
  noteId?: string;
  completedAt?: string;
}

export interface RoadmapSection {
  id: string;
  title: string;
  topics: RoadmapTopic[];
}

export interface CategoryRoadmap {
  id: string;
  userId: string;
  categoryId: string;
  sections: RoadmapSection[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoadmapStats {
  totalTopics: number;
  completedTopics: number;
  remainingTopics: number;
  percent: number;
  sectionCount: number;
  completedSections: number;
}

export interface RoadmapSectionStats {
  totalTopics: number;
  completedTopics: number;
  remainingTopics: number;
  percent: number;
  isComplete: boolean;
}

export interface NextRoadmapTopicResult {
  section: RoadmapSection;
  sectionIndex: number;
  topic: RoadmapTopic;
  topicIndex: number;
}

export type RoadmapFilter = 'all' | 'pending' | 'completed';

export type RoadmapImportStrategy = 'append' | 'merge' | 'insert' | 'replace';

export type RoadmapAnchorPosition =
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'after'; anchorId: string };

export interface RoadmapRequiredAnchor {
  kind: 'section' | 'topic';
  id: string;
  sectionId?: string;
  label?: string;
}

export interface RoadmapValidationWarning {
  line: number;
  severity: 'warning' | 'error';
  message: string;
  rawLine?: string;
}

export interface RoadmapImportParseResult {
  sections: RoadmapSection[];
  isTopicOnly: boolean;
  topicOnlyItems: RoadmapTopic[];
  stats: {
    sectionCount: number;
    topicCount: number;
    completedCount: number;
    remainingCount: number;
  };
  warnings: RoadmapValidationWarning[];
  errors: RoadmapValidationWarning[];
  isValid: boolean;
}

export interface RoadmapConcurrentMergeResult {
  sections: RoadmapSection[];
  hasConflict: boolean;
  conflicts: string[];
}

export interface RoadmapPendingLinkFailure {
  categoryId: string;
  topicId: string;
  topicTitle: string;
  noteId: string;
  noteTitle: string;
  errorMessage: string;
}
