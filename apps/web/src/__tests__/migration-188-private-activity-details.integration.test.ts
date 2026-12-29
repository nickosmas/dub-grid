// @vitest-environment node

/**
 * Migration 188: who on the DubGrid team acted, from where and why is kept in a
 * table only the server reads, and an organization's search never matches it.
 *
 * Runs inside BEGIN/ROLLBACK. Skipped when the local Postgres is unreachable
 * (CI without Supabase).
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";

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

describe.runIf(db)("private activity details (188, live DB)", () => {
  const org = randomUUID();
  const teamMember = randomUUID();
  const formerOwner = randomUUID();
  const customer = randomUUID();
  const teamEmail = `${teamMember}@team.test`;
  const typedReason = `typed ${randomUUID()}`;

  async function record(input: {
    actorId: string;
    email: string;
    action: string;
    details: Record<string, unknown>;
  }): Promise<string> {
    const { rows } = await db!.query(
      `INSERT INTO public.audit_log
         (org_id, actor_id, actor_email, action, resource_type, details, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, 'organization', $5, '203.0.113.9', 'Browser') RETURNING id`,
      [org, input.actorId, input.email, input.action, input.details],
    );
    return rows[0].id;
  }

  async function keptPrivately(id: string) {
    const { rows } = await db!.query("SELECT * FROM public.audit_log_private WHERE audit_id = $1", [
      id,
    ]);
    return rows[0] ?? null;
  }

  async function isMarked(id: string): Promise<boolean> {
    const { rows } = await db!.query("SELECT by_dubgrid FROM public.audit_log WHERE id = $1", [id]);
    return rows[0].by_dubgrid;
  }

  async function found(reader: string, filter: "p_target" | "p_actor_id", value: string) {
    const { rows } = await db!.query(
      `SELECT action FROM public.${reader}(p_org_id => $1, ${filter} => $2)`,
      [org, value],
    );
    return rows.map((row) => row.action);
  }

  let suspension: string;

  beforeAll(async () => {
    await db!.query("BEGIN");
    await applyMissingMigrations(db!, "198");
    for (const id of [teamMember, formerOwner, customer]) {
      await db!.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, `${id}@x.test`]);
      await db!.query("INSERT INTO public.profiles (id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
    }
    await db!.query(
      "INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Private', $2)",
      [org, `private-${org.slice(0, 8)}`],
    );
    // Sessions open only for a signed-in Gridmaster, which this one no longer is.
    await db!.query("ALTER TABLE public.impersonation_sessions DISABLE TRIGGER USER");
    await db!.query(
      `INSERT INTO public.impersonation_sessions
         (gridmaster_id, target_user_id, target_org_id, justification)
       VALUES ($1, $2, $3, 'A reason long enough')`,
      [formerOwner, customer, org],
    );
    await db!.query("ALTER TABLE public.impersonation_sessions ENABLE TRIGGER USER");
    suspension = await record({
      actorId: teamMember,
      email: teamEmail,
      action: "org.suspended",
      details: { initiated_by: "gridmaster", reason: typedReason },
    });
  });

  afterAll(async () => {
    await db!.query("ROLLBACK");
    await db!.end();
  });

  it("keeps who acted, from where and why apart from the entry", async () => {
    expect(await keptPrivately(suspension)).toMatchObject({
      actor_id: teamMember,
      actor_email: teamEmail,
      ip_address: "203.0.113.9",
      user_agent: "Browser",
      details: { reason: typedReason },
    });
  });

  it("knows a former Owner by an account they once worked in", async () => {
    const id = await record({
      actorId: formerOwner,
      email: "former@team.test",
      action: "org.updated",
      details: {},
    });
    expect(await keptPrivately(id)).toMatchObject({ actor_id: formerOwner });
    expect(await isMarked(id)).toBe(true);
  });

  it("leaves an organization's own entries as they are", async () => {
    const id = await record({
      actorId: customer,
      email: "customer@facility.test",
      action: "org.exported",
      details: { reason: "their own words" },
    });
    expect(await keptPrivately(id)).toBeNull();
    expect(await isMarked(id)).toBe(false);
    expect(await found("get_filtered_audit_log", "p_target", "their own words")).toEqual([
      "org.exported",
    ]);
    expect(await found("get_filtered_audit_log", "p_actor_id", customer)).toEqual(["org.exported"]);
  });

  it("never lets an organization find an entry by what it hides", async () => {
    expect(await found("get_filtered_audit_log", "p_target", teamEmail)).toEqual([]);
    expect(await found("get_filtered_audit_log", "p_target", typedReason)).toEqual([]);
    expect(await found("get_filtered_audit_log", "p_actor_id", teamMember)).toEqual([]);
    expect(await found("get_filtered_audit_log", "p_target", "org.suspended")).toEqual([
      "org.suspended",
    ]);
  });

  it("gives Gridmaster both halves, searchable", async () => {
    expect(await found("get_platform_audit_log", "p_target", typedReason)).toEqual([
      "org.suspended",
    ]);
    const { rows } = await db!.query("SELECT * FROM public.audit_log_full WHERE id = $1", [
      suspension,
    ]);
    expect(rows[0]).toMatchObject({
      actor_email: teamEmail,
      details: { initiated_by: "gridmaster", reason: typedReason },
    });
  });

  it.each(["audit_log_private", "audit_log_full"])(
    "refuses a signed-in reader %s",
    async (name) => {
      await db!.query("SAVEPOINT reader");
      await db!.query("SET LOCAL ROLE authenticated");
      await expect(db!.query(`SELECT 1 FROM public.${name}`)).rejects.toThrow("permission denied");
      await db!.query("ROLLBACK TO SAVEPOINT reader");
    },
  );

  it("keeps who acted, from where, after that person's data is deleted", async () => {
    await db!.query("SAVEPOINT erase");
    const before = await keptPrivately(suspension);
    await db!.query("SELECT public.gdpr_erase_user_data($1)", [teamMember]);
    expect(await keptPrivately(suspension)).toEqual(before);
    await db!.query("ROLLBACK TO SAVEPOINT erase");
  });

  it("goes when its entry goes", async () => {
    await db!.query("SAVEPOINT purge");
    await db!.query("DELETE FROM public.audit_log WHERE id = $1", [suspension]);
    expect(await keptPrivately(suspension)).toBeNull();
    await db!.query("ROLLBACK TO SAVEPOINT purge");
  });
});
