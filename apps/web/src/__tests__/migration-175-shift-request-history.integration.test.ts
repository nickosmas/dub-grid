// @vitest-environment node

/**
 * Migration 175: every step a request takes is recorded, with who took it and
 * when. Each case runs 175 from its file inside BEGIN/ROLLBACK against the
 * seeded local database.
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

const MIGRATION = readFileSync(migrationPath("175_shift_request_history.sql"), "utf8");

type Fixture = {
  orgId: string;
  requesterId: string;
  requesterUser: string;
  targetId: string;
  targetUser: string;
  managerUser: string;
  state: unknown;
};
let db: Client;
let fx: Fixture;

type Event = { kind: string; role: string | null; actor: string | null; at: number };

async function events(id: string): Promise<Event[]> {
  const { rows } = await db.query<{
    kind: string;
    role: string | null;
    actor: string | null;
    at: Date;
  }>(
    `SELECT kind, actor_role AS role, actor_user_id AS actor, at
       FROM public.shift_request_events WHERE shift_request_id = $1 ORDER BY at, id`,
    [id],
  );
  return rows.map((row) => ({ ...row, at: row.at.getTime() }));
}

type AuditRow = { action: string; actor: string | null; details: Record<string, unknown> };

async function audit(id: string): Promise<AuditRow[]> {
  const { rows } = await db.query<AuditRow>(
    `SELECT action, actor_id AS actor, details
       FROM public.audit_log
      WHERE resource_type = 'shift_request' AND resource_id = $1
      ORDER BY created_at, id`,
    [id],
  );
  return rows;
}

const actions = async (id: string) => (await audit(id)).map(({ action, actor }) => [action, actor]);

/** Acts as this user, as a request's own RPC sees auth.uid(). */
async function actAs(userId: string | null): Promise<void> {
  await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
    userId ? JSON.stringify({ sub: userId, role: "authenticated" }) : "",
  ]);
}

async function swap(): Promise<string> {
  // Any two people must be able to swap here; 209 refuses one whose role or
  // certification the job doesn't take.
  await db.query(
    `UPDATE public.jobs SET eligible_role_ids = '{}', required_certification_ids = '{}'
      WHERE org_id = $1
        AND id IN (SELECT (segment->>'jobId')::bigint
                     FROM jsonb_array_elements($2::jsonb->'segments') segment)`,
    [fx.orgId, JSON.stringify(fx.state)],
  );
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO public.shift_requests
       (org_id, type, status, requester_emp_id, requester_shift_date, requester_state,
        target_emp_id, target_shift_date, target_state)
     VALUES ($1, 'swap', 'open', $2, current_date + 30, $3::jsonb, $4, current_date + 31, $3::jsonb)
     RETURNING id`,
    [fx.orgId, fx.requesterId, JSON.stringify(fx.state), fx.targetId],
  );
  return rows[0].id;
}

async function setStatus(id: string, status: string, admin: string | null = null): Promise<void> {
  await db.query(
    `UPDATE public.shift_requests
        SET status = $2::public.shift_request_status,
            admin_user_id = COALESCE($3::uuid, admin_user_id),
            resolved_at = CASE
              WHEN $2::text IN ('approved', 'rejected', 'cancelled') THEN now()
              ELSE resolved_at
            END
      WHERE id = $1`,
    [id, status, admin],
  );
}

/**
 * The database as it stood before 175, inside the test's transaction: the
 * local stack and CI may already have applied it.
 */
async function before175(): Promise<void> {
  await db.query("ROLLBACK");
  await db.query("BEGIN");
  await db.query("DROP TRIGGER IF EXISTS trg_record_shift_request_event ON public.shift_requests");
  await db.query(`
    CREATE OR REPLACE FUNCTION public.shift_request_expired_at()
    RETURNS TRIGGER LANGUAGE PLPGSQL SET search_path = 'public' AS $$
    BEGIN
      IF NEW.status = 'expired' AND NEW.resolved_at IS NULL THEN
        NEW.resolved_at := LEAST(NEW.expires_at, now());
      END IF;
      RETURN NEW;
    END;
    $$`);
}

describe.skipIf(!reachable)("175 every step a request takes is recorded", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    const { rows } = await db.query<Fixture>(
      // A seeded pickup gives the organization and a shift's state; the people
      // are any three with accounts, since the seed's requesters may have none.
      `SELECT r.org_id AS "orgId", requester.id AS "requesterId", requester.user_id AS "requesterUser",
              target.id AS "targetId", target.user_id AS "targetUser", manager.user_id AS "managerUser",
              r.requester_state AS state
         FROM (
           SELECT r.org_id, r.requester_state
             FROM public.shift_requests r
             JOIN public.organizations o ON o.id = r.org_id
            WHERE o.slug = 'calmhaven' AND r.type = 'pickup'
            ORDER BY r.created_at LIMIT 1
         ) r
         JOIN LATERAL (
           SELECT id, user_id FROM public.employees
            WHERE org_id = r.org_id AND user_id IS NOT NULL AND status = 'active'
            ORDER BY id LIMIT 1
         ) requester ON true
         JOIN LATERAL (
           SELECT id, user_id FROM public.employees
            WHERE org_id = r.org_id AND user_id IS NOT NULL AND status = 'active' AND id <> requester.id
            ORDER BY id LIMIT 1
         ) target ON true
         JOIN LATERAL (
           SELECT user_id FROM public.organization_memberships
            WHERE org_id = r.org_id AND org_role IN ('admin', 'super_admin')
              AND user_id NOT IN (requester.user_id, target.user_id)
            ORDER BY user_id LIMIT 1
         ) manager ON true`,
    );
    if (!rows[0])
      throw new Error(
        "Calm Haven needs a seeded pickup and three people with accounts. Run npm run db:reset",
      );
    fx = rows[0];
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("records who asked, when a teammate accepted, and who approved", async () => {
    await actAs(fx.requesterUser);
    const id = await swap();
    await actAs(fx.targetUser);
    await setStatus(id, "pending_approval");
    await actAs(fx.managerUser);
    await setStatus(id, "approved", fx.managerUser);

    expect((await events(id)).map(({ kind, role, actor }) => [kind, role, actor])).toEqual([
      ["asked", "requester", fx.requesterUser],
      ["accepted", "target", fx.targetUser],
      ["approved", "manager", fx.managerUser],
    ]);
  });

  it("tells a teammate's no from a manager's", async () => {
    await actAs(fx.requesterUser);
    const declined = await swap();
    await actAs(fx.targetUser);
    await setStatus(declined, "rejected");

    await actAs(fx.requesterUser);
    const rejected = await swap();
    await actAs(fx.managerUser);
    await setStatus(rejected, "rejected", fx.managerUser);

    expect((await events(declined)).at(-1)).toMatchObject({ kind: "declined", role: "target" });
    expect((await events(rejected)).at(-1)).toMatchObject({
      kind: "rejected",
      role: "manager",
      actor: fx.managerUser,
    });
  });

  it("dates an expiry when it lapsed, with nobody acting", async () => {
    await actAs(fx.requesterUser);
    const id = await swap();
    const { rows } = await db.query<{ expires: Date }>(
      `UPDATE public.shift_requests
          SET created_at = now() - interval '3 days', expires_at = now() - interval '5 hours'
        WHERE id = $1 RETURNING expires_at AS expires`,
      [id],
    );
    await actAs(null);
    await setStatus(id, "expired");

    // The test moves its creation back after "asked" was written, so find the expiry by kind.
    expect((await events(id)).find((event) => event.kind === "expired")).toEqual({
      kind: "expired",
      role: null,
      actor: null,
      at: rows[0].expires.getTime(),
    });
  });

  it("records an approval by the one who asked as theirs", async () => {
    await actAs(fx.requesterUser);
    const id = await swap();
    await setStatus(id, "approved", fx.requesterUser);

    expect((await events(id)).map(({ kind, role, actor }) => [kind, role, actor])).toEqual([
      ["asked", "requester", fx.requesterUser],
      ["approved", "requester", fx.requesterUser],
    ]);
  });

  it("dates an expiry at its deadline even when the sweep stamps its own run", async () => {
    await actAs(fx.requesterUser);
    const id = await swap();
    const { rows } = await db.query<{ expires: Date }>(
      `UPDATE public.shift_requests
          SET created_at = now() - interval '3 days', expires_at = now() - interval '5 hours'
        WHERE id = $1 RETURNING expires_at AS expires`,
      [id],
    );
    await actAs(null);
    await db.query(
      `UPDATE public.shift_requests SET status = 'expired', resolved_at = now() WHERE id = $1`,
      [id],
    );

    expect((await events(id)).find((event) => event.kind === "expired")?.at).toBe(
      rows[0].expires.getTime(),
    );
    const request = await db.query<{ resolved: Date }>(
      "SELECT resolved_at AS resolved FROM public.shift_requests WHERE id = $1",
      [id],
    );
    expect(request.rows[0].resolved.getTime()).toBe(rows[0].expires.getTime());
  });

  it("dates an expiry already stored after its deadline at the deadline", async () => {
    await before175();
    await actAs(fx.requesterUser);
    const id = await swap();
    const { rows } = await db.query<{ expires: Date }>(
      `UPDATE public.shift_requests
          SET status = 'expired', created_at = now() - interval '10 days',
              expires_at = now() - interval '6 days', resolved_at = now() - interval '1 day'
        WHERE id = $1 RETURNING expires_at AS expires`,
      [id],
    );
    await db.query(MIGRATION);
    const request = await db.query<{ resolved: Date }>(
      "SELECT resolved_at AS resolved FROM public.shift_requests WHERE id = $1",
      [id],
    );
    expect(request.rows[0].resolved.getTime()).toBe(rows[0].expires.getTime());
  });

  it("records nothing when a request changes without changing its status", async () => {
    await actAs(fx.requesterUser);
    const id = await swap();
    await db.query("UPDATE public.shift_requests SET admin_note = 'x' WHERE id = $1", [id]);
    expect((await events(id)).map((event) => event.kind)).toEqual(["asked"]);
  });

  it("gives requests already there when they were asked and how they ended", async () => {
    await before175();
    await actAs(fx.requesterUser);
    const approved = await swap();
    const waiting = await swap();
    const selfApproved = await swap();
    await setStatus(approved, "approved", fx.managerUser);
    await setStatus(waiting, "pending_approval");
    await setStatus(selfApproved, "approved", fx.requesterUser);

    await db.query(MIGRATION);

    expect((await events(selfApproved)).at(-1)).toMatchObject({
      kind: "approved",
      role: "requester",
    });

    expect((await events(approved)).map(({ kind, role }) => [kind, role])).toEqual([
      ["asked", "requester"],
      ["approved", "manager"],
    ]);
    // When it was accepted was never kept, so it isn't made up.
    expect((await events(waiting)).map((event) => event.kind)).toEqual(["asked"]);
  });

  describe("the activity log", () => {
    it("logs each step of a swap under the one who took it, naming the request", async () => {
      await actAs(fx.requesterUser);
      const id = await swap();
      await actAs(fx.targetUser);
      await setStatus(id, "pending_approval");
      await actAs(fx.managerUser);
      await db.query("UPDATE public.shift_requests SET admin_note = 'Thanks' WHERE id = $1", [id]);
      await setStatus(id, "approved", fx.managerUser);

      const rows = await audit(id);
      expect(rows.map(({ action, actor }) => [action, actor])).toEqual([
        ["shift_request.created", fx.requesterUser],
        ["shift_request.responded", fx.targetUser],
        ["shift_request.resolved", fx.managerUser],
      ]);
      expect(rows[1].details).toMatchObject({ type: "swap", accept: true });
      expect(rows[2].details).toMatchObject({
        approved: true,
        automatic: false,
        managerNote: "Thanks",
        status: "approved",
      });
      expect(rows[0].details.first_name).toEqual(expect.any(String));
      expect(rows[0].details.target_name).toEqual(expect.any(String));
      expect(rows[0].details.shift_date).toEqual(expect.any(String));
    });

    it("logs a teammate's no and a manager's no apart", async () => {
      await actAs(fx.requesterUser);
      const declined = await swap();
      await actAs(fx.targetUser);
      await setStatus(declined, "rejected");
      await actAs(fx.requesterUser);
      const rejected = await swap();
      await actAs(fx.managerUser);
      await setStatus(rejected, "rejected", fx.managerUser);

      expect((await audit(declined)).at(-1)).toMatchObject({
        action: "shift_request.responded",
        actor: fx.targetUser,
        details: { accept: false },
      });
      expect((await audit(rejected)).at(-1)).toMatchObject({
        action: "shift_request.resolved",
        actor: fx.managerUser,
        details: { approved: false },
      });
    });

    it("logs an expiry with nobody acting, however the sweep runs", async () => {
      await actAs(fx.requesterUser);
      const id = await swap();
      await actAs(null);
      await db.query(
        `UPDATE public.shift_requests SET status = 'expired', resolved_at = now() WHERE id = $1`,
        [id],
      );
      expect(await actions(id)).toEqual([
        ["shift_request.created", fx.requesterUser],
        ["shift_request.expired", null],
      ]);
    });

    it("logs an approval made as it was asked as automatic, keeping its reason apart", async () => {
      await actAs(fx.requesterUser);
      const id = await swap();
      await db.query(
        `UPDATE public.shift_requests
            SET status = 'approved', admin_user_id = $2, resolved_at = now(),
                admin_note = 'Auto-approved: Ada can approve shift requests'
          WHERE id = $1`,
        [id, fx.requesterUser],
      );
      const resolved = (await audit(id)).at(-1);
      expect(resolved).toMatchObject({
        action: "shift_request.resolved",
        actor: fx.requesterUser,
        details: {
          approved: true,
          automatic: true,
          reason: "Auto-approved: Ada can approve shift requests",
        },
      });
      expect(resolved?.details).not.toHaveProperty("managerNote");
    });

    it("logs a cancel the database made by itself with no actor", async () => {
      await actAs(fx.requesterUser);
      const id = await swap();
      // Inside a manager's approval of another request, as 117 and 135 cancel.
      await actAs(fx.managerUser);
      await db.query(
        `UPDATE public.shift_requests
            SET status = 'cancelled', resolved_at = now(),
                admin_note = 'Auto-cancelled: shift was called off'
          WHERE id = $1`,
        [id],
      );
      expect((await audit(id)).at(-1)).toMatchObject({
        action: "shift_request.canceled",
        actor: null,
        details: { reason: "Auto-cancelled: shift was called off" },
      });

      await actAs(fx.requesterUser);
      const own = await swap();
      await setStatus(own, "cancelled");
      expect((await actions(own)).at(-1)).toEqual(["shift_request.canceled", fx.requesterUser]);
    });

    it("logs a claim of an offered shift and an open shift's volunteer", async () => {
      await actAs(fx.requesterUser);
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state)
         VALUES ($1, 'pickup', 'open', $2, current_date + 30, $3::jsonb)
         RETURNING id`,
        [fx.orgId, fx.requesterId, JSON.stringify(fx.state)],
      );
      const offered = rows[0].id;
      await actAs(fx.targetUser);
      await db.query(
        `UPDATE public.shift_requests
            SET target_emp_id = $2, target_shift_date = requester_shift_date,
                status = 'pending_approval'
          WHERE id = $1`,
        [offered, fx.targetId],
      );
      expect(await actions(offered)).toEqual([
        ["shift_request.created", fx.requesterUser],
        ["shift_request.claimed", fx.targetUser],
      ]);
      expect((await audit(offered))[0].details).toMatchObject({ open_shift: false });

      await actAs(fx.targetUser);
      const volunteer = await db.query<{ id: string }>(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state)
         VALUES ($1, 'pickup', 'pending_approval', $2, current_date + 32, $3::jsonb)
         RETURNING id`,
        [fx.orgId, fx.targetId, JSON.stringify(fx.state)],
      );
      expect(
        (await audit(volunteer.rows[0].id)).map((row) => [row.action, row.details.open_shift]),
      ).toEqual([["shift_request.created", true]]);
    });

    it("logs nothing for an edit that keeps the status, or for requests from before", async () => {
      await actAs(fx.requesterUser);
      const id = await swap();
      await db.query("UPDATE public.shift_requests SET admin_note = 'x' WHERE id = $1", [id]);
      expect(await actions(id)).toEqual([["shift_request.created", fx.requesterUser]]);

      await before175();
      await actAs(fx.requesterUser);
      const before = await swap();
      await setStatus(before, "approved", fx.managerUser);
      await db.query(MIGRATION);
      expect(await audit(before)).toEqual([]);
    });
  });
});
