// @vitest-environment node

/**
 * Migration 177: a request's answer touches only the shift it is about, and a
 * declined claim is recorded and leaves nothing private behind. Each case runs
 * 177 from its file inside BEGIN/ROLLBACK against the seeded local database.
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

const MIGRATION = readFileSync(migrationPath("177_request_answers_touch_one_shift.sql"), "utf8");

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
    volunteered: boolean;
  }>(
    `SELECT status, admin_note, admin_user_id, target_emp_id, volunteered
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

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.skipIf(!reachable)("177 a request's answer touches only its shift", () => {
  it("keeps the request about the day's other shift when one shift is called off", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const calloff = await createRequest(fx, fx.peer, { type: "calloff", shiftId: fx.dayShiftId });
      // Another path (a manager's, or one made before) can leave both waiting.
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state)
         SELECT org_id, 'pickup', 'open', requester_emp_id, requester_shift_date,
           jsonb_set(requester_state, '{segments,0,shiftId}', to_jsonb($2::bigint))
         FROM public.shift_requests WHERE id = $1
         RETURNING id`,
        [calloff, fx.eveningShiftId],
      );
      await decide(fx, calloff, true);
      expect((await requestRow(rows[0].id)).status).toBe("open");
      expect((await requestRow(await leftBy(calloff))).status).toBe("open");
    });
  });

  it("keeps the offer of one shift when the day's other shift is swapped away", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      await publishCell(fx, fx.approver.empId, fx.otherDate, [fx.dayShiftId], null);
      const offer = await createRequest(fx, fx.peer, {
        type: "pickup",
        shiftId: fx.eveningShiftId,
      });
      const swap = await createRequest(fx, fx.peer, {
        type: "swap",
        shiftId: fx.dayShiftId,
        targetEmpId: fx.approver.empId,
        targetShiftId: fx.dayShiftId,
      });
      await respond(fx, fx.approver, swap);
      if ((await requestRow(swap)).status !== "approved") await decide(fx, swap, true);
      expect((await requestRow(offer)).status).toBe("open");
    });
  });

  it("still cancels another request about the shift that moved, with no one named", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const offer = await createRequest(fx, fx.peer, { type: "pickup", shiftId: fx.dayShiftId });
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state, absence_type_id)
         SELECT org_id, 'calloff', 'pending_approval', requester_emp_id, requester_shift_date, requester_state, $2
         FROM public.shift_requests WHERE id = $1
         RETURNING id`,
        [offer, fx.callOffTypeId],
      );
      await decide(fx, rows[0].id, true);
      expect((await requestRow(offer)).status).toBe("cancelled");
      expect((await steps(offer)).at(-1)).toMatchObject({
        kind: "canceled",
        role: null,
        actor: null,
      });
    });
  });

  it("lets someone call off the day's other shift, and keeps the open shift the first left", async () => {
    await inTransaction(async (fx) => {
      await publishDouble(fx);
      const first = await createRequest(fx, fx.peer, { type: "calloff", shiftId: fx.dayShiftId });
      await decide(fx, first, true);
      const second = await createRequest(fx, fx.peer, {
        type: "calloff",
        shiftId: fx.eveningShiftId,
      });
      await decide(fx, second, true);
      expect((await requestRow(await leftBy(first))).status).toBe("open");
      expect((await requestRow(await leftBy(second))).status).toBe("open");
    });
  });

  it("records a declined claim, names each claimer, and clears the private note", async () => {
    await inTransaction(async (fx) => {
      await publishCell(fx, fx.peer.empId, fx.date, [fx.dayShiftId], null);
      const offer = await createRequest(fx, fx.peer, { type: "pickup", shiftId: fx.dayShiftId });
      await claim(fx, fx.approver, offer);
      await decide(fx, offer, false, "Too many hours this week");

      expect(await requestRow(offer)).toMatchObject({
        status: "open",
        admin_note: null,
        admin_user_id: null,
        target_emp_id: null,
      });
      expect((await steps(offer)).map(({ kind, target }) => [kind, target])).toEqual([
        ["asked", null],
        ["accepted", fx.approver.empId],
        ["claim_declined", fx.approver.empId],
      ]);
      const { rows } = await db.query<{ details: Record<string, unknown> }>(
        `SELECT details FROM public.audit_log
          WHERE resource_id = $1 AND action = 'shift_request.resolved'`,
        [offer],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].details).toMatchObject({
        approved: false,
        claim: true,
        target_emp_id: fx.approver.empId,
        managerNote: "Too many hours this week",
      });
    });
  });

  it("marks a pickup that asked for an open shift, and keeps it marked once canceled", async () => {
    await inTransaction(async (fx) => {
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state)
         VALUES ($1, 'pickup', 'pending_approval', $2, $3::date,
           '{"kind":"worked","segments":[],"absenceTypeId":null}'::jsonb)
         RETURNING id`,
        [fx.orgId, fx.peer.empId, fx.date],
      );
      await db.query(`UPDATE public.shift_requests SET status = 'cancelled' WHERE id = $1`, [
        rows[0].id,
      ]);
      expect((await requestRow(rows[0].id)).volunteered).toBe(true);

      await publishCell(fx, fx.peer.empId, fx.date, [fx.dayShiftId], null);
      const offer = await createRequest(fx, fx.peer, { type: "pickup", shiftId: fx.dayShiftId });
      expect((await requestRow(offer)).volunteered).toBe(false);
    });
  });
});
