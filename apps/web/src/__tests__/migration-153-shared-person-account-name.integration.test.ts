// @vitest-environment node

/**
 * Migration 153: an admin's own token no longer writes profiles; the server
 * renames the account under the shared-person rule (F-209; owner,
 * 2026-12-02). Acts as a signed-in Super Admin, the way PostgREST does,
 * inside a rolled-back transaction.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const MIGRATION = readFileSync(
  path.resolve(__dirname, "../../../../supabase/migrations/153_shared_person_account_name.sql"),
  "utf8",
);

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
let homeOrgId: string;
let otherOrgId: string;
let adminId: string;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  const { rows } = await db.query<{ id: string; slug: string }>(
    `SELECT id, slug FROM public.organizations WHERE slug IN ('mountain-view', 'harbor-health')`,
  );
  const bySlug = new Map(rows.map((row) => [row.slug, row.id]));
  if (bySlug.size < 2) throw new Error("Need the seeded Mountain View and Harbor Health");
  homeOrgId = bySlug.get("mountain-view")!;
  otherOrgId = bySlug.get("harbor-health")!;
  const { rows: admin } = await db.query<{ id: string }>(
    `SELECT id FROM auth.users WHERE email = 'qa-super-admin@dubgrid.test'`,
  );
  if (admin.length === 0) throw new Error("Missing qa-super-admin, run npm run db:reset");
  adminId = admin[0]!.id;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

let personId: string;

describe.runIf(reachable)("a shared person's account name (153, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO auth.users (id, email, aud, role)
       VALUES (gen_random_uuid(), 'shared-name@dubgrid.test', 'authenticated', 'authenticated')
       RETURNING id`,
    );
    personId = rows[0]!.id;
    await db.query(
      `INSERT INTO public.profiles (id, org_id, platform_role, first_name, last_name)
       VALUES ($1, $2, 'none', 'Rosa', 'Lane')
       ON CONFLICT (id) DO UPDATE
         SET org_id = EXCLUDED.org_id, first_name = 'Rosa', last_name = 'Lane'`,
      [personId, homeOrgId],
    );
    await db.query(
      `INSERT INTO public.organization_memberships (user_id, org_id, org_role) VALUES ($1, $2, 'user')`,
      [personId, homeOrgId],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  async function renameAsAdmin(): Promise<number> {
    await db.query("SAVEPOINT caller");
    await actAsAuthenticated(db, {
      sub: adminId,
      role: "authenticated",
      org_id: homeOrgId,
      org_role: "super_admin",
      platform_role: "none",
    });
    const result = await db.query(`UPDATE public.profiles SET first_name = 'Rosie' WHERE id = $1`, [
      personId,
    ]);
    await db.query("RESET ROLE");
    await db.query("RELEASE SAVEPOINT caller");
    return result.rowCount ?? 0;
  }

  it("doesn't let an organization's Super Admin rename a profile with their own token", async () => {
    expect(await renameAsAdmin()).toBe(0);
  });

  it("doesn't let them rename a shared person either", async () => {
    await db.query(
      `INSERT INTO public.organization_memberships (user_id, org_id, org_role) VALUES ($1, $2, 'user')`,
      [personId, otherOrgId],
    );

    expect(await renameAsAdmin()).toBe(0);
    const { rows } = await db.query<{ first_name: string }>(
      `SELECT first_name FROM public.profiles WHERE id = $1`,
      [personId],
    );
    expect(rows[0]!.first_name).toBe("Rosa");
  });

  it("drops only the admin policy", async () => {
    const { rows } = await db.query<{ policyname: string }>(
      `SELECT policyname FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'profiles' AND cmd IN ('UPDATE', 'ALL')
        ORDER BY policyname`,
    );
    expect(rows.map((row) => row.policyname)).toEqual([
      "gridmaster_all_profiles",
      "gridmaster_fresh_update",
      "own_profile_update",
    ]);
  });
});
