// @vitest-environment node

/**
 * Migration 159 (item 65a): every shift keeps one lasting key through saves,
 * publish, requests and approvals. Runs 159 from its file inside
 * BEGIN/ROLLBACK against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { beginWithLocks } from "./helpers/migration-locks";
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
    await probe.query("SELECT 1 FROM public.jobs LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const LOCKED_TABLES = [
  "public.schedule_cell_corrections",
  "public.schedule_cells",
  "public.schedule_cell_snapshots",
  "public.schedule_cell_segments",
  "public.schedule_notes",
  "public.shift_requests",
  "public.publish_history",
  "public.schedule_publish_changes",
  "public.shift_request_changes",
];

// A date no other integration test seeds, so no two suites contend for one cell.
const DAY = "2036-03-11";

const MIGRATION = readFileSync(migrationPath("159_shift_keys.sql"), "utf8");

// Undoes 159's tables and columns so its file runs from the start whether or
// not the local database already has it. Its functions are redefined in place.
const REWIND = `
  DROP TRIGGER IF EXISTS trigger_shift_request_shift_keys ON public.shift_requests;
  ALTER TABLE public.shift_requests
    DROP COLUMN IF EXISTS requester_shift_key,
    DROP COLUMN IF EXISTS target_shift_key;
  ALTER TABLE public.schedule_cell_segments DROP COLUMN IF EXISTS shift_key;
`;

interface Person {
  userId: string;
  empId: string;
}

interface Pair {
  shiftId: number;
  jobId: number;
}

interface Fixture {
  orgId: string;
  approver: Person;
  asker: Person;
  claimer: Person;
  day: Pair;
  evening: Pair;
  otherJobId: number;
  absenceTypeId: number;
}

let db: Client;
let fx: Fixture;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`No seed row for: ${sql}. Run npm run db:reset`);
  return rows[0] as T;
}

async function loadFixture(): Promise<Fixture> {
  const { id: orgId } = await one<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  const approver = await one<Person>(
    `SELECT cm.user_id AS "userId", e.id AS "empId"
       FROM public.organization_memberships cm
       JOIN public.employees e
         ON e.user_id = cm.user_id AND e.org_id = cm.org_id
        AND e.archived_at IS NULL AND e.status = 'active'
      WHERE cm.org_id = $1 AND cm.org_role = 'super_admin' AND cm.archived_at IS NULL
      ORDER BY e.seniority LIMIT 1`,
    [orgId],
  );
  // Two shifts in one focus area that don't overlap, each with a job on it,
  // and a second job on the day shift.
  const pairs = await one<{
    fa: number;
    day_shift: number;
    day_job: number;
    eve_shift: number;
    eve_job: number;
  }>(
    `WITH pairs AS (
       SELECT s.id AS shift_id, s.focus_area_id AS fa, s.start_time, s.end_time,
              min(j.id) AS job_id
         FROM public.shift_categories s
         JOIN public.jobs j
           ON j.org_id = s.org_id AND j.archived_at IS NULL
          AND j.assignment_mode = 'with_shift' AND s.id = ANY(j.applicable_shift_ids)
        WHERE s.org_id = $1 AND s.archived_at IS NULL AND s.focus_area_id IS NOT NULL
          AND s.start_time IS NOT NULL AND s.end_time IS NOT NULL
        GROUP BY s.id
     )
     SELECT d.fa, d.shift_id AS day_shift, d.job_id AS day_job,
            e.shift_id AS eve_shift, e.job_id AS eve_job
       FROM pairs d
       JOIN pairs e ON e.fa = d.fa AND d.start_time < d.end_time AND e.start_time >= d.end_time
      ORDER BY d.fa, d.start_time, e.start_time LIMIT 1`,
    [orgId],
  );
  const other = await one<{ id: number }>(
    `SELECT j.id FROM public.jobs j
      WHERE j.org_id = $1 AND j.archived_at IS NULL AND j.assignment_mode = 'with_shift'
        AND $2 = ANY(j.applicable_shift_ids) AND j.id <> $3
      ORDER BY j.id LIMIT 1`,
    [orgId, pairs.day_shift, pairs.day_job],
  );
  const { rows: staff } = await db.query<Person>(
    `SELECT e.user_id AS "userId", e.id AS "empId"
       FROM public.employees e
       JOIN public.organization_memberships cm
         ON cm.user_id = e.user_id AND cm.org_id = e.org_id AND cm.archived_at IS NULL
      WHERE e.org_id = $1 AND e.status = 'active' AND e.archived_at IS NULL
        AND e.user_id IS NOT NULL AND e.id <> $2
        AND $3 = ANY(e.focus_area_ids)
      ORDER BY e.seniority LIMIT 2`,
    [orgId, approver.empId, pairs.fa],
  );
  if (staff.length < 2)
    throw new Error("Seed has too few staff with accounts. Run npm run db:reset");
  const absence = await one<{ id: number }>(
    `SELECT id FROM public.absence_types
      WHERE org_id = $1 AND archived_at IS NULL ORDER BY id LIMIT 1`,
    [orgId],
  );
  return {
    orgId,
    approver,
    asker: staff[0]!,
    claimer: staff[1]!,
    day: { shiftId: Number(pairs.day_shift), jobId: Number(pairs.day_job) },
    evening: { shiftId: Number(pairs.eve_shift), jobId: Number(pairs.eve_job) },
    otherJobId: Number(other.id),
    absenceTypeId: Number(absence.id),
  };
}

/** Saves a day's shifts as the given snapshot, through the one write every save uses. */
async function save(empId: string, kind: "draft" | "published", pairs: Pair[]): Promise<void> {
  await db.query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::DATE, $4, 'worked', $5::BIGINT[], $6::BIGINT[])`,
    [fx.orgId, empId, DAY, kind, pairs.map((p) => p.shiftId), pairs.map((p) => p.jobId)],
  );
}

/** Keys by shift id, in slot order. */
async function keys(empId: string, kind: "draft" | "published"): Promise<Map<number, string>> {
  const { rows } = await db.query<{ shift_id: string; shift_key: string }>(
    `SELECT seg.shift_id, seg.shift_key
       FROM public.schedule_cells c
       JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id AND s.snapshot_kind = $4
       JOIN public.schedule_cell_segments seg ON seg.snapshot_id = s.id
      WHERE c.org_id = $1 AND c.emp_id = $2 AND c.date = $3::DATE
      ORDER BY seg.position`,
    [fx.orgId, empId, DAY, kind],
  );
  return new Map(rows.map((row) => [Number(row.shift_id), row.shift_key]));
}

const signedInAs = (person: Person) =>
  actAsAuthenticated(db, { sub: person.userId, role: "authenticated", org_id: fx.orgId });

async function scalar<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  return Object.values(rows[0] as Record<string, T>)[0]!;
}

async function refusal(sql: string, params: unknown[]): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  const message = await db
    .query(sql, params)
    .then(() => null)
    .catch((error: Error) => error.message);
  await db.query("ROLLBACK TO SAVEPOINT attempt");
  return message;
}

async function resolveAsApprover(requestId: string): Promise<void> {
  await signedInAs(fx.approver);
  await db.query(`SELECT public.resolve_shift_request($1, TRUE)`, [requestId]);
  await db.query("RESET ROLE");
}

/** The claimer can work the day shift's job, whatever the seed gave them. */
async function qualifyClaimer(): Promise<void> {
  await db.query(
    `UPDATE public.employees e
        SET role_ids = COALESCE(j.eligible_role_ids, '{}'::BIGINT[]),
            certification_id = j.required_certification_ids[1]
       FROM public.jobs j
      WHERE e.id = $1 AND j.id = $2`,
    [fx.claimer.empId, fx.day.jobId],
  );
}

describe.skipIf(!reachable)("159 every shift keeps one lasting key (live DB)", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    fx = await loadFixture();
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    // Every table the migrations here rewrite or replay functions over, taken
    // at once: 110 and 111's suites replay the same write functions while
    // holding the corrections table, so a partial set can close a cycle.
    await beginWithLocks(db, LOCKED_TABLES);
    await db.query(REWIND);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("gives a draft its published copy's keys when it backfills", async () => {
    // Stored as before 159: the day's published shifts and a draft that
    // changed the day shift's job.
    const cellId = await scalar<string>(
      `INSERT INTO public.schedule_cells (org_id, emp_id, date) VALUES ($1, $2, $3::DATE)
       RETURNING id`,
      [fx.orgId, fx.asker.empId, DAY],
    );
    for (const [kind, dayJob] of [
      ["published", fx.day.jobId],
      ["draft", fx.otherJobId],
    ] as const) {
      const snapshotId = await scalar<string>(
        `INSERT INTO public.schedule_cell_snapshots (cell_id, org_id, snapshot_kind, state_kind)
         VALUES ($1, $2, $3, 'worked') RETURNING id`,
        [cellId, fx.orgId, kind],
      );
      await db.query(
        `INSERT INTO public.schedule_cell_segments (snapshot_id, org_id, position, shift_id, job_id)
         VALUES ($1, $2, 0, $3, $4), ($1, $2, 1, $5, $6)`,
        [snapshotId, fx.orgId, fx.day.shiftId, dayJob, fx.evening.shiftId, fx.evening.jobId],
      );
    }
    await db.query(MIGRATION);

    const published = await keys(fx.asker.empId, "published");
    const draft = await keys(fx.asker.empId, "draft");
    expect(draft.get(fx.day.shiftId)).toBe(published.get(fx.day.shiftId));
    expect(draft.get(fx.evening.shiftId)).toBe(published.get(fx.evening.shiftId));
  });

  describe("after 159", () => {
    beforeEach(async () => {
      await db.query(MIGRATION);
    });

    it("keeps keys through an edit, a draft started from the published day, and publish", async () => {
      await save(fx.asker.empId, "published", [fx.day, fx.evening]);
      const published = await keys(fx.asker.empId, "published");
      expect(new Set(published.values()).size).toBe(2);

      // The day shift's job changes in a draft; the evening is untouched.
      await save(fx.asker.empId, "draft", [{ ...fx.day, jobId: fx.otherJobId }, fx.evening]);
      expect(await keys(fx.asker.empId, "draft")).toEqual(published);

      await db.query(`SELECT public.publish_schedule_unguarded($1, $2, $2, $3)`, [
        fx.orgId,
        DAY,
        fx.approver.userId,
      ]);
      expect(await keys(fx.asker.empId, "published")).toEqual(published);
    });

    it("keeps the published keys when a draft is discarded", async () => {
      await save(fx.asker.empId, "published", [fx.day]);
      const published = await keys(fx.asker.empId, "published");
      await save(fx.asker.empId, "draft", [fx.day, fx.evening]);
      await db.query(`SELECT public.discard_schedule_cell_draft_internal($1, $2, $3::DATE, $4)`, [
        fx.orgId,
        fx.asker.empId,
        DAY,
        fx.approver.userId,
      ]);
      expect(await keys(fx.asker.empId, "published")).toEqual(published);
    });

    it("gives a second shift a new key and keeps the first's", async () => {
      await save(fx.asker.empId, "published", [fx.evening]);
      const before = await keys(fx.asker.empId, "published");
      await save(fx.asker.empId, "published", [fx.day, fx.evening]);
      const after = await keys(fx.asker.empId, "published");
      expect(after.get(fx.evening.shiftId)).toBe(before.get(fx.evening.shiftId));
      expect(after.get(fx.day.shiftId)).toBeDefined();
      expect(after.get(fx.day.shiftId)).not.toBe(before.get(fx.evening.shiftId));
    });

    it("follows the keys an editor names, and refuses one that isn't on the day", async () => {
      await save(fx.asker.empId, "published", [fx.day, fx.evening]);
      const published = await keys(fx.asker.empId, "published");
      const dayKey = published.get(fx.day.shiftId)!;
      const eveningKey = published.get(fx.evening.shiftId)!;
      const call = `SELECT public.write_schedule_cell_snapshot_with_keys(
          $1, $2, $3::DATE, 'draft', 'worked', $4::BIGINT[], $5::BIGINT[],
          p_shift_keys => $6::UUID[])`;

      await signedInAs(fx.approver);
      // The editor turned the day shift into an evening and the evening into a
      // day: the keys say which shift is which, not the shift and job.
      await db.query(call, [
        fx.orgId,
        fx.asker.empId,
        DAY,
        [fx.evening.shiftId, fx.day.shiftId],
        [fx.evening.jobId, fx.day.jobId],
        [dayKey, eveningKey],
      ]);
      const made = await refusal(call, [
        fx.orgId,
        fx.asker.empId,
        DAY,
        [fx.day.shiftId],
        [fx.day.jobId],
        ["00000000-0000-4000-8000-000000000000"],
      ]);
      await db.query("RESET ROLE");

      const draft = await keys(fx.asker.empId, "draft");
      expect(draft.get(fx.evening.shiftId)).toBe(dayKey);
      expect(draft.get(fx.day.shiftId)).toBe(eveningKey);
      expect(made).toMatch(/isn't on this day/);
    });

    it("refuses another person's key", async () => {
      await save(fx.claimer.empId, "published", [fx.day]);
      const theirs = (await keys(fx.claimer.empId, "published")).get(fx.day.shiftId)!;
      await signedInAs(fx.approver);
      const message = await refusal(
        `SELECT public.write_schedule_cell_snapshot_with_keys(
           $1, $2, $3::DATE, 'draft', 'worked', $4::BIGINT[], $5::BIGINT[],
           p_shift_keys => $6::UUID[])`,
        [fx.orgId, fx.asker.empId, DAY, [fx.day.shiftId], [fx.day.jobId], [theirs]],
      );
      await db.query("RESET ROLE");
      expect(message).toMatch(/isn't on this day/);
    });

    it("moves a picked-up shift's key to the taker and leaves their own shift's key alone", async () => {
      await qualifyClaimer();
      await save(fx.asker.empId, "published", [fx.day]);
      await save(fx.claimer.empId, "published", [fx.evening]);
      const askerDay = (await keys(fx.asker.empId, "published")).get(fx.day.shiftId)!;
      const claimerEvening = (await keys(fx.claimer.empId, "published")).get(fx.evening.shiftId)!;

      await signedInAs(fx.asker);
      const requestId = await scalar<string>(
        `SELECT public.create_shift_request($1, 'pickup', $2, $3::DATE)`,
        [fx.orgId, fx.asker.empId, DAY],
      );
      await db.query("RESET ROLE");
      expect(
        await scalar(`SELECT requester_shift_key FROM public.shift_requests WHERE id = $1`, [
          requestId,
        ]),
      ).toBe(askerDay);

      await signedInAs(fx.claimer);
      await db.query(`SELECT public.claim_shift_request($1, $2)`, [requestId, fx.claimer.empId]);
      await db.query("RESET ROLE");
      await resolveAsApprover(requestId);

      const claimer = await keys(fx.claimer.empId, "published");
      expect(claimer.get(fx.evening.shiftId)).toBe(claimerEvening);
      expect(claimer.get(fx.day.shiftId)).toBe(askerDay);
    });

    it("keeps the other shift's key when one of two is called off", async () => {
      await save(fx.asker.empId, "published", [fx.day, fx.evening]);
      const before = await keys(fx.asker.empId, "published");
      await signedInAs(fx.asker);
      const requestId = await scalar<string>(
        `SELECT public.create_shift_request($1, 'calloff', $2, $3::DATE, NULL, NULL,
           gen_random_uuid(), $4::BIGINT, 1)`,
        [fx.orgId, fx.asker.empId, DAY, fx.absenceTypeId],
      );
      await db.query("RESET ROLE");
      await resolveAsApprover(requestId);

      const after = await keys(fx.asker.empId, "published");
      expect(after.get(fx.day.shiftId)).toBe(before.get(fx.day.shiftId));
      expect(after.has(fx.evening.shiftId)).toBe(false);
      const pickupKey = await scalar(
        `SELECT requester_shift_key FROM public.shift_requests WHERE parent_request_id = $1`,
        [requestId],
      );
      expect(pickupKey).toBe(before.get(fx.evening.shiftId));
    });

    it("still resolves a request made before keys", async () => {
      await qualifyClaimer();
      await save(fx.asker.empId, "published", [fx.day]);
      await signedInAs(fx.asker);
      const requestId = await scalar<string>(
        `SELECT public.create_shift_request($1, 'pickup', $2, $3::DATE)`,
        [fx.orgId, fx.asker.empId, DAY],
      );
      await db.query("RESET ROLE");
      await db.query(`UPDATE public.shift_requests SET requester_shift_key = NULL WHERE id = $1`, [
        requestId,
      ]);
      await signedInAs(fx.claimer);
      await db.query(`SELECT public.claim_shift_request($1, $2)`, [requestId, fx.claimer.empId]);
      await db.query("RESET ROLE");
      await resolveAsApprover(requestId);

      expect(
        await scalar(`SELECT status FROM public.shift_requests WHERE id = $1`, [requestId]),
      ).toBe("approved");
      expect((await keys(fx.claimer.empId, "published")).has(fx.day.shiftId)).toBe(true);
    });
  });
});
