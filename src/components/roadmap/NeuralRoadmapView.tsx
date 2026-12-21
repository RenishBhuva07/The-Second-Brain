import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Route,
  Search,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useNotes } from '@/context/NotesContext';
import { useRoadmap } from '@/context/RoadmapContext';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';
import { RoadmapSectionCard } from '@/components/roadmap/RoadmapSectionCard';
import { RoadmapImportModal } from '@/components/roadmap/RoadmapImportModal';
import { RoadmapEditorModal } from '@/components/roadmap/RoadmapEditorModal';
import { RoadmapNoteLinkModal } from '@/components/roadmap/RoadmapNoteLinkModal';
import {
  applyTopicCompletionUpdate,
  calculateRoadmapStats,
  cloneRoadmapSections,
  filterRoadmapSections,
  formatRoadmapSectionNumber,
  getNextRoadmapTopic,
  insertSectionAtIndex,
  insertTopicAtIndex,
  makeSectionSortableId,
  moveTopicBetweenSections,
  normalizeRoadmapTitle,
  reorderSectionsById,
  reorderTopicInSectionById,
  serializeRoadmapToMarkdown,
} from '@/lib/roadmap';
import {
  areRoadmapSectionsEqual,
  canRedoRoadmap,
  canUndoRoadmap,
  createRoadmapHistory,
  pushRoadmapHistory,
  redoRoadmapHistory,
  undoRoadmapHistory,
  type RoadmapHistoryState,
} from '@/lib/roadmapHistory';
import { getSubcategoryKey, normalizeSubcategory } from '@/lib/classification';
import type { Category, Note } from '@/types/content';
import type {
  RoadmapFilter,
  RoadmapSection,
  RoadmapTopic,
} from '@/types/roadmap';

export interface NeuralRoadmapViewProps {
  category: Category;
  onOrganizeDirtyChange?: (dirty: boolean) => void;
}

interface InsertSectionSlotProps {
  index: number;
  accent: string;
  isActive: boolean;
  onOpen: (index: number) => void;
  onCancel: () => void;
  onInsert: (index: number, title: string) => void;
}

function InsertSectionSlot({
  index,
  accent,
  isActive,
  onOpen,
  onCancel,
  onInsert,
}: InsertSectionSlotProps) {
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isActive) {
      setTitle('');
      setError(null);
      window.setTimeout(() => inputRef.current?.focus(), 15);
    }
  }, [isActive]);

  const handleSubmit = () => {
    const clean = normalizeRoadmapTitle(title);
    if (!clean) {
      setError('Please enter a section title.');
      return;
    }
    onInsert(index, clean);
    setTitle('');
    setError(null);
  };

  if (isActive) {
    return (
      <div className="rounded-2xl border border-dashed border-accent/60 bg-surface p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="font-mono text-xs font-bold tabular-nums"
            style={{ color: accent }}
          >
            {formatRoadmapSectionNumber(index + 1)}.
          </span>
          <input
            ref={inputRef}
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onCancel();
              }
            }}
            placeholder="New section title..."
            aria-label="New section title"
            className="min-w-[180px] flex-1 rounded-xl border border-line bg-canvas px-3 py-1.5 text-sm font-medium text-ink outline-none focus:border-accent"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!title.trim()}
              className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-45"
              style={{ backgroundColor: accent }}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Insert Section
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:bg-surface-2 hover:text-ink"
            >
              Cancel
            </button>
          </div>
        </div>
        {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="group/slot relative flex items-center justify-center py-0.5">
      <div className="h-px flex-1 bg-line/60 transition-colors group-hover/slot:bg-line" />
      <button
        type="button"
        onClick={() => onOpen(index)}
        className="mx-2 inline-flex items-center gap-1 rounded-full border border-dashed border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted transition hover:border-accent/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
        <span>Insert Section</span>
      </button>
      <div className="h-px flex-1 bg-line/60 transition-colors group-hover/slot:bg-line" />
    </div>
  );
}

type ActiveDragItem =
  | { kind: 'section'; sectionId: string; title: string; topicCount: number }
  | { kind: 'topic'; sectionId: string; topicId: string; title: string };

export function NeuralRoadmapView({
  category,
  onOrganizeDirtyChange,
}: NeuralRoadmapViewProps) {
  const { notes, getNoteById } = useNotes();
  const {
    getRoadmap,
    isLoadingCategory,
    isHydratedCategory,
    isSyncingCategory,
    getCategoryError,
    conflictNoticeByCategory,
    dismissConflictNotice,
    pendingLinkFailure,
    retryPendingLink,
    dismissPendingLinkFailure,
    recordPendingLinkFailure,
    loadCategoryRoadmap,
    saveRoadmapSections,
    toggleTopicCompletion,
    linkTopicNote,
    retryCategorySync,
  } = useRoadmap();

  const roadmap = getRoadmap(category.slug);
  const isLoading = isLoadingCategory(category.slug) && !roadmap;
  const isHydrated = isHydratedCategory(category.slug);
  const isSyncing = isSyncingCategory(category.slug);
  const syncError = getCategoryError(category.slug);
  const conflictNotice = conflictNoticeByCategory[category.slug] ?? null;

  const savedSections = useMemo(() => roadmap?.sections ?? [], [roadmap]);

  // Organize Mode state & undo/redo draft history
  const [isOrganizing, setIsOrganizing] = useState(false);
  const [orgHistory, setOrgHistory] = useState<RoadmapHistoryState>(() =>
    createRoadmapHistory([])
  );
  const orgBaseSnapshotRef = useRef<RoadmapSection[]>([]);
  const [isSavingOrg, setIsSavingOrg] = useState(false);
  const [orgError, setOrgError] = useState<string | null>(null);
  const [orgSuccessMessage, setOrgSuccessMessage] = useState<string | null>(null);
  const [activeInsertSectionIndex, setActiveInsertSectionIndex] = useState<number | null>(null);

  // Drag-and-drop state
  const [activeDrag, setActiveDrag] = useState<ActiveDragItem | null>(null);
  const dragPreSnapshotRef = useRef<RoadmapSection[] | null>(null);
  const collapseHoverTimerRef = useRef<{ sectionId: string; timer: ReturnType<typeof setTimeout> } | null>(
    null
  );

  // Active sections depend on whether Organize Mode is open
  const sections = isOrganizing ? orgHistory.present : savedSections;
  const isOrgDirty = useMemo(
    () =>
      isOrganizing &&
      !areRoadmapSectionsEqual(orgHistory.present, orgBaseSnapshotRef.current),
    [isOrganizing, orgHistory.present]
  );

  useEffect(() => {
    onOrganizeDirtyChange?.(isOrgDirty);
  }, [isOrgDirty, onOrganizeDirtyChange]);

  // Warn before closing tab/window with unsaved Organize changes
  useEffect(() => {
    if (!isOrgDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isOrgDirty]);

  const stats = useMemo(() => calculateRoadmapStats(sections), [sections]);
  const nextTopicResult = useMemo(() => getNextRoadmapTopic(sections), [sections]);

  // Search, filter, and section expansion state (category-isolated)
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RoadmapFilter>('all');
  const [expandedBySectionId, setExpandedBySectionId] = useState<Record<string, boolean>>({});
  const preSearchExpandedRef = useRef<Record<string, boolean> | null>(null);
  const wasSearchingRef = useRef(false);

  // Modals & action menus
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importTargetSectionId, setImportTargetSectionId] = useState<string | null>(null);
  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  // Note creation & linking state
  const [topicForNoteCreate, setTopicForNoteCreate] = useState<{
    topic: RoadmapTopic;
    sectionTitle: string;
  } | null>(null);
  const [topicForNoteLink, setTopicForNoteLink] = useState<RoadmapTopic | null>(null);

  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Reset transient UI state when category changes
  useEffect(() => {
    setIsOrganizing(false);
    setOrgHistory(createRoadmapHistory([]));
    orgBaseSnapshotRef.current = [];
    setOrgError(null);
    setOrgSuccessMessage(null);
    setActiveInsertSectionIndex(null);
    setActiveDrag(null);
    setSearchQuery('');
    setFilter('all');
    setExpandedBySectionId({});
    preSearchExpandedRef.current = null;
    wasSearchingRef.current = false;
    setExportMenuOpen(false);
    setCopiedMarkdown(false);
    setImportModalOpen(false);
    setImportTargetSectionId(null);
    setTopicForNoteCreate(null);
    setTopicForNoteLink(null);
  }, [category.slug]);

  // Hydrate roadmap for active category
  useEffect(() => {
    void loadCategoryRoadmap(category.slug);
  }, [category.slug, loadCategoryRoadmap]);

  // Initialize default expanded state for newly loaded/created sections
  useEffect(() => {
    if (sections.length === 0) return;
    setExpandedBySectionId((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of sections) {
        if (next[s.id] === undefined) {
          next[s.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [sections]);

  // Close export dropdown on outside click / Escape
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [exportMenuOpen]);

  const filteredSections = useMemo(
    () => filterRoadmapSections(sections, searchQuery, filter),
    [sections, searchQuery, filter]
  );

  const isSearching = searchQuery.trim().length > 0;
  const isFiltered = isSearching || filter !== 'all';
  const canDrag = isOrganizing && !isFiltered && !isSavingOrg;

  // Automatically reveal matching topics inside collapsed sections while searching,
  // and restore previous expansion state when cleared.
  useEffect(() => {
    if (isSearching && !wasSearchingRef.current) {
      preSearchExpandedRef.current = { ...expandedBySectionId };
      wasSearchingRef.current = true;
    } else if (!isSearching && wasSearchingRef.current) {
      if (preSearchExpandedRef.current) {
        setExpandedBySectionId(preSearchExpandedRef.current);
      }
      preSearchExpandedRef.current = null;
      wasSearchingRef.current = false;
    }
  }, [isSearching, expandedBySectionId]);

  useEffect(() => {
    if (!isSearching) return;
    setExpandedBySectionId((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of filteredSections) {
        if (!next[item.section.id]) {
          next[item.section.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [isSearching, filteredSections]);

  // ============================================================================
  // ORGANIZE MODE HANDLERS
  // ============================================================================

  const handleEnterOrganize = useCallback(() => {
    const base = cloneRoadmapSections(savedSections);
    orgBaseSnapshotRef.current = base;
    setOrgHistory(createRoadmapHistory(base));
    setOrgError(null);
    setOrgSuccessMessage(null);
    setActiveInsertSectionIndex(null);
    setIsOrganizing(true);
  }, [savedSections]);

  const handleCancelOrganize = useCallback(() => {
    if (isSavingOrg) return;
    setIsOrganizing(false);
    setOrgHistory(createRoadmapHistory([]));
    orgBaseSnapshotRef.current = [];
    setOrgError(null);
    setActiveInsertSectionIndex(null);
    setActiveDrag(null);
  }, [isSavingOrg]);

  const handleSaveOrganize = useCallback(async () => {
    if (isSavingOrg || !isOrgDirty) return;
    setIsSavingOrg(true);
    setOrgError(null);
    setOrgSuccessMessage(null);
    try {
      const res = await saveRoadmapSections(category.slug, orgHistory.present, {
        baseSections: orgBaseSnapshotRef.current,
      });
      if (res.ok) {
        setIsOrganizing(false);
        setOrgHistory(createRoadmapHistory([]));
        orgBaseSnapshotRef.current = [];
        setActiveInsertSectionIndex(null);
        setOrgSuccessMessage('Roadmap order and changes saved.');
        window.setTimeout(() => setOrgSuccessMessage(null), 3500);
      } else {
        setOrgError(res.errorMessage || 'Unable to save roadmap changes. Your draft is preserved.');
      }
    } catch (err) {
      setOrgError(
        err instanceof Error
          ? err.message
          : 'Unable to save roadmap changes. Your draft is preserved.'
      );
    } finally {
      setIsSavingOrg(false);
    }
  }, [isSavingOrg, isOrgDirty, saveRoadmapSections, category.slug, orgHistory.present]);

  const commitDraftMutation = useCallback((nextSections: RoadmapSection[]) => {
    setOrgError(null);
    setOrgHistory((prev) => pushRoadmapHistory(prev, nextSections));
  }, []);

  const handleUndo = useCallback(() => {
    setOrgError(null);
    setOrgHistory((prev) => undoRoadmapHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setOrgError(null);
    setOrgHistory((prev) => redoRoadmapHistory(prev));
  }, []);

  // Keyboard Undo/Redo inside Organize Mode (when not focused inside an input/textarea)
  useEffect(() => {
    if (!isOrganizing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;

      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          if (canUndoRoadmap(orgHistory)) {
            e.preventDefault();
            handleUndo();
          }
        } else if (
          (e.key.toLowerCase() === 'z' && e.shiftKey) ||
          e.key.toLowerCase() === 'y'
        ) {
          if (canRedoRoadmap(orgHistory)) {
            e.preventDefault();
            handleRedo();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOrganizing, orgHistory, handleUndo, handleRedo]);

  // Organize Draft Structural Operations
  const handleInsertSection = useCallback(
    (index: number, title: string) => {
      const res = insertSectionAtIndex(orgHistory.present, index, title);
      if ('error' in res) {
        setOrgError(res.error);
        return;
      }
      commitDraftMutation(res.sections);
      setExpandedBySectionId((prev) => ({ ...prev, [res.newSection.id]: true }));
      setActiveInsertSectionIndex(null);
    },
    [orgHistory.present, commitDraftMutation]
  );

  const handleRenameSection = useCallback(
    (sectionId: string, nextTitle: string) => {
      const clean = normalizeRoadmapTitle(nextTitle);
      if (!clean) return;
      commitDraftMutation(
        orgHistory.present.map((s) => (s.id === sectionId ? { ...s, title: clean } : s))
      );
    },
    [orgHistory.present, commitDraftMutation]
  );

  const handleDeleteSection = useCallback(
    (sectionId: string) => {
      commitDraftMutation(orgHistory.present.filter((s) => s.id !== sectionId));
    },
    [orgHistory.present, commitDraftMutation]
  );

  const handleMoveSectionByDirection = useCallback(
    (sectionId: string, direction: -1 | 1) => {
      const idx = orgHistory.present.findIndex((s) => s.id === sectionId);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= orgHistory.present.length) return;
      const targetId = orgHistory.present[target].id;
      commitDraftMutation(reorderSectionsById(orgHistory.present, sectionId, targetId));
    },
    [orgHistory.present, commitDraftMutation]
  );

  const handleInsertTopicAt = useCallback(
    (sectionId: string, index: number, title: string): string | null => {
      const res = insertTopicAtIndex(orgHistory.present, sectionId, index, title);
      if (res.duplicateError) {
        return res.duplicateError;
      }
      commitDraftMutation(res.sections);
      return null;
    },
    [orgHistory.present, commitDraftMutation]
  );

  const handleMoveTopicWithinSection = useCallback(
    (sectionId: string, topicId: string, direction: -1 | 1) => {
      const sec = orgHistory.present.find((s) => s.id === sectionId);
      if (!sec) return;
      const idx = sec.topics.findIndex((t) => t.id === topicId);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= sec.topics.length) return;
      commitDraftMutation(
        reorderTopicInSectionById(orgHistory.present, sectionId, topicId, sec.topics[target].id)
      );
    },
    [orgHistory.present, commitDraftMutation]
  );

  const handleMoveTopicToSection = useCallback(
    (sourceSectionId: string, topicId: string, targetSectionId: string) => {
      const res = moveTopicBetweenSections(
        orgHistory.present,
        sourceSectionId,
        topicId,
        targetSectionId
      );
      if (res.conflictError) {
        setOrgError(res.conflictError);
        return;
      }
      commitDraftMutation(res.sections);
      setExpandedBySectionId((prev) => ({ ...prev, [targetSectionId]: true }));
    },
    [orgHistory.present, commitDraftMutation]
  );

  const handleDeleteTopic = useCallback(
    (sectionId: string, topicId: string) => {
      commitDraftMutation(
        orgHistory.present.map((s) =>
          s.id === sectionId
            ? { ...s, topics: s.topics.filter((t) => t.id !== topicId) }
            : s
        )
      );
    },
    [orgHistory.present, commitDraftMutation]
  );

  // ============================================================================
  // DND-KIT SENSORS, COLLISION DETECTION & DRAG HANDLERS
  // ============================================================================

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const activeType = args.active.data.current?.type;
      if (activeType === 'section') {
        const sectionDroppables = args.droppableContainers.filter(
          (c) => c.data.current?.type === 'section'
        );
        return closestCenter({ ...args, droppableContainers: sectionDroppables });
      }

      const topicOrContainerDroppables = args.droppableContainers.filter(
        (c) =>
          c.data.current?.type === 'topic' ||
          c.data.current?.type === 'section-container'
      );
      const pointerHits = pointerWithin({
        ...args,
        droppableContainers: topicOrContainerDroppables,
      });
      if (pointerHits.length > 0) {
        // Prefer specific topic targets over container wrappers when both hit
        const topicHit = pointerHits.find((h) => {
          const container = topicOrContainerDroppables.find((c) => c.id === h.id);
          return container?.data.current?.type === 'topic';
        });
        return topicHit ? [topicHit] : [pointerHits[0]];
      }
      return closestCenter({
        ...args,
        droppableContainers: topicOrContainerDroppables,
      });
    },
    []
  );

  const clearCollapseHoverTimer = () => {
    if (collapseHoverTimerRef.current) {
      clearTimeout(collapseHoverTimerRef.current.timer);
      collapseHoverTimerRef.current = null;
    }
  };

  const announcements: Announcements = useMemo(
    () => ({
      onDragStart({ active }) {
        const data = active.data.current;
        if (data?.type === 'section') {
          return `Picked up section ${data.title}. Use arrow keys to reorder, Space or Enter to drop, Escape to cancel.`;
        }
        return `Picked up topic ${data?.title ?? ''}. Use arrow keys to move, Space or Enter to drop, Escape to cancel.`;
      },
      onDragOver({ active, over }) {
        if (!over) return;
        const activeData = active.data.current;
        const overData = over.data.current;
        if (activeData?.type === 'section' && overData?.type === 'section') {
          return `Section ${activeData.title} is over section ${overData.title}.`;
        }
        if (activeData?.type === 'topic') {
          if (overData?.type === 'topic') {
            return `Topic ${activeData.title} is over ${overData.title}.`;
          }
          if (overData?.type === 'section-container') {
            return `Topic ${activeData.title} is over section.`;
          }
        }
        return undefined;
      },
      onDragEnd({ active, over }) {
        const data = active.data.current;
        if (!over) return `Cancelled moving ${data?.title ?? 'item'}.`;
        return `Dropped ${data?.title ?? 'item'}.`;
      },
      onDragCancel({ active }) {
        return `Cancelled moving ${active.data.current?.title ?? 'item'}. Original order restored.`;
      },
    }),
    []
  );

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      if (!canDrag) return;
      setOrgError(null);
      dragPreSnapshotRef.current = cloneRoadmapSections(orgHistory.present);

      const data = event.active.data.current;
      if (data?.type === 'section') {
        setActiveDrag({
          kind: 'section',
          sectionId: String(data.sectionId),
          title: String(data.title ?? ''),
          topicCount: Number(data.topicCount ?? 0),
        });
      } else if (data?.type === 'topic') {
        setActiveDrag({
          kind: 'topic',
          sectionId: String(data.sectionId),
          topicId: String(data.topicId),
          title: String(data.title ?? ''),
        });
      }
    },
    [canDrag, orgHistory.present]
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const { active, over } = event;
      if (!over || !canDrag) {
        clearCollapseHoverTimer();
        return;
      }

      const activeData = active.data.current;
      const overData = over.data.current;
      if (activeData?.type !== 'topic') return;

      const activeTopicId = String(activeData.topicId);
      const currentSections = orgHistory.present;
      const sourceSection = currentSections.find((s) =>
        s.topics.some((t) => t.id === activeTopicId)
      );
      if (!sourceSection) return;

      let targetSectionId: string | null = null;
      let targetIndex: number | undefined = undefined;

      if (overData?.type === 'topic') {
        targetSectionId = String(overData.sectionId);
        const targetSec = currentSections.find((s) => s.id === targetSectionId);
        if (targetSec) {
          targetIndex = targetSec.topics.findIndex(
            (t) => t.id === String(overData.topicId)
          );
        }
      } else if (overData?.type === 'section-container') {
        targetSectionId = String(overData.sectionId);
        const targetSec = currentSections.find((s) => s.id === targetSectionId);
        targetIndex = targetSec ? targetSec.topics.length : 0;

        // Controlled auto-expand when hovering a collapsed section
        if (overData.isCollapsed && targetSectionId !== sourceSection.id) {
          if (collapseHoverTimerRef.current?.sectionId !== targetSectionId) {
            clearCollapseHoverTimer();
            const expandId = targetSectionId;
            collapseHoverTimerRef.current = {
              sectionId: expandId,
              timer: setTimeout(() => {
                setExpandedBySectionId((prev) => ({ ...prev, [expandId]: true }));
                collapseHoverTimerRef.current = null;
              }, 550),
            };
          }
        } else {
          clearCollapseHoverTimer();
        }
      }

      if (!targetSectionId || targetSectionId === sourceSection.id) {
        return;
      }

      const res = moveTopicBetweenSections(
        currentSections,
        sourceSection.id,
        activeTopicId,
        targetSectionId,
        targetIndex
      );

      if (res.conflictError) {
        setOrgError(res.conflictError);
        return;
      }

      // Live preview update without pushing intermediate drag frames to Undo stack
      setOrgHistory((prev) => ({ ...prev, present: res.sections }));
    },
    [canDrag, orgHistory.present]
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      clearCollapseHoverTimer();
      const { active, over } = event;
      const preSnapshot = dragPreSnapshotRef.current;
      dragPreSnapshotRef.current = null;
      setActiveDrag(null);

      if (!over || !canDrag || !preSnapshot) {
        if (preSnapshot) {
          setOrgHistory((prev) => ({ ...prev, present: preSnapshot }));
        }
        return;
      }

      const activeData = active.data.current;
      const overData = over.data.current;

      if (activeData?.type === 'section' && overData?.type === 'section') {
        const nextSections = reorderSectionsById(
          preSnapshot,
          String(activeData.sectionId),
          String(overData.sectionId)
        );
        if (!areRoadmapSectionsEqual(preSnapshot, nextSections)) {
          setOrgHistory((prev) =>
            pushRoadmapHistory({ ...prev, present: preSnapshot }, nextSections)
          );
        }
        return;
      }

      if (activeData?.type === 'topic') {
        const activeTopicId = String(activeData.topicId);
        let finalSections = orgHistory.present;
        const currentSec = finalSections.find((s) =>
          s.topics.some((t) => t.id === activeTopicId)
        );

        if (currentSec && overData?.type === 'topic' && overData.sectionId === currentSec.id) {
          finalSections = reorderTopicInSectionById(
            finalSections,
            currentSec.id,
            activeTopicId,
            String(overData.topicId)
          );
        }

        if (!areRoadmapSectionsEqual(preSnapshot, finalSections)) {
          setOrgHistory((prev) =>
            pushRoadmapHistory({ ...prev, present: preSnapshot }, finalSections)
          );
        } else {
          setOrgHistory((prev) => ({ ...prev, present: preSnapshot }));
        }
      }
    },
    [canDrag, orgHistory.present]
  );

  const handleDragCancel = useCallback(() => {
    clearCollapseHoverTimer();
    const preSnapshot = dragPreSnapshotRef.current;
    dragPreSnapshotRef.current = null;
    setActiveDrag(null);
    if (preSnapshot) {
      setOrgHistory((prev) => ({ ...prev, present: preSnapshot }));
    }
  }, []);

  // ============================================================================
  // SHARED HANDLERS (NORMAL & ORGANIZE MODE)
  // ============================================================================

  const handleToggleSectionExpand = useCallback((sectionId: string) => {
    setExpandedBySectionId((prev) => ({
      ...prev,
      [sectionId]: !(prev[sectionId] ?? true),
    }));
  }, []);

  const handleExpandAll = useCallback(() => {
    const next: Record<string, boolean> = {};
    for (const s of sections) next[s.id] = true;
    setExpandedBySectionId(next);
  }, [sections]);

  const handleCollapseAll = useCallback(() => {
    const next: Record<string, boolean> = {};
    for (const s of sections) next[s.id] = false;
    setExpandedBySectionId(next);
  }, [sections]);

  const handleToggleTopicComplete = useCallback(
    (topicId: string) => {
      if (isOrganizing) {
        // Toggle inside Organize draft so completion changes aren't lost on Save Changes
        const synthetic = applyTopicCompletionUpdate(
          {
            id: roadmap?.id ?? 'draft',
            userId: roadmap?.userId ?? 'draft',
            categoryId: category.slug,
            sections: orgHistory.present,
            version: roadmap?.version ?? 1,
            createdAt: '',
            updatedAt: '',
          },
          topicId,
          !(
            orgHistory.present
              .flatMap((s) => s.topics)
              .find((t) => t.id === topicId)?.completed ?? false
          )
        );
        commitDraftMutation(synthetic.sections);
        return;
      }
      void toggleTopicCompletion(category.slug, topicId);
    },
    [
      isOrganizing,
      roadmap,
      category.slug,
      orgHistory.present,
      commitDraftMutation,
      toggleTopicCompletion,
    ]
  );

  const handleCopyMarkdown = async () => {
    const md = serializeRoadmapToMarkdown(sections);
    if (!md) return;
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMarkdown(true);
      window.setTimeout(() => setCopiedMarkdown(false), 2000);
    } catch {
      const el = document.createElement('textarea');
      el.value = md;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedMarkdown(true);
      window.setTimeout(() => setCopiedMarkdown(false), 2000);
    }
    setExportMenuOpen(false);
  };

  const handleDownloadMarkdown = () => {
    const md = serializeRoadmapToMarkdown(sections);
    if (!md) return;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${category.slug}-roadmap.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  };

  const handleOpenCreateNote = useCallback(
    (topic: RoadmapTopic, sectionTitle?: string) => {
      const resolvedSectionTitle =
        sectionTitle ??
        sections.find((s) => s.topics.some((t) => t.id === topic.id))?.title ??
        '';
      setTopicForNoteCreate({ topic, sectionTitle: resolvedSectionTitle });
    },
    [sections]
  );

  const handleUnlinkNote = useCallback(
    (topic: RoadmapTopic) => {
      void linkTopicNote(category.slug, topic.id, null);
    },
    [category.slug, linkTopicNote]
  );

  const handleOpenImportForSection = useCallback((sectionId: string) => {
    setImportTargetSectionId(sectionId);
    setImportModalOpen(true);
  }, []);

  const prefillSubcategory = useMemo(() => {
    if (!topicForNoteCreate?.sectionTitle) return undefined;
    const secKey = getSubcategoryKey(topicForNoteCreate.sectionTitle);
    const match = category.subcategories.find(
      (sub) => getSubcategoryKey(sub) === secKey
    );
    return match ? normalizeSubcategory(match) : undefined;
  }, [category.subcategories, topicForNoteCreate]);

  const handleNoteCreated = useCallback(
    async (createdNote: Note) => {
      if (!topicForNoteCreate) return;
      const targetTopic = topicForNoteCreate.topic;
      const res = await linkTopicNote(category.slug, targetTopic.id, createdNote.id);
      if (!res.ok) {
        recordPendingLinkFailure({
          categoryId: category.slug,
          topicId: targetTopic.id,
          topicTitle: targetTopic.title,
          noteId: createdNote.id,
          noteTitle: createdNote.meta.title,
          errorMessage:
            res.errorMessage || 'Unable to associate the saved note with this topic.',
        });
      }
    },
    [topicForNoteCreate, linkTopicNote, category.slug, recordPendingLinkFailure]
  );

  // Loading state before first cache/remote response
  if (isLoading) {
    return (
      <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading Neural Roadmap" className="space-y-4 pb-24 sm:pb-16">
        <span className="sr-only">Loading Neural Roadmap</span>
        <Skeleton className="h-28 rounded-2xl border border-line bg-surface/70" />
        <Skeleton className="h-20 rounded-2xl border border-line bg-surface/70" />
        <Skeleton className="h-44 rounded-2xl border border-line bg-surface/70" />
      </div>
    );
  }

  const isEmpty = sections.length === 0;
  const allExpanded =
    sections.length > 0 && sections.every((s) => expandedBySectionId[s.id] ?? true);
  const compactSectionsList = sections.map((s) => ({ id: s.id, title: s.title }));
  const sortableSectionIds = filteredSections.map((item) =>
    makeSectionSortableId(item.section.id)
  );

  return (
    <div className="space-y-6 pb-24 sm:pb-16">
      {/* Sync Error / Pending Link Failure / Conflict Merge Banners */}
      {pendingLinkFailure && pendingLinkFailure.categoryId === category.slug && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-ink"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                Note &ldquo;{pendingLinkFailure.noteTitle}&rdquo; was saved, but linking it to
                &ldquo;{pendingLinkFailure.topicTitle}&rdquo; failed.
              </p>
              <p className="mt-0.5 text-muted">{pendingLinkFailure.errorMessage}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void retryPendingLink()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white transition hover:bg-amber-700"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Link
            </button>
            <button
              type="button"
              onClick={dismissPendingLinkFailure}
              className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-ink"
              aria-label="Dismiss link failure notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {conflictNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent/10 px-4 py-2.5 text-xs text-ink"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>{conflictNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => dismissConflictNotice(category.slug)}
            className="rounded p-1 text-muted hover:text-ink"
            aria-label="Dismiss merge notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {orgSuccessMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-ink"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            <span>{orgSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setOrgSuccessMessage(null)}
            className="rounded p-1 text-muted hover:text-ink"
            aria-label="Dismiss saved notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {syncError && !isOrganizing && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-ink"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <span>{syncError}</span>
          </div>
          <button
            type="button"
            onClick={() => void retryCategorySync(category.slug)}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-semibold text-ink transition hover:bg-surface-2 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Retry Sync
          </button>
        </div>
      )}

      {/* Empty State (Normal Mode only; Organize Mode allows direct inline creation) */}
      {isEmpty && !isOrganizing ? (
        <div className="flex flex-col items-center rounded-3xl border border-dashed border-line bg-surface/70 px-6 py-14 text-center">
          <div
            className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
          >
            <Route className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold text-ink sm:text-xl">
            Your learning journey starts here.
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
            Create a roadmap to organize the topics you want to learn and document.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setEditorModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 sm:text-sm"
              style={{ backgroundColor: category.accent }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Roadmap
            </button>
            <button
              type="button"
              onClick={() => {
                setImportTargetSectionId(null);
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition hover:bg-surface-2 sm:text-sm"
            >
              <Upload className="h-4 w-4 text-muted" aria-hidden="true" />
              Import Markdown
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Roadmap Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
              >
                <Route className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-ink sm:text-xl">Neural Roadmap</h2>
                  {isSyncing || isSavingOrg ? (
                    <span className="font-mono text-[11px] text-muted">Saving…</span>
                  ) : isHydrated ? (
                    <span className="hidden font-mono text-[11px] text-muted sm:inline">
                      · Plan → Learn → Document → Complete
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted sm:text-sm">
                  Map your learning. Build your knowledge.
                </p>
              </div>
            </div>

            {/* Header Actions: Organize, Edit Roadmap, Import, Export */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={isOrganizing ? handleCancelOrganize : handleEnterOrganize}
                disabled={isSavingOrg}
                aria-pressed={isOrganizing}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  isOrganizing
                    ? 'text-white shadow-soft'
                    : 'border-line bg-surface text-ink hover:bg-surface-2'
                }`}
                style={
                  isOrganizing
                    ? { backgroundColor: category.accent, borderColor: category.accent }
                    : undefined
                }
              >
                <ArrowUpDown
                  className={`h-3.5 w-3.5 ${isOrganizing ? 'text-white' : 'text-muted'}`}
                  aria-hidden="true"
                />
                <span>{isOrganizing ? 'Organizing' : 'Organize'}</span>
              </button>

              {!isOrganizing && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditorModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink transition hover:bg-surface-2"
                  >
                    <Pencil className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    <span>Edit Roadmap</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setImportTargetSectionId(null);
                      setImportModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink transition hover:bg-surface-2"
                  >
                    <Upload className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    <span>Import</span>
                  </button>

                  <div className="relative" ref={exportMenuRef}>
                    <button
                      type="button"
                      onClick={() => setExportMenuOpen((prev) => !prev)}
                      aria-expanded={exportMenuOpen}
                      aria-haspopup="menu"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink transition hover:bg-surface-2"
                    >
                      {copiedMarkdown ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <Download className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      )}
                      <span>{copiedMarkdown ? 'Copied' : 'Export'}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    </button>

                    {exportMenuOpen && (
                      <div
                        role="menu"
                        aria-label="Export roadmap options"
                        className="absolute right-0 top-full z-30 mt-1.5 w-48 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-lift"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleCopyMarkdown}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                        >
                          <Copy className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                          <span>Copy Markdown</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleDownloadMarkdown}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                        >
                          <Download className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                          <span>Download .md file</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Lightweight Organize Mode Toolbar */}
          {isOrganizing && (
            <div
              role="region"
              aria-label="Organize mode controls"
              className="sticky top-2 z-20 space-y-2.5 rounded-2xl border border-line bg-surface/95 p-3.5 shadow-soft backdrop-blur-md sm:px-5"
              style={{ borderColor: `${category.accent}45` }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider"
                    style={{
                      backgroundColor: `${category.accent}1f`,
                      color: category.accent,
                    }}
                  >
                    Organize Mode
                  </span>
                  <span className="font-mono text-muted tabular-nums">
                    {stats.sectionCount} {stats.sectionCount === 1 ? 'section' : 'sections'} ·{' '}
                    {stats.totalTopics} {stats.totalTopics === 1 ? 'topic' : 'topics'}
                  </span>
                  {isOrgDirty ? (
                    <span className="font-medium text-amber-600 dark:text-amber-400">
                      · Unsaved changes
                    </span>
                  ) : (
                    <span className="text-muted">· Drag handles or insert anywhere</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={!canUndoRoadmap(orgHistory) || isSavingOrg}
                    aria-label="Undo organizational change"
                    title="Undo (Cmd/Ctrl+Z)"
                    className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={!canRedoRoadmap(orgHistory) || isSavingOrg}
                    aria-label="Redo organizational change"
                    title="Redo (Cmd/Ctrl+Shift+Z)"
                    className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 disabled:opacity-40"
                  >
                    <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Redo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelOrganize}
                    disabled={isSavingOrg}
                    className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-45"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveOrganize}
                    disabled={!isOrgDirty || isSavingOrg}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    style={{ backgroundColor: category.accent }}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSavingOrg ? 'Saving…' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>

              {isFiltered && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-ink">
                  <span>
                    Reordering and insertion require the complete roadmap view. Clear active filters to drag or insert.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFilter('all');
                    }}
                    className="rounded-lg bg-surface px-2.5 py-1 font-semibold text-ink shadow-xs hover:bg-surface-2"
                  >
                    Show Complete Roadmap
                  </button>
                </div>
              )}

              {orgError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
                >
                  <span>{orgError}</span>
                  <div className="flex items-center gap-2">
                    {isOrgDirty && (
                      <button
                        type="button"
                        onClick={handleSaveOrganize}
                        disabled={isSavingOrg}
                        className="rounded-lg bg-danger px-2.5 py-1 font-semibold text-white"
                      >
                        Retry Save
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOrgError(null)}
                      className="rounded p-0.5 hover:bg-danger/15"
                      aria-label="Dismiss error"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Overview & Progress Card */}
          <div
            className="rounded-2xl border border-line bg-surface p-4 shadow-soft sm:p-5"
            style={{
              backgroundImage: `linear-gradient(135deg, ${category.accent}10 0%, ${category.accent}05 45%, transparent 100%)`,
            }}
          >
            <div className="grid gap-4 sm:grid-cols-12 sm:items-center">
              <div className="grid grid-cols-3 gap-2.5 sm:col-span-6">
                <div
                  className="rounded-xl border px-3 py-2.5 transition-colors"
                  style={{
                    backgroundColor: `${category.accent}12`,
                    borderColor: `${category.accent}38`,
                  }}
                >
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Planned Topics
                  </span>
                  <span
                    className="mt-0.5 block text-lg font-bold tabular-nums sm:text-xl"
                    style={{ color: category.accent }}
                  >
                    {stats.totalTopics}
                  </span>
                </div>
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-2.5 transition-colors dark:border-emerald-400/25 dark:bg-emerald-500/10">
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Completed
                  </span>
                  <span className="mt-0.5 block text-lg font-bold text-emerald-600 tabular-nums dark:text-emerald-400 sm:text-xl">
                    {stats.completedTopics}
                  </span>
                </div>
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2.5 transition-colors dark:border-amber-400/20 dark:bg-amber-500/[0.08]">
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Remaining
                  </span>
                  <span className="mt-0.5 block text-lg font-bold text-amber-600 tabular-nums dark:text-amber-400 sm:text-xl">
                    {stats.remainingTopics}
                  </span>
                </div>
              </div>

              <div className="sm:col-span-6">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-muted">
                    <span className="font-semibold text-ink tabular-nums">
                      {stats.completedTopics}
                    </span>{' '}
                    of{' '}
                    <span className="font-semibold text-ink tabular-nums">
                      {stats.totalTopics}
                    </span>{' '}
                    planned {stats.totalTopics === 1 ? 'topic' : 'topics'} documented
                  </span>
                  <span className="font-bold text-ink tabular-nums">{stats.percent}%</span>
                </div>
                <div
                  className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-label={`${category.title} Neural Roadmap progress`}
                  aria-valuenow={stats.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{
                      width: `${stats.percent}%`,
                      backgroundColor: category.accent,
                      backgroundImage: `linear-gradient(90deg, ${category.accent}cc 0%, ${category.accent} 60%, color-mix(in srgb, ${category.accent} 78%, white) 100%)`,
                    }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-muted">
                  {stats.completedSections} of {stats.sectionCount}{' '}
                  {stats.sectionCount === 1 ? 'section' : 'sections'} completed
                </p>
              </div>
            </div>
          </div>

          {/* Next Topic Card */}
          {stats.totalTopics > 0 && (
            <div
              className="rounded-2xl border border-line bg-surface p-4 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:px-5"
              style={{
                background: `linear-gradient(135deg, ${category.accent}0c 0%, transparent 65%)`,
              }}
            >
              {nextTopicResult ? (
                <>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${category.accent}1f`,
                          color: category.accent,
                        }}
                      >
                        Next Topic
                      </span>
                      <span className="truncate font-mono text-xs text-muted">
                        {formatRoadmapSectionNumber(nextTopicResult.sectionIndex + 1)}.{' '}
                        {nextTopicResult.section.title}
                      </span>
                    </div>
                    <p className="mt-1.5 break-words text-base font-bold text-ink">
                      {nextTopicResult.topic.title}
                    </p>
                  </div>

                  {!isOrganizing && (
                    <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2 sm:mt-0">
                      {(() => {
                        const candidate = nextTopicResult.topic.noteId
                          ? getNoteById(nextTopicResult.topic.noteId)
                          : undefined;
                        const validLinked =
                          candidate && !candidate.meta.isArchived ? candidate : undefined;

                        if (validLinked) {
                          return (
                            <Link
                              to={`/notes/${validLinked.meta.slug}`}
                              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90"
                              style={{ backgroundColor: category.accent }}
                            >
                              <span>View Note</span>
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          );
                        }

                        return (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenCreateNote(
                                  nextTopicResult.topic,
                                  nextTopicResult.section.title
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90"
                              style={{ backgroundColor: category.accent }}
                            >
                              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Create Note</span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setTopicForNoteLink(nextTopicResult.topic)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:bg-surface-2"
                            >
                              <Link2 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                              <span>Link Note</span>
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
                    >
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-ink">
                        Roadmap complete — all {stats.totalTopics} planned topics documented!
                      </p>
                      <p className="text-xs text-muted">
                        Add more topics in Organize mode or import additional sections anytime.
                      </p>
                    </div>
                  </div>
                  {!isOrganizing && (
                    <button
                      type="button"
                      onClick={() => setEditorModalOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-2"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Topics
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Search, Filter & Expand/Collapse Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search roadmap topics or sections..."
                aria-label="Search roadmap topics"
                className="w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-8 text-xs text-ink outline-none transition placeholder:text-muted focus:border-accent sm:text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink"
                  aria-label="Clear roadmap search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="radiogroup"
                aria-label="Filter roadmap topics"
                className="inline-flex rounded-xl border border-line bg-surface p-0.5 text-xs"
              >
                {(
                  [
                    { id: 'all', label: 'All Topics' },
                    { id: 'pending', label: 'Pending' },
                    { id: 'completed', label: 'Completed' },
                  ] as const
                ).map((opt) => {
                  const active = filter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setFilter(opt.id)}
                      className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                        active ? 'text-white shadow-xs font-semibold' : 'text-muted hover:text-ink'
                      }`}
                      style={active ? { backgroundColor: category.accent } : undefined}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={allExpanded ? handleCollapseAll : handleExpandAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                {allExpanded ? (
                  <>
                    <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Collapse All</span>
                  </>
                ) : (
                  <>
                    <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Expand All</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Sections Checklist (Wrapped in DndContext when Organize Mode is active) */}
          {filteredSections.length === 0 ? (
            isEmpty && isOrganizing ? (
              <InsertSectionSlot
                index={0}
                accent={category.accent}
                isActive={activeInsertSectionIndex === 0}
                onOpen={setActiveInsertSectionIndex}
                onCancel={() => setActiveInsertSectionIndex(null)}
                onInsert={handleInsertSection}
              />
            ) : (
              <div className="rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-10 text-center">
                <p className="text-sm font-semibold text-ink">No matching roadmap topics</p>
                <p className="mt-1 text-xs text-muted">
                  Try clearing your search or switching the status filter above.
                </p>
                {isFiltered && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFilter('all');
                    }}
                    className="mt-3 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-2"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={collisionDetection}
              accessibility={{ announcements }}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
              onDragCancel={handleDragCancel}
            >
              <SortableContext
                items={sortableSectionIds}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-3">
                  {canDrag && (
                    <InsertSectionSlot
                      index={0}
                      accent={category.accent}
                      isActive={activeInsertSectionIndex === 0}
                      onOpen={setActiveInsertSectionIndex}
                      onCancel={() => setActiveInsertSectionIndex(null)}
                      onInsert={handleInsertSection}
                    />
                  )}

                  {filteredSections.map((item, idx) => (
                    <div key={item.section.id} className="space-y-3">
                      <RoadmapSectionCard
                        section={item.section}
                        sectionNumber={item.originalSectionNumber}
                        totalSections={sections.length}
                        allSections={compactSectionsList}
                        fullStats={item.fullStats}
                        visibleTopics={item.visibleTopics}
                        isExpanded={expandedBySectionId[item.section.id] ?? true}
                        onToggleExpand={handleToggleSectionExpand}
                        accent={category.accent}
                        getNoteById={getNoteById}
                        isOrganizing={isOrganizing}
                        canDrag={canDrag}
                        isTopicDragging={activeDrag?.kind === 'topic'}
                        onToggleTopicComplete={handleToggleTopicComplete}
                        onCreateNote={(topic) => handleOpenCreateNote(topic, item.section.title)}
                        onLinkNote={(topic) => setTopicForNoteLink(topic)}
                        onUnlinkNote={handleUnlinkNote}
                        onRenameSection={handleRenameSection}
                        onDeleteSection={handleDeleteSection}
                        onMoveSection={handleMoveSectionByDirection}
                        onInsertTopicAt={handleInsertTopicAt}
                        onMoveTopicWithinSection={handleMoveTopicWithinSection}
                        onMoveTopicToSection={handleMoveTopicToSection}
                        onDeleteTopic={handleDeleteTopic}
                        onImportTopicsForSection={handleOpenImportForSection}
                      />

                      {canDrag && (
                        <InsertSectionSlot
                          index={idx + 1}
                          accent={category.accent}
                          isActive={activeInsertSectionIndex === idx + 1}
                          onOpen={setActiveInsertSectionIndex}
                          onCancel={() => setActiveInsertSectionIndex(null)}
                          onInsert={handleInsertSection}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </SortableContext>

              <DragOverlay dropAnimation={null}>
                {activeDrag ? (
                  activeDrag.kind === 'section' ? (
                    <div className="flex items-center gap-3 rounded-2xl border border-accent bg-surface px-4 py-3 shadow-lift">
                      <GripVertical className="h-4 w-4 text-accent" aria-hidden="true" />
                      <span className="text-sm font-bold text-ink">{activeDrag.title}</span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-xs text-muted">
                        {activeDrag.topicCount}{' '}
                        {activeDrag.topicCount === 1 ? 'topic' : 'topics'}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 rounded-xl border border-accent bg-surface px-3.5 py-2.5 shadow-lift">
                      <GripVertical className="h-4 w-4 text-accent" aria-hidden="true" />
                      <span className="text-sm font-medium text-ink">{activeDrag.title}</span>
                    </div>
                  )
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </>
      )}

      {/* Modals */}
      <RoadmapImportModal
        open={importModalOpen}
        onClose={() => {
          setImportModalOpen(false);
          setImportTargetSectionId(null);
        }}
        category={category}
        existingSections={isOrganizing ? orgHistory.present : savedSections}
        initialDestinationSectionId={importTargetSectionId}
        onConfirmImport={async (nextSections, options) => {
          if (isOrganizing) {
            commitDraftMutation(nextSections);
            return { ok: true, errorMessage: null };
          }
          return saveRoadmapSections(category.slug, nextSections, {
            baseSections: savedSections,
            requiredAnchor: options?.requiredAnchor,
          });
        }}
      />

      <RoadmapEditorModal
        open={editorModalOpen}
        onClose={() => setEditorModalOpen(false)}
        category={category}
        initialSections={savedSections}
        onSave={(nextSections, baseSections) =>
          saveRoadmapSections(category.slug, nextSections, { baseSections })
        }
      />

      <RoadmapNoteLinkModal
        open={Boolean(topicForNoteLink)}
        onClose={() => setTopicForNoteLink(null)}
        category={category}
        topicTitle={topicForNoteLink?.title ?? ''}
        notes={notes}
        currentLinkedNoteId={topicForNoteLink?.noteId}
        onConfirm={async (note) => {
          if (!topicForNoteLink) return;
          const res = await linkTopicNote(category.slug, topicForNoteLink.id, note.id);
          if (!res.ok) {
            recordPendingLinkFailure({
              categoryId: category.slug,
              topicId: topicForNoteLink.id,
              topicTitle: topicForNoteLink.title,
              noteId: note.id,
              noteTitle: note.meta.title,
              errorMessage: res.errorMessage || 'Failed to link selected note.',
            });
          }
        }}
      />

      <NoteEditorModal
        open={Boolean(topicForNoteCreate)}
        onClose={() => setTopicForNoteCreate(null)}
        initialValues={
          topicForNoteCreate
            ? {
                title: topicForNoteCreate.topic.title,
                category: category.slug,
                ...(prefillSubcategory ? { subcategory: prefillSubcategory } : {}),
              }
            : undefined
        }
        navigateOnSuccess={false}
        onSuccess={handleNoteCreated}
      />
    </div>
  );
}
