import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EyeOff, Trash2 } from 'lucide-react';
import { useNotes } from '@/context/NotesContext';
import { useFavorites } from '@/context/FavoritesContext';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import { useUserData } from '@/context/UserDataContext';
import { useRevision } from '@/context/RevisionContext';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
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
  const navigate = useNavigate();
  const { deleteNote } = useNotes();
  const { removeFavorite } = useFavorites();
  const { removeTopicUserData } = useUserData();
  const { clearTopicRevisions } = useRevision();

  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBuiltin = note.meta.source === 'builtin';

  const handleDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      await deleteNote(note.id);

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
      logDiagnostic('error', 'NOTE_DELETE_FAILED', 'Failed to delete note.', {
        err,
        meta: { resourceType: 'notes', operation: 'delete' },
      });
      setErrorMessage(
        err instanceof Error ? err.message : 'An error occurred while deleting the note.'
      );
      setIsDeleting(false);
    }
  };

  return (
    <NeuralConfirmDialog
      open={open}
      onClose={() => {
        if (!isDeleting) {
          setErrorMessage(null);
          onClose();
        }
      }}
      onConfirm={handleDelete}
      title="Delete Note?"
      subtitle={`${note.meta.title} · ${note.meta.category}`}
      icon={
        isBuiltin ? (
          <EyeOff className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Trash2 className="h-5 w-5" aria-hidden="true" />
        )
      }
      description={
        isBuiltin ? (
          <p>
            <strong className="text-ink">{note.meta.title}</strong> is a built-in canonical
            note. Deleting it will hide it from your workspace and clear its associated
            favorites, bookmarks, and revision history.
          </p>
        ) : (
          <p>
            This will permanently delete{' '}
            <strong className="text-ink">{note.meta.title}</strong> and remove its
            associated favorites, bookmarks, and revision history.
          </p>
        )
      }
      confirmLabel="Delete Note"
      loading={isDeleting}
      errorMessage={errorMessage}
    />
  );
}
