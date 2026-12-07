// @vitest-environment node

/**
 * Migration 158: a day's shifts are stored in time order, whichever order a
 * save sent them in, and cells already stored out of order are sorted once.
 * Each case runs 158 from its file inside BEGIN/ROLLBACK against the seeded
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
    await probe.query("SELECT 1 FROM public.schedule_cell_segments LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("158_cell_shifts_in_time_order.sql"), "utf8");

interface Fixture {
  orgId: string;
  empId: string;
  dayShiftId: number;
  eveningShiftId: number;
  jobId: number;
}

interface StoredCell {
  shiftIds: number[];
  mentored: boolean[];
  customStart: string | null;
  customEnd: string | null;
}

let db: Client;
let fx: Fixture;

async function loadFixture(): Promise<Fixture> {
  const { rows } = await db.query<Fixture>(
    `SELECT o.id AS "orgId",
            (SELECT e.id FROM public.employees e
              WHERE e.org_id = o.id AND e.status = 'active' AND e.archived_at IS NULL
                AND e.suspended_at IS NULL
              ORDER BY e.seniority, e.id LIMIT 1) AS "empId",
            d.id::int AS "dayShiftId",
            ev.id::int AS "eveningShiftId",
            (SELECT j.id::int FROM public.jobs j
              WHERE j.org_id = o.id AND j.assignment_mode = 'with_shift' AND j.archived_at IS NULL
              ORDER BY j.id LIMIT 1) AS "jobId"
       FROM public.organizations o
       JOIN public.shift_categories d
         ON d.org_id = o.id AND d.name = 'Day Shift' AND d.archived_at IS NULL
       JOIN public.shift_categories ev
         ON ev.org_id = o.id AND ev.name = 'Evening Shift' AND ev.archived_at IS NULL
        AND ev.focus_area_id = d.focus_area_id
      WHERE o.slug = 'calmhaven'
      ORDER BY d.id
      LIMIT 1`,
  );
  const row = rows[0];
  if (!row?.empId || !row.jobId) {
    throw new Error("Calm Haven needs a Day and Evening Shift and a person. Run npm run db:reset");
  }
  return row;
}

/** An empty cell far enough ahead that nothing seeded sits on it. */
async function newCell(): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO public.schedule_cells (org_id, emp_id, date)
     VALUES ($1, $2, (now() AT TIME ZONE 'UTC')::date + 900)
     RETURNING id`,
    [fx.orgId, fx.empId],
  );
  return rows[0].id;
}

async function stored(cellId: string, kind = "draft"): Promise<StoredCell> {
  const { rows } = await db.query<StoredCell>(
    `SELECT array_agg(seg.shift_id::int ORDER BY seg.position) AS "shiftIds",
            array_agg(seg.is_mentored ORDER BY seg.position) AS mentored,
            s.custom_start_time AS "customStart",
            s.custom_end_time AS "customEnd"
       FROM public.schedule_cell_snapshots s
       JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
      WHERE s.cell_id = $1 AND s.snapshot_kind = $2
      GROUP BY s.id`,
    [cellId, kind],
  );
  return rows[0];
}

async function save(
  cellId: string,
  shiftIds: number[],
  mentored: boolean[],
  customStart: string | null,
  customEnd: string | null,
): Promise<void> {
  await db.query(
    `SELECT public.sync_schedule_cell_snapshot(
       $1, $2, 'draft', 'worked', NULL, $3, $4, $5::bigint[], $6::bigint[], $7::boolean[])`,
    [cellId, fx.orgId, customStart, customEnd, shiftIds, shiftIds.map(() => fx.jobId), mentored],
  );
}

describe.skipIf(!reachable)("158 a day's shifts are stored in time order", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    fx = await loadFixture();
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("stores Evening then Day as Day then Evening, each keeping its times and mentored flag", async () => {
    await db.query(MIGRATION);
    const cellId = await newCell();
    await save(
      cellId,
      [fx.eveningShiftId, fx.dayShiftId],
      [true, false],
      "16:00|07:00",
      "23:00|15:00",
    );
    expect(await stored(cellId)).toEqual({
      shiftIds: [fx.dayShiftId, fx.eveningShiftId],
      mentored: [false, true],
      customStart: "07:00|16:00",
      customEnd: "15:00|23:00",
    });
  });

  it("moves a custom time set on only one shift with that shift", async () => {
    await db.query(MIGRATION);
    const cellId = await newCell();
    await save(cellId, [fx.eveningShiftId, fx.dayShiftId], [false, false], "16:00|", "23:00|");
    expect(await stored(cellId)).toMatchObject({
      shiftIds: [fx.dayShiftId, fx.eveningShiftId],
      customStart: "|16:00",
      customEnd: "|23:00",
    });
  });

  it("leaves shifts already in time order exactly as sent", async () => {
    await db.query(MIGRATION);
    const cellId = await newCell();
    await save(cellId, [fx.dayShiftId, fx.eveningShiftId], [false, true], "07:00|", "15:00|");
    expect(await stored(cellId)).toEqual({
      shiftIds: [fx.dayShiftId, fx.eveningShiftId],
      mentored: [false, true],
      customStart: "07:00|",
      customEnd: "15:00|",
    });
  });

  it("sorts a cell already stored out of order", async () => {
    const cellId = await newCell();
    // Written the way a save before 158 left it.
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.schedule_cell_snapshots
         (cell_id, org_id, snapshot_kind, state_kind, custom_start_time, custom_end_time)
       VALUES ($1, $2, 'published', 'worked', '16:00|', '23:00|')
       RETURNING id`,
      [cellId, fx.orgId],
    );
    await db.query(
      `INSERT INTO public.schedule_cell_segments
         (snapshot_id, org_id, position, shift_id, job_id, is_mentored)
       VALUES ($1, $2, 0, $3, $5, true), ($1, $2, 1, $4, $5, false)`,
      [rows[0].id, fx.orgId, fx.eveningShiftId, fx.dayShiftId, fx.jobId],
    );
    // The migration runs in a transaction of its own; fire this one's queued
    // notes trigger so its ALTER TABLE sees none pending.
    await db.query("SET CONSTRAINTS public.trigger_schedule_notes_follow_snapshots IMMEDIATE");

    await db.query(MIGRATION);

    expect(await stored(cellId, "published")).toEqual({
      shiftIds: [fx.dayShiftId, fx.eveningShiftId],
      mentored: [false, true],
      customStart: "|16:00",
      customEnd: "|23:00",
    });
  });
});
