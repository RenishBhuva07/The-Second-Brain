import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  getSupabaseConfig,
  isRememberDeviceEnabled,
  setRememberDevicePreference,
  supabase,
} from '@/lib/supabase/client';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import {
  authenticateWithPasskey,
  getAuthStatus,
  registerPasskey,
  removePasskey,
  revokeSession,
  setupPin,
  requestRecovery,
  verifyPin,
  verifySession,
  type AuthStatus,
  type GenericAuthResult,
  type SetupPinResult,
  type VerifyPinResult,
} from '@/lib/supabase/authGate';
import {
  flushPendingSyncOperations,
  invalidateSyncSession,
  recoverPendingSynchronization,
  registerAuthErrorHandler,
  registerSessionVerifier,
  setActiveSyncSession,
} from '@/lib/supabase/personalDataService';
import { startForegroundHeartbeat } from '@/lib/supabase/sessionHeartbeat';
import {
  AUTH_STORAGE_MIGRATION_KEY,
  STORAGE_MIGRATION_WINDOW_MS,
  classifyRefreshFailure,
  evaluateIsAuthenticated,
  executeClientSessionTermination,
  extractSessionIdFromJwt,
  hasOwnAuthTokenInStorage,
  isStorageRemovalFromMigration,
  readVerifiedSecurityState,
  resolveSupabaseAuthStorageKey,
  writeVerifiedSecurityState,
  type VerifiedSecurityState,
} from '@/lib/supabase/sessionLifecycle';

const DEVICE_LOCKED_STORAGE_KEY = 'second-brain.device-locked';
const AUTH_BROADCAST_CHANNEL = 'second-brain.auth-lifecycle';
const OWNER_EMAIL = 'renish.bhuva.07@gmail.com';
const VERIFY_COOLDOWN_MS = 20_000;
const URGENT_VERIFY_COOLDOWN_MS = 3_000;
const FOREGROUND_HEARTBEAT_MS = 60_000;
const GENERIC_REVOKED_MESSAGE = 'Your session has ended. Please sign in again.';

export type AuthLifecycleState =
  | 'initializing'
  | 'verifying'
  | 'authorized'
  | 'locked'
  | 'signed_out'
  | 'revoked'
  | 'offline_unverified';

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  authStatus: AuthStatus | null;
  authLifecycleState: AuthLifecycleState;
  isInitialized: boolean;
  isVerifying: boolean;
  isTerminating: boolean;
  isAuthenticated: boolean;
  isDeviceLocked: boolean;
  rememberDevice: boolean;
  error: string | null;
  clearError: () => void;
  refreshAuthStatus: () => Promise<void>;
  verifyActiveSession: (options?: { urgent?: boolean }) => Promise<boolean>;
  unlockWithPin: (pin: string) => Promise<VerifyPinResult>;
  unlockWithPasskey: () => Promise<VerifyPinResult>;
  sendMagicLink: (purpose?: 'setup' | 'recovery') => Promise<{ success: boolean; error?: string }>;
  setupPinWithMagicLink: (pin: string, isRecovery?: boolean) => Promise<SetupPinResult>;
  changePin: (currentPin: string, newPin: string) => Promise<SetupPinResult>;
  registerDevicePasskey: (deviceLabel: string) => Promise<GenericAuthResult>;
  removeDevicePasskey: (credentialId: string) => Promise<GenericAuthResult>;
  lockWorkspace: () => Promise<void>;
  signOut: () => Promise<void>;
  signOutAllDevices: () => Promise<void>;
  setRememberDevice: (remember: boolean) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authLifecycleState, setAuthLifecycleState] = useState<AuthLifecycleState>('initializing');
  const [isInitialized, setIsInitialized] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isTerminating, setIsTerminating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Device-specific lock state: Persisted locally across reloads
  const [isDeviceLocked, setIsDeviceLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEVICE_LOCKED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Remember This Device preference (unified via client.ts, default: true)
  const [rememberDevice, setRememberDeviceState] = useState<boolean>(() => isRememberDeviceEnabled());
  const [verifiedSecurityState, setVerifiedSecurityState] = useState<VerifiedSecurityState | null>(() =>
    typeof window !== 'undefined' ? readVerifiedSecurityState(window.localStorage) : null
  );

  // Concurrency & generation guards: prevent stale revocation/cleanup from affecting a newer session
  const authSessionGenRef = useRef(0);
  const revokedSessionConfirmedRef = useRef(false);
  const lastVerifiedAtRef = useRef(0);
  const unavailableStreakRef = useRef(0);
  const inFlightVerifyRef = useRef<Promise<boolean> | null>(null);
  const inFlightRefreshRef = useRef<Promise<{ session: Session | null; error: unknown }> | null>(null);
  const inFlightTerminationRef = useRef<Promise<void> | null>(null);
  const inFlightTerminationScopeRef = useRef<'local' | 'global' | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const isDeviceLockedRef = useRef(isDeviceLocked);
  const authLifecycleStateRef = useRef<AuthLifecycleState>(authLifecycleState);
  const isMountedRef = useRef(true);
  const sessionEstablishedAtRef = useRef(0);

  sessionRef.current = session;
  isDeviceLockedRef.current = isDeviceLocked;
  authLifecycleStateRef.current = authLifecycleState;

  const updateVerifiedSecurityState = useCallback((next: VerifiedSecurityState | null) => {
    setVerifiedSecurityState(next);
    if (typeof window !== 'undefined') {
      writeVerifiedSecurityState(window.localStorage, next);
    }
  }, []);

  const broadcastAuthEvent = useCallback(
    (
      payload:
        | { type: 'remember-device-changed'; remember: boolean }
        | {
            type: 'auth-terminated';
            state: 'signed_out' | 'locked' | 'revoked';
            scope: 'local' | 'global';
            sessionId: string | null;
            sentAt: number;
          }
    ) => {
      if (typeof BroadcastChannel === 'undefined') return;
      try {
        const ch = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
        ch.postMessage(payload);
        ch.close();
      } catch {
        // BroadcastChannel unavailable
      }
    },
    []
  );

  const clearError = useCallback(() => setError(null), []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await getAuthStatus();
      if (!isMountedRef.current) return;
      setAuthStatus(status);
      const currentSession = sessionRef.current;
      if (currentSession?.user?.id) {
        updateVerifiedSecurityState({
          userId: currentSession.user.id,
          sessionId: extractSessionIdFromJwt(currentSession.access_token),
          hasPin: status.has_pin,
          recoveryInProgress: status.recovery_in_progress,
          verifiedAt: Date.now(),
        });
      }
    } catch (err) {
      logDiagnostic('warn', 'AUTH_STATUS_FETCH_FAILED', 'Unable to fetch authentication status.', {
        err,
        meta: { resourceType: 'auth', operation: 'fetch' },
      });
    }
  }, [updateVerifiedSecurityState]);

  const applyConfirmedRevocation = useCallback(
    async (options: {
      expectedGen: number;
      globalRevoked?: boolean;
      message?: string;
    }): Promise<void> => {
      if (authSessionGenRef.current !== options.expectedGen) {
        return;
      }
      authSessionGenRef.current += 1;
      revokedSessionConfirmedRef.current = true;
      lastVerifiedAtRef.current = 0;

      const msg = options.message ?? GENERIC_REVOKED_MESSAGE;

      invalidateSyncSession({ revoked: true, errorMessage: msg });

      try {
        localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      } catch {
        // Storage unavailable
      }
      updateVerifiedSecurityState(null);

      const terminatedSessionId = extractSessionIdFromJwt(sessionRef.current?.access_token);
      if (isMountedRef.current) {
        setIsDeviceLocked(false);
        setSession(null);
        setUser(null);
        setAuthLifecycleState('revoked');
        setError(msg);
      }
      broadcastAuthEvent({
        type: 'auth-terminated',
        state: 'revoked',
        scope: options.globalRevoked ? 'global' : 'local',
        sessionId: terminatedSessionId,
        sentAt: Date.now(),
      });
      logDiagnostic('warn', 'AUTH_SESSION_CONFIRMED_REVOKED', 'Session terminated after confirmed server revocation.', {
        meta: { resourceType: 'session', operation: 'signout', errorCategory: 'AUTH_UNAUTHORIZED' },
      });

      // Local auth cleanup — failures must never reopen the protected workspace
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore cleanup errors
      }
      await refreshAuthStatus();
    },
    [refreshAuthStatus, updateVerifiedSecurityState, broadcastAuthEvent]
  );

  // Deduplicated Supabase session refresh helper
  const deduplicatedRefreshSession = useCallback(async (): Promise<{
    session: Session | null;
    error: unknown;
  }> => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }
    const promise = (async () => {
      try {
        const { data, error: refreshErr } = await supabase.auth.refreshSession();
        return { session: data?.session ?? null, error: refreshErr ?? null };
      } catch (err) {
        return { session: null, error: err };
      } finally {
        inFlightRefreshRef.current = null;
      }
    })();
    inFlightRefreshRef.current = promise;
    return promise;
  }, []);

  // Deduplicated, cooldown-aware server-side session verification
  const verifyActiveSession = useCallback(
    async (options?: { urgent?: boolean; accessToken?: string | null }): Promise<boolean> => {
      const urgent = Boolean(options?.urgent);

      if (revokedSessionConfirmedRef.current) {
        return false;
      }

      if (isDeviceLockedRef.current) {
        return false;
      }

      const activeToken = options?.accessToken ?? sessionRef.current?.access_token ?? null;
      if (!activeToken) {
        return false;
      }

      // Offline policy: do not treat temporary connectivity loss as revocation,
      // unless revocation was already confirmed earlier.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setAuthLifecycleState((prev) =>
          prev === 'revoked' || prev === 'signed_out' || prev === 'locked'
            ? prev
            : 'offline_unverified'
        );
        return true;
      }

      const minInterval = urgent ? URGENT_VERIFY_COOLDOWN_MS : VERIFY_COOLDOWN_MS;
      if (Date.now() - lastVerifiedAtRef.current < minInterval) {
        return true;
      }

      if (inFlightVerifyRef.current) {
        return inFlightVerifyRef.current;
      }

      const genAtStart = authSessionGenRef.current;
      setIsVerifying(true);

      const promise = (async (): Promise<boolean> => {
        try {
          let result = await verifySession(activeToken);

          if (authSessionGenRef.current !== genAtStart) {
            return Boolean(sessionRef.current && !isDeviceLockedRef.current);
          }

          // If access JWT expired, first check if autoRefreshToken already rotated it in storage
          if (result.status === 'expired') {
            try {
              const { data: latestData } = await supabase.auth.getSession();
              if (authSessionGenRef.current !== genAtStart) {
                return Boolean(sessionRef.current && !isDeviceLockedRef.current);
              }

              const latestToken = latestData?.session?.access_token;
              if (latestData?.session && latestToken && latestToken !== activeToken) {
                setSession(latestData.session);
                setUser(latestData.session.user);
                sessionRef.current = latestData.session;
                result = await verifySession(latestToken);
              } else {
                const { session: refreshedSession, error: refreshErr } =
                  await deduplicatedRefreshSession();
                if (authSessionGenRef.current !== genAtStart) {
                  return Boolean(sessionRef.current && !isDeviceLockedRef.current);
                }
                if (!refreshErr && refreshedSession?.access_token) {
                  setSession(refreshedSession);
                  setUser(refreshedSession.user);
                  sessionRef.current = refreshedSession;
                  result = await verifySession(refreshedSession.access_token);
                } else {
                  const refreshClass = classifyRefreshFailure(refreshErr);
                  if (refreshClass === 'confirmed_revoked') {
                    const isMissingErr =
                      refreshErr &&
                      typeof refreshErr === 'object' &&
                      (refreshErr as { name?: unknown }).name === 'AuthSessionMissingError';
                    const migrating =
                      typeof window !== 'undefined' &&
                      isStorageRemovalFromMigration(window.localStorage);
                    if (isMissingErr && migrating) {
                      result = { valid: false, status: 'unavailable' };
                    } else {
                      result = {
                        valid: false,
                        status: 'revoked',
                        code: 'SESSION_REVOKED',
                        globalRevoked: false,
                      };
                    }
                  } else if (refreshClass === 'discarded_concurrent') {
                    const { data: postConcurrent } = await supabase.auth.getSession();
                    if (postConcurrent?.session?.access_token) {
                      setSession(postConcurrent.session);
                      setUser(postConcurrent.session.user);
                      sessionRef.current = postConcurrent.session;
                      result = await verifySession(postConcurrent.session.access_token);
                    } else {
                      result = { valid: false, status: 'unavailable' };
                    }
                  } else {
                    // Recoverable network, server 5xx, SDK cooldown, or unknown transient failure:
                    // preserve session as offline_unverified rather than destroying it.
                    if (unavailableStreakRef.current === 0) {
                      logDiagnostic('warn', 'AUTH_SESSION_REFRESH_RECOVERABLE_FAILURE', 'Token refresh encountered a recoverable failure; preserving session.', {
                        err: refreshErr,
                        meta: { resourceType: 'session', operation: 'restore', fallbackUsed: true },
                      });
                    }
                    result = {
                      valid: false,
                      status: 'unavailable',
                    };
                  }
                }
              }
            } catch {
              result = {
                valid: false,
                status: 'unavailable',
              };
            }
          }

          if (authSessionGenRef.current !== genAtStart) {
            return Boolean(sessionRef.current && !isDeviceLockedRef.current);
          }

          if (result.valid) {
            const wasUnverified = authLifecycleStateRef.current !== 'authorized';
            lastVerifiedAtRef.current = Date.now();
            sessionEstablishedAtRef.current = sessionEstablishedAtRef.current || Date.now();
            unavailableStreakRef.current = 0;
            revokedSessionConfirmedRef.current = false;
            const verifiedUserId = sessionRef.current?.user?.id;
            if (verifiedUserId) {
              // Ensure sync session is active BEFORE flipping authLifecycleState to 'authorized'
              // so dependent contexts (Notes, UserData, Category) never hydrate with null sync session.
              setActiveSyncSession(verifiedUserId);
              updateVerifiedSecurityState({
                userId: verifiedUserId,
                sessionId: extractSessionIdFromJwt(sessionRef.current?.access_token),
                hasPin: true,
                recoveryInProgress: false,
                verifiedAt: Date.now(),
              });
            }
            authLifecycleStateRef.current = 'authorized';
            if (isMountedRef.current) {
              setAuthLifecycleState('authorized');
            }
            if (wasUnverified && verifiedUserId) {
              void recoverPendingSynchronization();
            }
            return true;
          }

          if (
            result.status === 'revoked' ||
            result.status === 'unauthorized_owner' ||
            result.status === 'invalid' ||
            result.status === 'recovery_required' ||
            result.status === 'security_locked' ||
            result.status === 'unauthenticated'
          ) {
            unavailableStreakRef.current = 0;
            await applyConfirmedRevocation({
              expectedGen: genAtStart,
              globalRevoked: result.globalRevoked,
            });
            return false;
          }

          // Temporary server/network unavailability: preserve offline-first access
          // while keeping authLifecycleStateRef as 'offline_unverified' so empty RLS
          // responses cannot be accepted as an authoritative empty library.
          if (unavailableStreakRef.current === 0) {
            logDiagnostic('warn', 'AUTH_SESSION_VALIDATION_DEGRADED', 'Session verification temporarily unavailable; entering offline_unverified.', {
              meta: { resourceType: 'session', operation: 'fetch', offline: true, fallbackUsed: true },
            });
          }
          unavailableStreakRef.current = Math.min(unavailableStreakRef.current + 1, 3);
          authLifecycleStateRef.current = 'offline_unverified';
          setAuthLifecycleState((prev) =>
            prev === 'revoked' || prev === 'signed_out' || prev === 'locked'
              ? prev
              : 'offline_unverified'
          );
          return true;
        } finally {
          inFlightVerifyRef.current = null;
          if (isMountedRef.current) {
            setIsVerifying(false);
          }
        }
      })();

      inFlightVerifyRef.current = promise;
      return promise;
    },
    [applyConfirmedRevocation, updateVerifiedSecurityState, deduplicatedRefreshSession]
  );

  // Helper: Handle revoked or expired sessions gracefully from auth-gate calls
  const handleSessionExpiry = useCallback(
    (errString?: string | null): boolean => {
      if (!errString) return false;
      const lower = errString.toLowerCase();
      if (
        lower.includes('unauthorized') ||
        lower.includes('auth session missing') ||
        lower.includes('session was revoked') ||
        lower.includes('invalid or expired session') ||
        lower.includes('session authorization has been revoked')
      ) {
        void verifyActiveSession({ urgent: true });
        return true;
      }
      return false;
    },
    [verifyActiveSession]
  );

  // 1. Initial Authentication & Session Boot
  useEffect(() => {
    let isMounted = true;
    isMountedRef.current = true;

    async function initializeAuth() {
      const initGen = authSessionGenRef.current;
      authLifecycleStateRef.current = 'initializing';
      setAuthLifecycleState('initializing');
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        if (!isMounted || authSessionGenRef.current !== initGen) return;

        const locked = localStorage.getItem(DEVICE_LOCKED_STORAGE_KEY) === 'true';
        if (locked) {
          setSession(null);
          setUser(null);
          authLifecycleStateRef.current = 'locked';
          setAuthLifecycleState('locked');
          invalidateSyncSession();
        } else if (initialSession?.user) {
          authLifecycleStateRef.current = 'verifying';
          setAuthLifecycleState('verifying');
          setSession(initialSession);
          setUser(initialSession.user);
          sessionRef.current = initialSession;

          // Verify server-side authorization BEFORE exposing protected routes
          const isValid = await verifyActiveSession({
            urgent: true,
            accessToken: initialSession.access_token,
          });
          if (isMounted && isValid) {
            setActiveSyncSession(initialSession.user.id);
            const currentLifecycleState = authLifecycleStateRef.current as AuthLifecycleState;
            if (
              currentLifecycleState !== 'authorized' &&
              currentLifecycleState !== 'offline_unverified'
            ) {
              authLifecycleStateRef.current = 'authorized';
              setAuthLifecycleState('authorized');
            }
            if (authLifecycleStateRef.current === 'authorized') {
              void recoverPendingSynchronization();
            }
          }
        } else {
          setSession(null);
          setUser(null);
          authLifecycleStateRef.current = 'signed_out';
          setAuthLifecycleState('signed_out');
          invalidateSyncSession();
        }
      } catch (err) {
        logDiagnostic('warn', 'AUTH_SESSION_RETRIEVAL_FAILED', 'Failed to retrieve active session.', {
          err,
          meta: { resourceType: 'session', operation: 'fetch' },
        });
        if (isMounted) {
          setAuthLifecycleState('signed_out');
        }
      } finally {
        await refreshAuthStatus();
        if (isMounted) {
          setIsInitialized(true);
        }
      }
    }

    initializeAuth();

    // 2. Subscribe to Supabase Auth state changes (schedule async work outside SDK callback)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, newSession) => {
        if (!isMounted) return;

        const locked = localStorage.getItem(DEVICE_LOCKED_STORAGE_KEY) === 'true';

        const rememberEnabled = isRememberDeviceEnabled();
        let activeAuthStorageKey: string | null = null;
        try {
          activeAuthStorageKey = resolveSupabaseAuthStorageKey(getSupabaseConfig().supabaseUrl);
        } catch {
          activeAuthStorageKey = null;
        }

        if (event === 'SIGNED_OUT') {
          if (
            !rememberEnabled &&
            typeof window !== 'undefined' &&
            !revokedSessionConfirmedRef.current &&
            hasOwnAuthTokenInStorage(window.localStorage, window.sessionStorage, false, {
              storageKey: activeAuthStorageKey,
            })
          ) {
            // Foreign tab's local SIGNED_OUT broadcast must not terminate an independently
            // authenticated tab whose own sessionStorage token is still intact.
            return;
          }
          authSessionGenRef.current += 1;
          invalidateSyncSession();
          updateVerifiedSecurityState(null);
          setSession(null);
          setUser(null);
          setAuthLifecycleState((prev) => (prev === 'revoked' ? 'revoked' : locked ? 'locked' : 'signed_out'));
          setTimeout(() => {
            if (isMounted) void refreshAuthStatus();
          }, 0);
          return;
        }

        if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
          const hasTabToken =
            typeof window === 'undefined' ||
            hasOwnAuthTokenInStorage(
              window.localStorage,
              window.sessionStorage,
              rememberEnabled,
              {
                storageKey: activeAuthStorageKey,
                expectedAccessToken: newSession?.access_token ?? null,
              }
            );
          if (!hasTabToken) {
            // Remember This Device is disabled and this tab's sessionStorage does not match
            // the incoming session: ignore foreign cross-tab GoTrue BroadcastChannel events.
            return;
          }

          if (!locked && newSession?.user && !revokedSessionConfirmedRef.current) {
            setSession(newSession);
            setUser(newSession.user);
            sessionRef.current = newSession;
            sessionEstablishedAtRef.current = sessionEstablishedAtRef.current || Date.now();
            setActiveSyncSession(newSession.user.id);
            setAuthLifecycleState('authorized');
            updateVerifiedSecurityState({
              userId: newSession.user.id,
              sessionId: extractSessionIdFromJwt(newSession.access_token),
              hasPin: true,
              recoveryInProgress: false,
              verifiedAt: Date.now(),
            });
            if (event === 'SIGNED_IN') {
              setTimeout(() => {
                if (isMounted) void recoverPendingSynchronization();
              }, 0);
            }
          } else if (!locked && newSession?.user && event === 'SIGNED_IN' && revokedSessionConfirmedRef.current) {
            // Genuinely new Magic Link / OAuth sign-in after prior revocation:
            // verify server-side owner authorization before clearing the revocation guard.
            const genAtEvent = authSessionGenRef.current;
            setTimeout(() => {
              void (async () => {
                if (!isMounted || authSessionGenRef.current !== genAtEvent) return;
                const serverResult = await verifySession(newSession.access_token);
                if (!isMounted || authSessionGenRef.current !== genAtEvent) return;
                if (serverResult.valid) {
                  revokedSessionConfirmedRef.current = false;
                  lastVerifiedAtRef.current = Date.now();
                  unavailableStreakRef.current = 0;
                  setSession(newSession);
                  setUser(newSession.user);
                  sessionRef.current = newSession;
                  authLifecycleStateRef.current = 'authorized';
                  setAuthLifecycleState('authorized');
                  setActiveSyncSession(newSession.user.id);
                  void recoverPendingSynchronization();
                } else if (
                  serverResult.status === 'revoked' ||
                  serverResult.status === 'unauthorized_owner' ||
                  serverResult.status === 'invalid' ||
                  serverResult.status === 'recovery_required' ||
                  serverResult.status === 'security_locked'
                ) {
                  await applyConfirmedRevocation({
                    expectedGen: genAtEvent,
                    globalRevoked: serverResult.globalRevoked,
                  });
                }
              })();
            }, 0);
          } else if (locked) {
            invalidateSyncSession();
            setAuthLifecycleState('locked');
          }
          setTimeout(() => {
            if (isMounted) void refreshAuthStatus();
          }, 0);
        }
      }
    );

    return () => {
      isMounted = false;
      isMountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [refreshAuthStatus, verifyActiveSession, applyConfirmedRevocation, updateVerifiedSecurityState]);

  // 2b. Event-driven cross-device & cross-tab session verification
  useEffect(() => {
    registerAuthErrorHandler(async () => {
      await verifyActiveSession({ urgent: true });
    });
    registerSessionVerifier(async (opts) => {
      const ok = await verifyActiveSession({ urgent: opts?.urgent ?? true });
      return ok && authLifecycleStateRef.current === 'authorized';
    });

    const handleFocus = () => {
      if (sessionRef.current && !isDeviceLockedRef.current) {
        void verifyActiveSession({ urgent: false }).then((ok) => {
          if (ok && authLifecycleStateRef.current === 'authorized') {
            void recoverPendingSynchronization();
          }
        });
      }
    };

    const handleVisibilityChange = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        sessionRef.current &&
        !isDeviceLockedRef.current
      ) {
        void verifyActiveSession({ urgent: false }).then((ok) => {
          if (ok && authLifecycleStateRef.current === 'authorized') {
            void recoverPendingSynchronization();
          }
        });
      }
    };

    const handleOnline = () => {
      unavailableStreakRef.current = 0;
      if (sessionRef.current && !isDeviceLockedRef.current) {
        void verifyActiveSession({ urgent: true }).then((ok) => {
          if (ok && authLifecycleStateRef.current === 'authorized') {
            void recoverPendingSynchronization();
          }
        });
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === DEVICE_LOCKED_STORAGE_KEY && e.newValue === 'true') {
        authSessionGenRef.current += 1;
        invalidateSyncSession();
        updateVerifiedSecurityState(null);
        setIsDeviceLocked(true);
        setSession(null);
        setUser(null);
        setAuthLifecycleState('locked');
      } else if (e.key && e.key.startsWith('sb-') && e.key.includes('auth-token') && e.newValue === null) {
        if (isStorageRemovalFromMigration(window.localStorage)) {
          setRememberDeviceState(isRememberDeviceEnabled());
          return;
        }
        authSessionGenRef.current += 1;
        invalidateSyncSession();
        updateVerifiedSecurityState(null);
        setSession(null);
        setUser(null);
        setAuthLifecycleState('signed_out');
      }
    };

    let authChannel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        authChannel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
        authChannel.addEventListener('message', (event: MessageEvent) => {
          const data = event.data as
            | {
                type?: string;
                remember?: boolean;
                state?: 'signed_out' | 'locked' | 'revoked';
                scope?: 'local' | 'global';
                sessionId?: string | null;
                sentAt?: number;
              }
            | undefined;
          if (!data?.type) return;
          if (data.type === 'remember-device-changed' && typeof data.remember === 'boolean') {
            setRememberDeviceState(data.remember);
          } else if (data.type === 'auth-terminated' && data.state) {
            if (typeof data.sentAt === 'number' && data.sentAt < sessionEstablishedAtRef.current) {
              return;
            }
            const currentSessId = extractSessionIdFromJwt(sessionRef.current?.access_token);
            if (
              data.scope === 'local' &&
              data.sessionId &&
              currentSessId &&
              data.sessionId !== currentSessId
            ) {
              return;
            }
            authSessionGenRef.current += 1;
            invalidateSyncSession(
              data.state === 'revoked' ? { revoked: true, errorMessage: GENERIC_REVOKED_MESSAGE } : undefined
            );
            updateVerifiedSecurityState(null);
            setIsDeviceLocked(data.state === 'locked');
            setSession(null);
            setUser(null);
            setAuthLifecycleState(data.state);
          }
        });
      } catch {
        // BroadcastChannel unavailable
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('online', handleOnline);
      window.addEventListener('storage', handleStorageChange);
    }

    return () => {
      registerAuthErrorHandler(null);
      registerSessionVerifier(null);
      authChannel?.close();
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('storage', handleStorageChange);
      }
    };
  }, [verifyActiveSession, updateVerifiedSecurityState]);

  // 2c. Bounded foreground heartbeat (60s base, exponential backoff on unavailable,
  //     active only while authenticated, visible, and online)
  useEffect(() => {
    const active =
      Boolean(session?.user) &&
      !isDeviceLocked &&
      (authLifecycleState === 'authorized' || authLifecycleState === 'offline_unverified') &&
      (authStatus ? Boolean(authStatus.has_pin && !authStatus.recovery_in_progress) : Boolean(verifiedSecurityState?.hasPin && !verifiedSecurityState?.recoveryInProgress));

    if (!active || typeof window === 'undefined') {
      return;
    }

    return startForegroundHeartbeat({
      intervalMs: FOREGROUND_HEARTBEAT_MS,
      isActive: () => Boolean(sessionRef.current && !isDeviceLockedRef.current && !revokedSessionConfirmedRef.current),
      isVisible: () => typeof document === 'undefined' || document.visibilityState === 'visible',
      isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      getUnavailableStreak: () => unavailableStreakRef.current,
      onTick: () => verifyActiveSession({ urgent: false }),
      scheduleTimer: (fn, ms) => window.setTimeout(fn, ms) as unknown as ReturnType<typeof setTimeout>,
      clearTimer: (id) => window.clearTimeout(id as unknown as number),
    });
  }, [
    session?.user,
    isDeviceLocked,
    authLifecycleState,
    authStatus,
    verifiedSecurityState,
    verifyActiveSession,
  ]);

  // 3. Unlock with 6-Digit PIN
  const unlockWithPin = useCallback(
    async (pin: string): Promise<VerifyPinResult> => {
      setError(null);
      const result = await verifyPin(pin);

      if (result.success && result.session) {
        // Establish genuine Supabase session
        const { data: sessionData, error: setSessionErr } = await supabase.auth.setSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        });

        if (setSessionErr) {
          const errMsg = setSessionErr.message || 'Failed to establish session tokens';
          setError(errMsg);
          return { success: false, error: errMsg };
        }

        // Clear device lock and any prior revocation markers
        authSessionGenRef.current += 1;
        revokedSessionConfirmedRef.current = false;
        lastVerifiedAtRef.current = Date.now();
        sessionEstablishedAtRef.current = Date.now();
        localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
        setIsDeviceLocked(false);
        setSession(sessionData.session);
        setUser(sessionData.user);
        sessionRef.current = sessionData.session;
        setAuthLifecycleState('authorized');
        if (sessionData.user?.id) {
          updateVerifiedSecurityState({
            userId: sessionData.user.id,
            sessionId: extractSessionIdFromJwt(sessionData.session?.access_token),
            hasPin: true,
            recoveryInProgress: false,
            verifiedAt: Date.now(),
          });
          setActiveSyncSession(sessionData.user.id);
          void recoverPendingSynchronization();
        }
        logDiagnostic('info', 'AUTH_PIN_LOGIN_SUCCEEDED', 'Owner unlocked workspace with PIN.', {
          meta: { resourceType: 'session', operation: 'restore' },
        });
        await refreshAuthStatus();
        return { success: true, session: result.session };
      }

      setError(result.error || 'PIN verification failed');
      await refreshAuthStatus();
      return result;
    },
    [refreshAuthStatus, updateVerifiedSecurityState]
  );

  // 4. Unlock with WebAuthn Passkey (Touch ID / Face ID)
  const unlockWithPasskey = useCallback(async (): Promise<VerifyPinResult> => {
    setError(null);
    const result = await authenticateWithPasskey();

    if (result.success && result.session) {
      const { data: sessionData, error: setSessionErr } = await supabase.auth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token,
      });

      if (setSessionErr) {
        const errMsg = setSessionErr.message || 'Failed to establish session tokens';
        setError(errMsg);
        return { success: false, error: errMsg };
      }

      authSessionGenRef.current += 1;
      revokedSessionConfirmedRef.current = false;
      lastVerifiedAtRef.current = Date.now();
      sessionEstablishedAtRef.current = Date.now();
      localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      setIsDeviceLocked(false);
      setSession(sessionData.session);
      setUser(sessionData.user);
      sessionRef.current = sessionData.session;
      setAuthLifecycleState('authorized');
      if (sessionData.user?.id) {
        updateVerifiedSecurityState({
          userId: sessionData.user.id,
          sessionId: extractSessionIdFromJwt(sessionData.session?.access_token),
          hasPin: true,
          recoveryInProgress: false,
          verifiedAt: Date.now(),
        });
        setActiveSyncSession(sessionData.user.id);
        void recoverPendingSynchronization();
      }
      logDiagnostic('info', 'AUTH_PASSKEY_LOGIN_SUCCEEDED', 'Owner unlocked workspace with passkey.', {
        meta: { resourceType: 'session', operation: 'restore' },
      });
      await refreshAuthStatus();
      return { success: true, session: result.session };
    }

    setError(result.error || 'Biometric authentication failed');
    await refreshAuthStatus();
    return result;
  }, [refreshAuthStatus, updateVerifiedSecurityState]);

  // 5. Send Magic Link for Initial Setup or Recovery
  const sendMagicLink = useCallback(
    async (purpose: 'setup' | 'recovery' = 'setup'): Promise<{ success: boolean; error?: string }> => {
      setError(null);
      try {
        if (purpose === 'recovery') {
          const recRes = await requestRecovery();
          if (!recRes.success) {
            setError(recRes.error || 'Failed to initiate recovery');
            return { success: false, error: recRes.error };
          }
        }

        const { error: magicErr } = await supabase.auth.signInWithOtp({
          email: OWNER_EMAIL,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: `${window.location.origin}/`,
          },
        });

        if (magicErr) {
          setError(magicErr.message);
          return { success: false, error: magicErr.message };
        }

        await refreshAuthStatus();
        return { success: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to dispatch verification email';
        setError(msg);
        return { success: false, error: msg };
      }
    },
    [refreshAuthStatus]
  );

  // 6. Setup or Recover PIN via Authenticated Magic Link
  const setupPinWithMagicLink = useCallback(
    async (pin: string, isRecovery = false): Promise<SetupPinResult> => {
      setError(null);
      const res = await setupPin({ pin, isRecovery });

      if (res.success) {
        localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
        setIsDeviceLocked(false);
        await refreshAuthStatus();
      } else if (res.error) {
        setError(res.error);
      }
      return res;
    },
    [refreshAuthStatus]
  );

  // 7. Change PIN (Authenticated in Settings)
  const changePin = useCallback(
    async (currentPin: string, newPin: string): Promise<SetupPinResult> => {
      setError(null);
      const res = await setupPin({ pin: newPin, currentPin });

      if (res.success) {
        await refreshAuthStatus();
      } else if (res.error) {
        if (!handleSessionExpiry(res.error)) {
          setError(res.error);
        }
      }
      return res;
    },
    [refreshAuthStatus, handleSessionExpiry]
  );

  // 8. Register Device Passkey
  const registerDevicePasskey = useCallback(
    async (deviceLabel: string): Promise<GenericAuthResult> => {
      setError(null);
      const res = await registerPasskey(deviceLabel);
      if (res.success) {
        await refreshAuthStatus();
      } else if (res.error) {
        if (!handleSessionExpiry(res.error)) {
          setError(res.error);
        }
      }
      return res;
    },
    [refreshAuthStatus, handleSessionExpiry]
  );

  // 9. Remove Device Passkey
  const removeDevicePasskey = useCallback(
    async (credentialId: string): Promise<GenericAuthResult> => {
      setError(null);
      const res = await removePasskey(credentialId);
      if (res.success) {
        await refreshAuthStatus();
      } else if (res.error) {
        if (!handleSessionExpiry(res.error)) {
          setError(res.error);
        }
      }
      return res;
    },
    [refreshAuthStatus, handleSessionExpiry]
  );

  // Shared, deduplicated, generation-guarded session termination
  const terminateSession = useCallback(
    async (mode: 'lock' | 'signout' | 'signout_all'): Promise<void> => {
      const requestedScope: 'local' | 'global' = mode === 'signout_all' ? 'global' : 'local';
      if (inFlightTerminationRef.current) {
        if (requestedScope === 'global' && inFlightTerminationScopeRef.current === 'local') {
          setError('Another sign-out was already in progress; global revocation could not be completed.');
        }
        return inFlightTerminationRef.current;
      }

      const targetSession = sessionRef.current;
      const terminatedSessionId = extractSessionIdFromJwt(targetSession?.access_token);
      authSessionGenRef.current += 1;
      const genAtTermination = authSessionGenRef.current;
      if (mode === 'signout_all') {
        revokedSessionConfirmedRef.current = true;
      }
      lastVerifiedAtRef.current = 0;
      updateVerifiedSecurityState(null);
      setIsTerminating(true);

      const isLock = mode === 'lock';
      const targetState: 'locked' | 'signed_out' = isLock ? 'locked' : 'signed_out';
      const scope: 'local' | 'global' = requestedScope;

      logDiagnostic('info', 'AUTH_LOGOUT_REQUESTED', 'Explicit session termination requested.', {
        meta: { resourceType: 'session', operation: isLock ? 'lock' : 'signout' },
      });

      const run = async () => {
        try {
          try {
            localStorage.removeItem(AUTH_STORAGE_MIGRATION_KEY);
            if (isLock) {
              localStorage.setItem(DEVICE_LOCKED_STORAGE_KEY, 'true');
            } else {
              localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
            }
          } catch {
            // Storage unavailable
          }

          if (isMountedRef.current && authSessionGenRef.current === genAtTermination) {
            setIsDeviceLocked(isLock);
            setAuthLifecycleState(targetState);
          }

          broadcastAuthEvent({
            type: 'auth-terminated',
            state: targetState,
            scope,
            sessionId: terminatedSessionId,
            sentAt: Date.now(),
          });

          const termResult = await executeClientSessionTermination({
            mode,
            targetSession,
            isOnline: typeof navigator === 'undefined' || navigator.onLine !== false,
            isGenerationCurrent: () => authSessionGenRef.current === genAtTermination,
            flushPendingSync: flushPendingSyncOperations,
            invalidateSync: () => invalidateSyncSession(),
            getLatestSession: async () => {
              const { data } = await supabase.auth.getSession();
              return data?.session ?? null;
            },
            refreshSession: deduplicatedRefreshSession,
            revokeServerSession: (sc, token) => revokeSession(sc, token),
            localSdkSignOut: async (sc) => {
              await supabase.auth.signOut({ scope: sc });
            },
          });

          if (termResult.abortedAsStale) {
            logDiagnostic(
              'warn',
              'AUTH_LIFECYCLE_INCONSISTENCY',
              'Aborted stale session termination after newer session was established.',
              { meta: { resourceType: 'session', operation: isLock ? 'lock' : 'signout' } }
            );
            return;
          }

          if (termResult.serverRevoked) {
            if (mode === 'signout_all') {
              logDiagnostic('info', 'AUTH_GLOBAL_LOGOUT_COMPLETED', 'Global session revocation confirmed.', {
                meta: { resourceType: 'session', operation: 'signout' },
              });
            } else {
              logDiagnostic('info', 'AUTH_SERVER_REVOCATION_CONFIRMED', 'Server session revocation confirmed.', {
                meta: { resourceType: 'session', operation: isLock ? 'lock' : 'signout' },
              });
            }
          } else if (targetSession) {
            setError(
              mode === 'signout_all'
                ? 'Signed out locally, but global sign-out could not be confirmed on the server.'
                : isLock
                  ? 'Locked locally, but server session revocation could not be confirmed.'
                  : 'Signed out locally, but server session revocation could not be confirmed.'
            );
            logDiagnostic(
              'warn',
              'AUTH_LOCAL_TERMINATION_SERVER_UNCONFIRMED',
              'Local session terminated, but server-side revocation could not be confirmed.',
              { meta: { resourceType: 'session', operation: isLock ? 'lock' : 'signout', offline: typeof navigator !== 'undefined' && navigator.onLine === false } }
            );
          }
        } catch (err) {
          const eventCode = isLock
            ? 'AUTH_LOCK_WORKSPACE_FAILED'
            : mode === 'signout_all'
              ? 'AUTH_GLOBAL_SIGNOUT_FAILED'
              : 'AUTH_SIGNOUT_FAILED';
          logDiagnostic('warn', eventCode, 'Error during session termination.', {
            err,
            meta: { resourceType: 'session', operation: isLock ? 'lock' : 'signout' },
          });
        } finally {
          inFlightTerminationRef.current = null;
          inFlightTerminationScopeRef.current = null;
          if (isMountedRef.current) {
            setIsTerminating(false);
          }
          if (isMountedRef.current && authSessionGenRef.current === genAtTermination) {
            setSession(null);
            setUser(null);
            setIsDeviceLocked(isLock);
            setAuthLifecycleState(targetState);
            await refreshAuthStatus();
          }
        }
      };

      const promise = run();
      inFlightTerminationRef.current = promise;
      inFlightTerminationScopeRef.current = scope;
      return promise;
    },
    [refreshAuthStatus, updateVerifiedSecurityState, broadcastAuthEvent, deduplicatedRefreshSession]
  );

  // 10. Device-Specific Manual Lock
  const lockWorkspace = useCallback(async (): Promise<void> => {
    await terminateSession('lock');
  }, [terminateSession]);

  // 11. Secure Sign Out (Preserves all local unmigrated notes & IndexedDB)
  const signOut = useCallback(async (): Promise<void> => {
    await terminateSession('signout');
  }, [terminateSession]);

  // 11b. Sign Out All Devices (Global Session Revocation)
  const signOutAllDevices = useCallback(async (): Promise<void> => {
    await terminateSession('signout_all');
  }, [terminateSession]);

  // 12. Remember This Device Toggle (Authoritative via client.ts)
  const setRememberDevice = useCallback((remember: boolean) => {
    setRememberDeviceState(remember);
    try {
      setRememberDevicePreference(remember);
      if (!remember) {
        // Mark migration window so other tabs do not misinterpret key removal as logout
        localStorage.setItem(AUTH_STORAGE_MIGRATION_KEY, String(Date.now()));
        setTimeout(() => {
          try {
            localStorage.removeItem(AUTH_STORAGE_MIGRATION_KEY);
          } catch {
            // Storage unavailable
          }
        }, STORAGE_MIGRATION_WINDOW_MS);

        // Move Supabase auth keys from localStorage to sessionStorage
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('sb-') || key.includes('auth-token'))) {
            const val = localStorage.getItem(key);
            if (val) {
              sessionStorage.setItem(key, val);
              localStorage.removeItem(key);
            }
          }
        }
      } else {
        // Move Supabase auth keys from sessionStorage to localStorage
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const key = sessionStorage.key(i);
          if (key && (key.startsWith('sb-') || key.includes('auth-token'))) {
            const val = sessionStorage.getItem(key);
            if (val) {
              localStorage.setItem(key, val);
              sessionStorage.removeItem(key);
            }
          }
        }
      }
      broadcastAuthEvent({ type: 'remember-device-changed', remember });
    } catch {
      // Storage unavailable
    }
  }, [broadcastAuthEvent]);

  // Evaluated authenticated state: Valid session present, authorized/offline-unverified,
  // device unlocked, PIN initialized, and no recovery in progress
  const isAuthenticated = useMemo(
    () =>
      evaluateIsAuthenticated({
        session,
        isDeviceLocked,
        authLifecycleState,
        authStatus,
        verifiedSecurityState,
      }),
    [session, isDeviceLocked, authLifecycleState, authStatus, verifiedSecurityState]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      authStatus,
      authLifecycleState,
      isInitialized,
      isVerifying,
      isTerminating,
      isAuthenticated,
      isDeviceLocked,
      rememberDevice,
      error,
      clearError,
      refreshAuthStatus,
      verifyActiveSession,
      unlockWithPin,
      unlockWithPasskey,
      sendMagicLink,
      setupPinWithMagicLink,
      changePin,
      registerDevicePasskey,
      removeDevicePasskey,
      lockWorkspace,
      signOut,
      signOutAllDevices,
      setRememberDevice,
    }),
    [
      user,
      session,
      authStatus,
      authLifecycleState,
      isInitialized,
      isVerifying,
      isTerminating,
      isAuthenticated,
      isDeviceLocked,
      rememberDevice,
      error,
      clearError,
      refreshAuthStatus,
      verifyActiveSession,
      unlockWithPin,
      unlockWithPasskey,
      sendMagicLink,
      setupPinWithMagicLink,
      changePin,
      registerDevicePasskey,
      removeDevicePasskey,
      lockWorkspace,
      signOut,
      signOutAllDevices,
      setRememberDevice,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return context;
}
