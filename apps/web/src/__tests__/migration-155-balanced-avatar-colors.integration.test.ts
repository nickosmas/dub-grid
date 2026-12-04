// @vitest-environment node

/**
 * Migration 155: each staff member keeps the avatar color the fewest of
 * their organization's staff have (owner, 2026-12-03). Runs the migration
 * inside a rolled-back transaction against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { AVATAR_PALETTE_SIZE } from "@dubgrid/design-tokens";
import { beginWithLocks } from "./helpers/migration-locks";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const DB_CONFIG = {
  connectionString: DB_URL,
  ssl: DB_URL.includes("supabase.co") ? { rejectUnauthorized: false } : false,
} as const;
const MIGRATION = readFileSync(
  path.resolve(__dirname, "../../../../supabase/migrations/155_balanced_avatar_colors.sql"),
  "utf8",
);
const ORG_ID = "00000000-0000-4000-8000-000000001550";
// The migration alters and backfills employees, and each insert bumps its
// organization's employee counter, reads absence_types and broadcasts to
// realtime.messages (pg_locks inside the transaction lists all four). Taking
// them up front keeps a parallel suite, such as 140's realtime policy DDL,
// from closing a deadlock with this one.
const MIGRATION_LOCKS = [
  "public.employees",
  "public.organizations",
  "public.absence_types",
  "realtime.messages",
];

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

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

type Row = { id: string; avatar_color: number };

async function addPeople(count: number, avatarColor: number | null = null): Promise<Row[]> {
  const { rows } = await db.query<Row>(
    `INSERT INTO public.employees (org_id, first_name, last_name, employee_number, seniority, avatar_color)
     SELECT $1, 'Person', gen_random_uuid()::TEXT, 0, 1, $3::SMALLINT FROM generate_series(1, $2) AS n
     RETURNING id, avatar_color`,
    [ORG_ID, count, avatarColor],
  );
  return rows;
}

async function addOneByOne(count: number): Promise<Row[]> {
  const added: Row[] = [];
  for (let index = 0; index < count; index += 1) {
    added.push(...(await addPeople(1)));
  }
  return added;
}

function distinct(rows: Row[]): number {
  return new Set(rows.map((row) => row.avatar_color)).size;
}

describe.runIf(reachable)("balanced avatar colors (155, live DB)", () => {
  let before: Map<string, { updated_at: string; version: number }>;

  beforeEach(async () => {
    await beginWithLocks(db, MIGRATION_LOCKS);
    const { rows } = await db.query<{ id: string; updated_at: string; version: number }>(
      `SELECT id, updated_at::TEXT, version FROM public.employees`,
    );
    before = new Map(rows.map((row) => [row.id, row]));
    await db.query(MIGRATION);
    await db.query(
      `INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Migration 155', 'migration-155')`,
      [ORG_ID],
    );
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("matches the palette's size", async () => {
    expect(AVATAR_PALETTE_SIZE).toBe(24);
    await db.query("SAVEPOINT too_far");
    await expect(addPeople(1, AVATAR_PALETTE_SIZE)).rejects.toThrow(
      /employees_avatar_color_in_palette/,
    );
    await db.query("ROLLBACK TO SAVEPOINT too_far");
  });

  it("gives 24 people added one by one 24 different colors", async () => {
    const added = await addOneByOne(24);
    expect(distinct(added)).toBe(24);
  });

  it("gives 24 people added in one insert 24 different colors", async () => {
    expect(distinct(await addPeople(24))).toBe(24);
  });

  it("starts at the color the new row's id points to when every color is free", async () => {
    const [first] = await addPeople(1);
    const { rows } = await db.query<{ offset: number }>(
      `SELECT mod(abs(hashtext($1::TEXT)::BIGINT), 24)::INTEGER AS offset`,
      [first!.id],
    );
    expect(first!.avatar_color).toBe(rows[0]!.offset);
  });

  it("puts no more than 3 on one color for 60 people", async () => {
    await addOneByOne(60);
    const { rows } = await db.query<{ holders: number }>(
      `SELECT count(*)::INTEGER AS holders FROM public.employees
        WHERE org_id = $1 GROUP BY avatar_color ORDER BY holders DESC LIMIT 1`,
      [ORG_ID],
    );
    expect(rows[0]!.holders).toBe(3);
  });

  it("frees an Offboarded person's color", async () => {
    const added = await addOneByOne(24);
    const leaving = added[5]!;
    await db.query(`UPDATE public.employees SET status = 'removed' WHERE id = $1`, [leaving.id]);
    const [next] = await addPeople(1);
    expect(next!.avatar_color).toBe(leaving.avatar_color);
  });

  it("keeps a color the insert supplies", async () => {
    const [kept] = await addPeople(1, 7);
    const [also] = await addPeople(1, 7);
    expect([kept!.avatar_color, also!.avatar_color]).toEqual([7, 7]);
  });

  it("colors every existing person, as evenly as the palette allows in each organization", async () => {
    const { rows: missing } = await db.query<{ count: number }>(
      `SELECT count(*)::INTEGER AS count FROM public.employees WHERE avatar_color IS NULL`,
    );
    expect(missing[0]!.count).toBe(0);
    const { rows: spreads } = await db.query<{ spread: number }>(
      `SELECT (max(holders) - min(holders))::INTEGER AS spread
       FROM (
         SELECT orgs.org_id, palette.color, count(e.id) AS holders
         FROM (SELECT DISTINCT org_id FROM public.employees WHERE org_id <> $1) orgs
         CROSS JOIN generate_series(0, 23) AS palette(color)
         LEFT JOIN public.employees e
           ON e.org_id = orgs.org_id AND e.avatar_color = palette.color AND e.status <> 'removed'
         GROUP BY orgs.org_id, palette.color
       ) counts
       GROUP BY org_id`,
      [ORG_ID],
    );
    expect(spreads.length).toBeGreaterThan(0);
    for (const { spread } of spreads) {
      expect(spread).toBeLessThanOrEqual(1);
    }
  });

  it("doesn't touch updated_at or version while coloring existing staff", async () => {
    const { rows } = await db.query<{ id: string; updated_at: string; version: number }>(
      `SELECT id, updated_at::TEXT, version FROM public.employees WHERE org_id <> $1`,
      [ORG_ID],
    );
    expect(rows.length).toBe(before.size);
    for (const row of rows) {
      expect(row).toEqual(before.get(row.id));
    }
  });

  it("leaves every user trigger on the table enabled", async () => {
    const { rows } = await db.query<{ tgname: string }>(
      `SELECT tgname FROM pg_trigger
        WHERE tgrelid = 'public.employees'::REGCLASS AND NOT tgisinternal AND tgenabled <> 'O'`,
    );
    expect(rows).toEqual([]);
  });

  it("returns each staff row's color in the People directory", async () => {
    const added = await addPeople(3);
    await db.query("SET LOCAL ROLE service_role");
    await db.query(`SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true)`);
    const { rows } = await db.query<{ employee_id: string; avatar_color: number }>(
      `SELECT employee_id, avatar_color FROM public.get_org_directory($1, 50, 0)`,
      [ORG_ID],
    );
    await db.query("RESET ROLE");
    const byId = new Map(rows.map((row) => [row.employee_id, row.avatar_color]));
    for (const person of added) {
      expect(byId.get(person.id)).toBe(person.avatar_color);
    }
  });

  it("lets colleagues read the color", async () => {
    const { rows } = await db.query<{ allowed: boolean }>(
      `SELECT has_column_privilege('authenticated', 'public.employees', 'avatar_color', 'SELECT') AS allowed`,
    );
    expect(rows[0]!.allowed).toBe(true);
  });
});
