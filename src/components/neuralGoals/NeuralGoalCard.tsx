import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  Compass,
  ExternalLink,
  Eye,
  GripVertical,
  Link2,
  MoreVertical,
  Pencil,
  RotateCcw,
  Trash2,
  Undo2,
} from 'lucide-react';
import { CategoryWatermark } from '@/components/categories/CategoryWatermark';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { resolveCategoryIcon } from '@/lib/categoryIcons';
import { inferReferenceResourceType } from '@/lib/neuralReferences';
import type { GoalPriority, GoalTimeline, UserCategoryRecord } from '@/types/category';

const PRIORITY_BADGE_CONFIG: Record<
  GoalPriority,
  { label: string; className: string }
> = {
  high: {
    label: 'High Priority',
    className:
      'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  medium: {
    label: 'Medium Priority',
    className:
      'border-sky-500/30 bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  low: {
    label: 'Low Priority',
    className: 'border-line bg-surface-2 text-muted',
  },
};

const TIMELINE_LABELS: Record<GoalTimeline, string> = {
  next: 'Next',
  later: 'Later',
  exploring: 'Exploring',
};

const STATUS_BADGE_CONFIG: Record<
  UserCategoryRecord['status'],
  { label: string; className: string }
> = {
  planned: {
    label: 'Planned',
    className:
      'border-violet-500/30 bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  active: {
    label: 'Active',
    className:
      'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  archived: {
    label: 'Archived',
    className: 'border-line bg-surface-2 text-muted',
  },
};

export interface NeuralGoalCardProps {
  goal: UserCategoryRecord;
  canReorder?: boolean;
  isFirst?: boolean;
  isLast?: boolean;
  onView?: (goal: UserCategoryRecord) => void;
  onEdit: (goal: UserCategoryRecord) => void;
  onMoveToUpcoming?: (goal: UserCategoryRecord) => void;
  onArchive: (goal: UserCategoryRecord) => void;
  onRestore: (goal: UserCategoryRecord) => void;
  onDelete: (goal: UserCategoryRecord) => void;
  onMoveUp?: (goal: UserCategoryRecord) => void;
  onMoveDown?: (goal: UserCategoryRecord) => void;
  dragHandleAttributes?: Record<string, unknown>;
  dragHandleListeners?: Record<string, unknown>;
  isDragging?: boolean;
}

function formatTargetDate(dateStr: string | null): string | null {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface FloatingCoords {
  top?: number;
  bottom?: number;
  left: number;
}

function useFloatingPopoverPosition({
  isOpen,
  triggerRef,
  popoverRef,
  align,
  preferredWidth,
  estimatedHeight,
}: {
  isOpen: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  align: 'left' | 'right';
  preferredWidth: number;
  estimatedHeight: number;
}): FloatingCoords | null {
  const [coords, setCoords] = useState<FloatingCoords | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;
    const gap = 6;

    const measuredWidth = popoverRef.current?.offsetWidth || Math.min(preferredWidth, viewportW - margin * 2);
    const measuredHeight = popoverRef.current?.offsetHeight || estimatedHeight;

    const rawLeft = align === 'right' ? rect.right - measuredWidth : rect.left;
    const maxLeft = Math.max(margin, viewportW - measuredWidth - margin);
    const left = Math.min(Math.max(margin, rawLeft), maxLeft);

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < measuredHeight + gap && spaceAbove > spaceBelow;

    if (openUpward) {
      const bottom = Math.min(
        viewportH - rect.top + gap,
        Math.max(margin, viewportH - measuredHeight - margin)
      );
      setCoords({ bottom, left });
    } else {
      const top = Math.min(
        rect.bottom + gap,
        Math.max(margin, viewportH - measuredHeight - margin)
      );
      setCoords({ top, left });
    }
  }, [align, estimatedHeight, popoverRef, preferredWidth, triggerRef]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  return coords;
}

export function NeuralGoalCard({
  goal,
  canReorder = false,
  isFirst = false,
  isLast = false,
  onView,
  onEdit,
  onMoveToUpcoming,
  onArchive,
  onRestore,
  onDelete,
  onMoveUp,
  onMoveDown,
  dragHandleAttributes,
  dragHandleListeners,
  isDragging = false,
}: NeuralGoalCardProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [refsOpen, setRefsOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const refsTriggerRef = useRef<HTMLButtonElement>(null);
  const refsPopoverRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const refsPopoverId = useId();

  const menuCoords = useFloatingPopoverPosition({
    isOpen: menuOpen,
    triggerRef: menuTriggerRef,
    popoverRef: menuRef,
    align: 'right',
    preferredWidth: 192,
    estimatedHeight: 220,
  });

  const refsCoords = useFloatingPopoverPosition({
    isOpen: refsOpen,
    triggerRef: refsTriggerRef,
    popoverRef: refsPopoverRef,
    align: 'left',
    preferredWidth: 288,
    estimatedHeight: 224,
  });

  useEffect(() => {
    if (isDragging) {
      setMenuOpen(false);
      setRefsOpen(false);
    }
  }, [isDragging]);

  useEffect(() => {
    if (!menuOpen && !refsOpen) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuOpen &&
        !menuTriggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setMenuOpen(false);
      }
      if (
        refsOpen &&
        !refsTriggerRef.current?.contains(target) &&
        !refsPopoverRef.current?.contains(target)
      ) {
        setRefsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (menuOpen) {
          setMenuOpen(false);
          menuTriggerRef.current?.focus();
        }
        if (refsOpen) {
          setRefsOpen(false);
          refsTriggerRef.current?.focus();
        }
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen, refsOpen]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const next = items[(currentIndex + 1) % items.length];
        next?.focus();
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prev = items[(currentIndex - 1 + items.length) % items.length];
        prev?.focus();
        break;
      }
      case 'Home': {
        e.preventDefault();
        items[0]?.focus();
        break;
      }
      case 'End': {
        e.preventDefault();
        items[items.length - 1]?.focus();
        break;
      }
      case 'Tab': {
        setMenuOpen(false);
        break;
      }
    }
  };

  const Icon = resolveCategoryIcon(goal.icon);
  const priorityBadge = PRIORITY_BADGE_CONFIG[goal.priority];
  const statusBadge = STATUS_BADGE_CONFIG[goal.status];
  const formattedTargetDate = formatTargetDate(goal.targetStartAt);
  const isPlanned = goal.status === 'planned';
  const detailPath = `/neural-goals/${goal.id}`;

  const handleNavigateDetail = () => {
    if (onView) {
      onView(goal);
    } else {
      navigate(detailPath);
    }
  };

  const handleCardBodyClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!isPlanned) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, [role="menu"], [role="menuitem"]')) {
      return;
    }
    handleNavigateDetail();
  };

  return (
    <article
      onClick={handleCardBodyClick}
      className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift ${
        isPlanned ? 'cursor-pointer' : ''
      } ${
        isDragging ? 'z-20 scale-[1.01] opacity-90 shadow-lift ring-2 ring-accent/40' : ''
      }`}
    >
      <CategoryWatermark icon={Icon} accent={goal.accentColor} variant="browse" />

      <div className="relative z-10">
        {/* Top Row: Icon + Status/Actions */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {canReorder && (
              <button
                type="button"
                aria-label={`Reorder ${goal.name}`}
                className="cursor-grab touch-none rounded-lg p-1 text-muted/70 transition hover:bg-surface-2 hover:text-ink active:cursor-grabbing"
                {...(dragHandleAttributes as React.ButtonHTMLAttributes<HTMLButtonElement>)}
                {...(dragHandleListeners as React.ButtonHTMLAttributes<HTMLButtonElement>)}
              >
                <GripVertical className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <span
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line/50"
              style={{
                backgroundColor: `${goal.accentColor}1f`,
                color: goal.accentColor,
              }}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>

            <div className="relative">
              <button
                ref={menuTriggerRef}
                type="button"
                aria-label={`Actions for ${goal.name}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? menuId : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  setRefsOpen(false);
                  setMenuOpen((prev) => !prev);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    setRefsOpen(false);
                    setMenuOpen(true);
                    requestAnimationFrame(() => {
                      const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
                      if (!items || items.length === 0) return;
                      const targetItem = e.key === 'ArrowUp' ? items[items.length - 1] : items[0];
                      targetItem?.focus();
                    });
                  }
                }}
                className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </button>

              {menuOpen &&
                (() => {
                  const menuContent = (
                    <div
                      ref={menuRef}
                      id={menuId}
                      role="menu"
                      aria-label={`Actions for ${goal.name}`}
                      onKeyDown={handleMenuKeyDown}
                      style={{
                        position: 'fixed',
                        top: menuCoords?.top,
                        bottom: menuCoords?.bottom,
                        left: menuCoords?.left ?? 0,
                        visibility: menuCoords ? 'visible' : 'hidden',
                      }}
                      className="z-[95] w-48 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lift"
                    >
                  {!goal.isBuiltin && (
                    <Link
                      to={detailPath}
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        if (onView) {
                          e.preventDefault();
                          onView(goal);
                        }
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                    >
                      <Eye className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      View Goal
                    </Link>
                  )}

                  {goal.isBuiltin ? (
                    <Link
                      to={`/categories/${goal.slug}?tab=references`}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                    >
                      <Link2 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      Manage References
                    </Link>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onEdit(goal);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                    >
                      <Pencil className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      Edit {goal.status === 'planned' ? 'Goal' : 'Metadata'}
                    </button>
                  )}

                  {canReorder && onMoveUp && !isFirst && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onMoveUp(goal);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                    >
                      <ArrowUp className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      Move Up
                    </button>
                  )}

                  {canReorder && onMoveDown && !isLast && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onMoveDown(goal);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                    >
                      <ArrowDown className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      Move Down
                    </button>
                  )}

                  {goal.status === 'active' && !goal.isBuiltin && onMoveToUpcoming && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onMoveToUpcoming(goal);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                    >
                      <Undo2 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      Move to Upcoming
                    </button>
                  )}

                  {goal.status === 'archived' ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onRestore(goal);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      Restore Goal
                    </button>
                  ) : (
                    !goal.isBuiltin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onArchive(goal);
                        }}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2"
                      >
                        <Archive className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        Archive
                      </button>
                    )
                  )}

                  {goal.status === 'planned' && !goal.isBuiltin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete(goal);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete Goal
                    </button>
                  )}
                    </div>
                  );
                  return typeof document !== 'undefined'
                    ? createPortal(menuContent, document.body)
                    : menuContent;
                })()}
            </div>
          </div>
        </div>

        {/* Title */}
        <h2 className="mt-4 text-lg font-semibold text-ink transition-colors group-hover:text-accent">
          {isPlanned ? (
            <Link
              to={detailPath}
              onClick={(e) => {
                if (onView) {
                  e.preventDefault();
                  onView(goal);
                }
              }}
              className="focus-visible:outline-none focus-visible:underline"
            >
              {goal.name}
            </Link>
          ) : (
            goal.name
          )}
        </h2>

        {/* Metadata Pills (omitted for built-in core categories to avoid fabricated priority/timeline) */}
        {!goal.isBuiltin && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${priorityBadge.className}`}
            >
              {priorityBadge.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 text-[11px] font-medium text-muted">
              <Compass className="h-3 w-3 shrink-0" aria-hidden="true" />
              {TIMELINE_LABELS[goal.learningTimeline]}
            </span>
            {formattedTargetDate && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 text-[11px] font-medium text-muted">
                <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                {formattedTargetDate}
              </span>
            )}
          </div>
        )}

        {/* Compact References Popover Trigger / Count */}
        {(goal.references.length > 0 || isPlanned) && (
          <div className="relative mt-3">
            {goal.references.length > 0 ? (
              <button
                ref={refsTriggerRef}
                type="button"
                aria-expanded={refsOpen}
                aria-controls={refsOpen ? refsPopoverId : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  setRefsOpen((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-accent/40 hover:text-accent"
              >
                <Link2 className="h-3 w-3 text-accent" aria-hidden="true" />
                <span>
                  {goal.references.length}{' '}
                  {goal.references.length === 1 ? 'Reference' : 'References'}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line bg-surface-2/40 px-2.5 py-1 text-[11px] font-medium text-muted">
                <Link2 className="h-3 w-3 text-muted/80" aria-hidden="true" />
                <span>0 References</span>
              </span>
            )}

            {refsOpen &&
              (() => {
                const refsContent = (
                  <div
                    ref={refsPopoverRef}
                    id={refsPopoverId}
                    role="region"
                    aria-label={`${goal.name} references`}
                    style={{
                      position: 'fixed',
                      top: refsCoords?.top,
                      bottom: refsCoords?.bottom,
                      left: refsCoords?.left ?? 0,
                      visibility: refsCoords ? 'visible' : 'hidden',
                    }}
                    className="z-[95] w-72 max-w-[calc(100vw-3rem)] rounded-2xl border border-line bg-surface p-2 shadow-lift"
                  >
                    <div className="max-h-52 space-y-1 overflow-y-auto">
                      {goal.references.map((ref) => {
                        const { icon: RefIcon } = inferReferenceResourceType(ref.url);
                        return (
                          <a
                            key={ref.id}
                            href={ref.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs text-ink transition hover:bg-surface-2 hover:text-accent"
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
                  </div>
                );
                return typeof document !== 'undefined'
                  ? createPortal(refsContent, document.body)
                  : refsContent;
              })()}
          </div>
        )}
      </div>

      {/* Footer CTA */}
      <div className="relative z-10 mt-5 flex items-center justify-between gap-3 border-t border-line/70 pt-4">
        {goal.status === 'planned' ? (
          <NeuralActionButton
            variant="primary"
            presentation="full"
            onClick={handleNavigateDetail}
            icon={<Compass className="h-3.5 w-3.5" aria-hidden="true" />}
            className="w-full justify-center"
          >
            Explore Goal
          </NeuralActionButton>
        ) : goal.status === 'active' ? (
          <Link
            to={`/categories/${goal.slug}`}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface-2/70 px-4 py-2 text-xs font-semibold text-ink transition hover:border-accent/40 hover:bg-surface-2 hover:text-accent"
          >
            <span>Open Category</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <NeuralActionButton
            variant="neutral"
            presentation="full"
            onClick={() => onRestore(goal)}
            icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            className="w-full justify-center"
          >
            Restore
          </NeuralActionButton>
        )}
      </div>
    </article>
  );
}
