
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_usage": {
                  Row: {
                    "code_executions": number,"cost_usd": number,"created_at": string,"id": string,"input_tokens": number,"latency_ms": number,"model": string,"output_tokens": number,"prompt_version": string,"result": string,"scope": string,"task": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_executions"?: number,"cost_usd"?: number,"created_at"?: string,"id"?: string,"input_tokens"?: number,"latency_ms"?: number,"model": string,"output_tokens"?: number,"prompt_version": string,"result": string,"scope"?: string,"task": string,"user_id"?: string
                  }
                  Update: {
                    "code_executions"?: number,"cost_usd"?: number,"created_at"?: string,"id"?: string,"input_tokens"?: number,"latency_ms"?: number,"model"?: string,"output_tokens"?: number,"prompt_version"?: string,"result"?: string,"scope"?: string,"task"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"capture_settings": {
                  Row: {
                    "created_at": string,"enabled": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"enabled"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"card_aliases": {
                  Row: {
                    "card_id": string,"created_at": string,"id": string,"last4": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_id": string,"created_at"?: string,"id"?: string,"last4": string,"user_id"?: string
                  }
                  Update: {
                    "card_id"?: string,"created_at"?: string,"id"?: string,"last4"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_aliases_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["card_id"]
    },{
      foreignKeyName: "card_aliases_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["id"]
    }
                  ]
                },"cards": {
                  Row: {
                    "advance_fee": number,"advance_rate_ea": number,"amortization_method": Database["public"]['Enums']["amortization_method"],"archived_at": string | null,"bank": string,"color": string,"created_at": string,"credit_limit": number,"cutoff_day": number,"handling_fee": number,"id": string,"interest_mode": Database["public"]['Enums']["interest_mode"],"last4": string,"name": string,"network": string,"payment_allocation_rule": Database["public"]['Enums']["payment_allocation_rule"],"payment_day": number,"purchase_rate_ea": number,"updated_at": string,"usd_default_installments": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "advance_fee"?: number,"advance_rate_ea"?: number,"amortization_method"?: Database["public"]['Enums']["amortization_method"],"archived_at"?: string | null,"bank": string,"color"?: string,"created_at"?: string,"credit_limit": number,"cutoff_day": number,"handling_fee"?: number,"id"?: string,"interest_mode"?: Database["public"]['Enums']["interest_mode"],"last4": string,"name": string,"network": string,"payment_allocation_rule"?: Database["public"]['Enums']["payment_allocation_rule"],"payment_day": number,"purchase_rate_ea"?: number,"updated_at"?: string,"usd_default_installments"?: number,"user_id"?: string
                  }
                  Update: {
                    "advance_fee"?: number,"advance_rate_ea"?: number,"amortization_method"?: Database["public"]['Enums']["amortization_method"],"archived_at"?: string | null,"bank"?: string,"color"?: string,"created_at"?: string,"credit_limit"?: number,"cutoff_day"?: number,"handling_fee"?: number,"id"?: string,"interest_mode"?: Database["public"]['Enums']["interest_mode"],"last4"?: string,"name"?: string,"network"?: string,"payment_allocation_rule"?: Database["public"]['Enums']["payment_allocation_rule"],"payment_day"?: number,"purchase_rate_ea"?: number,"updated_at"?: string,"usd_default_installments"?: number,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "archived_at": string | null,"color": string | null,"created_at": string,"icon": string,"id": string,"monthly_budget": number | null,"name": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"icon": string,"id"?: string,"monthly_budget"?: number | null,"name": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"icon"?: string,"id"?: string,"monthly_budget"?: number | null,"name"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fx_rates": {
                  Row: {
                    "date": string,"usd_cop": number,"valid_from": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"usd_cop": number,"valid_from": string
                  }
                  Update: {
                    "date"?: string,"usd_cop"?: number,"valid_from"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ingest_rate_limits": {
                  Row: {
                    "hits": number,"user_id": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "hits"?: number,"user_id": string,"window_start": string
                  }
                  Update: {
                    "hits"?: number,"user_id"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"installments": {
                  Row: {
                    "balance_after": number,"before_tracking": boolean,"created_at": string,"id": string,"interest": number,"interest_cop": number,"number": number,"principal": number,"principal_cop": number,"statement_id": string | null,"total": number,"total_cop": number,"transaction_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "balance_after": number,"before_tracking"?: boolean,"created_at"?: string,"id"?: string,"interest": number,"interest_cop": number,"number": number,"principal": number,"principal_cop": number,"statement_id"?: string | null,"total": number,"total_cop": number,"transaction_id": string,"user_id"?: string
                  }
                  Update: {
                    "balance_after"?: number,"before_tracking"?: boolean,"created_at"?: string,"id"?: string,"interest"?: number,"interest_cop"?: number,"number"?: number,"principal"?: number,"principal_cop"?: number,"statement_id"?: string | null,"total"?: number,"total_cop"?: number,"transaction_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "installments_owner_statement_fk"
      columns: ["user_id","statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["user_id","statement_id"]
    },{
      foreignKeyName: "installments_owner_statement_fk"
      columns: ["user_id","statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "installments_owner_transaction_fk"
      columns: ["user_id","transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "installments_statement_id_fkey"
      columns: ["statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["statement_id"]
    },{
      foreignKeyName: "installments_statement_id_fkey"
      columns: ["statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "installments_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_log": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"ref_id": string,"scheduled_for": string,"sent_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"ref_id": string,"scheduled_for": string,"sent_at"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"ref_id"?: string,"scheduled_for"?: string,"sent_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"principal_prepayments": {
                  Row: {
                    "amount": number,"amount_cop": number,"assumed": boolean,"bank_balance": number | null,"created_at": string,"effect": Database["public"]['Enums']["prepayment_effect"],"effective_date": string | null,"id": string,"payment_id": string | null,"remaining_installments": number | null,"replaced_from_number": number | null,"replaced_installments": Json | null,"statement_id": string | null,"transaction_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"amount_cop": number,"assumed"?: boolean,"bank_balance"?: number | null,"created_at"?: string,"effect"?: Database["public"]['Enums']["prepayment_effect"],"effective_date"?: string | null,"id"?: string,"payment_id"?: string | null,"remaining_installments"?: number | null,"replaced_from_number"?: number | null,"replaced_installments"?: Json | null,"statement_id"?: string | null,"transaction_id": string,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number,"amount_cop"?: number,"assumed"?: boolean,"bank_balance"?: number | null,"created_at"?: string,"effect"?: Database["public"]['Enums']["prepayment_effect"],"effective_date"?: string | null,"id"?: string,"payment_id"?: string | null,"remaining_installments"?: number | null,"replaced_from_number"?: number | null,"replaced_installments"?: Json | null,"statement_id"?: string | null,"transaction_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "principal_prepayments_owner_payment_fk"
      columns: ["user_id","payment_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "principal_prepayments_owner_statement_fk"
      columns: ["user_id","statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["user_id","statement_id"]
    },{
      foreignKeyName: "principal_prepayments_owner_statement_fk"
      columns: ["user_id","statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "principal_prepayments_owner_transaction_fk"
      columns: ["user_id","transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"statement_balances": {
                  Row: {
                    "created_at": string,"currency": Database["public"]['Enums']["currency_code"],"id": string,"paid_at": string | null,"rate_ea": number | null,"real_minimum": number | null,"real_total": number | null,"reconciled_at": string | null,"statement_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"currency": Database["public"]['Enums']["currency_code"],"id"?: string,"paid_at"?: string | null,"rate_ea"?: number | null,"real_minimum"?: number | null,"real_total"?: number | null,"reconciled_at"?: string | null,"statement_id": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"id"?: string,"paid_at"?: string | null,"rate_ea"?: number | null,"real_minimum"?: number | null,"real_total"?: number | null,"reconciled_at"?: string | null,"statement_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "statement_balances_owner_statement_fk"
      columns: ["user_id","statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["user_id","statement_id"]
    },{
      foreignKeyName: "statement_balances_owner_statement_fk"
      columns: ["user_id","statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "statement_balances_statement_id_fkey"
      columns: ["statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["statement_id"]
    },{
      foreignKeyName: "statement_balances_statement_id_fkey"
      columns: ["statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["id"]
    }
                  ]
                },"statements": {
                  Row: {
                    "card_id": string,"created_at": string,"cutoff_date": string,"due_date": string,"id": string,"period_start": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_id": string,"created_at"?: string,"cutoff_date": string,"due_date": string,"id"?: string,"period_start": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "card_id"?: string,"created_at"?: string,"cutoff_date"?: string,"due_date"?: string,"id"?: string,"period_start"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "statements_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["card_id"]
    },{
      foreignKeyName: "statements_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "statements_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["user_id","card_id"]
    },{
      foreignKeyName: "statements_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "amount": number,"billing_day": number,"card_id": string,"category_id": string | null,"created_at": string,"currency": Database["public"]['Enums']["currency_code"],"frequency": Database["public"]['Enums']["subscription_frequency"],"id": string,"installments_count": number,"last_charged_amount": number | null,"name": string,"start_date": string,"status": Database["public"]['Enums']["subscription_status"],"trial_ends_at": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"billing_day": number,"card_id": string,"category_id"?: string | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"frequency": Database["public"]['Enums']["subscription_frequency"],"id"?: string,"installments_count"?: number,"last_charged_amount"?: number | null,"name": string,"start_date": string,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number,"billing_day"?: number,"card_id"?: string,"category_id"?: string | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"frequency"?: Database["public"]['Enums']["subscription_frequency"],"id"?: string,"installments_count"?: number,"last_charged_amount"?: number | null,"name"?: string,"start_date"?: string,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["card_id"]
    },{
      foreignKeyName: "subscriptions_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["user_id","card_id"]
    },{
      foreignKeyName: "subscriptions_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "subscriptions_owner_category_fk"
      columns: ["user_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"transaction_drafts": {
                  Row: {
                    "amount": number | null,"card_id": string | null,"changed_fields": (string)[] | null,"created_at": string,"currency": Database["public"]['Enums']["currency_code"] | null,"external_id": string,"id": string,"last4": string | null,"merchant_raw": string | null,"occurred_on": string | null,"occurred_time": string | null,"phrase": string | null,"resolved_at": string | null,"source": string,"statement_cutoff": string | null,"status": string,"suggestions": Json | null,"transaction_id": string | null,"type": Database["public"]['Enums']["transaction_type"] | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"card_id"?: string | null,"changed_fields"?: (string)[] | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"] | null,"external_id": string,"id"?: string,"last4"?: string | null,"merchant_raw"?: string | null,"occurred_on"?: string | null,"occurred_time"?: string | null,"phrase"?: string | null,"resolved_at"?: string | null,"source"?: string,"statement_cutoff"?: string | null,"status"?: string,"suggestions"?: Json | null,"transaction_id"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"] | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "amount"?: number | null,"card_id"?: string | null,"changed_fields"?: (string)[] | null,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"] | null,"external_id"?: string,"id"?: string,"last4"?: string | null,"merchant_raw"?: string | null,"occurred_on"?: string | null,"occurred_time"?: string | null,"phrase"?: string | null,"resolved_at"?: string | null,"source"?: string,"statement_cutoff"?: string | null,"status"?: string,"suggestions"?: Json | null,"transaction_id"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"] | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transaction_drafts_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["card_id"]
    },{
      foreignKeyName: "transaction_drafts_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transaction_drafts_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "amount": number,"amount_cop": number,"card_id": string,"category_id": string | null,"cop_debited": boolean,"created_at": string,"currency": Database["public"]['Enums']["currency_code"],"date": string,"fx_rate": number | null,"id": string,"import_key": string | null,"installments_count": number,"interest_free": boolean,"is_international": boolean,"merchant": string | null,"note": string | null,"original_installments_count": number | null,"paid_statement_id": string | null,"parent_id": string | null,"payment_kind": Database["public"]['Enums']["payment_kind"] | null,"prior_installments": number,"prior_principal_paid": number,"rate_ea_applied": number | null,"source": Database["public"]['Enums']["transaction_source"],"statement_id": string,"statement_override": boolean,"subscription_id": string | null,"type": Database["public"]['Enums']["transaction_type"],"updated_at": string,"user_id": string,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"amount_cop": number,"card_id": string,"category_id"?: string | null,"cop_debited"?: boolean,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"date": string,"fx_rate"?: number | null,"id"?: string,"import_key"?: string | null,"installments_count"?: number,"interest_free"?: boolean,"is_international": boolean,"merchant"?: string | null,"note"?: string | null,"original_installments_count"?: number | null,"paid_statement_id"?: string | null,"parent_id"?: string | null,"payment_kind"?: Database["public"]['Enums']["payment_kind"] | null,"prior_installments"?: number,"prior_principal_paid"?: number,"rate_ea_applied"?: number | null,"source"?: Database["public"]['Enums']["transaction_source"],"statement_id": string,"statement_override"?: boolean,"subscription_id"?: string | null,"type": Database["public"]['Enums']["transaction_type"],"updated_at"?: string,"user_id"?: string,"verified"?: boolean
                  }
                  Update: {
                    "amount"?: number,"amount_cop"?: number,"card_id"?: string,"category_id"?: string | null,"cop_debited"?: boolean,"created_at"?: string,"currency"?: Database["public"]['Enums']["currency_code"],"date"?: string,"fx_rate"?: number | null,"id"?: string,"import_key"?: string | null,"installments_count"?: number,"interest_free"?: boolean,"is_international"?: boolean,"merchant"?: string | null,"note"?: string | null,"original_installments_count"?: number | null,"paid_statement_id"?: string | null,"parent_id"?: string | null,"payment_kind"?: Database["public"]['Enums']["payment_kind"] | null,"prior_installments"?: number,"prior_principal_paid"?: number,"rate_ea_applied"?: number | null,"source"?: Database["public"]['Enums']["transaction_source"],"statement_id"?: string,"statement_override"?: boolean,"subscription_id"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"],"updated_at"?: string,"user_id"?: string,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["card_id"]
    },{
      foreignKeyName: "transactions_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["user_id","card_id"]
    },{
      foreignKeyName: "transactions_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "transactions_owner_category_fk"
      columns: ["user_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "transactions_owner_paid_statement_fk"
      columns: ["user_id","card_id","paid_statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["user_id","card_id","statement_id"]
    },{
      foreignKeyName: "transactions_owner_paid_statement_fk"
      columns: ["user_id","card_id","paid_statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["user_id","card_id","id"]
    },{
      foreignKeyName: "transactions_owner_parent_fk"
      columns: ["user_id","parent_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "transactions_owner_statement_fk"
      columns: ["user_id","card_id","statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["user_id","card_id","statement_id"]
    },{
      foreignKeyName: "transactions_owner_statement_fk"
      columns: ["user_id","card_id","statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["user_id","card_id","id"]
    },{
      foreignKeyName: "transactions_owner_subscription_fk"
      columns: ["user_id","subscription_id"]
isOneToOne: false
      referencedRelation: "subscriptions"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "transactions_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_statement_id_fkey"
      columns: ["statement_id"]
isOneToOne: false
      referencedRelation: "statement_currency_totals"
      referencedColumns: ["statement_id"]
    },{
      foreignKeyName: "transactions_statement_id_fkey"
      columns: ["statement_id"]
isOneToOne: false
      referencedRelation: "statements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_subscription_id_fkey"
      columns: ["subscription_id"]
isOneToOne: false
      referencedRelation: "subscriptions"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "card_balances": {
                  Row: {
                    "available": number | null,"card_id": string,"cop_used": number | null,"credit_limit": number,"fx_estimated": boolean | null,"fx_rate": number | null,"usd_net": number | null,"used": number | null,"user_id": string,"utilization": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"statement_currency_totals": {
                  Row: {
                    "adjustments": number | null,"card_id": string,"cash_advances": number | null,"currency": Database["public"]['Enums']["currency_code"] | null,"handling_fees": number | null,"has_charges": boolean | null,"installments": number | null,"insurance": number | null,"interest": number | null,"payments": number | null,"pending_principal": number | null,"refunds": number | null,"single_purchases": number | null,"statement_id": string,"subscriptions": number | null,"total_calculated": number | null,"total_cop": number | null,"total_debt": number | null,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "statements_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["card_id"]
    },{
      foreignKeyName: "statements_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "statements_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "card_balances"
      referencedColumns: ["user_id","card_id"]
    },{
      foreignKeyName: "statements_owner_card_fk"
      columns: ["user_id","card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["user_id","id"]
    }
                  ]
                }
          }
          Functions: {
            "ai_usage_spent_since":
{ Args: { "p_scope"?: string,"p_since": string,"p_user_id": string }; Returns: string
                           },
"change_installments":
{ Args: { "p_payload": Json }; Returns: string
                           },
"close_statement":
{ Args: { "p_payload": Json }; Returns: string
                           },
"confirm_transaction_draft":
{ Args: { "p_changed_fields"?: (string)[],"p_draft_id": string,"p_payload": Json }; Returns: string
                           },
"create_default_categories":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"create_transaction_with_installments":
{ Args: { "p_payload": Json }; Returns: string
                           },
"cutoff_date_for_month":
{ Args: { "cutoff_day": number,"m": number,"y": number }; Returns: string
                           },
"discard_transaction_draft":
{ Args: { "p_draft_id": string }; Returns: undefined
                           },
"ensure_statement":
{ Args: { "p_card_id": string,"p_cutoff_date": string }; Returns: string
                           },
"generate_charges_for_subscription":
{ Args: { "p_id": string }; Returns: number
                           },
"generate_subscription_charge_on":
{ Args: { "p_date": string,"p_subscription_id": string }; Returns: number
                           },
"generate_subscription_charges":
{ Args: { "p_today"?: string }; Returns: number
                           },
"import_statement_file":
{ Args: { "p_dry_run": boolean,"p_payload": Json }; Returns: Json
                           },
"ingest_rate_hit":
{ Args: { "p_limit": number,"p_user_id": string }; Returns: boolean
                           },
"link_transaction_draft":
{ Args: { "p_draft_id": string,"p_transaction_id": string }; Returns: undefined
                           },
"register_payment":
{ Args: { "p_payload": Json }; Returns: string
                           },
"reopen_statement":
{ Args: { "p_currency": Database["public"]['Enums']["currency_code"],"p_statement_id": string }; Returns: string
                           },
"statement_cutoff_for":
{ Args: { "cutoff_day": number,"d": string }; Returns: string
                           },
"statement_due_date":
{ Args: { "cutoff_date": string,"payment_day": number }; Returns: string
                           },
"statement_period_start":
{ Args: { "cutoff_date": string,"cutoff_day": number }; Returns: string
                           },
"update_transaction_details":
{ Args: { "p_id": string,"p_payload": Json }; Returns: string
                           },
"update_transaction_with_installments":
{ Args: { "p_id": string,"p_payload": Json }; Returns: string
                           }
          }
          Enums: {
            "amortization_method": "fixed_principal"|"french","currency_code": "COP"|"USD","interest_mode": "per_installment"|"on_balance","payment_allocation_rule": "bancolombia_priority"|"oldest_first"|"directed","payment_kind": "minimum"|"total"|"other","prepayment_effect": "reduce_term"|"reduce_installment","subscription_frequency": "monthly"|"yearly","subscription_status": "active"|"paused"|"cancelled","transaction_source": "manual"|"subscription"|"import"|"email"|"system","transaction_type": "purchase"|"cash_advance"|"advance_fee"|"payment"|"handling_fee"|"interest"|"late_interest"|"insurance"|"refund"|"adjustment"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "amortization_method": ["fixed_principal", "french"],"currency_code": ["COP", "USD"],"interest_mode": ["per_installment", "on_balance"],"payment_allocation_rule": ["bancolombia_priority", "oldest_first", "directed"],"payment_kind": ["minimum", "total", "other"],"prepayment_effect": ["reduce_term", "reduce_installment"],"subscription_frequency": ["monthly", "yearly"],"subscription_status": ["active", "paused", "cancelled"],"transaction_source": ["manual", "subscription", "import", "email", "system"],"transaction_type": ["purchase", "cash_advance", "advance_fee", "payment", "handling_fee", "interest", "late_interest", "insurance", "refund", "adjustment"]
          }
        }
} as const
