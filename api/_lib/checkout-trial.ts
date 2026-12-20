// api/_lib/checkout-trial.ts
//
// 無料トライアル中に有料プランへ申し込んだとき、トライアルの残り期間を
// Stripe の trial_end として引き継ぐ。トライアル終了日時までは課金しない。
//
// 対象にするトライアル:
//   - service_trials の trialing（通常のサービス別トライアル。購入プランの scope に含まれるもの）
//   - subscriptions の trialing で Stripe 契約を持たない行（campaign 再付与の bundle trial）
// チームプランには適用しない（理由は resolveRemainingTrialEnd のコメント参照）。

import { isServiceTrialActive } from "./service-trials.js";
import type {
  AccessibleScope,
  ServiceScope,
  ServiceTrialMap,
  SubscriptionRecord,
} from "./types.js";

/** Stripe Checkout は subscription_data.trial_end が作成時から48時間以上先であることを求める。 */
export const STRIPE_MIN_TRIAL_LEAD_MS = 48 * 60 * 60 * 1000;
/** 時計のずれと API 呼び出しまでの時間の余裕。 */
export const TRIAL_END_SAFETY_MARGIN_MS = 10 * 60 * 1000;

function parseDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function scopesCoveredByPlan(scope: ServiceScope): AccessibleScope[] {
  return scope === "bundle" ? ["viz", "prep"] : [scope];
}

/**
 * 購入しようとしているプランに引き継げる、トライアルの終了日時を返す。無ければ null。
 *
 * - viz / prep プランは、同じ scope の service trial だけを見る。
 * - bundle プランは viz / prep のうち遅く終わるほうを使う（どちらの残り日数も失わせない）。
 * - campaign の bundle trial（Stripe 契約の無い subscriptions.trialing）はどのプランにも使える。
 * - チームプランは null。service trial は 1 アカウント 1 回の個人の体験枠で、
 *   チーム（5〜30席の年額契約）全体の課金開始を個人の体験期間に合わせる仕様は無い。
 *   また、メンバーの権限継承（group.ts）は owner の status=active だけを見るため、
 *   owner が Stripe の trialing だとメンバーが使えなくなる。
 */
export function resolveRemainingTrialEnd(params: {
  planScope: ServiceScope;
  isTeamPlan: boolean;
  subscription:
    | Pick<SubscriptionRecord, "status" | "current_period_end" | "stripe_subscription_id">
    | null
    | undefined;
  serviceTrials: ServiceTrialMap | null | undefined;
  now: Date;
}): Date | null {
  const { planScope, isTeamPlan, subscription, serviceTrials, now } = params;
  if (isTeamPlan) {
    return null;
  }

  const candidates: Date[] = [];

  for (const scope of scopesCoveredByPlan(planScope)) {
    const trial = serviceTrials?.[scope];
    if (trial && isServiceTrialActive(trial, now)) {
      const end = parseDate(trial.current_period_end);
      if (end) {
        candidates.push(end);
      }
    }
  }

  const hasStripeSubscription =
    typeof subscription?.stripe_subscription_id === "string" &&
    subscription.stripe_subscription_id.length > 0;
  if (subscription?.status === "trialing" && !hasStripeSubscription) {
    const end = parseDate(subscription.current_period_end);
    if (end && end > now) {
      candidates.push(end);
    }
  }

  if (candidates.length === 0) {
    return null;
  }
  return new Date(Math.max(...candidates.map((date) => date.getTime())));
}

/**
 * Stripe に渡せる trial_end（Unix 秒）を返す。48時間（＋余裕）未満なら null（即時課金）。
 */
export function toStripeTrialEnd(trialEnd: Date | null, now: Date): number | null {
  if (!trialEnd) {
    return null;
  }
  if (trialEnd.getTime() - now.getTime() < STRIPE_MIN_TRIAL_LEAD_MS + TRIAL_END_SAFETY_MARGIN_MS) {
    return null;
  }
  return Math.floor(trialEnd.getTime() / 1000);
}

export function formatTrialEndDate(trialEndEpochSeconds: number, currency: string): string {
  const date = new Date(trialEndEpochSeconds * 1000);
  if (currency === "jpy") {
    return new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(date);
  }
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date)} (UTC)`;
}

/**
 * Checkout の支払いボタン近くに出す説明。Stripe 標準の表示は「◯日間無料」と
 * 「本日のお支払い ¥0」が中心で、いつ課金が始まるかが分かりにくいので日付を明示する。
 * 価格ページの言語と通貨は揃っている（ja=jpy, en=usd）ため、通貨で文面を選ぶ。
 */
export function buildTrialSubmitMessage(trialEndEpochSeconds: number, currency: string): string {
  const date = formatTrialEndDate(trialEndEpochSeconds, currency);
  if (currency === "jpy") {
    return `無料トライアルの残り期間を引き継ぎます。${date}までは料金はかからず、${date}に初回の料金が請求されます。それまでに解約すれば請求されません。`;
  }
  return `Your remaining free trial carries over. You won't be charged until ${date}, when your first payment is collected. Cancel before then and you won't be charged.`;
}

/**
 * Checkout セッション作成パラメータのうち、トライアル引き継ぎに関わる部分。
 * 引き継げない場合は null（従来どおり即時課金）。
 */
export function buildCheckoutTrialParams(params: {
  planScope: ServiceScope;
  isTeamPlan: boolean;
  currency: string;
  subscription:
    | Pick<SubscriptionRecord, "status" | "current_period_end" | "stripe_subscription_id">
    | null
    | undefined;
  serviceTrials: ServiceTrialMap | null | undefined;
  now: Date;
}): { trialEnd: number; submitMessage: string } | null {
  const trialEnd = toStripeTrialEnd(resolveRemainingTrialEnd(params), params.now);
  if (trialEnd === null) {
    return null;
  }
  return {
    trialEnd,
    submitMessage: buildTrialSubmitMessage(trialEnd, params.currency),
  };
}
