import { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Archive,
  Compass,
  Flame,
  Layers,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Target,
  Undo2,
} from 'lucide-react';
import { MetricWatermark } from '@/components/ui/CardWatermark';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
import { NeuralDropdown, type NeuralDropdownOption } from '@/components/ui/NeuralDropdown';
import { EmptyState } from '@/components/ui/PageHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { NeuralGoalCard, type NeuralGoalCardProps } from '@/components/neuralGoals/NeuralGoalCard';
import { NeuralGoalCardSkeleton } from '@/components/skeletons/NeuralGoalCardSkeleton';
import { NeuralGoalsHeroArtwork } from '@/components/neuralGoals/NeuralGoalsHeroArtwork';
import { PageWatermarkBackground } from '@/components/layout/PageWatermarkBackground';
import { useCategories } from '@/context/CategoryContext';
import { useNotes } from '@/context/NotesContext';
import { RoadmapContext } from '@/context/RoadmapContext';
import type { GoalPriority, GoalTimeline, UserCategoryRecord } from '@/types/category';

type GoalTab = 'planned' | 'activated' | 'archived';

const PRIORITY_FILTER_OPTIONS: readonly NeuralDropdownOption<'all' | GoalPriority>[] = [
  { value: 'all', label: 'All Priorities', icon: Layers },
  { value: 'high', label: 'High Priority', icon: Flame, accent: '#F59E0B' },
  { value: 'medium', label: 'Medium Priority', icon: Target, accent: '#3B7DDD' },
  { value: 'low', label: 'Low Priority', icon: Sparkles },
];

const TIMELINE_FILTER_OPTIONS: readonly NeuralDropdownOption<'all' | GoalTimeline>[] = [
  { value: 'all', label: 'All Timelines', icon: Compass },
  { value: 'next', label: 'Next', icon: Rocket, accent: '#20A779' },
  { value: 'later', label: 'Later', icon: Compass, accent: '#8067F5' },
  { value: 'exploring', label: 'Exploring', icon: Sparkles },
];

function SortableGoalCard(props: NeuralGoalCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.goal.id, disabled: !props.canReorder });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} className="h-full">
      <NeuralGoalCard
        {...props}
        dragHandleAttributes={attributes as unknown as Record<string, unknown>}
        dragHandleListeners={listeners as unknown as Record<string, unknown>}
        isDragging={isDragging}
      />
    </div>
  );
}

export function NeuralGoalsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    plannedGoals,
    activatedGoals,
    archivedGoals,
    isLoading,
    isHydrated,
    syncError,
    hasPendingOps,
    deactivateGoal,
    archiveCategory,
    restoreCategory,
    deleteGoal,
    reorderGoals,
    refreshCategories,
  } = useCategories();
  const { notes } = useNotes();
  const roadmapCtx = useContext(RoadmapContext);

  const tabParam = searchParams.get('tab');
  const activeTab: GoalTab =
    tabParam === 'activated' || tabParam === 'archived' ? tabParam : 'planned';
  const setActiveTab = (tab: GoalTab) => {
    setSearchParams(tab === 'planned' ? {} : { tab }, { replace: true });
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | GoalPriority>('all');
  const [timelineFilter, setTimelineFilter] = useState<'all' | GoalTimeline>('all');

  const [confirmAction, setConfirmAction] = useState<{
    type: 'archive' | 'delete' | 'move-to-upcoming';
    goal: UserCategoryRecord;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Neural Goals · The Second Brain';
  }, []);

  const highPriorityCount = useMemo(
    () => plannedGoals.filter((g) => g.priority === 'high').length,
    [plannedGoals]
  );

  const sourceList = useMemo(() => {
    if (activeTab === 'planned') return plannedGoals;
    if (activeTab === 'activated') return activatedGoals;
    return archivedGoals;
  }, [activeTab, plannedGoals, activatedGoals, archivedGoals]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceList.filter((goal) => {
      if (priorityFilter !== 'all' && goal.priority !== priorityFilter) return false;
      if (timelineFilter !== 'all' && goal.learningTimeline !== timelineFilter) return false;
      if (q) {
        const haystack = `${goal.name} ${goal.slug}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sourceList, searchQuery, priorityFilter, timelineFilter]);

  const isCustomOrderActive =
    activeTab === 'planned' &&
    searchQuery.trim() === '' &&
    priorityFilter === 'all' &&
    timelineFilter === 'all' &&
    filteredList.length > 1;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (!isCustomOrderActive) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = plannedGoals.findIndex((g) => g.id === active.id);
    const newIndex = plannedGoals.findIndex((g) => g.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(plannedGoals, oldIndex, newIndex);
    void reorderGoals(reordered.map((g) => g.id));
  };

  const handleMoveStep = (goal: UserCategoryRecord, direction: -1 | 1) => {
    const idx = plannedGoals.findIndex((g) => g.id === goal.id);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= plannedGoals.length) return;
    const reordered = arrayMove(plannedGoals, idx, targetIdx);
    void reorderGoals(reordered.map((g) => g.id));
  };

  const handleConfirmLifecycleAction = async () => {
    if (!confirmAction || actionLoading) return;
    setActionLoading(true);
    setActionError(null);
    try {
      if (confirmAction.type === 'archive') {
        await archiveCategory(confirmAction.goal.id);
      } else if (confirmAction.type === 'move-to-upcoming') {
        const roadmap = roadmapCtx?.getRoadmap(confirmAction.goal.slug);
        await deactivateGoal(confirmAction.goal.id, {
          notes,
          roadmapSectionsCount: roadmap?.sections.length ?? 0,
        });
      } else {
        await deleteGoal(confirmAction.goal.id);
      }
      setConfirmAction(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <>
      <PageWatermarkBackground variant="goals" />
      <div className="mx-auto max-w-6xl space-y-8 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
      {/* Page Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-full max-w-[560px] opacity-85"
        >
          <NeuralGoalsHeroArtwork className="h-full w-full object-cover" />
        </div>

        <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-accent">
              Future Learning Pipeline
            </p>
            <h1 className="text-balance text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              Neural Goals
            </h1>
            <p className="mt-2.5 text-base leading-relaxed text-muted">
              Plan what you want to learn next. Promote any goal into an active learning category whenever you are ready.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {(syncError || hasPendingOps) && (
              <button
                type="button"
                onClick={() => void refreshCategories()}
                className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-accent shadow-soft transition hover:border-accent/40"
              >
                {hasPendingOps ? 'Pending sync · Retry' : 'Sync issue · Retry'}
              </button>
            )}
            <NeuralActionButton
              variant="primary"
              presentation="full"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/neural-goals/new')}
            >
              New Goal
            </NeuralActionButton>
          </div>
        </div>
      </section>

      {/* Compact Overview Statistics */}
      <section aria-label="Neural Goals Overview" className="grid gap-4 sm:grid-cols-3">
        <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-purple-500/40 hover:shadow-lift">
          <MetricWatermark icon={Target} colorClassName="text-purple-500" />
          <div className="relative z-10">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Planned Goals
              </span>
              <Target
                className="h-4 w-4 text-purple-500 transition-transform group-hover:scale-110"
                aria-hidden="true"
              />
            </div>
            <p className="mt-3 text-2xl font-bold tabular-nums text-ink">
              {isLoading && plannedGoals.length === 0 ? '—' : plannedGoals.length}
            </p>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-amber-500/40 hover:shadow-lift">
          <MetricWatermark icon={Flame} colorClassName="text-amber-500" />
          <div className="relative z-10">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                High Priority
              </span>
              <Flame
                className="h-4 w-4 text-amber-500 transition-transform group-hover:scale-110"
                aria-hidden="true"
              />
            </div>
            <p className="mt-3 text-2xl font-bold tabular-nums text-ink">
              {isLoading && plannedGoals.length === 0 ? '—' : highPriorityCount}
            </p>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:border-emerald-500/40 hover:shadow-lift">
          <MetricWatermark icon={Rocket} colorClassName="text-emerald-500" />
          <div className="relative z-10">
            <div className="flex items-center justify-between text-muted">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Activated Goals
              </span>
              <Rocket
                className="h-4 w-4 text-emerald-500 transition-transform group-hover:scale-110"
                aria-hidden="true"
              />
            </div>
            <p className="mt-3 text-2xl font-bold tabular-nums text-ink">
              {isLoading && activatedGoals.length === 0 ? '—' : activatedGoals.length}
            </p>
          </div>
        </div>
      </section>

      {/* Tabs & Filters */}
      <section className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <SegmentedControl<GoalTab>
          label="Neural Goals Lifecycle Filter"
          value={activeTab}
          onChange={setActiveTab}
          fullWidthOnMobile
          options={[
            { value: 'planned', label: `Upcoming (${plannedGoals.length})` },
            { value: 'activated', label: `Activated (${activatedGoals.length})` },
            { value: 'archived', label: `Archived (${archivedGoals.length})` },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search goals..."
              aria-label="Search goals"
              className="w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-3 text-xs font-medium text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <NeuralDropdown<'all' | GoalPriority>
            ariaLabel="Filter by priority"
            value={priorityFilter}
            onChange={setPriorityFilter}
            options={PRIORITY_FILTER_OPTIONS}
            variant="filter"
          />

          <NeuralDropdown<'all' | GoalTimeline>
            ariaLabel="Filter by timeline"
            value={timelineFilter}
            onChange={setTimelineFilter}
            options={TIMELINE_FILTER_OPTIONS}
            variant="filter"
          />
        </div>
      </section>

      {/* Goal Collection */}
      {isLoading && !isHydrated && filteredList.length === 0 ? (
        <NeuralGoalCardSkeleton count={3} label="Loading Neural Goals" />
      ) : filteredList.length === 0 ? (
        <EmptyState
          icon={activeTab === 'archived' ? Archive : Target}
          title={
            searchQuery || priorityFilter !== 'all' || timelineFilter !== 'all'
              ? 'No matching goals'
              : activeTab === 'planned'
              ? 'No upcoming Neural Goals yet'
              : activeTab === 'activated'
              ? 'No activated Neural Goals yet'
              : 'No archived goals'
          }
          description={
            searchQuery || priorityFilter !== 'all' || timelineFilter !== 'all'
              ? 'Try clearing your search or filter selections.'
              : activeTab === 'planned'
              ? 'Capture future subjects like Artificial Intelligence, PostgreSQL, or Kubernetes so they are ready when you start learning.'
              : activeTab === 'activated'
              ? 'Goals you promote via Start Learning will appear here alongside their active learning category.'
              : 'Archived goals or categories will appear here and can be restored anytime.'
          }
          action={
            activeTab === 'planned' &&
            !searchQuery &&
            priorityFilter === 'all' &&
            timelineFilter === 'all' ? (
              <NeuralActionButton
                variant="primary"
                presentation="full"
                icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={() => navigate('/neural-goals/new')}
              >
                Create Your First Goal
              </NeuralActionButton>
            ) : undefined
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={filteredList.map((g) => g.id)}
            strategy={rectSortingStrategy}
          >
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredList.map((goal, index) => (
                <SortableGoalCard
                  key={goal.id}
                  goal={goal}
                  canReorder={isCustomOrderActive}
                  isFirst={index === 0}
                  isLast={index === filteredList.length - 1}
                  onView={(g) => navigate(`/neural-goals/${g.id}`)}
                  onEdit={(g) => navigate(`/neural-goals/${g.id}/edit`)}
                  onMoveToUpcoming={(g) => {
                    setActionError(null);
                    setConfirmAction({ type: 'move-to-upcoming', goal: g });
                  }}
                  onArchive={(g) => {
                    setActionError(null);
                    setConfirmAction({ type: 'archive', goal: g });
                  }}
                  onRestore={(g) => void restoreCategory(g.id)}
                  onDelete={(g) => {
                    setActionError(null);
                    setConfirmAction({ type: 'delete', goal: g });
                  }}
                  onMoveUp={(g) => handleMoveStep(g, -1)}
                  onMoveDown={(g) => handleMoveStep(g, 1)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Archive / Delete Confirmation */}
      <NeuralConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => {
          if (!actionLoading) {
            setConfirmAction(null);
            setActionError(null);
          }
        }}
        onConfirm={handleConfirmLifecycleAction}
        title={
          confirmAction?.type === 'delete'
            ? `Delete "${confirmAction.goal.name}"?`
            : confirmAction?.type === 'move-to-upcoming'
            ? 'Move to Upcoming?'
            : `Archive "${confirmAction?.goal.name}"?`
        }
        subtitle={
          confirmAction?.type === 'delete'
            ? 'Permanent removal of planned goal'
            : confirmAction?.type === 'move-to-upcoming'
            ? 'Return active category to planned Neural Goals'
            : 'Hide from active views while preserving all data'
        }
        description={
          confirmAction?.type === 'delete' ? (
            <p>
              This planned goal has no notes or learning history and will be permanently removed.
            </p>
          ) : confirmAction?.type === 'move-to-upcoming' ? (
            <p>
              <strong>{confirmAction.goal.name}</strong> will return to your upcoming Neural Goals and will be removed from your active categories and sidebar. Your saved Neural References and goal preferences will be preserved.
            </p>
          ) : (
            <p>
              Archiving hides this {confirmAction?.goal.status === 'active' ? 'category' : 'goal'} from active selectors while preserving all associated notes, roadmaps, and learning history. You can restore it anytime.
            </p>
          )
        }
        confirmLabel={
          confirmAction?.type === 'delete'
            ? 'Delete Goal'
            : confirmAction?.type === 'move-to-upcoming'
            ? 'Move to Upcoming'
            : 'Archive'
        }
        confirmVariant={confirmAction?.type === 'move-to-upcoming' ? 'primary' : 'danger'}
        icon={
          confirmAction?.type === 'move-to-upcoming' ? (
            <Undo2 className="h-5 w-5" aria-hidden="true" />
          ) : undefined
        }
        loading={actionLoading}
        errorMessage={actionError}
      />
      </div>
    </>
  );
}
