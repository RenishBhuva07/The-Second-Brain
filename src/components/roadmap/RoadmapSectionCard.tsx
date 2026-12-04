import { memo, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FilePlus2,
  FolderInput,
  GripVertical,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Unlink,
  Upload,
  X,
} from "lucide-react";
import {
  formatRoadmapSectionNumber,
  makeContainerDroppableId,
  makeSectionSortableId,
  makeTopicSortableId,
} from "@/lib/roadmap";
import type { Note } from "@/types/content";
import type {
  RoadmapSection,
  RoadmapSectionStats,
  RoadmapTopic,
} from "@/types/roadmap";

interface InlineTopicInsertInputProps {
  placeholder: string;
  accent: string;
  onSubmit: (title: string) => string | null;
  onCancel: () => void;
  autoFocus?: boolean;
}

function InlineTopicInsertInput({
  placeholder,
  accent,
  onSubmit,
  onCancel,
  autoFocus = true,
}: InlineTopicInsertInputProps) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const handleSubmit = () => {
    const err = onSubmit(value);
    if (err) {
      setError(err);
    } else {
      setValue("");
      setError(null);
    }
  };

  return (
    <div className="border-b border-line/60 bg-canvas/60 px-3 py-2.5 last:border-b-0 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleSubmit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="min-w-[180px] flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink outline-none focus:border-accent sm:text-sm"
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!value.trim()}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-45"
            style={{ backgroundColor: accent }}
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-surface-2 hover:text-ink"
          >
            Cancel
          </button>
        </div>
      </div>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}

interface RoadmapTopicRowProps {
  sectionId: string;
  topic: RoadmapTopic;
  topicIndex: number;
  totalTopicsInSection: number;
  allSections: ReadonlyArray<{ id: string; title: string }>;
  accent: string;
  linkedNote: Note | undefined;
  hasBrokenLink: boolean;
  isOrganizing: boolean;
  canDrag: boolean;
  activeInlineInsert: { topicId: string; position: "above" | "below" } | null;
  onSetInlineInsert: (
    next: { topicId: string; position: "above" | "below" } | null,
  ) => void;
  onToggleComplete: (topicId: string) => void;
  onCreateNote: (topic: RoadmapTopic) => void;
  onLinkNote: (topic: RoadmapTopic) => void;
  onUnlinkNote: (topic: RoadmapTopic) => void;
  onInsertTopicAt: (index: number, title: string) => string | null;
  onMoveTopicWithinSection: (topicId: string, direction: -1 | 1) => void;
  onMoveTopicToSection: (topicId: string, targetSectionId: string) => void;
  onDeleteTopic: (topicId: string) => void;
}

const RoadmapTopicRow = memo(function RoadmapTopicRow({
  sectionId,
  topic,
  topicIndex,
  totalTopicsInSection,
  allSections,
  accent,
  linkedNote,
  hasBrokenLink,
  isOrganizing,
  canDrag,
  activeInlineInsert,
  onSetInlineInsert,
  onToggleComplete,
  onCreateNote,
  onLinkNote,
  onUnlinkNote,
  onInsertTopicAt,
  onMoveTopicWithinSection,
  onMoveTopicToSection,
  onDeleteTopic,
}: RoadmapTopicRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showMovePicker, setShowMovePicker] = useState(false);
  const [confirmDeleteLinked, setConfirmDeleteLinked] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: makeTopicSortableId(topic.id),
    data: {
      type: "topic",
      sectionId,
      topicId: topic.id,
      title: topic.title,
    },
    disabled: !isOrganizing || !canDrag,
  });

  useEffect(() => {
    if (!menuOpen) {
      setShowMovePicker(false);
      return;
    }
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  const showInsertAbove =
    isOrganizing &&
    activeInlineInsert?.topicId === topic.id &&
    activeInlineInsert.position === "above";
  const showInsertBelow =
    isOrganizing &&
    activeInlineInsert?.topicId === topic.id &&
    activeInlineInsert.position === "below";

  return (
    <>
      {showInsertAbove && (
        <InlineTopicInsertInput
          placeholder={`Insert topic above "${topic.title}"...`}
          accent={accent}
          onSubmit={(title) => {
            const err = onInsertTopicAt(topicIndex, title);
            if (!err) onSetInlineInsert(null);
            return err;
          }}
          onCancel={() => onSetInlineInsert(null)}
        />
      )}

      <li
        ref={setNodeRef}
        style={style}
        className={`group flex flex-col gap-2.5 border-b border-line/60 px-3 py-2.5 transition-colors last:border-b-0 hover:bg-surface-2/35 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 ${
          isDragging ? "relative z-20 bg-surface opacity-45" : ""
        }`}
      >
        <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
          {isOrganizing && (
            <button
              type="button"
              {...attributes}
              {...(canDrag ? listeners : {})}
              disabled={!canDrag}
              aria-label={`Drag to reorder topic ${topic.title}`}
              title={
                canDrag
                  ? `Drag to reorder "${topic.title}"`
                  : "Clear filters to reorder topics"
              }
              className={`-ml-1 flex h-10 w-8 shrink-0 touch-none items-center justify-center rounded-lg transition sm:ml-0 sm:h-8 sm:w-7 ${
                canDrag
                  ? "cursor-grab text-muted hover:bg-surface-2 hover:text-ink active:cursor-grabbing"
                  : "cursor-not-allowed text-muted/40"
              }`}
            >
              <GripVertical className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          {/* Accessible checkbox with comfortable mobile touch target */}
          <button
            type="button"
            role="checkbox"
            aria-checked={topic.completed}
            aria-label={`Mark "${topic.title}" as ${topic.completed ? "incomplete" : "completed"}`}
            onClick={() => onToggleComplete(topic.id)}
            className={`${isOrganizing ? "" : "-ml-1.5 sm:ml-0"} flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition hover:bg-surface-2/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:w-8`}
          >
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-md border transition-all ${
                topic.completed
                  ? "border-transparent text-white shadow-xs"
                  : "border-line bg-surface group-hover:border-muted/70"
              }`}
              style={
                topic.completed
                  ? { backgroundColor: accent, borderColor: accent }
                  : undefined
              }
            >
              {topic.completed && (
                <Check
                  className="h-3.5 w-3.5 stroke-[2.75]"
                  aria-hidden="true"
                />
              )}
            </span>
          </button>

          <div className="min-w-0 flex-1 pt-1.5 sm:pt-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span
                className={`break-words text-sm font-medium leading-snug transition-colors ${
                  topic.completed ? "text-ink/75" : "text-ink"
                }`}
              >
                {topic.title}
              </span>

              {linkedNote && !isOrganizing && (
                <Link
                  to={`/notes/${linkedNote.meta.slug}`}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-surface-2/70 px-2 py-0.5 text-[11px] font-medium text-ink transition hover:border-accent/40"
                  title={`Linked note: ${linkedNote.meta.title}`}
                >
                  <Link2
                    className="h-3 w-3 shrink-0"
                    style={{ color: accent }}
                    aria-hidden="true"
                  />
                  <span className="max-w-[180px] truncate sm:max-w-[220px]">
                    {linkedNote.meta.title}
                  </span>
                </Link>
              )}

              {linkedNote && isOrganizing && (
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/70 px-2 py-0.5 text-[11px] font-medium text-muted">
                  <Link2
                    className="h-3 w-3 shrink-0"
                    style={{ color: accent }}
                    aria-hidden="true"
                  />
                  <span className="max-w-[160px] truncate">
                    {linkedNote.meta.title}
                  </span>
                </span>
              )}

              {hasBrokenLink && (
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                  title="The previously linked note was deleted or is unavailable."
                >
                  <AlertCircle
                    className="h-3 w-3 shrink-0"
                    aria-hidden="true"
                  />
                  Note unavailable
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Actions: Normal Note Actions vs Organize Contextual Menu */}
        {isOrganizing ? (
          <div className="flex shrink-0 items-center justify-end gap-1.5 pl-9 sm:pl-0">
            {confirmDeleteLinked ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px]">
                <span className="text-ink">
                  Unlink &amp; remove from roadmap? (Note kept)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTopic(topic.id);
                    setConfirmDeleteLinked(false);
                  }}
                  className="rounded-md bg-danger px-2 py-0.5 font-semibold text-white"
                >
                  Remove
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteLinked(false)}
                  className="rounded-md border border-line bg-surface px-2 py-0.5 font-medium text-ink"
                >
                  Keep
                </button>
              </div>
            ) : (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  aria-label={`Organize actions for ${topic.title}`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only">Actions</span>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={`Actions for ${topic.title}`}
                    className="absolute right-0 top-full z-40 mt-1.5 w-56 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-lift"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSetInlineInsert({
                          topicId: topic.id,
                          position: "above",
                        });
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                    >
                      <Plus
                        className="h-3.5 w-3.5 text-muted"
                        aria-hidden="true"
                      />
                      <span>Insert topic above</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onSetInlineInsert({
                          topicId: topic.id,
                          position: "below",
                        });
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                    >
                      <Plus
                        className="h-3.5 w-3.5 text-muted"
                        aria-hidden="true"
                      />
                      <span>Insert topic below</span>
                    </button>

                    <div className="my-1 border-t border-line/70" />

                    <button
                      type="button"
                      role="menuitem"
                      disabled={topicIndex === 0}
                      onClick={() => {
                        setMenuOpen(false);
                        onMoveTopicWithinSection(topic.id, -1);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2 disabled:opacity-40"
                    >
                      <ArrowUp
                        className="h-3.5 w-3.5 text-muted"
                        aria-hidden="true"
                      />
                      <span>Move up</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={topicIndex === totalTopicsInSection - 1}
                      onClick={() => {
                        setMenuOpen(false);
                        onMoveTopicWithinSection(topic.id, 1);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2 disabled:opacity-40"
                    >
                      <ArrowDown
                        className="h-3.5 w-3.5 text-muted"
                        aria-hidden="true"
                      />
                      <span>Move down</span>
                    </button>

                    {allSections.length > 1 && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => setShowMovePicker((prev) => !prev)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                        >
                          <span className="flex items-center gap-2">
                            <FolderInput
                              className="h-3.5 w-3.5 text-muted"
                              aria-hidden="true"
                            />
                            <span>Move to section</span>
                          </span>
                          <ChevronRight
                            className={`h-3.5 w-3.5 text-muted transition-transform ${
                              showMovePicker ? "rotate-90" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        {showMovePicker && (
                          <div className="scrollbar-thin max-h-40 space-y-0.5 overflow-y-auto rounded-lg bg-canvas p-1">
                            {allSections.map((targetSec, idx) => {
                              if (targetSec.id === sectionId) return null;
                              return (
                                <button
                                  key={targetSec.id}
                                  type="button"
                                  onClick={() => {
                                    setMenuOpen(false);
                                    onMoveTopicToSection(
                                      topic.id,
                                      targetSec.id,
                                    );
                                  }}
                                  className="flex w-full items-center gap-1.5 truncate rounded-md px-2 py-1 text-left text-[11px] text-ink hover:bg-surface-2"
                                >
                                  <span className="font-mono text-muted">
                                    {formatRoadmapSectionNumber(idx + 1)}.
                                  </span>
                                  <span className="truncate">
                                    {targetSec.title}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}

                    <div className="my-1 border-t border-line/70" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        if (topic.noteId) {
                          setConfirmDeleteLinked(true);
                        } else {
                          onDeleteTopic(topic.id);
                        }
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-danger hover:bg-danger/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete topic</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-9 sm:pl-0">
            {linkedNote ? (
              <>
                <Link
                  to={`/notes/${linkedNote.meta.slug}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2"
                >
                  <span>View Note</span>
                  <ExternalLink
                    className="h-3 w-3 text-muted"
                    aria-hidden="true"
                  />
                </Link>
                <button
                  type="button"
                  onClick={() => onUnlinkNote(topic)}
                  className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1.5 text-xs font-medium text-muted transition hover:border-line hover:bg-surface hover:text-ink"
                  aria-label={`Unlink note from ${topic.title}`}
                  title="Unlink note (does not delete the note)"
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sm:sr-only">Unlink</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onCreateNote(topic)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2"
                >
                  <FilePlus2
                    className="h-3.5 w-3.5"
                    style={{ color: accent }}
                    aria-hidden="true"
                  />
                  <span>Create Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLinkNote(topic)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                  title="Link an existing note in this category"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Link Note</span>
                </button>
                {hasBrokenLink && (
                  <button
                    type="button"
                    onClick={() => onUnlinkNote(topic)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                    aria-label={`Clear broken link on ${topic.title}`}
                    title="Clear unavailable note link"
                  >
                    <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </li>

      {showInsertBelow && (
        <InlineTopicInsertInput
          placeholder={`Insert topic below "${topic.title}"...`}
          accent={accent}
          onSubmit={(title) => {
            const err = onInsertTopicAt(topicIndex + 1, title);
            if (!err) onSetInlineInsert(null);
            return err;
          }}
          onCancel={() => onSetInlineInsert(null)}
        />
      )}
    </>
  );
});

export interface RoadmapSectionCardProps {
  section: RoadmapSection;
  sectionNumber: number;
  totalSections: number;
  allSections: ReadonlyArray<{ id: string; title: string }>;
  fullStats: RoadmapSectionStats;
  visibleTopics: RoadmapTopic[];
  isExpanded: boolean;
  onToggleExpand: (sectionId: string) => void;
  accent: string;
  getNoteById: (id: string) => Note | undefined;
  isOrganizing: boolean;
  canDrag: boolean;
  isTopicDragging: boolean;
  onToggleTopicComplete: (topicId: string) => void;
  onCreateNote: (topic: RoadmapTopic) => void;
  onLinkNote: (topic: RoadmapTopic) => void;
  onUnlinkNote: (topic: RoadmapTopic) => void;
  onRenameSection?: (sectionId: string, nextTitle: string) => void;
  onDeleteSection?: (sectionId: string) => void;
  onMoveSection?: (sectionId: string, direction: -1 | 1) => void;
  onInsertTopicAt?: (
    sectionId: string,
    index: number,
    title: string,
  ) => string | null;
  onMoveTopicWithinSection?: (
    sectionId: string,
    topicId: string,
    direction: -1 | 1,
  ) => void;
  onMoveTopicToSection?: (
    sourceSectionId: string,
    topicId: string,
    targetSectionId: string,
  ) => void;
  onDeleteTopic?: (sectionId: string, topicId: string) => void;
  onImportTopicsForSection?: (sectionId: string) => void;
}

export const RoadmapSectionCard = memo(function RoadmapSectionCard({
  section,
  sectionNumber,
  totalSections,
  allSections,
  fullStats,
  visibleTopics,
  isExpanded,
  onToggleExpand,
  accent,
  getNoteById,
  isOrganizing,
  canDrag,
  isTopicDragging,
  onToggleTopicComplete,
  onCreateNote,
  onLinkNote,
  onUnlinkNote,
  onRenameSection,
  onDeleteSection,
  onMoveSection,
  onInsertTopicAt,
  onMoveTopicWithinSection,
  onMoveTopicToSection,
  onDeleteTopic,
  onImportTopicsForSection,
}: RoadmapSectionCardProps) {
  const panelId = useId();
  const formattedNumber = formatRoadmapSectionNumber(sectionNumber);

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(section.title);
  const [sectionMenuOpen, setSectionMenuOpen] = useState(false);
  const [confirmDeleteSection, setConfirmDeleteSection] = useState(false);
  const [activeInlineInsert, setActiveInlineInsert] = useState<{
    topicId: string;
    position: "above" | "below";
  } | null>(null);
  const [endTopicInput, setEndTopicInput] = useState("");
  const [endTopicError, setEndTopicError] = useState<string | null>(null);

  const sectionMenuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRenameValue(section.title);
  }, [section.title]);

  useEffect(() => {
    if (!isOrganizing) {
      setIsRenaming(false);
      setSectionMenuOpen(false);
      setConfirmDeleteSection(false);
      setActiveInlineInsert(null);
      setEndTopicError(null);
    }
  }, [isOrganizing]);

  useEffect(() => {
    if (isRenaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [isRenaming]);

  useEffect(() => {
    if (!sectionMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        sectionMenuRef.current &&
        !sectionMenuRef.current.contains(e.target as Node)
      ) {
        setSectionMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSectionMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [sectionMenuOpen]);

  // Sortable registration for the entire section
  const {
    attributes: sectionAttr,
    listeners: sectionListeners,
    setNodeRef: setSectionSortableRef,
    transform: sectionTransform,
    transition: sectionTransition,
    isDragging: isSectionDragging,
  } = useSortable({
    id: makeSectionSortableId(section.id),
    data: {
      type: "section",
      sectionId: section.id,
      title: section.title,
      topicCount: section.topics.length,
    },
    disabled: !isOrganizing || !canDrag,
  });

  // Droppable registration for topic cross-section drops (even when section is collapsed or empty)
  const { setNodeRef: setContainerDropRef, isOver: isContainerOver } =
    useDroppable({
      id: makeContainerDroppableId(section.id),
      data: {
        type: "section-container",
        sectionId: section.id,
        isCollapsed: !isExpanded,
      },
      disabled: !isOrganizing || !canDrag,
    });

  const sectionStyle = {
    transform: CSS.Translate.toString(sectionTransform),
    transition: sectionTransition,
  };

  const sortableTopicIds = visibleTopics.map((t) => makeTopicSortableId(t.id));
  const linkedCount = section.topics.filter((t) => Boolean(t.noteId)).length;

  const commitRename = () => {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== section.title) {
      onRenameSection?.(section.id, trimmed);
    } else {
      setRenameValue(section.title);
    }
    setIsRenaming(false);
  };

  const handleAddEndTopic = () => {
    if (!onInsertTopicAt) return;
    const err = onInsertTopicAt(
      section.id,
      section.topics.length,
      endTopicInput,
    );
    if (err) {
      setEndTopicError(err);
    } else {
      setEndTopicInput("");
      setEndTopicError(null);
    }
  };

  return (
    <section
      ref={setSectionSortableRef}
      style={sectionStyle}
      aria-label={`${formattedNumber}. ${section.title}`}
      className={`rounded-2xl border bg-surface transition-shadow ${
        isSectionDragging
          ? "relative z-20 border-accent opacity-45 shadow-lift"
          : isContainerOver && isTopicDragging
            ? "border-accent ring-2 ring-accent/25"
            : "border-line"
      }`}
    >
      {/* Section Header */}
      <div
        ref={!isExpanded ? setContainerDropRef : undefined}
        className={`flex flex-col gap-2.5 px-3 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
          isExpanded ? "rounded-t-2xl" : "rounded-2xl"
        }`}
        style={{
          background: `linear-gradient(135deg, ${accent}16 0%, ${accent}0a 55%, transparent 100%)`,
        }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isOrganizing && (
            <button
              type="button"
              {...sectionAttr}
              {...(canDrag ? sectionListeners : {})}
              disabled={!canDrag}
              aria-label={`Drag to reorder section ${formattedNumber}. ${section.title}`}
              title={
                canDrag
                  ? `Drag to reorder section "${section.title}"`
                  : "Clear filters to reorder sections"
              }
              className={`flex h-9 w-8 shrink-0 touch-none items-center justify-center rounded-lg transition ${
                canDrag
                  ? "cursor-grab text-muted hover:bg-surface-2 hover:text-ink active:cursor-grabbing"
                  : "cursor-not-allowed text-muted/40"
              }`}
            >
              <GripVertical className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={panelId}
            onClick={() => onToggleExpand(section.id)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${section.title}`}
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <span
            className="shrink-0 font-mono text-xs font-bold tabular-nums"
            style={{ color: accent }}
          >
            {formattedNumber}.
          </span>

          {isRenaming ? (
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <input
                ref={renameInputRef}
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitRename();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setRenameValue(section.title);
                    setIsRenaming(false);
                  }
                }}
                onBlur={commitRename}
                aria-label="Rename section"
                className="min-w-0 flex-1 rounded-lg border border-accent bg-canvas px-2.5 py-1 text-sm font-bold text-ink outline-none"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onToggleExpand(section.id)}
              className="min-w-0 flex-1 text-left focus-visible:outline-none"
            >
              <h3 className="min-w-0 break-words text-sm font-bold text-ink sm:text-base">
                {section.title}
              </h3>
            </button>
          )}
        </div>

        {/* Section Progress & Organize Section Menu */}
        <div className="flex flex-wrap items-center justify-between gap-3 pl-9 sm:justify-end sm:pl-0">
          <div className="flex items-center gap-3">
            <span className="whitespace-nowrap font-mono text-xs font-medium text-muted tabular-nums">
              {fullStats.completedTopics}/{fullStats.totalTopics} completed
            </span>
            <div
              className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2 sm:w-28"
              role="progressbar"
              aria-label={`${section.title} progress`}
              aria-valuenow={fullStats.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${fullStats.percent}%`,
                  backgroundColor: accent,
                }}
              />
            </div>
            <span className="w-9 text-right font-mono text-xs font-semibold text-ink tabular-nums">
              {fullStats.percent}%
            </span>
          </div>

          {isOrganizing && (
            <div className="relative" ref={sectionMenuRef}>
              <button
                type="button"
                onClick={() => setSectionMenuOpen((prev) => !prev)}
                aria-expanded={sectionMenuOpen}
                aria-haspopup="menu"
                aria-label={`Section options for ${section.title}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>

              {sectionMenuOpen && (
                <div
                  role="menu"
                  aria-label={`Section options for ${section.title}`}
                  className="absolute right-0 top-full z-40 mt-1.5 w-52 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-lift"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSectionMenuOpen(false);
                      setIsRenaming(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                  >
                    <Pencil
                      className="h-3.5 w-3.5 text-muted"
                      aria-hidden="true"
                    />
                    <span>Rename section</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSectionMenuOpen(false);
                      onImportTopicsForSection?.(section.id);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                  >
                    <Upload
                      className="h-3.5 w-3.5 text-muted"
                      aria-hidden="true"
                    />
                    <span>Import topics here</span>
                  </button>

                  <div className="my-1 border-t border-line/70" />

                  <button
                    type="button"
                    role="menuitem"
                    disabled={sectionNumber === 1}
                    onClick={() => {
                      setSectionMenuOpen(false);
                      onMoveSection?.(section.id, -1);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2 disabled:opacity-40"
                  >
                    <ArrowUp
                      className="h-3.5 w-3.5 text-muted"
                      aria-hidden="true"
                    />
                    <span>Move section up</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={sectionNumber === totalSections}
                    onClick={() => {
                      setSectionMenuOpen(false);
                      onMoveSection?.(section.id, 1);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-surface-2 disabled:opacity-40"
                  >
                    <ArrowDown
                      className="h-3.5 w-3.5 text-muted"
                      aria-hidden="true"
                    />
                    <span>Move section down</span>
                  </button>

                  <div className="my-1 border-t border-line/70" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSectionMenuOpen(false);
                      if (section.topics.length > 0) {
                        setConfirmDeleteSection(true);
                      } else {
                        onDeleteSection?.(section.id);
                      }
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete section</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Collapsed Drop Indicator when dragging a topic over a collapsed section */}
      {!isExpanded && isOrganizing && isTopicDragging && isContainerOver && (
        <div
          className="mx-4 mb-3 rounded-xl border border-dashed px-3 py-2 text-center text-xs font-semibold"
          style={{
            borderColor: accent,
            backgroundColor: `${accent}12`,
            color: accent,
          }}
        >
          Drop to move topic into &ldquo;{section.title}&rdquo;
        </div>
      )}

      {/* Confirm Delete Section Banner */}
      {confirmDeleteSection && isOrganizing && (
        <div
          role="alertdialog"
          aria-label={`Confirm deleting ${section.title}`}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs"
        >
          <div className="flex items-start gap-2 text-ink">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"
              aria-hidden="true"
            />
            <span>
              Delete section &ldquo;{section.title}&rdquo; (
              {section.topics.length}{" "}
              {section.topics.length === 1 ? "topic" : "topics"})?
              {linkedCount > 0 && " Linked notes will not be deleted."}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmDeleteSection(false)}
              className="rounded-lg border border-line bg-surface px-2.5 py-1 font-semibold text-ink hover:bg-surface-2"
            >
              Keep
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteSection(false);
                onDeleteSection?.(section.id);
              }}
              className="rounded-lg bg-danger px-2.5 py-1 font-semibold text-white"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Topic Checklist */}
      {isExpanded && (
        <div
          id={panelId}
          ref={setContainerDropRef}
          className="overflow-hidden rounded-b-2xl border-t border-line bg-surface"
        >
          {visibleTopics.length === 0 ? (
            <div className="px-5 py-4 text-xs text-muted">
              {section.topics.length === 0 ? (
                <p className="italic">
                  {isOrganizing && isTopicDragging && isContainerOver
                    ? `Drop topic into "${section.title}"`
                    : "No topics added to this section yet."}
                </p>
              ) : (
                <p className="italic">
                  No topics in this section match the active filter.
                </p>
              )}
            </div>
          ) : (
            <SortableContext
              items={sortableTopicIds}
              strategy={verticalListSortingStrategy}
            >
              <ul className="divide-y divide-line/60">
                {visibleTopics.map((topic, idx) => {
                  const candidateNote = topic.noteId
                    ? getNoteById(topic.noteId)
                    : undefined;
                  const linkedNote =
                    candidateNote && !candidateNote.meta.isArchived
                      ? candidateNote
                      : undefined;
                  const hasBrokenLink = Boolean(topic.noteId && !linkedNote);

                  return (
                    <RoadmapTopicRow
                      key={topic.id}
                      sectionId={section.id}
                      topic={topic}
                      topicIndex={idx}
                      totalTopicsInSection={visibleTopics.length}
                      allSections={allSections}
                      accent={accent}
                      linkedNote={linkedNote}
                      hasBrokenLink={hasBrokenLink}
                      isOrganizing={isOrganizing}
                      canDrag={canDrag}
                      activeInlineInsert={activeInlineInsert}
                      onSetInlineInsert={setActiveInlineInsert}
                      onToggleComplete={onToggleTopicComplete}
                      onCreateNote={onCreateNote}
                      onLinkNote={onLinkNote}
                      onUnlinkNote={onUnlinkNote}
                      onInsertTopicAt={(index, title) =>
                        onInsertTopicAt
                          ? onInsertTopicAt(section.id, index, title)
                          : null
                      }
                      onMoveTopicWithinSection={(topicId, dir) =>
                        onMoveTopicWithinSection?.(section.id, topicId, dir)
                      }
                      onMoveTopicToSection={(topicId, targetSecId) =>
                        onMoveTopicToSection?.(section.id, topicId, targetSecId)
                      }
                      onDeleteTopic={(topicId) =>
                        onDeleteTopic?.(section.id, topicId)
                      }
                    />
                  );
                })}
              </ul>
            </SortableContext>
          )}

          {/* Quick Inline Add Topic at end of section in Organize mode */}
          {isOrganizing && canDrag && (
            <div className="border-t border-line/70 bg-canvas/40 px-3 py-2.5 sm:px-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={endTopicInput}
                  onChange={(e) => {
                    setEndTopicInput(e.target.value);
                    if (endTopicError) setEndTopicError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddEndTopic();
                    } else if (e.key === "Escape" && endTopicInput) {
                      e.preventDefault();
                      setEndTopicInput("");
                      setEndTopicError(null);
                    }
                  }}
                  placeholder={`Add topic to "${section.title}"...`}
                  aria-label={`Add topic to ${section.title}`}
                  className="min-w-[180px] flex-1 rounded-xl border border-dashed border-line bg-surface px-3 py-1.5 text-xs text-ink outline-none transition placeholder:text-muted focus:border-accent"
                />
                <button
                  type="button"
                  onClick={handleAddEndTopic}
                  disabled={!endTopicInput.trim()}
                  className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-2 disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Topic
                </button>
                {onImportTopicsForSection && (
                  <button
                    type="button"
                    onClick={() => onImportTopicsForSection(section.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
                    title={`Import Markdown task list into ${section.title}`}
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Import Topics</span>
                  </button>
                )}
              </div>
              {endTopicError && (
                <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-danger">
                  <span>{endTopicError}</span>
                  <button
                    type="button"
                    onClick={() => setEndTopicError(null)}
                    className="rounded p-0.5 hover:bg-danger/10"
                    aria-label="Dismiss error"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
});
