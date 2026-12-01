export interface RevisionRecord {
  id: string;
  topicSlug: string;
  revisedAt: number; // UTC timestamp ms
  remarks?: string;
  noteId?: string;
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

export type SpacedRepetitionUrgency = 'overdue' | 'due_today' | 'upcoming' | 'unrevised';

export interface DueRevisionItem {
  topicSlug: string;
  revisionCount: number;
  lastRevisedAt: number | null;
  lastViewedAt: number | null;
  dueDate: number; // timestamp ms when revision is/was due
  urgency: SpacedRepetitionUrgency;
  intervalDays: number;
  daysOverdue: number; // positive = overdue by X days, 0 = due today, negative = due in X days
}

export interface RetentionMetrics {
  retentionHealthScore: number; // 0 - 100%
  masteredCount: number; // topics revised >= 3 times
  inProgressCount: number; // topics revised 1-2 times
  dueTodayCount: number;
  overdueCount: number;
  totalUniqueRevised: number;
  streakDays: number; // consecutive active days
}
