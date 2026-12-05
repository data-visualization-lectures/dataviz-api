import type { VercelRequest } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import type { AuthenticatedUser } from "./types.js";
import type { Database } from "./database.types.js";
import { config } from "./config.js";
import { logger } from "./logger.js";

// 既存のインポートパスを維持するため再エクスポート
export type { AuthenticatedUser };

export const supabaseAdmin = createClient<Database>(
  config.supabase.url,
  config.supabase.serviceRoleKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

export async function getUserFromRequest(
  req: VercelRequest
): Promise<AuthenticatedUser | null> {
  const header =
    (req.headers["authorization"] as string | undefined) ??
    (req.headers["Authorization"] as string | undefined);

  if (!header || !header.toLowerCase().startsWith("bearer ")) {
    return null;
  }

  const token = header.slice("bearer ".length);

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    logger.error("getUserFromRequest failed", error ?? undefined);
    return null;
  }

  return {
    id: data.user.id,
    email: data.user.email ?? "",
  };
}
