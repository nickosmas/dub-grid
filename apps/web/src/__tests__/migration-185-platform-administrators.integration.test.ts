// @vitest-environment node

/**
 * Migration 185: you can manage anyone below you, never your equals, anyone
 * above you or yourself; the Owner's own things ask for the Owner mark; and
 * nobody rewrites the log. Runs on the seeded local database inside a
 * transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const EMAILS = {
  owner: "qa-gridmaster@dubgrid.test",
  admin: "qa-super-admin@dubgrid.test",
  other: "qa-admin@dubgrid.test",
  staff: "qa-regular@dubgrid.test",
} as const;
type Person = keyof typeof EMAILS;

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
let transactionStart = 0;
const ids = {} as Record<Person, string>;

/** Runs a statement as someone signed in: its rows, or its error message. */
async function as(person: Person, sql: string, params: unknown[] = [], ageSeconds = 10) {
  await db.query("SAVEPOINT attempt");
  try {
    const { rows: profile } = await db.query<{ platform_role: string }>(
      `SELECT CASE WHEN public.is_platform_lead($1) THEN 'gridmaster' ELSE 'none' END AS platform_role`,
      [ids[person]],
    );
    await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify(
        simulatedTokenClaims({
          role: "authenticated",
          sub: ids[person],
          platform_role: profile[0]!.platform_role,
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

const give = async (caller: Person, target: Person, access: string[]) =>
  (await as(caller, `SELECT public.set_platform_team_access($1, $2)`, [EMAILS[target], access]))
    .error;
const remove = async (caller: Person, target: Person) =>
  (await as(caller, `SELECT public.revoke_platform_role($1)`, [ids[target]])).error;
const setActive = async (caller: Person, target: Person, active: boolean) =>
  (
    await as(caller, `SELECT public.set_gridmaster_account_deactivated($1, $2)`, [
      ids[target],
      !active,
    ])
  ).error;
const accessOf = async (target: Person) =>
  (
    await db.query<{ access: string[] }>(`SELECT public.platform_access_of($1) AS access`, [
      ids[target],
    ])
  ).rows[0]!.access;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  for (const person of Object.keys(EMAILS) as Person[]) {
    const { rows } = await db.query<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
      EMAILS[person],
    ]);
    if (rows.length === 0) throw new Error("Local QA fixtures missing; run npm run db:reset");
    ids[person] = rows[0]!.id;
  }
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("Administrators (185, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    const { rows } = await db.query<{ at: string }>(
      `SELECT floor(extract(epoch FROM now()))::bigint AS at`,
    );
    transactionStart = Number(rows[0]!.at);
    await applyMissingMigrations(db, "185");
    await db.query(
      `UPDATE public.organization_memberships SET archived_at = now() WHERE user_id = ANY ($1)`,
      [[ids.admin, ids.other, ids.staff]],
    );
    expect(await give("owner", "admin", ["administrator"])).toBeNull();
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("makes an Administrator a Gridmaster without the Owner mark", async () => {
    expect(await accessOf("owner")).toEqual(["owner"]);
    expect(await accessOf("admin")).toEqual(["administrator"]);
    const asked = `SELECT public.is_gridmaster() AS gridmaster, public.is_platform_owner() AS owner`;
    expect((await as("admin", asked)).rows).toEqual([{ gridmaster: true, owner: false }]);
    expect((await as("owner", asked)).rows).toEqual([{ gridmaster: true, owner: true }]);
  });

  it("lets an Administrator run the working roles, several to a person", async () => {
    expect(await give("admin", "staff", ["support", "billing"])).toBeNull();
    expect(await accessOf("staff")).toEqual(["support", "billing"]);
    expect(await give("admin", "staff", ["billing", "engineering"])).toBeNull();
    expect(await accessOf("staff")).toEqual(["billing", "engineering"]);
    expect(await setActive("admin", "staff", false)).toBeNull();
    expect(await setActive("admin", "staff", true)).toBeNull();
    expect(await remove("admin", "staff")).toBeNull();
    expect(await accessOf("staff")).toEqual([]);
  });

  it("refuses an Administrator anything at or above their own level", async () => {
    expect(await give("admin", "staff", ["administrator"])).toBe("TEAM_ACCOUNT_ABOVE_YOU");
    expect(await give("admin", "admin", ["support"])).toBe("TEAM_ACCOUNT_IS_YOURS");
    expect(await give("admin", "owner", ["support"])).toBe("TEAM_ACCOUNT_ABOVE_YOU");
    expect(await remove("admin", "owner")).toBe("TEAM_ACCOUNT_ABOVE_YOU");
    expect(await setActive("admin", "owner", false)).toBe("TEAM_ACCOUNT_ABOVE_YOU");
    const signOut = `SELECT public.force_logout_user($1)`;
    expect((await as("admin", signOut, [ids.owner])).error).toBe("TEAM_ACCOUNT_ABOVE_YOU");
    const promote = `SELECT public.promote_gridmaster_by_email($1)`;
    expect((await as("admin", promote, [EMAILS.admin])).error).toBe("Unauthorized");
    await expect(
      as("admin", `UPDATE public.platform_leads SET role = 'owner' WHERE user_id = $1`, [
        ids.admin,
      ]),
    ).resolves.toMatchObject({ error: expect.stringContaining("permission denied") });
  });

  it("lets one Administrator stop another, and only an Owner undo it", async () => {
    expect(await give("owner", "other", ["administrator"])).toBeNull();
    expect(await setActive("admin", "other", false)).toBeNull();
    expect(await setActive("admin", "other", true)).toBe("TEAM_ACCOUNT_ABOVE_YOU");
    expect(await remove("admin", "other")).toBe("TEAM_ACCOUNT_ABOVE_YOU");
    expect(await setActive("owner", "other", true)).toBeNull();
  });

  it("always leaves an Owner, and no Administrator counts as one", async () => {
    const promote = `SELECT public.promote_gridmaster_by_email($1)`;
    expect((await as("owner", promote, [EMAILS.other])).error).toBeNull();
    // The seed may hold other Owners; only these two matter here.
    await db.query(
      `UPDATE public.profiles SET deactivated_at = now()
        WHERE NOT id = ANY ($1)
          AND id IN (SELECT user_id FROM public.platform_leads WHERE role = 'owner')`,
      [[ids.owner, ids.other]],
    );
    expect(await setActive("other", "owner", false)).toBeNull();
    expect(await setActive("owner", "other", false)).not.toBeNull();
    await db.query(`UPDATE public.profiles SET deactivated_at = NULL WHERE id = $1`, [ids.owner]);
    await db.query(`UPDATE public.profiles SET deactivated_at = now() WHERE id = $1`, [ids.other]);
    expect(
      (await as("owner", `SELECT public.require_another_owner($1)`, [ids.owner])).error,
    ).toMatch(/permission denied/);
    await expect(db.query(`SELECT public.require_another_owner($1)`, [ids.owner])).rejects.toThrow(
      "TEAM_LAST_OWNER",
    );
  });

  it("asks for a recent sign-in, and for someone on the team", async () => {
    const sql = `SELECT public.set_platform_team_access($1, $2)`;
    const params = [EMAILS.staff, ["support"]];
    expect((await as("admin", sql, params, 400)).error).toBe("STEP_UP_REQUIRED");
    expect((await as("staff", sql, params)).error).toBe("Unauthorized");
  });

  it("keeps an Administrator out of organizations", async () => {
    await expect(
      db.query(`UPDATE public.organization_memberships SET archived_at = NULL WHERE user_id = $1`, [
        ids.admin,
      ]),
    ).rejects.toThrow("TEAM_ACCOUNT_IN_ORGANIZATION");
  });

  it("lets a team account be in its own sample organization and no other", async () => {
    await give("owner", "staff", ["support"]);
    const join = async (sample: boolean) => {
      await db.query("SAVEPOINT attempt");
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO public.organizations (name, slug, workspace_kind, sandbox_owner_user_id, sandbox_is_sample)
         VALUES ('Sample', 'sample-' || gen_random_uuid(), 'sandbox', $1, $2) RETURNING id`,
        [ids.staff, sample],
      );
      try {
        await db.query(
          `INSERT INTO public.organization_memberships (org_id, user_id, org_role)
           VALUES ($1, $2, 'super_admin')`,
          [rows[0]!.id, ids.staff],
        );
        return null;
      } catch (error) {
        await db.query("ROLLBACK TO SAVEPOINT attempt");
        return (error as Error).message;
      }
    };
    expect(await join(false)).toBe("TEAM_ACCOUNT_IN_ORGANIZATION");
    expect(await join(true)).toBeNull();
    expect(await give("owner", "staff", ["support", "billing"])).toBeNull();
  });

  it("names the access in the token", async () => {
    await give("owner", "staff", ["support", "billing"]);
    const claims = async (person: Person) => {
      await db.query(`DELETE FROM public.jwt_refresh_locks WHERE user_id = $1`, [ids[person]]);
      const { rows } = await db.query<{ event: { claims: Record<string, unknown> } }>(
        `SELECT public.custom_access_token_hook(
           jsonb_build_object('user_id', $1::text, 'claims', '{}'::jsonb)) AS event`,
        [ids[person]],
      );
      return rows[0]!.event.claims;
    };
    expect(await claims("staff")).toMatchObject({
      platform_role: "none",
      platform_staff_role: "support",
      platform_staff_roles: ["support", "billing"],
    });
    const admin = await claims("admin");
    expect(admin.platform_role).toBe("gridmaster");
    expect(admin.platform_owner).not.toBe(true);
    expect(await claims("owner")).toMatchObject({ platform_owner: true });
  });

  it.each(["audit_log", "role_change_log"])(
    "lets nobody rewrite %s, the server included",
    async (table) => {
      for (const statement of [
        `DELETE FROM public.${table}`,
        `UPDATE public.${table} SET created_at = created_at`,
        `TRUNCATE public.${table}`,
      ]) {
        await db.query("SAVEPOINT attempt");
        await db.query("SET LOCAL ROLE service_role");
        await expect(db.query(statement)).rejects.toThrow("permission denied");
        await db.query("ROLLBACK TO SAVEPOINT attempt");
        await db.query("RESET ROLE");
      }
    },
  );

  it("takes the platform switches away from browsers", async () => {
    const { error } = await as(
      "admin",
      `UPDATE public.platform_feature_flags SET enabled = FALSE WHERE key = 'stripe'`,
    );
    expect(error).toContain("permission denied");
  });
});
