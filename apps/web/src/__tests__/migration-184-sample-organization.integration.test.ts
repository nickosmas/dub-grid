// @vitest-environment node

/**
 * Migration 184: a DubGrid team member may be in one organization, their own
 * sample, and it answers for nothing but itself.
 *
 * Runs inside BEGIN/ROLLBACK. Skipped when the local Postgres is unreachable
 * (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { DB_URL } from "./helpers/local-supabase-auth";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";
import { migrationPath } from "./helpers/sql-inventory";

async function connect(): Promise<Client | null> {
  const client = new Client({ connectionString: DB_URL });
  try {
    await client.connect();
    return client;
  } catch {
    await client.end().catch(() => undefined);
    return null;
  }
}

const db = await connect();

describe.runIf(db)("the sample organization (184, live DB)", () => {
  const ids = { member: "", sample: "", real: "", purged: "", signIn: "" };

  beforeAll(async () => {
    await db!.query("BEGIN");
    const { rows } = await db!.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_name = 'organizations' AND column_name = 'sandbox_is_sample'`,
    );
    if (rows.length === 0) {
      await db!.query(readFileSync(migrationPath("184_sample_organization.sql"), "utf8"));
    }
  });
  afterAll(async () => {
    await db!.query("ROLLBACK");
    await db!.end();
  });

  beforeEach(async () => {
    await db!.query("SAVEPOINT fixture");
    for (const key of Object.keys(ids) as Array<keyof typeof ids>) ids[key] = randomUUID();
    await db!.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [
      ids.member,
      `${ids.member}@example.test`,
    ]);
    await db!.query(`INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING`, [
      ids.member,
    ]);
    await db!.query(
      `INSERT INTO public.user_sessions (user_id, supabase_session_id) VALUES ($1, $2)`,
      [ids.member, ids.signIn],
    );
    await db!.query(
      `INSERT INTO public.platform_role_assignments (user_id, role) VALUES ($1, 'support')`,
      [ids.member],
    );
    await addSandbox(ids.sample, true);
    await db!.query(`INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Real', $2)`, [
      ids.real,
      `real-${ids.real.slice(0, 8)}`,
    ]);
  });
  afterEach(async () => {
    await db!.query("ROLLBACK TO SAVEPOINT fixture");
  });

  const addSandbox = (id: string, isSample: boolean) =>
    db!.query(
      `INSERT INTO public.organizations (id, name, slug, workspace_kind, sandbox_owner_user_id,
         sandbox_owner_session_id, sandbox_is_sample)
       VALUES ($1, 'Sample', $2, 'sandbox', $3, $4, $5)`,
      [id, `sandbox-${id.slice(0, 8)}`, ids.member, ids.signIn, isSample],
    );

  const join = (orgId: string) =>
    attempt(
      `INSERT INTO public.organization_memberships (user_id, org_id, org_role)
       VALUES ($1, $2, 'super_admin')`,
      [ids.member, orgId],
    );

  async function attempt(sql: string, values: unknown[]): Promise<string | null> {
    await db!.query("SAVEPOINT attempt");
    try {
      await db!.query(sql, values);
      return null;
    } catch (error) {
      await db!.query("ROLLBACK TO SAVEPOINT attempt");
      return (error as Error).message;
    }
  }

  /** Whether the member, signed in, is the Super Admin of an organization. */
  async function runs(orgId: string, sessionId = ids.signIn): Promise<boolean> {
    await db!.query("SAVEPOINT caller");
    // Claims without the authenticated role: these are helpers only other
    // functions may call.
    await db!.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify(
        simulatedTokenClaims({
          sub: ids.member,
          role: "authenticated",
          session_id: sessionId,
          platform_role: "none",
          platform_staff_role: "support",
        }),
      ),
    ]);
    const { rows } = await db!.query<{ is: boolean; may: boolean; own: boolean }>(
      `SELECT public.caller_is_super_admin_for_org($1) AS is,
              public.check_admin_permission_for_org('canEditShifts', $1) AS may,
              public.is_own_sandbox_org($1) AS own`,
      [orgId],
    );
    await db!.query("ROLLBACK TO SAVEPOINT caller");
    const { is, may, own } = rows[0]!;
    expect(may).toBe(is);
    expect(own).toBe(is);
    return is;
  }

  it("lets a team member into their own sample and no other organization", async () => {
    expect(await join(ids.sample)).toBeNull();
    expect(await join(ids.real)).toContain("TEAM_ACCOUNT_IN_ORGANIZATION");
    const other = randomUUID();
    await db!.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [
      other,
      `${other}@example.test`,
    ]);
    await db!.query(`UPDATE public.organizations SET sandbox_owner_user_id = $1 WHERE id = $2`, [
      other,
      ids.sample,
    ]);
    await db!.query(`DELETE FROM public.organization_memberships WHERE org_id = $1`, [ids.sample]);
    expect(await join(ids.sample)).toContain("TEAM_ACCOUNT_IN_ORGANIZATION");
  });

  it("makes them its Super Admin, and nothing anywhere else", async () => {
    await join(ids.sample);
    expect(await runs(ids.sample)).toBe(true);
    expect(await runs(ids.real)).toBe(false);
    expect(await runs(ids.sample, randomUUID())).toBe(false);
  });

  it("never becomes the organization their sign-in names", async () => {
    await join(ids.sample);
    const { rows } = await db!.query<{ event: { claims: Record<string, unknown> } }>(
      `SELECT public.custom_access_token_hook(jsonb_build_object(
         'user_id', $1::text, 'claims', jsonb_build_object('session_id', $2::text))) AS event`,
      [ids.member, ids.signIn],
    );
    const { claims } = rows[0]!.event;
    expect(claims.platform_staff_role).toBe("support");
    expect(claims.org_id ?? null).toBeNull();
  });

  it("lets the Owner's address on their own row in their own sample, and nowhere else", async () => {
    await db!.query(`DELETE FROM public.platform_role_assignments WHERE user_id = $1`, [
      ids.member,
    ]);
    await db!.query(`SET LOCAL session_replication_role = replica`);
    await db!.query(`UPDATE public.profiles SET platform_role = 'gridmaster' WHERE id = $1`, [
      ids.member,
    ]);
    await db!.query(`SET LOCAL session_replication_role = origin`);
    const addStaff = (orgId: string, userId: string | null) =>
      attempt(
        `INSERT INTO public.employees (org_id, first_name, last_name, email, user_id, seniority)
         VALUES ($1, 'Olive', 'Owner', $2, $3, 1)`,
        [orgId, `${ids.member}@example.test`, userId],
      );
    expect(await addStaff(ids.real, null)).toContain("employee_email_belongs_to_gridmaster");
    expect(await addStaff(ids.real, ids.member)).toContain("employee_email_belongs_to_gridmaster");
    expect(await addStaff(ids.sample, null)).toContain("employee_email_belongs_to_gridmaster");
    expect(await addStaff(ids.sample, ids.member)).toBeNull();
  });

  it("shuts a role that has no sample out of it", async () => {
    await db!.query(
      `UPDATE public.platform_role_assignments SET role = 'billing' WHERE user_id = $1`,
      [ids.member],
    );
    expect(await runs(ids.sample)).toBe(false);
  });

  it("keeps a customer's sandbox whose organization is gone closed", async () => {
    await db!.query(`DELETE FROM public.organizations WHERE id = $1`, [ids.sample]);
    await addSandbox(ids.purged, false);
    expect(await runs(ids.purged)).toBe(false);
  });

  it("deletes the sample when the role ends", async () => {
    await join(ids.sample);
    await db!.query(
      `UPDATE public.platform_role_assignments SET revoked_at = now() WHERE user_id = $1`,
      [ids.member],
    );
    const { rows } = await db!.query(`SELECT 1 FROM public.organizations WHERE id = $1`, [
      ids.sample,
    ]);
    expect(rows).toEqual([]);
  });

  it("is only ever a sandbox with an owner and no source", async () => {
    expect(
      await attempt(`UPDATE public.organizations SET sandbox_is_sample = true WHERE id = $1`, [
        ids.real,
      ]),
    ).toContain("organizations_sample_is_an_owned_sandbox");
    expect(
      await attempt(`UPDATE public.organizations SET sandbox_source_org_id = $1 WHERE id = $2`, [
        ids.real,
        ids.sample,
      ]),
    ).toContain("organizations_sample_is_an_owned_sandbox");
  });
});
