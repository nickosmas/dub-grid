// @vitest-environment node

/**
 * Migration 207: nobody decides their own request, a yes is final, and whoever
 * is asked answers rather than cancels. Runs inside BEGIN/ROLLBACK against the
 * seeded local database, applying 207 from its file when it isn't there yet.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";
import {
  asSuperuser,
  asUser,
  createRequest,
  loadRequestFixture,
  requestStatus,
  respond,
  writeWorked,
  type Member,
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
    await probe.query("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
const MIGRATION = readFileSync(migrationPath("207_requests_decided_by_others.sql"), "utf8");

let db: Client;

async function inTransaction(body: (fx: RequestFixture) => Promise<void>): Promise<void> {
  await db.query("BEGIN");
  try {
    const { rows } = await db.query<{ exists: boolean }>(
      `SELECT to_regprocedure('public.refuse_deciding_own_shift_request(uuid,text)') IS NOT NULL
         AS exists`,
    );
    if (!rows[0].exists) await db.query(MIGRATION);
    const fx = await loadRequestFixture(db);
    // The fixture moves the others here; the super admin works in these tests too.
    await db.query(
      `UPDATE public.employees
          SET focus_area_ids = array_append(array_remove(focus_area_ids, $2::bigint), $2::bigint)
        WHERE id = $1`,
      [fx.superAdmin.empId, fx.focusAreaId],
    );
    await db.query(`UPDATE public.organizations SET requests_need_approval = TRUE WHERE id = $1`, [
      fx.orgId,
    ]);
    await body(fx);
  } finally {
    await db.query("ROLLBACK");
  }
}

/** Runs as the member; the refusal's message, or null when it went through. */
async function attempt(
  fx: RequestFixture,
  member: Member,
  sql: string,
  params: unknown[],
): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  await asUser(db, member, fx.orgId);
  try {
    await db.query(sql, params);
    await asSuperuser(db);
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    await asSuperuser(db);
    return (error as Error).message;
  }
}

const RESOLVE = `SELECT public.resolve_shift_request($1, $2, NULL)`;
const CANCEL = `SELECT public.cancel_shift_request($1, $2, NULL)`;

/** Made a manager while a request of theirs waits. */
async function promote(fx: RequestFixture, member: Member): Promise<Member> {
  await db.query(`SELECT set_config('app.allow_role_change', 'true', true)`);
  await db.query(
    `UPDATE public.organization_memberships SET org_role = 'super_admin'
      WHERE org_id = $1 AND user_id = $2`,
    [fx.orgId, member.userId],
  );
  return { ...member, orgRole: "super_admin" };
}

async function swapBetween(fx: RequestFixture, requester: Member, target: Member): Promise<string> {
  await writeWorked(db, fx, "published", requester.empId, fx.date);
  await writeWorked(db, fx, "published", target.empId, fx.otherDate);
  return createRequest(db, fx, requester, { type: "swap", targetEmpId: target.empId });
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end();
});

describe.skipIf(!reachable)("207 requests decided by others", () => {
  it("refuses the person who asked either answer, and lets another manager give it", async () => {
    await inTransaction(async (fx) => {
      const id = await swapBetween(fx, fx.outsider, fx.peer);
      await respond(db, fx, fx.peer, id);
      expect(await requestStatus(db, id)).toBe("pending_approval");
      const promoted = await promote(fx, fx.outsider);
      for (const approved of [true, false]) {
        expect(await attempt(fx, promoted, RESOLVE, [id, approved])).toBe(
          "You can't answer your own request.",
        );
      }
      expect(await attempt(fx, fx.superAdmin, RESOLVE, [id, true])).toBeNull();
      expect(await requestStatus(db, id)).toBe("approved");
    });
  });

  it("lets a manager who accepted approve it, never decline it", async () => {
    await inTransaction(async (fx) => {
      const id = await swapBetween(fx, fx.outsider, fx.peer);
      await respond(db, fx, fx.peer, id);
      const accepted = await promote(fx, fx.peer);
      expect(await attempt(fx, accepted, RESOLVE, [id, false])).toBe(
        "You already said yes to this request.",
      );
      expect(await attempt(fx, accepted, RESOLVE, [id, true])).toBeNull();
      expect(await requestStatus(db, id)).toBe("approved");
    });
  });

  it("lets the person who asked, or another manager, cancel, but not whoever was asked", async () => {
    await inTransaction(async (fx) => {
      const id = await swapBetween(fx, fx.outsider, fx.superAdmin);
      expect(await attempt(fx, fx.superAdmin, CANCEL, [id, fx.outsider.empId])).toBe(
        "Only the person who asked can cancel this request.",
      );
      expect(await requestStatus(db, id)).toBe("open");
      await db.query("SAVEPOINT before_manager");
      expect(await attempt(fx, fx.approver, CANCEL, [id, fx.outsider.empId])).toBeNull();
      expect(await requestStatus(db, id)).toBe("cancelled");
      await db.query("ROLLBACK TO SAVEPOINT before_manager");
      expect(await attempt(fx, fx.outsider, CANCEL, [id, fx.outsider.empId])).toBeNull();
      expect(await requestStatus(db, id)).toBe("cancelled");
    });
  });

  it("lets whoever called off decide a claim on the shift it left", async () => {
    await inTransaction(async (fx) => {
      await writeWorked(db, fx, "published", fx.superAdmin.empId, fx.date);
      const callOff = await createRequest(db, fx, fx.superAdmin, { type: "calloff" });
      if ((await requestStatus(db, callOff)) === "pending_approval") {
        expect(await attempt(fx, fx.approver, RESOLVE, [callOff, true])).toBeNull();
      }
      const { rows } = await db.query<{ id: string }>(
        `SELECT id FROM public.shift_requests WHERE parent_request_id = $1 AND type = 'pickup'`,
        [callOff],
      );
      expect(
        await attempt(fx, fx.outsider, `SELECT public.claim_shift_request($1, $2)`, [
          rows[0].id,
          fx.outsider.empId,
        ]),
      ).toBeNull();
      expect(await requestStatus(db, rows[0].id)).toBe("pending_approval");
      expect(await attempt(fx, fx.superAdmin, CANCEL, [rows[0].id, fx.superAdmin.empId])).toBe(
        "You called off this shift, so you can't cancel its open shift.",
      );
      expect(await attempt(fx, fx.superAdmin, RESOLVE, [rows[0].id, false])).toBeNull();
      expect(await requestStatus(db, rows[0].id)).toBe("open");
    });
  });

  it("says nothing about a request to a session in another organization", async () => {
    await inTransaction(async (fx) => {
      const id = await swapBetween(fx, fx.superAdmin, fx.peer);
      await db.query("SAVEPOINT elsewhere");
      await asUser(db, fx.superAdmin, randomUUID());
      await expect(db.query(RESOLVE, [id, false])).rejects.toThrow("Request not found.");
      await db.query("ROLLBACK TO SAVEPOINT elsewhere");
      await asSuperuser(db);
    });
  });

  it("can be applied again", async () => {
    await inTransaction(async () => {
      await expect(db.query(MIGRATION)).resolves.toBeDefined();
    });
  });

  it("keeps the check itself out of reach", async () => {
    await inTransaction(async (fx) => {
      expect(
        await attempt(
          fx,
          fx.superAdmin,
          `SELECT public.refuse_deciding_own_shift_request($1, 'approve')`,
          [fx.approver.empId],
        ),
      ).toContain("permission denied");
    });
  });
});
