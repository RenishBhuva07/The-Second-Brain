import { readStorage, writeStorage } from './storage.ts';
import { diffLocalDays, toLocalDateKey, type LocalDateKey } from './dateUtils.ts';
import type {
  DueRevisionItem,
  RetentionMetrics,
  RevisionOverviewStats,
  RevisionRecord,
  SpacedRepetitionUrgency,
  TopicRevisionInfo,
} from '../types/revision.ts';

export const REVISION_STORAGE_KEY = 'second-brain.revisions';

export type RevisionStore = Record<string, RevisionRecord[]>;

/**
 * Standard spaced repetition intervals in days.
 * 1st review: 1 day after reading
 * 2nd review: 3 days after 1st review
 * 3rd review: 7 days after 2nd review
 * 4th review: 14 days after 3rd review
 * 5th+ review: 30 days retention cadence
 */
export const REVISION_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Generate a unique ID for a revision entry.
 */
export function generateRevisionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rev_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Validates and sanitizes a raw revision record.
 */
export function sanitizeRevisionRecord(item: unknown, fallbackSlug?: string): RevisionRecord | null {
  if (!item || typeof item !== 'object') return null;
  const candidate = item as Partial<RevisionRecord>;
  const topicSlug =
    typeof candidate.topicSlug === 'string' && candidate.topicSlug.trim()
      ? candidate.topicSlug.trim()
      : fallbackSlug;
  const id =
    typeof candidate.id === 'string' && candidate.id.trim()
      ? candidate.id.trim()
      : generateRevisionId();
  const revisedAt =
    typeof candidate.revisedAt === 'number' && !Number.isNaN(candidate.revisedAt)
      ? candidate.revisedAt
      : Date.now();
  const remarks =
    typeof candidate.remarks === 'string' && candidate.remarks.trim()
      ? candidate.remarks.trim()
      : undefined;
  const noteId =
    typeof candidate.noteId === 'string' && candidate.noteId.trim()
      ? candidate.noteId.trim()
      : undefined;

  if (!topicSlug) return null;

  return {
    id,
    topicSlug,
    revisedAt,
    ...(remarks ? { remarks } : {}),
    ...(noteId ? { noteId } : {}),
  };
}

/**
 * Loads and sanitizes all revision records from persistent storage.
 */
export function loadRevisionStore(): RevisionStore {
  const raw = readStorage<Record<string, unknown> | null>(REVISION_STORAGE_KEY, null);
  if (!raw || typeof raw !== 'object') return {};

  const sanitized: RevisionStore = {};

  for (const [slug, entries] of Object.entries(raw)) {
    if (!Array.isArray(entries)) continue;
    const records = entries
      .map((entry) => sanitizeRevisionRecord(entry, slug))
      .filter((rec): rec is RevisionRecord => rec !== null);

    // Sort newest first
    records.sort((a, b) => b.revisedAt - a.revisedAt);
    if (records.length > 0) {
      sanitized[slug] = records;
    }
  }

  return sanitized;
}

/**
 * Persists the revision store to local storage.
 */
export function saveRevisionStore(store: RevisionStore): void {
  writeStorage(REVISION_STORAGE_KEY, store);
}

/**
 * Get revision info for a specific topic slug.
 * Returns history sorted newest first, total count, and last revised timestamp.
 */
export function getTopicRevisionInfo(store: RevisionStore, slug: string): TopicRevisionInfo {
  const history = store[slug] ? [...store[slug]].sort((a, b) => b.revisedAt - a.revisedAt) : [];
  return {
    revisionCount: history.length,
    lastRevisedAt: history.length > 0 ? history[0].revisedAt : null,
    history,
  };
}

/**
 * Add a revision record for a topic and return the updated store and newly created record.
 */
export function addTopicRevision(
  store: RevisionStore,
  topicSlug: string,
  options?: { remarks?: string; timestamp?: number }
): { updatedStore: RevisionStore; newRecord: RevisionRecord } {
  const newRecord: RevisionRecord = {
    id: generateRevisionId(),
    topicSlug,
    revisedAt: options?.timestamp ?? Date.now(),
    ...(options?.remarks?.trim() ? { remarks: options.remarks.trim() } : {}),
  };

  const existing = store[topicSlug] ?? [];
  const updatedList = [newRecord, ...existing].sort((a, b) => b.revisedAt - a.revisedAt);

  const updatedStore: RevisionStore = {
    ...store,
    [topicSlug]: updatedList,
  };

  return { updatedStore, newRecord };
}

/**
 * Delete a specific revision entry by ID for a topic.
 * Returns the updated store and whether an item was deleted.
 */
export function deleteTopicRevision(
  store: RevisionStore,
  topicSlug: string,
  revisionId: string
): { updatedStore: RevisionStore; deleted: boolean } {
  const existing = store[topicSlug];
  if (!existing || existing.length === 0) {
    return { updatedStore: store, deleted: false };
  }

  const filtered = existing.filter((item) => item.id !== revisionId);
  if (filtered.length === existing.length) {
    return { updatedStore: store, deleted: false };
  }

  const updatedStore: RevisionStore = { ...store };
  if (filtered.length === 0) {
    delete updatedStore[topicSlug];
  } else {
    updatedStore[topicSlug] = filtered.sort((a, b) => b.revisedAt - a.revisedAt);
  }

  return { updatedStore, deleted: true };
}

/**
 * Computes dashboard overview stats across all topics.
 */
export function computeRevisionOverviewStats(
  store: RevisionStore,
  now: number = Date.now()
): RevisionOverviewStats {
  const nowDate = new Date(now);
  const startOfDay = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();

  // Start of week (Sunday as beginning of week)
  const dayOfWeek = nowDate.getDay();
  const startOfWeek = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate() - dayOfWeek
  ).getTime();

  let totalRevisions = 0;
  let revisionsToday = 0;
  let revisionsThisWeek = 0;
  const mostRevised: Array<{ slug: string; count: number; lastRevisedAt: number | null }> = [];

  for (const [slug, records] of Object.entries(store)) {
    if (!records || records.length === 0) continue;
    const count = records.length;
    totalRevisions += count;

    for (const record of records) {
      if (record.revisedAt >= startOfDay) {
        revisionsToday += 1;
      }
      if (record.revisedAt >= startOfWeek) {
        revisionsThisWeek += 1;
      }
    }

    const lastRevisedAt = records.reduce(
      (latest, rec) => (rec.revisedAt > latest ? rec.revisedAt : latest),
      records[0].revisedAt
    );

    mostRevised.push({
      slug,
      count,
      lastRevisedAt,
    });
  }

  mostRevised.sort((a, b) => b.count - a.count || (b.lastRevisedAt ?? 0) - (a.lastRevisedAt ?? 0));

  return {
    totalRevisions,
    uniqueTopicsRevised: mostRevised.length,
    revisionsToday,
    revisionsThisWeek,
    mostRevised: mostRevised.slice(0, 5),
  };
}

/**
 * Calculates due date for a topic based on its revision count and last revision date.
 */
export function getRevisionIntervalDays(revisionCount: number): number {
  if (revisionCount <= 0) return REVISION_INTERVALS_DAYS[0];
  const index = Math.min(revisionCount - 1, REVISION_INTERVALS_DAYS.length - 1);
  return REVISION_INTERVALS_DAYS[index];
}

export interface NoteRevisionScheduleStatus {
  dueDate: number;
  intervalDays: number;
  urgency: SpacedRepetitionUrgency;
  daysOverdue: number; // positive = overdue, 0 = due today, negative = upcoming
  lastRevisedAt: number | null;
  revisionCount: number;
  revisedToday: boolean;
}

/**
 * Authoritative spaced-repetition schedule evaluation for a single learned note.
 * Uses local calendar day boundaries (`toLocalDateKey` / `diffLocalDays`) so
 * overdue/due-today status updates cleanly across midnight and timezone changes.
 * Never admits unlearned notes via recent-view fallbacks.
 */
export function evaluateNoteRevisionSchedule(params: {
  records: readonly RevisionRecord[];
  learnedAt: number | null;
  now?: number;
  todayKey?: LocalDateKey;
  timeZone?: string;
}): NoteRevisionScheduleStatus | null {
  const { records, learnedAt, now = Date.now(), timeZone } = params;
  const todayKey = params.todayKey ?? toLocalDateKey(now, timeZone);
  const count = records.length;
  const lastRevisedAt = count > 0 ? records[0].revisedAt : null;

  let dueDate: number;
  let intervalDays: number;

  if (lastRevisedAt !== null) {
    intervalDays = getRevisionIntervalDays(count + 1);
    dueDate = lastRevisedAt + intervalDays * ONE_DAY_MS;
  } else if (learnedAt !== null) {
    intervalDays = REVISION_INTERVALS_DAYS[0];
    dueDate = learnedAt + intervalDays * ONE_DAY_MS;
  } else {
    return null;
  }

  const revisedToday =
    lastRevisedAt !== null && toLocalDateKey(lastRevisedAt, timeZone) === todayKey;

  const dueKey = toLocalDateKey(dueDate, timeZone);
  const deltaDays = diffLocalDays(todayKey, dueKey);

  let urgency: SpacedRepetitionUrgency;
  if (revisedToday || deltaDays < 0) {
    urgency = 'upcoming';
  } else if (deltaDays === 0) {
    urgency = 'due_today';
  } else {
    urgency = 'overdue';
  }

  return {
    dueDate,
    intervalDays,
    urgency,
    daysOverdue: revisedToday ? -Math.max(1, Math.abs(deltaDays)) : deltaDays,
    lastRevisedAt,
    revisionCount: count,
    revisedToday,
  };
}

/**
 * Computes spaced repetition due items based on revision history and learned timestamps.
 */
export function computeDueRevisionItems(params: {
  store: RevisionStore;
  learnedAtBySlug?: Record<string, number>;
  recentViews?: Array<{ slug: string; viewedAt: number }>;
  now?: number;
  limit?: number;
}): DueRevisionItem[] {
  const { store, learnedAtBySlug, recentViews = [], now = Date.now(), limit = 6 } = params;
  const todayKey = toLocalDateKey(now);

  const viewsMap = new Map(recentViews.map((v) => [v.slug, v.viewedAt]));
  const candidateSlugs = learnedAtBySlug
    ? new Set<string>(Object.keys(learnedAtBySlug))
    : new Set<string>(Object.keys(store));

  const items: DueRevisionItem[] = [];

  for (const slug of candidateSlugs) {
    const records = store[slug] ?? [];
    const lastViewedAt = viewsMap.get(slug) ?? null;
    const learnedAt = learnedAtBySlug?.[slug] ?? null;

    const schedule = evaluateNoteRevisionSchedule({
      records,
      learnedAt,
      now,
      todayKey,
    });
    if (!schedule) continue;

    items.push({
      topicSlug: slug,
      revisionCount: schedule.revisionCount,
      lastRevisedAt: schedule.lastRevisedAt,
      lastViewedAt,
      dueDate: schedule.dueDate,
      urgency: schedule.urgency,
      intervalDays: schedule.intervalDays,
      daysOverdue: schedule.daysOverdue,
    });
  }

  // Sort: overdue first (highest daysOverdue first), then due_today, then upcoming (closest due date first)
  const urgencyWeight: Record<SpacedRepetitionUrgency, number> = {
    overdue: 3,
    due_today: 2,
    upcoming: 1,
    unrevised: 0,
  };

  items.sort((a, b) => {
    const weightDiff = urgencyWeight[b.urgency] - urgencyWeight[a.urgency];
    if (weightDiff !== 0) return weightDiff;
    if (a.urgency === 'overdue' && b.urgency === 'overdue') {
      return b.daysOverdue - a.daysOverdue;
    }
    return a.dueDate - b.dueDate;
  });

  return items.slice(0, limit);
}

/**
 * Calculates continuous study streak in days from revision and viewing events.
 */
export function computeLearningStreak(params: {
  store: RevisionStore;
  recentViews?: Array<{ viewedAt: number }>;
  now?: number;
}): number {
  const { store, recentViews = [], now = Date.now() } = params;

  const timestamps: number[] = [];
  for (const records of Object.values(store)) {
    for (const r of records) timestamps.push(r.revisedAt);
  }
  for (const v of recentViews) timestamps.push(v.viewedAt);

  if (timestamps.length === 0) return 0;

  const dateSet = new Set<string>();
  for (const ts of timestamps) {
    const d = new Date(ts);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    dateSet.add(key);
  }

  let streak = 0;
  const current = new Date(now);

  const formatKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const todayKey = formatKey(current);
  const checkDate = new Date(current);

  // If no activity today yet, check if there was activity yesterday to keep streak active
  if (!dateSet.has(todayKey)) {
    checkDate.setDate(checkDate.getDate() - 1);
    const yesterdayKey = formatKey(checkDate);
    if (!dateSet.has(yesterdayKey)) {
      return 0;
    }
  }

  while (dateSet.has(formatKey(checkDate))) {
    streak += 1;
    checkDate.setDate(checkDate.getDate() - 1);
  }

  return streak;
}

/**
 * Computes consolidated retention metrics for the dashboard HUD.
 */
export function computeRetentionMetrics(params: {
  store: RevisionStore;
  learnedAtBySlug?: Record<string, number>;
  recentViews?: Array<{ slug: string; viewedAt: number }>;
  now?: number;
}): RetentionMetrics {
  const { store, learnedAtBySlug, recentViews = [], now = Date.now() } = params;
  const dueItems = computeDueRevisionItems({
    store,
    learnedAtBySlug,
    recentViews,
    now,
    limit: Number.MAX_SAFE_INTEGER,
  });

  let masteredCount = 0;
  let inProgressCount = 0;

  for (const records of Object.values(store)) {
    if (records.length >= 3) {
      masteredCount += 1;
    } else if (records.length > 0) {
      inProgressCount += 1;
    }
  }

  const overdueCount = dueItems.filter((i) => i.urgency === 'overdue').length;
  const dueTodayCount = dueItems.filter((i) => i.urgency === 'due_today').length;
  const totalUniqueRevised = Object.keys(store).length;

  // Retention health score: starts at 100%, penalizes overdue reviews, rewards mastered topics
  let score = 100;
  if (totalUniqueRevised > 0 || recentViews.length > 0) {
    const penalty = overdueCount * 8;
    const bonus = Math.min(20, masteredCount * 4);
    score = Math.max(30, Math.min(100, 100 - penalty + bonus));
  }

  const streakDays = computeLearningStreak({ store, recentViews, now });

  return {
    retentionHealthScore: score,
    masteredCount,
    inProgressCount,
    dueTodayCount,
    overdueCount,
    totalUniqueRevised,
    streakDays,
  };
}
