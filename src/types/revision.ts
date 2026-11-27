export interface RevisionRecord {
  id: string;
  topicSlug: string;
  revisedAt: number; // UTC timestamp ms
  remarks?: string;
}

export interface TopicRevisionInfo {
  revisionCount: number;
  lastRevisedAt: number | null; // UTC timestamp ms or null if no revisions
  history: RevisionRecord[];
}

export interface RevisionOverviewStats {
  totalRevisions: number;
  uniqueTopicsRevised: number;
  revisionsToday: number;
  revisionsThisWeek: number;
  mostRevised: Array<{
    slug: string;
    count: number;
    lastRevisedAt: number | null;
  }>;
}
