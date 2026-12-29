import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useCallback, Component, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Eye,
  Columns,
  Code2,
  Sparkles,
  Info,
  AlertCircle,
  Check,
  Tag,
  FileText,
  Clock,
  Layers,
  Table,
  Cpu,
  ChevronDown,
  ChevronUp,
  Link2,
  Link2Off,
  Pencil,
  PanelTop,
  Undo2,
  Redo2,
  GitCompareArrows,
  ExternalLink,
  MessagesSquare,
  Heading2,
  Heading3,
  Bold,
  Code,
  List,
  GripVertical,
} from 'lucide-react';
import { useCategories } from '@/context/CategoryContext';
import { inferReferenceResourceType } from '@/lib/neuralReferences';
import { useNotes } from '@/context/NotesContext';
import { useNeuralDiff } from '@/hooks/useNeuralDiff';
import { useNeuralFind } from '@/hooks/useNeuralFind';
import { useScrollSync } from '@/hooks/useScrollSync';
import {
  clampSplitRatio,
  computeCaretLineColumn,
  DEFAULT_SPLIT_RATIO,
  isInteractivePreviewTarget,
  resolveJumpToSourceTarget,
  stepSplitRatio,
  type JumpToSourceTarget,
} from '@/lib/neuralFind';
import { NeuralFindBar } from '@/components/notes/NeuralFindBar';
import { PreviewScrollNav } from '@/components/notes/PreviewScrollNav';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import {
  NeuralDiffEditorSurface,
  NeuralDiffToolbar,
  NeuralDiffView,
  type ScrollToLineRequest,
} from '@/components/neuralDiff';
import { computeNeuralDiff } from '@/lib/neuralDiff';
import { NoteBody } from '@/components/content/NoteBody';
import { NoteLinkSelectorModal } from '@/components/notes/NoteLinkSelectorModal';
import { NeuralTabsModal, type ConfigurableTabItem } from '@/components/notes/NeuralTabsModal';
import { NeuralInterviewModal } from '@/components/notes/NeuralInterviewModal';
import { NeuralChallengesEditor } from '@/components/notes/NeuralChallengesEditor';
import { NeuralChallengesSection } from '@/components/notes/NeuralChallengesSection';
import { SubcategoryCombobox } from '@/components/notes/SubcategoryCombobox';
import { CategoryDropdown } from '@/components/ui/CategoryDropdown';
import {
  getSubcategoryKey,
  getSubcategorySuggestions,
  normalizeSubcategory,
  resolveSubcategoryLabel,
} from '@/lib/classification';
import {
  estimateReadingTime,
  generateSlug,
  resolveNoteMarkdownContent,
  toPlainText,
  countCodeExamples,
  extractHeadings,
} from '@/lib/noteUtils';
import {
  areNeuralIQEqual,
  getDraftNeuralIQ,
  normalizeNeuralIQ,
  normalizePracticeProblems,
  parseLeetCodeUrl,
  parsePositiveProblemNumber,
  isValidChallengeDifficulty,
  validateNeuralChallengeDrafts,
  type NeuralChallengeDraft,
} from '@/lib/neuralChallenges';
import {
  extractNoteLinksFromMarkdown,
  formatNoteLinkTag,
  removeNoteLinkInMarkdown,
  replaceNoteLinkInMarkdown,
} from '@/lib/neuralLinks';
import {
  extractNeuralTabsFromMarkdown,
  formatNeuralTabsMarkdown,
  removeNeuralTabsInMarkdown,
  replaceNeuralTabsInMarkdown,
} from '@/lib/neuralTabs';
import {
  extractNeuralInterviewFromMarkdown,
  formatNeuralInterviewMarkdown,
  removeNeuralInterviewInMarkdown,
  replaceNeuralInterviewInMarkdown,
} from '@/lib/neuralInterview';
import type { NeuralInterviewQuestion } from '@/types/structuredContent';
import {
  applyMarkdownFormat,
  commitEditorChange,
  createEditorHistory,
  insertMarkdownSnippet,
  recordTypingChange,
  redoEditorHistory,
  undoEditorHistory,
  type EditorHistoryState,
  type MarkdownFormatAction,
} from '@/lib/editorHistory';
import type { NeuralChallenge, Note, NoteMeta } from '@/types/content';

export interface NoteEditorInitialValues {
  title?: string;
  category?: string;
  subcategory?: string;
}

interface NoteEditorModalProps {
  open: boolean;
  onClose: () => void;
  noteToEdit?: Note | null;
  initialValues?: NoteEditorInitialValues;
  navigateOnSuccess?: boolean;
  onSuccess?: (note: Note) => void | Promise<void>;
}

type ViewMode = 'split' | 'edit' | 'preview' | 'changes';

/**
 * Isolates preview rendering errors so the editor, save, and discard remain fully functional.
 */
interface PreviewErrorBoundaryProps {
  children: ReactNode;
}

interface PreviewErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class PreviewErrorBoundary extends Component<
  PreviewErrorBoundaryProps,
  PreviewErrorBoundaryState
> {
  constructor(props: PreviewErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): PreviewErrorBoundaryState {
    return { hasError: true, errorMessage: error.message };
  }

  componentDidCatch(error: Error) {
    logDiagnostic('warn', 'NOTE_PREVIEW_RENDER_FAILED', 'Note preview rendering encountered an error.', {
      err: error,
      meta: { resourceType: 'preview', operation: 'render', errorCategory: 'RENDER_ERROR' },
      devOnly: true,
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-ink">
          <div className="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Preview temporarily unavailable</span>
          </div>
          <p className="mt-2 text-xs text-muted">
            The preview encountered an error while parsing components. You can continue editing, save your note, or discard changes.
          </p>
          <p className="mt-2 rounded bg-surface p-2 font-mono text-[11px] text-danger border border-line">
            {this.state.errorMessage}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

const SNIPPET_TEMPLATES = [
  {
    label: 'Callout (Tip)',
    icon: Sparkles,
    snippet: `<Callout type="tip" title="Practical tip">
Write your tip explanation here.
</Callout>\n\n`,
  },
  {
    label: 'Callout (Important)',
    icon: AlertCircle,
    snippet: `<Callout type="important" title="Important notice">
Important context or requirement goes here.
</Callout>\n\n`,
  },
  {
    label: 'Key Takeaways',
    icon: Layers,
    snippet: `<KeyTakeaways title="Key Takeaways">
- Core concept or rule 1
- Key trade-off or pitfall 2
- Practical takeaway 3
</KeyTakeaways>\n\n`,
  },
  {
    label: 'Code Block',
    icon: Code2,
    snippet: `<CodeBlock
  language="typescript"
  title="example.ts"
  showLineNumbers
  code={\`function example() {\\n  return "Hello, Second Brain!";\\n}\`}
/>\n\n`,
  },
  {
    label: 'Comparison Table',
    icon: Table,
    snippet: `<ComparisonTable
  conceptA="Option A"
  conceptB="Option B"
  points={[
    { aspect: "Performance", a: "Fast and lightweight", b: "Heavier with more overhead" },
    { aspect: "Complexity", a: "Simpler mental model", b: "Steeper learning curve" }
  ]}
/>\n\n`,
  },
  {
    label: 'Data Table',
    icon: Table,
    snippet: `<DataTable
  headers={["Feature", "Status", "Notes"]}
  rows={[
    ["Architecture", "Approved", "Production ready"],
    ["Persistence", "IndexedDB", "Client-side and offline-first"]
  ]}
/>\n\n`,
  },
  {
    label: 'Formula Block',
    icon: Cpu,
    snippet: `<FormulaBlock
  formula="O(n \\\\log n)"
  description="Optimal time complexity for comparison sorts."
/>\n\n`,
  },
  {
    label: 'Flow Diagram',
    icon: Layers,
    snippet: `<FlowDiagram
  title="Flow Sequence"
  chart={\`
flowchart TD
    A[Start] --> B{Valid?}
    B -- Yes --> C[Process Note]
    B -- No --> D[Show Error]
\`}
/>\n\n`,
  },
];

export function NoteEditorModal({
  open,
  onClose,
  noteToEdit,
  initialValues,
  navigateOnSuccess = true,
  onSuccess,
}: NoteEditorModalProps) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <NoteEditorModalContent
          noteToEdit={noteToEdit}
          initialValues={initialValues}
          navigateOnSuccess={navigateOnSuccess}
          onClose={onClose}
          onSuccess={onSuccess}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}

function getInitialEditableContent(noteToEdit?: Note | null): string {
  if (!noteToEdit) {
    return '## Introduction\n\nWrite your note content here using Markdown.\n\n<Callout type="tip" title="Tip">\nYou can insert rich custom components using the toolbar above.\n</Callout>\n';
  }
  return resolveNoteMarkdownContent(noteToEdit);
}

function toInitialChallengeDrafts(noteToEdit?: Note | null): NeuralChallengeDraft[] {
  const existing = normalizePracticeProblems(noteToEdit?.practiceProblems ?? []);
  return existing.map((item, idx) => {
    const parsed = parseLeetCodeUrl(item.url);
    const isAutoGenerated = parsed.valid && item.title === parsed.generatedTitle;
    return {
      id: `existing-${idx}-${item.url}`,
      url: item.url,
      title: item.title,
      problemNumber: String(item.problemNumber),
      difficulty: item.difficulty,
      titleManuallyEdited: !isAutoGenerated,
      neuralIQ: normalizeNeuralIQ(item.neuralIQ) ?? '',
    };
  });
}

function NoteEditorModalContent({
  noteToEdit,
  initialValues,
  navigateOnSuccess = true,
  onClose,
  onSuccess,
}: {
  noteToEdit?: Note | null;
  initialValues?: NoteEditorInitialValues;
  navigateOnSuccess?: boolean;
  onClose: () => void;
  onSuccess?: (note: Note) => void | Promise<void>;
}) {
  const navigate = useNavigate();
  const { notes, getNoteById, createNote, updateNote } = useNotes();
  const { activeCategories } = useCategories();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorPaneRef = useRef<HTMLDivElement>(null);
  const previewPaneRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);
  const [scrollToLineRequest, setScrollToLineRequest] = useState<ScrollToLineRequest | null>(null);
  const [changesScrollNonce, setChangesScrollNonce] = useState(0);
  const [challengeBaselineResetNonce, setChallengeBaselineResetNonce] = useState(0);
  const pendingRestoreRef = useRef<{
    selectionStart: number;
    selectionEnd: number;
    textareaScrollTop: number;
    paneScrollTop: number;
    restoreFocus: boolean;
  } | null>(null);

  const isEditMode = !!noteToEdit;
  const isBuiltin = noteToEdit?.meta.source === 'builtin';
  const defaultTitle = noteToEdit?.meta.title || initialValues?.title || '';
  const defaultSlug =
    noteToEdit?.meta.slug ||
    (initialValues?.title ? generateSlug(initialValues.title) : '');
  const defaultCategory =
    noteToEdit?.meta.category ||
    initialValues?.category ||
    activeCategories[0]?.slug ||
    'javascript';
  const defaultSubcategory =
    noteToEdit?.meta.subcategory || initialValues?.subcategory || '';

  // Form states
  const [title, setTitle] = useState(defaultTitle);
  const [slug, setSlug] = useState(defaultSlug);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(isEditMode);
  const [description, setDescription] = useState(noteToEdit?.meta.description || '');
  const [category, setCategory] = useState(defaultCategory);
  const [subcategory, setSubcategory] = useState(defaultSubcategory);
  const [subcategoryNotice, setSubcategoryNotice] = useState<string | null>(null);
  const [tagsInput, setTagsInput] = useState(noteToEdit?.meta.tags.join(', ') || '');
  const [history, setHistory] = useState<EditorHistoryState>(() =>
    createEditorHistory(getInitialEditableContent(noteToEdit))
  );
  const content = history.present.content;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const [challengeDrafts, setChallengeDrafts] = useState<NeuralChallengeDraft[]>(() =>
    toInitialChallengeDrafts(noteToEdit)
  );
  const [showChallengeErrors, setShowChallengeErrors] = useState(false);

  // Debounced content specifically for expensive preview rendering and calculations
  const [debouncedContent, setDebouncedContent] = useState(content);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedContent(content);
    }, 250);
    return () => clearTimeout(timer);
  }, [content]);

  const desktopModeIndicatorId = useId();
  const mobileModeIndicatorId = useId();
  const shouldReduceMotion = useReducedMotion();
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [scrollSyncEnabled, setScrollSyncEnabled] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(true);
  const [splitRatio, setSplitRatio] = useState(DEFAULT_SPLIT_RATIO);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const didDragSplitRef = useRef(false);
  const lastSplitTouchTapRef = useRef(0);
  const [caretOffset, setCaretOffset] = useState(0);
  const pendingJumpRef = useRef<JumpToSourceTarget | null>(null);
  const [showSnippetsMenu, setShowSnippetsMenu] = useState(false);
  const [referencesPopoverOpen, setReferencesPopoverOpen] = useState(false);
  const referencesPopoverRef = useRef<HTMLDivElement>(null);
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [editingLinkIndex, setEditingLinkIndex] = useState<number | null>(null);
  const [linkModalInitialTarget, setLinkModalInitialTarget] = useState('');
  const [linkModalInitialLabel, setLinkModalInitialLabel] = useState('');
  const [tabsModalOpen, setTabsModalOpen] = useState(false);
  const [editingTabsIndex, setEditingTabsIndex] = useState<number | null>(null);
  const [tabsModalInitialItems, setTabsModalInitialItems] = useState<ConfigurableTabItem[] | undefined>(undefined);
  const [pendingRemoveTabsGroupIndex, setPendingRemoveTabsGroupIndex] = useState<number | null>(null);
  const [interviewModalOpen, setInterviewModalOpen] = useState(false);
  const [editingInterviewIndex, setEditingInterviewIndex] = useState<number | null>(null);
  const [interviewModalInitialQuestions, setInterviewModalInitialQuestions] = useState<NeuralInterviewQuestion[] | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Frozen session baseline so remote updates never silently overwrite active baseline/draft
  const [initialData, setInitialData] = useState(() => ({
    noteId: noteToEdit?.id ?? '__new__',
    version: noteToEdit?.meta.version,
    title: defaultTitle,
    slug: defaultSlug,
    description: noteToEdit?.meta.description || '',
    category: defaultCategory,
    subcategory: defaultSubcategory,
    tagsInput: noteToEdit?.meta.tags.join(', ') || '',
    content: getInitialEditableContent(noteToEdit),
    practiceProblems: normalizePracticeProblems(noteToEdit?.practiceProblems ?? []),
  }));

  // Reset editor session state only when switching to a different note ID
  useEffect(() => {
    const incomingId = noteToEdit?.id ?? '__new__';
    if (incomingId === initialData.noteId) return;
    const nextContent = getInitialEditableContent(noteToEdit);
    setInitialData({
      noteId: incomingId,
      version: noteToEdit?.meta.version,
      title: defaultTitle,
      slug: defaultSlug,
      description: noteToEdit?.meta.description || '',
      category: defaultCategory,
      subcategory: defaultSubcategory,
      tagsInput: noteToEdit?.meta.tags.join(', ') || '',
      content: nextContent,
      practiceProblems: normalizePracticeProblems(noteToEdit?.practiceProblems ?? []),
    });
    setTitle(defaultTitle);
    setSlug(defaultSlug);
    setSlugManuallyEdited(Boolean(noteToEdit));
    setDescription(noteToEdit?.meta.description || '');
    setCategory(defaultCategory);
    setSubcategory(defaultSubcategory);
    setTagsInput(noteToEdit?.meta.tags.join(', ') || '');
    setHistory(createEditorHistory(nextContent));
    setDebouncedContent(nextContent);
    setChallengeDrafts(toInitialChallengeDrafts(noteToEdit));
    setChallengeBaselineResetNonce((n) => n + 1);
    setScrollSyncEnabled(false);
  }, [
    noteToEdit,
    initialData.noteId,
    defaultTitle,
    defaultSlug,
    defaultCategory,
    defaultSubcategory,
  ]);

  const neuralDiff = useNeuralDiff({
    initialBaseline: initialData.content,
    draft: content,
    hasBaseline: isEditMode,
    sessionKey: initialData.noteId,
  });

  const totalLines = useMemo(() => content.split(/\r?\n/).length, [content]);
  const caretPosition = useMemo(
    () => computeCaretLineColumn(content, caretOffset),
    [content, caretOffset]
  );

  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (viewMode !== 'split') return;
      e.preventDefault();
      const container = splitContainerRef.current;
      if (!container) return;

      const startX = e.clientX;
      didDragSplitRef.current = false;
      setIsResizingSplit(true);
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.userSelect = 'none';

      const onPointerMove = (moveEvent: PointerEvent) => {
        if (Math.abs(moveEvent.clientX - startX) >= 4) {
          didDragSplitRef.current = true;
        }
        const rect = container.getBoundingClientRect();
        const availableWidth = Math.max(1, rect.width - 8);
        const nextRatio = clampSplitRatio((moveEvent.clientX - rect.left) / availableWidth);
        setSplitRatio(nextRatio);
      };

      const onPointerUp = (upEvent: PointerEvent) => {
        setIsResizingSplit(false);
        document.body.style.userSelect = prevUserSelect;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);

        if (upEvent.pointerType === 'touch' && !didDragSplitRef.current) {
          const now = Date.now();
          if (now - lastSplitTouchTapRef.current <= 320) {
            lastSplitTouchTapRef.current = 0;
            setSplitRatio(DEFAULT_SPLIT_RATIO);
          } else {
            lastSplitTouchTapRef.current = now;
          }
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    },
    [viewMode]
  );

  const scrollSync = useScrollSync({
    enabled: scrollSyncEnabled && viewMode === 'split',
    textareaRef,
    previewPaneRef,
    totalLines,
  });

  const neuralFind = useNeuralFind({
    sessionKey: initialData.noteId,
    content,
    debouncedContent,
    viewMode,
    textareaRef,
    editorPaneRef,
    previewPaneRef,
    lockProgrammaticScroll: scrollSync.lockProgrammaticScroll,
  });

  // Execute deferred Jump to Source when switching out of Live Preview mode
  useEffect(() => {
    const pending = pendingJumpRef.current;
    if (!pending) return;
    if (viewMode !== 'edit' && viewMode !== 'split') return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    pendingJumpRef.current = null;

    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      scrollSync.lockProgrammaticScroll(280);
      ta.focus({ preventScroll: true });
      try {
        ta.setSelectionRange(pending.startOffset, pending.endOffset);
      } catch {
        // Ignore if selection fails
      }
      setCaretOffset(pending.startOffset);
      const computedStyle = window.getComputedStyle(ta);
      const lh = parseFloat(computedStyle.lineHeight) || 20;
      ta.scrollTop = Math.max(0, pending.lineIndex * lh - ta.clientHeight / 3);
      if (editorPaneRef.current) {
        const paneRect = editorPaneRef.current.getBoundingClientRect();
        const taRect = ta.getBoundingClientRect();
        if (taRect.top < paneRect.top || taRect.bottom > paneRect.bottom) {
          editorPaneRef.current.scrollTop = Math.max(
            0,
            taRect.top - paneRect.top + editorPaneRef.current.scrollTop - 24
          );
        }
      }
    });
  }, [viewMode, scrollSync]);

  const handlePreviewDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isInteractivePreviewTarget(e.target)) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      const anchorEl = targetEl?.closest<HTMLElement>('[data-nf-line-start]');
      if (!anchorEl) return;

      const lineStart = Number(anchorEl.dataset.nfLineStart);
      if (Number.isNaN(lineStart)) return;
      const lineEnd = Number(anchorEl.dataset.nfLineEnd ?? lineStart);
      const selectedText =
        typeof window !== 'undefined' ? window.getSelection()?.toString() : undefined;

      const target = resolveJumpToSourceTarget(
        content,
        lineStart,
        Number.isNaN(lineEnd) ? lineStart : lineEnd,
        selectedText
      );

      scrollSync.lockProgrammaticScroll(300);

      if (viewMode === 'preview') {
        pendingJumpRef.current = target;
        const isSmallViewport =
          typeof window !== 'undefined' && window.innerWidth < 1024;
        setViewMode(isSmallViewport ? 'edit' : 'split');
        return;
      }

      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus({ preventScroll: true });
      try {
        ta.setSelectionRange(target.startOffset, target.endOffset);
      } catch {
        // Ignore if selection fails
      }
      setCaretOffset(target.startOffset);
      const computedStyle = window.getComputedStyle(ta);
      const lh = parseFloat(computedStyle.lineHeight) || 20;
      ta.scrollTop = Math.max(0, target.lineIndex * lh - ta.clientHeight / 3);
      if (editorPaneRef.current) {
        const paneRect = editorPaneRef.current.getBoundingClientRect();
        const taRect = ta.getBoundingClientRect();
        if (taRect.top < paneRect.top || taRect.bottom > paneRect.bottom) {
          editorPaneRef.current.scrollTop = Math.max(
            0,
            taRect.top - paneRect.top + editorPaneRef.current.scrollTop - 24
          );
        }
      }
    },
    [content, scrollSync, viewMode]
  );

  const previewDiffContext = useMemo(() => {
    if (!neuralDiff.isHighlightingActive) return undefined;
    const targetDiff =
      debouncedContent === content
        ? neuralDiff.diff
        : computeNeuralDiff(neuralDiff.baseline, debouncedContent, {
            hasBaseline: neuralDiff.hasBaseline,
          });
    if (!targetDiff.summary.hasChanges) return undefined;
    return {
      enabled: true,
      diff: targetDiff,
    };
  }, [
    neuralDiff.isHighlightingActive,
    neuralDiff.diff,
    neuralDiff.baseline,
    neuralDiff.hasBaseline,
    debouncedContent,
    content,
  ]);

  const navigateToChangeGroup = useCallback(
    (direction: 'prev' | 'next') => {
      const group =
        direction === 'prev'
          ? neuralDiff.goToPreviousChange()
          : neuralDiff.goToNextChange();
      if (!group) return;

      setScrollToLineRequest((prev) => ({
        lineIndex: group.startDraftLine,
        changeGroupId: group.id,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
      setChangesScrollNonce((n) => n + 1);

      if (previewPaneRef.current) {
        const previewTarget = previewPaneRef.current.querySelector<HTMLElement>(
          `[data-nd-change-group="${group.id}"]`
        );
        previewTarget?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
    [neuralDiff]
  );

  // Detect remote update while editing the same note without silently replacing baseline/draft
  const hasRemoteUpdateConflict = useMemo(() => {
    if (!isEditMode || !noteToEdit) return false;
    return getInitialEditableContent(noteToEdit) !== initialData.content;
  }, [isEditMode, noteToEdit, initialData.content]);

  const challengesDirty = useMemo(() => {
    if (challengeDrafts.length !== initialData.practiceProblems.length) {
      return true;
    }
    for (let i = 0; i < challengeDrafts.length; i++) {
      const draft = challengeDrafts[i];
      const initial = initialData.practiceProblems[i];
      const parsedUrl = parseLeetCodeUrl(draft.url);
      const normalizedDraftUrl = parsedUrl.valid ? parsedUrl.normalizedUrl : draft.url.trim();
      if (
        normalizedDraftUrl !== initial.url ||
        draft.title.trim() !== initial.title ||
        draft.problemNumber.trim() !== String(initial.problemNumber) ||
        draft.difficulty !== initial.difficulty ||
        !areNeuralIQEqual(draft.neuralIQ, initial.neuralIQ)
      ) {
        return true;
      }
    }
    return false;
  }, [challengeDrafts, initialData.practiceProblems]);

  const isDirty = useMemo(() => {
    if (!isEditMode) {
      return (
        title !== initialData.title ||
        description.trim() !== '' ||
        category !== initialData.category ||
        subcategory !== initialData.subcategory ||
        tagsInput.trim() !== '' ||
        content.trim() !== initialData.content.trim() ||
        challengesDirty
      );
    }
    return (
      title !== initialData.title ||
      slug !== initialData.slug ||
      description !== initialData.description ||
      category !== initialData.category ||
      subcategory !== initialData.subcategory ||
      tagsInput !== initialData.tagsInput ||
      content !== initialData.content ||
      challengesDirty
    );
  }, [isEditMode, title, slug, description, category, subcategory, tagsInput, content, challengesDirty, initialData]);

  // Handle window beforeunload for unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Auto-generate slug when title changes in create mode or when untouched
  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugManuallyEdited) {
      setSlug(generateSlug(val));
    }
  };

  // Safe dismiss with non-blocking confirmation dialog
  const handleSafeClose = useCallback(() => {
    if (isDirty) {
      setShowDiscardDialog(true);
    } else {
      onClose();
    }
  }, [isDirty, onClose]);

  // Restore cursor selection and scroll positions synchronously after programmatic edits/undo/redo
  useLayoutEffect(() => {
    const pending = pendingRestoreRef.current;
    if (!pending) return;
    pendingRestoreRef.current = null;

    const textarea = textareaRef.current;
    if (!textarea) return;

    if (pending.restoreFocus) {
      textarea.focus({ preventScroll: true });
    }
    textarea.setSelectionRange(pending.selectionStart, pending.selectionEnd);
    setCaretOffset(pending.selectionStart);
    textarea.scrollTop = pending.textareaScrollTop;
    if (editorPaneRef.current) {
      editorPaneRef.current.scrollTop = pending.paneScrollTop;
    }
  }, [content]);

  const captureScrollState = useCallback(
    () => ({
      textareaScrollTop: textareaRef.current?.scrollTop ?? 0,
      paneScrollTop: editorPaneRef.current?.scrollTop ?? 0,
    }),
    []
  );

  const applySnapshotEdit = useCallback(
    (
      buildSnapshot: (prevContent: string, start: number, end: number) => {
        content: string;
        selectionStart: number;
        selectionEnd: number;
      },
      restoreFocus: boolean
    ) => {
      const textarea = textareaRef.current;
      const beforeStart = textarea?.selectionStart ?? history.present.selectionStart;
      const beforeEnd = textarea?.selectionEnd ?? history.present.selectionEnd;
      const scroll = captureScrollState();

      setHistory((prev) => {
        const nextSnapshot = buildSnapshot(prev.present.content, beforeStart, beforeEnd);
        if (nextSnapshot.content === prev.present.content) return prev;
        pendingRestoreRef.current = {
          selectionStart: nextSnapshot.selectionStart,
          selectionEnd: nextSnapshot.selectionEnd,
          ...scroll,
          restoreFocus,
        };
        return commitEditorChange(prev, nextSnapshot, { start: beforeStart, end: beforeEnd });
      });
    },
    [captureScrollState, history.present.selectionStart, history.present.selectionEnd]
  );

  const commitContentTransform = useCallback(
    (transform: (prevContent: string) => string, restoreFocus = false) => {
      applySnapshotEdit((prevContent, start) => {
        const nextContent = transform(prevContent);
        const clampedPos = Math.min(start, nextContent.length);
        return {
          content: nextContent,
          selectionStart: clampedPos,
          selectionEnd: clampedPos,
        };
      }, restoreFocus);
    },
    [applySnapshotEdit]
  );

  const stepHistory = useCallback(
    (direction: 'undo' | 'redo') => {
      const textarea = textareaRef.current;
      const currentStart = textarea?.selectionStart ?? 0;
      const currentEnd = textarea?.selectionEnd ?? 0;
      const scroll = captureScrollState();

      setHistory((prev) => {
        const nextState =
          direction === 'undo'
            ? undoEditorHistory(prev, { start: currentStart, end: currentEnd })
            : redoEditorHistory(prev, { start: currentStart, end: currentEnd });
        if (nextState === prev) return prev;
        if (nextState.present.content !== prev.present.content) {
          pendingRestoreRef.current = {
            selectionStart: nextState.present.selectionStart,
            selectionEnd: nextState.present.selectionEnd,
            ...scroll,
            restoreFocus: Boolean(textarea),
          };
        }
        return nextState;
      });
    },
    [captureScrollState]
  );

  const handleUndo = useCallback(() => stepHistory('undo'), [stepHistory]);
  const handleRedo = useCallback(() => stepHistory('redo'), [stepHistory]);

  const handleUndoRedoShortcut = useCallback(
    (e: {
      metaKey: boolean;
      ctrlKey: boolean;
      altKey: boolean;
      shiftKey: boolean;
      key: string;
      preventDefault: () => void;
    }): boolean => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return false;
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return true;
      }
      if (!e.metaKey && e.ctrlKey && key === 'y') {
        e.preventDefault();
        handleRedo();
        return true;
      }
      return false;
    },
    [handleUndo, handleRedo]
  );

  // Escape, Cmd/Ctrl+F Neural Find, & fallback Undo/Redo keyboard handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const hasSubModalOpen =
        linkModalOpen ||
        tabsModalOpen ||
        interviewModalOpen ||
        showDiscardDialog ||
        pendingRemoveTabsGroupIndex !== null;

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'f'
      ) {
        if (hasSubModalOpen) return;
        e.preventDefault();
        e.stopPropagation();
        neuralFind.focusSearchInput();
        return;
      }

      if (e.key === 'Escape') {
        if (linkModalOpen || tabsModalOpen || interviewModalOpen) return;
        e.preventDefault();
        if (showSnippetsMenu) {
          setShowSnippetsMenu(false);
        } else if (referencesPopoverOpen) {
          setReferencesPopoverOpen(false);
        } else if (pendingRemoveTabsGroupIndex !== null) {
          setPendingRemoveTabsGroupIndex(null);
        } else if (showDiscardDialog) {
          setShowDiscardDialog(false);
        } else if (neuralFind.query.length > 0) {
          neuralFind.clearSearch(true);
        } else {
          handleSafeClose();
        }
        return;
      }

      if (hasSubModalOpen) {
        return;
      }

      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl === textareaRef.current ||
          activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl instanceof HTMLElement && activeEl.isContentEditable))
      ) {
        return;
      }

      handleUndoRedoShortcut(e);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showDiscardDialog,
    showSnippetsMenu,
    referencesPopoverOpen,
    linkModalOpen,
    tabsModalOpen,
    interviewModalOpen,
    pendingRemoveTabsGroupIndex,
    handleSafeClose,
    handleUndoRedoShortcut,
    neuralFind,
  ]);

  const parsedNoteLinks = useMemo(() => extractNoteLinksFromMarkdown(content), [content]);
  const parsedNeuralTabs = useMemo(() => extractNeuralTabsFromMarkdown(content), [content]);
  const parsedNeuralInterviews = useMemo(() => extractNeuralInterviewFromMarkdown(content), [content]);

  const openInsertNoteLink = () => {
    setShowSnippetsMenu(false);
    setEditingLinkIndex(null);
    setLinkModalInitialTarget('');
    setLinkModalInitialLabel('');
    setLinkModalOpen(true);
  };

  const openEditNoteLink = (index: number) => {
    const occ = parsedNoteLinks[index];
    if (!occ) return;
    setEditingLinkIndex(index);
    setLinkModalInitialTarget(occ.targetNoteId);
    setLinkModalInitialLabel(occ.label || '');
    setLinkModalOpen(true);
  };

  const handleConfirmNoteLink = (targetNoteId: string, label?: string) => {
    if (editingLinkIndex !== null) {
      commitContentTransform((prev) => replaceNoteLinkInMarkdown(prev, editingLinkIndex, targetNoteId, label));
      return;
    }
    const tag = `${formatNoteLinkTag(targetNoteId, label)}\n\n`;
    handleInsertSnippet(tag);
  };

  const handleRemoveNoteLink = (index: number) => {
    commitContentTransform((prev) => removeNoteLinkInMarkdown(prev, index));
  };

  const openInsertNeuralTabs = () => {
    setShowSnippetsMenu(false);
    setEditingTabsIndex(null);
    setTabsModalInitialItems(undefined);
    setTabsModalOpen(true);
  };

  const openEditNeuralTabs = (index: number) => {
    const group = parsedNeuralTabs[index];
    if (!group) return;
    setEditingTabsIndex(index);
    setTabsModalInitialItems(
      group.items.map((item) => ({
        id: item.id,
        label: item.label,
        rawBody: item.rawBody,
        hasContent: item.hasContent,
      }))
    );
    setTabsModalOpen(true);
  };

  const handleConfirmNeuralTabs = (items: ConfigurableTabItem[]) => {
    if (editingTabsIndex !== null) {
      commitContentTransform((prev) => replaceNeuralTabsInMarkdown(prev, editingTabsIndex, items));
      return;
    }
    const snippet = `${formatNeuralTabsMarkdown(items)}\n\n`;
    handleInsertSnippet(snippet);
  };

  const handleRequestRemoveNeuralTabs = (index: number) => {
    const group = parsedNeuralTabs[index];
    if (!group) return;
    const hasAnyContent = group.items.some((it) => it.hasContent);
    if (hasAnyContent) {
      setPendingRemoveTabsGroupIndex(index);
      return;
    }
    commitContentTransform((prev) => removeNeuralTabsInMarkdown(prev, index));
  };

  const openInsertNeuralInterview = () => {
    setShowSnippetsMenu(false);
    setEditingInterviewIndex(null);
    setInterviewModalInitialQuestions(undefined);
    setInterviewModalOpen(true);
  };

  const openEditNeuralInterview = (index: number) => {
    const group = parsedNeuralInterviews[index];
    if (!group) return;
    setEditingInterviewIndex(index);
    setInterviewModalInitialQuestions(group.questions);
    setInterviewModalOpen(true);
  };

  const handleConfirmNeuralInterview = (questions: NeuralInterviewQuestion[]) => {
    if (editingInterviewIndex !== null) {
      commitContentTransform((prev) =>
        replaceNeuralInterviewInMarkdown(prev, editingInterviewIndex, questions)
      );
      return;
    }
    const snippet = `${formatNeuralInterviewMarkdown(questions)}\n\n`;
    handleInsertSnippet(snippet);
  };

  const handleRemoveNeuralInterview = (index: number) => {
    commitContentTransform((prev) => removeNeuralInterviewInMarkdown(prev, index));
  };

  // Insert snippet helper without losing scroll position or undo history
  const handleInsertSnippet = (snippet: string) => {
    if (!textareaRef.current) {
      commitContentTransform((prev) => prev + '\n\n' + snippet, false);
      setShowSnippetsMenu(false);
      return;
    }

    applySnapshotEdit(
      (prevContent, start, end) => insertMarkdownSnippet(prevContent, start, end, snippet),
      true
    );
    setShowSnippetsMenu(false);
  };

  // Apply markdown formatting (H2, H3, Bold, Code, List) preserving scroll & recording undo step
  const handleFormatAction = (action: MarkdownFormatAction) => {
    if (!textareaRef.current) return;
    applySnapshotEdit(
      (prevContent, start, end) => applyMarkdownFormat(prevContent, start, end, action),
      true
    );
    setShowSnippetsMenu(false);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    handleUndoRedoShortcut(e);
  };

  // Synthetic note for live preview (debounced to eliminate typing latency)
  const tagsList = useMemo(() => {
    return tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }, [tagsInput]);

  const readingTime = useMemo(() => {
    return estimateReadingTime(debouncedContent);
  }, [debouncedContent]);

  const previewNote: Note = useMemo(() => {
    const noteId = noteToEdit?.id || 'preview-id';
    const noteMeta: NoteMeta = {
      id: noteId,
      slug: slug || 'preview-slug',
      title: title || 'Untitled Note',
      description: description || 'No description provided.',
      category,
      subcategory: normalizeSubcategory(subcategory),
      tags: tagsList.length > 0 ? tagsList : ['Note'],
      readingTime,
      createdAt: noteToEdit?.meta.createdAt || new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString().split('T')[0],
      source: isBuiltin ? 'user' : (noteToEdit?.meta.source || 'user'),
    };

    return {
      id: noteId,
      meta: noteMeta,
      content: debouncedContent,
      plainText: toPlainText(debouncedContent),
      codeExamples: countCodeExamples(debouncedContent),
      toc: extractHeadings(debouncedContent),
    };
  }, [noteToEdit, slug, title, description, category, subcategory, tagsList, readingTime, isBuiltin, debouncedContent]);

  const challengeValidation = useMemo(
    () => validateNeuralChallengeDrafts(challengeDrafts),
    [challengeDrafts]
  );

  const previewChallenges = useMemo<NeuralChallenge[]>(() => {
    const items: NeuralChallenge[] = [];
    const seen = new Set<string>();
    for (const draft of challengeDrafts) {
      const parsed = parseLeetCodeUrl(draft.url);
      const num = parsePositiveProblemNumber(draft.problemNumber);
      const titleText = draft.title.trim();
      if (
        parsed.valid &&
        !seen.has(parsed.normalizedUrl) &&
        num !== null &&
        titleText &&
        isValidChallengeDifficulty(draft.difficulty)
      ) {
        seen.add(parsed.normalizedUrl);
        const neuralIQ = getDraftNeuralIQ(draft);
        items.push({
          problemNumber: num,
          title: titleText,
          difficulty: draft.difficulty,
          url: parsed.normalizedUrl,
          ...(neuralIQ ? { neuralIQ } : {}),
        });
      }
    }
    return items;
  }, [challengeDrafts]);

  useEffect(() => {
    if (!referencesPopoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        referencesPopoverRef.current &&
        !referencesPopoverRef.current.contains(e.target as Node)
      ) {
        setReferencesPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [referencesPopoverOpen]);

  // Available subcategories for current category (curated + active user subcategories)
  const activeCategoryObj = useMemo(() => {
    return activeCategories.find((c) => c.slug === category);
  }, [activeCategories, category]);

  const subcategorySuggestions = useMemo(
    () => getSubcategorySuggestions(activeCategoryObj, notes),
    [activeCategoryObj, notes]
  );

  const handleCategoryChange = (nextCategorySlug: string) => {
    setCategory(nextCategorySlug);
    const cleanCurrent = normalizeSubcategory(subcategory);
    if (!cleanCurrent) {
      setSubcategoryNotice(null);
      return;
    }

    const nextCategoryObj = activeCategories.find((c) => c.slug === nextCategorySlug);
    const nextSuggestions = getSubcategorySuggestions(nextCategoryObj, notes);
    const currentKey = getSubcategoryKey(cleanCurrent);
    const matching = nextSuggestions.find((s) => s.key === currentKey);

    if (matching) {
      setSubcategory(matching.label);
      setSubcategoryNotice(null);
    } else {
      setSubcategory('');
      setSubcategoryNotice(
        `Cleared "${cleanCurrent}" because it does not belong to ${nextCategoryObj?.title ?? nextCategorySlug}. Select or create a subtopic below.`
      );
    }
  };

  // Submit handler
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submittingRef.current) return;
    setErrorMessage(null);

    // Validation
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setDetailsExpanded(true);
      setErrorMessage('Please provide a note title.');
      return;
    }

    const cleanSlug = (slug.trim() || generateSlug(cleanTitle)).toLowerCase();
    if (!cleanSlug) {
      setDetailsExpanded(true);
      setErrorMessage('Please provide a valid slug.');
      return;
    }

    // Check slug collision against other notes
    const collision = notes.find(
      (n) => n.meta.slug === cleanSlug && n.id !== noteToEdit?.id
    );
    if (collision) {
      setDetailsExpanded(true);
      setErrorMessage(
        `The slug "${cleanSlug}" is already in use by note "${collision.meta.title}". Please choose a unique slug.`
      );
      return;
    }

    if (!challengeValidation.isValid) {
      setShowChallengeErrors(true);
      setErrorMessage(
        challengeValidation.firstErrorMessage ||
          'Please fix the highlighted Neural Challenge fields before saving.'
      );
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    const finalReadingTime = estimateReadingTime(content);
    const resolvedSubcategory = resolveSubcategoryLabel(activeCategoryObj, subcategory, notes);
    try {
      if (isEditMode && noteToEdit) {
        const updated = await updateNote(noteToEdit.id, {
          title: cleanTitle,
          slug: cleanSlug,
          description: description.trim(),
          category,
          subcategory: resolvedSubcategory ?? null,
          tags: tagsList,
          content,
          readingTime: finalReadingTime,
          practiceProblems: challengeValidation.challenges,
          expectedVersion: initialData.version,
        });

        // Confirm baseline reset ONLY after save confirms success
        neuralDiff.commitBaseline(content);
        setInitialData((prev) => ({
          ...prev,
          version: updated.meta.version,
          title: cleanTitle,
          slug: cleanSlug,
          description: description.trim(),
          category,
          subcategory: resolvedSubcategory ?? '',
          tagsInput,
          content,
          practiceProblems: challengeValidation.challenges,
        }));
        setChallengeBaselineResetNonce((n) => n + 1);

        if (onSuccess) await onSuccess(updated);
        onClose();
        if (navigateOnSuccess) {
          navigate(`/notes/${updated.meta.slug}`);
        }
      } else {
        const created = await createNote({
          title: cleanTitle,
          slug: cleanSlug,
          description: description.trim(),
          category,
          subcategory: resolvedSubcategory,
          tags: tagsList,
          content,
          readingTime: finalReadingTime,
          practiceProblems: challengeValidation.challenges,
        });

        neuralDiff.commitBaseline(content);
        setChallengeBaselineResetNonce((n) => n + 1);

        if (onSuccess) await onSuccess(created);
        onClose();
        if (navigateOnSuccess) {
          navigate(`/notes/${created.meta.slug}`);
        }
      }
    } catch (err) {
      logDiagnostic('error', 'NOTE_SAVE_FAILED', 'Failed to save note.', {
        err,
        meta: { resourceType: 'notes', operation: 'upsert' },
      });
      setErrorMessage(
        err instanceof Error ? err.message : 'An error occurred while saving the note.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[70] flex flex-col bg-canvas overflow-hidden"
      aria-modal="true"
      role="dialog"
      data-neural-find-owner="true"
    >
      {/* Signature Theme-Colored Command Bar */}
      <div className="flex min-h-14 shrink-0 flex-wrap sm:flex-nowrap items-center justify-between gap-2 border-b border-[rgb(var(--editor-command-border))] bg-[rgb(var(--editor-command-bg))] text-[rgb(var(--editor-command-fg))] px-4 sm:px-6 py-2 sm:py-0 shadow-sm">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgb(var(--editor-command-border))] bg-[rgb(var(--editor-command-control))] text-white">
            <FileText className="h-4 w-4" />
          </div>
          <h2 className="shrink-0 text-sm sm:text-base font-bold text-white whitespace-nowrap tracking-tight">
            {isEditMode ? 'Edit Note' : 'Create New Note'}
          </h2>
          <NeuralFindBar
            inputRef={neuralFind.inputRef}
            query={neuralFind.query}
            onQueryChange={neuralFind.setQuery}
            activeMatchIndex={neuralFind.activeMatchIndex}
            totalMatches={neuralFind.totalMatches}
            onPrevious={neuralFind.goToPrevious}
            onNext={neuralFind.goToNext}
            onClear={() => neuralFind.clearSearch(true)}
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Scroll Synchronization Toggle (immediately before View Mode Selector) */}
          {viewMode === 'split' && (
            <button
              type="button"
              onClick={() => setScrollSyncEnabled((prev) => !prev)}
              aria-pressed={scrollSyncEnabled}
              aria-label={
                scrollSyncEnabled
                  ? 'Disable synchronized scrolling'
                  : 'Enable synchronized scrolling'
              }
              title={
                scrollSyncEnabled
                  ? 'Disable synchronized scrolling'
                  : 'Enable synchronized scrolling'
              }
              data-testid="scroll-sync-toggle"
              className={`hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-lg transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                scrollSyncEnabled
                  ? 'editor-glass-pill editor-glass-pill-fg'
                  : 'editor-glass-track text-white/85 hover:bg-white/[0.14] hover:text-white'
              }`}
            >
              {scrollSyncEnabled ? (
                <Link2 className="h-3.5 w-3.5" />
              ) : (
                <Link2Off className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {/* View Mode Toggle */}
          <div
            role="tablist"
            aria-label="Editor view mode"
            className="editor-glass-track hidden sm:flex items-center rounded-lg p-0.5 text-xs font-medium"
          >
            {([
              { mode: 'edit', label: 'Markdown', Icon: Code2 },
              { mode: 'split', label: 'Split', Icon: Columns },
              { mode: 'preview', label: 'Live Preview', Icon: Eye },
              { mode: 'changes', label: 'Changes', Icon: GitCompareArrows },
            ] as const).map(({ mode, label, Icon }) => {
              const isSelected = viewMode === mode;
              const showBadge =
                mode === 'changes' &&
                neuralDiff.hasBaseline &&
                neuralDiff.summary.totalChangeGroups > 0;
              return (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`editor-tab-${mode}`}
                  onClick={() => setViewMode(mode)}
                  className={`relative flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                    isSelected
                      ? 'editor-glass-pill-fg font-semibold'
                      : 'text-white/85 hover:text-white hover:bg-white/[0.10]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId={desktopModeIndicatorId}
                      aria-hidden="true"
                      className="editor-glass-pill absolute inset-0 rounded-md"
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 34 }
                      }
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                    {showBadge && (
                      <span
                        className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums ${
                          isSelected
                            ? 'bg-accent/15 text-accent'
                            : 'bg-white/20 text-white'
                        }`}
                      >
                        {neuralDiff.summary.totalChangeGroups}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Mobile View Toggle */}
          <div
            role="tablist"
            aria-label="Mobile editor view mode"
            className="editor-glass-track flex sm:hidden items-center rounded-lg p-0.5 text-[11px] font-medium"
          >
            {([
              { mode: 'edit', label: 'Markdown', Icon: Code2 },
              { mode: 'preview', label: 'Preview', Icon: Eye },
              { mode: 'changes', label: 'Changes', Icon: GitCompareArrows },
            ] as const).map(({ mode, label, Icon }) => {
              const active = viewMode === mode || (mode === 'edit' && viewMode === 'split');
              return (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setViewMode(mode)}
                  className={`relative flex items-center gap-1 rounded-md px-2 py-1 transition-colors active:scale-[0.98] ${
                    active ? 'editor-glass-pill-fg font-semibold' : 'text-white/85 hover:text-white hover:bg-white/[0.10]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={mobileModeIndicatorId}
                      aria-hidden="true"
                      className="editor-glass-pill absolute inset-0 rounded-md"
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 34 }
                      }
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1">
                    <Icon className="h-3 w-3" />
                    <span>{label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Compact Close Control with Esc Shortcut Indicator */}
          <button
            type="button"
            onClick={handleSafeClose}
            title={
              neuralFind.query.length > 0
                ? 'Clear active search or close editor (Esc)'
                : isDirty
                  ? 'Close editor (unsaved changes prompt) (Esc)'
                  : 'Close editor (Esc)'
            }
            aria-label="Close editor (Esc)"
            data-testid="editor-close-button"
            className="ml-0.5 inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-transparent px-2 py-1 text-white/90 transition hover:border-[rgb(var(--editor-command-border))] hover:bg-[rgb(var(--editor-command-control-hover))] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <X className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <kbd
              aria-hidden="true"
              className="hidden md:inline-flex items-center rounded border border-[rgb(var(--editor-command-border))] bg-[rgb(var(--editor-command-control))] px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-white/90"
            >
              Esc
            </kbd>
          </button>
        </div>
      </div>

      {/* Remote update notice (never silently overwrites baseline or active draft) */}
      {hasRemoteUpdateConflict && (
        <div
          role="status"
          className="bg-amber-500/10 border-b border-amber-500/25 px-4 py-2 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2 shrink-0"
        >
          <Info className="h-4 w-4 shrink-0" />
          <span>
            This note was updated elsewhere since you opened the editor. Your active draft and comparison baseline remain preserved.
          </span>
        </div>
      )}

      {/* Error banner */}
      {errorMessage && (
        <div className="bg-danger/10 border-b border-danger/20 px-4 py-2.5 text-xs text-danger flex items-center gap-2 shrink-0">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Content Area */}
      <div
        ref={splitContainerRef}
        style={
          viewMode === 'split'
            ? ({
                '--editor-split-left': `calc(${splitRatio * 100}% - 4px)`,
              } as React.CSSProperties)
            : undefined
        }
        className="relative flex-1 flex overflow-hidden"
      >
        {/* Editor Left Pane */}
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div
            ref={editorPaneRef}
            className={`flex flex-col h-full overflow-y-auto bg-surface pb-24 ${
              viewMode === 'split'
                ? 'w-full lg:w-[var(--editor-split-left)] border-r border-line lg:border-r-0'
                : 'w-full'
            }`}
          >
            {/* Informative notice for built-in notes (causes zero layout shifts to header or preview) */}
            {isBuiltin && (
              <div className="bg-amber-500/10 border-b border-amber-500/20 px-5 py-2.5 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2 shrink-0">
                <Info className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>Built-in (Copy-on-Write):</strong> Editing this built-in note creates a customized Copy-on-Write override without altering the original MDX file.
                </span>
              </div>
            )}

            {/* Collapsible Note Details */}
            <div className="border-b border-line bg-[rgb(var(--editor-meta-bg))] shrink-0">
              <button
                type="button"
                onClick={() => setDetailsExpanded((prev) => !prev)}
                aria-expanded={detailsExpanded}
                data-testid="note-details-toggle"
                className="flex w-full items-center justify-between px-5 py-2.5 text-left transition hover:bg-surface-2/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
              >
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Note Details
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  {!detailsExpanded && title.trim() && (
                    <span className="max-w-[14rem] truncate text-ink/80 normal-case">
                      {title.trim()}
                    </span>
                  )}
                  {detailsExpanded ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </button>

              {detailsExpanded && (
                <div className="px-5 pb-5 pt-1 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {/* Title */}
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
                        Title *
                      </label>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => handleTitleChange(e.target.value)}
                        placeholder="e.g. JavaScript Prototypal Inheritance"
                        className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none transition hover:border-muted/50 focus:border-accent focus:ring-2 focus:ring-accent/15"
                        required
                      />
                    </div>

                    {/* Slug */}
                    <div>
                      <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
                        URL Slug *
                      </label>
                      <input
                        type="text"
                        value={slug}
                        onChange={(e) => {
                          setSlug(e.target.value);
                          setSlugManuallyEdited(true);
                        }}
                        placeholder="e.g. javascript-prototypal-inheritance"
                        className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs font-mono text-ink outline-none transition hover:border-muted/50 focus:border-accent focus:ring-2 focus:ring-accent/15"
                        required
                      />
                    </div>

                    {/* Category */}
                    <div className="relative" ref={referencesPopoverRef}>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-muted uppercase tracking-wider">
                          Category *
                        </label>
                        <button
                          type="button"
                          onClick={() => setReferencesPopoverOpen((prev) => !prev)}
                          title={`View Neural References for ${activeCategoryObj?.title ?? category}`}
                          aria-label={`Category Neural References (${activeCategoryObj?.references.length ?? 0})`}
                          aria-expanded={referencesPopoverOpen}
                          className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-muted transition hover:border-accent/40 hover:text-accent"
                        >
                          <Link2 className="h-3 w-3 text-accent" aria-hidden="true" />
                          <span>Refs</span>
                          {(activeCategoryObj?.references.length ?? 0) > 0 && (
                            <span className="rounded-full bg-accent/15 px-1.5 text-[10px] font-semibold tabular-nums text-accent">
                              {activeCategoryObj?.references.length}
                            </span>
                          )}
                        </button>
                      </div>
                      <CategoryDropdown
                        value={category}
                        onChange={handleCategoryChange}
                        categories={activeCategories}
                        includeAll={false}
                        variant="field"
                        ariaLabel="Category"
                      />

                      {referencesPopoverOpen && (
                        <div
                          role="region"
                          aria-label={`Neural References for ${activeCategoryObj?.title ?? category}`}
                          className="absolute right-0 top-full z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-2.5 shadow-lift"
                        >
                          <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                            {activeCategoryObj?.title ?? category} References
                          </p>
                          {(activeCategoryObj?.references.length ?? 0) === 0 ? (
                            <p className="px-1 py-2 text-xs text-muted">
                              No Neural References saved for this category yet.
                            </p>
                          ) : (
                            <div className="max-h-52 space-y-1 overflow-y-auto">
                              {activeCategoryObj!.references.map((ref) => {
                                const { icon: RefIcon } = inferReferenceResourceType(ref.url);
                                return (
                                  <a
                                    key={ref.id}
                                    href={ref.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-xs text-ink transition hover:bg-surface-2 hover:text-accent"
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <RefIcon className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                                      <span className="truncate font-medium">{ref.title}</span>
                                    </span>
                                    <ExternalLink className="h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Subcategory */}
                    <div>
                      <SubcategoryCombobox
                        categoryTitle={activeCategoryObj?.title ?? category}
                        value={subcategory}
                        onChange={setSubcategory}
                        suggestions={subcategorySuggestions}
                        notice={subcategoryNotice}
                        onDismissNotice={() => setSubcategoryNotice(null)}
                      />
                    </div>

                    {/* Tags */}
                    <div>
                      <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
                        Tags (comma separated)
                      </label>
                      <input
                        type="text"
                        value={tagsInput}
                        onChange={(e) => setTagsInput(e.target.value)}
                        placeholder="e.g. React, Hooks, Performance"
                        className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink outline-none transition hover:border-muted/50 focus:border-accent focus:ring-2 focus:ring-accent/15"
                      />
                    </div>

                    {/* Description */}
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
                        Summary Description
                      </label>
                      <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Brief overview explaining what this concept covers..."
                        className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink outline-none transition hover:border-muted/50 focus:border-accent focus:ring-2 focus:ring-accent/15"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Organized Formatting Toolbar */}
            <div className="sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-[rgb(var(--editor-toolbar-bg))]/95 backdrop-blur-sm px-4 sm:px-5 py-2 text-xs">
              {/* Group A: Content Insertion */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowSnippetsMenu(!showSnippetsMenu)}
                    className="flex h-7 items-center gap-1 rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-ink hover:border-accent/50 transition"
                  >
                    <Sparkles className="h-3 w-3 text-accent" />
                    Components
                    <ChevronDown className="h-3 w-3 ml-0.5 text-muted" />
                  </button>

                  {showSnippetsMenu && (
                    <>
                      <div
                        className="fixed inset-0 z-10"
                        onClick={() => setShowSnippetsMenu(false)}
                      />
                      <div className="absolute left-0 top-full mt-1 z-20 w-56 rounded-xl border border-line bg-surface p-1 shadow-lift">
                        <button
                          type="button"
                          onClick={openInsertNoteLink}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-accent hover:bg-accent/10 transition"
                        >
                          <Link2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Note Link (Neural Link)</span>
                        </button>
                        <button
                          type="button"
                          onClick={openInsertNeuralTabs}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-accent hover:bg-accent/10 transition"
                        >
                          <PanelTop className="h-3.5 w-3.5 shrink-0" />
                          <span>Neural Tabs</span>
                        </button>
                        <button
                          type="button"
                          onClick={openInsertNeuralInterview}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-accent hover:bg-accent/10 transition"
                        >
                          <MessagesSquare className="h-3.5 w-3.5 shrink-0" />
                          <span>Neural Interview</span>
                        </button>
                        <div className="my-1 border-t border-line" />
                        {SNIPPET_TEMPLATES.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.label}
                              type="button"
                              onClick={() => handleInsertSnippet(item.snippet)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-surface-2 transition"
                            >
                              <Icon className="h-3.5 w-3.5 text-accent shrink-0" />
                              <span>{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={openInsertNoteLink}
                  className="flex h-7 items-center gap-1 rounded-md border border-accent/30 bg-accent/10 px-2.5 text-xs font-medium text-accent hover:bg-accent/15 transition"
                  title="Connect another note at cursor position"
                >
                  <Link2 className="h-3 w-3" />
                  Note Link
                </button>
                <button
                  type="button"
                  onClick={openInsertNeuralInterview}
                  className="flex h-7 items-center gap-1 rounded-md border border-accent/30 bg-accent/10 px-2.5 text-xs font-medium text-accent hover:bg-accent/15 transition"
                  title="Insert Neural Interview questions at cursor position"
                >
                  <MessagesSquare className="h-3 w-3" />
                  Neural Interview
                </button>
              </div>

              <div className="hidden sm:block h-4 w-px bg-line" aria-hidden="true" />

              {/* Group B: Formatting (icon-only with tooltips & accessible labels) */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleFormatAction('h2')}
                  title="Heading 2 (##)"
                  aria-label="Heading 2"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted hover:border-accent/40 hover:text-ink transition"
                >
                  <Heading2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleFormatAction('h3')}
                  title="Heading 3 (###)"
                  aria-label="Heading 3"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted hover:border-accent/40 hover:text-ink transition"
                >
                  <Heading3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleFormatAction('bold')}
                  title="Bold (**text**)"
                  aria-label="Bold"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted hover:border-accent/40 hover:text-ink transition"
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleFormatAction('code')}
                  title="Inline Code (`code`)"
                  aria-label="Inline Code"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted hover:border-accent/40 hover:text-ink transition"
                >
                  <Code className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleFormatAction('list')}
                  title="Bulleted List (- item)"
                  aria-label="Bulleted List"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted hover:border-accent/40 hover:text-ink transition"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="h-4 w-px bg-line" aria-hidden="true" />

              {/* Group C: History (icon-only with tooltips & accessible labels) */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleUndo}
                  disabled={!canUndo}
                  title="Undo (Cmd/Ctrl+Z)"
                  aria-label="Undo"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted hover:border-accent/40 hover:text-ink transition disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleRedo}
                  disabled={!canRedo}
                  title="Redo (Cmd/Ctrl+Shift+Z)"
                  aria-label="Redo"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted hover:border-accent/40 hover:text-ink transition disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Neural Links Quick Manager (shown only when note contains NoteLink blocks) */}
            {parsedNoteLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-canvas/40 px-4 py-2 text-xs">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted mr-1">
                  <Link2 className="h-3 w-3 text-accent" />
                  Neural Links ({parsedNoteLinks.length}):
                </span>
                {parsedNoteLinks.map((occ, idx) => {
                  const target = getNoteById(occ.targetNoteId);
                  const chipLabel = occ.label || target?.meta.title || 'Unavailable note';
                  return (
                    <span
                      key={`${occ.targetNoteId}-${idx}`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] ${
                        target
                          ? 'border-accent/25 bg-accent/[0.07] text-ink'
                          : 'border-dashed border-line bg-surface-2 text-muted'
                      }`}
                    >
                      <span className="max-w-[11rem] truncate font-medium">{chipLabel}</span>
                      <button
                        type="button"
                        onClick={() => openEditNoteLink(idx)}
                        className="rounded p-0.5 text-muted hover:bg-surface hover:text-accent transition"
                        title="Edit connection"
                        aria-label={`Edit connection to ${chipLabel}`}
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveNoteLink(idx)}
                        className="rounded p-0.5 text-muted hover:bg-danger/10 hover:text-danger transition"
                        title="Remove connection"
                        aria-label={`Remove connection to ${chipLabel}`}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Neural Tabs Quick Manager (shown only when note contains NeuralTabs blocks) */}
            {parsedNeuralTabs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-canvas/40 px-4 py-2 text-xs">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted mr-1">
                  <PanelTop className="h-3 w-3 text-accent" />
                  Neural Tabs ({parsedNeuralTabs.length}):
                </span>
                {parsedNeuralTabs.map((group, idx) => {
                  const summary =
                    group.items.length > 0
                      ? group.items.map((it) => it.label).join(' · ')
                      : `Empty Tab Group #${idx + 1}`;
                  return (
                    <span
                      key={`neural-tabs-${idx}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-accent/25 bg-accent/[0.07] px-2 py-0.5 text-[11px] text-ink"
                    >
                      <span className="max-w-[14rem] truncate font-medium">
                        {summary} ({group.items.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditNeuralTabs(idx)}
                        className="rounded p-0.5 text-muted hover:bg-surface hover:text-accent transition"
                        title="Configure tabs"
                        aria-label={`Configure Neural Tabs group ${idx + 1}`}
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestRemoveNeuralTabs(idx)}
                        className="rounded p-0.5 text-muted hover:bg-danger/10 hover:text-danger transition"
                        title="Remove tab group"
                        aria-label={`Remove Neural Tabs group ${idx + 1}`}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Neural Interview Quick Manager (shown only when note contains NeuralInterview blocks) */}
            {parsedNeuralInterviews.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-canvas/40 px-4 py-2 text-xs">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted mr-1">
                  <MessagesSquare className="h-3 w-3 text-accent" />
                  Neural Interview ({parsedNeuralInterviews.length}):
                </span>
                {parsedNeuralInterviews.map((group, idx) => (
                  <span
                    key={`neural-interview-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-accent/25 bg-accent/[0.07] px-2 py-0.5 text-[11px] text-ink"
                  >
                    <span className="max-w-[14rem] truncate font-medium">
                      Block #{idx + 1} ({group.questions.length} {group.questions.length === 1 ? 'question' : 'questions'})
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditNeuralInterview(idx)}
                      className="rounded p-0.5 text-muted hover:bg-surface hover:text-accent transition"
                      title="Edit interview questions"
                      aria-label={`Edit Neural Interview block ${idx + 1}`}
                    >
                      <Pencil className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveNeuralInterview(idx)}
                      className="rounded p-0.5 text-muted hover:bg-danger/10 hover:text-danger transition"
                      title="Remove interview block"
                      aria-label={`Remove Neural Interview block ${idx + 1}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Neural Diff Toolbar */}
            <NeuralDiffToolbar
              hasBaseline={neuralDiff.hasBaseline}
              summary={neuralDiff.summary}
              highlightEnabled={neuralDiff.highlightEnabled}
              onToggleHighlight={neuralDiff.toggleHighlight}
              activeChangeIndex={neuralDiff.activeChangeIndex}
              onPreviousChange={() => navigateToChangeGroup('prev')}
              onNextChange={() => navigateToChangeGroup('next')}
              onOpenChangesView={() => setViewMode('changes')}
            />

            {/* Markdown Content Textarea with Non-Destructive Neural Diff Overlay */}
            <div className="flex-1 p-4 sm:p-5 flex flex-col min-h-[360px]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-muted uppercase tracking-wider">
                  Markdown & Component Body
                </label>
                <span
                  data-testid="editor-caret-position"
                  className="font-mono text-[11px] text-muted tabular-nums"
                >
                  Ln {caretPosition.line}, Col {caretPosition.column}
                </span>
              </div>
              <NeuralDiffEditorSurface
                textareaRef={textareaRef}
                value={content}
                onChange={(nextVal, selStart, selEnd) => {
                  setHistory((prev) =>
                    recordTypingChange(prev, {
                      content: nextVal,
                      selectionStart: selStart,
                      selectionEnd: selEnd,
                    })
                  );
                }}
                onKeyDown={handleTextareaKeyDown}
                onScroll={scrollSync.handleMarkdownScroll}
                onSelectionChange={setCaretOffset}
                diff={neuralDiff.diff}
                highlightEnabled={neuralDiff.highlightEnabled}
                activeChangeGroupId={
                  neuralDiff.changeGroups[neuralDiff.activeChangeIndex]?.id ?? null
                }
                scrollToLineRequest={scrollToLineRequest}
                searchMatches={neuralFind.matches}
                activeSearchMatchIndex={
                  neuralFind.totalMatches > 0 ? neuralFind.activeMatchIndex : null
                }
                scrollToSearchMatchRequest={neuralFind.scrollToSearchMatchRequest}
                placeholder="Write your note content here..."
                ariaLabel="Markdown and Component Body"
                minHeightClass="min-h-[300px]"
                dataTestId="note-editor-markdown-surface"
              />
            </div>

            {/* Neural Challenges Management */}
            <NeuralChallengesEditor
              drafts={challengeDrafts}
              onChange={(next) => {
                setChallengeDrafts(next);
                if (errorMessage) setErrorMessage(null);
              }}
              errorsById={challengeValidation.errorsById}
              showValidationErrors={showChallengeErrors}
              baselineChallenges={initialData.practiceProblems}
              baselineResetNonce={challengeBaselineResetNonce}
            />
          </div>
        )}

        {/* Draggable Split Resize Divider */}
        {viewMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize editor and preview panels"
            aria-valuenow={Math.round(splitRatio * 100)}
            aria-valuemin={30}
            aria-valuemax={70}
            tabIndex={0}
            title="Drag to resize · Double-click to reset"
            data-testid="split-resize-handle"
            onPointerDown={handleSplitPointerDown}
            onDoubleClick={() => {
              if (!didDragSplitRef.current) {
                setSplitRatio(DEFAULT_SPLIT_RATIO);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setSplitRatio((prev) => stepSplitRatio(prev, -0.04));
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setSplitRatio((prev) => stepSplitRatio(prev, 0.04));
              } else if (e.key === 'Home') {
                e.preventDefault();
                setSplitRatio(DEFAULT_SPLIT_RATIO);
              }
            }}
            className={`hidden lg:flex w-2 shrink-0 cursor-col-resize items-center justify-center border-x border-line/70 bg-surface-2/50 transition hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              isResizingSplit ? 'bg-accent/20' : ''
            }`}
          >
            <span className="flex h-8 w-4 items-center justify-center rounded-md border border-line bg-surface shadow-sm">
              <GripVertical className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            </span>
          </div>
        )}

        {/* Preview Right Pane */}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div
            className={`relative h-full ${
              viewMode === 'split'
                ? 'hidden lg:block lg:flex-1 lg:min-w-0'
                : 'w-full'
            }`}
          >
            <div
              ref={previewPaneRef}
              onScroll={scrollSync.handlePreviewScroll}
              onDoubleClick={handlePreviewDoubleClick}
              className="h-full overflow-y-auto bg-canvas/40 px-4 sm:px-8 pb-24"
            >
            <div className="py-4 sm:py-8">
              {viewMode === 'preview' && neuralDiff.hasBaseline && (
              <div className="mx-auto max-w-2xl mb-4 overflow-hidden rounded-xl border border-line shadow-soft">
                <NeuralDiffToolbar
                  hasBaseline={neuralDiff.hasBaseline}
                  summary={neuralDiff.summary}
                  highlightEnabled={neuralDiff.highlightEnabled}
                  onToggleHighlight={neuralDiff.toggleHighlight}
                  activeChangeIndex={neuralDiff.activeChangeIndex}
                  onPreviousChange={() => navigateToChangeGroup('prev')}
                  onNextChange={() => navigateToChangeGroup('next')}
                  onOpenChangesView={() => setViewMode('changes')}
                  className="border-b-0"
                />
              </div>
            )}
            <div className="mx-auto max-w-2xl bg-surface rounded-2xl border border-line p-6 sm:p-8 shadow-soft">
              {/* Simulated Article Header */}
              <div className="mb-8 border-b border-line pb-6">
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{
                      backgroundColor: `${activeCategoryObj?.accent ?? '#8067F5'}1f`,
                      color: activeCategoryObj?.accent ?? '#8067F5',
                    }}
                  >
                    {activeCategoryObj?.title ?? category}
                    {subcategory ? ` · ${subcategory}` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-muted">
                    <Clock className="h-3 w-3" />
                    {readingTime} min read
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  {title || 'Untitled Note'}
                </h1>
                {description && (
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    {description}
                  </p>
                )}

                {tagsList.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {tagsList.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted"
                      >
                        <Tag className="h-2.5 w-2.5" />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Rendered Live Note Body with Error Boundary */}
              <PreviewErrorBoundary>
                <NoteBody
                  note={previewNote}
                  isPreview
                  previewDiff={previewDiffContext}
                  enableSourceAnchors
                />
                <NeuralChallengesSection challenges={previewChallenges} />
              </PreviewErrorBoundary>
            </div>
            </div>
            </div>

            {/* Preview Top/Bottom Viewport Navigation */}
            <div className="pointer-events-none absolute bottom-20 right-4 sm:right-6 z-20">
              <PreviewScrollNav
                previewPaneRef={previewPaneRef}
                textareaRef={textareaRef}
                scrollSyncEnabled={scrollSyncEnabled}
                isSplitMode={viewMode === 'split'}
                lockProgrammaticScroll={scrollSync.lockProgrammaticScroll}
                contentKey={debouncedContent}
              />
            </div>
          </div>
        )}

        {/* Dedicated Changes Comparison Tab */}
        {viewMode === 'changes' && (
          <div className="flex-1 min-h-0 p-3 sm:p-5 pb-24 bg-canvas/40">
            <NeuralDiffView
              diff={neuralDiff.diff}
              activeChangeIndex={neuralDiff.activeChangeIndex}
              onPreviousChange={() => navigateToChangeGroup('prev')}
              onNextChange={() => navigateToChangeGroup('next')}
              scrollNonce={changesScrollNonce}
              originalLabel="Original Markdown"
              updatedLabel="Updated Markdown"
            />
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between gap-3 px-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {/* Bottom-Left: Floating Save Status Pill */}
        <div
          role="status"
          aria-live="polite"
          data-testid="editor-save-status"
          className="pointer-events-auto"
        >
          {isSubmitting ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-surface/95 px-3 py-1.5 text-xs font-medium text-accent shadow-lift backdrop-blur-md">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
              Saving changes...
            </span>
          ) : errorMessage ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-danger/35 bg-surface/95 px-3 py-1.5 text-xs font-medium text-danger shadow-lift backdrop-blur-md">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              Save failed
            </span>
          ) : isDirty ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-surface/95 px-3 py-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 shadow-lift backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
              Unsaved changes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-surface/95 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 shadow-lift backdrop-blur-md">
              <Check className="h-3.5 w-3.5 shrink-0" />
              All changes saved
            </span>
          )}
        </div>

        {/* Bottom-Right: Premium Cancel & Save Changes Actions */}
        <div className="pointer-events-auto flex items-center gap-2.5">
          <NeuralActionButton
            variant="neutral"
            presentation="full"
            onClick={handleSafeClose}
            data-testid="editor-cancel-button"
          >
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <span>Cancel</span>
              <kbd
                aria-hidden="true"
                className="inline-flex items-center rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-muted"
              >
                Esc
              </kbd>
            </span>
          </NeuralActionButton>

          <NeuralActionButton
            variant="primary"
            presentation="full"
            loading={isSubmitting}
            icon={<Check className="h-4 w-4" aria-hidden="true" />}
            onClick={() => handleSubmit()}
            data-testid="editor-save-button"
          >
            {isEditMode ? 'Save Changes' : 'Create Note'}
          </NeuralActionButton>
        </div>
      </div>

      {/* Non-blocking Discard Confirmation Dialog */}
      <AnimatePresence>
        {showDiscardDialog && (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-ink/60 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="discard-dialog-title"
            aria-describedby="discard-dialog-desc"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.15 }}
              className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-lift"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="discard-dialog-title" className="text-base font-bold text-ink">
                    Discard unsaved changes?
                  </h3>
                  <p id="discard-dialog-desc" className="mt-1 text-xs text-muted">
                    You have unsaved changes. If you close this editor now, your recent edits will be lost.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowDiscardDialog(false)}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-2 transition"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDiscardDialog(false);
                    onClose();
                  }}
                  className="rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white shadow-soft hover:opacity-90 transition"
                >
                  Discard Changes
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <NoteLinkSelectorModal
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        notes={notes}
        excludeNoteId={noteToEdit?.id}
        initialTargetNoteId={linkModalInitialTarget}
        initialLabel={linkModalInitialLabel}
        mode={editingLinkIndex !== null ? 'edit' : 'insert'}
        onConfirm={handleConfirmNoteLink}
      />
      <NeuralTabsModal
        open={tabsModalOpen}
        onClose={() => setTabsModalOpen(false)}
        mode={editingTabsIndex !== null ? 'edit' : 'insert'}
        initialTabs={tabsModalInitialItems}
        onConfirm={handleConfirmNeuralTabs}
      />
      <NeuralInterviewModal
        open={interviewModalOpen}
        onClose={() => setInterviewModalOpen(false)}
        mode={editingInterviewIndex !== null ? 'edit' : 'insert'}
        initialQuestions={interviewModalInitialQuestions}
        onConfirm={handleConfirmNeuralInterview}
      />
      <AnimatePresence>
        {pendingRemoveTabsGroupIndex !== null && (
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-ink/60 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="remove-tabs-dialog-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.15 }}
              className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-lift"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="remove-tabs-dialog-title" className="text-base font-bold text-ink">
                    Remove Neural Tabs group?
                  </h3>
                  <p className="mt-1 text-xs text-muted">
                    This tab group contains content across its tabs. Removing it will remove the entire group from your note body.
                  </p>
                </div>
              </div>
              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPendingRemoveTabsGroupIndex(null)}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-2 transition"
                >
                  Keep Group
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const idx = pendingRemoveTabsGroupIndex;
                    setPendingRemoveTabsGroupIndex(null);
                    if (idx !== null) {
                      commitContentTransform((prev) => removeNeuralTabsInMarkdown(prev, idx));
                    }
                  }}
                  className="rounded-xl bg-danger px-4 py-2 text-xs font-semibold text-white shadow-soft hover:opacity-90 transition"
                >
                  Remove Group
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
