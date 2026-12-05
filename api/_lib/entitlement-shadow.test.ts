import test, { mock } from "node:test";
import assert from "node:assert/strict";

import { logEntitlementRuleDiff } from "./entitlement-shadow.ts";
import { resolveEntitlements } from "./entitlements.ts";
import { logger } from "./logger.ts";
import type { TeamEntitlement } from "./entitlement-resolver.ts";
import type { ServiceScope, SubscriptionRecord } from "./types.ts";

const USER_ID = "user-1";
const FUTURE = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();

function own(overrides: Partial<SubscriptionRecord>): SubscriptionRecord {
  return {
    user_id: USER_ID,
    plan_id: "viz_monthly_jpy",
    status: "active",
    current_period_end: FUTURE,
    ...overrides,
  };
}

async function run(params: {
  path: "me" | "gate";
  ownSubscription: SubscriptionRecord | null;
  currentSubscription: SubscriptionRecord | null;
  currentTeamScope?: ServiceScope | null;
  currentPlanScope: ServiceScope | null;
  academia?: boolean | Error;
  team?: TeamEntitlement | null;
  planScopes?: Record<string, ServiceScope>;
}) {
  const info = mock.method(logger, "info", () => {});
  const warn = mock.method(logger, "warn", () => {});
  const planScopeLookups: Array<string | null | undefined> = [];

  try {
    await logEntitlementRuleDiff({
      path: params.path,
      userId: USER_ID,
      ownSubscription: params.ownSubscription,
      current: {
        subscription: params.currentSubscription,
        teamScope: params.currentTeamScope ?? null,
        entitlements: resolveEntitlements({
          subscription: params.currentSubscription,
          planScope: params.currentTeamScope ?? params.currentPlanScope,
        }),
      },
      subscriptionWhenNoEntitlement:
        params.path === "me" ? params.ownSubscription : null,
      serviceTrials: null,
      isAcademia: async () => {
        if (params.academia instanceof Error) {
          throw params.academia;
        }
        return params.academia ?? false;
      },
      getTeamEntitlement: async () => params.team ?? null,
      fetchPlanScope: async (planId) => {
        planScopeLookups.push(planId);
        return (planId && params.planScopes?.[planId]) || null;
      },
    });

    return {
      info: info.mock.calls.map((call) => call.arguments),
      warn: warn.mock.calls.map((call) => call.arguments),
      planScopeLookups,
    };
  } finally {
    info.mock.restore();
    warn.mock.restore();
  }
}

test("新旧の結果が同じなら何も記録せず、プランの範囲も引かない", async () => {
  const subscription = own({ status: "active" });
  const result = await run({
    path: "gate",
    ownSubscription: subscription,
    currentSubscription: subscription,
    currentPlanScope: "viz",
    academia: true,
  });

  assert.deepEqual(result.info, []);
  assert.deepEqual(result.warn, []);
  assert.deepEqual(result.planScopeLookups, []);
});

test("ゲート: 猶予内の past_due で academia に該当すると差分を記録する", async () => {
  const subscription = own({ status: "past_due", past_due_grace_until: FUTURE });
  const result = await run({
    path: "gate",
    ownSubscription: subscription,
    currentSubscription: subscription,
    currentPlanScope: "viz",
    academia: true,
    planScopes: { academia: "bundle" },
  });

  assert.equal(result.info.length, 1);
  assert.deepEqual(result.info[0], [
    "entitlement_rule_diff",
    {
      path: "gate",
      userId: USER_ID,
      ownStatus: "past_due",
      ownPlanId: "viz_monthly_jpy",
      current: {
        planId: "viz_monthly_jpy",
        status: "past_due",
        teamScope: null,
        subscriptionScope: "viz",
        accessibleScopes: ["viz"],
      },
      next: {
        planId: "academia",
        status: "active",
        teamScope: null,
        source: "academia",
        subscriptionScope: "bundle",
        accessibleScopes: ["viz", "prep"],
      },
    },
  ]);
  assert.deepEqual(result.planScopeLookups, ["academia"]);
});

test("/api/me: 期限内の trialing を team が上書きしている場合に差分を記録する", async () => {
  const subscription = own({ status: "trialing", plan_id: "trial" });
  const result = await run({
    path: "me",
    ownSubscription: subscription,
    currentSubscription: {
      user_id: USER_ID,
      plan_id: "team_member",
      status: "active",
      current_period_end: FUTURE,
    },
    currentTeamScope: "viz",
    currentPlanScope: null,
    team: { current_period_end: FUTURE, scope: "viz" },
    planScopes: { trial: "bundle" },
  });

  assert.equal(result.info.length, 1);
  const [, metadata] = result.info[0] as [string, Record<string, any>];
  assert.deepEqual(metadata.current.accessibleScopes, ["viz"]);
  assert.equal(metadata.next.source, "own");
  assert.equal(metadata.next.planId, "trial");
  assert.deepEqual(metadata.next.accessibleScopes, ["viz", "prep"]);
});

test("/api/me: 利用権が無いときは本人の行を返す現行と同じ扱いになり、記録しない", async () => {
  const subscription = own({ status: "canceled" });
  const result = await run({
    path: "me",
    ownSubscription: subscription,
    currentSubscription: subscription,
    currentPlanScope: "viz",
  });

  assert.deepEqual(result.info, []);
});

test("ゲート: 利用権が無いときは現行も新規則も null で一致し、記録しない", async () => {
  const result = await run({
    path: "gate",
    ownSubscription: own({ status: "canceled" }),
    currentSubscription: null,
    currentPlanScope: null,
  });

  assert.deepEqual(result.info, []);
});

test("比較の途中で失敗しても例外を外へ出さず、警告だけ残す", async () => {
  const result = await run({
    path: "gate",
    ownSubscription: null,
    currentSubscription: null,
    currentPlanScope: null,
    academia: new Error("academia lookup failed"),
  });

  assert.deepEqual(result.info, []);
  assert.deepEqual(result.warn, [
    [
      "entitlement_rule_diff check failed",
      { path: "gate", userId: USER_ID, reason: "academia lookup failed" },
    ],
  ]);
});
