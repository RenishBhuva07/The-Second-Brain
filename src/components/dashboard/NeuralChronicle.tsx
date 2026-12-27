import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  BookOpenCheck,
  Bookmark,
  BookmarkMinus,
  FilePlus2,
  GraduationCap,
  History,
  Laptop,
  LogIn,
  LogOut,
  Pencil,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Star,
  StarOff,
  Target,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { AuthContext } from '@/context/AuthContext';
import { useNotes } from '@/context/NotesContext';
import { useCategories } from '@/context/CategoryContext';
import {
  describeChronicleEvent,
  fetchNeuralChronicleEvents,
  formatChronicleTime,
  groupChronicleEntriesByDate,
  subscribeNeuralChronicleRefresh,
  type NeuralChronicleEntry,
  type NeuralChronicleEventType,
} from '@/lib/supabase/neuralChronicleService';
import { formatDateTime } from '@/lib/format';
import { Skeleton } from '@/components/ui/Skeleton';

function getActivityIcon(eventType: NeuralChronicleEventType): LucideIcon {
  switch (eventType) {
    case 'NOTE_CREATED':
      return FilePlus2;
    case 'NOTE_UPDATED':
      return Pencil;
    case 'NOTE_DELETED':
      return Trash2;
    case 'NOTE_RESTORED':
    case 'NOTE_VERSION_RESTORED':
      return RotateCcw;
    case 'NOTE_READ':
      return BookOpenCheck;
    case 'NOTE_MARKED_LEARNED':
      return GraduationCap;
    case 'NOTE_MARKED_UNLEARNED':
      return RotateCcw;
    case 'REVISION_COMPLETED':
      return Sparkles;
    case 'BOOKMARK_ADDED':
      return Bookmark;
    case 'BOOKMARK_REMOVED':
      return BookmarkMinus;
    case 'FAVORITE_ADDED':
      return Star;
    case 'FAVORITE_REMOVED':
      return StarOff;
    case 'GOAL_CREATED':
    case 'GOAL_UPDATED':
    case 'GOAL_ACTIVATED':
    case 'GOAL_DEACTIVATED':
      return Target;
    case 'GOAL_ARCHIVED':
      return Archive;
    case 'GOAL_RESTORED':
      return ArchiveRestore;
    case 'GOAL_DELETED':
      return Trash2;
    case 'SIGNED_IN':
      return LogIn;
    case 'SIGNED_OUT':
      return LogOut;
    case 'OTHER_SESSIONS_REVOKED':
    case 'ALL_SESSIONS_REVOKED':
      return ShieldAlert;
    case 'DEVICE_REGISTERED':
    case 'DEVICE_RENAMED':
      return Laptop;
    default:
      return History;
  }
}

export interface AccessibleTooltipProps {
  label: string;
  children: ReactNode;
}

export function AccessibleTooltip({ label, children }: AccessibleTooltipProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  const updatePosition = useCallback(() => {
    if (!anchorRef.current || !tooltipRef.current || typeof window === 'undefined') return;
    const rect = anchorRef.current.getBoundingClientRect();
    const tw = tooltipRef.current.offsetWidth || 120;
    const th = tooltipRef.current.offsetHeight || 28;
    const gap = 8;

    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));

    let top = rect.top - th - gap;
    if (top < 8) {
      top = Math.min(window.innerHeight - th - 8, rect.bottom + gap);
    }

    setPos({ top, left, ready: true });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
  }, [open, label, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <>
      <span
        ref={anchorRef}
        className="inline-flex items-center"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-describedby={open ? tooltipId : undefined}
      >
        {children}
      </span>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              visibility: pos.ready ? 'visible' : 'hidden',
            }}
            className="pointer-events-none z-50 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink shadow-soft whitespace-nowrap"
          >
            {label}
          </div>,
          document.body
        )}
    </>
  );
}

export interface NeuralChronicleProps {
  refreshSignal?: number;
  onStatusChange?: (status: { loading: boolean; refreshing: boolean }) => void;
}

export function NeuralChronicle({ refreshSignal = 0, onStatusChange }: NeuralChronicleProps) {
  const auth = useContext(AuthContext);
  const user = auth?.user ?? null;
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const { getNoteById, getNoteBySlug } = useNotes();
  const { activeCategories, plannedGoals } = useCategories();

  const [entries, setEntries] = useState<NeuralChronicleEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const isFirstRefreshSignal = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onStatusChange?.({ loading, refreshing });
  }, [loading, refreshing, onStatusChange]);

  const loadChronicle = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      const requestId = ++requestIdRef.current;

      if (!isAuthenticated || !user?.id) {
        setEntries([]);
        setError(false);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (mode === 'refresh') {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(false);

      try {
        const rows = await fetchNeuralChronicleEvents({ userId: user.id });
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setEntries(rows);
        setError(false);
      } catch {
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setError(true);
      } finally {
        if (mountedRef.current && requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [isAuthenticated, user?.id]
  );

  // Fetch on page entry and authentication changes; clear immediately on sign-out
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      requestIdRef.current += 1;
      setEntries([]);
      setError(false);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    void loadChronicle('initial');
  }, [isAuthenticated, user?.id, loadChronicle]);

  // Trigger manual refresh when parent increments refreshSignal
  useEffect(() => {
    if (isFirstRefreshSignal.current) {
      isFirstRefreshSignal.current = false;
      return;
    }
    void loadChronicle('refresh');
  }, [refreshSignal, loadChronicle]);

  // Refresh when a confirmed local mutation notifies the in-memory bus
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    return subscribeNeuralChronicleRefresh(() => {
      void loadChronicle('refresh');
    });
  }, [isAuthenticated, user?.id, loadChronicle]);

  const resolveResourceHref = useCallback(
    (entry: NeuralChronicleEntry): string | null => {
      if (entry.resourceType === 'note') {
        const matchedNote =
          (entry.resourceId ? getNoteById(entry.resourceId) : undefined) ??
          (entry.resourceSlug ? getNoteBySlug(entry.resourceSlug) : undefined);
        return matchedNote ? `/notes/${matchedNote.meta.slug}` : null;
      }

      if (entry.resourceType === 'goal') {
        const activeCat = activeCategories.find(
          (c) => c.id === entry.resourceId || (entry.resourceSlug && c.slug === entry.resourceSlug)
        );
        if (activeCat) return `/categories/${activeCat.slug}`;

        const plannedGoal = plannedGoals.find(
          (g) => g.id === entry.resourceId || (entry.resourceSlug && g.slug === entry.resourceSlug)
        );
        if (plannedGoal) return `/neural-goals/${plannedGoal.id}`;
      }

      return null;
    },
    [getNoteById, getNoteBySlug, activeCategories, plannedGoals]
  );

  const dateGroups = useMemo(() => groupChronicleEntriesByDate(entries), [entries]);

  if (loading) {
    return (
      <div
        className="divide-y divide-line/60 border-t border-line/60"
        aria-busy="true"
        aria-label="Loading recent workspace activity"
        data-testid="neural-chronicle-loading"
      >
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 py-4">
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-40 rounded" />
                <Skeleton className="h-3.5 w-56 rounded" />
                <Skeleton className="h-3 w-32 rounded" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-14 shrink-0 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex flex-col items-start gap-3 border-t border-line/60 py-8 sm:flex-row sm:items-center sm:justify-between"
        role="alert"
        data-testid="neural-chronicle-error"
      >
        <div className="flex items-center gap-2.5 text-sm text-muted">
          <AlertCircle className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <span>Unable to load recent workspace activity.</span>
        </div>
        <button
          type="button"
          onClick={() => void loadChronicle('initial')}
          data-testid="neural-chronicle-retry"
          className="inline-flex shrink-0 items-center justify-center rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40 hover:text-accent cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center border-t border-line/60 py-16 text-center"
        data-testid="neural-chronicle-empty"
      >
        <History className="mb-3.5 h-7 w-7 text-muted/65 stroke-[1.5]" aria-hidden="true" />
        <p className="text-base font-semibold text-ink">No activity yet</p>
        <p className="mt-1.5 max-w-md text-sm text-muted">
          Workspace activity will appear here as you use The Second Brain.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8" data-testid="neural-chronicle-list">
      {dateGroups.map((group) => (
        <section key={group.dateKey} aria-label={group.label}>
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            {group.label}
          </h2>
          <ul className="divide-y divide-line/60 border-t border-line/60">
            {group.entries.map((entry) => {
              const Icon = getActivityIcon(entry.eventType);
              const actionLabel = describeChronicleEvent(entry.eventType);
              const resourceHref = resolveResourceHref(entry);
              const exactDateLabel = formatDateTime(entry.occurredAt);
              const localizedTime = formatChronicleTime(entry.occurredAt);

              return (
                <li
                  key={entry.id}
                  data-testid="neural-chronicle-row"
                  className="flex items-start justify-between gap-4 py-4"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2/50 text-muted">
                      <Icon className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-semibold text-ink leading-snug">
                        {actionLabel}
                      </p>

                      {entry.resourceTitle ? (
                        <p className="text-sm text-ink/85 break-words leading-snug">
                          {resourceHref ? (
                            <Link
                              to={resourceHref}
                              className="underline-offset-2 transition hover:text-accent hover:underline"
                            >
                              {entry.resourceTitle}
                            </Link>
                          ) : (
                            <span>{entry.resourceTitle}</span>
                          )}
                        </p>
                      ) : null}

                      <p className="inline-flex items-center gap-1.5 pt-0.5 text-xs text-muted">
                        <Laptop className="h-3.5 w-3.5 shrink-0 text-muted/80" aria-hidden="true" />
                        <span>{entry.deviceName}</span>
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 pt-0.5">
                    <AccessibleTooltip label={exactDateLabel}>
                      <time
                        dateTime={new Date(entry.occurredAt).toISOString()}
                        tabIndex={0}
                        className="cursor-default rounded-xs text-xs text-muted tabular-nums focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/60"
                      >
                        {localizedTime}
                      </time>
                    </AccessibleTooltip>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
