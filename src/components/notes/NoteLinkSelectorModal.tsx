import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Link2, Search, X } from 'lucide-react';
import { getCategory } from '@/data/categories';
import type { Note } from '@/types/content';

export interface NoteLinkSelectorModalProps {
  open: boolean;
  onClose: () => void;
  notes: Note[];
  excludeNoteId?: string;
  initialTargetNoteId?: string;
  initialLabel?: string;
  mode?: 'insert' | 'edit';
  onConfirm: (targetNoteId: string, label?: string) => void;
}

export function NoteLinkSelectorModal({
  open,
  onClose,
  notes,
  excludeNoteId,
  initialTargetNoteId,
  initialLabel,
  mode = 'insert',
  onConfirm,
}: NoteLinkSelectorModalProps) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialTargetNoteId || '');
  const [customLabel, setCustomLabel] = useState<string>(initialLabel || '');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Reset state whenever modal opens
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedId(initialTargetNoteId || '');
    setCustomLabel(initialLabel || '');
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open, initialTargetNoteId, initialLabel]);

  // Capture Escape so closing this modal does not dismiss parent editor modal
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  const selectableNotes = useMemo(() => {
    return notes.filter((note) => note.id !== excludeNoteId);
  }, [notes, excludeNoteId]);

  const filteredNotes = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return selectableNotes;

    const terms = trimmed.split(/\s+/).filter(Boolean);
    return selectableNotes.filter((note) => {
      const category = getCategory(note.meta.category);
      const haystack = [
        note.meta.title,
        note.meta.description,
        category?.title || note.meta.category,
        note.meta.subcategory || '',
        ...(note.meta.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [selectableNotes, query]);

  const selectedNote = useMemo(
    () => selectableNotes.find((n) => n.id === selectedId),
    [selectableNotes, selectedId]
  );

  const handleSave = () => {
    if (!selectedNote) return;
    const cleanLabel = customLabel.trim();
    onConfirm(selectedNote.id, cleanLabel || undefined);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="note-link-selector-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16 }}
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lift"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/12 text-accent">
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="note-link-selector-title" className="text-sm font-bold text-ink sm:text-base">
                    {mode === 'edit' ? 'Edit Neural Link' : 'Insert Neural Link'}
                  </h3>
                  <p className="text-xs text-muted">
                    Connect this section to any built-in or custom note.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                aria-label="Close note link selector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="border-b border-line bg-canvas/40 px-5 py-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search notes by title, category, or description..."
                  className="w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-8 text-xs text-ink outline-none transition focus:border-accent sm:text-sm"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Note List */}
            <div className="scrollbar-thin flex-1 overflow-y-auto p-3 space-y-1.5">
              {filteredNotes.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted sm:text-sm">
                  {selectableNotes.length === 0
                    ? 'No other notes are available to link yet.'
                    : `No notes match "${query}".`}
                </div>
              ) : (
                filteredNotes.map((note) => {
                  const category = getCategory(note.meta.category);
                  const isSelected = note.id === selectedId;

                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => setSelectedId(note.id)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-accent bg-accent/[0.08] shadow-soft'
                          : 'border-transparent bg-surface hover:border-line hover:bg-surface-2/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ink">
                            {note.meta.title}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: category?.accent ?? '#8067F5' }}
                              aria-hidden="true"
                            />
                            {category?.title ?? note.meta.category}
                            {note.meta.subcategory ? ` · ${note.meta.subcategory}` : ''}
                          </span>
                        </div>
                        {note.meta.description && (
                          <p className="mt-1 line-clamp-1 text-xs text-muted">
                            {note.meta.description}
                          </p>
                        )}
                      </div>

                      <div
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                          isSelected
                            ? 'border-accent bg-accent text-white'
                            : 'border-line bg-surface'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Optional Custom Label + Footer */}
            <div className="border-t border-line bg-canvas/40 px-5 py-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Custom Link Label (Optional)
                </label>
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder={
                    selectedNote
                      ? `Defaults to "${selectedNote.meta.title}"`
                      : 'e.g. Bubble Sort — Complete Guide'
                  }
                  disabled={!selectedNote}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink outline-none transition focus:border-accent disabled:opacity-50"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!selectedNote}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Check className="h-3.5 w-3.5" />
                  {mode === 'edit' ? 'Update Link' : 'Insert Link'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
