// cron-expire-subscriptions が、Stripe 契約の無い無料トライアルだけを期限切れにし、
// Stripe 由来の trialing（Checkout でトライアル残り期間を引き継いだ有料契約）には触らないことを確かめる。

import test from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
process.env.CRON_SECRET = "test-cron-secret";
delete process.env.USE_ENV_FILE;

import { FakeEntitlementDb, PAST, FUTURE, serviceTrial, type Row } from "./fake-entitlement-db.ts";

const { supabaseAdmin } = await import("./supabase.ts");
const { logger } = await import("./logger.ts");
const { default: handler } = await import("../cron-expire-subscriptions.ts");

logger.info = () => {};
logger.warn = () => {};
logger.error = () => {};

let db = new FakeEntitlementDb();
(supabaseAdmin as any).from = (table: string) => db.from(table);

function row(userId: string, overrides: Row): Row {
  return {
    user_id: userId,
    stripe_customer_id: `cus_${userId}`,
    stripe_subscription_id: null,
    plan_id: "trial",
    status: "trialing",
    current_period_end: PAST,
    cancel_at_period_end: false,
    ...overrides,
  };
}

async function runCron(seed: { subscriptions?: Row[]; service_trials?: Row[] }) {
  db = new FakeEntitlementDb(seed);
  const res: any = {
    statusCode: null,
    body: undefined,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  await handler(
    { method: "GET", headers: { authorization: "Bearer test-cron-secret" } } as any,
    res,
  );
  return res;
}

function statusOf(userId: string): string | undefined {
  return db.rows("subscriptions").find((entry) => entry.user_id === userId)?.status;
}

test("期限切れの無料トライアル行（Stripe 契約なし）は canceled にする", async () => {
  const res = await runCron({ subscriptions: [row("free-trial", {})] });

  assert.equal(res.statusCode, 200);
  assert.equal(statusOf("free-trial"), "canceled");
  assert.equal(res.body.expired_trials, 1);
});

test("Stripe 由来の trialing は current_period_end を過ぎても canceled にしない", async () => {
  const res = await runCron({
    subscriptions: [
      row("stripe-trial", { stripe_subscription_id: "sub_1", plan_id: "viz_monthly_jpy" }),
      row("free-trial", {}),
    ],
  });

  assert.equal(statusOf("stripe-trial"), "trialing");
  assert.equal(statusOf("free-trial"), "canceled");
  assert.equal(res.body.expired_trials, 1);
});

test("期限内の無料トライアル行には触らない", async () => {
  await runCron({ subscriptions: [row("free-trial", { current_period_end: FUTURE })] });

  assert.equal(statusOf("free-trial"), "trialing");
});

test("Stripe 由来の trialing でも、解約予約済みで期間が終わっていれば canceled にする（active と同じ扱い）", async () => {
  const res = await runCron({
    subscriptions: [
      row("stripe-trial", {
        stripe_subscription_id: "sub_1",
        plan_id: "viz_monthly_jpy",
        cancel_at_period_end: true,
      }),
    ],
  });

  assert.equal(statusOf("stripe-trial"), "canceled");
  assert.equal(res.body.expired_by_period_end, 1);
});

test("期限切れの service trial は expired にする", async () => {
  const res = await runCron({
    service_trials: [serviceTrial("viz", { current_period_end: PAST })],
  });

  assert.equal(db.rows("service_trials")[0].status, "expired");
  assert.equal(res.body.expired_service_trials, 1);
});

// ---- 旧い stripe_subscription_id が残った campaign トライアル行 ----
// 即時解約した人へ campaign トライアルを再付与すると、解約 webhook が残した stripe_subscription_id が
// そのまま残る（status/plan_id/current_period_end だけ更新される）。plan_id=trial なら無料トライアルとして期限で切る。

test("旧い stripe_subscription_id が残った plan_id=trial の trialing 行は、期限切れで canceled にする", async () => {
  const res = await runCron({
    subscriptions: [
      row("campaign-again", { stripe_subscription_id: "sub_old", plan_id: "trial" }),
      row("stripe-trial", { stripe_subscription_id: "sub_1", plan_id: "viz_monthly_jpy" }),
    ],
  });

  assert.equal(statusOf("campaign-again"), "canceled");
  assert.equal(statusOf("stripe-trial"), "trialing");
  assert.equal(res.body.expired_trials, 1);
});

test("stripe_subscription_id が空文字の trialing 行も、無料トライアルとして期限切れにする", async () => {
  const res = await runCron({
    subscriptions: [row("empty-id", { stripe_subscription_id: "", plan_id: "viz_monthly_jpy" })],
  });

  assert.equal(statusOf("empty-id"), "canceled");
  assert.equal(res.body.expired_trials, 1);
});

test("旧い stripe_subscription_id が残った plan_id=trial の行でも、期限内なら触らない", async () => {
  await runCron({
    subscriptions: [
      row("campaign-again", {
        stripe_subscription_id: "sub_old",
        plan_id: "trial",
        current_period_end: FUTURE,
      }),
    ],
  });

  assert.equal(statusOf("campaign-again"), "trialing");
});
