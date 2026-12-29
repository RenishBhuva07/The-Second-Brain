import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderTree,
  MessagesSquare,
  Mic,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { AuthContext } from '@/context/AuthContext';
import { useCategories } from '@/context/CategoryContext';
import { useNotes } from '@/context/NotesContext';
import { PageWatermarkBackground } from '@/components/layout/PageWatermarkBackground';
import { ActiveRecallView } from '@/components/neuralInterview/ActiveRecallView';
import { InterviewDifficultyBadge } from '@/components/neuralInterview/InterviewDifficultyBadge';
import { MockInterviewView } from '@/components/neuralInterview/MockInterviewView';
import { QuestionActionButtons } from '@/components/neuralInterview/QuestionActionButtons';
import { NeuralInterviewModal } from '@/components/notes/NeuralInterviewModal';
import { InterviewQuestionDetails } from '@/components/notes/NeuralInterviewSection';
import { NeuralInterviewRouteFallback } from '@/components/skeletons/RouteFallbacks';
import { renderInline } from '@/lib/inlineRenderer';
import { MetricWatermark } from '@/components/ui/CardWatermark';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
import { NeuralDropdown, type NeuralDropdownOption } from '@/components/ui/NeuralDropdown';
import { EmptyState, PageHeader } from '@/components/ui/PageHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import {
  canManageNoteInterviewQuestions,
  removeQuestionFromNoteMarkdown,
  updateQuestionInNoteMarkdown,
} from '@/lib/neuralInterview';
import {
  aggregateInterviewQuestions,
  computeInterviewMetrics,
  filterInterviewQuestions,
  groupInterviewQuestionsByNote,
  type AggregatedInterviewQuestion,
  type InterviewDifficultyFilter,
} from '@/lib/neuralInterviewAggregation';
import type { NeuralInterviewQuestion } from '@/types/structuredContent';

type PreparationMode = 'study' | 'recall' | 'mock';

const ACCORDION_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function NeuralInterviewPage() {
  const { notes, loading, hasAuthoritativeLoad, loadError, refreshNotes, getNoteById, updateNote } =
    useNotes();
  const authContext = useContext(AuthContext);
  const isAuthorized = authContext ? authContext.isAuthenticated : true;
  const { activeCategories, getCategoryBySlug } = useCategories();
  const prefersReducedMotion = useReducedMotion();

  const [mode, setMode] = useState<PreparationMode>('study');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedNoteId, setSelectedNoteId] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<InterviewDifficultyFilter>('all');
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({});
  const [expandedQuestionIds, setExpandedQuestionIds] = useState<Record<string, boolean>>({});
  const [editingItem, setEditingItem] = useState<AggregatedInterviewQuestion | null>(null);
  const [deletingItem, setDeletingItem] = useState<AggregatedInterviewQuestion | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: 'status' | 'error' } | null>(null);
  const deletingRef = useRef(false);

  useEffect(() => {
    document.title = 'Neural Interview · The Second Brain';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const allQuestions = useMemo(
    () => aggregateInterviewQuestions(notes, activeCategories),
    [notes, activeCategories]
  );

  const metrics = useMemo(() => computeInterviewMetrics(allQuestions), [allQuestions]);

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

  const noteOptions = useMemo<NeuralDropdownOption[]>(() => {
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

  const filteredQuestions = useMemo(
    () =>
      filterInterviewQuestions(allQuestions, {
        query: searchQuery,
        category: selectedCategory,
        noteId: selectedNoteId,
        difficulty: selectedDifficulty,
      }),
    [allQuestions, searchQuery, selectedCategory, selectedNoteId, selectedDifficulty]
  );

  const groupedNotes = useMemo(
    () => groupInterviewQuestionsByNote(filteredQuestions),
    [filteredQuestions]
  );

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedCategory !== 'all' ||
    selectedNoteId !== 'all' ||
    selectedDifficulty !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedNoteId('all');
    setSelectedDifficulty('all');
  };

  const toggleGroup = (noteId: string) => {
    setExpandedGroupIds((prev) => ({
      ...prev,
      [noteId]: !prev[noteId],
    }));
  };

  const toggleQuestion = (compositeId: string) => {
    setExpandedQuestionIds((prev) => ({
      ...prev,
      [compositeId]: !prev[compositeId],
    }));
  };

  const handleUpdateStudyQuestion = async (savedQuestions: NeuralInterviewQuestion[]) => {
    if (!editingItem) {
      throw new Error('No question selected for editing.');
    }
    const updatedQuestion = savedQuestions[0];
    if (!updatedQuestion) {
      throw new Error('Question is required.');
    }
    const latestNote = getNoteById(editingItem.noteId);
    if (!canManageNoteInterviewQuestions(latestNote, { isAuthorized })) {
      throw new Error('You do not have permission to edit this question.');
    }
    const { updatedMarkdown } = updateQuestionInNoteMarkdown(
      latestNote!,
      {
        blockId: editingItem.blockId,
        blockIndex: editingItem.blockIndex,
        questionId: editingItem.questionId,
      },
      updatedQuestion
    );
    await updateNote(latestNote!.id, {
      content: updatedMarkdown,
      expectedVersion: latestNote!.meta.version,
    });
    setToast({ message: 'Question updated', variant: 'status' });
  };

  const handleConfirmDeleteStudyQuestion = async () => {
    if (!deletingItem || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const latestNote = getNoteById(deletingItem.noteId);
      if (!canManageNoteInterviewQuestions(latestNote, { isAuthorized })) {
        throw new Error('You do not have permission to delete this question.');
      }
      const { updatedMarkdown } = removeQuestionFromNoteMarkdown(latestNote!, {
        blockId: deletingItem.blockId,
        blockIndex: deletingItem.blockIndex,
        questionId: deletingItem.questionId,
      });
      await updateNote(latestNote!.id, {
        content: updatedMarkdown,
        expectedVersion: latestNote!.meta.version,
      });
      setDeletingItem(null);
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

  const editingInitialQuestions = useMemo(
    () => (editingItem ? [editingItem.question] : undefined),
    [editingItem]
  );

  // Prevent false empty state before initial note hydration completes
  if (loading && !hasAuthoritativeLoad && allQuestions.length === 0) {
    return <NeuralInterviewRouteFallback />;
  }

  if (loadError && notes.length === 0) {
    return (
      <div className="relative z-10 mx-auto max-w-6xl pb-20">
        <PageWatermarkBackground variant="eloquence" testId="neural-eloquence-background" />
        <PageHeader
          title={
            <span className="inline-flex items-center gap-3">
              <MessagesSquare className="h-7 w-7 text-accent sm:h-8 sm:w-8" aria-hidden="true" />
              <span>Neural Interview</span>
            </span>
          }
          description="Know deeply. Explain confidently."
        />
        <EmptyState
          icon={AlertCircle}
          title="Unable to load interview questions"
          description={loadError}
          action={
            <button
              type="button"
              onClick={() => void refreshNotes()}
              className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              Retry
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="relative z-10 mx-auto max-w-6xl pb-20">
      <PageWatermarkBackground variant="eloquence" testId="neural-eloquence-background" />

      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            <MessagesSquare className="h-7 w-7 text-accent sm:h-8 sm:w-8" aria-hidden="true" />
            <span>Neural Interview</span>
          </span>
        }
        description="Know deeply. Explain confidently."
      />

      {/* Dashboard-Inspired Summary Cards */}
      <section
        aria-label="Interview library summary"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4"
      >
        <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-soft transition-all hover:border-accent/40 hover:shadow-lift sm:p-5">
          <MetricWatermark icon={MessagesSquare} colorClassName="text-accent" />
          <div className="relative z-10 flex h-full flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted sm:text-xs sm:tracking-wider">
                Questions
              </span>
              <MessagesSquare
                className="h-4 w-4 shrink-0 text-accent transition-transform group-hover:scale-110"
                aria-hidden="true"
              />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-accent sm:text-3xl">
              {metrics.totalQuestions}
            </p>
          </div>
        </div>

        <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-soft transition-all hover:border-emerald-500/40 hover:shadow-lift sm:p-5">
          <MetricWatermark icon={BookOpen} colorClassName="text-emerald-500" />
          <div className="relative z-10 flex h-full flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted sm:text-xs sm:tracking-wider">
                Topics
              </span>
              <BookOpen
                className="h-4 w-4 shrink-0 text-emerald-500 transition-transform group-hover:scale-110"
                aria-hidden="true"
              />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-emerald-600 dark:text-emerald-400 sm:text-3xl">
              {metrics.uniqueTopics}
            </p>
          </div>
        </div>

        <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-soft transition-all hover:border-purple-500/40 hover:shadow-lift sm:p-5">
          <MetricWatermark icon={FolderTree} colorClassName="text-purple-500" />
          <div className="relative z-10 flex h-full flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted sm:text-xs sm:tracking-wider">
                Categories
              </span>
              <FolderTree
                className="h-4 w-4 shrink-0 text-purple-500 transition-transform group-hover:scale-110"
                aria-hidden="true"
              />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums tracking-tight text-purple-600 dark:text-purple-400 sm:text-3xl">
              {metrics.representedCategories}
            </p>
          </div>
        </div>
      </section>

      {/* Mode Switcher */}
      <div className="mt-6">
        <SegmentedControl<PreparationMode>
          label="Interview preparation modes"
          value={mode}
          onChange={setMode}
          fullWidth
          options={[
            { value: 'study', label: 'Study', icon: BookOpen },
            { value: 'recall', label: 'Active Recall', icon: Brain },
            { value: 'mock', label: 'Mock Interview', icon: Mic },
          ]}
        />
      </div>

      {/* Unified Search and Filter Toolbar (Study and Active Recall) */}
      {mode !== 'mock' && allQuestions.length > 0 && (
        <div
          data-testid="interview-filter-toolbar"
          className="mt-5 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3 shadow-soft lg:flex-row lg:items-center"
        >
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search questions..."
              aria-label="Search questions"
              className="h-11 w-full rounded-xl border border-line bg-canvas/50 pl-10 pr-9 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <NeuralDropdown
              value={selectedCategory}
              onChange={(val) => {
                setSelectedCategory(val);
                setSelectedNoteId('all');
              }}
              options={categoryOptions}
              ariaLabel="Filter by category"
              variant="field"
              className="min-w-[140px] flex-1 sm:w-[168px] sm:flex-none"
              triggerClassName="h-11"
            />
            <NeuralDropdown
              value={selectedNoteId}
              onChange={setSelectedNoteId}
              options={noteOptions}
              ariaLabel="Filter by topic"
              variant="field"
              className="min-w-[140px] flex-1 sm:w-[168px] sm:flex-none"
              triggerClassName="h-11"
            />
            <NeuralDropdown
              value={selectedDifficulty}
              onChange={setSelectedDifficulty}
              options={difficultyOptions}
              ariaLabel="Filter by difficulty"
              variant="field"
              className="min-w-[136px] flex-1 sm:w-[148px] sm:flex-none"
              triggerClassName="h-11"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                data-testid="reset-filters-button"
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-accent transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mode Content */}
      <div className="mt-6">
        {mode === 'study' && (
          <>
            {allQuestions.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title="No interview questions yet"
                description="Add a Neural Interview block inside any knowledge note to build your centralized interview preparation library."
                action={
                  <Link
                    to="/notes"
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Browse notes
                  </Link>
                }
              />
            ) : groupedNotes.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No matching interview questions"
                description="Try adjusting your search query, category, topic, or difficulty filter."
                action={
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-accent transition-colors hover:bg-accent/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset filters
                  </button>
                }
              />
            ) : (
              <div className="space-y-3" data-testid="study-mode-groups">
                {groupedNotes.map((group) => {
                  const isExpanded = Boolean(expandedGroupIds[group.noteId]);
                  const cat = getCategoryBySlug(group.category);
                  const CatIcon = cat?.icon ?? BookOpen;
                  const countLabel = `${group.questions.length} ${
                    group.questions.length === 1 ? 'question' : 'questions'
                  }`;

                  return (
                    <section
                      key={group.noteId}
                      data-testid="interview-note-group"
                      className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft"
                    >
                      <div className="flex items-center justify-between gap-3 p-4 sm:px-5">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => toggleGroup(group.noteId)}
                          className="flex min-w-0 flex-1 items-center gap-3.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-accent">
                            <CatIcon className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h2 className="truncate text-sm font-bold text-ink sm:text-base">
                              {group.noteTitle}
                            </h2>
                            <p className="truncate text-xs text-muted">
                              {group.categoryTitle}
                              {group.subcategory ? ` · ${group.subcategory}` : ''}
                            </p>
                          </div>
                          <span className="inline-flex shrink-0 items-center rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium tabular-nums text-muted">
                            {countLabel}
                          </span>
                          <span className="shrink-0 text-muted" aria-hidden="true">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </span>
                        </button>

                        <Link
                          to={`/notes/${group.noteSlug}#${group.firstAnchorId}`}
                          aria-label={`Open ${group.noteTitle}`}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-canvas/50 px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                        >
                          <span className="hidden sm:inline">Note</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>

                      {isExpanded && (
                        <div className="space-y-2.5 border-t border-line/80 bg-canvas/30 p-4 sm:px-5">
                          {group.questions.map((item) => {
                            const qExpanded = Boolean(expandedQuestionIds[item.compositeId]);
                            const panelId = `study-panel-${item.compositeId}`;
                            const triggerId = `study-trigger-${item.compositeId}`;
                            const numberBadge = String(item.questionIndexInBlock).padStart(2, '0');
                            const sourceNote = getNoteById(item.noteId);
                            const canManage = canManageNoteInterviewQuestions(sourceNote, {
                              isAuthorized,
                            });

                            return (
                              <div
                                key={item.compositeId}
                                data-testid="study-question-card"
                                className={`rounded-xl border transition-[border-color,background-color] duration-200 ${
                                  qExpanded
                                    ? 'border-accent/35 bg-accent/[0.03]'
                                    : 'border-line bg-surface hover:border-accent/25 hover:bg-surface-2/40'
                                }`}
                              >
                                <div className="flex w-full items-center gap-2 rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5">
                                  <button
                                    id={triggerId}
                                    type="button"
                                    aria-expanded={qExpanded}
                                    aria-controls={panelId}
                                    onClick={() => toggleQuestion(item.compositeId)}
                                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                  >
                                    <span className="inline-flex h-7 min-w-[1.875rem] shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 px-1.5 text-xs font-bold tabular-nums text-accent">
                                      {numberBadge}
                                    </span>

                                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                      <span className="break-words text-sm font-semibold leading-snug text-ink sm:text-[15px]">
                                        {renderInline(item.question.question)}
                                      </span>
                                      <InterviewDifficultyBadge
                                        difficulty={item.question.difficulty}
                                      />
                                    </div>
                                  </button>

                                  {canManage && (
                                    <QuestionActionButtons
                                      questionLabel={item.question.question}
                                      onEdit={() => setEditingItem(item)}
                                      onDelete={() => {
                                        setDeleteError(null);
                                        setDeletingItem(item);
                                      }}
                                    />
                                  )}

                                  <button
                                    type="button"
                                    tabIndex={-1}
                                    aria-hidden="true"
                                    onClick={() => toggleQuestion(item.compositeId)}
                                    className={`shrink-0 rounded-lg p-1 text-muted transition-transform duration-300 motion-reduce:transition-none ${
                                      qExpanded ? 'rotate-180 text-accent' : ''
                                    }`}
                                  >
                                    <ChevronDown className="h-4 w-4" />
                                  </button>
                                </div>

                                <AnimatePresence initial={false}>
                                  {qExpanded && (
                                    <motion.div
                                      key="study-answer"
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
                                              opacity: {
                                                duration: 0.3,
                                                delay: 0.08,
                                                ease: 'easeOut',
                                              },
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
                                        <InterviewQuestionDetails question={item.question} />
                                      </div>
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}

        {mode === 'recall' && (
          <ActiveRecallView
            questions={filteredQuestions}
            onExit={() => setMode('study')}
            onResetFilters={resetFilters}
            hasActiveFilters={hasActiveFilters}
          />
        )}

        {mode === 'mock' && (
          <MockInterviewView
            allQuestions={allQuestions}
            onExit={() => setMode('study')}
          />
        )}
      </div>

      <NeuralInterviewModal
        open={editingItem !== null}
        onClose={() => setEditingItem(null)}
        mode="edit-question"
        initialQuestions={editingInitialQuestions}
        onConfirm={handleUpdateStudyQuestion}
      />

      <NeuralConfirmDialog
        open={deletingItem !== null}
        onClose={() => {
          if (!isDeleting) {
            setDeletingItem(null);
            setDeleteError(null);
          }
        }}
        onConfirm={handleConfirmDeleteStudyQuestion}
        title="Delete Interview Question?"
        description="This question and its answer will be removed from the source note and Neural Interview collection."
        confirmLabel="Delete Question"
        confirmVariant="danger"
        cancelLabel="Cancel"
        loading={isDeleting}
        errorMessage={deleteError}
      />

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
    </div>
  );
}
