import test from "node:test";
import assert from "node:assert/strict";

import { hasLiveStripeSubscription } from "./checkout-guard.ts";

test("a live Stripe subscription blocks a new checkout", () => {
  for (const status of ["active", "trialing", "past_due"]) {
    assert.equal(
      hasLiveStripeSubscription({ stripe_subscription_id: "sub_1", status }),
      true,
      status,
    );
  }
});

test("an ended Stripe subscription allows a new checkout", () => {
  for (const status of ["canceled", "incomplete", "none"]) {
    assert.equal(
      hasLiveStripeSubscription({ stripe_subscription_id: "sub_1", status }),
      false,
      status,
    );
  }
});

test("rows without a Stripe subscription (academia, admin, campaign trial) are not live Stripe subscriptions", () => {
  assert.equal(hasLiveStripeSubscription({ stripe_subscription_id: null, status: "active" }), false);
  assert.equal(hasLiveStripeSubscription({ stripe_subscription_id: "", status: "trialing" }), false);
  assert.equal(hasLiveStripeSubscription(null), false);
  assert.equal(hasLiveStripeSubscription(undefined), false);
});

test("a free trial row (plan_id=trial) keeping an old Stripe subscription id does not block a new checkout", () => {
  // campaign トライアルの再付与は status/plan_id/current_period_end だけ更新し、解約済みの旧い ID を残す。
  assert.equal(
    hasLiveStripeSubscription({ stripe_subscription_id: "sub_old", status: "trialing", plan_id: "trial" }),
    false,
  );
  // Stripe の Checkout で作ったトライアル（有料プラン）は止める。
  assert.equal(
    hasLiveStripeSubscription({ stripe_subscription_id: "sub_1", status: "trialing", plan_id: "viz_monthly_jpy" }),
    true,
  );
});
