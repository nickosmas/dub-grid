// @vitest-environment node

/**
 * Migration 202 against the seeded local database: repeats, taking shifts next
 * to a night shift, publish history, request privacy and live messages. Each
 * case rolls back. Skipped when the local Postgres is unreachable.
 */

import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const probe = new Client({ connectionString: DB_URL, connectionTimeoutMillis: 2000 });
const reachable = await probe.connect().then(
  () => true,
  () => false,
);
await probe.end().catch(() => undefined);

const db = new Client({ connectionString: DB_URL });
let orgId: string;
let today: string;
let editor: { userId: string; empId: string };
let staff: { userId: string; empId: string };
let shiftId: number;
let jobId: number;

const one = async <T extends object>(sql: string, params: unknown[] = []): Promise<T> => {
  const { rows } = await db.query<T>(sql, params);
  if (!rows[0]) throw new Error(`No row for: ${sql}`);
  return rows[0];
};

const member = (email: string) =>
  one<{ userId: string; empId: string }>(
    `SELECT u.id AS "userId", e.id AS "empId" FROM auth.users u
       JOIN public.employees e ON e.user_id = u.id AND e.org_id = $1 WHERE u.email = $2`,
    [orgId, email],
  );

const day = (offset: number) =>
  one<{ day: string }>(`SELECT ($1::date + $2::integer)::text AS day`, [today, offset]).then(
    (row) => row.day,
  );

async function asUser(user: { userId: string }, role: string) {
  await actAsAuthenticated(db, {
    sub: user.userId,
    role: "authenticated",
    org_id: orgId,
    org_role: role,
    platform_role: "none",
  });
}

async function asOwner() {
  await db.query("RESET ROLE");
  await db.query("RESET request.jwt.claims");
}

async function write(
  empId: string,
  date: string,
  kind: "draft" | "published",
  start: string,
  end: string,
  seriesId: string | null = null,
) {
  await db.query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::date, $4, 'worked', ARRAY[$5::bigint], ARRAY[$6::bigint], NULL, $7, $8, $9)`,
    [orgId, empId, date, kind, shiftId, jobId, start, end, seriesId],
  );
}

const state = (start?: string, end?: string) =>
  JSON.stringify({
    kind: "worked",
    segments: [{ shiftId, jobId }],
    ...(start ? { customStartTime: start, customEndTime: end } : {}),
  });

async function repeatDaily(empId: string, from: string, to: string, body = state()) {
  const id = randomUUID();
  await asUser(editor, "super_admin");
  await db.query(
    `SELECT public.create_shift_series($1, $2, $3, $4::jsonb, 'daily', NULL, $5::date, $6::date)`,
    [id, empId, orgId, body, from, to],
  );
  await asOwner();
  return id;
}

const cells = async (empId: string, from: string, to: string) => {
  const { rows } = await db.query<{ day: string; kinds: string; start: string | null }>(
    `SELECT c.date::text AS day,
            string_agg(s.snapshot_kind || ':' || s.state_kind, ',' ORDER BY s.snapshot_kind) AS kinds,
            max(s.custom_start_time) FILTER (WHERE s.snapshot_kind = 'draft') AS start
       FROM public.schedule_cells c JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id
      WHERE c.emp_id = $1 AND c.date BETWEEN $2::date AND $3::date
      GROUP BY c.date ORDER BY c.date`,
    [empId, from, to],
  );
  return rows;
};

beforeAll(async () => {
  if (!reachable) return;
  await db.connect();
  orgId = (await one<{ id: string }>(`SELECT id FROM organizations WHERE slug = 'calmhaven'`)).id;
  today = (await one<{ day: string }>(`SELECT public.org_today($1)::text AS day`, [orgId])).day;
  editor = await member("qa-super-admin@dubgrid.test");
  staff = await member("qa-regular@dubgrid.test");
  const pair = await one<{ shift_id: string; job_id: string }>(
    `SELECT s.id AS shift_id, j.id AS job_id FROM public.shift_categories s
       JOIN public.jobs j ON j.org_id = s.org_id AND j.archived_at IS NULL
        AND j.assignment_mode = 'with_shift'
      WHERE s.org_id = $1 AND s.archived_at IS NULL ORDER BY s.id, j.id LIMIT 1`,
    [orgId],
  );
  shiftId = Number(pair.shift_id);
  jobId = Number(pair.job_id);
});

afterAll(async () => {
  await db.end().catch(() => undefined);
});

describe.runIf(reachable)("migration 202 (live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(`DELETE FROM public.schedule_cells WHERE emp_id = ANY ($1::uuid[])`, [
      [editor.empId, staff.empId],
    ]);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("changing a repeat leaves the days that have passed (F-304)", async () => {
    const [from, yesterday, to] = await Promise.all([day(-3), day(-1), day(3)]);
    const id = await repeatDaily(staff.empId, from, to);
    await write(staff.empId, from, "published", "07:00", "15:00", id);
    const before = await cells(staff.empId, from, yesterday);

    await asUser(editor, "super_admin");
    await db.query(
      `SELECT public.reschedule_shift_series($1, $2, 'weekly', ARRAY[
         EXTRACT(DOW FROM $4::date)]::smallint[], $3::date, $4::date, NULL, FALSE, TRUE)`,
      [id, orgId, from, to],
    );
    await asOwner();

    expect(await cells(staff.empId, from, yesterday)).toEqual(before);
    expect((await cells(staff.empId, today, to)).map((cell) => cell.day)).toEqual([to]);
  });

  it("a repeat skips days away, says how many, and keeps the shift's own times (F-319, F-320)", async () => {
    const [from, awayFrom, awayUntil, to] = await Promise.all([day(1), day(3), day(5), day(7)]);
    await db.query(
      `UPDATE public.employees SET planned_status = 'away', planned_from = $2, planned_until = $3
        WHERE id = $1`,
      [staff.empId, awayFrom, awayUntil],
    );
    await db.query(`DELETE FROM public.schedule_cells WHERE emp_id = $1`, [staff.empId]);

    const id = await repeatDaily(staff.empId, from, to, state("09:00", "13:00"));

    const made = await cells(staff.empId, from, to);
    expect(made).toHaveLength(5);
    expect(made.every((cell) => cell.start === "09:00")).toBe(true);
    expect(await one(`SELECT public.shift_series_days_away($1, $2) AS days`, [orgId, id])).toEqual({
      days: 2,
    });
  });

  it("a repeat can still be changed while its person is away today (F-319)", async () => {
    const [from, back, to] = await Promise.all([day(1), day(3), day(5)]);
    const id = await repeatDaily(staff.empId, from, to);
    await db.query(
      `UPDATE public.employees SET status = 'inactive', away_until = $2 WHERE id = $1`,
      [staff.empId, back],
    );
    await asUser(editor, "super_admin");
    await db.query(
      `SELECT public.reschedule_shift_series($1, $2, 'daily', NULL, $3::date, $4::date)`,
      [id, orgId, from, to],
    );
    await asOwner();
    const { rows } = await db.query<{ day: string }>(
      `SELECT DISTINCT c.date::text AS day FROM public.schedule_cells c
         JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id AND s.state_kind = 'worked'
        WHERE c.emp_id = $1 AND c.date BETWEEN $2::date AND $3::date ORDER BY day`,
      [staff.empId, from, to],
    );
    expect(rows.map((row) => row.day)).toEqual([back, await day(4), to]);
  });

  it("refuses a shift that a night shift the day before runs into, and not one beside it (F-311)", async () => {
    const [night, morning] = await Promise.all([day(10), day(11)]);
    await write(staff.empId, night, "published", "23:00", "07:30");
    const overlaps = (date: string, start: string, end: string, leaving: string | null = null) =>
      one<{ hit: boolean }>(
        `SELECT public.works_overlapping_adjacent_day($1, $2, $3::date, ARRAY[$4::bigint],
           ARRAY[$5::bigint], $6, $7, $8::date, ARRAY[$4::bigint], ARRAY[$5::bigint]) AS hit`,
        [orgId, staff.empId, date, shiftId, jobId, start, end, leaving],
      ).then((row) => row.hit);

    expect(await overlaps(morning, "07:00", "15:00")).toBe(true);
    expect(await overlaps(morning, "07:30", "15:00")).toBe(false);
    // The night shift is the one given away in the swap.
    expect(await overlaps(morning, "07:00", "15:00", night)).toBe(false);
    // A night shift the day before reaches into the one already held.
    expect(await overlaps(await day(9), "23:00", "07:00")).toBe(false);
    await write(staff.empId, night, "published", "06:00", "14:00");
    expect(await overlaps(await day(9), "23:00", "07:00")).toBe(true);
  });

  it("someone else's shift in a day filled as empty is a conflict (F-318)", async () => {
    const date = await day(12);
    const save = () =>
      db.query(
        `SELECT public.write_schedule_cell_snapshot($1, $2, $3::date, 'draft', 'worked',
           ARRAY[$4::bigint], ARRAY[$5::bigint], p_expected_version => -1)`,
        [orgId, staff.empId, date, shiftId, jobId],
      );
    await asUser(editor, "super_admin");
    await save();
    await expect(save()).rejects.toThrow(/Optimistic lock failed: expected an empty day/);
  });

  it("keeps a period's publish however many follow it (F-312)", async () => {
    const date = await day(20);
    const { id } = await one<{ id: string }>(
      `INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count, published_at)
       VALUES ($1, $2, $3, $3, 1, now() - INTERVAL '1 year') RETURNING id`,
      [orgId, editor.userId, date],
    );
    await db.query(
      `INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count)
       SELECT $1, $2, $3, $3, 1 FROM generate_series(1, 101)`,
      [orgId, editor.userId, date],
    );
    await write(staff.empId, date, "draft", "07:00", "15:00");
    await asUser(editor, "super_admin");
    await db.query(`SELECT public.publish_schedule($1, $2::date, $2::date)`, [orgId, date]);
    await asOwner();
    await one(`SELECT id FROM public.publish_history WHERE id = $1`, [id]);
  });

  it("an open shift a call-off left stays open when its person is suspended (F-321)", async () => {
    const date = await day(14);
    const request = (parent: string | null) =>
      one<{ id: string }>(
        `INSERT INTO public.shift_requests (org_id, type, status, requester_emp_id,
           requester_shift_date, requester_state, parent_request_id)
         VALUES ($1, 'pickup', 'open', $2, $3, $4::jsonb, $5) RETURNING id`,
        [orgId, staff.empId, date, state(), parent],
      );
    const own = await request(null);
    const vacated = await request(own.id);
    await db.query(`UPDATE public.employees SET suspended_at = now() WHERE id = $1`, [staff.empId]);
    const { rows } = await db.query(
      `SELECT id, status::text FROM public.shift_requests WHERE id = ANY ($1::uuid[])`,
      [[own.id, vacated.id]],
    );
    expect(Object.fromEntries(rows.map((row) => [row.id, row.status]))).toEqual({
      [own.id]: "expired",
      [vacated.id]: "open",
    });
  });

  it("staff read only their own requests and open shifts, never a manager's note (F-359)", async () => {
    const date = await day(15);
    const request = (empId: string, status: string) =>
      one<{ id: string }>(
        `INSERT INTO public.shift_requests (org_id, type, status, requester_emp_id,
           requester_shift_date, requester_state)
         VALUES ($1, 'pickup', $2::shift_request_status, $3, $4, $5::jsonb) RETURNING id`,
        [orgId, status, empId, date, state()],
      ).then((row) => row.id);
    const [theirs, open, own] = [
      await request(editor.empId, "cancelled"),
      await request(editor.empId, "open"),
      await request(staff.empId, "cancelled"),
    ];
    const seen = async () => {
      const { rows } = await db.query<{ id: string }>(
        `SELECT id FROM public.shift_requests WHERE id = ANY ($1::uuid[])`,
        [[theirs, open, own]],
      );
      return rows.map((row) => row.id).sort();
    };

    await asUser(staff, "user");
    expect(await seen()).toEqual([open, own].sort());
    await asUser(editor, "super_admin");
    expect(await seen()).toEqual([theirs, open, own].sort());
    await expect(db.query(`SELECT admin_note FROM public.shift_requests`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it("returns every import outcome as one value (F-341)", async () => {
    const [from, to] = await Promise.all([day(30), day(37)]);
    await write(staff.empId, from, "published", "07:00", "15:00");
    await asUser(editor, "super_admin");
    const args = [orgId, from, to];
    const { outcomes } = await one<{ outcomes: unknown[] }>(
      `SELECT public.import_previous_schedule_outcomes($1, $2::date, $2::date, $3::date, $3::date, TRUE) AS outcomes`,
      args,
    );
    const { rows } = await db.query(
      `SELECT to_jsonb(o) AS outcome FROM public.import_previous_schedule($1, $2::date, $2::date, $3::date, $3::date, TRUE) o`,
      args,
    );
    expect(outcomes.length).toBeGreaterThan(0);
    expect(outcomes).toEqual(rows.map((row) => row.outcome));
  });

  it("sends one live message per change however many statements make it (F-330)", async () => {
    const count = () =>
      one<{ n: number }>(
        `SELECT count(*)::integer AS n FROM realtime.messages WHERE inserted_at >= LOCALTIMESTAMP`,
      ).then((row) => row.n);
    await write(staff.empId, await day(40), "published", "07:00", "15:00");
    const first = await count();
    expect(first).toBeGreaterThan(0);
    await write(staff.empId, await day(41), "published", "07:00", "15:00");
    await write(staff.empId, await day(42), "published", "07:00", "15:00");
    expect(await count()).toBe(first);
  });
});
