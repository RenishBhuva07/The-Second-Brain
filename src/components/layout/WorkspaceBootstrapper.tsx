import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase/client';
import {
  checkRemoteMigrationStatus,
  executeMigration,
  inspectLocalData,
} from '@/lib/supabase/migrationService';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface WorkspaceBootstrapperProps {
  children: ReactNode;
}

/**
 * Coordinates deterministic application startup:
 * Authentication -> Owner Authorization -> Remote Migration Check -> Auto-Migration -> Remote Hydration -> Ready.
 *
 * Prevents race conditions between migration and active UI mutations.
 */
export function WorkspaceBootstrapper({ children }: WorkspaceBootstrapperProps) {
  const { isInitialized, isAuthenticated, user } = useAuth();
  const userId = user?.id;

  const [isReady, setIsReady] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [progressMessage, setProgressMessage] = useState('Verifying workspace cloud status...');
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let isMounted = true;

    // Do nothing until authenticated
    const activeUserId = userId;
    if (!isInitialized || !isAuthenticated || !activeUserId) {
      setIsReady(false);
      setIsBootstrapping(false);
      return;
    }

    async function bootstrap() {
      setIsBootstrapping(true);
      setBootstrapError(null);
      setProgressMessage('Checking cloud database state...');

      try {
        // 1. Check if remote migration is already verified and active
        const isMigrated = await checkRemoteMigrationStatus();

        if (isMigrated) {
          if (isMounted) {
            setIsReady(true);
            setIsBootstrapping(false);
          }
          return;
        }

        // 2. Migration is pending: inspect local storage to determine what exists
        setProgressMessage('Inspecting local records for migration...');
        const inspection = await inspectLocalData();

        // 3. Execute safe, atomic, idempotent migration
        setProgressMessage(
          inspection.recordCounts.total > 0
            ? `Migrating ${inspection.recordCounts.total} local records to Supabase...`
            : 'Initializing clean cloud workspace...'
        );

        await executeMigration(activeUserId!, supabase, {
          onProgress: (p) => {
            if (isMounted) {
              setProgressMessage(p.message);
            }
          },
        });

        if (isMounted) {
          setIsReady(true);
        }
      } catch (err: any) {
        console.error('[WorkspaceBootstrapper] Bootstrap failed:', err);
        if (isMounted) {
          setBootstrapError(
            err instanceof Error ? err.message : 'Failed to synchronize workspace with Supabase.'
          );
        }
      } finally {
        if (isMounted) {
          setIsBootstrapping(false);
        }
      }
    }

    bootstrap();

    return () => {
      isMounted = false;
    };
  }, [isInitialized, isAuthenticated, userId, retryNonce]);

  // While auth gate is unlocking or unauthenticated, let ProtectedRoute handle UI
  if (!isAuthenticated) {
    return <>{children}</>;
  }

  // Error during initialization lifecycle
  if (bootstrapError && !isReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/20 bg-surface-1 p-6 shadow-xl text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-500 mb-4">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-ink">Workspace Sync Issue</h2>
          <p className="mt-2 text-sm text-muted leading-relaxed">
            {bootstrapError}
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow hover:opacity-90 transition active:scale-[0.98]"
            >
              <RefreshCw className="h-4 w-4" />
              Retry Cloud Sync
            </button>
            <button
              type="button"
              onClick={() => setIsReady(true)}
              className="inline-flex w-full items-center justify-center rounded-xl border border-line px-4 py-2 text-xs font-medium text-muted hover:bg-surface-2 transition"
            >
              Continue Offline / Cached
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active bootstrapping in progress
  if (!isReady || isBootstrapping) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-6 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent mb-4" />
        <h3 className="text-base font-semibold text-ink">The Second Brain</h3>
        <p className="mt-2 text-sm text-muted animate-pulse">{progressMessage}</p>
      </div>
    );
  }

  return <>{children}</>;
}
