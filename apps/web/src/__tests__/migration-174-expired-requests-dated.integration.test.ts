// @vitest-environment node

/**
 * Migration 174: an expired request is dated when it lapsed, so past requests
 * sort by it. Each case runs 174 from its file inside BEGIN/ROLLBACK against
 * the seeded local database.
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

const MIGRATION = readFileSync(migrationPath("174_expired_requests_dated.sql"), "utf8");

let db: Client;
let fx: { orgId: string; requesterId: string; state: unknown };

/** A waiting pickup that lapsed `hoursAgo` hours ago. */
async function lapsedPickup(hoursAgo: number): Promise<{ id: string; expires: number }> {
  const { rows } = await db.query<{ id: string; expires: Date }>(
    `INSERT INTO public.shift_requests
       (org_id, type, status, requester_emp_id, requester_shift_date, requester_state)
     VALUES ($1, 'pickup', 'open', $2, current_date + 30, $3::jsonb)
     RETURNING id, expires_at AS expires`,
    [fx.orgId, fx.requesterId, JSON.stringify(fx.state)],
  );
  const { rows: moved } = await db.query<{ expires: Date }>(
    `UPDATE public.shift_requests
        SET created_at = now() - make_interval(hours => $2 + 72),
            expires_at = now() - make_interval(hours => $2)
      WHERE id = $1 RETURNING expires_at AS expires`,
    [rows[0].id, hoursAgo],
  );
  return { id: rows[0].id, expires: moved[0].expires.getTime() };
}

async function answeredAt(id: string): Promise<number | null> {
  const { rows } = await db.query<{ at: Date | null }>(
    "SELECT resolved_at AS at FROM public.shift_requests WHERE id = $1",
    [id],
  );
  return rows[0].at?.getTime() ?? null;
}

describe.skipIf(!reachable)("174 an expired request is dated when it lapsed", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    const { rows } = await db.query<{ orgId: string; requesterId: string; state: unknown }>(
      `SELECT r.org_id AS "orgId", r.requester_emp_id AS "requesterId", r.requester_state AS state
         FROM public.shift_requests r JOIN public.organizations o ON o.id = r.org_id
        WHERE o.slug = 'calmhaven' AND r.type = 'pickup' ORDER BY r.created_at LIMIT 1`,
    );
    if (!rows[0]) throw new Error("Calm Haven needs a seeded pickup. Run npm run db:reset");
    fx = rows[0];
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("dates a request the sweeper marks expired by when it lapsed", async () => {
    await db.query(MIGRATION);
    const request = await lapsedPickup(5);
    await db.query("UPDATE public.shift_requests SET status = 'expired' WHERE id = $1", [
      request.id,
    ]);
    expect(await answeredAt(request.id)).toBe(request.expires);
  });

  it("keeps an answered time that was already set", async () => {
    await db.query(MIGRATION);
    const request = await lapsedPickup(5);
    await db.query(
      "UPDATE public.shift_requests SET status = 'expired', resolved_at = '2026-01-02T03:04:05Z' WHERE id = $1",
      [request.id],
    );
    expect(await answeredAt(request.id)).toBe(Date.parse("2026-01-02T03:04:05Z"));
  });

  it("dates requests that expired before it, and leaves waiting ones", async () => {
    const expired = await lapsedPickup(48);
    const waiting = await lapsedPickup(1);
    // As the sweeper left them before 174 (CI has 174 applied).
    await db.query("SET LOCAL session_replication_role = replica");
    await db.query("UPDATE public.shift_requests SET status = 'expired' WHERE id = $1", [
      expired.id,
    ]);
    await db.query("SET LOCAL session_replication_role = origin");
    expect(await answeredAt(expired.id)).toBeNull();

    await db.query(MIGRATION);

    expect(await answeredAt(expired.id)).toBe(expired.expires);
    expect(await answeredAt(waiting.id)).toBeNull();
  });
});
