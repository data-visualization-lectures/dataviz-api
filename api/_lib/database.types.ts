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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      academia_domains: {
        Row: {
          created_at: string
          domain: string
          id: string
          is_active: boolean
          university_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain: string
          id?: string
          is_active?: boolean
          university_name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          domain?: string
          id?: string
          is_active?: boolean
          university_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      bar_chart_filter_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string | null
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string | null
        }
        Relationships: []
      }
      geo_map_shares: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          map_id: string | null
          map_scope: string
          og_image_path: string | null
          project_state_json: NonNullable<Json>
          render_engine: string
          source_project_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          map_id?: string | null
          map_scope: string
          og_image_path?: string | null
          project_state_json: NonNullable<Json>
          render_engine: string
          source_project_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          map_id?: string | null
          map_scope?: string
          og_image_path?: string | null
          project_state_json?: NonNullable<Json>
          render_engine?: string
          source_project_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      group_invitations: {
        Row: {
          created_at: string
          email: string
          group_id: string
          id: string
          role: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          group_id: string
          id?: string
          role?: string
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          group_id?: string
          id?: string
          role?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_invitations_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          created_at: string
          group_id: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          created_at: string
          id: string
          max_seats: number
          name: string
          stripe_subscription_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_seats?: number
          name: string
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          max_seats?: number
          name?: string
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      interactive_chart_builder_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title: string
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string
        }
        Relationships: []
      }
      ipad_draw_questions: {
        Row: {
          chart_type: string
          config: NonNullable<Json>
          created_at: string | null
          id: string
          instruction: string
          quiz_type: string
          session_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          chart_type: string
          config?: NonNullable<Json>
          created_at?: string | null
          id: string
          instruction?: string
          quiz_type: string
          session_id?: string | null
          title: string
        }
        Update: {
          chart_type?: string
          config?: NonNullable<Json>
          created_at?: string | null
          id?: string
          instruction?: string
          quiz_type?: string
          session_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "ipad_draw_questions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "ipad_draw_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      ipad_draw_sessions: {
        Row: {
          created_at: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      ipad_draw_submissions: {
        Row: {
          chart_data: NonNullable<Json>
          created_at: string | null
          id: string
          image_url: string | null
          question_id: string
          student_name: string | null
        }
        ComputedFields: never
        Insert: {
          chart_data?: NonNullable<Json>
          created_at?: string | null
          id?: string
          image_url?: string | null
          question_id: string
          student_name?: string | null
        }
        Update: {
          chart_data?: NonNullable<Json>
          created_at?: string | null
          id?: string
          image_url?: string | null
          question_id?: string
          student_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ipad_draw_submissions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "ipad_draw_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      kepler_gl_shares: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          snapshot_storage_path: string
          source_project_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot_storage_path: string
          source_project_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot_storage_path?: string
          source_project_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      marketing_campaign_recipients: {
        Row: {
          attempt_count: number
          campaign_id: string
          click_count: number
          created_at: string
          email: string
          id: string
          last_clicked_at: string | null
          last_error: string | null
          last_opened_at: string | null
          locale: string
          open_count: number
          resend_message_id: string | null
          segment_key: string
          sent_at: string | null
          service_scope: string
          status: string
          tracking_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          campaign_id: string
          click_count?: number
          created_at?: string
          email: string
          id?: string
          last_clicked_at?: string | null
          last_error?: string | null
          last_opened_at?: string | null
          locale?: string
          open_count?: number
          resend_message_id?: string | null
          segment_key: string
          sent_at?: string | null
          service_scope: string
          status?: string
          tracking_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attempt_count?: number
          campaign_id?: string
          click_count?: number
          created_at?: string
          email?: string
          id?: string
          last_clicked_at?: string | null
          last_error?: string | null
          last_opened_at?: string | null
          locale?: string
          open_count?: number
          resend_message_id?: string | null
          segment_key?: string
          sent_at?: string | null
          service_scope?: string
          status?: string
          tracking_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaign_run_recipients: {
        Row: {
          attempt_count: number
          campaign_id: string
          created_at: string
          email: string
          id: string
          last_error: string | null
          locale: string
          processing_expires_at: string | null
          processing_started_at: string | null
          processing_token: string | null
          resend_message_id: string | null
          run_id: string
          segment_key: string
          sent_at: string | null
          service_scope: string
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          campaign_id: string
          created_at?: string
          email: string
          id?: string
          last_error?: string | null
          locale?: string
          processing_expires_at?: string | null
          processing_started_at?: string | null
          processing_token?: string | null
          resend_message_id?: string | null
          run_id: string
          segment_key: string
          sent_at?: string | null
          service_scope: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attempt_count?: number
          campaign_id?: string
          created_at?: string
          email?: string
          id?: string
          last_error?: string | null
          locale?: string
          processing_expires_at?: string | null
          processing_started_at?: string | null
          processing_token?: string | null
          resend_message_id?: string | null
          run_id?: string
          segment_key?: string
          sent_at?: string | null
          service_scope?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_campaign_run_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_campaign_run_recipients_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaign_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaign_runs: {
        Row: {
          campaign_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          failed_count: number
          id: string
          include_previously_sent: boolean
          last_error: string | null
          queued_at: string | null
          segment_keys_snapshot: string[]
          sent_count: number
          service_scope: string
          skipped_count: number
          started_at: string | null
          status: string
          total_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          include_previously_sent?: boolean
          last_error?: string | null
          queued_at?: string | null
          segment_keys_snapshot?: string[]
          sent_count?: number
          service_scope: string
          skipped_count?: number
          started_at?: string | null
          status?: string
          total_count?: number
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          include_previously_sent?: boolean
          last_error?: string | null
          queued_at?: string | null
          segment_keys_snapshot?: string[]
          sent_count?: number
          service_scope?: string
          skipped_count?: number
          started_at?: string | null
          status?: string
          total_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_campaign_runs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaigns: {
        Row: {
          auto_send_enabled: boolean
          auto_send_enabled_at: string | null
          body_md_en: string
          body_md_ja: string
          campaign_type: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          email_title_en: string
          email_title_ja: string
          failed_count: number
          helper_text_en: string
          helper_text_ja: string
          id: string
          last_error: string | null
          newsletter_label_en: string
          newsletter_label_ja: string
          queued_at: string | null
          segment_keys: string[]
          sent_count: number
          service_scope: string
          started_at: string | null
          status: string
          subject_en: string
          subject_ja: string
          test_sent_at: string | null
          title: string
          total_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_send_enabled?: boolean
          auto_send_enabled_at?: string | null
          body_md_en?: string
          body_md_ja?: string
          campaign_type?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          email_title_en?: string
          email_title_ja?: string
          failed_count?: number
          helper_text_en?: string
          helper_text_ja?: string
          id?: string
          last_error?: string | null
          newsletter_label_en?: string
          newsletter_label_ja?: string
          queued_at?: string | null
          segment_keys?: string[]
          sent_count?: number
          service_scope: string
          started_at?: string | null
          status?: string
          subject_en?: string
          subject_ja?: string
          test_sent_at?: string | null
          title: string
          total_count?: number
          updated_at?: string
        }
        Update: {
          auto_send_enabled?: boolean
          auto_send_enabled_at?: string | null
          body_md_en?: string
          body_md_ja?: string
          campaign_type?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          email_title_en?: string
          email_title_ja?: string
          failed_count?: number
          helper_text_en?: string
          helper_text_ja?: string
          id?: string
          last_error?: string | null
          newsletter_label_en?: string
          newsletter_label_ja?: string
          queued_at?: string | null
          segment_keys?: string[]
          sent_count?: number
          service_scope?: string
          started_at?: string | null
          status?: string
          subject_en?: string
          subject_ja?: string
          test_sent_at?: string | null
          title?: string
          total_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      marketing_email_preferences: {
        Row: {
          created_at: string
          locale: string
          marketing_opt_in: boolean
          service_scope: string
          unsubscribe_token: string
          unsubscribed_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          locale?: string
          marketing_opt_in?: boolean
          service_scope: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          locale?: string
          marketing_opt_in?: boolean
          service_scope?: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      marketing_event_deliveries: {
        Row: {
          attempt_count: number
          campaign_id: string | null
          created_at: string
          email: string
          event_key: string
          event_type: string
          id: string
          last_error: string | null
          locale: string
          origin_service_scope: string
          resend_message_id: string | null
          sent_at: string | null
          service_scope: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          campaign_id?: string | null
          created_at?: string
          email: string
          event_key: string
          event_type: string
          id?: string
          last_error?: string | null
          locale?: string
          origin_service_scope: string
          resend_message_id?: string | null
          sent_at?: string | null
          service_scope: string
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempt_count?: number
          campaign_id?: string | null
          created_at?: string
          email?: string
          event_key?: string
          event_type?: string
          id?: string
          last_error?: string | null
          locale?: string
          origin_service_scope?: string
          resend_message_id?: string | null
          sent_at?: string | null
          service_scope?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_event_deliveries_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "marketing_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_event_delivery_claims: {
        Row: {
          event_key: string
          event_type: string
          processing_expires_at: string
          processing_token: string
          service_scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          event_key: string
          event_type: string
          processing_expires_at: string
          processing_token: string
          service_scope: string
          updated_at?: string
        }
        Update: {
          event_key?: string
          event_type?: string
          processing_expires_at?: string
          processing_token?: string
          service_scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      matrix_table_chart_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title: string
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string
        }
        Relationships: []
      }
      openrefine_expression_history: {
        Row: {
          code: string
          last_used_at: string
          starred: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          last_used_at?: string
          starred?: boolean
          user_id: string
        }
        Update: {
          code?: string
          last_used_at?: string
          starred?: boolean
          user_id?: string
        }
        Relationships: []
      }
      openrefine_expression_presets: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          language: string
          name: string
          sort_order: number
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          language?: string
          name: string
          sort_order?: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          language?: string
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      openrefine_importing_jobs: {
        Row: {
          created_at: string
          expires_at: string
          job_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          job_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          job_id?: string
          user_id?: string
        }
        Relationships: []
      }
      openrefine_projects: {
        Row: {
          archive_path: string | null
          archive_version: number
          created_at: string
          creator: string
          description: string
          id: string
          last_backup_at: string | null
          last_opened_at: string
          name: string
          openrefine_version: string | null
          row_count: number
          size_bytes: number | null
          source_filename: string | null
          subject: string
          tags: string[]
          thumbnail_path: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archive_path?: string | null
          archive_version?: number
          created_at?: string
          creator?: string
          description?: string
          id?: string
          last_backup_at?: string | null
          last_opened_at?: string
          name: string
          openrefine_version?: string | null
          row_count?: number
          size_bytes?: number | null
          source_filename?: string | null
          subject?: string
          tags?: string[]
          thumbnail_path?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          archive_path?: string | null
          archive_version?: number
          created_at?: string
          creator?: string
          description?: string
          id?: string
          last_backup_at?: string | null
          last_opened_at?: string
          name?: string
          openrefine_version?: string | null
          row_count?: number
          size_bytes?: number | null
          source_filename?: string | null
          subject?: string
          tags?: string[]
          thumbnail_path?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      openrefine_runtime_projects: {
        Row: {
          created_at: string
          last_access_at: string
          owner_id: string
          project_id: string
          saved_project_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_access_at?: string
          owner_id: string
          project_id: string
          saved_project_id: string
        }
        Update: {
          created_at?: string
          last_access_at?: string
          owner_id?: string
          project_id?: string
          saved_project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "openrefine_runtime_projects_saved_project_id_fkey"
            columns: ["saved_project_id"]
            isOneToOne: false
            referencedRelation: "openrefine_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      parallel_coordinates_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title: string
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string
        }
        Relationships: []
      }
      parallels_thematic_maps_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string | null
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string | null
        }
        Relationships: []
      }
      plans: {
        Row: {
          amount: number | null
          canonical_plan_id: string | null
          currency: string | null
          description: string | null
          id: string
          name: string | null
          name_en: string | null
          scope: string | null
          stripe_price_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          canonical_plan_id?: string | null
          currency?: string | null
          description?: string | null
          id: string
          name?: string | null
          name_en?: string | null
          scope?: string | null
          stripe_price_id: string
        }
        Update: {
          amount?: number | null
          canonical_plan_id?: string | null
          currency?: string | null
          description?: string | null
          id?: string
          name?: string | null
          name_en?: string | null
          scope?: string | null
          stripe_price_id?: string
        }
        Relationships: []
      }
      processed_webhook_events: {
        Row: {
          event_type: string
          processed_at: string | null
          received_at: string
          status: string
          stripe_event_id: string
        }
        ComputedFields: never
        Insert: {
          event_type: string
          processed_at?: string | null
          received_at?: string
          status?: string
          stripe_event_id: string
        }
        Update: {
          event_type?: string
          processed_at?: string | null
          received_at?: string
          status?: string
          stripe_event_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string | null
          display_name: string | null
          id: string
          is_admin: boolean
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          display_name?: string | null
          id: string
          is_admin?: boolean
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          display_name?: string | null
          id?: string
          is_admin?: boolean
          updated_at?: string | null
        }
        Relationships: []
      }
      projects: {
        Row: {
          app_name: string
          created_at: string | null
          group_id: string | null
          id: string
          name: string
          storage_path: string
          thumbnail_path: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_name: string
          created_at?: string | null
          group_id?: string | null
          id?: string
          name: string
          storage_path: string
          thumbnail_path?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          app_name?: string
          created_at?: string | null
          group_id?: string | null
          id?: string
          name?: string
          storage_path?: string
          thumbnail_path?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_quizzes: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title: string
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string
        }
        Relationships: []
      }
      quiz_responses: {
        Row: {
          avg_ratio: number | null
          created_at: string | null
          id: string
          prediction_data: NonNullable<Json>
          quiz_id: string | null
          score_label: string | null
          total_error: number | null
        }
        ComputedFields: never
        Insert: {
          avg_ratio?: number | null
          created_at?: string | null
          id?: string
          prediction_data: NonNullable<Json>
          quiz_id?: string | null
          score_label?: string | null
          total_error?: number | null
        }
        Update: {
          avg_ratio?: number | null
          created_at?: string | null
          id?: string
          prediction_data?: NonNullable<Json>
          quiz_id?: string | null
          score_label?: string | null
          total_error?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_responses_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quiz_quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      race_chart_builder_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string | null
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string | null
        }
        Relationships: []
      }
      service_trials: {
        Row: {
          created_at: string
          current_period_end: string | null
          expired_at: string | null
          service_scope: string
          started_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_period_end?: string | null
          expired_at?: string | null
          service_scope: string
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          expired_at?: string | null
          service_scope?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string | null
          current_period_end: string | null
          id: string
          past_due_grace_until: string | null
          plan_id: string
          refunded_at: string | null
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string | null
          current_period_end?: string | null
          id?: string
          past_due_grace_until?: string | null
          plan_id?: string
          refunded_at?: string | null
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string | null
          current_period_end?: string | null
          id?: string
          past_due_grace_until?: string | null
          plan_id?: string
          refunded_at?: string | null
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      surface_3d_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          title: string
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          id?: string
          title?: string
        }
        Relationships: []
      }
      v_course_nodes: {
        Row: {
          course_id: string
          created_at: string
          id: string
          video_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          video_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "v_course_nodes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "v_courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "v_course_nodes_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "v_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      v_courses: {
        Row: {
          created_at: string
          description: string | null
          id: string
          slug: string
          sort_order: number | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          slug: string
          sort_order?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          slug?: string
          sort_order?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      v_node_edges: {
        Row: {
          created_at: string
          id: string
          source_node_id: string
          target_node_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          source_node_id: string
          target_node_id: string
        }
        Update: {
          created_at?: string
          id?: string
          source_node_id?: string
          target_node_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "v_node_edges_source_node_id_fkey"
            columns: ["source_node_id"]
            isOneToOne: false
            referencedRelation: "v_course_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "v_node_edges_target_node_id_fkey"
            columns: ["target_node_id"]
            isOneToOne: false
            referencedRelation: "v_course_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      v_playback_history: {
        Row: {
          id: string
          is_completed: boolean | null
          last_watched_at: string
          progress_seconds: number | null
          user_id: string
          video_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_completed?: boolean | null
          last_watched_at?: string
          progress_seconds?: number | null
          user_id: string
          video_id: string
        }
        Update: {
          id?: string
          is_completed?: boolean | null
          last_watched_at?: string
          progress_seconds?: number | null
          user_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "v_playback_history_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "v_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      v_videos: {
        Row: {
          cloudflare_uid: string
          created_at: string
          duration: number | null
          id: string
          slug: string
          thumbnail_url: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cloudflare_uid: string
          created_at?: string
          duration?: number | null
          id?: string
          slug: string
          thumbnail_url?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          cloudflare_uid?: string
          created_at?: string
          duration?: number | null
          id?: string
          slug?: string
          thumbnail_url?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      weighted_directed_flow_map_shares: {
        Row: {
          chart_config: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          source_project_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          chart_config: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title: string
        }
        Update: {
          chart_config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          source_project_id?: string | null
          title?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_group_invitation: {
        Args: {
          p_group_id: string
          p_invitation_id: string
          p_role: string
          p_user_id: string
        }
        Returns: boolean
      }
      claim_marketing_campaign_run_recipients: {
        Args: {
          p_claim_ttl_seconds?: number
          p_limit?: number
          p_max_attempts?: number
          p_run_id: string
        }
        Returns: {
          attempt_count: number
          campaign_id: string
          created_at: string
          email: string
          id: string
          last_error: string | null
          locale: string
          processing_expires_at: string | null
          processing_started_at: string | null
          processing_token: string | null
          resend_message_id: string | null
          run_id: string
          segment_key: string
          sent_at: string | null
          service_scope: string
          status: string
          updated_at: string
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "marketing_campaign_run_recipients"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_marketing_event_delivery: {
        Args: {
          p_claim_ttl_seconds?: number
          p_event_key: string
          p_event_type: string
          p_max_attempts?: number
          p_service_scope: string
        }
        Returns: {
          attempt_count: number
          processing_token: string
        }[]
      }
      create_marketing_campaign_run: {
        Args: {
          p_campaign_id: string
          p_created_by: string
          p_include_previously_sent: boolean
          p_recipients: Json
          p_segment_keys: string[]
          p_service_scope: string
        }
        Returns: {
          campaign_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          failed_count: number
          id: string
          include_previously_sent: boolean
          last_error: string | null
          queued_at: string | null
          segment_keys_snapshot: string[]
          sent_count: number
          service_scope: string
          skipped_count: number
          started_at: string | null
          status: string
          total_count: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "marketing_campaign_runs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      ensure_openrefine_saved_project_for_runtime: {
        Args: {
          p_name: string
          p_openrefine_version?: string
          p_runtime_project_id: string
          p_source_filename?: string
        }
        Returns: string
      }
      finalize_marketing_campaign_run_recipient: {
        Args: {
          p_last_error?: string
          p_processing_token: string
          p_recipient_id: string
          p_resend_message_id?: string
          p_sent_at?: string
          p_status: string
        }
        Returns: {
          attempt_count: number
          campaign_id: string
          created_at: string
          email: string
          id: string
          last_error: string | null
          locale: string
          processing_expires_at: string | null
          processing_started_at: string | null
          processing_token: string | null
          resend_message_id: string | null
          run_id: string
          segment_key: string
          sent_at: string | null
          service_scope: string
          status: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "marketing_campaign_run_recipients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_user_group_ids: { Args: { uid: string }; Returns: string[] }
      is_academia_email: { Args: { email_input: string }; Returns: boolean }
      normalize_marketing_segment_key: {
        Args: { old_key: string; service_scope?: string }
        Returns: string
      }
      normalize_marketing_segment_keys: {
        Args: { old_keys: string[]; service_scope?: string }
        Returns: string[]
      }
      release_marketing_event_delivery_claim: {
        Args: {
          p_event_key: string
          p_event_type: string
          p_processing_token: string
          p_service_scope: string
        }
        Returns: undefined
      }
    }
    Enums: {
      subscription_status:
        | "none"
        | "active"
        | "past_due"
        | "canceled"
        | "incomplete"
        | "trialing"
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
  public: {
    Enums: {
      subscription_status: [
        "none",
        "active",
        "past_due",
        "canceled",
        "incomplete",
        "trialing",
      ],
    },
  },
} as const
