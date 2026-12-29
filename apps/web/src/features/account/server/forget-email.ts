import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { eraseDeletedAccountEmail } from "@/lib/db/deleted-accounts";
import { forgetEmailDeliveries } from "@/lib/email-deliveries";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";

/**
 * Removes what is still held under an email after its owner asked to be deleted:
 * the record of what was sent to it, and the email of any account deleted
 * earlier. The names in history stay. The
 * account is already gone, so a failure is reported and never fails the deletion.
 */
export async function forgetEmail(
  serviceClient: SupabaseClient,
  email: string | null | undefined,
  context: string,
): Promise<{ failed: boolean }> {
  if (!email) return { failed: false };
  const results = await Promise.allSettled([
    forgetEmailDeliveries(serviceClient, email).then(({ error }) => {
      if (error) throw error;
    }),
    eraseDeletedAccountEmail(serviceClient, email),
  ]);
  const failures = results.filter((result) => result.status === "rejected");
  for (const { reason } of failures) {
    Sentry.captureException(reason, { extra: { context } });
    logger.error({ error: reason, context }, "A deletion left records under the email");
  }
  return { failed: failures.length > 0 };
}
