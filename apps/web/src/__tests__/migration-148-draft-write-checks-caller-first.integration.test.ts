// @vitest-environment node

/**
 * Migration 148 (F-235): the draft writer refuses a caller outside the
 * organization before it answers whether a job is archived, so the error no
 * longer tells them. Runs 148 from its file inside BEGIN/ROLLBACK against the
 * seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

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
    await probe.query("SELECT 1 FROM public.jobs LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("148_draft_write_checks_caller_first.sql"), "utf8");

let db: Client;

describe.skipIf(!reachable)("148 the draft writer checks the caller first (live DB)", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  it("refuses another organization's caller rather than saying its job is archived", async () => {
    await db.query("BEGIN");
    try {
      await db.query(MIGRATION);
      const { rows } = await db.query<{
        caller_id: string;
        caller_org: string;
        foreign_org: string;
        emp_id: string;
        shift_id: string;
        job_id: string;
      }>(
        `SELECT u.id AS caller_id, home.id AS caller_org, foreign_org.id AS foreign_org,
                e.id AS emp_id, s.id AS shift_id, j.id AS job_id
           FROM auth.users u
           JOIN public.organizations home ON home.slug = 'calmhaven'
           JOIN public.organizations foreign_org ON foreign_org.slug = 'harbor-health'
           JOIN public.employees e ON e.org_id = foreign_org.id AND e.status = 'active'
           JOIN public.shift_categories s ON s.org_id = foreign_org.id
           JOIN public.jobs j ON j.org_id = foreign_org.id
          WHERE u.email = 'qa-super-admin@dubgrid.test'
          ORDER BY e.seniority, s.id, j.id
          LIMIT 1`,
      );
      const fixture = rows[0];
      if (!fixture) throw new Error("No seed row. Run npm run db:reset");
      await db.query("UPDATE public.jobs SET archived_at = now() WHERE id = $1", [fixture.job_id]);

      await actAsAuthenticated(db, {
        sub: fixture.caller_id,
        role: "authenticated",
        org_id: fixture.caller_org,
        org_role: "super_admin",
        platform_role: "none",
      });
      await db.query("SAVEPOINT attempt");
      const attempt = db.query(
        `SELECT public.write_schedule_cell_snapshot(
           $1::uuid, $2::uuid, (current_date + 7), 'draft', 'worked',
           ARRAY[$3::bigint], ARRAY[$4::bigint])`,
        [fixture.foreign_org, fixture.emp_id, fixture.shift_id, fixture.job_id],
      );
      await expect(attempt).rejects.toMatchObject({ code: "42501" });
      await expect(attempt).rejects.not.toThrow(/archived job/);
      await db.query("ROLLBACK TO SAVEPOINT attempt");
    } finally {
      await db.query("ROLLBACK");
    }
  });
});
