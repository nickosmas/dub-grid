// @vitest-environment node

/**
 * Migration 181: the server may read and change for a team role that holds the
 * work, while the same person's own token is refused. Runs on the seeded local
 * database inside a transaction that is rolled back.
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
const migration = (name: string) =>
  readFileSync(path.resolve(__dirname, "../../../../supabase/migrations", name), "utf8");
const STAFF_EMAIL = "qa-admin@dubgrid.test";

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
let regular: string;
let orgId: string;
let transactionStart = 0;

async function userId(email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
    email,
  ]);
  if (rows.length === 0) throw new Error("Local QA fixtures missing; run npm run db:reset");
  return rows[0]!.id;
}

/** Runs a statement as a signed-in caller: its rows, or its error message. */
async function as(sub: string | "server", sql: string, params: unknown[] = []) {
  const server = sub === "server";
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify(
        server
          ? { role: "service_role" }
          : simulatedTokenClaims({
              role: "authenticated",
              sub,
              aal: "aal1",
              amr: [{ method: "password", timestamp: transactionStart - 10 }],
            }),
      ),
    ]);
    await db.query(`SET LOCAL ROLE ${server ? "service_role" : "authenticated"}`);
    const { rows } = await db.query(sql, params);
    await db.query("RESET ROLE");
    await db.query("RELEASE SAVEPOINT attempt");
    return { rows, error: null };
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return { rows: [], error: (error as Error).message };
  }
}

async function giveRole(role: string) {
  await db.query(
    `UPDATE public.organization_memberships SET archived_at = now() WHERE user_id = $1`,
    [staff],
  );
  const { error } = await as(owner, `SELECT public.assign_platform_role($1, $2)`, [
    STAFF_EMAIL,
    role,
  ]);
  expect(error).toBeNull();
}

const changeRole = (caller: string | "server", changedBy: string, key: string) =>
  as(
    caller,
    `SELECT public.change_user_role(
       p_target_user_id := $1, p_new_role := 'admin', p_changed_by_id := $2,
       p_idempotency_key := $3, p_org_id := $4)`,
    [regular, changedBy, key, orgId],
  );

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  owner = await userId("qa-gridmaster@dubgrid.test");
  staff = await userId(STAFF_EMAIL);
  regular = await userId("qa-regular@dubgrid.test");
  const { rows } = await db.query<{ org_id: string }>(
    `SELECT org_id FROM public.organization_memberships
      WHERE user_id = $1 AND archived_at IS NULL ORDER BY org_id LIMIT 1`,
    [regular],
  );
  orgId = rows[0]!.org_id;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("platform team access (181, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    const { rows } = await db.query<{ at: string; roles: boolean; access: boolean }>(
      `SELECT floor(extract(epoch FROM now()))::bigint AS at,
              to_regclass('public.platform_role_assignments') IS NOT NULL AS roles,
              to_regprocedure('public.caller_is_platform_backend()') IS NOT NULL AS access`,
    );
    transactionStart = Number(rows[0]!.at);
    if (!rows[0]!.roles) await db.query(migration("180_platform_team_roles.sql"));
    if (!rows[0]!.access) await db.query(migration("181_platform_team_access.sql"));
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it.each([
    "SELECT * FROM public.get_tenant_stats()",
    "SELECT * FROM public.get_all_users_with_profiles()",
    "SELECT * FROM public.get_gridmaster_accounts()",
    "SELECT * FROM public.get_impersonation_history(10, 0)",
  ])("answers the server and the Owner, never a team member's own token: %s", async (sql) => {
    await giveRole("security");
    expect((await as("server", sql)).error).toBeNull();
    expect((await as(owner, sql)).error).toBeNull();
    expect((await as(staff, sql)).error).toMatch(/unauthorized/i);
    expect((await as(regular, sql)).error).toMatch(/unauthorized/i);
  });

  it("keeps team accounts off the list of people", async () => {
    const listed = async () =>
      (await as("server", "SELECT id FROM public.get_all_users_with_profiles()")).rows.map(
        (row: { id: string }) => row.id,
      );
    expect(await listed()).toContain(staff);
    await giveRole("support");
    expect(await listed()).not.toContain(staff);
  });

  it("changes access for Security through the server only", async () => {
    await giveRole("security");
    expect((await changeRole(staff, staff, "own-token")).error).not.toBeNull();
    expect((await changeRole("server", staff, "server")).error).toBeNull();
    const { rows } = await db.query(
      `SELECT org_role::text FROM public.organization_memberships
        WHERE user_id = $1 AND org_id = $2`,
      [regular, orgId],
    );
    expect(rows).toEqual([{ org_role: "admin" }]);
  });

  it.each(["support", "operations", "billing", "engineering"])(
    "refuses an access change by %s, whatever route asks",
    async (role) => {
      await giveRole(role);
      expect((await changeRole("server", staff, `refused-${role}`)).error).not.toBeNull();
    },
  );

  it("refuses the server when it names someone outside the team", async () => {
    expect((await changeRole("server", staff, "no-role")).error).not.toBeNull();
  });
});
