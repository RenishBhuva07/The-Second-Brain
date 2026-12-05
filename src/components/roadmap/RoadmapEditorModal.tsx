import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  FileCode2,
  GitCompareArrows,
  GripVertical,
  Link2,
  ListChecks,
  Plus,
  Route,
  Trash2,
  X,
} from 'lucide-react';
import {
  NeuralDiffEditorSurface,
  NeuralDiffToolbar,
  NeuralDiffView,
  type ScrollToLineRequest,
} from '@/components/neuralDiff';
import { useNeuralDiff } from '@/hooks/useNeuralDiff';
import { normalizeRoadmapLineForDiff } from '@/lib/neuralDiff';
import {
  cloneRoadmapSections,
  getRoadmapTitleKey,
  normalizeRoadmapTitle,
  parseRoadmapMarkdown,
  reconcileMarkdownEditsWithExisting,
  serializeRoadmapToMarkdown,
} from '@/lib/roadmap';
import { generateRandomUUID } from '@/lib/uuid';
import type { Category } from '@/types/content';
import type { RoadmapSection, RoadmapTopic } from '@/types/roadmap';

export interface RoadmapEditorModalProps {
  open: boolean;
  onClose: () => void;
  category: Category;
  initialSections: RoadmapSection[];
  onSave: (
    nextSections: RoadmapSection[],
    baseSections: RoadmapSection[]
  ) => Promise<{ ok: boolean; errorMessage: string | null }>;
}

type EditorTabMode = 'builder' | 'markdown' | 'preview' | 'changes';

interface PendingDeleteAction {
  kind: 'section' | 'topic';
  sectionId: string;
  topicId?: string;
  title: string;
  linkedCount: number;
}

export function RoadmapEditorModal({
  open,
  onClose,
  category,
  initialSections,
  onSave,
}: RoadmapEditorModalProps) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <RoadmapEditorModalContent
          onClose={onClose}
          category={category}
          initialSections={initialSections}
          onSave={onSave}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}

function RoadmapEditorModalContent({
  onClose,
  category,
  initialSections,
  onSave,
}: Omit<RoadmapEditorModalProps, 'open'>) {
  const baseSectionsRef = useRef<RoadmapSection[]>(cloneRoadmapSections(initialSections));
  const [sections, setSections] = useState<RoadmapSection[]>(() =>
    initialSections.length > 0
      ? cloneRoadmapSections(initialSections)
      : [{ id: generateRandomUUID(), title: 'Core Fundamentals', topics: [] }]
  );
  const [mode, setMode] = useState<EditorTabMode>('builder');
  const [markdownDraft, setMarkdownDraft] = useState<string>(() =>
    serializeRoadmapToMarkdown(initialSections)
  );
  const [newTopicDraftBySection, setNewTopicDraftBySection] = useState<Record<string, string>>({});
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const markdownTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [scrollToLineRequest, setScrollToLineRequest] = useState<ScrollToLineRequest | null>(null);
  const [changesScrollNonce, setChangesScrollNonce] = useState(0);
  const [prevModeBeforeChanges, setPrevModeBeforeChanges] = useState<'builder' | 'markdown'>('markdown');

  // Drag-and-drop state
  const [dragSectionId, setDragSectionId] = useState<string | null>(null);
  const [dragTopicInfo, setDragTopicInfo] = useState<{
    sectionId: string;
    topicId: string;
  } | null>(null);

  const sectionInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const topicAddInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const parsedMarkdown = useMemo(
    () => parseRoadmapMarkdown(markdownDraft),
    [markdownDraft]
  );

  const baselineMarkdown = useMemo(
    () => serializeRoadmapToMarkdown(baseSectionsRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- frozen baseline updated only via commitBaseline on confirmed save
    [category.slug]
  );

  const effectiveDraftForDiff = useMemo(() => {
    if (mode === 'markdown' || (mode === 'changes' && prevModeBeforeChanges === 'markdown')) {
      return markdownDraft;
    }
    return serializeRoadmapToMarkdown(sections);
  }, [mode, prevModeBeforeChanges, markdownDraft, sections]);

  const neuralDiff = useNeuralDiff({
    initialBaseline: baselineMarkdown,
    draft: effectiveDraftForDiff,
    hasBaseline: initialSections.length > 0,
    sessionKey: category.slug,
    lineKeyNormalizer: normalizeRoadmapLineForDiff,
  });

  const navigateRoadmapChange = useCallback(
    (dir: 'prev' | 'next') => {
      const group =
        dir === 'prev' ? neuralDiff.goToPreviousChange() : neuralDiff.goToNextChange();
      if (!group) return;
      setScrollToLineRequest((prev) => ({
        lineIndex: group.startDraftLine,
        changeGroupId: group.id,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
      setChangesScrollNonce((n) => n + 1);
    },
    [neuralDiff]
  );

  // Effective sections depending on active mode
  const getEffectiveSections = useCallback((): {
    sections: RoadmapSection[] | null;
    error: string | null;
  } => {
    const usingMarkdownSource =
      mode === 'markdown' || (mode === 'changes' && prevModeBeforeChanges === 'markdown');
    if (usingMarkdownSource) {
      if (!markdownDraft.trim()) {
        return {
          sections: [],
          error: null,
        };
      }
      if (!parsedMarkdown.isValid) {
        return {
          sections: null,
          error:
            parsedMarkdown.errors[0]?.message ||
            'Please fix the Markdown syntax before saving.',
        };
      }
      return {
        sections: reconcileMarkdownEditsWithExisting(sections, parsedMarkdown.sections),
        error: null,
      };
    }

    // Validate structured sections
    const cleaned: RoadmapSection[] = [];
    for (let sIdx = 0; sIdx < sections.length; sIdx++) {
      const sec = sections[sIdx];
      const secTitle = normalizeRoadmapTitle(sec.title);
      if (!secTitle) {
        return {
          sections: null,
          error: `Section ${sIdx + 1} needs a title.`,
        };
      }
      const seenTopicKeys = new Set<string>();
      const cleanedTopics: RoadmapTopic[] = [];
      for (const topic of sec.topics) {
        const topicTitle = normalizeRoadmapTitle(topic.title);
        if (!topicTitle) {
          return {
            sections: null,
            error: `A topic in "${secTitle}" has an empty title.`,
          };
        }
        const key = getRoadmapTitleKey(topicTitle);
        if (seenTopicKeys.has(key)) {
          return {
            sections: null,
            error: `Duplicate topic "${topicTitle}" in section "${secTitle}".`,
          };
        }
        seenTopicKeys.add(key);
        cleanedTopics.push({
          ...topic,
          title: topicTitle,
        });
      }
      cleaned.push({
        id: sec.id,
        title: secTitle,
        topics: cleanedTopics,
      });
    }

    return { sections: cleaned, error: null };
  }, [mode, prevModeBeforeChanges, markdownDraft, parsedMarkdown, sections]);

  const isDirty = useMemo(() => {
    if (mode === 'markdown') {
      return markdownDraft.trim() !== serializeRoadmapToMarkdown(baseSectionsRef.current).trim();
    }
    return JSON.stringify(sections) !== JSON.stringify(baseSectionsRef.current);
  }, [mode, markdownDraft, sections]);

  const handleRequestClose = useCallback(() => {
    if (isSaving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
    } else {
      onClose();
    }
  }, [isDirty, isSaving, onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (pendingDelete) {
          setPendingDelete(null);
        } else if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else {
          handleRequestClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [pendingDelete, showDiscardConfirm, handleRequestClose]);

  const switchMode = (nextMode: EditorTabMode) => {
    setValidationError(null);
    const wasMarkdownSource =
      mode === 'markdown' || (mode === 'changes' && prevModeBeforeChanges === 'markdown');

    if (nextMode === 'changes') {
      if (mode === 'builder' || mode === 'preview') {
        setPrevModeBeforeChanges('builder');
        setMarkdownDraft(serializeRoadmapToMarkdown(sections));
      } else if (mode === 'markdown') {
        setPrevModeBeforeChanges('markdown');
      }
      setMode('changes');
      return;
    }

    if (wasMarkdownSource && nextMode !== 'markdown') {
      if (markdownDraft.trim() && !parsedMarkdown.isValid) {
        setValidationError(
          parsedMarkdown.errors[0]?.message ||
            'Fix Markdown errors before switching views.'
        );
        return;
      }
      const reconciled = markdownDraft.trim()
        ? reconcileMarkdownEditsWithExisting(sections, parsedMarkdown.sections)
        : [];
      setSections(reconciled);
    } else if (!wasMarkdownSource && nextMode === 'markdown') {
      setMarkdownDraft(serializeRoadmapToMarkdown(sections));
    }
    setMode(nextMode);
  };

  // Section mutations
  const handleAddSection = () => {
    setValidationError(null);
    const newId = generateRandomUUID();
    const nextNumber = sections.length + 1;
    setSections((prev) => [
      ...prev,
      { id: newId, title: `Section ${nextNumber}`, topics: [] },
    ]);
    window.setTimeout(() => {
      const input = sectionInputRefs.current.get(newId);
      input?.focus();
      input?.select();
    }, 20);
  };

  const handleRenameSection = (sectionId: string, title: string) => {
    setValidationError(null);
    setSections((prev) =>
      prev.map((sec) => (sec.id === sectionId ? { ...sec, title } : sec))
    );
  };

  const handleMoveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    setSections((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleReorderSectionsById = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    setSections((prev) => {
      const sourceIdx = prev.findIndex((s) => s.id === sourceId);
      const targetIdx = prev.findIndex((s) => s.id === targetId);
      if (sourceIdx === -1 || targetIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(sourceIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleRequestDeleteSection = (section: RoadmapSection) => {
    const linkedCount = section.topics.filter((t) => Boolean(t.noteId)).length;
    const existsInSaved = baseSectionsRef.current.some((s) => s.id === section.id);
    if (section.topics.length > 0 || existsInSaved) {
      setPendingDelete({
        kind: 'section',
        sectionId: section.id,
        title: section.title || 'Untitled Section',
        linkedCount,
      });
      return;
    }
    setSections((prev) => prev.filter((s) => s.id !== section.id));
  };

  // Topic mutations
  const handleAddTopic = (sectionId: string) => {
    setValidationError(null);
    const raw = newTopicDraftBySection[sectionId] ?? '';
    const title = normalizeRoadmapTitle(raw);
    if (!title) return;

    const section = sections.find((s) => s.id === sectionId);
    if (section) {
      const key = getRoadmapTitleKey(title);
      if (section.topics.some((t) => getRoadmapTitleKey(t.title) === key)) {
        setValidationError(`"${title}" already exists in "${section.title}".`);
        return;
      }
    }

    const newTopic: RoadmapTopic = {
      id: generateRandomUUID(),
      title,
      completed: false,
    };

    setSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId ? { ...sec, topics: [...sec.topics, newTopic] } : sec
      )
    );
    setNewTopicDraftBySection((prev) => ({ ...prev, [sectionId]: '' }));
    window.setTimeout(() => {
      topicAddInputRefs.current.get(sectionId)?.focus();
    }, 10);
  };

  const handleRenameTopic = (sectionId: string, topicId: string, title: string) => {
    setValidationError(null);
    setSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              topics: sec.topics.map((t) => (t.id === topicId ? { ...t, title } : t)),
            }
          : sec
      )
    );
  };

  const handleMoveTopicWithinSection = (
    sectionId: string,
    topicIndex: number,
    direction: -1 | 1
  ) => {
    setSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        const target = topicIndex + direction;
        if (target < 0 || target >= sec.topics.length) return sec;
        const nextTopics = [...sec.topics];
        const [moved] = nextTopics.splice(topicIndex, 1);
        nextTopics.splice(target, 0, moved);
        return { ...sec, topics: nextTopics };
      })
    );
  };

  const handleMoveTopicBetweenSections = (
    fromSectionId: string,
    topicId: string,
    toSectionId: string,
    targetIndex?: number
  ) => {
    if (fromSectionId === toSectionId) return;
    setValidationError(null);

    const fromSec = sections.find((s) => s.id === fromSectionId);
    const toSec = sections.find((s) => s.id === toSectionId);
    const topic = fromSec?.topics.find((t) => t.id === topicId);
    if (!fromSec || !toSec || !topic) return;

    const topicKey = getRoadmapTitleKey(topic.title);
    if (toSec.topics.some((t) => getRoadmapTitleKey(t.title) === topicKey)) {
      setValidationError(
        `Cannot move "${topic.title}" — a topic with that name already exists in "${toSec.title}".`
      );
      return;
    }

    setSections((prev) =>
      prev.map((sec) => {
        if (sec.id === fromSectionId) {
          return { ...sec, topics: sec.topics.filter((t) => t.id !== topicId) };
        }
        if (sec.id === toSectionId) {
          const nextTopics = [...sec.topics];
          if (
            targetIndex !== undefined &&
            targetIndex >= 0 &&
            targetIndex <= nextTopics.length
          ) {
            nextTopics.splice(targetIndex, 0, topic);
          } else {
            nextTopics.push(topic);
          }
          return { ...sec, topics: nextTopics };
        }
        return sec;
      })
    );
  };

  const handleReorderTopicsById = (
    targetSectionId: string,
    targetTopicId: string
  ) => {
    if (!dragTopicInfo) return;
    if (
      dragTopicInfo.sectionId === targetSectionId &&
      dragTopicInfo.topicId === targetTopicId
    ) {
      return;
    }

    if (dragTopicInfo.sectionId === targetSectionId) {
      setSections((prev) =>
        prev.map((sec) => {
          if (sec.id !== targetSectionId) return sec;
          const fromIdx = sec.topics.findIndex((t) => t.id === dragTopicInfo.topicId);
          const toIdx = sec.topics.findIndex((t) => t.id === targetTopicId);
          if (fromIdx === -1 || toIdx === -1) return sec;
          const nextTopics = [...sec.topics];
          const [moved] = nextTopics.splice(fromIdx, 1);
          nextTopics.splice(toIdx, 0, moved);
          return { ...sec, topics: nextTopics };
        })
      );
    } else {
      const targetSec = sections.find((s) => s.id === targetSectionId);
      const toIdx = targetSec?.topics.findIndex((t) => t.id === targetTopicId) ?? -1;
      handleMoveTopicBetweenSections(
        dragTopicInfo.sectionId,
        dragTopicInfo.topicId,
        targetSectionId,
        toIdx >= 0 ? toIdx : undefined
      );
    }
  };

  const handleRequestDeleteTopic = (sectionId: string, topic: RoadmapTopic) => {
    if (topic.noteId) {
      setPendingDelete({
        kind: 'topic',
        sectionId,
        topicId: topic.id,
        title: topic.title,
        linkedCount: 1,
      });
      return;
    }
    setSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? { ...sec, topics: sec.topics.filter((t) => t.id !== topic.id) }
          : sec
      )
    );
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === 'section') {
      setSections((prev) => prev.filter((s) => s.id !== pendingDelete.sectionId));
    } else if (pendingDelete.topicId) {
      setSections((prev) =>
        prev.map((sec) =>
          sec.id === pendingDelete.sectionId
            ? {
                ...sec,
                topics: sec.topics.filter((t) => t.id !== pendingDelete.topicId),
              }
            : sec
        )
      );
    }
    setPendingDelete(null);
  };

  const handleSave = async () => {
    if (isSaving) return;
    const { sections: resolved, error } = getEffectiveSections();
    if (!resolved || error) {
      setValidationError(error || 'Please resolve validation errors before saving.');
      return;
    }

    setIsSaving(true);
    setValidationError(null);
    try {
      const res = await onSave(resolved, baseSectionsRef.current);
      if (res.ok) {
        baseSectionsRef.current = cloneRoadmapSections(resolved);
        neuralDiff.commitBaseline(serializeRoadmapToMarkdown(resolved));
        onClose();
      } else {
        setValidationError(res.errorMessage || 'Failed to save roadmap.');
      }
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'An unexpected error occurred while saving.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const previewSections = useMemo(() => {
    if (mode === 'markdown') {
      return parsedMarkdown.sections;
    }
    return sections;
  }, [mode, parsedMarkdown.sections, sections]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/60 p-2 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="roadmap-editor-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleRequestClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.16 }}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lift"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
            >
              <Route className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="roadmap-editor-modal-title"
                className="truncate text-sm font-bold text-ink sm:text-base"
              >
                Edit Neural Roadmap · {category.title}
              </h2>
              <p className="truncate text-xs text-muted">
                Organize sections, reorder topics, or bulk-edit as Markdown.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Roadmap editor modes"
              className="flex items-center rounded-lg border border-line bg-canvas p-0.5 text-xs font-medium"
            >
              {(
                [
                  { id: 'builder', label: 'Builder', Icon: ListChecks },
                  { id: 'markdown', label: 'Markdown', Icon: FileCode2 },
                  { id: 'preview', label: 'Preview', Icon: Eye },
                  { id: 'changes', label: 'Changes', Icon: GitCompareArrows },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = mode === id;
                const badgeCount =
                  id === 'changes' && neuralDiff.hasBaseline
                    ? neuralDiff.summary.totalChangeGroups
                    : 0;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`roadmap-tab-${id}`}
                    onClick={() => switchMode(id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
                      active
                        ? 'bg-surface text-ink shadow-xs font-semibold'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{label}</span>
                    {badgeCount > 0 && (
                      <span className="rounded-full bg-accent/15 px-1.5 font-mono text-[10px] font-bold text-accent">
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSaving}
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
              aria-label="Close roadmap editor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Inline Validation / Error Banner */}
        {validationError && (
          <div
            role="alert"
            className="flex items-center gap-2 border-b border-danger/20 bg-danger/10 px-4 py-2.5 text-xs text-danger sm:px-6"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{validationError}</span>
            <button
              type="button"
              onClick={() => setValidationError(null)}
              className="rounded p-0.5 hover:bg-danger/15"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Destructive Confirmation Banner */}
        {pendingDelete && (
          <div
            role="alertdialog"
            aria-label="Confirm deletion"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:px-6"
          >
            <div className="flex items-start gap-2 text-ink">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Delete {pendingDelete.kind === 'section' ? 'section' : 'topic'} &ldquo;
                  {pendingDelete.title}&rdquo;?
                </p>
                {pendingDelete.linkedCount > 0 && (
                  <p className="mt-0.5 text-muted">
                    {pendingDelete.linkedCount === 1
                      ? 'Only the roadmap link will be removed. The linked note itself will not be deleted.'
                      : `Only the ${pendingDelete.linkedCount} roadmap links will be removed. The actual notes will not be deleted.`}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-lg border border-line bg-surface px-3 py-1 font-semibold text-ink hover:bg-surface-2"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-lg bg-danger px-3 py-1 font-semibold text-white hover:bg-danger/90"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {/* Discard Unsaved Changes Confirmation */}
        {showDiscardConfirm && (
          <div
            role="alertdialog"
            aria-label="Discard unsaved changes"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:px-6"
          >
            <span className="font-medium text-ink">
              You have unsaved roadmap edits. Discard changes and close?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDiscardConfirm(false)}
                className="rounded-lg border border-line bg-surface px-3 py-1 font-semibold text-ink hover:bg-surface-2"
              >
                Continue Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-danger px-3 py-1 font-semibold text-white hover:bg-danger/90"
              >
                Discard Changes
              </button>
            </div>
          </div>
        )}

        {/* Main Editor Body */}
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {mode === 'builder' && (
            <div className="space-y-4">
              {sections.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-canvas/50 p-8 text-center">
                  <p className="text-sm font-semibold text-ink">No sections yet</p>
                  <p className="mt-1 text-xs text-muted">
                    Add your first learning section or switch to Markdown mode to paste a checklist.
                  </p>
                  <button
                    type="button"
                    onClick={handleAddSection}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft"
                    style={{ backgroundColor: category.accent }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Section
                  </button>
                </div>
              ) : (
                sections.map((section, sIdx) => (
                  <div
                    key={section.id}
                    draggable
                    onDragStart={(e) => {
                      if (dragTopicInfo) return;
                      setDragSectionId(section.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (dragSectionId && dragSectionId !== section.id) {
                        e.preventDefault();
                      } else if (dragTopicInfo && section.topics.length === 0) {
                        e.preventDefault();
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragSectionId && dragSectionId !== section.id) {
                        handleReorderSectionsById(dragSectionId, section.id);
                        setDragSectionId(null);
                      } else if (dragTopicInfo && section.topics.length === 0) {
                        handleMoveTopicBetweenSections(
                          dragTopicInfo.sectionId,
                          dragTopicInfo.topicId,
                          section.id,
                          0
                        );
                        setDragTopicInfo(null);
                      }
                    }}
                    onDragEnd={() => setDragSectionId(null)}
                    className={`rounded-2xl border border-line bg-canvas/50 p-3.5 transition sm:p-4 ${
                      dragSectionId === section.id ? 'opacity-60' : ''
                    }`}
                  >
                    {/* Section Header Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="hidden cursor-grab text-muted hover:text-ink sm:inline-flex"
                        title="Drag to reorder section"
                        aria-hidden="true"
                      >
                        <GripVertical className="h-4 w-4" />
                      </span>
                      <span className="font-mono text-xs font-bold text-muted">
                        {String(sIdx + 1).padStart(2, '0')}.
                      </span>
                      <input
                        ref={(el) => {
                          if (el) sectionInputRefs.current.set(section.id, el);
                          else sectionInputRefs.current.delete(section.id);
                        }}
                        type="text"
                        value={section.title}
                        onChange={(e) => handleRenameSection(section.id, e.target.value)}
                        placeholder="Section title"
                        aria-label={`Section ${sIdx + 1} title`}
                        className="min-w-[160px] flex-1 rounded-lg border border-transparent bg-surface px-2.5 py-1.5 text-sm font-bold text-ink outline-none transition focus:border-accent"
                      />

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveSection(sIdx, -1)}
                          disabled={sIdx === 0}
                          className="rounded-lg border border-line bg-surface p-1.5 text-muted transition hover:text-ink disabled:opacity-35"
                          aria-label={`Move section ${section.title} up`}
                          title="Move section up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveSection(sIdx, 1)}
                          disabled={sIdx === sections.length - 1}
                          className="rounded-lg border border-line bg-surface p-1.5 text-muted transition hover:text-ink disabled:opacity-35"
                          aria-label={`Move section ${section.title} down`}
                          title="Move section down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRequestDeleteSection(section)}
                          className="rounded-lg border border-line bg-surface p-1.5 text-muted transition hover:border-danger/40 hover:text-danger"
                          aria-label={`Delete section ${section.title}`}
                          title="Delete section"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Topics inside Section */}
                    <div className="mt-3 space-y-2 pl-1 sm:pl-6">
                      {section.topics.map((topic, tIdx) => (
                        <div
                          key={topic.id}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            setDragTopicInfo({ sectionId: section.id, topicId: topic.id });
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            if (dragTopicInfo) {
                              e.preventDefault();
                              e.stopPropagation();
                            }
                          }}
                          onDrop={(e) => {
                            if (dragTopicInfo) {
                              e.preventDefault();
                              e.stopPropagation();
                              handleReorderTopicsById(section.id, topic.id);
                              setDragTopicInfo(null);
                            }
                          }}
                          onDragEnd={() => setDragTopicInfo(null)}
                          className={`flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-2 transition ${
                            dragTopicInfo?.topicId === topic.id ? 'opacity-60' : ''
                          }`}
                        >
                          <span
                            className="hidden cursor-grab text-muted hover:text-ink sm:inline-flex"
                            title="Drag to reorder or move topic"
                            aria-hidden="true"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>

                          {topic.completed ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-emerald-500"
                              aria-label="Completed"
                            />
                          ) : (
                            <Circle
                              className="h-4 w-4 shrink-0 text-muted"
                              aria-label="Incomplete"
                            />
                          )}

                          <input
                            type="text"
                            value={topic.title}
                            onChange={(e) =>
                              handleRenameTopic(section.id, topic.id, e.target.value)
                            }
                            placeholder="Topic title"
                            aria-label={`Topic ${tIdx + 1} in ${section.title}`}
                            className="min-w-[140px] flex-1 bg-transparent text-xs font-medium text-ink outline-none sm:text-sm"
                          />

                          {topic.noteId && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted"
                              title="Linked to a note"
                            >
                              <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                              Linked
                            </span>
                          )}

                          <div className="flex items-center gap-1">
                            {sections.length > 1 && (
                              <select
                                value={section.id}
                                onChange={(e) =>
                                  handleMoveTopicBetweenSections(
                                    section.id,
                                    topic.id,
                                    e.target.value
                                  )
                                }
                                aria-label={`Move ${topic.title} to another section`}
                                title="Move to section"
                                className="max-w-[130px] rounded-lg border border-line bg-canvas px-2 py-1 text-[11px] text-muted outline-none focus:border-accent"
                              >
                                {sections.map((sOpt, optIdx) => (
                                  <option key={sOpt.id} value={sOpt.id}>
                                    {String(optIdx + 1).padStart(2, '0')}.{' '}
                                    {sOpt.title || 'Untitled'}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleMoveTopicWithinSection(section.id, tIdx, -1)
                              }
                              disabled={tIdx === 0}
                              className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-35"
                              aria-label={`Move topic ${topic.title} up`}
                              title="Move topic up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleMoveTopicWithinSection(section.id, tIdx, 1)
                              }
                              disabled={tIdx === section.topics.length - 1}
                              className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-35"
                              aria-label={`Move topic ${topic.title} down`}
                              title="Move topic down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDeleteTopic(section.id, topic)}
                              className="rounded-lg p-1 text-muted hover:bg-danger/10 hover:text-danger"
                              aria-label={`Delete topic ${topic.title}`}
                              title="Delete topic"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {/* Add Topic Input Row */}
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          ref={(el) => {
                            if (el) topicAddInputRefs.current.set(section.id, el);
                            else topicAddInputRefs.current.delete(section.id);
                          }}
                          type="text"
                          value={newTopicDraftBySection[section.id] ?? ''}
                          onChange={(e) =>
                            setNewTopicDraftBySection((prev) => ({
                              ...prev,
                              [section.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTopic(section.id);
                            }
                          }}
                          placeholder="Add a topic and press Enter..."
                          aria-label={`Add topic to ${section.title}`}
                          className="flex-1 rounded-xl border border-dashed border-line bg-surface/70 px-3 py-1.5 text-xs text-ink outline-none transition placeholder:text-muted focus:border-accent"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddTopic(section.id)}
                          disabled={!(newTopicDraftBySection[section.id] ?? '').trim()}
                          className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-2 disabled:opacity-45"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Add Topic
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}

              {sections.length > 0 && (
                <button
                  type="button"
                  onClick={handleAddSection}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-canvas/40 py-3 text-xs font-semibold text-muted transition hover:border-accent/50 hover:text-ink"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Section
                </button>
              )}
            </div>
          )}

          {mode === 'markdown' && (
            <div className="flex h-full min-h-[360px] flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  Bulk edit your roadmap in standard Markdown. Matching topic names preserve existing IDs, linked notes, and timestamps.
                </span>
                <span className="font-mono tabular-nums">
                  {parsedMarkdown.stats.sectionCount} sections ·{' '}
                  {parsedMarkdown.stats.topicCount} topics
                </span>
              </div>
              {parsedMarkdown.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  {parsedMarkdown.warnings[0].message}
                  {parsedMarkdown.warnings.length > 1 &&
                    ` (+${parsedMarkdown.warnings.length - 1} more)`}
                </div>
              )}
              {neuralDiff.hasBaseline && (
                <div className="overflow-hidden rounded-xl border border-line">
                  <NeuralDiffToolbar
                    hasBaseline={neuralDiff.hasBaseline}
                    summary={neuralDiff.summary}
                    highlightEnabled={neuralDiff.highlightEnabled}
                    onToggleHighlight={neuralDiff.toggleHighlight}
                    activeChangeIndex={neuralDiff.activeChangeIndex}
                    onPreviousChange={() => navigateRoadmapChange('prev')}
                    onNextChange={() => navigateRoadmapChange('next')}
                    onOpenChangesView={() => switchMode('changes')}
                    className="border-b-0"
                  />
                </div>
              )}
              <NeuralDiffEditorSurface
                textareaRef={markdownTextareaRef}
                value={markdownDraft}
                onChange={(nextValue) => {
                  setMarkdownDraft(nextValue);
                  setValidationError(null);
                }}
                diff={neuralDiff.diff}
                highlightEnabled={neuralDiff.highlightEnabled}
                activeChangeGroupId={
                  neuralDiff.changeGroups[neuralDiff.activeChangeIndex]?.id ?? null
                }
                scrollToLineRequest={scrollToLineRequest}
                ariaLabel="Bulk Markdown roadmap editor"
                placeholder={`## 1. Fundamentals\n\n- [ ] First Topic\n- [ ] Second Topic`}
                minHeightClass="min-h-[320px]"
                textSizeClass="text-xs leading-relaxed sm:text-[13px]"
                dataTestId="roadmap-markdown-diff-surface"
              />
            </div>
          )}

          {mode === 'changes' && (
            <div className="h-[460px] min-h-[360px]">
              <NeuralDiffView
                diff={neuralDiff.diff}
                activeChangeIndex={neuralDiff.activeChangeIndex}
                onPreviousChange={() => navigateRoadmapChange('prev')}
                onNextChange={() => navigateRoadmapChange('next')}
                scrollNonce={changesScrollNonce}
                originalLabel="Saved Roadmap Markdown"
                updatedLabel="Updated Roadmap Markdown"
              />
            </div>
          )}

          {mode === 'preview' && (
            <div className="space-y-3">
              {neuralDiff.hasBaseline && (
                <div className="overflow-hidden rounded-xl border border-line">
                  <NeuralDiffToolbar
                    hasBaseline={neuralDiff.hasBaseline}
                    summary={neuralDiff.summary}
                    highlightEnabled={neuralDiff.highlightEnabled}
                    onToggleHighlight={neuralDiff.toggleHighlight}
                    activeChangeIndex={neuralDiff.activeChangeIndex}
                    onPreviousChange={() => navigateRoadmapChange('prev')}
                    onNextChange={() => navigateRoadmapChange('next')}
                    onOpenChangesView={() => switchMode('changes')}
                    className="border-b-0"
                  />
                </div>
              )}
              {previewSections.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">
                  No sections or topics to preview yet.
                </p>
              ) : (
                previewSections.map((section, sIdx) => {
                  const doneCount = section.topics.filter((t) => t.completed).length;
                  const baseSection = baseSectionsRef.current.find(
                    (b) =>
                      b.id === section.id ||
                      getRoadmapTitleKey(b.title) === getRoadmapTitleKey(section.title)
                  );
                  const isSectionAdded = neuralDiff.isHighlightingActive && !baseSection;
                  const isSectionTitleModified =
                    neuralDiff.isHighlightingActive &&
                    Boolean(baseSection) &&
                    baseSection!.title !== section.title;

                  return (
                    <div
                      key={section.id}
                      data-nd-status={
                        isSectionAdded
                          ? 'added'
                          : isSectionTitleModified
                            ? 'modified'
                            : undefined
                      }
                      style={
                        isSectionAdded
                          ? {
                              backgroundColor: 'rgb(var(--nd-added-bg))',
                              boxShadow: 'inset 3px 0 0 rgb(var(--nd-added-gutter))',
                            }
                          : isSectionTitleModified
                            ? {
                                backgroundColor: 'rgb(var(--nd-modified-bg))',
                                boxShadow: 'inset 3px 0 0 rgb(var(--nd-modified-gutter))',
                              }
                            : undefined
                      }
                      className="rounded-2xl border border-line bg-canvas/50 p-4"
                    >
                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-ink">
                          <span className="mr-1.5 font-mono text-muted">
                            {String(sIdx + 1).padStart(2, '0')}.
                          </span>
                          {section.title}
                        </h3>
                        <span className="font-mono text-xs text-muted">
                          {doneCount}/{section.topics.length} completed
                        </span>
                      </div>
                      <ul className="space-y-1.5">
                        {section.topics.map((topic) => {
                          const baseTopic = baseSection?.topics.find(
                            (bt) =>
                              bt.id === topic.id ||
                              getRoadmapTitleKey(bt.title) === getRoadmapTitleKey(topic.title)
                          );
                          const isTopicAdded =
                            neuralDiff.isHighlightingActive && !baseTopic && !isSectionAdded;
                          const isTopicModified =
                            neuralDiff.isHighlightingActive &&
                            Boolean(baseTopic) &&
                            (baseTopic!.title !== topic.title ||
                              baseTopic!.completed !== topic.completed);

                          return (
                            <li
                              key={topic.id}
                              data-nd-status={
                                isTopicAdded
                                  ? 'added'
                                  : isTopicModified
                                    ? 'modified'
                                    : undefined
                              }
                              style={
                                isTopicAdded
                                  ? {
                                      backgroundColor: 'rgb(var(--nd-added-bg))',
                                      borderLeft: '2px solid rgb(var(--nd-added-gutter))',
                                    }
                                  : isTopicModified
                                    ? {
                                        backgroundColor: 'rgb(var(--nd-modified-bg))',
                                        borderLeft: '2px solid rgb(var(--nd-modified-gutter))',
                                      }
                                    : undefined
                              }
                              className={`flex items-center gap-2 rounded-md text-xs text-ink sm:text-sm ${
                                isTopicAdded || isTopicModified ? 'px-2 py-0.5' : ''
                              }`}
                            >
                              {topic.completed ? (
                                <CheckCircle2
                                  className="h-4 w-4 shrink-0 text-emerald-500"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Circle
                                  className="h-4 w-4 shrink-0 text-muted"
                                  aria-hidden="true"
                                />
                              )}
                              <span className={topic.completed ? 'text-muted' : 'text-ink'}>
                                {topic.title}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-canvas/40 px-4 py-3.5 sm:px-6">
          <span className="text-xs text-muted">
            {isDirty ? 'Unsaved changes' : 'All changes saved'}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSaving}
              className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: category.accent }}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {isSaving ? 'Saving…' : 'Save Roadmap'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
