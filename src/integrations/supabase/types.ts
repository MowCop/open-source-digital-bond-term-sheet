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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      alert_send_chunks: {
        Row: {
          attempts: number
          bcc_addresses: string[]
          chunk_index: number
          error: string | null
          id: string
          provider_message_id: string | null
          send_id: string
          status: string
          to_address: string
          updated_at: string
          vendor_ids: string[]
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bcc_addresses?: string[]
          chunk_index: number
          error?: string | null
          id?: string
          provider_message_id?: string | null
          send_id: string
          status?: string
          to_address: string
          updated_at?: string
          vendor_ids?: string[]
        }
        Update: {
          attempts?: number
          bcc_addresses?: string[]
          chunk_index?: number
          error?: string | null
          id?: string
          provider_message_id?: string | null
          send_id?: string
          status?: string
          to_address?: string
          updated_at?: string
          vendor_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "alert_send_chunks_send_id_fkey"
            columns: ["send_id"]
            isOneToOne: false
            referencedRelation: "alert_sends"
            referencedColumns: ["id"]
          },
        ]
      }
      alert_send_recipients: {
        Row: {
          address: string
          attempts: number
          channel: string
          error: string | null
          id: string
          provider_message_id: string | null
          send_id: string
          status: string
          updated_at: string
          vendor_id: string
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          address: string
          attempts?: number
          channel?: string
          error?: string | null
          id?: string
          provider_message_id?: string | null
          send_id: string
          status?: string
          updated_at?: string
          vendor_id: string
          vendor_name?: string
        }
        Update: {
          address?: string
          attempts?: number
          channel?: string
          error?: string | null
          id?: string
          provider_message_id?: string | null
          send_id?: string
          status?: string
          updated_at?: string
          vendor_id?: string
          vendor_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "alert_send_recipients_send_id_fkey"
            columns: ["send_id"]
            isOneToOne: false
            referencedRelation: "alert_sends"
            referencedColumns: ["id"]
          },
        ]
      }
      alert_sends: {
        Row: {
          approved_at: string
          bcc: string | null
          bdt_hash: string
          body_html: string
          created_at: string
          deal_id: string
          event: string
          id: string
          org: string
          provider: string
          release_id: string | null
          release_version: number | null
          reply_to: string | null
          sender_email: string | null
          sender_id: string
          sender_name: string
          sender_org: string | null
          stage: string
          subject: string
          terms_snapshot: NonNullable<Json>
          to_address: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at: string
          bcc?: string | null
          bdt_hash: string
          body_html: string
          created_at?: string
          deal_id: string
          event: string
          id?: string
          org?: string
          provider?: string
          release_id?: string | null
          release_version?: number | null
          reply_to?: string | null
          sender_email?: string | null
          sender_id: string
          sender_name?: string
          sender_org?: string | null
          stage?: string
          subject: string
          terms_snapshot?: NonNullable<Json>
          to_address?: string | null
        }
        Update: {
          approved_at?: string
          bcc?: string | null
          bdt_hash?: string
          body_html?: string
          created_at?: string
          deal_id?: string
          event?: string
          id?: string
          org?: string
          provider?: string
          release_id?: string | null
          release_version?: number | null
          reply_to?: string | null
          sender_email?: string | null
          sender_id?: string
          sender_name?: string
          sender_org?: string | null
          stage?: string
          subject?: string
          terms_snapshot?: NonNullable<Json>
          to_address?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alert_sends_release_id_fkey"
            columns: ["release_id"]
            isOneToOne: false
            referencedRelation: "deal_term_sheet_releases"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_calls: {
        Row: {
          attempts: number
          caller: string
          client_ms: number | null
          created_at: string
          deal_id: string
          edge_ms: number
          http_status: number | null
          id: string
          outcome: string
          request_id: string
          stamp: Json | null
          tranche: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          caller?: string
          client_ms?: number | null
          created_at?: string
          deal_id: string
          edge_ms: number
          http_status?: number | null
          id?: string
          outcome: string
          request_id: string
          stamp?: Json | null
          tranche?: string
          user_id: string
        }
        Update: {
          attempts?: number
          caller?: string
          client_ms?: number | null
          created_at?: string
          deal_id?: string
          edge_ms?: number
          http_status?: number | null
          id?: string
          outcome?: string
          request_id?: string
          stamp?: Json | null
          tranche?: string
          user_id?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          details: string
          entity_id: string
          entity_type: string
          id: string
          ip_address: string | null
          timestamp: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          details: string
          entity_id: string
          entity_type: string
          id: string
          ip_address?: string | null
          timestamp?: string
          user_id: string
        }
        Update: {
          action?: string
          details?: string
          entity_id?: string
          entity_type?: string
          id?: string
          ip_address?: string | null
          timestamp?: string
          user_id?: string
        }
        Relationships: []
      }
      bank_intake_requests: {
        Row: {
          contact_email: string
          contact_name: string
          contact_phone: string | null
          created_at: string
          deal_id: string | null
          desk_role: string | null
          id: string
          institution: string
          internal_systems: string[]
          reference: string
          request_types: string[]
          requirements: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact_email: string
          contact_name: string
          contact_phone?: string | null
          created_at?: string
          deal_id?: string | null
          desk_role?: string | null
          id?: string
          institution: string
          internal_systems?: string[]
          reference: string
          request_types?: string[]
          requirements?: string | null
          status?: string
          user_id: string
        }
        Update: {
          contact_email?: string
          contact_name?: string
          contact_phone?: string | null
          created_at?: string
          deal_id?: string | null
          desk_role?: string | null
          id?: string
          institution?: string
          internal_systems?: string[]
          reference?: string
          request_types?: string[]
          requirements?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      chat_channels: {
        Row: {
          created_at: string
          deal_id: string | null
          id: string
          label: string
          participant_ids: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deal_id?: string | null
          id: string
          label: string
          participant_ids?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          deal_id?: string | null
          id?: string
          label?: string
          participant_ids?: NonNullable<Json>
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          attachments: NonNullable<Json>
          body: string
          channel_id: string
          deal_id: string | null
          id: string
          linked_message_id: string | null
          sender_id: string
          sender_name: string
          sender_type: string
          timestamp: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          body: string
          channel_id: string
          deal_id?: string | null
          id: string
          linked_message_id?: string | null
          sender_id: string
          sender_name: string
          sender_type: string
          timestamp?: string
        }
        Update: {
          attachments?: NonNullable<Json>
          body?: string
          channel_id?: string
          deal_id?: string | null
          id?: string
          linked_message_id?: string | null
          sender_id?: string
          sender_name?: string
          sender_type?: string
          timestamp?: string
        }
        Relationships: []
      }
      copilot_changes: {
        Row: {
          after_value: string
          before_value: string
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          field: string
          id: string
          reason: string
          run_id: string | null
          status: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          after_value: string
          before_value: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          field: string
          id?: string
          reason: string
          run_id?: string | null
          status?: string
          thread_id: string
        }
        Update: {
          after_value?: string
          before_value?: string
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          field?: string
          id?: string
          reason?: string
          run_id?: string | null
          status?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_changes_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "copilot_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "copilot_changes_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "copilot_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_commands: {
        Row: {
          created_at: string
          created_by: string
          decided_at: string | null
          decided_by: string | null
          id: string
          plan: NonNullable<Json>
          request_text: string
          status: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          plan: NonNullable<Json>
          request_text: string
          status?: string
          thread_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          plan?: NonNullable<Json>
          request_text?: string
          status?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_commands_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "copilot_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_documents: {
        Row: {
          content_hash: string
          created_at: string
          created_by: string
          document_id: string
          extracted_text: string
          id: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          created_at?: string
          created_by: string
          document_id: string
          extracted_text: string
          id?: string
          thread_id: string
        }
        Update: {
          content_hash?: string
          created_at?: string
          created_by?: string
          document_id?: string
          extracted_text?: string
          id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_documents_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "deal_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "copilot_documents_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "copilot_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_gateway_state: {
        Row: {
          blocked: boolean
          id: string
          reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked?: boolean
          id: string
          reason?: string | null
          updated_at?: string
        }
        Update: {
          blocked?: boolean
          id?: string
          reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      copilot_general_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      copilot_messages: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          role: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          role: string
          thread_id: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          role?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "copilot_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_reminders: {
        Row: {
          created_at: string
          deal_id: string | null
          due_at: string | null
          fired_at: string | null
          id: string
          label: string
          status: string
          trigger_kind: string
          trigger_stage: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deal_id?: string | null
          due_at?: string | null
          fired_at?: string | null
          id?: string
          label: string
          status?: string
          trigger_kind: string
          trigger_stage?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          deal_id?: string | null
          due_at?: string | null
          fired_at?: string | null
          id?: string
          label?: string
          status?: string
          trigger_kind?: string
          trigger_stage?: string | null
          user_id?: string
        }
        Relationships: []
      }
      copilot_runs: {
        Row: {
          baseline: NonNullable<Json>
          completed_at: string | null
          created_at: string
          document_id: string | null
          error: string | null
          evidence_text: string
          id: string
          kind: string
          lease_token: string | null
          lease_until: string | null
          report: Json | null
          revision: string
          status: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          baseline?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          document_id?: string | null
          error?: string | null
          evidence_text?: string
          id?: string
          kind: string
          lease_token?: string | null
          lease_until?: string | null
          report?: Json | null
          revision: string
          status?: string
          thread_id: string
        }
        Update: {
          baseline?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          document_id?: string | null
          error?: string | null
          evidence_text?: string
          id?: string
          kind?: string
          lease_token?: string | null
          lease_until?: string | null
          report?: Json | null
          revision?: string
          status?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_runs_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "copilot_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "copilot_runs_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "copilot_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_threads: {
        Row: {
          created_at: string
          created_by: string
          deal_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          deal_id: string
          id?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deal_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_threads_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: true
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_bulletin_notes: {
        Row: {
          deal_id: string
          intro: string
          notes: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          deal_id: string
          intro?: string
          notes?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          deal_id?: string
          intro?: string
          notes?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      deal_check_dismissals: {
        Row: {
          check_key: string
          deal_id: string
          dismissed_at: string
          dismissed_by: string
          dismissed_by_name: string
        }
        ComputedFields: never
        Insert: {
          check_key: string
          deal_id: string
          dismissed_at?: string
          dismissed_by: string
          dismissed_by_name: string
        }
        Update: {
          check_key?: string
          deal_id?: string
          dismissed_at?: string
          dismissed_by?: string
          dismissed_by_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_check_dismissals_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_documents: {
        Row: {
          created_at: string
          deal_id: string
          id: string
          mime: string | null
          name: string
          path: string
          size: number
          uploaded_by: string | null
          uploaded_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deal_id: string
          id?: string
          mime?: string | null
          name: string
          path: string
          size?: number
          uploaded_by?: string | null
          uploaded_by_name?: string | null
        }
        Update: {
          created_at?: string
          deal_id?: string
          id?: string
          mime?: string | null
          name?: string
          path?: string
          size?: number
          uploaded_by?: string | null
          uploaded_by_name?: string | null
        }
        Relationships: []
      }
      deal_regcap_confirmations: {
        Row: {
          confirmed_at: string
          confirmed_by: string
          confirmed_by_name: string
          deal_id: string
          item: string
          tranche_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          confirmed_by: string
          confirmed_by_name: string
          deal_id: string
          item: string
          tranche_id: string
        }
        Update: {
          confirmed_at?: string
          confirmed_by?: string
          confirmed_by_name?: string
          deal_id?: string
          item?: string
          tranche_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_regcap_confirmations_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_signoffs: {
        Row: {
          deal_id: string
          item_key: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deal_id: string
          item_key: string
          role: Database["public"]["Enums"]["app_role"]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          deal_id?: string
          item_key?: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_signoffs_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_team_members: {
        Row: {
          deal_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deal_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          deal_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_team_members_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_term_sheet_releases: {
        Row: {
          bdt_state_snapshot: NonNullable<Json>
          bdt_xml: string | null
          checks_summary: NonNullable<Json>
          deal_id: string
          diff_summary: NonNullable<Json>
          envelope: Json | null
          id: string
          released_at: string
          released_by: string | null
          released_by_name: string | null
          stage: number
          stage_label: string
          version: number
        }
        ComputedFields: never
        Insert: {
          bdt_state_snapshot: NonNullable<Json>
          bdt_xml?: string | null
          checks_summary?: NonNullable<Json>
          deal_id: string
          diff_summary?: NonNullable<Json>
          envelope?: Json | null
          id?: string
          released_at?: string
          released_by?: string | null
          released_by_name?: string | null
          stage: number
          stage_label?: string
          version: number
        }
        Update: {
          bdt_state_snapshot?: NonNullable<Json>
          bdt_xml?: string | null
          checks_summary?: NonNullable<Json>
          deal_id?: string
          diff_summary?: NonNullable<Json>
          envelope?: Json | null
          id?: string
          released_at?: string
          released_by?: string | null
          released_by_name?: string | null
          stage?: number
          stage_label?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "deal_term_sheet_releases_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          bdt_state: Json | null
          benchmark: string | null
          bookrunners: NonNullable<Json>
          business_day_convention: string | null
          common_code: string | null
          coupon: string
          created_at: string
          created_by_org: string | null
          currency: string
          cusip: string | null
          day_count_fraction: string | null
          deal_workspace: Json | null
          extraction_snapshot: Json | null
          form_of_note: string | null
          governing_law: string | null
          guidance: string | null
          id: string
          interest_payment_frequency: string | null
          interest_rate: string | null
          interest_type: string | null
          ipt: string | null
          isin: string | null
          issuance_type: string | null
          issue_date: string | null
          issue_price: string | null
          issuer_lei: string | null
          issuer_name: string
          issuer_rating: string | null
          listing_venue: string | null
          maturity_date: string | null
          mid_swap_rate: string | null
          optionality: string | null
          pricing_date: string | null
          rating_outlook: string | null
          reference_rate: string | null
          reoffer_price: string | null
          reoffer_spread: string | null
          reoffer_yield: string | null
          selling_restrictions: string | null
          settlement_date: string | null
          size: string
          specified_denomination: string | null
          stage: string
          stage_history: NonNullable<Json>
          status_of_note: string | null
          taxonomy: string | null
          tenor: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bdt_state?: Json | null
          benchmark?: string | null
          bookrunners?: NonNullable<Json>
          business_day_convention?: string | null
          common_code?: string | null
          coupon: string
          created_at?: string
          created_by_org?: string | null
          currency: string
          cusip?: string | null
          day_count_fraction?: string | null
          deal_workspace?: Json | null
          extraction_snapshot?: Json | null
          form_of_note?: string | null
          governing_law?: string | null
          guidance?: string | null
          id: string
          interest_payment_frequency?: string | null
          interest_rate?: string | null
          interest_type?: string | null
          ipt?: string | null
          isin?: string | null
          issuance_type?: string | null
          issue_date?: string | null
          issue_price?: string | null
          issuer_lei?: string | null
          issuer_name: string
          issuer_rating?: string | null
          listing_venue?: string | null
          maturity_date?: string | null
          mid_swap_rate?: string | null
          optionality?: string | null
          pricing_date?: string | null
          rating_outlook?: string | null
          reference_rate?: string | null
          reoffer_price?: string | null
          reoffer_spread?: string | null
          reoffer_yield?: string | null
          selling_restrictions?: string | null
          settlement_date?: string | null
          size: string
          specified_denomination?: string | null
          stage: string
          stage_history?: NonNullable<Json>
          status_of_note?: string | null
          taxonomy?: string | null
          tenor: string
          updated_at?: string
        }
        Update: {
          bdt_state?: Json | null
          benchmark?: string | null
          bookrunners?: NonNullable<Json>
          business_day_convention?: string | null
          common_code?: string | null
          coupon?: string
          created_at?: string
          created_by_org?: string | null
          currency?: string
          cusip?: string | null
          day_count_fraction?: string | null
          deal_workspace?: Json | null
          extraction_snapshot?: Json | null
          form_of_note?: string | null
          governing_law?: string | null
          guidance?: string | null
          id?: string
          interest_payment_frequency?: string | null
          interest_rate?: string | null
          interest_type?: string | null
          ipt?: string | null
          isin?: string | null
          issuance_type?: string | null
          issue_date?: string | null
          issue_price?: string | null
          issuer_lei?: string | null
          issuer_name?: string
          issuer_rating?: string | null
          listing_venue?: string | null
          maturity_date?: string | null
          mid_swap_rate?: string | null
          optionality?: string | null
          pricing_date?: string | null
          rating_outlook?: string | null
          reference_rate?: string | null
          reoffer_price?: string | null
          reoffer_spread?: string | null
          reoffer_yield?: string | null
          selling_restrictions?: string | null
          settlement_date?: string | null
          size?: string
          specified_denomination?: string | null
          stage?: string
          stage_history?: NonNullable<Json>
          status_of_note?: string | null
          taxonomy?: string | null
          tenor?: string
          updated_at?: string
        }
        Relationships: []
      }
      distribution_lists: {
        Row: {
          created_by: string
          created_by_org: string | null
          id: string
          last_used: string | null
          member_ids: NonNullable<Json>
          name: string
          vendor_ids: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_by: string
          created_by_org?: string | null
          id: string
          last_used?: string | null
          member_ids?: NonNullable<Json>
          name: string
          vendor_ids?: NonNullable<Json>
        }
        Update: {
          created_by?: string
          created_by_org?: string | null
          id?: string
          last_used?: string | null
          member_ids?: NonNullable<Json>
          name?: string
          vendor_ids?: NonNullable<Json>
        }
        Relationships: []
      }
      edgar_intake_records: {
        Row: {
          accession: string
          cik: string | null
          ciks: string[]
          company: string | null
          crosswalk_version: string | null
          cusips: string[]
          deal_group_flags: string[]
          deal_group_id: string | null
          deal_id: string | null
          document_url: string | null
          duplicate_of: string | null
          extractor_version: string | null
          filing_date: string | null
          form: string
          id: string
          ignore_reason: string | null
          instrument_type: string | null
          matched_record_id: string | null
          notes: string | null
          payload: NonNullable<Json>
          payload_hash: string
          received_at: string
          registration_no: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          stage: string
          status: string
        }
        ComputedFields: never
        Insert: {
          accession: string
          cik?: string | null
          ciks?: string[]
          company?: string | null
          crosswalk_version?: string | null
          cusips?: string[]
          deal_group_flags?: string[]
          deal_group_id?: string | null
          deal_id?: string | null
          document_url?: string | null
          duplicate_of?: string | null
          extractor_version?: string | null
          filing_date?: string | null
          form: string
          id?: string
          ignore_reason?: string | null
          instrument_type?: string | null
          matched_record_id?: string | null
          notes?: string | null
          payload: NonNullable<Json>
          payload_hash: string
          received_at?: string
          registration_no?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          stage: string
          status?: string
        }
        Update: {
          accession?: string
          cik?: string | null
          ciks?: string[]
          company?: string | null
          crosswalk_version?: string | null
          cusips?: string[]
          deal_group_flags?: string[]
          deal_group_id?: string | null
          deal_id?: string | null
          document_url?: string | null
          duplicate_of?: string | null
          extractor_version?: string | null
          filing_date?: string | null
          form?: string
          id?: string
          ignore_reason?: string | null
          instrument_type?: string | null
          matched_record_id?: string | null
          notes?: string | null
          payload?: NonNullable<Json>
          payload_hash?: string
          received_at?: string
          registration_no?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          stage?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "edgar_intake_records_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edgar_intake_records_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "edgar_intake_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edgar_intake_records_matched_record_id_fkey"
            columns: ["matched_record_id"]
            isOneToOne: false
            referencedRelation: "edgar_intake_records"
            referencedColumns: ["id"]
          },
        ]
      }
      edgar_intake_tombstones: {
        Row: {
          accession: string
          company: string | null
          deleted_at: string
          filing_date: string | null
          form: string | null
          ignore_reason: string | null
          ignored_at: string | null
        }
        ComputedFields: never
        Insert: {
          accession: string
          company?: string | null
          deleted_at?: string
          filing_date?: string | null
          form?: string | null
          ignore_reason?: string | null
          ignored_at?: string | null
        }
        Update: {
          accession?: string
          company?: string | null
          deleted_at?: string
          filing_date?: string | null
          form?: string | null
          ignore_reason?: string | null
          ignored_at?: string | null
        }
        Relationships: []
      }
      edgar_pipeline_runs: {
        Row: {
          already_reviewed: number | null
          deferred: number | null
          errors: number | null
          failed: number | null
          filings_listed: number | null
          finished_at: string
          id: string
          opened: number | null
          passed: number | null
          raw: NonNullable<Json>
          received_at: string
          reject_reasons: NonNullable<Json>
          rejected: number | null
          replaced: number | null
          review: number | null
          sent: number | null
          source: string
          stored: number | null
          type: string
          window_from: string
          window_to: string
        }
        ComputedFields: never
        Insert: {
          already_reviewed?: number | null
          deferred?: number | null
          errors?: number | null
          failed?: number | null
          filings_listed?: number | null
          finished_at: string
          id?: string
          opened?: number | null
          passed?: number | null
          raw: NonNullable<Json>
          received_at?: string
          reject_reasons?: NonNullable<Json>
          rejected?: number | null
          replaced?: number | null
          review?: number | null
          sent?: number | null
          source: string
          stored?: number | null
          type: string
          window_from: string
          window_to: string
        }
        Update: {
          already_reviewed?: number | null
          deferred?: number | null
          errors?: number | null
          failed?: number | null
          filings_listed?: number | null
          finished_at?: string
          id?: string
          opened?: number | null
          passed?: number | null
          raw?: NonNullable<Json>
          received_at?: string
          reject_reasons?: NonNullable<Json>
          rejected?: number | null
          replaced?: number | null
          review?: number | null
          sent?: number | null
          source?: string
          stored?: number | null
          type?: string
          window_from?: string
          window_to?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      guest_passcodes: {
        Row: {
          created_at: string
          created_by: string | null
          deal_ids: NonNullable<Json>
          email: string
          expires_at: string | null
          id: string
          last_used_at: string | null
          name: string | null
          passcode: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deal_ids?: NonNullable<Json>
          email: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name?: string | null
          passcode: string
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deal_ids?: NonNullable<Json>
          email?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name?: string | null
          passcode?: string
          revoked_at?: string | null
        }
        Relationships: []
      }
      messages: {
        Row: {
          ai_suggestions: Json | null
          attachments: NonNullable<Json>
          body: string
          bulletin_source: string | null
          created_at: string
          deal_ids: NonNullable<Json>
          id: string
          parent_message_id: string | null
          recipients: NonNullable<Json>
          retracted_at: string | null
          retracted_by: string | null
          sender_id: string
          sent_at: string | null
          status: string
          subject: string
          thread_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_suggestions?: Json | null
          attachments?: NonNullable<Json>
          body: string
          bulletin_source?: string | null
          created_at?: string
          deal_ids?: NonNullable<Json>
          id: string
          parent_message_id?: string | null
          recipients?: NonNullable<Json>
          retracted_at?: string | null
          retracted_by?: string | null
          sender_id: string
          sent_at?: string | null
          status: string
          subject: string
          thread_id?: string | null
          updated_at?: string
        }
        Update: {
          ai_suggestions?: Json | null
          attachments?: NonNullable<Json>
          body?: string
          bulletin_source?: string | null
          created_at?: string
          deal_ids?: NonNullable<Json>
          id?: string
          parent_message_id?: string | null
          recipients?: NonNullable<Json>
          retracted_at?: string | null
          retracted_by?: string | null
          sender_id?: string
          sent_at?: string | null
          status?: string
          subject?: string
          thread_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          deal_id: string | null
          id: string
          message_id: string | null
          read: boolean
          timestamp: string
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          deal_id?: string | null
          id: string
          message_id?: string | null
          read?: boolean
          timestamp?: string
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          deal_id?: string | null
          id?: string
          message_id?: string | null
          read?: boolean
          timestamp?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      org_alert_settings: {
        Row: {
          org: string
          provider: string
          syndicate_mailbox: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          org: string
          provider?: string
          syndicate_mailbox?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          org?: string
          provider?: string
          syndicate_mailbox?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pdf_annotations: {
        Row: {
          attachment_id: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
          xfdf: string
        }
        ComputedFields: never
        Insert: {
          attachment_id: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
          xfdf: string
        }
        Update: {
          attachment_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
          xfdf?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          legacy_user_id: string | null
          name: string | null
          organization: string | null
          status: Database["public"]["Enums"]["profile_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          legacy_user_id?: string | null
          name?: string | null
          organization?: string | null
          status?: Database["public"]["Enums"]["profile_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          legacy_user_id?: string | null
          name?: string | null
          organization?: string | null
          status?: Database["public"]["Enums"]["profile_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      signup_alerts: {
        Row: {
          audit_recorded: boolean
          claim_token: string | null
          claimed_at: string | null
          deliveries: NonNullable<Json>
          details_submitted_at: string | null
          sent_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audit_recorded?: boolean
          claim_token?: string | null
          claimed_at?: string | null
          deliveries?: NonNullable<Json>
          details_submitted_at?: string | null
          sent_at?: string | null
          user_id: string
        }
        Update: {
          audit_recorded?: boolean
          claim_token?: string | null
          claimed_at?: string | null
          deliveries?: NonNullable<Json>
          details_submitted_at?: string | null
          sent_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signup_alerts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      support_request_rate_limit: {
        Row: {
          count: number
          ip: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          ip: string
          window_start?: string
        }
        Update: {
          count?: number
          ip?: string
          window_start?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      sync_audit_log: {
        Row: {
          created_at: string
          details: Json | null
          error_message: string | null
          event_type: string
          id: string
          records_processed: number | null
          repo: string | null
          source: string
          status: string
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: Json | null
          error_message?: string | null
          event_type: string
          id?: string
          records_processed?: number | null
          repo?: string | null
          source: string
          status: string
          triggered_by?: string | null
        }
        Update: {
          created_at?: string
          details?: Json | null
          error_message?: string | null
          event_type?: string
          id?: string
          records_processed?: number | null
          repo?: string | null
          source?: string
          status?: string
          triggered_by?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          created_by_org: string | null
          email: string
          id: string
          name: string
          organization: string
          organization_type: string
          phone: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          created_by_org?: string | null
          email: string
          id: string
          name: string
          organization: string
          organization_type: string
          phone?: string | null
          role: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          created_by_org?: string | null
          email?: string
          id?: string
          name?: string
          organization?: string
          organization_type?: string
          phone?: string | null
          role?: string
        }
        Relationships: []
      }
      vendor_distribution: {
        Row: {
          addresses: string[]
          enabled: boolean
          id: string
          org: string
          updated_at: string
          updated_by: string | null
          vendor_id: string
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          addresses?: string[]
          enabled?: boolean
          id?: string
          org: string
          updated_at?: string
          updated_by?: string | null
          vendor_id: string
          vendor_name?: string
        }
        Update: {
          addresses?: string[]
          enabled?: boolean
          id?: string
          org?: string
          updated_at?: string
          updated_by?: string | null
          vendor_id?: string
          vendor_name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_approve_user: {
        Args: { _role?: Database["public"]["Enums"]["app_role"]; _user: string }
        Returns: undefined
      }
      admin_prepare_user_deletion: { Args: { _user: string }; Returns: string }
      admin_set_user_role: {
        Args: { _role: Database["public"]["Enums"]["app_role"]; _user: string }
        Returns: undefined
      }
      admin_set_user_status: {
        Args: {
          _status: Database["public"]["Enums"]["profile_status"]
          _user: string
        }
        Returns: undefined
      }
      analytics_latency_summary: {
        Args: { _hours?: number }
        Returns: {
          calls: number
          client_p50: number
          client_p95: number
          edge_p50: number
          edge_p95: number
          failures: number
          last_call: string
        }[]
      }
      appoint_master_admin: { Args: { _user: string }; Returns: undefined }
      assert_assignable_role: {
        Args: { _role: Database["public"]["Enums"]["app_role"] }
        Returns: undefined
      }
      assert_other_master: { Args: { _user: string }; Returns: undefined }
      assign_deal_actor: {
        Args: {
          _deal: string
          _role: Database["public"]["Enums"]["app_role"]
          _user: string
        }
        Returns: undefined
      }
      begin_access_change: {
        Args: { _user: string }
        Returns: {
          created_at: string
          email: string
          legacy_user_id: string | null
          name: string | null
          organization: string | null
          status: Database["public"]["Enums"]["profile_status"]
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      can_access_deal: { Args: { _deal_id: string }; Returns: boolean }
      claim_signup_alert: {
        Args: { subject_id: string; token: string }
        Returns: Json
      }
      complete_own_microsoft_signup: {
        Args: { full_name: string; organization_name: string }
        Returns: undefined
      }
      copilot_amount_cache: {
        Args: { amount: string; currency: string; fallback: string }
        Returns: string
      }
      copilot_claim: {
        Args: { _run: string; _token: string }
        Returns: boolean
      }
      copilot_complete: {
        Args: { _report: Json; _run: string; _token: string }
        Returns: boolean
      }
      copilot_context: { Args: { _deal: string }; Returns: Json }
      copilot_decide: {
        Args: { _approve: boolean; _change: string }
        Returns: string
      }
      copilot_editor: { Args: { _deal: string }; Returns: boolean }
      copilot_enqueue: {
        Args: { _document?: string; _thread: string }
        Returns: undefined
      }
      copilot_execute_command: {
        Args: { _command: string; _execute: boolean }
        Returns: string
      }
      copilot_member: { Args: { _deal: string }; Returns: boolean }
      copilot_open: { Args: { _deal: string }; Returns: string }
      copilot_propose: {
        Args: {
          _after: string
          _before: string
          _field: string
          _reason: string
          _thread: string
        }
        Returns: undefined
      }
      copilot_register_document: {
        Args: { _document: string; _text: string; _thread: string }
        Returns: string
      }
      copilot_review_saved_terms: { Args: { _deal: string }; Returns: string }
      copilot_tenor_cache: {
        Args: { fallback: string; maturity: string; start_date: string }
        Returns: string
      }
      current_app_user_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      current_user_org: { Args: Record<PropertyKey, never>; Returns: string }
      deal_actor_context: { Args: { _deal: string }; Returns: Json }
      deal_phase: { Args: { _deal: string }; Returns: string }
      deal_segment_signature: { Args: { _state: Json }; Returns: string }
      deal_team_access: { Args: { _deal: string }; Returns: boolean }
      deal_team_directory: {
        Args: { _deal: string }
        Returns: {
          name: string
          organization: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }[]
      }
      dismiss_deal_check: {
        Args: { _deal: string; _key: string }
        Returns: undefined
      }
      find_edgar_deal_group: {
        Args: {
          _ciks: string[]
          _cusips: string[]
          _filing_date: string
          _registration_no: string
          _stage: string
          _tranches: Json
        }
        Returns: {
          deal_group_id: string
          deal_id: string
          flags: string[]
          group_status: string
          ignore_reason: string
        }[]
      }
      finish_signup_alert: {
        Args: { subject_id: string; token: string }
        Returns: undefined
      }
      get_user_login_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmed_at: string
          email: string
          last_sign_in_at: string
          user_created_at: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_approved: { Args: { uid: string }; Returns: boolean }
      is_deal_actor: { Args: { _user: string }; Returns: boolean }
      is_owner_maintenance: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_usable_master: { Args: { _user: string }; Returns: boolean }
      lock_role_changes: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      own_microsoft_signup_required: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      prune_ignored_edgar_records: {
        Args: { _cutoff: string }
        Returns: number
      }
      record_access_change: {
        Args: { _action: string; _details: Json; _user: string }
        Returns: undefined
      }
      record_signup_alert_delivery: {
        Args: { delivery: string; subject_id: string; token: string }
        Returns: undefined
      }
      set_regcap_confirmation: {
        Args: {
          _confirmed: boolean
          _deal: string
          _item: string
          _tranche: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "master_admin"
        | "syndicate_admin"
        | "syndicate_readonly"
        | "sales_readonly"
        | "vendor_user"
        | "guest"
        | "dcm"
        | "issuer_legal"
        | "counsel"
      profile_status: "pending" | "approved" | "rejected" | "disabled"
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
      app_role: [
        "master_admin",
        "syndicate_admin",
        "syndicate_readonly",
        "sales_readonly",
        "vendor_user",
        "guest",
        "dcm",
        "issuer_legal",
        "counsel",
      ],
      profile_status: ["pending", "approved", "rejected", "disabled"],
    },
  },
} as const
