import { orgDb } from "@/lib/db/org-db";
import { auditOrigin } from "@/lib/audit/origin";
import { writeAuditLog } from "@/lib/audit/write";
import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  fetchPublishedShiftRows,
  publishedCellText,
  resolvePublishedScheduleEntry,
  type PublishedShiftRow,
} from "@/lib/published-shifts";
import { z } from "zod";
import { fetchHiddenPeople, requireOrgPermissions } from "@/app/api/shared/permissions";
import { orderFocusAreasByDepartment } from "@dubgrid/domain";
import { withoutHiddenStaff } from "@dubgrid/data-access";
import {
  capitalizeFirst,
  DEFAULT_ORGANIZATION_LABELS,
  describeEmploymentStatus,
  pluralLabelNoun,
  resolveOrganizationLabel,
  upcomingFirstDay,
} from "@dubgrid/domain";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { exportStaff } from "@/features/organization/server/csv-exports";
import { buildCsv } from "@/lib/csv";
import { fetchAllRows } from "@/lib/db/shared";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { OUTAGE_REASONS } from "@/lib/feature-outage";

const querySchema = z.object({
  type: z.enum(["staff", "schedule"]),
  orgId: z.guid(),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
});

async function exportSchedule(
  supabase: SupabaseClient,
  orgId: string,
  hiddenUserIds: readonly string[],
  startDate?: string,
  endDate?: string,
) {
  // Default to current week if no dates provided
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay()); // Sunday
  const start = startDate ?? weekStart.toISOString().split("T")[0];
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  const end = endDate ?? weekEnd.toISOString().split("T")[0];

  // Cap at 90 days to prevent unbounded queries
  const daySpan = (new Date(end).getTime() - new Date(start).getTime()) / (1000 * 60 * 60 * 24);
  if (daySpan > 90) {
    throw new Error("Schedule export date range cannot exceed 90 days");
  }

  // Fetch employees
  // Rows come from this list, so a hidden person's shifts are left out too.
  const employees = await fetchAllRows<Record<string, unknown>>((from, to) =>
    withoutHiddenStaff(
      orgDb(supabase, orgId)
        .query("employees", (rows) => rows.select("id, first_name, last_name, focus_area_ids"))
        .is("archived_at", null),
      hiddenUserIds,
    )
      .order("seniority", { ascending: true })
      .order("id")
      .range(from, to),
  );

  // Fetch shifts in date range
  const shifts = await fetchPublishedShiftRows(supabase, {
    orgId,
    startDate: start,
    endDate: end,
  });

  // Absence types for published absence labels; focus areas so a shift's
  // area can be named, since two areas can share a shift's name.
  const lookups = await Promise.all([
    orgDb(supabase, orgId)
      .query("absence_types", (rows) => rows.select("id, label"))
      .is("archived_at", null),
    orgDb(supabase, orgId).query("focus_areas", (rows) => rows.select("id, name")),
    orgDb(supabase, orgId).query("shift_categories", (rows) => rows.select("id, focus_area_id")),
    supabase.from("organizations").select("focus_area_label").eq("id", orgId).maybeSingle(),
  ]);
  const failed = lookups.find((result) => result.error);
  if (failed?.error) throw failed.error;
  const [{ data: absenceTypes }, { data: focusAreas }, { data: shiftCategories }, { data: org }] =
    lookups;
  const focusAreaNameById = new Map(
    (focusAreas ?? []).map((row: Record<string, unknown>) => [
      row.id as number,
      row.name as string,
    ]),
  );
  const shiftFocusAreaById = new Map(
    (shiftCategories ?? []).map((row: Record<string, unknown>) => [
      row.id as number,
      row.focus_area_id as number | null,
    ]),
  );
  const employeeFocusAreaIds = new Map(
    employees.map((emp) => [emp.id as string, (emp.focus_area_ids as number[] | null) ?? []]),
  );
  const absenceTypeById = new Map(
    (absenceTypes ?? []).map((row: Record<string, unknown>) => [
      row.id as number,
      row.label as string,
    ]),
  );

  // Build date columns
  // Walked in UTC throughout: local midnight read back through toISOString
  // lands on the previous day on any server east of UTC.
  const dates: string[] = [];
  const d = new Date(start + "T00:00:00Z");
  const endD = new Date(end + "T00:00:00Z");
  while (d <= endD) {
    dates.push(d.toISOString().split("T")[0]);
    d.setUTCDate(d.getUTCDate() + 1);
  }

  // Index shifts by emp_id:date
  const shiftIndex = new Map<string, string>();
  for (const row of shifts as PublishedShiftRow[]) {
    const entry = resolvePublishedScheduleEntry(row, new Map(), absenceTypeById);
    if (!entry) continue;
    // Like the grid, a cell names the area only for work outside the person's own.
    const ownAreas = employeeFocusAreaIds.get(entry.empId) ?? [];
    const otherAreas = [
      ...new Set(
        (entry.segments ?? [])
          .map((segment) =>
            segment.shiftId != null ? shiftFocusAreaById.get(segment.shiftId) : null,
          )
          .filter((id): id is number => id != null && !ownAreas.includes(id)),
      ),
    ]
      .map((id) => focusAreaNameById.get(id))
      .filter((name): name is string => Boolean(name));
    const text = publishedCellText(entry, absenceTypeById);
    shiftIndex.set(
      `${entry.empId}:${entry.date}`,
      otherAreas.length > 0 ? `${text} · ${otherAreas.join(", ")}` : text,
    );
  }

  const headers = [
    "Employee",
    capitalizeFirst(
      pluralLabelNoun(
        (org as { focus_area_label?: string | null } | null)?.focus_area_label?.trim() ||
          DEFAULT_ORGANIZATION_LABELS.focusArea,
      ),
    ),
    ...dates.map((d) => {
      const dt = new Date(d + "T00:00:00Z");
      return dt.toLocaleDateString("en-US", {
        timeZone: "UTC",
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }),
  ];

  const rows = employees.map((emp) => {
    const name = `${emp.first_name} ${emp.last_name}`;
    const areas = (employeeFocusAreaIds.get(emp.id as string) ?? [])
      .map((id) => focusAreaNameById.get(id))
      .filter(Boolean)
      .join("; ");
    return [name, areas, ...dates.map((date) => shiftIndex.get(`${emp.id}:${date}`) ?? "")];
  });

  return buildCsv(headers, rows);
}

export async function GET(req: NextRequest) {
  try {
    // Auth check
    const auth = await requireAuthenticatedUser(req);
    if ("response" in auth) return auth.response;
    const { user } = auth;

    // Rate limit by user ID
    const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, user.id);
    if (misconfigured) {
      return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
    }
    if (limited) {
      return NextResponse.json(
        { error: API_ERRORS.RATE_LIMITED },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds(reset)) } },
      );
    }

    // Checked after auth + rate-limiting (not before) so a disabled flag can't be
    // used to probe this route for free, unauthenticated and unrate-limited.
    if (!(await isFeatureEnabled("csv_export"))) {
      return NextResponse.json({ error: OUTAGE_REASONS.export }, { status: 503 });
    }

    // Parse params
    const { searchParams } = new URL(req.url);
    const parsed = querySchema.safeParse({
      type: searchParams.get("type"),
      orgId: searchParams.get("orgId"),
      startDate: searchParams.get("startDate") ?? undefined,
      endDate: searchParams.get("endDate") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }

    const { type, orgId, startDate, endDate } = parsed.data;

    const orgAuth = await requireOrgPermissions(
      req,
      orgId,
      // Staff export carries contact details, so it follows the permission
      // that names them. Schedule export stays on canEditShifts: the only
      // schedule view key is true for every user, and handing the whole grid
      // to Tier 0 users was closed deliberately.
      (permissions) =>
        permissions.isGridmaster ||
        permissions.isSuperAdmin ||
        (type === "staff" && permissions.canViewEmployeeDetails) ||
        (type === "schedule" && permissions.canEditShifts),
      { actor: user },
    );
    if ("response" in orgAuth) {
      return orgAuth.response;
    }
    const serviceClient = orgAuth.serviceClient;
    // requireOrgPermissions may replace the caller-supplied id with their
    // owned Test Sandbox. Service-role reads must use that effective id too;
    // authorizing one Organization and exporting another is a tenant leak.
    const effectiveOrgId = orgAuth.orgId;

    const hiddenUserIds = await fetchHiddenPeople(orgAuth);
    let csv: string;
    let filename: string;

    if (type === "staff") {
      csv = await exportStaff(serviceClient, effectiveOrgId, hiddenUserIds);
      filename = `staff-export-${new Date().toISOString().split("T")[0]}.csv`;
    } else {
      csv = await exportSchedule(serviceClient, effectiveOrgId, hiddenUserIds, startDate, endDate);
      filename = `schedule-export-${startDate ?? "current"}-${endDate ?? "week"}.csv`;
    }

    // Audit log the export
    await writeAuditLog(serviceClient, {
      ...(await auditOrigin()),
      org_id: effectiveOrgId,
      actor_id: user.id,
      actor_email: user.email,
      action: "data.exported",
      resource_type: "data_export",
      resource_id: type,
      details: { type, startDate, endDate },
    });

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "export" } });
    logger.error({ error: err }, "Export failed");
    return NextResponse.json({ error: "Couldn't export that. Try again." }, { status: 500 });
  }
}
