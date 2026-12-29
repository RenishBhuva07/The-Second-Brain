import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase/client.ts';
import type { Database, Json } from '../types/database.ts';
import { asLegacySupabaseClient, type LegacyTables } from '../types/legacyDatabase.ts';
import type { CreateNoteInput, Note, NoteMeta, NoteTombstone, TocHeading, UpdateNoteInput } from '../types/content.ts';
import type { ContentBlock } from '../types/structuredContent.ts';
import { categories } from '../data/categories.ts';
import { countCodeExamples, estimateReadingTime, extractHeadings, generateSlug, toPlainText } from '../lib/noteUtils.ts';
import { parseMarkdownToStructuredBlocks, structuredBlocksToMarkdown } from '../lib/mdxConverter.ts';
import {
  extractPracticeProblemsFromBlocks,
  mergePracticeProblemsIntoBlocks,
  normalizePracticeProblems,
  stripNeuralChallengesBlocks,
} from '../lib/neuralChallenges.ts';
import { generateRandomUUID } from '../lib/uuid.ts';
import { logDiagnostic } from '../lib/diagnosticLogger.ts';
import { normalizeSubcategory, resolveDbSubcategoryPatch } from '../lib/classification.ts';
import {
  beginSyncOperation,
  endSyncOperation,
  getCurrentSyncSession,
  isSyncSessionRevoked,
  reportAuthOrRlsError,
  verifySessionAuthorization,
} from '../lib/supabase/personalDataService.ts';
import { BuiltinNoteRepository } from './BuiltinNoteRepository.ts';
import { SupabaseNoteRepository } from './SupabaseNoteRepository.ts';
import type { INoteRepository } from './INoteRepository.ts';

const categoryOrder = new Map(categories.map((category, index) => [category.slug, index]));

export interface SupabasePersonalNoteRepositoryOptions {
  client?: SupabaseClient<Database>;
  userId?: string | null;
  canonicalRepo?: INoteRepository;
  cacheTtlMs?: number;
  unifiedMode?: boolean;
}

type UserNoteRow = Database['public']['Tables']['user_notes']['Row'];
type UserNoteInsert = Database['public']['Tables']['user_notes']['Insert'];
type UserNoteUpdate = Database['public']['Tables']['user_notes']['Update'];
type OverrideRow = LegacyTables['user_note_overrides']['Row'];
type OverrideInsert = LegacyTables['user_note_overrides']['Insert'];
type OverrideUpdate = LegacyTables['user_note_overrides']['Update'];
type TombstoneRow = LegacyTables['user_note_tombstones']['Row'];
type TombstoneInsert = LegacyTables['user_note_tombstones']['Insert'];

/**
 * Validates whether a database JSONB object is a valid ContentBlock array.
 */
function isValidContentBlocks(blocks: unknown): blocks is ContentBlock[] {
  if (!Array.isArray(blocks)) return false;
  return blocks.every(
    (b) => b && typeof b === 'object' && typeof (b as { type?: unknown }).type === 'string'
  );
}

/**
 * Key-order-independent equality check for reconciling JSONB content_blocks
 * (PostgreSQL JSONB reorders object keys) against blocks parsed from raw_markdown.
 */
function jsonValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!jsonValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!jsonValuesEqual(objA[key], objB[key])) return false;
  }
  return true;
}

/**
 * Reconciles persisted `content_blocks` against atomically committed `raw_markdown`.
 * Prevents stale `content_blocks` from causing incorrect rendering or backlinks
 * if a `save_note_with_version` RPC committed `raw_markdown` before `content_blocks` synced.
 */
function reconcileContentBlocks(
  rawBlocks: unknown,
  rawMarkdown: string | null | undefined,
  plainText: string,
  canonicalFallback?: Note | null
): ContentBlock[] | undefined {
  const persistedBodyBlocks = isValidContentBlocks(rawBlocks)
    ? stripNeuralChallengesBlocks(rawBlocks)
    : [];
  const persistedBlocks = persistedBodyBlocks.length > 0 ? persistedBodyBlocks : undefined;

  // Metadata-only COW overrides created by save_note_with_revision default raw_markdown to canonical plain_text.
  const isCanonicalPlainFallback =
    Boolean(canonicalFallback) &&
    typeof rawMarkdown === 'string' &&
    rawMarkdown === canonicalFallback?.plainText;

  if (isCanonicalPlainFallback) {
    return persistedBlocks ?? canonicalFallback?.contentBlocks;
  }

  const hasAuthoritativeMarkdown =
    typeof rawMarkdown === 'string' &&
    (rawMarkdown.length > 0 || plainText === '');

  if (hasAuthoritativeMarkdown) {
    const derivedBlocks = parseMarkdownToStructuredBlocks(rawMarkdown);
    if (!persistedBlocks) {
      return derivedBlocks.length > 0 ? derivedBlocks : undefined;
    }
    if (!jsonValuesEqual(persistedBlocks, derivedBlocks)) {
      return derivedBlocks.length > 0 ? derivedBlocks : undefined;
    }
    return persistedBlocks;
  }

  return persistedBlocks;
}

/**
 * Maps a database `user_notes` row to the application `Note` model.
 */
function mapUserNoteRowToNote(row: UserNoteRow): Note {
  const plainText = row.plain_text || '';
  const contentBlocks = reconcileContentBlocks(row.content_blocks, row.raw_markdown, plainText);
  const practiceProblems = extractPracticeProblemsFromBlocks(row.content_blocks);

  const toc: TocHeading[] = Array.isArray(row.toc)
    ? (row.toc as { id?: string; text?: string; level?: number }[]).map((h) => ({
        id: String(h.id || ''),
        text: String(h.text || ''),
        level: (h.level === 3 ? 3 : 2) as 2 | 3,
      }))
    : [];

  const meta: NoteMeta = {
    id: row.id,
    source: row.source === 'builtin' ? 'builtin' : 'user',
    userId: row.user_id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    subcategory: normalizeSubcategory(row.subcategory),
    description: row.description || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    readingTime: row.reading_time || 5,
    createdAt: row.created_at ? row.created_at.split('T')[0] : '',
    updatedAt: row.client_updated_at
      ? row.client_updated_at.split('T')[0]
      : (row.updated_at ? row.updated_at.split('T')[0] : ''),
    featured: Boolean(row.featured),
    order: typeof row.order_index === 'number' ? row.order_index : undefined,
    related: Array.isArray(row.related_slugs) ? row.related_slugs : undefined,
    isArchived: Boolean(row.is_archived),
    version: row.version || 1,
  };

  return {
    id: row.id,
    meta,
    plainText,
    codeExamples: row.code_examples || 0,
    toc,
    contentBlocks,
    ...(practiceProblems.length > 0 ? { practiceProblems } : {}),
    content:
      typeof row.raw_markdown === 'string' && (row.raw_markdown.length > 0 || plainText === '')
        ? row.raw_markdown
        : (contentBlocks ? structuredBlocksToMarkdown(contentBlocks) : '') || plainText,
    Content: undefined,
  };
}

/**
 * Maps a database `user_note_overrides` row to the application `Note` model.
 * Preserves the canonical note's UUID as the note ID.
 */
function mapOverrideRowToNote(row: OverrideRow, fallbackNote?: Note | null): Note {
  const plainText = row.plain_text || '';
  const contentBlocks = reconcileContentBlocks(
    row.content_blocks,
    row.raw_markdown,
    plainText,
    fallbackNote
  );
  const hasEmptyBlocksFallback =
    (!Array.isArray(row.content_blocks) || row.content_blocks.length === 0) &&
    Boolean(fallbackNote) &&
    typeof row.raw_markdown === 'string' &&
    row.raw_markdown === fallbackNote?.plainText;
  const extractedProblems = extractPracticeProblemsFromBlocks(row.content_blocks);
  const practiceProblems =
    extractedProblems.length > 0
      ? extractedProblems
      : hasEmptyBlocksFallback && fallbackNote?.practiceProblems?.length
        ? normalizePracticeProblems(fallbackNote.practiceProblems)
        : [];

  const toc: TocHeading[] = Array.isArray(row.toc)
    ? (row.toc as { id?: string; text?: string; level?: number }[]).map((h) => ({
        id: String(h.id || ''),
        text: String(h.text || ''),
        level: (h.level === 3 ? 3 : 2) as 2 | 3,
      }))
    : [];

  const meta: NoteMeta = {
    id: row.canonical_note_id,
    source: 'user',
    userId: row.user_id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    subcategory: normalizeSubcategory(row.subcategory),
    description: row.description || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    readingTime: row.reading_time || 5,
    createdAt: row.created_at ? row.created_at.split('T')[0] : '',
    updatedAt: row.client_updated_at
      ? row.client_updated_at.split('T')[0]
      : (row.updated_at ? row.updated_at.split('T')[0] : ''),
    featured: Boolean(row.featured),
    order: typeof row.order_index === 'number' ? row.order_index : undefined,
    related: Array.isArray(row.related_slugs) ? row.related_slugs : undefined,
    isArchived: Boolean(row.is_archived),
    version: row.version || 1,
  };

  return {
    id: row.canonical_note_id,
    meta,
    plainText,
    codeExamples: row.code_examples || 0,
    toc,
    contentBlocks,
    ...(practiceProblems.length > 0 ? { practiceProblems } : {}),
    content:
      typeof row.raw_markdown === 'string' &&
      row.raw_markdown !== fallbackNote?.plainText &&
      (row.raw_markdown.length > 0 || plainText === '')
        ? row.raw_markdown
        : (contentBlocks ? structuredBlocksToMarkdown(contentBlocks) : '') ||
          fallbackNote?.content ||
          plainText,
    Content: fallbackNote?.Content,
  };
}

/**
 * Strongly typed Supabase personal note repository.
 *
 * Implements:
 * - Creating, reading, updating, and deleting custom notes in `user_notes`.
 * - Editing canonical notes through Copy-on-Write in `user_note_overrides`.
 * - Hiding and restoring canonical notes via `user_note_tombstones`.
 * - Resetting edited canonical notes to their original content.
 * - Composing canonical notes, custom notes, overrides, and tombstones into a consistent collection.
 * - Enforcing read-only invariants on `canonical_notes`.
 * - Strict session epoch validation to prevent unauthorized or stale mutations.
 */
export class SupabasePersonalNoteRepository implements INoteRepository {
  private client: SupabaseClient<Database>;
  private canonicalRepo: INoteRepository;
  private explicitUserId: string | null = null;
  private cacheTtlMs: number;
  private unifiedMode: boolean;

  private cachedNotes: Note[] | null = null;
  private cachedDeletedBuiltinNotes: Note[] = [];
  private bySlug = new Map<string, Note>();
  private byId = new Map<string, Note>();
  private cacheTimestamp = 0;
  private inFlightPromise: Promise<Note[]> | null = null;

  constructor(options: SupabasePersonalNoteRepositoryOptions = {}) {
    this.client = options.client || supabase;
    this.canonicalRepo = options.canonicalRepo || new SupabaseNoteRepository(this.client);
    this.explicitUserId = options.userId || null;
    this.cacheTtlMs = options.cacheTtlMs ?? 5 * 60 * 1000;
    this.unifiedMode = options.unifiedMode ?? false;
  }

  setUserId(userId: string | null): void {
    if (this.explicitUserId !== userId) {
      this.explicitUserId = userId;
      this.invalidateCache();
    }
  }

  getUserId(): string | null {
    if (this.explicitUserId) return this.explicitUserId;
    return getCurrentSyncSession().userId;
  }

  private getEffectiveSession(): { epoch: number; userId: string } {
    const session = getCurrentSyncSession();
    const effectiveUserId = this.explicitUserId || session.userId;
    if (!effectiveUserId) {
      throw new Error('Unauthorized: No active authenticated workspace session.');
    }
    return { epoch: session.epoch, userId: effectiveUserId };
  }

  getCanonicalRepo(): INoteRepository {
    return this.canonicalRepo;
  }

  invalidateCache(): void {
    this.cachedNotes = null;
    this.cachedDeletedBuiltinNotes = [];
    this.bySlug.clear();
    this.byId.clear();
    this.cacheTimestamp = 0;
    this.inFlightPromise = null;
  }

  private isCacheFresh(): boolean {
    if (!this.cachedNotes || this.cachedNotes.length === 0) return false;
    return Date.now() - this.cacheTimestamp < this.cacheTtlMs;
  }

  private setCache(notes: Note[]): void {
    this.cachedNotes = [...notes];
    this.cacheTimestamp = Date.now();
    this.bySlug.clear();
    this.byId.clear();
    for (const note of notes) {
      this.bySlug.set(note.meta.slug, note);
      this.byId.set(note.id, note);
    }
  }

  /**
   * Composes canonical notes, user custom notes, overrides, and tombstones
   * into a unified, consistent, sorted note collection.
   */
  async getAllNotes(): Promise<Note[]> {
    if (this.isCacheFresh()) {
      return [...(this.cachedNotes || [])];
    }

    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    this.inFlightPromise = (async () => {
      beginSyncOperation();
      try {
        if (isSyncSessionRevoked()) {
          throw new Error('Unauthorized: Session has been revoked.');
        }

        const { epoch, userId } = this.getEffectiveSession();

        if (this.unifiedMode) {
          const userNotesRes = await this.client
            .from('user_notes')
            .select('*')
            .eq('user_id', userId);

          const currentSession = getCurrentSyncSession();
          if (currentSession.epoch !== epoch && !this.explicitUserId) {
            throw new Error('Stale session: authentication state changed during request.');
          }

          if (userNotesRes.error) {
            void reportAuthOrRlsError(userNotesRes.error);
            throw new Error(`Failed to query user_notes [${userNotesRes.error.code}]: ${userNotesRes.error.message}`);
          }

          const rows = (userNotesRes.data || []) as unknown as UserNoteRow[];

          // Protect against PostgreSQL RLS silently returning { data: [], error: null }
          // when owner authorization has been revoked.
          if (rows.length === 0 && !this.explicitUserId) {
            const authorized = await verifySessionAuthorization(true);
            if (!authorized || getCurrentSyncSession().epoch !== epoch) {
              throw new Error('Unauthorized: Session revoked or invalid.');
            }
          }

          const unifiedNotes = rows
            .filter((row) => !row.is_archived && !row.deleted_at)
            .map((row) => mapUserNoteRowToNote(row));

          const deletedBuiltins = rows
            .filter((row) => row.source === 'builtin' && Boolean(row.deleted_at))
            .map((row) => mapUserNoteRowToNote(row));

          unifiedNotes.sort(
            (a, b) =>
              (categoryOrder.get(a.meta.category) ?? 0) - (categoryOrder.get(b.meta.category) ?? 0) ||
              (a.meta.order ?? 0) - (b.meta.order ?? 0) ||
              a.meta.title.localeCompare(b.meta.title)
          );

          this.cachedDeletedBuiltinNotes = deletedBuiltins;
          this.setCache(unifiedNotes);
          endSyncOperation(false);
          return [...unifiedNotes];
        }

        // Legacy 4-table CoW composition (pre-cutover)
        // Query canonical notes, user notes, overrides, and tombstones in parallel
        const [canonicalNotes, userNotesRes, overridesRes, tombstonesRes] = await Promise.all([
          this.canonicalRepo.getAllNotes(),
          this.client.from('user_notes').select('*').eq('user_id', userId),
          asLegacySupabaseClient(this.client).from('user_note_overrides').select('*').eq('user_id', userId),
          asLegacySupabaseClient(this.client).from('user_note_tombstones').select('*').eq('user_id', userId),
        ]);

        // Stale session response check
        const currentSession = getCurrentSyncSession();
        if (currentSession.epoch !== epoch && !this.explicitUserId) {
          throw new Error('Stale session: authentication state changed during request.');
        }

        if (userNotesRes.error) {
          throw new Error(`Failed to query user_notes [${userNotesRes.error.code}]: ${userNotesRes.error.message}`);
        }
        if (overridesRes.error) {
          throw new Error(`Failed to query user_note_overrides [${overridesRes.error.code}]: ${overridesRes.error.message}`);
        }
        if (tombstonesRes.error) {
          throw new Error(`Failed to query user_note_tombstones [${tombstonesRes.error.code}]: ${tombstonesRes.error.message}`);
        }

        const userNotesRows = (userNotesRes.data || []) as unknown as UserNoteRow[];
        const overrideRows = (overridesRes.data || []) as unknown as OverrideRow[];
        const tombstoneRows = (tombstonesRes.data || []) as unknown as TombstoneRow[];

        // Build sets of tombstones
        const tombstonedIds = new Set(tombstoneRows.map((t) => t.note_id));
        const tombstonedSlugs = new Set(tombstoneRows.map((t) => t.slug));

        // Build maps of overrides
        const overridesById = new Map<string, OverrideRow>();
        const overridesBySlug = new Map<string, OverrideRow>();
        for (const row of overrideRows) {
          overridesById.set(row.canonical_note_id, row);
          overridesBySlug.set(row.slug, row);
        }

        // Canonical note fallback lookups
        const canonicalBySlug = new Map(canonicalNotes.map((n) => [n.meta.slug, n]));

        const mergedNotes: Note[] = [];

        // 1. Process canonical notes (filtering tombstones and applying overrides)
        for (const canonical of canonicalNotes) {
          if (tombstonedIds.has(canonical.id) || tombstonedSlugs.has(canonical.meta.slug)) {
            continue; // Note was deleted/hidden by user
          }

          const overrideRow = overridesById.get(canonical.id) || overridesBySlug.get(canonical.meta.slug);
          if (overrideRow) {
            if (overrideRow.is_archived) continue;
            mergedNotes.push(mapOverrideRowToNote(overrideRow, canonical));
          } else {
            mergedNotes.push(canonical);
          }
        }

        // 2. Append custom user notes
        for (const userRow of userNotesRows) {
          if (userRow.is_archived) continue;
          mergedNotes.push(mapUserNoteRowToNote(userRow));
        }

        // 3. Sort consistently: category order, order index, title
        mergedNotes.sort(
          (a, b) =>
            (categoryOrder.get(a.meta.category) ?? 0) - (categoryOrder.get(b.meta.category) ?? 0) ||
            (a.meta.order ?? 0) - (b.meta.order ?? 0) ||
            a.meta.title.localeCompare(b.meta.title)
        );

        this.setCache(mergedNotes);
        endSyncOperation(false);
        return [...mergedNotes];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load notes from Supabase';
        const isStale = message.startsWith('Stale session:');
        endSyncOperation(!isStale, false, isStale ? null : message, false);
        throw err;
      } finally {
        this.inFlightPromise = null;
      }
    })();

    return this.inFlightPromise;
  }

  async getNoteBySlug(slug: string): Promise<Note | null> {
    if (this.isCacheFresh() && this.bySlug.has(slug)) {
      return this.bySlug.get(slug) ?? null;
    }

    const all = await this.getAllNotes();
    return all.find((n) => n.meta.slug === slug) ?? null;
  }

  async getNoteById(id: string): Promise<Note | null> {
    if (this.isCacheFresh() && this.byId.has(id)) {
      return this.byId.get(id) ?? null;
    }

    const all = await this.getAllNotes();
    return all.find((n) => n.id === id) ?? null;
  }

  /**
   * Creates a new user note in `user_notes`.
   * Enforces slug collision prevention with canonical notes and other custom notes.
   */
  async createNote(input: CreateNoteInput): Promise<Note> {
    const { userId } = this.getEffectiveSession();

    if (!input.title || !input.title.trim()) {
      throw new Error('Note title is required.');
    }
    if (!input.category || !input.category.trim()) {
      throw new Error('Note category is required.');
    }

    let slug = input.slug?.trim() || generateSlug(input.title);

    // 1. Slug collision check with canonical notes
    const canonicalConflict = await this.canonicalRepo.getNoteBySlug(slug);
    if (canonicalConflict) {
      throw new Error(`Slug "${slug}" is reserved by a canonical note. Custom notes must have a unique slug.`);
    }

    // 2. Slug collision check with existing user notes for this user
    const { data: existingUserNote, error: checkError } = await this.client
      .from('user_notes')
      .select('id')
      .eq('user_id', userId)
      .eq('slug', slug)
      .maybeSingle();

    if (checkError) {
      throw new Error(`Failed to check slug uniqueness: ${checkError.message}`);
    }

    if (existingUserNote) {
      if (!input.slug) {
        // Auto-resolve suffix for generated slug
        let counter = 1;
        while (true) {
          const candidateSlug = `${slug}-${counter}`;
          const { data: candidateExists } = await this.client
            .from('user_notes')
            .select('id')
            .eq('user_id', userId)
            .eq('slug', candidateSlug)
            .maybeSingle();

          if (!candidateExists) {
            slug = candidateSlug;
            break;
          }
          counter++;
        }
      } else {
        throw new Error(`The slug "${slug}" is already in use by another note.`);
      }
    }

    const id = generateRandomUUID();
    const content = input.content || '';
    const plainText = toPlainText(content);
    const codeExamples = countCodeExamples(content);
    const toc = extractHeadings(content);
    const bodyBlocks = parseMarkdownToStructuredBlocks(content);
    const contentBlocks = mergePracticeProblemsIntoBlocks(bodyBlocks, input.practiceProblems);
    const readingTime = input.readingTime ?? estimateReadingTime(content);
    const now = new Date().toISOString();

    const insertRecord: UserNoteInsert = {
      id,
      user_id: userId,
      ...(this.unifiedMode ? { source: 'custom' as const } : {}),
      slug,
      title: input.title.trim(),
      category: input.category.trim(),
      subcategory: normalizeSubcategory(input.subcategory) ?? null,
      description: input.description?.trim() || '',
      tags: input.tags ? [...input.tags] : [],
      reading_time: readingTime,
      featured: Boolean(input.featured),
      order_index: input.order ?? null,
      related_slugs: input.related ? [...input.related] : [],
      content_blocks: (contentBlocks ?? []) as unknown as NonNullable<Json>,
      plain_text: plainText,
      code_examples: codeExamples,
      toc: toc as any,
      raw_markdown: content,
      is_archived: false,
      version: 1,
      client_updated_at: now,
    };

    const { data, error } = await this.client
      .from('user_notes')
      .insert(insertRecord)
      .select('*')
      .single();

    if (error) {
      throw new Error(`Failed to create user note [${error.code}]: ${error.message}`);
    }

    this.invalidateCache();
    return mapUserNoteRowToNote(data as unknown as UserNoteRow);
  }

  /**
   * Updates an existing custom note or performs Copy-on-Write for canonical notes.
   * Atomically snapshots note revisions and prevents concurrent edit conflicts.
   */
  async updateNote(idOrSlug: string, input: UpdateNoteInput): Promise<Note> {
    const { userId } = this.getEffectiveSession();
    const now = new Date().toISOString();

    const normalizedPatchSubcategory =
      input.subcategory !== undefined ? normalizeSubcategory(input.subcategory) : undefined;
    const clearSubcategory =
      input.subcategory !== undefined && normalizedPatchSubcategory === undefined;
    const rpcSubcategory = clearSubcategory ? null : (normalizedPatchSubcategory ?? null);

    const cachedNote = this.byId.get(idOrSlug) || this.bySlug.get(idOrSlug);
    let existingBlocksForRpc: ContentBlock[] | undefined = cachedNote
      ? (cachedNote.contentBlocks || [])
      : undefined;
    let existingChallengesForRpc: ReturnType<typeof normalizePracticeProblems> | undefined = cachedNote
      ? normalizePracticeProblems(cachedNote.practiceProblems)
      : undefined;

    if (
      (input.content !== undefined && input.practiceProblems === undefined && existingChallengesForRpc === undefined) ||
      (input.content === undefined && input.practiceProblems !== undefined && existingBlocksForRpc === undefined)
    ) {
      const { data: existingMetaRow } = await this.client
        .from('user_notes')
        .select('content_blocks')
        .eq('user_id', userId)
        .or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
        .maybeSingle();

      const rawBlocks = existingMetaRow?.content_blocks;
      if (isValidContentBlocks(rawBlocks)) {
        existingBlocksForRpc = rawBlocks;
        existingChallengesForRpc = extractPracticeProblemsFromBlocks(rawBlocks);
      } else if (!this.unifiedMode) {
        const canonical =
          (await this.canonicalRepo.getNoteById(idOrSlug)) ||
          (await this.canonicalRepo.getNoteBySlug(idOrSlug));
        if (canonical) {
          existingBlocksForRpc = canonical.contentBlocks || [];
          existingChallengesForRpc = normalizePracticeProblems(canonical.practiceProblems);
        }
      }
    }

    // 0. Attempt atomic update via PostgreSQL RPC save_note_with_version
    const precomputedBlocks =
      input.content !== undefined
        ? mergePracticeProblemsIntoBlocks(
            parseMarkdownToStructuredBlocks(input.content),
            input.practiceProblems !== undefined
              ? normalizePracticeProblems(input.practiceProblems)
              : (existingChallengesForRpc ?? [])
          )
        : input.practiceProblems !== undefined
          ? mergePracticeProblemsIntoBlocks(
              stripNeuralChallengesBlocks(existingBlocksForRpc ?? []),
              normalizePracticeProblems(input.practiceProblems)
            )
          : undefined;

    const effectiveExpectedVersion = input.expectedVersion ?? cachedNote?.meta.version ?? null;

    try {
      const { data: rpcResult, error: rpcError } = await this.client.rpc('save_note_with_version', {
        p_target_id_or_slug: idOrSlug,
        p_expected_version: effectiveExpectedVersion as unknown as number | undefined,
        p_title: (input.title !== undefined ? input.title.trim() : null) as unknown as string | undefined,
        p_slug: (input.slug !== undefined ? input.slug.trim() : null) as unknown as string | undefined,
        p_category: (input.category !== undefined ? input.category.trim() : null) as unknown as string | undefined,
        p_subcategory: rpcSubcategory as unknown as string | undefined,
        p_clear_subcategory: clearSubcategory,
        p_description: (input.description !== undefined ? input.description.trim() : null) as unknown as string | undefined,
        p_tags: (input.tags !== undefined ? [...input.tags] : null) as unknown as string[] | undefined,
        p_reading_time: (input.readingTime ?? null) as unknown as number | undefined,
        p_featured: (input.featured ?? null) as unknown as boolean | undefined,
        p_order_index: (input.order ?? null) as unknown as number | undefined,
        p_related_slugs: (input.related !== undefined ? [...input.related] : null) as unknown as string[] | undefined,
        p_raw_markdown: (input.content ?? null) as unknown as string | undefined,
        p_plain_text: (input.content !== undefined ? toPlainText(input.content) : null) as unknown as string | undefined,
        p_code_examples: (input.content !== undefined ? countCodeExamples(input.content) : null) as unknown as number | undefined,
        p_toc: (input.content !== undefined ? extractHeadings(input.content) : null) as unknown as Json | undefined,
        p_is_archived: (input.isArchived ?? null) as unknown as boolean | undefined,
        p_content_blocks: (precomputedBlocks !== undefined ? precomputedBlocks : null) as unknown as Json | undefined,
      });

      if (!rpcError && rpcResult) {
        const row = rpcResult as any;
        const canonical = !this.unifiedMode && row.canonical_note_id
          ? await this.canonicalRepo.getNoteById(row.canonical_note_id)
          : null;

        this.invalidateCache();
        if (row.canonical_note_id) {
          return mapOverrideRowToNote(row as OverrideRow, canonical);
        } else {
          return mapUserNoteRowToNote(row as UserNoteRow);
        }
      }

      if (rpcError && rpcError.code !== 'PGRST202' && rpcError.code !== '42883') {
        if (rpcError.code === 'P0002' || rpcError.message?.includes('Concurrency conflict')) {
          throw new Error(
            'Concurrency conflict: This note was updated elsewhere since you opened it. Please refresh to load the latest version and reapply your changes.'
          );
        }
        throw new Error(`Failed to update note [${rpcError.code}]: ${rpcError.message}`);
      }
    } catch (rpcErr: any) {
      if (rpcErr?.message && !rpcErr.message.includes('PGRST202') && !rpcErr.message.includes('42883')) {
        throw rpcErr;
      }
    }

    // 1. Check if target note is an existing custom note in `user_notes`
    const { data: userNoteRow, error: userNoteFetchError } = await this.client
      .from('user_notes')
      .select('*')
      .eq('user_id', userId)
      .or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
      .maybeSingle();

    if (userNoteFetchError) {
      throw new Error(`Error fetching user note [${userNoteFetchError.code}]: ${userNoteFetchError.message}`);
    }

    if (userNoteRow) {
      const existing = userNoteRow as unknown as UserNoteRow;
      if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
        throw new Error(
          `Concurrency conflict: This note was updated elsewhere since you opened it (current: v${existing.version}, expected: v${input.expectedVersion}). Please refresh to load the latest version and reapply your changes.`
        );
      }
      const targetSlug = input.slug !== undefined ? input.slug.trim() : existing.slug;

      // Check slug collision if slug changed
      if (targetSlug !== existing.slug) {
        const canonicalConflict = await this.canonicalRepo.getNoteBySlug(targetSlug);
        if (canonicalConflict) {
          throw new Error(`Slug "${targetSlug}" is reserved by a canonical note.`);
        }
        const { data: duplicateUserNote } = await this.client
          .from('user_notes')
          .select('id')
          .eq('user_id', userId)
          .eq('slug', targetSlug)
          .maybeSingle();
        if (duplicateUserNote && duplicateUserNote.id !== existing.id) {
          throw new Error(`The slug "${targetSlug}" is already in use.`);
        }
      }

      const newContent = input.content !== undefined ? input.content : (existing.raw_markdown ?? existing.plain_text ?? '');
      const contentChanged = input.content !== undefined && input.content !== existing.raw_markdown;
      const existingBlocks = isValidContentBlocks(existing.content_blocks) ? existing.content_blocks : [];
      const challengesChanged = input.practiceProblems !== undefined;

      const plainText = contentChanged ? toPlainText(newContent) : existing.plain_text;
      const codeExamples = contentChanged ? countCodeExamples(newContent) : existing.code_examples;
      const toc = contentChanged ? extractHeadings(newContent) : existing.toc;
      const contentBlocks =
        contentChanged || challengesChanged
          ? (mergePracticeProblemsIntoBlocks(
              contentChanged
                ? parseMarkdownToStructuredBlocks(newContent)
                : stripNeuralChallengesBlocks(existingBlocks),
              challengesChanged
                ? input.practiceProblems
                : extractPracticeProblemsFromBlocks(existingBlocks)
            ) as unknown as Json)
          : existing.content_blocks;
      const readingTime = input.readingTime !== undefined
        ? input.readingTime
        : (contentChanged ? estimateReadingTime(newContent) : existing.reading_time);

      const updateRecord: UserNoteUpdate = {
        title: input.title !== undefined ? input.title.trim() : existing.title,
        slug: targetSlug,
        category: input.category !== undefined ? input.category.trim() : existing.category,
        subcategory: resolveDbSubcategoryPatch(existing.subcategory, input.subcategory),
        description: input.description !== undefined ? input.description.trim() : existing.description,
        tags: input.tags !== undefined ? [...input.tags] : existing.tags,
        reading_time: readingTime,
        featured: input.featured !== undefined ? input.featured : existing.featured,
        order_index: input.order !== undefined ? input.order : existing.order_index,
        related_slugs: input.related !== undefined ? [...input.related] : existing.related_slugs,
        content_blocks: (contentBlocks ?? []) as NonNullable<Json>,
        raw_markdown: newContent,
        plain_text: plainText,
        code_examples: codeExamples,
        toc: toc as any,
        is_archived: input.isArchived !== undefined ? input.isArchived : existing.is_archived,
        version: (existing.version || 1) + 1,
        client_updated_at: now,
      };

      const expectedVer = input.expectedVersion ?? existing.version;
      const { data: updatedData, error: updateError } = await this.client
        .from('user_notes')
        .update(updateRecord)
        .eq('id', existing.id)
        .eq('user_id', userId)
        .eq('version', expectedVer)
        .select('*')
        .maybeSingle();

      if (updateError) {
        throw new Error(`Failed to update user note [${updateError.code}]: ${updateError.message}`);
      }
      if (!updatedData) {
        throw new Error(
          'Concurrency conflict: This note was updated elsewhere since you opened it. Please refresh to load the latest version and reapply your changes.'
        );
      }

      this.invalidateCache();
      return mapUserNoteRowToNote(updatedData as unknown as UserNoteRow);
    }

    if (this.unifiedMode) {
      throw new Error(`Note not found: ${idOrSlug}`);
    }

    // 2. Check if target note has an existing override in `user_note_overrides`
    const { data: overrideRow, error: overrideFetchError } = await asLegacySupabaseClient(this.client)
      .from('user_note_overrides')
      .select('*')
      .eq('user_id', userId)
      .or(`canonical_note_id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
      .maybeSingle();

    if (overrideFetchError) {
      throw new Error(`Error fetching note override [${overrideFetchError.code}]: ${overrideFetchError.message}`);
    }

    if (overrideRow) {
      const existingOverride = overrideRow as unknown as OverrideRow;
      const targetSlug = input.slug !== undefined ? input.slug.trim() : existingOverride.slug;
      const newContent = input.content !== undefined ? input.content : (existingOverride.raw_markdown ?? existingOverride.plain_text ?? '');
      const contentChanged = input.content !== undefined && input.content !== existingOverride.raw_markdown;
      const existingBlocks = isValidContentBlocks(existingOverride.content_blocks)
        ? existingOverride.content_blocks
        : [];
      const challengesChanged = input.practiceProblems !== undefined;

      const plainText = contentChanged ? toPlainText(newContent) : existingOverride.plain_text;
      const codeExamples = contentChanged ? countCodeExamples(newContent) : existingOverride.code_examples;
      const toc = contentChanged ? extractHeadings(newContent) : existingOverride.toc;
      const contentBlocks =
        contentChanged || challengesChanged
          ? (mergePracticeProblemsIntoBlocks(
              contentChanged
                ? parseMarkdownToStructuredBlocks(newContent)
                : stripNeuralChallengesBlocks(existingBlocks),
              challengesChanged
                ? input.practiceProblems
                : extractPracticeProblemsFromBlocks(existingBlocks)
            ) as unknown as Json)
          : existingOverride.content_blocks;
      const readingTime = input.readingTime !== undefined
        ? input.readingTime
        : (contentChanged ? estimateReadingTime(newContent) : existingOverride.reading_time);

      const updateRecord: OverrideUpdate = {
        title: input.title !== undefined ? input.title.trim() : existingOverride.title,
        slug: targetSlug,
        category: input.category !== undefined ? input.category.trim() : existingOverride.category,
        subcategory: resolveDbSubcategoryPatch(existingOverride.subcategory, input.subcategory),
        description: input.description !== undefined ? input.description.trim() : existingOverride.description,
        tags: input.tags !== undefined ? [...input.tags] : existingOverride.tags,
        reading_time: readingTime,
        featured: input.featured !== undefined ? input.featured : existingOverride.featured,
        order_index: input.order !== undefined ? input.order : existingOverride.order_index,
        related_slugs: input.related !== undefined ? [...input.related] : existingOverride.related_slugs,
        content_blocks: (contentBlocks ?? []) as NonNullable<Json>,
        raw_markdown: newContent,
        plain_text: plainText,
        code_examples: codeExamples,
        toc: toc as any,
        is_archived: input.isArchived !== undefined ? input.isArchived : existingOverride.is_archived,
        version: (existingOverride.version || 1) + 1,
        client_updated_at: now,
      };

      if (input.expectedVersion !== undefined && existingOverride.version !== input.expectedVersion) {
        throw new Error(
          `Concurrency conflict: This note was updated elsewhere since you opened it (current: v${existingOverride.version}, expected: v${input.expectedVersion}). Please refresh to load the latest version and reapply your changes.`
        );
      }
      const expectedOverrideVer = input.expectedVersion ?? existingOverride.version;
      const { data: updatedData, error: updateError } = await asLegacySupabaseClient(this.client)
        .from('user_note_overrides')
        .update(updateRecord)
        .eq('id', existingOverride.id)
        .eq('user_id', userId)
        .eq('version', expectedOverrideVer)
        .select('*')
        .maybeSingle();

      if (updateError) {
        throw new Error(`Failed to update note override [${updateError.code}]: ${updateError.message}`);
      }
      if (!updatedData) {
        throw new Error(
          'Concurrency conflict: This note was updated elsewhere since you opened it. Please refresh to load the latest version and reapply your changes.'
        );
      }

      this.invalidateCache();
      const canonicalNote = await this.canonicalRepo.getNoteById(existingOverride.canonical_note_id);
      return mapOverrideRowToNote(updatedData as unknown as OverrideRow, canonicalNote);
    }

    // 3. Check if target note is a canonical note (Copy-on-Write)
    const canonicalNote =
      (await this.canonicalRepo.getNoteById(idOrSlug)) ||
      (await this.canonicalRepo.getNoteBySlug(idOrSlug));

    if (canonicalNote) {
      // Canonical notes are strictly read-only: Insert an override into user_note_overrides
      const newContent = input.content !== undefined ? input.content : (canonicalNote.content ?? canonicalNote.plainText ?? '');
      const contentChanged = input.content !== undefined && input.content !== canonicalNote.content;

      const plainText = contentChanged ? toPlainText(newContent) : canonicalNote.plainText;
      const codeExamples = contentChanged ? countCodeExamples(newContent) : canonicalNote.codeExamples;
      const toc = contentChanged ? extractHeadings(newContent) : canonicalNote.toc;
      const readingTime = input.readingTime !== undefined
        ? input.readingTime
        : (contentChanged ? estimateReadingTime(newContent) : canonicalNote.meta.readingTime);

      const overrideInsert: OverrideInsert = {
        id: generateRandomUUID(),
        user_id: userId,
        canonical_note_id: canonicalNote.id,
        slug: input.slug !== undefined ? input.slug.trim() : canonicalNote.meta.slug,
        title: input.title !== undefined ? input.title.trim() : canonicalNote.meta.title,
        category: input.category !== undefined ? input.category.trim() : canonicalNote.meta.category,
        subcategory: resolveDbSubcategoryPatch(canonicalNote.meta.subcategory, input.subcategory),
        description: input.description !== undefined ? input.description.trim() : canonicalNote.meta.description,
        tags: input.tags ? [...input.tags] : canonicalNote.meta.tags,
        reading_time: readingTime,
        featured: input.featured !== undefined ? input.featured : Boolean(canonicalNote.meta.featured),
        order_index: input.order !== undefined ? input.order : (canonicalNote.meta.order ?? null),
        related_slugs: input.related ? [...input.related] : (canonicalNote.meta.related || []),
        content_blocks: (mergePracticeProblemsIntoBlocks(
          contentChanged
            ? parseMarkdownToStructuredBlocks(newContent)
            : stripNeuralChallengesBlocks(canonicalNote.contentBlocks || []),
          input.practiceProblems !== undefined
            ? input.practiceProblems
            : canonicalNote.practiceProblems
        ) ?? []) as unknown as NonNullable<Json>,
        plain_text: plainText,
        code_examples: codeExamples,
        toc: toc as any,
        raw_markdown: newContent,
        is_archived: input.isArchived !== undefined ? input.isArchived : false,
        version: (canonicalNote.meta.version || 1) + 1,
        client_updated_at: now,
      };

      const { data: insertedOverride, error: insertError } = await asLegacySupabaseClient(this.client)
        .from('user_note_overrides')
        .insert(overrideInsert)
        .select('*')
        .single();

      if (insertError) {
        throw new Error(`Failed to create note override [${insertError.code}]: ${insertError.message}`);
      }

      // If the canonical note had a tombstone, remove it so the overridden note is visible
      await asLegacySupabaseClient(this.client)
        .from('user_note_tombstones')
        .delete()
        .eq('user_id', userId)
        .or(`note_id.eq.${canonicalNote.id},slug.eq.${canonicalNote.meta.slug}`);

      this.invalidateCache();
      return mapOverrideRowToNote(insertedOverride as unknown as OverrideRow, canonicalNote);
    }

    throw new Error(`Note not found: ${idOrSlug}`);
  }

  /**
   * Deletes a note.
   * For custom notes in `user_notes`: Deletes the row. Remote DB triggers cascade cleanup.
   * For canonical notes: Creates a tombstone in `user_note_tombstones`. Remote DB triggers cascade cleanup.
   */
  async deleteNote(idOrSlug: string): Promise<boolean> {
    const { userId } = this.getEffectiveSession();

    if (this.unifiedMode) {
      const { data: noteRow, error: lookupError } = await this.client
        .from('user_notes')
        .select('id, slug, source, deleted_at')
        .eq('user_id', userId)
        .or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
        .maybeSingle();

      if (lookupError) {
        throw new Error(`Failed to lookup note for deletion [${lookupError.code}]: ${lookupError.message}`);
      }
      if (!noteRow || (noteRow as { deleted_at?: string | null }).deleted_at) return false;

      if ((noteRow as { source?: string }).source === 'builtin') {
        const { error } = await this.client
          .from('user_notes')
          .update({ deleted_at: new Date().toISOString() })
          .eq('user_id', userId)
          .eq('id', noteRow.id)
          .select('id')
          .single();
        if (error) {
          throw new Error(`Failed to soft-delete builtin note [${error.code}]: ${error.message}`);
        }
      } else {
        const { error } = await this.client
          .from('user_notes')
          .delete()
          .eq('user_id', userId)
          .eq('id', noteRow.id);
        if (error) {
          throw new Error(`Failed to delete custom note [${error.code}]: ${error.message}`);
        }
      }

      this.invalidateCache();
      return true;
    }

    // 1. Check if it's a custom note in `user_notes`
    const { data: userNote } = await this.client
      .from('user_notes')
      .select('id, slug')
      .eq('user_id', userId)
      .or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
      .maybeSingle();

    if (userNote) {
      const { error } = await this.client
        .from('user_notes')
        .delete()
        .eq('user_id', userId)
        .eq('id', userNote.id);

      if (error) {
        throw new Error(`Failed to delete user note [${error.code}]: ${error.message}`);
      }

      this.invalidateCache();
      return true;
    }

    // 2. Check if it's a canonical note (or overridden canonical note)
    const canonicalNote =
      (await this.canonicalRepo.getNoteById(idOrSlug)) ||
      (await this.canonicalRepo.getNoteBySlug(idOrSlug));

    if (canonicalNote) {
      // If an override existed, delete it
      await asLegacySupabaseClient(this.client)
        .from('user_note_overrides')
        .delete()
        .eq('user_id', userId)
        .or(`canonical_note_id.eq.${canonicalNote.id},slug.eq.${canonicalNote.meta.slug}`);

      // Create a tombstone record
      const tombstoneRecord: TombstoneInsert = {
        user_id: userId,
        note_id: canonicalNote.id,
        slug: canonicalNote.meta.slug,
        deleted_at: new Date().toISOString(),
      };

      const { error } = await asLegacySupabaseClient(this.client)
        .from('user_note_tombstones')
        .upsert(tombstoneRecord, { onConflict: 'user_id,note_id' });

      if (error) {
        throw new Error(`Failed to create note tombstone [${error.code}]: ${error.message}`);
      }

      this.invalidateCache();
      return true;
    }

    return false;
  }

  /**
   * Returns built-in notes that are explicitly soft-deleted (`deleted_at IS NOT NULL`)
   * based on authoritative persisted lifecycle data.
   */
  async getDeletedBuiltinNotes(): Promise<Note[]> {
    if (isSyncSessionRevoked()) {
      return [];
    }
    if (this.unifiedMode) {
      if (!this.isCacheFresh()) {
        await this.getAllNotes();
      }
      return [...this.cachedDeletedBuiltinNotes];
    }
    const tombstones = await this.getTombstones();
    const tombIds = new Set(tombstones.map((t) => t.id));
    const tombSlugs = new Set(tombstones.map((t) => t.slug));
    const canonical = await this.canonicalRepo.getAllNotes();
    return canonical.filter((n) => tombIds.has(n.id) || tombSlugs.has(n.meta.slug));
  }

  /**
   * Restores a deleted/hidden canonical note.
   * Idempotent in unified mode: if already active (`deleted_at IS NULL`), avoids unnecessary UPDATEs.
   */
  async restoreNote(idOrSlug: string): Promise<boolean> {
    if (isSyncSessionRevoked()) {
      throw new Error('Unauthorized: Session has been revoked.');
    }
    const { userId } = this.getEffectiveSession();

    if (this.unifiedMode) {
      const { data: existing, error: fetchErr } = await this.client
        .from('user_notes')
        .select('id, deleted_at')
        .eq('user_id', userId)
        .or(`id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
        .maybeSingle();

      if (fetchErr) {
        void reportAuthOrRlsError(fetchErr);
        throw new Error(`Failed to inspect note [${fetchErr.code}]: ${fetchErr.message}`);
      }

      if (!existing) {
        void reportAuthOrRlsError({ code: '42501', message: 'Note not accessible or not found' });
        throw new Error('Note is unavailable or authorization was revoked.');
      }

      if (existing.deleted_at === null) {
        // Already active — idempotent no-op to preserve updated_at
        return true;
      }

      const { error } = await this.client
        .from('user_notes')
        .update({ deleted_at: null })
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select('id')
        .single();

      if (error) {
        void reportAuthOrRlsError(error);
        throw new Error(`Failed to restore note [${error.code}]: ${error.message}`);
      }

      this.invalidateCache();
      return true;
    }

    const { error } = await asLegacySupabaseClient(this.client)
      .from('user_note_tombstones')
      .delete()
      .eq('user_id', userId)
      .or(`note_id.eq.${idOrSlug},slug.eq.${idOrSlug}`);

    if (error) {
      throw new Error(`Failed to restore note [${error.code}]: ${error.message}`);
    }

    this.invalidateCache();
    return true;
  }

  /**
   * Resets an edited canonical note back to its original canonical content by deleting its override.
   */
  async resetNote(idOrSlug: string): Promise<boolean> {
    if (this.unifiedMode) {
      return false;
    }

    const { userId } = this.getEffectiveSession();

    const { error } = await asLegacySupabaseClient(this.client)
      .from('user_note_overrides')
      .delete()
      .eq('user_id', userId)
      .or(`canonical_note_id.eq.${idOrSlug},slug.eq.${idOrSlug}`);

    if (error) {
      throw new Error(`Failed to reset note override [${error.code}]: ${error.message}`);
    }

    this.invalidateCache();
    return true;
  }

  /**
   * Retrieves all active tombstones for the authenticated user.
   */
  async getTombstones(): Promise<NoteTombstone[]> {
    const { userId } = this.getEffectiveSession();

    if (this.unifiedMode) {
      const { data, error } = await this.client
        .from('user_notes')
        .select('id, slug, deleted_at')
        .eq('user_id', userId);

      if (error) {
        throw new Error(`Failed to fetch deleted notes [${error.code}]: ${error.message}`);
      }

      return (data || [])
        .filter((row) => Boolean(row.deleted_at))
        .map((row) => ({
          id: row.id,
          slug: row.slug,
          noteId: row.id,
          deletedAt: row.deleted_at ? new Date(row.deleted_at).getTime() : Date.now(),
        }));
    }

    const { data, error } = await asLegacySupabaseClient(this.client)
      .from('user_note_tombstones')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      throw new Error(`Failed to fetch tombstones [${error.code}]: ${error.message}`);
    }

    return (data || []).map((row) => ({
      id: row.note_id,
      slug: row.slug,
      deletedAt: row.deleted_at ? new Date(row.deleted_at).getTime() : Date.now(),
    }));
  }

  /**
   * Checks whether a given note ID or slug is tombstoned.
   */
  async isTombstoned(idOrSlug: string): Promise<boolean> {
    const { userId } = this.getEffectiveSession();
    const { data } = await asLegacySupabaseClient(this.client)
      .from('user_note_tombstones')
      .select('id')
      .eq('user_id', userId)
      .or(`note_id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
      .maybeSingle();

    return Boolean(data);
  }

  /**
   * Retrieves all custom user notes created by the authenticated user.
   */
  async getUserNotes(): Promise<Note[]> {
    const { userId } = this.getEffectiveSession();
    const { data, error } = await this.client
      .from('user_notes')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      throw new Error(`Failed to fetch user notes [${error.code}]: ${error.message}`);
    }

    return (data || []).map((row) => mapUserNoteRowToNote(row as unknown as UserNoteRow));
  }

  /**
   * Retrieves all overrides created by the authenticated user.
   */
  async getOverrides(): Promise<Note[]> {
    const { userId } = this.getEffectiveSession();
    const { data, error } = await asLegacySupabaseClient(this.client)
      .from('user_note_overrides')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      throw new Error(`Failed to fetch note overrides [${error.code}]: ${error.message}`);
    }

    const rows = (data || []) as unknown as OverrideRow[];
    const mapped: Note[] = [];
    for (const row of rows) {
      const canonical = await this.canonicalRepo.getNoteById(row.canonical_note_id);
      mapped.push(mapOverrideRowToNote(row, canonical));
    }
    return mapped;
  }

  /**
   * Retrieves the previous content version recovery snapshot for a note.
   */
  async getNoteVersions(idOrSlug: string): Promise<any[]> {
    const { userId } = this.getEffectiveSession();
    try {
      const { data, error } = await this.client.rpc('get_note_version_history', {
        p_note_id_or_slug: idOrSlug,
      });
      if (!error && Array.isArray(data)) return data;
    } catch {
      // Fallback to direct query
    }

    const { data: rows, error: fetchErr } = await this.client
      .from('note_versions')
      .select('*')
      .eq('user_id', userId)
      .or(`note_id.eq.${idOrSlug},slug.eq.${idOrSlug}`)
      .order('version', { ascending: false });

    if (fetchErr) {
      logDiagnostic('warn', 'NOTE_VERSIONS_FETCH_FAILED', 'Failed to fetch note version history.', {
        err: fetchErr,
        meta: { resourceType: 'note_versions', operation: 'fetch' },
      });
      return [];
    }
    return rows || [];
  }

  /**
   * Atomically restores the immediately previous saved version of a note,
   * preserving the displaced current version as the new recovery snapshot.
   */
  async restorePreviousVersion(idOrSlug: string, expectedVersion?: number): Promise<Note> {
    const { data, error } = await this.client.rpc('restore_previous_note_version', {
      p_target_id_or_slug: idOrSlug,
      p_expected_version: expectedVersion,
    });

    if (error || !data) {
      throw new Error(`Failed to restore previous version: ${error?.message || 'No previous version available'}`);
    }

    this.invalidateCache();
    return mapUserNoteRowToNote(data as unknown as UserNoteRow);
  }
}
