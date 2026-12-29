import type { SupabaseClient } from "@supabase/supabase-js";
import logger from "@/lib/logger";

type AuditRow = Record<string, unknown> & { action: string };

/**
 * Records something that has already happened. supabase-js returns an insert's
 * error rather than throwing it, so it is logged here, and neither kind fails
 * the finished action.
 */
export async function writeAuditLog(
  client: Pick<SupabaseClient, "from">,
  rows: AuditRow | AuditRow[],
): Promise<void> {
  const first = Array.isArray(rows) ? rows[0] : rows;
  if (!first) return;
  const context = { action: first.action, orgId: first.org_id ?? null };
  try {
    const { error } = await client.from("audit_log").insert(rows);
    if (error) logger.error({ error, ...context }, "Audit log write failed");
  } catch (error) {
    logger.error({ error, ...context }, "Audit log write failed");
  }
}
