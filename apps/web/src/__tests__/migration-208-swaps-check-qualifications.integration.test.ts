// @vitest-environment node

/**
 * Migration 208: a swap or a cover is refused when someone would take a shift
 * whose job asks for a role or certification they don't have, both when it's
 * asked for and when it's approved.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";
import {
  asSuperuser,
  createRequest,
  loadRequestFixture,
  requestStatus,
  resolveRequest,
  respond,
  writeWorked,
  type RequestFixture,
} from "./helpers/request-fixture";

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
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
let db: Client;
let fx: RequestFixture;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});
afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("swaps check qualifications (208, live DB)", () => {
  /** A second job, so each side of a swap can ask for something different. */
  let otherJobId: number;
  let certificationId: number;
  let roleId: number;

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "208");
    fx = await loadRequestFixture(db);
    const one = async (sql: string, params: unknown[]) =>
      Number((await db.query<{ id: string }>(sql, params)).rows[0]!.id);
    certificationId = await one(
      `SELECT id FROM public.certifications WHERE org_id = $1 AND archived_at IS NULL ORDER BY id LIMIT 1`,
      [fx.orgId],
    );
    roleId = await one(
      `INSERT INTO public.organization_roles (org_id, name, abbr, is_schedule_role, sort_order)
       VALUES ($1, 'Role 208', 'R208', TRUE, 999) RETURNING id`,
      [fx.orgId],
    );
    otherJobId = await one(
      `SELECT id FROM public.jobs WHERE org_id = $1 AND archived_at IS NULL AND id <> $2 ORDER BY id LIMIT 1`,
      [fx.orgId, fx.jobId],
    );
    await jobAsks(fx.jobId, {});
    await jobAsks(otherJobId, {});
    for (const { empId } of [fx.peer, fx.outsider]) await holds(empId, {});
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const jobAsks = (
    jobId: number,
    asks: { certification?: boolean; role?: boolean; mode?: "and" | "or" },
  ) =>
    db.query(
      `UPDATE public.jobs SET required_certification_ids = $2, eligible_role_ids = $3,
         eligibility_mode = $4 WHERE id = $1`,
      [
        jobId,
        asks.certification ? [certificationId] : [],
        asks.role ? [roleId] : [],
        asks.mode ?? "and",
      ],
    );
  const holds = (empId: string, held: { certification?: boolean; role?: boolean }) =>
    db.query(`UPDATE public.employees SET certification_id = $2, role_ids = $3 WHERE id = $1`, [
      empId,
      held.certification ? certificationId : null,
      held.role ? [roleId] : [],
    ]);

  /** The peer asks to trade their shift for the outsider's, which has the other job. */
  async function askSwap(): Promise<string> {
    await writeWorked(db, fx, "published", fx.peer.empId, fx.date);
    await writeWorked(
      db,
      { ...fx, jobId: otherJobId },
      "published",
      fx.outsider.empId,
      fx.otherDate,
    );
    return createRequest(db, fx, fx.peer, { type: "swap", targetEmpId: fx.outsider.empId });
  }

  async function refusal(run: () => Promise<unknown>): Promise<string | null> {
    await db.query("SAVEPOINT attempt");
    try {
      await run();
      return null;
    } catch (error) {
      await db.query("ROLLBACK TO SAVEPOINT attempt");
      await asSuperuser(db);
      return (error as Error).message;
    }
  }

  it("refuses a swap when the teammate lacks the certification", async () => {
    await jobAsks(fx.jobId, { certification: true });
    expect(await refusal(askSwap)).toBe(
      "The other person does not qualify for the shift they would take over",
    );
    await holds(fx.outsider.empId, { certification: true });
    expect(await refusal(askSwap)).toBeNull();
  });

  it("refuses a swap when the person asking lacks the role", async () => {
    await jobAsks(otherJobId, { role: true });
    expect(await refusal(askSwap)).toBe(
      "The requester does not qualify for the shift they would take over",
    );
    await holds(fx.peer.empId, { role: true });
    expect(await refusal(askSwap)).toBeNull();
  });

  it("takes either one when the job asks for a role or a certification", async () => {
    await holds(fx.outsider.empId, { role: true });
    await jobAsks(fx.jobId, { certification: true, role: true, mode: "or" });
    expect(await refusal(askSwap)).toBeNull();
    await db.query(
      "DELETE FROM public.shift_requests WHERE org_id = $1 AND requester_emp_id = $2",
      [fx.orgId, fx.peer.empId],
    );
    await jobAsks(fx.jobId, { certification: true, role: true, mode: "and" });
    expect(await refusal(askSwap)).toContain("does not qualify");
  });

  it("refuses to approve a swap someone stopped qualifying for", async () => {
    await jobAsks(fx.jobId, { certification: true });
    await holds(fx.outsider.empId, { certification: true });
    const id = await askSwap();
    await respond(db, fx, fx.outsider, id);
    await holds(fx.outsider.empId, {});

    expect(await refusal(() => resolveRequest(db, fx, id, true))).toBe(
      "Cannot approve: The other person does not qualify for the shift they would take over",
    );
    expect(await requestStatus(db, id)).toBe("pending_approval");

    await resolveRequest(db, fx, id, false);
    expect(await requestStatus(db, id)).toBe("rejected");
  });

  it("refuses to ask a teammate to cover a shift they don't qualify for", async () => {
    await writeWorked(db, fx, "published", fx.peer.empId, fx.date);
    await db.query(
      `SELECT public.write_schedule_cell_snapshot_internal(
         $1, $2, $3::date, 'published', 'absence', '{}'::bigint[], '{}'::bigint[],
         $4::bigint, NULL, NULL, NULL, FALSE, $5::bigint, NULL, $6, '{}'::boolean[])`,
      [
        fx.orgId,
        fx.outsider.empId,
        fx.date,
        fx.absenceTypeId,
        fx.focusAreaId,
        fx.superAdmin.userId,
      ],
    );
    const askCover = () =>
      createRequest(db, fx, fx.peer, { type: "pickup", targetEmpId: fx.outsider.empId });

    await jobAsks(fx.jobId, { certification: true });
    expect(await refusal(askCover)).toBe(
      "The other person does not qualify for the shift they would take over",
    );
    await holds(fx.outsider.empId, { certification: true });
    expect(await refusal(askCover)).toBeNull();
  });

  it("answers no signed-in person about someone's qualifications", async () => {
    const { rows } = await db.query<{ allowed: boolean }>(
      `SELECT has_function_privilege('authenticated',
         'public.employee_meets_job_requirements(uuid, bigint[])', 'EXECUTE') AS allowed`,
    );
    expect(rows[0]!.allowed).toBe(false);
  });
});
