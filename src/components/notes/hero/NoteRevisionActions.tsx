import { useEffect, useRef, useState } from 'react';
import { Brain, Check, Loader2, MessageSquarePlus } from 'lucide-react';

interface NoteRevisionActionsProps {
  topicSlug: string;
  topicTitle: string;
  isLearned?: boolean;
  isLearningHydrated?: boolean;
  onMarkLearned?: () => Promise<void>;
  onRevise: (slug: string, remarks?: string) => Promise<unknown>;
  onOpenHistory: () => void;
}

export function NoteRevisionActions({
  topicSlug,
  topicTitle,
  isLearned = true,
  isLearningHydrated = true,
  onMarkLearned,
  onRevise,
  onOpenHistory,
}: NoteRevisionActionsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    try {
      await onRevise(topicSlug, remarks.trim() ? remarks.trim() : undefined);
      setRemarks('');
      setIsOpen(false);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickRevise = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onRevise(topicSlug);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkLearned = async () => {
    if (submitting || !onMarkLearned) return;
    setSubmitting(true);
    try {
      await onMarkLearned();
    } finally {
      setSubmitting(false);
    }
  };

  if (!isLearningHydrated) {
    return (
      <div
        className="note-hero-revision-group flex h-8 w-36 animate-pulse items-center rounded-lg bg-surface-2"
        aria-hidden="true"
      />
    );
  }

  if (!isLearned) {
    return (
      <div className="note-hero-revision-group flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleMarkLearned}
          disabled={submitting}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/10 px-3 text-sm font-medium text-accent transition hover:bg-accent/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-95 disabled:opacity-50"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Brain className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>Mark as Learned</span>
        </button>
      </div>
    );
  }

  return (
    <div ref={popoverRef} className="note-hero-revision-group relative flex flex-wrap items-center gap-2">
      {/* Add revision note */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        disabled={submitting}
        aria-label="Add revision note"
        aria-expanded={isOpen}
        title="Add revision notes / remarks"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-95 disabled:opacity-50"
      >
        <MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="note-hero-revision-note-label">Revision Note</span>
      </button>

      {/* Revision Sessions */}
      <button
        type="button"
        onClick={onOpenHistory}
        title="View revision sessions"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-95"
      >
        <Brain className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <span>Sessions</span>
      </button>

      {/* Primary action: Mark as Revised */}
      <button
        type="button"
        onClick={handleQuickRevise}
        disabled={submitting}
        title="Quickly record revision session for this topic"
        className="note-hero-primary-action inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-accent/25 bg-accent/15 px-3 text-sm font-semibold text-accent transition hover:bg-accent/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-95 disabled:opacity-50"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        ) : showSuccess ? (
          <Check className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
        ) : (
          <Brain className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span>{showSuccess ? 'Marked as Revised!' : 'Mark as Revised'}</span>
      </button>

      {/* Popover dialog for optional remarks */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Add revision note"
          className="absolute left-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-4 shadow-xl sm:left-auto sm:right-0"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Add Revision Note
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-xs text-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>
          <p className="mb-3 text-xs text-muted">
            Recording session for <strong className="text-ink">{topicTitle}</strong>.
          </p>
          <form onSubmit={handleSubmit}>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="What did you focus on or revise? (Optional)"
              rows={3}
              className="w-full resize-none rounded-xl border border-line bg-surface-2 p-2.5 text-xs text-ink outline-none transition placeholder:text-muted focus:border-accent focus:bg-surface"
              autoFocus
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-canvas shadow-soft transition hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Save Revision
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
