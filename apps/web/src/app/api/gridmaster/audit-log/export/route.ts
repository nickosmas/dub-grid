import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { refuseActionBurst } from "@/lib/platform-impact";
import { getServiceClient } from "@/lib/supabase-service";
import { validateCsrfOrigin } from "@/lib/csrf";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import logger from "@/lib/logger";
import { enrichAuditRows } from "@/lib/audit/enrich";
import { fetchFilteredAuditRows } from "@/lib/audit/server-query";

const exportSchema = z.object({
  orgId: z.guid().optional(),
  action: z.string().min(1).optional(),
  actionPrefix: z.string().min(1).optional(),
  resourceType: z.string().min(1).optional(),
  actorId: z.guid().optional(),
  target: z.string().min(1).max(200).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  highRiskOnly: z.boolean().optional().default(false),
  limit: z.number().int().min(1).max(5000).optional().default(1000),
});

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) {
    return csrfError;
  }

  try {
    const auth = await requirePlatformPermission(req, "activity.read");
    if ("response" in auth) {
      return auth.response;
    }
    // An export copies every organization's audit trail out of DubGrid, so it
    // needs the same fresh proof as any other export (41d3, F-17).
    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) {
      return assurance.response;
    }
    const burst = await refuseActionBurst(req, auth.user);
    if (burst) return burst;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }

    const parsed = exportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    const serviceClient = getServiceClient();
    const rows = await fetchFilteredAuditRows(serviceClient, parsed.data, "platform");
    const entries = await enrichAuditRows(serviceClient, rows, { includeOrigin: true });

    const exportedAt = new Date().toISOString();
    await writeGridmasterAuditLog({
      serviceClient,
      actor: auth.user,
      action: "audit.exported",
      resourceType: "audit_log",
      orgId: parsed.data.orgId ?? null,
      details: {
        filters: parsed.data,
        rowCount: entries.length,
        exportedAt,
      },
      request: req,
    });

    return NextResponse.json({
      exportedAt,
      rowCount: entries.length,
      entries,
    });
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/audit-log/export" },
      "gridmaster audit export POST failed",
    );
    return NextResponse.json(
      { error: "We couldn't export the activity log. Try again." },
      { status: 500 },
    );
  }
}
