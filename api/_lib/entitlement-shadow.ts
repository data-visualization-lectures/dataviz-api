// api/_lib/entitlement-shadow.ts
//
// 権限解決を entitlement-resolver.ts の規則へ切り替える前の比較。
// 現行の結果はそのまま使い、新しい規則の結果と違うときだけ記録する。
// 切り替えが済んだらこのファイルごと削除する。

import {
  decideEntitlementSource,
  fingerprintEntitlement,
  sameEntitlementFingerprint,
  type TeamEntitlement,
} from "./entitlement-resolver.js";
import { resolveEntitlements, type ResolvedEntitlements } from "./entitlements.js";
import { logger } from "./logger.js";
import type {
  ServiceScope,
  ServiceTrialMap,
  SubscriptionRecord,
} from "./types.js";

export interface EntitlementRuleDiffParams {
  path: "me" | "gate";
  userId: string;
  /** DB の本人の契約行 */
  ownSubscription: SubscriptionRecord | null | undefined;
  /** 現行の規則が選んだ契約と、その結果 */
  current: {
    subscription: SubscriptionRecord | null | undefined;
    teamScope: ServiceScope | null;
    entitlements: ResolvedEntitlements;
  };
  /**
   * 利用権が無いときに現行が返す契約。
   * /api/me は表示用に本人の行を返し、ゲートは null を返す。
   */
  subscriptionWhenNoEntitlement: SubscriptionRecord | null | undefined;
  serviceTrials: ServiceTrialMap | null;
  isAcademia: () => Promise<boolean>;
  getTeamEntitlement: () => Promise<TeamEntitlement | null>;
  fetchPlanScope: (planId: string | null | undefined) => Promise<ServiceScope | null>;
}

export async function logEntitlementRuleDiff(
  params: EntitlementRuleDiffParams,
): Promise<void> {
  try {
    const decision = await decideEntitlementSource({
      userId: params.userId,
      ownSubscription: params.ownSubscription,
      isAcademia: params.isAcademia,
      getTeamEntitlement: params.getTeamEntitlement,
    });
    const nextSubscription =
      decision.subscription ?? params.subscriptionWhenNoEntitlement ?? null;

    const currentFingerprint = fingerprintEntitlement(
      params.current.subscription,
      params.current.teamScope,
    );
    const nextFingerprint = fingerprintEntitlement(
      nextSubscription,
      decision.planScopeOverride,
    );
    if (sameEntitlementFingerprint(currentFingerprint, nextFingerprint)) {
      return;
    }

    const nextPlanScope =
      decision.planScopeOverride ??
      (await params.fetchPlanScope(nextSubscription?.plan_id));
    const nextEntitlements = resolveEntitlements({
      subscription: nextSubscription,
      planScope: nextPlanScope,
      serviceTrials: params.serviceTrials,
    });

    logger.info("entitlement_rule_diff", {
      path: params.path,
      userId: params.userId,
      ownStatus: params.ownSubscription?.status ?? null,
      ownPlanId: params.ownSubscription?.plan_id ?? null,
      current: {
        ...currentFingerprint,
        subscriptionScope: params.current.entitlements.subscriptionScope,
        accessibleScopes: params.current.entitlements.accessibleScopes,
      },
      next: {
        ...nextFingerprint,
        source: decision.source,
        subscriptionScope: nextEntitlements.subscriptionScope,
        accessibleScopes: nextEntitlements.accessibleScopes,
      },
    });
  } catch (error) {
    logger.warn("entitlement_rule_diff check failed", {
      path: params.path,
      userId: params.userId,
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}
