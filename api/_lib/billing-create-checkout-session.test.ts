// POST /api/billing-create-checkout-session が、無料トライアル中のユーザーには
// 残り期間を Stripe の trial_end として渡し、それ以外は従来どおり即時課金の
// Checkout を作ることを確かめる。Stripe と Supabase はモック。

import test from "node:test";
import assert from "node:assert/strict";

// 読み込み時に config を評価するので、必ずダミー値で上書きする。
process.env.SUPABASE_URL = "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
delete process.env.USE_ENV_FILE;

import Stripe from "stripe";
import {
  FakeEntitlementDb,
  TEST_USER_ID,
  PLAIN_EMAIL,
  daysFromNow,
  ownSubscription,
  serviceTrial,
  type Row,
} from "./fake-entitlement-db.ts";

const { supabaseAdmin } = await import("./supabase.ts");
const { logger } = await import("./logger.ts");
const { default: handler } = await import("../billing-create-checkout-session.ts");

// ---- Stripe のモック（実際の API は呼ばない） ----

const stripeProbe = new Stripe("sk_test_dummy");
const sessionsProto = Object.getPrototypeOf(stripeProbe.checkout.sessions);
const customersProto = Object.getPrototypeOf(stripeProbe.customers);
let createdSessions: any[] = [];
sessionsProto.create = async (params: any) => {
  createdSessions.push(params);
  return { id: "cs_test_1", url: "https://checkout.stripe.test/cs_test_1" };
};
customersProto.create = async () => {
  throw new Error("customers.create must not be called in these tests");
};

// ---- Supabase のモック ----

let db = new FakeEntitlementDb();
(supabaseAdmin as any).from = (table: string) => db.from(table);
(supabaseAdmin.auth as any).getUser = async (token: string) =>
  token === "plain-token"
    ? { data: { user: { id: TEST_USER_ID, email: PLAIN_EMAIL } }, error: null }
    : { data: { user: null }, error: { message: "invalid token" } };

logger.info = () => {};
logger.warn = () => {};
logger.error = () => {};

const PLANS: Row[] = [
  { id: "viz_monthly_jpy", stripe_price_id: "price_viz_monthly_jpy", scope: "viz", currency: "jpy" },
  { id: "prep_monthly_jpy", stripe_price_id: "price_prep_monthly_jpy", scope: "prep", currency: "jpy" },
  { id: "bundle_monthly_usd", stripe_price_id: "price_bundle_monthly_usd", scope: "bundle", currency: "usd" },
  {
    id: "team_bundle_small_yearly_jpy",
    stripe_price_id: "price_team_bundle_small_yearly_jpy",
    scope: "bundle",
    currency: "jpy",
  },
];

/** Stripe Customer だけ持つ、契約の無い行 */
const CUSTOMER_ONLY: Row = {
  user_id: TEST_USER_ID,
  stripe_customer_id: "cus_test",
  stripe_subscription_id: null,
  plan_id: null,
  status: "none",
  current_period_end: null,
};

async function postCheckout(params: {
  planId: string;
  subscription?: Row | null;
  trials?: Row[];
  prepare?: () => void;
}) {
  db = new FakeEntitlementDb({
    subscriptions: params.subscription === null ? [] : [params.subscription ?? CUSTOMER_ONLY],
    service_trials: params.trials ?? [],
    plans: PLANS,
  });
  createdSessions = [];
  params.prepare?.();

  const res: any = {
    statusCode: null,
    headers: {} as Record<string, string>,
    body: undefined,
    setHeader(name: string, value: string) {
      res.headers[name] = value;
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
    end() {
      return res;
    },
  };
  await handler(
    {
      method: "POST",
      url: "/api/billing-create-checkout-session",
      query: {},
      headers: { authorization: "Bearer plain-token" },
      body: { plan_id: params.planId },
    } as any,
    res,
  );
  return res;
}

function epochSeconds(iso: string): number {
  return Math.floor(new Date(iso).getTime() / 1000);
}

test("トライアルの無いユーザーは従来どおり即時課金（trial_end も custom_text も付けない）", async () => {
  const res = await postCheckout({ planId: "viz_monthly_jpy" });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { url: "https://checkout.stripe.test/cs_test_1" });
  assert.equal(createdSessions.length, 1);
  const params = createdSessions[0];
  assert.equal(params.mode, "subscription");
  assert.equal(params.customer, "cus_test");
  assert.deepEqual(params.line_items, [{ price: "price_viz_monthly_jpy", quantity: 1 }]);
  assert.deepEqual(params.subscription_data, {
    metadata: {
      user_id: TEST_USER_ID,
      plan_id: "viz_monthly_jpy",
      canonical_plan_id: "viz_monthly",
    },
  });
  assert.equal("custom_text" in params, false);
});

test("viz トライアル中（残り10日）に viz プランを申し込むと、トライアル終了日時を trial_end に渡す", async () => {
  const trialEnd = daysFromNow(10);
  const res = await postCheckout({
    planId: "viz_monthly_jpy",
    trials: [serviceTrial("viz", { current_period_end: trialEnd })],
  });

  assert.equal(res.statusCode, 200);
  const params = createdSessions[0];
  assert.equal(params.subscription_data.trial_end, epochSeconds(trialEnd));
  assert.deepEqual(params.subscription_data.metadata, {
    user_id: TEST_USER_ID,
    plan_id: "viz_monthly_jpy",
    canonical_plan_id: "viz_monthly",
  });
  assert.match(params.custom_text.submit.message, /まで(は)?料金はかからず/);
});

test("トライアル残りが48時間未満なら即時課金", async () => {
  await postCheckout({
    planId: "viz_monthly_jpy",
    trials: [serviceTrial("viz", { current_period_end: daysFromNow(1.5) })],
  });

  const params = createdSessions[0];
  assert.equal(params.subscription_data.trial_end, undefined);
  assert.equal("custom_text" in params, false);
});

test("prep トライアルしか無いユーザーが viz プランを申し込むと即時課金", async () => {
  await postCheckout({
    planId: "viz_monthly_jpy",
    trials: [serviceTrial("prep", { current_period_end: daysFromNow(10) })],
  });

  assert.equal(createdSessions[0].subscription_data.trial_end, undefined);
});

test("bundle（USD）は遅く終わるトライアルを使い、英語の説明を付ける", async () => {
  const later = daysFromNow(12);
  await postCheckout({
    planId: "bundle_monthly_usd",
    trials: [
      serviceTrial("viz", { current_period_end: daysFromNow(5) }),
      serviceTrial("prep", { current_period_end: later }),
    ],
  });

  const params = createdSessions[0];
  assert.equal(params.subscription_data.trial_end, epochSeconds(later));
  assert.match(params.custom_text.submit.message, /You won't be charged until/);
});

test("campaign の bundle trial（subscriptions.trialing、Stripe 契約なし）を引き継ぐ", async () => {
  const trialEnd = daysFromNow(6);
  await postCheckout({
    planId: "prep_monthly_jpy",
    subscription: ownSubscription({
      stripe_subscription_id: null,
      plan_id: "trial",
      status: "trialing",
      current_period_end: trialEnd,
    }),
  });

  assert.equal(createdSessions[0].subscription_data.trial_end, epochSeconds(trialEnd));
});

test("チームプランはトライアル中でも即時課金", async () => {
  await postCheckout({
    planId: "team_bundle_small_yearly_jpy",
    trials: [
      serviceTrial("viz", { current_period_end: daysFromNow(10) }),
      serviceTrial("prep", { current_period_end: daysFromNow(10) }),
    ],
  });

  assert.equal(createdSessions.length, 1);
  assert.equal(createdSessions[0].subscription_data.trial_end, undefined);
  assert.equal("custom_text" in createdSessions[0], false);
});

test("service_trials の取得に失敗しても、申し込みは止めず即時課金で続ける", async () => {
  const res = await postCheckout({
    planId: "viz_monthly_jpy",
    trials: [serviceTrial("viz", { current_period_end: daysFromNow(10) })],
    prepare: () => db.failingSelects.add("service_trials"),
  });

  assert.equal(res.statusCode, 200);
  assert.equal(createdSessions[0].subscription_data.trial_end, undefined);
});

test("Stripe のトライアル中（trialing + stripe_subscription_id）は二重契約を防ぐため /account へ戻す", async () => {
  const res = await postCheckout({
    planId: "viz_monthly_jpy",
    subscription: ownSubscription({
      stripe_subscription_id: "sub_1",
      status: "trialing",
      current_period_end: daysFromNow(10),
    }),
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.error, "already_subscribed");
  assert.equal(createdSessions.length, 0);
});

test("過去に解約した人の campaign トライアル（plan_id=trial、旧い stripe_subscription_id が残る）は申し込めて、残り期間を引き継ぐ", async () => {
  const trialEnd = daysFromNow(6);
  const res = await postCheckout({
    planId: "viz_monthly_jpy",
    subscription: ownSubscription({
      stripe_subscription_id: "sub_old",
      plan_id: "trial",
      status: "trialing",
      current_period_end: trialEnd,
    }),
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.error, undefined);
  assert.equal(createdSessions.length, 1);
  assert.equal(createdSessions[0].subscription_data.trial_end, epochSeconds(trialEnd));
});
