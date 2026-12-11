// @vitest-environment node

/**
 * Migration 170: removing an added open shift takes effect at once, on what
 * staff see as well as the draft. Each case runs 170 from its file inside
 * BEGIN/ROLLBACK against the seeded local database, which has 161.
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

const MIGRATION = readFileSync(migrationPath("170_remove_open_shift_now.sql"), "utf8");

// A database that already has 171 adds open shifts live; 170 was written for
// 161's drafts, so it starts from those.
const DAY_NEEDS = readFileSync(migrationPath("161_day_staffing_needs.sql"), "utf8");
const REWIND = `
  DROP FUNCTION IF EXISTS public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER, INTEGER);
  ${DAY_NEEDS.slice(DAY_NEEDS.indexOf("-- Adds p_count"), DAY_NEEDS.indexOf("-- Realtime, as 140"))}
`;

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

const ADD = `SELECT public.add_open_shifts($1, $2, $3::date, $4, $5, $6, $7) AS value`;
const REMOVE = `SELECT public.remove_added_open_shifts($1, $2, $3::date, $4, $5, $6) AS value`;
const READ = `SELECT * FROM public.day_staffing_needs_in_range($1, $2::date, $2::date)`;

function add(count: number, base = 0) {
  return as<{ value: number }>(editor(), ADD, [
    fx.orgId,
    fx.areaId,
    day,
    fx.shiftId,
    fx.jobId,
    base,
    count,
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

describe.skipIf(!reachable)("170 removing an open shift", () => {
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
    await db.query(REWIND);
    await db.query(MIGRATION);
    // Far enough ahead that no seeded or other suite's draft shares the period.
    day = await orgDay(910);
    await db.query(`CREATE TEMP TABLE seen (id uuid PRIMARY KEY) ON COMMIT DROP`);
    await db.query(`INSERT INTO seen SELECT id FROM realtime.messages`);
  });

  afterEach(async () => {
    await db.query("RESET ROLE").catch(() => undefined);
    await db.query("ROLLBACK");
  });

  it("takes a published one away from staff without a publish, and tells them", async () => {
    await add(2);
    await publish();
    await messages();

    expect((await remove(editor(), 1)).rows[0].value).toBe(1);
    expect((await read(staff())).rows).toMatchObject([{ needed: 1 }]);
    expect((await read(editor())).rows).toMatchObject([{ needed: 1, draft_needed: null }]);
    expect(await messages()).toEqual(["org:<org>"]);

    expect((await remove(editor(), 1)).rows[0].value).toBe(0);
    expect((await read(staff())).rows).toEqual([]);
    expect(await messages()).toEqual(["org:<org>"]);
    expect((await remove(editor(), 1)).code).toBe("P0002");
    expect(await publish()).toBe(0);
  });

  it("removes one staff haven't seen first", async () => {
    await add(2);
    await publish();
    await add(1, 2);

    await remove(editor(), 1);
    expect((await read(editor())).rows).toMatchObject([{ needed: 2, draft_needed: null }]);

    await add(1, 2);
    await remove(editor(), 2);
    expect((await read(editor())).rows).toMatchObject([{ needed: 1, draft_needed: null }]);
  });

  it("keeps what's left of an unpublished one in the draft", async () => {
    await add(3);
    await remove(editor(), 1);
    expect((await read(editor())).rows).toMatchObject([{ needed: null, draft_needed: 2 }]);
    expect((await read(staff())).rows).toEqual([]);
    await remove(editor(), 2);
    expect((await read(editor())).rows).toEqual([]);
  });

  it("isn't brought back by discarding the draft", async () => {
    await add(2);
    await publish();
    await remove(editor(), 1);
    await db.query(`SELECT public.discard_schedule_drafts($1, NULL, $2::date, $2::date)`, [
      fx.orgId,
      day,
    ]);
    expect((await read(staff())).rows).toMatchObject([{ needed: 1 }]);
  });

  it("refuses someone who can't edit shifts", async () => {
    await add(1);
    expect((await remove(staff(), 1)).code).toBe("42501");
  });
});
