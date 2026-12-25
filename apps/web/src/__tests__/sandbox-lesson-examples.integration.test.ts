// @vitest-environment node

/**
 * A test sandbox has an example for every lesson, whatever the organization it
 * is copied from is like. Each case copies an organization made for it, then
 * does the staff lessons through the database's own functions, in transactions
 * that are rolled back.
 *
 * Skipped when the local Supabase stack is unreachable.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type User } from "@supabase/supabase-js";
import { Client } from "pg";
import { createSandboxForUser, deleteSandboxForUser } from "@/features/test-sandbox/server";
import { DB_URL, SUPABASE_URL, probeLocalSupabase } from "./helpers/local-supabase-auth";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

const LOCAL_DEMO_SERVICE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const service = createClient(
  SUPABASE_URL,
  process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ?? LOCAL_DEMO_SERVICE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const reachable = await probeLocalSupabase();
let db: Client;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (rows.length === 0) throw new Error(`No row for: ${sql}`);
  return Object.values(rows[0] as Record<string, T>)[0]!;
}

interface Source {
  orgId: string;
  userId: string;
}

/** An organization with nothing in it but one member. */
async function createSource(role: "user" | "super_admin"): Promise<Source> {
  const tag = crypto.randomUUID().slice(0, 8);
  const orgId = await one<string>(
    `INSERT INTO public.organizations (name, slug, timezone, subscription_status)
     VALUES ($1, $1, 'America/Los_Angeles', 'active') RETURNING id`,
    [`examples-${tag}`],
  );
  const userId = await one<string>(
    `INSERT INTO auth.users (id, email, aud, role)
     VALUES (gen_random_uuid(), $1, 'authenticated', 'authenticated') RETURNING id`,
    [`examples-${tag}@dubgrid.test`],
  );
  await db.query(
    `INSERT INTO public.profiles (id, org_id, platform_role, first_name, last_name)
     VALUES ($1, $2, 'none', 'Olive', 'Owner')
     ON CONFLICT (id) DO UPDATE SET org_id = EXCLUDED.org_id`,
    [userId, orgId],
  );
  await db.query(
    `INSERT INTO public.organization_memberships (user_id, org_id, org_role) VALUES ($1, $2, $3)`,
    [userId, orgId, role],
  );
  return { orgId, userId };
}

const addArea = (orgId: string, name: string) =>
  one<string>(`INSERT INTO public.focus_areas (org_id, name) VALUES ($1, $2) RETURNING id`, [
    orgId,
    name,
  ]);
const addShift = (orgId: string, areaId: string, name: string, start: string, end: string) =>
  one<string>(
    `INSERT INTO public.shift_categories (org_id, focus_area_id, name, abbr, start_time, end_time)
     VALUES ($1, $2, $3, left($3, 1), $4, $5) RETURNING id`,
    [orgId, areaId, name, start, end],
  );
const addJob = (orgId: string, name: string, certificationIds: string[] = []) =>
  one<string>(
    `INSERT INTO public.jobs (org_id, name, abbr, required_certification_ids)
     VALUES ($1, $2, left($2, 3), $3) RETURNING id`,
    [orgId, name, certificationIds],
  );
const addEmployee = (orgId: string, name: string, extra: Record<string, unknown> = {}) => {
  const row = { org_id: orgId, first_name: name, last_name: "Example", seniority: 1, ...extra };
  const columns = Object.keys(row);
  return one<string>(
    `INSERT INTO public.employees (${columns.join(", ")})
     VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")}) RETURNING id`,
    Object.values(row),
  );
};

async function openSandbox({ orgId, userId }: Source, role: "user" | "super_admin") {
  return createSandboxForUser({
    serviceClient: service,
    actor: { id: userId } as User,
    sessionId: crypto.randomUUID(),
    sourceOrgId: orgId,
    access: { orgRole: role, adminPermissions: null },
  });
}

/** Runs one thing as the sandbox's owner, then undoes it. */
async function asOwner(sandboxId: string, userId: string, sql: string, params: unknown[]) {
  await db.query("BEGIN");
  try {
    await actAsAuthenticated(db, { sub: userId, role: "authenticated", org_id: sandboxId });
    await db.query(sql, params);
    return null;
  } catch (error) {
    return (error as Error).message;
  } finally {
    await db.query("ROLLBACK");
  }
}

/** The schedule won't open for staff whose area isn't in a scheduled department. */
async function expectAreasToShow(sandboxId: string) {
  const { rows } = await db.query<{ name: string; type: string | null }>(
    `SELECT f.name, d.type::text AS type FROM public.focus_areas f
       LEFT JOIN public.departments d ON d.id = f.department_id AND d.archived_at IS NULL
      WHERE f.org_id = $1 AND f.archived_at IS NULL`,
    [sandboxId],
  );
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.filter(({ type }) => type !== "scheduled")).toEqual([]);
}

/** Does each staff lesson on the owner's first shift next week, as the lessons do. */
async function expectStaffLessonsToWork(sandboxId: string, userId: string) {
  await expectAreasToShow(sandboxId);
  const me = await one<string>(
    `SELECT id FROM public.employees WHERE org_id = $1 AND user_id = $2`,
    [sandboxId, userId],
  );
  const nextWeek = `(SELECT date_trunc('day', now() AT TIME ZONE 'America/Los_Angeles')::date
     + 7 - extract(dow FROM now() AT TIME ZONE 'America/Los_Angeles')::int)`;
  const worked = `SELECT c.emp_id, c.date::text AS date, c.focus_area_id, g.shift_id, g.job_id
     FROM public.schedule_cells c
     JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id AND s.state_kind = 'worked'
     JOIN public.schedule_cell_segments g ON g.snapshot_id = s.id
    WHERE c.org_id = $1 AND c.date >= ${nextWeek}`;
  const { rows: shifts } = await db.query<{
    emp_id: string;
    date: string;
    focus_area_id: string;
    shift_id: string;
    job_id: string;
  }>(`${worked} ORDER BY c.date, c.emp_id`, [sandboxId]);
  const first = shifts.find(({ emp_id }) => emp_id === me)!;
  expect(first).toBeDefined();
  const attempt = (sql: string, params: unknown[]) => asOwner(sandboxId, userId, sql, params);

  const offered = await attempt(`SELECT public.create_shift_request($1, 'pickup', $2, $3::date)`, [
    sandboxId,
    me,
    first.date,
  ]);
  expect(offered).toBeNull();

  const swaps = shifts.filter(({ emp_id, date }) => emp_id !== me && date !== first.date);
  const refusals: Array<string | null> = [];
  for (const theirs of swaps) {
    refusals.push(
      await attempt(`SELECT public.create_shift_request($1, 'swap', $2, $3::date, $4, $5::date)`, [
        sandboxId,
        me,
        first.date,
        theirs.emp_id,
        theirs.date,
      ]),
    );
  }
  expect(refusals).toContain(null);

  const reason = await one<string>(
    `SELECT id FROM public.absence_types WHERE org_id = $1 AND name <> 'Off' ORDER BY name LIMIT 1`,
    [sandboxId],
  );
  const calledOff = await attempt(
    `SELECT public.create_shift_request(p_org_id => $1, p_type => 'calloff',
       p_requester_emp_id => $2, p_requester_shift_date => $3::date, p_absence_type_id => $4)`,
    [sandboxId, me, first.date, reason],
  );
  expect(calledOff).toBeNull();

  const waiting = await one<string>(
    `SELECT id FROM public.shift_requests
      WHERE org_id = $1 AND type = 'swap' AND status = 'open' AND target_emp_id = $2`,
    [sandboxId, me],
  );
  const accepted = await attempt(`SELECT public.respond_to_shift_request($1, $2, true)`, [
    waiting,
    me,
  ]);
  expect(accepted).toBeNull();

  const { rows: short } = await db.query<{
    date: string;
    focus_area_id: string;
    shift_id: string;
    job_id: string;
  }>(
    `WITH worked AS (${worked})
     SELECT day::date::text AS date, r.focus_area_id, r.preferred_shift_id AS shift_id, r.job_id
       FROM generate_series(${nextWeek}, ${nextWeek} + 6, interval '1 day') AS day
       JOIN public.coverage_requirements r ON r.org_id = $1
        AND coalesce(r.day_of_week, extract(dow FROM day)::int) = extract(dow FROM day)::int
      WHERE r.min_staff > (SELECT count(*) FROM worked w
                            WHERE w.date = day::date::text AND w.focus_area_id = r.focus_area_id
                              AND w.shift_id = r.preferred_shift_id AND w.job_id = r.job_id)
        AND NOT EXISTS (SELECT 1 FROM worked w WHERE w.emp_id = $2 AND w.date = day::date::text)`,
    [sandboxId, me],
  );
  const claims: Array<string | null> = [];
  for (const open of short) {
    claims.push(
      await attempt(
        `SELECT public.volunteer_for_open_shift($1, $2, $3::date, ARRAY[$4::bigint],
           ARRAY[$5::bigint], $6)`,
        [sandboxId, me, open.date, open.shift_id, open.job_id, open.focus_area_id],
      ),
    );
  }
  expect(claims).toContain(null);
}

describe.skipIf(!reachable)("a test sandbox's lesson examples", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: DB_URL });
    await db.connect();
  });
  afterAll(() => db.end());

  async function withSource(role: "user" | "super_admin", run: (source: Source) => Promise<void>) {
    const source = await createSource(role);
    try {
      await run(source);
    } finally {
      await deleteSandboxForUser({ serviceClient: service, actor: { id: source.userId } as User });
      await db.query(`DELETE FROM public.organizations WHERE id = $1`, [source.orgId]);
      await db.query(`DELETE FROM auth.users WHERE id = $1`, [source.userId]);
    }
  }

  async function addSetup({ orgId }: Source) {
    const areaId = await addArea(orgId, "Skilled Nursing");
    await addShift(orgId, areaId, "Day Shift", "07:00", "15:00");
    await addShift(orgId, areaId, "Night Shift", "23:00", "07:00");
    await db.query(
      `INSERT INTO public.absence_types (org_id, name, label)
       VALUES ($1, 'Off', 'X'), ($1, 'Sick', 'S'), ($1, 'Vacation', 'V')`,
      [orgId],
    );
    return areaId;
  }

  it("works for a new hire who is the only one on the schedule", { timeout: 30_000 }, () =>
    withSource("user", async (source) => {
      const areaId = await addSetup(source);
      await addJob(source.orgId, "Staff");
      await addEmployee(source.orgId, "Olive", {
        user_id: source.userId,
        focus_area_ids: [areaId],
        first_day: "2099-01-04",
      });

      const sandbox = await openSandbox(source, "user");

      expect(sandbox.missingLessons).toEqual([]);
      await expectStaffLessonsToWork(sandbox.id, source.userId);
      const { rows } = await db.query<{ first_name: string; last_name: string }>(
        `SELECT first_name, last_name FROM public.employees
          WHERE org_id = $1 AND user_id IS NULL ORDER BY last_name`,
        [sandbox.id],
      );
      expect(rows[0]).toEqual({ first_name: "Practice", last_name: "Teammate" });
      expect(rows.every(({ first_name }) => first_name === "Practice")).toBe(true);
    }),
  );

  it("works for someone Away with a certification nobody else has", { timeout: 30_000 }, () =>
    withSource("user", async (source) => {
      const { orgId, userId } = source;
      const areaId = await addSetup(source);
      const nurse = await one<string>(
        `INSERT INTO public.certifications (org_id, name, abbr) VALUES ($1, 'Nurse', 'RN')
         RETURNING id`,
        [orgId],
      );
      const jobId = await addJob(orgId, "Nurse", [nurse]);
      const shiftId = await one<string>(
        `SELECT id FROM public.shift_categories WHERE org_id = $1 AND name = 'Day Shift'`,
        [orgId],
      );
      // Saved at nobody, so it must not get in the way of the sample's own.
      await db.query(
        `INSERT INTO public.coverage_requirements
           (org_id, focus_area_id, job_id, preferred_shift_id, min_staff)
         VALUES ($1, $2, $3, $4, 0)`,
        [orgId, areaId, jobId, shiftId],
      );
      await addEmployee(orgId, "Olive", {
        user_id: userId,
        focus_area_ids: [areaId],
        certification_id: nurse,
        status: "inactive",
        away_until: "2099-01-04",
      });
      for (const name of ["Ana", "Ben", "Cam"]) {
        await addEmployee(orgId, name, { focus_area_ids: [areaId] });
      }

      const sandbox = await openSandbox(source, "user");

      expect(sandbox.missingLessons).toEqual([]);
      await expectStaffLessonsToWork(sandbox.id, userId);
      expect(
        await one<string>(
          `SELECT status FROM public.employees WHERE org_id = $1 AND user_id = $2`,
          [orgId, userId],
        ),
      ).toBe("inactive");
    }),
  );

  it("makes a schedule for an organization that has set up nothing", { timeout: 30_000 }, () =>
    withSource("super_admin", async (source) => {
      const sandbox = await openSandbox(source, "super_admin");

      expect(sandbox.missingLessons).toEqual([]);
      await expectAreasToShow(sandbox.id);
      const setUpIn = (orgId: string) =>
        one<number>(
          `SELECT (SELECT count(*) FROM public.departments WHERE org_id = $1)::int
                + (SELECT count(*) FROM public.focus_areas WHERE org_id = $1)::int
                + (SELECT count(*) FROM public.shift_categories WHERE org_id = $1)::int
                + (SELECT count(*) FROM public.jobs WHERE org_id = $1)::int
                + (SELECT count(*) FROM public.absence_types WHERE org_id = $1)::int
                + (SELECT count(*) FROM public.employees WHERE org_id = $1)::int`,
          [orgId],
        );
      expect(await setUpIn(sandbox.id)).toBeGreaterThan(6);
      expect(await setUpIn(source.orgId)).toBe(0);
    }),
  );
});
