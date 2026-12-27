// @vitest-environment node

/**
 * Migration 190: Owners and Administrators live in platform_leads. Sign-in and
 * every rule read it there, only the server can see it, and nothing but the
 * team functions changes it. Rolled back. Skipped without a local Postgres.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";
import { makePlatformLeads } from "./helpers/platform-leads";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const db = new Client({ connectionString: DB_URL });
const ready = await db
  .connect()
  .then(() => true)
  .catch(() => false);

const NEW_ACCOUNT = "platform-leads@dubgrid.test";
let owner: string;
let person: string;

async function attempt(role: string, sql: string, params: unknown[] = []) {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(`SET LOCAL ROLE ${role}`);
    const { rows } = await db.query(sql, params);
    await db.query("RESET ROLE");
    await db.query("RELEASE SAVEPOINT attempt");
    return { rows, error: null };
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return { rows: [], error: (error as Error).message };
  }
}

/** The claims Supabase Auth puts in this account's token. */
async function tokenClaims(userId: string) {
  const { rows } = await db.query(
    `SELECT public.custom_access_token_hook($1::jsonb) -> 'claims' AS claims`,
    [JSON.stringify({ user_id: userId, claims: { sub: userId } })],
  );
  return rows[0].claims;
}

afterAll(async () => {
  await db.end().catch(() => undefined);
});

describe.runIf(ready)("who runs DubGrid (190, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "191");
    const { rows: owners } = await db.query(
      `SELECT user_id FROM public.platform_leads WHERE role = 'owner' ORDER BY user_id LIMIT 1`,
    );
    owner = owners[0].user_id;
    const { rows } = await db.query(
      `INSERT INTO auth.users (id, email, aud, role)
       VALUES (gen_random_uuid(), $1, 'authenticated', 'authenticated') RETURNING id`,
      [NEW_ACCOUNT],
    );
    person = rows[0].id;
    await db.query(`INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`, [
      person,
    ]);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("signs an Owner, an Administrator and everyone else in as what they are", async () => {
    expect(await tokenClaims(owner)).toMatchObject({
      platform_role: "gridmaster",
      platform_owner: true,
    });
    expect(await tokenClaims(person)).toMatchObject({ platform_role: "none" });

    await makePlatformLeads(db, [person]);
    const administrator = await tokenClaims(person);
    expect(administrator.platform_role).toBe("gridmaster");
    expect(administrator.platform_owner ?? false).toBe(false);

    await db.query(`DELETE FROM public.platform_leads WHERE user_id = $1`, [person]);
    expect(await tokenClaims(person)).toMatchObject({ platform_role: "none" });
  });

  it("lets the sign-in service run the hook, which reads the table as its owner", async () => {
    const { rows } = await db.query(
      `SELECT prosecdef AS definer, has_function_privilege('supabase_auth_admin', oid, 'EXECUTE') AS runs
         FROM pg_proc WHERE oid = 'public.custom_access_token_hook(jsonb)'::regprocedure`,
    );
    expect(rows[0]).toEqual({ definer: true, runs: true });
  });

  it("is read by the server alone, and changed by nobody directly", async () => {
    const read = `SELECT role FROM public.platform_leads WHERE user_id = $1`;
    const add = `INSERT INTO public.platform_leads (user_id, role) VALUES ($1, 'owner')`;
    expect((await attempt("service_role", read, [owner])).rows).toEqual([{ role: "owner" }]);
    for (const role of ["anon", "authenticated"]) {
      expect((await attempt(role, read, [owner])).error).toMatch(/permission denied/);
    }
    for (const role of ["anon", "authenticated", "service_role"]) {
      expect((await attempt(role, add, [person])).error).toMatch(/permission denied/);
    }
    for (const role of ["anon", "authenticated"]) {
      const ask = await attempt(role, `SELECT public.is_platform_lead($1)`, [owner]);
      expect(ask.error).toMatch(/permission denied/);
    }
  });

  it("is the only place that says so, and keeps them out of every organization (191)", async () => {
    const { rows } = await db.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles'
          AND column_name IN ('platform_role', 'is_platform_owner')`,
    );
    expect(rows).toEqual([]);

    const { rows: orgs } = await db.query(
      `SELECT id FROM public.organizations WHERE workspace_kind = 'real' ORDER BY id LIMIT 1`,
    );
    const join = `UPDATE public.profiles SET org_id = $2 WHERE id = $1`;
    const refusal = "An Owner or Administrator belongs to no organization";
    expect((await attempt("postgres", join, [owner, orgs[0].id])).error).toBe(refusal);
    expect((await attempt("postgres", join, [person, orgs[0].id])).error).toBeNull();
    const promote = `INSERT INTO public.platform_leads (user_id, role) VALUES ($1, 'administrator')`;
    expect((await attempt("postgres", promote, [person])).error).toBe(refusal);
  });
});
