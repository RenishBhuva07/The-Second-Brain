import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import {
  authenticateWithPasskey,
  getAuthStatus,
  registerPasskey,
  removePasskey,
  revokeSession,
  setupPin,
  requestRecovery,
  verifyPin,
  type AuthStatus,
  type GenericAuthResult,
  type SetupPinResult,
  type VerifyPinResult,
} from '@/lib/supabase/authGate';
import {
  flushPendingSyncOperations,
  invalidateSyncSession,
  setActiveSyncSession,
} from '@/lib/supabase/personalDataService';

const DEVICE_LOCKED_STORAGE_KEY = 'second-brain.device-locked';
const REMEMBER_DEVICE_STORAGE_KEY = 'second-brain.remember-device';
const OWNER_EMAIL = 'renish.bhuva.07@gmail.com';

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  authStatus: AuthStatus | null;
  isInitialized: boolean;
  isAuthenticated: boolean;
  isDeviceLocked: boolean;
  rememberDevice: boolean;
  error: string | null;
  clearError: () => void;
  refreshAuthStatus: () => Promise<void>;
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
  const [isInitialized, setIsInitialized] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Device-specific lock state: Persisted locally across reloads
  const [isDeviceLocked, setIsDeviceLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DEVICE_LOCKED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Remember This Device preference (default: true)
  const [rememberDevice, setRememberDeviceState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(REMEMBER_DEVICE_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const clearError = useCallback(() => setError(null), []);

  // Helper: Handle revoked or expired sessions gracefully
  const handleSessionExpiry = useCallback((errString?: string | null): boolean => {
    if (!errString) return false;
    const lower = errString.toLowerCase();
    if (
      lower.includes('unauthorized') ||
      lower.includes('auth session missing') ||
      lower.includes('session was revoked') ||
      lower.includes('invalid or expired session')
    ) {
      console.warn('[AuthProvider] Session expired or revoked:', errString);
      localStorage.setItem(DEVICE_LOCKED_STORAGE_KEY, 'true');
      setIsDeviceLocked(true);
      setSession(null);
      setUser(null);
      setError('Your session has expired or was revoked. Please enter your PIN to continue.');
      return true;
    }
    return false;
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await getAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      console.warn('[AuthProvider] Notice: could not fetch auth status', err);
    }
  }, []);

  // 1. Initial Authentication & Session Boot
  useEffect(() => {
    let isMounted = true;

    async function initializeAuth() {
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();

        if (isMounted) {
          // If the device is marked locked, do not treat the session as active
          const locked = localStorage.getItem(DEVICE_LOCKED_STORAGE_KEY) === 'true';
          if (!locked && initialSession?.user) {
            setSession(initialSession);
            setUser(initialSession.user);
            setActiveSyncSession(initialSession.user.id);
          } else {
            setSession(null);
            setUser(null);
            invalidateSyncSession();
          }
        }
      } catch (err) {
        console.warn('[AuthProvider] Session retrieval error:', err);
      } finally {
        // Fetch server-side status (PIN configured, lockout, passkeys)
        await refreshAuthStatus();
        if (isMounted) {
          setIsInitialized(true);
        }
      }
    }

    initializeAuth();

    // 2. Subscribe to Supabase Auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        if (!isMounted) return;

        const locked = localStorage.getItem(DEVICE_LOCKED_STORAGE_KEY) === 'true';

        if (event === 'SIGNED_OUT') {
          invalidateSyncSession();
          setSession(null);
          setUser(null);
          await refreshAuthStatus();
          return;
        }

        if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
          if (!locked && newSession?.user) {
            setSession(newSession);
            setUser(newSession.user);
            setActiveSyncSession(newSession.user.id);
          } else {
            invalidateSyncSession();
          }
          await refreshAuthStatus();
        }
      }
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [refreshAuthStatus]);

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

        // Clear device lock state
        localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
        setIsDeviceLocked(false);
        setSession(sessionData.session);
        setUser(sessionData.user);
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

      localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      setIsDeviceLocked(false);
      setSession(sessionData.session);
      setUser(sessionData.user);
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
    try {
      // 0. Safely flush any pending debounced writes before session invalidation
      await flushPendingSyncOperations();
      invalidateSyncSession();

      // 1. Mark device locked in local storage (persists on reload)
      localStorage.setItem(DEVICE_LOCKED_STORAGE_KEY, 'true');
      setIsDeviceLocked(true);

      // 2. Revoke session server-side for this local device
      await revokeSession('local');

      // 3. Clear in-memory / Supabase client session
      await supabase.auth.signOut({ scope: 'local' });
    } catch (err) {
      console.warn('[AuthProvider] Lock workspace error:', err);
    } finally {
      setSession(null);
      setUser(null);
      await refreshAuthStatus();
    }
  }, [refreshAuthStatus]);

  // 11. Secure Sign Out (Preserves all local unmigrated notes & IndexedDB)
  const signOut = useCallback(async (): Promise<void> => {
    try {
      // 0. Safely flush any pending debounced writes before session invalidation
      await flushPendingSyncOperations();
      invalidateSyncSession();

      localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      setIsDeviceLocked(false);
      await revokeSession('local');
      await supabase.auth.signOut({ scope: 'local' });
    } catch (err) {
      console.warn('[AuthProvider] Signout error:', err);
    } finally {
      setSession(null);
      setUser(null);
      await refreshAuthStatus();
    }
  }, [refreshAuthStatus]);

  // 11b. Sign Out All Devices (Global Session Revocation)
  const signOutAllDevices = useCallback(async (): Promise<void> => {
    try {
      // 0. Safely flush any pending debounced writes before session invalidation
      await flushPendingSyncOperations();
      invalidateSyncSession();

      localStorage.removeItem(DEVICE_LOCKED_STORAGE_KEY);
      setIsDeviceLocked(false);
      await revokeSession('global');
      await supabase.auth.signOut({ scope: 'global' });
    } catch (err) {
      console.warn('[AuthProvider] Global signout error:', err);
    } finally {
      setSession(null);
      setUser(null);
      await refreshAuthStatus();
    }
  }, [refreshAuthStatus]);

  // 12. Remember This Device Toggle
  const setRememberDevice = useCallback((remember: boolean) => {
    setRememberDeviceState(remember);
    try {
      localStorage.setItem(REMEMBER_DEVICE_STORAGE_KEY, String(remember));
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

  // Evaluated authenticated state: Valid session present, device unlocked, PIN initialized, and no recovery in progress
  const isAuthenticated = useMemo(
    () =>
      Boolean(
        session?.user &&
          !isDeviceLocked &&
          authStatus?.has_pin &&
          !authStatus?.recovery_in_progress
      ),
    [session, isDeviceLocked, authStatus?.has_pin, authStatus?.recovery_in_progress]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      authStatus,
      isInitialized,
      isAuthenticated,
      isDeviceLocked,
      rememberDevice,
      error,
      clearError,
      refreshAuthStatus,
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
      isInitialized,
      isAuthenticated,
      isDeviceLocked,
      rememberDevice,
      error,
      clearError,
      refreshAuthStatus,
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
