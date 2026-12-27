import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArchiveRestore,
  Laptop,
  Loader2,
  LogOut,
  Monitor,
  Pencil,
  RefreshCw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  assignSessionToDevice,
  listDevicesAndSessions,
  registerDevice,
  renameDevice,
  restoreDevice,
  type AuthorizedSessionInfo,
  type OwnerDeviceInfo,
} from '@/lib/supabase/authGate';
import {
  detectCoarseDeviceMetadata,
  formatBrowserOsLabel,
  formatFallbackDeviceName,
  formatLastActiveLabel,
  suggestDeviceName,
  type DeviceClass,
} from '@/lib/device';
import { extractSessionIdFromJwt } from '@/lib/supabase/sessionLifecycle';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import { SettingCard } from '@/components/settings/SettingCard';
import { NeuralModal } from '@/components/ui/NeuralModal';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';

function getDeviceIcon(deviceClass: DeviceClass | string | null | undefined, deviceName?: string) {
  if (deviceClass === 'mobile') return Smartphone;
  if (deviceClass === 'tablet') return Tablet;
  if (deviceClass === 'desktop') return Laptop;

  const lower = (deviceName || '').toLowerCase();
  if (lower.includes('iphone') || lower.includes('phone') || lower.includes('android')) {
    return Smartphone;
  }
  if (lower.includes('ipad') || lower.includes('tablet')) {
    return Tablet;
  }
  if (lower.includes('mac') || lower.includes('laptop') || lower.includes('book')) {
    return Laptop;
  }
  return Monitor;
}

interface IconTooltipButtonProps {
  label: string;
  tooltip: string;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  destructive?: boolean;
  children: ReactNode;
  testId?: string;
}

function IconTooltipButton({
  label,
  tooltip,
  onClick,
  disabled = false,
  loading = false,
  destructive = false,
  children,
  testId,
}: IconTooltipButtonProps) {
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
    const tw = tooltipRef.current.offsetWidth || 100;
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
  }, [open, tooltip, updatePosition]);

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

  const toneClasses = destructive
    ? 'border-line bg-surface-2/40 text-rose-600 dark:text-rose-400 hover:border-rose-500/35 hover:bg-rose-500/10'
    : 'border-line bg-surface-2/40 text-muted hover:bg-surface-2 hover:text-ink';

  return (
    <>
      <span
        ref={anchorRef}
        className="inline-flex"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
      >
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onClick?.();
          }}
          disabled={disabled || loading}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          aria-label={label}
          aria-describedby={open ? tooltipId : undefined}
          data-testid={testId}
          className={`inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg border transition focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${toneClasses}`}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : children}
        </button>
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
            {tooltip}
          </div>,
          document.body
        )}
    </>
  );
}

interface UnifiedDeviceRow {
  id: string;
  kind: 'registered' | 'unnamed';
  displayName: string;
  browserOs: string;
  lastActiveIso: string | null;
  deviceClass: DeviceClass | string | null;
  isCurrent: boolean;
  sessionCount: number;
  device?: OwnerDeviceInfo;
  sessions: AuthorizedSessionInfo[];
}

type NameModalState =
  | {
      kind: 'name-current-session';
      session: AuthorizedSessionInfo;
      browserOs: string;
    }
  | {
      kind: 'rename-device';
      device: OwnerDeviceInfo;
    }
  | null;

export function NeuralDevicesSection() {
  const { session, isAuthenticated, isTerminating, signOut } = useAuth();
  const clientSessionId = useMemo(
    () => extractSessionIdFromJwt(session?.access_token),
    [session?.access_token]
  );
  const localMeta = useMemo(() => detectCoarseDeviceMetadata(), []);

  const [devices, setDevices] = useState<OwnerDeviceInfo[]>([]);
  const [sessions, setSessions] = useState<AuthorizedSessionInfo[]>([]);
  const [serverCurrentSessionId, setServerCurrentSessionId] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  // Naming / renaming modal state
  const [nameModal, setNameModal] = useState<NameModalState>(null);
  const [setupMode, setSetupMode] = useState<'new' | 'existing'>('new');
  const [deviceNameInput, setDeviceNameInput] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [pendingRetryDevice, setPendingRetryDevice] = useState<OwnerDeviceInfo | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Sign-out confirmation modal state
  const [signOutRow, setSignOutRow] = useState<UnifiedDeviceRow | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // Inline row detail disclosure (only when a registered device has multiple sessions)
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [mutatingRowId, setMutatingRowId] = useState<string | null>(null);
  const [isModalSubmitting, setIsModalSubmitting] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const modalTitleId = useId();
  const modalDescId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const loadDevices = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setLoadFailed(false);
    setBannerError(null);
    try {
      const res = await listDevicesAndSessions();
      if (!res.success) {
        setLoadFailed(true);
        logDiagnostic('warn', 'NEURAL_DEVICES_FETCH_FAILED', 'Unable to load devices.', {
          meta: { resourceType: 'auth', operation: 'fetch', errorCategory: 'DATABASE_ERROR' },
        });
        return;
      }
      setDevices(res.devices);
      setSessions(res.sessions);
      setServerCurrentSessionId(res.current_session_id);
      setHasLoaded(true);
    } catch (err) {
      setLoadFailed(true);
      logDiagnostic('warn', 'NEURAL_DEVICES_FETCH_FAILED', 'Unable to load devices.', {
        err,
        meta: { resourceType: 'auth', operation: 'fetch' },
      });
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const effectiveCurrentSessionId = serverCurrentSessionId ?? clientSessionId;

  const activeDevices = useMemo(() => devices.filter((d) => !d.is_archived), [devices]);
  const archivedDevices = useMemo(() => devices.filter((d) => d.is_archived), [devices]);

  const unifiedRows = useMemo<UnifiedDeviceRow[]>(() => {
    const isSessionCurrent = (s: AuthorizedSessionInfo) =>
      Boolean(s.is_current || (effectiveCurrentSessionId && s.session_id === effectiveCurrentSessionId));

    const sessionsByDevice = new Map<string, AuthorizedSessionInfo[]>();
    const unnamedSessions: AuthorizedSessionInfo[] = [];

    for (const s of sessions) {
      if (s.device_id) {
        const list = sessionsByDevice.get(s.device_id) ?? [];
        list.push(s);
        sessionsByDevice.set(s.device_id, list);
      } else {
        unnamedSessions.push(s);
      }
    }

    const rows: UnifiedDeviceRow[] = [];

    // 1. Registered devices with at least one authorized session (grouped into one row)
    for (const device of devices) {
      const deviceSessions = sessionsByDevice.get(device.id) ?? [];
      if (deviceSessions.length === 0) continue;

      const currentSess = deviceSessions.find(isSessionCurrent);
      const sortedSessions = [...deviceSessions].sort((a, b) => {
        const aTime = Date.parse(a.last_active_at ?? a.created_at) || 0;
        const bTime = Date.parse(b.last_active_at ?? b.created_at) || 0;
        return bTime - aTime;
      });
      const primarySession = currentSess ?? sortedSessions[0];
      const latestActivity =
        primarySession?.last_active_at ?? device.last_seen_at ?? primarySession?.created_at ?? null;

      rows.push({
        id: `device:${device.id}`,
        kind: 'registered',
        displayName: device.device_name,
        browserOs: formatBrowserOsLabel({
          browser_family: primarySession?.browser_family ?? (currentSess ? localMeta.browser_family : null),
          os_family: primarySession?.os_family ?? (currentSess ? localMeta.os_family : null),
        }),
        lastActiveIso: latestActivity,
        deviceClass: primarySession?.device_class ?? (currentSess ? localMeta.device_class : null),
        isCurrent: Boolean(currentSess),
        sessionCount: deviceSessions.length,
        device,
        sessions: sortedSessions,
      });
    }

    // 2. Unnamed (unassigned) authorized sessions rendered directly in the same list
    for (const sess of unnamedSessions) {
      const current = isSessionCurrent(sess);
      const meta = {
        browser_family: sess.browser_family ?? (current ? localMeta.browser_family : null),
        os_family: sess.os_family ?? (current ? localMeta.os_family : null),
      };

      rows.push({
        id: `session:${sess.session_id}`,
        kind: 'unnamed',
        displayName: formatFallbackDeviceName(meta),
        browserOs: formatBrowserOsLabel(meta),
        lastActiveIso: sess.last_active_at ?? sess.created_at ?? null,
        deviceClass: sess.device_class ?? (current ? localMeta.device_class : null),
        isCurrent: current,
        sessionCount: 1,
        sessions: [sess],
      });
    }

    // Sort: Current session first, then by most recent observed activity
    rows.sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      const aTs = a.lastActiveIso ? Date.parse(a.lastActiveIso) || 0 : 0;
      const bTs = b.lastActiveIso ? Date.parse(b.lastActiveIso) || 0 : 0;
      return bTs - aTs;
    });

    return rows;
  }, [devices, sessions, effectiveCurrentSessionId, localMeta]);

  const openNameModalForRow = (row: UnifiedDeviceRow) => {
    if (loadFailed || !hasLoaded || isModalSubmitting) return;
    setModalError(null);
    setPendingRetryDevice(null);

    if (row.kind === 'registered' && row.device) {
      setDeviceNameInput(row.device.device_name);
      setNameModal({ kind: 'rename-device', device: row.device });
      return;
    }

    if (row.kind === 'unnamed' && row.isCurrent && row.sessions[0]) {
      setSetupMode('new');
      setDeviceNameInput(suggestDeviceName(localMeta));
      setSelectedExistingId(activeDevices[0]?.id ?? '');
      setNameModal({
        kind: 'name-current-session',
        session: row.sessions[0],
        browserOs: row.browserOs,
      });
    }
  };

  const openSetupForEmpty = () => {
    if (loadFailed || !hasLoaded || isModalSubmitting) return;
    setModalError(null);
    setPendingRetryDevice(null);
    setSetupMode('new');
    setDeviceNameInput(suggestDeviceName(localMeta));
    setSelectedExistingId(activeDevices[0]?.id ?? '');
    setNameModal({
      kind: 'name-current-session',
      session: sessions[0] ?? {
        session_id: effectiveCurrentSessionId || '',
        device_id: null,
        auth_method: 'pin',
        os_family: localMeta.os_family,
        browser_family: localMeta.browser_family,
        device_class: localMeta.device_class,
        created_at: new Date().toISOString(),
        last_active_at: new Date().toISOString(),
        is_current: true,
      },
      browserOs: formatBrowserOsLabel(localMeta),
    });
  };

  const handleRetryAssign = async (device: OwnerDeviceInfo) => {
    if (isModalSubmitting) return;
    setIsModalSubmitting(true);
    setModalError(null);
    try {
      const res = await assignSessionToDevice(device.id);
      if (res.success) {
        setPendingRetryDevice(null);
        setNameModal(null);
        await loadDevices();
      } else {
        setModalError('Unable to finish linking this device. Please try again.');
      }
    } finally {
      setIsModalSubmitting(false);
    }
  };

  const handleNameModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameModal || isModalSubmitting) return;
    setModalError(null);

    if (pendingRetryDevice) {
      await handleRetryAssign(pendingRetryDevice);
      return;
    }

    if (nameModal.kind === 'rename-device') {
      const trimmed = deviceNameInput.trim();
      if (!trimmed) {
        setModalError('Enter a device name.');
        return;
      }
      if (trimmed === nameModal.device.device_name) {
        setNameModal(null);
        return;
      }

      setIsModalSubmitting(true);
      setMutatingRowId(`device:${nameModal.device.id}`);
      try {
        const res = await renameDevice(nameModal.device.id, trimmed);
        if (res.success) {
          setNameModal(null);
          await loadDevices();
        } else if (res.code === 'DUPLICATE_DEVICE_NAME') {
          setModalError('Another active device already uses this name.');
        } else {
          setModalError('Unable to rename this device. Please try again.');
        }
      } finally {
        setIsModalSubmitting(false);
        setMutatingRowId(null);
      }
      return;
    }

    // Naming current unnamed session
    if (setupMode === 'new') {
      const trimmed = deviceNameInput.trim();
      if (!trimmed) {
        setModalError('Enter a device name.');
        return;
      }
      setIsModalSubmitting(true);
      setMutatingRowId(`session:${nameModal.session.session_id}`);
      try {
        const res = await registerDevice(trimmed);
        if (res.success) {
          setNameModal(null);
          await loadDevices();
        } else if (res.device_registered && !res.session_assigned && res.device) {
          setPendingRetryDevice(res.device);
          setModalError('Device was saved, but this browser could not be linked yet.');
          await loadDevices();
        } else if (res.code === 'DUPLICATE_DEVICE_NAME') {
          setModalError('An active device with this name already exists.');
        } else {
          setModalError('Unable to save this device. Please try again.');
        }
      } finally {
        setIsModalSubmitting(false);
        setMutatingRowId(null);
      }
      return;
    }

    if (!selectedExistingId) {
      setModalError('Select a device.');
      return;
    }

    setIsModalSubmitting(true);
    setMutatingRowId(`session:${nameModal.session.session_id}`);
    try {
      const res = await assignSessionToDevice(selectedExistingId);
      if (res.success) {
        setNameModal(null);
        await loadDevices();
      } else {
        setModalError('Unable to link this browser to the selected device.');
      }
    } finally {
      setIsModalSubmitting(false);
      setMutatingRowId(null);
    }
  };

  const handleConfirmSignOut = async () => {
    if (!signOutRow || !signOutRow.isCurrent || isTerminating) return;
    setSignOutError(null);
    setMutatingRowId(signOutRow.id);
    try {
      await signOut();
      setSignOutRow(null);
    } catch {
      setSignOutError('Unable to sign out right now. Please try again.');
    } finally {
      setMutatingRowId(null);
    }
  };

  const handleRestoreDevice = async (device: OwnerDeviceInfo) => {
    if (mutatingRowId) return;
    setBannerError(null);
    setMutatingRowId(`archived:${device.id}`);
    try {
      const res = await restoreDevice(device.id);
      if (res.success) {
        await loadDevices();
      } else if (res.code === 'DUPLICATE_DEVICE_NAME') {
        setBannerError('An active device already uses this name. Rename it before restoring.');
      } else {
        setBannerError('Unable to restore this device right now.');
      }
    } finally {
      setMutatingRowId(null);
    }
  };

  return (
    <>
      <SettingCard
        layout="stacked"
        title="Neural Devices"
        description="Manage devices with access to your workspace."
        headerAction={
          <IconTooltipButton
            label="Refresh devices"
            tooltip="Refresh devices"
            onClick={() => void loadDevices()}
            disabled={loading || Boolean(mutatingRowId)}
            loading={loading && hasLoaded}
            testId="refresh-devices-button"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </IconTooltipButton>
        }
      >
        <div className="space-y-3">
          {bannerError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{bannerError}</span>
            </div>
          )}

          {/* Loading State */}
          {loading && !hasLoaded ? (
            <div className="divide-y divide-line/60 rounded-xl border border-line bg-surface">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="flex items-center justify-between gap-4 px-4 py-4">
                  <div className="flex items-center gap-3.5">
                    <div className="h-10 w-10 rounded-xl bg-surface-2 animate-pulse" />
                    <div className="space-y-2">
                      <div className="h-3.5 w-36 rounded bg-surface-2 animate-pulse" />
                      <div className="h-3 w-28 rounded bg-surface-2 animate-pulse" />
                      <div className="h-2.5 w-32 rounded bg-surface-2 animate-pulse" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-9 w-9 rounded-lg bg-surface-2 animate-pulse" />
                    <div className="h-9 w-9 rounded-lg bg-surface-2 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : loadFailed ? (
            /* Error State */
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/20 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5 text-xs text-muted">
                <AlertCircle className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span>Couldn&apos;t load devices.</span>
              </div>
              <NeuralActionButton
                variant="neutral"
                presentation="compact"
                loading={loading}
                onClick={() => void loadDevices()}
              >
                Retry
              </NeuralActionButton>
            </div>
          ) : unifiedRows.length === 0 ? (
            /* Empty State */
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/20 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted">No devices registered.</p>
              {isAuthenticated && effectiveCurrentSessionId && (
                <NeuralActionButton
                  variant="neutral"
                  presentation="compact"
                  onClick={openSetupForEmpty}
                >
                  Name This Device
                </NeuralActionButton>
              )}
            </div>
          ) : (
            /* Unified Signed-In Devices List */
            <div
              className="divide-y divide-line/60 rounded-xl border border-line bg-surface"
              data-testid="unified-devices-list"
            >
              {unifiedRows.map((row) => {
                const Icon = getDeviceIcon(row.deviceClass, row.displayName);
                const isRowMutating = mutatingRowId === row.id;
                const canRename = row.kind === 'registered' || row.isCurrent;
                const canSignOut = row.isCurrent;
                const isExpanded = expandedRowId === row.id && row.sessionCount > 1;

                const renameTooltip =
                  row.kind === 'registered'
                    ? 'Rename device'
                    : row.isCurrent
                      ? 'Name device'
                      : 'Remote naming requires backend approval';

                const signOutTooltip = canSignOut
                  ? row.sessionCount > 1
                    ? 'Sign out'
                    : row.isCurrent
                      ? 'Sign out'
                      : 'Sign out this device'
                  : 'Remote sign-out requires backend approval';

                return (
                  <div key={row.id} data-testid={`device-row-${row.id}`}>
                    <div className="flex items-center justify-between gap-3 px-4 py-4">
                      {/* Left: Icon + Name + This session + Browser/OS + Last active */}
                      <div
                        className={`flex min-w-0 flex-1 items-center gap-3.5 ${
                          row.sessionCount > 1 ? 'cursor-pointer' : ''
                        }`}
                        onClick={() => {
                          if (row.sessionCount > 1) {
                            setExpandedRowId((prev) => (prev === row.id ? null : row.id));
                          }
                        }}
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2/50 text-muted">
                          <Icon className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-ink break-words">
                              {row.displayName}
                            </p>
                            {row.isCurrent && (
                              <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                This session
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-muted">
                            {row.browserOs}
                            {row.sessionCount > 1 ? ` · ${row.sessionCount} sessions` : ''}
                          </p>

                          <p className="text-xs text-muted/85">
                            {formatLastActiveLabel(row.lastActiveIso)}
                          </p>
                        </div>
                      </div>

                      {/* Right: Two icon-only actions (Pencil & LogOut) */}
                      <div className="flex shrink-0 items-center gap-2">
                        <IconTooltipButton
                          label={
                            row.kind === 'registered'
                              ? `Rename ${row.displayName}`
                              : `Name ${row.displayName}`
                          }
                          tooltip={renameTooltip}
                          onClick={() => openNameModalForRow(row)}
                          disabled={!canRename || Boolean(mutatingRowId)}
                          loading={isRowMutating && Boolean(nameModal)}
                          testId={`device-rename-${row.id}`}
                        >
                          <Pencil className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                        </IconTooltipButton>

                        <IconTooltipButton
                          label={
                            canSignOut
                              ? `Sign out ${row.displayName}`
                              : `Sign out ${row.displayName} (unavailable)`
                          }
                          tooltip={signOutTooltip}
                          onClick={() => {
                            setSignOutError(null);
                            setSignOutRow(row);
                          }}
                          disabled={!canSignOut || isTerminating || Boolean(mutatingRowId)}
                          loading={isRowMutating && Boolean(signOutRow)}
                          destructive
                          testId={`device-signout-${row.id}`}
                        >
                          <LogOut className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                        </IconTooltipButton>
                      </div>
                    </div>

                    {/* Optional multi-session breakdown when row is selected */}
                    {isExpanded && (
                      <div className="border-t border-line/50 bg-surface-2/20 px-4 py-2.5 pl-16 space-y-1.5">
                        {row.sessions.map((sess) => {
                          const isCurr = Boolean(
                            sess.is_current ||
                              (effectiveCurrentSessionId &&
                                sess.session_id === effectiveCurrentSessionId)
                          );
                          return (
                            <div
                              key={sess.session_id}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-ink">
                                  {formatBrowserOsLabel(sess)}
                                </span>
                                <span>· {sess.auth_method === 'passkey' ? 'Passkey' : 'PIN'}</span>
                                {isCurr && (
                                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                    This session
                                  </span>
                                )}
                              </div>
                              <span>
                                {formatLastActiveLabel(sess.last_active_at ?? sess.created_at)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Compact Secondary Disclosure for Archived Devices */}
          {hasLoaded && !loadFailed && archivedDevices.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowArchived((prev) => !prev)}
                className="text-xs font-medium text-muted transition hover:text-ink cursor-pointer"
              >
                {showArchived
                  ? `Hide archived devices (${archivedDevices.length})`
                  : `Archived devices (${archivedDevices.length})`}
              </button>

              {showArchived && (
                <div className="mt-2 divide-y divide-line/60 rounded-xl border border-line bg-surface-2/20">
                  {archivedDevices.map((device) => (
                    <div
                      key={device.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-muted truncate">
                          {device.device_name}
                        </p>
                        <p className="text-[11px] text-muted">
                          {formatLastActiveLabel(device.last_seen_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRestoreDevice(device)}
                        disabled={Boolean(mutatingRowId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 disabled:opacity-50 cursor-pointer"
                      >
                        <ArchiveRestore className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </SettingCard>

      {/* Name / Rename Device Modal */}
      <NeuralModal
        open={Boolean(nameModal)}
        onClose={() => setNameModal(null)}
        ariaLabelledBy={modalTitleId}
        ariaDescribedBy={modalDescId}
        maxWidthClassName="max-w-[440px]"
        initialFocusRef={nameInputRef}
        preventClose={isModalSubmitting}
      >
        <form onSubmit={handleNameModalSubmit}>
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 id={modalTitleId} className="text-base font-semibold text-ink">
                {nameModal?.kind === 'rename-device' ? 'Rename Device' : 'Name This Device'}
              </h2>
              <p id={modalDescId} className="mt-0.5 text-xs text-muted">
                {nameModal?.kind === 'rename-device'
                  ? `Update the name for ${nameModal.device.device_name}.`
                  : nameModal
                    ? `Detected browser: ${nameModal.browserOs}`
                    : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNameModal(null)}
              disabled={isModalSubmitting}
              aria-label="Close dialog"
              className="rounded-lg p-1 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-4 px-5 py-4">
            {pendingRetryDevice ? (
              <div className="rounded-xl border border-line bg-surface-2/40 p-3.5 text-xs text-ink">
                <p className="font-medium">
                  &quot;{pendingRetryDevice.device_name}&quot; was saved.
                </p>
                <p className="mt-1 text-muted">
                  Select Save to finish linking this browser.
                </p>
              </div>
            ) : (
              <>
                {nameModal?.kind === 'name-current-session' && activeDevices.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-2/40 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSetupMode('new');
                        setModalError(null);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                        setupMode === 'new'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Create new name
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSetupMode('existing');
                        setModalError(null);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                        setupMode === 'existing'
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Use existing device
                    </button>
                  </div>
                )}

                {nameModal?.kind === 'rename-device' || setupMode === 'new' ? (
                  <div className="space-y-1.5">
                    <label htmlFor="neural-device-name" className="block text-xs font-medium text-ink">
                      Device name
                    </label>
                    <input
                      ref={nameInputRef}
                      id="neural-device-name"
                      type="text"
                      maxLength={60}
                      value={deviceNameInput}
                      onChange={(e) => setDeviceNameInput(e.target.value)}
                      placeholder="e.g. Renish's MacBook"
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-muted/60 focus:border-accent focus:outline-hidden"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="neural-existing-device"
                      className="block text-xs font-medium text-ink"
                    >
                      Existing device
                    </label>
                    <select
                      id="neural-existing-device"
                      value={selectedExistingId}
                      onChange={(e) => setSelectedExistingId(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-hidden"
                    >
                      {activeDevices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.device_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {modalError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{modalError}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-2/40 px-5 py-3.5">
            <NeuralActionButton
              type="button"
              variant="neutral"
              presentation="compact"
              disabled={isModalSubmitting}
              onClick={() => setNameModal(null)}
            >
              Cancel
            </NeuralActionButton>
            <NeuralActionButton
              type="submit"
              variant="primary"
              presentation="compact"
              loading={isModalSubmitting}
              disabled={
                !pendingRetryDevice &&
                (nameModal?.kind === 'rename-device' || setupMode === 'new') &&
                !deviceNameInput.trim()
              }
            >
              Save
            </NeuralActionButton>
          </div>
        </form>
      </NeuralModal>

      {/* Sign Out Confirmation Dialog */}
      <NeuralConfirmDialog
        open={Boolean(signOutRow)}
        onClose={() => setSignOutRow(null)}
        onConfirm={handleConfirmSignOut}
        title="Sign out of this device?"
        subtitle={signOutRow?.displayName}
        description={
          <div className="space-y-2">
            <p>
              This will remove the selected device&apos;s access to your workspace until it signs in
              again.
            </p>
            {signOutRow && signOutRow.sessionCount > 1 && (
              <p className="text-xs text-muted">
                This will sign out your current browser session on this device.
              </p>
            )}
          </div>
        }
        confirmLabel="Sign Out"
        confirmVariant="danger"
        loading={isTerminating}
        errorMessage={signOutError}
        icon={<LogOut className="h-5 w-5" aria-hidden="true" />}
      />
    </>
  );
}
