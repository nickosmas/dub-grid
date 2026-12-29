// @vitest-environment node

/** Migration 206: a legal hold keeps the team's notes as they were before a change or deletion. */

import { randomUUID } from "node:crypto";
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
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
let db: Client;

const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});
afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("team notes on a legal hold (206, live DB)", () => {
  const held = randomUUID();
  const other = randomUUID();
  const author = randomUUID();
  const org = randomUUID();

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "206");
    await db.query(
      "INSERT INTO public.organizations (id, name, slug, workspace_kind) VALUES ($1, 'Notes 206', $2, 'real')",
      [org, `notes-${org.slice(0, 8)}`],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const hold = (column: "user_id" | "org_id", id: string) =>
    db.query(
      `INSERT INTO public.legal_holds (${column}, reason, started_by) VALUES ($1, 'Case 12', $2)`,
      [id, other],
    );
  const end = (column: "user_id" | "org_id", id: string) =>
    db.query(`UPDATE public.legal_holds SET ended_at = now(), ended_by = $1 WHERE ${column} = $2`, [
      other,
      id,
    ]);
  const note = (column: "user_id" | "org_id", id: string, body: string) =>
    db.query(
      `INSERT INTO public.platform_notes (${column}, body, created_by) VALUES ($1, $2, $3)`,
      [id, body, author],
    );
  const kept = async () =>
    (
      await rows(
        `SELECT record ->> 'body' AS body FROM public.legal_hold_records
          WHERE source = 'platform_notes' AND (user_id = ANY ($1) OR org_id = $2) ORDER BY id`,
        [[held, other, author], org],
      )
    ).map(({ body }) => body);
  const change = async () => {
    await db.query(
      "UPDATE public.platform_notes SET body = body || ', changed' WHERE created_by = $1",
      [author],
    );
    await db.query("DELETE FROM public.platform_notes WHERE created_by = $1", [author]);
  };

  it("keeps nothing without a hold", async () => {
    await note("user_id", held, "about held");
    await change();
    expect(await kept()).toEqual([]);
  });

  it("keeps each earlier version of a note about a held person, and no one else's", async () => {
    await note("user_id", held, "about held");
    await note("user_id", other, "about other");
    await hold("user_id", held);
    await change();
    expect(await kept()).toEqual(["about held", "about held, changed"]);
  });

  it("keeps what a held team member wrote about others", async () => {
    await note("user_id", other, "about other");
    await hold("user_id", author);
    await change();
    expect(await kept()).toEqual(["about other", "about other, changed"]);
  });

  it("keeps an organization's until its own hold ends", async () => {
    await note("org_id", org, "about organization");
    await hold("org_id", org);
    await hold("user_id", author);
    await db.query("DELETE FROM public.platform_notes WHERE org_id = $1", [org]);
    expect(await kept()).toEqual(["about organization", "about organization"]);
    await end("user_id", author);
    expect(await kept()).toEqual(["about organization"]);
    await end("org_id", org);
    expect(await kept()).toEqual([]);
  });
});
