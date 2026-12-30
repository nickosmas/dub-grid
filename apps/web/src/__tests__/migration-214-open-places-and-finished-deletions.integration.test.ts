// @vitest-environment node

/**
 * Migration 214: a day's open places are each counted once when someone offers
 * to work and when a manager approves, and deleting an organization, a held
 * account or a session leaves nothing half done.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";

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

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T & Record<string, unknown>>(sql, params);
  if (!rows[0]) throw new Error("Seeded data missing; run npm run db:reset");
  return rows[0];
}

/** Runs `sql` as a signed-in member: its value, or the error message. */
async function as(claims: Record<string, unknown>, sql: string, params: unknown[]) {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query("SELECT set_config('request.jwt.claims', $1::text, true)", [
      JSON.stringify(simulatedTokenClaims({ role: "authenticated", ...claims })),
    ]);
    await db.query("SET LOCAL ROLE authenticated");
    const { rows } = await db.query<{ value: string }>(sql, params);
    await db.query("RESET ROLE");
    return { value: rows[0]?.value ?? null, error: null };
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return { value: null, error: (error as Error).message };
  } finally {
    await db.query("SELECT set_config('request.jwt.claims', '', true)");
  }
}

describe.runIf(reachable)("open places and finished deletions (214, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "214");
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  describe("a day's open places", () => {
    const DAY = "2031-05-12";
    let place: { orgId: string; areaId: string; shiftId: string; jobId: string };
    let people: { userId: string; empId: string }[];
    let manager: string;

    beforeEach(async () => {
      place = await one(
        `SELECT area.org_id AS "orgId", area.id AS "areaId", shift.id AS "shiftId", job.id AS "jobId"
           FROM public.organizations o
           JOIN public.focus_areas area ON area.org_id = o.id AND area.archived_at IS NULL
           JOIN public.shift_categories shift
             ON shift.org_id = o.id AND shift.focus_area_id = area.id AND shift.archived_at IS NULL
            AND shift.start_time IS NOT NULL AND shift.end_time IS NOT NULL
           JOIN public.jobs job
             ON job.org_id = o.id AND job.archived_at IS NULL AND job.assignment_mode <> 'shiftless'
            AND (cardinality(job.applicable_shift_ids) = 0 OR shift.id = ANY (job.applicable_shift_ids))
          WHERE o.slug = 'calmhaven' ORDER BY area.id, shift.id, job.id LIMIT 1`,
      );
      manager = (
        await one<{ id: string }>(
          "SELECT id FROM auth.users WHERE email = 'qa-super-admin@dubgrid.test'",
        )
      ).id;
      people = (
        await db.query<{ userId: string; empId: string }>(
          `SELECT e.user_id AS "userId", e.id AS "empId"
             FROM public.employees e
             JOIN public.organization_memberships m
               ON m.user_id = e.user_id AND m.org_id = e.org_id AND m.archived_at IS NULL
            WHERE e.org_id = $1 AND e.status = 'active' AND e.archived_at IS NULL
              AND e.suspended_at IS NULL AND e.user_id <> $2
            ORDER BY e.id LIMIT 3`,
          [place.orgId, manager],
        )
      ).rows;
      expect(people).toHaveLength(3);
      // Everyone can work the place, and only this test says how many it needs.
      await db.query(
        `UPDATE public.employees e
            SET focus_area_ids = ARRAY[$2::BIGINT], role_ids = COALESCE(j.eligible_role_ids, '{}'),
                certification_id = j.required_certification_ids[1]
           FROM public.jobs j WHERE j.id = $3 AND e.id = ANY ($1::UUID[])`,
        [people.map((person) => person.empId), place.areaId, place.jobId],
      );
      await db.query("DELETE FROM public.coverage_requirements WHERE org_id = $1", [place.orgId]);
    });

    const needThatDay = (needed: number) =>
      db.query(
        `INSERT INTO public.day_staffing_needs (org_id, focus_area_id, shift_id, job_id, date, needed)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [place.orgId, place.areaId, place.shiftId, place.jobId, DAY, needed],
      );
    const offer = (who: number) =>
      as(
        { sub: people[who]!.userId, org_id: place.orgId },
        `SELECT public.volunteer_for_open_shift($1, $2, $3::DATE, $4::BIGINT[], $5::BIGINT[], $6) AS value`,
        [place.orgId, people[who]!.empId, DAY, [place.shiftId], [place.jobId], place.areaId],
      );
    const approve = (id: string | null) =>
      as(
        { sub: manager, org_id: place.orgId },
        "SELECT public.resolve_shift_request($1, TRUE)::TEXT AS value",
        [id],
      );
    const status = async (id: string | null) =>
      (
        await one<{ status: string }>("SELECT status FROM public.shift_requests WHERE id = $1", [
          id,
        ])
      ).status;

    async function callOff(who: number, isMentored = false) {
      await db.query(
        `SELECT public.write_schedule_cell_snapshot_internal(
           $1, $2, $3::date, 'published', 'worked', ARRAY[$4]::bigint[], ARRAY[$5]::bigint[], NULL,
           NULL, NULL, NULL, FALSE, $6::bigint, NULL, $7, ARRAY[$8]::boolean[])`,
        [
          place.orgId,
          people[who]!.empId,
          DAY,
          place.shiftId,
          place.jobId,
          place.areaId,
          manager,
          isMentored,
        ],
      );
      const asked = await as(
        { sub: people[who]!.userId, org_id: place.orgId },
        `SELECT public.create_shift_request($1, 'calloff', $2, $3::date, NULL, NULL, gen_random_uuid(),
           (SELECT id FROM public.absence_types WHERE org_id = $1 AND archived_at IS NULL
             ORDER BY id LIMIT 1), 0, NULL) AS value`,
        [place.orgId, people[who]!.empId, DAY],
      );
      expect(asked.error).toBeNull();
      expect((await approve(asked.value)).error).toBeNull();
    }

    it("keeps the second volunteer when the day needs more than the weekly minimum", async () => {
      await db.query(
        `INSERT INTO public.coverage_requirements (org_id, focus_area_id, job_id, preferred_shift_id, min_staff)
         VALUES ($1, $2, $3, $4, 1)`,
        [place.orgId, place.areaId, place.jobId, place.shiftId],
      );
      await needThatDay(2);
      const first = await offer(0);
      const second = await offer(1);
      expect([first.error, second.error]).toEqual([null, null]);

      expect((await approve(first.value)).error).toBeNull();
      expect(await status(second.value)).toBe("pending_approval");
      expect((await approve(second.value)).error).toBeNull();
    });

    it("still closes the other offers once the day has everyone it needs", async () => {
      await needThatDay(2);
      const first = await offer(0);
      const second = await offer(1);
      await db.query("UPDATE public.day_staffing_needs SET needed = 1 WHERE org_id = $1", [
        place.orgId,
      ]);

      expect((await approve(first.value)).error).toBeNull();
      expect(await status(second.value)).toBe("cancelled");
    });

    it("offers a called-off shift's place once, as its own open shift", async () => {
      await needThatDay(1);
      await callOff(0);
      expect((await offer(1)).error).toBe("That open shift is no longer available");
    });

    it("still offers a place its trainee never filled, once they call off", async () => {
      await db.query(
        `UPDATE public.organizations
            SET coverage_rule_config = '{"mentoredCoverageCreditPercent": 0}' WHERE id = $1`,
        [place.orgId],
      );
      await needThatDay(1);
      await callOff(0, true);
      expect((await offer(1)).error).toBeNull();
    });

    it("counts a called-off job with no shift in the person's first area", async () => {
      const state = { kind: "worked", segments: [{ shiftId: null, jobId: Number(place.jobId) }] };
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state, absence_type_id)
         SELECT $1, 'calloff', 'approved', $2, $3, $4, min(id)
           FROM public.absence_types WHERE org_id = $1 RETURNING id`,
        [place.orgId, people[0]!.empId, DAY, state],
      );
      await db.query(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state, parent_request_id)
         VALUES ($1, 'pickup', 'open', $2, $3, $4, $5)`,
        [place.orgId, people[0]!.empId, DAY, state, rows[0]!.id],
      );
      const { waiting } = await one<{ waiting: string }>(
        "SELECT public.called_off_shifts_waiting($1, $2, NULL, $3, $4::DATE) AS waiting",
        [place.orgId, place.areaId, place.jobId, DAY],
      );
      expect(Number(waiting)).toBe(1);
    });

    it("leaves the day's other open place to offer beside a called-off shift", async () => {
      await needThatDay(2);
      await callOff(0);
      const offered = await offer(1);
      expect(offered.error).toBeNull();
      expect((await offer(2)).error).toBe("That open shift is no longer available");
      expect((await approve(offered.value)).error).toBeNull();
    });

    it("answers how many called-off shifts wait to the server alone", async () => {
      const asked = await as(
        { sub: people[0]!.userId, org_id: place.orgId },
        "SELECT public.called_off_shifts_waiting($1, $2, $3, $4, $5::DATE)::TEXT AS value",
        [place.orgId, place.areaId, place.shiftId, place.jobId, DAY],
      );
      expect(asked.error).toMatch(/permission denied/);
    });
  });

  describe("accounts", () => {
    const user = "0d214000-0000-4000-8000-000000000001";
    let org: string;

    beforeEach(async () => {
      org = (
        await one<{ id: string }>(
          "SELECT id FROM public.organizations WHERE slug = 'mountain-view'",
        )
      ).id;
      await db.query("INSERT INTO auth.users (id, email) VALUES ($1, 'person-214@example.com')", [
        user,
      ]);
      await db.query(
        `INSERT INTO public.profiles (id, first_name, last_name) VALUES ($1, 'Lee', 'Person')
         ON CONFLICT (id) DO NOTHING`,
        [user],
      );
      await db.query(
        `INSERT INTO public.organization_memberships (org_id, user_id, org_role, joined_at, archived_at)
         VALUES ($1, $2, 'user', now() - interval '1 year', now() - interval '200 days')`,
        [org, user],
      );
      await db.query(
        `INSERT INTO public.employees (org_id, user_id, first_name, last_name, email, seniority, status, archived_at)
         VALUES ($1, $2, 'Lee', 'Person', 'person-214@example.com', 9214, 'removed', now())`,
        [org, user],
      );
    });

    it("aren't unused while someone is set to come back", async () => {
      const listed = async () =>
        (await db.query("SELECT 1 FROM public.list_unused_accounts($1)", [user])).rowCount;
      expect(await listed()).toBe(1);
      await db.query(
        `UPDATE public.employees SET planned_status = 'active', planned_from = current_date + 10
          WHERE user_id = $1`,
        [user],
      );
      expect(await listed()).toBe(0);
    });

    it("keep their organizations while held, once the account itself is gone", async () => {
      await db.query("SELECT public.keep_deleted_account($1, NULL, 'Asked to')", [user]);
      await db.query("DELETE FROM auth.users WHERE id = $1", [user]);
      const held = async () =>
        (
          await db.query("SELECT 1 FROM public.organizations_on_legal_hold() AS id WHERE id = $1", [
            org,
          ])
        ).rowCount;
      expect(await held()).toBe(0);
      const owner = await one<{ id: string }>(
        "SELECT id FROM auth.users WHERE email = 'qa-gridmaster@dubgrid.test'",
      );
      await db.query(
        "INSERT INTO public.legal_holds (user_id, reason, started_by) VALUES ($1, 'Case 12', $2)",
        [user, owner.id],
      );
      expect(await held()).toBe(1);
    });

    it("can't choose an organization from a session that has ended", async () => {
      const member = await one<{ userId: string; orgId: string }>(
        `SELECT m.user_id AS "userId", m.org_id AS "orgId"
           FROM public.organization_memberships m
           JOIN public.organizations o ON o.id = m.org_id AND o.slug = 'calmhaven'
           JOIN auth.users u ON u.id = m.user_id AND u.email = 'qa-regular@dubgrid.test'
          WHERE m.archived_at IS NULL`,
      );
      const session = "0d214000-0000-4000-8000-0000000000aa";
      const choose = () =>
        as(
          { sub: member.userId, org_id: member.orgId, session_id: session },
          "SELECT public.switch_org($1)::TEXT AS value",
          [member.orgId],
        );
      const kept = async () =>
        (
          await db.query("SELECT 1 FROM public.user_sessions WHERE supabase_session_id = $1", [
            session,
          ])
        ).rowCount;

      expect((await choose()).error).not.toBeNull();
      expect(await kept()).toBe(0);

      await db.query(
        "INSERT INTO auth.sessions (id, user_id, created_at, updated_at) VALUES ($1, $2, now(), now())",
        [session, member.userId],
      );
      expect((await choose()).error).toBeNull();
      expect(await kept()).toBe(1);
    });

    it("of a purged organization stay listed until each is settled", async () => {
      await db.query(
        "UPDATE public.organizations SET archived_at = now() - interval '91 days' WHERE id = $1",
        [org],
      );
      await db.query("SELECT public.purge_archived_organization($1)", [org]);
      const listed = async () =>
        (
          await db.query(
            "SELECT 1 FROM public.accounts_of_purged_organizations WHERE user_id = $1",
            [user],
          )
        ).rowCount;
      expect(await listed()).toBe(1);
      await db.query("DELETE FROM auth.users WHERE id = $1", [user]);
      expect(await listed()).toBe(0);
    });
  });
});
