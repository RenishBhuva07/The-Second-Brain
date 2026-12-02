import { useMemo, useState, type ClipboardEvent } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { LeetCodeIcon } from '@/components/icons/LeetCodeIcon';
import {
  parseLeetCodeUrl,
  type NeuralChallengeDraft,
  type NeuralChallengeDraftError,
} from '@/lib/neuralChallenges';
import type { NeuralChallengeDifficulty } from '@/types/content';

export interface NeuralChallengesEditorProps {
  drafts: NeuralChallengeDraft[];
  onChange: (nextDrafts: NeuralChallengeDraft[]) => void;
  errorsById: Record<string, NeuralChallengeDraftError>;
  showValidationErrors: boolean;
}

const DIFFICULTY_OPTIONS: Array<{
  value: NeuralChallengeDifficulty;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'easy',
    label: 'Easy',
    activeClass:
      'border-emerald-500/60 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-400',
  },
  {
    value: 'medium',
    label: 'Medium',
    activeClass:
      'border-amber-500/60 bg-amber-500/12 text-amber-700 dark:border-amber-400/50 dark:bg-amber-500/15 dark:text-amber-400',
  },
  {
    value: 'hard',
    label: 'Hard',
    activeClass:
      'border-rose-500/60 bg-rose-500/12 text-rose-700 dark:border-rose-400/50 dark:bg-rose-500/15 dark:text-rose-400',
  },
];

export function NeuralChallengesEditor({
  drafts,
  onChange,
  errorsById,
  showValidationErrors,
}: NeuralChallengesEditorProps) {
  const [expanded, setExpanded] = useState(drafts.length > 0);
  const [touchedIds, setTouchedIds] = useState<Record<string, boolean>>({});

  // Compute live duplicate normalized URLs across drafts for immediate feedback
  const duplicateNormalizedUrls = useMemo(() => {
    const counts = new Map<string, number>();
    for (const draft of drafts) {
      const parsed = parseLeetCodeUrl(draft.url);
      if (parsed.valid) {
        counts.set(parsed.normalizedUrl, (counts.get(parsed.normalizedUrl) ?? 0) + 1);
      }
    }
    const dupes = new Set<string>();
    for (const [url, count] of counts.entries()) {
      if (count > 1) dupes.add(url);
    }
    return dupes;
  }, [drafts]);

  const handleAddChallenge = () => {
    const newDraft: NeuralChallengeDraft = {
      id: `challenge-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      url: '',
      title: '',
      problemNumber: '',
      difficulty: '',
      titleManuallyEdited: false,
    };
    setExpanded(true);
    onChange([...drafts, newDraft]);
  };

  const updateDraft = (id: string, patch: Partial<NeuralChallengeDraft>) => {
    onChange(drafts.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleUrlChange = (draft: NeuralChallengeDraft, rawUrl: string) => {
    const parsed = parseLeetCodeUrl(rawUrl);
    const shouldAutoFillTitle =
      parsed.valid && (!draft.titleManuallyEdited || draft.title.trim() === '');

    updateDraft(draft.id, {
      url: rawUrl,
      ...(shouldAutoFillTitle ? { title: parsed.generatedTitle, titleManuallyEdited: false } : {}),
    });
  };

  const handleUrlPaste = (draft: NeuralChallengeDraft, e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const input = e.currentTarget;
    const isFullReplace =
      input.selectionStart === 0 && input.selectionEnd === input.value.length;
    if (!draft.url.trim() || isFullReplace) {
      const parsed = parseLeetCodeUrl(pasted);
      if (parsed.valid) {
        e.preventDefault();
        const shouldAutoFillTitle = !draft.titleManuallyEdited || draft.title.trim() === '';
        updateDraft(draft.id, {
          url: parsed.normalizedUrl,
          ...(shouldAutoFillTitle
            ? { title: parsed.generatedTitle, titleManuallyEdited: false }
            : {}),
        });
      }
    }
  };

  const handleUrlBlur = (draft: NeuralChallengeDraft) => {
    setTouchedIds((prev) => ({ ...prev, [draft.id]: true }));
    const parsed = parseLeetCodeUrl(draft.url);
    if (parsed.valid && draft.url !== parsed.normalizedUrl) {
      const shouldAutoFillTitle = !draft.titleManuallyEdited || draft.title.trim() === '';
      updateDraft(draft.id, {
        url: parsed.normalizedUrl,
        ...(shouldAutoFillTitle ? { title: parsed.generatedTitle, titleManuallyEdited: false } : {}),
      });
    }
  };

  const handleTitleChange = (draft: NeuralChallengeDraft, nextTitle: string) => {
    updateDraft(draft.id, {
      title: nextTitle,
      titleManuallyEdited: true,
    });
  };

  const handleRemove = (id: string) => {
    onChange(drafts.filter((d) => d.id !== id));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= drafts.length) return;
    const next = [...drafts];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onChange(next);
  };

  return (
    <section
      aria-label="Neural Challenges editor"
      data-testid="neural-challenges-editor"
      className="shrink-0 border-t border-amber-500/20 bg-amber-500/[0.04] p-4 dark:bg-amber-500/[0.05]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => drafts.length > 0 && setExpanded((prev) => !prev)}
            className={`inline-flex items-center gap-2 text-left ${
              drafts.length > 0 ? 'cursor-pointer' : 'cursor-default'
            }`}
            aria-expanded={drafts.length > 0 ? expanded : undefined}
          >
            <LeetCodeIcon className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="text-sm font-semibold tracking-tight text-ink">
              Neural Challenges
            </span>
            {drafts.length > 0 && (
              <span className="text-xs font-medium tabular-nums text-muted">
                {drafts.length}
              </span>
            )}
            {drafts.length > 0 &&
              (expanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-muted" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-muted" />
              ))}
          </button>
          <p className="mt-1 text-xs text-muted">
            Related LeetCode practice problems.
          </p>
        </div>

        <button
          type="button"
          onClick={handleAddChallenge}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-amber-700 transition hover:bg-amber-500/10 dark:text-amber-400"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Challenge
        </button>
      </div>

      {drafts.length > 0 && expanded && (
        <div className="mt-3.5 divide-y divide-line border-t border-line/70">
          {drafts.map((draft, index) => {
            const parsed = parseLeetCodeUrl(draft.url);
            const isDuplicate = parsed.valid && duplicateNormalizedUrls.has(parsed.normalizedUrl);
            const submittedErrors = showValidationErrors ? errorsById[draft.id] : undefined;
            const touched = Boolean(touchedIds[draft.id]);

            const urlError =
              submittedErrors?.url ||
              (isDuplicate ? 'Duplicate LeetCode problem URL in this note.' : undefined) ||
              (touched && draft.url.trim() && !parsed.valid ? parsed.error : undefined);

            const numberError = submittedErrors?.problemNumber;
            const titleError = submittedErrors?.title;
            const difficultyError = submittedErrors?.difficulty;

            return (
              <div key={draft.id} className="py-4 first:pt-3.5 last:pb-0">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted">
                    Challenge #{index + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMove(index, -1)}
                      disabled={index === 0}
                      className="rounded p-1 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
                      title="Move up"
                      aria-label={`Move challenge ${index + 1} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(index, 1)}
                      disabled={index === drafts.length - 1}
                      className="rounded p-1 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
                      title="Move down"
                      aria-label={`Move challenge ${index + 1} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(draft.id)}
                      className="rounded p-1 text-muted transition hover:bg-danger/10 hover:text-danger"
                      title="Remove challenge"
                      aria-label={`Remove challenge ${index + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {/* First row: Full-width LeetCode URL */}
                  <div>
                    <div className="relative">
                      <input
                        type="url"
                        value={draft.url}
                        onChange={(e) => handleUrlChange(draft, e.target.value)}
                        onPaste={(e) => handleUrlPaste(draft, e)}
                        onBlur={() => handleUrlBlur(draft)}
                        placeholder="https://leetcode.com/problems/sort-an-array/"
                        aria-label={`Challenge ${index + 1} LeetCode URL`}
                        className={`h-9 w-full rounded-lg border bg-surface px-3 font-mono text-xs text-ink outline-none transition focus:border-accent ${
                          parsed.valid ? 'pr-8' : ''
                        } ${urlError ? 'border-danger' : 'border-line'}`}
                      />
                      {parsed.valid && (
                        <a
                          href={parsed.normalizedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          tabIndex={-1}
                          title="Open problem on LeetCode"
                          aria-label={`Open challenge ${index + 1} on LeetCode`}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted transition hover:text-amber-600 dark:hover:text-amber-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    {urlError && (
                      <p className="mt-1 text-[11px] text-danger">{urlError}</p>
                    )}
                  </div>

                  {/* Second row: Compact Problem Number + Flexible Problem Title */}
                  <div className="flex items-start gap-2.5">
                    <div className="w-20 shrink-0">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={draft.problemNumber}
                        onChange={(e) => updateDraft(draft.id, { problemNumber: e.target.value })}
                        placeholder="#"
                        aria-label={`Challenge ${index + 1} Problem Number`}
                        className={`h-9 w-full rounded-lg border bg-surface px-2.5 font-mono text-xs text-ink outline-none transition focus:border-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
                          numberError ? 'border-danger' : 'border-line'
                        }`}
                      />
                      {numberError && (
                        <p className="mt-1 text-[11px] text-danger">{numberError}</p>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => handleTitleChange(draft, e.target.value)}
                        placeholder="Problem Title (auto-generated from URL)"
                        aria-label={`Challenge ${index + 1} Problem Title`}
                        className={`h-9 w-full rounded-lg border bg-surface px-3 text-xs text-ink outline-none transition focus:border-accent ${
                          titleError ? 'border-danger' : 'border-line'
                        }`}
                      />
                      {titleError && (
                        <p className="mt-1 text-[11px] text-danger">{titleError}</p>
                      )}
                    </div>
                  </div>

                  {/* Third row: Full-width equally distributed segmented Difficulty selector */}
                  <div>
                    <div
                      role="radiogroup"
                      aria-label={`Challenge ${index + 1} Difficulty`}
                      className={`grid w-full grid-cols-3 gap-2.5 ${
                        difficultyError ? 'rounded-lg ring-1 ring-danger/60 p-0.5' : ''
                      }`}
                    >
                      {DIFFICULTY_OPTIONS.map((option) => {
                        const isSelected = draft.difficulty === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => updateDraft(draft.id, { difficulty: option.value })}
                            className={`h-9 rounded-lg border px-3 text-center text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              isSelected
                                ? option.activeClass
                                : 'border-line bg-surface/70 text-muted hover:bg-surface-2/70 hover:text-ink'
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                    {difficultyError && (
                      <p className="mt-1 text-[11px] text-danger">{difficultyError}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
