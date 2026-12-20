// /api/billing-create-checkout-session.ts
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleCorsAndMethods } from "./_lib/http.js";
import { createStripeClient } from "./_lib/stripe.js";
import { getUserFromRequest, supabaseAdmin } from "./_lib/supabase.js";
import { config } from "./_lib/config.js";
import { logger } from "./_lib/logger.js";
import {
  resolveCheckoutPlanSelection,
} from "./_lib/plan-catalog.js";
import { fetchPlanRecord } from "./_lib/plans.js";
import { buildFrontendUrl } from "./_lib/frontend-url.js";
import { hasLiveStripeSubscription } from "./_lib/checkout-guard.js";
import { buildCheckoutTrialParams } from "./_lib/checkout-trial.js";
import { fetchServiceTrialsForUser } from "./_lib/service-trials.js";
import type { ServiceTrialMap } from "./_lib/types.js";

// ================== Stripe クライアント ==================
const stripe = createStripeClient();

// ================== ハンドラ本体 ==================
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCorsAndMethods(req, res, ["POST"])) {
    return;
  }

  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: "not_authenticated" });
    }

    // subscriptions テーブルから stripe_customer_id を探す
    const { data: sub, error: subError } = await supabaseAdmin
      .from("subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (subError) {
      logger.error("subscriptions select error", subError);
      return res.status(500).json({ error: "subscriptions_select_failed" });
    }

    const { plan, currency, plan_id: requestedPlanId } = req.body ?? {};
    const resolvedPlan = resolveCheckoutPlanSelection(requestedPlanId ?? plan, currency);
    if (!resolvedPlan) {
      return res.status(400).json({ error: "invalid_plan" });
    }

    // Stripe 上で有効な契約が残っている間は、チームプランを含めて Checkout を作らない。
    // 2 本目の subscription ができると二重課金になるため、/account（Billing Portal）へ誘導する。
    // academia / admin など Stripe 契約のない active 行は、従来どおり個人プランだけを止める。
    if (
      hasLiveStripeSubscription(sub) ||
      (sub?.status === "active" && !resolvedPlan.isTeamPlan)
    ) {
      return res.status(200).json({
        error: "already_subscribed",
        redirect_url: buildFrontendUrl(req, config.frontend.baseUrl, "/account")
      });
    }

    let stripeCustomerId = sub?.stripe_customer_id as string | undefined;

    // まだ Stripe Customer がなければ作成
    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: user.email || undefined,
        metadata: {
          user_id: user.id
        }
      });

      stripeCustomerId = customer.id;

      // Supabase 側に保存
      if (!sub) {
        const { error: insertError } = await supabaseAdmin
          .from("subscriptions")
          .insert({
            user_id: user.id,
            stripe_customer_id: stripeCustomerId,
            status: "none"
          });

        if (insertError) {
          logger.error("subscriptions insert error", insertError);
          return res.status(500).json({ error: "subscriptions_insert_failed" });
        }
      } else {
        const { error: updateError } = await supabaseAdmin
          .from("subscriptions")
          .update({ stripe_customer_id: stripeCustomerId })
          .eq("user_id", user.id);

        if (updateError) {
          logger.error("subscriptions update error", updateError);
          return res.status(500).json({ error: "subscriptions_update_failed" });
        }
      }
    }

    const planRecord = await fetchPlanRecord(resolvedPlan.planId);
    const priceId = planRecord?.stripePriceId ?? null;
    if (!priceId) {
      logger.error("missing stripe price id for plan", undefined, {
        requestedPlanId: requestedPlanId ?? plan,
        resolvedPlanId: resolvedPlan.planId,
      });
      return res.status(500).json({ error: "missing_stripe_price_id" });
    }

    // 無料トライアル中なら、残り期間を Stripe の trial_end に引き継ぎ、終了日時まで課金しない。
    // トライアルの取得に失敗しても申し込みは止めず、従来どおり即時課金にする。
    let serviceTrials: ServiceTrialMap | null = null;
    try {
      serviceTrials = await fetchServiceTrialsForUser(supabaseAdmin, user.id);
    } catch {
      logger.warn("checkout: service trials lookup failed, continuing without trial carry-over", {
        userId: user.id,
      });
    }
    const trial = buildCheckoutTrialParams({
      planScope: resolvedPlan.scope,
      isTeamPlan: resolvedPlan.isTeamPlan,
      currency: resolvedPlan.currency,
      subscription: sub,
      serviceTrials,
      now: new Date(),
    });

    // Checkout セッション作成
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      line_items: [
        {
          price: priceId,
          quantity: 1
        }
      ],
      success_url: buildFrontendUrl(
        req,
        config.frontend.baseUrl,
        "/billing/success?session_id={CHECKOUT_SESSION_ID}",
      ),
      cancel_url: buildFrontendUrl(req, config.frontend.baseUrl, "/billing/cancel"),
      subscription_data: {
        ...(trial ? { trial_end: trial.trialEnd } : {}),
        metadata: {
          user_id: user.id,
          plan_id: resolvedPlan.planId,
          canonical_plan_id: resolvedPlan.canonicalPlanId,
        }
      },
      ...(trial ? { custom_text: { submit: { message: trial.submitMessage } } } : {}),
      metadata: {
        user_id: user.id,
        plan_id: resolvedPlan.planId,
        canonical_plan_id: resolvedPlan.canonicalPlanId,
      }
    });

    return res.status(200).json({ url: session.url });
  } catch (err: any) {
    logger.error("Stripe checkout error:", err);
    return res.status(500).json({ error: "checkout_session_failed" });
  }
}
