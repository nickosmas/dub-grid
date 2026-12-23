// @vitest-environment node

/**
 * Migration 176: a test sandbox carries its owner's own access, and any member
 * may have one. Each case runs 176 from its file inside BEGIN/ROLLBACK against
 * the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
    const { rows } = await probe.query<{ present: boolean }>(
      `SELECT to_regproc('public.is_own_sandbox_org') IS NOT NULL AS present`,
    );
    return rows[0]?.present === true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
const MIGRATION = readFileSync(migrationPath("176_sandbox_own_access.sql"), "utf8");
const SESSION_ID = "17601760-1760-4176-8176-176017601760";
const OTHER_SESSION_ID = "17601760-1760-4176-8176-176017601761";
const FAR_DATE = "2199-01-07";

let db: Client;
let orgId: string;
let otherOrgId: string;
let member: string;
let sandbox: string;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (rows.length === 0) throw new Error(`No row for: ${sql}`);
  return Object.values(rows[0] as Record<string, T>)[0]!;
}

/** Runs as the member in one session, then hands the connection back. */
async function asMember<T>(
  work: () => Promise<T>,
  claims: { org_id?: string; session_id?: string } = {},
): Promise<T> {
  await actAsAuthenticated(db, {
    sub: member,
    role: "authenticated",
    org_id: orgId,
    session_id: SESSION_ID,
    ...claims,
  });
  try {
    return await work();
  } finally {
    await db.query("RESET ROLE");
  }
}

const owns = () => one<boolean>(`SELECT public.is_own_sandbox_org($1)`, [sandbox]);
/** Internal to the RPCs, so only they may call it: the caller's claims stay, the role doesn't. */
const may = async (permission: string) => {
  await db.query("RESET ROLE");
  return one<boolean>(`SELECT public.check_admin_permission_for_org($1, $2)`, [
    permission,
    sandbox,
  ]);
};

async function refusal(sql: string, params: unknown[]): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(sql, params);
    return null;
  } catch (error) {
    return (error as Error).message;
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
  }
}

async function setRole(role: string, permissions: Record<string, boolean> | null = null) {
  await db.query(
    `ALTER TABLE public.organization_memberships DISABLE TRIGGER trg_guard_org_role_change`,
  );
  await db.query(
    `UPDATE public.organization_memberships
        SET org_role = $3::public.org_role, admin_permissions = $4::jsonb
      WHERE user_id = $1 AND org_id = $2`,
    [member, orgId, role, permissions && JSON.stringify(permissions)],
  );
}

describe.skipIf(!reachable)("a test sandbox carries its owner's own access", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    const { rows } = await db.query<{ org_id: string; user_id: string; other_org_id: string }>(
      `SELECT m.org_id, m.user_id,
              (SELECT id FROM public.organizations
                WHERE workspace_kind = 'real' AND id <> m.org_id ORDER BY id LIMIT 1) AS other_org_id
         FROM public.organization_memberships m
         JOIN public.organizations o ON o.id = m.org_id AND o.workspace_kind = 'real'
          AND o.archived_at IS NULL AND o.suspended_at IS NULL
         JOIN public.employees e ON e.org_id = m.org_id AND e.user_id = m.user_id
          AND e.status = 'active' AND e.suspended_at IS NULL
         JOIN public.profiles p ON p.id = m.user_id
          AND p.platform_role <> 'gridmaster' AND p.deactivated_at IS NULL
        WHERE m.org_role = 'user' AND m.archived_at IS NULL
        ORDER BY m.org_id, m.user_id LIMIT 1`,
    );
    if (!rows[0]) throw new Error("Local fixtures missing; run npm run db:reset");
    ({ org_id: orgId, user_id: member, other_org_id: otherOrgId } = rows[0]);
  });

  afterAll(async () => {
    await db.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    for (const session of [SESSION_ID, OTHER_SESSION_ID]) {
      await db.query(
        `INSERT INTO public.user_sessions (user_id, supabase_session_id, refresh_token_hash)
         VALUES ($1, $2::uuid, $2::uuid::text)`,
        [member, session],
      );
    }
    sandbox = await one<string>(
      `INSERT INTO public.organizations
         (name, slug, workspace_kind, sandbox_owner_user_id, sandbox_owner_session_id, sandbox_source_org_id)
       VALUES ('Sandbox', 'sandbox-own-access', 'sandbox', $1, $2, $3)
       RETURNING id`,
      [member, SESSION_ID, orgId],
    );
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("opens to a regular user, who gains nothing by being in it", async () => {
    await asMember(async () => {
      expect(await owns()).toBe(true);
      expect(
        await refusal(
          `SELECT * FROM public.import_previous_schedule($1, $2::DATE, $2::DATE, $2::DATE + 7, $2::DATE + 7)`,
          [sandbox, FAR_DATE],
        ),
      ).toMatch(/missing canEditShifts permission/);
      expect(await may("canPublishSchedule")).toBe(false);
    });
  });

  it("gives an Admin the permissions they hold and no others", async () => {
    await setRole("admin", { canEditShifts: true, canPublishSchedule: false });

    await asMember(async () => {
      expect(await owns()).toBe(true);
      expect(await may("canEditShifts")).toBe(true);
      expect(await may("canPublishSchedule")).toBe(false);
    });
  });

  it("gives a Super Admin everything", async () => {
    await setRole("super_admin");

    await asMember(async () => {
      expect(await may("canEditShifts")).toBe(true);
      expect(await may("canPublishSchedule")).toBe(true);
    });
  });

  it("gives a Gridmaster everything in their own sandbox, without a membership", async () => {
    await db.query(`ALTER TABLE public.profiles DISABLE TRIGGER USER`);
    await db.query(
      `UPDATE public.profiles SET platform_role = 'gridmaster', org_id = NULL WHERE id = $1`,
      [member],
    );

    await actAsAuthenticated(db, {
      sub: member,
      role: "authenticated",
      platform_role: "gridmaster",
      session_id: SESSION_ID,
      mfa_enrolled: true,
      aal: "aal2",
    });
    expect(await owns()).toBe(true);
    expect(await may("canEditShifts")).toBe(true);
    await db.query("RESET ROLE");
  });

  it("stays shut to another session, and to a session in another organization", async () => {
    await setRole("super_admin");

    await asMember(
      async () => {
        expect(await owns()).toBe(false);
        expect(await may("canEditShifts")).toBe(false);
      },
      { session_id: OTHER_SESSION_ID },
    );
    await asMember(
      async () => {
        expect(await owns()).toBe(false);
        expect(await may("canEditShifts")).toBe(false);
      },
      { org_id: otherOrgId },
    );
  });

  it("closes once they're suspended in, or leave, the organization it was copied from", async () => {
    await db.query("SAVEPOINT live");
    await db.query(
      `UPDATE public.employees SET suspended_at = now() WHERE user_id = $1 AND org_id = $2`,
      [member, orgId],
    );
    expect(await asMember(owns)).toBe(false);

    await db.query("ROLLBACK TO SAVEPOINT live");
    await db.query(
      `UPDATE public.organization_memberships SET archived_at = now()
        WHERE user_id = $1 AND org_id = $2`,
      [member, orgId],
    );
    expect(await asMember(owns)).toBe(false);
  });
});
