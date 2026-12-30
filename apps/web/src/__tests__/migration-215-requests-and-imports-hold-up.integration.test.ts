// @vitest-environment node

/**
 * Migration 215: a same-day swap looks at the other shifts each person keeps,
 * requests for one person take turns, an import leaves a day corrected to
 * nothing alone, and only a Super Admin who can sign in counts as one left.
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

/** Acts as the caller for the rest of the transaction, as the data API does. */
async function actAs(claims: Record<string, unknown>) {
  await db.query("SELECT set_config('request.jwt.claims', $1::text, true)", [
    JSON.stringify(simulatedTokenClaims({ role: "authenticated", ...claims })),
  ]);
}

describe.runIf(reachable)("requests and imports hold up (215, live DB)", () => {
  const DAY = "2031-05-12";
  let place: { orgId: string; areaId: string; shiftId: string; jobId: string; job2: string };
  let people: string[];
  let manager: string;

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "215");
    place = await one(
      `SELECT area.org_id AS "orgId", area.id AS "areaId", shift.id AS "shiftId",
              job.id AS "jobId", other.id AS "job2"
         FROM public.organizations o
         JOIN public.focus_areas area ON area.org_id = o.id AND area.archived_at IS NULL
         JOIN public.shift_categories shift
           ON shift.org_id = o.id AND shift.focus_area_id = area.id AND shift.archived_at IS NULL
         JOIN public.jobs job ON job.org_id = o.id AND job.archived_at IS NULL
           AND job.assignment_mode <> 'shiftless'
           AND (cardinality(job.applicable_shift_ids) = 0 OR shift.id = ANY (job.applicable_shift_ids))
         JOIN public.jobs other ON other.org_id = o.id AND other.archived_at IS NULL
           AND other.assignment_mode <> 'shiftless' AND other.id <> job.id
           AND (cardinality(other.applicable_shift_ids) = 0 OR shift.id = ANY (other.applicable_shift_ids))
        WHERE o.slug = 'calmhaven' ORDER BY area.id, shift.id, job.id, other.id LIMIT 1`,
    );
    manager = (
      await one<{ id: string }>(
        "SELECT id FROM auth.users WHERE email = 'qa-super-admin@dubgrid.test'",
      )
    ).id;
    people = (
      await db.query<{ id: string }>(
        `SELECT id FROM public.employees
          WHERE org_id = $1 AND status = 'active' AND archived_at IS NULL AND suspended_at IS NULL
          ORDER BY id LIMIT 2`,
        [place.orgId],
      )
    ).rows.map((row) => row.id);
    await db.query(
      `UPDATE public.jobs SET eligible_role_ids = '{}', required_certification_ids = '{}'
        WHERE id = ANY ($1::BIGINT[])`,
      [[place.jobId, place.job2]],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const work = (who: string, jobs: string[], starts: string, ends: string) =>
    db.query(
      `SELECT public.write_schedule_cell_snapshot_internal(
         $1, $2, $3::date, 'published', 'worked', $4::bigint[], $5::bigint[], NULL,
         $6, $7, NULL, FALSE, $8::bigint, NULL, $9, $10::boolean[])`,
      [
        place.orgId,
        who,
        DAY,
        jobs.map(() => place.shiftId),
        jobs,
        starts,
        ends,
        place.areaId,
        manager,
        jobs.map(() => false),
      ],
    );
  const conflict = async (mine: string, theirs: string) => {
    const state = (jobId: string, starts: string, ends: string) => ({
      kind: "worked",
      segments: [{ shiftId: Number(place.shiftId), jobId: Number(jobId) }],
      customStartTime: starts,
      customEndTime: ends,
    });
    const [myStart, myEnd] = mine.split("-") as [string, string];
    const [theirStart, theirEnd] = theirs.split("-") as [string, string];
    return (
      await one<{ conflict: string | null }>(
        "SELECT public.swap_request_conflict($1, $2, $3::DATE, $4, $5, $3::DATE, $6) AS conflict",
        [
          place.orgId,
          people[0],
          DAY,
          state(place.jobId, myStart, myEnd),
          people[1],
          state(place.jobId, theirStart, theirEnd),
        ],
      )
    ).conflict;
  };

  it("refuses a same-day swap that would overlap a shift someone keeps", async () => {
    await work(people[0]!, [place.jobId, place.job2], "07:00|15:00", "11:00|19:00");
    await work(people[1]!, [place.jobId], "16:00", "20:00");
    expect(await conflict("07:00-11:00", "16:00-20:00")).toMatch(
      /^The requester already works overlapping hours/,
    );

    await work(people[1]!, [place.jobId], "12:00", "14:00");
    expect(await conflict("07:00-11:00", "12:00-14:00")).toBeNull();
  });

  it("makes a second request for the same person wait its turn", async () => {
    await work(people[0]!, [place.jobId], "07:00", "11:00");
    await actAs({ sub: manager, org_id: place.orgId, org_role: "super_admin" });
    await one(
      `SELECT public.create_shift_request_unguarded(
         $1, 'pickup', $2, $3::date, NULL, NULL, gen_random_uuid(), NULL, 0, NULL) AS id`,
      [place.orgId, people[0], DAY],
    );
    const other = new Client(DB_CONFIG);
    await other.connect();
    try {
      const { rows } = await other.query<{ free: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtextextended('shift_request_' || $1, 0)) AS free",
        [people[0]],
      );
      expect(rows[0]!.free).toBe(false);
    } finally {
      await other.end();
    }
  });

  it("leaves a day corrected to nothing out of an import", async () => {
    await work(people[0]!, [place.jobId], "07:00", "11:00");
    await work(people[1]!, [place.jobId], "07:00", "11:00");
    await db.query(
      `DELETE FROM public.schedule_cell_segments s USING public.schedule_cell_snapshots p,
              public.schedule_cells c
        WHERE s.snapshot_id = p.id AND p.cell_id = c.id AND c.emp_id = $1 AND c.date = $2::DATE`,
      [people[0], DAY],
    );
    await db.query(
      `UPDATE public.schedule_cell_snapshots p SET state_kind = 'deleted', custom_start_time = NULL,
              custom_end_time = NULL
         FROM public.schedule_cells c
        WHERE p.cell_id = c.id AND c.emp_id = $1 AND c.date = $2::DATE`,
      [people[0], DAY],
    );
    await actAs({ sub: manager, org_id: place.orgId, org_role: "super_admin" });
    const { rows } = await db.query<{ emp_id: string }>(
      `SELECT emp_id FROM public.import_previous_schedule(
         $1, $2::DATE, $2::DATE, $2::DATE + 7, $2::DATE + 7, TRUE)`,
      [place.orgId, DAY],
    );
    expect(rows.map((row) => row.emp_id)).toEqual([people[1]]);
  });

  it("won't demote the last Super Admin who can sign in", async () => {
    const gridmaster = await one<{ id: string }>(
      `SELECT lead.user_id AS id FROM public.platform_leads lead
         JOIN public.profiles p ON p.id = lead.user_id AND p.deactivated_at IS NULL
        WHERE NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = lead.user_id)
        ORDER BY lead.user_id LIMIT 1`,
    );
    const other = await one<{ id: string }>(
      `SELECT m.user_id AS id FROM public.organization_memberships m
         JOIN public.employees e ON e.org_id = m.org_id AND e.user_id = m.user_id
        WHERE m.org_id = $1 AND m.user_id <> $2 AND m.archived_at IS NULL
          AND e.status = 'active' AND e.suspended_at IS NULL
        ORDER BY m.user_id LIMIT 1`,
      [place.orgId, manager],
    );
    await db.query("SELECT set_config('app.allow_role_change', 'true', true)");
    await db.query(
      `UPDATE public.organization_memberships SET org_role =
          CASE WHEN user_id = ANY ($2::UUID[]) THEN 'super_admin' ELSE 'user' END::public.org_role
        WHERE org_id = $1 AND (org_role = 'super_admin' OR user_id = ANY ($2::UUID[]))`,
      [place.orgId, [manager, other.id]],
    );
    await actAs({
      sub: gridmaster.id,
      aal: "aal1",
      amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) - 5 }],
    });
    const demote = async (key: string) => {
      await db.query("SAVEPOINT attempt");
      try {
        await db.query("SELECT public.change_user_role_unguarded($1, 'user', $2, $3, $4)", [
          manager,
          gridmaster.id,
          key,
          place.orgId,
        ]);
        return null;
      } catch (error) {
        return (error as Error).message;
      } finally {
        await db.query("ROLLBACK TO SAVEPOINT attempt");
      }
    };
    expect(await demote("215-a")).toBeNull();

    await db.query(
      "UPDATE public.employees SET suspended_at = now() WHERE org_id = $1 AND user_id = $2",
      [place.orgId, other.id],
    );
    expect(await demote("215-b")).toBe("Cannot demote the last super_admin of an organization");

    await db.query(
      "UPDATE public.employees SET suspended_at = NULL WHERE org_id = $1 AND user_id = $2",
      [place.orgId, other.id],
    );
    await db.query("UPDATE public.profiles SET deactivated_at = now() WHERE id = $1", [other.id]);
    expect(await demote("215-c")).toBe("Cannot demote the last super_admin of an organization");
  });
});
