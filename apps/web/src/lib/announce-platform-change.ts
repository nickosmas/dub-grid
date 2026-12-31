import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";

/**
 * Tells every open page that DubGrid's switches or messages changed, so it
 * reads them again. Call it once the new answer is what a read returns. The
 * change itself is already saved, so a failure is only recorded.
 */
export async function announcePlatformChange(
  db: SupabaseClient,
  table: "platform_feature_flags" | "platform_messages",
): Promise<void> {
  const { error } = await db.rpc("announce_platform_change", { p_table: table });
  if (!error) return;
  logger.error({ error, table }, "Failed to announce a platform change to open pages");
  Sentry.captureException(error, { extra: { context: "announce-platform-change", table } });
}
