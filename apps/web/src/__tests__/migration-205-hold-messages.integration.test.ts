// @vitest-environment node

/** Migration 205: a legal hold keeps the alerts and email records that are deleted while it is open. */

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

describe.runIf(reachable)("messages on a legal hold (205, live DB)", () => {
  const held = randomUUID();
  const other = randomUUID();
  const owner = randomUUID();
  const org = randomUUID();
  const address = (id: string) => `${id}@example.test`;

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "205");
    await db.query(
      "INSERT INTO public.organizations (id, name, slug, workspace_kind) VALUES ($1, 'Messages 205', $2, 'real')",
      [org, `messages-${org.slice(0, 8)}`],
    );
    for (const id of [held, other]) {
      await db.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, address(id)]);
    }
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const hold = (column: "user_id" | "org_id", id: string) =>
    db.query(
      `INSERT INTO public.legal_holds (${column}, reason, started_by) VALUES ($1, 'Case 12', $2)`,
      [id, owner],
    );
  const alert = (userId: string, title: string, orgId: string | null = null) =>
    db.query(
      `INSERT INTO public.notifications (user_id, org_id, type, title, message)
       VALUES ($1, $2, 'system', $3, 'Message')`,
      [userId, orgId, title],
    );
  const email = (recipient: string, subject: string, orgId: string | null = null) =>
    db.query(
      `SELECT public.record_email_delivery($1, $2, $3, 'delivered', now(), now(), NULL, $4)`,
      [randomUUID(), recipient, subject, orgId],
    );
  const deleteAll = async () => {
    await db.query("DELETE FROM public.notifications WHERE user_id = ANY ($1)", [[held, other]]);
    await db.query(
      "DELETE FROM public.email_deliveries WHERE recipient LIKE '%@example.test' OR org_id = $1",
      [org],
    );
  };
  const kept = async () =>
    (
      await rows(
        `SELECT COALESCE(record ->> 'title', record ->> 'subject') AS name
           FROM public.legal_hold_records WHERE user_id = ANY ($1) OR org_id = $2 ORDER BY 1`,
        [[held, other], org],
      )
    ).map(({ name }) => name);

  async function sendEverything() {
    await alert(held, "alert to held");
    await alert(other, "alert to other");
    await alert(other, "alert in organization", org);
    await email(address(held).toUpperCase(), "email to held");
    await email(address(other), "email to other");
    await email("invited@example.test", "email from organization", org);
  }

  it("keeps nothing without a hold, or once it has ended", async () => {
    await hold("user_id", held);
    await db.query("UPDATE public.legal_holds SET ended_at = now(), ended_by = $1", [owner]);
    await sendEverything();
    await deleteAll();
    expect(await kept()).toEqual([]);
  });

  it("a hold on a person keeps theirs alone, whole, while the original goes", async () => {
    await sendEverything();
    await hold("user_id", held);
    const before = await one("SELECT * FROM public.notifications WHERE user_id = $1", [held]);
    await deleteAll();
    expect(await kept()).toEqual(["alert to held", "email to held"]);
    const copy = await one(
      "SELECT record FROM public.legal_hold_records WHERE source = 'notifications' AND user_id = $1",
      [held],
    );
    expect(Object.keys(copy.record).sort()).toEqual(Object.keys(before).sort());
    expect(await rows("SELECT 1 FROM public.notifications WHERE user_id = $1", [held])).toEqual([]);
  });

  it("a hold on an organization keeps its own", async () => {
    await sendEverything();
    await hold("org_id", org);
    await deleteAll();
    expect(await kept()).toEqual(["alert in organization", "email from organization"]);
  });

  it("keeps a held organization's when a member's account is deleted", async () => {
    await alert(other, "alert in organization", org);
    await hold("org_id", org);
    await db.query("DELETE FROM auth.users WHERE id = $1", [other]);
    expect(await kept()).toEqual(["alert in organization"]);
  });

  it("keeps what was sent before a change of email, and the notice of it", async () => {
    await email(address(held), "before the change");
    await db.query("UPDATE auth.users SET email = 'new@example.test' WHERE id = $1", [held]);
    await email(address(held), "your email was changed");
    await email("new@example.test", "after the change");
    await hold("user_id", held);
    await deleteAll();
    expect(await kept()).toEqual([
      "after the change",
      "before the change",
      "your email was changed",
    ]);
  });

  it("keeps an invitation sent before its reader had an account", async () => {
    const late = randomUUID();
    await email("late@example.test", "invitation");
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, 'late@example.test')", [late]);
    await hold("user_id", late);
    await deleteAll();
    expect(
      await rows("SELECT 1 FROM public.legal_hold_records WHERE user_id = $1", [late]),
    ).toHaveLength(1);
  });

  it("lets a copy go only with the last hold on it", async () => {
    await alert(held, "covered twice", org);
    await alert(held, "person only");
    await hold("user_id", held);
    await hold("org_id", org);
    await deleteAll();
    const end = (column: string, id: string) =>
      db.query(
        `UPDATE public.legal_holds SET ended_at = now(), ended_by = $1 WHERE ${column} = $2`,
        [owner, id],
      );
    await end("user_id", held);
    expect(await kept()).toEqual(["covered twice"]);
    await end("org_id", org);
    expect(await kept()).toEqual([]);
  });

  it("only the server reads the copies, and nobody changes them", async () => {
    const read = "SELECT * FROM public.legal_hold_records";
    for (const role of ["anon", "authenticated"]) {
      expect(await refusal(read, [], role)).toMatch(/permission denied/);
    }
    expect(await refusal(read, [], "service_role")).toBeNull();
    expect(await refusal("DELETE FROM public.legal_hold_records", [], "service_role")).toMatch(
      /permission denied/,
    );
  });

  it("the server can still delete alerts and email records during a hold", async () => {
    await sendEverything();
    await hold("user_id", held);
    for (const table of ["notifications", "email_deliveries"]) {
      expect(
        await refusal(`DELETE FROM public.${table} WHERE user_id = $1`, [held], "service_role"),
      ).toBeNull();
    }
    expect(await kept()).toEqual(["alert to held", "email to held"]);
  });
});
