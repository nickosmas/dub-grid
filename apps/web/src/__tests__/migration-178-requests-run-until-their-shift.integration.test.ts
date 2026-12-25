// @vitest-environment node

/**
 * Migration 178: a request runs until its shift starts, however far ahead it
 * was asked, and someone who claimed a shift or accepted a request can back
 * out until a manager approves. Each case runs 178 from its file inside
 * BEGIN/ROLLBACK against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
    await probe.query("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("178_requests_run_until_their_shift.sql"), "utf8");

type Member = { userId: string; empId: string; orgRole: "admin" | "super_admin" | "user" };

interface Fixture {
  orgId: string;
  approver: Member; // qa-admin, who claims and swaps
  superAdmin: Member; // approves
  peer: Member; // qa-management, the requester
  focusAreaId: number;
  dayShiftId: number;
  eveningShiftId: number;
  jobId: number;
  sickId: number;
  callOffTypeId: number;
  date: string;
  otherDate: string;
}

interface Cell {
  stateKind: string;
  shiftIds: number[];
  absenceTypeId: number | null;
}

let db: Client;

async function loadMember(orgId: string, email: string): Promise<Member> {
  const { rows } = await db.query<{ user_id: string; emp_id: string; org_role: Member["orgRole"] }>(
    `SELECT u.id AS user_id, e.id AS emp_id, m.org_role
       FROM auth.users u
       JOIN public.organization_memberships m ON m.user_id = u.id AND m.org_id = $1
       JOIN public.employees e ON e.user_id = u.id AND e.org_id = $1
      WHERE u.email = $2`,
    [orgId, email],
  );
  if (rows.length === 0) throw new Error(`${email} is not seeded on Calm Haven`);
  return { userId: rows[0].user_id, empId: rows[0].emp_id, orgRole: rows[0].org_role };
}

async function loadFixture(): Promise<Fixture> {
  const { rows: orgs } = await db.query<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  if (orgs.length === 0) throw new Error("Calm Haven is not seeded, run npm run db:reset");
  const orgId = orgs[0].id;

  const approver = await loadMember(orgId, "qa-admin@dubgrid.test");
  const superAdmin = await loadMember(orgId, "qa-super-admin@dubgrid.test");
  const peer = await loadMember(orgId, "qa-management@dubgrid.test");

  // A double shift needs two shifts of one focus area whose times never meet.
  // The seed copies qa-admin's focus areas from a co-worker, which may hold
  // one shift each, so fall back to any Calm Haven focus area with a pair.
  const { rows: pairs } = await db.query<{
    focus_area_id: number;
    day_id: number;
    evening_id: number;
    job_id: number;
  }>(
    `SELECT a.focus_area_id, a.id AS day_id, b.id AS evening_id, j.id AS job_id
       FROM public.employees e
       JOIN public.shift_categories a
         ON a.org_id = e.org_id AND a.archived_at IS NULL AND a.focus_area_id IS NOT NULL
       JOIN public.shift_categories b
         ON b.org_id = e.org_id AND b.archived_at IS NULL AND b.focus_area_id = a.focus_area_id
        AND b.id > a.id
       JOIN public.jobs j ON j.org_id = e.org_id AND j.archived_at IS NULL
      WHERE e.id = $1
        AND NOT public.work_assignment_times_overlap(
          ARRAY[a.id], ARRAY[j.id], NULL, NULL, ARRAY[b.id], ARRAY[j.id], NULL, NULL)
      ORDER BY a.focus_area_id = ANY(e.focus_area_ids) DESC, a.focus_area_id, a.id, b.id, j.id
      LIMIT 1`,
    [approver.empId],
  );
  if (pairs.length === 0) throw new Error("No Calm Haven focus area has two separate shifts");

  await db.query(
    `UPDATE public.employees
        SET focus_area_ids = array_append(array_remove(focus_area_ids, $2::bigint), $2::bigint)
      WHERE id = ANY($1::uuid[])`,
    [[approver.empId, peer.empId], pairs[0].focus_area_id],
  );

  const { rows: absences } = await db.query<{ id: number }>(
    `SELECT id FROM public.absence_types WHERE org_id = $1 AND archived_at IS NULL ORDER BY id LIMIT 2`,
    [orgId],
  );
  if (absences.length < 2) throw new Error("Two absence types must be seeded");

  return {
    orgId,
    approver,
    superAdmin,
    peer,
    focusAreaId: Number(pairs[0].focus_area_id),
    dayShiftId: Number(pairs[0].day_id),
    eveningShiftId: Number(pairs[0].evening_id),
    jobId: Number(pairs[0].job_id),
    sickId: Number(absences[0].id),
    callOffTypeId: Number(absences[1].id),
    // Far enough out that no seeded publish or request can collide.
    date: "2031-05-12",
    otherDate: "2031-05-14",
  };
}

async function asUser(member: Member, orgId: string): Promise<void> {
  await actAsAuthenticated(db, {
    sub: member.userId,
    role: "authenticated",
    org_id: orgId,
    org_role: member.orgRole,
    platform_role: "none",
  });
}

async function asSuperuser(): Promise<void> {
  await db.query(`RESET ROLE`).catch(() => undefined);
  await db.query(`RESET request.jwt.claims`).catch(() => undefined);
}

async function publishCell(
  fx: Fixture,
  empId: string,
  date: string,
  shiftIds: number[],
  absenceTypeId: number | null,
): Promise<void> {
  await db.query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::date, 'published', $4, $5::bigint[], $6::bigint[], $7::bigint,
       NULL, NULL, NULL, FALSE, $8::bigint, NULL, $9, $10::boolean[])`,
    [
      fx.orgId,
      empId,
      date,
      shiftIds.length > 0 ? "worked" : "absence",
      shiftIds,
      shiftIds.map(() => fx.jobId),
      absenceTypeId,
      fx.focusAreaId,
      fx.superAdmin.userId,
      shiftIds.map(() => false),
    ],
  );
}

async function readCell(fx: Fixture, empId: string, date: string): Promise<Cell | null> {
  const { rows } = await db.query<{
    state_kind: string | null;
    shift_ids: string[] | null;
    absence_type_id: string | null;
  }>(
    `SELECT state_kind, shift_ids, absence_type_id
       FROM public.get_schedule_cell_snapshot_payload($1, $2, $3::date, 'published')`,
    [fx.orgId, empId, date],
  );
  const row = rows[0];
  if (!row?.state_kind) return null;
  return {
    stateKind: row.state_kind,
    shiftIds: (row.shift_ids ?? []).map(Number),
    absenceTypeId: row.absence_type_id == null ? null : Number(row.absence_type_id),
  };
}

type RequestSpec =
  | { type: "calloff"; shiftId: number }
  | { type: "pickup"; shiftId: number; targetEmpId?: string }
  | { type: "swap"; shiftId: number; targetEmpId: string; targetShiftId: number };

/** The request names a shift by its 0-based place in the published cell. */
async function segmentIndex(fx: Fixture, empId: string, date: string, shiftId: number) {
  const index = (await readCell(fx, empId, date))?.shiftIds.indexOf(shiftId) ?? -1;
  return index < 0 ? null : index;
}

async function createRequest(fx: Fixture, actor: Member, spec: RequestSpec): Promise<string> {
  const requesterIndex = await segmentIndex(fx, actor.empId, fx.date, spec.shiftId);
  const targetIndex =
    spec.type === "swap"
      ? await segmentIndex(fx, spec.targetEmpId, fx.otherDate, spec.targetShiftId)
      : null;
  await asUser(actor, fx.orgId);
  try {
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.create_shift_request($1, $2::public.shift_request_type, $3, $4::date,
         $5, $6::date, gen_random_uuid(), $7, $8, $9) AS id`,
      [
        fx.orgId,
        spec.type,
        actor.empId,
        fx.date,
        spec.type === "calloff" ? null : (spec.targetEmpId ?? null),
        spec.type === "swap"
          ? fx.otherDate
          : spec.type === "pickup" && spec.targetEmpId
            ? fx.date
            : null,
        spec.type === "swap" || (spec.type === "pickup" && !spec.targetEmpId)
          ? null
          : fx.callOffTypeId,
        requesterIndex,
        targetIndex,
      ],
    );
    return rows[0].id;
  } finally {
    await asSuperuser();
  }
}

async function claim(fx: Fixture, claimer: Member, requestId: string): Promise<void> {
  await asUser(claimer, fx.orgId);
  try {
    await db.query(`SELECT public.claim_shift_request($1, $2)`, [requestId, claimer.empId]);
  } finally {
    await asSuperuser();
  }
}

async function respond(fx: Fixture, actor: Member, requestId: string): Promise<void> {
  await asUser(actor, fx.orgId);
  try {
    await db.query(`SELECT public.respond_to_shift_request($1, $2, true)`, [
      requestId,
      actor.empId,
    ]);
  } finally {
    await asSuperuser();
  }
}

async function decide(
  fx: Fixture,
  requestId: string,
  approved: boolean,
  note: string | null = null,
): Promise<void> {
  await asUser(fx.superAdmin, fx.orgId);
  try {
    await db.query(`SELECT public.resolve_shift_request($1, $2, $3)`, [requestId, approved, note]);
  } finally {
    await asSuperuser();
  }
}

async function requestRow(id: string) {
  const { rows } = await db.query<{
    status: string;
    admin_note: string | null;
    admin_user_id: string | null;
    target_emp_id: string | null;
  }>(
    `SELECT status, admin_note, admin_user_id, target_emp_id
       FROM public.shift_requests WHERE id = $1`,
    [id],
  );
  return rows[0];
}

async function steps(id: string) {
  const { rows } = await db.query<{
    kind: string;
    role: string | null;
    actor: string | null;
    target: string | null;
  }>(
    `SELECT kind, actor_role AS role, actor_user_id AS actor, target_emp_id AS target
       FROM public.shift_request_events WHERE shift_request_id = $1 ORDER BY id`,
    [id],
  );
  return rows;
}

async function leftBy(calloffId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.shift_requests WHERE parent_request_id = $1`,
    [calloffId],
  );
  return rows[0].id;
}

/** The peer works a Day and an Evening shift on the day. */
async function publishDouble(fx: Fixture): Promise<void> {
  await publishCell(fx, fx.peer.empId, fx.date, [fx.dayShiftId, fx.eveningShiftId], null);
}

async function inTransaction(body: (fx: Fixture) => Promise<void>): Promise<void> {
  await db.query("BEGIN");
  try {
    await db.query(MIGRATION);
    await body(await loadFixture());
  } finally {
    await db.query("ROLLBACK");
  }
}

async function backOut(fx: Fixture, actor: Member, requestId: string, empId = actor.empId) {
  await asUser(actor, fx.orgId);
  try {
    await db.query(`SELECT public.withdraw_shift_request_answer($1, $2)`, [requestId, empId]);
  } finally {
    await asSuperuser();
  }
}

/** The refusal, without ending the transaction the case runs in. */
async function refusal(run: () => Promise<void>): Promise<string | null> {
  await db.query("SAVEPOINT refused");
  try {
    await run();
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT refused");
    return (error as Error).message;
  }
}

async function logged(id: string): Promise<{ action: string; actor: string | null }[]> {
  const { rows } = await db.query<{ action: string; actor: string | null }>(
    `SELECT action, actor_id AS actor FROM public.audit_log
      WHERE resource_type = 'shift_request' AND resource_id = $1 ORDER BY id`,
    [id],
  );
  return rows;
}

async function expiry(id: string): Promise<number> {
  const { rows } = await db.query<{ at: Date }>(
    `SELECT expires_at AS at FROM public.shift_requests WHERE id = $1`,
    [id],
  );
  return rows[0].at.getTime();
}

/** When a shift starts on a day, or the end of that day with no shift given. */
async function moment(fx: Fixture, date: string, shiftId: number | null): Promise<number> {
  const { rows } = await db.query<{ at: Date }>(
    `SELECT CASE WHEN $3::bigint IS NULL THEN ($2::date + 1)::timestamp
                 ELSE $2::date + (SELECT start_time FROM public.shift_categories WHERE id = $3)
            END AT TIME ZONE COALESCE(timezone, 'UTC') AS at
       FROM public.organizations WHERE id = $1`,
    [fx.orgId, date, shiftId],
  );
  return rows[0].at.getTime();
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end();
});

describe.skipIf(!reachable)("178 a request runs until its shift starts", () => {
  it("lasts to the shift's start years ahead", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const id = await createRequest(fx, fx.peer, { type: "pickup", shiftId: fx.eveningShiftId });
      expect(await expiry(id)).toBe(await moment(fx, fx.date, fx.eveningShiftId));
    });
  });

  it("goes by the earlier shift of a swap", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      await publishCell(fx, fx.approver.empId, fx.otherDate, [fx.dayShiftId], null);
      const id = await createRequest(fx, fx.peer, {
        type: "swap",
        shiftId: fx.eveningShiftId,
        targetEmpId: fx.approver.empId,
        targetShiftId: fx.dayShiftId,
      });
      expect(await expiry(id)).toBe(
        Math.min(
          await moment(fx, fx.date, fx.eveningShiftId),
          await moment(fx, fx.otherDate, fx.dayShiftId),
        ),
      );
    });
  });

  it("lasts to the end of the day for a shift with no hours to go by", async () => {
    await inTransaction(async (fx) => {
      const insert = async (expires: string | null) => {
        const { rows } = await db.query<{ id: string }>(
          `INSERT INTO public.shift_requests
             (org_id, type, status, requester_emp_id, requester_shift_date, requester_state, expires_at)
           VALUES ($1, 'pickup', 'open', $2, $3::date, '{}'::jsonb, $4::timestamptz) RETURNING id`,
          [fx.orgId, fx.peer.empId, fx.date, expires],
        );
        return rows[0].id;
      };
      expect(await expiry(await insert(null))).toBe(await moment(fx, fx.date, null));
      // An expiry given outright still counts when it is sooner.
      const sooner = "2031-01-01T00:00:00.000Z";
      expect(await expiry(await insert(sooner))).toBe(Date.parse(sooner));
    });
  });

  it("extends a request still waiting, and leaves an overdue or settled one", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const ids: string[] = [];
      for (const [status, expires] of [
        ["open", "now() + INTERVAL '1 day'"],
        ["open", "now() - INTERVAL '1 hour'"],
        ["cancelled", "now() + INTERVAL '1 day'"],
      ]) {
        const { rows } = await db.query<{ id: string }>(
          `INSERT INTO public.shift_requests
             (org_id, type, status, requester_emp_id, requester_shift_date, requester_state,
              created_at, expires_at)
           VALUES ($1, 'pickup', $4::public.shift_request_status, $2, $3::date, '{}'::jsonb,
                   now() - INTERVAL '2 days', ${expires}) RETURNING id`,
          [fx.orgId, fx.peer.empId, fx.date, status],
        );
        ids.push(rows[0].id);
      }
      const before = await Promise.all(ids.map(expiry));
      await db.query(MIGRATION);
      expect(await expiry(ids[0])).toBe(await moment(fx, fx.date, null));
      expect(await expiry(ids[1])).toBe(before[1]);
      expect(await expiry(ids[2])).toBe(before[2]);
    });
  });
});

describe.skipIf(!reachable)("178 backing out of a yes", () => {
  it("puts a claimed shift back up, records who, and lets it be claimed again", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const id = await createRequest(fx, fx.peer, { type: "pickup", shiftId: fx.eveningShiftId });
      const until = await expiry(id);
      await claim(fx, fx.approver, id);
      await backOut(fx, fx.approver, id);

      expect(await requestRow(id)).toMatchObject({
        status: "open",
        target_emp_id: null,
        admin_user_id: null,
      });
      expect(await expiry(id)).toBe(until);
      expect((await steps(id)).at(-1)).toEqual({
        kind: "withdrawn",
        role: "target",
        actor: fx.approver.userId,
        target: fx.approver.empId,
      });
      expect((await logged(id)).at(-1)).toEqual({
        action: "shift_request.withdrawn",
        actor: fx.approver.userId,
      });

      await claim(fx, fx.approver, id);
      expect((await requestRow(id)).status).toBe("pending_approval");
    });
  });

  it.each(["swap", "cover"] as const)("closes a %s, and moves no shift", async (kind) => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      await publishCell(fx, fx.approver.empId, fx.otherDate, [fx.dayShiftId], null);
      if (kind === "cover") await publishCell(fx, fx.approver.empId, fx.date, [], fx.sickId);
      const id = await createRequest(
        fx,
        fx.peer,
        kind === "swap"
          ? {
              type: "swap",
              shiftId: fx.eveningShiftId,
              targetEmpId: fx.approver.empId,
              targetShiftId: fx.dayShiftId,
            }
          : { type: "pickup", shiftId: fx.eveningShiftId, targetEmpId: fx.approver.empId },
      );
      await respond(fx, fx.approver, id);
      await backOut(fx, fx.approver, id);

      expect((await requestRow(id)).status).toBe("cancelled");
      expect((await steps(id)).map((step) => step.kind)).toEqual([
        "asked",
        "accepted",
        "withdrawn",
      ]);
      expect((await logged(id)).at(-1)?.action).toBe("shift_request.withdrawn");
      expect((await readCell(fx, fx.peer.empId, fx.date))?.shiftIds).toHaveLength(2);
      expect((await readCell(fx, fx.approver.empId, fx.otherDate))?.shiftIds).toEqual([
        fx.dayShiftId,
      ]);
    });
  });

  it("still reads the asker's own cancel as a cancel", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const id = await createRequest(fx, fx.peer, { type: "pickup", shiftId: fx.eveningShiftId });
      await claim(fx, fx.approver, id);
      await asUser(fx.peer, fx.orgId);
      await db.query(`SELECT public.cancel_shift_request($1, $2, NULL)`, [id, fx.peer.empId]);
      await asSuperuser();
      expect((await steps(id)).at(-1)).toMatchObject({ kind: "canceled", role: "requester" });
    });
  });

  it("refuses anyone else, a request nobody accepted, and one already approved", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const id = await createRequest(fx, fx.peer, { type: "pickup", shiftId: fx.eveningShiftId });
      const onlyThem = /only the person who accepted/;
      expect(await refusal(() => backOut(fx, fx.approver, id))).toMatch(onlyThem);

      await claim(fx, fx.approver, id);
      expect(await refusal(() => backOut(fx, fx.peer, id))).toMatch(onlyThem);
      // Not even someone who manages requests, on the claimer's behalf.
      expect(await refusal(() => backOut(fx, fx.superAdmin, id, fx.approver.empId))).toMatch(
        onlyThem,
      );

      await decide(fx, id, true);
      expect(await refusal(() => backOut(fx, fx.approver, id))).toMatch(/not pending approval/);
    });
  });
});
