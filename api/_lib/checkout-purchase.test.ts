import test from "node:test";
import assert from "node:assert/strict";

import {
  CheckoutPurchaseError,
  resolveCheckoutPurchase,
  type CheckoutSessionForPurchase,
} from "./checkout-purchase.ts";

function session(
  overrides: Partial<CheckoutSessionForPurchase> = {},
): CheckoutSessionForPurchase {
  return {
    id: "cs_test_123",
    status: "complete",
    payment_status: "paid",
    amount_total: 2480,
    currency: "jpy",
    metadata: {
      user_id: "user-123",
      plan_id: "bundle_monthly_jpy",
    },
    ...overrides,
  };
}

test("resolveCheckoutPurchase returns GA4 purchase fields", () => {
  assert.deepEqual(
    resolveCheckoutPurchase(session(), "user-123"),
    {
      plan: "bundle_monthly_jpy",
      value: 2480,
      currency: "JPY",
      transaction_id: "cs_test_123",
    },
  );
});

test("resolveCheckoutPurchase converts decimal currency minor units", () => {
  assert.equal(
    resolveCheckoutPurchase(
      session({
        amount_total: 1900,
        currency: "usd",
        metadata: {
          user_id: "user-123",
          plan_id: "bundle_monthly_usd",
        },
      }),
      "user-123",
    ).value,
    19,
  );
});

test("resolveCheckoutPurchase rejects a session owned by another user", () => {
  assert.throws(
    () => resolveCheckoutPurchase(session(), "other-user"),
    (error: unknown) =>
      error instanceof CheckoutPurchaseError &&
      error.code === "checkout_session_forbidden" &&
      error.statusCode === 403,
  );
});

test("resolveCheckoutPurchase rejects incomplete and unpaid sessions", () => {
  assert.throws(
    () => resolveCheckoutPurchase(session({ status: "open" }), "user-123"),
    /checkout_session_incomplete/,
  );
  assert.throws(
    () =>
      resolveCheckoutPurchase(
        session({ payment_status: "unpaid" }),
        "user-123",
      ),
    /checkout_session_unpaid/,
  );
});

test("resolveCheckoutPurchase accepts zero-value completed checkouts", () => {
  assert.equal(
    resolveCheckoutPurchase(
      session({ payment_status: "no_payment_required", amount_total: 0 }),
      "user-123",
    ).value,
    0,
  );
});

// ---- トライアル付き申し込み（amount_total が 0） ----

function trialingSubscription(unitAmount: number | null, overrides: Record<string, unknown> = {}) {
  return {
    status: "trialing" as const,
    trial_end: 1_900_000_000,
    items: { data: [{ quantity: 1, price: { unit_amount: unitAmount } }] },
    ...overrides,
  };
}

test("resolveCheckoutPurchase uses the plan price and marks trial for a trial checkout", () => {
  assert.deepEqual(
    resolveCheckoutPurchase(
      session({
        payment_status: "no_payment_required",
        amount_total: 0,
        subscription: trialingSubscription(2480),
      }),
      "user-123",
    ),
    {
      plan: "bundle_monthly_jpy",
      value: 2480,
      currency: "JPY",
      transaction_id: "cs_test_123",
      trial: true,
    },
  );
});

test("resolveCheckoutPurchase converts the plan price of a USD trial checkout", () => {
  const purchase = resolveCheckoutPurchase(
    session({
      payment_status: "no_payment_required",
      amount_total: 0,
      currency: "usd",
      metadata: { user_id: "user-123", plan_id: "bundle_monthly_usd" },
      subscription: trialingSubscription(1900),
    }),
    "user-123",
  );
  assert.equal(purchase.value, 19);
  assert.equal(purchase.trial, true);
});

test("resolveCheckoutPurchase keeps the paid amount and no trial flag for a checkout without trial", () => {
  const purchase = resolveCheckoutPurchase(
    session({
      subscription: trialingSubscription(2480, { status: "active", trial_end: null }),
    }),
    "user-123",
  );
  assert.equal(purchase.value, 2480);
  assert.equal("trial" in purchase, false);
});

test("resolveCheckoutPurchase falls back to amount_total when the subscription is not expanded", () => {
  const purchase = resolveCheckoutPurchase(
    session({ amount_total: 0, payment_status: "no_payment_required", subscription: "sub_1" }),
    "user-123",
  );
  assert.equal(purchase.value, 0);
  assert.equal("trial" in purchase, false);
});
