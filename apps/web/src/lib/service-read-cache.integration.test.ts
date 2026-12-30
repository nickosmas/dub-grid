// @vitest-environment node

/**
 * The settings cache survives the RPCs named in READ_ONLY_RPCS, so none of
 * them may be able to write. Postgres refuses a write from a STABLE function.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { READ_ONLY_RPCS } from "./service-read-cache";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;

async function connect(): Promise<Client | null> {
  const client = new Client(DB_CONFIG);
  try {
    await client.connect();
    return client;
  } catch {
    return null;
  }
}

const db = await connect();

describe.skipIf(!db)("the RPCs that don't empty the settings cache", () => {
  it("can't write", async () => {
    const { rows } = await db!.query<{ name: string; writes: boolean }>(
      `SELECT proname AS name, bool_or(provolatile = 'v') AS writes
         FROM pg_proc
        WHERE pronamespace = 'public'::regnamespace AND proname = ANY($1)
        GROUP BY proname ORDER BY proname`,
      [[...READ_ONLY_RPCS]],
    );
    await db!.end();
    expect(rows).toEqual([...READ_ONLY_RPCS].sort().map((name) => ({ name, writes: false })));
  });
});
