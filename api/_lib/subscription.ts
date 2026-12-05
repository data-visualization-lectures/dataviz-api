// api/_lib/subscription.ts

import { AuthenticatedUser, supabaseAdmin } from "./supabase.js";
import { isAcademiaEmail } from "./academia.js";
import { getActiveGroupSubscription } from "./group.js";
import { logger } from "./logger.js";
import { hasAccessibleScope, resolveEntitlements } from "./entitlements.js";
import { fetchPlanScope } from "./plans.js";
import { resolveRequiredScopeFromApp } from "./app-registry.js";
import { config } from "./config.js";
import { fetchServiceTrialsForUser } from "./service-trials.js";
import { hasActiveSubscriptionAccess } from "./past-due-grace.js";
import { once, type TeamEntitlement } from "./entitlement-resolver.js";
import { logEntitlementRuleDiff } from "./entitlement-shadow.js";
import type { AccessibleScope, ServiceScope, SubscriptionRecord } from "./types.js";

export interface SubscriptionAccessOptions {
    appName?: string | null;
    requiredScope?: ServiceScope | AccessibleScope | null;
}

export interface ResolvedSubscriptionAccess {
    hasSubscription: boolean;
    shouldAllow: boolean;
    scopeAllowed: boolean;
    requiredScope: ServiceScope | AccessibleScope | null;
    subscriptionScope: ServiceScope | null;
    accessibleScopes: AccessibleScope[];
    subscription: SubscriptionRecord | null;
}

interface EffectiveSubscriptionResolution {
    subscription: SubscriptionRecord | null;
    planScopeOverride: ServiceScope | null;
    ownSubscription: SubscriptionRecord | null;
}

interface EntitlementLookups {
    isAcademia: () => Promise<boolean>;
    getTeamEntitlement: () => Promise<TeamEntitlement | null>;
}

async function resolveEffectiveSubscription(
    user: AuthenticatedUser,
    lookups: EntitlementLookups,
): Promise<EffectiveSubscriptionResolution> {
    // 1. Check DB for a subscription with currently allowed access.
    // cancel_at_period_end は現行の判定では使わない。新しい規則との比較用に読む。
    const { data: subscription, error } = await supabaseAdmin
        .from("subscriptions")
        .select("user_id, plan_id, status, current_period_end, past_due_grace_until, cancel_at_period_end")
        .eq("user_id", user.id)
        .maybeSingle();

    let effectiveSubscription: SubscriptionRecord | null = null;
    if (subscription) {
        if (subscription.status === "trialing") {
            const periodEnd = subscription.current_period_end
                ? new Date(subscription.current_period_end)
                : null;
            if (periodEnd && periodEnd >= new Date()) {
                effectiveSubscription = subscription as SubscriptionRecord;
            }
            // 期限切れの trialing はアクセス不可 → 以降のチェックへ
        } else {
            if (hasActiveSubscriptionAccess(subscription as SubscriptionRecord)) {
                effectiveSubscription = subscription as SubscriptionRecord;
            }
        }
    }

    // 2. Academia check as fallback
    // アカデミア会員（無料付与）判定
    // DBに有効なサブスクリプションがない、かつ大学ドメインの場合に付与
    if (!effectiveSubscription && (await lookups.isAcademia())) {
        effectiveSubscription = {
            user_id: user.id,
            plan_id: "academia",
            status: "active",
            current_period_end: null,
        };
    }

    // 3. グループ所属チェック: owner の active team 契約を、個人契約がない場合だけ継承する。
    // 継承 scope は DB 上の team_member ではなく owner の plan.scope を正にする。
    let planScopeOverride: ServiceScope | null = null;
    if (!effectiveSubscription) {
        const groupSub = await lookups.getTeamEntitlement();
        if (groupSub) {
            planScopeOverride = groupSub.scope;
            effectiveSubscription = {
                user_id: user.id,
                plan_id: "team_member",
                status: "active",
                current_period_end: groupSub.current_period_end,
            };
        }
    }

    // Error logging if needed, or simply return false
    if (error) {
        logger.error("checkSubscription error", error as Error, { userId: user.id });
    }

    return {
        subscription: effectiveSubscription,
        planScopeOverride,
        ownSubscription: (subscription as SubscriptionRecord | null) ?? null,
    };
}

export async function resolveSubscriptionAccess(
    user: AuthenticatedUser,
    opts: SubscriptionAccessOptions = {},
): Promise<ResolvedSubscriptionAccess> {
    const lookups: EntitlementLookups = {
        isAcademia: once(async () => !!user.email && (await isAcademiaEmail(user.email))),
        getTeamEntitlement: once(() => getActiveGroupSubscription(user.id)),
    };
    const [effective, serviceTrials] = await Promise.all([
        resolveEffectiveSubscription(user, lookups),
        fetchServiceTrialsForUser(supabaseAdmin, user.id),
    ]);
    const effectiveSubscription = effective.subscription;
    const planScope =
        effective.planScopeOverride ?? (await fetchPlanScope(effectiveSubscription?.plan_id));
    const entitlements = resolveEntitlements({
        subscription: effectiveSubscription,
        planScope,
        serviceTrials,
    });
    await logEntitlementRuleDiff({
        path: "gate",
        userId: user.id,
        ownSubscription: effective.ownSubscription,
        current: {
            subscription: effectiveSubscription,
            teamScope: effective.planScopeOverride,
            entitlements,
        },
        subscriptionWhenNoEntitlement: null,
        serviceTrials,
        ...lookups,
        fetchPlanScope,
    });
    const requiredScope =
        opts.requiredScope ?? resolveRequiredScopeFromApp(opts.appName);
    const scopeAllowed = hasAccessibleScope({
        requiredScope,
        subscriptionScope: entitlements.subscriptionScope,
        accessibleScopes: entitlements.accessibleScopes,
    });

    return {
        hasSubscription: entitlements.isSubscribed,
        shouldAllow: entitlements.isSubscribed && (
            !config.subscription.scopeEnforcementEnabled || scopeAllowed
        ),
        scopeAllowed,
        requiredScope,
        subscriptionScope: entitlements.subscriptionScope,
        accessibleScopes: entitlements.accessibleScopes,
        subscription: effectiveSubscription,
    };
}

export async function checkSubscription(
    user: AuthenticatedUser,
    opts: SubscriptionAccessOptions = {},
): Promise<boolean> {
    const access = await resolveSubscriptionAccess(user, opts);
    return access.shouldAllow;
}
