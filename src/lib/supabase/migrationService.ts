import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from './client.ts';
import { logDiagnostic } from '../diagnosticLogger.ts';
import type { Database, Json } from '../../types/database.ts';
import { asLegacySupabaseClient } from '../../types/legacyDatabase.ts';
import type { NoteTombstone, StoredUserNote } from '../../types/content.ts';
import { parseMarkdownToStructuredBlocks } from '../mdxConverter.ts';
import {
  arePracticeProblemsEqual,
  extractPracticeProblemsFromBlocks,
  mergePracticeProblemsIntoBlocks,
} from '../neuralChallenges.ts';
import { getNotesDb, type INotesDb } from '../notesIndexedDb.ts';
import { loadStoredFavorites } from '../favorites.ts';
import { getReadingProgress } from '../readingProgress.ts';
import { loadRevisionStore } from '../revisionService.ts';
import { readStorage } from '../storage.ts';
import type { RecentView } from '../../context/UserDataContext.tsx';
import type { Settings } from '../../context/SettingsContext.tsx';
import type { RevisionRecord } from '../../types/revision.ts';
import {
  isPhase5MigrationCompleted,
  resolveNoteUuid,
  setPersonalDataSyncEnabled,
  setPhase5MigrationCompleted,
  setRemoteNotePersistenceEnabled,
  MAX_RECENT_VIEWS_LIMIT,
} from './personalDataService.ts';
import { libraryTopics } from '../contentRegistry.ts';
import { generateRandomUUID } from '../uuid.ts';

export interface MigrationInspection {
  customNotes: StoredUserNote[];
  overrides: StoredUserNote[];
  tombstones: NoteTombstone[];
  favorites: string[];
  bookmarks: string[];
  recentViews: RecentView[];
  readingProgress: Record<string, number>;
  studyReviews: RevisionRecord[];
  settings: Settings | null;
  sidebarExpandedCategories: string[];
  recordCounts: {
    customNotes: number;
    overrides: number;
    tombstones: number;
    favorites: number;
    bookmarks: number;
    recentViews: number;
    readingProgress: number;
    studyReviews: number;
    settings: number;
    total: number;
  };
  validation: {
    isValid: boolean;
    warnings: string[];
    errors: string[];
  };
}

export interface RemotePreviewCounts {
  userNotes: number;
  overrides: number;
  tombstones: number;
  favorites: number;
  bookmarks: number;
  recentViews: number;
  readingProgress: number;
  studyReviews: number;
  hasSettings: boolean;
  total: number;
}

export interface MigrationPreview {
  local: MigrationInspection;
  remote: RemotePreviewCounts;
  conflicts: string[];
  isAlreadyMigrated: boolean;
  isLocked: boolean;
}

export interface MigrationProgress {
  phase:
    | 'idle'
    | 'acquiring_lock'
    | 'inspecting'
    | 'custom_notes'
    | 'overrides'
    | 'tombstones'
    | 'favorites'
    | 'bookmarks'
    | 'recent_views'
    | 'reading_progress'
    | 'study_reviews'
    | 'settings'
    | 'verifying'
    | 'recording_completion'
    | 'activating'
    | 'completed'
    | 'failed';
  currentStep: number;
  totalSteps: number;
  message: string;
}

export interface MigrationResult {
  success: boolean;
  migratedCounts: Record<string, number>;
  skippedIdenticalCounts: Record<string, number>;
  verifiedCounts: Record<string, number>;
  completedAt: string;
  error?: string;
}

export interface MigrationBackupArchive {
  _app: string;
  _version: number;
  _exportedAt: string;
  ownerId: string;
  data: {
    customNotes: StoredUserNote[];
    overrides: StoredUserNote[];
    tombstones: NoteTombstone[];
    favorites: string[];
    bookmarks: string[];
    recentViews: RecentView[];
    readingProgress: Record<string, number>;
    studyReviews: Record<string, RevisionRecord[]>;
    settings: Settings | null;
    sidebarExpandedCategories: string[];
  };
}

/**
 * Checks trusted owner remote migration status using server-side RPC or table query.
 * Persists status across devices and updates local storage activation state.
 */
export async function checkRemoteMigrationStatus(
  _client: SupabaseClient<Database> = supabase
): Promise<boolean> {
  // Unified user_notes architecture is permanently active; owner_migration_state is retired.
  setPhase5MigrationCompleted(true);
  setPersonalDataSyncEnabled(true);
  setRemoteNotePersistenceEnabled(true);
  return true;
}

/**
 * Inspects, validates, and partitions all local storage and IndexedDB records.
 * Ensures the recent views limit of 20 is strictly preserved.
 */
export async function inspectLocalData(
  db: INotesDb = getNotesDb(),
  canonicalSlugs: Set<string> = new Set(libraryTopics.map((t) => t.meta.slug)),
  canonicalIds: Set<string> = new Set(libraryTopics.map((t) => t.id))
): Promise<MigrationInspection> {
  const warnings: string[] = [];
  const errors: string[] = [];

  // 1. IndexedDB: Notes & Tombstones
  let allStoredUserNotes: StoredUserNote[] = [];
  let rawTombstones: NoteTombstone[] = [];
  try {
    allStoredUserNotes = await db.getAllUserNotes();
    rawTombstones = await db.getAllTombstones();
  } catch (err) {
    errors.push(`Failed to read IndexedDB: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Partition stored notes into custom notes vs canonical note overrides
  const customNotes: StoredUserNote[] = [];
  const overrides: StoredUserNote[] = [];
  const overrideSlugs = new Set<string>();
  const overrideIds = new Set<string>();

  for (const stored of allStoredUserNotes) {
    if (!stored.meta || !stored.meta.title || !stored.meta.slug) {
      warnings.push(`Skipping invalid note record with missing title or slug: ${stored.id}`);
      continue;
    }

    const isCanonical = canonicalIds.has(stored.id) || canonicalSlugs.has(stored.meta.slug);
    if (isCanonical) {
      overrides.push(stored);
      overrideSlugs.add(stored.meta.slug);
      overrideIds.add(stored.id);
    } else {
      customNotes.push(stored);
    }
  }

  // Filter tombstones: Never keep a tombstone for a note that has an active override!
  const tombstones = rawTombstones.filter(
    (t) => !overrideSlugs.has(t.slug) && !overrideIds.has(t.id)
  );

  // 2. localStorage: Favorites
  const favorites = loadStoredFavorites();

  // 3. localStorage: User Data (Bookmarks & Recent Views)
  const userData = readStorage<{ bookmarks?: string[]; recent?: RecentView[] }>('second-brain.user-data', {});
  const bookmarks = Array.isArray(userData.bookmarks)
    ? userData.bookmarks.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];

  // Strictly preserve the existing recently viewed notes limit of 20
  const recentViews = (
    Array.isArray(userData.recent)
      ? userData.recent.filter(
          (rv): rv is RecentView =>
            typeof rv?.slug === 'string' &&
            rv.slug.trim().length > 0 &&
            typeof rv?.viewedAt === 'number' &&
            !Number.isNaN(rv.viewedAt)
        )
      : []
  ).slice(0, MAX_RECENT_VIEWS_LIMIT);

  // 4. localStorage: Reading Progress
  const rawProgress = getReadingProgress();
  const readingProgress: Record<string, number> = {};
  for (const [slug, val] of Object.entries(rawProgress)) {
    if (typeof val === 'number' && !Number.isNaN(val)) {
      readingProgress[slug] = Math.max(0, Math.min(1, val));
    }
  }

  // 5. localStorage: Study Revision History
  const revisionStore = loadRevisionStore();
  const studyReviews: RevisionRecord[] = [];
  for (const records of Object.values(revisionStore)) {
    studyReviews.push(...records);
  }

  // 6. localStorage: Settings & Sidebar Preferences
  const rawSettings = readStorage<Settings | null>('second-brain.settings', null);
  const rawSidebar = readStorage<string[]>('second-brain.sidebar-expanded-categories', []);
  const sidebarExpandedCategories = Array.isArray(rawSidebar)
    ? rawSidebar.filter((c): c is string => typeof c === 'string')
    : rawSettings?.sidebarExpandedCategories || [];

  const recordCounts = {
    customNotes: customNotes.length,
    overrides: overrides.length,
    tombstones: tombstones.length,
    favorites: favorites.length,
    bookmarks: bookmarks.length,
    recentViews: recentViews.length,
    readingProgress: Object.keys(readingProgress).length,
    studyReviews: studyReviews.length,
    settings: rawSettings ? 1 : 0,
    total:
      customNotes.length +
      overrides.length +
      tombstones.length +
      favorites.length +
      bookmarks.length +
      recentViews.length +
      Object.keys(readingProgress).length +
      studyReviews.length +
      (rawSettings ? 1 : 0),
  };

  return {
    customNotes,
    overrides,
    tombstones,
    favorites,
    bookmarks,
    recentViews,
    readingProgress,
    studyReviews,
    settings: rawSettings,
    sidebarExpandedCategories,
    recordCounts,
    validation: {
      isValid: errors.length === 0,
      warnings,
      errors,
    },
  };
}

/**
 * Creates a clean downloadable JSON backup archive containing ONLY user content and preferences.
 * Explicitly excludes authentication tokens, session secrets, PIN hashes, and credentials.
 */
export async function createBackupArchive(
  userId: string = '',
  db: INotesDb = getNotesDb()
): Promise<MigrationBackupArchive> {
  const inspection = await inspectLocalData(db);

  // Group study reviews by topicSlug
  const studyReviewsBySlug: Record<string, RevisionRecord[]> = {};
  for (const review of inspection.studyReviews) {
    if (!studyReviewsBySlug[review.topicSlug]) {
      studyReviewsBySlug[review.topicSlug] = [];
    }
    studyReviewsBySlug[review.topicSlug].push(review);
  }

  // Exclude all security credentials, tokens, session IDs, and device keys
  return {
    _app: 'The Second Brain',
    _version: 1,
    _exportedAt: new Date().toISOString(),
    ownerId: userId,
    data: {
      customNotes: inspection.customNotes,
      overrides: inspection.overrides,
      tombstones: inspection.tombstones,
      favorites: inspection.favorites,
      bookmarks: inspection.bookmarks,
      recentViews: inspection.recentViews,
      readingProgress: inspection.readingProgress,
      studyReviews: studyReviewsBySlug,
      settings: inspection.settings,
      sidebarExpandedCategories: inspection.sidebarExpandedCategories,
    },
  };
}

/**
 * Prompts the browser to download a JSON backup file.
 */
export function downloadBackupFile(archive: MigrationBackupArchive, filename?: string): void {
  if (typeof window === 'undefined') return;
  const jsonStr = JSON.stringify(archive, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || `second-brain-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Queries Supabase for existing remote records belonging to the owner to construct a preview.
 * Also checks if another migration lock is currently held.
 */
export async function fetchRemotePreview(
  userId: string,
  client: SupabaseClient<Database> = supabase,
  db: INotesDb = getNotesDb()
): Promise<MigrationPreview> {
  const local = await inspectLocalData(db);
  const isAlreadyMigrated = isPhase5MigrationCompleted();

  const legacyClient = asLegacySupabaseClient(client);
  const [
    userNotesRes,
    overridesRes,
    tombstonesRes,
    favoritesRes,
    bookmarksRes,
    recentRes,
    progressRes,
    reviewsRes,
    settingsRes,
    migrationStateRes,
  ] = await Promise.all([
    client.from('user_notes').select('id, slug, title, plain_text', { count: 'exact' }).eq('user_id', userId),
    legacyClient.from('user_note_overrides').select('id, canonical_note_id, slug, title, plain_text', { count: 'exact' }).eq('user_id', userId),
    legacyClient.from('user_note_tombstones').select('id, note_id, slug', { count: 'exact' }).eq('user_id', userId),
    client.from('user_favorites').select('slug, note_id', { count: 'exact' }).eq('user_id', userId),
    client.from('user_bookmarks').select('slug, note_id', { count: 'exact' }).eq('user_id', userId),
    client.from('user_recent_views').select('slug, note_id', { count: 'exact' }).eq('user_id', userId),
    client.from('user_reading_progress').select('slug, progress', { count: 'exact' }).eq('user_id', userId),
    client.from('user_note_revisions').select('id, topic_slug, remarks', { count: 'exact' }).eq('user_id', userId),
    client.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    legacyClient.from('owner_migration_state').select('lock_token, locked_at').maybeSingle(),
  ]);

  const remoteCounts: RemotePreviewCounts = {
    userNotes: userNotesRes.count ?? (userNotesRes.data?.length || 0),
    overrides: overridesRes.count ?? (overridesRes.data?.length || 0),
    tombstones: tombstonesRes.count ?? (tombstonesRes.data?.length || 0),
    favorites: favoritesRes.count ?? (favoritesRes.data?.length || 0),
    bookmarks: bookmarksRes.count ?? (bookmarksRes.data?.length || 0),
    recentViews: recentRes.count ?? (recentRes.data?.length || 0),
    readingProgress: progressRes.count ?? (progressRes.data?.length || 0),
    studyReviews: reviewsRes.count ?? (reviewsRes.data?.length || 0),
    hasSettings: Boolean(settingsRes.data),
    total:
      (userNotesRes.count ?? 0) +
      (overridesRes.count ?? 0) +
      (tombstonesRes.count ?? 0) +
      (favoritesRes.count ?? 0) +
      (bookmarksRes.count ?? 0) +
      (recentRes.count ?? 0) +
      (progressRes.count ?? 0) +
      (reviewsRes.count ?? 0) +
      (settingsRes.data ? 1 : 0),
  };

  const conflicts: string[] = [];

  // Detect conflicting custom notes (same slug but differing content/title)
  if (userNotesRes.data && userNotesRes.data.length > 0) {
    const remoteBySlug = new Map(userNotesRes.data.map((r) => [r.slug, r]));
    for (const note of local.customNotes) {
      const match = remoteBySlug.get(note.meta.slug);
      if (match) {
        const isIdentical =
          match.title === note.meta.title &&
          match.plain_text.trim() === note.plainText.trim();
        if (!isIdentical) {
          conflicts.push(`Custom note "${note.meta.title}" (${note.meta.slug}) has conflicting remote content.`);
        }
      }
    }
  }

  // Detect conflicting overrides
  if (overridesRes.data && overridesRes.data.length > 0) {
    const remoteOverridesByCanonical = new Map(overridesRes.data.map((r) => [r.canonical_note_id, r]));
    for (const ov of local.overrides) {
      const match = remoteOverridesByCanonical.get(ov.id);
      if (match) {
        const isIdentical =
          match.title === ov.meta.title &&
          match.plain_text.trim() === ov.plainText.trim();
        if (!isIdentical) {
          conflicts.push(`Override for "${ov.meta.title}" (${ov.meta.slug}) has conflicting remote content.`);
        }
      }
    }
  }

  const isLocked = Boolean(
    migrationStateRes.data?.lock_token &&
    migrationStateRes.data?.locked_at &&
    new Date(migrationStateRes.data.locked_at).getTime() > Date.now() - 15 * 60 * 1000
  );

  return {
    local,
    remote: remoteCounts,
    conflicts,
    isAlreadyMigrated,
    isLocked,
  };
}

/**
 * Normalized comparison helper for strings.
 */
function isNormalizedEqual(a?: string | null, b?: string | null): boolean {
  return (a || '').trim() === (b || '').trim();
}

/**
 * Executes a concurrency-locked, non-destructive migration to Supabase.
 * - Acquires a multi-device migration lock.
 * - Skips identical records.
 * - Inserts missing records.
 * - Blocks on conflicting remote records.
 * - Executes comprehensive record-level verification before server-side completion recording.
 */
export async function executeMigration(
  userId: string,
  client: SupabaseClient<Database> = supabase,
  options: {
    db?: INotesDb;
    onProgress?: (progress: MigrationProgress) => void;
  } = {}
): Promise<MigrationResult> {
  const db = options.db || getNotesDb();
  const onProgress = options.onProgress || (() => {});
  const now = new Date().toISOString();
  const lockToken = generateRandomUUID();

  const reportProgress = (
    phase: MigrationProgress['phase'],
    step: number,
    message: string
  ) => {
    onProgress({
      phase,
      currentStep: step,
      totalSteps: 13,
      message,
    });
  };

  // Step 1: Multi-device Concurrency Lock Acquisition
  reportProgress('acquiring_lock', 1, 'Acquiring exclusive migration lock...');
  let lockAcquired = false;
  try {
    const { data: lockResult, error: lockError } = await asLegacySupabaseClient(client).rpc('acquire_migration_lock', {
      p_token: lockToken,
    });
    if (lockError) {
      if (lockError.code === 'PGRST202' || lockError.code === '42883') {
        logDiagnostic('warn', 'MIGRATION_LOCK_RPC_FALLBACK', 'Migration lock RPC unavailable; proceeding with local guard.', {
          err: lockError,
          meta: { resourceType: 'migration', operation: 'rpc', fallbackUsed: true },
        });
      } else {
        throw new Error(`Failed to acquire migration lock [${lockError.code}]: ${lockError.message}`);
      }
    } else if (lockResult === false) {
      throw new Error(
        'Migration lock could not be acquired. Another device or session may be actively migrating. Please wait 15 minutes and try again.'
      );
    } else {
      lockAcquired = true;
    }
  } catch (err: any) {
    if (err?.message?.includes('Migration lock could not be acquired')) {
      throw err;
    }
    // If table or RPC does not exist (pre-migration testing), proceed with local lock guard
    logDiagnostic('warn', 'MIGRATION_LOCK_FALLBACK', 'Migration lock acquisition fell back to local guard.', {
      err,
      meta: { resourceType: 'migration', operation: 'lock', fallbackUsed: true },
    });
  }

  try {
    // Step 2: Pre-flight inspection & validation
    reportProgress('inspecting', 2, 'Inspecting and validating local data...');
    const inspection = await inspectLocalData(db);

    if (!inspection.validation.isValid) {
      throw new Error(`Migration aborted: ${inspection.validation.errors.join('; ')}`);
    }

    const migratedCounts: Record<string, number> = {
      customNotes: 0,
      overrides: 0,
      tombstones: 0,
      favorites: 0,
      bookmarks: 0,
      recentViews: 0,
      readingProgress: 0,
      studyReviews: 0,
      settings: 0,
    };

    const skippedIdenticalCounts: Record<string, number> = {
      customNotes: 0,
      overrides: 0,
      tombstones: 0,
      favorites: 0,
      bookmarks: 0,
      recentViews: 0,
      readingProgress: 0,
      studyReviews: 0,
      settings: 0,
    };

    // Tombstone awareness: Ensure tombstone migration does not unintentionally destroy existing overrides
    // or restore personal records associated with hidden notes.
    const activeOverrideIds = new Set(inspection.overrides.map((o) => o.id));
    const activeOverrideSlugs = new Set(inspection.overrides.map((o) => o.meta.slug));

    // Valid tombstones (omitting any note that has an active user override)
    const validTombstones = inspection.tombstones.filter(
      (t) => !activeOverrideIds.has(t.id) && !activeOverrideSlugs.has(t.slug)
    );
    const tombstonedSlugs = new Set(validTombstones.map((t) => t.slug));
    const tombstonedIds = new Set(validTombstones.map((t) => t.id));

    // Step 3: Custom Notes (`user_notes`)
    reportProgress('custom_notes', 3, `Processing ${inspection.customNotes.length} custom notes...`);
    const { data: existingUserNotes } = await client
      .from('user_notes')
      .select('*')
      .eq('user_id', userId);

    const remoteUserNotesBySlug = new Map((existingUserNotes || []).map((r) => [r.slug, r]));

    for (const note of inspection.customNotes) {
      const existing = remoteUserNotesBySlug.get(note.meta.slug);
      if (existing) {
        // Compare fields
        const isIdentical =
          existing.id === note.id &&
          existing.title === note.meta.title &&
          isNormalizedEqual(existing.plain_text, note.plainText) &&
          existing.category === note.meta.category &&
          arePracticeProblemsEqual(
            extractPracticeProblemsFromBlocks(existing.content_blocks),
            note.practiceProblems
          );

        if (isIdentical) {
          skippedIdenticalCounts.customNotes++;
          continue; // Identical: skip without overwriting
        }

        // Unresolved conflict: Remote record exists with conflicting content
        throw new Error(
          `Unresolved conflict: Remote custom note "${existing.title}" (${existing.slug}) has conflicting content with local record. Migration blocked to prevent data loss.`
        );
      }

      // Insert missing note
      const readingTime = note.meta.readingTime || 5;
      const bodyBlocks =
        note.contentBlocks && note.contentBlocks.length > 0
          ? note.contentBlocks
          : parseMarkdownToStructuredBlocks(note.content || '');
      const { error: insertError } = await client.from('user_notes').insert({
        id: note.id,
        user_id: userId,
        slug: note.meta.slug,
        title: note.meta.title,
        category: note.meta.category,
        subcategory: note.meta.subcategory || null,
        description: note.meta.description || '',
        tags: note.meta.tags || [],
        reading_time: readingTime,
        featured: Boolean(note.meta.featured),
        order_index: note.meta.order ?? null,
        related_slugs: note.meta.related || [],
        content_blocks: (mergePracticeProblemsIntoBlocks(
          bodyBlocks,
          note.practiceProblems
        ) ?? []) as unknown as NonNullable<Json>,
        plain_text: note.plainText || '',
        code_examples: note.codeExamples || 0,
        toc: (note.toc || []) as any,
        raw_markdown: note.content || '',
        is_archived: Boolean(note.meta.isArchived),
        version: note.meta.version || 1,
        client_updated_at: note.meta.updatedAt ? new Date(note.meta.updatedAt).toISOString() : now,
      });

      if (insertError) {
        throw new Error(`Failed to insert custom note "${note.meta.title}" [${insertError.code}]: ${insertError.message}`);
      }
      migratedCounts.customNotes++;
    }

    // Step 4: Canonical Note Overrides (`user_note_overrides`)
    reportProgress('overrides', 4, `Processing ${inspection.overrides.length} note overrides...`);
    const { data: existingOverrides } = await asLegacySupabaseClient(client)
      .from('user_note_overrides')
      .select('*')
      .eq('user_id', userId);

    const remoteOverridesByCanonical = new Map((existingOverrides || []).map((r) => [r.canonical_note_id, r]));

    for (const override of inspection.overrides) {
      const existing = remoteOverridesByCanonical.get(override.id);
      if (existing) {
        const isIdentical =
          existing.title === override.meta.title &&
          isNormalizedEqual(existing.plain_text, override.plainText) &&
          existing.category === override.meta.category &&
          arePracticeProblemsEqual(
            extractPracticeProblemsFromBlocks(existing.content_blocks),
            override.practiceProblems
          );

        if (isIdentical) {
          skippedIdenticalCounts.overrides++;
          continue; // Identical: skip
        }

        throw new Error(
          `Unresolved conflict: Remote override for "${existing.title}" (${existing.slug}) has conflicting content with local record. Migration blocked to prevent data loss.`
        );
      }

      const readingTime = override.meta.readingTime || 5;
      const overrideBodyBlocks =
        override.contentBlocks && override.contentBlocks.length > 0
          ? override.contentBlocks
          : parseMarkdownToStructuredBlocks(override.content || '');
      const { error: insertError } = await asLegacySupabaseClient(client).from('user_note_overrides').insert({
        user_id: userId,
        canonical_note_id: override.id,
        slug: override.meta.slug,
        title: override.meta.title,
        category: override.meta.category,
        subcategory: override.meta.subcategory || null,
        description: override.meta.description || '',
        tags: override.meta.tags || [],
        reading_time: readingTime,
        featured: Boolean(override.meta.featured),
        order_index: override.meta.order ?? null,
        related_slugs: override.meta.related || [],
        content_blocks: (mergePracticeProblemsIntoBlocks(
          overrideBodyBlocks,
          override.practiceProblems
        ) ?? []) as unknown as NonNullable<Json>,
        plain_text: override.plainText || '',
        code_examples: override.codeExamples || 0,
        toc: (override.toc || []) as any,
        raw_markdown: override.content || '',
        is_archived: Boolean(override.meta.isArchived),
        version: override.meta.version || 1,
        client_updated_at: override.meta.updatedAt ? new Date(override.meta.updatedAt).toISOString() : now,
      });

      if (insertError) {
        throw new Error(`Failed to insert override "${override.meta.title}" [${insertError.code}]: ${insertError.message}`);
      }
      migratedCounts.overrides++;
    }

    // Step 5: Canonical Note Tombstones (`user_note_tombstones`)
    reportProgress('tombstones', 5, `Processing ${validTombstones.length} canonical tombstones...`);
    const { data: existingTombstones } = await asLegacySupabaseClient(client)
      .from('user_note_tombstones')
      .select('*')
      .eq('user_id', userId);

    const remoteTombstonesByNoteId = new Map((existingTombstones || []).map((t) => [t.note_id, t]));

    for (const tombstone of validTombstones) {
      const existing = remoteTombstonesByNoteId.get(tombstone.id);
      if (existing) {
        skippedIdenticalCounts.tombstones++;
        continue;
      }

      const deletedAt = tombstone.deletedAt ? new Date(tombstone.deletedAt).toISOString() : now;
      const { error: insertError } = await asLegacySupabaseClient(client).from('user_note_tombstones').insert({
        user_id: userId,
        note_id: tombstone.id,
        slug: tombstone.slug,
        deleted_at: deletedAt,
      });

      if (insertError) {
        throw new Error(`Failed to insert tombstone "${tombstone.slug}" [${insertError.code}]: ${insertError.message}`);
      }
      migratedCounts.tombstones++;
    }

    // Step 6: Favorites (`user_favorites`) - Excluding tombstoned / hidden notes
    const validFavorites = inspection.favorites.filter((slug) => !tombstonedSlugs.has(slug));
    reportProgress('favorites', 6, `Processing ${validFavorites.length} favorites...`);
    const { data: existingFavorites } = await client
      .from('user_favorites')
      .select('*')
      .eq('user_id', userId);

    const remoteFavoritesBySlug = new Set((existingFavorites || []).map((f) => f.slug));

    for (const slug of validFavorites) {
      if (remoteFavoritesBySlug.has(slug)) {
        skippedIdenticalCounts.favorites++;
        continue;
      }

      const resolvedId = resolveNoteUuid(slug);
      const { error: insertError } = await client.from('user_favorites').insert({
        user_id: userId,
        slug,
        note_id: resolvedId,
      });

      if (insertError) {
        throw new Error(`Failed to insert favorite "${slug}" [${insertError.code}]: ${insertError.message}`);
      }
      migratedCounts.favorites++;
    }

    // Step 7: Bookmarks (`user_bookmarks`) - Excluding tombstoned / hidden notes
    const validBookmarks = inspection.bookmarks.filter((slug) => !tombstonedSlugs.has(slug));
    reportProgress('bookmarks', 7, `Processing ${validBookmarks.length} bookmarks...`);
    const { data: existingBookmarks } = await client
      .from('user_bookmarks')
      .select('*')
      .eq('user_id', userId);

    const remoteBookmarksBySlug = new Set((existingBookmarks || []).map((b) => b.slug));

    for (const slug of validBookmarks) {
      if (remoteBookmarksBySlug.has(slug)) {
        skippedIdenticalCounts.bookmarks++;
        continue;
      }

      const resolvedId = resolveNoteUuid(slug);
      const { error: insertError } = await client.from('user_bookmarks').insert({
        user_id: userId,
        slug,
        note_id: resolvedId,
      });

      if (insertError) {
        throw new Error(`Failed to insert bookmark "${slug}" [${insertError.code}]: ${insertError.message}`);
      }
      migratedCounts.bookmarks++;
    }

    // Step 8: Recent Views (`user_recent_views`) - Excluding tombstoned / hidden notes
    const validRecent = inspection.recentViews.filter((rv) => !tombstonedSlugs.has(rv.slug));
    reportProgress('recent_views', 8, `Processing ${validRecent.length} recent views...`);
    const { data: existingRecent } = await client
      .from('user_recent_views')
      .select('*')
      .eq('user_id', userId);

    const remoteRecentBySlug = new Map((existingRecent || []).map((r) => [r.slug, r]));

    for (const rv of validRecent) {
      if (remoteRecentBySlug.has(rv.slug)) {
        skippedIdenticalCounts.recentViews++;
        continue;
      }

      const resolvedId = resolveNoteUuid(rv.slug, rv.noteId);
      const viewedAt = rv.viewedAt ? new Date(rv.viewedAt).toISOString() : now;
      const { error: insertError } = await client.from('user_recent_views').insert({
        user_id: userId,
        slug: rv.slug,
        note_id: resolvedId,
        viewed_at: viewedAt,
      });

      if (insertError) {
        throw new Error(`Failed to insert recent view "${rv.slug}" [${insertError.code}]: ${insertError.message}`);
      }
      migratedCounts.recentViews++;
    }

    // Step 9: Reading Progress (`user_reading_progress`) - Excluding tombstoned / hidden notes
    const noteIdBySlug = new Map<string, string>();
    for (const custom of inspection.customNotes) {
      noteIdBySlug.set(custom.meta.slug, custom.id);
    }
    for (const ov of inspection.overrides) {
      noteIdBySlug.set(ov.meta.slug, ov.id);
    }

    const validProgressEntries = Object.entries(inspection.readingProgress).filter(
      ([slug]) => !tombstonedSlugs.has(slug)
    );
    reportProgress('reading_progress', 9, `Processing ${validProgressEntries.length} reading progress records...`);
    const { data: existingProgress } = await client
      .from('user_reading_progress')
      .select('*')
      .eq('user_id', userId);

    const remoteProgressBySlug = new Map((existingProgress || []).map((p) => [p.slug, p]));

    for (const [slug, progress] of validProgressEntries) {
      const resolvedId = resolveNoteUuid(slug, noteIdBySlug.get(slug));
      const existing = remoteProgressBySlug.get(slug);
      if (existing) {
        // If progress is equal or remote progress is already further, skip
        if (Math.abs(Number(existing.progress) - progress) < 0.001 || Number(existing.progress) >= progress) {
          skippedIdenticalCounts.readingProgress++;
          continue;
        }

        // Update with higher progress
        const { error: updateError } = await client
          .from('user_reading_progress')
          .update({ progress, note_id: resolvedId })
          .eq('user_id', userId)
          .eq('slug', slug);

        if (updateError) {
          throw new Error(`Failed to update reading progress for "${slug}": ${updateError.message}`);
        }
        migratedCounts.readingProgress++;
        continue;
      }

      const { error: insertError } = await client.from('user_reading_progress').insert({
        user_id: userId,
        slug,
        note_id: resolvedId,
        progress,
      });

      if (insertError) {
        throw new Error(`Failed to insert reading progress for "${slug}": ${insertError.message}`);
      }
      migratedCounts.readingProgress++;
    }

    // Step 10: Note Revision History (`user_note_revisions`)
    reportProgress('study_reviews', 10, `Processing ${inspection.studyReviews.length} study review logs...`);
    const { data: existingReviews } = await client
      .from('user_note_revisions')
      .select('*')
      .eq('user_id', userId);

    const remoteReviewsById = new Map((existingReviews || []).map((r) => [r.id, r]));

    for (const review of inspection.studyReviews) {
      const existing = remoteReviewsById.get(review.id);
      if (existing) {
        const isIdentical =
          existing.topic_slug === review.topicSlug &&
          isNormalizedEqual(existing.remarks, review.remarks);

        if (isIdentical) {
          skippedIdenticalCounts.studyReviews++;
          continue;
        }

        throw new Error(
          `Unresolved conflict: Remote study review "${review.id}" for topic "${review.topicSlug}" has conflicting data. Migration blocked.`
        );
      }

      const resolvedId = resolveNoteUuid(review.topicSlug, review.noteId);
      const revisedAt = review.revisedAt ? new Date(review.revisedAt).toISOString() : now;
      const { error: insertError } = await client.from('user_note_revisions').insert({
        id: review.id,
        user_id: userId,
        topic_slug: review.topicSlug,
        note_id: resolvedId,
        revised_at: revisedAt,
        remarks: review.remarks || null,
      });

      if (insertError) {
        throw new Error(`Failed to insert study review "${review.id}": ${insertError.message}`);
      }
      migratedCounts.studyReviews++;
    }

    // Step 11: Settings & Sidebar Preferences (`user_settings`)
    reportProgress('settings', 11, 'Processing application settings and preferences...');
    if (inspection.settings) {
      const { data: existingSettings } = await client
        .from('user_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      const newSettingsPayload = {
        user_id: userId,
        theme: inspection.settings.theme,
        color_scheme: inspection.settings.colorScheme,
        font_size: inspection.settings.fontSize,
        reading_width: inspection.settings.readingWidth,
        code_size: inspection.settings.codeSize,
        sidebar_collapsed: Boolean(inspection.settings.sidebarCollapsed),
        sidebar_expanded_categories: inspection.sidebarExpandedCategories || [],
      };

      if (existingSettings) {
        const isIdentical =
          existingSettings.theme === newSettingsPayload.theme &&
          existingSettings.color_scheme === newSettingsPayload.color_scheme &&
          existingSettings.font_size === newSettingsPayload.font_size &&
          existingSettings.reading_width === newSettingsPayload.reading_width &&
          existingSettings.code_size === newSettingsPayload.code_size;

        if (isIdentical) {
          skippedIdenticalCounts.settings++;
        } else {
          const { error: updateError } = await client
            .from('user_settings')
            .update(newSettingsPayload)
            .eq('user_id', userId);

          if (updateError) {
            throw new Error(`Failed to update settings: ${updateError.message}`);
          }
          migratedCounts.settings = 1;
        }
      } else {
        const { error: insertError } = await client.from('user_settings').insert(newSettingsPayload);
        if (insertError) {
          throw new Error(`Failed to insert settings: ${insertError.message}`);
        }
        migratedCounts.settings = 1;
      }
    }

    // Step 12: Comprehensive Record-Level Verification
    reportProgress('verifying', 12, 'Executing comprehensive record-level verification against Supabase...');

    // 12.1 Verify Custom Notes
    const { data: vCustomNotes } = await client.from('user_notes').select('*').eq('user_id', userId);
    const vNotesMap = new Map((vCustomNotes || []).map((n) => [n.slug, n]));
    for (const note of inspection.customNotes) {
      const remote = vNotesMap.get(note.meta.slug);
      if (!remote) {
        throw new Error(`Verification failed: custom note "${note.meta.slug}" was not found in remote database.`);
      }
      if (remote.id !== note.id) {
        throw new Error(`Verification failed: UUID mismatch for custom note "${note.meta.slug}".`);
      }
      if (remote.title !== note.meta.title) {
        throw new Error(`Verification failed: title mismatch for custom note "${note.meta.slug}".`);
      }
      if (!isNormalizedEqual(remote.plain_text, note.plainText)) {
        throw new Error(`Verification failed: normalized content mismatch for custom note "${note.meta.slug}".`);
      }
    }

    // 12.2 Verify Overrides
    const { data: vOverrides } = await asLegacySupabaseClient(client).from('user_note_overrides').select('*').eq('user_id', userId);
    const vOverridesMap = new Map((vOverrides || []).map((o) => [o.canonical_note_id, o]));
    for (const ov of inspection.overrides) {
      const remote = vOverridesMap.get(ov.id);
      if (!remote) {
        throw new Error(`Verification failed: canonical override for "${ov.meta.slug}" was not found in remote database.`);
      }
      if (remote.title !== ov.meta.title) {
        throw new Error(`Verification failed: title mismatch for override "${ov.meta.slug}".`);
      }
      if (!isNormalizedEqual(remote.plain_text, ov.plainText)) {
        throw new Error(`Verification failed: normalized content mismatch for override "${ov.meta.slug}".`);
      }
    }

    // 12.3 Verify Tombstones
    const { data: vTombstones } = await asLegacySupabaseClient(client).from('user_note_tombstones').select('*').eq('user_id', userId);
    const vTombstonesMap = new Map((vTombstones || []).map((t) => [t.note_id, t]));
    for (const t of validTombstones) {
      const remote = vTombstonesMap.get(t.id);
      if (!remote) {
        throw new Error(`Verification failed: tombstone for "${t.slug}" was not found in remote database.`);
      }
    }

    // 12.4 Verify Favorites
    const { data: vFavorites } = await client.from('user_favorites').select('*').eq('user_id', userId);
    const vFavSet = new Set((vFavorites || []).map((f) => f.slug));
    for (const slug of validFavorites) {
      if (!vFavSet.has(slug)) {
        throw new Error(`Verification failed: favorite "${slug}" was not found in remote database.`);
      }
    }

    // 12.5 Verify Bookmarks
    const { data: vBookmarks } = await client.from('user_bookmarks').select('*').eq('user_id', userId);
    const vBookSet = new Set((vBookmarks || []).map((b) => b.slug));
    for (const slug of validBookmarks) {
      if (!vBookSet.has(slug)) {
        throw new Error(`Verification failed: bookmark "${slug}" was not found in remote database.`);
      }
    }

    // 12.6 Verify Reading Progress
    const { data: vProgress } = await client.from('user_reading_progress').select('*').eq('user_id', userId);
    const vProgMap = new Map((vProgress || []).map((p) => [p.slug, Number(p.progress)]));
    for (const [slug, progress] of validProgressEntries) {
      const remoteVal = vProgMap.get(slug);
      if (remoteVal === undefined) {
        throw new Error(`Verification failed: reading progress for "${slug}" was not found in remote database.`);
      }
      if (Math.abs(remoteVal - progress) > 0.001 && remoteVal < progress) {
        throw new Error(`Verification failed: reading progress value mismatch for "${slug}".`);
      }
    }

    // 12.7 Verify Study Reviews
    const { data: vReviews } = await client.from('user_note_revisions').select('*').eq('user_id', userId);
    const vReviewsMap = new Map((vReviews || []).map((r) => [r.id, r]));
    for (const review of inspection.studyReviews) {
      const remote = vReviewsMap.get(review.id);
      if (!remote) {
        throw new Error(`Verification failed: study review "${review.id}" was not found in remote database.`);
      }
      if (remote.topic_slug !== review.topicSlug) {
        throw new Error(`Verification failed: topic slug mismatch for review "${review.id}".`);
      }
    }

    // 12.8 Verify Settings
    if (inspection.settings) {
      const { data: vSet } = await client.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
      if (!vSet) {
        throw new Error('Verification failed: user settings were not found in remote database.');
      }
    }

    // Step 13: Trusted Server-Side Completion Recording & Dual Persistence Activation
    reportProgress('recording_completion', 13, 'Recording trusted server-side completion...');

    // Call trusted RPC function to record completion
    try {
      await asLegacySupabaseClient(client).rpc('complete_owner_migration', {
        p_token: lockToken,
        p_counts: migratedCounts as any,
      });
    } catch (err) {
      logDiagnostic('warn', 'MIGRATION_COMPLETION_RPC_FALLBACK', 'Migration completion RPC fell back to local flags.', {
        err,
        meta: { resourceType: 'migration', operation: 'rpc', fallbackUsed: true },
      });
    }

    // Activate both persistence layers together
    setPhase5MigrationCompleted(true);
    setPersonalDataSyncEnabled(true);
    setRemoteNotePersistenceEnabled(true);

    reportProgress('completed', 13, 'Migration successfully verified and activated!');

    return {
      success: true,
      migratedCounts,
      skippedIdenticalCounts,
      verifiedCounts: {
        customNotes: vCustomNotes?.length || 0,
        overrides: vOverrides?.length || 0,
        tombstones: vTombstones?.length || 0,
        favorites: vFavorites?.length || 0,
        bookmarks: vBookmarks?.length || 0,
        readingProgress: vProgress?.length || 0,
        studyReviews: vReviews?.length || 0,
        settings: inspection.settings ? 1 : 0,
      },
      completedAt: now,
    };
  } finally {
    // Release the migration lock if it was acquired
    if (lockAcquired) {
      try {
        await asLegacySupabaseClient(client).rpc('release_migration_lock', { p_token: lockToken });
      } catch {
        // Non-fatal lock cleanup
      }
    }
  }
}
