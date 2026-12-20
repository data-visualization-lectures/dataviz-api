import test from "node:test";
import assert from "node:assert/strict";

import {
  STRIPE_MIN_TRIAL_LEAD_MS,
  TRIAL_END_SAFETY_MARGIN_MS,
  buildCheckoutTrialParams,
  buildTrialSubmitMessage,
  resolveRemainingTrialEnd,
  toStripeTrialEnd,
} from "./checkout-trial.ts";
import type { ServiceTrialMap, ServiceTrialRecord } from "./types.ts";

const NOW = new Date("2027-01-01T00:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function at(msFromNow: number): string {
  return new Date(NOW.getTime() + msFromNow).toISOString();
}

function serviceTrial(
  scope: "viz" | "prep",
  overrides: Partial<ServiceTrialRecord> = {},
): ServiceTrialRecord {
  return {
    user_id: "user-1",
    service_scope: scope,
    status: "trialing",
    started_at: at(-4 * DAY),
    current_period_end: at(10 * DAY),
    expired_at: null,
    ...overrides,
  };
}

function trials(partial: Partial<ServiceTrialMap>): ServiceTrialMap {
  return { viz: null, prep: null, ...partial };
}

// ---- resolveRemainingTrialEnd ----

test("viz プランは viz の service trial の終了日時を引き継ぐ", () => {
  const end = resolveRemainingTrialEnd({
    planScope: "viz",
    isTeamPlan: false,
    subscription: null,
    serviceTrials: trials({ viz: serviceTrial("viz") }),
    now: NOW,
  });
  assert.equal(end?.toISOString(), at(10 * DAY));
});

test("viz プランは prep の service trial を引き継がない（別サービスの体験枠）", () => {
  const end = resolveRemainingTrialEnd({
    planScope: "viz",
    isTeamPlan: false,
    subscription: null,
    serviceTrials: trials({ prep: serviceTrial("prep") }),
    now: NOW,
  });
  assert.equal(end, null);
});

test("bundle プランは viz / prep のうち遅く終わるほうを使う", () => {
  const end = resolveRemainingTrialEnd({
    planScope: "bundle",
    isTeamPlan: false,
    subscription: null,
    serviceTrials: trials({
      viz: serviceTrial("viz", { current_period_end: at(3 * DAY) }),
      prep: serviceTrial("prep", { current_period_end: at(12 * DAY) }),
    }),
    now: NOW,
  });
  assert.equal(end?.toISOString(), at(12 * DAY));
});

test("eligible（未開始）・expired・期限切れの trialing は引き継がない", () => {
  for (const trial of [
    serviceTrial("viz", { status: "eligible", started_at: null, current_period_end: null }),
    serviceTrial("viz", { status: "expired", expired_at: at(-1 * DAY) }),
    serviceTrial("viz", { current_period_end: at(-1 * HOUR) }),
  ]) {
    const end = resolveRemainingTrialEnd({
      planScope: "viz",
      isTeamPlan: false,
      subscription: null,
      serviceTrials: trials({ viz: trial }),
      now: NOW,
    });
    assert.equal(end, null, trial.status);
  }
});

test("campaign の bundle trial（Stripe 契約の無い subscriptions.trialing）はどのプランにも引き継ぐ", () => {
  const end = resolveRemainingTrialEnd({
    planScope: "prep",
    isTeamPlan: false,
    subscription: {
      status: "trialing",
      current_period_end: at(7 * DAY),
      stripe_subscription_id: null,
    },
    serviceTrials: trials({}),
    now: NOW,
  });
  assert.equal(end?.toISOString(), at(7 * DAY));
});

test("Stripe 契約を持つ trialing 行は引き継ぎ元にしない", () => {
  const end = resolveRemainingTrialEnd({
    planScope: "viz",
    isTeamPlan: false,
    subscription: {
      status: "trialing",
      current_period_end: at(7 * DAY),
      stripe_subscription_id: "sub_1",
    },
    serviceTrials: trials({}),
    now: NOW,
  });
  assert.equal(end, null);
});

test("チームプランにはトライアルを引き継がない", () => {
  const end = resolveRemainingTrialEnd({
    planScope: "bundle",
    isTeamPlan: true,
    subscription: { status: "trialing", current_period_end: at(7 * DAY), stripe_subscription_id: null },
    serviceTrials: trials({ viz: serviceTrial("viz"), prep: serviceTrial("prep") }),
    now: NOW,
  });
  assert.equal(end, null);
});

test("service trial が取得できなかった（null）場合は引き継がない", () => {
  const end = resolveRemainingTrialEnd({
    planScope: "viz",
    isTeamPlan: false,
    subscription: null,
    serviceTrials: null,
    now: NOW,
  });
  assert.equal(end, null);
});

// ---- toStripeTrialEnd（Stripe の48時間ルール） ----

test("終了まで48時間＋余裕以上あれば Unix 秒を返す", () => {
  const end = new Date(NOW.getTime() + STRIPE_MIN_TRIAL_LEAD_MS + TRIAL_END_SAFETY_MARGIN_MS);
  assert.equal(toStripeTrialEnd(end, NOW), Math.floor(end.getTime() / 1000));
});

test("終了まで48時間＋余裕未満なら null（即時課金）", () => {
  for (const ms of [
    STRIPE_MIN_TRIAL_LEAD_MS + TRIAL_END_SAFETY_MARGIN_MS - 1,
    STRIPE_MIN_TRIAL_LEAD_MS,
    47 * HOUR,
    1 * HOUR,
  ]) {
    assert.equal(toStripeTrialEnd(new Date(NOW.getTime() + ms), NOW), null, String(ms));
  }
  assert.equal(toStripeTrialEnd(null, NOW), null);
});

// ---- 表示文面 ----

test("円建ては日本時間の日付で「◯年◯月◯日まで無料、その日に請求」と表示する", () => {
  // 2027-01-10T16:00Z は日本時間 1月11日 01:00
  const epoch = Math.floor(new Date("2027-01-10T16:00:00.000Z").getTime() / 1000);
  const message = buildTrialSubmitMessage(epoch, "jpy");
  assert.match(message, /2027年1月11日までは料金はかからず、2027年1月11日に初回の料金が請求されます/);
  assert.ok(message.length <= 1200, "Stripe custom_text の上限");
});

test("ドル建ては英語・UTC の日付で表示する", () => {
  const epoch = Math.floor(new Date("2027-01-10T16:00:00.000Z").getTime() / 1000);
  const message = buildTrialSubmitMessage(epoch, "usd");
  assert.match(message, /You won't be charged until January 10, 2027 \(UTC\)/);
});

// ---- buildCheckoutTrialParams ----

test("トライアル残り10日の viz 購入: trial_end と文面を返す", () => {
  const result = buildCheckoutTrialParams({
    planScope: "viz",
    isTeamPlan: false,
    currency: "jpy",
    subscription: null,
    serviceTrials: trials({ viz: serviceTrial("viz") }),
    now: NOW,
  });
  assert.deepEqual(result?.trialEnd, Math.floor((NOW.getTime() + 10 * DAY) / 1000));
  assert.match(result?.submitMessage ?? "", /無料トライアルの残り期間を引き継ぎます/);
});

test("トライアル残り1日: null（従来どおり即時課金）", () => {
  const result = buildCheckoutTrialParams({
    planScope: "viz",
    isTeamPlan: false,
    currency: "jpy",
    subscription: null,
    serviceTrials: trials({ viz: serviceTrial("viz", { current_period_end: at(1 * DAY) }) }),
    now: NOW,
  });
  assert.equal(result, null);
});
