import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessagesSquare,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { NeuralDropdown } from '@/components/ui/NeuralDropdown';
import { NeuralModal } from '@/components/ui/NeuralModal';
import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl';
import {
  generateInterviewEntityId,
  INTERVIEW_CODE_LANGUAGE_OPTIONS,
  isValidInterviewDifficulty,
  resolveInitialInterviewQuestions,
  validateNeuralInterviewQuestions,
  type NeuralInterviewModalMode,
  type NeuralInterviewQuestionError,
} from '@/lib/neuralInterview';
import type {
  InterviewDifficulty,
  NeuralInterviewQuestion,
} from '@/types/structuredContent';

export type { NeuralInterviewModalMode };

export interface NeuralInterviewModalProps {
  open: boolean;
  onClose: () => void;
  mode?: NeuralInterviewModalMode;
  initialQuestions?: NeuralInterviewQuestion[];
  onConfirm: (questions: NeuralInterviewQuestion[]) => void | Promise<void>;
}

const DIFFICULTY_SEGMENT_OPTIONS: SegmentOption<InterviewDifficulty>[] = [
  {
    value: 'basic',
    label: 'Basic',
    activeClassName: 'bg-emerald-600 shadow-soft',
    activeTextClassName: 'text-white',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    activeClassName: 'bg-amber-500 shadow-soft',
    activeTextClassName: 'text-amber-950',
  },
  {
    value: 'advanced',
    label: 'Advanced',
    activeClassName: 'bg-rose-600 shadow-soft',
    activeTextClassName: 'text-white',
  },
];

function createEmptyQuestion(): NeuralInterviewQuestion {
  return {
    id: generateInterviewEntityId(),
    question: '',
    answer: '',
    difficulty: 'basic',
  };
}

function resolveExpandedAdvancedIds(
  mode: NeuralInterviewModalMode,
  questions?: NeuralInterviewQuestion[]
): Record<string, boolean> {
  if (!((mode === 'edit' || mode === 'edit-question') && questions && questions.length > 0)) {
    return {};
  }
  const initialExpanded: Record<string, boolean> = {};
  for (const q of questions) {
    if (q.explanation || q.codeExample?.code || (q.followUps && q.followUps.length > 0)) {
      initialExpanded[q.id] = true;
    }
  }
  return initialExpanded;
}

export function NeuralInterviewModal({
  open,
  onClose,
  mode = 'insert',
  initialQuestions,
  onConfirm,
}: NeuralInterviewModalProps) {
  const [questions, setQuestions] = useState<NeuralInterviewQuestion[]>(() =>
    resolveInitialInterviewQuestions(mode, initialQuestions)
  );
  const [expandedAdvancedIds, setExpandedAdvancedIds] = useState<Record<string, boolean>>(() =>
    resolveExpandedAdvancedIds(mode, initialQuestions)
  );
  const [errorsById, setErrorsById] = useState<Record<string, NeuralInterviewQuestionError>>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const activeSessionKeyRef = useRef<string | null>(null);

  const isSingleQuestionMode = mode === 'add-question' || mode === 'edit-question';
  const targetIdsKey =
    (mode === 'edit' || mode === 'edit-question') && initialQuestions && initialQuestions.length > 0
      ? initialQuestions.map((q) => q.id).join('|')
      : '';
  const sessionKey = `${mode}::${targetIdsKey}`;

  useEffect(() => {
    if (!open) {
      activeSessionKeyRef.current = null;
      return;
    }

    if (activeSessionKeyRef.current === sessionKey) {
      return;
    }

    activeSessionKeyRef.current = sessionKey;
    setErrorsById({});
    setValidationError(null);
    setIsSaving(false);
    savingRef.current = false;

    const resolved = resolveInitialInterviewQuestions(mode, initialQuestions);
    setQuestions(resolved);
    setExpandedAdvancedIds(resolveExpandedAdvancedIds(mode, resolved));
  }, [open, mode, initialQuestions, sessionKey]);

  const updateQuestion = (
    id: string,
    updater: (prev: NeuralInterviewQuestion) => NeuralInterviewQuestion
  ) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? updater(q) : q)));
    setValidationError(null);
    setErrorsById((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleAddQuestion = () => {
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
    setValidationError(null);
  };

  const handleMoveQuestion = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const handleRemoveQuestion = (index: number) => {
    setQuestions((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, idx) => idx !== index);
    });
    setValidationError(null);
  };

  const toggleAdvanced = (id: string) => {
    setExpandedAdvancedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleSelectDifficulty = (id: string, difficulty: InterviewDifficulty) => {
    updateQuestion(id, (q) => ({
      ...q,
      difficulty,
    }));
  };

  const handleAddFollowUp = (questionId: string) => {
    updateQuestion(questionId, (q) => ({
      ...q,
      followUps: [
        ...(q.followUps ?? []),
        { id: generateInterviewEntityId(), question: '', answer: '' },
      ],
    }));
  };

  const handleUpdateFollowUp = (
    questionId: string,
    followUpId: string,
    field: 'question' | 'answer',
    value: string
  ) => {
    updateQuestion(questionId, (q) => ({
      ...q,
      followUps: (q.followUps ?? []).map((fu) =>
        fu.id === followUpId ? { ...fu, [field]: value } : fu
      ),
    }));
  };

  const handleRemoveFollowUp = (questionId: string, followUpId: string) => {
    updateQuestion(questionId, (q) => {
      const remaining = (q.followUps ?? []).filter((fu) => fu.id !== followUpId);
      return {
        ...q,
        followUps: remaining.length > 0 ? remaining : undefined,
      };
    });
  };

  const handleConfirm = async () => {
    if (savingRef.current) return;

    const result = validateNeuralInterviewQuestions(questions);
    if (!result.isValid) {
      setErrorsById(result.errorsById);
      setValidationError(result.firstErrorMessage || 'Please complete all required fields.');
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setValidationError(null);

    try {
      await onConfirm(result.normalized);
      onClose();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to save question. Please try again.';
      setValidationError(message);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const modalTitle =
    mode === 'edit-question'
      ? 'Edit Interview Question'
      : mode === 'add-question'
        ? 'Add Interview Question'
        : mode === 'edit'
          ? 'Edit Neural Interview'
          : 'Insert Neural Interview';

  const modalSubtitle =
    mode === 'edit-question'
      ? 'Update this question and its answer in the source note.'
      : mode === 'add-question'
        ? 'Append a new question directly to this Neural Interview block.'
        : 'Store interview questions & answers directly inside this note.';

  const submitLabel =
    mode === 'edit-question'
      ? isSaving
        ? 'Updating...'
        : 'Update Question'
      : mode === 'add-question'
        ? isSaving
          ? 'Saving...'
          : 'Save Question'
        : mode === 'edit'
          ? 'Update block'
          : 'Insert block';

  return (
    <NeuralModal
      open={open}
      onClose={onClose}
      ariaLabelledBy="neural-interview-modal-title"
      maxWidthClassName="max-w-2xl"
      initialFocusRef={firstInputRef}
      preventClose={isSaving}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
            <MessagesSquare className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="neural-interview-modal-title"
              className="m-0 text-base font-semibold leading-tight text-ink"
            >
              {modalTitle}
            </h2>
            <p className="m-0 mt-0.5 text-xs leading-snug text-muted">{modalSubtitle}</p>
          </div>
        </div>
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          aria-label="Close Neural Interview editor"
          className="shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs font-medium text-danger"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {questions.map((q, index) => {
          const qErrors = errorsById[q.id];
          const isAdvancedOpen = Boolean(expandedAdvancedIds[q.id]);

          return (
            <div
              key={q.id}
              className="space-y-3.5 rounded-xl border border-line bg-canvas/40 p-4"
            >
              {!isSingleQuestionMode && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                    <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-muted">
                      Question {index + 1}
                    </span>
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveQuestion(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move question ${index + 1} up`}
                      className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveQuestion(index, 1)}
                      disabled={index === questions.length - 1}
                      aria-label={`Move question ${index + 1} down`}
                      className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(index)}
                        aria-label={`Remove question ${index + 1}`}
                        className="rounded-lg p-1.5 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Question input */}
              <div>
                <label
                  htmlFor={`ni-q-${q.id}`}
                  className="mb-1.5 block text-xs font-medium text-ink"
                >
                  Question <span className="text-danger">*</span>
                </label>
                <input
                  id={`ni-q-${q.id}`}
                  ref={index === 0 ? firstInputRef : undefined}
                  type="text"
                  value={q.question}
                  onChange={(e) =>
                    updateQuestion(q.id, (prev) => ({ ...prev, question: e.target.value }))
                  }
                  placeholder="e.g. What is the difference between auxiliary and total space?"
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                />
                {qErrors?.question && (
                  <p className="mt-1 text-xs text-danger">{qErrors.question}</p>
                )}
              </div>

              {/* Answer textarea */}
              <div>
                <label
                  htmlFor={`ni-a-${q.id}`}
                  className="mb-1.5 block text-xs font-medium text-ink"
                >
                  Interview-ready answer <span className="text-danger">*</span>
                </label>
                <textarea
                  id={`ni-a-${q.id}`}
                  rows={3}
                  value={q.answer}
                  onChange={(e) =>
                    updateQuestion(q.id, (prev) => ({ ...prev, answer: e.target.value }))
                  }
                  placeholder="Write a clear, concise answer you would give in an interview..."
                  className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                />
                {qErrors?.answer && (
                  <p className="mt-1 text-xs text-danger">{qErrors.answer}</p>
                )}
              </div>

              {/* Difficulty Level */}
              <div>
                <span className="mb-1.5 block text-xs font-medium text-ink">
                  Difficulty Level
                </span>
                <SegmentedControl<InterviewDifficulty>
                  label="Difficulty Level"
                  fullWidth
                  options={DIFFICULTY_SEGMENT_OPTIONS}
                  value={isValidInterviewDifficulty(q.difficulty) ? q.difficulty : 'basic'}
                  onChange={(diff) => handleSelectDifficulty(q.id, diff)}
                />
              </div>

              {/* Collapsible optional advanced fields */}
              <div className="border-t border-line/70 pt-2.5">
                <button
                  type="button"
                  aria-expanded={isAdvancedOpen}
                  onClick={() => toggleAdvanced(q.id)}
                  className="flex w-full items-center justify-between rounded-lg py-1 text-xs font-medium text-muted transition-colors hover:text-ink"
                >
                  <span>Additional explanation and examples</span>
                  {isAdvancedOpen ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                {isAdvancedOpen && (
                  <div className="mt-3 space-y-3.5">
                    {/* Detailed explanation */}
                    <div>
                      <label
                        htmlFor={`ni-exp-${q.id}`}
                        className="mb-1.5 block text-xs font-medium text-muted"
                      >
                        Detailed explanation (optional)
                      </label>
                      <textarea
                        id={`ni-exp-${q.id}`}
                        rows={2}
                        value={q.explanation ?? ''}
                        onChange={(e) =>
                          updateQuestion(q.id, (prev) => ({
                            ...prev,
                            explanation: e.target.value,
                          }))
                        }
                        placeholder="Add deeper context, trade-offs, or mental models..."
                        className="w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                      />
                    </div>

                    {/* Code example */}
                    <div className="space-y-2 rounded-xl border border-line/80 bg-surface/60 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor={`ni-lang-${q.id}`}
                          className="text-xs font-medium text-muted"
                        >
                          Code example (optional)
                        </label>
                        <NeuralDropdown
                          id={`ni-lang-${q.id}`}
                          value={q.codeExample?.language ?? 'typescript'}
                          onChange={(lang) =>
                            updateQuestion(q.id, (prev) => ({
                              ...prev,
                              codeExample: {
                                language: lang,
                                code: prev.codeExample?.code ?? '',
                              },
                            }))
                          }
                          options={INTERVIEW_CODE_LANGUAGE_OPTIONS}
                          ariaLabel="Code example language"
                          variant="field"
                          className="w-40"
                          popoverClassName="z-[150]"
                        />
                      </div>
                      <textarea
                        id={`ni-code-${q.id}`}
                        rows={3}
                        value={q.codeExample?.code ?? ''}
                        onChange={(e) => {
                          const codeVal = e.target.value;
                          updateQuestion(q.id, (prev) => ({
                            ...prev,
                            codeExample: codeVal
                              ? {
                                  language: prev.codeExample?.language ?? 'typescript',
                                  code: codeVal,
                                }
                              : undefined,
                          }));
                        }}
                        placeholder="Paste or write a concise code snippet..."
                        className="w-full resize-y rounded-xl border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder:text-muted/60 focus:border-accent focus:outline-none"
                      />
                    </div>

                    {/* Follow-up questions */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted">
                          Follow-up questions (optional)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddFollowUp(q.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-2"
                        >
                          <Plus className="h-3 w-3" />
                          Add follow-up
                        </button>
                      </div>

                      {(q.followUps ?? []).map((fu, fuIdx) => {
                        const fuErr = qErrors?.followUps?.[fu.id];
                        return (
                          <div
                            key={fu.id}
                            className="space-y-2 rounded-xl border border-line/80 bg-surface p-3"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-semibold text-muted">
                                Follow-up #{fuIdx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveFollowUp(q.id, fu.id)}
                                aria-label={`Remove follow-up ${fuIdx + 1}`}
                                className="rounded p-1 text-muted hover:bg-danger/10 hover:text-danger"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                            <input
                              type="text"
                              value={fu.question}
                              onChange={(e) =>
                                handleUpdateFollowUp(q.id, fu.id, 'question', e.target.value)
                              }
                              placeholder="Follow-up question..."
                              className="w-full rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                            />
                            {fuErr?.question && (
                              <p className="text-[11px] text-danger">{fuErr.question}</p>
                            )}
                            <textarea
                              rows={2}
                              value={fu.answer}
                              onChange={(e) =>
                                handleUpdateFollowUp(q.id, fu.id, 'answer', e.target.value)
                              }
                              placeholder="Follow-up answer..."
                              className="w-full resize-y rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                            />
                            {fuErr?.answer && (
                              <p className="text-[11px] text-danger">{fuErr.answer}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {!isSingleQuestionMode && (
          <button
            type="button"
            onClick={handleAddQuestion}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-canvas/30 py-2.5 text-xs font-semibold text-accent transition-colors hover:border-accent/50 hover:bg-accent/5"
          >
            <Plus className="h-3.5 w-3.5" />
            Add interview question
          </button>
        )}
      </div>

      {/* Sticky Footer */}
      <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-line px-5 py-3.5">
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={() => void handleConfirm()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {isSaving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          {submitLabel}
        </button>
      </div>
    </NeuralModal>
  );
}
