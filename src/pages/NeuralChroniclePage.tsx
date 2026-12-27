import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import {
  AccessibleTooltip,
  NeuralChronicle,
} from '@/components/dashboard/NeuralChronicle';

export function NeuralChroniclePage() {
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [feedStatus, setFeedStatus] = useState({ loading: true, refreshing: false });

  useEffect(() => {
    document.title = 'Neural Chronicle · The Second Brain';
  }, []);

  const handleRefresh = useCallback(() => {
    setRefreshSignal((prev) => prev + 1);
  }, []);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5">
        <AccessibleTooltip label="Back to Dashboard">
          <Link
            to="/"
            aria-label="Back to Dashboard"
            data-testid="chronicle-back-button"
            className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted transition-colors hover:text-ink focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <ArrowLeft className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            <span>Dashboard</span>
          </Link>
        </AccessibleTooltip>
      </div>

      <PageHeader
        title="Neural Chronicle"
        description="Recent workspace activity across your devices."
        actions={
          <AccessibleTooltip label="Refresh activity">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={feedStatus.loading || feedStatus.refreshing}
              aria-label="Refresh activity"
              data-testid="neural-chronicle-refresh"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted shadow-soft transition hover:border-accent/40 hover:text-ink focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-45 sm:h-9 sm:w-9 cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 stroke-[1.75] ${feedStatus.refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </AccessibleTooltip>
        }
      />

      <NeuralChronicle
        refreshSignal={refreshSignal}
        onStatusChange={setFeedStatus}
      />
    </div>
  );
}
