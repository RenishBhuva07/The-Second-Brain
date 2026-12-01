import { libraryTopics } from '../lib/contentRegistry.ts';
import type { Note } from '../types/content.ts';
import type { INoteRepository } from './INoteRepository.ts';

export class BuiltinNoteRepository implements INoteRepository {
  private notes: Note[];
  private bySlug = new Map<string, Note>();
  private byId = new Map<string, Note>();

  constructor(initialTopics: Note[] = libraryTopics) {
    this.notes = [...initialTopics];
    for (const note of this.notes) {
      this.bySlug.set(note.meta.slug, note);
      this.byId.set(note.id, note);
    }
  }

  async getAllNotes(): Promise<Note[]> {
    return [...this.notes];
  }

  async getNoteBySlug(slug: string): Promise<Note | null> {
    return this.bySlug.get(slug) ?? null;
  }

  async getNoteById(id: string): Promise<Note | null> {
    return this.byId.get(id) ?? null;
  }

  async createNote(): Promise<Note> {
    throw new Error('BuiltinNoteRepository is read-only. Use CompositeNoteRepository to create notes.');
  }

  async updateNote(): Promise<Note> {
    throw new Error('BuiltinNoteRepository is read-only. Use CompositeNoteRepository to update notes.');
  }

  async deleteNote(): Promise<boolean> {
    throw new Error('BuiltinNoteRepository is read-only. Use CompositeNoteRepository to delete notes.');
  }

  async resetNote(): Promise<boolean> {
    throw new Error('BuiltinNoteRepository is read-only. Use CompositeNoteRepository to reset notes.');
  }
}
