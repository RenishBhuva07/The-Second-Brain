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
          version?: number;
          client_updated_at?: string;
          created_at?: string;
          updated_at?: string;
        };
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
      };
      note_revisions: {
        Row: {
          id: string;
          user_id: string;
          note_id: string;
          version: number;
          title: string;
          content_blocks: Json;
          plain_text: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          note_id: string;
          version: number;
          title: string;
          content_blocks?: Json;
          plain_text?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          note_id?: string;
          version?: number;
          title?: string;
          content_blocks?: Json;
          plain_text?: string;
          created_at?: string;
        };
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
      };
      user_recent_views: {
        Row: {
          id: string;
          user_id: string;
          slug: string;
          viewed_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          slug: string;
          viewed_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          slug?: string;
          viewed_at?: string;
        };
      };
      user_reading_progress: {
        Row: {
          id: string;
          user_id: string;
          slug: string;
          progress: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          slug: string;
          progress: number;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          slug?: string;
          progress?: number;
          updated_at?: string;
        };
      };
      user_study_reviews: {
        Row: {
          id: string;
          user_id: string;
          topic_slug: string;
          revised_at: string;
          remarks: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          topic_slug: string;
          revised_at?: string;
          remarks?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          topic_slug?: string;
          revised_at?: string;
          remarks?: string | null;
          created_at?: string;
        };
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
          updated_at?: string;
        };
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
  };
}
