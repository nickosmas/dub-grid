// @vitest-environment node

/**
 * Migration 197: an account's history keeps its author after the account is
 * deleted, and a terminated person's email stays blocked.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";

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
let db: Client;

async function as(role: string, sql: string, params: unknown[] = []): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(`SET LOCAL ROLE ${role}`);
    await db.query(sql, params);
    await db.query("RESET ROLE");
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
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

describe.runIf(reachable)("deleted accounts (197, live DB)", () => {
  const user = "0d197000-0000-4000-8000-000000000001";
  let org: string;

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "197");
    org = (
      await db.query<{ id: string }>(
        "SELECT id FROM public.organizations WHERE workspace_kind = 'real' ORDER BY id LIMIT 1",
      )
    ).rows[0]!.id;
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, 'Leaver-197@example.com')", [
      user,
    ]);
    await db.query(
      `INSERT INTO public.profiles (id, first_name, last_name) VALUES ($1, 'Lee', 'Leaver')
       ON CONFLICT (id) DO UPDATE SET first_name = 'Lee', last_name = 'Leaver'`,
      [user],
    );
    await db.query(
      "INSERT INTO public.organization_memberships (org_id, user_id, org_role) VALUES ($1, $2, 'user')",
      [org, user],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const keep = () => db.query("SELECT public.keep_deleted_account($1, NULL, 'Never used')", [user]);
  const remove = () => db.query("DELETE FROM auth.users WHERE id = $1", [user]);

  it("are read and kept by the server alone", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await as(role, "SELECT 1 FROM public.deleted_accounts")).toMatch(/permission denied/);
      expect(await as(role, "SELECT public.keep_deleted_account($1, NULL, 'x')", [user])).toMatch(
        /permission denied/,
      );
    }
  });

  it("leave a name and their organizations behind, and who published stays", async () => {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count)
       VALUES ($1, $2, '2026-12-01', '2026-12-07', 0) RETURNING id`,
      [org, user],
    );
    await keep();
    await remove();
    const kept = await db.query(
      "SELECT email, first_name, last_name, organizations FROM public.deleted_accounts WHERE user_id = $1",
      [user],
    );
    expect(kept.rows).toMatchObject([
      {
        email: "leaver-197@example.com",
        first_name: "Lee",
        last_name: "Leaver",
        organizations: [{ orgId: org, orgRole: "user" }],
      },
    ]);
    const publish = await db.query(
      "SELECT published_by FROM public.publish_history WHERE id = $1",
      [rows[0]!.id],
    );
    expect(publish.rows).toEqual([{ published_by: user }]);
  });

  it("free the email, unless the account was terminated", async () => {
    const invite = () =>
      db.query(
        `INSERT INTO public.invitations (org_id, email, role_to_assign, expires_at)
         VALUES ($1, 'leaver-197@example.com', 'user', now() + interval '1 day')`,
        [org],
      );
    await keep();
    await remove();
    await db.query("SAVEPOINT free");
    await invite();
    await db.query("ROLLBACK TO SAVEPOINT free");
    await db.query("UPDATE public.deleted_accounts SET terminated_at = now() WHERE user_id = $1", [
      user,
    ]);
    await expect(invite()).rejects.toThrow(/ACCOUNT_TERMINATED/);
  });

  it("are refused for an account that doesn't exist", async () => {
    await remove();
    await expect(keep()).rejects.toThrow(/Account not found/);
  });

  it("are never blocked by a column that must name someone", async () => {
    const { rows } = await db.query(
      `SELECT c.conname
         FROM pg_constraint c
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype = 'f' AND c.confdeltype = 'n' AND a.attnotnull
          AND c.confrelid IN ('auth.users'::regclass, 'public.profiles'::regclass)`,
    );
    expect(rows).toEqual([]);
  });
});
