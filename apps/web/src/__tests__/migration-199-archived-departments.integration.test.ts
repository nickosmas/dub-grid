// @vitest-environment node

/**
 * Migration 199: an archived department stays on the people who hold it, and a
 * publish may run past the API's own statement timeout (F-306, F-310). Runs in
 * a transaction that rolls back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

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
    await client.query("SELECT 1 FROM public.employees LIMIT 1");
    return client;
  } catch {
    await client.end().catch(() => undefined);
    return null;
  }
}

const db = await connect();

describe.skipIf(!db)("migration 199", () => {
  let empId: string;
  let archivedId: string;
  let otherArchivedId: string;

  beforeAll(async () => {
    await db!.query("BEGIN");
    await db!.query(
      readFileSync(migrationPath("199_archived_departments_and_publish_time.sql"), "utf8"),
    );
    const { rows } = await db!.query<{ id: string; org_id: string }>(
      `SELECT employee.id, employee.org_id
         FROM public.employees AS employee
         JOIN public.organizations AS org ON org.id = employee.org_id
        WHERE org.slug = 'calmhaven' AND employee.archived_at IS NULL
          AND employee.status = 'active'
        ORDER BY employee.id LIMIT 1`,
    );
    empId = rows[0]!.id;
    const add = async (name: string) =>
      (
        await db!.query<{ id: string }>(
          `INSERT INTO public.departments (org_id, name, type) VALUES ($1, $2, 'scheduled')
           RETURNING id`,
          [rows[0]!.org_id, name],
        )
      ).rows[0]!.id;
    archivedId = await add("Migration 199 held");
    otherArchivedId = await add("Migration 199 other");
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

  it("gives a publish 55 seconds and keeps its search path", async () => {
    const { rows } = await db!.query<{ proconfig: string[] }>(
      `SELECT proconfig FROM pg_proc
        WHERE oid = 'public.publish_schedule(uuid,date,date,uuid)'::regprocedure`,
    );
    expect(rows[0]!.proconfig).toEqual(
      expect.arrayContaining(["search_path=public", "statement_timeout=55s"]),
    );
  });
});
