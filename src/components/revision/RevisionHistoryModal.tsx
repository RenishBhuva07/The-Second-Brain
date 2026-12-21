import { useMemo, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Clock,
  History,
  Info,
  Trash2,
  X,
} from 'lucide-react';
import type { TopicRevisionInfo } from '@/types/revision';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { useRevision } from '@/context/RevisionContext';
import { buildLearningHistoryTimeline } from '@/lib/learningHistory';
import { LearningStatusBadge } from '@/components/ui/LearningStatusBadge';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralModal } from '@/components/ui/NeuralModal';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
import { Skeleton } from '@/components/ui/Skeleton';

interface RevisionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  revisionInfo: TopicRevisionInfo;
  topicSlug?: string;
  topicTitle: string;
  onDeleteRevision: (revisionId: string) => Promise<boolean>;
}

export function RevisionHistoryModal({
  isOpen,
  onClose,
  revisionInfo,
  topicSlug = '',
  topicTitle,
  onDeleteRevision,
}: RevisionHistoryModalProps) {
  const { revisionCount, lastRevisedAt } = revisionInfo;
  const { getLearningState, isLearningHydrated, deleteLearningState } = useRevision();
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<{
    id: string;
    revisionNumber: number;
    timestamp: number;
  } | null>(null);
  const [confirmDeleteLearned, setConfirmDeleteLearned] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const learningState = topicSlug ? getLearningState(topicSlug) : null;
  const isLearned = learningState !== null;

  const timeline = useMemo(
    () =>
      buildLearningHistoryTimeline({
        slug: topicSlug,
        revisionInfo,
        isLearned,
        learnedAt: learningState?.learnedAt ?? null,
        learningSource: learningState?.learningSource ?? null,
      }),
    [topicSlug, revisionInfo, isLearned, learningState?.learnedAt, learningState?.learningSource]
  );

  const handleConfirmDelete = async () => {
    if (!confirmDeleteEntry || deletingId) return;
    setDeletingId(confirmDeleteEntry.id);
    try {
      await onDeleteRevision(confirmDeleteEntry.id);
      setConfirmDeleteEntry(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmDeleteLearned = async () => {
    if (!learningState || deletingId || revisionCount > 0) return;
    setDeletingId('initial_learning');
    try {
      await deleteLearningState(learningState.noteId);
      setConfirmDeleteLearned(false);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <NeuralModal
        open={isOpen}
        onClose={onClose}
        ariaLabelledBy="revision-modal-title"
        maxWidthClassName="max-w-[680px]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-purple-300/60 bg-purple-500/10 text-purple-600 dark:border-purple-400/30 dark:bg-purple-500/15 dark:text-purple-300">
              <History className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="revision-modal-title" className="text-base font-bold text-ink sm:text-lg">
                Learning &amp; Revision History
              </h2>
              <p className="mt-0.5 line-clamp-1 text-xs font-medium text-muted">
                {topicTitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isLearningHydrated && isLearned && (
              <LearningStatusBadge variant="learned" />
            )}
            {isLearningHydrated && revisionCount > 0 && (
              <LearningStatusBadge variant="revision" count={revisionCount} />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Learning & Revision History dialog"
              className="rounded-xl p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/40 px-4 py-2.5 text-xs text-muted sm:px-6">
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-purple-500 dark:text-purple-400" aria-hidden="true" />
            <span>
              Last revised:{' '}
              <strong className="font-semibold text-ink">
                {!isLearningHydrated
                  ? 'Loading...'
                  : lastRevisedAt
                    ? formatDateTime(lastRevisedAt)
                    : 'Not Yet Revised'}
              </strong>
            </span>
          </div>
          {isLearningHydrated && (
            <span className="font-medium">
              {revisionCount} {revisionCount === 1 ? 'Revision' : 'Revisions'}
            </span>
          )}
        </div>

        {/* Scrollable Timeline Body */}
        <div className="neural-scroll flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {!isLearningHydrated ? (
            <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading learning history" className="space-y-3">
              <span className="sr-only">Loading learning history</span>
              <Skeleton className="h-20 rounded-2xl bg-surface-2" />
              <Skeleton className="h-20 rounded-2xl bg-surface-2" />
            </div>
          ) : timeline.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line py-10 text-center">
              <History className="mb-2.5 h-8 w-8 text-muted/60" aria-hidden="true" />
              <p className="text-sm font-semibold text-ink">No learning history yet</p>
              <p className="mt-1 max-w-xs text-xs text-muted">
                Mark this note as learned to start tracking your learning and revision timeline.
              </p>
            </div>
          ) : (
            <ol className="relative space-y-4 before:absolute before:bottom-3 before:left-[15px] before:top-3 before:w-px before:bg-line">
              {timeline.map((event) => {
                if (event.type === 'initial_learning') {
                  return (
                    <li key={event.id} className="relative pl-10">
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-emerald-300/80 bg-emerald-500/15 text-emerald-600 shadow-sm dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </span>

                      <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-950/25">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                              Initial Learning
                            </span>
                            <span className="text-xs text-muted" title={formatDateTime(event.timestamp)}>
                              {formatDateTime(event.timestamp)} · {formatRelativeTime(event.timestamp)}
                            </span>
                          </div>

                          {learningState && (
                            <button
                              type="button"
                              disabled={revisionCount > 0}
                              onClick={() => setConfirmDeleteLearned(true)}
                              aria-label="Remove Initial Learned Entry"
                              title={
                                revisionCount > 0
                                  ? 'Delete all revision sessions before removing the initial Learned entry'
                                  : 'Remove initial Learned entry'
                              }
                              className="rounded-lg p-1 text-muted transition hover:bg-rose-500/10 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm text-ink">{event.description}</p>
                        {event.isLegacy && (
                          <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                            <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Inferred from historical revision records</span>
                          </p>
                        )}
                      </div>
                    </li>
                  );
                }

                return (
                  <li key={event.id} className="relative pl-10">
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-purple-300/80 bg-purple-500/15 text-purple-600 shadow-sm dark:border-purple-400/40 dark:bg-purple-500/20 dark:text-purple-300"
                    >
                      <Brain className="h-4 w-4" />
                    </span>

                    <div className="rounded-2xl border border-purple-200/80 bg-purple-50/50 p-3.5 dark:border-purple-500/25 dark:bg-purple-950/25">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                            Revision #{event.revisionNumber}
                          </span>
                          <span className="text-xs text-muted" title={formatDateTime(event.timestamp)}>
                            {formatDateTime(event.timestamp)} · {formatRelativeTime(event.timestamp)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteEntry({
                              id: event.id,
                              revisionNumber: event.revisionNumber,
                              timestamp: event.timestamp,
                            })
                          }
                          aria-label={`Delete Revision #${event.revisionNumber}`}
                          title="Delete this revision"
                          className="rounded-lg p-1 text-muted transition hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink">
                        {event.remarks?.trim()
                          ? event.remarks
                          : 'Standard revision session completed without remarks.'}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-line bg-surface-2/40 px-4 py-3.5 sm:px-6 sm:py-4">
          <NeuralActionButton variant="neutral" presentation="full" onClick={onClose}>
            Close
          </NeuralActionButton>
        </div>
      </NeuralModal>

      {/* Nested Delete Revision Confirmation */}
      <NeuralConfirmDialog
        open={confirmDeleteEntry !== null}
        onClose={() => {
          if (!deletingId) setConfirmDeleteEntry(null);
        }}
        onConfirm={handleConfirmDelete}
        title={
          confirmDeleteEntry
            ? `Delete Revision #${confirmDeleteEntry.revisionNumber}?`
            : 'Delete Revision?'
        }
        subtitle={
          confirmDeleteEntry
            ? `${topicTitle} · ${formatDateTime(confirmDeleteEntry.timestamp)}`
            : topicTitle
        }
        description={
          <p>
            This will remove{' '}
            <strong className="text-ink">
              Revision #{confirmDeleteEntry?.revisionNumber}
            </strong>{' '}
            from your revision history and recalculate your revision count. Your{' '}
            <strong className="text-ink">Learned</strong> status will be preserved.
          </p>
        }
        confirmLabel="Delete Revision"
        loading={deletingId !== null}
      />

      {/* Nested Delete Initial Learned Entry Confirmation */}
      <NeuralConfirmDialog
        open={confirmDeleteLearned}
        onClose={() => {
          if (!deletingId) setConfirmDeleteLearned(false);
        }}
        onConfirm={handleConfirmDeleteLearned}
        title="Remove Initial Learned Entry?"
        subtitle={
          learningState
            ? `${topicTitle} · ${formatDateTime(learningState.learnedAt)}`
            : topicTitle
        }
        description={
          <p>
            This will remove the <strong className="text-ink">Learned</strong> status and initial
            learning event for this note.
          </p>
        }
        confirmLabel="Remove Learned Entry"
        loading={deletingId === 'initial_learning'}
      />
    </>
  );
}
