import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Link2, Search, Sparkles, X } from 'lucide-react';
import { getRoadmapTitleKey } from '@/lib/roadmap';
import type { Category, Note } from '@/types/content';

export interface RoadmapNoteLinkModalProps {
  open: boolean;
  onClose: () => void;
  category: Category;
  topicTitle: string;
  notes: Note[];
  currentLinkedNoteId?: string;
  onConfirm: (note: Note) => void | Promise<void>;
}

/**
 * Searchable note selector scoped to the current category (including canonical
 * and personal notes). Suggests exact/close title matches without auto-linking.
 */
export function RoadmapNoteLinkModal({
  open,
  onClose,
  category,
  topicTitle,
  notes,
  currentLinkedNoteId,
  onConfirm,
}: RoadmapNoteLinkModalProps) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <RoadmapNoteLinkModalContent
          onClose={onClose}
          category={category}
          topicTitle={topicTitle}
          notes={notes}
          currentLinkedNoteId={currentLinkedNoteId}
          onConfirm={onConfirm}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}

function RoadmapNoteLinkModalContent({
  onClose,
  category,
  topicTitle,
  notes,
  currentLinkedNoteId,
  onConfirm,
}: Omit<RoadmapNoteLinkModalProps, 'open'>) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(currentLinkedNoteId || '');
  const [isSaving, setIsSaving] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const categoryNotes = useMemo(() => {
    return notes.filter((n) => !n.meta.isArchived && n.meta.category === category.slug);
  }, [notes, category.slug]);

  const suggestedMatches = useMemo(() => {
    const targetKey = getRoadmapTitleKey(topicTitle);
    if (!targetKey) return [];
    return categoryNotes.filter((n) => {
      const noteKey = getRoadmapTitleKey(n.meta.title);
      return (
        noteKey === targetKey ||
        noteKey.includes(targetKey) ||
        targetKey.includes(noteKey)
      );
    });
  }, [categoryNotes, topicTitle]);

  const filteredNotes = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return categoryNotes;
    const terms = trimmed.split(/\s+/).filter(Boolean);
    return categoryNotes.filter((note) => {
      const haystack = [
        note.meta.title,
        note.meta.description,
        note.meta.subcategory || '',
        ...(note.meta.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [categoryNotes, query]);

  const selectedNote = useMemo(
    () => categoryNotes.find((n) => n.id === selectedId),
    [categoryNotes, selectedId]
  );

  const handleConfirm = async () => {
    if (!selectedNote || isSaving) return;
    setIsSaving(true);
    try {
      await onConfirm(selectedNote);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="roadmap-link-note-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.16 }}
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lift"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id="roadmap-link-note-title" className="text-sm font-bold text-ink sm:text-base">
                Link Existing Note
              </h3>
              <p className="truncate text-xs text-muted">
                Topic: <span className="font-medium text-ink">{topicTitle}</span> · {category.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
            aria-label="Close note selector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Suggested matching notes (advisory only, never auto-linked) */}
        {suggestedMatches.length > 0 && !query.trim() && (
          <div className="border-b border-line bg-surface-2/40 px-5 py-2.5">
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
              <Sparkles className="h-3 w-3" style={{ color: category.accent }} aria-hidden="true" />
              Suggested match in {category.title}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {suggestedMatches.slice(0, 3).map((match) => {
                const isSelected = match.id === selectedId;
                return (
                  <button
                    key={match.id}
                    type="button"
                    onClick={() => setSelectedId(match.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      isSelected
                        ? 'text-white'
                        : 'border-line bg-surface text-ink hover:bg-surface-2'
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: category.accent, borderColor: category.accent }
                        : undefined
                    }
                  >
                    <span>{match.meta.title}</span>
                    {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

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
              placeholder={`Search ${category.title} notes...`}
              aria-label={`Search ${category.title} notes`}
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

        {/* Scoped Category Notes List */}
        <div className="scrollbar-thin flex-1 space-y-1.5 overflow-y-auto p-3">
          {filteredNotes.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted sm:text-sm">
              {categoryNotes.length === 0
                ? `No notes exist in ${category.title} yet. Use "Create Note" to write one.`
                : `No notes in ${category.title} match "${query}".`}
            </div>
          ) : (
            filteredNotes.map((note) => {
              const isSelected = note.id === selectedId;
              const isBuiltin = note.meta.source === 'builtin';
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => setSelectedId(note.id)}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'bg-surface-2/70 shadow-soft'
                      : 'border-transparent bg-surface hover:border-line hover:bg-surface-2/50'
                  }`}
                  style={
                    isSelected
                      ? { borderColor: category.accent, backgroundColor: `${category.accent}10` }
                      : undefined
                  }
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{note.meta.title}</span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted">
                        {isBuiltin ? 'Library' : 'Personal'}
                      </span>
                      {note.meta.subcategory && (
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted">
                          {note.meta.subcategory}
                        </span>
                      )}
                    </div>
                    {note.meta.description && (
                      <p className="mt-1 line-clamp-1 text-xs text-muted">
                        {note.meta.description}
                      </p>
                    )}
                  </div>
                  <div
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                      isSelected ? 'text-white' : 'border-line bg-surface'
                    }`}
                    style={
                      isSelected
                        ? { borderColor: category.accent, backgroundColor: category.accent }
                        : undefined
                    }
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-line bg-canvas/40 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selectedNote || isSaving}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            style={{ backgroundColor: category.accent }}
          >
            <Check className="h-3.5 w-3.5" />
            {isSaving ? 'Linking…' : 'Link Note'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
