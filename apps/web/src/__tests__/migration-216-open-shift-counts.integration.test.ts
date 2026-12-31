// @vitest-environment node

/**
 * Migration 216: an added open shift's count follows the drafts it came from,
 * and a called-off job with no shift counts in every area its person works in.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { applyMissingMigrations } from "./helpers/missing-migrations";
import { simulatedTokenClaims } from "./helpers/simulated-jwt";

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
    await probe.query("SELECT 1 FROM public.focus_areas LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const DAY = "2031-06-09";
let db: Client;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T & Record<string, unknown>>(sql, params);
  if (!rows[0]) throw new Error("Seeded data missing; run npm run db:reset");
  return rows[0];
}

describe.runIf(reachable)("open shift counts follow drafts (216, live DB)", () => {
  let place: { orgId: string; areaId: string; shiftId: string; jobId: string };
  let editor: string;
  let people: string[];

  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });
  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
    await applyMissingMigrations(db, "216");
    place = await one(
      `SELECT area.org_id AS "orgId", area.id AS "areaId", shift.id AS "shiftId", job.id AS "jobId"
         FROM public.organizations o
         JOIN public.focus_areas area ON area.org_id = o.id AND area.archived_at IS NULL
         JOIN public.shift_categories shift
           ON shift.org_id = o.id AND shift.focus_area_id = area.id AND shift.archived_at IS NULL
          AND shift.start_time IS NOT NULL AND shift.end_time IS NOT NULL
         JOIN public.jobs job
           ON job.org_id = o.id AND job.archived_at IS NULL AND job.assignment_mode <> 'shiftless'
          AND (cardinality(job.applicable_shift_ids) = 0 OR shift.id = ANY (job.applicable_shift_ids))
        WHERE o.slug = 'calmhaven' ORDER BY area.id, shift.id, job.id LIMIT 1`,
    );
    editor = (
      await one<{ id: string }>(
        "SELECT id FROM auth.users WHERE email = 'qa-super-admin@dubgrid.test'",
      )
    ).id;
    people = (
      await db.query<{ id: string }>(
        `SELECT id FROM public.employees e
          WHERE org_id = $1 AND status = 'active' AND archived_at IS NULL
            AND public.employee_schedulable_on(id, $2::date)
          ORDER BY id LIMIT 4`,
        [place.orgId, DAY],
      )
    ).rows.map((row) => row.id);
    expect(people).toHaveLength(4);
    await db.query(
      "UPDATE public.employees SET focus_area_ids = ARRAY[$2::BIGINT] WHERE id = ANY ($1::UUID[])",
      [people, place.areaId],
    );
  });
  afterEach(async () => {
    await db.query("RESET ROLE").catch(() => undefined);
    await db.query("ROLLBACK");
  });

  const write = (
    who: number,
    kind: "draft" | "published",
    works: boolean,
    jobId: string = place.jobId,
  ) =>
    db.query(
      `SELECT public.write_schedule_cell_snapshot_internal(
         $1, $2, $3::date, $4, $5, $6::bigint[], $7::bigint[], NULL,
         NULL, NULL, NULL, FALSE, $8::bigint, NULL, $9)`,
      [
        place.orgId,
        people[who],
        DAY,
        kind,
        works ? "worked" : "deleted",
        works ? [place.shiftId] : [],
        works ? [jobId] : [],
        place.areaId,
        editor,
      ],
    );
  const undoDraft = (who: number) =>
    db.query(
      `DELETE FROM public.schedule_cell_snapshots AS draft USING public.schedule_cells AS cell
        WHERE draft.cell_id = cell.id AND cell.emp_id = $1 AND cell.date = $2::date
          AND draft.snapshot_kind = 'draft'`,
      [people[who], DAY],
    );

  /** Runs `sql` as the signed-in Super Admin. */
  async function asEditor<T>(sql: string, params: unknown[]): Promise<T[]> {
    await db.query("SELECT set_config('request.jwt.claims', $1::text, true)", [
      JSON.stringify(
        simulatedTokenClaims({ role: "authenticated", sub: editor, org_id: place.orgId }),
      ),
    ]);
    await db.query("SET LOCAL ROLE authenticated");
    const { rows } = await db.query<T & Record<string, unknown>>(sql, params);
    await db.query("RESET ROLE");
    await db.query("SELECT set_config('request.jwt.claims', '', true)");
    return rows;
  }
  const add = (base: number, publishedBase: number) =>
    asEditor(`SELECT public.add_open_shifts($1, $2, $3::date, $4, $5, $6, 1, $7)`, [
      place.orgId,
      place.areaId,
      DAY,
      place.shiftId,
      place.jobId,
      base,
      publishedBase,
    ]);
  const counts = async () =>
    (
      await asEditor<{ needed: number; draft_needed: number | null }>(
        `SELECT needed, draft_needed FROM public.day_staffing_needs_in_range($1, $2::date, $2::date)`,
        [place.orgId, DAY],
      )
    ).map((row) => [row.needed, row.draft_needed]);
  const publish = () =>
    asEditor(`SELECT public.publish_schedule($1, $2::date, $2::date, $3)`, [
      place.orgId,
      DAY,
      editor,
    ]);

  it("keeps an added open shift when the removal beside it is undone", async () => {
    await write(0, "published", true);
    await write(1, "published", true);
    await write(0, "draft", false);
    await add(1, 2);
    expect(await counts()).toEqual([[3, 2]]);
    const { id: otherJobId } = await one<{ id: string }>(
      `SELECT id FROM public.jobs
        WHERE org_id = $1 AND id <> $2 AND archived_at IS NULL AND assignment_mode <> 'shiftless'
          AND (cardinality(applicable_shift_ids) = 0 OR $3 = ANY (applicable_shift_ids))
        ORDER BY id LIMIT 1`,
      [place.orgId, place.jobId, place.shiftId],
    );

    // The day keeps a draft, which removes someone in another job on the shift.
    await write(2, "published", true, otherJobId);
    await write(2, "draft", false);
    await undoDraft(0);
    expect(await counts()).toEqual([[3, null]]);
    await publish();
    expect(await counts()).toEqual([[3, null]]);
  });

  it("still publishes one fewer needed while the removal stands, however it's filled", async () => {
    await write(0, "published", true);
    await write(1, "published", true);
    await write(0, "draft", false);
    await add(1, 2);
    await write(2, "draft", true);
    expect(await counts()).toEqual([[3, 2]]);
    await publish();
    expect(await counts()).toEqual([[2, null]]);
  });

  it("adds no open shift for a drafted person who is taken out again", async () => {
    await write(0, "draft", true);
    await write(1, "draft", true);
    await add(2, 0);
    expect(await counts()).toEqual([[1, 3]]);
    await undoDraft(1);
    expect(await counts()).toEqual([[1, 2]]);
    await publish();
    expect(await counts()).toEqual([[2, null]]);
  });

  it("credits a called-off job with no shift to each area its person works in", async () => {
    const areas = (
      await db.query<{ id: string }>(
        "SELECT id FROM public.focus_areas WHERE org_id = $1 ORDER BY id LIMIT 3",
        [place.orgId],
      )
    ).rows.map((row) => row.id);
    expect(areas).toHaveLength(3);
    await db.query("UPDATE public.employees SET focus_area_ids = $2::BIGINT[] WHERE id = $1", [
      people[0],
      areas.slice(0, 2),
    ]);
    const state = { kind: "worked", segments: [{ shiftId: null, jobId: Number(place.jobId) }] };
    const { id } = await one<{ id: string }>(
      `INSERT INTO public.shift_requests
         (org_id, type, status, requester_emp_id, requester_shift_date, requester_state, absence_type_id)
       SELECT $1, 'calloff', 'approved', $2, $3, $4, min(id)
         FROM public.absence_types WHERE org_id = $1 RETURNING id`,
      [place.orgId, people[0], DAY, state],
    );
    await db.query(
      `INSERT INTO public.shift_requests
         (org_id, type, status, requester_emp_id, requester_shift_date, requester_state, parent_request_id)
       VALUES ($1, 'pickup', 'open', $2, $3, $4, $5)`,
      [place.orgId, people[0], DAY, state, id],
    );
    const waiting = [];
    for (const area of areas) {
      const row = await one<{ waiting: string }>(
        "SELECT public.called_off_shifts_waiting($1, $2, NULL, $3, $4::DATE) AS waiting",
        [place.orgId, area, place.jobId, DAY],
      );
      waiting.push(Number(row.waiting));
    }
    expect(waiting).toEqual([1, 1, 0]);
  });

  it("keeps the working-out to the server", async () => {
    const { open } = await one<{ open: boolean }>(
      `SELECT has_function_privilege('authenticated',
         'public.staffing_need_after_drafts(public.day_staffing_needs)', 'EXECUTE') AS open`,
    );
    expect(open).toBe(false);
  });
});
