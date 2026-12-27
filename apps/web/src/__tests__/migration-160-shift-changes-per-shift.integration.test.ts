// @vitest-environment node

/**
 * Migration 160 (item 65b): every recorded day is split into one change per
 * shift or absence, keyed by the shift. Runs 160 from its file inside
 * BEGIN/ROLLBACK against the seeded local database, which has 159.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { beginWithLocks } from "./helpers/migration-locks";
import { migrationPath } from "./helpers/sql-inventory";
import { actAsAuthenticated } from "./helpers/simulated-jwt";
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
const DAY = "2036-03-13";

const MIGRATION = readFileSync(migrationPath("160_shift_changes_per_shift.sql"), "utf8");
const SHIFT_KEYS = readFileSync(migrationPath("159_shift_keys.sql"), "utf8");

// Undoes 160's table so its file runs from the start whether or not the local
// database already has it. Its functions are redefined in place.
const REWIND = `
  DROP TRIGGER IF EXISTS trg_record_shift_changes ON public.schedule_publish_changes;
  DROP TRIGGER IF EXISTS trg_record_shift_changes ON public.shift_request_changes;
  DROP TABLE IF EXISTS public.schedule_shift_changes;
`;

/** A recorded day as it was stored before 160: no shift carries a key. */
const UNKEY = (column: string) => `${column} = CASE
    WHEN jsonb_typeof(${column} -> 'segments') = 'array' THEN jsonb_set(${column}, '{segments}',
      (SELECT COALESCE(jsonb_agg(seg - 'shiftKey'), '[]'::JSONB)
         FROM jsonb_array_elements(${column} -> 'segments') seg))
    ELSE ${column}
  END`;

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

interface ShiftChangeRow {
  emp_id: string;
  item: string;
  shift_key: string | null;
  kind: string;
  request_role: string | null;
  from_item: { jobId?: number } | null;
  to_item: { jobId?: number } | null;
}

async function shiftChangesForRequest(requestId: string): Promise<ShiftChangeRow[]> {
  const { rows } = await db.query<ShiftChangeRow>(
    `SELECT sc.emp_id, sc.item, sc.shift_key, sc.kind, sc.request_role, sc.from_item, sc.to_item
       FROM public.schedule_shift_changes sc
       JOIN public.shift_request_changes rc ON rc.id = sc.request_change_id
      WHERE rc.shift_request_id = $1
      ORDER BY sc.emp_id, sc.item`,
    [requestId],
  );
  return rows;
}

async function shiftChangesForPublish(historyId: string): Promise<ShiftChangeRow[]> {
  const { rows } = await db.query<ShiftChangeRow>(
    `SELECT sc.emp_id, sc.item, sc.shift_key, sc.kind, sc.request_role, sc.from_item, sc.to_item
       FROM public.schedule_shift_changes sc
       JOIN public.schedule_publish_changes pc ON pc.id = sc.publish_change_id
      WHERE pc.publish_history_id = $1
      ORDER BY sc.emp_id, sc.item`,
    [historyId],
  );
  return rows;
}

async function pickUp(): Promise<string> {
  await signedInAs(fx.asker);
  const requestId = await scalar<string>(
    `SELECT public.create_shift_request($1, 'pickup', $2, $3::DATE)`,
    [fx.orgId, fx.asker.empId, DAY],
  );
  await db.query("RESET ROLE");
  await signedInAs(fx.claimer);
  await db.query(`SELECT public.claim_shift_request($1, $2)`, [requestId, fx.claimer.empId]);
  await db.query("RESET ROLE");
  await resolveAsApprover(requestId);
  return requestId;
}

describe.skipIf(!reachable)("160 changes are recorded per shift (live DB)", () => {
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
    await restoreProfilePlatformColumns(db);
    // 160 builds on 159's keys; a local database that hasn't applied 159 gets
    // it here, inside the same rolled-back transaction.
    const hasKeys = await scalar<number>(
      `SELECT count(*)::INT FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'schedule_cell_segments'
          AND column_name = 'shift_key'`,
    );
    if (hasKeys === 0) await db.query(SHIFT_KEYS);
    await db.query(REWIND);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("keys a day recorded before it, continuous with the live keys", async () => {
    await qualifyClaimer();
    await save(fx.asker.empId, "published", [fx.day]);
    const requestId = await pickUp();
    await db.query(
      `UPDATE public.shift_request_changes SET ${UNKEY("from_state")}, ${UNKEY("to_state")}
        WHERE shift_request_id = $1`,
      [requestId],
    );
    await db.query(MIGRATION);

    const claimerDay = (await keys(fx.claimer.empId, "published")).get(fx.day.shiftId)!;
    const rows = await shiftChangesForRequest(requestId);
    expect(rows.find((row) => row.emp_id === fx.claimer.empId)).toMatchObject({
      item: "shift",
      kind: "added",
      shift_key: claimerDay,
      request_role: "taken",
    });
    const toState = await scalar<{ segments: Array<{ shiftKey?: string }> }>(
      `SELECT rc.to_state FROM public.shift_request_changes rc
        WHERE rc.shift_request_id = $1 AND rc.emp_id = $2`,
      [requestId, fx.claimer.empId],
    );
    expect(toState.segments[0]?.shiftKey).toBe(claimerDay);
  });

  describe("after 160", () => {
    beforeEach(async () => {
      await db.query(MIGRATION);
    });

    it("tags only the picked-up shift on a day that already had one", async () => {
      await qualifyClaimer();
      await save(fx.asker.empId, "published", [fx.day]);
      await save(fx.claimer.empId, "published", [fx.evening]);
      const askerDay = (await keys(fx.asker.empId, "published")).get(fx.day.shiftId)!;

      const rows = await shiftChangesForRequest(await pickUp());

      // The rows come back by employee id, which the seed draws at random.
      expect(rows).toHaveLength(2);
      expect(rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            emp_id: fx.asker.empId,
            item: "shift",
            kind: "removed",
            shift_key: askerDay,
            request_role: "given",
          }),
          expect.objectContaining({
            emp_id: fx.claimer.empId,
            item: "shift",
            kind: "added",
            shift_key: askerDay,
            request_role: "taken",
          }),
        ]),
      );
    });

    it("records a publish that edits one of two shifts as one changed shift", async () => {
      await save(fx.asker.empId, "published", [fx.day, fx.evening]);
      const dayKey = (await keys(fx.asker.empId, "published")).get(fx.day.shiftId)!;
      await save(fx.asker.empId, "draft", [{ ...fx.day, jobId: fx.otherJobId }, fx.evening]);
      const historyId = await scalar<string>(
        `SELECT public.publish_schedule_unguarded($1, $2, $2, $3)`,
        [fx.orgId, DAY, fx.approver.userId],
      );

      const rows = await shiftChangesForPublish(historyId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ item: "shift", kind: "changed", shift_key: dayKey });
      expect(rows[0]!.from_item?.jobId).toBe(fx.day.jobId);
      expect(rows[0]!.to_item?.jobId).toBe(fx.otherJobId);
    });

    it("records a call-off of one of two shifts as that shift alone", async () => {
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

      const rows = await shiftChangesForRequest(requestId);
      expect(rows).toEqual([
        expect.objectContaining({
          item: "shift",
          kind: "removed",
          shift_key: before.get(fx.evening.shiftId),
          request_role: "called_off",
        }),
      ]);
    });

    it("records nothing per shift for a note", async () => {
      const historyId = await scalar<string>(
        `INSERT INTO public.publish_history (org_id, published_by, start_date, end_date)
         VALUES ($1, $3, $2, $2) RETURNING id`,
        [fx.orgId, DAY, fx.approver.userId],
      );
      await db.query(
        `INSERT INTO public.schedule_publish_changes
           (publish_history_id, org_id, emp_id, date, kind, to_state)
         VALUES ($1, $2, $3, $4, 'new', '{"type":"note","kind":"worked"}'::JSONB)`,
        [historyId, fx.orgId, fx.asker.empId, DAY],
      );
      expect(await shiftChangesForPublish(historyId)).toEqual([]);
    });
  });
});
