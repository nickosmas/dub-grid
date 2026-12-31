// @vitest-environment node

/**
 * Migration 216: anyone signed in hears that DubGrid's switches or messages
 * changed, and only the server can say so. Runs in a transaction that is rolled
 * back. Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const migration = (file: string) =>
  readFileSync(path.resolve(__dirname, `../../../../supabase/migrations/${file}`), "utf8");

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
let viewer: { id: string; org: string };

describe.runIf(reachable)("the everyone topic (216, live DB)", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    await db.query("SET default_transaction_read_only = on");
    const { rows } = await db.query(
      `SELECT u.id, m.org_id AS org FROM auth.users u
         JOIN public.organization_memberships m ON m.user_id = u.id
        WHERE u.email = 'qa-regular@dubgrid.test' ORDER BY m.org_id LIMIT 1`,
    );
    if (!rows[0]) throw new Error("No QA user; run npm run db:reset");
    viewer = rows[0];
  });
  afterAll(async () => {
    await db?.end().catch(() => undefined);
  });
  beforeEach(async () => {
    await db.query(`BEGIN READ WRITE; ${migration("216_everyone_hears_platform_changes.sql")}`);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const heard = async () =>
    (
      await db.query<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM realtime.messages
          WHERE inserted_at >= LOCALTIMESTAMP AND topic = 'everyone'`,
      )
    ).rows.map(({ payload: { table, op, scope } }) => ({ table, op, scope }));

  const actAsViewer = () =>
    actAsAuthenticated(db, {
      sub: viewer.id,
      role: "authenticated",
      platform_role: "none",
      org_id: viewer.org,
      org_role: "user",
    });

  it("reaches a regular user, and says only which of the two changed", async () => {
    await db.query("SET LOCAL ROLE service_role");
    await db.query("SELECT public.announce_platform_change('platform_feature_flags')");
    await db.query("RESET ROLE");
    await actAsViewer();
    await db.query("SELECT set_config('realtime.topic', 'everyone', true)");
    expect(await heard()).toEqual([
      { table: "platform_feature_flags", op: "UPDATE", scope: "everyone" },
    ]);
    // Listening here opens no other topic.
    await db.query("SELECT set_config('realtime.topic', 'platform', true)");
    expect(await heard()).toEqual([]);
  });

  it("refuses an announcement from a signed-in user", async () => {
    await actAsViewer();
    await expect(
      db.query("SELECT public.announce_platform_change('platform_messages')"),
    ).rejects.toThrow(/permission denied/);
  });

  it("refuses to announce anything else", async () => {
    await expect(
      db.query("SELECT public.announce_platform_change('organizations')"),
    ).rejects.toThrow(/Unknown platform change/);
  });
});
