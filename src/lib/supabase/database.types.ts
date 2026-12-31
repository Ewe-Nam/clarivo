
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "accounts": {
                  Row: {
                    "archived_at": string | null,"class": string | null,"created_at": string,"credit_limit_minor": number | null,"currency": string,"id": string,"institution_code": string | null,"is_liquid": boolean | null,"last4": string | null,"name": string,"sort_order": number,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"class"?: never,"created_at"?: string,"credit_limit_minor"?: number | null,"currency": string,"id"?: string,"institution_code"?: string | null,"is_liquid"?: never,"last4"?: string | null,"name": string,"sort_order"?: number,"type": string,"user_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"class"?: never,"created_at"?: string,"credit_limit_minor"?: number | null,"currency"?: string,"id"?: string,"institution_code"?: string | null,"is_liquid"?: never,"last4"?: string | null,"name"?: string,"sort_order"?: number,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "accounts_institution_code_fkey"
      columns: ["institution_code"]
isOneToOne: false
      referencedRelation: "institutions"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "accounts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"attachments": {
                  Row: {
                    "created_at": string,"id": string,"mime_type": string,"sha256": string,"size_bytes": number,"storage_path": string,"transaction_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"mime_type": string,"sha256": string,"size_bytes": number,"storage_path": string,"transaction_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"mime_type"?: string,"sha256"?: string,"size_bytes"?: number,"storage_path"?: string,"transaction_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "attachments_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "attachments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"audit_events": {
                  Row: {
                    "action": string,"created_at": string,"details": NonNullable<Json>,"entity": string,"entity_id": string | null,"id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"details"?: NonNullable<Json>,"entity": string,"entity_id"?: string | null,"id"?: never,"user_id": string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"details"?: NonNullable<Json>,"entity"?: string,"entity_id"?: string | null,"id"?: never,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"budget_lines": {
                  Row: {
                    "budget_id": string,"category_id": string,"id": string,"limit_minor": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_id": string,"category_id": string,"id"?: string,"limit_minor": number,"user_id": string
                  }
                  Update: {
                    "budget_id"?: string,"category_id"?: string,"id"?: string,"limit_minor"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_lines_budget_id_user_id_fkey"
      columns: ["budget_id","user_id"]
isOneToOne: false
      referencedRelation: "budgets"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "budget_lines_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"budgets": {
                  Row: {
                    "created_at": string,"id": string,"month": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"month": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"month"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budgets_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"icon": string,"id": string,"kind": string,"name": string,"parent_id": string | null,"sort_order": number,"template_code": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"icon"?: string,"id"?: string,"kind": string,"name": string,"parent_id"?: string | null,"sort_order"?: number,"template_code"?: string | null,"user_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"icon"?: string,"id"?: string,"kind"?: string,"name"?: string,"parent_id"?: string | null,"sort_order"?: number,"template_code"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_parent_id_user_id_fkey"
      columns: ["parent_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "categories_template_code_fkey"
      columns: ["template_code"]
isOneToOne: false
      referencedRelation: "category_templates"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "categories_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"category_templates": {
                  Row: {
                    "code": string,"icon": string,"kind": string,"name": string,"parent_code": string | null,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"icon": string,"kind": string,"name": string,"parent_code"?: string | null,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"icon"?: string,"kind"?: string,"name"?: string,"parent_code"?: string | null,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "category_templates_parent_code_fkey"
      columns: ["parent_code"]
isOneToOne: false
      referencedRelation: "category_templates"
      referencedColumns: ["code"]
    }
                  ]
                },"currencies": {
                  Row: {
                    "code": string,"exponent": number,"name": string,"symbol": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"exponent": number,"name": string,"symbol": string
                  }
                  Update: {
                    "code"?: string,"exponent"?: number,"name"?: string,"symbol"?: string
                  }
                  Relationships: [
                    
                  ]
                },"debts": {
                  Row: {
                    "account_id": string,"annual_rate_pct": number | null,"counterparty": string,"due_on": string | null,"instalment_minor": number | null,"note": string | null,"start_on": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"annual_rate_pct"?: number | null,"counterparty": string,"due_on"?: string | null,"instalment_minor"?: number | null,"note"?: string | null,"start_on": string,"user_id": string
                  }
                  Update: {
                    "account_id"?: string,"annual_rate_pct"?: number | null,"counterparty"?: string,"due_on"?: string | null,"instalment_minor"?: number | null,"note"?: string | null,"start_on"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debts_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","user_id"]
    },{
      foreignKeyName: "debts_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"deletion_requests": {
                  Row: {
                    "execute_after": string,"requested_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "execute_after"?: string,"requested_at"?: string,"user_id": string
                  }
                  Update: {
                    "execute_after"?: string,"requested_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deletion_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"exchange_rates": {
                  Row: {
                    "as_of": string,"currency": string,"id": number,"rate": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "as_of": string,"currency": string,"id"?: never,"rate": number,"user_id": string
                  }
                  Update: {
                    "as_of"?: string,"currency"?: string,"id"?: never,"rate"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exchange_rates_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "exchange_rates_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"goal_allocations": {
                  Row: {
                    "account_id": string,"amount_minor": number,"client_ref": string,"created_at": string,"goal_id": string,"id": number,"transaction_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount_minor": number,"client_ref": string,"created_at"?: string,"goal_id": string,"id"?: never,"transaction_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "account_id"?: string,"amount_minor"?: number,"client_ref"?: string,"created_at"?: string,"goal_id"?: string,"id"?: never,"transaction_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goal_allocations_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","user_id"]
    },{
      foreignKeyName: "goal_allocations_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "goal_allocations_goal_id_user_id_fkey"
      columns: ["goal_id","user_id"]
isOneToOne: false
      referencedRelation: "goals"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "goal_allocations_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "goal_allocations_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"goals": {
                  Row: {
                    "created_at": string,"currency": string,"id": string,"name": string,"status": string,"target_date": string | null,"target_minor": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"currency": string,"id"?: string,"name": string,"status"?: string,"target_date"?: string | null,"target_minor": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"currency"?: string,"id"?: string,"name"?: string,"status"?: string,"target_date"?: string | null,"target_minor"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "goals_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "goals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"institutions": {
                  Row: {
                    "code": string,"country": string,"is_active": boolean,"kind": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"country": string,"is_active"?: boolean,"kind": string,"name": string
                  }
                  Update: {
                    "code"?: string,"country"?: string,"is_active"?: boolean,"kind"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"dedupe_key": string,"id": string,"kind": string,"link": string | null,"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"dedupe_key": string,"id"?: string,"kind": string,"link"?: string | null,"read_at"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"dedupe_key"?: string,"id"?: string,"kind"?: string,"link"?: string | null,"read_at"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"postings": {
                  Row: {
                    "account_id": string | null,"amount_minor": number,"base_minor": number,"category_id": string | null,"currency": string,"id": number,"occurred_on": string,"system_code": string | null,"transaction_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"amount_minor": number,"base_minor": number,"category_id"?: string | null,"currency": string,"id"?: never,"occurred_on": string,"system_code"?: string | null,"transaction_id": string,"user_id": string
                  }
                  Update: {
                    "account_id"?: string | null,"amount_minor"?: number,"base_minor"?: number,"category_id"?: string | null,"currency"?: string,"id"?: never,"occurred_on"?: string,"system_code"?: string | null,"transaction_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "postings_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","user_id"]
    },{
      foreignKeyName: "postings_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "postings_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "postings_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "postings_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "postings_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "base_currency": string,"country": string,"created_at": string,"display_name": string | null,"hide_amounts": boolean,"locale": string,"notification_prefs": NonNullable<Json>,"onboarded_at": string | null,"timezone": string,"user_id": string,"week_starts_on": number
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string,"country"?: string,"created_at"?: string,"display_name"?: string | null,"hide_amounts"?: boolean,"locale"?: string,"notification_prefs"?: NonNullable<Json>,"onboarded_at"?: string | null,"timezone"?: string,"user_id": string,"week_starts_on"?: number
                  }
                  Update: {
                    "base_currency"?: string,"country"?: string,"created_at"?: string,"display_name"?: string | null,"hide_amounts"?: boolean,"locale"?: string,"notification_prefs"?: NonNullable<Json>,"onboarded_at"?: string | null,"timezone"?: string,"user_id"?: string,"week_starts_on"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_base_currency_fkey"
      columns: ["base_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"recurring_occurrences": {
                  Row: {
                    "due_on": string,"id": string,"rule_id": string,"status": string,"transaction_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "due_on": string,"id"?: string,"rule_id": string,"status"?: string,"transaction_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "due_on"?: string,"id"?: string,"rule_id"?: string,"status"?: string,"transaction_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_occurrences_rule_id_user_id_fkey"
      columns: ["rule_id","user_id"]
isOneToOne: false
      referencedRelation: "recurring_rules"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "recurring_occurrences_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "recurring_occurrences_transaction_id_user_id_fkey"
      columns: ["transaction_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"recurring_rules": {
                  Row: {
                    "account_id": string,"amount_minor": number | null,"anchor_on": string,"auto_post": boolean,"category_id": string | null,"created_at": string,"ends_on": string | null,"every": number,"frequency": string,"id": string,"kind": string,"name": string,"paused_at": string | null,"remind_days_before": number,"to_account_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount_minor"?: number | null,"anchor_on": string,"auto_post"?: boolean,"category_id"?: string | null,"created_at"?: string,"ends_on"?: string | null,"every"?: number,"frequency": string,"id"?: string,"kind": string,"name": string,"paused_at"?: string | null,"remind_days_before"?: number,"to_account_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "account_id"?: string,"amount_minor"?: number | null,"anchor_on"?: string,"auto_post"?: boolean,"category_id"?: string | null,"created_at"?: string,"ends_on"?: string | null,"every"?: number,"frequency"?: string,"id"?: string,"kind"?: string,"name"?: string,"paused_at"?: string | null,"remind_days_before"?: number,"to_account_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_rules_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","user_id"]
    },{
      foreignKeyName: "recurring_rules_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "recurring_rules_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "recurring_rules_to_account_id_user_id_fkey"
      columns: ["to_account_id","user_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","user_id"]
    },{
      foreignKeyName: "recurring_rules_to_account_id_user_id_fkey"
      columns: ["to_account_id","user_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "recurring_rules_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "client_ref": string,"corrects_id": string | null,"created_xid": unknown,"external_ref": string | null,"goal_id": string | null,"id": string,"kind": string,"note": string | null,"occurred_on": string,"payee": string | null,"reason": string | null,"recorded_at": string,"refund_of": string | null,"request_hash": string,"reverses_id": string | null,"source": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_ref": string,"corrects_id"?: string | null,"created_xid"?: unknown,"external_ref"?: string | null,"goal_id"?: string | null,"id"?: string,"kind": string,"note"?: string | null,"occurred_on": string,"payee"?: string | null,"reason"?: string | null,"recorded_at"?: string,"refund_of"?: string | null,"request_hash": string,"reverses_id"?: string | null,"source"?: string,"user_id": string
                  }
                  Update: {
                    "client_ref"?: string,"corrects_id"?: string | null,"created_xid"?: unknown,"external_ref"?: string | null,"goal_id"?: string | null,"id"?: string,"kind"?: string,"note"?: string | null,"occurred_on"?: string,"payee"?: string | null,"reason"?: string | null,"recorded_at"?: string,"refund_of"?: string | null,"request_hash"?: string,"reverses_id"?: string | null,"source"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_corrects_id_user_id_fkey"
      columns: ["corrects_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_corrects_id_user_id_fkey"
      columns: ["corrects_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_goal_id_user_id_fkey"
      columns: ["goal_id","user_id"]
isOneToOne: false
      referencedRelation: "goals"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_refund_of_user_id_fkey"
      columns: ["refund_of","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_refund_of_user_id_fkey"
      columns: ["refund_of","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_reverses_id_user_id_fkey"
      columns: ["reverses_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_reverses_id_user_id_fkey"
      columns: ["reverses_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Views: {
            "account_balances": {
                  Row: {
                    "account_id": string,"allocated_minor": number,"balance_minor": number,"book_base_minor": number,"class": string | null,"currency": string,"is_liquid": boolean | null,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "accounts_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "accounts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"live_transactions": {
                  Row: {
                    "client_ref": string,"corrects_id": string | null,"created_xid": unknown,"external_ref": string | null,"goal_id": string | null,"id": string,"kind": string,"note": string | null,"occurred_on": string,"payee": string | null,"reason": string | null,"recorded_at": string,"refund_of": string | null,"request_hash": string,"reverses_id": string | null,"source": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "client_ref"?: string | null,"corrects_id"?: string | null,"created_xid"?: unknown,"external_ref"?: string | null,"goal_id"?: string | null,"id"?: string | null,"kind"?: string | null,"note"?: string | null,"occurred_on"?: string | null,"payee"?: string | null,"reason"?: string | null,"recorded_at"?: string | null,"refund_of"?: string | null,"request_hash"?: string | null,"reverses_id"?: string | null,"source"?: string | null,"user_id"?: string | null
                         }
                        Update: {
                           "client_ref"?: string | null,"corrects_id"?: string | null,"created_xid"?: unknown,"external_ref"?: string | null,"goal_id"?: string | null,"id"?: string | null,"kind"?: string | null,"note"?: string | null,"occurred_on"?: string | null,"payee"?: string | null,"reason"?: string | null,"recorded_at"?: string | null,"refund_of"?: string | null,"request_hash"?: string | null,"reverses_id"?: string | null,"source"?: string | null,"user_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "transactions_corrects_id_user_id_fkey"
      columns: ["corrects_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_corrects_id_user_id_fkey"
      columns: ["corrects_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_goal_id_user_id_fkey"
      columns: ["goal_id","user_id"]
isOneToOne: false
      referencedRelation: "goals"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_refund_of_user_id_fkey"
      columns: ["refund_of","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_refund_of_user_id_fkey"
      columns: ["refund_of","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_reverses_id_user_id_fkey"
      columns: ["reverses_id","user_id"]
isOneToOne: false
      referencedRelation: "live_transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_reverses_id_user_id_fkey"
      columns: ["reverses_id","user_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Functions: {
            "allocate_to_goal":
{ Args: { "p_account": string,"p_amount": number,"p_client_ref": string,"p_goal": string }; Returns: undefined
                           },
"archive_account":
{ Args: { "p_id": string }; Returns: undefined
                           },
"check_rate_limit":
{ Args: { "p_action": string }; Returns: boolean
                           },
"correct_transaction":
{ Args: { "p": Json,"p_id": string,"p_reason": string,"p_reversal_ref": string }; Returns: string
                           },
"create_account":
{ Args: { "p": Json }; Returns: string
                           },
"log_security_event":
{ Args: { "p_action": string }; Returns: undefined
                           },
"net_worth":
{ Args: { "p_as_of": string }; Returns: {
              "assets_minor": number,"liabilities_minor": number,"liquid_minor": number,"net_minor": number,"uses_booked_rate": boolean
            }[]
                           },
"period_summary":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "expense_minor": number,"income_minor": number,"net_minor": number,"savings_rate_bp": number
            }[]
                           },
"purge_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"record_transaction":
{ Args: { "p": Json }; Returns: string
                           },
"reverse_transaction":
{ Args: { "p_client_ref": string,"p_id": string,"p_reason": string }; Returns: string
                           },
"set_base_currency":
{ Args: { "p_code": string }; Returns: undefined
                           },
"settle_occurrence":
{ Args: { "p": Json,"p_id": string }; Returns: string
                           },
"skip_occurrence":
{ Args: { "p_id": string }; Returns: undefined
                           },
"spending_by_category":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "amount_minor": number,"category_id": string,"parent_id": string,"transaction_count": number
            }[]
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
  "public": {
          Enums: {
            
          }
        }
} as const
