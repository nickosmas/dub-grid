// @vitest-environment node

/**
 * Migration 201: an archived department stays on the people who hold it, and a
 * publish may run past the API's own statement timeout (F-306, F-310). Runs in
 * a transaction that rolls back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";

async function connect(): Promise<Client | null> {
  const client = new Client({ connectionString: DB_URL });
  try {
    await client.connect();
    await client.query("SELECT 1 FROM public.employees LIMIT 1");
    return client;
  } catch {
    await client.end().catch(() => undefined);
    return null;
  }
}

const db = await connect();

describe.skipIf(!db)("migration 201", () => {
  let empId: string;
  let orgId: string;
  let archivedId: string;
  let otherArchivedId: string;

  beforeAll(async () => {
    await db!.query("BEGIN");
    const { rows } = await db!.query<{ id: string; org_id: string }>(
      `SELECT employee.id, employee.org_id
         FROM public.employees AS employee
         JOIN public.organizations AS org ON org.id = employee.org_id
        WHERE org.slug = 'calmhaven' AND employee.archived_at IS NULL
          AND employee.status = 'active'
        ORDER BY employee.id LIMIT 1`,
    );
    empId = rows[0]!.id;
    orgId = rows[0]!.org_id;
    const add = async (name: string) =>
      (
        await db!.query<{ id: string }>(
          `INSERT INTO public.departments (org_id, name, type) VALUES ($1, $2, 'scheduled')
           RETURNING id`,
          [rows[0]!.org_id, name],
        )
      ).rows[0]!.id;
    archivedId = await add("Migration 201 held");
    otherArchivedId = await add("Migration 201 other");
    await db!.query(
      `UPDATE public.employees SET department_ids = ARRAY[$2]::bigint[] WHERE id = $1`,
      [empId, archivedId],
    );
    await db!.query(`UPDATE public.departments SET archived_at = now() WHERE id = ANY($1)`, [
      [archivedId, otherArchivedId],
    ]);
  });

  afterAll(async () => {
    await db?.query("ROLLBACK").catch(() => undefined);
    await db?.end();
  });

  const save = (ids: string[]) =>
    db!.query(
      `UPDATE public.employees SET department_ids = $2::bigint[], phone = '' WHERE id = $1`,
      [empId, ids],
    );

  it("saves a person who still holds an archived department", async () => {
    await expect(save([archivedId])).resolves.toMatchObject({ rowCount: 1 });
  });

  it("refuses to add another archived department", async () => {
    await db!.query("SAVEPOINT before_refusal");
    await expect(save([archivedId, otherArchivedId])).rejects.toThrow("Invalid department_ids");
    await db!.query("ROLLBACK TO SAVEPOINT before_refusal");
  });

  it("lets someone join on an invitation that names a department archived since", async () => {
    const email = "invited-201@dubgrid.test";
    const { rows: active } = await db!.query<{ id: string }>(
      `INSERT INTO public.departments (org_id, name, type)
       VALUES ($1, 'Migration 201 active', 'scheduled') RETURNING id`,
      [orgId],
    );
    const { rows: later } = await db!.query<{ id: string }>(
      `INSERT INTO public.departments (org_id, name, type)
       VALUES ($1, 'Migration 201 later', 'scheduled') RETURNING id`,
      [orgId],
    );
    const { rows: users } = await db!.query<{ id: string }>(
      `INSERT INTO auth.users (id, instance_id, aud, role, email)
       VALUES (gen_random_uuid(), '00000000-0000-0000-0000-000000000000',
               'authenticated', 'authenticated', $1)
       RETURNING id`,
      [email],
    );
    const { rows: invitations } = await db!.query<{ token: string }>(
      `INSERT INTO public.invitations
         (org_id, email, role_to_assign, first_name, last_name, department_ids, invited_by)
       SELECT $1, $2, 'user', 'Invited', 'Person', $3::bigint[], m.user_id
         FROM public.organization_memberships m
        WHERE m.org_id = $1 AND m.org_role = 'super_admin'
        ORDER BY m.user_id LIMIT 1
       RETURNING token`,
      [orgId, email, [later[0]!.id, active[0]!.id]],
    );
    await db!.query(`UPDATE public.departments SET archived_at = now() WHERE id = $1`, [
      later[0]!.id,
    ]);

    await actAsAuthenticated(db!, { sub: users[0]!.id, role: "authenticated" });
    await db!.query(`SELECT public.accept_invitation($1)`, [invitations[0]!.token]);
    await db!.query("RESET ROLE");

    const { rows } = await db!.query<{ department_ids: string[] }>(
      `SELECT department_ids FROM public.organization_memberships WHERE org_id = $1 AND user_id = $2`,
      [orgId, users[0]!.id],
    );
    expect(rows[0]!.department_ids.map(String)).toEqual([String(active[0]!.id)]);
  });

  it("gives a publish 45 seconds and keeps its search path", async () => {
    const { rows } = await db!.query<{ proconfig: string[] }>(
      `SELECT proconfig FROM pg_proc
        WHERE oid = 'public.publish_schedule(uuid,date,date,uuid)'::regprocedure`,
    );
    expect(rows[0]!.proconfig).toEqual(
      expect.arrayContaining(["search_path=public", "statement_timeout=45s"]),
    );
  });
});
