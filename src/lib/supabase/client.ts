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
