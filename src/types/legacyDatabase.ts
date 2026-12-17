import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './database.ts';

/**
 * Narrow type extension for legacy tables and RPCs retired in migration
 * `20261210000000_final_db_simplification_and_naming.sql`, retained only
 * for backward-compatible fallback code paths and isolated unit tests.
 */
export type LegacyTables = {
  canonical_notes: {
    Row: {
      id: string;
      slug: string;
      title: string;
      category: string;
      subcategory: string | null;
      description: string;
      tags: string[];
      reading_time: number;
      featured: boolean;
      order_index: number | null;
      related_slugs: string[];
      plain_text: string;
      code_examples: number;
      toc: NonNullable<Json>;
      content_blocks: NonNullable<Json>;
      version: number;
      source?: 'builtin' | 'custom';
      deleted_at?: string | null;
      created_at: string;
      updated_at: string;
    };
    Insert: Partial<LegacyTables['canonical_notes']['Row']> & {
      id: string;
      slug: string;
      title: string;
      category: string;
    };
    Update: Partial<LegacyTables['canonical_notes']['Row']>;
    Relationships: [];
  };
  owner_migration_state: {
    Row: {
      user_id: string;
      migration_completed: boolean;
      lock_token: string | null;
      locked_at: string | null;
      migrated_at: string | null;
      verified_at: string | null;
      record_counts: NonNullable<Json>;
      created_at: string;
      updated_at: string;
    };
    Insert: Partial<LegacyTables['owner_migration_state']['Row']> & { user_id: string };
    Update: Partial<LegacyTables['owner_migration_state']['Row']>;
    Relationships: [];
  };
  user_note_overrides: {
    Row: {
      id: string;
      user_id: string;
      canonical_note_id: string;
      slug: string;
      title: string;
      category: string;
      subcategory: string | null;
      description: string;
      tags: string[];
      reading_time: number;
      featured: boolean;
      order_index: number | null;
      related_slugs: string[];
      raw_markdown: string | null;
      plain_text: string;
      code_examples: number;
      toc: NonNullable<Json>;
      content_blocks: NonNullable<Json>;
      is_archived: boolean;
      version: number;
      client_updated_at?: string | null;
      created_at: string;
      updated_at: string;
    };
    Insert: Partial<LegacyTables['user_note_overrides']['Row']> & {
      user_id: string;
      canonical_note_id: string;
      slug: string;
      title: string;
      category: string;
    };
    Update: Partial<LegacyTables['user_note_overrides']['Row']>;
    Relationships: [];
  };
  user_note_tombstones: {
    Row: {
      id: string;
      user_id: string;
      note_id: string;
      slug: string;
      deleted_at: string;
    };
    Insert: Partial<LegacyTables['user_note_tombstones']['Row']> & {
      user_id: string;
      note_id: string;
      slug: string;
    };
    Update: Partial<LegacyTables['user_note_tombstones']['Row']>;
    Relationships: [];
  };
};

export type LegacyFunctions = {
  acquire_migration_lock: { Args: { p_token: string }; Returns: boolean };
  complete_owner_migration: { Args: { p_token: string; p_counts: Json }; Returns: boolean };
  release_migration_lock: { Args: { p_token: string }; Returns: boolean };
};

export type LegacyDatabase = {
  __InternalSupabase: Database['__InternalSupabase'];
  public: {
    Tables: Database['public']['Tables'] & LegacyTables;
    Views: Database['public']['Views'];
    Functions: Database['public']['Functions'] & LegacyFunctions;
    Enums: Database['public']['Enums'];
    CompositeTypes: Database['public']['CompositeTypes'];
  };
};

export function asLegacySupabaseClient(
  client: SupabaseClient<Database>
): SupabaseClient<LegacyDatabase> {
  return client as unknown as SupabaseClient<LegacyDatabase>;
}
