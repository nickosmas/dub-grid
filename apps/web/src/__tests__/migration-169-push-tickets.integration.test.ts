// @vitest-environment node

/**
 * Migration 169 (F-273): push tickets wait for their receipt in a table only
 * the server can read or write. Runs 169 from its file inside BEGIN/ROLLBACK
 * against the local database.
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
    await probe.query("SELECT 1 FROM public.mobile_device_tokens LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("169_push_tickets.sql"), "utf8");

let db: Client;

describe.skipIf(!reachable)("migration 169: push tickets", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
    await db.query(MIGRATION);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("applies twice without failing, with row level security on", async () => {
    const { rows } = await db.query<{ rls: boolean }>(
      `SELECT relrowsecurity AS rls FROM pg_class WHERE oid = 'public.mobile_push_tickets'::regclass`,
    );
    expect(rows[0]!.rls).toBe(true);
  });

  it("is the server's alone", async () => {
    const { rows } = await db.query<{ role: string; reads: boolean; writes: boolean }>(
      `SELECT role,
              has_table_privilege(role, 'public.mobile_push_tickets', 'SELECT') AS reads,
              has_table_privilege(role, 'public.mobile_push_tickets', 'INSERT') AS writes
         FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS role`,
    );
    expect(rows).toEqual([
      { role: "anon", reads: false, writes: false },
      { role: "authenticated", reads: false, writes: false },
      { role: "service_role", reads: true, writes: true },
    ]);
  });

  it("keeps one row per ticket", async () => {
    await db.query(
      `INSERT INTO public.mobile_push_tickets (ticket_id, expo_push_token) VALUES ('t1', 'token-a')`,
    );
    await expect(
      db.query(
        `INSERT INTO public.mobile_push_tickets (ticket_id, expo_push_token) VALUES ('t1', 'token-b')`,
      ),
    ).rejects.toThrow(/duplicate key/);
  });
});
