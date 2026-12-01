import React, { useEffect, useState } from 'react';
import { Cloud } from 'lucide-react';
import { subscribeSyncStatus, getSyncStatusSnapshot, type SyncStatus } from '../../lib/supabase/personalDataService';

interface SyncStatusIndicatorProps {
  className?: string;
}

const STATUS_CONFIG: Record<
  SyncStatus,
  {
    label: string;
    title: string;
    iconClass: string;
  }
> = {
  synced: {
    label: 'Synced',
    title: 'Database synced — All changes saved to Supabase',
    iconClass: 'text-emerald-500',
  },
  syncing: {
    label: 'Syncing',
    title: 'Database syncing — Saving changes to Supabase…',
    iconClass: 'text-sky-500 animate-pulse',
  },
  pending: {
    label: 'Pending',
    title: 'Database pending — Queued for sync when online',
    iconClass: 'text-amber-500',
  },
  error: {
    label: 'Sync error',
    title: 'Database sync failed — Reconnect to retry',
    iconClass: 'text-rose-500',
  },
};

/** Compact database sync indicator whose icon color reflects the current sync state. */
export const SyncStatusIndicator: React.FC<SyncStatusIndicatorProps> = ({
  className = '',
}) => {
  const [status, setStatus] = useState<SyncStatus>(() => getSyncStatusSnapshot());

  useEffect(() => {
    return subscribeSyncStatus((newStatus) => {
      setStatus(newStatus);
    });
  }, []);

  const config = STATUS_CONFIG[status];

  return (
    <div
      role="status"
      aria-live="polite"
      title={config.title}
      aria-label={`Database status: ${config.label}`}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas transition-colors ${className}`}
    >
      <Cloud className={`h-4 w-4 fill-current transition-colors ${config.iconClass}`} aria-hidden="true" />
    </div>
  );
};
