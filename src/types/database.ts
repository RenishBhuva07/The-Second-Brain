/**
 * Database schema definition for Supabase PostgreSQL.
 * Matches migrations in `supabase/migrations/`.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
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
          order_index: number;
          related_slugs: string[];
          content_blocks: Json;
          plain_text: string;
          code_examples: number;
          toc: Json;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          category: string;
          subcategory?: string | null;
          description?: string;
          tags?: string[];
          reading_time?: number;
          featured?: boolean;
          order_index?: number;
          related_slugs?: string[];
          content_blocks?: Json;
          plain_text?: string;
          code_examples?: number;
          toc?: Json;
          version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          title?: string;
          category?: string;
          subcategory?: string | null;
          description?: string;
          tags?: string[];
          reading_time?: number;
          featured?: boolean;
          order_index?: number;
          related_slugs?: string[];
          content_blocks?: Json;
          plain_text?: string;
          code_examples?: number;
          toc?: Json;
          version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_notes: {
        Row: {
          id: string;
          user_id: string;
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
          content_blocks: Json;
          plain_text: string;
          code_examples: number;
          toc: Json;
          raw_markdown: string | null;
          is_archived: boolean;
          version: number;
          client_updated_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          slug: string;
          title: string;
          category: string;
          subcategory?: string | null;
          description?: string;
          tags?: string[];
          reading_time?: number;
          featured?: boolean;
          order_index?: number | null;
          related_slugs?: string[];
          content_blocks?: Json;
          plain_text?: string;
          code_examples?: number;
          toc?: Json;
          raw_markdown?: string | null;
          is_archived?: boolean;
          version?: number;
          client_updated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          slug?: string;
          title?: string;
          category?: string;
          subcategory?: string | null;
          description?: string;
          tags?: string[];
          reading_time?: number;
          featured?: boolean;
          order_index?: number | null;
          related_slugs?: string[];
          content_blocks?: Json;
          plain_text?: string;
          code_examples?: number;
          toc?: Json;
          raw_markdown?: string | null;
          is_archived?: boolean;
          version?: number;
          client_updated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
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
          content_blocks: Json;
          plain_text: string;
          code_examples: number;
          toc: Json;
          raw_markdown: string | null;
          is_archived: boolean;
          version: number;
          client_updated_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          canonical_note_id: string;
          slug: string;
          title: string;
          category: string;
          subcategory?: string | null;
          description?: string;
          tags?: string[];
          reading_time?: number;
          featured?: boolean;
          order_index?: number | null;
          related_slugs?: string[];
          content_blocks?: Json;
          plain_text?: string;
          code_examples?: number;
          toc?: Json;
          raw_markdown?: string | null;
          is_archived?: boolean;
          version?: number;
          client_updated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          canonical_note_id?: string;
          slug?: string;
          title?: string;
          category?: string;
          subcategory?: string | null;
          description?: string;
          tags?: string[];
          reading_time?: number;
          featured?: boolean;
          order_index?: number | null;
          related_slugs?: string[];
          content_blocks?: Json;
          plain_text?: string;
          code_examples?: number;
          toc?: Json;
          raw_markdown?: string | null;
          is_archived?: boolean;
          version?: number;
          client_updated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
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
        Insert: {
          id?: string;
          user_id: string;
          note_id: string;
          slug: string;
          deleted_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string;
          slug?: string;
          deleted_at?: string;
        };
        Relationships: [];
      };
      note_revisions: {
        Row: {
          id: string;
          user_id: string;
          note_id: string;
          slug: string | null;
          version: number;
          title: string;
          content_blocks: Json;
          plain_text: string;
          raw_markdown: string | null;
          remarks: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id: string;
          slug?: string | null;
          version: number;
          title: string;
          content_blocks?: Json;
          plain_text?: string;
          raw_markdown?: string | null;
          remarks?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string;
          slug?: string | null;
          version?: number;
          title?: string;
          content_blocks?: Json;
          plain_text?: string;
          remarks?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      user_favorites: {
        Row: {
          id: string;
          user_id: string;
          note_id: string | null;
          slug: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id?: string | null;
          slug: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string | null;
          slug?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      user_bookmarks: {
        Row: {
          id: string;
          user_id: string;
          note_id: string | null;
          slug: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id?: string | null;
          slug: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string | null;
          slug?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      user_recent_views: {
        Row: {
          id: string;
          user_id: string;
          note_id: string | null;
          slug: string;
          viewed_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id?: string | null;
          slug: string;
          viewed_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string | null;
          slug?: string;
          viewed_at?: string;
        };
        Relationships: [];
      };
      user_reading_progress: {
        Row: {
          id: string;
          user_id: string;
          note_id: string | null;
          slug: string;
          progress: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id?: string | null;
          slug: string;
          progress: number;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string | null;
          slug?: string;
          progress?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_study_reviews: {
        Row: {
          id: string;
          user_id: string;
          note_id: string | null;
          topic_slug: string;
          revised_at: string;
          remarks: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id?: string | null;
          topic_slug: string;
          revised_at?: string;
          remarks?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string | null;
          topic_slug?: string;
          revised_at?: string;
          remarks?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_settings: {
        Row: {
          user_id: string;
          theme: 'light' | 'dark' | 'system';
          color_scheme: 'classic' | 'arctic';
          font_size: 'small' | 'medium' | 'large';
          reading_width: 'narrow' | 'comfortable' | 'wide';
          code_size: 'small' | 'medium' | 'large';
          sidebar_collapsed: boolean;
          sidebar_expanded_categories: string[];
          reading_tracking_started_at: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          theme?: 'light' | 'dark' | 'system';
          color_scheme?: 'classic' | 'arctic';
          font_size?: 'small' | 'medium' | 'large';
          reading_width?: 'narrow' | 'comfortable' | 'wide';
          code_size?: 'small' | 'medium' | 'large';
          sidebar_collapsed?: boolean;
          sidebar_expanded_categories?: string[];
          reading_tracking_started_at?: string | null;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          theme?: 'light' | 'dark' | 'system';
          color_scheme?: 'classic' | 'arctic';
          font_size?: 'small' | 'medium' | 'large';
          reading_width?: 'narrow' | 'comfortable' | 'wide';
          code_size?: 'small' | 'medium' | 'large';
          sidebar_collapsed?: boolean;
          sidebar_expanded_categories?: string[];
          reading_tracking_started_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_learning_activity_events: {
        Row: {
          id: string;
          user_id: string;
          note_id: string;
          slug: string;
          note_title: string | null;
          event_type: 'reading_session' | 'note_completed';
          activity_date: string;
          occurred_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id: string;
          slug: string;
          note_title?: string | null;
          event_type: 'reading_session' | 'note_completed';
          activity_date: string;
          occurred_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string;
          slug?: string;
          note_title?: string | null;
          event_type?: 'reading_session' | 'note_completed';
          activity_date?: string;
          occurred_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      owner_security_config: {
        Row: {
          id: string;
          user_id: string;
          owner_email: string;
          pin_hash: string | null;
          failed_attempts: number;
          locked_until: string | null;
          current_challenge: string | null;
          challenge_expires_at: string | null;
          recovery_in_progress: boolean;
          recovery_requested_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          owner_email?: string;
          pin_hash?: string | null;
          failed_attempts?: number;
          locked_until?: string | null;
          current_challenge?: string | null;
          challenge_expires_at?: string | null;
          recovery_in_progress?: boolean;
          recovery_requested_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          owner_email?: string;
          pin_hash?: string | null;
          failed_attempts?: number;
          locked_until?: string | null;
          current_challenge?: string | null;
          challenge_expires_at?: string | null;
          recovery_in_progress?: boolean;
          recovery_requested_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      owner_passkeys: {
        Row: {
          id: string;
          user_id: string;
          credential_id: string;
          public_key: string;
          counter: number;
          device_label: string;
          transports: string[];
          rp_id: string;
          origin: string | null;
          created_at: string;
          last_used_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          credential_id: string;
          public_key: string;
          counter?: number;
          device_label: string;
          transports?: string[];
          rp_id: string;
          origin?: string | null;
          created_at?: string;
          last_used_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          credential_id?: string;
          public_key?: string;
          counter?: number;
          device_label?: string;
          transports?: string[];
          rp_id?: string;
          origin?: string | null;
          created_at?: string;
          last_used_at?: string | null;
        };
        Relationships: [];
      };
      owner_authorized_sessions: {
        Row: {
          session_id: string;
          user_id: string;
          auth_method: 'pin' | 'passkey';
          created_at: string;
        };
        Insert: {
          session_id: string;
          user_id: string;
          auth_method: 'pin' | 'passkey';
          created_at?: string;
        };
        Update: {
          session_id?: string;
          user_id?: string;
          auth_method?: 'pin' | 'passkey';
          created_at?: string;
        };
        Relationships: [];
      };
      owner_webauthn_challenges: {
        Row: {
          id: string;
          user_id: string;
          session_id: string | null;
          purpose: 'registration' | 'authentication';
          challenge: string;
          origin: string;
          rp_id: string;
          expires_at: string;
          consumed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          session_id?: string | null;
          purpose: 'registration' | 'authentication';
          challenge: string;
          origin: string;
          rp_id: string;
          expires_at: string;
          consumed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          session_id?: string | null;
          purpose?: 'registration' | 'authentication';
          challenge?: string;
          origin?: string;
          rp_id?: string;
          expires_at?: string;
          consumed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      owner_migration_state: {
        Row: {
          user_id: string;
          migration_completed: boolean;
          migrated_at: string | null;
          verified_at: string | null;
          record_counts: Json;
          lock_token: string | null;
          locked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          migration_completed?: boolean;
          migrated_at?: string | null;
          verified_at?: string | null;
          record_counts?: Json;
          lock_token?: string | null;
          locked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          migration_completed?: boolean;
          migrated_at?: string | null;
          verified_at?: string | null;
          record_counts?: Json;
          lock_token?: string | null;
          locked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_category_roadmaps: {
        Row: {
          id: string;
          user_id: string;
          category_id: string;
          sections: Json;
          version: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          category_id: string;
          sections?: Json;
          version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          category_id?: string;
          sections?: Json;
          version?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      acquire_migration_lock: {
        Args: {
          p_token: string;
        };
        Returns: boolean;
      };
      release_migration_lock: {
        Args: {
          p_token: string;
        };
        Returns: boolean;
      };
      complete_owner_migration: {
        Args: {
          p_token: string;
          p_counts: Json;
        };
        Returns: boolean;
      };
      get_owner_migration_status: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_owner_user_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      is_owner: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      save_note_with_revision: {
        Args: {
          p_target_id_or_slug: string;
          p_expected_version?: number | null;
          p_title?: string | null;
          p_slug?: string | null;
          p_category?: string | null;
          p_subcategory?: string | null;
          p_description?: string;
          p_tags?: string[];
          p_reading_time?: number;
          p_featured?: boolean;
          p_order_index?: number | null;
          p_related_slugs?: string[];
          p_raw_markdown?: string;
          p_plain_text?: string;
          p_code_examples?: number;
          p_toc?: Json;
          p_remarks?: string | null;
          p_is_archived?: boolean;
          p_clear_subcategory?: boolean;
        };
        Returns: Json;
      };
      get_note_revision_history: {
        Args: {
          p_note_id_or_slug: string;
        };
        Returns: {
          id: string;
          note_id: string;
          slug: string;
          version: number;
          title: string;
          plain_text: string;
          raw_markdown: string | null;
          remarks: string | null;
          created_at: string;
        }[];
      };
      reserve_pin_attempt: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      reset_pin_attempts: {
        Args: Record<PropertyKey, never>;
        Returns: void;
      };
      verify_and_update_passkey_counter: {
        Args: {
          p_credential_id: string;
          p_new_counter: number;
        };
        Returns: Json;
      };
      consume_webauthn_challenge: {
        Args: {
          p_challenge_id: string;
          p_user_id: string;
          p_purpose: string;
          p_session_id?: string | null;
        };
        Returns: Json;
      };
      cleanup_expired_webauthn_challenges: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      upsert_reading_progress: {
        Args: {
          p_slug: string;
          p_progress: number;
          p_note_id?: string | null;
        };
        Returns: Json;
      };
      save_category_roadmap: {
        Args: {
          p_category_id: string;
          p_sections: Json;
          p_expected_version?: number | null;
        };
        Returns: Json;
      };
      toggle_roadmap_topic_completion: {
        Args: {
          p_category_id: string;
          p_topic_id: string;
          p_completed: boolean;
          p_completed_at?: string | null;
        };
        Returns: Json;
      };
      link_roadmap_topic_note: {
        Args: {
          p_category_id: string;
          p_topic_id: string;
          p_note_id?: string | null;
        };
        Returns: Json;
      };
    };
  };
}
