// @vitest-environment node

/**
 * Migration 161: added open shifts. An editor adds open shifts to the draft as
 * a day's head count for an area, shift and job; staff can't read it until the
 * period is published, publishing counts it as a change, and discard drops an
 * unpublished one. Each case runs 161 from its file inside BEGIN/ROLLBACK
 * against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { beginWithLocks } from "./helpers/migration-locks";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";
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
    await probe.query("SELECT 1 FROM public.focus_areas LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("161_day_staffing_needs.sql"), "utf8");

// A database that already has 161 (CI) starts from before it.
const REWIND = `
  DROP FUNCTION IF EXISTS public.staffing_need_after_drafts(public.day_staffing_needs);
  DROP TABLE IF EXISTS public.day_staffing_needs;
  DROP FUNCTION IF EXISTS public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER);
  DROP FUNCTION IF EXISTS public.add_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER, INTEGER, INTEGER);
  DROP FUNCTION IF EXISTS public.remove_added_open_shifts(UUID, BIGINT, DATE, BIGINT, BIGINT, INTEGER);
  DROP FUNCTION IF EXISTS public.day_staffing_needs_in_range(UUID, DATE, DATE);
  DROP FUNCTION IF EXISTS public.refuse_staffing_need_write(UUID, BIGINT, DATE, BIGINT, BIGINT);
  DROP FUNCTION IF EXISTS public.broadcast_day_staffing_needs_change();
  DROP FUNCTION IF EXISTS public.published_staffing_need(UUID, BIGINT, BIGINT, BIGINT, DATE);
`;

// Publish and discard are replaced, and publish writes every schedule table. Dropping
// and creating day_staffing_needs also locks every table its foreign keys name.
const LOCKED_TABLES = [
  "auth.users",
  "public.profiles",
  "public.organizations",
  "public.focus_areas",
  "public.shift_categories",
  "public.jobs",
  "public.day_staffing_needs",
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
  otherShiftId: number;
  superAdmin: string;
  regular: string;
  gridmaster: string;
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
  const { rows: other } = await db.query<{ id: number }>(
    `SELECT shift.id::INT AS id FROM public.shift_categories shift
       JOIN public.organizations o ON o.id = shift.org_id
      WHERE o.slug <> 'calmhaven' AND shift.start_time IS NOT NULL LIMIT 1`,
  );
  if (!rows[0] || !other[0]) throw new Error("Seeded organizations missing; run npm run db:reset");
  return {
    ...rows[0],
    otherShiftId: other[0].id,
    superAdmin: await userId("qa-super-admin@dubgrid.test"),
    regular: await userId("qa-regular@dubgrid.test"),
    gridmaster: await userId("qa-gridmaster@dubgrid.test"),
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

function add(claims: Record<string, unknown>, count: number, base = 0, shiftId = fx.shiftId) {
  return as<{ value: number }>(claims, ADD, [
    fx.orgId,
    fx.areaId,
    day,
    shiftId,
    fx.jobId,
    base,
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

describe.skipIf(!reachable)("161 added open shifts", () => {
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
    await restoreProfilePlatformColumns(db);
    await db.query(REWIND);
    await db.query(MIGRATION);
    // Far enough ahead that no seeded or other suite's draft shares the period.
    day = await orgDay(900);
    await db.query(`CREATE TEMP TABLE seen (id uuid PRIMARY KEY) ON COMMIT DROP`);
    await db.query(`INSERT INTO seen SELECT id FROM realtime.messages`);
  });

  afterEach(async () => {
    await db.query("RESET ROLE").catch(() => undefined);
    await db.query("ROLLBACK");
  });

  it("adds to the draft, which staff can't read until it's published", async () => {
    expect((await add(editor(), 2, 3)).rows[0].value).toBe(5);
    expect((await read(editor())).rows).toMatchObject([{ needed: null, draft_needed: 5 }]);
    expect((await read(staff())).rows).toEqual([]);
    expect(await messages()).toEqual(["org:<org>:drafts"]);

    expect(await publish()).toBe(1);
    expect((await read(staff())).rows).toMatchObject([{ needed: 5, draft_needed: null }]);
    expect((await read(editor())).rows).toMatchObject([{ needed: 5, draft_needed: null }]);
    expect(await messages()).toContain("org:<org>");
  });

  it("counts from the larger of the stored count and the caller's base", async () => {
    await add(editor(), 2, 1);
    // A second editor who saw nobody scheduled still adds on top.
    expect((await add(editor(), 1, 0)).rows[0].value).toBe(4);
    // One who sees more scheduled than the need adds on top of that.
    expect((await add(editor(), 1, 6)).rows[0].value).toBe(7);
  });

  it("keeps staff on the published count while a change is drafted", async () => {
    await add(editor(), 2);
    await publish();
    await add(editor(), 1, 2);
    expect((await read(staff())).rows).toMatchObject([{ needed: 2, draft_needed: null }]);
    expect((await read(editor())).rows).toMatchObject([{ needed: 2, draft_needed: 3 }]);
  });

  it("discards an unpublished need and a drafted change to a published one", async () => {
    await add(editor(), 2);
    await db.query(`SELECT public.discard_schedule_drafts($1, NULL, $2::date, $2::date)`, [
      fx.orgId,
      day,
    ]);
    expect((await read(editor())).rows).toEqual([]);

    await add(editor(), 2);
    await publish();
    await add(editor(), 1, 2);
    await db.query(`SELECT public.discard_schedule_drafts($1, NULL, $2::date, $2::date)`, [
      fx.orgId,
      day,
    ]);
    expect((await read(editor())).rows).toMatchObject([{ needed: 2, draft_needed: null }]);
  });

  it("removes added open shifts through the draft, and a published removal on publish", async () => {
    await add(editor(), 2);
    const remove = (count: number) =>
      as<{ value: number }>(editor(), REMOVE, [
        fx.orgId,
        fx.areaId,
        day,
        fx.shiftId,
        fx.jobId,
        count,
      ]);
    expect((await remove(1)).rows[0].value).toBe(1);
    expect((await remove(1)).rows[0].value).toBe(0);
    // Never published and down to nothing: gone.
    expect((await read(editor())).rows).toEqual([]);
    expect((await remove(1)).code).toBe("P0002");

    await add(editor(), 2);
    await publish();
    await remove(2);
    expect((await read(staff())).rows).toMatchObject([{ needed: 2 }]);
    expect(await publish()).toBe(1);
    expect((await read(staff())).rows).toEqual([]);
  });

  it("publishes nothing for a need added and taken back", async () => {
    await add(editor(), 1);
    await as(editor(), REMOVE, [fx.orgId, fx.areaId, day, fx.shiftId, fx.jobId, 1]);
    expect(await publish()).toBe(0);
  });

  it("refuses a count outside 1 to 10, a past day and a shift from another organization", async () => {
    expect((await add(editor(), 0)).code).toBe("22023");
    expect((await add(editor(), 11)).code).toBe("22023");
    day = await orgDay(-1);
    expect((await add(editor(), 1)).error).toBe("Open shifts are added from today on");
    day = await orgDay(900);
    expect((await add(editor(), 1, 0, fx.otherShiftId)).error).toBe(
      "That shift and job aren't offered in this area",
    );
  });

  it("refuses someone who can't edit shifts, and a Gridmaster outside an impersonation", async () => {
    expect((await add(staff(), 1)).code).toBe("42501");

    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.user_sessions (user_id, supabase_session_id)
       VALUES ($1, gen_random_uuid()) RETURNING supabase_session_id AS id`,
      [fx.gridmaster],
    );
    const gm = { sub: fx.gridmaster, session_id: rows[0].id };
    expect((await add(gm, 1)).code).toBe("42501");

    await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify(simulatedTokenClaims({ role: "authenticated", ...gm })),
    ]);
    await db.query(
      `INSERT INTO public.impersonation_sessions
         (gridmaster_id, target_user_id, target_org_id, expires_at)
       VALUES ($1, $2, $3, now() + interval '30 minutes')`,
      [fx.gridmaster, fx.regular, fx.orgId],
    );
    expect((await add(gm, 1)).rows[0].value).toBe(1);
  });

  it("lets someone offer to cover a published added open shift, and a manager approve it", async () => {
    const { rows: people } = await db.query<{ userId: string; empId: string }>(
      `SELECT e.user_id AS "userId", e.id AS "empId"
         FROM public.employees e
         JOIN public.organization_memberships cm
           ON cm.user_id = e.user_id AND cm.org_id = e.org_id AND cm.archived_at IS NULL
        WHERE e.org_id = $1 AND e.status = 'active' AND e.archived_at IS NULL
          AND e.suspended_at IS NULL AND e.user_id IS NOT NULL AND cm.org_role = 'user'
        ORDER BY e.seniority LIMIT 1`,
      [fx.orgId],
    );
    const volunteer = people[0];
    // Able to work the job in the area, and free that day.
    await db.query(
      `UPDATE public.employees e
          SET focus_area_ids = (SELECT array_agg(DISTINCT x) FROM unnest(e.focus_area_ids || $3::BIGINT) x),
              role_ids = COALESCE(j.eligible_role_ids, '{}'::BIGINT[]),
              certification_id = j.required_certification_ids[1]
         FROM public.jobs j
        WHERE e.id = $1 AND j.id = $2`,
      [volunteer.empId, fx.jobId, fx.areaId],
    );
    const offer = () =>
      as<{ id: string }>(
        { sub: volunteer.userId, org_id: fx.orgId },
        `SELECT public.volunteer_for_open_shift($1, $2, $3::DATE, $4::BIGINT[], $5::BIGINT[], $6) AS id`,
        [fx.orgId, volunteer.empId, day, [fx.shiftId], [fx.jobId], fx.areaId],
      );

    await add(editor(), 1);
    // Not published yet: there's nothing to cover.
    expect((await offer()).error).toBe("That open shift is no longer available");
    await publish();
    const offered = await offer();
    expect(offered.error).toBeNull();
    const approved = await as(editor(), `SELECT public.resolve_shift_request($1, TRUE)`, [
      offered.rows[0].id,
    ]);
    expect(approved.error).toBeNull();
  });

  it("keeps the table itself out of a signed-in caller's reach", async () => {
    await add(editor(), 1);
    expect((await as(editor(), `SELECT * FROM public.day_staffing_needs`, [])).error).toMatch(
      /permission denied/,
    );
  });
});
