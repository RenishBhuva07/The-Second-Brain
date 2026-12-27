import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Laptop,
  Loader2,
  Monitor,
  Pencil,
  RefreshCw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  archiveDevice,
  assignSessionToDevice,
  listDevicesAndSessions,
  registerDevice,
  renameDevice,
  restoreDevice,
  type AuthorizedSessionInfo,
  type OwnerDeviceInfo,
} from '@/lib/supabase/authGate';
import {
  classifySessionStatus,
  detectCoarseDeviceMetadata,
  suggestDeviceName,
  type DeviceClass,
} from '@/lib/device';
import { extractSessionIdFromJwt } from '@/lib/supabase/sessionLifecycle';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import { SettingCard } from '@/components/settings/SettingCard';
import { NeuralModal } from '@/components/ui/NeuralModal';

function formatCompactTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';

  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return 'Just now';
  if (diffMs >= 0 && diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)}m ago`;
  }
  if (diffMs >= 0 && diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)}h ago`;
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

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

function formatBrowserOs(session: {
  browser_family?: string | null;
  os_family?: string | null;
}): string {
  const browser =
    session.browser_family && session.browser_family !== 'Unknown' ? session.browser_family : null;
  const os = session.os_family && session.os_family !== 'Unknown' ? session.os_family : null;
  if (browser && os) return `${browser} · ${os}`;
  return browser || os || 'Browser';
}

export function NeuralDevicesSection() {
  const { session, isAuthenticated } = useAuth();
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

  // Setup modal state
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [setupMode, setSetupMode] = useState<'new' | 'existing'>('new');
  const [newDeviceName, setNewDeviceName] = useState(() =>
    suggestDeviceName(detectCoarseDeviceMetadata())
  );
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [pendingRetryDevice, setPendingRetryDevice] = useState<OwnerDeviceInfo | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Row / contextual action state
  const [expandedDeviceId, setExpandedDeviceId] = useState<string | null>(null);
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const setupTitleId = useId();
  const setupDescId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const loadDevices = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setLoadFailed(false);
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

  const currentSession = useMemo(
    () =>
      sessions.find(
        (s) =>
          s.is_current || (effectiveCurrentSessionId && s.session_id === effectiveCurrentSessionId)
      ) ?? null,
    [sessions, effectiveCurrentSessionId]
  );

  const activeDevices = useMemo(() => devices.filter((d) => !d.is_archived), [devices]);
  const archivedDevices = useMemo(() => devices.filter((d) => d.is_archived), [devices]);

  const sessionsByDeviceId = useMemo(() => {
    const map = new Map<string, AuthorizedSessionInfo[]>();
    for (const s of sessions) {
      if (!s.device_id) continue;
      const list = map.get(s.device_id) ?? [];
      list.push(s);
      map.set(s.device_id, list);
    }
    return map;
  }, [sessions]);

  const otherUnlinkedSessions = useMemo(
    () =>
      sessions.filter(
        (s) =>
          !s.device_id &&
          !s.is_current &&
          (!effectiveCurrentSessionId || s.session_id !== effectiveCurrentSessionId)
      ),
    [sessions, effectiveCurrentSessionId]
  );

  const currentAssignedDevice = useMemo(
    () =>
      currentSession?.device_id
        ? devices.find((d) => d.id === currentSession.device_id) ?? null
        : null,
    [currentSession?.device_id, devices]
  );

  const showNotice = (type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
    if (type === 'success') {
      setTimeout(() => setNotice(null), 3500);
    }
  };

  const openSetupModal = () => {
    if (loadFailed || !hasLoaded) return;
    setModalError(null);
    setPendingRetryDevice(null);
    setSetupMode('new');
    setNewDeviceName(suggestDeviceName(localMeta));
    setSelectedExistingId(activeDevices[0]?.id ?? '');
    setSetupModalOpen(true);
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isMutating || loadFailed || !hasLoaded) return;

    setModalError(null);

    if (pendingRetryDevice) {
      await handleRetryAssign(pendingRetryDevice);
      return;
    }

    if (setupMode === 'new') {
      const trimmed = newDeviceName.trim();
      if (!trimmed) {
        setModalError('Enter a device name.');
        return;
      }
      setIsMutating(true);
      try {
        const res = await registerDevice(trimmed);
        if (res.success) {
          setSetupModalOpen(false);
          showNotice('success', `Linked to "${res.device?.device_name || trimmed}".`);
          await loadDevices();
        } else if (res.device_registered && !res.session_assigned && res.device) {
          setPendingRetryDevice(res.device);
          setModalError('Device was created, but this browser could not be linked. Retry linking.');
          await loadDevices();
        } else {
          setModalError(res.error || 'Could not set up this device.');
        }
      } finally {
        setIsMutating(false);
      }
      return;
    }

    if (!selectedExistingId) {
      setModalError('Select a device.');
      return;
    }

    setIsMutating(true);
    try {
      const res = await assignSessionToDevice(selectedExistingId);
      if (res.success) {
        setSetupModalOpen(false);
        showNotice('success', `Linked to "${res.device?.device_name || 'device'}".`);
        await loadDevices();
      } else {
        setModalError(res.error || 'Could not link this browser.');
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleRetryAssign = async (device: OwnerDeviceInfo) => {
    if (isMutating) return;
    setIsMutating(true);
    setModalError(null);
    try {
      const res = await assignSessionToDevice(device.id);
      if (res.success) {
        setPendingRetryDevice(null);
        setSetupModalOpen(false);
        showNotice('success', `Linked to "${res.device?.device_name || device.device_name}".`);
        await loadDevices();
      } else {
        setModalError(res.error || 'Could not link this browser. Please try again.');
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleRenameSubmit = async (deviceId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed || isMutating) return;
    setIsMutating(true);
    setNotice(null);

    try {
      const res = await renameDevice(deviceId, trimmed);
      if (res.success) {
        setEditingDeviceId(null);
        showNotice('success', `Renamed to "${res.device?.device_name || trimmed}".`);
        await loadDevices();
      } else {
        showNotice('error', res.error || 'Could not rename device.');
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleArchiveDevice = async (device: OwnerDeviceInfo) => {
    if (isMutating) return;
    setIsMutating(true);
    setNotice(null);

    try {
      const res = await archiveDevice(device.id);
      if (res.success) {
        if (expandedDeviceId === device.id) setExpandedDeviceId(null);
        showNotice('success', `Archived "${device.device_name}".`);
        await loadDevices();
      } else {
        showNotice('error', res.error || 'Could not archive device.');
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleRestoreDevice = async (device: OwnerDeviceInfo) => {
    if (isMutating) return;
    setIsMutating(true);
    setNotice(null);

    try {
      const res = await restoreDevice(device.id);
      if (res.success) {
        showNotice('success', `Restored "${device.device_name}".`);
        await loadDevices();
      } else {
        showNotice('error', res.error || 'Could not restore device.');
      }
    } finally {
      setIsMutating(false);
    }
  };

  const CurrentDeviceIcon = getDeviceIcon(
    currentSession?.device_class ?? localMeta.device_class,
    currentAssignedDevice?.device_name
  );

  const currentBrowserOs = formatBrowserOs({
    browser_family: currentSession?.browser_family ?? localMeta.browser_family,
    os_family: currentSession?.os_family ?? localMeta.os_family,
  });

  return (
    <>
      <SettingCard
        layout="stacked"
        title="Neural Devices"
        description="Manage devices with access to your workspace."
        headerAction={
          <button
            type="button"
            onClick={() => void loadDevices()}
            disabled={loading || isMutating}
            aria-label="Refresh devices"
            title="Refresh devices"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted transition hover:border-line hover:bg-surface-2 hover:text-ink disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        }
      >
        <div className="space-y-4">
          {/* Current Browser Section */}
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/30 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted">
                <CurrentDeviceIcon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold text-ink truncate">
                    {currentAssignedDevice ? currentAssignedDevice.device_name : 'This browser'}
                  </p>
                  <span className="inline-flex items-center rounded-md bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                    Current Session
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted truncate">
                  {currentBrowserOs} · {currentSession?.auth_method === 'passkey' ? 'Passkey' : 'PIN'}
                  {!currentAssignedDevice && hasLoaded && !loadFailed
                    ? ' · Not linked to a named device'
                    : ''}
                </p>
              </div>
            </div>

            {hasLoaded && !loadFailed && (
              <button
                type="button"
                onClick={openSetupModal}
                disabled={isMutating}
                className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {currentAssignedDevice ? 'Switch Device' : 'Set Up Device'}
              </button>
            )}
          </div>

          {/* Feedback Notice */}
          {notice && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                notice.type === 'success'
                  ? 'border-line bg-surface-2/50 text-ink'
                  : 'border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400'
              }`}
            >
              {notice.type === 'success' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
          )}

          {/* Distinct Loading / Error / Empty / List States */}
          {loading && !hasLoaded ? (
            <div className="divide-y divide-line/60 rounded-xl border border-line bg-surface">
              {[0, 1].map((idx) => (
                <div key={idx} className="flex items-center justify-between px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-surface-2 animate-pulse" />
                    <div className="space-y-1.5">
                      <div className="h-3 w-28 rounded bg-surface-2 animate-pulse" />
                      <div className="h-2.5 w-40 rounded bg-surface-2 animate-pulse" />
                    </div>
                  </div>
                  <div className="h-4 w-4 rounded bg-surface-2 animate-pulse" />
                </div>
              ))}
            </div>
          ) : loadFailed ? (
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/20 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5 text-xs text-muted">
                <AlertCircle className="h-4 w-4 shrink-0 text-muted" />
                <span>Couldn&apos;t load devices.</span>
              </div>
              <button
                type="button"
                onClick={() => void loadDevices()}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {loading && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>Retry</span>
              </button>
            </div>
          ) : activeDevices.length === 0 ? (
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/20 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted">No devices registered.</p>
              <button
                type="button"
                onClick={openSetupModal}
                disabled={isMutating}
                className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 disabled:opacity-50 cursor-pointer shrink-0"
              >
                Set Up Device
              </button>
            </div>
          ) : (
            <div className="divide-y divide-line/60 rounded-xl border border-line bg-surface">
              {activeDevices.map((device) => {
                const deviceSessions = sessionsByDeviceId.get(device.id) ?? [];
                const primarySession = deviceSessions[0];
                const Icon = getDeviceIcon(primarySession?.device_class, device.device_name);
                const isExpanded = expandedDeviceId === device.id;
                const isEditing = editingDeviceId === device.id;
                const hasCurrentSession = deviceSessions.some(
                  (s) =>
                    s.is_current ||
                    (effectiveCurrentSessionId && s.session_id === effectiveCurrentSessionId)
                );

                return (
                  <div key={device.id} className="transition-colors">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (!isEditing) {
                            setExpandedDeviceId((prev) => (prev === device.id ? null : device.id));
                          }
                        }}
                        className="flex flex-1 items-center gap-3 min-w-0 text-left cursor-pointer"
                        aria-expanded={isExpanded}
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2/50 text-muted">
                          <Icon className="h-4 w-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-ink truncate">
                              {device.device_name}
                            </span>
                            {hasCurrentSession && (
                              <span className="inline-flex items-center rounded-md bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                                Current Session
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted truncate">
                            {primarySession ? `${formatBrowserOs(primarySession)} · ` : ''}
                            Last active {formatCompactTimestamp(device.last_seen_at)}
                          </p>
                        </div>

                        <span className="text-muted shrink-0">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </span>
                      </button>
                    </div>

                    {/* Expandable Details & Contextual Actions */}
                    {isExpanded && (
                      <div className="border-t border-line/60 bg-surface-2/20 px-4 py-3 space-y-3">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={60}
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              aria-label="Edit device name"
                              className="flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-hidden"
                            />
                            <button
                              type="button"
                              onClick={() => void handleRenameSubmit(device.id)}
                              disabled={isMutating || !editingName.trim()}
                              aria-label="Save device name"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-ink text-surface hover:bg-ink/90 disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDeviceId(null)}
                              aria-label="Cancel rename"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-ink cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-muted">
                              {deviceSessions.length}{' '}
                              {deviceSessions.length === 1 ? 'authorized session' : 'authorized sessions'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDeviceId(device.id);
                                  setEditingName(device.device_name);
                                }}
                                disabled={isMutating}
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink transition hover:bg-surface-2 disabled:opacity-50 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3 text-muted" />
                                <span>Rename</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleArchiveDevice(device)}
                                disabled={isMutating || deviceSessions.length > 0}
                                title={
                                  deviceSessions.length > 0
                                    ? 'Archive becomes available once all sessions on this device have ended'
                                    : 'Archive device'
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-muted transition hover:text-ink disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <Archive className="h-3 w-3" />
                                <span>Archive</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {deviceSessions.length > 0 && (
                          <div className="divide-y divide-line/50 rounded-lg border border-line/70 bg-surface">
                            {deviceSessions.map((sess) => {
                              const status = classifySessionStatus({
                                isCurrent: Boolean(
                                  sess.is_current ||
                                    (effectiveCurrentSessionId &&
                                      sess.session_id === effectiveCurrentSessionId)
                                ),
                                lastActiveAt: sess.last_active_at,
                              });
                              return (
                                <div
                                  key={sess.session_id}
                                  className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <span className="font-medium text-ink">
                                      {formatBrowserOs(sess)}
                                    </span>
                                    <span className="text-muted">
                                      · {sess.auth_method === 'passkey' ? 'Passkey' : 'PIN'}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                        status === 'Current Session'
                                          ? 'bg-accent/10 text-accent'
                                          : 'bg-surface-2 text-muted'
                                      }`}
                                    >
                                      {status}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-muted">
                                    Active {formatCompactTimestamp(sess.last_active_at ?? sess.created_at)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Other Unlinked Sessions (if any legacy/remote sessions lack a device) */}
          {hasLoaded && !loadFailed && otherUnlinkedSessions.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-medium text-muted">
                Other unlinked sessions ({otherUnlinkedSessions.length})
              </p>
              <div className="divide-y divide-line/60 rounded-xl border border-line bg-surface-2/20">
                {otherUnlinkedSessions.map((sess) => {
                  const status = classifySessionStatus({
                    isCurrent: false,
                    lastActiveAt: sess.last_active_at,
                  });
                  return (
                    <div
                      key={sess.session_id}
                      className="flex flex-col gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between text-[11px]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{formatBrowserOs(sess)}</span>
                        <span className="text-muted">
                          · {sess.auth_method === 'passkey' ? 'Passkey' : 'PIN'}
                        </span>
                        <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-muted">
                          {status}
                        </span>
                      </div>
                      <span className="text-muted">
                        Created {formatCompactTimestamp(sess.created_at)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Collapsed Archived Devices Secondary Section */}
          {hasLoaded && !loadFailed && archivedDevices.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowArchived((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
              >
                {showArchived ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>Archived devices ({archivedDevices.length})</span>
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
                          Last active {formatCompactTimestamp(device.last_seen_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRestoreDevice(device)}
                        disabled={isMutating}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:bg-surface-2 disabled:opacity-50 cursor-pointer"
                      >
                        <ArchiveRestore className="h-3.5 w-3.5 text-muted" />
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

      {/* Device Setup Modal */}
      <NeuralModal
        open={setupModalOpen}
        onClose={() => setSetupModalOpen(false)}
        ariaLabelledBy={setupTitleId}
        ariaDescribedBy={setupDescId}
        maxWidthClassName="max-w-[440px]"
        initialFocusRef={nameInputRef}
        preventClose={isMutating}
      >
        <form onSubmit={handleSetupSubmit}>
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 id={setupTitleId} className="text-base font-semibold text-ink">
                Set Up This Device
              </h2>
              <p id={setupDescId} className="mt-0.5 text-xs text-muted">
                Give this device a name or select an existing device.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSetupModalOpen(false)}
              disabled={isMutating}
              aria-label="Close dialog"
              className="rounded-lg p-1 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 px-5 py-4">
            {pendingRetryDevice ? (
              <div className="rounded-xl border border-line bg-surface-2/40 p-3.5 text-xs text-ink">
                <p className="font-medium">
                  &quot;{pendingRetryDevice.device_name}&quot; was created.
                </p>
                <p className="mt-1 text-muted">
                  Retry linking this browser session to finish setup.
                </p>
              </div>
            ) : (
              <>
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
                    Create a new device
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupMode('existing');
                      setModalError(null);
                    }}
                    disabled={activeDevices.length === 0}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      setupMode === 'existing'
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Use an existing device
                  </button>
                </div>

                {setupMode === 'new' ? (
                  <div className="space-y-1.5">
                    <label htmlFor="neural-device-name" className="block text-xs font-medium text-ink">
                      Device name
                    </label>
                    <input
                      ref={nameInputRef}
                      id="neural-device-name"
                      type="text"
                      maxLength={60}
                      value={newDeviceName}
                      onChange={(e) => setNewDeviceName(e.target.value)}
                      placeholder="e.g. MacBook Pro"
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
              <div className="flex items-center gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3.5">
            <button
              type="button"
              onClick={() => setSetupModalOpen(false)}
              disabled={isMutating}
              className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-muted transition hover:text-ink disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isMutating ||
                (!pendingRetryDevice && setupMode === 'new' && !newDeviceName.trim()) ||
                (!pendingRetryDevice && setupMode === 'existing' && !selectedExistingId)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-surface transition hover:bg-ink/90 disabled:opacity-50 cursor-pointer"
            >
              {isMutating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {pendingRetryDevice
                  ? 'Retry Linking'
                  : setupMode === 'new'
                    ? 'Create Device'
                    : 'Link Device'}
              </span>
            </button>
          </div>
        </form>
      </NeuralModal>
    </>
  );
}
