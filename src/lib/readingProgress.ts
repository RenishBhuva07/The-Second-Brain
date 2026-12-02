import { readStorage, writeStorage } from './storage.ts';
import type { Category, Topic } from '../types/content.ts';

export const LEGACY_READING_PROGRESS_STORAGE_KEY = 'second-brain.reading-progress';

/**
 * Shared reading progress thresholds across the entire application.
 * - not_started: progress <= 0.05
 * - in_progress: 0.05 < progress < 0.9
 * - completed: progress >= 0.9
 */
export const READING_PROGRESS_THRESHOLDS = {
  notStartedMax: 0.05,
  completedMin: 0.9,
} as const;

export type ReadingState = 'not_started' | 'in_progress' | 'completed';

/**
 * Shared reading measurement & short-note engagement constants.
 */
export const SHORT_NOTE_OVERFLOW_PX = 80;
export const SHORT_NOTE_MIN_DWELL_MS = 15_000;
export const SHORT_NOTE_MAX_DWELL_MS = 30_000;
export const SHORT_NOTE_MS_PER_WORD = 180;
export const READING_MOUNT_STABILIZATION_MS = 450;
export const READING_IDLE_TIMEOUT_MS = 45_000;

export function clampReadingProgress(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, Number(value.toFixed(4))));
}

export function classifyReadingProgressState(progress: unknown): ReadingState {
  const safe = clampReadingProgress(progress);
  if (safe >= READING_PROGRESS_THRESHOLDS.completedMin) return 'completed';
  if (safe > READING_PROGRESS_THRESHOLDS.notStartedMax) return 'in_progress';
  return 'not_started';
}

export function isReadingCompleted(progress: unknown): boolean {
  return classifyReadingProgressState(progress) === 'completed';
}

export function mergeMonotonicProgress(existing: unknown, incoming: unknown): number {
  return Math.max(clampReadingProgress(existing), clampReadingProgress(incoming));
}

export function mergeProgressMaps(
  base: Readonly<Record<string, number>>,
  incoming: Readonly<Record<string, number>>
): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const [slug, val] of Object.entries(base)) {
    const safe = clampReadingProgress(val);
    if (safe > 0) merged[slug] = safe;
  }
  for (const [slug, val] of Object.entries(incoming)) {
    merged[slug] = mergeMonotonicProgress(merged[slug], val);
  }
  return merged;
}

export interface ContentScrollMetrics {
  scrollY: number;
  viewportHeight: number;
  documentScrollHeight: number;
  contentTop: number;
  contentBottom: number;
  stickyHeaderHeight?: number;
}

export interface ReadingMeasurement {
  progress: number;
  isShortNote: boolean;
  endScrollY: number;
  contentHeight: number;
}

/**
 * Computes reading progress relative to the actual note content bounds,
 * ignoring supplementary sections (Neural Challenges, Neural Links, Related, Prev/Next)
 * and page footers positioned below `contentBottom`.
 */
export function computeContentReadingProgress(
  metrics: ContentScrollMetrics
): ReadingMeasurement {
  const scrollY = Math.max(0, Number.isFinite(metrics.scrollY) ? metrics.scrollY : 0);
  const viewportHeight = Math.max(
    1,
    Number.isFinite(metrics.viewportHeight) ? metrics.viewportHeight : 1
  );
  const documentScrollHeight = Math.max(
    viewportHeight,
    Number.isFinite(metrics.documentScrollHeight) ? metrics.documentScrollHeight : viewportHeight
  );
  const contentTop = Math.max(0, Number.isFinite(metrics.contentTop) ? metrics.contentTop : 0);
  const contentBottom = Math.max(
    contentTop,
    Number.isFinite(metrics.contentBottom) ? metrics.contentBottom : contentTop
  );
  const stickyHeaderHeight = Math.max(
    0,
    Number.isFinite(metrics.stickyHeaderHeight) ? metrics.stickyHeaderHeight ?? 0 : 0
  );

  const contentHeight = Math.max(0, contentBottom - contentTop);
  const maxDocScrollY = Math.max(0, documentScrollHeight - viewportHeight);
  const rawEndScrollY = Math.max(0, contentBottom - viewportHeight);
  const endScrollY = Math.min(maxDocScrollY, rawEndScrollY);
  const effectiveViewportSpace = Math.max(1, viewportHeight - stickyHeaderHeight);
  const isShortNote =
    endScrollY <= SHORT_NOTE_OVERFLOW_PX ||
    (contentHeight <= effectiveViewportSpace && endScrollY <= SHORT_NOTE_OVERFLOW_PX);

  if (endScrollY <= 0) {
    return {
      progress: 0,
      isShortNote: true,
      endScrollY: 0,
      contentHeight,
    };
  }

  return {
    progress: clampReadingProgress(scrollY / endScrollY),
    isShortNote,
    endScrollY,
    contentHeight,
  };
}

/**
 * Computes required active visible dwell time (ms) for short notes that fit
 * inside the viewport without requiring meaningful scrolling.
 */
export function computeRequiredShortNoteDwellMs(
  plainText?: string,
  readingTimeMinutes?: number
): number {
  const words = typeof plainText === 'string'
    ? plainText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  if (words > 0) {
    return Math.max(
      SHORT_NOTE_MIN_DWELL_MS,
      Math.min(SHORT_NOTE_MAX_DWELL_MS, words * SHORT_NOTE_MS_PER_WORD)
    );
  }

  if (typeof readingTimeMinutes === 'number' && Number.isFinite(readingTimeMinutes) && readingTimeMinutes > 0) {
    return Math.max(
      SHORT_NOTE_MIN_DWELL_MS,
      Math.min(SHORT_NOTE_MAX_DWELL_MS, Math.round(readingTimeMinutes * 15_000))
    );
  }

  return SHORT_NOTE_MIN_DWELL_MS;
}

export interface DwellTickInput {
  currentDwellMs: number;
  tickMs: number;
  isVisible: boolean;
  isStabilized: boolean;
  enabled: boolean;
  nowMs: number;
  lastInteractionAtMs: number;
  idleTimeoutMs?: number;
}

/**
 * Advances active reading dwell time only when enabled, stabilized, tab-visible,
 * and within the active-interaction idle window.
 */
export function advanceActiveReadingDwellMs(input: DwellTickInput): number {
  const {
    currentDwellMs,
    tickMs,
    isVisible,
    isStabilized,
    enabled,
    nowMs,
    lastInteractionAtMs,
    idleTimeoutMs = READING_IDLE_TIMEOUT_MS,
  } = input;

  if (!enabled || !isStabilized || !isVisible) return currentDwellMs;
  if (nowMs - lastInteractionAtMs > idleTimeoutMs) return currentDwellMs;
  return currentDwellMs + Math.max(0, tickMs);
}

export interface PersistableProgressInput {
  enabled: boolean;
  isStabilized: boolean;
  shortNoteCompleted: boolean;
  scrollProgress: number;
  hasUserScrolled: boolean;
  activeDwellMs: number;
}

/**
 * Determines whether live reading measurement qualifies for durable persistence,
 * preventing false completions from mount resets, loading states, or automatic hash jumps.
 */
export function resolvePersistableReadingProgress(
  input: PersistableProgressInput
): number | null {
  const {
    enabled,
    isStabilized,
    shortNoteCompleted,
    scrollProgress,
    hasUserScrolled,
    activeDwellMs,
  } = input;

  if (!enabled || !isStabilized) return null;
  if (shortNoteCompleted) return 1;

  const safeScroll = clampReadingProgress(scrollProgress);
  if (safeScroll <= 0) return null;

  if (safeScroll >= READING_PROGRESS_THRESHOLDS.completedMin) {
    return hasUserScrolled || activeDwellMs >= 5_000 ? safeScroll : null;
  }

  return hasUserScrolled ? safeScroll : null;
}

// ============================================================================
// USER-SCOPED LOCAL CACHE
// ============================================================================

export function getReadingProgressStorageKey(userId?: string | null): string {
  const trimmed = typeof userId === 'string' ? userId.trim() : '';
  return trimmed
    ? `${LEGACY_READING_PROGRESS_STORAGE_KEY}.${trimmed}`
    : LEGACY_READING_PROGRESS_STORAGE_KEY;
}

const memoryCaches = new Map<string, Record<string, number>>();

function sanitizeProgressRecord(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const sanitized: Record<string, number> = {};
  for (const [slug, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof slug !== 'string' || !slug.trim()) continue;
    const clamped = clampReadingProgress(val);
    if (clamped >= 0 && typeof val === 'number' && Number.isFinite(val)) {
      sanitized[slug] = clamped;
    }
  }
  return sanitized;
}

export function hasReadingProgressCache(userId?: string | null): boolean {
  const key = getReadingProgressStorageKey(userId);
  if (memoryCaches.has(key)) return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

export function getReadingProgress(userId?: string | null): Record<string, number> {
  const key = getReadingProgressStorageKey(userId);
  const cached = memoryCaches.get(key);
  if (cached !== undefined) return { ...cached };
  const loaded = sanitizeProgressRecord(readStorage<Record<string, unknown>>(key, {}));
  memoryCaches.set(key, loaded);
  return { ...loaded };
}

export function saveReadingProgress(
  slug: string,
  progress: number,
  userId?: string | null
): number {
  const key = getReadingProgressStorageKey(userId);
  const current = getReadingProgress(userId);
  const nextValue = mergeMonotonicProgress(current[slug], progress);
  if (current[slug] === nextValue) {
    return nextValue;
  }
  const next = { ...current, [slug]: nextValue };
  memoryCaches.set(key, next);
  writeStorage(key, next);
  return nextValue;
}

export function syncReadingProgressCache(
  progressMap: Readonly<Record<string, number>>,
  userId?: string | null
): Record<string, number> {
  const key = getReadingProgressStorageKey(userId);
  const sanitized = sanitizeProgressRecord(progressMap);
  memoryCaches.set(key, sanitized);
  writeStorage(key, sanitized);
  return { ...sanitized };
}

export function resetReadingProgressCache(userId?: string | null): void {
  if (userId === undefined) {
    memoryCaches.clear();
  } else {
    memoryCaches.delete(getReadingProgressStorageKey(userId));
  }
}

export function removeReadingProgress(slug: string, userId?: string | null): void {
  const keys = userId
    ? [getReadingProgressStorageKey(userId), LEGACY_READING_PROGRESS_STORAGE_KEY]
    : [LEGACY_READING_PROGRESS_STORAGE_KEY];

  for (const key of keys) {
    const scopeUserId = key === LEGACY_READING_PROGRESS_STORAGE_KEY ? undefined : userId;
    const current = getReadingProgress(scopeUserId);
    if (slug in current) {
      const rest = { ...current };
      delete rest[slug];
      memoryCaches.set(key, rest);
      writeStorage(key, rest);
    }
  }
}

// ============================================================================
// AGGREGATE STATISTICS
// ============================================================================

export interface LibraryReadingStats {
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  unstartedTopics: number;
  overallPercent: number;
  totalReadingTimeMinutes: number;
  minutesRead: number;
  estimatedMinutesRemaining: number;
}

export function calculateLibraryReadingStats(
  topics: Topic[],
  progressMap: Record<string, number> = getReadingProgress()
): LibraryReadingStats {
  const activeTopics = topics.filter((t) => !t.meta.isArchived);
  const totalTopics = activeTopics.length;
  let completedTopics = 0;
  let inProgressTopics = 0;
  let unstartedTopics = 0;
  let totalReadingTimeMinutes = 0;
  let minutesRead = 0;
  let estimatedMinutesRemaining = 0;

  for (const topic of activeTopics) {
    const readingTime = topic.meta.readingTime || 5;
    totalReadingTimeMinutes += readingTime;
    const progress = clampReadingProgress(progressMap[topic.meta.slug]);
    const state = classifyReadingProgressState(progress);

    if (state === 'completed') {
      completedTopics += 1;
      minutesRead += readingTime;
    } else if (state === 'in_progress') {
      inProgressTopics += 1;
      minutesRead += Math.round(readingTime * progress);
      estimatedMinutesRemaining += Math.max(1, Math.round(readingTime * (1 - progress)));
    } else {
      unstartedTopics += 1;
      estimatedMinutesRemaining += readingTime;
    }
  }

  const overallPercent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    completedTopics,
    inProgressTopics,
    unstartedTopics,
    overallPercent,
    totalReadingTimeMinutes,
    minutesRead,
    estimatedMinutesRemaining,
  };
}

export interface CategoryReadingProgress {
  categorySlug: string;
  categoryTitle: string;
  accent: string;
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  notStartedTopics: number;
  percent: number;
}

export function getCategoryReadingProgress(
  category: Category,
  topics: Topic[],
  progressMap: Record<string, number> = getReadingProgress()
): CategoryReadingProgress {
  const categoryTopics = topics.filter(
    (t) => !t.meta.isArchived && t.meta.category === category.slug
  );
  const totalTopics = categoryTopics.length;
  let completedTopics = 0;
  let inProgressTopics = 0;
  let notStartedTopics = 0;

  for (const topic of categoryTopics) {
    const state = classifyReadingProgressState(progressMap[topic.meta.slug]);
    if (state === 'completed') {
      completedTopics += 1;
    } else if (state === 'in_progress') {
      inProgressTopics += 1;
    } else {
      notStartedTopics += 1;
    }
  }

  const rawPercent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
  const percent = Math.min(100, Math.max(0, Number.isFinite(rawPercent) ? rawPercent : 0));

  return {
    categorySlug: category.slug,
    categoryTitle: category.title,
    accent: category.accent,
    totalTopics,
    completedTopics,
    inProgressTopics,
    notStartedTopics,
    percent,
  };
}
