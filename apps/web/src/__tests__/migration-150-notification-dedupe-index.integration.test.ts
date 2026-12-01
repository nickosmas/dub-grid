// @vitest-environment node

/**
 * Migration 150 (F-143): the alert dedupe's lookup (organization, type,
 * metadata key) reads `idx_notifications_org_type` instead of scanning every
 * notification. Sequential scans are turned off so the plan shows whether the
 * index can serve it at all, whatever the seed's size.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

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
    await probe.query("SELECT 1 FROM public.notifications LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

let db: Client;

describe.skipIf(!reachable)("150 the alert dedupe reads an index (live DB)", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  it("finds an organization's alert of one type through idx_notifications_org_type", async () => {
    await db.query("BEGIN");
    try {
      await db.query("SET LOCAL enable_seqscan = off");
      const { rows } = await db.query<{ "QUERY PLAN": string }>(
        `EXPLAIN SELECT id FROM public.notifications
          WHERE org_id = '00000000-0000-0000-0000-000000000001'
            AND type = 'billing_trial_ending_soon'
            AND metadata->>'subscriptionId' = 'sub_1'
          LIMIT 1`,
      );
      expect(rows.map((row) => row["QUERY PLAN"]).join("\n")).toContain(
        "idx_notifications_org_type",
      );
    } finally {
      await db.query("ROLLBACK");
    }
  });
});
