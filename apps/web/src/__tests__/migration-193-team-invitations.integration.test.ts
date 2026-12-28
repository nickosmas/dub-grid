// @vitest-environment node

/**
 * Migration 193: invitations to the DubGrid team are the server's alone, one
 * per account, and leave with the account. Runs on the seeded local database
 * inside a transaction that is rolled back.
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
const EMAIL = "qa-regular@dubgrid.test";
const HASH = "a".repeat(64);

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
let userId: string;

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

const invite = (role: string, hash = HASH) =>
  as(
    role,
    `INSERT INTO public.platform_team_invitations (user_id, email, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + interval '72 hours')`,
    [userId, EMAIL, hash],
  );

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
    EMAIL,
  ]);
  if (rows.length === 0) throw new Error("Local QA fixtures missing; run npm run db:reset");
  userId = rows[0]!.id;
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("team invitations (193, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "193");
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("are read and written by the server alone", async () => {
    expect(await invite("service_role")).toBeNull();
    for (const role of ["anon", "authenticated"]) {
      expect(await invite(role)).toMatch(/permission denied/);
      expect(await as(role, `SELECT 1 FROM public.platform_team_invitations`)).toMatch(
        /permission denied/,
      );
    }
  });

  it("are one per account, and hold a hash rather than a token", async () => {
    expect(await invite("service_role", "a-token-as-emailed")).toMatch(/check constraint/);
    expect(await invite("service_role")).toBeNull();
    expect(await invite("service_role", "b".repeat(64))).toMatch(/duplicate key/);
  });

  it("follow the account when it is deleted", async () => {
    const { rows } = await db.query<{ rule: string }>(
      `SELECT confdeltype AS rule FROM pg_constraint
        WHERE conrelid = 'public.platform_team_invitations'::regclass
          AND contype = 'f' AND conkey = ARRAY[(
            SELECT attnum FROM pg_attribute
             WHERE attrelid = 'public.platform_team_invitations'::regclass AND attname = 'user_id'
          )]`,
    );
    expect(rows).toEqual([{ rule: "c" }]);
  });
});
