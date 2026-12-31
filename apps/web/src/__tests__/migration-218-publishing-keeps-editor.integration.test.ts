// @vitest-environment node

/**
 * Migration 218: a published day still names who last edited it, and when.
 * Everything runs in one transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const MIGRATION = readFileSync(
  fileURLToPath(
    new URL(
      "../../../../supabase/migrations/218_publishing_keeps_who_last_edited.sql",
      import.meta.url,
    ),
  ),
  "utf8",
);

async function probeDb(): Promise<boolean> {
  const probe = new Client(DB_CONFIG);
  try {
    await probe.connect();
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
const DAY = "2036-07-07";
const EDITED_AT = "2026-01-02T03:04:05.000Z";

describe.runIf(reachable)("218 publishing keeps who last edited a day", () => {
  let db: Client;
  let orgId: string;
  let publisher: string;
  let editor: string;
  let empId: string;
  let absenceIds: string[];

  async function ids(sql: string): Promise<string[]> {
    const { rows } = await db.query<{ id: string }>(sql, [orgId]);
    return rows.map((row) => row.id);
  }

  const actAs = (userId: string) =>
    db.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify(
        simulatedTokenClaims({
          sub: userId,
          role: "authenticated",
          org_id: orgId,
          org_role: "super_admin",
          platform_role: "none",
        }),
      ),
    ]);

  const saveDraft = (userId: string, absenceId: string) =>
    db.query(
      `SELECT public.write_schedule_cell_snapshot_internal(
         $1, $2, $3::date, 'draft', 'absence', '{}', '{}', $4, p_actor_id => $5)`,
      [orgId, empId, DAY, absenceId, userId],
    );

  const publish = () =>
    db.query(`SELECT public.publish_schedule($1, $2::date, $2::date, $3)`, [orgId, DAY, publisher]);

  async function cell() {
    const { rows } = await db.query<{ updated_by: string; updated_at: Date; kinds: string[] }>(
      `SELECT c.updated_by, c.updated_at, array_agg(s.snapshot_kind::text ORDER BY s.snapshot_kind) AS kinds
         FROM public.schedule_cells c JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id
        WHERE c.org_id = $1 AND c.emp_id = $2 AND c.date = $3::date GROUP BY c.id`,
      [orgId, empId, DAY],
    );
    return rows[0];
  }

  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    await db.query("BEGIN");
    await db.query(MIGRATION);
    const { rows } = await db.query<{ id: string }>(
      `SELECT id FROM public.organizations WHERE slug = 'calmhaven'`,
    );
    orgId = rows[0].id;
    [publisher] = await ids(
      `SELECT user_id AS id FROM public.organization_memberships
        WHERE org_id = $1 AND org_role = 'super_admin' AND archived_at IS NULL ORDER BY user_id LIMIT 1`,
    );
    [editor] = (
      await ids(
        `SELECT user_id AS id FROM public.organization_memberships
          WHERE org_id = $1 AND archived_at IS NULL ORDER BY user_id`,
      )
    ).filter((id) => id !== publisher);
    [empId] = await ids(
      `SELECT id FROM public.employees
        WHERE org_id = $1 AND status = 'active' AND archived_at IS NULL ORDER BY id LIMIT 1`,
    );
    absenceIds = await ids(
      `SELECT id FROM public.absence_types WHERE org_id = $1 AND archived_at IS NULL ORDER BY id LIMIT 2`,
    );

    await actAs(editor);
    await saveDraft(editor, absenceIds[0]);
    // now() stands still in a transaction, so the edit is dated by hand.
    await db.query(`ALTER TABLE public.schedule_cells DISABLE TRIGGER USER`);
    await db.query(
      `UPDATE public.schedule_cells SET updated_at = $4 WHERE org_id = $1 AND emp_id = $2 AND date = $3::date`,
      [orgId, empId, DAY, EDITED_AT],
    );
    await db.query(`ALTER TABLE public.schedule_cells ENABLE TRIGGER USER`);
    await actAs(publisher);
    await publish();
  });

  afterAll(async () => {
    await db?.query("ROLLBACK").catch(() => undefined);
    await db?.end().catch(() => undefined);
  });

  it("publishes the day and leaves its last edit alone", async () => {
    const published = await cell();
    expect(published.kinds).toEqual(["published"]);
    expect(published.updated_by).toBe(editor);
    expect(published.updated_at.toISOString()).toBe(EDITED_AT);
  });

  it("records an edit made after the publish", async () => {
    await saveDraft(publisher, absenceIds[1]);
    const edited = await cell();
    expect(edited.updated_by).toBe(publisher);
    expect(edited.updated_at.toISOString()).not.toBe(EDITED_AT);
  });
});
