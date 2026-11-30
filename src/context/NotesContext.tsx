import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { libraryTopics } from '../lib/contentRegistry.ts';
import { updateSearchIndex } from '../lib/search.ts';
import { cascadeCleanupNoteStorage } from '../lib/cascadeCleanup.ts';
import {
  getDefaultNoteRepository,
  type INoteRepository,
} from '../repositories/index.ts';
import type { CreateNoteInput, Note, UpdateNoteInput } from '../types/content.ts';

export interface NotesContextValue {
  notes: Note[];
  loading: boolean;
  getNoteBySlug: (slug: string) => Note | undefined;
  getNoteById: (id: string) => Note | undefined;
  getNotesForCategory: (categorySlug: string) => Note[];
  getAdjacentNotes: (slug: string) => { previous?: Note; next?: Note };
  createNote: (input: CreateNoteInput) => Promise<Note>;
  updateNote: (idOrSlug: string, input: UpdateNoteInput) => Promise<Note>;
  deleteNote: (idOrSlug: string) => Promise<boolean>;
  restoreNote: (idOrSlug: string) => Promise<boolean>;
  refreshNotes: () => Promise<void>;
  repository: INoteRepository;
}

const NotesContext = createContext<NotesContextValue | null>(null);

export interface NotesProviderProps {
  children: ReactNode;
  repository?: INoteRepository;
}

export function NotesProvider({
  children,
  repository = getDefaultNoteRepository(),
}: NotesProviderProps) {
  // Synchronous initial value using libraryTopics prevents layout flashes on first render
  const [notes, setNotes] = useState<Note[]>(() => [...libraryTopics]);
  const [loading, setLoading] = useState(true);

  // Sync search index whenever notes change
  useEffect(() => {
    updateSearchIndex(notes);
  }, [notes]);

  const refreshNotes = useCallback(async () => {
    try {
      const all = await repository.getAllNotes();
      setNotes(all);
    } catch (err) {
      console.error('Failed to load notes from repository:', err);
    } finally {
      setLoading(false);
    }
  }, [repository]);

  // Initial load from local database (IndexedDB)
  useEffect(() => {
    refreshNotes();
  }, [refreshNotes]);

  const notesBySlug = useMemo(() => {
    const map = new Map<string, Note>();
    for (const note of notes) {
      map.set(note.meta.slug, note);
    }
    return map;
  }, [notes]);

  const notesById = useMemo(() => {
    const map = new Map<string, Note>();
    for (const note of notes) {
      map.set(note.id, note);
    }
    return map;
  }, [notes]);

  const getNoteBySlug = useCallback(
    (slug: string): Note | undefined => {
      return notesBySlug.get(slug);
    },
    [notesBySlug]
  );

  const getNoteById = useCallback(
    (id: string): Note | undefined => {
      return notesById.get(id);
    },
    [notesById]
  );

  const getNotesForCategory = useCallback(
    (categorySlug: string): Note[] => {
      return notes.filter((n) => n.meta.category === categorySlug);
    },
    [notes]
  );

  const getAdjacentNotes = useCallback(
    (slug: string): { previous?: Note; next?: Note } => {
      const index = notes.findIndex((n) => n.meta.slug === slug);
      return {
        previous: index > 0 ? notes[index - 1] : undefined,
        next: index >= 0 && index < notes.length - 1 ? notes[index + 1] : undefined,
      };
    },
    [notes]
  );

  const createNote = useCallback(
    async (input: CreateNoteInput): Promise<Note> => {
      const created = await repository.createNote(input);
      const updatedNotes = await repository.getAllNotes();
      setNotes(updatedNotes);
      return created;
    },
    [repository]
  );

  const updateNote = useCallback(
    async (idOrSlug: string, input: UpdateNoteInput): Promise<Note> => {
      const updated = await repository.updateNote(idOrSlug, input);
      const updatedNotes = await repository.getAllNotes();
      setNotes(updatedNotes);
      return updated;
    },
    [repository]
  );

  const deleteNote = useCallback(
    async (idOrSlug: string): Promise<boolean> => {
      const existing = getNoteById(idOrSlug) || getNoteBySlug(idOrSlug);
      const slug = existing?.meta.slug;

      const deleted = await repository.deleteNote(idOrSlug);
      if (slug) {
        cascadeCleanupNoteStorage(slug);
      }
      const updatedNotes = await repository.getAllNotes();
      setNotes(updatedNotes);
      return deleted;
    },
    [repository, getNoteById, getNoteBySlug]
  );

  const restoreNote = useCallback(
    async (idOrSlug: string): Promise<boolean> => {
      let restored = false;
      if (typeof repository.restoreNote === 'function') {
        restored = await repository.restoreNote(idOrSlug);
      }
      const updatedNotes = await repository.getAllNotes();
      setNotes(updatedNotes);
      return restored;
    },
    [repository]
  );

  const value = useMemo<NotesContextValue>(
    () => ({
      notes,
      loading,
      getNoteBySlug,
      getNoteById,
      getNotesForCategory,
      getAdjacentNotes,
      createNote,
      updateNote,
      deleteNote,
      restoreNote,
      refreshNotes,
      repository,
    }),
    [
      notes,
      loading,
      getNoteBySlug,
      getNoteById,
      getNotesForCategory,
      getAdjacentNotes,
      createNote,
      updateNote,
      deleteNote,
      restoreNote,
      refreshNotes,
      repository,
    ]
  );

  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}

export function useNotes(): NotesContextValue {
  const context = useContext(NotesContext);
  if (!context) {
    throw new Error('useNotes must be used within a NotesProvider');
  }
  return context;
}
