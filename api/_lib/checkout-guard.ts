// api/_lib/checkout-guard.ts

import { isLiveSubscriptionStatus } from "./webhook-subscription-identity.js";
import { isFreeTrialSubscription } from "./subscription-expiry.js";
import type { SubscriptionStatus } from "./types.js";

/**
 * Stripe 上の契約が active / trialing / past_due のまま残っているか。
 * 残っている間に新しい Checkout を作ると、Stripe に subscription が 2 本でき二重課金になる。
 * 無料トライアル行（plan_id=trial など。isFreeTrialSubscription）は、旧い stripe_subscription_id が
 * 残っていても Stripe 上の契約は終わっているので false（キャンペーン中の人が有料申し込みできるようにする）。
 */
export function hasLiveStripeSubscription(
  sub:
    | {
        stripe_subscription_id?: string | null;
        status?: SubscriptionStatus | string | null;
        plan_id?: string | null;
      }
    | null
    | undefined,
): boolean {
  if (
    isFreeTrialSubscription({
      status: sub?.status,
      stripe_subscription_id: sub?.stripe_subscription_id,
      plan_id: sub?.plan_id,
    })
  ) {
    return false;
  }
  return (
    typeof sub?.stripe_subscription_id === "string" &&
    sub.stripe_subscription_id.length > 0 &&
    isLiveSubscriptionStatus(sub.status as SubscriptionStatus | null | undefined)
  );
}
