import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Brain,
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  RotateCcw,
} from 'lucide-react';
import { InterviewDifficultyBadge } from '@/components/neuralInterview/InterviewDifficultyBadge';
import { InterviewQuestionDetails } from '@/components/notes/NeuralInterviewSection';
import { EmptyState } from '@/components/ui/PageHeader';
import { renderInline } from '@/lib/inlineRenderer';
import type { AggregatedInterviewQuestion } from '@/lib/neuralInterviewAggregation';

export interface ActiveRecallViewProps {
  questions: AggregatedInterviewQuestion[];
  onExit: () => void;
  onResetFilters?: () => void;
  hasActiveFilters?: boolean;
}

export function ActiveRecallView({
  questions,
  onExit,
  onResetFilters,
  hasActiveFilters = false,
}: ActiveRecallViewProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const safeIndex = questions.length > 0 ? Math.min(currentIndex, questions.length - 1) : 0;
  const current = questions[safeIndex];

  useEffect(() => {
    setCurrentIndex(0);
    setRevealed(false);
  }, [questions]);

  const goToIndex = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= questions.length) return;
    setCurrentIndex(nextIndex);
    setRevealed(false);
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setRevealed(false);
  };

  if (questions.length === 0 || !current) {
    return (
      <EmptyState
        icon={Brain}
        title="No questions for Active Recall"
        description={
          hasActiveFilters
            ? 'No interview questions match your current filters.'
            : 'Add Neural Interview blocks to your notes to start practicing with Active Recall.'
        }
        action={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {hasActiveFilters && onResetFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/10"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset filters
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
            >
              Back to Study Mode
            </button>
          </div>
        }
      />
    );
  }

  const progressPct = ((safeIndex + 1) / questions.length) * 100;

  return (
    <section
      aria-label="Active Recall Mode"
      data-testid="active-recall-view"
      className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-7"
    >
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
            <Brain className="h-4 w-4" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-ink sm:text-lg">Active Recall</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium tabular-nums text-muted">
            {safeIndex + 1} of {questions.length}
          </span>
          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart Active Recall"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-300"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit Active Recall"
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-transparent px-3 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-200 motion-reduce:transition-none"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Source context */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            {current.categoryTitle} &middot; {current.noteTitle}
          </span>
          <InterviewDifficultyBadge
            difficulty={current.question.difficulty}
            showUnspecified
          />
        </div>
        <Link
          to={`/notes/${current.noteSlug}#${current.blockAnchorId}`}
          className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
        >
          <span>Open note</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>

      {/* Question prompt */}
      <div className="my-7 text-center sm:my-10">
        <h3 className="mx-auto max-w-2xl text-lg font-bold leading-snug text-ink sm:text-2xl">
          {renderInline(current.question.question)}
        </h3>
        {!revealed && (
          <p className="mt-2.5 text-sm text-muted">
            Try answering before revealing.
          </p>
        )}
      </div>

      {/* Reveal / Hide Answer Control */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 active:scale-[0.99] ${
            revealed
              ? 'border border-line bg-surface-2 text-ink hover:bg-surface-2/80'
              : 'bg-accent text-white shadow-soft hover:opacity-90'
          }`}
        >
          {revealed ? (
            <>
              <EyeOff className="h-4 w-4" aria-hidden="true" />
              Hide Answer
            </>
          ) : (
            <>
              <Eye className="h-4 w-4" aria-hidden="true" />
              Reveal Answer
            </>
          )}
        </button>

        {revealed && (
          <div
            data-testid="active-recall-answer"
            className="rounded-xl border border-line bg-canvas/40 p-4 sm:p-5"
          >
            <InterviewQuestionDetails question={current.question} />
          </div>
        )}
      </div>

      {/* Navigation controls */}
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-line/80 pt-4">
        <button
          type="button"
          aria-label="Previous question"
          onClick={() => goToIndex(safeIndex - 1)}
          disabled={safeIndex === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-40 sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Previous
        </button>

        <button
          type="button"
          aria-label="Next question"
          onClick={() => goToIndex(safeIndex + 1)}
          disabled={safeIndex >= questions.length - 1}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-soft transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:pointer-events-none disabled:opacity-40 dark:bg-blue-500 dark:hover:bg-blue-400 sm:text-sm"
        >
          Next
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
