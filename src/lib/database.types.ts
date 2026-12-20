export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1'
  }
  public: {
    Tables: {
      guardian_students: {
        Row: {
          profile_id: string
          student_id: string
          verified_at: string
          verified_by: string
        }
        ComputedFields: never
        Insert: {
          profile_id: string
          student_id: string
          verified_at?: string
          verified_by: string
        }
        Update: {
          profile_id?: string
          student_id?: string
          verified_at?: string
          verified_by?: string
        }
        Relationships: [
          {
            foreignKeyName: 'guardian_students_profile_id_fkey'
            columns: ['profile_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'guardian_students_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'students'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'guardian_students_verified_by_fkey'
            columns: ['verified_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      order_items: {
        Row: {
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          unit_price_cents: number
        }
        ComputedFields: never
        Insert: {
          order_id: string
          product_id: string
          product_name: string
          quantity: number
          unit_price_cents: number
        }
        Update: {
          order_id?: string
          product_id?: string
          product_name?: string
          quantity?: number
          unit_price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      orders: {
        Row: {
          channel: string
          code: number
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          pickup_slot_id: string | null
          request_hash: string
          service_date: string
          status: string
          student_id: string
          total_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          code?: never
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          pickup_slot_id?: string | null
          request_hash: string
          service_date: string
          status: string
          student_id: string
          total_cents: number
          updated_at?: string
        }
        Update: {
          channel?: string
          code?: never
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          pickup_slot_id?: string | null
          request_hash?: string
          service_date?: string
          status?: string
          student_id?: string
          total_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'orders_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'orders_pickup_slot_id_fkey'
            columns: ['pickup_slot_id']
            isOneToOne: false
            referencedRelation: 'pickup_slots'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'orders_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'students'
            referencedColumns: ['id']
          },
        ]
      }
      pickup_slots: {
        Row: {
          active: boolean
          capacity: number
          cutoff_at: string
          id: string
          label: string
          reserved_count: number
          service_date: string
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          capacity: number
          cutoff_at: string
          id?: string
          label: string
          reserved_count?: number
          service_date: string
          starts_at: string
        }
        Update: {
          active?: boolean
          capacity?: number
          cutoff_at?: string
          id?: string
          label?: string
          reserved_count?: number
          service_date?: string
          starts_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          active: boolean
          category: string
          description: string
          dietary_information: string
          id: string
          image_path: string | null
          name: string
          price_cents: number
          stock_remaining: number | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category: string
          description?: string
          dietary_information?: string
          id?: string
          image_path?: string | null
          name: string
          price_cents: number
          stock_remaining?: number | null
        }
        Update: {
          active?: boolean
          category?: string
          description?: string
          dietary_information?: string
          id?: string
          image_path?: string | null
          name?: string
          price_cents?: number
          stock_remaining?: number | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          display_name: string
          id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_name: string
          id: string
          role: string
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string
          id?: string
          role?: string
        }
        Relationships: []
      }
      student_product_restrictions: {
        Row: {
          product_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          product_id: string
          student_id: string
        }
        Update: {
          product_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'student_product_restrictions_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'student_product_restrictions_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'students'
            referencedColumns: ['id']
          },
        ]
      }
      students: {
        Row: {
          active: boolean
          class_name: string
          created_at: string
          id: string
          name: string
          registration: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          class_name: string
          created_at?: string
          id?: string
          name: string
          registration: string
        }
        Update: {
          active?: boolean
          class_name?: string
          created_at?: string
          id?: string
          name?: string
          registration?: string
        }
        Relationships: []
      }
      topups: {
        Row: {
          created_at: string
          credited_at: string | null
          gross_cents: number
          id: string
          net_cents: number | null
          provider_payment_id: string
          requested_by: string
          status: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credited_at?: string | null
          gross_cents: number
          id?: string
          net_cents?: number | null
          provider_payment_id: string
          requested_by: string
          status?: string
          student_id: string
        }
        Update: {
          created_at?: string
          credited_at?: string | null
          gross_cents?: number
          id?: string
          net_cents?: number | null
          provider_payment_id?: string
          requested_by?: string
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'topups_requested_by_fkey'
            columns: ['requested_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'topups_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'students'
            referencedColumns: ['id']
          },
        ]
      }
      wallet_entries: {
        Row: {
          amount_cents: number
          balance_after_cents: number
          created_at: string
          id: string
          kind: string
          reference_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          balance_after_cents: number
          created_at?: string
          id?: string
          kind: string
          reference_id: string
          student_id: string
        }
        Update: {
          amount_cents?: number
          balance_after_cents?: number
          created_at?: string
          id?: string
          kind?: string
          reference_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'wallet_entries_student_id_fkey'
            columns: ['student_id']
            isOneToOne: false
            referencedRelation: 'students'
            referencedColumns: ['id']
          },
        ]
      }
      wallets: {
        Row: {
          balance_cents: number
          blocked: boolean
          daily_limit_cents: number | null
          guardian_blocked: boolean
          student_id: string
          test_topups_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          balance_cents?: number
          blocked?: boolean
          daily_limit_cents?: number | null
          guardian_blocked?: boolean
          student_id: string
          test_topups_enabled?: boolean
        }
        Update: {
          balance_cents?: number
          blocked?: boolean
          daily_limit_cents?: number | null
          guardian_blocked?: boolean
          student_id?: string
          test_topups_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: 'wallets_student_id_fkey'
            columns: ['student_id']
            isOneToOne: true
            referencedRelation: 'students'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_cantina: {
        Args: { p_action: string; p_input?: Json }
        Returns: Json
      }
      admin_payer_registry: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_finance_export: {
        Args: {
          p_kind: string
          p_from: string
          p_to: string
          p_cursor_at?: string
          p_cursor_id?: string
        }
        Returns: Json
      }
      settle_pix_refund: {
        Args: { p_topup_id: string; p_reason: string }
        Returns: Json
      }
      add_wallet_test_credit: {
        Args: { p_amount_cents: number; p_key: string; p_student_id: string }
        Returns: undefined
      }
      begin_pix_topup: {
        Args: {
          p_amount_cents: number
          p_environment: string
          p_guardian_id: string
          p_request_key: string
          p_student_id: string
        }
        Returns: Json
      }
      is_pix_topup: {
        Args: { p_environment: string; p_payment_id: string }
        Returns: boolean
      }
      link_pix_topup: {
        Args: {
          p_amount_cents: number
          p_customer_id: string
          p_environment: string
          p_payment_id: string
          p_reference: string
        }
        Returns: string
      }
      place_card_order: {
        Args: { p_items: Json; p_key: string; p_token: string }
        Returns: string
      }
      place_order: {
        Args: {
          p_channel: string
          p_items: Json
          p_key: string
          p_slot_id: string
          p_student_id: string
        }
        Returns: string
      }
      process_payment_received: {
        Args: {
          p_event_id: string
          p_gross_cents: number
          p_net_cents: number
          p_payment_id: string
        }
        Returns: Json
      }
      record_payment_event: {
        Args: {
          p_event_id: string
          p_event_type: string
          p_freeze: boolean
          p_payment_id: string
        }
        Returns: undefined
      }
      reject_pix_topup: {
        Args: { p_environment: string; p_reference: string }
        Returns: undefined
      }
      resolve_student_card: { Args: { p_token: string }; Returns: string }
      set_order_status: {
        Args: { p_order_id: string; p_reason?: string; p_status: string }
        Returns: undefined
      }
      set_student_policy: {
        Args: {
          p_blocked_products: string[]
          p_daily_limit_cents: number | null
          p_student_id: string
        }
        Returns: undefined
      }
      set_wallet_guardian_block: {
        Args: { p_blocked: boolean; p_student_id: string }
        Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
