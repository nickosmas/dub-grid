// @vitest-environment node

/** Migration 200: a message reaches only the organizations it was sent to, and only the server reads it. */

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

async function refusal(sql: string, params: unknown[] = [], role?: string): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    if (role) await db.query(`SET LOCAL ROLE ${role}`);
    await db.query(sql, params);
    if (role) await db.query("RESET ROLE");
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

describe.runIf(reachable)("messages to customers (200, live DB)", () => {
  const sender = "0d200000-0000-4000-8000-000000000001";
  const org = "0d200000-0000-4000-8000-0000000000aa";
  const send = (orgIds: string[] | null, more: { audience?: string; ends?: string } = {}) =>
    refusal(
      "SELECT public.send_platform_message(' Hello ', $1, $2::uuid[], $3::timestamptz, $4)",
      [more.audience ?? "everyone", orgIds, more.ends ?? "2099-01-01", sender],
      "service_role",
    );
  const saved = async () =>
    (
      await db.query(
        `SELECT body, every_organization, count(o.org_id)::int AS organizations
         FROM public.platform_messages m
         LEFT JOIN public.platform_message_organizations o ON o.message_id = m.id
         WHERE m.created_by = $1 GROUP BY m.id`,
        [sender],
      )
    ).rows;

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "200");
    await db.query(
      "INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Messages 200', 'messages-200')",
      [org],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("are the server's alone", async () => {
    for (const table of ["platform_messages", "platform_message_organizations"]) {
      for (const role of ["anon", "authenticated"]) {
        expect(await refusal(`SELECT 1 FROM public.${table}`, [], role)).toMatch(
          /permission denied/,
        );
      }
    }
    expect(
      await refusal(
        "SELECT public.send_platform_message('Hi', 'everyone', NULL, now() + interval '1 day', $1)",
        [sender],
        "authenticated",
      ),
    ).toMatch(/permission denied/);
  });

  it("go to every organization, or to the chosen ones once each", async () => {
    expect(await send(null)).toBeNull();
    expect(await saved()).toEqual([{ body: "Hello", every_organization: true, organizations: 0 }]);
    await db.query("DELETE FROM public.platform_messages WHERE created_by = $1", [sender]);
    expect(await send([org, org])).toBeNull();
    expect(await saved()).toEqual([{ body: "Hello", every_organization: false, organizations: 1 }]);
  });

  it("never turn into a message to everyone when their organization goes", async () => {
    await send([org]);
    await db.query("DELETE FROM public.organizations WHERE id = $1", [org]);
    expect(await saved()).toEqual([{ body: "Hello", every_organization: false, organizations: 0 }]);
  });

  it("refuse no organizations, a made-up audience and a day that has passed", async () => {
    expect(await send([])).toMatch(/MESSAGE_WITHOUT_ORGANIZATIONS/);
    expect(await send(null, { audience: "staff" })).toMatch(/check constraint/);
    expect(await send(null, { ends: "2020-01-01" })).toMatch(/check constraint/);
    expect(await saved()).toEqual([]);
  });
});
