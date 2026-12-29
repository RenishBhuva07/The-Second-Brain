import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, Code2, HelpCircle, MessagesSquare } from 'lucide-react';
import { CodeBlock } from '@/components/content/CodeBlock';
import { NoteRenderContext } from '@/components/content/NoteRenderContext';
import { InterviewDifficultyBadge } from '@/components/neuralInterview/InterviewDifficultyBadge';
import { QuestionActionButtons } from '@/components/neuralInterview/QuestionActionButtons';
import { AddQuestionButton } from '@/components/notes/AddQuestionButton';
import { NeuralDialogueWatermark } from '@/components/notes/NeuralDialogueWatermark';
import { NeuralInterviewModal } from '@/components/notes/NeuralInterviewModal';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
import { AuthContext } from '@/context/AuthContext';
import { NotesContext } from '@/context/NotesContext';
import { DynamicMarkdown } from '@/lib/dynamicMarkdown';
import { renderInline } from '@/lib/inlineRenderer';
import {
  appendQuestionToNoteMarkdown,
  canManageNoteInterviewQuestions,
  normalizeInterviewQuestions,
  removeQuestionFromNoteMarkdown,
  updateQuestionInNoteMarkdown,
} from '@/lib/neuralInterview';
import type { NeuralInterviewQuestion } from '@/types/structuredContent';

export interface NeuralInterviewSectionProps {
  questions?: NeuralInterviewQuestion[];
  anchorId?: string;
  blockIndex?: number;
  blockId?: string;
  subtitle?: string;
  id?: string;
}

export interface InterviewQuestionDetailsProps {
  question: NeuralInterviewQuestion;
}

export function InterviewQuestionDetails({ question }: InterviewQuestionDetailsProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line/80 bg-surface/90 p-3.5 sm:p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent">
          <MessagesSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Interview-Ready Answer</span>
        </div>
        <div className="neural-interview-markdown mt-2 text-sm leading-relaxed text-ink/90 sm:text-[15px]">
          <DynamicMarkdown content={question.answer} variant="neuralInterview" />
        </div>
      </div>

      {question.explanation && (
        <div className="rounded-xl border border-line/80 bg-surface-2/60 p-3.5 sm:p-4">
          <p className="neural-interview-chrome text-xs font-semibold uppercase tracking-wider text-muted">
            Detailed explanation
          </p>
          <div className="neural-interview-markdown mt-1.5 text-sm leading-relaxed text-ink/85">
            <DynamicMarkdown content={question.explanation} variant="neuralInterview" />
          </div>
        </div>
      )}

      {question.codeExample && question.codeExample.code && (
        <div className="min-w-0 max-w-full overflow-hidden">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
            <Code2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span className="uppercase tracking-wider">{question.codeExample.language}</span>
          </div>
          <CodeBlock
            code={question.codeExample.code}
            language={question.codeExample.language}
          />
        </div>
      )}

      {question.followUps && question.followUps.length > 0 && (
        <div className="space-y-2.5 border-t border-line/70 pt-3.5">
          <p className="neural-interview-chrome flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
            <HelpCircle className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Follow-up questions ({question.followUps.length})
          </p>
          <div className="space-y-2.5">
            {question.followUps.map((fu, idx) => (
              <div
                key={fu.id}
                className="rounded-xl border border-line/80 bg-surface-2/40 p-3 sm:p-3.5"
              >
                <p className="neural-interview-chrome text-sm font-medium text-ink">
                  {idx + 1}. {renderInline(fu.question)}
                </p>
                <div className="neural-interview-markdown mt-1.5 text-sm leading-relaxed text-ink/85">
                  <DynamicMarkdown content={fu.answer} variant="neuralInterview" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const ACCORDION_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function NeuralInterviewSection({
  questions,
  anchorId,
  blockIndex = 0,
  blockId,
  subtitle,
  id,
}: NeuralInterviewSectionProps) {
  const validQuestions = normalizeInterviewQuestions(questions);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<NeuralInterviewQuestion | null>(null);
  const [deletingQuestion, setDeletingQuestion] = useState<NeuralInterviewQuestion | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: 'status' | 'error' } | null>(null);
  const deletingRef = useRef(false);
  const instanceId = useId();
  const prefersReducedMotion = useReducedMotion();

  const { currentNoteId, isPreview } = useContext(NoteRenderContext);
  const notesContext = useContext(NotesContext);
  const authContext = useContext(AuthContext);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const editingInitialQuestions = useMemo(
    () => (editingQuestion ? [editingQuestion] : undefined),
    [editingQuestion]
  );

  const sectionId = anchorId || id || 'neural-interview';

  if (validQuestions.length === 0) {
    return null;
  }

  const currentNote =
    currentNoteId && notesContext ? notesContext.getNoteById(currentNoteId) : undefined;
  const isAuthorized = authContext ? authContext.isAuthenticated : true;
  const canManageQuestions = Boolean(
    notesContext && canManageNoteInterviewQuestions(currentNote, { isAuthorized, isPreview })
  );

  const toggleQuestion = (questionId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [questionId]: !prev[questionId],
    }));
  };

  const handleSaveDirectQuestion = async (savedQuestions: NeuralInterviewQuestion[]) => {
    if (!currentNoteId || !notesContext) {
      throw new Error('Note context is unavailable.');
    }
    const newQuestion = savedQuestions[0];
    if (!newQuestion) {
      throw new Error('Question is required.');
    }
    // Always read the latest effective note state before appending
    const latestNote = notesContext.getNoteById(currentNoteId);
    if (!latestNote) {
      throw new Error('This note is no longer available.');
    }
    const { updatedMarkdown } = appendQuestionToNoteMarkdown(
      latestNote,
      { blockId, blockIndex },
      newQuestion
    );
    await notesContext.updateNote(latestNote.id, {
      content: updatedMarkdown,
      expectedVersion: latestNote.meta.version,
    });
    setToast({ message: 'Question added', variant: 'status' });
  };

  const handleUpdateQuestion = async (savedQuestions: NeuralInterviewQuestion[]) => {
    if (!currentNoteId || !notesContext || !editingQuestion) {
      throw new Error('Note context is unavailable.');
    }
    const updatedQuestion = savedQuestions[0];
    if (!updatedQuestion) {
      throw new Error('Question is required.');
    }
    const latestNote = notesContext.getNoteById(currentNoteId);
    if (!canManageNoteInterviewQuestions(latestNote, { isAuthorized, isPreview })) {
      throw new Error('You do not have permission to edit this question.');
    }
    const { updatedMarkdown } = updateQuestionInNoteMarkdown(
      latestNote!,
      { blockId, blockIndex, questionId: editingQuestion.id },
      updatedQuestion
    );
    await notesContext.updateNote(latestNote!.id, {
      content: updatedMarkdown,
      expectedVersion: latestNote!.meta.version,
    });
    setToast({ message: 'Question updated', variant: 'status' });
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!currentNoteId || !notesContext || !deletingQuestion || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const latestNote = notesContext.getNoteById(currentNoteId);
      if (!canManageNoteInterviewQuestions(latestNote, { isAuthorized, isPreview })) {
        throw new Error('You do not have permission to delete this question.');
      }
      const { updatedMarkdown } = removeQuestionFromNoteMarkdown(latestNote!, {
        blockId,
        blockIndex,
        questionId: deletingQuestion.id,
      });
      await notesContext.updateNote(latestNote!.id, {
        content: updatedMarkdown,
        expectedVersion: latestNote!.meta.version,
      });
      setDeletingQuestion(null);
      setToast({ message: 'Question deleted', variant: 'status' });
    } catch (err) {
      setDeleteError(
        err instanceof Error && err.message
          ? err.message
          : 'Failed to delete question. Please try again.'
      );
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  const countLabel = `${validQuestions.length} ${validQuestions.length === 1 ? 'question' : 'questions'}`;

  return (
    <section
      id={sectionId}
      aria-label="Neural Interview"
      data-testid="neural-interview-section"
      className="neural-interview-ui relative isolate my-8 w-full scroll-mt-24 overflow-hidden rounded-2xl border border-accent/20 bg-surface p-5 shadow-soft sm:p-6"
    >
      {/* Exclusive Neural Dialogue Watermark */}
      <NeuralDialogueWatermark className="absolute -right-4 -top-2 z-0 h-40 w-60 sm:-right-2 sm:-top-2 sm:h-48 sm:w-72" />

      <div className="relative z-10">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent shadow-soft">
              <MessagesSquare className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="m-0 text-[22px] font-bold leading-tight tracking-tight text-ink sm:text-2xl">
                Neural Interview
              </h2>
              <p className="m-0 mt-0.5 text-xs font-medium tabular-nums text-muted">
                {subtitle ? `${countLabel} · ${subtitle}` : countLabel}
              </p>
            </div>
          </div>

          {canManageQuestions && (
            <AddQuestionButton onClick={() => setAddModalOpen(true)} />
          )}
        </header>

        <div className="mt-5 space-y-2.5">
          {validQuestions.map((q, index) => {
            const isExpanded = Boolean(expandedIds[q.id]);
            const panelId = `${instanceId}-panel-${q.id}`;
            const triggerId = `${instanceId}-trigger-${q.id}`;
            const numberBadge = String(index + 1).padStart(2, '0');

            return (
              <div
                key={q.id}
                data-testid="neural-interview-question-card"
                className={`rounded-xl border transition-[border-color,background-color] duration-200 ${
                  isExpanded
                    ? 'border-accent/35 bg-accent/[0.03]'
                    : 'border-line bg-canvas/40 hover:border-accent/25 hover:bg-surface-2/40'
                }`}
              >
                <div className="flex w-full items-center gap-2 rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5">
                  <button
                    id={triggerId}
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    onClick={() => toggleQuestion(q.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="inline-flex h-7 min-w-[1.875rem] shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 px-1.5 text-xs font-bold tabular-nums text-accent">
                      {numberBadge}
                    </span>

                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <span className="break-words text-sm font-semibold leading-snug text-ink sm:text-[15px]">
                        {renderInline(q.question)}
                      </span>
                      <InterviewDifficultyBadge difficulty={q.difficulty} variant="compact" />
                    </div>
                  </button>

                  {canManageQuestions && (
                    <QuestionActionButtons
                      questionLabel={q.question}
                      onEdit={() => setEditingQuestion(q)}
                      onDelete={() => {
                        setDeleteError(null);
                        setDeletingQuestion(q);
                      }}
                    />
                  )}

                  <button
                    type="button"
                    tabIndex={-1}
                    aria-hidden="true"
                    onClick={() => toggleQuestion(q.id)}
                    className={`shrink-0 rounded-lg p-1 text-muted transition-transform duration-300 motion-reduce:transition-none ${
                      isExpanded ? 'rotate-180 text-accent' : ''
                    }`}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key="content"
                      id={panelId}
                      role="region"
                      aria-labelledby={triggerId}
                      initial={
                        prefersReducedMotion
                          ? { opacity: 1 }
                          : { height: 0, opacity: 0 }
                      }
                      animate={{
                        height: 'auto',
                        opacity: 1,
                        transition: prefersReducedMotion
                          ? { duration: 0 }
                          : {
                              height: { duration: 0.42, ease: ACCORDION_EASE },
                              opacity: { duration: 0.3, delay: 0.08, ease: 'easeOut' },
                            },
                      }}
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : {
                              height: 0,
                              opacity: 0,
                              transition: {
                                height: { duration: 0.32, ease: ACCORDION_EASE },
                                opacity: { duration: 0.2, ease: 'easeIn' },
                              },
                            }
                      }
                      className="overflow-hidden"
                    >
                      <div className="border-t border-line/70 px-3.5 py-4 sm:px-4">
                        <InterviewQuestionDetails question={q} />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>

      {canManageQuestions && (
        <>
          <NeuralInterviewModal
            open={addModalOpen}
            onClose={() => setAddModalOpen(false)}
            mode="add-question"
            onConfirm={handleSaveDirectQuestion}
          />

          <NeuralInterviewModal
            open={editingQuestion !== null}
            onClose={() => setEditingQuestion(null)}
            mode="edit-question"
            initialQuestions={editingInitialQuestions}
            onConfirm={handleUpdateQuestion}
          />

          <NeuralConfirmDialog
            open={deletingQuestion !== null}
            onClose={() => {
              if (!isDeleting) {
                setDeletingQuestion(null);
                setDeleteError(null);
              }
            }}
            onConfirm={handleConfirmDeleteQuestion}
            title="Delete Interview Question?"
            description="This question and its answer will be removed from the source note and Neural Interview collection."
            confirmLabel="Delete Question"
            confirmVariant="danger"
            cancelLabel="Cancel"
            loading={isDeleting}
            errorMessage={deleteError}
          />
        </>
      )}

      {toast && (
        <div
          role={toast.variant === 'error' ? 'alert' : 'status'}
          aria-live={toast.variant === 'error' ? 'assertive' : 'polite'}
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border bg-surface px-4 py-2.5 text-sm shadow-lg ${
            toast.variant === 'error'
              ? 'border-danger/40 text-danger'
              : 'border-line text-ink'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="text-muted hover:text-ink focus:outline-none"
          >
            ×
          </button>
        </div>
      )}
    </section>
  );
}
