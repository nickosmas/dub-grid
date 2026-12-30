import { NextRequest, NextResponse } from "next/server";
import { auditOrigin } from "@/lib/audit/origin";
import { API_ERRORS } from "@dubgrid/client-errors";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { z } from "zod";
import {
  canSeeContactDetails,
  fetchHiddenPeople,
  requireOrgPermissions,
} from "@/app/api/shared/permissions";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { isFeatureEnabled } from "@/lib/feature-flags";
import {
  buildOperationsReportCsv,
  buildOperationsReportPdf,
  isOperationsReportType,
  loadOperationsReport,
} from "@/features/reports/server/operations";
import { apiErrorResponse } from "@/lib/error-handling";
import { operationsQuerySchema, parseOperationsFilters, parseOperationsRange } from "../params";
import { OUTAGE_REASONS, outageMessage } from "@/lib/feature-outage";

export const dynamic = "force-dynamic";

const exportQuerySchema = operationsQuerySchema.extend({
  report: z.string().min(1),
  format: z.enum(["csv", "pdf"]).optional().default("csv"),
  /** The column the person sorted the preview by; an index past the last column is ignored. */
  sortColumn: z.string().regex(/^\d+$/).transform(Number).optional(),
  sortDir: z.enum(["asc", "desc"]).optional(),
});

export async function GET(req: NextRequest) {
  const parsed = exportQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!parsed.success || !isOperationsReportType(parsed.data.report)) {
    return NextResponse.json({ error: "Choose a valid report before exporting." }, { status: 400 });
  }

  let range;
  let filters;
  try {
    range = parseOperationsRange(parsed.data);
    filters = parseOperationsFilters(parsed.data, range);
  } catch (error) {
    return apiErrorResponse(error, "Check the report filters and try again.", 400);
  }

  try {
    const auth = await requireOrgPermissions(
      req,
      parsed.data.orgId,
      (permissions) => permissions.isSuperAdmin === true || permissions.canViewReports,
    );
    if ("response" in auth) {
      return auth.response;
    }
    // Each report reads up to 90 days of the schedule, so one person can't loop it.
    const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, auth.actor.id);
    if (misconfigured) {
      return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
    }
    if (limited) {
      return NextResponse.json(
        { error: API_ERRORS.RATE_LIMITED },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds(reset)) } },
      );
    }

    if (!(await isFeatureEnabled("reports"))) {
      return NextResponse.json({ error: outageMessage("reports") }, { status: 503 });
    }
    if (parsed.data.format === "csv" && !(await isFeatureEnabled("csv_export"))) {
      return NextResponse.json({ error: OUTAGE_REASONS.export }, { status: 503 });
    }

    const payload = await loadOperationsReport(auth.serviceClient, {
      orgId: auth.orgId,
      range,
      filters,
      hiddenUserIds: await fetchHiddenPeople(auth),
      includeContactDetails: canSeeContactDetails(auth.permissions),
      showAbsenceNames: auth.scheduleVisibility.showAbsenceNames,
      report: parsed.data.report,
    });
    const sort =
      parsed.data.sortColumn == null
        ? undefined
        : { column: parsed.data.sortColumn, dir: parsed.data.sortDir ?? "asc" };
    const filename = `reports-${parsed.data.report}-${range.startDate}-${range.endDate}.${parsed.data.format}`;

    // An export of staff contact details always leaves a record, or it doesn't happen.
    const { error: auditError } = await auth.serviceClient.from("audit_log").insert({
      ...(await auditOrigin()),
      org_id: auth.orgId,
      actor_id: auth.actor.id,
      actor_email: auth.actor.email,
      action: "data.exported",
      resource_type: "data_export",
      resource_id: parsed.data.report,
      details: {
        type: "reports.operations",
        report: parsed.data.report,
        format: parsed.data.format,
        filters,
        startDate: range.startDate,
        endDate: range.endDate,
      },
    });
    if (auditError) throw auditError;

    if (parsed.data.format === "pdf") {
      const pdf = buildOperationsReportPdf(payload, parsed.data.report, sort);
      return new Response(pdf, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response(buildOperationsReportCsv(payload, parsed.data.report, sort), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    Sentry.captureException(error, {
      extra: { context: "reports.operations.export" },
    });
    logger.error({ error, orgId: parsed.data.orgId }, "Reports export failed");
    return NextResponse.json({ error: "Couldn't export that report. Try again." }, { status: 500 });
  }
}
