// @vitest-environment node

/**
 * Migration 157: a request expires when its shift starts, or 72 hours after
 * it was asked if that comes first; a swap goes by the earlier of its two
 * shifts, and requests already waiting take the same expiry. Each case runs
 * 157 from its file inside BEGIN/ROLLBACK against the seeded local database.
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
    await probe.query("SELECT 1 FROM public.shift_requests LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

/** Migration 178 replaced the 72-hour default that 157 worked against. */
const DEFAULT_72_HOURS = `ALTER TABLE public.shift_requests
  ALTER COLUMN expires_at SET DEFAULT now() + INTERVAL '72 hours'`;

const MIGRATION = readFileSync(
  migrationPath("157_requests_end_when_their_shift_starts.sql"),
  "utf8",
);

interface Fixture {
  orgId: string;
  requesterId: string;
  targetId: string;
  state: unknown;
}

let db: Client;
let fx: Fixture;

async function loadFixture(): Promise<Fixture> {
  const { rows } = await db.query<{ orgId: string; ids: string[]; state: unknown }>(
    `SELECT o.id AS "orgId",
            (SELECT array_agg(e.id ORDER BY e.seniority, e.id) FROM (
               SELECT e.id, e.seniority FROM public.employees e
                WHERE e.org_id = o.id AND e.status = 'active' AND e.archived_at IS NULL
                  AND e.suspended_at IS NULL AND cardinality(e.focus_area_ids) > 0
                ORDER BY e.seniority, e.id LIMIT 2) e) AS ids,
            (SELECT r.requester_state FROM public.shift_requests r
              WHERE r.org_id = o.id AND r.type = 'pickup' ORDER BY r.created_at LIMIT 1) AS state
       FROM public.organizations o WHERE o.slug = 'calmhaven'`,
  );
  const row = rows[0];
  if (!row || (row.ids ?? []).length < 2 || !row.state) {
    throw new Error("Calm Haven needs two people and a seeded pickup. Run npm run db:reset");
  }
  return { orgId: row.orgId, requesterId: row.ids[0], targetId: row.ids[1], state: row.state };
}

/** The organization's date `days` from today. */
async function orgDay(days: number): Promise<string> {
  const { rows } = await db.query<{ day: string }>(
    `SELECT ((now() AT TIME ZONE COALESCE(timezone, 'UTC'))::date + $2::int)::text AS day
       FROM public.organizations WHERE id = $1`,
    [fx.orgId, days],
  );
  return rows[0].day;
}

/** When the seeded shift starts on `day`, read straight from its hours. */
async function startOn(day: string): Promise<number> {
  const { rows } = await db.query<{ at: Date }>(
    `SELECT ($2::date + MIN(r.start_time)) AT TIME ZONE COALESCE(o.timezone, 'UTC') AS at
       FROM public.organizations o,
            public.resolve_existing_schedule_state_storage(o.id, $3::jsonb) st,
            public.resolve_work_assignment_time_ranges(
              COALESCE(st.shift_ids, '{}'::BIGINT[]), COALESCE(st.job_ids, '{}'::BIGINT[]),
              NULLIF($3::jsonb->>'customStartTime', ''), NULLIF($3::jsonb->>'customEndTime', '')) r
      WHERE o.id = $1
      GROUP BY o.timezone`,
    [fx.orgId, day, JSON.stringify(fx.state)],
  );
  return rows[0].at.getTime();
}

async function insertPickup(
  day: string,
): Promise<{ id: string; created: number; expires: number }> {
  const { rows } = await db.query<{ id: string; created: Date; expires: Date }>(
    `INSERT INTO public.shift_requests
       (org_id, type, status, requester_emp_id, requester_shift_date, requester_state)
     VALUES ($1, 'pickup', 'open', $2, $3::date, $4::jsonb)
     RETURNING id, created_at AS created, expires_at AS expires`,
    [fx.orgId, fx.requesterId, day, JSON.stringify(fx.state)],
  );
  const row = rows[0];
  return { id: row.id, created: row.created.getTime(), expires: row.expires.getTime() };
}

const HOURS_72 = 72 * 60 * 60 * 1000;

describe.skipIf(!reachable)("157 a request ends when its shift starts", () => {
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
    await db.query(DEFAULT_72_HOURS);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("expires at the shift's start when that comes before 72 hours", async () => {
    await db.query(MIGRATION);
    const day = await orgDay(1);
    const request = await insertPickup(day);
    expect(request.expires).toBe(await startOn(day));
    expect(request.expires).toBeLessThan(request.created + HOURS_72);
  });

  it("leaves 72 hours on a request whose shift it can't read", async () => {
    await db.query(MIGRATION);
    const { rows } = await db.query<{ created: Date; expires: Date }>(
      `INSERT INTO public.shift_requests
         (org_id, type, status, requester_emp_id, requester_shift_date, requester_state)
       VALUES ($1, 'pickup', 'open', $2, $3::date, '{}'::jsonb)
       RETURNING created_at AS created, expires_at AS expires`,
      [fx.orgId, fx.requesterId, await orgDay(1)],
    );
    expect(rows[0].expires.getTime()).toBe(rows[0].created.getTime() + HOURS_72);
  });

  it("keeps 72 hours when the shift is further away", async () => {
    await db.query(MIGRATION);
    const request = await insertPickup(await orgDay(10));
    expect(request.expires).toBe(request.created + HOURS_72);
  });

  it("goes by the earlier shift of a swap", async () => {
    await db.query(MIGRATION);
    await db.query(
      "ALTER TABLE public.shift_requests DISABLE TRIGGER trigger_refuse_conflicting_swap_request",
    );
    const [askerDay, partnerDay] = [await orgDay(2), await orgDay(1)];
    const { rows } = await db.query<{ expires: Date }>(
      `INSERT INTO public.shift_requests
         (org_id, type, status, requester_emp_id, requester_shift_date, requester_state,
          target_emp_id, target_shift_date, target_state)
       VALUES ($1, 'swap', 'open', $2, $3::date, $5::jsonb, $4, $6::date, $5::jsonb)
       RETURNING expires_at AS expires`,
      [fx.orgId, fx.requesterId, askerDay, fx.targetId, JSON.stringify(fx.state), partnerDay],
    );
    expect(rows[0].expires.getTime()).toBe(await startOn(partnerDay));
  });

  it("moves a request already waiting to its shift's start, and leaves settled ones", async () => {
    const day = await orgDay(1);
    // Rows from before 157, so no trigger sets their expiry (CI has 157 applied).
    await db.query("SET LOCAL session_replication_role = replica");
    const waiting = await insertPickup(day);
    const settled = await insertPickup(day);
    await db.query("SET LOCAL session_replication_role = origin");
    await db.query(
      `UPDATE public.shift_requests SET status = 'cancelled', resolved_at = now() WHERE id = $1`,
      [settled.id],
    );
    expect(waiting.expires).toBe(waiting.created + HOURS_72);

    await db.query(MIGRATION);

    const { rows } = await db.query<{ id: string; expires: Date }>(
      `SELECT id, expires_at AS expires FROM public.shift_requests WHERE id = ANY($1::uuid[])`,
      [[waiting.id, settled.id]],
    );
    const expiry = new Map(rows.map((row) => [row.id, row.expires.getTime()]));
    expect(expiry.get(waiting.id)).toBe(await startOn(day));
    expect(expiry.get(settled.id)).toBe(settled.created + HOURS_72);
  });
});

describe.skipIf(!reachable)("157 each shift of a double can have its own request", () => {
  interface Double {
    empId: string;
    userId: string;
    shiftIds: [number, number];
    jobId: number;
    absenceTypeId: number;
  }
  let double: Double;

  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    fx = await loadFixture();
    const { rows } = await db.query<{
      day: number;
      evening: number;
      job: number;
      fa: number;
      absence: number;
    }>(
      `SELECT a.id AS day, b.id AS evening, a.focus_area_id AS fa,
              (SELECT j.id FROM public.jobs j
                WHERE j.org_id = a.org_id AND j.archived_at IS NULL
                  AND j.assignment_mode = 'with_shift'
                  AND a.id = ANY(j.applicable_shift_ids) AND b.id = ANY(j.applicable_shift_ids)
                ORDER BY j.id LIMIT 1) AS job,
              (SELECT t.id FROM public.absence_types t
                WHERE t.org_id = a.org_id AND t.archived_at IS NULL ORDER BY t.id LIMIT 1) AS absence
         FROM public.shift_categories a
         JOIN public.shift_categories b
           ON b.org_id = a.org_id AND b.focus_area_id = a.focus_area_id
          AND b.archived_at IS NULL AND b.start_time >= a.end_time
        WHERE a.org_id = $1 AND a.archived_at IS NULL
        ORDER BY a.id LIMIT 1`,
      [fx.orgId],
    );
    const pair = rows[0];
    const person = await db.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM public.employees
        WHERE org_id = $1 AND status = 'active' AND archived_at IS NULL
          AND suspended_at IS NULL AND user_id IS NOT NULL AND $2 = ANY(focus_area_ids)
        ORDER BY seniority, id LIMIT 1`,
      [fx.orgId, pair?.fa],
    );
    if (!pair?.job || !pair.absence || !person.rows[0]) {
      throw new Error("Calm Haven needs a Day and Evening shift with a job. Run npm run db:reset");
    }
    double = {
      empId: person.rows[0].id,
      userId: person.rows[0].user_id,
      shiftIds: [Number(pair.day), Number(pair.evening)],
      jobId: Number(pair.job),
      absenceTypeId: Number(pair.absence),
    };
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(DEFAULT_72_HOURS);
    await db.query(MIGRATION);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  async function publishDouble(day: string) {
    // The seed puts its standing requests on random people and days, and one that
    // lands here would refuse every request below.
    await db.query(
      `UPDATE public.shift_requests SET status = 'cancelled', resolved_at = now()
        WHERE org_id = $1 AND status IN ('open', 'pending_approval')
          AND ((requester_emp_id = $2 AND requester_shift_date = $3::date)
            OR (target_emp_id = $2 AND target_shift_date = $3::date))`,
      [fx.orgId, double.empId, day],
    );
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.schedule_cells (org_id, emp_id, date) VALUES ($1, $2, $3)
       ON CONFLICT (emp_id, date) DO UPDATE SET date = EXCLUDED.date
       RETURNING id`,
      [fx.orgId, double.empId, day],
    );
    await db.query(
      `SELECT public.sync_schedule_cell_snapshot($1, $2, 'published', 'worked', NULL, NULL, NULL,
         $3::bigint[], $4::bigint[])`,
      [rows[0].id, fx.orgId, double.shiftIds, [double.jobId, double.jobId]],
    );
    await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify({ sub: double.userId, role: "authenticated", org_id: fx.orgId }),
    ]);
  }

  async function ask(
    day: string,
    segment: number,
    kind: "drop" | "calloff" = "drop",
  ): Promise<Error | null> {
    await db.query("SAVEPOINT ask");
    try {
      await db.query(
        `SELECT public.create_shift_request_unguarded($1, $2::public.shift_request_type, $3, $4::date,
           NULL, NULL, gen_random_uuid(), $5::bigint, $6)`,
        [
          fx.orgId,
          kind === "drop" ? "pickup" : "calloff",
          double.empId,
          day,
          kind === "calloff" ? double.absenceTypeId : null,
          segment,
        ],
      );
      await db.query("RELEASE SAVEPOINT ask");
      return null;
    } catch (error) {
      await db.query("ROLLBACK TO SAVEPOINT ask");
      return error as Error;
    }
  }

  it("takes a request on each shift, and refuses a second on the same one", async () => {
    const day = await orgDay(5);
    await publishDouble(day);
    expect(await ask(day, 0)).toBeNull();
    expect(await ask(day, 1)).toBeNull();
    expect((await ask(day, 0))?.message).toMatch(/already exists for this shift/);
  });

  it("keeps a call-off alone on its day, since a day holds one absence", async () => {
    const day = await orgDay(5);
    await publishDouble(day);
    expect(await ask(day, 0)).toBeNull();
    expect((await ask(day, 1, "calloff"))?.message).toMatch(/already exists for this shift/);
  });
});
