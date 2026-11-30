import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, EyeOff, Trash2, X } from 'lucide-react';
import { useNotes } from '@/context/NotesContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useUserData } from '@/context/UserDataContext';
import { useRevision } from '@/context/RevisionContext';
import type { Note } from '@/types/content';

interface DeleteNoteModalProps {
  open: boolean;
  note: Note;
  onClose: () => void;
  onDeleted?: () => void;
}

export function DeleteNoteModal({
  open,
  note,
  onClose,
  onDeleted,
}: DeleteNoteModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <DeleteNoteModalContent
          note={note}
          onClose={onClose}
          onDeleted={onDeleted}
        />
      )}
    </AnimatePresence>
  );
}

function DeleteNoteModalContent({
  note,
  onClose,
  onDeleted,
}: {
  note: Note;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const navigate = useNavigate();
  const { deleteNote } = useNotes();
  const { removeFavorite } = useFavorites();
  const { removeTopicUserData } = useUserData();
  const { clearTopicRevisions } = useRevision();

  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBuiltin = note.meta.source === 'builtin';

  const handleDelete = async () => {
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      // 1. Delete from repository (handles tombstone if built-in, or deletion if local)
      await deleteNote(note.id);

      // 2. Cascade cleanup from live contexts
      removeFavorite(note.meta.slug);
      removeTopicUserData(note.meta.slug);
      clearTopicRevisions(note.meta.slug);

      if (onDeleted) {
        onDeleted();
      } else {
        navigate('/notes');
      }
      onClose();
    } catch (err) {
      console.error('Failed to delete note:', err);
      setErrorMessage(
        err instanceof Error ? err.message : 'An error occurred while deleting the note.'
      );
      setIsDeleting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-ink/50 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="relative w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-lift"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isDeleting}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink transition"
          aria-label="Close dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              isBuiltin
                ? 'bg-amber-500/10 text-amber-500'
                : 'bg-danger/10 text-danger'
            }`}
          >
            {isBuiltin ? (
              <EyeOff className="h-6 w-6" />
            ) : (
              <Trash2 className="h-6 w-6" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-ink">
              {isBuiltin ? 'Hide Built-in Note' : 'Delete Custom Note'}
            </h3>
            <p className="mt-1 text-xs text-muted truncate">
              {note.meta.title}
            </p>
          </div>
        </div>

        <div className="mt-4 text-xs leading-relaxed text-muted space-y-2">
          {isBuiltin ? (
            <>
              <p>
                <strong>{note.meta.title}</strong> is a built-in library note.
              </p>
              <p>
                Deleting it will create a <strong>tombstone</strong> that hides it from your sidebar, search, and library views. The original source file remains protected on disk.
              </p>
              <p className="text-[11px] text-muted/80">
                Tip: You can restore hidden built-in notes at any time from Settings.
              </p>
            </>
          ) : (
            <>
              <p>
                Are you sure you want to permanently delete <strong>{note.meta.title}</strong>?
              </p>
              <p>
                This action cannot be undone. Any custom content will be deleted from your browser&apos;s local storage.
              </p>
            </>
          )}

          <div className="mt-3 rounded-xl border border-line bg-surface-2/40 p-2.5 text-[11px] text-muted">
            <p className="font-semibold text-ink mb-1 flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              Cascade Cleanup
            </p>
            <p>
              Associated bookmarks, favorites, reading progress, and revision logs will also be automatically removed to prevent orphaned references.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="mt-4 rounded-xl border border-danger/20 bg-danger/10 p-2.5 text-xs text-danger">
            {errorMessage}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-ink transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={isDeleting}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50 ${
              isBuiltin
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-danger hover:bg-danger/90'
            }`}
          >
            {isDeleting ? (
              <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : isBuiltin ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            {isBuiltin ? 'Hide from Library' : 'Delete Permanently'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
