// @vitest-environment node

/** Migration 198: a request for someone's data is dated, private and outlives the account. */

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

describe.runIf(reachable)("data requests (198, live DB)", () => {
  const user = "0d198000-0000-4000-8000-000000000001";
  let org: string;

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "198");
    org = (
      await db.query<{ id: string }>(
        "SELECT id FROM public.organizations WHERE workspace_kind = 'real' ORDER BY id LIMIT 1",
      )
    ).rows[0]!.id;
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, 'asker-198@example.com')", [
      user,
    ]);
    await db.query(
      `INSERT INTO public.profiles (id, first_name, last_name) VALUES ($1, 'Ash', 'Asker')
       ON CONFLICT (id) DO UPDATE SET first_name = 'Ash', last_name = 'Asker'`,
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

  const open = `INSERT INTO public.data_requests (kind, user_id, email, name, requested_on, opened_by)
     VALUES ($2, $1, 'asker-198@example.com', 'Ash Asker', '2026-12-01', $1)`;

  it("are the server's alone", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await refusal("SELECT 1 FROM public.data_requests", [], role)).toMatch(
        /permission denied/,
      );
      expect(await refusal("SELECT public.erase_deleted_account($1)", [user], role)).toMatch(
        /permission denied/,
      );
    }
    expect(await refusal(open, [user, "copy"], "service_role")).toBeNull();
    expect(await refusal("DELETE FROM public.data_requests", [], "service_role")).toMatch(
      /permission denied/,
    );
  });

  it("are due 30 days after they were made, one open of each kind at a time", async () => {
    await db.query(open, [user, "copy"]);
    const due = await db.query("SELECT due_on::text FROM public.data_requests WHERE user_id = $1", [
      user,
    ]);
    expect(due.rows).toEqual([{ due_on: "2026-12-31" }]);
    expect(await refusal(open, [user, "copy"])).toMatch(/idx_data_requests_one_open/);
    expect(await refusal(open, [user, "erase"])).toBeNull();
    await db.query(
      "UPDATE public.data_requests SET status = 'done', closed_at = now() WHERE kind = 'copy' AND user_id = $1",
      [user],
    );
    expect(await refusal(open, [user, "copy"])).toBeNull();
  });

  it("can't be turned down without a reason", async () => {
    await db.query(open, [user, "copy"]);
    expect(
      await refusal(
        "UPDATE public.data_requests SET status = 'refused', closed_at = now() WHERE user_id = $1",
        [user],
      ),
    ).toMatch(/check constraint/);
  });

  const erased = async () => {
    await db.query("SELECT public.keep_deleted_account($1, NULL, 'Left')", [user]);
    await db.query("DELETE FROM auth.users WHERE id = $1", [user]);
    await db.query("SELECT public.erase_deleted_account($1)", [user]);
    const { rows } = await db.query(
      `SELECT gone.email, gone.first_name, gone.erased_at IS NOT NULL AS erased,
              staff.first_name AS staff_name, staff.email AS staff_email
         FROM public.deleted_accounts gone
         JOIN public.employees staff ON staff.id = (gone.organizations -> 0 ->> 'employeeId')::uuid
        WHERE gone.user_id = $1`,
      [user],
    );
    return rows;
  };

  it("erase someone whose account was already deleted, staff record included", async () => {
    expect(await erased()).toEqual([
      { email: null, first_name: null, erased: true, staff_name: "Deleted", staff_email: "" },
    ]);
  });

  it("erase a second person from the same organization", async () => {
    await erased();
    const second = "0d198000-0000-4000-8000-000000000002";
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, 'second-198@example.com')", [
      second,
    ]);
    await db.query(
      "INSERT INTO public.organization_memberships (org_id, user_id, org_role) VALUES ($1, $2, 'user')",
      [org, second],
    );
    await db.query("SELECT public.keep_deleted_account($1, NULL, 'Left')", [second]);
    await db.query("DELETE FROM auth.users WHERE id = $1", [second]);
    expect(await refusal("SELECT public.erase_deleted_account($1)", [second])).toBeNull();
  });

  it("keep a terminated person's email, so it stays blocked", async () => {
    await db.query(
      "UPDATE public.profiles SET terminated_at = now(), terminated_reason = 'Abuse' WHERE id = $1",
      [user],
    );
    expect(await erased()).toMatchObject([{ email: "asker-198@example.com", first_name: null }]);
  });
});
