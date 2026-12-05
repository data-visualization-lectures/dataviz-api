// api/_lib/types.ts
// 共通型定義

/**
 * Supabase の subscription_status enum に対応
 */
export type SubscriptionStatus =
  | "none"
  | "active"
  | "past_due"
  | "canceled"
  | "incomplete"
  | "trialing";

export type ServiceScope = "viz" | "prep" | "bundle";

export type AccessibleScope = "viz" | "prep";
export type ServiceTrialScope = AccessibleScope;
export type ServiceTrialStatus = "eligible" | "trialing" | "expired";

/**
 * 認証済みユーザー情報
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
}

/**
 * Supabase subscriptions テーブルのレコード型
 */
export interface SubscriptionRecord {
  id?: string;
  user_id: string;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  plan_id?: string | null;
  status: SubscriptionStatus;
  current_period_end?: string | null;
  past_due_grace_until?: string | null;
  cancel_at_period_end?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ServiceTrialRecord {
  user_id: string;
  service_scope: ServiceTrialScope;
  status: ServiceTrialStatus;
  started_at?: string | null;
  current_period_end?: string | null;
  expired_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ServiceTrialMap {
  viz: ServiceTrialRecord | null;
  prep: ServiceTrialRecord | null;
}

/**
 * Supabase plans テーブルのレコード型
 */
export interface PlanRecord {
  id: string;
  stripe_price_id: string;
  canonical_plan_id?: string | null;
  name: string;
  name_en?: string | null;
  description?: string | null;
  amount?: number | null;
  currency?: string | null;
  scope?: ServiceScope | null;
}
