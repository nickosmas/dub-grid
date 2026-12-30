// @vitest-environment node

/**
 * Migration 211: a publish waits for an edit being saved and publishes what it
 * saved. The writer holds its edit open on a second connection, the timing that
 * used to lose it. Rows sit on far-future dates and are removed again.
 *
 * Skipped when the local Postgres is unreachable.
 */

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

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`No seed row for: ${sql}. Run npm run db:reset`);
  return rows[0] as T;
}

const FIRST = "2036-02-04";
const LAST = "2036-02-05";

interface Fixture {
  orgId: string;
  actorId: string;
  empIds: string[];
  shiftId: number;
  jobId: number;
}

async function loadFixture(): Promise<Fixture> {
  const { id: orgId } = await one<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  const { user_id: actorId } = await one<{ user_id: string }>(
    `SELECT user_id FROM public.organization_memberships
      WHERE org_id = $1 AND org_role = 'super_admin' AND archived_at IS NULL
      ORDER BY user_id LIMIT 1`,
    [orgId],
  );
  const shift = await one<{ id: string; area: string }>(
    `SELECT id, focus_area_id AS area FROM public.shift_categories
      WHERE org_id = $1 AND archived_at IS NULL AND focus_area_id IS NOT NULL ORDER BY id LIMIT 1`,
    [orgId],
  );
  const job = await one<{ id: string }>(
    `SELECT id FROM public.jobs
      WHERE org_id = $1 AND archived_at IS NULL AND assignment_mode = 'with_shift'
        AND $2 = ANY(applicable_shift_ids) ORDER BY id LIMIT 1`,
    [orgId, shift.id],
  );
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.employees
      WHERE org_id = $1 AND status = 'active' AND archived_at IS NULL AND $2 = ANY(focus_area_ids)
      ORDER BY id LIMIT 2`,
    [orgId, shift.area],
  );
  if (rows.length < 2) throw new Error("Need two active Calm Haven employees in one area");
  return {
    orgId,
    actorId,
    empIds: rows.map((row) => row.id),
    shiftId: Number(shift.id),
    jobId: Number(job.id),
  };
}

async function saveDraft(client: Client, fx: Fixture, empId: string, date: string, start: string) {
  await client.query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::date, 'draft', 'worked', $4::bigint[], $5::bigint[], NULL::bigint,
       $6, '23:00', NULL, FALSE, NULL::bigint, NULL, $7, ARRAY[FALSE])`,
    [fx.orgId, empId, date, [fx.shiftId], [fx.jobId], start, fx.actorId],
  );
}

async function startTimes(fx: Fixture, empId: string, date: string) {
  const { rows } = await db.query<{ snapshot_kind: string; custom_start_time: string | null }>(
    `SELECT s.snapshot_kind, s.custom_start_time FROM public.schedule_cells c
       JOIN public.schedule_cell_snapshots s ON s.cell_id = c.id
      WHERE c.org_id = $1 AND c.emp_id = $2 AND c.date = $3::date`,
    [fx.orgId, empId, date],
  );
  return Object.fromEntries(rows.map((row) => [row.snapshot_kind, row.custom_start_time]));
}

const publish = (client: Client, fx: Fixture) =>
  client.query(`SELECT public.publish_schedule_unguarded($1, $2::date, $3::date, $4)`, [
    fx.orgId,
    FIRST,
    LAST,
    fx.actorId,
  ]);

async function cleanup(fx: Fixture) {
  await db.query(
    `DELETE FROM public.schedule_cells WHERE org_id = $1 AND date BETWEEN $2::date AND $3::date`,
    [fx.orgId, FIRST, LAST],
  );
  await db.query(
    `DELETE FROM public.publish_history WHERE org_id = $1 AND start_date = $2::date AND end_date = $3::date`,
    [fx.orgId, FIRST, LAST],
  );
}

/** Resolves once this connection waits on a lock, so no timing is guessed. */
async function untilWaiting(pid: number) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const { rows } = await db.query(
      `SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'`,
      [pid],
    );
    if (rows.length > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The second connection never waited");
}

const pidOf = async (client: Client) =>
  (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0].pid;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("211 a publish while someone is saving", () => {
  async function withTwo(body: (fx: Fixture, writer: Client, publisher: Client) => Promise<void>) {
    const fx = await loadFixture();
    const writer = new Client(DB_CONFIG);
    const publisher = new Client(DB_CONFIG);
    await Promise.all([writer.connect(), publisher.connect()]);
    try {
      await body(fx, writer, publisher);
    } finally {
      await writer.query("ROLLBACK").catch(() => undefined);
      await publisher.query("ROLLBACK").catch(() => undefined);
      await Promise.all([writer.end(), publisher.end()]);
      await cleanup(fx);
    }
  }

  it("publishes the edit saved while it waited, not the draft before it", async () => {
    await withTwo(async (fx, writer, publisher) => {
      await saveDraft(db, fx, fx.empIds[0], FIRST, "15:00");
      await writer.query("BEGIN");
      await saveDraft(writer, fx, fx.empIds[0], FIRST, "16:30");

      const published = publish(publisher, fx);
      await untilWaiting(await pidOfWaiting(publisher));
      await writer.query("COMMIT");
      await published;

      expect(await startTimes(fx, fx.empIds[0], FIRST)).toEqual({ published: "16:30" });
    });
  });

  it("makes an edit to a later day wait, and keeps it as a draft", async () => {
    await withTwo(async (fx, writer, publisher) => {
      await saveDraft(db, fx, fx.empIds[0], FIRST, "15:00");
      await saveDraft(db, fx, fx.empIds[1], LAST, "15:00");
      await publisher.query("BEGIN");
      await publish(publisher, fx);

      const writerPid = await pidOf(writer);
      const saved = saveDraft(writer, fx, fx.empIds[1], LAST, "17:00");
      await untilWaiting(writerPid);
      await publisher.query("COMMIT");
      await saved;

      expect(await startTimes(fx, fx.empIds[1], LAST)).toEqual({
        published: "15:00",
        draft: "17:00",
      });
    });
  });

  it("waits for someone locking days in the order Import does, with no deadlock", async () => {
    await withTwo(async (fx, writer, publisher) => {
      await saveDraft(db, fx, fx.empIds[1], LAST, "15:00");
      await saveDraft(db, fx, fx.empIds[0], FIRST, "15:00");
      await writer.query("BEGIN");
      await saveDraft(writer, fx, fx.empIds[0], FIRST, "16:00");
      const published = publish(publisher, fx);
      await untilWaiting(await pidOfWaiting(publisher));
      await saveDraft(writer, fx, fx.empIds[1], LAST, "18:00");
      await writer.query("COMMIT");
      await published;

      expect(await startTimes(fx, fx.empIds[0], FIRST)).toEqual({ published: "16:00" });
      expect(await startTimes(fx, fx.empIds[1], LAST)).toEqual({ published: "18:00" });
    });
  });
});

/** A connection busy with a query can't be asked for its own pid. */
async function pidOfWaiting(client: Client): Promise<number> {
  return (client as unknown as { processID: number }).processID;
}
