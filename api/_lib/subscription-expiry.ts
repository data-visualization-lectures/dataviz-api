// api/_lib/subscription-expiry.ts
// サブスクリプション期限切れ判定と更新

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SubscriptionRecord } from "./types.js";
import { logger } from "./logger.js";

function parsePeriodEnd(subscription: SubscriptionRecord): Date | null {
    if (!subscription.current_period_end) {
        return null;
    }
    const periodEnd = new Date(subscription.current_period_end);
    if (Number.isNaN(periodEnd.getTime())) {
        return null;
    }
    return periodEnd;
}

type SubscriptionTrialFields = {
    status?: SubscriptionRecord["status"] | string | null;
    stripe_subscription_id?: string | null;
    plan_id?: string | null;
};

/** 無料トライアル（campaign 再付与など）を表す plan_id。 */
export const FREE_TRIAL_PLAN_ID = "trial";

function hasStripeSubscriptionId(
    subscription: SubscriptionTrialFields | null | undefined
): boolean {
    return (
        typeof subscription?.stripe_subscription_id === "string" &&
        subscription.stripe_subscription_id.length > 0
    );
}

/**
 * Stripe 契約を持たない無料トライアル行か。current_period_end を過ぎたらこちらで期限切れにする。
 *
 * - stripe_subscription_id が無い（null / 空文字）trialing 行
 * - plan_id=trial の trialing 行。過去に解約した人へ campaign トライアルを再付与すると、
 *   解約 webhook が残した旧い stripe_subscription_id がそのまま残る（status/plan_id/current_period_end だけ更新される）。
 *   Stripe の Checkout で作ったトライアルは plan_id が有料プランになるので、plan_id=trial は常に無料トライアル。
 *
 * cron-expire-subscriptions のクエリ（FREE_TRIAL_ROW_FILTER）も同じ条件にそろえる。
 */
export function isFreeTrialSubscription(
    subscription: SubscriptionTrialFields | null | undefined
): boolean {
    if (subscription?.status !== "trialing") {
        return false;
    }
    return subscription.plan_id === FREE_TRIAL_PLAN_ID || !hasStripeSubscriptionId(subscription);
}

/**
 * Stripe の subscription を追跡している行か。
 * この行の status（trialing を含む）は Stripe の webhook が正で、こちらから期限切れにしない。
 * Stripe のトライアル（Checkout の trial_end）は終了時刻に Stripe が active へ更新する。
 * 無料トライアル行（isFreeTrialSubscription）は旧い stripe_subscription_id が残っていても対象外。
 */
export function isStripeManagedSubscription(
    subscription: SubscriptionTrialFields | null | undefined
): boolean {
    return hasStripeSubscriptionId(subscription) && !isFreeTrialSubscription(subscription);
}

/**
 * PostgREST の or() 条件。trialing で絞ったうえで、無料トライアル行（isFreeTrialSubscription）だけに一致する。
 */
export const FREE_TRIAL_ROW_FILTER =
    `stripe_subscription_id.is.null,stripe_subscription_id.eq."",plan_id.eq.${FREE_TRIAL_PLAN_ID}`;

export function shouldExpireSubscription(
    subscription: SubscriptionRecord,
    now: Date
): boolean {
    if (subscription.status === "canceled") {
        return false;
    }

    // 無料トライアル行は current_period_end が必須。null は設定ミスなので即期限切れとみなす。
    // Stripe 由来の trialing は active と同じ扱い（cancel_at_period_end の期間終了だけ）。
    if (isFreeTrialSubscription(subscription)) {
        const periodEnd = parsePeriodEnd(subscription);
        return !periodEnd || periodEnd < now;
    }

    const periodEnd = parsePeriodEnd(subscription);
    if (!periodEnd || periodEnd >= now) {
        return false;
    }

    return subscription.cancel_at_period_end === true;
}

export async function expireSubscriptionIfNeeded(
    supabaseAdmin: SupabaseClient,
    subscription: SubscriptionRecord,
    now: Date
): Promise<boolean> {
    if (!shouldExpireSubscription(subscription, now)) {
        return false;
    }

    const { error } = await supabaseAdmin
        .from("subscriptions")
        .update({
            status: "canceled",
            updated_at: now.toISOString(),
        })
        .eq("user_id", subscription.user_id);

    if (error) {
        logger.error("expireSubscriptionIfNeeded update failed", error, {
            userId: subscription.user_id,
        });
        throw error;
    }

    logger.info("Subscription expired and updated to canceled", {
        userId: subscription.user_id,
    });
    return true;
}
