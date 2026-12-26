// @vitest-environment node

/**
 * Migration 182: a completed sign-in keeps its address and browser in the
 * row's own columns, and erasing a person clears both from what they did.
 *
 * Runs the migration inside BEGIN/ROLLBACK. Skipped when the local Postgres is
 * unreachable (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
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
    return client;
  } catch {
    await client.end().catch(() => undefined);
    return null;
  }
}

const db = await connect();

describe.runIf(db)("where an action came from (182, live DB)", () => {
  const actor = randomUUID();

  beforeAll(async () => {
    await db!.query("BEGIN");
    await db!.query(readFileSync(migrationPath("182_activity_origin.sql"), "utf8"));
  });

  afterAll(async () => {
    await db!.query("ROLLBACK");
    await db!.end();
  });

  async function rows() {
    const result = await db!.query(
      `SELECT host(ip_address) AS ip, user_agent, details FROM public.audit_log WHERE actor_id = $1`,
      [actor],
    );
    return result.rows;
  }

  it("records a sign-in's origin outside its details, still once a session", async () => {
    const details = JSON.stringify({
      surface: "web",
      sessionHash: "hash",
      origin: { ip_address: "203.0.113.7", user_agent: "Safari" },
    });
    const record = () =>
      db!.query(`SELECT public.record_sign_in_once($1, NULL, $2::jsonb) AS recorded`, [
        actor,
        details,
      ]);

    expect((await record()).rows[0].recorded).toBe(true);
    expect((await record()).rows[0].recorded).toBe(false);
    expect(await rows()).toEqual([
      {
        ip: "203.0.113.7",
        user_agent: "Safari",
        details: { surface: "web", sessionHash: "hash", outcome: "succeeded", reason: "accepted" },
      },
    ]);
  });

  it("clears the origin when the person's data is erased", async () => {
    await db!.query(`SELECT public.gdpr_erase_user_data($1)`, [actor]);
    expect(await rows()).toMatchObject([{ ip: null, user_agent: null }]);
  });
});
