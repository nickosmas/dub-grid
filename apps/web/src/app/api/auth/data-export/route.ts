import { NextRequest, NextResponse } from "next/server";
import { auditOrigin } from "@/lib/audit/origin";
import { writeAuditLog } from "@/lib/audit/write";
import { getServiceClient } from "@/lib/supabase-service";
import { buildDataCopy, dataCopyResponse } from "@/features/account/server/data-copy";
import { forbidIfSandboxCookie, requireSensitiveActionAuth } from "@/lib/api-auth";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";

/**
 * GET /api/auth/data-export
 * GDPR Article 20: Right to data portability.
 * Returns all user data as a downloadable JSON file.
 * Rate limited to one export per hour.
 */
const GDPR_EXPORT_AUDIT_ACTION = "data.portability_exported";

export async function GET(req: NextRequest) {
  const sandboxBlock = forbidIfSandboxCookie(req);
  if (sandboxBlock) return sandboxBlock;

  try {
    const auth = await requireSensitiveActionAuth(req);
    if ("response" in auth) return auth.response;
    const { user } = auth;

    const userId = user.id;
    const serviceClient = getServiceClient();

    // Rate limit: one export per hour
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: recentExports, error: recentError } = await serviceClient
      .from("audit_log")
      .select("*", { count: "exact", head: true })
      .eq("actor_id", userId)
      .eq("action", GDPR_EXPORT_AUDIT_ACTION)
      .gte("created_at", oneHourAgo);

    if (recentError) throw recentError;
    if ((recentExports ?? 0) > 0) {
      return NextResponse.json(
        { error: "You can export once an hour. Try again a bit later." },
        { status: 429 },
      );
    }

    const copy = await buildDataCopy(serviceClient, { userId, email: user.email ?? null });

    // Log the export to audit trail
    await writeAuditLog(serviceClient, {
      ...(await auditOrigin()),
      actor_id: userId,
      actor_email: user.email,
      action: GDPR_EXPORT_AUDIT_ACTION,
      resource_type: "data_export",
      resource_id: userId,
      details: {
        employee_count: copy.employees.length,
        schedule_record_count: copy.schedule_cells.length,
      },
    });

    return dataCopyResponse(copy);
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "data-export" } });
    logger.error({ error: err }, "Data export failed");
    return NextResponse.json({ error: "Couldn't export your data. Try again." }, { status: 500 });
  }
}
