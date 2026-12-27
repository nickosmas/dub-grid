// @vitest-environment node

/**
 * Migration 189: an entry an organization reads no longer holds who on the
 * DubGrid team acted, past ones included, and Gridmaster loses nothing.
 *
 * Runs inside BEGIN/ROLLBACK. Skipped when the local Postgres is unreachable
 * (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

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

describe.runIf(db)("clearing the private copies (189, live DB)", () => {
  const org = randomUUID();
  const teamMember = randomUUID();
  const customer = randomUUID();
  const migration = readFileSync(
    path.resolve(process.cwd(), "../../supabase/migrations/189_clear_private_activity_copies.sql"),
    "utf8",
  );

  async function record(orgId: string | null, actorId: string, details: object): Promise<string> {
    const { rows } = await db!.query(
      `INSERT INTO public.audit_log
         (org_id, actor_id, actor_email, action, resource_type, details, ip_address, user_agent)
       VALUES ($1, $2, 'who@example.test', 'org.suspended', 'organization', $3, '203.0.113.9', 'Browser')
       RETURNING id`,
      [orgId, actorId, details],
    );
    return rows[0].id;
  }

  const read = async (table: string, id: string) =>
    (await db!.query(`SELECT * FROM public.${table} WHERE id = $1`, [id])).rows[0];

  const details = { from: "active", reason: "Private" };
  const whole = {
    actor_email: "who@example.test",
    ip_address: "203.0.113.9",
    user_agent: "Browser",
    details,
  };
  const cleared = {
    by_dubgrid: true,
    actor_id: null,
    actor_email: null,
    ip_address: null,
    user_agent: null,
  };
  let past: string;
  let pastCustomer: string;

  async function expectCleared(id: string) {
    const shared = await read("audit_log", id);
    expect(shared).toMatchObject(cleared);
    expect(shared.details).toEqual({ from: "active" });
    expect(await read("audit_log_full", id)).toMatchObject({ ...whole, actor_id: teamMember });
  }

  beforeAll(async () => {
    await db!.query("BEGIN");
    for (const id of [teamMember, customer]) {
      await db!.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, `${id}@x.test`]);
      await db!.query("INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
    }
    await db!.query("ALTER TABLE public.platform_role_assignments DISABLE TRIGGER USER");
    await db!.query(
      "INSERT INTO public.platform_role_assignments (user_id, role) VALUES ($1, 'support')",
      [teamMember],
    );
    await db!.query("ALTER TABLE public.platform_role_assignments ENABLE TRIGGER USER");
    await db!.query("INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Clear', $2)", [
      org,
      `clear-${org.slice(0, 8)}`,
    ]);
    // As 188 left entries: copied, with the originals still in the log.
    past = await record(org, teamMember, details);
    await db!.query(
      `UPDATE public.audit_log
          SET actor_id = $2, actor_email = 'who@example.test', ip_address = '203.0.113.9',
              user_agent = 'Browser', details = $3
        WHERE id = $1`,
      [past, teamMember, details],
    );
    pastCustomer = await record(org, customer, details);
    await db!.query(migration);
  });

  afterAll(async () => {
    await db!.query("ROLLBACK");
    await db!.end();
  });

  it("clears past entries and loses nothing Gridmaster reads", async () => {
    await expectCleared(past);
  });

  it("keeps who acted out of new entries", async () => {
    await expectCleared(await record(org, teamMember, details));
  });

  it("leaves an organization's own entries alone", async () => {
    const untouched = { ...whole, actor_id: customer, by_dubgrid: false };
    expect(await read("audit_log", pastCustomer)).toMatchObject(untouched);
    expect(await read("audit_log", await record(org, customer, details))).toMatchObject(untouched);
  });

  it("leaves an entry of no organization whole, since only DubGrid reads it", async () => {
    const id = await record(null, teamMember, details);
    expect(await read("audit_log", id)).toMatchObject({ ...whole, actor_id: teamMember });
  });

  it("still records a team member's sign-in to an organization once", async () => {
    const signIn = async () => {
      const { rows } = await db!.query(
        "SELECT public.record_sign_in_once($1, $2, $3) AS recorded",
        [teamMember, org, { sessionHash: "session-hash" }],
      );
      return rows[0].recorded;
    };
    expect(await signIn()).toBe(true);
    expect(await signIn()).toBe(false);
  });

  it("clears nothing when an entry has no private copy", async () => {
    await db!.query("SAVEPOINT missing");
    await db!.query("DELETE FROM public.audit_log_private WHERE audit_id = $1", [past]);
    await expect(db!.query(migration)).rejects.toThrow("has no private copy");
    await db!.query("ROLLBACK TO SAVEPOINT missing");
  });
});
