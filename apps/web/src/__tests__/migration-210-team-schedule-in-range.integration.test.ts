// @vitest-environment node

/**
 * Migration 210: the phone's schedule reads come from one function. It returns
 * every shift and absence of one organization in a range, drafts included, and
 * only the server may call it.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import type { TeamSchedule } from "@dubgrid/data-access";
import { applyMissingMigrations } from "./helpers/missing-migrations";
import {
  asSuperuser,
  asUser,
  loadRequestFixture,
  writeWorked,
  type RequestFixture,
} from "./helpers/request-fixture";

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
let fx: RequestFixture;

beforeAll(async () => {
  if (!reachable) return;
  db = new Client(DB_CONFIG);
  await db.connect();
});
afterAll(async () => {
  await db?.end().catch(() => undefined);
});

describe.runIf(reachable)("team_schedule_in_range (210, live DB)", () => {
  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "210");
    fx = await loadRequestFixture(db);
    await writeWorked(db, fx, "published", fx.peer.empId, fx.date);
    await writeWorked(db, fx, "draft", fx.outsider.empId, fx.date);
    await db.query(
      `SELECT public.write_schedule_cell_snapshot_internal(
         $1, $2, $3::date, 'published', 'absence', NULL, NULL,
         $4::bigint, NULL, NULL, NULL, FALSE, NULL, NULL, $5, NULL)`,
      [fx.orgId, fx.peer.empId, fx.otherDate, fx.absenceTypeId, fx.superAdmin.userId],
    );
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
    await asSuperuser(db);
  });

  async function read(
    options: { orgId?: string; endDate?: string; empId?: string; hidden?: string[] } = {},
  ): Promise<TeamSchedule> {
    const { rows } = await db.query<{ schedule: TeamSchedule }>(
      `SELECT public.team_schedule_in_range($1, $2, $3, $4, $5) AS schedule`,
      [
        options.orgId ?? fx.orgId,
        fx.date,
        options.endDate ?? fx.otherDate,
        options.empId ?? null,
        options.hidden ?? [],
      ],
    );
    return rows[0].schedule;
  }

  const days = (schedule: TeamSchedule) =>
    schedule.shifts.map(([empId, date, , kind, state]) => `${empId} ${date} ${kind} ${state}`);

  it("returns published shifts, drafts and absences, and names each person once", async () => {
    const schedule = await read();

    expect(days(schedule).sort()).toEqual(
      [
        `${fx.peer.empId} ${fx.date} published worked`,
        `${fx.outsider.empId} ${fx.date} draft worked`,
        `${fx.peer.empId} ${fx.otherDate} published absence`,
      ].sort(),
    );
    expect(schedule.staff.map((person) => person.id).sort()).toEqual(
      [fx.peer.empId, fx.outsider.empId].sort(),
    );

    const worked = schedule.shifts.find(
      ([empId, date]) => empId === fx.peer.empId && date === fx.date,
    );
    expect(worked).toEqual([
      ...[fx.peer.empId, fx.date, fx.focusAreaId, "published", "worked", null],
      ...[null, null, null, null],
      ...[0, fx.shiftId, fx.jobId, false, expect.stringMatching(/^[0-9a-f-]{36}$/)],
    ]);
    const absence = schedule.shifts.find(([, date]) => date === fx.otherDate);
    expect(absence?.[5]).toBe(fx.absenceTypeId);
    expect(absence?.slice(10)).toEqual([null, null, null, null, null]);
  });

  it("returns a day's two shifts in order, beside the draft that changes them", async () => {
    await db.query(
      `SELECT public.write_schedule_cell_snapshot_internal(
         $1, $2, $3::date, 'published', 'worked', ARRAY[$4::bigint, $4::bigint],
         ARRAY[$5::bigint, $5::bigint], NULL, NULL, NULL, NULL, FALSE, $6::bigint, NULL, $7,
         ARRAY[false, true])`,
      [
        ...[fx.orgId, fx.outsider.empId, fx.date, fx.shiftId, fx.jobId, fx.focusAreaId],
        fx.superAdmin.userId,
      ],
    );

    const { shifts } = await read({ empId: fx.outsider.empId });

    expect(shifts.map((shift) => [shift[3], shift[10], shift[13]])).toEqual([
      ["draft", 0, false],
      ["published", 0, false],
      ["published", 1, true],
    ]);
  });

  it("keeps to the days, the person and the organization asked for", async () => {
    expect(days(await read({ endDate: fx.date }))).toHaveLength(2);
    expect(days(await read({ empId: fx.outsider.empId }))).toEqual([
      `${fx.outsider.empId} ${fx.date} draft worked`,
    ]);

    const { rows: others } = await db.query<{ id: string }>(
      `SELECT id FROM public.organizations WHERE id <> $1 ORDER BY id LIMIT 1`,
      [fx.orgId],
    );
    expect(await read({ orgId: others[0].id })).toEqual({ shifts: [], staff: [] });
    expect(await read({ orgId: others[0].id, empId: fx.peer.empId })).toEqual({
      shifts: [],
      staff: [],
    });
  });

  it("leaves out hidden people, and keeps someone with no account", async () => {
    await db.query(`UPDATE public.employees SET user_id = NULL WHERE id = $1`, [fx.outsider.empId]);

    const schedule = await read({ hidden: [fx.peer.userId] });

    expect(days(schedule)).toEqual([`${fx.outsider.empId} ${fx.date} draft worked`]);
    expect(schedule.staff.map((person) => person.id)).toEqual([fx.outsider.empId]);
  });

  it("answers the server alone, since it includes drafts", async () => {
    await db.query("SAVEPOINT member");
    await asUser(db, fx.superAdmin, fx.orgId);
    await expect(read()).rejects.toMatchObject({ code: "42501" });
    await db.query("ROLLBACK TO SAVEPOINT member");
    await asSuperuser(db);

    await db.query("SET LOCAL ROLE service_role");
    expect((await read()).shifts).toHaveLength(3);
  });
});
