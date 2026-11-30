// @vitest-environment node

/**
 * Migration 145 (item 57b): approving a request records the published cells
 * it changed, linked to the request and credited to the approver, in the
 * shape a publish records. Each case runs 144 and 145 from their files inside
 * BEGIN/ROLLBACK against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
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
    await probe.query("SELECT 1 FROM public.shift_requests LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

// A date no other integration test seeds, so no two suites contend for one cell.
const DAY = "2034-05-16";

const MIGRATIONS = [
  "144_approver_rights_need_their_own_action.sql",
  "145_approvals_record_their_changes.sql",
].map((file) => readFileSync(migrationPath(file), "utf8"));

interface Person {
  userId: string;
  empId: string;
}

interface Fixture {
  orgId: string;
  approver: Person;
  asker: Person;
  claimer: Person;
  shiftId: number;
  jobId: number;
  absenceTypeId: number;
}

interface ChangeRow {
  emp_id: string;
  date: string;
  kind: string;
  from_state: { kind?: string } | null;
  to_state: { kind?: string } | null;
  approved_by: string | null;
  updated_by: string | null;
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
  // A shift together with a job that runs on it: the first shift alone can
  // have no such job, depending on the seed.
  const pair = await one<{ id: number; fa: number; job_id: number }>(
    `SELECT s.id, s.focus_area_id AS fa, j.id AS job_id
       FROM public.shift_categories s
       JOIN public.jobs j
         ON j.org_id = s.org_id AND j.archived_at IS NULL
        AND j.assignment_mode = 'with_shift' AND s.id = ANY(j.applicable_shift_ids)
      WHERE s.org_id = $1 AND s.archived_at IS NULL AND s.focus_area_id IS NOT NULL
      ORDER BY s.id, j.id LIMIT 1`,
    [orgId],
  );
  const shift = { id: pair.id, fa: pair.fa };
  const job = { id: pair.job_id };
  // Two regular users in the shift's focus area who both hold the job.
  const { rows: staff } = await db.query<Person>(
    `SELECT e.user_id AS "userId", e.id AS "empId"
       FROM public.employees e
       JOIN public.organization_memberships cm
         ON cm.user_id = e.user_id AND cm.org_id = e.org_id AND cm.archived_at IS NULL
      WHERE e.org_id = $1 AND e.status = 'active' AND e.archived_at IS NULL
        AND e.user_id IS NOT NULL AND e.id <> $2
        AND $3 = ANY(e.focus_area_ids)
      ORDER BY e.seniority LIMIT 2`,
    [orgId, approver.empId, shift.fa],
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
    shiftId: Number(shift.id),
    jobId: Number(job.id),
    absenceTypeId: Number(absence.id),
  };
}

async function publishShiftFor(empId: string): Promise<void> {
  const {
    rows: [cell],
  } = await db.query<{ id: string }>(
    `INSERT INTO public.schedule_cells (org_id, emp_id, date) VALUES ($1, $2, $3) RETURNING id`,
    [fx.orgId, empId, DAY],
  );
  await db.query(
    `SELECT public.sync_schedule_cell_snapshot($1, $2, 'published', 'worked', NULL, NULL, NULL,
       $3::bigint[], $4::bigint[])`,
    [cell.id, fx.orgId, [fx.shiftId], [fx.jobId]],
  );
}

const signedInAs = (person: Person) =>
  actAsAuthenticated(db, { sub: person.userId, role: "authenticated", org_id: fx.orgId });

async function scalar<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  return Object.values(rows[0] as Record<string, T>)[0]!;
}

async function changesFor(requestId: string): Promise<ChangeRow[]> {
  await db.query("RESET ROLE");
  const { rows } = await db.query<ChangeRow>(
    `SELECT emp_id, date::TEXT AS date, kind, from_state, to_state, approved_by, updated_by
       FROM public.shift_request_changes
      WHERE shift_request_id = $1
      ORDER BY emp_id`,
    [requestId],
  );
  return rows;
}

async function callOff(person: Person): Promise<string> {
  await signedInAs(person);
  const id = await scalar<string>(
    `SELECT public.create_shift_request($1, 'calloff', $2, $3::DATE, NULL, NULL,
       gen_random_uuid(), $4::BIGINT)`,
    [fx.orgId, person.empId, DAY, fx.absenceTypeId],
  );
  await db.query("RESET ROLE");
  return id;
}

async function resolveAsApprover(requestId: string, approve: boolean): Promise<void> {
  await signedInAs(fx.approver);
  await db.query(`SELECT public.resolve_shift_request($1, $2)`, [requestId, approve]);
  await db.query("RESET ROLE");
}

describe.skipIf(!reachable)("145 approvals record the cells they change", () => {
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
    for (const sql of MIGRATIONS) await db.query(sql);
    await publishShiftFor(fx.asker.empId);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("records an approved call-off's day, credited to the approver", async () => {
    const requestId = await callOff(fx.asker);
    await resolveAsApprover(requestId, true);

    const rows = await changesFor(requestId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      emp_id: fx.asker.empId,
      date: DAY,
      kind: "modified",
      approved_by: fx.approver.userId,
      updated_by: fx.approver.userId,
    });
    expect(rows[0]!.from_state).not.toEqual(rows[0]!.to_state);
  });

  it("records nothing for a decline", async () => {
    const requestId = await callOff(fx.asker);
    await resolveAsApprover(requestId, false);

    expect(await changesFor(requestId)).toEqual([]);
  });

  it("records both days of a claimed pickup", async () => {
    // The claimer holds the job's role and certification, whatever the seed gave them.
    await db.query(
      `UPDATE public.employees e
          SET role_ids = COALESCE(j.eligible_role_ids, '{}'::BIGINT[]),
              certification_id = j.required_certification_ids[1]
         FROM public.jobs j
        WHERE e.id = $1 AND j.id = $2`,
      [fx.claimer.empId, fx.jobId],
    );
    await signedInAs(fx.asker);
    const requestId = await scalar<string>(
      `SELECT public.create_shift_request($1, 'pickup', $2, $3::DATE)`,
      [fx.orgId, fx.asker.empId, DAY],
    );
    await db.query("RESET ROLE");
    await signedInAs(fx.claimer);
    await db.query(`SELECT public.claim_shift_request($1, $2)`, [requestId, fx.claimer.empId]);
    await db.query("RESET ROLE");

    await resolveAsApprover(requestId, true);

    const rows = await changesFor(requestId);
    const byPerson = new Map(rows.map((row) => [row.emp_id, row]));
    expect(rows).toHaveLength(2);
    expect(byPerson.get(fx.asker.empId)).toMatchObject({ kind: "deleted", to_state: null });
    expect(byPerson.get(fx.claimer.empId)).toMatchObject({ kind: "new", from_state: null });
  });

  it("goes with its request", async () => {
    const requestId = await callOff(fx.asker);
    await resolveAsApprover(requestId, true);

    await db.query(`DELETE FROM public.shift_requests WHERE id = $1`, [requestId]);

    expect(await changesFor(requestId)).toEqual([]);
  });

  it("is not readable by signed-in callers", async () => {
    await signedInAs(fx.approver);
    await db.query("SAVEPOINT read");
    const refused = await db
      .query(`SELECT 1 FROM public.shift_request_changes LIMIT 1`)
      .then(() => null)
      .catch((error: Error) => error.message);
    await db.query("ROLLBACK TO SAVEPOINT read");
    await db.query("RESET ROLE");

    expect(refused).toMatch(/permission denied/);
  });
});
