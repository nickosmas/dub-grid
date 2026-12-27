// @vitest-environment node

/**
 * Migration 165: a Test Sandbox clone alerts no Gridmaster (F-264), and a
 * permission change made through the service role records who made it, which
 * the portal reads back with its change type (F-266). Runs inside a
 * transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const MIGRATION = readFileSync(
  migrationPath("165_gridmaster_alerts_and_permission_actor.sql"),
  "utf8",
);

async function probeDb(): Promise<boolean> {
  const probe = new Client(DB_CONFIG);
  try {
    await probe.connect();
    await probe.query("SELECT 1 FROM public.role_change_log LIMIT 1");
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
let actorId: string;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  const { rows } = await db.query<{ org_id: string; user_id: string }>(
    `SELECT m.org_id, m.user_id
       FROM public.organization_memberships AS m
       JOIN public.organizations AS o ON o.id = m.org_id
      WHERE o.slug = 'mountain-view' AND m.org_role = 'super_admin' AND m.archived_at IS NULL
      LIMIT 1`,
  );
  if (!rows[0]) throw new Error("Need the seeded Mountain View with a Super Admin");
  orgId = rows[0].org_id;
  actorId = rows[0].user_id;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

/** `gridmastersOnly` leaves out the team role that also hears about it (182). */
async function createdAlerts(id: string, gridmastersOnly = false): Promise<number> {
  const { rows } = await db.query<{ count: string }>(
    `SELECT count(*) FROM public.notifications n
       JOIN public.profiles p ON p.id = n.user_id
      WHERE n.type = 'org_created' AND n.org_id IS NULL AND n.metadata->>'orgId' = $1
        AND (NOT $2 OR p.platform_role = 'gridmaster')`,
    [id, gridmastersOnly],
  );
  return Number(rows[0]!.count);
}

async function insertOrg(kind: "real" | "sandbox", slug: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO public.organizations (name, slug, workspace_kind)
     VALUES ($1, $2, $3::public.workspace_kind)
     RETURNING id`,
    [`Org ${slug}`, slug, kind],
  );
  return rows[0]!.id;
}

describe.runIf(reachable)("Gridmaster alerts and the permission actor (165, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("alerts Gridmasters about a real organization, never a sandbox clone (F-264)", async () => {
    const { rows } = await db.query<{ count: string }>(
      `SELECT count(*) FROM public.profiles WHERE platform_role = 'gridmaster'`,
    );
    const gridmasters = Number(rows[0]!.count);
    expect(gridmasters).toBeGreaterThan(0);

    const real = await insertOrg("real", `m165-real-${Date.now()}`);
    await db.query(`DELETE FROM public.organizations WHERE id = $1`, [real]);
    const sandbox = await insertOrg("sandbox", `sandbox-m165-${Date.now()}`);

    expect(await createdAlerts(real, true)).toBe(gridmasters);
    expect(await createdAlerts(sandbox)).toBe(0);
  });

  it("removes the alerts already written for sandboxes, kept or gone", async () => {
    await db.query(`DROP TRIGGER trg_notify_gridmasters_of_org_event ON public.organizations`);
    await db.query(`
      CREATE TRIGGER trg_notify_gridmasters_of_org_event
        AFTER INSERT OR UPDATE ON public.organizations
        FOR EACH ROW EXECUTE FUNCTION public.notify_gridmasters_of_org_event()`);
    const kept = await insertOrg("sandbox", `sandbox-m165-kept-${Date.now()}`);
    const real = await insertOrg("real", `m165-real-kept-${Date.now()}`);
    await db.query(`DELETE FROM public.organizations WHERE id = $1`, [kept]);
    const gone = kept;
    const live = await insertOrg("sandbox", `sandbox-m165-live-${Date.now()}`);
    expect(await createdAlerts(gone)).toBeGreaterThan(0);
    expect(await createdAlerts(live)).toBeGreaterThan(0);

    await db.query(MIGRATION);

    expect(await createdAlerts(gone)).toBe(0);
    expect(await createdAlerts(live)).toBe(0);
    expect(await createdAlerts(real)).toBeGreaterThan(0);
  });

  it("records who changed an Admin's permissions through the service role (F-266)", async () => {
    // The setup write would log too, and in one transaction both rows get the
    // same idempotency key, so it skips the ledger.
    await db.query(`SELECT set_config('app.allow_role_change', 'true', true)`);
    await db.query(
      `ALTER TABLE public.organization_memberships DISABLE TRIGGER trg_log_permission_change`,
    );
    const { rows: members } = await db.query<{ user_id: string; updated_at: string }>(
      `UPDATE public.organization_memberships
          SET org_role = 'admin', admin_permissions = '{"canViewSchedule": true}'::jsonb
        WHERE org_id = $1 AND user_id <> $2 AND archived_at IS NULL
          AND user_id = (
            SELECT user_id FROM public.organization_memberships
             WHERE org_id = $1 AND user_id <> $2 AND archived_at IS NULL
             ORDER BY user_id LIMIT 1
          )
        RETURNING user_id, updated_at::TEXT`,
      [orgId, actorId],
    );
    const target = members[0];
    if (!target) throw new Error("Need a second Mountain View member");
    await db.query(
      `ALTER TABLE public.organization_memberships ENABLE TRIGGER trg_log_permission_change`,
    );

    await db.query(`SET LOCAL ROLE service_role`);
    const stale = await db.query<{ id: string | null }>(
      `SELECT public.update_member_admin_permissions($1, $2, $3::jsonb, $4::timestamptz - interval '1 second', $5) AS id`,
      [
        orgId,
        target.user_id,
        '{"canViewSchedule": true, "canEditShifts": false}',
        target.updated_at,
        actorId,
      ],
    );
    expect(stale.rows[0]!.id).toBeNull();
    const saved = await db.query<{ id: string | null }>(
      `SELECT public.update_member_admin_permissions($1, $2, $3::jsonb, $4::timestamptz, $5) AS id`,
      [
        orgId,
        target.user_id,
        '{"canViewSchedule": true, "canEditShifts": false}',
        target.updated_at,
        actorId,
      ],
    );
    expect(saved.rows[0]!.id).not.toBeNull();
    await db.query(`RESET ROLE`);

    const { rows: ledger } = await db.query<{ changed_by_id: string | null; change_type: string }>(
      `SELECT changed_by_id, change_type FROM public.role_change_log
        WHERE org_id = $1 AND target_user_id = $2
          AND permissions_after->>'canEditShifts' = 'false'`,
      [orgId, target.user_id],
    );
    expect(ledger[0]).toEqual({ changed_by_id: actorId, change_type: "permission_change" });
    const { rows: setting } = await db.query<{ value: string | null }>(
      `SELECT NULLIF(current_setting('app.permission_changed_by', true), '') AS value`,
    );
    expect(setting[0]!.value).toBeNull();
  });

  it("lets only the service role call the permissions function, and returns change_type", async () => {
    const { rows } = await db.query<{ service: boolean; signed_in: boolean; anon: boolean }>(
      `SELECT
         has_function_privilege('service_role', 'public.update_member_admin_permissions(uuid,uuid,jsonb,timestamptz,uuid)', 'EXECUTE') AS service,
         has_function_privilege('authenticated', 'public.update_member_admin_permissions(uuid,uuid,jsonb,timestamptz,uuid)', 'EXECUTE') AS signed_in,
         has_function_privilege('anon', 'public.update_member_admin_permissions(uuid,uuid,jsonb,timestamptz,uuid)', 'EXECUTE') AS anon`,
    );
    expect(rows[0]).toEqual({ service: true, signed_in: false, anon: false });

    const { rows: columns } = await db.query<{ name: string }>(
      `SELECT unnest(proargnames) AS name FROM pg_proc
        WHERE proname = 'get_audit_log' AND pronamespace = 'public'::regnamespace`,
    );
    expect(columns.map((column) => column.name)).toContain("change_type");
    const { rows: grants } = await db.query<{ signed_in: boolean; anon: boolean }>(
      `SELECT
         has_function_privilege('authenticated', 'public.get_audit_log(uuid,integer,integer,uuid)', 'EXECUTE') AS signed_in,
         has_function_privilege('anon', 'public.get_audit_log(uuid,integer,integer,uuid)', 'EXECUTE') AS anon`,
    );
    expect(grants[0]).toEqual({ signed_in: true, anon: false });
  });
});
