// @vitest-environment node

/**
 * Migrations 033, 034, 065 and 069 (audit findings F-04, F-05, F-06, F-21, F-100, F-109): rules the routes enforce
 * now hold at the row level too. Every case runs inside BEGIN/ROLLBACK on
 * the seeded local database and simulates the caller the way PostgREST
 * does, so it is the policies and grants that answer, not the routes.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { actAsAuthenticated } from "./helpers/simulated-jwt";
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
    await probe.query("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

type Member = { userId: string; email: string; orgRole: "admin" | "super_admin" | "user" };

interface Fixture {
  orgId: string;
  admin: Member;
  superAdmin: Member;
  member: Member;
}

let db: Client;

async function loadMember(orgId: string, email: string): Promise<Member> {
  const { rows } = await db.query<{ id: string; org_role: Member["orgRole"] }>(
    `SELECT u.id, m.org_role
       FROM auth.users u
       JOIN public.organization_memberships m ON m.user_id = u.id AND m.org_id = $1
      WHERE u.email = $2`,
    [orgId, email],
  );
  if (rows.length === 0) throw new Error(`${email} is not seeded on Calm Haven`);
  return { userId: rows[0].id, email, orgRole: rows[0].org_role };
}

async function loadFixture(): Promise<Fixture> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  if (rows.length === 0) throw new Error("Calm Haven is not seeded, run npm run db:reset");
  const orgId = rows[0].id;
  return {
    orgId,
    admin: await loadMember(orgId, "qa-admin@dubgrid.test"),
    superAdmin: await loadMember(orgId, "qa-super-admin@dubgrid.test"),
    member: await loadMember(orgId, "qa-regular@dubgrid.test"),
  };
}

async function asUser(
  member: Member,
  orgId: string,
  claims: Record<string, unknown> = {},
): Promise<void> {
  await actAsAuthenticated(db, {
    sub: member.userId,
    role: "authenticated",
    org_id: orgId,
    org_role: member.orgRole,
    platform_role: "none",
    ...claims,
  });
}

async function asSuperuser(): Promise<void> {
  await db.query(`RESET ROLE`).catch(() => undefined);
  await db.query(`RESET request.jwt.claims`).catch(() => undefined);
}

/** Runs a statement expected to raise without aborting the outer transaction. */
async function expectRaise(run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  await db.query("SAVEPOINT expected_failure");
  try {
    await expect(run()).rejects.toThrow(pattern);
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT expected_failure");
    await asSuperuser();
  }
}

async function insertInvitation(
  fx: Fixture,
  inviter: Member,
  role: Member["orgRole"],
  email: string,
): Promise<string> {
  const { rows } = await db.query<{ token: string }>(
    `INSERT INTO public.invitations (org_id, invited_by, email, role_to_assign, first_name, last_name)
     VALUES ($1, $2, $3, $4, 'Invited', 'Person') RETURNING token`,
    [fx.orgId, inviter.userId, email, role],
  );
  return rows[0].token;
}

/** Makes the regular QA member a stranger to Calm Haven so they can accept an invitation. */
async function detachMember(fx: Fixture): Promise<void> {
  await db.query(`DELETE FROM public.organization_memberships WHERE user_id = $1 AND org_id = $2`, [
    fx.member.userId,
    fx.orgId,
  ]);
  // Acceptance creates a fresh staff row for the invitee, so the seeded one
  // must give up both the account link and the email it would collide on.
  await db.query(
    `UPDATE public.employees SET user_id = NULL, email = '' WHERE user_id = $1 AND org_id = $2`,
    [fx.member.userId, fx.orgId],
  );
  await db.query(`UPDATE public.profiles SET org_id = NULL WHERE id = $1`, [fx.member.userId]);
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("invitation role ceiling (F-04, live DB)", () => {
  // The row policy's ceiling (F-04) used to decide who could insert directly.
  // Since 049 no signed-in caller writes the table at all: invitations are
  // created by send_invitation, whose tier check has its own live tests.
  it("refuses every direct invitation insert, whatever the caller's tier (049)", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();

      await expectRaise(async () => {
        await asUser(fx.admin, fx.orgId);
        await insertInvitation(fx, fx.admin, "super_admin", "ceiling@example.test");
      }, /permission denied/);

      await expectRaise(async () => {
        await asUser(fx.admin, fx.orgId);
        await insertInvitation(fx, fx.admin, "admin", "peer@example.test");
      }, /permission denied/);

      await expectRaise(async () => {
        await asUser(fx.superAdmin, fx.orgId);
        await insertInvitation(fx, fx.superAdmin, "super_admin", "owner@example.test");
      }, /permission denied/);

      const { rows } = await db.query(
        `SELECT email FROM public.invitations WHERE org_id = $1 AND email LIKE '%@example.test'`,
        [fx.orgId],
      );
      expect(rows).toEqual([]);
    } finally {
      await db.query("ROLLBACK");
    }
  });

  it("will not honour a super-admin invitation whose inviter has since been demoted", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      const token = await insertInvitation(fx, fx.superAdmin, "super_admin", fx.member.email);
      await detachMember(fx);
      await db.query(`SELECT set_config('app.allow_role_change', 'true', true)`);
      await db.query(
        `UPDATE public.organization_memberships SET org_role = 'admin'
          WHERE user_id = $1 AND org_id = $2`,
        [fx.superAdmin.userId, fx.orgId],
      );

      await expectRaise(async () => {
        await asUser({ ...fx.member, orgRole: "user" }, fx.orgId);
        await db.query(`SELECT public.accept_invitation($1)`, [token]);
      }, /INVITATION_INVALID/);

      const { rows } = await db.query(
        `SELECT 1 FROM public.organization_memberships WHERE user_id = $1 AND org_id = $2`,
        [fx.member.userId, fx.orgId],
      );
      expect(rows).toHaveLength(0);
    } finally {
      await db.query("ROLLBACK");
    }
  });

  it("still grants a super-admin invitation while the inviter holds the tier", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      const token = await insertInvitation(fx, fx.superAdmin, "super_admin", fx.member.email);
      await detachMember(fx);

      await asUser({ ...fx.member, orgRole: "user" }, fx.orgId);
      await db.query(`SELECT public.accept_invitation($1)`, [token]);
      await asSuperuser();

      const { rows } = await db.query<{ org_role: string }>(
        `SELECT org_role FROM public.organization_memberships WHERE user_id = $1 AND org_id = $2`,
        [fx.member.userId, fx.orgId],
      );
      expect(rows.map((row) => row.org_role)).toEqual(["super_admin"]);
    } finally {
      await db.query("ROLLBACK");
    }
  });
});

describe.runIf(reachable)("profile lifecycle columns (F-05, live DB)", () => {
  it("lets a people manager neither rename a colleague's account nor touch its controls", async () => {
    await db.query("BEGIN");
    try {
      // Applied inside the rolled-back transaction, so the shared local
      // database needn't have it yet.
      await db.query(readFileSync(migrationPath("153_shared_person_account_name.sql"), "utf8"));
      const fx = await loadFixture();

      await asUser(fx.admin, fx.orgId);
      const renamed = await db.query(
        `UPDATE public.profiles SET first_name = 'Renamed', updated_at = now()
          WHERE id = $1 AND org_id = $2 RETURNING first_name`,
        [fx.member.userId, fx.orgId],
      );
      await asSuperuser();
      // Renames go through the server, which keeps a shared person's account
      // name theirs (153, F-209); a manager's own token renames nothing.
      expect(renamed.rows).toEqual([]);

      for (const column of ["deactivated_at", "terminated_at", "scheduled_deletion_at"]) {
        await expectRaise(async () => {
          await asUser(fx.admin, fx.orgId);
          await db.query(`UPDATE public.profiles SET ${column} = now() WHERE id = $1`, [
            fx.member.userId,
          ]);
        }, /permission denied for table profiles/);
      }
      // Consent is recorded by the terms route through the service role;
      // a member forging a colleague's (or their own) acceptance is refused.
      for (const who of [fx.admin, fx.member]) {
        await expectRaise(async () => {
          await asUser(who, fx.orgId);
          await db.query(
            `UPDATE public.profiles SET terms_accepted_at = now(), terms_version = 'forged'
              WHERE id = $1`,
            [fx.member.userId],
          );
        }, /permission denied for table profiles/);
      }
      await expectRaise(async () => {
        await asUser(fx.superAdmin, fx.orgId);
        await db.query(`UPDATE public.profiles SET platform_role = 'gridmaster' WHERE id = $1`, [
          fx.member.userId,
        ]);
      }, /permission denied for table profiles/);

      const { rows } = await db.query<{ deactivated_at: string | null; platform_role: string }>(
        `SELECT deactivated_at, platform_role FROM public.profiles WHERE id = $1`,
        [fx.member.userId],
      );
      expect(rows[0]).toEqual({ deactivated_at: null, platform_role: "none" });
    } finally {
      await db.query("ROLLBACK");
    }
  });

  it("shows a regular member their own profile, never a colleague's account (133)", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      // Signing the account in elsewhere moves its profile; an Admin reads only their own organization's.
      await db.query(`UPDATE public.profiles SET org_id = $1 WHERE id = $2`, [
        fx.orgId,
        fx.member.userId,
      ]);

      await asUser(fx.member, fx.orgId);
      const colleague = await db.query(
        `SELECT last_sign_in_at, deactivated_at FROM public.profiles WHERE id = $1`,
        [fx.admin.userId],
      );
      const own = await db.query(`SELECT id FROM public.profiles WHERE id = $1`, [
        fx.member.userId,
      ]);
      await asSuperuser();
      expect(colleague.rows).toEqual([]);
      expect(own.rows).toEqual([{ id: fx.member.userId }]);

      await asUser(fx.admin, fx.orgId);
      const managed = await db.query(`SELECT id FROM public.profiles WHERE id = $1`, [
        fx.member.userId,
      ]);
      await asSuperuser();
      expect(managed.rows).toEqual([{ id: fx.member.userId }]);
    } finally {
      await db.query("ROLLBACK");
    }
  });

  it("keeps the platform paths that own those columns working", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      // The gridmaster routes write through the service role.
      await db.query(`SET LOCAL ROLE service_role`);
      const { rows } = await db.query<{ deactivated_at: string }>(
        `UPDATE public.profiles SET deactivated_at = now(), deactivated_by = $2
          WHERE id = $1 RETURNING deactivated_at`,
        [fx.member.userId, fx.superAdmin.userId],
      );
      expect(rows[0].deactivated_at).not.toBeNull();
      // The terms route records acceptance the same way.
      const { rows: accepted } = await db.query<{ terms_version: string }>(
        `UPDATE public.profiles SET terms_accepted_at = now(), terms_version = 'live-test'
          WHERE id = $1 RETURNING terms_version`,
        [fx.member.userId],
      );
      expect(accepted).toEqual([{ terms_version: "live-test" }]);
    } finally {
      await db.query("ROLLBACK");
    }
  });
});

describe.runIf(reachable)("an enrolled member must answer the challenge (live DB)", () => {
  it("withholds the organization's rows until the second factor is verified", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      const colleagues = async (claims: Record<string, unknown>) => {
        await asUser(fx.member, fx.orgId, claims);
        const { rows } = await db.query<{ count: string }>(
          `SELECT count(*) FROM public.employees WHERE org_id = $1`,
          [fx.orgId],
        );
        await asSuperuser();
        return Number(rows[0].count);
      };

      expect(await colleagues({})).toBeGreaterThan(0);
      expect(await colleagues({ mfa_enrolled: true, aal: "aal1" })).toBe(0);
      expect(await colleagues({ mfa_enrolled: true, aal: "aal2" })).toBeGreaterThan(0);
    } finally {
      await db.query("ROLLBACK");
    }
  });
});

describe.runIf(reachable)("session rows are server-owned (F-06, live DB)", () => {
  it("lets a member read their own sessions but never write one", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      await db.query(`SET LOCAL ROLE service_role`);
      const { rows: seeded } = await db.query<{ id: string }>(
        `INSERT INTO public.user_sessions (user_id, org_id, supabase_session_id, platform)
         VALUES ($1, $2, gen_random_uuid(), 'web') RETURNING id`,
        [fx.member.userId, fx.orgId],
      );
      await asSuperuser();

      await asUser(fx.member, fx.orgId);
      const { rows: mine } = await db.query<{ id: string }>(
        `SELECT id FROM public.user_sessions WHERE user_id = $1`,
        [fx.member.userId],
      );
      expect(mine.map((row) => row.id)).toContain(seeded[0].id);
      const { rows: others } = await db.query(
        `SELECT id FROM public.user_sessions WHERE user_id = $1`,
        [fx.admin.userId],
      );
      expect(others).toHaveLength(0);
      await asSuperuser();

      // The revoked-session replay: a client recreating its own row.
      await expectRaise(async () => {
        await asUser(fx.member, fx.orgId);
        await db.query(
          `INSERT INTO public.user_sessions (user_id, org_id, supabase_session_id, platform)
           VALUES ($1, $2, gen_random_uuid(), 'web')`,
          [fx.member.userId, fx.orgId],
        );
      }, /row-level security/);
      // No delete policy exists, so the statement matches nothing rather
      // than raising; the row must still be there afterwards.
      await asUser(fx.member, fx.orgId);
      const deleted = await db.query(`DELETE FROM public.user_sessions WHERE id = $1`, [
        seeded[0].id,
      ]);
      expect(deleted.rowCount).toBe(0);
      await asSuperuser();
      const { rowCount: stillThere } = await db.query(
        `SELECT 1 FROM public.user_sessions WHERE id = $1`,
        [seeded[0].id],
      );
      expect(stillThere).toBe(1);
    } finally {
      await db.query("ROLLBACK");
    }
  });
});

describe.runIf(reachable)("staff records are server-written (F-100, live DB)", () => {
  async function superAdminStaffRow(fx: Fixture): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      `SELECT id FROM public.employees WHERE user_id = $1 AND org_id = $2`,
      [fx.superAdmin.userId, fx.orgId],
    );
    if (rows.length === 0) throw new Error("the QA Super Admin has no staff record on Calm Haven");
    return rows[0].id;
  }

  it("refuses an Admin who can manage staff any direct write to a staff record", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      const staffId = await superAdminStaffRow(fx);
      // The permission the old policies asked for, so only the grant stands in the way.
      await db.query(
        `UPDATE public.organization_memberships
            SET admin_permissions = COALESCE(admin_permissions, '{}'::jsonb) || '{"canManageEmployees": true}'::jsonb
          WHERE user_id = $1 AND org_id = $2`,
        [fx.admin.userId, fx.orgId],
      );

      await expectRaise(async () => {
        await asUser(fx.admin, fx.orgId);
        await db.query(`UPDATE public.employees SET status = 'removed' WHERE id = $1`, [staffId]);
      }, /permission denied for table employees/);
      await expectRaise(async () => {
        await asUser(fx.admin, fx.orgId);
        await db.query(`DELETE FROM public.employees WHERE id = $1`, [staffId]);
      }, /permission denied for table employees/);
      await expectRaise(async () => {
        await asUser(fx.superAdmin, fx.orgId);
        await db.query(`UPDATE public.employees SET first_name = first_name WHERE id = $1`, [
          staffId,
        ]);
      }, /permission denied for table employees/);

      const { rows } = await db.query<{ status: string }>(
        `SELECT status FROM public.employees WHERE id = $1`,
        [staffId],
      );
      expect(rows[0].status).toBe("active");
    } finally {
      await db.query("ROLLBACK");
    }
  });

  it("keeps the service-role routes writing staff records", async () => {
    await db.query("BEGIN");
    try {
      const fx = await loadFixture();
      const staffId = await superAdminStaffRow(fx);
      await db.query(`SET LOCAL ROLE service_role`);
      const { rows } = await db.query<{ status: string }>(
        `UPDATE public.employees SET status = 'inactive' WHERE id = $1 RETURNING status`,
        [staffId],
      );
      expect(rows).toEqual([{ status: "inactive" }]);
    } finally {
      await db.query("ROLLBACK");
    }
  });

  it("stays closed to an Admin even if a broad table grant returns (F-109)", async () => {
    await db.query("BEGIN");
    try {
      // Dropping a policy takes this lock anyway; taking it before any other
      // means a parallel suite waits rather than deadlocks.
      await db.query("LOCK TABLE public.employees IN ACCESS EXCLUSIVE MODE");
      await db.query(
        readFileSync(migrationPath("069_employees_admin_write_policies_dropped.sql"), "utf8"),
      );
      const { rows: privileges } = await db.query<{ privilege: string; held: boolean }>(
        `SELECT privilege, has_table_privilege('authenticated', 'public.employees', privilege) AS held
           FROM unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'MAINTAIN']) AS privilege`,
      );
      expect(privileges.filter((row) => row.held)).toEqual([]);

      const { rows: writePolicies } = await db.query<{ polname: string }>(
        `SELECT polname FROM pg_policy
          WHERE polrelid = 'public.employees'::regclass AND polpermissive AND polcmd <> 'r'
          ORDER BY polname`,
      );
      expect(writePolicies.map((row) => row.polname)).toEqual(["gridmaster_all_employees"]);

      const fx = await loadFixture();
      const { rows: staff } = await db.query<{ id: string }>(
        `SELECT id FROM public.employees WHERE user_id = $1 AND org_id = $2`,
        [fx.superAdmin.userId, fx.orgId],
      );
      await db.query(
        `UPDATE public.organization_memberships
            SET admin_permissions = COALESCE(admin_permissions, '{}'::jsonb) || '{"canManageEmployees": true}'::jsonb
          WHERE user_id = $1 AND org_id = $2`,
        [fx.admin.userId, fx.orgId],
      );
      // As 004 once did: with the privilege back, no policy lets an Admin write.
      await db.query(`GRANT UPDATE, DELETE ON public.employees TO authenticated`);
      await asUser(fx.admin, fx.orgId);
      const updated = await db.query(
        `UPDATE public.employees SET status = 'removed' WHERE id = $1`,
        [staff[0].id],
      );
      const deleted = await db.query(`DELETE FROM public.employees WHERE id = $1`, [staff[0].id]);
      await asSuperuser();

      expect(updated.rowCount).toBe(0);
      expect(deleted.rowCount).toBe(0);
    } finally {
      await db.query("ROLLBACK");
      await asSuperuser();
    }
  });
});
