export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      neural_chronicle_events: {
        Row: {
          device_id: string | null
          device_name_snapshot: string
          event_type: string
          id: string
          occurred_at: string
          resource_id: string | null
          resource_slug: string | null
          resource_title: string
          resource_type: string
          user_id: string
        }
        Insert: {
          device_id?: string | null
          device_name_snapshot: string
          event_type: string
          id?: string
          occurred_at?: string
          resource_id?: string | null
          resource_slug?: string | null
          resource_title: string
          resource_type: string
          user_id: string
        }
        Update: {
          device_id?: string | null
          device_name_snapshot?: string
          event_type?: string
          id?: string
          occurred_at?: string
          resource_id?: string | null
          resource_slug?: string | null
          resource_title?: string
          resource_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_neural_chronicle_device_owner"
            columns: ["device_id", "user_id"]
            isOneToOne: false
            referencedRelation: "owner_devices"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      note_versions: {
        Row: {
          category: string | null
          code_examples: number
          content_blocks: NonNullable<Json>
          created_at: string
          description: string
          featured: boolean
          id: string
          is_archived: boolean
          note_id: string
          order_index: number | null
          plain_text: string
          raw_markdown: string | null
          reading_time: number
          related_slugs: string[]
          remarks: string | null
          slug: string | null
          subcategory: string | null
          tags: string[]
          title: string
          toc: NonNullable<Json>
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          code_examples?: number
          content_blocks?: NonNullable<Json>
          created_at?: string
          description?: string
          featured?: boolean
          id?: string
          is_archived?: boolean
          note_id: string
          order_index?: number | null
          plain_text?: string
          raw_markdown?: string | null
          reading_time?: number
          related_slugs?: string[]
          remarks?: string | null
          slug?: string | null
          subcategory?: string | null
          tags?: string[]
          title: string
          toc?: NonNullable<Json>
          user_id: string
          version: number
        }
        Update: {
          category?: string | null
          code_examples?: number
          content_blocks?: NonNullable<Json>
          created_at?: string
          description?: string
          featured?: boolean
          id?: string
          is_archived?: boolean
          note_id?: string
          order_index?: number | null
          plain_text?: string
          raw_markdown?: string | null
          reading_time?: number
          related_slugs?: string[]
          remarks?: string | null
          slug?: string | null
          subcategory?: string | null
          tags?: string[]
          title?: string
          toc?: NonNullable<Json>
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      owner_authorized_sessions: {
        Row: {
          auth_method: string
          browser_family: string | null
          created_at: string
          device_class: string | null
          device_id: string | null
          last_active_at: string | null
          os_family: string | null
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_method: string
          browser_family?: string | null
          created_at?: string
          device_class?: string | null
          device_id?: string | null
          last_active_at?: string | null
          os_family?: string | null
          session_id: string
          user_id: string
        }
        Update: {
          auth_method?: string
          browser_family?: string | null
          created_at?: string
          device_class?: string | null
          device_id?: string | null
          last_active_at?: string | null
          os_family?: string | null
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_owner_authorized_sessions_device_owner"
            columns: ["device_id", "user_id"]
            isOneToOne: false
            referencedRelation: "owner_devices"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      owner_devices: {
        Row: {
          created_at: string
          device_name: string
          id: string
          is_archived: boolean
          last_seen_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_name: string
          id?: string
          is_archived?: boolean
          last_seen_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_name?: string
          id?: string
          is_archived?: boolean
          last_seen_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      owner_passkeys: {
        Row: {
          counter: number
          created_at: string
          credential_id: string
          device_label: string
          id: string
          last_used_at: string | null
          origin: string | null
          public_key: string
          rp_id: string
          transports: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          counter?: number
          created_at?: string
          credential_id: string
          device_label: string
          id?: string
          last_used_at?: string | null
          origin?: string | null
          public_key: string
          rp_id?: string
          transports?: string[]
          user_id: string
        }
        Update: {
          counter?: number
          created_at?: string
          credential_id?: string
          device_label?: string
          id?: string
          last_used_at?: string | null
          origin?: string | null
          public_key?: string
          rp_id?: string
          transports?: string[]
          user_id?: string
        }
        Relationships: []
      }
      owner_security_config: {
        Row: {
          challenge_expires_at: string | null
          created_at: string
          current_challenge: string | null
          failed_attempts: number
          id: string
          locked_until: string | null
          owner_email: string
          pin_hash: string | null
          recovery_in_progress: boolean
          recovery_requested_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          challenge_expires_at?: string | null
          created_at?: string
          current_challenge?: string | null
          failed_attempts?: number
          id?: string
          locked_until?: string | null
          owner_email?: string
          pin_hash?: string | null
          recovery_in_progress?: boolean
          recovery_requested_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          challenge_expires_at?: string | null
          created_at?: string
          current_challenge?: string | null
          failed_attempts?: number
          id?: string
          locked_until?: string | null
          owner_email?: string
          pin_hash?: string | null
          recovery_in_progress?: boolean
          recovery_requested_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      owner_webauthn_challenges: {
        Row: {
          challenge: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          origin: string
          purpose: string
          rp_id: string
          session_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          challenge: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          origin: string
          purpose: string
          rp_id: string
          session_id?: string | null
          user_id: string
        }
        Update: {
          challenge?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          origin?: string
          purpose?: string
          rp_id?: string
          session_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_bookmarks: {
        Row: {
          created_at: string
          id: string
          note_id: string | null
          slug: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note_id?: string | null
          slug: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note_id?: string | null
          slug?: string
          user_id?: string
        }
        Relationships: []
      }
      user_categories: {
        Row: {
          accent_color: string
          activated_at: string | null
          archived_at: string | null
          created_at: string
          description: string
          icon: string
          id: string
          is_builtin: boolean
          learning_timeline: string
          name: string
          order_index: number
          priority: string
          reference_links: NonNullable<Json>
          slug: string
          status: string
          subcategories: string[]
          target_start_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string
          activated_at?: string | null
          archived_at?: string | null
          created_at?: string
          description?: string
          icon?: string
          id?: string
          is_builtin?: boolean
          learning_timeline?: string
          name: string
          order_index?: number
          priority?: string
          reference_links?: NonNullable<Json>
          slug: string
          status?: string
          subcategories?: string[]
          target_start_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          accent_color?: string
          activated_at?: string | null
          archived_at?: string | null
          created_at?: string
          description?: string
          icon?: string
          id?: string
          is_builtin?: boolean
          learning_timeline?: string
          name?: string
          order_index?: number
          priority?: string
          reference_links?: NonNullable<Json>
          slug?: string
          status?: string
          subcategories?: string[]
          target_start_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_category_roadmaps: {
        Row: {
          category_id: string
          created_at: string
          id: string
          sections: NonNullable<Json>
          updated_at: string
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          sections?: NonNullable<Json>
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          sections?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      user_favorites: {
        Row: {
          created_at: string
          id: string
          note_id: string | null
          slug: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note_id?: string | null
          slug: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note_id?: string | null
          slug?: string
          user_id?: string
        }
        Relationships: []
      }
      user_learning_activity_events: {
        Row: {
          activity_date: string
          created_at: string
          event_type: string
          id: string
          note_id: string
          note_title: string | null
          occurred_at: string
          slug: string
          source_event_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_date: string
          created_at?: string
          event_type: string
          id?: string
          note_id: string
          note_title?: string | null
          occurred_at?: string
          slug: string
          source_event_id?: string | null
          user_id: string
        }
        Update: {
          activity_date?: string
          created_at?: string
          event_type?: string
          id?: string
          note_id?: string
          note_title?: string | null
          occurred_at?: string
          slug?: string
          source_event_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_note_learning_states: {
        Row: {
          content_version_at_learn: number | null
          created_at: string
          id: string
          learned_at: string
          learning_source: string
          note_id: string
          operation_id: string | null
          slug: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_version_at_learn?: number | null
          created_at?: string
          id?: string
          learned_at?: string
          learning_source?: string
          note_id: string
          operation_id?: string | null
          slug: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content_version_at_learn?: number | null
          created_at?: string
          id?: string
          learned_at?: string
          learning_source?: string
          note_id?: string
          operation_id?: string | null
          slug?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_note_revisions: {
        Row: {
          content_version_at_revision: number | null
          created_at: string
          id: string
          note_id: string | null
          remarks: string | null
          revised_at: string
          topic_slug: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_version_at_revision?: number | null
          created_at?: string
          id?: string
          note_id?: string | null
          remarks?: string | null
          revised_at?: string
          topic_slug: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content_version_at_revision?: number | null
          created_at?: string
          id?: string
          note_id?: string | null
          remarks?: string | null
          revised_at?: string
          topic_slug?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_notes: {
        Row: {
          category: string
          client_updated_at: string
          code_examples: number
          content_blocks: NonNullable<Json>
          created_at: string
          deleted_at: string | null
          description: string
          featured: boolean
          id: string
          is_archived: boolean
          order_index: number | null
          plain_text: string
          raw_markdown: string | null
          reading_time: number
          related_slugs: string[]
          slug: string
          source: string
          subcategory: string | null
          tags: string[]
          title: string
          toc: NonNullable<Json>
          updated_at: string
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          category: string
          client_updated_at?: string
          code_examples?: number
          content_blocks?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          description?: string
          featured?: boolean
          id?: string
          is_archived?: boolean
          order_index?: number | null
          plain_text?: string
          raw_markdown?: string | null
          reading_time?: number
          related_slugs?: string[]
          slug: string
          source?: string
          subcategory?: string | null
          tags?: string[]
          title: string
          toc?: NonNullable<Json>
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          category?: string
          client_updated_at?: string
          code_examples?: number
          content_blocks?: NonNullable<Json>
          created_at?: string
          deleted_at?: string | null
          description?: string
          featured?: boolean
          id?: string
          is_archived?: boolean
          order_index?: number | null
          plain_text?: string
          raw_markdown?: string | null
          reading_time?: number
          related_slugs?: string[]
          slug?: string
          source?: string
          subcategory?: string | null
          tags?: string[]
          title?: string
          toc?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      user_reading_progress: {
        Row: {
          id: string
          note_id: string | null
          progress: number
          slug: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          note_id?: string | null
          progress: number
          slug: string
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          note_id?: string | null
          progress?: number
          slug?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_recent_views: {
        Row: {
          id: string
          note_id: string | null
          slug: string
          user_id: string
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          note_id?: string | null
          slug: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          note_id?: string | null
          slug?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          code_size: string
          color_scheme: string
          font_size: string
          reading_tracking_started_at: string | null
          reading_width: string
          sidebar_collapsed: boolean
          sidebar_expanded_categories: string[]
          theme: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_size?: string
          color_scheme?: string
          font_size?: string
          reading_tracking_started_at?: string | null
          reading_width?: string
          sidebar_collapsed?: boolean
          sidebar_expanded_categories?: string[]
          theme?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          code_size?: string
          color_scheme?: string
          font_size?: string
          reading_tracking_started_at?: string | null
          reading_width?: string
          sidebar_collapsed?: boolean
          sidebar_expanded_categories?: string[]
          theme?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acquire_note_lifecycle_lock: {
        Args: { p_note_id: string; p_user_id: string }
        Returns: undefined
      }
      activate_neural_goal: {
        Args: { p_category_id: string }
        Returns: {
          accent_color: string
          activated_at: string | null
          archived_at: string | null
          created_at: string
          description: string
          icon: string
          id: string
          is_builtin: boolean
          learning_timeline: string
          name: string
          order_index: number
          priority: string
          reference_links: NonNullable<Json>
          slug: string
          status: string
          subcategories: string[]
          target_start_at: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_categories"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      archive_user_category: {
        Args: { p_category_id: string }
        Returns: {
          accent_color: string
          activated_at: string | null
          archived_at: string | null
          created_at: string
          description: string
          icon: string
          id: string
          is_builtin: boolean
          learning_timeline: string
          name: string
          order_index: number
          priority: string
          reference_links: NonNullable<Json>
          slug: string
          status: string
          subcategories: string[]
          target_start_at: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_categories"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cleanup_expired_webauthn_challenges: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cleanup_orphaned_owner_sessions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      clear_topic_study_reviews: {
        Args: { p_topic_slug: string }
        Returns: number
      }
      consume_webauthn_challenge: {
        Args: {
          p_challenge_id: string
          p_purpose: string
          p_session_id?: string
          p_user_id: string
        }
        Returns: Json
      }
      deactivate_neural_goal: {
        Args: { p_category_id: string }
        Returns: {
          accent_color: string
          activated_at: string | null
          archived_at: string | null
          created_at: string
          description: string
          icon: string
          id: string
          is_builtin: boolean
          learning_timeline: string
          name: string
          order_index: number
          priority: string
          reference_links: NonNullable<Json>
          slug: string
          status: string
          subcategories: string[]
          target_start_at: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_categories"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_note_learning_state: { Args: { p_note_id: string }; Returns: Json }
      delete_study_revision: { Args: { p_id: string }; Returns: boolean }
      get_note_version_history: {
        Args: { p_note_id_or_slug: string }
        Returns: {
          category: string
          code_examples: number
          content_blocks: Json
          created_at: string
          description: string
          featured: boolean
          id: string
          is_archived: boolean
          note_id: string
          order_index: number
          plain_text: string
          raw_markdown: string
          reading_time: number
          related_slugs: string[]
          remarks: string
          slug: string
          subcategory: string
          tags: string[]
          title: string
          toc: Json
          version: number
        }[]
      }
      get_owner_user_id: { Args: Record<PropertyKey, never>; Returns: string }
      initialize_builtin_categories: {
        Args: Record<PropertyKey, never>
        Returns: {
          accent_color: string
          activated_at: string | null
          archived_at: string | null
          created_at: string
          description: string
          icon: string
          id: string
          is_builtin: boolean
          learning_timeline: string
          name: string
          order_index: number
          priority: string
          reference_links: NonNullable<Json>
          slug: string
          status: string
          subcategories: string[]
          target_start_at: string | null
          updated_at: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "user_categories"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      is_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_valid_reference_links: { Args: { p_links: Json }; Returns: boolean }
      is_valid_roadmap_sections: {
        Args: { p_sections: Json }
        Returns: boolean
      }
      link_roadmap_topic_note: {
        Args: { p_category_id: string; p_note_id?: string; p_topic_id: string }
        Returns: Json
      }
      mark_note_as_learned: {
        Args: {
          p_activity_date: string
          p_content_version?: number
          p_learned_at?: string
          p_note_id: string
          p_note_title?: string
          p_operation_id?: string
          p_slug: string
        }
        Returns: Json
      }
      record_recent_view: {
        Args: { p_note_id?: string; p_slug: string; p_viewed_at?: string }
        Returns: Json
      }
      record_study_revision: {
        Args: {
          p_activity_date: string
          p_content_version?: number
          p_id: string
          p_note_id: string
          p_note_title?: string
          p_remarks?: string
          p_revised_at: string
          p_topic_slug: string
        }
        Returns: Json
      }
      reorder_user_categories: {
        Args: { p_ordered_ids: string[] }
        Returns: undefined
      }
      reserve_pin_attempt: { Args: Record<PropertyKey, never>; Returns: Json }
      reset_pin_attempts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      restore_previous_note_version: {
        Args: { p_expected_version?: number; p_target_id_or_slug: string }
        Returns: Json
      }
      restore_user_category: {
        Args: { p_category_id: string }
        Returns: {
          accent_color: string
          activated_at: string | null
          archived_at: string | null
          created_at: string
          description: string
          icon: string
          id: string
          is_builtin: boolean
          learning_timeline: string
          name: string
          order_index: number
          priority: string
          reference_links: NonNullable<Json>
          slug: string
          status: string
          subcategories: string[]
          target_start_at: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_categories"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_category_roadmap: {
        Args: {
          p_category_id: string
          p_expected_version?: number
          p_sections: Json
        }
        Returns: Json
      }
      save_note_with_version: {
        Args: {
          p_category?: string
          p_clear_subcategory?: boolean
          p_code_examples?: number
          p_content_blocks?: Json
          p_description?: string
          p_expected_version?: number
          p_featured?: boolean
          p_is_archived?: boolean
          p_order_index?: number
          p_plain_text?: string
          p_raw_markdown?: string
          p_reading_time?: number
          p_related_slugs?: string[]
          p_remarks?: string
          p_slug?: string
          p_subcategory?: string
          p_tags?: string[]
          p_target_id_or_slug: string
          p_title?: string
          p_toc?: Json
        }
        Returns: Json
      }
      toggle_roadmap_topic_completion: {
        Args: {
          p_category_id: string
          p_completed: boolean
          p_completed_at?: string
          p_topic_id: string
        }
        Returns: Json
      }
      upsert_reading_progress: {
        Args: { p_note_id?: string; p_progress: number; p_slug: string }
        Returns: Json
      }
      validate_owner_note_identity: {
        Args: { p_note_id: string; p_user_id: string }
        Returns: {
          resolved_slug: string
          resolved_title: string
        }[]
      }
      verify_and_update_passkey_counter: {
        Args: { p_credential_id: string; p_new_counter: number }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
