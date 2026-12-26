// @vitest-environment node

/**
 * Migration 180: a team role never becomes Gridmaster authority, only the
 * Owner gives one out, and a team account is in no organization. Runs on the
 * seeded local database inside a transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const MIGRATION = readFileSync(
  path.resolve(__dirname, "../../../../supabase/migrations/180_platform_team_roles.sql"),
  "utf8",
);
const STAFF_EMAIL = "qa-regular@dubgrid.test";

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
let db: Client;
let owner: string;
let staff: string;
let superAdmin: string;
let transactionStart = 0;

async function userId(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
    email,
  ]);
  if (rows.length === 0) throw new Error("Local QA fixtures missing; run npm run db:reset");
  return rows[0]!.id;
}

/** Runs a statement as a signed-in caller: its rows, or its error message. */
async function as(sub: string, sql: string, params: unknown[] = [], ageSeconds = 10) {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify(
        simulatedTokenClaims({
          role: "authenticated",
          sub,
          aal: "aal1",
          amr: [{ method: "password", timestamp: transactionStart - ageSeconds }],
        }),
      ),
    ]);
    await db.query("SET LOCAL ROLE authenticated");
    const { rows } = await db.query(sql, params);
    await db.query("RESET ROLE");
    await db.query("RELEASE SAVEPOINT attempt");
    return { rows, error: null };
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return { rows: [], error: (error as Error).message };
  }
}

const assign = (sub: string, role: string, ageSeconds?: number) =>
  as(sub, `SELECT public.assign_platform_role($1, $2)`, [STAFF_EMAIL, role], ageSeconds);

async function leaveOrganizations(id: string) {
  await db.query(
    `UPDATE public.organization_memberships SET archived_at = now() WHERE user_id = $1`,
    [id],
  );
}

async function mintClaims(id: string): Promise<Record<string, unknown>> {
  await db.query(`DELETE FROM public.jwt_refresh_locks WHERE user_id = $1`, [id]);
  const { rows } = await db.query<{ event: { claims: Record<string, unknown> } }>(
    `SELECT public.custom_access_token_hook(
       jsonb_build_object('user_id', $1::text, 'claims', '{}'::jsonb)) AS event`,
    [id],
  );
  return rows[0]!.event.claims;
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  owner = await userId("qa-gridmaster@dubgrid.test");
  staff = await userId(STAFF_EMAIL);
  superAdmin = await userId("qa-super-admin@dubgrid.test");
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("platform team roles (180, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    const { rows } = await db.query<{ at: string; applied: boolean }>(
      `SELECT floor(extract(epoch FROM now()))::bigint AS at,
              to_regclass('public.platform_role_assignments') IS NOT NULL AS applied`,
    );
    transactionStart = Number(rows[0]!.at);
    if (!rows[0]!.applied) await db.query(MIGRATION);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("lets only the Owner, recently signed in, give out a role", async () => {
    await leaveOrganizations(staff);
    expect((await assign(superAdmin, "support")).error).toBe("Unauthorized");
    expect((await assign(staff, "security")).error).toBe("Unauthorized");
    expect((await assign(owner, "support", 400)).error).toBe("STEP_UP_REQUIRED");
    expect((await assign(owner, "support")).error).toBeNull();
  });

  it("keeps one active role, with the earlier one as history", async () => {
    await leaveOrganizations(staff);
    await assign(owner, "support");
    await assign(owner, "billing");
    const { rows } = await db.query(
      `SELECT role::text, revoked_at IS NULL AS active FROM public.platform_role_assignments
        WHERE user_id = $1 ORDER BY active`,
      [staff],
    );
    expect(rows).toEqual([
      { role: "support", active: false },
      { role: "billing", active: true },
    ]);
  });

  it("keeps team accounts and organizations apart, both ways", async () => {
    expect((await assign(owner, "support")).error).toBe("TEAM_ACCOUNT_IN_ORGANIZATION");
    await leaveOrganizations(staff);
    await assign(owner, "support");
    await expect(
      db.query(`UPDATE public.organization_memberships SET archived_at = NULL WHERE user_id = $1`, [
        staff,
      ]),
    ).rejects.toThrow("TEAM_ACCOUNT_IN_ORGANIZATION");
  });

  it("gives a team account no direct reach into the database", async () => {
    await leaveOrganizations(staff);
    await assign(owner, "security");
    const isGridmaster = await as(staff, `SELECT public.is_gridmaster() AS yes`);
    expect(isGridmaster.rows).toEqual([{ yes: false }]);
    for (const table of ["organizations", "employees", "audit_log", "schedule_cells"]) {
      const { rows, error } = await as(staff, `SELECT count(*)::int AS n FROM public.${table}`);
      expect(error ?? rows).toEqual([{ n: 0 }]);
    }
    expect((await as(staff, `SELECT * FROM public.platform_role_assignments`)).error).toContain(
      "permission denied",
    );
  });

  it("names the role in the token, never as platform_role, and leaves others alone", async () => {
    const before = await mintClaims(staff);
    expect(before.org_id).toBeTruthy();
    expect(before).not.toHaveProperty("platform_staff_role");

    await leaveOrganizations(staff);
    await assign(owner, "engineering");
    const during = await mintClaims(staff);
    expect(during).toMatchObject({ platform_role: "none", platform_staff_role: "engineering" });
    expect(during).not.toHaveProperty("org_id");

    await as(owner, `SELECT public.revoke_platform_role($1)`, [staff]);
    expect(await mintClaims(staff)).not.toHaveProperty("platform_staff_role");
  });

  it("ends a team role when its holder becomes the Owner", async () => {
    await leaveOrganizations(staff);
    await assign(owner, "support");
    await db.query(
      `UPDATE public.profiles SET platform_role = 'gridmaster', org_id = NULL WHERE id = $1`,
      [staff],
    );
    const { rows } = await db.query(
      `SELECT 1 FROM public.platform_role_assignments WHERE user_id = $1 AND revoked_at IS NULL`,
      [staff],
    );
    expect(rows).toHaveLength(0);
  });
});
