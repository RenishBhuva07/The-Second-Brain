import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.ts';
import { supabase } from './client.ts';
import { isSyncSessionRevoked } from './personalDataService.ts';
import { toLocalDateKey, type LocalDateKey } from '../dateUtils.ts';

export type NeuralChronicleEventType =
  | 'NOTE_CREATED'
  | 'NOTE_UPDATED'
  | 'NOTE_DELETED'
  | 'NOTE_RESTORED'
  | 'NOTE_VERSION_RESTORED'
  | 'NOTE_READ'
  | 'NOTE_MARKED_LEARNED'
  | 'NOTE_MARKED_UNLEARNED'
  | 'REVISION_COMPLETED'
  | 'BOOKMARK_ADDED'
  | 'BOOKMARK_REMOVED'
  | 'FAVORITE_ADDED'
  | 'FAVORITE_REMOVED'
  | 'GOAL_CREATED'
  | 'GOAL_UPDATED'
  | 'GOAL_ACTIVATED'
  | 'GOAL_DEACTIVATED'
  | 'GOAL_ARCHIVED'
  | 'GOAL_RESTORED'
  | 'GOAL_DELETED'
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'OTHER_SESSIONS_REVOKED'
  | 'ALL_SESSIONS_REVOKED'
  | 'DEVICE_REGISTERED'
  | 'DEVICE_RENAMED';

export type NeuralChronicleResourceType = 'note' | 'goal' | 'session' | 'device';

export interface NeuralChronicleEntry {
  id: string;
  eventType: NeuralChronicleEventType;
  resourceType: NeuralChronicleResourceType;
  resourceId: string | null;
  resourceTitle: string;
  resourceSlug: string | null;
  deviceId: string | null;
  deviceName: string;
  occurredAt: number;
}

export const NEURAL_CHRONICLE_DISPLAY_LIMIT = 20;

const EVENT_LABELS: Record<NeuralChronicleEventType, string> = {
  NOTE_CREATED: 'Created note',
  NOTE_UPDATED: 'Updated note',
  NOTE_DELETED: 'Deleted note',
  NOTE_RESTORED: 'Restored note',
  NOTE_VERSION_RESTORED: 'Restored note version',
  NOTE_READ: 'Completed reading',
  NOTE_MARKED_LEARNED: 'Marked as learned',
  NOTE_MARKED_UNLEARNED: 'Removed learned status',
  REVISION_COMPLETED: 'Completed revision',
  BOOKMARK_ADDED: 'Bookmarked note',
  BOOKMARK_REMOVED: 'Removed bookmark',
  FAVORITE_ADDED: 'Favorited note',
  FAVORITE_REMOVED: 'Removed favorite',
  GOAL_CREATED: 'Created goal',
  GOAL_UPDATED: 'Updated goal',
  GOAL_ACTIVATED: 'Activated goal',
  GOAL_DEACTIVATED: 'Moved goal to Upcoming',
  GOAL_ARCHIVED: 'Archived goal',
  GOAL_RESTORED: 'Restored goal',
  GOAL_DELETED: 'Deleted goal',
  SIGNED_IN: 'Signed in',
  SIGNED_OUT: 'Signed out',
  OTHER_SESSIONS_REVOKED: 'Signed out other sessions',
  ALL_SESSIONS_REVOKED: 'Signed out all sessions',
  DEVICE_REGISTERED: 'Registered device',
  DEVICE_RENAMED: 'Renamed device',
};

const VALID_EVENT_TYPES = new Set<string>(Object.keys(EVENT_LABELS));

export function isNeuralChronicleEventType(value: unknown): value is NeuralChronicleEventType {
  return typeof value === 'string' && VALID_EVENT_TYPES.has(value);
}

/**
 * Returns a clean, human-readable action description for UI display.
 * Never exposes technical event enum names.
 */
export function describeChronicleEvent(eventType: NeuralChronicleEventType | string): string {
  if (isNeuralChronicleEventType(eventType)) {
    return EVENT_LABELS[eventType];
  }
  return 'Workspace activity';
}

const chronicleRefreshListeners = new Set<() => void>();

/**
 * In-memory listener registration for refreshing Neural Chronicle after confirmed
 * local mutations in the active session (no browser storage or polling).
 */
export function subscribeNeuralChronicleRefresh(listener: () => void): () => void {
  chronicleRefreshListeners.add(listener);
  return () => {
    chronicleRefreshListeners.delete(listener);
  };
}

export function notifyNeuralChronicleChanged(): void {
  for (const listener of chronicleRefreshListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  }
}

/**
 * Fetches the latest 20 Neural Chronicle entries directly from Supabase.
 * Strictly online-only: never reads from or writes to local/session/IndexedDB storage.
 */
export async function fetchNeuralChronicleEvents(options: {
  userId: string;
  limit?: number;
  client?: SupabaseClient<Database>;
}): Promise<NeuralChronicleEntry[]> {
  const { userId, limit = NEURAL_CHRONICLE_DISPLAY_LIMIT, client = supabase } = options;

  if (!userId || isSyncSessionRevoked()) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(limit, NEURAL_CHRONICLE_DISPLAY_LIMIT));

  const { data, error } = await client
    .from('neural_chronicle_events')
    .select(
      'id, event_type, resource_type, resource_id, resource_title, resource_slug, device_id, device_name_snapshot, occurred_at'
    )
    .eq('user_id', userId)
    .order('occurred_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(safeLimit);

  if (error) {
    throw new Error('Unable to load Neural Chronicle');
  }

  const entries: NeuralChronicleEntry[] = [];
  for (const row of data ?? []) {
    if (!isNeuralChronicleEventType(row.event_type)) continue;
    const occurredMs = Date.parse(row.occurred_at);
    entries.push({
      id: row.id,
      eventType: row.event_type,
      resourceType:
        row.resource_type === 'goal' ||
        row.resource_type === 'session' ||
        row.resource_type === 'device'
          ? row.resource_type
          : 'note',
      resourceId: row.resource_id ?? null,
      resourceTitle: row.resource_title || 'Untitled',
      resourceSlug: row.resource_slug ?? null,
      deviceId: row.device_id ?? null,
      deviceName: row.device_name_snapshot || 'Unknown device',
      occurredAt: Number.isFinite(occurredMs) ? occurredMs : Date.now(),
    });
  }

  return entries;
}

export interface ChronicleDateGroup {
  dateKey: LocalDateKey;
  label: string;
  entries: NeuralChronicleEntry[];
}

export function formatChronicleGroupLabel(
  dateKey: LocalDateKey,
  nowMs: number = Date.now()
): string {
  const todayKey = toLocalDateKey(nowMs);
  const yesterdayKey = toLocalDateKey(nowMs - 86_400_000);
  const [y, m, d] = dateKey.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);

  if (dateKey === todayKey) {
    return `Today, ${dateObj.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
    })}`;
  }

  if (dateKey === yesterdayKey) {
    return `Yesterday, ${dateObj.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
    })}`;
  }

  return dateObj.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatChronicleTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function groupChronicleEntriesByDate(
  entries: readonly NeuralChronicleEntry[],
  nowMs: number = Date.now()
): ChronicleDateGroup[] {
  const groups: ChronicleDateGroup[] = [];
  const byKey = new Map<LocalDateKey, ChronicleDateGroup>();

  for (const entry of entries) {
    const dateKey = toLocalDateKey(entry.occurredAt);
    let group = byKey.get(dateKey);
    if (!group) {
      group = {
        dateKey,
        label: formatChronicleGroupLabel(dateKey, nowMs),
        entries: [],
      };
      byKey.set(dateKey, group);
      groups.push(group);
    }
    group.entries.push(entry);
  }

  return groups;
}
