import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

// Vercel Cron は CRON_SECRET を `Authorization: Bearer <値>` で送る。
// x-vercel-cron ヘッダーは外部から付けられるので認可には使わない。
export function isAuthorizedCronRequest(params: {
  cronSecret: string | null | undefined;
  authorizationHeader: string | null | undefined;
  isDevelopment: boolean;
}): boolean {
  const { cronSecret, authorizationHeader, isDevelopment } = params;
  if (!cronSecret) {
    return isDevelopment;
  }

  const token = authorizationHeader?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) {
    return false;
  }

  return timingSafeEqual(digest(token), digest(cronSecret));
}
