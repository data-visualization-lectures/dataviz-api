import test from "node:test";
import assert from "node:assert/strict";

import {
  decideEntitlementSource,
  fingerprintEntitlement,
  once,
  sameEntitlementFingerprint,
  type TeamEntitlement,
} from "./entitlement-resolver.ts";
import { resolveEntitlements } from "./entitlements.ts";
import type {
  ServiceScope,
  SubscriptionRecord,
  SubscriptionStatus,
} from "./types.ts";

const NOW = new Date("2026-12-05T00:00:00.000Z");
const FUTURE = "2026-12-20T00:00:00.000Z";
const PAST = "2026-12-01T00:00:00.000Z";
const USER_ID = "user-1";

function own(
  status: SubscriptionStatus,
  overrides: Partial<SubscriptionRecord> = {},
): SubscriptionRecord {
  return {
    user_id: USER_ID,
    plan_id: "viz_monthly_jpy",
    status,
    current_period_end: FUTURE,
    ...overrides,
  };
}

function team(scope: ServiceScope | null): TeamEntitlement {
  return { current_period_end: FUTURE, scope };
}

async function decide(params: {
  ownSubscription: SubscriptionRecord | null;
  academia?: boolean;
  team?: TeamEntitlement | null;
}) {
  const calls = { academia: 0, team: 0 };
  const decision = await decideEntitlementSource({
    userId: USER_ID,
    ownSubscription: params.ownSubscription,
    isAcademia: async () => {
      calls.academia += 1;
      return params.academia ?? false;
    },
    getTeamEntitlement: async () => {
      calls.team += 1;
      return params.team ?? null;
    },
    now: NOW,
  });
  return { decision, calls };
}

// 付録B-1 の行番号に対応

test("行1: active の本人契約は academia と team より優先し、どちらも問い合わせない", async () => {
  const { decision, calls } = await decide({
    ownSubscription: own("active"),
    academia: true,
    team: team("bundle"),
  });

  assert.equal(decision.source, "own");
  assert.equal(decision.subscription?.plan_id, "viz_monthly_jpy");
  assert.deepEqual(calls, { academia: 0, team: 0 });
});

test("行2: 期限内の trialing は academia より優先する", async () => {
  const { decision, calls } = await decide({
    ownSubscription: own("trialing", { plan_id: "trial" }),
    academia: true,
  });

  assert.equal(decision.source, "own");
  assert.equal(decision.subscription?.status, "trialing");
  assert.deepEqual(calls, { academia: 0, team: 0 });
});

test("行3: 期限内の trialing は team より優先し、viz のみの team に狭められない", async () => {
  const { decision } = await decide({
    ownSubscription: own("trialing", { plan_id: "trial" }),
    team: team("viz"),
  });

  assert.equal(decision.source, "own");
  assert.equal(decision.planScopeOverride, null);
  assert.deepEqual(
    resolveEntitlements({
      subscription: decision.subscription,
      planScope: "bundle",
      now: NOW,
    }).accessibleScopes,
    ["viz", "prep"],
  );
});

test("行4: 猶予内の past_due より academia を優先する", async () => {
  const { decision } = await decide({
    ownSubscription: own("past_due", { past_due_grace_until: FUTURE }),
    academia: true,
    team: team("viz"),
  });

  assert.equal(decision.source, "academia");
  assert.deepEqual(decision.subscription, {
    user_id: USER_ID,
    plan_id: "academia",
    status: "active",
    current_period_end: null,
  });
});

test("行5: 猶予内の past_due より team を優先し、owner の範囲を引き継ぐ", async () => {
  const { decision } = await decide({
    ownSubscription: own("past_due", { past_due_grace_until: FUTURE }),
    team: team("bundle"),
  });

  assert.equal(decision.source, "team");
  assert.equal(decision.subscription?.plan_id, "team_member");
  assert.equal(decision.subscription?.status, "active");
  assert.equal(decision.subscription?.current_period_end, FUTURE);
  assert.equal(decision.planScopeOverride, "bundle");
});

test("行6: academia にも team にも当たらなければ、猶予内の past_due は本人契約のまま使える", async () => {
  const { decision, calls } = await decide({
    ownSubscription: own("past_due", { past_due_grace_until: FUTURE }),
  });

  assert.equal(decision.source, "own");
  assert.equal(decision.subscription?.status, "past_due");
  assert.deepEqual(calls, { academia: 1, team: 1 });
});

for (const [label, subscription] of [
  ["契約なし", null],
  ["canceled", own("canceled")],
  ["incomplete", own("incomplete")],
  ["猶予切れの past_due", own("past_due", { past_due_grace_until: PAST })],
  ["猶予日時が無い past_due", own("past_due")],
  ["期限切れの trialing", own("trialing", { current_period_end: PAST })],
  ["期限が無い trialing", own("trialing", { current_period_end: null })],
  [
    "解約予約済みで期間が終わった active",
    own("active", { current_period_end: PAST, cancel_at_period_end: true }),
  ],
] as Array<[string, SubscriptionRecord | null]>) {
  test(`行7: ${label} で academia に該当すれば academia`, async () => {
    const { decision, calls } = await decide({
      ownSubscription: subscription,
      academia: true,
      team: team("viz"),
    });

    assert.equal(decision.source, "academia");
    assert.equal(calls.team, 0);
  });

  test(`行8: ${label} で team に該当すれば team`, async () => {
    const { decision } = await decide({
      ownSubscription: subscription,
      team: team("prep"),
    });

    assert.equal(decision.source, "team");
    assert.equal(decision.planScopeOverride, "prep");
  });

  test(`行9: ${label} でどれにも当たらなければ利用権なし`, async () => {
    const { decision } = await decide({ ownSubscription: subscription });

    assert.deepEqual(decision, {
      source: "none",
      subscription: null,
      planScopeOverride: null,
    });
  });
}

test("期間が終わっていても解約予約が無い active は本人契約のまま", async () => {
  const { decision } = await decide({
    ownSubscription: own("active", {
      current_period_end: PAST,
      cancel_at_period_end: false,
    }),
    academia: true,
  });

  assert.equal(decision.source, "own");
});

test("scope が取れない team は scope なしのまま返す（呼び出し側で bundle 相当になる）", async () => {
  const { decision } = await decide({
    ownSubscription: null,
    team: team(null),
  });

  assert.equal(decision.source, "team");
  assert.equal(decision.planScopeOverride, null);
  assert.deepEqual(
    resolveEntitlements({
      subscription: decision.subscription,
      planScope: decision.planScopeOverride,
      now: NOW,
    }).accessibleScopes,
    ["viz", "prep"],
  );
});

test("once は読み込みを 1 回だけ実行する", async () => {
  let calls = 0;
  const load = once(async () => {
    calls += 1;
    return "value";
  });

  assert.equal(await load(), "value");
  assert.equal(await load(), "value");
  assert.equal(calls, 1);
});

test("fingerprint は plan / status / team の範囲が同じときだけ一致する", () => {
  const base = fingerprintEntitlement(
    { plan_id: "team_member", status: "active" },
    "viz",
  );

  assert.equal(
    sameEntitlementFingerprint(
      base,
      fingerprintEntitlement({ plan_id: "team_member", status: "active" }, "viz"),
    ),
    true,
  );
  assert.equal(
    sameEntitlementFingerprint(
      base,
      fingerprintEntitlement({ plan_id: "team_member", status: "active" }, "bundle"),
    ),
    false,
  );
  assert.equal(
    sameEntitlementFingerprint(
      base,
      fingerprintEntitlement({ plan_id: "academia", status: "active" }, null),
    ),
    false,
  );
  assert.deepEqual(fingerprintEntitlement(null, null), {
    planId: null,
    status: null,
    teamScope: null,
  });
});
