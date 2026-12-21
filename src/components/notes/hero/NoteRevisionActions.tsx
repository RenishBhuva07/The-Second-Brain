import { useRef, useState } from 'react';
import { Brain, Check, CheckCircle2, History, MessageSquarePlus, X } from 'lucide-react';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralModal } from '@/components/ui/NeuralModal';
import { Skeleton } from '@/components/ui/Skeleton';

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
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setSaveError(null);
    try {
      await onRevise(topicSlug, remarks.trim() ? remarks.trim() : undefined);
      setRemarks('');
      setIsOpen(false);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Failed to save revision note. Please try again.'
      );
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
      <Skeleton
        className="note-hero-revision-group flex h-9 w-36 animate-pulse items-center rounded-[10px] bg-surface-2"
      />
    );
  }

  if (!isLearned) {
    return (
      <div className="note-hero-revision-group flex flex-wrap items-center gap-2">
        <NeuralActionButton
          variant="learn"
          presentation="full"
          loading={submitting}
          onClick={handleMarkLearned}
          icon={<CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
        >
          Mark as Learned
        </NeuralActionButton>
      </div>
    );
  }

  return (
    <div className="note-hero-revision-group relative flex flex-wrap items-center gap-2">
      {/* Add revision note */}
      <NeuralActionButton
        variant="revision-note"
        presentation="full"
        disabled={submitting}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Add revision note"
        aria-expanded={isOpen}
        title="Add revision notes / remarks"
        icon={<MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />}
      >
        <span className="note-hero-revision-note-label">Revision Note</span>
      </NeuralActionButton>

      {/* Revision Sessions */}
      <NeuralActionButton
        variant="sessions"
        presentation="full"
        onClick={onOpenHistory}
        title="View revision sessions"
        icon={<History className="h-4 w-4 shrink-0" aria-hidden="true" />}
      >
        Sessions
      </NeuralActionButton>

      {/* Primary action: Mark as Revised */}
      <NeuralActionButton
        variant="revise"
        presentation="full"
        loading={submitting}
        onClick={handleQuickRevise}
        title="Quickly record revision session for this topic"
        className="note-hero-primary-action"
        icon={
          showSuccess ? (
            <Check className="h-4 w-4 shrink-0 text-emerald-200" aria-hidden="true" />
          ) : (
            <Brain className="h-4 w-4 shrink-0" aria-hidden="true" />
          )
        }
      >
        {showSuccess ? 'Marked as Revised!' : 'Mark as Revised'}
      </NeuralActionButton>

      {/* Add Revision Note Modal */}
      <NeuralModal
        open={isOpen}
        onClose={() => {
          if (!submitting) {
            setSaveError(null);
            setIsOpen(false);
          }
        }}
        ariaLabelledBy="add-revision-note-title"
        ariaDescribedBy="add-revision-note-subtitle"
        maxWidthClassName="max-w-[460px]"
        initialFocusRef={textareaRef}
        preventClose={submitting}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-purple-300/60 bg-purple-500/10 text-purple-600 dark:border-purple-400/30 dark:bg-purple-500/15 dark:text-purple-300">
              <MessageSquarePlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="add-revision-note-title" className="text-base font-bold text-ink sm:text-lg">
                Add Revision Note
              </h2>
              <p id="add-revision-note-subtitle" className="mt-0.5 text-xs text-muted">
                Record your revision session
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsOpen(false)}
            disabled={submitting}
            aria-label="Close Add Revision Note dialog"
            className="rounded-xl p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
            <div className="rounded-xl border border-purple-200/70 bg-purple-50/60 px-3.5 py-2.5 dark:border-purple-500/25 dark:bg-purple-950/30">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-700/80 dark:text-purple-300/80">
                Note being revised
              </p>
              <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-ink">
                {topicTitle}
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="revision-note-textarea" className="text-xs font-semibold text-ink">
                  Revision Note
                </label>
                <span className="text-[11px] font-medium text-muted">Optional</span>
              </div>
              <textarea
                ref={textareaRef}
                id="revision-note-textarea"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="What did you focus on or revise? (Optional)"
                rows={4}
                disabled={submitting}
                className="w-full resize-none rounded-xl border border-purple-200/80 bg-purple-50/30 p-3 text-sm text-ink outline-none transition placeholder:text-muted/80 focus:border-purple-500 focus:bg-surface focus:ring-2 focus:ring-purple-500/20 disabled:opacity-60 dark:border-purple-500/30 dark:bg-purple-950/20 dark:focus:border-purple-400 dark:focus:bg-surface dark:focus:ring-purple-400/20"
              />
            </div>

            {saveError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {saveError}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/40 px-4 py-3.5 sm:px-6 sm:py-4">
            <NeuralActionButton
              variant="neutral"
              presentation="full"
              disabled={submitting}
              onClick={() => {
                setSaveError(null);
                setIsOpen(false);
              }}
            >
              Cancel
            </NeuralActionButton>
            <NeuralActionButton
              type="submit"
              variant="revise"
              presentation="full"
              loading={submitting}
            >
              Save Revision
            </NeuralActionButton>
          </div>
        </form>
      </NeuralModal>
    </div>
  );
}
