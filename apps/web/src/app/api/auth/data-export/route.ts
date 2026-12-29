import { chunkIds } from "@/features/notifications/server/contact-eligibility";
import { fetchAllRows } from "@/lib/db/shared";
import { NextRequest, NextResponse } from "next/server";
import { auditOrigin } from "@/lib/audit/origin";
import { writeAuditLog } from "@/lib/audit/write";
import { getServiceClient } from "@/lib/supabase-service";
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

// Named, never "*": managers' notes about the person, the reasons they gave and
// who acted are left out, as they are on every page the person sees (F-338).
const PROFILE_COLUMNS =
  "id, org_id, first_name, last_name, mfa_enabled, terms_accepted_at, terms_version, created_at, updated_at, last_sign_in_at, scheduled_deletion_at, deactivation_warned_at, deactivated_at";
const MEMBERSHIP_COLUMNS =
  "id, user_id, org_id, org_role, admin_permissions, joined_at, schedule_last_viewed_at, archived_at, department_ids, dept_admin_ids, phone, onboarding_completed_at, tooltip_tours_completed, updated_at";
const EMPLOYEE_COLUMNS =
  "id, org_id, employee_number, first_name, last_name, seniority, phone, email, certification_id, role_ids, focus_area_ids, employment_type, status, status_changed_at, archived_at, created_at, updated_at, user_id, department_ids, dept_admin_ids, away_until, away_absence_type_id, suspended_at, suspended_until, first_day, avatar_color";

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

    // Query all user data in parallel
    const [
      profileResult,
      membershipsResult,
      employeesResult,
      auditResult,
      consentsResult,
      termsResult,
      notificationPrefsResult,
    ] = await Promise.all([
      serviceClient.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).single(),
      serviceClient
        .from("organization_memberships")
        .select(MEMBERSHIP_COLUMNS)
        .eq("user_id", userId),
      serviceClient.from("employees").select(EMPLOYEE_COLUMNS).eq("user_id", userId),
      serviceClient
        .from("audit_log_full")
        .select("*")
        .eq("actor_id", userId)
        .order("created_at", { ascending: false })
        .limit(1000),
      serviceClient
        .from("cookie_consents")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      serviceClient
        .from("terms_acceptances")
        .select("*")
        .eq("user_id", userId)
        .order("accepted_at", { ascending: false }),
      serviceClient.from("notification_preferences").select("*").eq("user_id", userId),
    ]);

    // An incomplete copy would read as everything we hold, so a failed read stops it.
    const failed = [
      profileResult,
      membershipsResult,
      employeesResult,
      auditResult,
      consentsResult,
      termsResult,
      notificationPrefsResult,
    ].find((result) => result.error);
    if (failed?.error) throw failed.error;

    // A Test Sandbox's rows are practice, not the person's data.
    const { data: sandboxes, error: sandboxError } = await serviceClient
      .from("organizations")
      .select("id")
      .eq("workspace_kind", "sandbox")
      .eq("sandbox_owner_user_id", userId);
    if (sandboxError) throw sandboxError;
    const sandboxIds = new Set((sandboxes ?? []).map((row) => row.id as string));
    const memberships = (membershipsResult.data ?? []).filter((row) => !sandboxIds.has(row.org_id));
    const employees = (employeesResult.data ?? []).filter((row) => !sandboxIds.has(row.org_id));

    // Fetch canonical schedule cells for linked employees.
    const employeeIds = employees.map((e: { id: string }) => e.id);
    let scheduleCells: unknown[] = [];
    if (employeeIds.length > 0) {
      const cellPages = await Promise.all(
        chunkIds(employeeIds).map((ids) =>
          fetchAllRows<unknown>((from, to) =>
            serviceClient
              .from("schedule_cells")
              .select(
                `
                *,
                snapshots:schedule_cell_snapshots(
                  *,
                  segments:schedule_cell_segments(*)
                )
              `,
              )
              .in("emp_id", ids)
              // A draft is a manager's unpublished work, not the person's data,
              // and a former organization's drafts least of all (F-209).
              .eq("snapshots.snapshot_kind", "published")
              .order("date", { ascending: false })
              .order("id")
              .range(from, to),
          ),
        ),
      );
      scheduleCells = cellPages.flat();
    }

    const exportData = {
      exported_at: new Date().toISOString(),
      user_id: userId,
      email: user.email,
      profile: profileResult.data ?? null,
      organization_memberships: memberships,
      employees,
      schedule_cells: scheduleCells,
      audit_log: auditResult.data ?? [],
      cookie_consents: consentsResult.data ?? [],
      terms_acceptances: termsResult.data ?? [],
      notification_preferences: notificationPrefsResult.data ?? [],
    };

    // Log the export to audit trail
    await writeAuditLog(serviceClient, {
      ...(await auditOrigin()),
      actor_id: userId,
      actor_email: user.email,
      action: GDPR_EXPORT_AUDIT_ACTION,
      resource_type: "data_export",
      resource_id: userId,
      details: {
        tables_exported: 9,
        employee_count: employeeIds.length,
        schedule_record_count: scheduleCells.length,
      },
    });

    const dateStr = new Date().toISOString().split("T")[0];
    const json = JSON.stringify(exportData, null, 2);

    return new NextResponse(json, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="dubgrid-data-export-${dateStr}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "data-export" } });
    logger.error({ error: err }, "Data export failed");
    return NextResponse.json({ error: "Couldn't export your data. Try again." }, { status: 500 });
  }
}
