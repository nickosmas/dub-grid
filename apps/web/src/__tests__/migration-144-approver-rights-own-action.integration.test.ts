// @vitest-environment node

/**
 * Migration 144 (F-242): an approver's rights settle a request only when the
 * approver acted. An Admin acting for another employee needs Edit shifts or
 * Manage staff in the database, and a call-off an Admin files for an
 * approver waits for approval rather than being approved in the approver's
 * name. Each case runs 144 from its file inside BEGIN/ROLLBACK against the
 * seeded local database.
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
const DAY = "2034-04-11";

const MIGRATION = readFileSync(
  migrationPath("144_approver_rights_need_their_own_action.sql"),
  "utf8",
);

interface Person {
  userId: string;
  empId: string;
}

interface Fixture {
  orgId: string;
  approver: Person;
  admin: Person;
  shiftId: number;
  jobId: number;
  absenceTypeId: number;
}

let db: Client;
let fx: Fixture;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`No seed row for: ${sql}. Run npm run db:reset`);
  return rows[0] as T;
}

async function member(orgId: string, role: string): Promise<Person> {
  return one<Person>(
    `SELECT cm.user_id AS "userId", e.id AS "empId"
       FROM public.organization_memberships cm
       JOIN public.employees e
         ON e.user_id = cm.user_id AND e.org_id = cm.org_id
        AND e.archived_at IS NULL AND e.status = 'active'
      WHERE cm.org_id = $1 AND cm.org_role = $2 AND cm.archived_at IS NULL
      ORDER BY e.seniority LIMIT 1`,
    [orgId, role],
  );
}

async function loadFixture(): Promise<Fixture> {
  const { id: orgId } = await one<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  // A Super Admin together with a shift in their focus areas and a job that
  // runs on it, chosen in one query: an earlier test can leave the
  // lowest-seniority Super Admin without one, and files run in varying order.
  const {
    userId,
    empId,
    shift_id: shiftId,
    job_id: jobId,
  } = await one<Person & { shift_id: number; job_id: number }>(
    `SELECT cm.user_id AS "userId", e.id AS "empId", s.id AS shift_id, j.id AS job_id
       FROM public.organization_memberships cm
       JOIN public.employees e
         ON e.user_id = cm.user_id AND e.org_id = cm.org_id
        AND e.archived_at IS NULL AND e.status = 'active'
       JOIN public.shift_categories s
         ON s.org_id = cm.org_id AND s.archived_at IS NULL
        AND s.focus_area_id = ANY(e.focus_area_ids)
       JOIN public.jobs j
         ON j.org_id = s.org_id AND j.archived_at IS NULL
        AND j.assignment_mode = 'with_shift' AND s.id = ANY(j.applicable_shift_ids)
      WHERE cm.org_id = $1 AND cm.org_role = 'super_admin' AND cm.archived_at IS NULL
      ORDER BY e.seniority, e.id, s.id, j.id LIMIT 1`,
    [orgId],
  );
  const approver: Person = { userId, empId };
  const admin = await member(orgId, "admin");
  const shift = { id: shiftId };
  const job = { id: jobId };
  const absence = await one<{ id: number }>(
    `SELECT id FROM public.absence_types
      WHERE org_id = $1 AND archived_at IS NULL ORDER BY id LIMIT 1`,
    [orgId],
  );
  return {
    orgId,
    approver,
    admin,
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

async function setAdminPermissions(permissions: Record<string, boolean>): Promise<void> {
  await db.query(
    `UPDATE public.organization_memberships
        SET admin_permissions = COALESCE(admin_permissions, '{}'::JSONB) || $3::JSONB
      WHERE user_id = $1 AND org_id = $2`,
    [fx.admin.userId, fx.orgId, JSON.stringify(permissions)],
  );
}

const signedInAs = (person: Person) =>
  actAsAuthenticated(db, { sub: person.userId, role: "authenticated", org_id: fx.orgId });

async function attempt<T>(sql: string, params: unknown[] = []): Promise<T | Error> {
  await db.query("SAVEPOINT attempt");
  try {
    const { rows } = await db.query(sql, params);
    await db.query("RELEASE SAVEPOINT attempt");
    return Object.values((rows[0] ?? {}) as Record<string, T>)[0] as T;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return error as Error;
  }
}

const fileCallOffFor = (empId: string) =>
  attempt<string>(
    `SELECT public.create_shift_request($1, 'calloff', $2, $3::DATE, NULL, NULL,
       gen_random_uuid(), $4::BIGINT)`,
    [fx.orgId, empId, DAY, fx.absenceTypeId],
  );

async function requestRow(id: string) {
  await db.query("RESET ROLE");
  return one<{ status: string; filed_by_user_id: string | null; admin_user_id: string | null }>(
    `SELECT status, filed_by_user_id, admin_user_id FROM public.shift_requests WHERE id = $1`,
    [id],
  );
}

describe.skipIf(!reachable)("144 an approver's rights need their own action", () => {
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
    await db.query(MIGRATION);
    await publishShiftFor(fx.approver.empId);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("refuses an Admin without Edit shifts or Manage staff acting for someone else", async () => {
    await setAdminPermissions({
      canEditShifts: false,
      canManageEmployees: false,
      canApproveShiftRequests: false,
    });
    await signedInAs(fx.admin);

    const result = await fileCallOffFor(fx.approver.empId);

    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toMatch(/only act on your own shifts/);
  });

  it("leaves an Admin's call-off for an approver waiting for approval", async () => {
    await setAdminPermissions({ canEditShifts: true, canApproveShiftRequests: false });
    await signedInAs(fx.admin);

    const requestId = await fileCallOffFor(fx.approver.empId);
    expect(requestId).not.toBeInstanceOf(Error);

    const settled = await attempt(`SELECT public.auto_approve_shift_request($1)`, [requestId]);
    expect(settled).toBeNull();

    const row = await requestRow(requestId as string);
    expect(row.status).toBe("pending_approval");
    expect(row.filed_by_user_id).toBe(fx.admin.userId);
    expect(row.admin_user_id).toBeNull();
  });

  it("still approves an approver's own call-off at once", async () => {
    await signedInAs(fx.approver);

    const requestId = await fileCallOffFor(fx.approver.empId);
    expect(requestId).not.toBeInstanceOf(Error);

    const settled = await attempt(`SELECT public.auto_approve_shift_request($1)`, [requestId]);
    expect(settled).not.toBeInstanceOf(Error);
    expect(settled).not.toBeNull();

    const row = await requestRow(requestId as string);
    expect(row.status).toBe("approved");
    expect(row.filed_by_user_id).toBe(fx.approver.userId);
    expect(row.admin_user_id).toBe(fx.approver.userId);
  });

  it("records no filer for the system", async () => {
    const { id } = await one<{ id: string }>(
      `INSERT INTO public.shift_requests
         (org_id, type, requester_emp_id, requester_shift_date, requester_state, status, expires_at)
       VALUES ($1, 'pickup', $2, $3, '{}'::JSONB, 'pending_approval', now() + interval '1 day')
       RETURNING id`,
      [fx.orgId, fx.approver.empId, DAY],
    );
    expect((await requestRow(id)).filed_by_user_id).toBeNull();
  });
});
