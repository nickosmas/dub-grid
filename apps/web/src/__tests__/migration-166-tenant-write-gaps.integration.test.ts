// @vitest-environment node

/**
 * Migration 166 (F-221): the schedule tables keep no editor write policy, and
 * a job override can't be moved to another organization by changing its job.
 * Each case runs 166 from its file inside BEGIN/ROLLBACK against the seeded
 * local database.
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
    await probe.query("SELECT 1 FROM public.job_shift_overrides LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("166_tenant_write_gaps.sql"), "utf8");

let db: Client;

async function errorOf(sql: string, params: unknown[]): Promise<string> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(sql, params);
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
  }
}

/** A job and a shift it may override, in two different organizations. */
async function jobsAndShiftsInTwoOrgs() {
  const { rows } = await db.query<{ org_id: string; job_id: number; shift_id: number }>(
    `SELECT DISTINCT ON (j.org_id) j.org_id, j.id AS job_id, s.id AS shift_id
       FROM public.jobs j
       JOIN public.shift_categories s
         ON s.org_id = j.org_id AND s.archived_at IS NULL
        AND (cardinality(j.focus_area_ids) = 0 OR s.focus_area_id = ANY(j.focus_area_ids))
      WHERE j.archived_at IS NULL
        AND (cardinality(j.focus_area_ids) > 0 OR cardinality(j.department_ids) = 0)
        AND NOT EXISTS (
          SELECT 1 FROM public.job_shift_overrides o WHERE o.job_id = j.id AND o.shift_id = s.id
        )
      ORDER BY j.org_id, j.id, s.id
      LIMIT 2`,
  );
  if (rows.length < 2) throw new Error("The seed needs jobs in two organizations");
  return rows as [(typeof rows)[0], (typeof rows)[0]];
}

describe.skipIf(!reachable)("migration 166: tenant write gaps", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("leaves no editor write policy on the schedule tables", async () => {
    const { rows } = await db.query<{ policyname: string }>(
      `SELECT policyname FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('schedule_cells', 'schedule_cell_snapshots', 'schedule_cell_segments')
          AND policyname LIKE 'admin_write_%'`,
    );
    expect(rows).toEqual([]);
  });

  it("refuses moving an override to another organization's job", async () => {
    const [own, other] = await jobsAndShiftsInTwoOrgs();
    const { rows } = await db.query<{ id: number; org_id: string }>(
      `INSERT INTO public.job_shift_overrides (job_id, org_id, shift_id)
       VALUES ($1, $2, $3) RETURNING id, org_id`,
      [own.job_id, own.org_id, own.shift_id],
    );
    expect(rows[0]!.org_id).toBe(own.org_id);

    expect(
      await errorOf(`UPDATE public.job_shift_overrides SET job_id = $1 WHERE id = $2`, [
        other.job_id,
        rows[0]!.id,
      ]),
    ).toMatch(/job in its own organization/);
  });

  it("refuses an override whose shift belongs to another organization", async () => {
    const [own, other] = await jobsAndShiftsInTwoOrgs();
    expect(
      await errorOf(
        `INSERT INTO public.job_shift_overrides (job_id, org_id, shift_id) VALUES ($1, $2, $3)`,
        [own.job_id, own.org_id, other.shift_id],
      ),
    ).toMatch(/shift in its own organization|placement/);
  });
});
