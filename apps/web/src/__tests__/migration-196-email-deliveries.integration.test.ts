// @vitest-environment node

/**
 * Migration 196: email records are the server's alone, and only move forward
 * however late or often the provider reports. Runs on the seeded local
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

const RECORD = `SELECT public.record_email_delivery(
  'email-1', 'Person@Example.com', 'Hello', $1, $2::timestamptz, '2026-12-28T10:00:00Z',
  $3, $4::uuid)`;
const at = (minute: number) => `2026-12-28T10:0${minute}:00Z`;

describe.runIf(reachable)("email deliveries (196, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "196");
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const kept = async () =>
    (
      await db.query(
        "SELECT recipient, status, problem, org_id FROM public.email_deliveries WHERE provider_id = 'email-1'",
      )
    ).rows;

  it("are read and written by the server alone", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await as(role, "SELECT 1 FROM public.email_deliveries")).toMatch(/permission denied/);
      expect(await as(role, RECORD, ["sent", at(0), null, null])).toMatch(/permission denied/);
    }
    expect(await as("service_role", RECORD, ["sent", at(0), null, null])).toBeNull();
  });

  it("move forward only, whatever order the events come in", async () => {
    const { rows } = await db.query<{ id: string }>(
      "SELECT id FROM public.organizations ORDER BY id LIMIT 1",
    );
    const org = rows[0]!.id;
    await db.query(RECORD, ["delivered", at(2), null, null]);
    await db.query(RECORD, ["sent", at(0), null, org]);
    await db.query(RECORD, ["delayed", at(1), "Try later", null]);
    expect(await kept()).toEqual([
      { recipient: "person@example.com", status: "delivered", problem: null, org_id: org },
    ]);
    await db.query(RECORD, ["bounced", at(3), "No such mailbox", null]);
    await db.query(RECORD, ["bounced", at(4), "Again", null]);
    expect(await kept()).toEqual([
      {
        recipient: "person@example.com",
        status: "bounced",
        problem: "No such mailbox",
        org_id: org,
      },
    ]);
  });

  it("point only to an invitation of their own organization, and outlive it", async () => {
    const { rows: orgs } = await db.query<{ id: string }>(
      "SELECT id FROM public.organizations ORDER BY id LIMIT 2",
    );
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.invitations (org_id, email, role_to_assign, expires_at)
       VALUES ($1, 'email-delivery@example.com', 'user', now() + interval '1 day') RETURNING id`,
      [orgs[0]!.id],
    );
    const insert = `INSERT INTO public.email_deliveries
      (provider_id, recipient, subject, status, status_at, sent_at, org_id, invitation_id)
      VALUES ('email-1', 'person@example.com', 'Hello', 'sent', now(), now(), $1, $2)`;
    for (const org of [orgs[1]!.id, null]) {
      await db.query("SAVEPOINT refused");
      await expect(db.query(insert, [org, rows[0]!.id])).rejects.toThrow(/violates/);
      await db.query("ROLLBACK TO SAVEPOINT refused");
    }
    await db.query(insert, [orgs[0]!.id, rows[0]!.id]);
    await db.query("DELETE FROM public.invitations WHERE id = $1", [rows[0]!.id]);
    expect(await kept()).toMatchObject([{ org_id: orgs[0]!.id }]);
  });
});
