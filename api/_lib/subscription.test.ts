// 保存 API のゲート（resolveSubscriptionAccess / requireSubscription）が、
// DB の状態からどの利用権を返すかを固定するテスト。
//
// 「切り替えで結果が変わる」と書いたテストは、権限解決を
// decideEntitlementSource() に切り替えるときに期待値を書き換える。
// 規則の正本: _app_core/_documents/システム整合性/リファクタリング調査_2026-12-05.md 付録B

import test from "node:test";
import assert from "node:assert/strict";

// subscription.ts は読み込み時に config を評価する。
// 手元の環境変数に本物の値があっても使わないよう、必ずダミー値で上書きする。
process.env.SUPABASE_URL = "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
delete process.env.SUBSCRIPTION_SCOPE_ENFORCEMENT;
delete process.env.USE_ENV_FILE;

import {
  ACADEMIA_EMAIL,
  FUTURE,
  INACTIVE_ACADEMIA_EMAIL,
  LATER,
  PAST,
  PLAIN_EMAIL,
  TEST_USER_ID,
  ownSubscription as own,
  ownerSubscription as owner,
  seedScenario as seed,
  serviceTrial as trial,
  type EntitlementScenario as Scenario,
  type Row,
} from "./fake-entitlement-db.ts";
import type { AuthenticatedUser } from "./types.ts";

const { supabaseAdmin } = await import("./supabase.ts");
const { config } = await import("./config.ts");
const { logger } = await import("./logger.ts");
const { resolveSubscriptionAccess } = await import("./subscription.ts");
const { requireSubscription } = await import("./auth-guards.ts");

const USER: AuthenticatedUser = { id: TEST_USER_ID, email: PLAIN_EMAIL };
const ACADEMIA_USER: AuthenticatedUser = { id: TEST_USER_ID, email: ACADEMIA_EMAIL };

// ---- DB とログの差し替え ----

let db = seed();
(supabaseAdmin as any).from = (table: string) => db.from(table);

type LogCall = { level: "info" | "warn" | "error"; message: string; metadata: any };
let logs: LogCall[] = [];
logger.info = (message, metadata) => {
  logs.push({ level: "info", message, metadata });
};
logger.warn = (message, metadata) => {
  logs.push({ level: "warn", message, metadata });
};
logger.error = (message, _error, metadata) => {
  logs.push({ level: "error", message, metadata });
};

async function access(
  scenario: Scenario,
  options: {
    user?: AuthenticatedUser;
    appName?: string;
    requiredScope?: "viz" | "prep" | "bundle";
  } = {},
) {
  db = seed(scenario);
  logs = [];
  return resolveSubscriptionAccess(options.user ?? USER, {
    appName: options.appName,
    requiredScope: options.requiredScope,
  });
}

function summarize(result: Awaited<ReturnType<typeof access>>) {
  return {
    hasSubscription: result.hasSubscription,
    planId: result.subscription?.plan_id ?? null,
    status: result.subscription?.status ?? null,
    subscriptionScope: result.subscriptionScope,
    accessibleScopes: result.accessibleScopes,
  };
}

const NO_ACCESS = {
  hasSubscription: false,
  planId: null,
  status: null,
  subscriptionScope: null,
  accessibleScopes: [],
};

// ---- 本人の契約が優先されるケース ----

test("active の本人契約は academia と team より優先し、プランの範囲だけ使える", async () => {
  const result = await access(
    { own: own({ status: "active" }), owners: [owner("team_bundle_test")] },
    { user: ACADEMIA_USER },
  );

  assert.deepEqual(summarize(result), {
    hasSubscription: true,
    planId: "viz_monthly_jpy",
    status: "active",
    subscriptionScope: "viz",
    accessibleScopes: ["viz"],
  });
});

test("期限内の trialing は academia より優先する", async () => {
  const result = await access(
    { own: own({ status: "trialing", plan_id: "trial" }) },
    { user: ACADEMIA_USER },
  );

  assert.deepEqual(summarize(result), {
    hasSubscription: true,
    planId: "trial",
    status: "trialing",
    subscriptionScope: "bundle",
    accessibleScopes: ["viz", "prep"],
  });
});

test("期限内の trialing は team より優先し、viz のみの team に狭められない", async () => {
  const result = await access({
    own: own({ status: "trialing", plan_id: "trial" }),
    owners: [owner("team_viz_test")],
  });

  assert.equal(result.subscription?.plan_id, "trial");
  assert.deepEqual(result.accessibleScopes, ["viz", "prep"]);
});

test("猶予内の past_due は、academia にも team にも当たらなければ本人契約のまま使える", async () => {
  const result = await access({
    own: own({ status: "past_due", past_due_grace_until: FUTURE }),
  });

  assert.deepEqual(summarize(result), {
    hasSubscription: true,
    planId: "viz_monthly_jpy",
    status: "past_due",
    subscriptionScope: "viz",
    accessibleScopes: ["viz"],
  });
});

// ---- 切り替えで結果が変わるケース（付録B-2 で規則を決定済み） ----

test("切り替えで結果が変わる: 猶予内の past_due は academia より優先される（新しい規則では academia）", async () => {
  const result = await access(
    { own: own({ status: "past_due", past_due_grace_until: FUTURE }) },
    { user: ACADEMIA_USER },
  );

  assert.deepEqual(summarize(result), {
    hasSubscription: true,
    planId: "viz_monthly_jpy",
    status: "past_due",
    subscriptionScope: "viz",
    accessibleScopes: ["viz"],
  });
});

test("切り替えで結果が変わる: 猶予内の past_due は team より優先される（新しい規則では team）", async () => {
  const result = await access({
    own: own({ status: "past_due", past_due_grace_until: FUTURE }),
    owners: [owner("team_bundle_test")],
  });

  assert.equal(result.subscription?.plan_id, "viz_monthly_jpy");
  assert.deepEqual(result.accessibleScopes, ["viz"]);
});

test("切り替えで結果が変わる: 解約予約済みで期間が終わった active も使える（新しい規則では利用権なし）", async () => {
  const result = await access({
    own: own({
      status: "active",
      current_period_end: PAST,
      cancel_at_period_end: true,
    }),
  });

  assert.equal(result.hasSubscription, true);
  assert.equal(result.subscription?.status, "active");
  assert.deepEqual(db.updates, [], "ゲートは契約を canceled に更新しない");
});

// ---- 本人の契約が使えないケース ----

for (const [label, subscription] of [
  ["契約なし", null],
  ["canceled", own({ status: "canceled" })],
  ["incomplete", own({ status: "incomplete" })],
  ["猶予切れの past_due", own({ status: "past_due", past_due_grace_until: PAST })],
  ["猶予日時が無い past_due", own({ status: "past_due" })],
  ["期限切れの trialing", own({ status: "trialing", current_period_end: PAST })],
  ["期限が無い trialing", own({ status: "trialing", current_period_end: null })],
] as Array<[string, Row | null]>) {
  test(`${label}: どれにも当たらなければ利用権なし`, async () => {
    const result = await access({ own: subscription });

    assert.deepEqual(summarize(result), NO_ACCESS);
    assert.equal(result.scopeAllowed, true, "必要な範囲の指定が無ければ範囲は不問");
  });

  test(`${label}: academia に該当すれば academia（team より優先）`, async () => {
    const result = await access(
      { own: subscription, owners: [owner("team_viz_test")] },
      { user: ACADEMIA_USER },
    );

    assert.deepEqual(summarize(result), {
      hasSubscription: true,
      planId: "academia",
      status: "active",
      subscriptionScope: "bundle",
      accessibleScopes: ["viz", "prep"],
    });
    assert.equal(result.subscription?.current_period_end, null);
  });

  test(`${label}: team に該当すれば owner の範囲を引き継ぐ`, async () => {
    const result = await access({
      own: subscription,
      owners: [owner("team_viz_test")],
    });

    assert.deepEqual(summarize(result), {
      hasSubscription: true,
      planId: "team_member",
      status: "active",
      subscriptionScope: "viz",
      accessibleScopes: ["viz"],
    });
    assert.equal(result.subscription?.current_period_end, FUTURE);
  });
}

test("ゲートは期限切れの trialing を canceled に更新しない", async () => {
  await access({ own: own({ status: "trialing", current_period_end: PAST }) });

  assert.deepEqual(db.updates, []);
});

test("無効化された academia のドメインには付与しない", async () => {
  const result = await access(
    {},
    { user: { id: USER.id, email: INACTIVE_ACADEMIA_EMAIL } },
  );

  assert.deepEqual(summarize(result), NO_ACCESS);
});

test("メールアドレスが無いユーザーは academia に該当しない", async () => {
  const result = await access({}, { user: { id: USER.id, email: "" } });

  assert.deepEqual(summarize(result), NO_ACCESS);
});

// ---- team の継承元になる条件 ----

for (const [label, ownerSubscription] of [
  ["owner の契約が past_due", owner("team_bundle_test", { status: "past_due" })],
  ["owner の契約が trialing", owner("team_bundle_test", { status: "trialing" })],
  ["owner の契約が canceled", owner("team_bundle_test", { status: "canceled" })],
  ["owner の契約が team プランではない", owner("bundle_monthly_jpy")],
  ["owner の契約が仮想の team_member", owner("team_member")],
] as Array<[string, Row]>) {
  test(`${label}: メンバーには引き継がない`, async () => {
    const result = await access({ owners: [ownerSubscription] });

    assert.deepEqual(summarize(result), NO_ACCESS);
  });
}

test("viz と prep の team に両方所属していれば両方使え、期間は遅いほうになる", async () => {
  const result = await access({
    owners: [
      owner("team_viz_test", { current_period_end: FUTURE }),
      owner("team_prep_test", { current_period_end: LATER }),
    ],
  });

  assert.deepEqual(summarize(result), {
    hasSubscription: true,
    planId: "team_member",
    status: "active",
    subscriptionScope: "bundle",
    accessibleScopes: ["viz", "prep"],
  });
  assert.equal(result.subscription?.current_period_end, LATER);
});

test("plans に登録の無い team プランは bundle 相当として引き継ぐ", async () => {
  const result = await access({ owners: [owner("team_unregistered_plan")] });

  assert.equal(result.subscriptionScope, "bundle");
  assert.deepEqual(result.accessibleScopes, ["viz", "prep"]);
});

test("owner が有効でも、自分が member でないグループからは引き継がない", async () => {
  db = seed({ owners: [owner("team_bundle_test")] });
  db.rows("group_members").splice(
    0,
    db.rows("group_members").length,
    { group_id: "group-0", user_id: "someone-else", role: "member" },
    { group_id: "group-0", user_id: "owner-of-team_bundle_test", role: "owner" },
  );
  logs = [];

  const result = await resolveSubscriptionAccess(USER);

  assert.deepEqual(summarize(result), NO_ACCESS);
});

// ---- サービス別トライアル ----

test("契約が無くても、期限内のサービス別トライアルがあればその範囲だけ使える", async () => {
  const result = await access({ trials: [trial("viz")] });

  assert.deepEqual(summarize(result), {
    hasSubscription: true,
    planId: null,
    status: null,
    subscriptionScope: null,
    accessibleScopes: ["viz"],
  });
});

test("サービス別トライアルは本人契約の範囲に加算される", async () => {
  const result = await access({
    own: own({ status: "active" }),
    trials: [trial("prep")],
  });

  assert.equal(result.subscriptionScope, "viz");
  assert.deepEqual(result.accessibleScopes, ["viz", "prep"]);
});

for (const [label, serviceTrial] of [
  ["期限切れ", trial("viz", { current_period_end: PAST })],
  ["未開始（eligible）", trial("viz", { status: "eligible", current_period_end: null })],
  ["終了済み（expired）", trial("viz", { status: "expired" })],
] as Array<[string, Row]>) {
  test(`${label}のサービス別トライアルは利用権にならず、ゲートは DB を更新しない`, async () => {
    const result = await access({ trials: [serviceTrial] });

    assert.deepEqual(summarize(result), NO_ACCESS);
    assert.deepEqual(db.updates, []);
  });
}

// ---- 必要な範囲との照合 ----

test("viz のみの契約で viz のツールは範囲内", async () => {
  const result = await access({ own: own({}) }, { appName: "rawgraphs" });

  assert.equal(result.requiredScope, "viz");
  assert.equal(result.scopeAllowed, true);
});

test("viz のみの契約で prep のツールは範囲外", async () => {
  const result = await access({ own: own({}) }, { appName: "open-refine" });

  assert.equal(result.requiredScope, "prep");
  assert.equal(result.hasSubscription, true);
  assert.equal(result.scopeAllowed, false);
});

test("bundle の契約はどのツールも範囲内", async () => {
  const result = await access(
    { own: own({ plan_id: "bundle_monthly_jpy" }) },
    { appName: "open-refine" },
  );

  assert.equal(result.scopeAllowed, true);
});

test("prep のサービス別トライアルだけでも prep のツールは範囲内", async () => {
  const result = await access({ trials: [trial("prep")] }, { appName: "open-refine" });

  assert.equal(result.scopeAllowed, true);
});

test("登録の無い app 名は必要な範囲が決まらず、範囲内として扱う", async () => {
  const result = await access({ own: own({}) }, { appName: "not-registered-app" });

  assert.equal(result.requiredScope, null);
  assert.equal(result.scopeAllowed, true);
});

test("requiredScope を直接渡すと app 名より優先する", async () => {
  const result = await access(
    { own: own({}) },
    { appName: "rawgraphs", requiredScope: "prep" },
  );

  assert.equal(result.requiredScope, "prep");
  assert.equal(result.scopeAllowed, false);
});

// ---- 問い合わせの失敗 ----

test("subscriptions の取得に失敗すると、エラーを記録して契約なしとして続ける", async () => {
  db = seed({ own: own({ status: "active" }) });
  db.failingSelects.add("subscriptions");
  logs = [];

  const result = await resolveSubscriptionAccess(USER);

  assert.deepEqual(summarize(result), NO_ACCESS);
  assert.deepEqual(
    logs.filter((entry) => entry.level === "error"),
    [{ level: "error", message: "checkSubscription error", metadata: { userId: USER.id } }],
  );
});

test("service_trials の取得に失敗すると例外になる", async () => {
  db = seed({ own: own({ status: "active" }) });
  db.failingSelects.add("service_trials");
  logs = [];

  await assert.rejects(resolveSubscriptionAccess(USER), {
    message: "service_trials select failed",
  });
});

// ---- requireSubscription（保存 API が呼ぶ入口） ----

function fakeResponse() {
  const res = {
    statusCode: null as number | null,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return res;
}

async function guard(
  scenario: Scenario,
  options: { appName?: string; enforceScope?: boolean; enforcementEnabled?: boolean } = {},
) {
  db = seed(scenario);
  logs = [];
  const res = fakeResponse();
  const subscriptionConfig = config.subscription as { scopeEnforcementEnabled: boolean };
  const original = subscriptionConfig.scopeEnforcementEnabled;
  subscriptionConfig.scopeEnforcementEnabled = options.enforcementEnabled ?? false;
  try {
    const allowed = await requireSubscription(
      { url: "/api/projects" } as any,
      res as any,
      USER,
      { appName: options.appName, enforceScope: options.enforceScope, source: "test" },
    );
    return { allowed, res };
  } finally {
    subscriptionConfig.scopeEnforcementEnabled = original;
  }
}

test("requireSubscription: 利用権が無ければ 403 subscription_required", async () => {
  const { allowed, res } = await guard({});

  assert.equal(allowed, false);
  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, { error: "subscription_required" });
});

test("requireSubscription: 範囲内なら通し、レスポンスには触らない", async () => {
  const { allowed, res } = await guard({ own: own({}) }, { appName: "rawgraphs" });

  assert.equal(allowed, true);
  assert.equal(res.statusCode, null);
});

test("requireSubscription: 範囲外でも、強制が無効なら記録だけして通す", async () => {
  const { allowed, res } = await guard({ own: own({}) }, { appName: "open-refine" });

  assert.equal(allowed, true);
  assert.equal(res.statusCode, null);
  const observed = logs.find((entry) => entry.message === "Scope mismatch observed");
  assert.deepEqual(observed?.metadata, {
    userId: USER.id,
    path: "/api/projects",
    appName: "open-refine",
    requiredScope: "prep",
    subscriptionScope: "viz",
    accessibleScopes: ["viz"],
    source: "test",
    enforcementEnabled: false,
    scopeEnforced: false,
  });
});

test("requireSubscription: 強制が有効なら、範囲外は 403 scope_mismatch", async () => {
  const { allowed, res } = await guard(
    { own: own({}) },
    { appName: "open-refine", enforcementEnabled: true },
  );

  assert.equal(allowed, false);
  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, { error: "scope_mismatch" });
});

test("requireSubscription: 強制が有効でも、enforceScope: false の呼び出しは通す", async () => {
  const { allowed, res } = await guard(
    { own: own({}) },
    { appName: "open-refine", enforcementEnabled: true, enforceScope: false },
  );

  assert.equal(allowed, true);
  assert.equal(res.statusCode, null);
});

// ---- Stripe 由来の trialing（Checkout でトライアル残り期間を引き継いだ有料契約） ----

test("Stripe 由来の trialing は current_period_end を過ぎても購入プランの範囲で使える", async () => {
  const result = await access({
    own: own({
      status: "trialing",
      stripe_subscription_id: "sub_1",
      plan_id: "viz_monthly_jpy",
      current_period_end: PAST,
    }),
  });

  assert.deepEqual(summarize(result), {
    hasSubscription: true,
    planId: "viz_monthly_jpy",
    status: "trialing",
    subscriptionScope: "viz",
    accessibleScopes: ["viz"],
  });
  assert.deepEqual(db.updates, []);
  assert.equal(
    logs.some((entry) => entry.message === "entitlement_rule_diff"),
    false,
    "新旧の規則で結果が同じ",
  );
});

test("トライアル終了後に Stripe が active へ更新した行は、そのまま使える", async () => {
  const result = await access({
    own: own({
      status: "active",
      stripe_subscription_id: "sub_1",
      plan_id: "viz_monthly_jpy",
      current_period_end: LATER,
    }),
  });

  assert.equal(result.hasSubscription, true);
  assert.deepEqual(result.accessibleScopes, ["viz"]);
});

// ---- 旧い stripe_subscription_id が残った campaign トライアル行 ----

test("旧い stripe_subscription_id が残った plan_id=trial の trialing は、期限を過ぎたら使えない", async () => {
  const result = await access({
    own: own({
      status: "trialing",
      stripe_subscription_id: "sub_old",
      plan_id: "trial",
      current_period_end: PAST,
    }),
  });

  assert.deepEqual(summarize(result), NO_ACCESS);
  assert.equal(
    logs.some((entry) => entry.message === "entitlement_rule_diff"),
    false,
    "新旧の規則で結果が同じ",
  );
});

test("旧い stripe_subscription_id が残った plan_id=trial の trialing でも、期限内なら使える", async () => {
  const result = await access({
    own: own({
      status: "trialing",
      stripe_subscription_id: "sub_old",
      plan_id: "trial",
      current_period_end: FUTURE,
    }),
  });

  assert.equal(result.hasSubscription, true);
  assert.equal(result.subscription?.plan_id, "trial");
});
