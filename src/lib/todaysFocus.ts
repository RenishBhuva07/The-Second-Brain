import type { Note } from '../types/content.ts';
import type { RecentView } from '../context/UserDataContext.tsx';
import {
  evaluateNoteRevisionSchedule,
  type RevisionStore,
} from './revisionService.ts';
import { buildBacklinksIndex, extractTargetNoteIdsFromNote } from './neuralLinks.ts';
import { diffLocalDays, toLocalDateKey, type LocalDateKey } from './dateUtils.ts';
import {
  READING_PROGRESS_THRESHOLDS,
  classifyReadingProgressState,
} from './readingProgress.ts';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export const READING_UNREAD_MAX_PROGRESS = READING_PROGRESS_THRESHOLDS.notStartedMax;
export const READING_COMPLETED_MIN_PROGRESS = READING_PROGRESS_THRESHOLDS.completedMin;
export const DEFAULT_TODAYS_FOCUS_LIMIT = 4;

export type NoteReadingState = 'unread' | 'in_progress' | 'completed';

export type FocusPriorityTier =
  | 'overdue_revision'
  | 'due_today_revision'
  | 'ready_to_learn'
  | 'unfinished_reading'
  | 'connected_unread'
  | 'library_unread';

export interface FocusRevisionMeta {
  urgency: 'overdue' | 'due_today';
  daysOverdue: number;
  revisionCount: number;
  dueDate: number;
  lastRevisedAt: number | null;
}

export interface TodaysFocusItem {
  noteId: string;
  note: Note;
  tier: FocusPriorityTier;
  reasonLabel: string;
  readingState: NoteReadingState;
  readingProgress: number;
  viewedAt?: number;
  revision?: FocusRevisionMeta;
}

export interface CompletedFocusItem {
  noteId: string;
  note: Note;
  completedAt: number;
  kind: 'revision' | 'reading';
}

export interface TodaysFocusSummary {
  overdueCount: number;
  dueTodayCount: number;
  unfinishedCount: number;
  completedTodayCount: number;
  hasRecommended: boolean;
}

export interface TodaysFocusPlan {
  todayKey: LocalDateKey;
  subtitle: string;
  status: 'active' | 'caught_up' | 'empty';
  items: TodaysFocusItem[];
  overdueRevisions: TodaysFocusItem[];
  dueTodayRevisions: TodaysFocusItem[];
  unfinishedNotes: TodaysFocusItem[];
  recommendedNote: TodaysFocusItem | null;
  completedToday: CompletedFocusItem[];
  primaryActionItem: TodaysFocusItem | null;
  summary: TodaysFocusSummary;
}

/**
 * Classifies reading progress using the existing library thresholds
 * from `readingProgress.ts` (`<= 0.05` unread, `> 0.05 && < 0.9` in_progress, `>= 0.9` completed).
 */
export function classifyReadingState(progress: number): NoteReadingState {
  const state = classifyReadingProgressState(progress);
  return state === 'not_started' ? 'unread' : state;
}

function getDueRevisionForNote(params: {
  note: Note;
  revisions: RevisionStore;
  recentViewAt?: number;
  todayKey: LocalDateKey;
  timeZone?: string;
}): FocusRevisionMeta | null {
  const { note, revisions, recentViewAt, todayKey, timeZone } = params;
  const records = revisions[note.meta.slug] ?? [];
  const schedule = evaluateNoteRevisionSchedule({
    records,
    learnedAt: typeof recentViewAt === 'number' && records.length === 0 ? null : null,
    todayKey,
    timeZone,
  });

  if (!schedule) return null;

  if (schedule.urgency === 'overdue' || schedule.urgency === 'due_today') {
    return {
      urgency: schedule.urgency,
      daysOverdue: schedule.daysOverdue,
      revisionCount: schedule.revisionCount,
      dueDate: schedule.dueDate,
      lastRevisedAt: schedule.lastRevisedAt,
    };
  }

  return null;
}

function buildConnectedUnreadCandidates(params: {
  notes: Note[];
  recent: RecentView[];
  revisions: RevisionStore;
  readingProgress: Record<string, number>;
  seenNoteIds: Set<string>;
}): Array<{ note: Note; sourceTitle: string; linkKind: 'neural' | 'related'; recencyScore: number }> {
  const { notes, recent, revisions, readingProgress, seenNoteIds } = params;
  if (notes.length === 0) return [];

  const notesById = new Map(notes.map((n) => [n.id, n]));
  const notesBySlug = new Map(notes.map((n) => [n.meta.slug, n]));
  const backlinks = buildBacklinksIndex(notes);

  // Collect recently studied anchor notes (from recent views and revision history), newest first
  const anchorRecency = new Map<string, number>();
  for (const view of recent) {
    const note = notesBySlug.get(view.slug);
    if (!note) continue;
    const prev = anchorRecency.get(note.id) ?? 0;
    if (view.viewedAt > prev) anchorRecency.set(note.id, view.viewedAt);
  }
  for (const [slug, records] of Object.entries(revisions)) {
    const note = notesBySlug.get(slug);
    if (!note || records.length === 0) continue;
    const latest = records[0].revisedAt;
    const prev = anchorRecency.get(note.id) ?? 0;
    if (latest > prev) anchorRecency.set(note.id, latest);
  }

  const sortedAnchors = Array.from(anchorRecency.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id, ts]) => ({ note: notesById.get(id)!, ts }))
    .filter((a) => Boolean(a.note));

  const candidates = new Map<
    string,
    { note: Note; sourceTitle: string; linkKind: 'neural' | 'related'; recencyScore: number }
  >();

  for (const anchor of sortedAnchors) {
    // 1. Outgoing Neural Links
    const outgoingIds = extractTargetNoteIdsFromNote(anchor.note);
    for (const targetId of outgoingIds) {
      const target = notesById.get(targetId);
      if (!target || seenNoteIds.has(target.id)) continue;
      if (classifyReadingState(readingProgress[target.meta.slug] ?? 0) !== 'unread') continue;
      if (!candidates.has(target.id)) {
        candidates.set(target.id, {
          note: target,
          sourceTitle: anchor.note.meta.title,
          linkKind: 'neural',
          recencyScore: anchor.ts,
        });
      }
    }

    // 2. Incoming Neural Links (backlinks)
    const incomingNotes = backlinks.get(anchor.note.id) ?? [];
    for (const sourceNote of incomingNotes) {
      if (seenNoteIds.has(sourceNote.id)) continue;
      if (classifyReadingState(readingProgress[sourceNote.meta.slug] ?? 0) !== 'unread') continue;
      if (!candidates.has(sourceNote.id)) {
        candidates.set(sourceNote.id, {
          note: sourceNote,
          sourceTitle: anchor.note.meta.title,
          linkKind: 'neural',
          recencyScore: anchor.ts,
        });
      }
    }

    // 3. Metadata related slugs
    if (Array.isArray(anchor.note.meta.related)) {
      for (const relSlug of anchor.note.meta.related) {
        const target = notesBySlug.get(relSlug);
        if (!target || target.id === anchor.note.id || seenNoteIds.has(target.id)) continue;
        if (classifyReadingState(readingProgress[target.meta.slug] ?? 0) !== 'unread') continue;
        if (!candidates.has(target.id)) {
          candidates.set(target.id, {
            note: target,
            sourceTitle: anchor.note.meta.title,
            linkKind: 'related',
            recencyScore: anchor.ts,
          });
        }
      }
    }
  }

  return Array.from(candidates.values()).sort((a, b) => {
    if (a.linkKind !== b.linkKind) return a.linkKind === 'neural' ? -1 : 1;
    if (b.recencyScore !== a.recencyScore) return b.recencyScore - a.recencyScore;
    return a.note.meta.title.localeCompare(b.note.meta.title);
  });
}

function buildSubtitle(params: {
  notesCount: number;
  overdueCount: number;
  dueTodayCount: number;
  unfinishedCount: number;
  hasRecommended: boolean;
  completedTodayCount: number;
}): { subtitle: string; status: TodaysFocusPlan['status'] } {
  const {
    notesCount,
    overdueCount,
    dueTodayCount,
    unfinishedCount,
    hasRecommended,
    completedTodayCount,
  } = params;

  if (notesCount === 0) {
    return {
      subtitle: 'Add your first note to start building a daily study plan.',
      status: 'empty',
    };
  }

  const totalRevisionsDue = overdueCount + dueTodayCount;
  if (totalRevisionsDue > 0) {
    const parts: string[] = [];
    if (overdueCount > 0) {
      parts.push(`${overdueCount} overdue ${overdueCount === 1 ? 'revision' : 'revisions'}`);
    }
    if (dueTodayCount > 0) {
      parts.push(`${dueTodayCount} due today`);
    }
    if (unfinishedCount > 0) {
      parts.push(`${unfinishedCount} unfinished ${unfinishedCount === 1 ? 'note' : 'notes'}`);
    }
    return {
      subtitle: `${parts.join(' · ')}. Stay ahead of retention decay.`,
      status: 'active',
    };
  }

  if (unfinishedCount > 0) {
    return {
      subtitle: 'No revisions are due today. Continue where you left off.',
      status: 'active',
    };
  }

  if (hasRecommended) {
    return {
      subtitle:
        completedTodayCount > 0
          ? 'No revisions are due today. Explore something new today.'
          : 'No revisions are due today. Explore something new today.',
      status: 'active',
    };
  }

  return {
    subtitle: "You're all caught up for today.",
    status: 'caught_up',
  };
}

export interface BuildTodaysFocusInput {
  notes: Note[];
  revisions: RevisionStore;
  recent: RecentView[];
  readingProgress: Record<string, number>;
  learnedNoteIds?: ReadonlySet<string>;
  completedReadingTodayNoteIds?: ReadonlySet<string>;
  now?: number;
  timeZone?: string;
  limit?: number;
}

/**
 * Generates Today's Focus deterministically from existing notes, revisions,
 * recent views, and reading progress without creating artificial tasks.
 */
export function buildTodaysFocusPlan(input: BuildTodaysFocusInput): TodaysFocusPlan {
  const {
    notes,
    revisions,
    recent,
    readingProgress,
    learnedNoteIds,
    completedReadingTodayNoteIds,
    now = Date.now(),
    timeZone,
    limit = DEFAULT_TODAYS_FOCUS_LIMIT,
  } = input;

  const todayKey = toLocalDateKey(now, timeZone);

  // Filter out deleted, hidden, or archived notes explicitly
  const activeNotes = notes.filter((n) => !n.meta.isArchived);
  const activeBySlug = new Map(activeNotes.map((n) => [n.meta.slug, n]));
  const recentBySlug = new Map(recent.map((r) => [r.slug, r.viewedAt]));

  // Track items completed today (via recorded revisions, plus optional reading completions)
  const completedToday: CompletedFocusItem[] = [];
  const completedNoteIds = new Set<string>();

  for (const note of activeNotes) {
    const records = revisions[note.meta.slug] ?? [];
    const latestToday = records.find((r) => toLocalDateKey(r.revisedAt, timeZone) === todayKey);
    if (latestToday) {
      completedToday.push({
        noteId: note.id,
        note,
        completedAt: latestToday.revisedAt,
        kind: 'revision',
      });
      completedNoteIds.add(note.id);
    } else if (completedReadingTodayNoteIds?.has(note.id)) {
      completedToday.push({
        noteId: note.id,
        note,
        completedAt: now,
        kind: 'reading',
      });
      completedNoteIds.add(note.id);
    }
  }
  completedToday.sort((a, b) => b.completedAt - a.completedAt);

  if (activeNotes.length === 0) {
    const { subtitle, status } = buildSubtitle({
      notesCount: 0,
      overdueCount: 0,
      dueTodayCount: 0,
      unfinishedCount: 0,
      hasRecommended: false,
      completedTodayCount: 0,
    });
    return {
      todayKey,
      subtitle,
      status,
      items: [],
      overdueRevisions: [],
      dueTodayRevisions: [],
      unfinishedNotes: [],
      recommendedNote: null,
      completedToday,
      primaryActionItem: null,
      summary: {
        overdueCount: 0,
        dueTodayCount: 0,
        unfinishedCount: 0,
        completedTodayCount: completedToday.length,
        hasRecommended: false,
      },
    };
  }

  // Evaluate due revisions across all active notes
  const overduePool: Array<{ note: Note; revision: FocusRevisionMeta; progress: number; viewedAt?: number }> = [];
  const dueTodayPool: Array<{ note: Note; revision: FocusRevisionMeta; progress: number; viewedAt?: number }> = [];

  for (const note of activeNotes) {
    const viewedAt = recentBySlug.get(note.meta.slug);
    const rev = getDueRevisionForNote({
      note,
      revisions,
      recentViewAt: viewedAt,
      todayKey,
      timeZone,
    });
    if (!rev) continue;
    const progress = readingProgress[note.meta.slug] ?? 0;
    if (rev.urgency === 'overdue') {
      overduePool.push({ note, revision: rev, progress, viewedAt });
    } else {
      dueTodayPool.push({ note, revision: rev, progress, viewedAt });
    }
  }

  // Same-priority tie-break: oldest due date first
  overduePool.sort(
    (a, b) =>
      a.revision.dueDate - b.revision.dueDate ||
      b.revision.daysOverdue - a.revision.daysOverdue ||
      a.note.meta.title.localeCompare(b.note.meta.title)
  );
  dueTodayPool.sort(
    (a, b) =>
      a.revision.dueDate - b.revision.dueDate ||
      a.note.meta.title.localeCompare(b.note.meta.title)
  );

  // Deduplicate across all tiers strictly by stable `note.id`
  const seenNoteIds = new Set<string>();
  const items: TodaysFocusItem[] = [];
  const overdueRevisions: TodaysFocusItem[] = [];
  const dueTodayRevisions: TodaysFocusItem[] = [];
  const unfinishedNotes: TodaysFocusItem[] = [];

  // Tier 1: Overdue revisions
  for (const entry of overduePool) {
    if (items.length >= limit) break;
    if (seenNoteIds.has(entry.note.id)) continue;
    seenNoteIds.add(entry.note.id);

    const item: TodaysFocusItem = {
      noteId: entry.note.id,
      note: entry.note,
      tier: 'overdue_revision',
      reasonLabel:
        entry.revision.daysOverdue === 1
          ? '1 day overdue'
          : `${entry.revision.daysOverdue} days overdue`,
      readingState: classifyReadingState(entry.progress),
      readingProgress: entry.progress,
      viewedAt: entry.viewedAt,
      revision: entry.revision,
    };
    items.push(item);
    overdueRevisions.push(item);
  }

  // Tier 2: Revisions due today
  for (const entry of dueTodayPool) {
    if (items.length >= limit) break;
    if (seenNoteIds.has(entry.note.id)) continue;
    seenNoteIds.add(entry.note.id);

    const item: TodaysFocusItem = {
      noteId: entry.note.id,
      note: entry.note,
      tier: 'due_today_revision',
      reasonLabel: 'Revision due today',
      readingState: classifyReadingState(entry.progress),
      readingProgress: entry.progress,
      viewedAt: entry.viewedAt,
      revision: entry.revision,
    };
    items.push(item);
    dueTodayRevisions.push(item);
  }

  // Tier 3: Ready to Learn (reading completed, not yet marked learned)
  if (learnedNoteIds) {
    for (const note of activeNotes) {
      if (items.length >= limit) break;
      if (seenNoteIds.has(note.id)) continue;
      if (learnedNoteIds.has(note.id)) continue;
      const progress = readingProgress[note.meta.slug] ?? 0;
      if (classifyReadingState(progress) !== 'completed') continue;

      seenNoteIds.add(note.id);
      items.push({
        noteId: note.id,
        note,
        tier: 'ready_to_learn',
        reasonLabel: 'Completed reading · Ready to mark learned',
        readingState: 'completed',
        readingProgress: progress,
        viewedAt: recentBySlug.get(note.meta.slug),
      });
    }
  }

  // Tier 4: Recently viewed notes with incomplete reading progress
  const sortedRecent = [...recent].sort((a, b) => b.viewedAt - a.viewedAt);
  for (const view of sortedRecent) {
    if (items.length >= limit) break;
    const note = activeBySlug.get(view.slug);
    if (!note || seenNoteIds.has(note.id)) continue;
    const progress = readingProgress[note.meta.slug] ?? 0;
    const readingState = classifyReadingState(progress);
    if (readingState !== 'in_progress') continue;

    seenNoteIds.add(note.id);
    const item: TodaysFocusItem = {
      noteId: note.id,
      note,
      tier: 'unfinished_reading',
      reasonLabel: `${Math.round(progress * 100)}% read`,
      readingState,
      readingProgress: progress,
      viewedAt: view.viewedAt,
    };
    items.push(item);
    unfinishedNotes.push(item);
  }

  // Tier 4 & Tier 5: At most ONE recommended unread note when space allows
  let recommendedNote: TodaysFocusItem | null = null;
  if (items.length < limit) {
    const connected = buildConnectedUnreadCandidates({
      notes: activeNotes,
      recent,
      revisions,
      readingProgress,
      seenNoteIds,
    });

    if (connected.length > 0) {
      const top = connected[0];
      seenNoteIds.add(top.note.id);
      recommendedNote = {
        noteId: top.note.id,
        note: top.note,
        tier: 'connected_unread',
        reasonLabel:
          top.linkKind === 'neural'
            ? `Linked with ${top.sourceTitle}`
            : `Related to ${top.sourceTitle}`,
        readingState: 'unread',
        readingProgress: readingProgress[top.note.meta.slug] ?? 0,
      };
      items.push(recommendedNote);
    } else {
      // Tier 5: Unread library fallback (prefer featured, then existing order)
      const unreadFallback = activeNotes
        .filter(
          (n) =>
            !seenNoteIds.has(n.id) &&
            classifyReadingState(readingProgress[n.meta.slug] ?? 0) === 'unread'
        )
        .sort((a, b) => Number(Boolean(b.meta.featured)) - Number(Boolean(a.meta.featured)))[0];

      if (unreadFallback) {
        seenNoteIds.add(unreadFallback.id);
        recommendedNote = {
          noteId: unreadFallback.id,
          note: unreadFallback,
          tier: 'library_unread',
          reasonLabel: unreadFallback.meta.featured ? 'Featured unread concept' : 'Unread in library',
          readingState: 'unread',
          readingProgress: readingProgress[unreadFallback.meta.slug] ?? 0,
        };
        items.push(recommendedNote);
      }
    }
  }

  const { subtitle, status } = buildSubtitle({
    notesCount: activeNotes.length,
    overdueCount: overduePool.length,
    dueTodayCount: dueTodayPool.length,
    unfinishedCount: unfinishedNotes.length,
    hasRecommended: recommendedNote !== null,
    completedTodayCount: completedToday.length,
  });

  return {
    todayKey,
    subtitle,
    status,
    items,
    overdueRevisions,
    dueTodayRevisions,
    unfinishedNotes,
    recommendedNote,
    completedToday,
    primaryActionItem: items[0] ?? null,
    summary: {
      overdueCount: overduePool.length,
      dueTodayCount: dueTodayPool.length,
      unfinishedCount: unfinishedNotes.length,
      completedTodayCount: completedToday.length,
      hasRecommended: recommendedNote !== null,
    },
  };
}
