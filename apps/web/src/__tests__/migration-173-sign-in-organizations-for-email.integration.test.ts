// @vitest-environment node

/**
 * Migration 173: the organizations "Email me my domain" may name. Each case
 * runs 173 from its file inside BEGIN/ROLLBACK against the local database,
 * over a person created for it in two seeded organizations.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";
import { restoreProfilePlatformColumns } from "./helpers/profile-platform-columns";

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
const MIGRATION = readFileSync(migrationPath("173_sign_in_organizations_for_email.sql"), "utf8");
const FUNCTION = "public.sign_in_organizations_for_email(text)";
const EMAIL = "domain-reminder-173@dubgrid.test";

let db: Client;
let orgIds: Record<"mountain-view" | "harbor-health", string>;
let userId: string;

async function slugsFor(email: string): Promise<string[]> {
  const { rows } = await db.query<{ org_slug: string }>(
    "SELECT org_slug FROM public.sign_in_organizations_for_email($1)",
    [email],
  );
  return rows.map((row) => row.org_slug);
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  const { rows } = await db.query<{ id: string; slug: string }>(
    `SELECT id, slug FROM public.organizations WHERE slug IN ('mountain-view', 'harbor-health')`,
  );
  const bySlug = new Map(rows.map((row) => [row.slug, row.id]));
  if (bySlug.size < 2) throw new Error("Need the seeded Mountain View and Harbor Health");
  orgIds = {
    "mountain-view": bySlug.get("mountain-view")!,
    "harbor-health": bySlug.get("harbor-health")!,
  };
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("migration 173: organizations an address can sign in to", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await restoreProfilePlatformColumns(db);
    await db.query(MIGRATION);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO auth.users (id, email, aud, role)
       VALUES (gen_random_uuid(), $1, 'authenticated', 'authenticated') RETURNING id`,
      [EMAIL],
    );
    userId = rows[0]!.id;
    await db.query(
      `INSERT INTO public.profiles (id, org_id, first_name, last_name)
       VALUES ($1, $2, 'Dana', 'Domain')
       ON CONFLICT (id) DO UPDATE SET org_id = EXCLUDED.org_id`,
      [userId, orgIds["mountain-view"]],
    );
    for (const orgId of Object.values(orgIds)) {
      await db.query(
        `INSERT INTO public.organization_memberships (user_id, org_id, org_role)
         VALUES ($1, $2, 'user')`,
        [userId, orgId],
      );
      await db.query(
        `INSERT INTO public.employees (org_id, user_id, first_name, last_name, seniority)
         VALUES ($1, $2, 'Dana', 'Domain', 9999)`,
        [orgId, userId],
      );
    }
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("lets only the service role run it", async () => {
    const { rows } = await db.query<{ role: string; allowed: boolean }>(
      `SELECT role, has_function_privilege(role, $1, 'EXECUTE') AS allowed
         FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS role`,
      [FUNCTION],
    );
    expect(Object.fromEntries(rows.map((row) => [row.role, row.allowed]))).toEqual({
      anon: false,
      authenticated: false,
      service_role: true,
    });
  });

  it("lists every organization, whatever the address's case or spacing", async () => {
    expect(await slugsFor(` ${EMAIL.toUpperCase()} `)).toEqual(["harbor-health", "mountain-view"]);
  });

  it("names nothing for an address with no account", async () => {
    expect(await slugsFor("nobody-173@dubgrid.test")).toEqual([]);
  });

  it("leaves out an organization that suspended, removed or archived them", async () => {
    await db.query(
      `UPDATE public.employees SET suspended_at = now() WHERE user_id = $1 AND org_id = $2`,
      [userId, orgIds["harbor-health"]],
    );
    expect(await slugsFor(EMAIL)).toEqual(["mountain-view"]);

    await db.query(
      `UPDATE public.employees SET status = 'removed' WHERE user_id = $1 AND org_id = $2`,
      [userId, orgIds["mountain-view"]],
    );
    expect(await slugsFor(EMAIL)).toEqual([]);
  });

  it("leaves out an archived membership", async () => {
    await db.query(
      `UPDATE public.organization_memberships SET archived_at = now() WHERE user_id = $1 AND org_id = $2`,
      [userId, orgIds["mountain-view"]],
    );
    expect(await slugsFor(EMAIL)).toEqual(["harbor-health"]);
  });

  it("names nothing for a banned or deactivated account", async () => {
    await db.query(`UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id = $1`, [
      userId,
    ]);
    expect(await slugsFor(EMAIL)).toEqual([]);

    await db.query(`UPDATE auth.users SET banned_until = NULL WHERE id = $1`, [userId]);
    await db.query(`UPDATE public.profiles SET deactivated_at = now() WHERE id = $1`, [userId]);
    expect(await slugsFor(EMAIL)).toEqual([]);
  });
});
