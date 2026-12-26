import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase/client';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import {
  checkRemoteMigrationStatus,
  executeMigration,
  inspectLocalData,
} from '@/lib/supabase/migrationService';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { NeuralPulseLoader } from '@/components/ui/NeuralPulseLoader';

interface WorkspaceBootstrapperProps {
  children: ReactNode;
}

/**
 * Coordinates deterministic application startup:
 * Authentication -> Owner Authorization -> Remote Migration Check -> Auto-Migration -> Remote Hydration -> Ready.
 *
 * When remote migration is already verified (the standard case), renders children immediately
 * without introducing a redundant full-screen loading transition.
 */
export function WorkspaceBootstrapper({ children }: WorkspaceBootstrapperProps) {
  const { isInitialized, isAuthenticated, user } = useAuth();
  const userId = user?.id;

  const [isReady, setIsReady] = useState(true);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let isMounted = true;

    // Do nothing until authenticated
    const activeUserId = userId;
    if (!isInitialized || !isAuthenticated || !activeUserId) {
      setIsBootstrapping(false);
      return;
    }

    async function bootstrap() {
      setBootstrapError(null);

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

        // 2. Migration is pending: block UI and inspect local storage
        if (isMounted) {
          setIsReady(false);
          setIsBootstrapping(true);
        }
        await inspectLocalData();

        // 3. Execute safe, atomic, idempotent migration
        await executeMigration(activeUserId!, supabase);

        if (isMounted) {
          setIsReady(true);
        }
      } catch (err: unknown) {
        logDiagnostic('error', 'WORKSPACE_BOOTSTRAP_FAILED', 'Workspace synchronization bootstrap failed.', {
          err,
          meta: { resourceType: 'migration', operation: 'sync' },
        });
        if (isMounted) {
          setIsReady(false);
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

  // Active migration bootstrapping in progress
  if (!isReady || isBootstrapping) {
    return <NeuralPulseLoader variant="fullscreen" label="Preparing workspace" />;
  }

  return <>{children}</>;
}
