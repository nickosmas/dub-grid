// @vitest-environment node

/**
 * Migration 154: publish reads only the cells that hold a draft (F-147). The
 * same period is published once by the function as 092 left it and once after
 * 154, each inside BEGIN/ROLLBACK against the seeded local database, and both
 * must write the same change rows and leave the same snapshots.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";
import { restoreProfilePlatformColumns } from "./helpers/profile-platform-columns";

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
    await probe.query("SELECT 1 FROM public.schedule_cell_snapshots LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

// Dates no other integration test seeds, so no two suites contend for one cell.
const DAYS = {
  untouched: "2035-06-04",
  added: "2035-06-05",
  edited: "2035-06-06",
  removed: "2035-06-07",
  undone: "2035-06-08",
} as const;
const FIRST = DAYS.untouched;
const LAST = DAYS.undone;

const MIGRATION = readFileSync(migrationPath("154_publish_scans_drafted_cells.sql"), "utf8");

interface Fixture {
  orgId: string;
  empId: string;
  actorId: string;
  shiftId: number;
  jobId: number;
}

interface Outcome {
  changeCount: number;
  changes: unknown[];
  snapshots: unknown[];
}

let db: Client;
let fx: Fixture;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`No seed row for: ${sql}. Run npm run db:reset`);
  return rows[0] as T;
}

async function loadFixture(): Promise<Fixture> {
  const { id: orgId } = await one<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  const { user_id: actorId } = await one<{ user_id: string }>(
    `SELECT user_id FROM public.organization_memberships
      WHERE org_id = $1 AND org_role = 'super_admin' AND archived_at IS NULL
      ORDER BY user_id LIMIT 1`,
    [orgId],
  );
  const shift = await one<{ id: number; fa: number }>(
    `SELECT id, focus_area_id AS fa FROM public.shift_categories
      WHERE org_id = $1 AND archived_at IS NULL AND focus_area_id IS NOT NULL
      ORDER BY id LIMIT 1`,
    [orgId],
  );
  const job = await one<{ id: number }>(
    `SELECT id FROM public.jobs
      WHERE org_id = $1 AND archived_at IS NULL AND assignment_mode = 'with_shift'
        AND $2 = ANY(applicable_shift_ids)
      ORDER BY id LIMIT 1`,
    [orgId, shift.id],
  );
  const emp = await one<{ id: string }>(
    `SELECT id FROM public.employees
      WHERE org_id = $1 AND status = 'active' AND archived_at IS NULL AND $2 = ANY(focus_area_ids)
      ORDER BY seniority LIMIT 1`,
    [orgId, shift.fa],
  );
  return {
    orgId,
    empId: emp.id,
    actorId,
    shiftId: Number(shift.id),
    jobId: Number(job.id),
  };
}

async function cellOn(date: string): Promise<string> {
  const {
    rows: [cell],
  } = await db.query<{ id: string }>(
    `INSERT INTO public.schedule_cells (org_id, emp_id, date) VALUES ($1, $2, $3) RETURNING id`,
    [fx.orgId, fx.empId, date],
  );
  return cell.id;
}

async function snapshot(
  cellId: string,
  kind: "draft" | "published",
  state: "worked" | "deleted",
  times: [string, string] | [null, null] = [null, null],
): Promise<void> {
  const worked = state === "worked";
  await db.query(
    `SELECT public.sync_schedule_cell_snapshot($1, $2, $3, $4, NULL, $5, $6,
       $7::bigint[], $8::bigint[])`,
    [
      cellId,
      fx.orgId,
      kind,
      state,
      times[0],
      times[1],
      worked ? [fx.shiftId] : [],
      worked ? [fx.jobId] : [],
    ],
  );
}

async function seedPeriod(): Promise<void> {
  await snapshot(await cellOn(DAYS.untouched), "published", "worked");

  await snapshot(await cellOn(DAYS.added), "draft", "worked");

  const edited = await cellOn(DAYS.edited);
  await snapshot(edited, "published", "worked");
  await snapshot(edited, "draft", "worked", ["08:00", "16:00"]);

  const removed = await cellOn(DAYS.removed);
  await snapshot(removed, "published", "worked");
  await snapshot(removed, "draft", "deleted");

  const undone = await cellOn(DAYS.undone);
  await snapshot(undone, "published", "worked");
  await snapshot(undone, "draft", "worked");
}

async function publish(applyMigration: boolean): Promise<Outcome> {
  await db.query("BEGIN");
  await restoreProfilePlatformColumns(db);
  try {
    await db.query("LOCK TABLE public.schedule_cells IN SHARE ROW EXCLUSIVE MODE");
    if (applyMigration) await db.query(MIGRATION);
    await seedPeriod();
    const {
      rows: [{ id: historyId }],
    } = await db.query<{ id: string }>(
      `SELECT public.publish_schedule_unguarded($1, $2, $3, $4) AS id`,
      [fx.orgId, FIRST, LAST, fx.actorId],
    );
    const {
      rows: [{ change_count: changeCount }],
    } = await db.query<{ change_count: number }>(
      `SELECT change_count FROM public.publish_history WHERE id = $1`,
      [historyId],
    );
    // Shift keys (160) are new on each run, so the comparison leaves them out.
    const unkeyed = (column: string) => `CASE
        WHEN jsonb_typeof(${column} -> 'segments') = 'array' THEN jsonb_set(${column}, '{segments}',
          (SELECT COALESCE(jsonb_agg(seg - 'shiftKey'), '[]'::JSONB)
             FROM jsonb_array_elements(${column} -> 'segments') seg))
        ELSE ${column}
      END`;
    const { rows: changes } = await db.query(
      `SELECT date::text, kind, ${unkeyed("from_state")} AS from_state,
              ${unkeyed("to_state")} AS to_state, from_custom_start::text,
              to_custom_start::text, to_custom_end::text
         FROM public.schedule_publish_changes
        WHERE publish_history_id = $1
        ORDER BY date`,
      [historyId],
    );
    const { rows: snapshots } = await db.query(
      `SELECT c.date::text, s.snapshot_kind, s.state_kind, s.custom_start_time, s.custom_end_time
         FROM public.schedule_cells c
         JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id
        WHERE c.org_id = $1 AND c.emp_id = $2 AND c.date BETWEEN $3 AND $4
        ORDER BY c.date, s.snapshot_kind`,
      [fx.orgId, fx.empId, FIRST, LAST],
    );
    return { changeCount, changes, snapshots };
  } finally {
    await db.query("ROLLBACK");
  }
}

describe.skipIf(!reachable)("154 publish reads only drafted cells", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    fx = await loadFixture();
  });

  afterAll(async () => {
    await db?.end();
  });

  it("writes what the earlier publish wrote", async () => {
    const before = await publish(false);
    const after = await publish(true);

    expect(after).toEqual(before);
    expect(after.changeCount).toBe(3);
    expect(after.changes.map((c) => (c as { date: string; kind: string }).kind)).toEqual([
      "new",
      "modified",
      "deleted",
    ]);
    // Only published snapshots remain: the undone draft was dropped, the
    // removal deleted its cell, and the untouched day kept its shift.
    expect(after.snapshots).toEqual([
      expect.objectContaining({ date: DAYS.untouched, snapshot_kind: "published" }),
      expect.objectContaining({ date: DAYS.added, snapshot_kind: "published" }),
      expect.objectContaining({
        date: DAYS.edited,
        snapshot_kind: "published",
        custom_start_time: "08:00",
      }),
      expect.objectContaining({ date: DAYS.undone, snapshot_kind: "published" }),
    ]);
  });
});
