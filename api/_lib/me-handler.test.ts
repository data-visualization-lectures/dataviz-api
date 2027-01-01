// GET /api/me が、DB の状態からどんなレスポンスを返すかを固定するテスト。
// レスポンスの形は dataviz-app とツール配信 JS が読むので、変えてはいけない。
//
// 「切り替えで結果が変わる」と書いたテストは、権限解決を
// decideEntitlementSource() に切り替えるときに期待値を書き換える。
// 規則の正本: _app_core/_documents/システム整合性/リファクタリング調査_2026-12-05.md 付録B

import test from "node:test";
import assert from "node:assert/strict";

// me.ts は読み込み時に config を評価する。
// 手元の環境変数に本物の値があっても使わないよう、必ずダミー値で上書きする。
process.env.SUPABASE_URL = "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";
delete process.env.USE_ENV_FILE;

import {
  ACADEMIA_EMAIL,
  FUTURE,
  PAST,
  PLAIN_EMAIL,
  TEST_USER_ID,
  ownSubscription as own,
  ownerSubscription as owner,
  seedScenario as seed,
  serviceTrial as trial,
  type EntitlementScenario as Scenario,
} from "./fake-entitlement-db.ts";

const { supabaseAdmin } = await import("./supabase.ts");
const { logger } = await import("./logger.ts");
const { default: handler } = await import("../me.ts");

const PROFILE = { id: TEST_USER_ID, display_name: "Test User" };
const TOKENS: Record<string, { id: string; email: string }> = {
  "plain-token": { id: TEST_USER_ID, email: PLAIN_EMAIL },
  "academia-token": { id: TEST_USER_ID, email: ACADEMIA_EMAIL },
};

// ---- DB・認証・ログの差し替え ----

let db = seed();
(supabaseAdmin as any).from = (table: string) => db.from(table);
(supabaseAdmin.auth as any).getUser = async (token: string) =>
  TOKENS[token]
    ? { data: { user: TOKENS[token] }, error: null }
    : { data: { user: null }, error: { message: "invalid token" } };

type LogCall = { level: "info" | "warn" | "error"; message: string };
let logs: LogCall[] = [];
logger.info = (message) => {
  logs.push({ level: "info", message });
};
logger.warn = (message) => {
  logs.push({ level: "warn", message });
};
logger.error = (message) => {
  logs.push({ level: "error", message });
};

function errorLogs(): string[] {
  return logs.filter((entry) => entry.level === "error").map((entry) => entry.message);
}

// ---- リクエストとレスポンス ----

function fakeResponse() {
  const res = {
    statusCode: null as number | null,
    headers: {} as Record<string, string>,
    body: undefined as any,
    ended: false,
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
      res.ended = true;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

interface RequestOptions {
  method?: string;
  token?: string | null;
  headers?: Record<string, string>;
  /** DB を作った後、リクエストの前に手を入れる（失敗の注入など） */
  prepare?: () => void;
}

async function getMe(scenario: Scenario = {}, options: RequestOptions = {}) {
  db = seed({ profile: PROFILE, ...scenario });
  logs = [];
  options.prepare?.();

  const token = options.token === undefined ? "plain-token" : options.token;
  const req = {
    method: options.method ?? "GET",
    url: "/api/me",
    query: {},
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  };
  const res = fakeResponse();
  await handler(req as any, res as any);
  return res;
}

const NO_TRIALS = { viz: null, prep: null };
const VIZ_TOOL = { origin: "https://app.dataviz.jp", "x-service-scope": "viz" };
const PREP_TOOL = { origin: "https://app.dataprep.jp", "x-service-scope": "prep" };

// ---- 認証とメソッド ----

test("Authorization ヘッダーが無ければ 401", async () => {
  const res = await getMe({}, { token: null });

  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: "not_authenticated" });
});

test("トークンが無効なら 401", async () => {
  const res = await getMe({}, { token: "unknown-token" });

  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: "not_authenticated" });
});

test("GET 以外は 405", async () => {
  const res = await getMe({}, { method: "POST" });

  assert.equal(res.statusCode, 405);
  assert.deepEqual(res.body, { error: "Method not allowed" });
});

test("OPTIONS は本文なしの 200", async () => {
  const res = await getMe({}, { method: "OPTIONS", token: null });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body, undefined);
  assert.equal(res.ended, true);
});

// ---- レスポンスの形 ----

test("active の本人契約: レスポンス全体の形", async () => {
  const subscription = own({ status: "active" });
  const res = await getMe({ own: subscription });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    user: { id: TEST_USER_ID, email: PLAIN_EMAIL },
    profile: PROFILE,
    subscription: { ...subscription, scope: "viz" },
    groups: [],
    accessible_scopes: ["viz"],
    service_trials: NO_TRIALS,
    trial_started: null,
  });
  assert.equal(
    res.headers["Cache-Control"],
    "no-store, no-cache, must-revalidate, proxy-revalidate",
  );
});

test("契約もトライアルも無いユーザー: subscription は null、使える範囲は空", async () => {
  const res = await getMe({ profile: null });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    user: { id: TEST_USER_ID, email: PLAIN_EMAIL },
    profile: null,
    subscription: null,
    groups: [],
    accessible_scopes: [],
    service_trials: NO_TRIALS,
    trial_started: null,
  });
});

test("利用権の無い契約（canceled）は、行をそのまま返し、使える範囲は空", async () => {
  const subscription = own({ status: "canceled" });
  const res = await getMe({ own: subscription });

  assert.deepEqual(res.body.subscription, { ...subscription, scope: "viz" });
  assert.deepEqual(res.body.accessible_scopes, []);
});

test("所属グループは group_id / role / group_name で返す", async () => {
  const res = await getMe({ owners: [owner("team_viz_test")] });

  assert.deepEqual(res.body.groups, [
    { group_id: "group-0", role: "member", group_name: "Team 0" },
  ]);
});

// ---- 本人の契約・academia・team の優先順位 ----

test("active の本人契約は academia と team より優先する", async () => {
  const res = await getMe(
    { own: own({ status: "active" }), owners: [owner("team_bundle_test")] },
    { token: "academia-token" },
  );

  assert.equal(res.body.subscription.plan_id, "viz_monthly_jpy");
  assert.equal(res.body.subscription.scope, "viz");
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
});

test("猶予内の past_due は、academia にも team にも当たらなければ本人契約のまま使える", async () => {
  const res = await getMe({
    own: own({ status: "past_due", past_due_grace_until: FUTURE }),
  });

  assert.equal(res.body.subscription.plan_id, "viz_monthly_jpy");
  assert.equal(res.body.subscription.status, "past_due");
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
});

test("猶予内の past_due より academia を優先し、本人の行の列は残す", async () => {
  const subscription = own({ status: "past_due", past_due_grace_until: FUTURE });
  const res = await getMe({ own: subscription }, { token: "academia-token" });

  assert.deepEqual(res.body.subscription, {
    ...subscription,
    status: "active",
    plan_id: "academia",
    current_period_end: null,
    scope: "bundle",
  });
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

test("猶予内の past_due より team を優先し、owner の範囲と期間を引き継ぐ", async () => {
  const res = await getMe({
    own: own({ status: "past_due", past_due_grace_until: FUTURE }),
    owners: [owner("team_prep_test")],
  });

  assert.deepEqual(Object.keys(res.body.subscription).sort(), [
    "created_at",
    "current_period_end",
    "plan_id",
    "scope",
    "status",
    "updated_at",
    "user_id",
  ]);
  assert.equal(res.body.subscription.user_id, TEST_USER_ID);
  assert.equal(res.body.subscription.plan_id, "team_member");
  assert.equal(res.body.subscription.status, "active");
  assert.equal(res.body.subscription.current_period_end, FUTURE);
  assert.equal(res.body.subscription.scope, "prep");
  assert.deepEqual(res.body.accessible_scopes, ["prep"]);
});

test("切り替えで結果が変わる: 期限内の trialing を academia が上書きする（新しい規則では本人契約）", async () => {
  const res = await getMe(
    { own: own({ status: "trialing", plan_id: "trial" }) },
    { token: "academia-token" },
  );

  assert.equal(res.body.subscription.plan_id, "academia");
  assert.equal(res.body.subscription.status, "active");
  assert.equal(res.body.subscription.current_period_end, null);
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

test("切り替えで結果が変わる: 期限内の trialing を team が上書きし、viz のみに狭まる（新しい規則では本人契約）", async () => {
  const res = await getMe({
    own: own({ status: "trialing", plan_id: "trial" }),
    owners: [owner("team_viz_test")],
  });

  assert.equal(res.body.subscription.plan_id, "team_member");
  assert.equal(res.body.subscription.scope, "viz");
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
});

test("期限内の trialing だけなら本人契約で、範囲は bundle 相当", async () => {
  const res = await getMe({ own: own({ status: "trialing", plan_id: "trial" }) });

  assert.equal(res.body.subscription.plan_id, "trial");
  assert.equal(res.body.subscription.status, "trialing");
  assert.equal(res.body.subscription.scope, "bundle");
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

test("契約の無い academia ユーザーには仮想の academia 契約を返す", async () => {
  const res = await getMe({}, { token: "academia-token" });

  assert.deepEqual(Object.keys(res.body.subscription).sort(), [
    "created_at",
    "current_period_end",
    "plan_id",
    "scope",
    "status",
    "updated_at",
    "user_id",
  ]);
  assert.equal(res.body.subscription.user_id, TEST_USER_ID);
  assert.equal(res.body.subscription.plan_id, "academia");
  assert.equal(res.body.subscription.status, "active");
  assert.equal(res.body.subscription.current_period_end, null);
  assert.equal(res.body.subscription.scope, "bundle");
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

test("academia と team の両方に当たるときは academia", async () => {
  const res = await getMe(
    { owners: [owner("team_viz_test")] },
    { token: "academia-token" },
  );

  assert.equal(res.body.subscription.plan_id, "academia");
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

test("canceled の本人契約でも、team に該当すれば team を返す", async () => {
  const res = await getMe({
    own: own({ status: "canceled" }),
    owners: [owner("team_bundle_test")],
  });

  assert.equal(res.body.subscription.plan_id, "team_member");
  assert.equal(res.body.subscription.scope, "bundle");
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

test("owner の契約が active でなければ team を引き継がない", async () => {
  const res = await getMe({ owners: [owner("team_bundle_test", { status: "past_due" })] });

  assert.equal(res.body.subscription, null);
  assert.deepEqual(res.body.accessible_scopes, []);
});

// ---- 期限切れの更新 ----

test("期限切れの trialing は canceled に更新し、更新後の行を返す", async () => {
  const res = await getMe({ own: own({ status: "trialing", current_period_end: PAST }) });

  assert.equal(db.updates.length, 1);
  assert.equal(db.updates[0].table, "subscriptions");
  assert.equal(db.updates[0].matched, 1);
  assert.deepEqual(Object.keys(db.updates[0].values).sort(), ["status", "updated_at"]);
  assert.equal(db.updates[0].values.status, "canceled");
  assert.equal(res.body.subscription.status, "canceled");
  assert.deepEqual(res.body.accessible_scopes, []);
});

test("期限切れの trialing でも、academia に該当すれば academia", async () => {
  const res = await getMe(
    { own: own({ status: "trialing", current_period_end: PAST }) },
    { token: "academia-token" },
  );

  assert.equal(db.rows("subscriptions")[0].status, "canceled");
  assert.equal(res.body.subscription.plan_id, "academia");
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

test("解約予約済みで期間が終わった active は canceled に更新する", async () => {
  const res = await getMe({
    own: own({ status: "active", current_period_end: PAST, cancel_at_period_end: true }),
  });

  assert.equal(db.rows("subscriptions")[0].status, "canceled");
  assert.equal(res.body.subscription.status, "canceled");
  assert.deepEqual(res.body.accessible_scopes, []);
});

test("期間が終わっていても、解約予約が無い active は更新しない", async () => {
  const res = await getMe({
    own: own({ status: "active", current_period_end: PAST, cancel_at_period_end: false }),
  });

  assert.deepEqual(db.updates, []);
  assert.equal(res.body.subscription.status, "active");
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
});

test("期限切れのサービス別トライアルは expired に更新し、更新後の状態を返す", async () => {
  const res = await getMe({ trials: [trial("viz", { current_period_end: PAST })] });

  assert.equal(db.updates.length, 1);
  assert.equal(db.updates[0].table, "service_trials");
  assert.equal(db.updates[0].values.status, "expired");
  assert.deepEqual(res.body.service_trials, {
    viz: { status: "expired", current_period_end: PAST },
    prep: null,
  });
  assert.deepEqual(res.body.accessible_scopes, []);
});

// ---- サービス別トライアル ----

test("期限内のサービス別トライアルは、契約が無くてもその範囲を使える", async () => {
  const res = await getMe({ trials: [trial("viz")] });

  assert.equal(res.body.subscription, null);
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
  assert.deepEqual(res.body.service_trials, {
    viz: { status: "trialing", current_period_end: FUTURE },
    prep: null,
  });
  assert.equal(res.body.trial_started, null);
});

test("サービス別トライアルは本人契約の範囲に加算される", async () => {
  const res = await getMe({ own: own({ status: "active" }), trials: [trial("prep")] });

  assert.equal(res.body.subscription.scope, "viz");
  assert.deepEqual(res.body.accessible_scopes, ["viz", "prep"]);
});

const ELIGIBLE_VIZ = trial("viz", {
  status: "eligible",
  started_at: null,
  current_period_end: null,
});
const ELIGIBLE_PREP = trial("prep", {
  status: "eligible",
  started_at: null,
  current_period_end: null,
});

test("契約の無いユーザーが viz のツールを開くと、viz のトライアルを 14 日間で開始する", async () => {
  const before = Date.now();
  const res = await getMe({ trials: [ELIGIBLE_VIZ, ELIGIBLE_PREP] }, { headers: VIZ_TOOL });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
  assert.equal(res.body.service_trials.viz.status, "trialing");
  assert.deepEqual(res.body.service_trials.prep, { status: "eligible", current_period_end: null });

  const started = res.body.trial_started;
  assert.deepEqual(Object.keys(started).sort(), [
    "current_period_end",
    "service_scope",
    "started_at",
  ]);
  assert.equal(started.service_scope, "viz");
  assert.equal(started.current_period_end, res.body.service_trials.viz.current_period_end);
  const days =
    (new Date(started.current_period_end).getTime() - new Date(started.started_at).getTime()) /
    (24 * 60 * 60 * 1000);
  assert.ok(Math.abs(days - 14) < 0.05, `トライアル期間は 14 日（実際は ${days} 日）`);
  assert.ok(new Date(started.started_at).getTime() >= before);

  const row = db.rows("service_trials").find((entry) => entry.service_scope === "viz");
  assert.equal(row?.status, "trialing");
});

test("prep のツールを開くと prep のトライアルを開始する", async () => {
  const res = await getMe({ trials: [ELIGIBLE_VIZ, ELIGIBLE_PREP] }, { headers: PREP_TOOL });

  assert.equal(res.body.trial_started.service_scope, "prep");
  assert.deepEqual(res.body.accessible_scopes, ["prep"]);
});

test("決済せずに戻った人（status=none で Stripe の契約なし）も、ツールを開くとトライアルを開始する", async () => {
  const res = await getMe(
    {
      own: own({ status: "none", stripe_subscription_id: null }),
      trials: [ELIGIBLE_VIZ, ELIGIBLE_PREP],
    },
    { headers: VIZ_TOOL },
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.trial_started.service_scope, "viz");
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
  assert.equal(res.body.service_trials.viz.status, "trialing");
});

for (const [label, scenario, options] of [
  ["X-Service-Scope ヘッダーが無い", { trials: [ELIGIBLE_VIZ] }, {}],
  [
    "ヘッダーの範囲と Origin のサービスが合わない",
    { trials: [ELIGIBLE_VIZ] },
    { headers: { origin: "https://app.dataprep.jp", "x-service-scope": "viz" } },
  ],
  [
    "subscriptions の行がある（canceled でも）",
    { own: own({ status: "canceled" }), trials: [ELIGIBLE_VIZ] },
    { headers: VIZ_TOOL },
  ],
  [
    "決済が済んで Stripe の契約がある（status の反映前でも）",
    { own: own({ status: "none", stripe_subscription_id: "sub_123" }), trials: [ELIGIBLE_VIZ] },
    { headers: VIZ_TOOL },
  ],
  [
    "academia ですでにその範囲を使える",
    { trials: [ELIGIBLE_VIZ] },
    { headers: VIZ_TOOL, token: "academia-token" },
  ],
  [
    "トライアルが終了済み",
    { trials: [trial("viz", { status: "expired" })] },
    { headers: VIZ_TOOL },
  ],
  ["service_trials の行が無い", {}, { headers: VIZ_TOOL }],
] as Array<[string, Scenario, RequestOptions]>) {
  test(`トライアルを開始しない: ${label}`, async () => {
    const res = await getMe(scenario, options);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.trial_started, null);
    assert.deepEqual(db.updates, []);
  });
}

// ---- 問い合わせの失敗 ----

test("subscriptions の取得に失敗すると、エラーを記録して契約なしとして 200 を返す", async () => {
  const res = await getMe(
    { own: own({ status: "active" }) },
    { prepare: () => db.failingSelects.add("subscriptions") },
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.subscription, null);
  assert.deepEqual(res.body.accessible_scopes, []);
  assert.deepEqual(errorLogs(), ["subscriptions query failed"]);
});

test("profiles の取得に失敗すると、エラーを記録して profile を null で返す", async () => {
  const res = await getMe(
    { own: own({ status: "active" }) },
    { prepare: () => db.failingSelects.add("profiles") },
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.profile, null);
  assert.equal(res.body.subscription.plan_id, "viz_monthly_jpy");
  assert.deepEqual(errorLogs(), ["profiles query failed"]);
});

test("service_trials の取得に失敗すると 500", async () => {
  const res = await getMe({}, { prepare: () => db.failingSelects.add("service_trials") });

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: "internal_error" });
});

test("期限切れの更新に失敗すると 500", async () => {
  const res = await getMe(
    { own: own({ status: "trialing", current_period_end: PAST }) },
    { prepare: () => db.failingUpdates.add("subscriptions") },
  );

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: "internal_error" });
});

// ---- Stripe 由来の trialing（Checkout でトライアル残り期間を引き継いだ有料契約） ----

test("Stripe 由来の trialing は期限内なら購入プランの範囲で使える", async () => {
  const res = await getMe({
    own: own({ status: "trialing", stripe_subscription_id: "sub_1", plan_id: "viz_monthly_jpy" }),
  });

  assert.equal(res.body.subscription.status, "trialing");
  assert.equal(res.body.subscription.plan_id, "viz_monthly_jpy");
  assert.equal(res.body.subscription.scope, "viz");
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
});

test("Stripe 由来の trialing は current_period_end を過ぎても canceled にしない（active への更新は webhook が行う）", async () => {
  const res = await getMe({
    own: own({
      status: "trialing",
      stripe_subscription_id: "sub_1",
      plan_id: "viz_monthly_jpy",
      current_period_end: PAST,
    }),
  });

  assert.deepEqual(db.updates, []);
  assert.equal(res.body.subscription.status, "trialing");
  assert.deepEqual(res.body.accessible_scopes, ["viz"]);
  assert.deepEqual(errorLogs(), []);
});

test("Stripe 由来の trialing でも、解約予約済みで期間が終わったら canceled に更新する", async () => {
  const res = await getMe({
    own: own({
      status: "trialing",
      stripe_subscription_id: "sub_1",
      plan_id: "viz_monthly_jpy",
      current_period_end: PAST,
      cancel_at_period_end: true,
    }),
  });

  assert.equal(db.updates.length, 1);
  assert.equal(db.updates[0].values.status, "canceled");
  assert.equal(res.body.subscription.status, "canceled");
  assert.deepEqual(res.body.accessible_scopes, []);
});

// ---- 旧い stripe_subscription_id が残った campaign トライアル行 ----

test("旧い stripe_subscription_id が残った plan_id=trial の trialing は、期限を過ぎたら canceled に更新する", async () => {
  const res = await getMe({
    own: own({
      status: "trialing",
      stripe_subscription_id: "sub_old",
      plan_id: "trial",
      current_period_end: PAST,
    }),
  });

  assert.equal(db.updates.length, 1);
  assert.equal(db.updates[0].values.status, "canceled");
  assert.equal(res.body.subscription.status, "canceled");
  assert.deepEqual(res.body.accessible_scopes, []);
});

test("旧い stripe_subscription_id が残った plan_id=trial の trialing は、期限内なら使える", async () => {
  const res = await getMe({
    own: own({
      status: "trialing",
      stripe_subscription_id: "sub_old",
      plan_id: "trial",
      current_period_end: FUTURE,
    }),
  });

  assert.deepEqual(db.updates, []);
  assert.equal(res.body.subscription.status, "trialing");
  assert.equal(res.body.subscription.plan_id, "trial");
});
