import type { AccessibleScope, ServiceTrialRecord } from "./types.js";

export type ServiceTrialStartedSignal = {
  service_scope: AccessibleScope;
  started_at: string | null;
  current_period_end: string | null;
};

export function createServiceTrialStartedSignal(
  trial:
    | Pick<
        ServiceTrialRecord,
        "service_scope" | "started_at" | "current_period_end"
      >
    | null
    | undefined,
): ServiceTrialStartedSignal | null {
  if (!trial) {
    return null;
  }

  return {
    service_scope: trial.service_scope,
    started_at: trial.started_at ?? null,
    current_period_end: trial.current_period_end ?? null,
  };
}

/**
 * Stripe の顧客だけを作った行か（status=none で Stripe の契約がない）。
 * 申込画面で「決済に進む」を押す、または支払い設定画面を開くと、契約の有無にかかわらずこの行ができる。
 * 決済せずに戻った人は何も契約していないので、無料体験の開始を止める「契約の記録」には数えない。
 */
export function isCustomerOnlySubscriptionRecord(
  subscription:
    | { status?: string | null; stripe_subscription_id?: string | null }
    | null
    | undefined,
): boolean {
  if (!subscription) {
    return false;
  }
  return (
    subscription.status === "none" &&
    (subscription.stripe_subscription_id ?? "") === ""
  );
}

export function canStartEligibleServiceTrial(params: {
  requestedServiceScope: AccessibleScope | null | undefined;
  accessibleScopes: readonly AccessibleScope[];
  serviceTrial: Pick<ServiceTrialRecord, "status"> | null | undefined;
  hasSubscriptionRecord: boolean;
}): boolean {
  const {
    requestedServiceScope,
    accessibleScopes,
    serviceTrial,
    hasSubscriptionRecord,
  } = params;

  if (!requestedServiceScope) {
    return false;
  }

  if (hasSubscriptionRecord) {
    return false;
  }

  return (
    !accessibleScopes.includes(requestedServiceScope) &&
    serviceTrial?.status === "eligible"
  );
}
