// @vitest-environment node

/**
 * Migration 219: DubGrid keeps its own record of an organization when its data
 * is deleted. Runs inside a transaction that is rolled back.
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
  path.resolve(
    __dirname,
    "../../../../supabase/migrations/219_keep_records_of_deleted_organizations.sql",
  ),
  "utf8",
);
const TEAM_MEMBER = "00000000-0000-4000-8000-0000000000aa";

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
let orgId: string;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'mountain-view'`,
  );
  if (rows.length === 0) throw new Error("Need the seeded Mountain View organization");
  orgId = rows[0]!.id;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("what is kept of a deleted organization (219, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const archive = (days: number) =>
    db.query(
      `UPDATE public.organizations SET archived_at = now() - make_interval(days => $2) WHERE id = $1`,
      [orgId, days],
    );
  const purge = () => db.query(`SELECT public.purge_archived_organization($1)`, [orgId]);

  it("saves its billing, notes, visits and Super Admins before its data goes", async () => {
    await db.query(
      `INSERT INTO public.platform_notes (org_id, body, created_by) VALUES ($1, 'Asked for an invoice', $2)`,
      [orgId, TEAM_MEMBER],
    );
    await db.query(
      `INSERT INTO public.billing_invoice_events
         (org_id, stripe_invoice_id, kind, amount_cents, currency, occurred_at)
       VALUES ($1, 'in_test_219', 'paid', 12300, 'usd', now())`,
      [orgId],
    );
    const { rows: viewer } = await db.query<{ id: string }>(
      `SELECT id FROM auth.users ORDER BY id LIMIT 1`,
    );
    await db.query(
      `INSERT INTO public.organization_view_sessions (viewer_id, auth_session_id, org_id, org_role, reason)
       VALUES ($1, gen_random_uuid(), $2, 'admin', 'Checking a private matter')`,
      [viewer[0]!.id, orgId],
    );
    const { rows: superAdmins } = await db.query<{ user_id: string }>(
      `SELECT member.user_id FROM public.organization_memberships member
         JOIN public.profiles profile ON profile.id = member.user_id
        WHERE member.org_id = $1 AND member.org_role = 'super_admin' AND NOT profile.is_internal
          AND NOT public.is_dubgrid_team_account(member.user_id)`,
      [orgId],
    );
    const { rows: emails } = await db.query<{ email: string }>(
      `SELECT email FROM auth.users WHERE id = ANY($1)`,
      [superAdmins.map((row) => row.user_id)],
    );
    await archive(91);

    await purge();

    const { rows } = await db.query(
      `SELECT * FROM public.deleted_organizations WHERE org_id = $1`,
      [orgId],
    );
    expect(rows).toHaveLength(1);
    const record = rows[0]!;
    expect(record.slug).toBe("mountain-view");
    expect(record.joined_at).toBeInstanceOf(Date);
    expect(record.notes).toEqual([expect.objectContaining({ body: "Asked for an invoice" })]);
    expect(record.invoices).toContainEqual(
      expect.objectContaining({ stripeInvoiceId: "in_test_219", amountCents: 12300 }),
    );
    expect(record.visits).toEqual([expect.objectContaining({ kind: "view" })]);
    expect(record.super_admins.map((row: { userId: string }) => row.userId).sort()).toEqual(
      superAdmins.map((row) => row.user_id).sort(),
    );

    const text = JSON.stringify(record);
    for (const { email } of emails) expect(text).not.toContain(email);
    expect(text).not.toContain(TEAM_MEMBER);
    expect(text).not.toContain("Checking a private matter");
  });

  it("names a Super Admin whose account was deleted, and none of DubGrid's own", async () => {
    const GONE = "00000000-0000-4000-8000-0000000000bb";
    const FORMER_TEAM = "00000000-0000-4000-8000-0000000000cc";
    const place = JSON.stringify([
      { orgId, orgName: "Mountain View", orgRole: "super_admin", joinedAt: "2026-01-02T00:00:00Z" },
    ]);
    await db.query(
      `INSERT INTO public.deleted_accounts
         (user_id, email, first_name, last_name, organizations, team_roles, reason) VALUES
         ($1, 'gone@example.com', 'Ada', 'Example', $3::jsonb, '[]', 'unused'),
         ($2, 'team@example.com', 'Tess', 'Example', $3::jsonb, '["support"]', 'unused')`,
      [GONE, FORMER_TEAM, place],
    );
    const { rows: member } = await db.query<{ user_id: string }>(
      `SELECT user_id FROM public.organization_memberships
        WHERE org_id = $1 AND org_role = 'super_admin' ORDER BY user_id LIMIT 1`,
      [orgId],
    );
    await db.query(`UPDATE public.profiles SET is_internal = true WHERE id = $1`, [
      member[0]!.user_id,
    ]);
    await archive(91);

    await purge();

    const { rows } = await db.query(
      `SELECT super_admins FROM public.deleted_organizations WHERE org_id = $1`,
      [orgId],
    );
    const people = rows[0]!.super_admins as { userId: string; name: string }[];
    expect(people).toContainEqual(expect.objectContaining({ userId: GONE, name: "Ada Example" }));
    const ids = people.map((row) => row.userId);
    expect(ids).not.toContain(FORMER_TEAM);
    expect(ids).not.toContain(member[0]!.user_id);
  });

  it("keeps nothing when the organization isn't due", async () => {
    await archive(89);
    await db.query("SAVEPOINT recent");
    await expect(purge()).rejects.toThrow(/ORGANIZATION_NOT_DUE/);
    await db.query("ROLLBACK TO SAVEPOINT recent");
    const { rows } = await db.query(
      `SELECT 1 FROM public.deleted_organizations WHERE org_id = $1`,
      [orgId],
    );
    expect(rows).toHaveLength(0);
  });

  it("can only be read by the server, and changed by nobody", async () => {
    const { rows } = await db.query<{ grantee: string; privilege_type: string }>(
      `SELECT grantee, privilege_type FROM information_schema.role_table_grants
        WHERE table_schema = 'public' AND table_name = 'deleted_organizations'
          AND grantee <> 'postgres'`,
    );
    expect(rows).toEqual([{ grantee: "service_role", privilege_type: "SELECT" }]);
  });
});
