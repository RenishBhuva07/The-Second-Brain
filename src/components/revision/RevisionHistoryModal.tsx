import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  History,
  RotateCcw,
  Trash2,
  AlertCircle,
  X,
} from 'lucide-react';
import type { TopicRevisionInfo } from '@/types/revision';
import { formatDateTime, formatRelativeTime } from '@/lib/format';

interface RevisionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  revisionInfo: TopicRevisionInfo;
  topicTitle: string;
  onDeleteRevision: (revisionId: string) => Promise<boolean>;
}

export function RevisionHistoryModal({
  isOpen,
  onClose,
  revisionInfo,
  topicTitle,
  onDeleteRevision,
}: RevisionHistoryModalProps) {
  const { revisionCount, lastRevisedAt, history } = revisionInfo;
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Close modal on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Prevent background scrolling when open
  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isOpen]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteRevision(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="revision-modal-title"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-ink/50 backdrop-blur-sm transition-opacity"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Modal Dialog Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col rounded-3xl border border-line bg-surface shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-6 py-5">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
                  <History className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="revision-modal-title" className="text-lg font-bold text-ink">
                    Revision History
                  </h2>
                  <p className="line-clamp-1 text-xs text-muted">
                    {topicTitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-semibold text-accent">
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{revisionCount} {revisionCount === 1 ? 'rev' : 'revs'}</span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close revision history dialog"
                  className="rounded-xl p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto px-6 py-6">
              {history.length === 0 ? (
                <div className="py-12 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-muted">
                    <History className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-ink">No revisions recorded yet</h3>
                  <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
                    When you complete a review session of "{topicTitle}", click &ldquo;Mark as Revised&rdquo;
                    to track your memory retention and spaced repetition.
                  </p>
                </div>
              ) : (
                <div>
                  <div className="mb-4 flex items-center justify-between text-xs text-muted">
                    <span>All revision sessions (newest first)</span>
                    {lastRevisedAt && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Last revised: {formatRelativeTime(lastRevisedAt)}
                      </span>
                    )}
                  </div>

                  <div className="relative pl-6 sm:pl-7">
                    {/* Timeline connector line */}
                    <div
                      className="absolute bottom-3 left-2.5 top-3 w-0.5 bg-line sm:left-3"
                      aria-hidden="true"
                    />

                    <ul className="space-y-4">
                      {history.map((record, index) => {
                        const revisionNumber = history.length - index;
                        const isConfirming = confirmDeleteId === record.id;
                        const isDeleting = deletingId === record.id;

                        return (
                          <li key={record.id} className="group relative">
                            {/* Timeline bullet */}
                            <div className="absolute -left-6 top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-accent bg-surface sm:-left-7">
                              <div className="h-1.5 w-1.5 rounded-full bg-accent" />
                            </div>

                            <div className="rounded-2xl border border-line bg-surface-2 p-4 transition-colors group-hover:border-accent/40">
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-md bg-accent/10 px-2 py-0.5 text-xs font-bold text-accent">
                                      Revision #{revisionNumber}
                                    </span>
                                    <span className="text-xs text-muted">
                                      {formatDateTime(record.revisedAt)}
                                    </span>
                                    <span className="text-[11px] text-muted">
                                      ({formatRelativeTime(record.revisedAt)})
                                    </span>
                                  </div>

                                  {record.remarks ? (
                                    <p className="mt-2.5 rounded-xl border border-line/60 bg-surface/80 p-3 text-xs leading-relaxed text-ink">
                                      {record.remarks}
                                    </p>
                                  ) : (
                                    <p className="mt-1 text-xs italic text-muted">
                                      Standard review session recorded.
                                    </p>
                                  )}
                                </div>

                                {/* Undo / Delete Revision */}
                                <div className="mt-1 shrink-0 self-end sm:self-start">
                                  {isConfirming ? (
                                    <div className="flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs text-red-600 dark:text-red-400">
                                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                      <span className="font-medium">Delete #{revisionNumber}?</span>
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => handleDelete(record.id)}
                                        className="ml-1 rounded px-1.5 py-0.5 font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                                      >
                                        {isDeleting ? 'Deleting...' : 'Confirm'}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded px-1.5 py-0.5 font-medium hover:bg-red-500/20"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(record.id)}
                                      aria-label={`Delete revision #${revisionNumber}`}
                                      title="Delete revision record"
                                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted transition hover:bg-red-500/10 hover:text-red-500"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      <span className="hidden sm:inline">Delete</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end border-t border-line px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-line bg-surface-2 px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface hover:border-accent/40"
              >
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
}
