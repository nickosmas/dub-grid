// @vitest-environment node

/**
 * Migration 197: an account's history keeps its author after the account is
 * deleted, and a terminated person's email stays blocked.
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

describe.runIf(reachable)("deleted accounts (197, live DB)", () => {
  const user = "0d197000-0000-4000-8000-000000000001";
  let org: string;

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "197");
    org = (
      await db.query<{ id: string }>(
        "SELECT id FROM public.organizations WHERE workspace_kind = 'real' ORDER BY id LIMIT 1",
      )
    ).rows[0]!.id;
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, 'Leaver-197@example.com')", [
      user,
    ]);
    await db.query(
      `INSERT INTO public.profiles (id, first_name, last_name) VALUES ($1, 'Lee', 'Leaver')
       ON CONFLICT (id) DO UPDATE SET first_name = 'Lee', last_name = 'Leaver'`,
      [user],
    );
    await db.query(
      "INSERT INTO public.organization_memberships (org_id, user_id, org_role) VALUES ($1, $2, 'user')",
      [org, user],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  const keep = () => db.query("SELECT public.keep_deleted_account($1, NULL, 'Never used')", [user]);
  const remove = () => db.query("DELETE FROM auth.users WHERE id = $1", [user]);

  it("are read and kept by the server alone", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await as(role, "SELECT 1 FROM public.deleted_accounts")).toMatch(/permission denied/);
      expect(await as(role, "SELECT * FROM public.list_unused_accounts()")).toMatch(
        /permission denied/,
      );
      expect(await as(role, "SELECT public.keep_deleted_account($1, NULL, 'x')", [user])).toMatch(
        /permission denied/,
      );
    }
  });

  it("leave a name and their organizations behind, and who published stays", async () => {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.publish_history (org_id, published_by, start_date, end_date, change_count)
       VALUES ($1, $2, '2026-12-01', '2026-12-07', 0) RETURNING id`,
      [org, user],
    );
    await keep();
    await remove();
    const kept = await db.query(
      "SELECT email, first_name, last_name, organizations FROM public.deleted_accounts WHERE user_id = $1",
      [user],
    );
    expect(kept.rows).toMatchObject([
      {
        email: "leaver-197@example.com",
        first_name: "Lee",
        last_name: "Leaver",
        organizations: [{ orgId: org, orgRole: "user", employeeId: expect.any(String) }],
      },
    ]);
    const publish = await db.query(
      "SELECT published_by FROM public.publish_history WHERE id = $1",
      [rows[0]!.id],
    );
    expect(publish.rows).toEqual([{ published_by: user }]);
  });

  it("can be terminated ones, with or without a staff record", async () => {
    await db.query(
      "UPDATE public.profiles SET terminated_at = now(), terminated_reason = 'Abuse' WHERE id = $1",
      [user],
    );
    await keep();
    // A deletion that fails after this point is tried again.
    await keep();
    await remove();
    const { rows } = await db.query(
      `SELECT gone.terminated_reason, staff.first_name, staff.status,
              staff.archived_at IS NOT NULL AS archived
         FROM public.deleted_accounts gone
         JOIN public.employees staff ON staff.id = (gone.organizations -> 0 ->> 'employeeId')::uuid
        WHERE gone.user_id = $1`,
      [user],
    );
    expect(rows).toEqual([
      { terminated_reason: "Abuse", first_name: "Lee", status: "removed", archived: true },
    ]);
  });

  it("free the email, unless the account was terminated", async () => {
    const invite = () =>
      db.query(
        `INSERT INTO public.invitations (org_id, email, role_to_assign, expires_at)
         VALUES ($1, 'leaver-197@example.com', 'user', now() + interval '1 day')`,
        [org],
      );
    await keep();
    await remove();
    await db.query("SAVEPOINT free");
    await invite();
    await db.query("ROLLBACK TO SAVEPOINT free");
    await db.query("UPDATE public.deleted_accounts SET terminated_at = now() WHERE user_id = $1", [
      user,
    ]);
    await expect(invite()).rejects.toThrow(/ACCOUNT_TERMINATED/);
  });

  it("are refused for an account that doesn't exist", async () => {
    await remove();
    await expect(keep()).rejects.toThrow(/Account not found/);
  });

  it("stay on an organization's staff list, with a record made if they had none", async () => {
    await keep();
    await remove();
    const { rows } = await db.query(
      `SELECT first_name, last_name, status, user_id FROM public.employees
        WHERE org_id = $1 AND email = 'leaver-197@example.com'`,
      [org],
    );
    expect(rows).toEqual([
      { first_name: "Lee", last_name: "Leaver", status: "removed", user_id: null },
    ]);
  });

  describe("support sessions", () => {
    const sessions = async () =>
      (
        await db.query(
          `SELECT ended_at IS NOT NULL AS ended FROM public.impersonation_sessions
            WHERE target_user_id = $1`,
          [user],
        )
      ).rows;
    beforeEach(async () => {
      await db.query("ALTER TABLE public.impersonation_sessions DISABLE TRIGGER USER");
      await db.query(
        `INSERT INTO public.impersonation_sessions
           (gridmaster_id, target_user_id, target_org_id, justification, expires_at)
         VALUES (gen_random_uuid(), $1, $2, 'Looking into a report', now() + interval '1 hour')`,
        [user, org],
      );
    });

    it("stay with a saved record, and an open one ends", async () => {
      await keep();
      await remove();
      expect(await sessions()).toEqual([{ ended: true }]);
    });

    it("go with someone who asked to be deleted", async () => {
      await remove();
      expect(await sessions()).toEqual([]);
    });
  });

  describe("unused accounts", () => {
    const unused = async () =>
      (
        await db.query<{ kind: string; days: number | null }>(
          `SELECT kind, round(extract(epoch FROM due_on - now()) / 86400)::int AS days
             FROM public.list_unused_accounts($1)`,
          [user],
        )
      ).rows;
    const leave = (days: number) =>
      db.query(
        `UPDATE public.organization_memberships
            SET archived_at = now() - make_interval(days => $2) WHERE user_id = $1`,
        [user, days],
      );
    const neverJoined = async () => {
      await db.query("DELETE FROM public.organization_memberships WHERE user_id = $1", [user]);
      await db.query(
        "UPDATE auth.users SET created_at = now() - interval '10 days' WHERE id = $1",
        [user],
      );
    };

    it("never include anyone in an organization", async () => {
      expect(await unused()).toEqual([]);
    });

    it("are due 90 days after leaving the last organization", async () => {
      await leave(20);
      expect(await unused()).toEqual([{ kind: "left", days: 70 }]);
    });

    it("are due 30 days after an account that never joined was made", async () => {
      await neverJoined();
      expect(await unused()).toEqual([{ kind: "never-joined", days: 20 }]);
    });

    it("don't include someone with an open invitation", async () => {
      await neverJoined();
      await db.query(
        `INSERT INTO public.invitations (org_id, email, role_to_assign, expires_at)
         VALUES ($1, 'leaver-197@example.com', 'user', now() + interval '1 day')`,
        [org],
      );
      expect(await unused()).toEqual([]);
    });

    it("don't include the team until 90 days after they left it", async () => {
      await neverJoined();
      await db.query(
        "INSERT INTO public.platform_role_assignments (user_id, role) VALUES ($1, 'support')",
        [user],
      );
      expect(await unused()).toEqual([]);
      await db.query(
        "UPDATE public.platform_role_assignments SET revoked_at = now() WHERE user_id = $1",
        [user],
      );
      expect(await unused()).toEqual([{ kind: "former-team", days: 90 }]);
    });

    it("never fall due once terminated", async () => {
      await leave(200);
      await db.query("UPDATE public.profiles SET terminated_at = now() WHERE id = $1", [user]);
      expect(await unused()).toEqual([{ kind: "terminated", days: null }]);
    });
  });

  it("are never blocked by a column that must name someone", async () => {
    const { rows } = await db.query(
      `SELECT c.conname
         FROM pg_constraint c
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.contype = 'f' AND c.confdeltype = 'n' AND a.attnotnull
          AND c.confrelid IN ('auth.users'::regclass, 'public.profiles'::regclass)`,
    );
    expect(rows).toEqual([]);
  });
});
