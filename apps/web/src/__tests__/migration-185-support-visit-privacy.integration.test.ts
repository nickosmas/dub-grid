// @vitest-environment node

/**
 * Migration 185: an organization learns that DubGrid visited, never who came,
 * from where, or the private reason, through the data API or an alert.
 *
 * Runs inside BEGIN/ROLLBACK. Skipped when the local Postgres is unreachable
 * (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";

async function connect(): Promise<Client | null> {
  const client = new Client({ connectionString: DB_URL });
  try {
    await client.connect();
    return client;
  } catch {
    await client.end().catch(() => undefined);
    return null;
  }
}

const db = await connect();

describe.runIf(db)("support visits stay anonymous (185, live DB)", () => {
  const superAdmin = randomUUID();
  const org = randomUUID();
  const oldAlert = randomUUID();
  const INTERNAL = {
    justification: "Private reason",
    gridmaster_id: randomUUID(),
    gridmaster_email: "team@example.test",
  };

  async function insertAlert(id: string, type: string) {
    await db!.query(
      `INSERT INTO public.notifications (id, user_id, org_id, type, title, message, metadata)
       VALUES ($1, $2, $3, $4, 'Title', 'Message', $5)`,
      [id, superAdmin, org, type, { session_id: "kept", ...INTERNAL }],
    );
  }

  async function metadata(id: string) {
    const { rows } = await db!.query("SELECT metadata FROM public.notifications WHERE id = $1", [
      id,
    ]);
    return rows[0].metadata;
  }

  beforeAll(async () => {
    await db!.query("BEGIN");
    await db!.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [
      superAdmin,
      `${superAdmin}@example.test`,
    ]);
    await db!.query(`INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING`, [
      superAdmin,
    ]);
    await db!.query(`INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Visit', $2)`, [
      org,
      `visit-${org.slice(0, 8)}`,
    ]);
    await db!.query(
      `INSERT INTO public.organization_memberships (user_id, org_id, org_role)
       VALUES ($1, $2, 'super_admin')`,
      [superAdmin, org],
    );
    await db!.query(
      `INSERT INTO public.audit_log (org_id, action, resource_type, details)
       VALUES ($1, 'impersonation.view_started', 'organization_view_session', '{"reason":"Private"}')`,
      [org],
    );
    // An alert from before the migration, on a database that has it or not.
    await db!.query("DROP TRIGGER IF EXISTS trg_strip_support_identity ON public.notifications");
    await db!.query("DROP FUNCTION IF EXISTS public.strip_support_identity_from_alert()");
    await db!.query("DROP POLICY IF EXISTS super_admin_read_org_audit_log ON public.audit_log");
    await db!.query(
      "CREATE POLICY super_admin_read_org_audit_log ON public.audit_log FOR SELECT USING (true)",
    );
    await insertAlert(oldAlert, "impersonation_start");
    await db!.query(readFileSync(migrationPath("185_support_visit_privacy.sql"), "utf8"));
  });

  afterAll(async () => {
    await db!.query("ROLLBACK");
    await db!.end();
  });

  it("gives a Super Admin's own token no rows of the log table", async () => {
    const claims = {
      sub: superAdmin,
      role: "authenticated",
      platform_role: "none",
      org_role: "super_admin",
      org_id: org,
    };
    await db!.query("SAVEPOINT reader");
    await db!.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await db!.query("SET LOCAL ROLE authenticated");
    const { rows } = await db!.query("SELECT id FROM public.audit_log WHERE org_id = $1", [org]);
    await db!.query("ROLLBACK TO SAVEPOINT reader");
    expect(rows).toEqual([]);
  });

  it.each(["impersonation_start", "impersonation_end"])("strips a new %s alert", async (type) => {
    const id = randomUUID();
    await insertAlert(id, type);
    expect(await metadata(id)).toEqual({ session_id: "kept" });
  });

  it("strips the alerts already sent", async () => {
    expect(await metadata(oldAlert)).toEqual({ session_id: "kept" });
  });
});
