import { useContext, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Calendar,
  Compass,
  Link2,
  Pencil,
  Rocket,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { CategoryWatermark } from '@/components/categories/CategoryWatermark';
import { NeuralReferencesEditor } from '@/components/neuralGoals/NeuralReferencesEditor';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
import { Breadcrumbs, EmptyState } from '@/components/ui/PageHeader';
import { useCategories } from '@/context/CategoryContext';
import { useNotes } from '@/context/NotesContext';
import { RoadmapContext } from '@/context/RoadmapContext';
import { resolveCategoryIcon } from '@/lib/categoryIcons';
import type { GoalPriority, GoalTimeline, NeuralReference, UserCategoryRecord } from '@/types/category';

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

export function NeuralGoalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    isLoading,
    syncError,
    hasPendingOps,
    getCategoryRecordById,
    updateCategoryReferences,
    activateGoal,
    deactivateGoal,
    restoreCategory,
    refreshCategories,
  } = useCategories();
  const { notes } = useNotes();
  const roadmapCtx = useContext(RoadmapContext);

  const goal = id ? getCategoryRecordById(id) : undefined;

  const [confirmActivateOpen, setConfirmActivateOpen] = useState(false);
  const [activationLoading, setActivationLoading] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);
  const [deactivationLoading, setDeactivationLoading] = useState(false);
  const [deactivationError, setDeactivationError] = useState<string | null>(null);
  const [referencesError, setReferencesError] = useState<string | null>(null);
  const [restoreLoading, setRestoreLoading] = useState(false);

  useEffect(() => {
    document.title = goal
      ? `${goal.name} · Neural Goals · The Second Brain`
      : 'Neural Goal · The Second Brain';
  }, [goal]);

  if (isLoading && !goal) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  if (!goal) {
    return (
      <div className="mx-auto max-w-4xl pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
        <Breadcrumbs
          items={[
            { label: 'Neural Goals', to: '/neural-goals' },
            { label: 'Not Found' },
          ]}
        />
        <EmptyState
          icon={AlertTriangle}
          title="Neural Goal not found"
          description="The requested Neural Goal does not exist, belongs to another account, or may have been deleted."
          action={
            <NeuralActionButton
              variant="neutral"
              presentation="full"
              onClick={() => navigate('/neural-goals')}
            >
              Back to Neural Goals
            </NeuralActionButton>
          }
        />
      </div>
    );
  }

  if (goal.isBuiltin) {
    return (
      <div className="mx-auto max-w-4xl pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
        <Breadcrumbs
          items={[
            { label: 'Neural Goals', to: '/neural-goals' },
            { label: goal.name },
          ]}
        />
        <EmptyState
          icon={AlertTriangle}
          title="Built-in Learning Category"
          description={`${goal.name} is a core built-in category. Manage its notes and Neural References directly from its category workspace.`}
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <NeuralActionButton
                variant="neutral"
                presentation="full"
                onClick={() => navigate('/neural-goals')}
              >
                Back to Neural Goals
              </NeuralActionButton>
              <NeuralActionButton
                variant="primary"
                presentation="full"
                icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                onClick={() => navigate(`/categories/${goal.slug}?tab=references`)}
              >
                Open Category References
              </NeuralActionButton>
            </div>
          }
        />
      </div>
    );
  }

  const Icon = resolveCategoryIcon(goal.icon);
  const priorityBadge = PRIORITY_BADGE_CONFIG[goal.priority];
  const statusBadge = STATUS_BADGE_CONFIG[goal.status];
  const formattedTargetDate = formatTargetDate(goal.targetStartAt);
  const isPlanned = goal.status === 'planned';
  const isActive = goal.status === 'active';
  const isArchived = goal.status === 'archived';

  const handleReferencesChange = async (nextRefs: NeuralReference[]) => {
    setReferencesError(null);
    try {
      await updateCategoryReferences(goal.id, nextRefs);
    } catch (err) {
      setReferencesError(
        err instanceof Error ? err.message : 'Unable to save Neural References.'
      );
    }
  };

  const handleConfirmActivation = async () => {
    if (!isPlanned || activationLoading) return;
    setActivationLoading(true);
    setActivationError(null);
    try {
      const activated = await activateGoal(goal.id);
      setConfirmActivateOpen(false);
      navigate(`/categories/${activated.slug}`);
    } catch (err) {
      setActivationError(
        err instanceof Error ? err.message : 'Unable to activate this Neural Goal.'
      );
    } finally {
      setActivationLoading(false);
    }
  };

  const handleConfirmDeactivation = async () => {
    if (!isActive || goal.isBuiltin || deactivationLoading) return;
    setDeactivationLoading(true);
    setDeactivationError(null);
    try {
      const roadmap = roadmapCtx?.getRoadmap(goal.slug);
      await deactivateGoal(goal.id, {
        notes,
        roadmapSectionsCount: roadmap?.sections.length ?? 0,
      });
      setConfirmDeactivateOpen(false);
    } catch (err) {
      setDeactivationError(
        err instanceof Error ? err.message : 'Unable to move this goal to Upcoming.'
      );
    } finally {
      setDeactivationLoading(false);
    }
  };

  const handleRestore = async () => {
    if (!isArchived || restoreLoading) return;
    setRestoreLoading(true);
    try {
      await restoreCategory(goal.id);
    } finally {
      setRestoreLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
      <Breadcrumbs
        items={[
          { label: 'Neural Goals', to: '/neural-goals' },
          { label: goal.name },
        ]}
      />

      {/* Goal Detail Hero */}
      <header className="group relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-soft transition-all duration-300 sm:p-8">
        {/* Ambient background glow */}
        <div
          className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: goal.accentColor }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full opacity-15 blur-3xl"
          style={{ backgroundColor: goal.accentColor }}
          aria-hidden="true"
        />

        {/* Large top-right icon watermark */}
        <CategoryWatermark icon={Icon} accent={goal.accentColor} variant="browse" />

        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line/60 shadow-soft"
                style={{
                  backgroundColor: `${goal.accentColor}1f`,
                  color: goal.accentColor,
                }}
              >
                <Icon className="h-7 w-7" aria-hidden="true" />
              </span>

              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-muted">
                  {isPlanned
                    ? 'Research & Learning Preparation'
                    : isActive
                    ? 'Activated Learning Category'
                    : 'Archived Neural Goal'}
                </p>
                <h1 className="mt-1 text-balance text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                  {goal.name}
                </h1>
              </div>
            </div>

            {/* Metadata & Identity Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadge.className}`}
              >
                {statusBadge.label}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${priorityBadge.className}`}
              >
                {priorityBadge.label}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 text-xs font-medium text-muted">
                <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{TIMELINE_LABELS[goal.learningTimeline]}</span>
              </span>
              {formattedTargetDate && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 text-xs font-medium text-muted">
                  <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Target: {formattedTargetDate}</span>
                </span>
              )}
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted"
                title={`Accent color ${goal.accentColor}`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10 dark:border-white/20"
                  style={{ backgroundColor: goal.accentColor }}
                  aria-hidden="true"
                />
                <span>{goal.accentColor}</span>
              </span>
            </div>
          </div>

          {/* Hero Actions */}
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {(syncError || hasPendingOps) && (
              <button
                type="button"
                onClick={() => void refreshCategories()}
                className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-accent shadow-soft transition hover:border-accent/40"
              >
                {hasPendingOps ? 'Pending sync · Retry' : 'Sync issue · Retry'}
              </button>
            )}

            <NeuralActionButton
              variant="neutral"
              presentation="full"
              icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate(`/neural-goals/${goal.id}/edit`)}
            >
              Edit Goal
            </NeuralActionButton>

            {isPlanned && (
              <NeuralActionButton
                variant="primary"
                presentation="full"
                icon={<Rocket className="h-4 w-4" aria-hidden="true" />}
                onClick={() => {
                  setActivationError(null);
                  setConfirmActivateOpen(true);
                }}
              >
                Start Learning
              </NeuralActionButton>
            )}

            {isActive && (
              <>
                <NeuralActionButton
                  variant="neutral"
                  presentation="full"
                  icon={<Undo2 className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    setDeactivationError(null);
                    setConfirmDeactivateOpen(true);
                  }}
                >
                  Move to Upcoming
                </NeuralActionButton>
                <NeuralActionButton
                  variant="primary"
                  presentation="full"
                  icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => navigate(`/categories/${goal.slug}`)}
                >
                  Open Category
                </NeuralActionButton>
              </>
            )}

            {isArchived && (
              <NeuralActionButton
                variant="neutral"
                presentation="full"
                loading={restoreLoading}
                icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleRestore()}
              >
                Restore Goal
              </NeuralActionButton>
            )}
          </div>
        </div>
      </header>

      {/* Archived notice */}
      {isArchived && (
        <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3 text-xs text-muted">
          <Archive className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <p>
            This goal is currently archived and cannot be activated directly. Restore it first to return it to your active learning workspace.
          </p>
        </div>
      )}

      {/* Neural References Workspace */}
      <section
        aria-labelledby="neural-references-heading"
        className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 id="neural-references-heading" className="text-base font-bold text-ink">
                Neural References
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink">
                <Link2 className="h-3 w-3 text-accent" aria-hidden="true" />
                <span>
                  {goal.references.length}{' '}
                  {goal.references.length === 1 ? 'Resource' : 'Resources'}
                </span>
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Curate documentation, courses, videos, articles, repositories, and roadmaps for {goal.name}. Saved references stay attached when you activate this goal.
            </p>
          </div>
        </div>

        {referencesError && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400"
          >
            {referencesError}
          </div>
        )}

        <NeuralReferencesEditor
          references={goal.references}
          onChange={handleReferencesChange}
          emptyMessage={`No learning references saved for ${goal.name} yet. Add documentation, courses, videos, repositories, or language resources to prepare before starting.`}
        />
      </section>

      {/* Start Learning Activation Confirmation */}
      <NeuralConfirmDialog
        open={confirmActivateOpen}
        onClose={() => {
          if (!activationLoading) {
            setConfirmActivateOpen(false);
            setActivationError(null);
          }
        }}
        onConfirm={handleConfirmActivation}
        title={`Start Learning ${goal.name}?`}
        subtitle="Promote Neural Goal to Active Category"
        description={
          <div className="space-y-2">
            <p>
              <strong>{goal.name}</strong> will be promoted into an active learning category at{' '}
              <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">
                /categories/{goal.slug}
              </code>.
            </p>
            <p className="text-xs text-muted">
              {goal.references.length > 0
                ? `All ${goal.references.length} saved Neural ${
                    goal.references.length === 1 ? 'Reference' : 'References'
                  }, along with its icon, accent color, and priority, will be preserved.`
                : 'Its identity, icon, accent color, and priority will be preserved. You can add Neural References anytime after activation.'}{' '}
              No placeholder notes or synthetic roadmaps will be created.
            </p>
          </div>
        }
        confirmLabel="Start Learning"
        confirmVariant="primary"
        loading={activationLoading}
        errorMessage={activationError}
        icon={<Rocket className="h-5 w-5" aria-hidden="true" />}
      />

      {/* Move to Upcoming Confirmation */}
      <NeuralConfirmDialog
        open={confirmDeactivateOpen}
        onClose={() => {
          if (!deactivationLoading) {
            setConfirmDeactivateOpen(false);
            setDeactivationError(null);
          }
        }}
        onConfirm={handleConfirmDeactivation}
        title="Move to Upcoming?"
        subtitle="Return active category to planned Neural Goals"
        description={
          <p>
            <strong>{goal.name}</strong> will return to your upcoming Neural Goals and will be removed from your active categories and sidebar. Your saved Neural References and goal preferences will be preserved.
          </p>
        }
        confirmLabel="Move to Upcoming"
        confirmVariant="primary"
        loading={deactivationLoading}
        errorMessage={deactivationError}
        icon={<Undo2 className="h-5 w-5" aria-hidden="true" />}
      />
    </div>
  );
}
