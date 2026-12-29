// @vitest-environment node

/** Migration 204: personal details leave old records on schedule, and a legal hold keeps them. */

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
const one = async (sql: string, params: unknown[] = []) => (await rows(sql, params))[0];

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

describe.runIf(reachable)("record retention (204, live DB)", () => {
  const customer = randomUUID();
  const owner = randomUUID();
  const support = randomUUID();
  const org = randomUUID();

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "204");
    await db.query(
      "INSERT INTO public.organizations (id, name, slug, workspace_kind) VALUES ($1, 'Retention 204', $2, 'real')",
      [org, `retention-${org.slice(0, 8)}`],
    );
    for (const id of [customer, owner, support]) {
      await db.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [
        id,
        `${id}@example.test`,
      ]);
      await db.query(
        `INSERT INTO public.profiles (id, first_name, last_name) VALUES ($1, 'Pat', 'Person')
         ON CONFLICT (id) DO UPDATE SET first_name = 'Pat', last_name = 'Person'`,
        [id],
      );
    }
    await db.query("INSERT INTO public.platform_leads (user_id, role) VALUES ($1, 'owner')", [
      owner,
    ]);
    await db.query(
      `INSERT INTO public.platform_role_assignments (user_id, role, assigned_at, revoked_at)
       VALUES ($1, 'support', now() - interval '9 years', now() - interval '8 years')`,
      [support],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  async function entry(input: {
    ago: string;
    actor: string;
    action?: string;
    org?: string | null;
    resource?: string | null;
    details?: object;
  }): Promise<string> {
    const row = await one(
      `INSERT INTO public.audit_log
         (org_id, actor_id, actor_email, action, resource_type, resource_id, details,
          ip_address, user_agent, created_at)
       VALUES ($1, $2, 'who@example.test', $3, 'user', $4, $5, '203.0.113.9', 'Browser',
               now() - $6::interval)
       RETURNING id`,
      [
        input.org === undefined ? org : input.org,
        input.actor,
        input.action ?? "employee.updated",
        input.resource ?? null,
        input.details ?? {},
        input.ago,
      ],
    );
    return row.id;
  }
  const full = (id: string) => one("SELECT * FROM public.audit_log_full WHERE id = $1", [id]);
  const run = async (limit = 1000) =>
    (await one("SELECT public.remove_due_personal_details($1) AS result", [limit])).result;
  const hold = (column: "user_id" | "org_id", id: string) =>
    db.query(
      `INSERT INTO public.legal_holds (${column}, reason, started_by) VALUES ($1, 'Case 12', $2)`,
      [id, owner],
    );

  it("removes a customer's address and browser after 12 months and nothing else", async () => {
    const old = await entry({ ago: "13 months", actor: customer, details: { name: "Pat" } });
    const recent = await entry({ ago: "11 months", actor: customer });
    const before = await full(old);
    await run();
    expect(await full(old)).toEqual({ ...before, ip_address: null, user_agent: null });
    expect(await full(recent)).toMatchObject({ ip_address: "203.0.113.9", user_agent: "Browser" });
  });

  it("keeps a customer's name and email in their entries for good", async () => {
    const old = await entry({ ago: "20 years", actor: customer });
    await run();
    expect(await full(old)).toMatchObject({ actor_id: customer, actor_email: "who@example.test" });
  });

  it("keeps what the team did for 7 years, then who did it goes and the entry stays", async () => {
    const recent = await entry({ ago: "6 years", actor: owner, details: { reason: "Typed" } });
    const old = await entry({
      ago: "8 years",
      actor: owner,
      action: "org.suspended",
      details: { from: "active", reason: "Typed" },
    });
    const internal = await entry({
      ago: "8 years",
      actor: owner,
      org: null,
      action: "platform_message.sent",
      details: { sent: 3, reason: "Typed" },
    });
    await run();
    expect(await full(recent)).toMatchObject({
      actor_id: owner,
      ip_address: "203.0.113.9",
      details: { reason: "Typed" },
    });
    const gone = {
      actor_id: null,
      actor_email: null,
      ip_address: null,
      user_agent: null,
      by_dubgrid: true,
    };
    expect(await full(old)).toMatchObject({ ...gone, action: "org.suspended", org_id: org });
    expect((await full(old)).details).toEqual({ from: "active" });
    expect(await full(internal)).toMatchObject(gone);
    expect((await full(internal)).details).toEqual({ sent: 3 });
  });

  it("removes whom an entry about the team names, never one about a customer", async () => {
    const aboutTeam = await entry({
      ago: "8 years",
      actor: owner,
      org: null,
      action: "gridmaster_team.role_granted",
      resource: support,
      details: { targetUserId: support, targetEmail: "s@example.test", role: "support" },
    });
    const aboutCustomer = await entry({
      ago: "8 years",
      actor: owner,
      org: null,
      action: "user.terminated",
      resource: customer,
      details: { targetUserId: customer },
    });
    await run();
    const cleaned = await full(aboutTeam);
    expect(cleaned.resource_id).toBeNull();
    expect(cleaned.details).toEqual({ role: "support" });
    expect(await full(aboutCustomer)).toMatchObject({
      actor_id: null,
      resource_id: customer,
      details: { targetUserId: customer },
    });
  });

  it("removes what a team sign-in recorded after 12 months, keeping the sign-in", async () => {
    const old = await entry({
      ago: "13 months",
      actor: owner,
      action: "security.auth.login",
      org: null,
    });
    await run();
    expect(await full(old)).toMatchObject({ actor_id: owner, ip_address: null, user_agent: null });
  });

  it("clears a visit after 7 years but keeps when, where and whose account", async () => {
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ session_id: randomUUID() }),
    ]);
    const visit = async (ago: string) =>
      (
        await one(
          `INSERT INTO public.impersonation_sessions
             (gridmaster_id, target_user_id, target_org_id, justification, ip_address, user_agent,
              created_at, expires_at, ended_at, end_reason)
           VALUES ($1, $2, $3, 'Looking into a problem', '203.0.113.9', 'Browser',
                   now() - $4::interval, now() - $4::interval + interval '15 minutes',
                   now() - $4::interval + interval '5 minutes', 'manual')
           RETURNING session_id`,
          [owner, customer, org, ago],
        )
      ).session_id;
    const old = await visit("8 years");
    const recent = await visit("6 years");
    await run();
    const read = (id: string) =>
      one("SELECT * FROM public.impersonation_sessions WHERE session_id = $1", [id]);
    expect(await read(old)).toMatchObject({
      gridmaster_id: null,
      justification: null,
      ip_address: null,
      user_agent: null,
      target_user_id: customer,
      target_org_id: org,
    });
    expect(await read(recent)).toMatchObject({ gridmaster_id: owner });
    expect(
      await refusal(
        "UPDATE public.impersonation_sessions SET gridmaster_id = NULL WHERE session_id = $1",
        [recent],
      ),
    ).toMatch(/impersonation_sessions_named/);
  });

  it("deletes a role 7 years after it ended, once nothing older needs it", async () => {
    const roles = () =>
      rows("SELECT 1 FROM public.platform_role_assignments WHERE user_id = $1", [support]);
    await entry({ ago: "8 years", actor: support });
    expect(await run(1)).toMatchObject({ more: true, teamRolesDeleted: 0 });
    expect(await roles()).toHaveLength(1);
    expect(await run()).toMatchObject({ more: false });
    expect(await roles()).toHaveLength(0);
  });

  it("a hold on a person keeps everything of theirs, and ending it lets it go", async () => {
    const theirs = await entry({ ago: "13 months", actor: customer });
    const team = await entry({ ago: "8 years", actor: support });
    await hold("user_id", customer);
    await hold("user_id", support);
    await run();
    expect(await full(theirs)).toMatchObject({ ip_address: "203.0.113.9" });
    expect(await full(team)).toMatchObject({ actor_id: support });
    expect(
      await rows("SELECT 1 FROM public.platform_role_assignments WHERE user_id = $1", [support]),
    ).toHaveLength(1);
    await db.query("UPDATE public.legal_holds SET ended_at = now(), ended_by = $1", [owner]);
    await run();
    expect(await full(theirs)).toMatchObject({ ip_address: null });
    expect(await full(team)).toMatchObject({ actor_id: null });
  });

  it("a hold on an organization keeps every entry in it", async () => {
    const theirs = await entry({ ago: "13 months", actor: customer });
    const team = await entry({ ago: "8 years", actor: owner });
    await hold("org_id", org);
    await run();
    expect(await full(theirs)).toMatchObject({ ip_address: "203.0.113.9" });
    expect(await full(team)).toMatchObject({ actor_id: owner });
  });

  it("nothing held can be deleted, and nothing else is stopped", async () => {
    await hold("user_id", customer);
    await entry({ ago: "1 day", actor: customer });
    const held = "ON_LEGAL_HOLD";
    expect(await refusal("DELETE FROM public.profiles WHERE id = $1", [customer])).toBe(held);
    expect(await refusal("DELETE FROM public.organizations WHERE id = $1", [org])).toBe(held);
    expect(await refusal("DELETE FROM public.profiles WHERE id = $1", [support])).toBeNull();
    await db.query("UPDATE public.legal_holds SET ended_at = now(), ended_by = $1", [owner]);
    expect(await refusal("DELETE FROM public.organizations WHERE id = $1", [org])).toBeNull();
  });

  it("a Practice Mode copy a held person is in can still be deleted", async () => {
    await db
      .query("UPDATE public.organizations SET workspace_kind = 'sandbox' WHERE id = $1", [org])
      .catch(() => undefined);
    const kind = await one("SELECT workspace_kind FROM public.organizations WHERE id = $1", [org]);
    expect(kind.workspace_kind).not.toBe("real");
    await hold("org_id", org);
    expect(await refusal("DELETE FROM public.organizations WHERE id = $1", [org])).toBeNull();
  });

  it("runs again without changing anything more", async () => {
    await entry({ ago: "8 years", actor: owner, org: null, details: { reason: "Typed" } });
    await entry({ ago: "13 months", actor: customer });
    await run();
    const { more, ...counts } = await run();
    expect(more).toBe(false);
    expect(Object.values(counts).every((count) => count === 0)).toBe(true);
  });

  it("only the server may run it or read a hold, and nobody can edit an entry", async () => {
    const call = "SELECT public.remove_due_personal_details()";
    for (const role of ["anon", "authenticated"]) {
      expect(await refusal(call, [], role)).toMatch(/permission denied/);
      expect(await refusal("SELECT * FROM public.legal_holds", [], role)).toMatch(/permission/);
    }
    expect(await refusal(call, [], "service_role")).toBeNull();
    expect(
      await refusal("UPDATE public.audit_log SET ip_address = NULL", [], "service_role"),
    ).toMatch(/permission denied/);
    expect(await refusal("DELETE FROM public.legal_holds", [], "service_role")).toMatch(
      /permission denied/,
    );
  });
});
