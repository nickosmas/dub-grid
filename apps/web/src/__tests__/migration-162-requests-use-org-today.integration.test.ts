// @vitest-environment node

/**
 * Migration 162 (F-261): asking, accepting and approving a request go by the
 * organization's day, not the database's UTC date. Each case runs 162 from
 * its file inside BEGIN/ROLLBACK against the seeded local database, with the
 * session's date set a day ahead of the organization's, as a UTC database is
 * during a US evening.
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

async function probeDb(): Promise<boolean> {
  const probe = new Client(DB_CONFIG);
  try {
    await probe.connect();
    await probe.query("SELECT 1 FROM public.shift_requests LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("162_requests_use_org_today.sql"), "utf8");

const REQUEST_FUNCTIONS = [
  "create_shift_request_unguarded",
  "respond_to_shift_request_unguarded",
  "resolve_shift_request_unchecked",
];

let db: Client;
let orgId: string;
let requesterId: string;

/**
 * An organization clock between 10:00 and 22:00, so that a session at
 * UTC+14 is already on a later date while a late shift today hasn't started.
 * Etc/GMT+k is UTC-k; k = 0..12 always reaches that window.
 */
function orgTimeZoneBehindSession(now: Date): string {
  const hour = now.getUTCHours();
  for (let k = 0; k <= 12; k += 1) {
    const local = (hour - k + 24) % 24;
    if (local >= 10 && local <= 21) return `Etc/GMT+${k}`;
  }
  throw new Error(`No offset puts the organization between 10:00 and 22:00 at ${hour}:00 UTC`);
}

async function createRequestError(day: string): Promise<string> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(`SELECT public.create_shift_request_unguarded($1, 'calloff', $2, $3::date)`, [
      orgId,
      requesterId,
      day,
    ]);
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
  }
}

describe.skipIf(!reachable)("162 requests use the organization's day", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    const { rows } = await db.query<{ orgId: string; empId: string }>(
      `SELECT o.id AS "orgId", e.id AS "empId"
         FROM public.organizations o
         JOIN public.employees e ON e.org_id = o.id
        WHERE o.slug = 'calmhaven' AND e.status = 'active' AND e.archived_at IS NULL
        ORDER BY e.seniority, e.id
        LIMIT 1`,
    );
    if (!rows[0]) throw new Error("Calm Haven needs an active person. Run npm run db:reset");
    ({ orgId, empId: requesterId } = rows[0]);
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    await db.query(`UPDATE public.organizations SET timezone = $2 WHERE id = $1`, [
      orgId,
      orgTimeZoneBehindSession(new Date()),
    ]);
    await db.query("SET LOCAL timezone = 'Etc/GMT-14'");
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("runs while the database's date is ahead of the organization's", async () => {
    const { rows } = await db.query<{ ahead: boolean }>(
      `SELECT CURRENT_DATE > public.org_today($1) AS ahead`,
      [orgId],
    );
    expect(rows[0].ahead).toBe(true);
  });

  it("doesn't call the organization's today past", async () => {
    const { rows } = await db.query<{ today: string }>(
      `SELECT public.org_today($1)::text AS today`,
      [orgId],
    );
    expect(await createRequestError(rows[0].today)).not.toMatch(/past shift/);
  });

  it("still refuses the organization's yesterday", async () => {
    const { rows } = await db.query<{ yesterday: string }>(
      `SELECT (public.org_today($1) - 1)::text AS yesterday`,
      [orgId],
    );
    expect(await createRequestError(rows[0].yesterday)).toMatch(
      /Cannot create a request for a past shift/,
    );
  });

  it("leaves no request function on the database's date", async () => {
    const { rows } = await db.query<{ name: string; definition: string }>(
      `SELECT p.proname AS name, pg_get_functiondef(p.oid) AS definition
         FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1::text[])`,
      [REQUEST_FUNCTIONS],
    );
    expect(rows.map((row) => row.name).sort()).toEqual([...REQUEST_FUNCTIONS].sort());
    for (const row of rows) expect(row.definition, row.name).not.toMatch(/CURRENT_DATE/i);
  });
});
