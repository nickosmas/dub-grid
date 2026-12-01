// @vitest-environment node

/**
 * Migration 151 (F-141): policies call caller_org_id(), is_gridmaster(),
 * caller_org_role(), auth.uid() and check_admin_permission('<permission>')
 * wrapped as (SELECT ...), which Postgres evaluates once per query instead of
 * once per row. Fails when a later policy brings a bare call back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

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
    await probe.query("SELECT 1 FROM pg_policies LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

/** A helper call not directly inside a `SELECT`, as `pg_policies` prints it. */
const BARE_CALL =
  /(?<!SELECT )\b(?:public\.)?(?:caller_org_id|is_gridmaster|caller_org_role)\(\)|(?<!SELECT )\bauth\.uid\(\)|(?<!SELECT )\b(?:public\.)?check_admin_permission\('/;

let db: Client;

describe.skipIf(!reachable)("151 policies ask who the caller is once per query (live DB)", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  it("leaves no bare per-row helper call in any policy", async () => {
    const { rows } = await db.query<{ policy: string; expression: string }>(
      `SELECT schemaname || '.' || tablename || '.' || policyname AS policy,
              coalesce(qual, '') || ' ' || coalesce(with_check, '') AS expression
         FROM pg_policies
        WHERE schemaname IN ('public', 'realtime')`,
    );
    const bare = rows.filter((row) => BARE_CALL.test(row.expression)).map((row) => row.policy);
    expect(bare).toEqual([]);
  });

  it("reads the grid's cells with the caller's organization resolved once", async () => {
    await db.query("BEGIN");
    try {
      const { rows } = await db.query<{ uid: string; org: string }>(
        `SELECT u.id AS uid, o.id AS org FROM auth.users u, public.organizations o
          WHERE u.email = 'qa-super-admin@dubgrid.test' AND o.slug = 'calmhaven'`,
      );
      const caller = rows[0];
      if (!caller) throw new Error("No seed row. Run npm run db:reset");
      await db.query("SET LOCAL ROLE authenticated");
      await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
        JSON.stringify({
          sub: caller.uid,
          role: "authenticated",
          org_id: caller.org,
          org_role: "super_admin",
          platform_role: "none",
          mfa_enrolled: false,
        }),
      ]);
      const plan = await db.query<{ "QUERY PLAN": string }>(
        `EXPLAIN (VERBOSE, COSTS OFF)
         SELECT c.id FROM public.schedule_cells c
           JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id
          WHERE c.org_id = $1`,
        [caller.org],
      );
      const text = plan.rows.map((row) => row["QUERY PLAN"]).join("\n");
      expect(text).toContain("InitPlan");
      expect(text).not.toMatch(/Filter: .*(?<!SELECT )caller_org_id\(\)/);
    } finally {
      await db.query("ROLLBACK");
    }
  });
});
