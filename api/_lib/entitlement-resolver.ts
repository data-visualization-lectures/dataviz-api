// api/_lib/entitlement-resolver.ts
//
// 利用権の根拠（本人の契約 / academia / team）を 1 つの規則で決める。
// 規則の正本: _app_core/_documents/システム整合性/リファクタリング調査_2026-12-05.md 付録B-2
//
//   1. 本人の契約が active、または期限内の trialing → 本人の契約
//   2. academia に該当 → academia
//   3. team に該当 → team_member（利用範囲は owner の plan.scope）
//   4. 本人の契約が猶予内の past_due → 本人の契約
//   5. どれにも当たらない → 利用権なし
//
// DB には触らない。academia と team の判定は呼び出し側が関数で渡し、
// 必要になった時点でだけ呼ぶ。

import { isPastDueWithinGrace } from "./past-due-grace.js";
import { shouldExpireSubscription } from "./subscription-expiry.js";
import type {
  ServiceScope,
  SubscriptionRecord,
  SubscriptionStatus,
} from "./types.js";

export type EntitlementSource = "own" | "academia" | "team" | "none";

export interface TeamEntitlement {
  current_period_end: string | null;
  scope: ServiceScope | null;
}

export interface EntitlementDecision {
  source: EntitlementSource;
  /**
   * 利用権の根拠になる契約。
   * own は DB の行、academia / team は仮想契約、none は null。
   */
  subscription: SubscriptionRecord | null;
  /** team のときだけ owner の plan.scope が入る。ほかは plan_id から引く。 */
  planScopeOverride: ServiceScope | null;
}

export interface DecideEntitlementSourceParams {
  userId: string;
  ownSubscription: SubscriptionRecord | null | undefined;
  isAcademia: () => Promise<boolean>;
  getTeamEntitlement: () => Promise<TeamEntitlement | null>;
  now?: Date;
}

/**
 * 期限切れとして canceled に更新されるべき契約は、更新前でも無いものとして扱う。
 * （trialing の期限切れ、cancel_at_period_end の期間終了）
 */
function ignoreExpiredSubscription(
  subscription: SubscriptionRecord | null | undefined,
  now: Date,
): SubscriptionRecord | null {
  if (!subscription || shouldExpireSubscription(subscription, now)) {
    return null;
  }
  return subscription;
}

function takesPriorityOverAcademiaAndTeam(
  subscription: SubscriptionRecord,
): boolean {
  return subscription.status === "active" || subscription.status === "trialing";
}

export async function decideEntitlementSource(
  params: DecideEntitlementSourceParams,
): Promise<EntitlementDecision> {
  const now = params.now ?? new Date();
  const own = ignoreExpiredSubscription(params.ownSubscription, now);

  if (own && takesPriorityOverAcademiaAndTeam(own)) {
    return { source: "own", subscription: own, planScopeOverride: null };
  }

  if (await params.isAcademia()) {
    return {
      source: "academia",
      subscription: {
        user_id: params.userId,
        plan_id: "academia",
        status: "active",
        current_period_end: null,
      },
      planScopeOverride: null,
    };
  }

  const team = await params.getTeamEntitlement();
  if (team) {
    return {
      source: "team",
      subscription: {
        user_id: params.userId,
        plan_id: "team_member",
        status: "active",
        current_period_end: team.current_period_end,
      },
      planScopeOverride: team.scope,
    };
  }

  if (own && isPastDueWithinGrace(own, now)) {
    return { source: "own", subscription: own, planScopeOverride: null };
  }

  return { source: "none", subscription: null, planScopeOverride: null };
}

/** 同じ問い合わせを 2 回走らせないための 1 回限りのキャッシュ。 */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    if (!pending) {
      pending = load();
    }
    return pending;
  };
}

// ---- 切り替え前の比較（新旧の結果が違うときだけ記録する） ----

export interface EntitlementFingerprint {
  planId: string | null;
  status: SubscriptionStatus | null;
  teamScope: ServiceScope | null;
}

export function fingerprintEntitlement(
  subscription:
    | Pick<SubscriptionRecord, "plan_id" | "status">
    | null
    | undefined,
  teamScope: ServiceScope | null,
): EntitlementFingerprint {
  return {
    planId: subscription?.plan_id ?? null,
    status: subscription?.status ?? null,
    teamScope,
  };
}

export function sameEntitlementFingerprint(
  a: EntitlementFingerprint,
  b: EntitlementFingerprint,
): boolean {
  return (
    a.planId === b.planId && a.status === b.status && a.teamScope === b.teamScope
  );
}
