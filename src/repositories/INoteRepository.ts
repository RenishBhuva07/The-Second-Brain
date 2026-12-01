import type { CreateNoteInput, Note, UpdateNoteInput } from '../types/content.ts';

export interface INoteRepository {
  /**
   * Returns all available notes (sorted by category order, then order, then title).
   */
  getAllNotes(): Promise<Note[]>;

  /**
   * Retrieves a note by its human-readable unique slug.
   */
  getNoteBySlug(slug: string): Promise<Note | null>;

  /**
   * Retrieves a note by its UUID.
   */
  getNoteById(id: string): Promise<Note | null>;

  /**
   * Creates a new user note.
   */
  createNote(input: CreateNoteInput): Promise<Note>;

  /**
   * Updates an existing note by ID or slug.
   */
  updateNote(idOrSlug: string, input: UpdateNoteInput): Promise<Note>;

  /**
   * Deletes a note by ID or slug.
   */
  deleteNote(idOrSlug: string): Promise<boolean>;

  /**
   * Restores a deleted/hidden built-in note by removing its tombstone.
   */
  restoreNote?(idOrSlug: string): Promise<boolean>;

  /**
   * Resets an edited canonical note back to its original canonical content by removing its override.
   */
  resetNote?(idOrSlug: string): Promise<boolean>;
}
