import { readStorage, writeStorage } from '@/lib/storage';
import type { RevisionOverviewStats, RevisionRecord, TopicRevisionInfo } from '@/types/revision';

export const REVISION_STORAGE_KEY = 'second-brain.revisions';

export type RevisionStore = Record<string, RevisionRecord[]>;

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
  const topicSlug = typeof candidate.topicSlug === 'string' && candidate.topicSlug.trim()
    ? candidate.topicSlug.trim()
    : fallbackSlug;
  const id = typeof candidate.id === 'string' && candidate.id.trim()
    ? candidate.id.trim()
    : generateRevisionId();
  const revisedAt = typeof candidate.revisedAt === 'number' && !Number.isNaN(candidate.revisedAt)
    ? candidate.revisedAt
    : Date.now();
  const remarks = typeof candidate.remarks === 'string' && candidate.remarks.trim()
    ? candidate.remarks.trim()
    : undefined;

  if (!topicSlug) return null;

  return {
    id,
    topicSlug,
    revisedAt,
    ...(remarks ? { remarks } : {}),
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

  // Start of week (Sunday as beginning of week or Monday - standard start of week using current week Sunday)
  const dayOfWeek = nowDate.getDay(); // 0 is Sunday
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
