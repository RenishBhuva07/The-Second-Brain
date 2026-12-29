import type { CreateNoteInput, Note, NoteMeta, NoteTombstone, StoredUserNote, UpdateNoteInput } from '../types/content.ts';
import { getNotesDb, type INotesDb } from '../lib/notesIndexedDb.ts';
import { generateRandomUUID } from '../lib/uuid.ts';
import { countCodeExamples, estimateReadingTime, extractHeadings, generateSlug, toPlainText } from '../lib/noteUtils.ts';
import { parseMarkdownToStructuredBlocks } from '../lib/mdxConverter.ts';
import {
  extractPracticeProblemsFromBlocks,
  normalizePracticeProblems,
  stripNeuralChallengesBlocks,
} from '../lib/neuralChallenges.ts';
import { normalizeSubcategory, resolveSubcategoryPatch } from '../lib/classification.ts';
import type { INoteRepository } from './INoteRepository.ts';

function storedToNote(stored: StoredUserNote): Note {
  const practiceProblems =
    stored.practiceProblems && stored.practiceProblems.length > 0
      ? normalizePracticeProblems(stored.practiceProblems)
      : extractPracticeProblemsFromBlocks(stored.contentBlocks);

  return {
    id: stored.id,
    meta: { ...stored.meta },
    content: stored.content,
    plainText: stored.plainText,
    codeExamples: stored.codeExamples,
    toc: stored.toc ? [...stored.toc] : [],
    contentBlocks: stored.contentBlocks
      ? stripNeuralChallengesBlocks([...stored.contentBlocks])
      : undefined,
    ...(practiceProblems.length > 0 ? { practiceProblems } : {}),
    Content: undefined, // User notes do not have precompiled React components
  };
}

export class LocalNoteRepository implements INoteRepository {
  private db: INotesDb;

  constructor(db: INotesDb = getNotesDb()) {
    this.db = db;
  }

  async getAllNotes(): Promise<Note[]> {
    const storedList = await this.db.getAllUserNotes();
    return storedList.map(storedToNote);
  }

  async getNoteBySlug(slug: string): Promise<Note | null> {
    const stored = await this.db.getUserNoteBySlug(slug);
    return stored ? storedToNote(stored) : null;
  }

  async getNoteById(id: string): Promise<Note | null> {
    const stored = await this.db.getUserNoteById(id);
    return stored ? storedToNote(stored) : null;
  }

  async createNote(input: CreateNoteInput): Promise<Note> {
    const id = generateRandomUUID();
    const slug = input.slug || generateSlug(input.title);
    const today = new Date().toISOString().split('T')[0];

    const plainText = toPlainText(input.content);
    const codeExamples = countCodeExamples(input.content);
    const toc = extractHeadings(input.content);
    const contentBlocks = parseMarkdownToStructuredBlocks(input.content);
    const readingTime = input.readingTime ?? estimateReadingTime(input.content);

    const meta: NoteMeta = {
      id,
      source: 'user',
      slug,
      title: input.title.trim(),
      category: input.category.trim(),
      subcategory: normalizeSubcategory(input.subcategory),
      description: input.description?.trim() || '',
      tags: input.tags ? [...input.tags] : [],
      readingTime,
      createdAt: today,
      updatedAt: today,
      featured: input.featured ?? false,
      order: input.order,
      related: input.related,
      isArchived: false,
    };

    const stored: StoredUserNote = {
      id,
      meta,
      content: input.content,
      plainText,
      codeExamples,
      toc,
      contentBlocks,
      ...(normalizePracticeProblems(input.practiceProblems).length > 0
        ? { practiceProblems: normalizePracticeProblems(input.practiceProblems) }
        : {}),
    };

    await this.db.putUserNote(stored);
    return storedToNote(stored);
  }

  async updateNote(idOrSlug: string, input: UpdateNoteInput): Promise<Note> {
    const existing =
      (await this.getNoteById(idOrSlug)) || (await this.getNoteBySlug(idOrSlug));

    if (!existing) {
      throw new Error(`Note not found: ${idOrSlug}`);
    }

    if (
      input.expectedVersion !== undefined &&
      existing.meta.version !== undefined &&
      existing.meta.version !== input.expectedVersion
    ) {
      throw new Error(
        `Concurrency conflict: This note was updated elsewhere since you opened it (current: v${existing.meta.version}, expected: v${input.expectedVersion}).`
      );
    }

    const today = new Date().toISOString().split('T')[0];
    const newContent = input.content !== undefined ? input.content : (existing.content ?? '');
    const contentChanged = input.content !== undefined && input.content !== existing.content;

    const plainText = contentChanged ? toPlainText(newContent) : existing.plainText;
    const codeExamples = contentChanged ? countCodeExamples(newContent) : existing.codeExamples;
    const toc = contentChanged ? extractHeadings(newContent) : existing.toc;
    const contentBlocks =
      contentChanged || !existing.contentBlocks
        ? parseMarkdownToStructuredBlocks(newContent)
        : existing.contentBlocks;
    const readingTime =
      input.readingTime !== undefined
        ? input.readingTime
        : contentChanged
          ? estimateReadingTime(newContent)
          : existing.meta.readingTime;

    const updatedMeta: NoteMeta = {
      ...existing.meta,
      title: input.title !== undefined ? input.title.trim() : existing.meta.title,
      slug: input.slug !== undefined ? input.slug.trim() : existing.meta.slug,
      category: input.category !== undefined ? input.category.trim() : existing.meta.category,
      subcategory: resolveSubcategoryPatch(existing.meta.subcategory, input.subcategory),
      description: input.description !== undefined ? input.description.trim() : existing.meta.description,
      tags: input.tags !== undefined ? [...input.tags] : existing.meta.tags,
      readingTime,
      updatedAt: today,
      featured: input.featured !== undefined ? input.featured : existing.meta.featured,
      order: input.order !== undefined ? input.order : existing.meta.order,
      related: input.related !== undefined ? input.related : existing.meta.related,
      isArchived: input.isArchived !== undefined ? input.isArchived : existing.meta.isArchived,
      version: (existing.meta.version ?? 1) + 1,
    };

    const nextPracticeProblems =
      input.practiceProblems !== undefined
        ? normalizePracticeProblems(input.practiceProblems)
        : normalizePracticeProblems(existing.practiceProblems);

    const stored: StoredUserNote = {
      id: existing.id,
      meta: updatedMeta,
      content: newContent,
      plainText,
      codeExamples,
      toc,
      contentBlocks,
      ...(nextPracticeProblems.length > 0 ? { practiceProblems: nextPracticeProblems } : {}),
    };

    await this.db.putUserNote(stored);
    return storedToNote(stored);
  }

  async deleteNote(idOrSlug: string): Promise<boolean> {
    const existing =
      (await this.getNoteById(idOrSlug)) || (await this.getNoteBySlug(idOrSlug));

    if (!existing) return false;
    return this.db.deleteUserNote(existing.id);
  }

  // Tombstones for deleted built-in notes
  async addTombstone(id: string, slug: string): Promise<void> {
    const tombstone: NoteTombstone = {
      id,
      slug,
      deletedAt: Date.now(),
    };
    await this.db.putTombstone(tombstone);
  }

  async isTombstoned(idOrSlug: string): Promise<boolean> {
    const tombstone = await this.db.getTombstoneByIdOrSlug(idOrSlug);
    return tombstone !== null;
  }

  async getAllTombstones(): Promise<NoteTombstone[]> {
    return this.db.getAllTombstones();
  }

  async removeTombstone(id: string): Promise<boolean> {
    return this.db.deleteTombstone(id);
  }

  // Reset an override of a canonical note back to its original state
  async resetNote(idOrSlug: string): Promise<boolean> {
    const existing =
      (await this.getNoteById(idOrSlug)) || (await this.getNoteBySlug(idOrSlug));
    if (!existing) return false;
    return this.db.deleteUserNote(existing.id);
  }

  // Save an override of a built-in note
  async saveOverride(note: Note): Promise<Note> {
    const content = note.content ?? '';
    const contentBlocks =
      note.contentBlocks && note.contentBlocks.length > 0
        ? note.contentBlocks
        : parseMarkdownToStructuredBlocks(content);
    const practiceProblems = normalizePracticeProblems(note.practiceProblems);
    const stored: StoredUserNote = {
      id: note.id,
      meta: {
        ...note.meta,
        subcategory: normalizeSubcategory(note.meta.subcategory),
        source: 'user',
      },
      content,
      plainText: note.plainText,
      codeExamples: note.codeExamples,
      toc: note.toc ? [...note.toc] : [],
      contentBlocks,
      ...(practiceProblems.length > 0 ? { practiceProblems } : {}),
    };
    await this.db.putUserNote(stored);
    return storedToNote(stored);
  }

  async clearAll(): Promise<void> {
    await this.db.clearAll();
  }
}
