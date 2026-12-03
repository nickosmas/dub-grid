// @vitest-environment node

/**
 * `belongsElsewhere` against the real API and database: a Test Sandbox clone
 * is not another organization, so it neither blocks deleting an account nor
 * stops a rename reaching it (F-221). Owns a disposable account and
 * organizations and removes them afterwards.
 *
 * Skipped when the local Supabase stack is unreachable (CI without it).
 */

import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { belongsElsewhere } from "@/features/employees/server/shared-membership";

const SUPABASE_URL = process.env.LOCAL_SUPABASE_URL ?? "http://127.0.0.1:54321";
// The Supabase CLI's fixed local demo service key; production keys never reach this file.
const LOCAL_DEMO_SERVICE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const SERVICE_KEY = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ?? LOCAL_DEMO_SERVICE_KEY;
const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";

async function probeStack(): Promise<boolean> {
  try {
    const health = await fetch(`${SUPABASE_URL}/auth/v1/health`);
    if (!health.ok) return false;
    const client = new Client({ connectionString: DB_URL });
    await client.connect();
    await client.end();
    return true;
  } catch {
    return false;
  }
}

const reachable = await probeStack();

describe.skipIf(!reachable)("belongsElsewhere", () => {
  const stamp = randomUUID().slice(0, 8);
  let service: SupabaseClient;
  let pg: Client;
  let userId: string;
  const orgIds: string[] = [];

  async function addOrganization(kind: "real" | "sandbox"): Promise<string> {
    const { rows } = await pg.query(
      `INSERT INTO public.organizations (name, slug, workspace_kind)
       VALUES ($1, $2, $3) RETURNING id`,
      [`Elsewhere ${kind} ${stamp}`, `elsewhere-${kind}-${stamp}-${orgIds.length}`, kind],
    );
    orgIds.push(rows[0].id as string);
    return rows[0].id as string;
  }

  async function join(orgId: string): Promise<void> {
    await pg.query(
      `INSERT INTO public.organization_memberships (org_id, user_id, org_role)
       VALUES ($1, $2, 'user')`,
      [orgId, userId],
    );
  }

  beforeAll(async () => {
    service = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    pg = new Client({ connectionString: DB_URL });
    await pg.connect();
    const { data, error } = await service.auth.admin.createUser({
      email: `elsewhere-${stamp}@dubgrid.test`,
      email_confirm: true,
    });
    if (error) throw error;
    userId = data.user.id;
  });

  afterAll(async () => {
    if (!pg) return;
    await pg.query(`DELETE FROM public.organization_memberships WHERE user_id = $1`, [userId]);
    await pg.query(`DELETE FROM public.organizations WHERE id = ANY($1::uuid[])`, [orgIds]);
    if (userId) await service.auth.admin.deleteUser(userId);
    await pg.end();
  });

  it("ignores a Test Sandbox clone and counts another real organization", async () => {
    const home = await addOrganization("real");
    await join(home);
    await join(await addOrganization("sandbox"));

    expect(await belongsElsewhere(service, userId, home)).toBe(false);

    await join(await addOrganization("real"));
    expect(await belongsElsewhere(service, userId, home)).toBe(true);
  });
});
