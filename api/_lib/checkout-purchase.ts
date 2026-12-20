import type Stripe from "stripe";

export type SubscriptionForPurchase = Pick<Stripe.Subscription, "status" | "trial_end"> & {
  items: {
    data: Array<{
      quantity?: number | null;
      price: Pick<Stripe.Price, "unit_amount">;
    }>;
  };
};

export type CheckoutSessionForPurchase = Pick<
  Stripe.Checkout.Session,
  "id" | "status" | "payment_status" | "amount_total" | "currency" | "metadata"
> & {
  /** checkout.sessions.retrieve の expand: ["subscription"] で展開したもの。未展開（ID）なら trial 判定しない。 */
  subscription?: string | SubscriptionForPurchase | null;
};

const ZERO_DECIMAL_CURRENCIES = new Set(["jpy"]);

export type CheckoutPurchase = {
  plan: string;
  value: number;
  currency: string;
  transaction_id: string;
  /** トライアル付き申し込み（初回請求がトライアル終了時）のときだけ true。value はプラン価格。 */
  trial?: true;
};

function toMajorUnits(amount: number, currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toLowerCase()) ? amount : amount / 100;
}

/**
 * トライアル付きの申し込みなら、トライアル終了時に請求されるプラン価格（最小単位）を返す。
 * トライアルなし・subscription 未展開・価格が取れない場合は null。
 */
function resolveTrialPlanAmount(
  subscription: CheckoutSessionForPurchase["subscription"],
): number | null {
  if (!subscription || typeof subscription === "string") {
    return null;
  }
  if (subscription.status !== "trialing" || !subscription.trial_end) {
    return null;
  }
  let total = 0;
  for (const item of subscription.items?.data ?? []) {
    const unitAmount = item.price?.unit_amount;
    if (typeof unitAmount !== "number") {
      return null;
    }
    total += unitAmount * (item.quantity ?? 1);
  }
  return total > 0 ? total : null;
}

export class CheckoutPurchaseError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
  ) {
    super(code);
    this.name = "CheckoutPurchaseError";
  }
}

export function resolveCheckoutPurchase(
  session: CheckoutSessionForPurchase,
  userId: string,
): CheckoutPurchase {
  if (session.metadata?.user_id !== userId) {
    throw new CheckoutPurchaseError("checkout_session_forbidden", 403);
  }

  if (session.status !== "complete") {
    throw new CheckoutPurchaseError("checkout_session_incomplete", 409);
  }

  if (
    session.payment_status !== "paid" &&
    session.payment_status !== "no_payment_required"
  ) {
    throw new CheckoutPurchaseError("checkout_session_unpaid", 409);
  }

  const plan = session.metadata?.plan_id;
  if (!plan || session.amount_total === null || !session.currency) {
    throw new CheckoutPurchaseError("checkout_session_missing_purchase_data", 422);
  }

  // トライアル付きの申し込みは amount_total が 0 になる。GA4 の purchase が 0 円にならないよう、
  // トライアル終了時に請求されるプラン価格を value にし、trial: true で区別できるようにする。
  const trialAmount = resolveTrialPlanAmount(session.subscription);
  if (trialAmount !== null) {
    return {
      plan,
      value: toMajorUnits(trialAmount, session.currency),
      currency: session.currency.toUpperCase(),
      transaction_id: session.id,
      trial: true,
    };
  }

  return {
    plan,
    value: toMajorUnits(session.amount_total, session.currency),
    currency: session.currency.toUpperCase(),
    transaction_id: session.id,
  };
}
