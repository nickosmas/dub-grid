// @vitest-environment node

/**
 * Migration 152: someone suspended or offboarded everywhere they belong can
 * still accept an invitation to another organization, carried by its link
 * (F-229). Runs inside a transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const MIGRATION = readFileSync(
  path.resolve(__dirname, "../../../../supabase/migrations/152_locked_out_invitee_accepts.sql"),
  "utf8",
);
const EMAIL = "locked-out-invitee@dubgrid.test";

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
let invitingOrgId: string;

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
  invitingOrgId = bySlug.get("harbor-health")!;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

let userId: string;
let token: string;

describe.runIf(reachable)("accepting an invitation while locked out (152, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    const { rows: user } = await db.query<{ id: string }>(
      `INSERT INTO auth.users (id, email, aud, role)
       VALUES (gen_random_uuid(), $1, 'authenticated', 'authenticated') RETURNING id`,
      [EMAIL],
    );
    userId = user[0]!.id;
    await db.query(
      `INSERT INTO public.profiles (id, org_id, platform_role, first_name, last_name)
       VALUES ($1, $2, 'none', 'Lena', 'Locked')
       ON CONFLICT (id) DO UPDATE SET org_id = EXCLUDED.org_id`,
      [userId, homeOrgId],
    );
    await db.query(
      `INSERT INTO public.organization_memberships (user_id, org_id, org_role)
       VALUES ($1, $2, 'user')`,
      [userId, homeOrgId],
    );
    await db.query(
      `INSERT INTO public.employees (org_id, user_id, first_name, last_name, seniority, suspended_at)
       VALUES ($1, $2, 'Lena', 'Locked', 9999, now())`,
      [homeOrgId, userId],
    );
    const { rows: invite } = await db.query<{ token: string }>(
      `INSERT INTO public.invitations (org_id, email, first_name, last_name)
       VALUES ($1, $2, 'Lena', 'Locked') RETURNING token`,
      [invitingOrgId, EMAIL],
    );
    token = invite[0]!.token;
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const accept = () =>
    db.query<{ result: Record<string, string> }>(
      `SELECT public.accept_invitation_while_locked_out($1) AS result`,
      [token],
    );
  const refused = async (pattern: RegExp) => {
    await db.query("SAVEPOINT attempt");
    await expect(accept()).rejects.toThrow(pattern);
    await db.query("ROLLBACK TO SAVEPOINT attempt");
  };

  it("joins someone suspended in their only organization", async () => {
    const { rows } = await accept();

    expect(rows[0]!.result).toMatchObject({
      status: "accepted",
      org_id: invitingOrgId,
      user_id: userId,
    });
    const { rows: membership } = await db.query(
      `SELECT 1 FROM public.organization_memberships WHERE user_id = $1 AND org_id = $2`,
      [userId, invitingOrgId],
    );
    expect(membership).toHaveLength(1);
    const { rows: fallback } = await db.query<{ org_id: string }>(
      `SELECT public.sign_in_org_instead_of_default($1) AS org_id`,
      [userId],
    );
    expect(fallback[0]!.org_id).toBe(invitingOrgId);
  });

  it("joins someone offboarded from their only organization", async () => {
    await db.query(
      `UPDATE public.employees SET suspended_at = NULL, status = 'removed'
        WHERE user_id = $1 AND org_id = $2`,
      [userId, homeOrgId],
    );
    const { rows } = await accept();
    expect(rows[0]!.result).toMatchObject({ status: "accepted", user_id: userId });
  });

  it("sends someone who can still sign in to accept as usual", async () => {
    await db.query(
      `UPDATE public.employees SET suspended_at = NULL WHERE user_id = $1 AND org_id = $2`,
      [userId, homeOrgId],
    );
    await refused(/SIGN_IN_TO_ACCEPT/);
  });

  it("never carries an account disabled across the platform", async () => {
    await db.query(`UPDATE public.profiles SET deactivated_at = now() WHERE id = $1`, [userId]);
    await refused(/INVITATION_INVALID/);
  });

  it("refuses a spent link", async () => {
    await db.query(`UPDATE public.invitations SET revoked_at = now() WHERE token = $1`, [token]);
    await refused(/INVITATION_INVALID/);
  });

  it("can be called by the service role only", async () => {
    const { rows } = await db.query<{ grantee: string }>(
      `SELECT grantee FROM information_schema.routine_privileges
        WHERE routine_schema = 'public' AND routine_name = 'accept_invitation_while_locked_out'
          AND privilege_type = 'EXECUTE' ORDER BY grantee`,
    );
    expect(rows.map((row) => row.grantee).filter((grantee) => grantee !== "postgres")).toEqual([
      "service_role",
    ]);
  });
});
