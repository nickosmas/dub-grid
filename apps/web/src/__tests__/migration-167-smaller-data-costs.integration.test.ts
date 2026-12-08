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
      `SELECT user_id, org_id FROM public.notifications
        WHERE channel = 'in_app' AND org_id IS NOT NULL
        GROUP BY user_id, org_id
        ORDER BY count(*) DESC
        LIMIT 3`,
    );
    expect(rows.length).toBeGreaterThan(0);
    // The caller's organization straight from the claims; the real check
    // wants a live session, and the transaction rolls this back.
    await db.query(`CREATE OR REPLACE FUNCTION public.caller_org_id() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(auth.jwt() ->> 'org_id', '')::uuid $$`);
    // Read and archive some of the caller's own alerts, so each facet has
    // something to count.
    await db.query(
      `UPDATE public.notifications SET read_at = now()
        WHERE id IN (SELECT id FROM public.notifications
                      WHERE user_id = $1 AND org_id = $2 AND channel = 'in_app' LIMIT 2)`,
      [rows[0]!.user_id, rows[0]!.org_id],
    );
    await db.query(
      `UPDATE public.notifications SET archived_at = now()
        WHERE id IN (SELECT id FROM public.notifications
                      WHERE user_id = $1 AND org_id = $2 AND channel = 'in_app'
                      ORDER BY id DESC LIMIT 1)`,
      [rows[0]!.user_id, rows[0]!.org_id],
    );

    const facetsOfEach = async () => {
      const all: unknown[] = [];
      for (const row of rows) all.push(await facetsAs(row.user_id, row.org_id));
      return all;
    };
    const before = await facetsOfEach();
    expect(before[0]).toMatchObject({ totalInbox: expect.any(Number) });
    expect((before[0] as { totalInbox: number }).totalInbox).toBeGreaterThan(0);
    expect((before[0] as { totalArchived: number }).totalArchived).toBeGreaterThan(0);
    await db.query(MIGRATION);

    expect(await facetsOfEach()).toEqual(before);
  });

  it("indexes the employeeId branch of a person's activity", async () => {
    await db.query(MIGRATION);
    const { rows } = await db.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'idx_audit_log_details_employee'`,
    );
    expect(rows[0]?.indexdef).toContain("(details ->> 'employeeId'::text)");
  });
});
