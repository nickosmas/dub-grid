// @vitest-environment node

/**
 * Migration 167 (F-149): the alert facets read the caller's alerts once and
 * still count what the five separate scans counted, and a person's activity
 * has an index for its employeeId branch. Runs 167 from its file inside
 * BEGIN/ROLLBACK against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;

async function probeDb(): Promise<boolean> {
  const probe = new Client(DB_CONFIG);
  try {
    await probe.connect();
    await probe.query("SELECT 1 FROM public.notifications LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("167_smaller_data_costs.sql"), "utf8");

let db: Client;

/** Runs as `userId` in `orgId`, as the facets route does. */
async function facetsAs(userId: string, orgId: string): Promise<unknown> {
  await db.query("SAVEPOINT caller");
  try {
    await db.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, org_id: orgId, role: "authenticated" }),
    ]);
    const { rows } = await db.query<{ facets: unknown }>(
      `SELECT public.get_notification_facets() AS facets`,
    );
    return rows[0]!.facets;
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT caller");
  }
}

describe.skipIf(!reachable)("migration 167: smaller data costs", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("BEGIN");
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("counts every facet as the five separate scans did", async () => {
    const { rows } = await db.query<{ user_id: string; org_id: string }>(
      `SELECT user_id, org_id FROM public.organization_memberships ORDER BY user_id LIMIT 1`,
    );
    expect(rows.length).toBe(1);
    const { user_id: userId, org_id: orgId } = rows[0]!;
    // The caller's organization straight from the claims; the real check
    // wants a live session, and the transaction rolls this back.
    await db.query(`CREATE OR REPLACE FUNCTION public.caller_org_id() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(auth.jwt() ->> 'org_id', '')::uuid $$`);
    await db.query(`DELETE FROM public.notifications WHERE user_id = $1`, [userId]);
    // Unread, read and archived alerts across categories and priorities, one
    // with no organization, and an email the facets never count.
    await db.query(
      `INSERT INTO public.notifications
         (user_id, org_id, type, channel, category, priority, title, message, read_at, archived_at)
       VALUES
         ($1, $2, 'system', 'in_app', 'schedule', 'high', 'a', 'a', NULL, NULL),
         ($1, $2, 'system', 'in_app', 'schedule', 'normal', 'b', 'b', now(), NULL),
         ($1, $2, 'system', 'in_app', NULL, 'normal', 'c', 'c', now(), NULL),
         ($1, $2, 'system', 'in_app', 'requests', 'low', 'd', 'd', NULL, now()),
         ($1, NULL, 'system', 'in_app', 'security', 'critical', 'e', 'e', NULL, NULL),
         ($1, $2, 'system', 'email', 'schedule', 'high', 'f', 'f', NULL, NULL)`,
      [userId, orgId],
    );

    const before = await facetsAs(userId, orgId);
    expect(before).toEqual({
      totalInbox: 4,
      totalUnread: 2,
      totalArchived: 1,
      byCategory: { schedule: 2, uncategorized: 1, security: 1 },
      byPriority: { high: 1, normal: 2, critical: 1 },
    });
    await db.query(MIGRATION);

    expect(await facetsAs(userId, orgId)).toEqual(before);
  });

  it("indexes the employeeId branch of a person's activity", async () => {
    await db.query(MIGRATION);
    const { rows } = await db.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'idx_audit_log_details_employee'`,
    );
    expect(rows[0]?.indexdef).toContain("(details ->> 'employeeId'::text)");
  });
});
