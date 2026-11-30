import { categories } from '../data/categories.ts';
import { generateSlug } from '../lib/noteUtils.ts';
import type { CreateNoteInput, Note, UpdateNoteInput } from '../types/content.ts';
import { BuiltinNoteRepository } from './BuiltinNoteRepository.ts';
import type { INoteRepository } from './INoteRepository.ts';
import { LocalNoteRepository } from './LocalNoteRepository.ts';
import { SupabaseNoteRepository } from './SupabaseNoteRepository.ts';

const categoryOrder = new Map(categories.map((category, index) => [category.slug, index]));

export class CompositeNoteRepository implements INoteRepository {
  private canonicalRepo: INoteRepository;
  private localRepo: LocalNoteRepository;
  private builtinRepo: BuiltinNoteRepository;

  constructor(
    canonicalRepo: INoteRepository = new SupabaseNoteRepository(),
    localRepo: LocalNoteRepository = new LocalNoteRepository()
  ) {
    this.canonicalRepo = canonicalRepo;
    this.localRepo = localRepo;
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

  async getAllNotes(): Promise<Note[]> {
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
        mergedNotes.push(override);
        consumedUserNoteIds.add(override.id);
      } else {
        mergedNotes.push(canonical);
      }
    }

    // Append newly created user notes (that aren't overrides of canonical notes)
    for (const userNote of userNotes) {
      if (!consumedUserNoteIds.has(userNote.id)) {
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
      // Create a local override
      const overriddenNote: Note = {
        ...canonicalNote,
        meta: {
          ...canonicalNote.meta,
          ...input,
          source: 'user',
          updatedAt: new Date().toISOString().split('T')[0],
        },
        content: input.content !== undefined ? input.content : canonicalNote.content,
      };

      // If content was updated, save it as an override
      return this.localRepo.saveOverride(overriddenNote);
    }

    throw new Error(`Note not found: ${idOrSlug}`);
  }

  async deleteNote(idOrSlug: string): Promise<boolean> {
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
    const tombstones = await this.localRepo.getAllTombstones();
    const match = tombstones.find((t) => t.id === idOrSlug || t.slug === idOrSlug);
    if (match) {
      return this.localRepo.removeTombstone(match.id);
    }
    return false;
  }

  async getTombstones() {
    return this.localRepo.getAllTombstones();
  }
}
