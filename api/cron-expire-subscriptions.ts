// api/cron-expire-subscriptions.ts
// Vercel Scheduled Function: サブスクリプション期限切れの一括更新

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabaseAdmin } from "./_lib/supabase.js";
import { logger } from "./_lib/logger.js";
import { isAuthorizedCronRequest } from "./_lib/cron-auth.js";
import { FREE_TRIAL_ROW_FILTER } from "./_lib/subscription-expiry.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const authorized = isAuthorizedCronRequest({
    cronSecret: process.env.CRON_SECRET,
    authorizationHeader: req.headers.authorization,
    isDevelopment: process.env.NODE_ENV === "development",
  });
  if (!authorized) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const now = new Date();
  const nowIso = now.toISOString();

  try {
    const { data: canceledByPeriodEnd, error: periodEndError } =
      await supabaseAdmin
        .from("subscriptions")
        .update({
          status: "canceled",
          updated_at: nowIso,
        })
        .eq("cancel_at_period_end", true)
        .lt("current_period_end", nowIso)
        .neq("status", "canceled")
        .select("user_id");

    if (periodEndError) {
      logger.error("cron: period-end update failed", periodEndError);
    }

    const { data: canceledTrials, error: trialError } = await supabaseAdmin
      .from("subscriptions")
      .update({
        status: "canceled",
        updated_at: nowIso,
      })
      .eq("status", "trialing")
      // 無料トライアル行（Stripe 契約なし、または plan_id=trial）だけを対象にする。
      // Stripe 由来の trialing（Checkout で引き継いだトライアル）はトライアル終了時に Stripe が active へ更新するので、
      // webhook の到着前に canceled にしない。条件は isFreeTrialSubscription と同じ。
      .or(FREE_TRIAL_ROW_FILTER)
      .lt("current_period_end", nowIso)
      .select("user_id");

    if (trialError) {
      logger.error("cron: trial update failed", trialError);
    }

    const { data: expiredServiceTrials, error: serviceTrialError } =
      await supabaseAdmin
        .from("service_trials")
        .update({
          status: "expired",
          expired_at: nowIso,
          updated_at: nowIso,
        })
        .eq("status", "trialing")
        .lt("current_period_end", nowIso)
        .select("user_id, service_scope");

    if (serviceTrialError) {
      logger.error("cron: service trial update failed", serviceTrialError);
    }

    const { count: staleActiveCount, error: staleActiveError } =
      await supabaseAdmin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("cancel_at_period_end", false)
        .lt("current_period_end", nowIso)
        .neq("status", "canceled");

    if (staleActiveError) {
      logger.error("cron: stale-active count failed", staleActiveError);
    }

    return res.status(200).json({
      now: nowIso,
      expired_by_period_end: canceledByPeriodEnd?.length ?? 0,
      expired_trials: canceledTrials?.length ?? 0,
      expired_service_trials: expiredServiceTrials?.length ?? 0,
      stale_active_count: staleActiveCount ?? 0,
    });
  } catch (err) {
    logger.error("cron: unexpected error", err as Error);
    return res.status(500).json({ error: "internal_error" });
  }
}
