// @vitest-environment node

/**
 * Migration 212: a shift that moves to someone already working that day keeps
 * its own times, and leaves theirs alone. Each case runs inside BEGIN/ROLLBACK
 * against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { readFileSync } from "node:fs";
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
    await probe.query("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
let db: Client;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`No seed row for: ${sql}. Run npm run db:reset`);
  return rows[0] as T;
}

const MIGRATION = readFileSync(migrationPath("212_moved_shift_keeps_its_times.sql"), "utf8");
const DATE = "2036-03-04";
const OTHER_DATE = "2036-03-06";

interface Fixture {
  orgId: string;
  actorId: string;
  asker: string;
  taker: string;
  dayId: number;
  eveningId: number;
  jobId: number;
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
  const pair = await one<{ area: string; day: string; evening: string; job: string }>(
    `SELECT a.focus_area_id AS area, a.id AS day, b.id AS evening, j.id AS job
       FROM public.shift_categories a
       JOIN public.shift_categories b
         ON b.org_id = a.org_id AND b.focus_area_id = a.focus_area_id
        AND b.archived_at IS NULL AND b.id > a.id
       JOIN public.jobs j ON j.org_id = a.org_id AND j.archived_at IS NULL
      WHERE a.org_id = $1 AND a.archived_at IS NULL AND a.focus_area_id IS NOT NULL
      ORDER BY a.id, b.id, j.id LIMIT 1`,
    [orgId],
  );
  await db.query(
    `UPDATE public.shift_categories
        SET start_time = CASE WHEN id = $1 THEN TIME '07:00' ELSE TIME '15:00' END,
            end_time = CASE WHEN id = $1 THEN TIME '15:00' ELSE TIME '23:00' END
      WHERE id IN ($1, $2)`,
    [pair.day, pair.evening],
  );
  // Everyone here qualifies, so only the times are under test.
  await db.query(
    `UPDATE public.jobs SET eligible_role_ids = '{}', required_certification_ids = '{}' WHERE id = $1`,
    [pair.job],
  );
  const { rows: people } = await db.query<{ id: string }>(
    `UPDATE public.employees SET focus_area_ids = array_append(array_remove(focus_area_ids, $2::bigint), $2::bigint)
      WHERE id IN (SELECT id FROM public.employees
        WHERE org_id = $1 AND status = 'active' AND archived_at IS NULL
          AND user_id IS DISTINCT FROM $3 ORDER BY id LIMIT 2)
      RETURNING id`,
    [orgId, pair.area, actorId],
  );
  return {
    orgId,
    actorId,
    asker: people[0].id,
    taker: people[1].id,
    dayId: Number(pair.day),
    eveningId: Number(pair.evening),
    jobId: Number(pair.job),
  };
}

async function publishShift(
  fx: Fixture,
  empId: string,
  date: string,
  shiftId: number,
  times: [string, string] | null,
) {
  await db.query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::date, 'published', 'worked', $4::bigint[], $5::bigint[], NULL::bigint,
       $6, $7, NULL, FALSE, NULL::bigint, NULL, $8, ARRAY[FALSE])`,
    [
      fx.orgId,
      empId,
      date,
      [shiftId],
      [fx.jobId],
      times?.[0] ?? null,
      times?.[1] ?? null,
      fx.actorId,
    ],
  );
}

async function cell(fx: Fixture, empId: string, date: string) {
  const row = await one<{ shift_ids: string[]; start: string | null; end: string | null }>(
    `SELECT shift_ids, custom_start_time AS start, custom_end_time AS "end"
       FROM public.get_schedule_cell_snapshot_payload($1, $2, $3::date, 'published')`,
    [fx.orgId, empId, date],
  );
  return { shiftIds: row.shift_ids.map(Number), start: row.start, end: row.end };
}

const stateOf = (fx: Fixture, empId: string, date: string) => `(
  SELECT public.cell_state_with_shift_keys(
    public.build_schedule_cell_state_json(p.state_kind, p.shift_ids, p.job_ids, p.absence_type_id,
      p.custom_start_time, p.custom_end_time, NULL, FALSE, p.is_mentored_flags),
    public.cell_snapshot_shift_keys('${fx.orgId}', '${empId}', '${date}', 'published'))
  FROM public.get_schedule_cell_snapshot_payload('${fx.orgId}', '${empId}', '${date}', 'published') p)`;

async function approve(fx: Fixture, type: "pickup" | "swap") {
  const target = type === "swap" ? stateOf(fx, fx.taker, OTHER_DATE) : "NULL";
  const { id } = await one<{ id: string }>(
    `INSERT INTO public.shift_requests (org_id, type, status, requester_emp_id,
       requester_shift_date, requester_state, target_emp_id, target_shift_date, target_state)
     VALUES ($1, $2, 'pending_approval', $3, $4, ${stateOf(fx, fx.asker, DATE)}, $5, $6, ${target})
     RETURNING id`,
    [fx.orgId, type, fx.asker, DATE, fx.taker, type === "swap" ? OTHER_DATE : DATE],
  );
  await actAsAuthenticated(db, {
    sub: fx.actorId,
    role: "authenticated",
    org_id: fx.orgId,
    org_role: "super_admin",
    platform_role: "none",
  });
  await db.query(`SELECT public.resolve_shift_request($1, TRUE, NULL)`, [id]);
  await db.query(`RESET ROLE`);
}

async function inTransaction(body: (fx: Fixture) => Promise<void>) {
  await db.query("BEGIN");
  try {
    await db.query(MIGRATION);
    await body(await loadFixture());
  } finally {
    await db.query("ROLLBACK");
  }
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("212 a moved shift's own times", () => {
  it.each([
    ["only the moved shift has them", null, 1, "08:00", 1, "|08:00"],
    ["only the other shift has them", "09:00", 1, null, 1, "09:00|"],
    ["both have them", "09:00", 1, "08:00", 1, "09:00|08:00"],
    ["neither has them", null, 1, null, 1, null],
    ["the first of two shifts has them", "09:00|", 2, "08:00", 1, "09:00||08:00"],
  ])("keeps a place for every shift when %s", async (_case, first, n, second, m, joined) => {
    await inTransaction(async () => {
      const row = await one<{ joined: string | null }>(
        `SELECT public.joined_schedule_custom_times($1, $2, $3, $4) AS joined`,
        [first, n, second, m],
      );
      expect(row.joined).toBe(joined);
    });
  });

  it("follows a covered shift to someone already working", async () => {
    await inTransaction(async (fx) => {
      await publishShift(fx, fx.asker, DATE, fx.eveningId, ["18:15", "20:45"]);
      await publishShift(fx, fx.taker, DATE, fx.dayId, null);
      await approve(fx, "pickup");
      expect(await cell(fx, fx.taker, DATE)).toEqual({
        shiftIds: [fx.dayId, fx.eveningId],
        start: "|18:15",
        end: "|20:45",
      });
    });
  });

  it("follows both shifts of a swap between people already working", async () => {
    await inTransaction(async (fx) => {
      await publishShift(fx, fx.asker, DATE, fx.eveningId, ["18:15", "20:45"]);
      await publishShift(fx, fx.taker, DATE, fx.dayId, null);
      await publishShift(fx, fx.taker, OTHER_DATE, fx.eveningId, ["18:30", "21:00"]);
      await publishShift(fx, fx.asker, OTHER_DATE, fx.dayId, null);
      await approve(fx, "swap");
      const shiftIds = [fx.dayId, fx.eveningId];
      expect(await cell(fx, fx.taker, DATE)).toEqual({ shiftIds, start: "|18:15", end: "|20:45" });
      expect(await cell(fx, fx.asker, OTHER_DATE)).toEqual({
        shiftIds,
        start: "|18:30",
        end: "|21:00",
      });
    });
  });
});
