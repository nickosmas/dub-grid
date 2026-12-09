// @vitest-environment node

/**
 * Migration 164 (F-253): publishing never rewrites a day before today. A
 * draft left on a past day (written while the day was ahead) is discarded,
 * not published, and a wholly past period is refused. Each case runs 164
 * from its file inside BEGIN/ROLLBACK against the seeded local database.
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
    await probe.query("SELECT 1 FROM public.schedule_cells LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("164_publish_never_rewrites_past_days.sql"), "utf8");

let db: Client;
let orgId: string;
let actorId: string;
let today: string;
let cellId: string;

describe.skipIf(!reachable)("164 publishing never rewrites a day before today", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    const { rows } = await db.query<{ orgId: string; actorId: string; today: string }>(
      `SELECT o.id AS "orgId", m.user_id AS "actorId", public.org_today(o.id)::text AS today
         FROM public.organizations o
         JOIN public.organization_memberships m ON m.org_id = o.id AND m.org_role = 'super_admin'
        WHERE o.slug = 'calmhaven'
        LIMIT 1`,
    );
    if (!rows[0]) throw new Error("Calm Haven needs a Super Admin. Run npm run db:reset");
    ({ orgId, actorId, today } = rows[0]);

    // A day three days ago published as worked, then the draft a scheduler
    // left while it was still ahead: removing it. Both are written past the
    // triggers, which refuse a new draft on a past day, so the case doesn't
    // depend on what the seed happens to hold for that date. The person must
    // be schedulable that day: a discard leaves someone Away's draft alone.
    await db.query("SET LOCAL session_replication_role = replica");
    const cell = await db.query<{ id: string }>(
      `INSERT INTO public.schedule_cells (org_id, emp_id, date)
       SELECT $1, e.id, $2::date - 3
         FROM public.employees e
        WHERE e.org_id = $1
          AND public.employee_schedulable_on(e.id, $2::date - 3)
          AND NOT EXISTS (
            SELECT 1 FROM public.schedule_cells c
             WHERE c.emp_id = e.id AND c.date = $2::date - 3)
        ORDER BY e.id
        LIMIT 1
       RETURNING id`,
      [orgId, today],
    );
    if (!cell.rows[0]) throw new Error("Calm Haven needs a schedulable person free three days ago");
    cellId = cell.rows[0].id;
    await db.query(
      `INSERT INTO public.schedule_cell_snapshots (cell_id, org_id, snapshot_kind, state_kind)
       VALUES ($1, $2, 'published', 'worked')`,
      [cellId, orgId],
    );
    await db.query(
      `INSERT INTO public.schedule_cell_snapshots (cell_id, org_id, snapshot_kind, state_kind)
       VALUES ($1, $2, 'draft', 'deleted')`,
      [cellId, orgId],
    );
    await db.query("SET LOCAL session_replication_role = origin");
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("refuses a period that has wholly passed", async () => {
    await expect(
      db.query(`SELECT public.publish_schedule($1, $2::date - 10, $2::date - 1, $3)`, [
        orgId,
        today,
        actorId,
      ]),
    ).rejects.toThrow(/Days before today are corrected, not published/);
  });

  it("discards the past draft and publishes from today on", async () => {
    const published = await db.query<{ id: string }>(
      `SELECT public.publish_schedule($1, $2::date - 5, $2::date + 5, $3) AS id`,
      [orgId, today, actorId],
    );
    const { rows } = await db.query<{ drafts: number; state: string; start: string }>(
      `SELECT
         (SELECT count(*)::int FROM public.schedule_cell_snapshots
           WHERE cell_id = $1 AND snapshot_kind = 'draft') AS drafts,
         (SELECT state_kind FROM public.schedule_cell_snapshots
           WHERE cell_id = $1 AND snapshot_kind = 'published') AS state,
         (SELECT start_date::text FROM public.publish_history WHERE id = $2) AS start`,
      [cellId, published.rows[0].id],
    );
    expect(rows[0]).toEqual({ drafts: 0, state: "worked", start: today });
  });
});
