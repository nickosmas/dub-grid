// @vitest-environment node

/**
 * Migration 218: saving someone's shift or job preferences reaches open pages
 * in the organization, and reading "Your schedule changed" reaches only that
 * person's own devices. Runs in a transaction that is rolled back. Skipped when
 * the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { beginWithLocks } from "./helpers/migration-locks";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const MIGRATION = readFileSync(
  path.resolve(
    __dirname,
    "../../../../supabase/migrations/218_live_preferences_and_seen_changes.sql",
  ),
  "utf8",
);
const db = new Client({ connectionString: DB_URL });
const reachable = await db.connect().then(
  () => true,
  () => false,
);

describe.runIf(reachable)("live preferences and seen changes (218, live DB)", () => {
  let person: { employee: string; org: string; user: string };

  beforeAll(async () => {
    const { rows } = await db.query(
      `SELECT e.id AS employee, e.org_id AS org, u.id AS user
         FROM auth.users u JOIN public.employees e ON e.user_id = u.id
        WHERE u.email = 'qa-regular@dubgrid.test' ORDER BY e.org_id LIMIT 1`,
    );
    if (!rows[0]) throw new Error("No QA user; run npm run db:reset");
    person = rows[0];
  });
  beforeEach(async () => {
    await beginWithLocks(db, [
      "public.employee_shift_preferences",
      "public.employee_job_preferences",
      "public.schedule_change_views",
    ]);
    await db.query(MIGRATION);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });
  afterAll(() => db.end());

  const topics = async (table: string) => {
    const { rows } = await db.query<{ topic: string }>(
      `SELECT DISTINCT topic FROM realtime.messages
        WHERE inserted_at >= LOCALTIMESTAMP AND payload->>'table' = $1 ORDER BY topic`,
      [table],
    );
    return rows.map(({ topic }) => topic);
  };

  it.each([
    ["employee_shift_preferences", "shift_ids"],
    ["employee_job_preferences", "job_ids"],
  ])("tells the organization when %s change", async (table, column) => {
    const { rows } = await db.query(
      `SELECT id FROM public.jobs WHERE org_id = $1 ORDER BY id LIMIT 1`,
      [person.org],
    );
    const { rows: shifts } = await db.query(
      `SELECT id FROM public.shift_categories WHERE org_id = $1 ORDER BY id LIMIT 1`,
      [person.org],
    );
    const id = (column === "job_ids" ? rows : shifts)[0]?.id ?? 1;
    await db.query(`DELETE FROM public.${table} WHERE employee_id = $1`, [person.employee]);
    await db.query(
      `INSERT INTO public.${table} (employee_id, org_id, mode, ${column})
       VALUES ($1, $2, 'prefers', ARRAY[$3]::bigint[])`,
      [person.employee, person.org, id],
    );
    expect(await topics(table)).toContain(`org:${person.org}`);
  });

  it("tells only the reader's own devices that the changes were read", async () => {
    await db.query(
      `INSERT INTO public.schedule_change_views (org_id, user_id, seen_at) VALUES ($1, $2, now())
       ON CONFLICT (org_id, user_id) DO UPDATE SET seen_at = EXCLUDED.seen_at`,
      [person.org, person.user],
    );
    expect(await topics("schedule_change_views")).toEqual([`user:${person.user}`]);
  });
});
