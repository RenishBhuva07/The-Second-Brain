export {
  getSupabaseClient,
  getSupabaseConfig,
  isSupabaseConfigured,
  supabase,
} from './client.ts';
export * from './authGate.ts';
export * from './personalDataService.ts';
export * from './migrationService.ts';
export type { Database, Json } from '../../types/database.ts';

