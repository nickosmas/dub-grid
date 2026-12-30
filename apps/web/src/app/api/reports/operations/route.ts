import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import {
  canSeeContactDetails,
  fetchHiddenPeople,
  requireOrgPermissions,
} from "@/app/api/shared/permissions";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { isFeatureEnabled } from "@/lib/feature-flags";
import {
  isOperationsReportType,
  loadOperationsReport,
  loadOperationsReportFilterOptions,
} from "@/features/reports/server/operations";
import { apiErrorResponse } from "@/lib/error-handling";
import { operationsQuerySchema, parseOperationsFilters, parseOperationsRange } from "./params";
import { outageMessage } from "@/lib/feature-outage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const parsed = operationsQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: "Check the report filters and try again." }, { status: 400 });
  }
  const report = parsed.data.report;
  if (parsed.data.optionsOnly !== "1" && (!report || !isOperationsReportType(report))) {
    // A page open from before reports were built one at a time asks for none.
    return NextResponse.json(
      { error: "Refresh the page, then generate the report again." },
      { status: 400 },
    );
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

    // The page populates its filter dropdowns before any report is generated.
    // Answering that with the full payload computed every report type for
    // the whole range, then did it all again for the filtered generate.
    const payload =
      parsed.data.optionsOnly === "1" || !report || !isOperationsReportType(report)
        ? await loadOperationsReportFilterOptions(auth.serviceClient, {
            orgId: auth.orgId,
            range,
            hiddenUserIds: await fetchHiddenPeople(auth),
          })
        : await loadOperationsReport(auth.serviceClient, {
            orgId: auth.orgId,
            range,
            filters,
            hiddenUserIds: await fetchHiddenPeople(auth),
            includeContactDetails: canSeeContactDetails(auth.permissions),
            showAbsenceNames: auth.scheduleVisibility.showAbsenceNames,
            report,
          });

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "reports.operations" } });
    logger.error({ error, orgId: parsed.data.orgId }, "Reports load failed");
    return NextResponse.json(
      { error: "Couldn't load your reports. Refresh and try again." },
      { status: 500 },
    );
  }
}
