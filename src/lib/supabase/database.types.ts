// Generated from the live v2 schema (Supabase gen types). Do not edit by hand:
// regenerate after every migration.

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
      approval_delegations: {
        Row: {
          created_at: string
          created_by: string | null
          ends_on: string
          from_user_id: string
          id: string
          organization_id: string
          reason: string | null
          starts_on: string
          to_user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_on: string
          from_user_id: string
          id?: string
          organization_id: string
          reason?: string | null
          starts_on: string
          to_user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_on?: string
          from_user_id?: string
          id?: string
          organization_id?: string
          reason?: string | null
          starts_on?: string
          to_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_delegations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_delegations_from_user_id_fkey"
            columns: ["from_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_delegations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_delegations_to_user_id_fkey"
            columns: ["to_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_steps: {
        Row: {
          active: boolean
          amount_from: number | null
          amount_to: number | null
          approver_kind: string
          created_at: string
          id: string
          label: string
          organization_id: string
          position: number
          roles: Database['public']['Enums']['app_role'][]
          route: string
          stage: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          amount_from?: number | null
          amount_to?: number | null
          approver_kind: string
          created_at?: string
          id?: string
          label: string
          organization_id: string
          position: number
          roles?: Database['public']['Enums']['app_role'][]
          route: string
          stage: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount_from?: number | null
          amount_to?: number | null
          approver_kind?: string
          created_at?: string
          id?: string
          label?: string
          organization_id?: string
          position?: number
          roles?: Database['public']['Enums']['app_role'][]
          route?: string
          stage?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_steps_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals: {
        Row: {
          amount: number
          approver_kind: string
          assignee_id: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          entity_id: string
          entity_table: string
          id: string
          label: string
          on_behalf_of: string | null
          organization_id: string
          pending_since: string | null
          position: number
          reminded_at: string | null
          remarks: string | null
          roles: Database['public']['Enums']['app_role'][]
          round: number
          route_note: string | null
          stage: string
          status: string
        }
        Insert: {
          amount?: number
          approver_kind: string
          assignee_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entity_id: string
          entity_table: string
          id?: string
          label: string
          on_behalf_of?: string | null
          organization_id: string
          pending_since?: string | null
          position: number
          reminded_at?: string | null
          remarks?: string | null
          roles?: Database['public']['Enums']['app_role'][]
          round: number
          route_note?: string | null
          stage: string
          status?: string
        }
        Update: {
          amount?: number
          approver_kind?: string
          assignee_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entity_id?: string
          entity_table?: string
          id?: string
          label?: string
          on_behalf_of?: string | null
          organization_id?: string
          pending_since?: string | null
          position?: number
          reminded_at?: string | null
          remarks?: string | null
          roles?: Database['public']['Enums']['app_role'][]
          round?: number
          route_note?: string | null
          stage?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_actions: {
        Row: {
          conversation_id: string
          created_at: string
          decided_at: string | null
          id: string
          kind: string
          organization_id: string
          payload: Json
          result: Json | null
          status: string
          summary: string
          user_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          decided_at?: string | null
          id?: string
          kind: string
          organization_id: string
          payload: Json
          result?: Json | null
          status?: string
          summary: string
          user_id?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          decided_at?: string | null
          id?: string
          kind?: string
          organization_id?: string
          payload?: Json
          result?: Json | null
          status?: string
          summary?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_actions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "assistant_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_conversations: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
        ]
      }
      assistant_messages: {
        Row: {
          content: Json
          conversation_id: string
          created_at: string
          id: string
          organization_id: string
          role: string
          seq: number
        }
        Insert: {
          content: Json
          conversation_id: string
          created_at?: string
          id?: string
          organization_id: string
          role: string
          seq: number
        }
        Update: {
          content?: Json
          conversation_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          role?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "assistant_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "assistant_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_usage: {
        Row: {
          cache_read_tokens: number
          cache_write_tokens: number
          conversation_id: string | null
          created_at: string
          id: string
          input_tokens: number
          model: string
          organization_id: string
          output_tokens: number
          user_id: string | null
        }
        Insert: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          conversation_id?: string | null
          created_at?: string
          id?: string
          input_tokens?: number
          model: string
          organization_id: string
          output_tokens?: number
          user_id?: string | null
        }
        Update: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          conversation_id?: string | null
          created_at?: string
          id?: string
          input_tokens?: number
          model?: string
          organization_id?: string
          output_tokens?: number
          user_id?: string | null
        }
        Relationships: [
        ]
      }
      assets: {
        Row: {
          assigned_to: string | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          installation_date: string | null
          last_printed_at: string | null
          last_serviced_on: string | null
          manufacturer: string | null
          model: string | null
          name: string
          notes: string | null
          photo_path: string | null
          organization_id: string
          price: number | null
          purchase_date: string | null
          purchased_from_id: string | null
          qr_key: string
          retire_reason: string | null
          retired_on: string | null
          room_id: string
          serial_no: string | null
          sla_priority: Database["public"]["Enums"]["sla_priority"] | null
          spec_values: Json
          status: Database["public"]["Enums"]["asset_status"]
          sub_category_id: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          installation_date?: string | null
          last_printed_at?: string | null
          last_serviced_on?: string | null
          manufacturer?: string | null
          model?: string | null
          name: string
          notes?: string | null
          photo_path?: string | null
          organization_id: string
          price?: number | null
          purchase_date?: string | null
          purchased_from_id?: string | null
          qr_key?: string
          retire_reason?: string | null
          retired_on?: string | null
          room_id: string
          serial_no?: string | null
          sla_priority?: Database["public"]["Enums"]["sla_priority"] | null
          spec_values?: Json
          status?: Database["public"]["Enums"]["asset_status"]
          sub_category_id: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          installation_date?: string | null
          last_printed_at?: string | null
          last_serviced_on?: string | null
          manufacturer?: string | null
          model?: string | null
          name?: string
          notes?: string | null
          photo_path?: string | null
          organization_id?: string
          price?: number | null
          purchase_date?: string | null
          purchased_from_id?: string | null
          qr_key?: string
          retire_reason?: string | null
          retired_on?: string | null
          room_id?: string
          serial_no?: string | null
          sla_priority?: Database["public"]["Enums"]["sla_priority"] | null
          spec_values?: Json
          status?: Database["public"]["Enums"]["asset_status"]
          sub_category_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assets_organization_id_purchased_from_id_fkey"
            columns: ["organization_id", "purchased_from_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "assets_organization_id_room_id_fkey"
            columns: ["organization_id", "room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "assets_organization_id_sub_category_id_fkey"
            columns: ["organization_id", "sub_category_id"]
            isOneToOne: false
            referencedRelation: "sub_categories"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          at: string
          id: number
          new_data: Json | null
          old_data: Json | null
          organization_id: string
          record_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organization_id: string
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organization_id?: string
          record_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      buildings: {
        Row: {
          campus_id: string
          code: string
          created_at: string
          id: string
          name: string
          organization_id: string
          total_floors: number | null
          updated_at: string
        }
        Insert: {
          campus_id: string
          code?: string
          created_at?: string
          id?: string
          name: string
          organization_id: string
          total_floors?: number | null
          updated_at?: string
        }
        Update: {
          campus_id?: string
          code?: string
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          total_floors?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "buildings_organization_id_campus_id_fkey"
            columns: ["organization_id", "campus_id"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "buildings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      campuses: {
        Row: {
          address: string | null
          code: string
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campuses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_templates: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          items: Json
          kind: Database["public"]["Enums"]["checklist_kind"]
          organization_id: string
          repeats: Database["public"]["Enums"]["repeat_interval"]
          title: string
          updated_at: string
          version: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          items?: Json
          kind: Database["public"]["Enums"]["checklist_kind"]
          organization_id: string
          repeats: Database["public"]["Enums"]["repeat_interval"]
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          items?: Json
          kind?: Database["public"]["Enums"]["checklist_kind"]
          organization_id?: string
          repeats?: Database["public"]["Enums"]["repeat_interval"]
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "checklist_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_reminders: {
        Row: {
          contract_id: string
          days_before: number
          days_left: number
          ends_on: string
          id: string
          organization_id: string
          recipients: number
          sent_at: string
        }
        Insert: {
          contract_id: string
          days_before: number
          days_left: number
          ends_on: string
          id?: string
          organization_id: string
          recipients?: number
          sent_at?: string
        }
        Update: {
          contract_id?: string
          days_before?: number
          days_left?: number
          ends_on?: string
          id?: string
          organization_id?: string
          recipients?: number
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_reminders_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_reminders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          asset_ids: string[]
          code: string
          contract_no: string | null
          cost: number | null
          coverage: string | null
          created_at: string
          created_by: string | null
          ends_on: string
          id: string
          kind: Database["public"]["Enums"]["contract_kind"]
          not_renewing: boolean
          organization_id: string
          renewed_from_id: string | null
          starts_on: string
          updated_at: string
          vendor_id: string | null
          visits_per_year: number | null
        }
        Insert: {
          asset_ids?: string[]
          code?: string
          contract_no?: string | null
          cost?: number | null
          coverage?: string | null
          created_at?: string
          created_by?: string | null
          ends_on: string
          id?: string
          kind: Database["public"]["Enums"]["contract_kind"]
          not_renewing?: boolean
          organization_id: string
          renewed_from_id?: string | null
          starts_on: string
          updated_at?: string
          vendor_id?: string | null
          visits_per_year?: number | null
        }
        Update: {
          asset_ids?: string[]
          code?: string
          contract_no?: string | null
          cost?: number | null
          coverage?: string | null
          created_at?: string
          created_by?: string | null
          ends_on?: string
          id?: string
          kind?: Database["public"]["Enums"]["contract_kind"]
          not_renewing?: boolean
          organization_id?: string
          renewed_from_id?: string | null
          starts_on?: string
          updated_at?: string
          vendor_id?: string | null
          visits_per_year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contracts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_organization_id_renewed_from_id_fkey"
            columns: ["organization_id", "renewed_from_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "contracts_organization_id_vendor_id_fkey"
            columns: ["organization_id", "vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      counters: {
        Row: {
          kind: string
          last_value: number
          organization_id: string
          year: number
        }
        Insert: {
          kind: string
          last_value?: number
          organization_id: string
          year?: number
        }
        Update: {
          kind?: string
          last_value?: number
          organization_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "counters_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          code: string
          created_at: string
          description: string | null
          head_user_id: string | null
          id: string
          name: string
          organization_id: string
          parent_id: string | null
          updated_at: string
        }
        Insert: {
          code?: string
          created_at?: string
          description?: string | null
          head_user_id?: string | null
          id?: string
          name: string
          organization_id: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          head_user_id?: string | null
          id?: string
          name?: string
          organization_id?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_head_user_id_fkey"
            columns: ["head_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_organization_id_parent_id_fkey"
            columns: ["organization_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      designations: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "designations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          asset_ids: string[]
          code: string
          contract_ids: string[]
          created_at: string
          doc_type: Database["public"]["Enums"]["document_type"]
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          organization_id: string
          spare_ids: string[]
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          asset_ids?: string[]
          code?: string
          contract_ids?: string[]
          created_at?: string
          doc_type?: Database["public"]["Enums"]["document_type"]
          file_name: string
          file_path: string
          file_size?: number
          file_type?: string
          id?: string
          organization_id: string
          spare_ids?: string[]
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          asset_ids?: string[]
          code?: string
          contract_ids?: string[]
          created_at?: string
          doc_type?: Database["public"]["Enums"]["document_type"]
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          organization_id?: string
          spare_ids?: string[]
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      goods_receipt_items: {
        Row: {
          accepted_qty: number
          asset_ids: string[]
          condition: string | null
          id: string
          is_equipment: boolean
          organization_id: string
          po_item_id: string
          receipt_id: string
          received_qty: number
          rejected_qty: number
          spare_id: string | null
          stocked_at: string | null
          stocked_by: string | null
          warranty_until: string | null
        }
        Insert: {
          accepted_qty?: number
          asset_ids?: string[]
          condition?: string | null
          id?: string
          is_equipment?: boolean
          organization_id: string
          po_item_id: string
          receipt_id: string
          received_qty?: number
          rejected_qty?: number
          spare_id?: string | null
          stocked_at?: string | null
          stocked_by?: string | null
          warranty_until?: string | null
        }
        Update: {
          accepted_qty?: number
          asset_ids?: string[]
          condition?: string | null
          id?: string
          is_equipment?: boolean
          organization_id?: string
          po_item_id?: string
          receipt_id?: string
          received_qty?: number
          rejected_qty?: number
          spare_id?: string | null
          stocked_at?: string | null
          stocked_by?: string | null
          warranty_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipt_items_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "goods_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "goods_receipt_items_po_item_id_fkey"
            columns: ["po_item_id"]
            isOneToOne: false
            referencedRelation: "po_items"
            referencedColumns: ["id"]
          },
        ]
      }
      goods_receipts: {
        Row: {
          cancelled_reason: string | null
          code: string
          created_at: string
          created_by: string | null
          delivery_note_no: string | null
          id: string
          notes: string | null
          organization_id: string
          po_id: string
          received_on: string
          signed_off_at: string | null
          signed_off_by: string | null
          status: string
          updated_at: string
        }
        Insert: {
          cancelled_reason?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          delivery_note_no?: string | null
          id?: string
          notes?: string | null
          organization_id: string
          po_id: string
          received_on: string
          signed_off_at?: string | null
          signed_off_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          cancelled_reason?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          delivery_note_no?: string | null
          id?: string
          notes?: string | null
          organization_id?: string
          po_id?: string
          received_on?: string
          signed_off_at?: string | null
          signed_off_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "goods_receipts_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      inspections: {
        Row: {
          asset_id: string | null
          assigned_at: string | null
          assigned_to: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          checklist: Json
          code: string
          completed_at: string | null
          corrective_job_id: string | null
          created_at: string
          created_by: string | null
          due_on: string
          end_photo: string | null
          id: string
          instructions: string | null
          organization_id: string
          remarks: string | null
          repeats: Database["public"]["Enums"]["repeat_interval"] | null
          responses: Json
          result: Database["public"]["Enums"]["inspection_result"] | null
          room_id: string | null
          source: Database["public"]["Enums"]["work_source"]
          source_id: string | null
          start_photo: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["inspection_status"]
          template_id: string | null
          template_version: number | null
          title: string
          updated_at: string
        }
        Insert: {
          asset_id?: string | null
          assigned_at?: string | null
          assigned_to?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          checklist?: Json
          code?: string
          completed_at?: string | null
          corrective_job_id?: string | null
          created_at?: string
          created_by?: string | null
          due_on: string
          end_photo?: string | null
          id?: string
          instructions?: string | null
          organization_id: string
          remarks?: string | null
          repeats?: Database["public"]["Enums"]["repeat_interval"] | null
          responses?: Json
          result?: Database["public"]["Enums"]["inspection_result"] | null
          room_id?: string | null
          source?: Database["public"]["Enums"]["work_source"]
          source_id?: string | null
          start_photo?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["inspection_status"]
          template_id?: string | null
          template_version?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          asset_id?: string | null
          assigned_at?: string | null
          assigned_to?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          checklist?: Json
          code?: string
          completed_at?: string | null
          corrective_job_id?: string | null
          created_at?: string
          created_by?: string | null
          due_on?: string
          end_photo?: string | null
          id?: string
          instructions?: string | null
          organization_id?: string
          remarks?: string | null
          repeats?: Database["public"]["Enums"]["repeat_interval"] | null
          responses?: Json
          result?: Database["public"]["Enums"]["inspection_result"] | null
          room_id?: string | null
          source?: Database["public"]["Enums"]["work_source"]
          source_id?: string | null
          start_photo?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["inspection_status"]
          template_id?: string | null
          template_version?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspections_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspections_organization_id_asset_id_fkey"
            columns: ["organization_id", "asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inspections_organization_id_corrective_job_id_fkey"
            columns: ["organization_id", "corrective_job_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inspections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspections_organization_id_room_id_fkey"
            columns: ["organization_id", "room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inspections_organization_id_template_id_fkey"
            columns: ["organization_id", "template_id"]
            isOneToOne: false
            referencedRelation: "checklist_templates"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          department_id: string | null
          designation_id: string | null
          id: string
          organization_id: string
          roles: Database["public"]["Enums"]["app_role"][]
          support_access: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          department_id?: string | null
          designation_id?: string | null
          id?: string
          organization_id: string
          roles: Database["public"]["Enums"]["app_role"][]
          support_access?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          department_id?: string | null
          designation_id?: string | null
          id?: string
          organization_id?: string
          roles?: Database["public"]["Enums"]["app_role"][]
          support_access?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_department_fk"
            columns: ["organization_id", "department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          dismissed_at: string | null
          id: string
          organization_id: string
          pushed_at: string | null
          read_at: string | null
          ref_id: string | null
          ref_number: string | null
          ref_table: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          dismissed_at?: string | null
          id?: string
          organization_id: string
          pushed_at?: string | null
          read_at?: string | null
          ref_id?: string | null
          ref_number?: string | null
          ref_table?: string | null
          title: string
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          dismissed_at?: string | null
          id?: string
          organization_id?: string
          pushed_at?: string | null
          read_at?: string | null
          ref_id?: string | null
          ref_number?: string | null
          ref_table?: string | null
          title?: string
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_modules: {
        Row: {
          changed_at: string
          changed_by: string | null
          enabled: boolean
          module: Database["public"]["Enums"]["app_module"]
          organization_id: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          enabled?: boolean
          module: Database["public"]["Enums"]["app_module"]
          organization_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          enabled?: boolean
          module?: Database["public"]["Enums"]["app_module"]
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_modules_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_modules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          id: string
          locale: string
          logo_mark_url: string | null
          logo_url: string | null
          name: string
          settings: Json
          short_name: string
          sla_hours: Json
          slug: string
          status: string
          time_zone: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          locale?: string
          logo_mark_url?: string | null
          logo_url?: string | null
          name: string
          settings?: Json
          short_name: string
          sla_hours?: Json
          slug: string
          status?: string
          time_zone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          id?: string
          locale?: string
          logo_mark_url?: string | null
          logo_url?: string | null
          name?: string
          settings?: Json
          short_name?: string
          sla_hours?: Json
          slug?: string
          status?: string
          time_zone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      outside_repairs: {
        Row: {
          actual_cost: number | null
          asset_id: string | null
          code: string
          component_name: string | null
          created_at: string
          dispatch_photo: string | null
          dispatch_ref: string | null
          estimated_cost: number | null
          expected_back_on: string
          fault: string | null
          id: string
          organization_id: string
          outcome: Database["public"]["Enums"]["repair_outcome"] | null
          overdue_notified_at: string | null
          recorded_by: string | null
          return_photo: string | null
          return_remarks: string | null
          returned_by: string | null
          returned_on: string | null
          scope: Database["public"]["Enums"]["repair_scope"]
          sent_by: Database["public"]["Enums"]["repair_sent_by"]
          sent_on: string
          status: Database["public"]["Enums"]["repair_status"]
          updated_at: string
          vendor_id: string
          vendor_ref: string | null
          work_order_id: string
        }
        Insert: {
          actual_cost?: number | null
          asset_id?: string | null
          code?: string
          component_name?: string | null
          created_at?: string
          dispatch_photo?: string | null
          dispatch_ref?: string | null
          estimated_cost?: number | null
          expected_back_on: string
          fault?: string | null
          id?: string
          organization_id: string
          outcome?: Database["public"]["Enums"]["repair_outcome"] | null
          overdue_notified_at?: string | null
          recorded_by?: string | null
          return_photo?: string | null
          return_remarks?: string | null
          returned_by?: string | null
          returned_on?: string | null
          scope?: Database["public"]["Enums"]["repair_scope"]
          sent_by?: Database["public"]["Enums"]["repair_sent_by"]
          sent_on: string
          status?: Database["public"]["Enums"]["repair_status"]
          updated_at?: string
          vendor_id: string
          vendor_ref?: string | null
          work_order_id: string
        }
        Update: {
          actual_cost?: number | null
          asset_id?: string | null
          code?: string
          component_name?: string | null
          created_at?: string
          dispatch_photo?: string | null
          dispatch_ref?: string | null
          estimated_cost?: number | null
          expected_back_on?: string
          fault?: string | null
          id?: string
          organization_id?: string
          outcome?: Database["public"]["Enums"]["repair_outcome"] | null
          overdue_notified_at?: string | null
          recorded_by?: string | null
          return_photo?: string | null
          return_remarks?: string | null
          returned_by?: string | null
          returned_on?: string | null
          scope?: Database["public"]["Enums"]["repair_scope"]
          sent_by?: Database["public"]["Enums"]["repair_sent_by"]
          sent_on?: string
          status?: Database["public"]["Enums"]["repair_status"]
          updated_at?: string
          vendor_id?: string
          vendor_ref?: string | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outside_repairs_organization_id_asset_id_fkey"
            columns: ["organization_id", "asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "outside_repairs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outside_repairs_organization_id_vendor_id_fkey"
            columns: ["organization_id", "vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "outside_repairs_organization_id_work_order_id_fkey"
            columns: ["organization_id", "work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "outside_repairs_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outside_repairs_returned_by_fkey"
            columns: ["returned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          created_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_admins_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_admins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      po_items: {
        Row: {
          description: string
          id: string
          line_no: number
          line_total: number
          organization_id: string
          po_id: string
          quantity: number
          received_quantity: number
          requisition_item_id: string | null
          specs: string | null
          tax_percent: number
          unit: string
          unit_price: number
        }
        Insert: {
          description: string
          id?: string
          line_no: number
          line_total?: number
          organization_id: string
          po_id: string
          quantity: number
          received_quantity?: number
          requisition_item_id?: string | null
          specs?: string | null
          tax_percent?: number
          unit: string
          unit_price: number
        }
        Update: {
          description?: string
          id?: string
          line_no?: number
          line_total?: number
          organization_id?: string
          po_id?: string
          quantity?: number
          received_quantity?: number
          requisition_item_id?: string | null
          specs?: string | null
          tax_percent?: number
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "po_items_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_files: {
        Row: {
          content_type: string
          created_at: string
          entity_id: string
          entity_table: string
          file_name: string
          id: string
          kind: string
          organization_id: string
          path: string
          removed_at: string | null
          removed_by: string | null
          size_bytes: number
          uploaded_by: string | null
        }
        Insert: {
          content_type: string
          created_at?: string
          entity_id: string
          entity_table: string
          file_name: string
          id?: string
          kind: string
          organization_id: string
          path: string
          removed_at?: string | null
          removed_by?: string | null
          size_bytes: number
          uploaded_by?: string | null
        }
        Update: {
          content_type?: string
          created_at?: string
          entity_id?: string
          entity_table?: string
          file_name?: string
          id?: string
          kind?: string
          organization_id?: string
          path?: string
          removed_at?: string | null
          removed_by?: string | null
          size_bytes?: number
          uploaded_by?: string | null
        }
        Relationships: [
        ]
      }
      procurement_settings: {
        Row: {
          delivery_phone: string | null
          gst_no: string | null
          invoice_to_address: string | null
          org_address: string | null
          amount_includes_tax: boolean
          approval_reminder_days: number
          id: string
          min_quotes: number
          number_prefixes: Json
          one_approval_per_person: boolean
          organization_id: string
          po_copy_user_ids: string[]
          updated_at: string
          po_delivery_address: string | null
          po_terms: string | null
          po_number_ending: string | null
        }
        Insert: {
          delivery_phone?: string | null
          gst_no?: string | null
          invoice_to_address?: string | null
          org_address?: string | null
          amount_includes_tax?: boolean
          approval_reminder_days?: number
          id?: string
          min_quotes?: number
          number_prefixes?: Json
          one_approval_per_person?: boolean
          organization_id: string
          po_copy_user_ids?: string[]
          updated_at?: string
          po_delivery_address?: string | null
          po_terms?: string | null
          po_number_ending?: string | null
        }
        Update: {
          delivery_phone?: string | null
          gst_no?: string | null
          invoice_to_address?: string | null
          org_address?: string | null
          amount_includes_tax?: boolean
          approval_reminder_days?: number
          id?: string
          min_quotes?: number
          number_prefixes?: Json
          one_approval_per_person?: boolean
          organization_id?: string
          po_copy_user_ids?: string[]
          updated_at?: string
          po_delivery_address?: string | null
          po_terms?: string | null
          po_number_ending?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "procurement_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          first_signed_in_at: string | null
          full_name: string | null
          id: string
          is_support: boolean | null
          must_set_password: boolean
          phone: string | null
          temp_password_until: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          first_signed_in_at?: string | null
          full_name?: string | null
          id: string
          is_support?: boolean | null
          must_set_password?: boolean
          phone?: string | null
          temp_password_until?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          first_signed_in_at?: string | null
          full_name?: string | null
          id?: string
          is_support?: boolean | null
          must_set_password?: boolean
          phone?: string | null
          temp_password_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_config: {
        Row: {
          created_at: string
          functions_url: string | null
          id: boolean
          subject: string | null
          vapid_private_jwk: Json
          vapid_public_key: string
        }
        Insert: {
          created_at?: string
          functions_url?: string | null
          id?: boolean
          subject?: string | null
          vapid_private_jwk: Json
          vapid_public_key: string
        }
        Update: {
          created_at?: string
          functions_url?: string | null
          id?: boolean
          subject?: string | null
          vapid_private_jwk?: Json
          vapid_public_key?: string
        }
        Relationships: [
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          failure_count: number
          id: string
          last_success_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          failure_count?: number
          id?: string
          last_success_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          failure_count?: number
          id?: string
          last_success_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          evaluation_asked_at: string | null
          evaluation_reminded_on: string | null
          checklist: Json
          delivery_method: string | null
          delivery_terms: string | null
          payment_mode: string | null
          payment_notes: string | null
          payment_terms: string | null
          acknowledged_on: string | null
          acknowledgement_recorded_by: string | null
          acknowledgement_ref: string | null
          cancelled_at: string | null
          cancelled_reason: string | null
          code: string
          created_at: string
          created_by: string | null
          deliver_by: string | null
          delivery_reminded_on: string | null
          expected_on: string | null
          delivery_address: string | null
          id: string
          issued_at: string | null
          issued_by: string | null
          notes: string | null
          organization_id: string
          quotation_id: string
          requisition_id: string
          round: number
          sent_to: string | null
          status: Database['public']['Enums']['po_status']
          subtotal: number
          tax: number
          terms: string | null
          total: number
          updated_at: string
          vendor_id: string
        }
        Insert: {
          checklist?: Json
          delivery_method?: string | null
          delivery_terms?: string | null
          payment_mode?: string | null
          payment_notes?: string | null
          payment_terms?: string | null
          acknowledged_on?: string | null
          acknowledgement_recorded_by?: string | null
          acknowledgement_ref?: string | null
          cancelled_at?: string | null
          cancelled_reason?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          deliver_by?: string | null
          delivery_reminded_on?: string | null
          expected_on?: string | null
          delivery_address?: string | null
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          notes?: string | null
          organization_id: string
          quotation_id: string
          requisition_id: string
          round?: number
          sent_to?: string | null
          status?: Database['public']['Enums']['po_status']
          subtotal?: number
          tax?: number
          terms?: string | null
          total?: number
          updated_at?: string
          vendor_id: string
        }
        Update: {
          checklist?: Json
          delivery_method?: string | null
          delivery_terms?: string | null
          payment_mode?: string | null
          payment_notes?: string | null
          payment_terms?: string | null
          acknowledged_on?: string | null
          acknowledgement_recorded_by?: string | null
          acknowledgement_ref?: string | null
          cancelled_at?: string | null
          cancelled_reason?: string | null
          code?: string
          created_at?: string
          created_by?: string | null
          deliver_by?: string | null
          delivery_reminded_on?: string | null
          expected_on?: string | null
          delivery_address?: string | null
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          notes?: string | null
          organization_id?: string
          quotation_id?: string
          requisition_id?: string
          round?: number
          sent_to?: string | null
          status?: Database['public']['Enums']['po_status']
          subtotal?: number
          tax?: number
          terms?: string | null
          total?: number
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      quotation_items: {
        Row: {
          id: string
          line_total: number
          organization_id: string
          quantity: number
          quotation_id: string
          requisition_item_id: string
          tax_percent: number
          unit_price: number
        }
        Insert: {
          id?: string
          line_total?: number
          organization_id: string
          quantity: number
          quotation_id: string
          requisition_item_id: string
          tax_percent?: number
          unit_price: number
        }
        Update: {
          id?: string
          line_total?: number
          organization_id?: string
          quantity?: number
          quotation_id?: string
          requisition_item_id?: string
          tax_percent?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_requisition_item_id_fkey"
            columns: ["requisition_item_id"]
            isOneToOne: false
            referencedRelation: "requisition_items"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          delivery_days: number | null
          id: string
          matches_spec: boolean
          notes: string | null
          organization_id: string
          quoted_on: string | null
          requisition_id: string
          status: string
          subtotal: number
          tax: number
          terms: string | null
          total: number
          updated_at: string
          valid_until: string | null
          vendor_id: string
          vendor_ref: string | null
          withdrawn_reason: string | null
        }
        Insert: {
          code?: string
          created_at?: string
          created_by?: string | null
          delivery_days?: number | null
          id?: string
          matches_spec?: boolean
          notes?: string | null
          organization_id: string
          quoted_on?: string | null
          requisition_id: string
          status?: string
          subtotal?: number
          tax?: number
          terms?: string | null
          total?: number
          updated_at?: string
          valid_until?: string | null
          vendor_id: string
          vendor_ref?: string | null
          withdrawn_reason?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          delivery_days?: number | null
          id?: string
          matches_spec?: boolean
          notes?: string | null
          organization_id?: string
          quoted_on?: string | null
          requisition_id?: string
          status?: string
          subtotal?: number
          tax?: number
          terms?: string | null
          total?: number
          updated_at?: string
          valid_until?: string | null
          vendor_id?: string
          vendor_ref?: string | null
          withdrawn_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotations_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      requisition_items: {
        Row: {
          item_type: string
          room_id: string | null
          created_at: string
          description: string
          est_unit_cost: number
          id: string
          issued_qty: number
          line_no: number
          organization_id: string
          quantity: number
          requisition_id: string
          spare_id: string | null
          specs: string | null
          unit: string
        }
        Insert: {
          item_type?: string
          room_id?: string | null
          created_at?: string
          description: string
          est_unit_cost?: number
          id?: string
          issued_qty?: number
          line_no: number
          organization_id: string
          quantity: number
          requisition_id: string
          spare_id?: string | null
          specs?: string | null
          unit?: string
        }
        Update: {
          item_type?: string
          room_id?: string | null
          created_at?: string
          description?: string
          est_unit_cost?: number
          id?: string
          issued_qty?: number
          line_no?: number
          organization_id?: string
          quantity?: number
          requisition_id?: string
          spare_id?: string | null
          specs?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "requisition_items_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      requisition_issue_items: {
        Row: {
          asset_ids: string[]
          id: string
          issue_id: string
          organization_id: string
          quantity: number
          requisition_item_id: string
          spare_id: string | null
        }
        Insert: {
          asset_ids?: string[]
          id?: string
          issue_id: string
          organization_id: string
          quantity: number
          requisition_item_id: string
          spare_id?: string | null
        }
        Update: {
          asset_ids?: string[]
          id?: string
          issue_id?: string
          organization_id?: string
          quantity?: number
          requisition_item_id?: string
          spare_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requisition_issue_items_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "requisition_issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_issue_items_requisition_item_id_fkey"
            columns: ["requisition_item_id"]
            isOneToOne: false
            referencedRelation: "requisition_items"
            referencedColumns: ["id"]
          },
        ]
      }
      po_checklist_items: {
        Row: {
          active: boolean
          created_at: string
          default_on: boolean
          heading: string
          id: string
          kind: string
          label: string
          organization_id: string
          position: number
        }
        Insert: {
          active?: boolean
          created_at?: string
          default_on?: boolean
          heading: string
          id?: string
          kind: string
          label: string
          organization_id: string
          position?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          default_on?: boolean
          heading?: string
          id?: string
          kind?: string
          label?: string
          organization_id?: string
          position?: number
        }
        Relationships: []
      }
      po_term_templates: {
        Row: {
          active: boolean
          body: string
          created_at: string
          id: string
          is_default: boolean
          name: string
          organization_id: string
          section: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          body: string
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          organization_id: string
          section: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          body?: string
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
          section?: string
          updated_at?: string
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          actor_id: string | null
          amount: number | null
          at: string
          id: string
          kind: string
          organization_id: string
          payment_request_id: string
          summary: string
        }
        Insert: {
          actor_id?: string | null
          amount?: number | null
          at?: string
          id?: string
          kind: string
          organization_id: string
          payment_request_id: string
          summary: string
        }
        Update: {
          actor_id?: string | null
          amount?: number | null
          at?: string
          id?: string
          kind?: string
          organization_id?: string
          payment_request_id?: string
          summary?: string
        }
        Relationships: []
      }
      payment_plan_templates: {
        Row: {
          active: boolean
          created_at: string
          id: string
          is_default: boolean
          name: string
          organization_id: string
          parts: Json
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          organization_id: string
          parts: Json
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          organization_id?: string
          parts?: Json
          updated_at?: string
        }
        Relationships: []
      }
      payment_requests: {
        Row: {
          amount: number
          approved_at: string | null
          closed_at: string | null
          closed_reason: string | null
          code: string
          created_at: string
          id: string
          invoice_date: string | null
          invoice_no: string | null
          organization_id: string
          part_id: string
          po_id: string
          remarks: string | null
          reminded_on: string | null
          requested_at: string
          requested_by: string | null
          round: number
          status: string
          updated_at: string
        }
        Insert: {
          amount: number
          approved_at?: string | null
          closed_at?: string | null
          closed_reason?: string | null
          code?: string
          created_at?: string
          id?: string
          invoice_date?: string | null
          invoice_no?: string | null
          organization_id: string
          part_id: string
          po_id: string
          remarks?: string | null
          reminded_on?: string | null
          requested_at?: string
          requested_by?: string | null
          round?: number
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          approved_at?: string | null
          closed_at?: string | null
          closed_reason?: string | null
          code?: string
          created_at?: string
          id?: string
          invoice_date?: string | null
          invoice_no?: string | null
          organization_id?: string
          part_id?: string
          po_id?: string
          remarks?: string | null
          reminded_on?: string | null
          requested_at?: string
          requested_by?: string | null
          round?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      po_document_checks: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          heading: string
          id: string
          label: string
          note: string | null
          organization_id: string
          po_id: string
          position: number
          status: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          heading: string
          id?: string
          label: string
          note?: string | null
          organization_id: string
          po_id: string
          position: number
          status?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          heading?: string
          id?: string
          label?: string
          note?: string | null
          organization_id?: string
          po_id?: string
          position?: number
          status?: string
        }
        Relationships: []
      }
      po_payment_parts: {
        Row: {
          amount: number
          created_at: string
          days_after: number
          due: string
          due_date: string | null
          id: string
          label: string
          organization_id: string
          percent: number
          po_id: string
          position: number
          reminded_on: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          days_after?: number
          due: string
          due_date?: string | null
          id?: string
          label: string
          organization_id: string
          percent: number
          po_id: string
          position: number
          reminded_on?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          days_after?: number
          due?: string
          due_date?: string | null
          id?: string
          label?: string
          organization_id?: string
          percent?: number
          po_id?: string
          position?: number
          reminded_on?: string | null
        }
        Relationships: []
      }
      po_payments: {
        Row: {
          created_at: string
          gross: number
          id: string
          kind: string
          mode: string | null
          net: number
          organization_id: string
          paid_on: string
          payment_request_id: string
          recorded_by: string | null
          reference: string | null
          remarks: string | null
          reverses_id: string | null
          tds: number
        }
        Insert: {
          created_at?: string
          gross: number
          id?: string
          kind?: string
          mode?: string | null
          organization_id: string
          paid_on: string
          payment_request_id: string
          recorded_by?: string | null
          reference?: string | null
          remarks?: string | null
          reverses_id?: string | null
          tds?: number
        }
        Update: {
          created_at?: string
          gross?: number
          id?: string
          kind?: string
          mode?: string | null
          organization_id?: string
          paid_on?: string
          payment_request_id?: string
          recorded_by?: string | null
          reference?: string | null
          remarks?: string | null
          reverses_id?: string | null
          tds?: number
        }
        Relationships: []
      }
      po_vendor_updates: {
        Row: {
          at: string
          created_by: string | null
          id: string
          kind: string
          new_date: string | null
          note: string | null
          organization_id: string
          po_id: string
          ref: string | null
        }
        Insert: {
          at?: string
          created_by?: string | null
          id?: string
          kind: string
          new_date?: string | null
          note?: string | null
          organization_id: string
          po_id: string
          ref?: string | null
        }
        Update: {
          at?: string
          created_by?: string | null
          id?: string
          kind?: string
          new_date?: string | null
          note?: string | null
          organization_id?: string
          po_id?: string
          ref?: string | null
        }
        Relationships: []
      }
      vendor_bank_details: {
        Row: {
          account_name: string | null
          account_number: string | null
          account_type: string | null
          bank_name: string | null
          branch: string | null
          details: string | null
          id: string
          ifsc: string | null
          organization_id: string
          updated_at: string
          upi_id: string | null
          vendor_id: string
        }
        Insert: {
          account_name?: string | null
          account_number?: string | null
          account_type?: string | null
          bank_name?: string | null
          branch?: string | null
          details?: string | null
          id?: string
          ifsc?: string | null
          organization_id: string
          updated_at?: string
          upi_id?: string | null
          vendor_id: string
        }
        Update: {
          account_name?: string | null
          account_number?: string | null
          account_type?: string | null
          bank_name?: string | null
          branch?: string | null
          details?: string | null
          id?: string
          ifsc?: string | null
          organization_id?: string
          updated_at?: string
          upi_id?: string | null
          vendor_id?: string
        }
        Relationships: []
      }
      vendor_evaluations: {
        Row: {
          average: number
          compliance: number
          corrected_at: string | null
          corrected_by: string | null
          delivery: number
          evaluated_at: string
          evaluated_by: string | null
          id: string
          organization_id: string
          past_performance: number | null
          po_id: string
          price: number
          quality: number
          remarks: string
          support: number
          vendor_id: string
        }
        Insert: {
          compliance: number
          corrected_at?: string | null
          corrected_by?: string | null
          delivery: number
          evaluated_at?: string
          evaluated_by?: string | null
          id?: string
          organization_id: string
          past_performance: number | null
          po_id: string
          price: number
          quality: number
          remarks: string
          support: number
          vendor_id: string
        }
        Update: {
          compliance?: number
          corrected_at?: string | null
          corrected_by?: string | null
          delivery?: number
          evaluated_at?: string
          evaluated_by?: string | null
          id?: string
          organization_id?: string
          past_performance?: number | null
          po_id?: string
          price?: number
          quality?: number
          remarks?: string
          support?: number
          vendor_id?: string
        }
        Relationships: []
      }
      service_checks: {
        Row: {
          answered_at: string | null
          answered_by: string | null
          asked_at: string
          asked_by: string | null
          id: string
          organization_id: string
          po_id: string
          rating: number | null
          remarks: string | null
          requisition_id: string
          status: string
        }
        Insert: {
          answered_at?: string | null
          answered_by?: string | null
          asked_at?: string
          asked_by?: string | null
          id?: string
          organization_id: string
          po_id: string
          rating?: number | null
          remarks?: string | null
          requisition_id: string
          status?: string
        }
        Update: {
          answered_at?: string | null
          answered_by?: string | null
          asked_at?: string
          asked_by?: string | null
          id?: string
          organization_id?: string
          po_id?: string
          rating?: number | null
          remarks?: string | null
          requisition_id?: string
          status?: string
        }
        Relationships: []
      }
      issued_units: {
        Row: {
          asset_id: string | null
          created_at: string
          id: string
          issue_item_id: string
          organization_id: string
          registered_at: string | null
          registered_by: string | null
          reminded_on: string | null
          requester_id: string | null
          requisition_id: string
          requisition_item_id: string
          spare_id: string
        }
        Insert: {
          asset_id?: string | null
          created_at?: string
          id?: string
          issue_item_id: string
          organization_id: string
          registered_at?: string | null
          registered_by?: string | null
          reminded_on?: string | null
          requester_id?: string | null
          requisition_id: string
          requisition_item_id: string
          spare_id: string
        }
        Update: {
          asset_id?: string | null
          created_at?: string
          id?: string
          issue_item_id?: string
          organization_id?: string
          registered_at?: string | null
          registered_by?: string | null
          reminded_on?: string | null
          requester_id?: string | null
          requisition_id?: string
          requisition_item_id?: string
          spare_id?: string
        }
        Relationships: []
      }
      requisition_events: {
        Row: {
          actor_id: string | null
          amount: number | null
          at: string
          id: string
          kind: string
          organization_id: string
          ref_id: string | null
          ref_table: string | null
          requisition_id: string
          summary: string
        }
        Insert: {
          actor_id?: string | null
          amount?: number | null
          at?: string
          id?: string
          kind: string
          organization_id: string
          ref_id?: string | null
          ref_table?: string | null
          requisition_id: string
          summary: string
        }
        Update: {
          actor_id?: string | null
          amount?: number | null
          at?: string
          id?: string
          kind?: string
          organization_id?: string
          ref_id?: string | null
          ref_table?: string | null
          requisition_id?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "requisition_events_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      requisition_issues: {
        Row: {
          code: string
          id: string
          issued_at: string
          issued_by: string | null
          note: string | null
          organization_id: string
          requisition_id: string
        }
        Insert: {
          code?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          note?: string | null
          organization_id: string
          requisition_id: string
        }
        Update: {
          code?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          note?: string | null
          organization_id?: string
          requisition_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "requisition_issues_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
        ]
      }
      requisitions: {
        Row: {
          kind: string
          closed_at: string | null
          closed_reason: string | null
          code: string
          created_at: string
          department_id: string
          estimated_total: number
          id: string
          justification: string | null
          need_approved_at: string | null
          needed_by: string | null
          organization_id: string
          requester_id: string | null
          round: number
          source: string
          source_id: string | null
          status: Database['public']['Enums']['requisition_status']
          submitted_at: string | null
          title: string
          updated_at: string
          urgent: boolean
          chosen_at: string | null
          chosen_by: string | null
          chosen_quotation_id: string | null
          chosen_reason: string | null
          urgent_basis: string | null
          urgent_impact: string | null
        }
        Insert: {
          kind?: string
          closed_at?: string | null
          closed_reason?: string | null
          code?: string
          created_at?: string
          department_id: string
          estimated_total?: number
          id?: string
          justification?: string | null
          need_approved_at?: string | null
          needed_by?: string | null
          organization_id: string
          requester_id?: string | null
          round?: number
          source?: string
          source_id?: string | null
          status?: Database['public']['Enums']['requisition_status']
          submitted_at?: string | null
          title: string
          updated_at?: string
          urgent?: boolean
          chosen_at?: string | null
          chosen_by?: string | null
          chosen_quotation_id?: string | null
          chosen_reason?: string | null
          urgent_basis?: string | null
          urgent_impact?: string | null
        }
        Update: {
          kind?: string
          closed_at?: string | null
          closed_reason?: string | null
          code?: string
          created_at?: string
          department_id?: string
          estimated_total?: number
          id?: string
          justification?: string | null
          need_approved_at?: string | null
          needed_by?: string | null
          organization_id?: string
          requester_id?: string | null
          round?: number
          source?: string
          source_id?: string | null
          status?: Database['public']['Enums']['requisition_status']
          submitted_at?: string | null
          title?: string
          updated_at?: string
          urgent?: boolean
          chosen_at?: string | null
          chosen_by?: string | null
          chosen_quotation_id?: string | null
          chosen_reason?: string | null
          urgent_basis?: string | null
          urgent_impact?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requisitions_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      reservations: {
        Row: {
          booked_by: string | null
          booked_for: string | null
          booked_on: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          department_id: string | null
          group_id: string
          id: string
          organization_id: string
          purpose: string
          room_id: string
          slot_hour: number
          status: Database["public"]["Enums"]["reservation_status"]
          updated_at: string
        }
        Insert: {
          booked_by?: string | null
          booked_for?: string | null
          booked_on: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          code?: string
          created_at?: string
          department_id?: string | null
          group_id?: string
          id?: string
          organization_id: string
          purpose: string
          room_id: string
          slot_hour: number
          status?: Database["public"]["Enums"]["reservation_status"]
          updated_at?: string
        }
        Update: {
          booked_by?: string | null
          booked_for?: string | null
          booked_on?: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          code?: string
          created_at?: string
          department_id?: string | null
          group_id?: string
          id?: string
          organization_id?: string
          purpose?: string
          room_id?: string
          slot_hour?: number
          status?: Database["public"]["Enums"]["reservation_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_organization_id_department_id_fkey"
            columns: ["organization_id", "department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "reservations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_organization_id_room_id_fkey"
            columns: ["organization_id", "room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "reservations_booked_by_fkey"
            columns: ["booked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      room_access_logs: {
        Row: {
          checked_in_at: string
          checked_out_at: string | null
          code: string
          forced: boolean
          guest_email: string | null
          id: string
          note: string | null
          organization_id: string
          purpose: string
          room_id: string
          user_id: string | null
          user_name: string
          user_role: Database["public"]["Enums"]["app_role"] | null
        }
        Insert: {
          checked_in_at?: string
          checked_out_at?: string | null
          code: string
          forced?: boolean
          guest_email?: string | null
          id?: string
          note?: string | null
          organization_id: string
          purpose: string
          room_id: string
          user_id?: string | null
          user_name: string
          user_role?: Database["public"]["Enums"]["app_role"] | null
        }
        Update: {
          checked_in_at?: string
          checked_out_at?: string | null
          code?: string
          forced?: boolean
          guest_email?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          purpose?: string
          room_id?: string
          user_id?: string | null
          user_name?: string
          user_role?: Database["public"]["Enums"]["app_role"] | null
        }
        Relationships: [
          {
            foreignKeyName: "room_access_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_access_logs_organization_id_room_id_fkey"
            columns: ["organization_id", "room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "room_access_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      room_types: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_types_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          area_sqft: number | null
          building_id: string
          code: string
          created_at: string
          floor: string | null
          id: string
          is_reservable: boolean
          last_printed_at: string | null
          name: string
          organization_id: string
          qr_key: string
          room_type_id: string | null
          status: Database["public"]["Enums"]["room_status"]
          updated_at: string
        }
        Insert: {
          area_sqft?: number | null
          building_id: string
          code?: string
          created_at?: string
          floor?: string | null
          id?: string
          is_reservable?: boolean
          last_printed_at?: string | null
          name: string
          organization_id: string
          qr_key?: string
          room_type_id?: string | null
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Update: {
          area_sqft?: number | null
          building_id?: string
          code?: string
          created_at?: string
          floor?: string | null
          id?: string
          is_reservable?: boolean
          last_printed_at?: string | null
          name?: string
          organization_id?: string
          qr_key?: string
          room_type_id?: string | null
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_organization_id_building_id_fkey"
            columns: ["organization_id", "building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "rooms_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_organization_id_room_type_id_fkey"
            columns: ["organization_id", "room_type_id"]
            isOneToOne: false
            referencedRelation: "room_types"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      schedules: {
        Row: {
          asset_id: string
          created_at: string
          created_by: string | null
          end_reason: string | null
          ended_at: string | null
          first_due_on: string
          id: string
          kind: Database["public"]["Enums"]["checklist_kind"]
          organization_id: string
          priority: Database["public"]["Enums"]["sla_priority"]
          template_id: string | null
        }
        Insert: {
          asset_id: string
          created_at?: string
          created_by?: string | null
          end_reason?: string | null
          ended_at?: string | null
          first_due_on: string
          id?: string
          kind?: Database["public"]["Enums"]["checklist_kind"]
          organization_id: string
          priority?: Database["public"]["Enums"]["sla_priority"]
          template_id?: string | null
        }
        Update: {
          asset_id?: string
          created_at?: string
          created_by?: string | null
          end_reason?: string | null
          ended_at?: string | null
          first_due_on?: string
          id?: string
          kind?: Database["public"]["Enums"]["checklist_kind"]
          organization_id?: string
          priority?: Database["public"]["Enums"]["sla_priority"]
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_organization_id_asset_id_fkey"
            columns: ["organization_id", "asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "schedules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_organization_id_template_id_fkey"
            columns: ["organization_id", "template_id"]
            isOneToOne: false
            referencedRelation: "checklist_templates"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      service_requests: {
        Row: {
          asset_id: string | null
          close_reason: string | null
          closed_at: string | null
          closed_by: string | null
          code: string
          created_at: string
          description: string
          due_at: string
          id: string
          kind: Database["public"]["Enums"]["request_kind"]
          organization_id: string
          photo_paths: string[]
          priority: Database["public"]["Enums"]["sla_priority"]
          priority_locked: boolean
          requested_by: string | null
          requester_email: string | null
          requester_name: string
          requester_phone: string | null
          requester_role: Database["public"]["Enums"]["app_role"] | null
          resolved_at: string | null
          room_id: string
          sla_hours: number
          status: Database["public"]["Enums"]["request_status"]
          title: string
          updated_at: string
          work_order_id: string | null
        }
        Insert: {
          asset_id?: string | null
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          code?: string
          created_at?: string
          description: string
          due_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["request_kind"]
          organization_id: string
          photo_paths?: string[]
          priority?: Database["public"]["Enums"]["sla_priority"]
          priority_locked?: boolean
          requested_by?: string | null
          requester_email?: string | null
          requester_name?: string
          requester_phone?: string | null
          requester_role?: Database["public"]["Enums"]["app_role"] | null
          resolved_at?: string | null
          room_id: string
          sla_hours?: number
          status?: Database["public"]["Enums"]["request_status"]
          title?: string
          updated_at?: string
          work_order_id?: string | null
        }
        Update: {
          asset_id?: string | null
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          code?: string
          created_at?: string
          description?: string
          due_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["request_kind"]
          organization_id?: string
          photo_paths?: string[]
          priority?: Database["public"]["Enums"]["sla_priority"]
          priority_locked?: boolean
          requested_by?: string | null
          requester_email?: string | null
          requester_name?: string
          requester_phone?: string | null
          requester_role?: Database["public"]["Enums"]["app_role"] | null
          resolved_at?: string | null
          room_id?: string
          sla_hours?: number
          status?: Database["public"]["Enums"]["request_status"]
          title?: string
          updated_at?: string
          work_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_requests_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_requests_organization_id_asset_id_fkey"
            columns: ["organization_id", "asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "service_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_requests_organization_id_room_id_fkey"
            columns: ["organization_id", "room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "service_requests_organization_id_work_order_id_fkey"
            columns: ["organization_id", "work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "service_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      spares: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          handling_note: string | null
          id: string
          manufacturer: string | null
          min_stock: number | null
          model: string | null
          name: string
          notes: string | null
          organization_id: string
          part_no: string | null
          purchase_date: string | null
          quantity: number
          room_id: string | null
          serial_no: string | null
          spec_values: Json
          storage_note: string | null
          sub_category_id: string
          unit_cost: number | null
          updated_at: string
          vendor_id: string | null
          warranty_till: string | null
        }
        Insert: {
          code?: string
          created_at?: string
          created_by?: string | null
          handling_note?: string | null
          id?: string
          manufacturer?: string | null
          min_stock?: number | null
          model?: string | null
          name: string
          notes?: string | null
          organization_id: string
          part_no?: string | null
          purchase_date?: string | null
          quantity?: number
          room_id?: string | null
          serial_no?: string | null
          spec_values?: Json
          storage_note?: string | null
          sub_category_id: string
          unit_cost?: number | null
          updated_at?: string
          vendor_id?: string | null
          warranty_till?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          handling_note?: string | null
          id?: string
          manufacturer?: string | null
          min_stock?: number | null
          model?: string | null
          name?: string
          notes?: string | null
          organization_id?: string
          part_no?: string | null
          purchase_date?: string | null
          quantity?: number
          room_id?: string | null
          serial_no?: string | null
          spec_values?: Json
          storage_note?: string | null
          sub_category_id?: string
          unit_cost?: number | null
          updated_at?: string
          vendor_id?: string | null
          warranty_till?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "spares_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spares_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spares_organization_id_room_id_fkey"
            columns: ["organization_id", "room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "spares_organization_id_sub_category_id_fkey"
            columns: ["organization_id", "sub_category_id"]
            isOneToOne: false
            referencedRelation: "sub_categories"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "spares_organization_id_vendor_id_fkey"
            columns: ["organization_id", "vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          asset_id: string | null
          balance_after: number
          change: number
          counted: number | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          organization_id: string
          reason: Database["public"]["Enums"]["stock_reason"]
          spare_id: string
        }
        Insert: {
          asset_id?: string | null
          balance_after?: number
          change?: number
          counted?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          organization_id: string
          reason: Database["public"]["Enums"]["stock_reason"]
          spare_id: string
        }
        Update: {
          asset_id?: string | null
          balance_after?: number
          change?: number
          counted?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          reason?: Database["public"]["Enums"]["stock_reason"]
          spare_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_asset_id_fkey"
            columns: ["organization_id", "asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_spare_id_fkey"
            columns: ["organization_id", "spare_id"]
            isOneToOne: false
            referencedRelation: "spares"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      sub_categories: {
        Row: {
          asset_fields: Json
          category_id: string
          code: string
          created_at: string
          description: string | null
          id: string
          name: string
          organization_id: string
          sla_priority: Database["public"]["Enums"]["sla_priority"] | null
          template_ids: string[]
          updated_at: string
        }
        Insert: {
          asset_fields?: Json
          category_id: string
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          organization_id: string
          sla_priority?: Database["public"]["Enums"]["sla_priority"] | null
          template_ids?: string[]
          updated_at?: string
        }
        Update: {
          asset_fields?: Json
          category_id?: string
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          sla_priority?: Database["public"]["Enums"]["sla_priority"] | null
          template_ids?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_categories_organization_id_category_id_fkey"
            columns: ["organization_id", "category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sub_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          alt_phone: string | null
          bank_details: string | null
          gstin: string | null
          address: string | null
          category_ids: string[]
          code: string
          contact_person: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          organization_id: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          alt_phone?: string | null
          bank_details?: string | null
          gstin?: string | null
          address?: string | null
          category_ids?: string[]
          code?: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          organization_id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          alt_phone?: string | null
          bank_details?: string | null
          gstin?: string | null
          address?: string | null
          category_ids?: string[]
          code?: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          organization_id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      work_orders: {
        Row: {
          asset_id: string | null
          assigned_at: string | null
          assigned_to: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          checklist: Json
          checklist_responses: Json
          code: string | null
          completed_at: string | null
          completion_photo: string | null
          created_at: string
          created_by: string | null
          diagnosis: string | null
          done_by: Database["public"]["Enums"]["done_by"]
          due_on: string
          id: string
          instructions: string | null
          issue_logged: string | null
          kind: Database["public"]["Enums"]["work_kind"]
          organization_id: string
          parts_used: Json
          priority: Database["public"]["Enums"]["sla_priority"]
          repeats: Database["public"]["Enums"]["repeat_interval"] | null
          room_id: string | null
          solution: string | null
          source: Database["public"]["Enums"]["work_source"]
          source_id: string | null
          start_photo: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["work_status"]
          technician_remarks: string | null
          template_id: string | null
          template_version: number | null
          title: string
          updated_at: string
          vendor_cost: number | null
          vendor_id: string | null
          vendor_job_sheet: string | null
          vendor_remarks: string | null
          vendor_service_on: string | null
          vendor_tech_name: string | null
          vendor_tech_phone: string | null
          vendor_ticket_no: string | null
        }
        Insert: {
          asset_id?: string | null
          assigned_at?: string | null
          assigned_to?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          checklist?: Json
          checklist_responses?: Json
          code?: string | null
          completed_at?: string | null
          completion_photo?: string | null
          created_at?: string
          created_by?: string | null
          diagnosis?: string | null
          done_by?: Database["public"]["Enums"]["done_by"]
          due_on: string
          id?: string
          instructions?: string | null
          issue_logged?: string | null
          kind: Database["public"]["Enums"]["work_kind"]
          organization_id: string
          parts_used?: Json
          priority?: Database["public"]["Enums"]["sla_priority"]
          repeats?: Database["public"]["Enums"]["repeat_interval"] | null
          room_id?: string | null
          solution?: string | null
          source?: Database["public"]["Enums"]["work_source"]
          source_id?: string | null
          start_photo?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["work_status"]
          technician_remarks?: string | null
          template_id?: string | null
          template_version?: number | null
          title: string
          updated_at?: string
          vendor_cost?: number | null
          vendor_id?: string | null
          vendor_job_sheet?: string | null
          vendor_remarks?: string | null
          vendor_service_on?: string | null
          vendor_tech_name?: string | null
          vendor_tech_phone?: string | null
          vendor_ticket_no?: string | null
        }
        Update: {
          asset_id?: string | null
          assigned_at?: string | null
          assigned_to?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          checklist?: Json
          checklist_responses?: Json
          code?: string | null
          completed_at?: string | null
          completion_photo?: string | null
          created_at?: string
          created_by?: string | null
          diagnosis?: string | null
          done_by?: Database["public"]["Enums"]["done_by"]
          due_on?: string
          id?: string
          instructions?: string | null
          issue_logged?: string | null
          kind?: Database["public"]["Enums"]["work_kind"]
          organization_id?: string
          parts_used?: Json
          priority?: Database["public"]["Enums"]["sla_priority"]
          repeats?: Database["public"]["Enums"]["repeat_interval"] | null
          room_id?: string | null
          solution?: string | null
          source?: Database["public"]["Enums"]["work_source"]
          source_id?: string | null
          start_photo?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["work_status"]
          technician_remarks?: string | null
          template_id?: string | null
          template_version?: number | null
          title?: string
          updated_at?: string
          vendor_cost?: number | null
          vendor_id?: string | null
          vendor_job_sheet?: string | null
          vendor_remarks?: string | null
          vendor_service_on?: string | null
          vendor_tech_name?: string | null
          vendor_tech_phone?: string | null
          vendor_ticket_no?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "work_orders_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_organization_id_asset_id_fkey"
            columns: ["organization_id", "asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "work_orders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_organization_id_room_id_fkey"
            columns: ["organization_id", "room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "work_orders_organization_id_template_id_fkey"
            columns: ["organization_id", "template_id"]
            isOneToOne: false
            referencedRelation: "checklist_templates"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "work_orders_organization_id_vendor_id_fkey"
            columns: ["organization_id", "vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_receipt_to_inventory: {
        Args: { p_lines: Json; p_org: string; p_receipt: string }
        Returns: number
      }
      procurement_add_category: {
        Args: { p_description: string | null; p_name: string; p_org: string }
        Returns: string
      }
      procurement_add_sub_category: {
        Args: { p_asset_fields: Json; p_category: string; p_description: string | null; p_name: string; p_org: string }
        Returns: string
      }
      procurement_add_vendor: {
        Args: { p_contact: string | null; p_email: string | null; p_name: string; p_org: string; p_phone: string | null }
        Returns: string
      }
      send_quotations_to_hod: {
        Args: { p_org: string; p_req: string }
        Returns: Database['public']['Enums']['requisition_status']
      }
      submit_purchase_order: {
        Args: { p_org: string; p_po: string }
        Returns: Database['public']['Enums']['po_status']
      }
      issue_to_requester: {
        Args: { p_lines: Json; p_note: string | null; p_org: string; p_req: string }
        Returns: Database['public']['Enums']['requisition_status']
      }
      deploy_spare: {
        Args: {
          p_installation_date?: string
          p_name?: string
          p_org: string
          p_room: string
          p_serial_no?: string
          p_spare: string
        }
        Returns: string
      }
      attach_procurement_file: {
        Args: { p_id: string; p_kind: string; p_name: string; p_org: string; p_path: string; p_size: number; p_table: string; p_type: string }
        Returns: string
      }
      cancel_assistant_action: {
        Args: { p_id: string }
        Returns: undefined
      }
      cancel_goods_receipt: {
        Args: { p_id: string; p_org: string; p_reason: string }
        Returns: undefined
      }
      cancel_purchase_order: {
        Args: { p_org: string; p_po: string; p_reason: string }
        Returns: undefined
      }
      cancel_requisition: {
        Args: { p_id: string; p_org: string; p_reason: string | null }
        Returns: undefined
      }
      claim_assistant_action: {
        Args: { p_id: string; p_payload: Json | null }
        Returns: Json
      }
      create_purchase_order: {
        Args: { p_org: string; p_requisition: string }
        Returns: string
      }
      decide_approval: {
        Args: { p_approval: string; p_decision: string; p_org: string; p_remarks: string | null }
        Returns: Database['public']['Enums']['requisition_status']
      }
      amend_need_and_approve: {
        Args: { p_approval: string; p_items: Json; p_org: string; p_reason: string }
        Returns: Database['public']['Enums']['requisition_status']
      }
      choose_quotation: {
        Args: { p_org: string; p_quote: string; p_reason: string }
        Returns: Database['public']['Enums']['requisition_status']
      }
      dismiss_request: {
        Args: { p_org: string; p_reason: string; p_request: string }
        Returns: undefined
      }
      field_add_vendor: {
        Args: { p_contact?: string; p_name: string; p_org: string; p_phone: string }
        Returns: string
      }
      field_attach_request_photos: {
        Args: { p_org: string; p_paths: string[]; p_request: string }
        Returns: undefined
      }
      field_find: {
        Args: { p_kind: string; p_org: string; p_q?: string }
        Returns: { code: string; id: string; name: string; place: string }[]
      }
      field_place: {
        Args: { p_kind: string; p_org: string; p_ref: string }
        Returns: Json
      }
      field_save_inspection: {
        Args: { p_complete?: boolean; p_inspection: string; p_org: string; p_patch: Json }
        Returns: string
      }
      field_save_job: {
        Args: { p_complete?: boolean; p_job: string; p_org: string; p_patch: Json }
        Returns: string
      }
      guest_email_allowed: {
        Args: { p_email: string; p_slug: string }
        Returns: boolean
      }
      guest_join: {
        Args: { p_email: string; p_name: string; p_org: string; p_phone: string }
        Returns: undefined
      }
      link_documents: {
        Args: {
          p_document_ids: string[]
          p_link: boolean
          p_org: string
          p_target: string
          p_target_id: string
        }
        Returns: number
      }
      mark_temp_password: {
        Args: { p_org: string; p_user: string }
        Returns: undefined
      }
      mark_qr_printed: {
        Args: { p_ids: string[]; p_kind: string; p_org: string }
        Returns: number
      }
      issue_purchase_order: {
        Args: { p_org: string; p_po: string; p_sent_to: string }
        Returns: undefined
      }
      link_receipt_asset: {
        Args: { p_asset: string; p_line: string; p_org: string }
        Returns: undefined
      }
      my_org_context: {
        Args: { p_org: string }
        Returns: {
          email: string | null
          full_name: string | null
          modules: Database["public"]["Enums"]["app_module"][]
          must_set_password: boolean
          roles: Database["public"]["Enums"]["app_role"][]
          time_zone: string
        }[]
      }
      my_pending_approvals: {
        Args: { p_org: string }
        Returns: { approval_id: string; entity_table: string; entity_id: string }[]
      }
      org_add_member: {
        Args: {
          p_department?: string
          p_email: string
          p_org: string
          p_roles: Database["public"]["Enums"]["app_role"][]
        }
        Returns: string
      }
      org_approver_map: {
        Args: { p_org: string }
        Returns: {
          approver_role: Database["public"]["Enums"]["app_role"]
          approver_user_id: string
          note: string
          on_behalf_of: string
          user_id: string
        }[]
      }
      org_brand: {
        Args: { org_slug: string }
        Returns: {
          id: string
          logo_mark_url: string
          logo_url: string
          name: string
          short_name: string
          slug: string
        }[]
      }
      org_lookup: {
        Args: { org_slug: string }
        Returns: {
          id: string
          logo_mark_url: string
          logo_url: string
          name: string
          short_name: string
          slug: string
          status: string
        }[]
      }
      password_set: {
        Args: never
        Returns: undefined
      }
      platform_add_member: {
        Args: {
          p_email: string
          p_org: string
          p_roles: Database["public"]["Enums"]["app_role"][]
        }
        Returns: string
      }
      platform_create_organization: {
        Args: {
          p_currency?: string
          p_locale?: string
          p_modules?: Database["public"]["Enums"]["app_module"][]
          p_name: string
          p_short_name: string
          p_slug: string
          p_time_zone?: string
        }
        Returns: string
      }
      platform_grant_support: { Args: { p_org: string }; Returns: undefined }
      platform_member_id: {
        Args: { p_email: string; p_org: string }
        Returns: string
      }
      platform_organizations: {
        Args: { p_org?: string }
        Returns: {
          admin_count: number
          created_at: string
          currency: string
          id: string
          locale: string
          logo_mark_url: string
          logo_url: string
          member_count: number
          modules: Database["public"]["Enums"]["app_module"][]
          my_support_access: boolean
          name: string
          short_name: string
          slug: string
          status: string
          time_zone: string
        }[]
      }
      platform_revoke_support: { Args: { p_org: string }; Returns: undefined }
      platform_set_logo: {
        Args: { p_kind: string; p_org: string; p_url: string }
        Returns: undefined
      }
      platform_set_modules: {
        Args: {
          p_modules: Database["public"]["Enums"]["app_module"][]
          p_org: string
        }
        Returns: undefined
      }
      platform_set_status: {
        Args: { p_org: string; p_status: string }
        Returns: undefined
      }
      platform_update_organization: {
        Args: {
          p_currency: string
          p_locale: string
          p_name: string
          p_org: string
          p_short_name: string
          p_time_zone: string
        }
        Returns: undefined
      }
      qr_target: {
        Args: { p_key: string; p_slug: string }
        Returns: {
          code: string
          kind: string
          name: string
        }[]
      }
      cancel_payment_request: {
        Args: { p_org: string; p_reason: string; p_request: string }
        Returns: undefined
      }
      confirm_po_document: {
        Args: { p_check: string; p_note: string | null; p_org: string; p_received: boolean }
        Returns: Database["public"]["Enums"]["requisition_status"]
      }
      po_payment_schedule: {
        Args: { p_org: string; p_po: string }
        Returns: {
          event_on: string | null
          paid: number
          part_id: string
          pay_by: string | null
          requested: number
        }[]
      }
      po_payment_schedules: {
        Args: { p_org: string; p_pos: string[] }
        Returns: {
          amount: number
          days_after: number | null
          due: string
          due_date: string | null
          event_on: string | null
          label: string
          paid: number
          part_id: string
          pay_by: string | null
          percent: number
          po_id: string
          position: number
          requested: number
        }[]
      }
      record_payment: {
        Args: {
          p_gross: number
          p_mode: string
          p_org: string
          p_paid_on: string
          p_reference: string | null
          p_remarks: string | null
          p_request: string
          p_tds: number
        }
        Returns: string
      }
      request_payment: {
        Args: {
          p_amount: number
          p_invoice_date: string | null
          p_invoice_no: string | null
          p_org: string
          p_part: string
          p_po: string
          p_remarks: string | null
        }
        Returns: string
      }
      resubmit_payment: {
        Args: {
          p_amount: number
          p_invoice_date: string | null
          p_invoice_no: string | null
          p_org: string
          p_remarks: string | null
          p_request: string
        }
        Returns: undefined
      }
      reverse_payment: {
        Args: { p_org: string; p_payment: string; p_reason: string }
        Returns: string
      }
      save_vendor_evaluation: {
        Args: { p_org: string; p_po: string; p_ratings: Json; p_remarks: string }
        Returns: string
      }
      set_po_payment_parts: {
        Args: { p_org: string; p_parts: Json; p_po: string }
        Returns: undefined
      }
      set_vendor_bank_account: {
        Args: {
          p_account_name: string | null
          p_account_number: string | null
          p_account_type: string | null
          p_bank_name: string | null
          p_branch: string | null
          p_ifsc: string | null
          p_note: string | null
          p_org: string
          p_upi_id: string | null
          p_vendor: string
        }
        Returns: undefined
      }
      set_vendor_bank_details: {
        Args: { p_details: string | null; p_org: string; p_vendor: string }
        Returns: undefined
      }
      vendor_ratings_for_requisition: {
        Args: { p_org: string; p_requisition: string }
        Returns: { average: number | null; orders: number; rated: number; vendor_id: string }[]
      }
      waive_po_document: {
        Args: { p_check: string; p_org: string; p_reason: string }
        Returns: Database["public"]["Enums"]["requisition_status"]
      }
      add_vendor_update: {
        Args: { p_kind: string; p_new_date: string | null; p_note: string | null; p_org: string; p_po: string; p_ref: string | null }
        Returns: string
      }
      ask_service_check: {
        Args: { p_org: string; p_po: string }
        Returns: string
      }
      answer_service_check: {
        Args: { p_check: string; p_decision: string; p_org: string; p_rating: number | null; p_remarks: string | null }
        Returns: string
      }
      mark_service_received: {
        Args: { p_org: string; p_po: string }
        Returns: Database["public"]["Enums"]["requisition_status"]
      }
      register_issued_asset: {
        Args: { p_installed_on: string | null; p_name: string | null; p_org: string; p_room: string; p_serial_no: string | null; p_spec_values: Json; p_unit: string }
        Returns: string
      }
      register_push_subscription: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string; p_user_agent?: string }
        Returns: undefined
      }
      request_to_job: {
        Args: {
          p_assignee?: string
          p_due?: string
          p_instructions?: string
          p_org: string
          p_request: string
        }
        Returns: string
      }
      room_check_in: {
        Args: { p_org: string; p_purpose: string; p_room: string }
        Returns: string
      }
      room_check_out: {
        Args: { p_org: string; p_room?: string }
        Returns: number
      }
      save_requisition: {
        Args: { p_id: string | null; p_items: Json; p_justification: string | null; p_kind: string; p_needed_by: string | null; p_org: string; p_title: string }
        Returns: string
      }
      update_po_terms: {
        Args: { p_checklist: Json; p_delivery_method: string | null; p_delivery_terms: string | null; p_org: string; p_payment_mode: string | null; p_payment_notes?: string | null; p_payment_terms: string | null; p_po: string }
        Returns: undefined
      }
      update_purchase_order: {
        Args: { p_address: string | null; p_deliver_by: string | null; p_notes: string | null; p_org: string; p_po: string; p_terms: string | null }
        Returns: undefined
      }
      withdraw_quotation: {
        Args: { p_id: string; p_org: string; p_reason: string | null }
        Returns: undefined
      }
      sign_off_goods_receipt: {
        Args: { p_id: string; p_org: string }
        Returns: Database['public']['Enums']['po_status']
      }
      submit_requisition: {
        Args: { p_id: string; p_org: string }
        Returns: Database['public']['Enums']['requisition_status']
      }
      receipt_line_for_asset: {
        Args: { p_line: string; p_org: string }
        Returns: Json
      }
      record_po_acknowledgement: {
        Args: { p_on: string; p_org: string; p_po: string; p_ref: string | null }
        Returns: undefined
      }
      remove_procurement_file: {
        Args: { p_id: string; p_org: string }
        Returns: undefined
      }
      save_goods_receipt: {
        Args: { p_delivery_note_no: string; p_id: string | null; p_lines: Json; p_notes: string | null; p_org: string; p_po: string; p_received_on: string }
        Returns: string
      }
      save_quotation: {
        Args: { p_delivery_days: number | null; p_id: string | null; p_lines: Json; p_matches_spec: boolean; p_notes: string | null; p_org: string; p_quoted_on: string | null; p_requisition: string; p_terms: string | null; p_valid_until: string | null; p_vendor: string; p_vendor_ref: string | null }
        Returns: string
      }
      settle_assistant_action: {
        Args: { p_done: boolean; p_id: string; p_result: Json | null }
        Returns: undefined
      }
      set_contract_reminder_days: {
        Args: { p_days: number[]; p_org: string }
        Returns: number[]
      }
      set_requisition_urgency: {
        Args: { p_basis: string | null; p_id: string; p_impact: string | null; p_org: string; p_urgent: boolean }
        Returns: undefined
      }
      set_sla_hours: {
        Args: {
          p_critical: number
          p_high: number
          p_low: number
          p_medium: number
          p_org: string
        }
        Returns: undefined
      }
      start_schedules: {
        Args: { p_asset_ids: string[]; p_first_due: string; p_org: string; p_template: string }
        Returns: {
          asset_code: string
          asset_id: string
          job_id: string
          result: string
        }[]
      }
      stop_schedule: {
        Args: { p_org: string; p_reason: string; p_schedule: string }
        Returns: number
      }
    }
    Enums: {
      app_module:
        | "maintenance"
        | "housekeeping"
        | "inspections"
        | "outside_repairs"
        | "reservations"
        | "spares"
        | "warranty_amc"
        | "procurement"
        | "ai_assistant"
      app_role:
        | "admin"
        | "faculty"
        | "technician"
        | "housekeeping"
        | "guest"
        | "procurement_manager"
        | "procurement_executive"
        | "hod"
        | "accounts"
        | "director"
        | "dean"
      asset_status: "operational" | "under_maintenance" | "retired"
      checklist_kind: "pm" | "inspection"
      contract_kind: "amc" | "camc" | "warranty" | "extended_warranty"
      document_type:
        | "invoice"
        | "warranty"
        | "user_guide"
        | "amc_contract"
        | "other"
      done_by: "in_house" | "vendor"
      inspection_result: "pass" | "fail" | "not_applicable"
      inspection_status: "scheduled" | "in_progress" | "completed" | "cancelled"
      notification_type:
        | "wo_assigned"
        | "inspection_assigned"
        | "auto_checkout"
        | "vendor_handover"
        | "outside_repair_sent"
        | "outside_repair_overdue"
        | "request_resolved"
        | "request_escalated"
        | "request_closed"
        | "due_today"
        | "needs_assignee"
        | "request_raised"
        | "contract_expiring"
        | "approval_requested"
        | "approval_returned"
        | "approval_rejected"
        | "requisition_approved"
        | "po_issued"
        | "goods_received"
        | "asset_to_register"
        | "invoice_forwarded"
        | "invoice_paid"
        | "material_requested"
        | "material_issued"
        | "stock_count_due"
        | "stock_count_finished"
        | "procurement_task"
        | "procurement_update"
      requisition_status: "draft" | "submitted" | "returned" | "need_approved" | "spend_pending" | "approved" | "rejected" | "cancelled" | "ordered" | "selection_pending" | "completed"
      po_status: "draft" | "issued" | "acknowledged" | "part_received" | "received" | "closed" | "cancelled" | "pending_approval" | "approved"
      repair_outcome: "repaired" | "replaced" | "not_repairable"
      repair_scope: "component" | "complete_asset"
      repair_sent_by: "technician" | "vendor"
      repair_status: "out" | "returned"
      repeat_interval: "weekly" | "monthly" | "quarterly" | "half_yearly" | "annually"
      request_kind: "maintenance" | "housekeeping" | "cleaning" | "it_support" | "general"
      request_status: "open" | "in_progress" | "resolved" | "closed"
      reservation_status: "confirmed" | "completed" | "cancelled"
      room_status: "available" | "under_maintenance"
      sla_priority: "critical" | "high" | "medium" | "low"
      stock_reason: "opening" | "received" | "issued" | "adjusted" | "deployed"
      work_kind: "preventive" | "corrective" | "housekeeping"
      work_source: "scheduled" | "service_request" | "failed_inspection" | "routine"
      work_status: "scheduled" | "in_progress" | "completed" | "cancelled"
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
      app_module: [
        "maintenance",
        "housekeeping",
        "inspections",
        "outside_repairs",
        "reservations",
        "spares",
        "warranty_amc",
        "procurement",
        "ai_assistant",
      ],
      app_role: [
        "admin",
        "faculty",
        "technician",
        "housekeeping",
        "guest",
        "procurement_manager",
        "procurement_executive",
        "hod",
        "accounts",
        "director",
        "dean",
      ],
      asset_status: ["operational", "under_maintenance", "retired"],
      checklist_kind: ["pm", "inspection"],
      contract_kind: ["amc", "camc", "warranty", "extended_warranty"],
      document_type: [
        "invoice",
        "warranty",
        "user_guide",
        "amc_contract",
        "other",
      ],
      done_by: ["in_house", "vendor"],
      inspection_result: ["pass", "fail", "not_applicable"],
      inspection_status: ["scheduled", "in_progress", "completed", "cancelled"],
      notification_type: [
        "wo_assigned",
        "inspection_assigned",
        "auto_checkout",
        "vendor_handover",
        "outside_repair_sent",
        "outside_repair_overdue",
        "request_resolved",
        "request_escalated",
        "request_closed",
        "due_today",
        "needs_assignee",
        "request_raised",
        "contract_expiring",
        "approval_requested",
        "approval_returned",
        "approval_rejected",
        "requisition_approved",
        "po_issued",
        "goods_received",
        "asset_to_register",
        "invoice_forwarded",
        "invoice_paid",
        "material_requested",
        "material_issued",
        "stock_count_due",
        "stock_count_finished",
        "procurement_task",
        "procurement_update",
      ],
      requisition_status: ["draft", "submitted", "returned", "need_approved", "spend_pending", "approved", "rejected", "cancelled", "ordered", "selection_pending", "completed"],
      po_status: ["draft", "issued", "acknowledged", "part_received", "received", "closed", "cancelled", "pending_approval", "approved"],
      repair_outcome: ["repaired", "replaced", "not_repairable"],
      repair_scope: ["component", "complete_asset"],
      repair_sent_by: ["technician", "vendor"],
      repair_status: ["out", "returned"],
      repeat_interval: ["weekly", "monthly", "quarterly", "half_yearly", "annually"],
      request_kind: ["maintenance", "housekeeping", "cleaning", "it_support", "general"],
      request_status: ["open", "in_progress", "resolved", "closed"],
      reservation_status: ["confirmed", "completed", "cancelled"],
      room_status: ["available", "under_maintenance"],
      sla_priority: ["critical", "high", "medium", "low"],
      stock_reason: ["opening", "received", "issued", "adjusted", "deployed"],
      work_kind: ["preventive", "corrective", "housekeeping"],
      work_source: ["scheduled", "service_request", "failed_inspection", "routine"],
      work_status: ["scheduled", "in_progress", "completed", "cancelled"],
    },
  },
} as const
