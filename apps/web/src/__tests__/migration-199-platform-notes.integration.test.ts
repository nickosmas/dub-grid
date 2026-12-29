// @vitest-environment node

/** Migration 199: private notes are the server's alone, and go when what they are about does. */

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

async function refusal(sql: string, params: unknown[] = [], role?: string): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    if (role) await db.query(`SET LOCAL ROLE ${role}`);
    await db.query(sql, params);
    if (role) await db.query("RESET ROLE");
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

describe.runIf(reachable)("private notes (199, live DB)", () => {
  const user = "0d199000-0000-4000-8000-000000000001";
  const org = "0d199000-0000-4000-8000-0000000000aa";

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "199");
    await db.query(
      "INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Notes 199', 'notes-199')",
      [org],
    );
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, 'noted-199@example.com')", [
      user,
    ]);
    await db.query("INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING", [user]);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const add = (about: { org?: string; user?: string }, more = "") =>
    refusal(
      `INSERT INTO public.platform_notes (org_id, user_id, body, created_by${more && ", assigned_to, due_on"})
       VALUES ($1, $2, 'Call them', '${user}'${more})`,
      [about.org ?? null, about.user ?? null],
    );
  const left = async () =>
    Number((await db.query("SELECT count(*) FROM public.platform_notes")).rows[0].count);

  it("are the server's alone", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await refusal("SELECT 1 FROM public.platform_notes", [], role)).toMatch(
        /permission denied/,
      );
    }
    expect(await refusal("SELECT 1 FROM public.platform_notes", [], "service_role")).toBeNull();
  });

  it("are about one organization or one person, and a follow-up names who and when", async () => {
    expect(await add({ org, user })).toMatch(/check constraint/);
    expect(await add({})).toMatch(/check constraint/);
    expect(await add({ org }, `, '${user}', NULL`)).toMatch(/check constraint/);
    expect(await add({ org }, `, '${user}', '2027-01-05'`)).toBeNull();
  });

  it("go with the organization", async () => {
    await add({ org });
    await db.query("DELETE FROM public.organizations WHERE id = $1", [org]);
    expect(await left()).toBe(0);
  });

  it("go with an account deleted at its owner's request", async () => {
    await add({ user });
    await db.query("DELETE FROM auth.users WHERE id = $1", [user]);
    expect(await left()).toBe(0);
  });

  it("stay with the record kept of an account, until that is erased", async () => {
    await add({ user });
    await db.query("SELECT public.keep_deleted_account($1, NULL, 'Unused')", [user]);
    await db.query("DELETE FROM auth.users WHERE id = $1", [user]);
    expect(await left()).toBe(1);
    await db.query("SELECT public.erase_deleted_account($1)", [user]);
    expect(await left()).toBe(0);
  });
});
