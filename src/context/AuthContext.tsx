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
  isRememberDeviceEnabled,
  setRememberDevicePreference,
  supabase,
} from '@/lib/supabase/client';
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
import { logDiagnostic } from '@/lib/diagnosticLogger';
import { startForegroundHeartbeat } from '@/lib/supabase/sessionHeartbeat';

const DEVICE_LOCKED_STORAGE_KEY = 'second-brain.device-locked';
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

  // Concurrency & generation guards: prevent stale revocation/cleanup from affecting a newer session
  const authSessionGenRef = useRef(0);
  const revokedSessionConfirmedRef = useRef(false);
  const lastVerifiedAtRef = useRef(0);
  const unavailableStreakRef = useRef(0);
  const inFlightVerifyRef = useRef<Promise<boolean> | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const isDeviceLockedRef = useRef(isDeviceLocked);
  const authLifecycleStateRef = useRef<AuthLifecycleState>(authLifecycleState);

  sessionRef.current = session;
  isDeviceLockedRef.current = isDeviceLocked;
  authLifecycleStateRef.current = authLifecycleState;

  const clearError = useCallback(() => setError(null), []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await getAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      logDiagnostic('warn', 'AUTH_STATUS_FETCH_FAILED', 'Unable to fetch authentication status.', {
        err,
        meta: { resourceType: 'auth', operation: 'fetch' },
      });
    }
  }, []);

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

      setIsDeviceLocked(false);
      setSession(null);
      setUser(null);
      setAuthLifecycleState('revoked');
      setError(msg);

      // Local auth cleanup — failures must never reopen the protected workspace
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore cleanup errors
      }
      await refreshAuthStatus();
    },
    [refreshAuthStatus]
  );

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

          // If access JWT expired, attempt a single refresh before declaring invalid
          if (result.status === 'expired') {
            try {
              const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
              if (authSessionGenRef.current !== genAtStart) {
                return Boolean(sessionRef.current && !isDeviceLockedRef.current);
              }
              if (!refreshErr && refreshed.session?.access_token) {
                setSession(refreshed.session);
                setUser(refreshed.session.user);
                result = await verifySession(refreshed.session.access_token);
              } else {
                result = {
                  valid: false,
                  status: 'revoked',
                  code: 'SESSION_REVOKED',
                  globalRevoked: false,
                };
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
            unavailableStreakRef.current = 0;
            revokedSessionConfirmedRef.current = false;
            authLifecycleStateRef.current = 'authorized';
            setAuthLifecycleState('authorized');
            if (wasUnverified && sessionRef.current?.user?.id) {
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
          setIsVerifying(false);
        }
      })();

      inFlightVerifyRef.current = promise;
      return promise;
    },
    [applyConfirmedRevocation]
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

    async function initializeAuth() {
      setAuthLifecycleState('initializing');
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        if (!isMounted) return;

        const locked = localStorage.getItem(DEVICE_LOCKED_STORAGE_KEY) === 'true';
        if (locked) {
          setSession(null);
          setUser(null);
          setAuthLifecycleState('locked');
          invalidateSyncSession();
        } else if (initialSession?.user) {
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
            if (authLifecycleStateRef.current === 'authorized') {
              void recoverPendingSynchronization();
            }
          }
        } else {
          setSession(null);
          setUser(null);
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

        if (event === 'SIGNED_OUT') {
          authSessionGenRef.current += 1;
          invalidateSyncSession();
          setSession(null);
          setUser(null);
          setAuthLifecycleState((prev) => (prev === 'revoked' ? 'revoked' : locked ? 'locked' : 'signed_out'));
          setTimeout(() => {
            if (isMounted) void refreshAuthStatus();
          }, 0);
          return;
        }

        if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
          if (!locked && newSession?.user && !revokedSessionConfirmedRef.current) {
            setSession(newSession);
            setUser(newSession.user);
            sessionRef.current = newSession;
            setActiveSyncSession(newSession.user.id);
            setAuthLifecycleState('authorized');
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
      subscription.unsubscribe();
    };
  }, [refreshAuthStatus, verifyActiveSession, applyConfirmedRevocation]);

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
        setIsDeviceLocked(true);
        setSession(null);
        setUser(null);
        setAuthLifecycleState('locked');
      } else if (e.key && e.key.startsWith('sb-') && e.key.includes('auth-token') && e.newValue === null) {
        authSessionGenRef.current += 1;
        invalidateSyncSession();
        setSession(null);
        setUser(null);
        setAuthLifecycleState('signed_out');
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleFocus);
      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('online', handleOnline);
      window.addEventListener('storage', handleStorageChange);
    }

    return () => {
      registerAuthErrorHandler(null);
      registerSessionVerifier(null);
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleFocus);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('storage', handleStorageChange);
      }
    };
  }, [verifyActiveSession]);

  // 2c. Bounded foreground heartbeat (60s base, exponential backoff on unavailable,
  //     active only while authenticated, visible, and online)
  useEffect(() => {
    const active =
      Boolean(session?.user) &&
      !isDeviceLocked &&
      (authLifecycleState === 'authorized' || authLifecycleState === 'offline_unverified') &&
      Boolean(authStatus?.has_pin) &&
      !authStatus?.recovery_in_progress;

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
    authStatus?.has_pin,
    authStatus?.recovery_in_progress,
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
        localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
        setIsDeviceLocked(false);
        setSession(sessionData.session);
        setUser(sessionData.user);
        sessionRef.current = sessionData.session;
        setAuthLifecycleState('authorized');
        if (sessionData.user?.id) {
          setActiveSyncSession(sessionData.user.id);
          void recoverPendingSynchronization();
        }
        await refreshAuthStatus();
        return { success: true, session: result.session };
      }

      setError(result.error || 'PIN verification failed');
      await refreshAuthStatus();
      return result;
    },
    [refreshAuthStatus]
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
      localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      setIsDeviceLocked(false);
      setSession(sessionData.session);
      setUser(sessionData.user);
      sessionRef.current = sessionData.session;
      setAuthLifecycleState('authorized');
      if (sessionData.user?.id) {
        setActiveSyncSession(sessionData.user.id);
      }
      await refreshAuthStatus();
      return { success: true, session: result.session };
    }

    setError(result.error || 'Biometric authentication failed');
    await refreshAuthStatus();
    return result;
  }, [refreshAuthStatus]);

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

  // 10. Device-Specific Manual Lock
  const lockWorkspace = useCallback(async (): Promise<void> => {
    authSessionGenRef.current += 1;
    lastVerifiedAtRef.current = 0;
    try {
      // 0. Safely flush any pending debounced writes before session invalidation
      await flushPendingSyncOperations();
      invalidateSyncSession();

      // 1. Mark device locked in local storage (persists on reload)
      localStorage.setItem(DEVICE_LOCKED_STORAGE_KEY, 'true');
      setIsDeviceLocked(true);
      setAuthLifecycleState('locked');

      // 2. Revoke session server-side for this local device
      await revokeSession('local');

      // 3. Clear in-memory / Supabase client session
      await supabase.auth.signOut({ scope: 'local' });
    } catch (err) {
      logDiagnostic('warn', 'AUTH_LOCK_WORKSPACE_FAILED', 'Error while locking workspace.', {
        err,
        meta: { resourceType: 'session', operation: 'lock' },
      });
    } finally {
      setSession(null);
      setUser(null);
      setIsDeviceLocked(true);
      setAuthLifecycleState('locked');
      await refreshAuthStatus();
    }
  }, [refreshAuthStatus]);

  // 11. Secure Sign Out (Preserves all local unmigrated notes & IndexedDB)
  const signOut = useCallback(async (): Promise<void> => {
    authSessionGenRef.current += 1;
    lastVerifiedAtRef.current = 0;
    try {
      // 0. Safely flush any pending debounced writes before session invalidation
      await flushPendingSyncOperations();
      invalidateSyncSession();

      localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      setIsDeviceLocked(false);
      setAuthLifecycleState('signed_out');
      await revokeSession('local');
      await supabase.auth.signOut({ scope: 'local' });
    } catch (err) {
      logDiagnostic('warn', 'AUTH_SIGNOUT_FAILED', 'Error during local sign-out.', {
        err,
        meta: { resourceType: 'session', operation: 'signout' },
      });
    } finally {
      setSession(null);
      setUser(null);
      setAuthLifecycleState('signed_out');
      await refreshAuthStatus();
    }
  }, [refreshAuthStatus]);

  // 11b. Sign Out All Devices (Global Session Revocation)
  const signOutAllDevices = useCallback(async (): Promise<void> => {
    authSessionGenRef.current += 1;
    revokedSessionConfirmedRef.current = true;
    lastVerifiedAtRef.current = 0;
    try {
      // 0. Safely flush any pending debounced writes before session invalidation
      await flushPendingSyncOperations();
      invalidateSyncSession();

      localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      setIsDeviceLocked(false);
      setAuthLifecycleState('signed_out');
      await revokeSession('global');
      await supabase.auth.signOut({ scope: 'global' });
    } catch (err) {
      logDiagnostic('warn', 'AUTH_GLOBAL_SIGNOUT_FAILED', 'Error during global sign-out.', {
        err,
        meta: { resourceType: 'session', operation: 'signout' },
      });
    } finally {
      setSession(null);
      setUser(null);
      setAuthLifecycleState('signed_out');
      await refreshAuthStatus();
    }
  }, [refreshAuthStatus]);

  // 12. Remember This Device Toggle (Authoritative via client.ts)
  const setRememberDevice = useCallback((remember: boolean) => {
    setRememberDeviceState(remember);
    try {
      setRememberDevicePreference(remember);
      if (!remember) {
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
    } catch {
      // Storage unavailable
    }
  }, []);

  // Evaluated authenticated state: Valid session present, authorized/offline-unverified,
  // device unlocked, PIN initialized, and no recovery in progress
  const isAuthenticated = useMemo(
    () =>
      Boolean(
        session?.user &&
          !isDeviceLocked &&
          (authLifecycleState === 'authorized' || authLifecycleState === 'offline_unverified') &&
          authStatus?.has_pin &&
          !authStatus?.recovery_in_progress
      ),
    [session, isDeviceLocked, authLifecycleState, authStatus?.has_pin, authStatus?.recovery_in_progress]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      authStatus,
      authLifecycleState,
      isInitialized,
      isVerifying,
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
