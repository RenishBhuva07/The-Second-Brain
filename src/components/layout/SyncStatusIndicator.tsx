import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatRelativeTime } from '@/lib/format';
import {
  getSyncStatusDetailsSnapshot,
  subscribeSyncStatusDetails,
  type SyncStatusDetails,
} from '@/lib/supabase/personalDataService';

interface SyncStatusIndicatorProps {
  className?: string;
}

type VisualSyncState = 'synced' | 'syncing' | 'pending' | 'offline' | 'standby' | 'error' | 'auth_revoked';

interface VisualPalette {
  label: string;
  dotClass: string;
  badgeClass: string;
  triggerClass: string;
  gradTop: string;
  gradBottom: string;
  stroke: string;
  accent: string;
}

const PALETTES: Record<VisualSyncState, VisualPalette> = {
  synced: {
    label: 'Synced',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    triggerClass: 'border-emerald-500/30 bg-emerald-500/10 hover:border-emerald-500/50',
    gradTop: 'rgba(16, 185, 129, 0.34)',
    gradBottom: 'rgba(5, 150, 105, 0.14)',
    stroke: '#10b981',
    accent: '#10b981',
  },
  syncing: {
    label: 'Syncing',
    dotClass: 'bg-sky-500 animate-pulse',
    badgeClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
    triggerClass: 'border-sky-500/35 bg-sky-500/12 hover:border-sky-500/55',
    gradTop: 'rgba(56, 189, 248, 0.36)',
    gradBottom: 'rgba(2, 132, 199, 0.14)',
    stroke: '#0ea5e9',
    accent: '#0ea5e9',
  },
  pending: {
    label: 'Pending changes',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
    triggerClass: 'border-amber-500/35 bg-amber-500/12 hover:border-amber-500/55',
    gradTop: 'rgba(245, 158, 11, 0.34)',
    gradBottom: 'rgba(217, 119, 6, 0.14)',
    stroke: '#f59e0b',
    accent: '#f59e0b',
  },
  offline: {
    label: 'Offline',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    badgeClass: 'bg-surface-2 text-muted',
    triggerClass: 'border-line bg-surface/85 hover:border-accent/40',
    gradTop: 'rgba(148, 163, 184, 0.28)',
    gradBottom: 'rgba(100, 116, 139, 0.12)',
    stroke: '#94a3b8',
    accent: '#94a3b8',
  },
  standby: {
    label: 'Awaiting sync',
    dotClass: 'bg-slate-400 dark:bg-slate-500',
    badgeClass: 'bg-surface-2 text-muted',
    triggerClass: 'border-line bg-surface/85 hover:border-accent/40',
    gradTop: 'rgba(148, 163, 184, 0.26)',
    gradBottom: 'rgba(100, 116, 139, 0.10)',
    stroke: '#94a3b8',
    accent: '#94a3b8',
  },
  error: {
    label: 'Sync error',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
    triggerClass: 'border-rose-500/35 bg-rose-500/12 hover:border-rose-500/55',
    gradTop: 'rgba(244, 63, 94, 0.34)',
    gradBottom: 'rgba(225, 29, 72, 0.14)',
    stroke: '#f43f5e',
    accent: '#f43f5e',
  },
  auth_revoked: {
    label: 'Session ended',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
    triggerClass: 'border-rose-500/35 bg-rose-500/12 hover:border-rose-500/55',
    gradTop: 'rgba(244, 63, 94, 0.34)',
    gradBottom: 'rgba(225, 29, 72, 0.14)',
    stroke: '#f43f5e',
    accent: '#f43f5e',
  },
};

function resolveVisualState(details: SyncStatusDetails): {
  visualState: VisualSyncState;
  description: string;
} {
  if (details.status === 'auth_revoked' || details.isAuthRevoked) {
    return {
      visualState: 'auth_revoked',
      description: 'Your session has ended or been revoked. Sign in again to resume sync.',
    };
  }

  if (details.isOffline) {
    return {
      visualState: 'offline',
      description:
        details.pendingCount > 0
          ? 'Browser is offline. Pending changes will sync once reconnected.'
          : 'Browser is offline. Local cache remains available.',
    };
  }

  if (details.status === 'syncing') {
    return {
      visualState: 'syncing',
      description: 'Synchronizing workspace changes with Supabase…',
    };
  }

  if (details.status === 'error') {
    return {
      visualState: 'error',
      description: 'Could not synchronize one or more changes with Supabase.',
    };
  }

  if (details.status === 'pending') {
    return {
      visualState: 'pending',
      description: 'Changes are queued locally and waiting to sync to Supabase.',
    };
  }

  if (details.status === 'synced' && details.hasConfirmedSync) {
    return {
      visualState: 'synced',
      description: 'All confirmed changes are saved to Supabase.',
    };
  }

  if (!details.isConfigured) {
    return {
      visualState: 'standby',
      description: 'Supabase environment is not configured. Running locally.',
    };
  }

  if (!details.isSyncEnabled) {
    return {
      visualState: 'standby',
      description: 'Cloud synchronization is currently paused.',
    };
  }

  if (!details.isAuthenticated) {
    return {
      visualState: 'standby',
      description: 'Sign in to synchronize workspace data with Supabase.',
    };
  }

  return {
    visualState: 'standby',
    description: 'No confirmed Supabase synchronization yet in this session.',
  };
}

function formatSyncTimestamp(ts: number): string {
  const relative = formatRelativeTime(ts);
  const clock = new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${relative} (${clock})`;
}

const CLOUD_PATH =
  'M6.75 18.25H17.25A3.75 3.75 0 0 0 17.5 10.76A5.5 5.5 0 0 0 6.9 9.55A4.36 4.36 0 0 0 6.75 18.25Z';

function GlassCloudIcon({ visualState }: { visualState: VisualSyncState }) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const palette = PALETTES[visualState];

  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[19px] w-[19px] overflow-visible"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`cloud-fill-${uid}`} x1="4" y1="5" x2="20" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.gradTop} />
          <stop offset="100%" stopColor={palette.gradBottom} />
        </linearGradient>
        <linearGradient id={`cloud-sheen-${uid}`} x1="7" y1="5" x2="15" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.04" />
        </linearGradient>
        <clipPath id={`cloud-clip-${uid}`}>
          <path d={CLOUD_PATH} />
        </clipPath>
      </defs>

      {/* Translucent tinted glass body */}
      <path
        d={CLOUD_PATH}
        fill={`url(#cloud-fill-${uid})`}
        stroke={palette.stroke}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />

      {/* Restrained inner glass reflection along upper dome */}
      <g clipPath={`url(#cloud-clip-${uid})`}>
        <path
          d="M7.6 9.8C8.35 6.85 11.4 5.35 14.35 6.1C15.55 6.4 16.5 7.15 17.1 8.15"
          stroke={`url(#cloud-sheen-${uid})`}
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <ellipse
          cx="11.5"
          cy="17.85"
          rx="5.4"
          ry="0.9"
          fill="#ffffff"
          fillOpacity="0.14"
        />
      </g>

      {/* State micro-indicator inside the cloud */}
      {visualState === 'synced' && (
        <path
          d="M9.5 13.75L11.2 15.45L14.75 11.9"
          stroke={palette.accent}
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {visualState === 'syncing' && (
        <g
          className="animate-spin motion-reduce:animate-none"
          style={{ transformOrigin: '12px 13.75px', animationDuration: '1.6s' }}
        >
          <path
            d="M9.75 13.75A2.25 2.25 0 0 1 13.6 12.16"
            stroke={palette.accent}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M14.25 13.75A2.25 2.25 0 0 1 10.4 15.34"
            stroke={palette.accent}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      )}

      {visualState === 'pending' && (
        <g>
          <circle
            cx="12"
            cy="13.75"
            r="2.2"
            stroke={palette.accent}
            strokeWidth="1.35"
          />
          <path
            d="M12 12.7V13.85L12.8 14.3"
            stroke={palette.accent}
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {visualState === 'offline' && (
        <path
          d="M9.35 16.15L14.65 11.35"
          stroke={palette.accent}
          strokeWidth="1.55"
          strokeLinecap="round"
        />
      )}

      {visualState === 'standby' && (
        <circle
          cx="12"
          cy="13.75"
          r="1.35"
          fill={palette.accent}
          fillOpacity="0.85"
        />
      )}

      {visualState === 'error' && (
        <g>
          <path
            d="M12 11.55V14.05"
            stroke={palette.accent}
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <circle cx="12" cy="15.8" r="0.85" fill={palette.accent} />
        </g>
      )}
    </svg>
  );
}

type CardPlacement = 'right' | 'bottom' | 'top';

interface TooltipPosition {
  top: number;
  left: number;
  arrowOffset: number;
  placement: CardPlacement;
  ready: boolean;
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Glass-style Supabase synchronization status indicator with hover/focus telemetry tooltip.
 */
export const SyncStatusIndicator: React.FC<SyncStatusIndicatorProps> = ({
  className = '',
}) => {
  const [details, setDetails] = useState<SyncStatusDetails>(() =>
    getSyncStatusDetailsSnapshot()
  );
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<TooltipPosition>({
    top: 0,
    left: 0,
    arrowOffset: 0,
    placement: 'right',
    ready: false,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    return subscribeSyncStatusDetails((next) => {
      setDetails(next);
    });
  }, []);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || !tooltipRef.current || typeof window === 'undefined') return;
    const anchor = triggerRef.current.getBoundingClientRect();
    const sidebarEl = triggerRef.current.closest('aside');
    const sidebarRight = sidebarEl ? sidebarEl.getBoundingClientRect().right : anchor.right;
    const tw = tooltipRef.current.offsetWidth;
    const th = tooltipRef.current.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const gap = 8;

    let placement: CardPlacement = 'right';
    let left = sidebarRight + gap;
    let top = anchor.top + anchor.height / 2 - th / 2;
    let arrowOffset = th / 2;

    if (left + tw <= vw - margin) {
      const iconCenterY = anchor.top + anchor.height / 2;
      top = Math.max(margin, Math.min(iconCenterY - th / 2, vh - th - margin));
      const arrowMin = Math.min(14, th / 2);
      const arrowMax = Math.max(arrowMin, th - 14);
      arrowOffset = Math.max(arrowMin, Math.min(iconCenterY - top, arrowMax));
    } else {
      const iconCenterX = anchor.left + anchor.width / 2;
      left = Math.max(margin, Math.min(iconCenterX - tw / 2, vw - tw - margin));
      const arrowMin = Math.min(14, tw / 2);
      const arrowMax = Math.max(arrowMin, tw - 14);
      arrowOffset = Math.max(arrowMin, Math.min(iconCenterX - left, arrowMax));

      if (anchor.bottom + gap + th <= vh - margin || anchor.top - gap - th < margin) {
        placement = 'bottom';
        top = Math.min(anchor.bottom + gap, vh - th - margin);
      } else {
        placement = 'top';
        top = Math.max(margin, anchor.top - th - gap);
      }
    }

    setPos({ top, left, arrowOffset, placement, ready: true });
  }, []);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    setVisible(false);
    if (!mounted) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setMounted(false);
      setPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const timer = window.setTimeout(() => {
      setMounted(false);
      setPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  useIsomorphicLayoutEffect(() => {
    if (!mounted) return;
    updatePosition();
  }, [mounted, details, updatePosition]);

  useEffect(() => {
    if (!open || !pos.ready) return;
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(raf);
  }, [open, pos.ready]);

  useEffect(() => {
    if (!mounted) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    const sidebarEl = triggerRef.current?.closest('aside');
    let resizeObserver: ResizeObserver | undefined;
    if (sidebarEl && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updatePosition());
      resizeObserver.observe(sidebarEl);
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      resizeObserver?.disconnect();
    };
  }, [mounted, updatePosition]);

  const { visualState, description } = resolveVisualState(details);
  const palette = PALETTES[visualState];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Supabase sync status: ${palette.label}`}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((prev) => !prev)}
        className={`group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${palette.triggerClass} ${className}`}
      >
        <GlassCloudIcon visualState={visualState} />
      </button>

      {mounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              opacity: visible ? 1 : 0,
              visibility: pos.ready ? 'visible' : 'hidden',
              transform: visible
                ? 'translate3d(0, 0, 0)'
                : pos.placement === 'bottom'
                  ? 'translate3d(0, -4px, 0)'
                  : pos.placement === 'top'
                    ? 'translate3d(0, 4px, 0)'
                    : 'translate3d(-4px, 0, 0)',
            }}
            className="pointer-events-none z-[120] w-[256px] transition-[opacity,transform] duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none"
          >
            <div className="relative rounded-[10px] border border-line bg-surface px-3.5 py-2.5 text-xs text-ink shadow-lift">
              <span
                aria-hidden="true"
                style={
                  pos.placement === 'right'
                    ? { top: pos.arrowOffset }
                    : { left: pos.arrowOffset }
                }
                className={
                  pos.placement === 'right'
                    ? 'pointer-events-none absolute -left-[5px] h-2 w-2 -translate-y-1/2 rotate-45 border-b border-l border-line bg-surface'
                    : pos.placement === 'bottom'
                      ? 'pointer-events-none absolute -top-[5px] h-2 w-2 -translate-x-1/2 rotate-45 border-l border-t border-line bg-surface'
                      : 'pointer-events-none absolute -bottom-[5px] h-2 w-2 -translate-x-1/2 rotate-45 border-b border-r border-line bg-surface'
                }
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
                  Cloud Sync
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none ${palette.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${palette.dotClass}`} aria-hidden="true" />
                  {palette.label}
                </span>
              </div>

              <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">{description}</p>

              <dl className="mt-2 space-y-1 border-t border-line/70 pt-2 text-[11.5px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted">Last synced</dt>
                  <dd className="font-medium text-ink">
                    {details.lastSyncedAt !== null
                      ? formatSyncTimestamp(details.lastSyncedAt)
                      : 'Not yet synced'}
                  </dd>
                </div>

                {details.pendingCount > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted">Pending changes</dt>
                    <dd className="font-semibold text-amber-600 dark:text-amber-400">
                      {details.pendingCount} {details.pendingCount === 1 ? 'item' : 'items'}
                    </dd>
                  </div>
                )}

                {details.errorMessage && (
                  <div className="pt-1">
                    <dt className="text-muted">Last error</dt>
                    <dd className="mt-0.5 break-words rounded-lg bg-rose-500/10 px-2 py-1 text-[10.5px] text-rose-600 dark:text-rose-400">
                      {details.errorMessage}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
