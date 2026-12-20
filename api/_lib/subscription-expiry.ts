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

/**
 * Stripe の subscription を追跡している行か。
 * この行の status（trialing を含む）は Stripe の webhook が正で、こちらから期限切れにしない。
 * Stripe のトライアル（Checkout の trial_end）は終了時刻に Stripe が active へ更新する。
 */
export function isStripeManagedSubscription(
    subscription: Pick<SubscriptionRecord, "stripe_subscription_id"> | null | undefined
): boolean {
    return (
        typeof subscription?.stripe_subscription_id === "string" &&
        subscription.stripe_subscription_id.length > 0
    );
}

/**
 * Stripe 契約を持たない無料トライアル行（campaign 再付与の plan_id=trial など）か。
 * current_period_end を過ぎたらこちらで期限切れにする。
 */
export function isFreeTrialSubscription(
    subscription: Pick<SubscriptionRecord, "status" | "stripe_subscription_id"> | null | undefined
): boolean {
    return subscription?.status === "trialing" && !isStripeManagedSubscription(subscription);
}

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
