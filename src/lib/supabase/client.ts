import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.ts';

/**
 * Validates and retrieves required Supabase environment variables from Vite runtime or process.env.
 * Throws a descriptive, user-friendly error if required variables are missing.
 */
export function getSupabaseConfig(): { supabaseUrl: string; supabaseKey: string } {
  const globalProc =
    typeof globalThis !== 'undefined'
      ? (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process
      : undefined;

  const nodeEnv = globalProc?.env;

  const supabaseUrl =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
    nodeEnv?.VITE_SUPABASE_URL;

  // Supports both VITE_SUPABASE_PUBLISHABLE_KEY and legacy/alternative VITE_SUPABASE_ANON_KEY
  const supabaseKey =
    (typeof import.meta !== 'undefined' &&
      (import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env?.VITE_SUPABASE_ANON_KEY)) ||
    nodeEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
    nodeEnv?.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl) {
    throw new Error(
      'Missing Supabase URL: VITE_SUPABASE_URL is not set in environment. ' +
        'Please define VITE_SUPABASE_URL in your .env.local file.'
    );
  }

  if (!supabaseKey) {
    throw new Error(
      'Missing Supabase key: VITE_SUPABASE_PUBLISHABLE_KEY is not set in environment. ' +
        'Please define VITE_SUPABASE_PUBLISHABLE_KEY in your .env.local file.'
    );
  }

  return { supabaseUrl, supabaseKey };
}

/**
 * Checks whether Supabase environment variables are present without throwing.
 */
export function isSupabaseConfigured(): boolean {
  try {
    const { supabaseUrl, supabaseKey } = getSupabaseConfig();
    return Boolean(supabaseUrl && supabaseKey);
  } catch {
    return false;
  }
}

export const REMEMBER_DEVICE_STORAGE_KEY = 'second-brain.remember-device';
export const LEGACY_REMEMBER_DEVICE_STORAGE_KEY = 'notely_remember_device';

/**
 * Authoritative Remember This Device reader.
 * Migrates legacy `notely_remember_device` into `second-brain.remember-device`.
 * If both keys exist with conflicting values, prefers `'false'` (fail-safe: never
 * inadvertently increases persistence).
 */
export function isRememberDeviceEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const primary = window.localStorage.getItem(REMEMBER_DEVICE_STORAGE_KEY);
    const legacy = window.localStorage.getItem(LEGACY_REMEMBER_DEVICE_STORAGE_KEY);

    if (primary !== null && legacy !== null) {
      const resolved = primary === 'false' || legacy === 'false' ? false : true;
      if (String(resolved) !== primary) {
        window.localStorage.setItem(REMEMBER_DEVICE_STORAGE_KEY, String(resolved));
      }
      window.localStorage.removeItem(LEGACY_REMEMBER_DEVICE_STORAGE_KEY);
      return resolved;
    }

    if (primary !== null) {
      return primary !== 'false';
    }

    if (legacy !== null) {
      const resolved = legacy !== 'false';
      window.localStorage.setItem(REMEMBER_DEVICE_STORAGE_KEY, String(resolved));
      window.localStorage.removeItem(LEGACY_REMEMBER_DEVICE_STORAGE_KEY);
      return resolved;
    }

    return true;
  } catch {
    return true;
  }
}

export function setRememberDevicePreference(remember: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REMEMBER_DEVICE_STORAGE_KEY, String(remember));
    window.localStorage.removeItem(LEGACY_REMEMBER_DEVICE_STORAGE_KEY);
  } catch {
    // Storage unavailable
  }
}

/**
 * Storage adapter ensuring "Remember This Device" controls actual token storage:
 * - When Remember This Device is true (default): Tokens persist across browser restarts in localStorage.
 * - When Remember This Device is false: Tokens are isolated to sessionStorage and cleared from localStorage, dropping on browser exit.
 */
const dynamicAuthStorage = {
  getItem: (key: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      if (isRememberDeviceEnabled()) {
        return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
      }
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    if (typeof window === 'undefined') return;
    try {
      if (isRememberDeviceEnabled()) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch {
      // Storage unavailable
    }
  },
  removeItem: (key: string): void => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Storage unavailable
    }
  },
};

let cachedClient: SupabaseClient<Database> | null = null;

/**
 * Returns the singleton, strongly typed Supabase client instance.
 * Throws an explicit error if required environment variables are absent.
 */
export function getSupabaseClient(): SupabaseClient<Database> {
  if (cachedClient) {
    return cachedClient;
  }

  const { supabaseUrl, supabaseKey } = getSupabaseConfig();

  cachedClient = createClient<Database>(supabaseUrl, supabaseKey, {
    auth: {
      storage: dynamicAuthStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}

/**
 * Default lazy client instance.
 * Accessing properties triggers configuration validation.
 */
export const supabase = new Proxy({} as SupabaseClient<Database>, {
  get(_target, prop) {
    const client = getSupabaseClient();
    const value = (client as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
