// @vitest-environment node

/**
 * Migration 149 (F-205): a push token ends with the session that registered
 * it. Deleting the auth session, as every sign-out path does, turns off that
 * session's token and leaves the person's other devices alone. Runs inside
 * BEGIN/ROLLBACK against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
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
    await probe.query("SELECT session_id FROM public.mobile_device_tokens LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

let db: Client;

describe.skipIf(!reachable)("149 push tokens end with their session (live DB)", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  it("turns off only the token the ended session registered", async () => {
    await db.query("BEGIN");
    try {
      const { rows } = await db.query<{ user_id: string; org_id: string }>(
        `SELECT m.user_id, m.org_id
           FROM public.organization_memberships m
           JOIN auth.users u ON u.id = m.user_id
          WHERE u.email = 'qa-super-admin@dubgrid.test'
          LIMIT 1`,
      );
      const person = rows[0];
      if (!person) throw new Error("No seed row. Run npm run db:reset");

      const endedSession = randomUUID();
      const liveSession = randomUUID();
      for (const id of [endedSession, liveSession]) {
        await db.query(
          "INSERT INTO auth.sessions (id, user_id, created_at, updated_at) VALUES ($1, $2, now(), now())",
          [id, person.user_id],
        );
      }
      const tokens = {
        ended: `ExponentPushToken[${endedSession}]`,
        live: `ExponentPushToken[${liveSession}]`,
      };
      await db.query(
        `INSERT INTO public.mobile_device_tokens (user_id, org_id, platform, expo_push_token, session_id)
         VALUES ($1, $2, 'ios', $3, $4), ($1, $2, 'android', $5, $6)`,
        [person.user_id, person.org_id, tokens.ended, endedSession, tokens.live, liveSession],
      );

      await db.query("DELETE FROM auth.sessions WHERE id = $1", [endedSession]);

      const { rows: after } = await db.query<{ expo_push_token: string; disabled: boolean }>(
        `SELECT expo_push_token, disabled_at IS NOT NULL AS disabled
           FROM public.mobile_device_tokens
          WHERE expo_push_token = ANY($1::text[])`,
        [[tokens.ended, tokens.live]],
      );
      const disabled = Object.fromEntries(after.map((row) => [row.expo_push_token, row.disabled]));
      expect(disabled).toEqual({ [tokens.ended]: true, [tokens.live]: false });
    } finally {
      await db.query("ROLLBACK");
    }
  });
});
