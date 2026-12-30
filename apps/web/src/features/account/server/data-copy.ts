import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows, type PagedQueryResult } from "@/lib/db/shared";

type Row = Record<string, unknown>;

// Named, never "*": managers' notes about the person, the reasons they gave and
// who acted are left out, as they are on every page the person sees (F-338).
const PROFILE_COLUMNS =
  "id, org_id, first_name, last_name, mfa_enabled, terms_accepted_at, terms_version, created_at, updated_at, last_sign_in_at, scheduled_deletion_at, deactivation_warned_at, deactivated_at";
const MEMBERSHIP_COLUMNS =
  "id, user_id, org_id, org_role, admin_permissions, joined_at, schedule_last_viewed_at, archived_at, department_ids, dept_admin_ids, phone, onboarding_completed_at, tooltip_tours_completed, updated_at";
const EMPLOYEE_COLUMNS =
  "id, org_id, employee_number, first_name, last_name, seniority, phone, email, certification_id, role_ids, focus_area_ids, employment_type, status, status_changed_at, archived_at, created_at, updated_at, user_id, department_ids, dept_admin_ids, away_until, away_absence_type_id, suspended_at, suspended_until, first_day, avatar_color";

/** Nothing about how a session is kept secret belongs in the file. */
const SESSION_COLUMNS =
  "id, org_id, platform, app_version, device_label, browser_name, browser_version, ip_address, location_city, location_country, last_active_at, created_at";
/** The person's own side of a request; what a manager wrote about it is not theirs. */
const REQUEST_COLUMNS =
  "id, org_id, type, status, requester_shift_date, absence_type_id, created_at, resolved_at";

/** Who else it touched and whether the DubGrid team was in the account are not theirs. */
const ACTIVITY_COLUMNS =
  "id, org_id, action, resource_type, resource_id, details, ip_address, user_agent, created_at";

/**
 * What the person did, with the particulars only where it was done to
 * themself: an entry about a colleague holds that colleague's shifts,
 * absences or staff record.
 */
function ownActivity(rows: Row[], ownIds: ReadonlySet<string>): Row[] {
  return rows.map(({ resource_id, details, ...entry }) =>
    ownIds.has(String(resource_id)) ? { ...entry, resource_id, details } : entry,
  );
}

/**
 * Everything held about one person, as the file they are given. A read that
 * fails throws, so nobody is sent a copy that is missing something.
 */
export async function buildDataCopy(
  db: SupabaseClient,
  person: {
    userId: string;
    email: string | null;
    /** The staff records of a deleted account, which no longer name it. */
    employeeIds?: string[];
  },
) {
  const { userId, email } = person;
  type Query = { order: (column: string) => Query; range: (from: number, to: number) => unknown };
  /** Every row of a query, which is built again for each page. */
  const all = (query: () => unknown, order = "id") =>
    fetchAllRows<Row>(
      (from, to) =>
        (query() as Query).order(order).range(from, to) as PromiseLike<PagedQueryResult<Row>>,
    );

  const [
    profile,
    memberships,
    linkedEmployees,
    activity,
    consents,
    terms,
    preferences,
    alerts,
    sessions,
    emails,
    notes,
    sandboxes,
  ] = await Promise.all([
    db.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle(),
    all(
      // eslint-disable-next-line design/no-raw-tenant-query -- a person's data in every organization
      () => db.from("organization_memberships").select(MEMBERSHIP_COLUMNS).eq("user_id", userId),
      "org_id",
    ),
    // eslint-disable-next-line design/no-raw-tenant-query -- a person's data in every organization
    all(() => db.from("employees").select(EMPLOYEE_COLUMNS).eq("user_id", userId)),

    all(() => db.from("audit_log_full").select(ACTIVITY_COLUMNS).eq("actor_id", userId)),
    all(() => db.from("cookie_consents").select("*").eq("user_id", userId)),
    all(() => db.from("terms_acceptances").select("*").eq("user_id", userId)),
    all(() => db.from("notification_preferences").select("*").eq("user_id", userId)),

    all(() => db.from("notifications").select("*").eq("user_id", userId)),
    all(() => db.from("user_sessions").select(SESSION_COLUMNS).eq("user_id", userId)),
    email
      ? all(() =>
          db
            .from("email_deliveries")
            .select("id, subject, status, sent_at")
            .eq("recipient", email.toLowerCase()),
        )
      : Promise.resolve([]),
    all(() => db.from("platform_notes").select("id, body, created_at").eq("user_id", userId)),
    db
      .from("organizations")
      .select("id")
      .eq("workspace_kind", "sandbox")
      .eq("sandbox_owner_user_id", userId),
  ]);
  if (profile.error) throw profile.error;
  if (sandboxes.error) throw sandboxes.error;

  let employees = linkedEmployees;
  if (person.employeeIds?.length) {
    const kept = await all(() =>
      // eslint-disable-next-line design/no-raw-tenant-query -- the ids their own record kept
      db
        .from("employees")
        .select(EMPLOYEE_COLUMNS)
        .in("id", person.employeeIds!)
        .is("user_id", null),
    );
    employees = [...employees, ...kept];
  }

  // Practice Mode's rows are practice, not the person's data.
  const practice = new Set((sandboxes.data ?? []).map((row) => row.id as string));
  const real = (rows: Row[]) => rows.filter((row) => !practice.has(row.org_id as string));
  employees = real(employees);

  const employeeIds = employees.map((row) => row.id as string);
  const [scheduleCells, shiftRequests] =
    employeeIds.length === 0
      ? [[], []]
      : await Promise.all([
          all(() =>
            // eslint-disable-next-line design/no-raw-tenant-query -- scoped to their own staff records
            db
              .from("schedule_cells")
              .select("*, snapshots:schedule_cell_snapshots(*, segments:schedule_cell_segments(*))")
              .in("emp_id", employeeIds)
              // A draft is a manager's unpublished work, not the person's data,
              // and a former organization's drafts least of all (F-209).
              .eq("snapshots.snapshot_kind", "published"),
          ),
          all(() =>
            // eslint-disable-next-line design/no-raw-tenant-query -- scoped to their own staff records
            db.from("shift_requests").select(REQUEST_COLUMNS).in("requester_emp_id", employeeIds),
          ),
        ]);

  return {
    exported_at: new Date().toISOString(),
    user_id: userId,
    email,
    profile: profile.data ?? null,
    organization_memberships: real(memberships),
    employees,
    schedule_cells: scheduleCells,
    shift_requests: shiftRequests,
    audit_log: ownActivity(activity, new Set([userId, ...employeeIds])),
    cookie_consents: consents,
    terms_acceptances: terms,
    notification_preferences: preferences,
    notifications: real(alerts),
    sessions: real(sessions),
    emails_sent: emails,
    support_notes: notes,
  };
}

/** The copy as a download. */
export function dataCopyResponse(copy: Awaited<ReturnType<typeof buildDataCopy>>): Response {
  return new Response(JSON.stringify(copy, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="dubgrid-data-export-${copy.exported_at.slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
