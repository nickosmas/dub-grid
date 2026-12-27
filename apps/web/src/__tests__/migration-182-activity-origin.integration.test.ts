// @vitest-environment node

/**
 * Migration 182: a completed sign-in keeps its address and browser in the
 * row's own columns, erasing a person clears both from what they did, and an
 * organization's alerts reach the team role whose work they are.
 *
 * Runs the migration inside BEGIN/ROLLBACK. Skipped when the local Postgres is
 * unreachable (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";
import { restoreProfilePlatformColumns } from "./helpers/profile-platform-columns";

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
    await restoreProfilePlatformColumns(db!);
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

  it("sends an organization's alerts to the team role whose work they are", async () => {
    const people = { operations: randomUUID(), billing: randomUUID(), left: randomUUID() };
    for (const id of Object.values(people)) {
      await db!.query(
        `INSERT INTO auth.users (id, email) VALUES ($1::uuid, $1::text || '@example.test')`,
        [id],
      );
      await db!.query(`INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING`, [id]);
    }
    await db!.query(
      `INSERT INTO public.platform_role_assignments (user_id, role, revoked_at)
       VALUES ($1, 'operations', NULL), ($2, 'billing', NULL), ($3, 'billing', now())`,
      [people.operations, people.billing, people.left],
    );
    const { rows: orgs } = await db!.query(
      `INSERT INTO public.organizations (name, slug) VALUES ('Alert Test', 'alert-test-182') RETURNING id`,
    );
    await db!.query(`UPDATE public.organizations SET trial_started_at = now() WHERE id = $1`, [
      orgs[0].id,
    ]);

    const { rows: alerts } = await db!.query(
      `SELECT user_id, type FROM public.notifications WHERE user_id = ANY($1) ORDER BY type`,
      [Object.values(people)],
    );
    expect(alerts).toEqual([
      { user_id: people.operations, type: "org_created" },
      { user_id: people.billing, type: "org_trial_started" },
    ]);
  });
});
