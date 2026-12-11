// @vitest-environment node

/**
 * Migration 171: adding an open shift takes effect at once, as removing one
 * does. Each case runs 171 from its file inside BEGIN/ROLLBACK against the
 * seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { beginWithLocks } from "./helpers/migration-locks";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";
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
    await probe.query("SELECT 1 FROM public.focus_areas LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("171_open_shifts_live_on_save.sql"), "utf8");
const PUBLISH_AS_SHOWN = readFileSync(
  migrationPath("172_publish_open_shifts_as_shown.sql"),
  "utf8",
);

// Publish writes every schedule table.
const LOCKED_TABLES = [
  "public.schedule_cells",
  "public.schedule_cell_snapshots",
  "public.schedule_cell_segments",
  "public.schedule_notes",
  "public.publish_history",
  "public.schedule_publish_changes",
];

interface Fixture {
  orgId: string;
  areaId: number;
  shiftId: number;
  jobId: number;
  superAdmin: string;
  regular: string;
}

let db: Client;
let fx: Fixture;
let day: string;

async function userId(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
    email,
  ]);
  if (!rows[0]) throw new Error("Local QA accounts missing; run npm run db:reset");
  return rows[0].id;
}

async function loadFixture(): Promise<Fixture> {
  const { rows } = await db.query<{
    orgId: string;
    areaId: number;
    shiftId: number;
    jobId: number;
  }>(
    `SELECT area.org_id AS "orgId", area.id::INT AS "areaId", shift.id::INT AS "shiftId",
            job.id::INT AS "jobId"
       FROM public.organizations o
       JOIN public.focus_areas area ON area.org_id = o.id AND area.archived_at IS NULL
       JOIN public.shift_categories shift
         ON shift.org_id = o.id AND shift.focus_area_id = area.id AND shift.archived_at IS NULL
        AND shift.start_time IS NOT NULL AND shift.end_time IS NOT NULL
       JOIN public.jobs job
         ON job.org_id = o.id AND job.archived_at IS NULL AND job.assignment_mode <> 'shiftless'
        AND (cardinality(job.applicable_shift_ids) = 0 OR shift.id = ANY (job.applicable_shift_ids))
      WHERE o.slug = 'calmhaven'
      ORDER BY area.id, shift.id, job.id
      LIMIT 1`,
  );
  if (!rows[0]) throw new Error("Seeded organizations missing; run npm run db:reset");
  return {
    ...rows[0],
    superAdmin: await userId("qa-super-admin@dubgrid.test"),
    regular: await userId("qa-regular@dubgrid.test"),
  };
}

async function orgDay(days: number): Promise<string> {
  const { rows } = await db.query<{ day: string }>(
    `SELECT (public.org_today($1) + $2::INT)::TEXT AS day`,
    [fx.orgId, days],
  );
  return rows[0].day;
}

const editor = () => ({ sub: fx.superAdmin, org_id: fx.orgId });
const staff = () => ({ sub: fx.regular, org_id: fx.orgId });

/** Runs `sql` as the signed-in caller: its first row, or the error message. */
async function as<T>(
  claims: Record<string, unknown>,
  sql: string,
  params: unknown[],
): Promise<{ rows: T[]; error: string | null; code: string | null }> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify(simulatedTokenClaims({ role: "authenticated", ...claims })),
    ]);
    await db.query("SET LOCAL ROLE authenticated");
    const { rows } = await db.query<T & Record<string, unknown>>(sql, params);
    await db.query("RESET ROLE");
    await db.query("RELEASE SAVEPOINT attempt");
    return { rows, error: null, code: null };
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    await db.query("RESET ROLE");
    const failure = error as { message: string; code?: string };
    return { rows: [], error: failure.message, code: failure.code ?? null };
  } finally {
    await db.query(`SELECT set_config('request.jwt.claims', '', true)`);
  }
}

const ADD = `SELECT public.add_open_shifts($1, $2, $3::date, $4, $5, $6, $7, $8) AS value`;
const REMOVE = `SELECT public.remove_added_open_shifts($1, $2, $3::date, $4, $5, $6) AS value`;
const READ = `SELECT * FROM public.day_staffing_needs_in_range($1, $2::date, $2::date)`;

function add(count: number, base = 0, publishedBase = base) {
  return as<{ value: number }>(editor(), ADD, [
    fx.orgId,
    fx.areaId,
    day,
    fx.shiftId,
    fx.jobId,
    base,
    count,
    publishedBase,
  ]);
}

function remove(claims: Record<string, unknown>, count: number) {
  return as<{ value: number }>(claims, REMOVE, [
    fx.orgId,
    fx.areaId,
    day,
    fx.shiftId,
    fx.jobId,
    count,
  ]);
}

function read(claims: Record<string, unknown>) {
  return as<{ needed: number | null; draft_needed: number | null }>(claims, READ, [fx.orgId, day]);
}

async function publish(): Promise<number> {
  const { rows: published } = await db.query<{ id: string }>(
    `SELECT public.publish_schedule_unguarded($1, $2::date, $2::date, $3) AS id`,
    [fx.orgId, day, fx.superAdmin],
  );
  const { rows } = await db.query<{ count: number }>(
    `SELECT change_count AS count FROM public.publish_history WHERE id = $1`,
    [published[0].id],
  );
  return rows[0].count;
}

/** Puts one active person's cell for the day in the draft. */
async function draftSomeone() {
  await db.query(
    `WITH cell AS (
       INSERT INTO public.schedule_cells (org_id, emp_id, date, updated_by)
       SELECT e.org_id, e.id, $2::date, $3 FROM public.employees e
        WHERE e.org_id = $1 AND e.status = 'active' AND e.archived_at IS NULL
          AND public.employee_schedulable_on(e.id, $2::date)
        LIMIT 1
       RETURNING id, org_id
     )
     INSERT INTO public.schedule_cell_snapshots (cell_id, org_id, snapshot_kind, state_kind)
     SELECT id, org_id, 'draft', 'deleted' FROM cell`,
    [fx.orgId, day, fx.superAdmin],
  );
}

function discard() {
  return db.query(`SELECT public.discard_schedule_drafts($1, NULL, $2::date, $2::date)`, [
    fx.orgId,
    day,
  ]);
}

async function messages(): Promise<string[]> {
  const { rows } = await db.query<{ topic: string }>(
    `SELECT m.topic FROM realtime.messages m
      WHERE m.payload->>'table' = 'day_staffing_needs' AND m.topic LIKE 'org:' || $1 || '%'
        AND NOT EXISTS (SELECT 1 FROM seen s WHERE s.id = m.id)
      ORDER BY m.topic`,
    [fx.orgId],
  );
  await db.query(`INSERT INTO seen SELECT id FROM realtime.messages ON CONFLICT DO NOTHING`);
  return rows.map((row) => row.topic.replace(fx.orgId, "<org>"));
}

describe.skipIf(!reachable)("171 open shifts live on save", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    fx = await loadFixture();
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await beginWithLocks(db, LOCKED_TABLES);
    await db.query(MIGRATION);
    // Far enough ahead that no seeded or other suite's draft shares the period.
    day = await orgDay(912);
    await db.query(`CREATE TEMP TABLE seen (id uuid PRIMARY KEY) ON COMMIT DROP`);
    await db.query(`INSERT INTO seen SELECT id FROM realtime.messages`);
  });

  afterEach(async () => {
    await db.query("RESET ROLE").catch(() => undefined);
    await db.query("ROLLBACK");
  });

  it("shows an added one to staff at once, and tells everyone", async () => {
    expect((await add(2)).rows[0].value).toBe(2);
    expect((await read(staff())).rows).toMatchObject([{ needed: 2, draft_needed: null }]);
    expect((await read(editor())).rows).toMatchObject([{ needed: 2, draft_needed: null }]);
    expect(await messages()).toEqual(["org:<org>"]);
    expect(await publish()).toBe(0);
    expect((await read(staff())).rows).toMatchObject([{ needed: 2 }]);
  });

  it("counts from the larger of the stored count and the caller's base", async () => {
    await add(2, 1);
    // A second editor who saw nobody scheduled still adds on top.
    expect((await add(1, 0)).rows[0].value).toBe(4);
    // One who sees more scheduled than the need adds on top of that.
    expect((await add(1, 6)).rows[0].value).toBe(7);
    expect((await read(staff())).rows).toMatchObject([{ needed: 7 }]);
  });

  it("shows staff only what was added, not the people in the draft", async () => {
    await draftSomeone();
    // Three people scheduled in the draft, none of them published.
    expect((await add(1, 3, 0)).rows[0].value).toBe(4);
    expect((await read(staff())).rows).toMatchObject([{ needed: 1, draft_needed: null }]);
    expect((await read(editor())).rows).toMatchObject([{ needed: 1, draft_needed: 4 }]);

    // Removing takes it from both.
    expect((await remove(editor(), 1)).rows[0].value).toBe(3);
    expect((await read(staff())).rows).toMatchObject([{ needed: 0 }]);
    await add(1, 3, 0);

    await publish();
    expect((await read(staff())).rows).toMatchObject([{ needed: 4, draft_needed: null }]);
  });

  it("drops the draft's count with the draft", async () => {
    // No draft that day: editors see what staff see.
    await add(1, 3, 0);
    expect((await read(editor())).rows).toMatchObject([{ needed: 1, draft_needed: null }]);

    await draftSomeone();
    expect((await read(editor())).rows).toMatchObject([{ needed: 1, draft_needed: 4 }]);
    await discard();
    expect((await read(editor())).rows).toMatchObject([{ needed: 1, draft_needed: null }]);
  });

  it("publishes what editors see once the day's drafts are undone", async () => {
    await db.query(PUBLISH_AS_SHOWN);
    await draftSomeone();
    await add(1, 3, 0);
    expect((await read(editor())).rows).toMatchObject([{ needed: 1, draft_needed: 4 }]);

    // Undone one at a time, which leaves the needs alone.
    await db.query(
      `DELETE FROM public.schedule_cell_snapshots AS draft USING public.schedule_cells AS cell
        WHERE draft.cell_id = cell.id AND cell.org_id = $1 AND cell.date = $2::date
          AND draft.snapshot_kind = 'draft'`,
      [fx.orgId, day],
    );
    const published = await as(
      editor(),
      `SELECT public.publish_schedule($1, $2::date, $2::date, $3)`,
      [fx.orgId, day, fx.superAdmin],
    );
    expect(published.error).toBeNull();
    expect((await read(staff())).rows).toMatchObject([{ needed: 1, draft_needed: null }]);
  });

  it("removes at once", async () => {
    await add(2);
    await messages();
    expect((await remove(editor(), 1)).rows[0].value).toBe(1);
    expect((await read(staff())).rows).toMatchObject([{ needed: 1 }]);
    expect((await remove(editor(), 1)).rows[0].value).toBe(0);
    expect((await read(editor())).rows).toEqual([]);
    expect(await messages()).toEqual(["org:<org>", "org:<org>"]);
    expect((await remove(editor(), 1)).code).toBe("P0002");
  });

  it("puts open shifts already waiting in a draft live, but none on past days", async () => {
    const past = await orgDay(-1);
    await db.query(
      `INSERT INTO public.day_staffing_needs
         (org_id, focus_area_id, shift_id, job_id, date, needed, draft_needed)
       VALUES ($1, $2, $3, $4, $5::date, NULL, 2), ($1, $2, $3, $4, $6::date, 1, 3),
              ($1, $2, $3, $4, $7::date, NULL, 2), ($1, $2, $3, $4, $8::date, 2, 0)`,
      [fx.orgId, fx.areaId, fx.shiftId, fx.jobId, day, past, await orgDay(-2), await orgDay(911)],
    );
    await db.query(MIGRATION);
    const { rows } = await db.query(
      `SELECT date = $2::date AS ahead, needed, draft_needed FROM public.day_staffing_needs
        WHERE org_id = $1 AND focus_area_id = $3 AND shift_id = $4 AND job_id = $5
          AND date IN ($2::date, $6::date, public.org_today($1) - 2, public.org_today($1) + 911)
        ORDER BY date`,
      [fx.orgId, day, fx.areaId, fx.shiftId, fx.jobId, past],
    );
    expect(rows).toEqual([
      { ahead: false, needed: 1, draft_needed: null },
      { ahead: true, needed: 2, draft_needed: null },
    ]);
  });

  it("refuses someone who can't edit shifts", async () => {
    await add(1);
    expect((await remove(staff(), 1)).code).toBe("42501");
    expect(
      (await as(staff(), ADD, [fx.orgId, fx.areaId, day, fx.shiftId, fx.jobId, 0, 1, 0])).code,
    ).toBe("42501");
  });
});
