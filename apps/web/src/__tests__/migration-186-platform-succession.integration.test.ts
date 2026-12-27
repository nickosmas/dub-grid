// @vitest-environment node

/**
 * Migration 186: an Owner names one Administrator as the successor, who can
 * become an Owner seven days after asking if no Owner refuses. Runs on the seeded local database inside a
 * transaction that is rolled back.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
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
const EMAILS = {
  owner: "qa-gridmaster@dubgrid.test",
  admin: "qa-super-admin@dubgrid.test",
  other: "qa-admin@dubgrid.test",
  staff: "qa-regular@dubgrid.test",
} as const;
type Person = keyof typeof EMAILS;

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
const ids = {} as Record<Person, string>;

async function run(sql: string, params: unknown[] = []) {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query("SET LOCAL ROLE service_role");
    const { rows } = await db.query(sql, params);
    await db.query("RESET ROLE");
    await db.query("RELEASE SAVEPOINT attempt");
    return { value: (rows[0] as { value: unknown } | undefined)?.value, error: null };
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return { value: null, error: (error as Error).message };
  }
}
const name = async (by: Person, successor: Person | null) =>
  (
    await run(`SELECT public.name_platform_successor($1, $2) AS value`, [
      ids[by],
      successor && ids[successor],
    ])
  ).error;
const step = async (by: Person, action: string) =>
  (await run(`SELECT public.advance_platform_succession($1, $2) AS value`, [ids[by], action]))
    .error;
const refuse = async (by: Person) =>
  (await run(`SELECT public.refuse_platform_succession($1) AS value`, [ids[by]])).error;
const letDaysPass = (days: number) =>
  db.query(
    `UPDATE public.platform_succession SET requested_at = requested_at - make_interval(days => $1)`,
    [days],
  );
const arrangement = async () =>
  (await db.query(`SELECT successor_id, requested_at FROM public.platform_succession`)).rows[0];

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
  for (const person of Object.keys(EMAILS) as Person[]) {
    const { rows } = await db.query<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
      EMAILS[person],
    ]);
    if (rows.length === 0) throw new Error("Local QA fixtures missing; run npm run db:reset");
    ids[person] = rows[0]!.id;
  }
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("the successor (186, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "186");
    await db.query(`DELETE FROM public.platform_succession`);
    await db.query(
      `UPDATE public.organization_memberships SET archived_at = now() WHERE user_id = ANY ($1)`,
      [[ids.admin, ids.other, ids.staff]],
    );
    await db.query(
      `UPDATE public.profiles SET platform_role = 'gridmaster', org_id = NULL WHERE id = ANY ($1)`,
      [[ids.admin, ids.other]],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("is named by an Owner, from the active Administrators", async () => {
    expect(await name("admin", "other")).toBe("SUCCESSION_NOT_OWNER");
    expect(await name("owner", "staff")).toBe("SUCCESSION_NEEDS_ADMINISTRATOR");
    expect(await name("owner", "owner")).toBe("SUCCESSION_NEEDS_ADMINISTRATOR");
    expect(await name("owner", "admin")).toBeNull();
    expect(await arrangement()).toEqual({ successor_id: ids.admin, requested_at: null });
    expect(await name("owner", null)).toBeNull();
    expect(await arrangement()).toBeUndefined();
  });

  it("becomes an Owner only after seven days, beside the Owners there are", async () => {
    await name("owner", "admin");
    expect(await step("admin", "complete")).toBe("SUCCESSION_NOT_REQUESTED");
    expect(await step("other", "request")).toBe("SUCCESSION_NOT_SUCCESSOR");
    expect(await step("admin", "request")).toBeNull();
    expect(await step("admin", "request")).toBe("SUCCESSION_ALREADY_REQUESTED");
    await letDaysPass(6);
    expect(await step("admin", "complete")).toBe("SUCCESSION_TOO_EARLY");
    await letDaysPass(1);
    expect(await step("admin", "complete")).toBeNull();
    const { rows } = await db.query(
      `SELECT count(*)::int AS owners FROM public.profiles
        WHERE is_platform_owner AND id = ANY ($1)`,
      [[ids.owner, ids.admin]],
    );
    expect(rows[0]).toEqual({ owners: 2 });
    expect(await arrangement()).toBeUndefined();
  });

  it("starts again from the beginning after a refusal or a withdrawal", async () => {
    await name("owner", "admin");
    for (const end of [() => refuse("owner"), () => step("admin", "withdraw")]) {
      await step("admin", "request");
      await letDaysPass(8);
      expect(await end()).toBeNull();
      expect(await step("admin", "complete")).toBe("SUCCESSION_NOT_REQUESTED");
      expect(await arrangement()).toEqual({ successor_id: ids.admin, requested_at: null });
    }
    expect(await refuse("owner")).toBe("SUCCESSION_NOT_REQUESTED");
    await step("admin", "request");
    expect(await refuse("other")).toBe("SUCCESSION_NOT_OWNER");
  });

  it("keeps a waiting request when saved again, and drops it for someone else", async () => {
    await name("owner", "admin");
    await step("admin", "request");
    await name("owner", "admin");
    expect((await arrangement()).requested_at).not.toBeNull();
    await name("owner", "other");
    expect(await arrangement()).toEqual({ successor_id: ids.other, requested_at: null });
  });

  it.each([
    ["deactivated", `SET deactivated_at = now()`],
    ["no longer an Administrator", `SET platform_role = 'none'`],
  ])("ends when they are %s, even if that is undone", async (_case, change) => {
    await name("owner", "admin");
    await step("admin", "request");
    await db.query(`UPDATE public.profiles ${change} WHERE id = $1`, [ids.admin]);
    await db.query(
      `UPDATE public.profiles SET platform_role = 'gridmaster', deactivated_at = NULL WHERE id = $1`,
      [ids.admin],
    );
    await letDaysPass(8);
    expect(await step("admin", "complete")).toBe("SUCCESSION_NOT_SUCCESSOR");
  });

  it("is out of reach of a signed-in browser, and of the server's own writes", async () => {
    await name("owner", "admin");
    for (const [role, sql] of [
      ["authenticated", `SELECT public.advance_platform_succession('${ids.admin}', 'request')`],
      ["authenticated", `SELECT * FROM public.platform_succession`],
      ["service_role", `UPDATE public.platform_succession SET requested_at = '2020-01-01'`],
    ] as const) {
      await db.query("SAVEPOINT attempt");
      await db.query(`SET LOCAL ROLE ${role}`);
      await expect(db.query(sql)).rejects.toThrow("permission denied");
      await db.query("ROLLBACK TO SAVEPOINT attempt");
    }
  });
});
