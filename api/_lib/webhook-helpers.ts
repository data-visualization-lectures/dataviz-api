// api/_lib/webhook-helpers.ts
// Stripe Webhook 処理の共通ヘルパー関数

import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import type { SubscriptionStatus } from "./types.js";
import { logger } from "./logger.js";
import { fetchPlanRecordByPriceId } from "./plans.js";
import { resolvePastDueGraceUntilForUpsert } from "./past-due-grace.js";
import { isFreeTrialSubscription } from "./subscription-expiry.js";

/**
 * Unix エポック秒を ISO 8601 文字列に変換
 */
export function toIso(epochSeconds: number | null | undefined): string | null {
    return epochSeconds ? new Date(epochSeconds * 1000).toISOString() : null;
}

/**
 * Stripe のサブスクリプションステータスを Supabase の enum にマッピング
 */
export function mapStripeStatus(
    status: Stripe.Subscription.Status | null | undefined
): SubscriptionStatus {
    switch (status) {
        case "active":
            return "active";
        case "trialing":
            return "trialing";
        case "past_due":
            return "past_due";
        case "incomplete":
            return "incomplete";
        case "incomplete_expired":
            return "canceled";
        case "unpaid":
            return "past_due";
        case "canceled":
            return "canceled";
        default:
            return "none";
    }
}

/**
 * Stripe Price ID から Supabase の plan_id を解決
 */
export async function resolvePlanId(
    supabaseAdmin: SupabaseClient,
    priceId: string | null | undefined
): Promise<string | undefined> {
    if (!priceId) return undefined;

    const plan = await fetchPlanRecordByPriceId(priceId, supabaseAdmin);
    if (!plan) {
        const error = new Error("unknown_plan_price_id");
        logger.error("resolvePlanId failed", error, { priceId });
        throw error;
    }

    return plan.planId;
}

/**
 * Stripe Customer から user_id を取得
 * サブスクリプションの metadata または Customer の metadata から取得
 */
export async function getUserIdFromCustomer(
    stripe: Stripe,
    customerId: string | null | undefined,
    subscription?: Stripe.Subscription | null
): Promise<string | null> {
    // まずサブスクリプションの metadata を確認
    if (subscription?.metadata?.user_id) {
        return subscription.metadata.user_id;
    }

    if (!customerId) return null;

    try {
        const customer = (await stripe.customers.retrieve(
            customerId
        )) as Stripe.Customer;

        const userId = customer.metadata?.user_id;
        if (!userId) {
            logger.warn("Customer metadata missing user_id", { customerId });
        }

        return userId ?? null;
    } catch (err) {
        logger.error("getUserIdFromCustomer failed", err as Error, { customerId });
        return null;
    }
}

/**
 * ユーザーの subscriptions 行が今どの Stripe subscription を追跡しているかを取得
 */
export async function fetchTrackedSubscription(
    supabaseAdmin: SupabaseClient,
    userId: string
): Promise<{ stripeSubscriptionId: string | null; status: SubscriptionStatus | null }> {
    const { data, error } = await supabaseAdmin
        .from("subscriptions")
        .select("stripe_subscription_id, status, plan_id")
        .eq("user_id", userId)
        .maybeSingle();

    if (error) {
        logger.error("fetchTrackedSubscription failed", error as Error, { userId });
        throw error;
    }

    const stripeSubscriptionId =
        typeof data?.stripe_subscription_id === "string" && data.stripe_subscription_id
            ? data.stripe_subscription_id
            : null;

    // 無料トライアル行（campaign 再付与の plan_id=trial）に旧い stripe_subscription_id が残っている場合、
    // 行の trialing は Stripe 契約の状態ではない。status を null として返し、
    // 新しく申し込んだ subscription の webhook が ignore_other_live_subscription で捨てられないようにする。
    if (
        isFreeTrialSubscription({
            status: data?.status ?? null,
            stripe_subscription_id: data?.stripe_subscription_id ?? null,
            plan_id: data?.plan_id ?? null,
        })
    ) {
        return { stripeSubscriptionId, status: null };
    }

    return {
        stripeSubscriptionId,
        status: (data?.status as SubscriptionStatus | undefined) ?? null,
    };
}

/**
 * subscriptions テーブルを upsert
 */
export async function upsertSubscription(
    supabaseAdmin: SupabaseClient,
    params: {
        userId: string;
        customerId?: string | null;
        subscriptionId?: string | null;
        status?: SubscriptionStatus;
        currentPeriodEnd?: string | null;
        cancelAtPeriodEnd?: boolean | null;
        planId?: string | undefined;
        pastDueGraceUntil?: string | null;
        clearPastDueGrace?: boolean;
    }
): Promise<void> {
    const payload: Record<string, any> = {
        user_id: params.userId,
    };

    if (params.customerId !== undefined) {
        payload.stripe_customer_id = params.customerId;
    }
    if (params.subscriptionId !== undefined) {
        payload.stripe_subscription_id = params.subscriptionId;
    }
    if (params.status !== undefined) {
        payload.status = params.status;
    }
    if (params.currentPeriodEnd !== undefined) {
        payload.current_period_end = params.currentPeriodEnd;
    }
    if (params.cancelAtPeriodEnd !== undefined) {
        payload.cancel_at_period_end = params.cancelAtPeriodEnd;
    }
    if (params.planId !== undefined) {
        payload.plan_id = params.planId;
    }
    if (params.clearPastDueGrace) {
        payload.past_due_grace_until = null;
    } else if (params.status === "past_due" && params.pastDueGraceUntil !== undefined) {
        const { data: existing, error: existingError } = await supabaseAdmin
            .from("subscriptions")
            .select("past_due_grace_until")
            .eq("user_id", params.userId)
            .maybeSingle();

        if (existingError) {
            logger.error("upsertSubscription existing grace lookup failed", existingError as Error, {
                userId: params.userId,
            });
            throw existingError;
        }

        payload.past_due_grace_until = resolvePastDueGraceUntilForUpsert({
            status: params.status,
            existingPastDueGraceUntil:
                typeof existing?.past_due_grace_until === "string"
                    ? existing.past_due_grace_until
                    : null,
            candidatePastDueGraceUntil: params.pastDueGraceUntil,
        });
    } else {
        const pastDueGraceUntil = resolvePastDueGraceUntilForUpsert({
            status: params.status,
        });
        if (pastDueGraceUntil !== undefined) {
            payload.past_due_grace_until = pastDueGraceUntil;
        }
    }

    const { error } = await supabaseAdmin
        .from("subscriptions")
        .upsert(payload, { onConflict: "user_id" });

    if (error) {
        logger.error("upsertSubscription failed", error as Error, { payload });
        throw error;
    } else {
        logger.info("upsertSubscription succeeded", { payload });
    }
}
