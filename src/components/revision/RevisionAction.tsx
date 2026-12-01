import { useState } from 'react';
import { Brain, Check, Loader2, MessageSquarePlus } from 'lucide-react';

interface RevisionActionProps {
  topicSlug: string;
  topicTitle: string;
  revisionCount: number;
  onRevise: (slug: string, remarks?: string) => Promise<unknown>;
  onOpenHistory?: () => void;
}

export function RevisionAction({
  topicSlug,
  topicTitle,
  revisionCount,
  onRevise,
  onOpenHistory,
}: RevisionActionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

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

  return (
    <div className="relative inline-flex items-center gap-2">
      {/* Quick revision button */}
      <button
        type="button"
        onClick={handleQuickRevise}
        disabled={submitting}
        title="Quickly record revision session for this topic"
        className="inline-flex items-center gap-1.5 rounded-lg bg-accent/10 px-3 py-1 text-sm font-medium text-accent transition hover:bg-accent/20 active:scale-95 disabled:opacity-50"
      >
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : showSuccess ? (
          <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
        ) : (
          <Brain className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{showSuccess ? 'Marked as Revised!' : 'Mark as Revised'}</span>
        {revisionCount > 0 && (
          <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-accent px-1.5 py-0.2 text-[11px] font-semibold text-white">
            <Brain className="h-2.5 w-2.5" />
            <span>{revisionCount}</span>
          </span>
        )}
      </button>

      {/* Button to open remarks modal/dropdown */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        disabled={submitting}
        aria-label="Add revision with notes"
        title="Add revision notes / remarks"
        className="inline-flex items-center justify-center rounded-lg border border-line bg-surface p-1.5 text-muted transition hover:border-accent/40 hover:text-ink active:scale-95"
      >
        <MessageSquarePlus className="h-4 w-4" />
      </button>

      {/* History modal trigger button */}
      {onOpenHistory && (
        <button
          type="button"
          onClick={onOpenHistory}
          title="View revision sessions"
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-sm font-medium text-muted transition hover:border-accent/40 hover:text-ink active:scale-95"
        >
          <Brain className="h-4 w-4 text-accent" />
          <span className="hidden sm:inline">Revision Sessions</span>
          {revisionCount > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-2 px-1.5 py-0.2 text-[11px] font-semibold text-ink">
              {revisionCount}
            </span>
          )}
        </button>
      )}

      {/* Popover dialog for optional remarks */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Add revision note"
          className="absolute left-0 top-full z-30 mt-2 w-80 rounded-2xl border border-line bg-surface p-4 shadow-xl sm:left-auto sm:right-0"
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
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Confirm Revision
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
