import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * An organization's rows through the service client, which bypasses row level
 * security (F-202). `query` takes the query as written for supabase-js and
 * filters it to the organization, so a read, update or delete can't forget
 * `org_id` and a client-supplied id can't reach another organization; `insert`
 * and `upsert` write their rows into it. Server code reaches tenant tables only
 * through this (`design/no-raw-tenant-query`).
 *
 *   const db = orgDb(auth.serviceClient, auth.orgId);
 *   await db.query("jobs", (jobs) => jobs.update(row)).eq("id", id);
 */
export function orgDb(client: Pick<SupabaseClient, "from">, orgId: string) {
  if (!orgId) throw new Error("orgDb needs an organization");
  const from = (table: TenantTable) => client.from(table as string);
  return {
    orgId,
    // No constraint on Query: checking a supabase-js builder against one makes
    // TypeScript expand the whole builder type, past its instantiation depth.
    query<Query>(table: TenantTable, build: (rows: ReturnType<typeof from>) => Query): Query {
      const built = build(from(table)) as unknown as Partial<OrgFilterable>;
      if (typeof built.eq !== "function") {
        throw new Error("orgDb.query must build a filterable query");
      }
      // supabase-js's `.eq` returns the builder it was called on.
      return built.eq("org_id", orgId) as Query;
    },
    insert(table: TenantTable, rows: TenantRow | TenantRow[]) {
      return from(table).insert(stampOrg(rows, orgId));
    },
    upsert(
      table: TenantTable,
      rows: TenantRow | TenantRow[],
      options?: { onConflict?: string; ignoreDuplicates?: boolean },
    ) {
      return from(table).upsert(stampOrg(rows, orgId), options);
    },
  };
}

export type OrgDb = ReturnType<typeof orgDb>;

/** A supabase-js filter builder. */
interface OrgFilterable {
  eq(column: "org_id", value: string): unknown;
}

type TenantRow = Record<string, unknown>;

/** Every table whose rows belong to one organization through `org_id`. */
export const TENANT_TABLES = [
  "absence_types",
  "calendar_feed_tokens",
  "certifications",
  "coverage_requirements",
  "day_staffing_needs",
  "departments",
  "employee_job_preferences",
  "employee_shift_preferences",
  "employees",
  "focus_areas",
  "indicator_types",
  "invitations",
  "job_shift_overrides",
  "jobs",
  "organization_memberships",
  "organization_roles",
  "profile_change_requests",
  "publish_history",
  "recurring_shifts",
  "schedule_cell_corrections",
  "schedule_cell_segments",
  "schedule_cell_snapshots",
  "schedule_cells",
  "schedule_notes",
  "schedule_publish_changes",
  "schedule_shift_changes",
  "shift_categories",
  "shift_request_changes",
  "shift_request_events",
  "shift_requests",
  "shift_series",
  "subscriptions",
] as const;

export type TenantTable = (typeof TENANT_TABLES)[number];

function stampOrg(rows: TenantRow | TenantRow[], orgId: string): TenantRow | TenantRow[] {
  const stamp = (row: TenantRow) => {
    if (row.org_id !== undefined && row.org_id !== orgId) {
      throw new Error("A row for another organization can't be written here");
    }
    return { ...row, org_id: orgId };
  };
  return Array.isArray(rows) ? rows.map(stamp) : stamp(rows);
}
