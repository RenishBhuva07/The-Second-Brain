import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  Mic,
  Play,
  RotateCcw,
} from 'lucide-react';
import { InterviewDifficultyBadge } from '@/components/neuralInterview/InterviewDifficultyBadge';
import { InterviewQuestionDetails } from '@/components/notes/NeuralInterviewSection';
import { NeuralDropdown, type NeuralDropdownOption } from '@/components/ui/NeuralDropdown';
import { EmptyState } from '@/components/ui/PageHeader';
import { renderInline } from '@/lib/inlineRenderer';
import {
  buildMockInterviewSequence,
  filterInterviewQuestions,
  type AggregatedInterviewQuestion,
  type InterviewDifficultyFilter,
} from '@/lib/neuralInterviewAggregation';

export interface MockInterviewViewProps {
  allQuestions: AggregatedInterviewQuestion[];
  onExit: () => void;
}

interface MockSessionState {
  snapshot: AggregatedInterviewQuestion[];
  currentIndex: number;
  revealed: boolean;
  visitedIndices: number[];
  completed: boolean;
}

export function MockInterviewView({ allQuestions, onExit }: MockInterviewViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<InterviewDifficultyFilter>('all');
  const [countMode, setCountMode] = useState<'all' | 'custom'>('custom');
  const [customCount, setCustomCount] = useState<number>(5);
  const [session, setSession] = useState<MockSessionState | null>(null);

  const categoryOptions = useMemo<NeuralDropdownOption[]>(() => {
    const seen = new Map<string, string>();
    for (const item of allQuestions) {
      if (!seen.has(item.category)) {
        seen.set(item.category, item.categoryTitle);
      }
    }
    return [
      { value: 'all', label: 'All Categories' },
      ...Array.from(seen.entries()).map(([value, label]) => ({ value, label })),
    ];
  }, [allQuestions]);

  const topicOptions = useMemo<NeuralDropdownOption[]>(() => {
    const seen = new Map<string, string>();
    for (const item of allQuestions) {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) continue;
      if (!seen.has(item.noteId)) {
        seen.set(item.noteId, item.noteTitle);
      }
    }
    return [
      { value: 'all', label: 'All Topics' },
      ...Array.from(seen.entries()).map(([value, label]) => ({ value, label })),
    ];
  }, [allQuestions, selectedCategory]);

  const difficultyOptions: NeuralDropdownOption<InterviewDifficultyFilter>[] = [
    { value: 'all', label: 'All Difficulties' },
    { value: 'basic', label: 'Basic' },
    { value: 'intermediate', label: 'Intermediate' },
    { value: 'advanced', label: 'Advanced' },
  ];

  const eligibleQuestions = useMemo(
    () =>
      filterInterviewQuestions(allQuestions, {
        category: selectedCategory,
        noteId: selectedTopicId,
        difficulty: selectedDifficulty,
      }),
    [allQuestions, selectedCategory, selectedTopicId, selectedDifficulty]
  );

  const effectiveCount =
    countMode === 'all'
      ? eligibleQuestions.length
      : Math.max(1, Math.min(customCount, Math.max(1, eligibleQuestions.length)));

  const startSession = () => {
    if (eligibleQuestions.length === 0) return;
    const sequence = buildMockInterviewSequence(
      eligibleQuestions,
      countMode === 'all' ? undefined : effectiveCount
    );
    setSession({
      snapshot: sequence,
      currentIndex: 0,
      revealed: false,
      visitedIndices: [0],
      completed: false,
    });
  };

  const restartSession = () => {
    if (eligibleQuestions.length === 0) {
      setSession(null);
      return;
    }
    startSession();
  };

  const goToSessionIndex = (nextIndex: number) => {
    setSession((prev) => {
      if (!prev) return prev;
      if (nextIndex < 0 || nextIndex >= prev.snapshot.length) return prev;
      const visited = prev.visitedIndices.includes(nextIndex)
        ? prev.visitedIndices
        : [...prev.visitedIndices, nextIndex];
      return {
        ...prev,
        currentIndex: nextIndex,
        revealed: false,
        visitedIndices: visited,
      };
    });
  };

  const finishSession = () => {
    setSession((prev) => (prev ? { ...prev, completed: true } : prev));
  };

  if (allQuestions.length === 0) {
    return (
      <EmptyState
        icon={Mic}
        title="No questions available for Mock Interview"
        description="Add Neural Interview questions to your knowledge notes first to run a mock interview session."
        action={
          <button
            type="button"
            onClick={onExit}
            className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
          >
            Back to Study Mode
          </button>
        }
      />
    );
  }

  // Session completion screen
  if (session && session.completed) {
    return (
      <section
        aria-label="Mock Interview Completed"
        data-testid="mock-interview-completed"
        className="rounded-2xl border border-line bg-surface p-6 text-center shadow-soft sm:p-8"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-bold text-ink">Mock Interview Complete</h2>
        <p className="mt-2 text-sm text-muted">
          You visited {session.visitedIndices.length} of {session.snapshot.length}{' '}
          {session.snapshot.length === 1 ? 'question' : 'questions'} in this session.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={restartSession}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            New randomized session
          </button>
          <button
            type="button"
            onClick={() => setSession(null)}
            className="rounded-xl border border-line bg-surface-2/60 px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
          >
            Change setup
          </button>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-transparent px-4 py-2.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/10 dark:text-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Exit
          </button>
        </div>
      </section>
    );
  }

  // Active Mock Interview session (uses isolated in-memory snapshot)
  if (session && session.snapshot.length > 0) {
    const current = session.snapshot[session.currentIndex];
    const isLast = session.currentIndex >= session.snapshot.length - 1;
    const progressPct = ((session.currentIndex + 1) / session.snapshot.length) * 100;

    return (
      <section
        aria-label="Mock Interview Session"
        data-testid="mock-interview-session"
        className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
              <Mic className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-ink sm:text-lg">Mock Interview</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium tabular-nums text-muted">
              {session.currentIndex + 1} of {session.snapshot.length} &middot;{' '}
              {session.visitedIndices.length} visited
            </span>
            <button
              type="button"
              onClick={restartSession}
              aria-label="Restart mock interview"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-300"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={() => setSession(null)}
              aria-label="Exit mock interview session"
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-transparent px-3 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exit</span>
            </button>
          </div>
        </div>

        <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-200 motion-reduce:transition-none"
            style={{ width: `${progressPct}%` }}
          />
        </div>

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

        <div className="my-7 text-center sm:my-10">
          <h3 className="mx-auto max-w-2xl text-lg font-bold leading-snug text-ink sm:text-2xl">
            {renderInline(current.question.question)}
          </h3>
          {!session.revealed && (
            <p className="mt-2.5 text-sm text-muted">
              Answer out loud as if you were in an interview, then reveal the reference answer.
            </p>
          )}
        </div>

        <div className="space-y-4">
          <button
            type="button"
            onClick={() =>
              setSession((prev) => (prev ? { ...prev, revealed: !prev.revealed } : prev))
            }
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 active:scale-[0.99] ${
              session.revealed
                ? 'border border-line bg-surface-2 text-ink hover:bg-surface-2/80'
                : 'bg-accent text-white shadow-soft hover:opacity-90'
            }`}
          >
            {session.revealed ? (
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

          {session.revealed && (
            <div className="rounded-xl border border-line bg-canvas/40 p-4 sm:p-5">
              <InterviewQuestionDetails question={current.question} />
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-line/80 pt-4">
          <button
            type="button"
            aria-label="Previous question"
            onClick={() => goToSessionIndex(session.currentIndex - 1)}
            disabled={session.currentIndex === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-40 sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={finishSession}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-soft transition-colors hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 sm:text-sm"
            >
              Finish Interview
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Next question"
              onClick={() => goToSessionIndex(session.currentIndex + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-soft transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-blue-500 dark:hover:bg-blue-400 sm:text-sm"
            >
              Next
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>
    );
  }

  // Configuration screen
  return (
    <section
      aria-label="Configure Mock Interview"
      data-testid="mock-interview-setup"
      className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
          <Mic className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-bold text-ink sm:text-lg">
            Configure Mock Interview
          </h2>
          <p className="text-xs text-muted">
            Practice a randomized, non-repeating sequence from your notes.
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Category</label>
          <NeuralDropdown
            value={selectedCategory}
            onChange={(val) => {
              setSelectedCategory(val);
              setSelectedTopicId('all');
            }}
            options={categoryOptions}
            ariaLabel="Mock interview category"
            variant="field"
            className="w-full"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Topic</label>
          <NeuralDropdown
            value={selectedTopicId}
            onChange={setSelectedTopicId}
            options={topicOptions}
            ariaLabel="Mock interview topic"
            variant="field"
            className="w-full"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Difficulty</label>
          <NeuralDropdown
            value={selectedDifficulty}
            onChange={setSelectedDifficulty}
            options={difficultyOptions}
            ariaLabel="Mock interview difficulty"
            variant="field"
            className="w-full"
          />
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-line bg-canvas/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-ink">Question count</p>
            <p className="text-xs text-muted">
              {eligibleQuestions.length} eligible{' '}
              {eligibleQuestions.length === 1 ? 'question' : 'questions'} available
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[3, 5, 10].map((preset) => {
              const disabled = eligibleQuestions.length < 1;
              const isSelected = countMode === 'custom' && customCount === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setCountMode('custom');
                    setCustomCount(preset);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-line bg-surface text-muted hover:text-ink'
                  } disabled:opacity-40`}
                >
                  {preset}
                </button>
              );
            })}
            <button
              type="button"
              disabled={eligibleQuestions.length < 1}
              onClick={() => setCountMode('all')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                countMode === 'all'
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-line bg-surface text-muted hover:text-ink'
              } disabled:opacity-40`}
            >
              All ({eligibleQuestions.length})
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExit}
          className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
        >
          Back to Study Mode
        </button>

        <button
          type="button"
          onClick={startSession}
          disabled={eligibleQuestions.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-white shadow-soft transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-40 sm:text-sm"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          Start Interview ({effectiveCount})
        </button>
      </div>
    </section>
  );
}
