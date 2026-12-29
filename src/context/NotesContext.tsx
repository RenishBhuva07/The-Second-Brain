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
import { cascadeCleanupNoteStorage, cascadeCleanupRemoteStorage } from '../lib/cascadeCleanup.ts';
import { logDiagnostic } from '../lib/diagnosticLogger.ts';
import {
  getDefaultNoteRepository,
  CompositeNoteRepository,
  SupabasePersonalNoteRepository,
  type INoteRepository,
} from '../repositories/index.ts';
import type { CreateNoteInput, Note, UpdateNoteInput } from '../types/content.ts';
import { toPlainText } from '../lib/noteUtils.ts';
import { parseMarkdownToStructuredBlocks } from '../lib/mdxConverter.ts';
import { buildBacklinksIndex } from '../lib/neuralLinks.ts';
import { normalizePracticeProblems } from '../lib/neuralChallenges.ts';
import { resolveSubcategoryPatch } from '../lib/classification.ts';
import { AuthContext } from './AuthContext.tsx';
import { getCurrentSyncSession, isSyncSessionRevoked } from '../lib/supabase/personalDataService.ts';

export interface NotesContextValue {
  notes: Note[];
  deletedBuiltinNotes: Note[];
  loading: boolean;
  hasAuthoritativeLoad: boolean;
  hasDeletedNotesLoad: boolean;
  loadError: string | null;
  deletedNotesError: string | null;
  getNoteBySlug: (slug: string) => Note | undefined;
  getNoteById: (id: string) => Note | undefined;
  getNotesForCategory: (categorySlug: string) => Note[];
  getAdjacentNotes: (slug: string) => { previous?: Note; next?: Note };
  getBacklinks: (noteId: string) => Note[];
  createNote: (input: CreateNoteInput) => Promise<Note>;
  updateNote: (idOrSlug: string, input: UpdateNoteInput) => Promise<Note>;
  deleteNote: (idOrSlug: string) => Promise<boolean>;
  restoreNote: (idOrSlug: string) => Promise<boolean>;
  resetNote: (idOrSlug: string) => Promise<boolean>;
  getPreviousNoteVersion: (idOrSlug: string) => Promise<{ version: number; title: string; createdAt: string } | null>;
  restorePreviousVersion: (idOrSlug: string, expectedVersion?: number) => Promise<Note>;
  refreshNotes: () => Promise<void>;
  repository: INoteRepository;
}

export const NotesContext = createContext<NotesContextValue | null>(null);

export interface NotesProviderProps {
  children: ReactNode;
  repository?: INoteRepository;
}

export function NotesProvider({
  children,
  repository = getDefaultNoteRepository(),
}: NotesProviderProps) {
  const auth = useContext(AuthContext);
  const isAuthenticated = auth ? auth.isAuthenticated : true;
  const userId = auth?.user?.id;

  // In authenticated mode, notes remain empty until authenticated to prevent private content leaks
  const [notes, setNotes] = useState<Note[]>(() => (isAuthenticated ? [...libraryTopics] : []));
  const [deletedBuiltinNotes, setDeletedBuiltinNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasAuthoritativeLoad, setHasAuthoritativeLoad] = useState(false);
  const [hasDeletedNotesLoad, setHasDeletedNotesLoad] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deletedNotesError, setDeletedNotesError] = useState<string | null>(null);

  // Keep repository aware of current authenticated user id
  useEffect(() => {
    if (repository instanceof SupabasePersonalNoteRepository) {
      repository.setUserId(userId || null);
    } else if (repository instanceof CompositeNoteRepository) {
      const remote = repository.getRemotePersonalRepo();
      if (remote) {
        remote.setUserId(userId || null);
      }
    }
  }, [repository, userId]);

  // Sync search index whenever notes change
  useEffect(() => {
    updateSearchIndex(notes);
  }, [notes]);

  const refreshNotes = useCallback(async () => {
    if (!isAuthenticated || isSyncSessionRevoked()) {
      if (repository instanceof SupabasePersonalNoteRepository) {
        repository.invalidateCache();
      } else if (repository instanceof CompositeNoteRepository) {
        repository.getRemotePersonalRepo()?.invalidateCache();
      }
      setNotes([]);
      setDeletedBuiltinNotes([]);
      setHasAuthoritativeLoad(false);
      setHasDeletedNotesLoad(false);
      setLoadError(null);
      setDeletedNotesError(null);
      setLoading(false);
      return;
    }

    const epochAtStart = getCurrentSyncSession().epoch;
    setLoading(true);
    setLoadError(null);

    try {
      const all = await repository.getAllNotes();
      if (getCurrentSyncSession().epoch !== epochAtStart) {
        return;
      }

      let deletedBuiltins: Note[] = [];
      let deletedLoadOk = true;
      let deletedErrMsg: string | null = null;
      const repoWithDeleted = repository as INoteRepository & {
        getDeletedBuiltinNotes?: () => Promise<Note[]>;
      };
      if (typeof repoWithDeleted.getDeletedBuiltinNotes === 'function') {
        try {
          deletedBuiltins = await repoWithDeleted.getDeletedBuiltinNotes();
        } catch (delErr) {
          deletedLoadOk = false;
          deletedErrMsg = delErr instanceof Error ? delErr.message : 'Failed to load deleted built-in notes';
        }
        if (getCurrentSyncSession().epoch !== epochAtStart) {
          return;
        }
      }

      setNotes(all);
      setHasAuthoritativeLoad(true);
      setLoadError(null);
      if (deletedLoadOk) {
        setDeletedBuiltinNotes(deletedBuiltins);
        setHasDeletedNotesLoad(true);
        setDeletedNotesError(null);
      } else {
        setHasDeletedNotesLoad(false);
        setDeletedNotesError(deletedErrMsg);
      }
    } catch (err) {
      if (getCurrentSyncSession().epoch !== epochAtStart) {
        return;
      }
      logDiagnostic('error', 'NOTES_LOAD_FAILED', 'Failed to load notes from repository.', {
        err,
        meta: { resourceType: 'notes', operation: 'fetch' },
      });
      setHasAuthoritativeLoad(false);
      setHasDeletedNotesLoad(false);
      setLoadError(err instanceof Error ? err.message : 'Failed to load notes');
      if (isSyncSessionRevoked()) {
        setNotes([]);
        setDeletedBuiltinNotes([]);
      }
    } finally {
      setLoading(false);
    }
  }, [repository, isAuthenticated]);

  // Load notes once authenticated (or on repo change)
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
      return notes.filter((n) => !n.meta.isArchived && n.meta.category === categorySlug);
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

  const backlinksByTargetId = useMemo(() => buildBacklinksIndex(notes), [notes]);

  const getBacklinks = useCallback(
    (noteId: string): Note[] => {
      return backlinksByTargetId.get(noteId) ?? [];
    },
    [backlinksByTargetId]
  );

  const createNote = useCallback(
    async (input: CreateNoteInput): Promise<Note> => {
      const previousNotes = [...notes];
      try {
        const created = await repository.createNote(input);
        const updatedNotes = await repository.getAllNotes();
        setNotes(updatedNotes);
        return created;
      } catch (err) {
        setNotes(previousNotes);
        throw err;
      }
    },
    [repository, notes]
  );

  const updateNote = useCallback(
    async (idOrSlug: string, input: UpdateNoteInput): Promise<Note> => {
      const previousNotes = [...notes];

      // Optimistic update
      const { practiceProblems: inputProblems, subcategory: inputSubcategory, ...metaPatch } = input;
      delete metaPatch.expectedVersion;
      const optimisticNotes = notes.map((n) => {
        if (n.id === idOrSlug || n.meta.slug === idOrSlug) {
          const nextProblems =
            inputProblems !== undefined
              ? normalizePracticeProblems(inputProblems)
              : n.practiceProblems;
          const nextSubcategory = resolveSubcategoryPatch(n.meta.subcategory, inputSubcategory);
          return {
            ...n,
            meta: {
              ...n.meta,
              ...metaPatch,
              subcategory: nextSubcategory,
              updatedAt: new Date().toISOString().split('T')[0],
            },
            content: input.content !== undefined ? input.content : n.content,
            plainText: input.content !== undefined ? toPlainText(input.content) : n.plainText,
            contentBlocks:
              input.content !== undefined
                ? parseMarkdownToStructuredBlocks(input.content)
                : n.contentBlocks,
            practiceProblems: nextProblems && nextProblems.length > 0 ? nextProblems : undefined,
          };
        }
        return n;
      });
      setNotes(optimisticNotes);

      try {
        const updated = await repository.updateNote(idOrSlug, input);
        const updatedNotes = await repository.getAllNotes();
        setNotes(updatedNotes);
        return updated;
      } catch (err) {
        setNotes(previousNotes);
        throw err;
      }
    },
    [repository, notes]
  );

  const deleteNote = useCallback(
    async (idOrSlug: string): Promise<boolean> => {
      const existing = getNoteById(idOrSlug) || getNoteBySlug(idOrSlug);
      const slug = existing?.meta.slug;
      const previousNotes = [...notes];

      // Optimistic removal
      setNotes((prev) => prev.filter((n) => n.id !== idOrSlug && n.meta.slug !== idOrSlug));

      try {
        const deleted = await repository.deleteNote(idOrSlug);
        if (slug) {
          // Local storage cleanup
          cascadeCleanupNoteStorage(slug);

          // Remote cleanup
          if (auth?.user?.id && isAuthenticated) {
            cascadeCleanupRemoteStorage(auth.user.id, slug);
          }
        }
        const updatedNotes = await repository.getAllNotes();
        setNotes(updatedNotes);
        return deleted;
      } catch (err) {
        setNotes(previousNotes);
        throw err;
      }
    },
    [repository, notes, getNoteById, getNoteBySlug, auth?.user?.id, isAuthenticated]
  );

  const restoreNote = useCallback(
    async (idOrSlug: string): Promise<boolean> => {
      if (!hasAuthoritativeLoad || isSyncSessionRevoked()) {
        throw new Error('Cannot restore note until workspace authorization and library state are verified.');
      }
      const epochAtStart = getCurrentSyncSession().epoch;
      const previousNotes = [...notes];
      const previousDeleted = [...deletedBuiltinNotes];
      try {
        let restored = false;
        if (typeof repository.restoreNote === 'function') {
          restored = await repository.restoreNote(idOrSlug);
        }
        const updatedNotes = await repository.getAllNotes();
        if (getCurrentSyncSession().epoch !== epochAtStart) {
          return false;
        }
        const repoWithDeleted = repository as INoteRepository & {
          getDeletedBuiltinNotes?: () => Promise<Note[]>;
        };
        const updatedDeleted =
          typeof repoWithDeleted.getDeletedBuiltinNotes === 'function'
            ? await repoWithDeleted.getDeletedBuiltinNotes()
            : [];
        if (getCurrentSyncSession().epoch !== epochAtStart) {
          return false;
        }
        setNotes(updatedNotes);
        setDeletedBuiltinNotes(updatedDeleted);
        return restored;
      } catch (err) {
        if (getCurrentSyncSession().epoch === epochAtStart) {
          setNotes(previousNotes);
          setDeletedBuiltinNotes(previousDeleted);
        }
        throw err;
      }
    },
    [repository, notes, deletedBuiltinNotes, hasAuthoritativeLoad]
  );

  const resetNote = useCallback(
    async (idOrSlug: string): Promise<boolean> => {
      const previousNotes = [...notes];
      try {
        let reset = false;
        if (typeof repository.resetNote === 'function') {
          reset = await repository.resetNote(idOrSlug);
        }
        const updatedNotes = await repository.getAllNotes();
        setNotes(updatedNotes);
        return reset;
      } catch (err) {
        setNotes(previousNotes);
        throw err;
      }
    },
    [repository, notes]
  );

  const getPreviousNoteVersion = useCallback(
    async (idOrSlug: string): Promise<{ version: number; title: string; createdAt: string } | null> => {
      if (typeof (repository as any).getNoteVersions !== 'function') {
        return null;
      }
      const versions = await (repository as any).getNoteVersions(idOrSlug);
      if (!Array.isArray(versions) || versions.length === 0) {
        return null;
      }
      const latest = versions[0];
      return {
        version: latest.version,
        title: latest.title,
        createdAt: latest.created_at,
      };
    },
    [repository]
  );

  const restorePreviousVersion = useCallback(
    async (idOrSlug: string, expectedVersion?: number): Promise<Note> => {
      if (typeof (repository as any).restorePreviousVersion !== 'function') {
        throw new Error('Version restoration is not supported by this repository.');
      }
      const restored = await (repository as any).restorePreviousVersion(idOrSlug, expectedVersion);
      const updatedNotes = await repository.getAllNotes();
      setNotes(updatedNotes);
      return restored;
    },
    [repository]
  );

  const value = useMemo<NotesContextValue>(
    () => ({
      notes,
      deletedBuiltinNotes,
      loading,
      hasAuthoritativeLoad,
      hasDeletedNotesLoad,
      loadError,
      deletedNotesError,
      getNoteBySlug,
      getNoteById,
      getNotesForCategory,
      getAdjacentNotes,
      getBacklinks,
      createNote,
      updateNote,
      deleteNote,
      restoreNote,
      resetNote,
      getPreviousNoteVersion,
      restorePreviousVersion,
      refreshNotes,
      repository,
    }),
    [
      notes,
      deletedBuiltinNotes,
      loading,
      hasAuthoritativeLoad,
      hasDeletedNotesLoad,
      loadError,
      deletedNotesError,
      getNoteBySlug,
      getNoteById,
      getNotesForCategory,
      getAdjacentNotes,
      getBacklinks,
      createNote,
      updateNote,
      deleteNote,
      restoreNote,
      resetNote,
      getPreviousNoteVersion,
      restorePreviousVersion,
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
