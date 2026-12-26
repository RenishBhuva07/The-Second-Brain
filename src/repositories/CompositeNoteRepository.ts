import { categories } from '../data/categories.ts';
import { countCodeExamples, extractHeadings, generateSlug, toPlainText } from '../lib/noteUtils.ts';
import { parseMarkdownToStructuredBlocks } from '../lib/mdxConverter.ts';
import { normalizePracticeProblems } from '../lib/neuralChallenges.ts';
import { resolveSubcategoryPatch } from '../lib/classification.ts';
import type { CreateNoteInput, Note, UpdateNoteInput } from '../types/content.ts';
import { BuiltinNoteRepository } from './BuiltinNoteRepository.ts';
import type { INoteRepository } from './INoteRepository.ts';
import { LocalNoteRepository } from './LocalNoteRepository.ts';
import { SupabaseNoteRepository } from './SupabaseNoteRepository.ts';
import { SupabasePersonalNoteRepository } from './SupabasePersonalNoteRepository.ts';
import { logDiagnostic } from '../lib/diagnosticLogger.ts';
import {
  isPotentialAuthOrRlsError,
  isPhase5MigrationCompleted,
  isRemoteNotePersistenceEnabled,
  isSyncSessionRevoked,
} from '../lib/supabase/personalDataService.ts';

const categoryOrder = new Map(categories.map((category, index) => [category.slug, index]));

export class CompositeNoteRepository implements INoteRepository {
  private canonicalRepo: INoteRepository;
  private localRepo: LocalNoteRepository;
  private builtinRepo: BuiltinNoteRepository;
  private remotePersonalRepo?: SupabasePersonalNoteRepository;

  constructor(
    canonicalRepo: INoteRepository = new SupabaseNoteRepository(),
    localRepo: LocalNoteRepository = new LocalNoteRepository(),
    remotePersonalRepo?: SupabasePersonalNoteRepository
  ) {
    this.canonicalRepo = canonicalRepo;
    this.localRepo = localRepo;
    this.remotePersonalRepo = remotePersonalRepo;
    this.builtinRepo =
      canonicalRepo instanceof BuiltinNoteRepository
        ? canonicalRepo
        : new BuiltinNoteRepository();
  }

  getCanonicalRepo(): INoteRepository {
    return this.canonicalRepo;
  }

  getBuiltinRepo(): BuiltinNoteRepository {
    return this.builtinRepo;
  }

  getLocalRepo(): LocalNoteRepository {
    return this.localRepo;
  }

  getRemotePersonalRepo(): SupabasePersonalNoteRepository | undefined {
    return this.remotePersonalRepo;
  }

  async getAllNotes(): Promise<Note[]> {
    if (isSyncSessionRevoked()) {
      throw new Error('Unauthorized: Session has been revoked.');
    }

    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      try {
        return await this.remotePersonalRepo.getAllNotes();
      } catch (err) {
        if (isSyncSessionRevoked() || isPotentialAuthOrRlsError(err) || (err instanceof Error && err.message.toLowerCase().includes('unauthorized'))) {
          throw err;
        }
        logDiagnostic('warn', 'COMPOSITE_NOTES_FETCH_FALLBACK', 'Remote notes fetch failed; falling back to local cache.', {
          err,
          meta: { resourceType: 'notes', operation: 'fetch', fallbackUsed: true },
        });
        if (isPhase5MigrationCompleted() && isRemoteNotePersistenceEnabled()) {
          const cachedNotes = await this.localRepo.getAllNotes();
          return cachedNotes.filter((n) => !n.meta.isArchived);
        }
      }
    }

    const [canonicalNotes, tombstones, userNotes] = await Promise.all([
      this.canonicalRepo.getAllNotes(),
      this.localRepo.getAllTombstones(),
      this.localRepo.getAllNotes(),
    ]);

    const tombstonedSlugs = new Set(tombstones.map((t) => t.slug));
    const tombstonedIds = new Set(tombstones.map((t) => t.id));

    // Map user notes by ID and slug for quick override lookup
    const userNotesById = new Map(userNotes.map((n) => [n.id, n]));
    const userNotesBySlug = new Map(userNotes.map((n) => [n.meta.slug, n]));
    const consumedUserNoteIds = new Set<string>();

    const mergedNotes: Note[] = [];

    // Process canonical (built-in/Supabase) notes
    for (const canonical of canonicalNotes) {
      if (tombstonedIds.has(canonical.id) || tombstonedSlugs.has(canonical.meta.slug)) {
        continue; // Skip deleted canonical notes
      }

      const override = userNotesById.get(canonical.id) || userNotesBySlug.get(canonical.meta.slug);
      if (override) {
        // Canonical note has been customized by the user
        consumedUserNoteIds.add(override.id);
        if (!override.meta.isArchived) {
          mergedNotes.push(override);
        }
      } else {
        mergedNotes.push(canonical);
      }
    }

    // Append newly created user notes (that aren't overrides of canonical notes)
    for (const userNote of userNotes) {
      if (!consumedUserNoteIds.has(userNote.id) && !userNote.meta.isArchived) {
        mergedNotes.push(userNote);
      }
    }

    // Sort consistently: category order, then order, then title
    return mergedNotes.sort(
      (a, b) =>
        (categoryOrder.get(a.meta.category) ?? 0) - (categoryOrder.get(b.meta.category) ?? 0) ||
        (a.meta.order ?? 0) - (b.meta.order ?? 0) ||
        a.meta.title.localeCompare(b.meta.title)
    );
  }

  async getNoteBySlug(slug: string): Promise<Note | null> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      try {
        return await this.remotePersonalRepo.getNoteBySlug(slug);
      } catch (err) {
        logDiagnostic('warn', 'COMPOSITE_NOTE_SLUG_FALLBACK', 'Remote note lookup failed; falling back to local cache.', {
          err,
          meta: { resourceType: 'notes', operation: 'fetch', fallbackUsed: true },
        });
      }
    }

    if (await this.localRepo.isTombstoned(slug)) {
      return null;
    }

    // Check user notes first (covers new notes and overrides)
    const userNote = await this.localRepo.getNoteBySlug(slug);
    if (userNote) return userNote;

    // Check canonical notes
    return this.canonicalRepo.getNoteBySlug(slug);
  }

  async getNoteById(id: string): Promise<Note | null> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      try {
        return await this.remotePersonalRepo.getNoteById(id);
      } catch (err) {
        logDiagnostic('warn', 'COMPOSITE_NOTE_ID_FALLBACK', 'Remote note lookup failed; falling back to local cache.', {
          err,
          meta: { resourceType: 'notes', operation: 'fetch', fallbackUsed: true },
        });
      }
    }

    if (await this.localRepo.isTombstoned(id)) {
      return null;
    }

    // Check user notes first
    const userNote = await this.localRepo.getNoteById(id);
    if (userNote) return userNote;

    // Check canonical notes
    return this.canonicalRepo.getNoteById(id);
  }

  async createNote(input: CreateNoteInput): Promise<Note> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      const created = await this.remotePersonalRepo.createNote(input);
      // Transient local mirror for off-line reads
      try {
        await this.localRepo.createNote({
          ...input,
          slug: created.meta.slug,
        });
      } catch {
        // Non-fatal cache failure
      }
      return created;
    }

    const allNotes = await this.getAllNotes();
    const existingSlugs = new Set(allNotes.map((n) => n.meta.slug));

    let slug = input.slug?.trim() || generateSlug(input.title);
    if (existingSlugs.has(slug)) {
      let counter = 1;
      while (existingSlugs.has(`${slug}-${counter}`)) {
        counter++;
      }
      slug = `${slug}-${counter}`;
    }

    return this.localRepo.createNote({
      ...input,
      slug,
    });
  }

  async updateNote(idOrSlug: string, input: UpdateNoteInput): Promise<Note> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      const updated = await this.remotePersonalRepo.updateNote(idOrSlug, input);
      try {
        const local = (await this.localRepo.getNoteById(idOrSlug)) || (await this.localRepo.getNoteBySlug(idOrSlug));
        if (local) {
          await this.localRepo.updateNote(local.id, input);
        } else {
          await this.localRepo.saveOverride(updated);
        }
      } catch {
        // Non-fatal cache failure
      }
      return updated;
    }

    // 1. Check if it's already a user note or override in local storage
    const localNote =
      (await this.localRepo.getNoteById(idOrSlug)) ||
      (await this.localRepo.getNoteBySlug(idOrSlug));

    if (localNote) {
      return this.localRepo.updateNote(localNote.id, input);
    }

    // 2. Check if it's a canonical note being modified for the first time (Copy-on-write)
    const canonicalNote =
      (await this.canonicalRepo.getNoteById(idOrSlug)) ||
      (await this.canonicalRepo.getNoteBySlug(idOrSlug));

    if (canonicalNote) {
      const nextContent = input.content !== undefined ? input.content : canonicalNote.content;
      const contentChanged = input.content !== undefined;
      const { practiceProblems: inputProblems, subcategory: inputSubcategory, ...metaPatch } = input;
      const nextSubcategory = resolveSubcategoryPatch(canonicalNote.meta.subcategory, inputSubcategory);
      const nextPracticeProblems =
        inputProblems !== undefined
          ? normalizePracticeProblems(inputProblems)
          : normalizePracticeProblems(canonicalNote.practiceProblems);
      const overriddenNote: Note = {
        ...canonicalNote,
        meta: {
          ...canonicalNote.meta,
          ...metaPatch,
          subcategory: nextSubcategory,
          source: 'user',
          updatedAt: new Date().toISOString().split('T')[0],
        },
        content: nextContent,
        plainText: contentChanged ? toPlainText(nextContent ?? '') : canonicalNote.plainText,
        codeExamples: contentChanged ? countCodeExamples(nextContent ?? '') : canonicalNote.codeExamples,
        toc: contentChanged ? extractHeadings(nextContent ?? '') : canonicalNote.toc,
        contentBlocks: contentChanged
          ? parseMarkdownToStructuredBlocks(nextContent ?? '')
          : canonicalNote.contentBlocks,
        ...(nextPracticeProblems.length > 0 ? { practiceProblems: nextPracticeProblems } : {}),
      };
      return this.localRepo.saveOverride(overriddenNote);
    }

    throw new Error(`Note not found: ${idOrSlug}`);
  }

  async deleteNote(idOrSlug: string): Promise<boolean> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      const deleted = await this.remotePersonalRepo.deleteNote(idOrSlug);
      try {
        const localNote = (await this.localRepo.getNoteById(idOrSlug)) || (await this.localRepo.getNoteBySlug(idOrSlug));
        if (localNote) await this.localRepo.deleteNote(localNote.id);
        const canonical = (await this.canonicalRepo.getNoteById(idOrSlug)) || (await this.canonicalRepo.getNoteBySlug(idOrSlug));
        if (canonical) await this.localRepo.addTombstone(canonical.id, canonical.meta.slug);
      } catch {
        // Non-fatal cache cleanup
      }
      return deleted;
    }

    // 1. If it exists in local storage, remove it
    const localNote =
      (await this.localRepo.getNoteById(idOrSlug)) ||
      (await this.localRepo.getNoteBySlug(idOrSlug));

    if (localNote) {
      await this.localRepo.deleteNote(localNote.id);
    }

    // 2. If it is a canonical note, record a tombstone
    const canonicalNote =
      (await this.canonicalRepo.getNoteById(idOrSlug)) ||
      (await this.canonicalRepo.getNoteBySlug(idOrSlug));

    if (canonicalNote) {
      await this.localRepo.addTombstone(canonicalNote.id, canonicalNote.meta.slug);
    }

    return true;
  }

  async restoreNote(idOrSlug: string): Promise<boolean> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      const restored = await this.remotePersonalRepo.restoreNote(idOrSlug);
      try {
        const tombstones = await this.localRepo.getAllTombstones();
        const match = tombstones.find((t) => t.id === idOrSlug || t.slug === idOrSlug);
        if (match) await this.localRepo.removeTombstone(match.id);
      } catch {
        // Non-fatal cache failure
      }
      return restored;
    }

    const tombstones = await this.localRepo.getAllTombstones();
    const match = tombstones.find((t) => t.id === idOrSlug || t.slug === idOrSlug);
    if (match) {
      return this.localRepo.removeTombstone(match.id);
    }
    return false;
  }

  async resetNote(idOrSlug: string): Promise<boolean> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      const reset = await this.remotePersonalRepo.resetNote(idOrSlug);
      try {
        if (typeof this.localRepo.resetNote === 'function') {
          await this.localRepo.resetNote(idOrSlug);
        }
      } catch {
        // Non-fatal cache failure
      }
      return reset;
    }

    if (typeof this.localRepo.resetNote === 'function') {
      return this.localRepo.resetNote(idOrSlug);
    }
    return false;
  }

  async getTombstones() {
    return this.localRepo.getAllTombstones();
  }

  async getDeletedBuiltinNotes(): Promise<Note[]> {
    if (isSyncSessionRevoked()) {
      return [];
    }
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      return this.remotePersonalRepo.getDeletedBuiltinNotes();
    }
    const tombstones = await this.localRepo.getAllTombstones();
    const tombIds = new Set(tombstones.map((t) => t.id));
    const tombSlugs = new Set(tombstones.map((t) => t.slug));
    const canonical = await this.canonicalRepo.getAllNotes();
    return canonical.filter((n) => tombIds.has(n.id) || tombSlugs.has(n.meta.slug));
  }

  async getNoteVersions(idOrSlug: string): Promise<any[]> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      return this.remotePersonalRepo.getNoteVersions(idOrSlug);
    }
    return [];
  }

  async restorePreviousVersion(idOrSlug: string, expectedVersion?: number): Promise<Note> {
    if (this.remotePersonalRepo && this.remotePersonalRepo.getUserId()) {
      const restored = await this.remotePersonalRepo.restorePreviousVersion(idOrSlug, expectedVersion);
      try {
        await this.localRepo.saveOverride(restored);
      } catch {
        // Non-fatal cache failure
      }
      return restored;
    }
    throw new Error('Previous version restoration requires an authenticated remote session.');
  }
}
