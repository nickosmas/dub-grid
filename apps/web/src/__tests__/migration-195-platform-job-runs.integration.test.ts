// @vitest-environment node

/**
 * Migration 195: job runs are the server's alone, a missed run is recorded
 * once, and an alert about a job can be stored. Runs on the seeded local
 * database inside a transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";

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

async function as(role: string, sql: string, params: unknown[] = []): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(`SET LOCAL ROLE ${role}`);
    await db.query(sql, params);
    await db.query("RESET ROLE");
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
  }
}

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

const RECORD = `INSERT INTO public.platform_job_runs (job, started_at, outcome)
  VALUES ('trial-expiry', '2026-12-28T10:00:00Z', $1)`;

describe.runIf(reachable)("job runs (195, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "195");
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("are read and written by the server alone", async () => {
    expect(await as("service_role", RECORD, ["worked"])).toBeNull();
    for (const role of ["anon", "authenticated"]) {
      expect(await as(role, RECORD, ["worked"])).toMatch(/permission denied/);
      expect(await as(role, "SELECT 1 FROM public.platform_job_runs")).toMatch(/permission denied/);
    }
  });

  it("record a missed run once, and any number of real ones", async () => {
    expect(await as("service_role", RECORD, ["missed"])).toBeNull();
    expect(await as("service_role", RECORD, ["missed"])).toMatch(/missed_once/);
    expect(await as("service_role", RECORD, ["worked"])).toBeNull();
    expect(await as("service_role", RECORD, ["worked"])).toBeNull();
    expect(await as("service_role", RECORD, ["unknown"])).toMatch(/outcome_check/);
  });

  it("can be the subject of an alert", async () => {
    const { rows } = await db.query<{ id: string }>(
      "SELECT id FROM auth.users ORDER BY id LIMIT 1",
    );
    expect(
      await as(
        "service_role",
        `INSERT INTO public.notifications (user_id, type, title, message)
         VALUES ($1, 'platform_job_problem', 'A job', 'It failed.')`,
        [rows[0]!.id],
      ),
    ).toBeNull();
  });
});
