// @vitest-environment node

/**
 * Migration 213: a publish naming the drafts its publisher reviewed puts out
 * those or nothing, and a shift moved during a publish waits its turn. Rows sit
 * on far-future dates and are removed again.
 *
 * Skipped when the local Postgres is unreachable.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { actAsAuthenticated } from "./helpers/simulated-jwt";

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

const FIRST = "2036-05-06";
const LAST = "2036-05-07";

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

async function review(fx: Fixture): Promise<string> {
  const { reviewed } = await one<{ reviewed: string }>(
    `SELECT public.schedule_drafts_fingerprint($1, $2::date, $3::date) AS reviewed`,
    [fx.orgId, FIRST, LAST],
  );
  return reviewed;
}

const publish = (client: Client, fx: Fixture, reviewed: string) =>
  client.query(`SELECT public.publish_reviewed_schedule($1, $2::date, $3::date, $4, $5)`, [
    fx.orgId,
    FIRST,
    LAST,
    fx.actorId,
    reviewed,
  ]);

const NOTE_TYPE = "Migration 213 note";

async function addNote(fx: Fixture, empId: string, date: string) {
  const { id: typeId } = await one<{ id: string }>(
    `INSERT INTO public.indicator_types (org_id, name, color) VALUES ($1, $2, '#2563eb') RETURNING id`,
    [fx.orgId, NOTE_TYPE],
  );
  await db.query(
    `INSERT INTO public.schedule_notes (org_id, emp_id, date, indicator_type_id, status, shift_id, job_id)
     VALUES ($1, $2, $3::date, $4, 'draft', $5, $6)`,
    [fx.orgId, empId, date, typeId, fx.shiftId, fx.jobId],
  );
}

async function noteStatuses(fx: Fixture) {
  const { rows } = await db.query<{ status: string }>(
    `SELECT status FROM public.schedule_notes WHERE org_id = $1 AND date BETWEEN $2::date AND $3::date`,
    [fx.orgId, FIRST, LAST],
  );
  return rows.map((row) => row.status);
}

const REFUSED = /drafts changed since they were reviewed/;

async function cleanup(fx: Fixture) {
  await db.query(
    `DELETE FROM public.schedule_notes WHERE org_id = $1 AND date BETWEEN $2::date AND $3::date`,
    [fx.orgId, FIRST, LAST],
  );
  await db.query(`DELETE FROM public.indicator_types WHERE org_id = $1 AND name = $2`, [
    fx.orgId,
    NOTE_TYPE,
  ]);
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

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});

afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("213 a publish of what was reviewed", () => {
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

  it("goes through while the drafts are the ones reviewed", async () => {
    await withTwo(async (fx, _writer, publisher) => {
      await saveDraft(db, fx, fx.empIds[0], FIRST, "15:00");
      await addNote(fx, fx.empIds[0], FIRST);
      await publish(publisher, fx, await review(fx));
      expect(await startTimes(fx, fx.empIds[0], FIRST)).toEqual({ published: "15:00" });
      expect(await noteStatuses(fx)).toEqual(["published"]);
    });
  });

  it.each<[string, (fx: Fixture) => Promise<unknown>]>([
    ["an edit", (fx) => saveDraft(db, fx, fx.empIds[0], FIRST, "16:30")],
    ["a first draft on another day", (fx) => saveDraft(db, fx, fx.empIds[1], LAST, "16:30")],
    ["a schedule note", (fx) => addNote(fx, fx.empIds[0], FIRST)],
    [
      "a withdrawn draft",
      (fx) =>
        db.query(
          `DELETE FROM public.schedule_cells WHERE org_id = $1 AND emp_id = $2 AND date = $3`,
          [fx.orgId, fx.empIds[1], FIRST],
        ),
    ],
  ])("publishes nothing after %s it didn't show", async (_case, change) => {
    await withTwo(async (fx, _writer, publisher) => {
      await saveDraft(db, fx, fx.empIds[0], FIRST, "15:00");
      await saveDraft(db, fx, fx.empIds[1], FIRST, "15:00");
      const reviewed = await review(fx);
      await change(fx);
      await expect(publish(publisher, fx, reviewed)).rejects.toThrow(REFUSED);
      expect(await startTimes(fx, fx.empIds[0], FIRST)).not.toHaveProperty("published");

      await publish(publisher, fx, await review(fx));
      expect(await startTimes(fx, fx.empIds[0], FIRST)).toHaveProperty("published");
    });
  });

  it("refuses an edit that was still being saved when the publish began", async () => {
    await withTwo(async (fx, writer, publisher) => {
      await saveDraft(db, fx, fx.empIds[0], FIRST, "15:00");
      const reviewed = await review(fx);
      await writer.query("BEGIN");
      await saveDraft(writer, fx, fx.empIds[0], FIRST, "16:30");

      const published = publish(publisher, fx, reviewed).then(
        () => "published",
        (error: Error) => error.message,
      );
      await untilWaiting(processId(publisher));
      await writer.query("COMMIT");
      expect(await published).toMatch(REFUSED);
      expect(await startTimes(fx, fx.empIds[0], FIRST)).toEqual({ draft: "16:30" });
    });
  });

  it("makes a shift moved during a publish wait, with no deadlock", async () => {
    await withTwo(async (fx, writer, publisher) => {
      const mover = new Client(DB_CONFIG);
      await mover.connect();
      try {
        await saveDraft(db, fx, fx.empIds[0], FIRST, "15:00");
        await saveDraft(db, fx, fx.empIds[1], LAST, "15:00");
        await writer.query("BEGIN");
        await saveDraft(writer, fx, fx.empIds[1], LAST, "16:30");
        const published = publishAny(publisher, fx);
        await untilWaiting(processId(publisher));

        await mover.query("BEGIN");
        await actAsAuthenticated(mover, {
          sub: fx.actorId,
          role: "authenticated",
          org_id: fx.orgId,
          org_role: "super_admin",
          platform_role: "none",
        });
        const moved = mover.query(
          `SELECT public.move_shift($1::uuid, $2::uuid, $3::date, $4::uuid, $3::date, 'worked',
             ARRAY[$5::bigint], ARRAY[$6::bigint], NULL::bigint, '15:00', '23:00', 'move',
             p_target_was_empty => true)`,
          [fx.orgId, fx.empIds[0], FIRST, fx.empIds[1], fx.shiftId, fx.jobId],
        );
        await untilWaiting(processId(mover));
        await writer.query("COMMIT");
        await published;
        await moved;
        await mover.query("COMMIT");

        expect(await startTimes(fx, fx.empIds[1], LAST)).toEqual({ published: "16:30" });
        expect(await startTimes(fx, fx.empIds[1], FIRST)).toEqual({ draft: "15:00" });
      } finally {
        await mover.query("ROLLBACK").catch(() => undefined);
        await mover.end();
      }
    });
  });
});

const publishAny = (client: Client, fx: Fixture) =>
  client.query(`SELECT public.publish_schedule($1, $2::date, $3::date, $4)`, [
    fx.orgId,
    FIRST,
    LAST,
    fx.actorId,
  ]);

/** A connection busy with a query can't be asked for its own pid. */
const processId = (client: Client) => (client as unknown as { processID: number }).processID;
