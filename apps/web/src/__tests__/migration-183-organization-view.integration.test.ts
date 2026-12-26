// @vitest-environment node

/**
 * Migration 183: a view-only look is the server's record alone, one open per
 * sign-in, always with a reason.
 *
 * Runs inside BEGIN/ROLLBACK. Skipped when the local Postgres is unreachable
 * (CI without Supabase).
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

describe.runIf(db)("viewing an organization (183, live DB)", () => {
  const viewer = randomUUID();
  const org = randomUUID();
  const signIn = randomUUID();

  beforeAll(async () => {
    await db!.query("BEGIN");
    const { rows } = await db!.query(
      "SELECT to_regclass('public.organization_view_sessions') AS found",
    );
    if (!rows[0].found) {
      await db!.query(readFileSync(migrationPath("183_organization_view_sessions.sql"), "utf8"));
    }
    await db!.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [
      viewer,
      `${viewer}@example.test`,
    ]);
    await db!.query(`INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING`, [
      viewer,
    ]);
    await db!.query(`INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'View', $2)`, [
      org,
      `view-${org.slice(0, 8)}`,
    ]);
  });

  afterAll(async () => {
    await db!.query("ROLLBACK");
    await db!.end();
  });

  /** Runs one statement that may fail without ending the outer transaction. */
  async function attempt(sql: string, values: unknown[] = []): Promise<string | null> {
    await db!.query("SAVEPOINT attempt");
    try {
      await db!.query(sql, values);
      await db!.query("RELEASE SAVEPOINT attempt");
      return null;
    } catch (error) {
      await db!.query("ROLLBACK TO SAVEPOINT attempt");
      return (error as { code?: string }).code ?? "unknown";
    }
  }

  const open = (reason: string, target: string | null = null) =>
    attempt(
      `INSERT INTO public.organization_view_sessions
         (viewer_id, auth_session_id, org_id, org_role, target_user_id, reason)
       VALUES ($1, $2, $3, 'user', $4, $5)`,
      [viewer, signIn, org, target, reason],
    );

  it("needs a reason, a different person, and no other open view", async () => {
    expect(await open("short")).toBe("23514");
    expect(await open("A long enough reason", viewer)).toBe("23514");
    expect(await open("A long enough reason")).toBeNull();
    expect(await open("A long enough reason")).toBe("23505");
    await db!.query("UPDATE public.organization_view_sessions SET ended_at = now()");
    expect(await open("A long enough reason")).toBeNull();
  });

  it("is out of reach of anyone signed in", async () => {
    await db!.query("SAVEPOINT as_member");
    await db!.query("SET LOCAL ROLE authenticated");
    expect(await attempt("SELECT 1 FROM public.organization_view_sessions")).toBe("42501");
    expect(await attempt("UPDATE public.organization_view_sessions SET ended_at = NULL")).toBe(
      "42501",
    );
    await db!.query("ROLLBACK TO SAVEPOINT as_member");
  });
});
