// @vitest-environment node

/**
 * Migration 168 (F-272): Settings saves that write more than once apply whole
 * or not at all, and only the server may call them. Each case runs 168 from
 * its file inside BEGIN/ROLLBACK against the seeded local database.
 *
 * Skipped when the local Postgres is unreachable (CI without Supabase).
 */

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { migrationPath } from "./helpers/sql-inventory";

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
    await probe.query("SELECT 1 FROM public.coverage_requirements LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(migrationPath("168_atomic_settings_saves.sql"), "utf8");

let db: Client;

async function errorOf(sql: string, params: unknown[]): Promise<string> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(sql, params);
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
  }
}

async function asServer() {
  await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
    JSON.stringify({ role: "service_role" }),
  ]);
}

/** A focus area with a job, in an organization with at least one employee. */
async function focusAreaAndJob() {
  const { rows } = await db.query<{ org_id: string; focus_area_id: number; job_id: number }>(
    `SELECT f.org_id, f.id AS focus_area_id, j.id AS job_id
       FROM public.focus_areas f
       JOIN public.jobs j ON j.org_id = f.org_id AND j.archived_at IS NULL
      WHERE f.archived_at IS NULL
        -- An interrupted test run can leave an organization with nobody to act.
        AND EXISTS (SELECT 1 FROM public.organization_memberships m
                     WHERE m.org_id = f.org_id AND m.org_role = 'super_admin'
                       AND m.archived_at IS NULL)
      ORDER BY f.org_id, f.id, j.id
      LIMIT 1`,
  );
  if (!rows[0]) throw new Error("The seed needs a focus area and a job");
  return rows[0];
}

/** A job row as the settings route sends it. */
function jobRow(name: string) {
  return JSON.stringify({
    name,
    abbr: "AJ",
    show_on_grid: true,
    assignment_mode: "with_shift",
    eligibility_mode: "and",
    focus_area_ids: [],
    department_ids: [],
    applicable_shift_ids: [],
    eligible_role_ids: [],
    required_certification_ids: [],
    color: "#E2E8F0",
    border_color: "transparent",
    text_color: "#1E293B",
    default_start_time: null,
    default_end_time: null,
    default_duration_hours: null,
    default_duration_minutes: null,
    sort_order: 99,
    system_key: null,
  });
}

/** A certification row as the settings route sends it. */
function certification(name: string, sortOrder: number) {
  return { name, abbr: name.slice(-2), department_ids: [], sort_order: sortOrder };
}

async function coverageRows(orgId: string, focusAreaId: number, jobId: number) {
  const { rows } = await db.query<{ min_staff: number }>(
    `SELECT min_staff FROM public.coverage_requirements
      WHERE org_id = $1 AND focus_area_id = $2 AND job_id = $3 AND preferred_shift_id IS NULL
      ORDER BY day_of_week NULLS FIRST`,
    [orgId, focusAreaId, jobId],
  );
  return rows.map((row) => row.min_staff);
}

describe.skipIf(!reachable)("migration 168: atomic settings saves", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
  });
  afterAll(async () => {
    await db.end();
  });
  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
  });
  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("refuses a caller that isn't the server", async () => {
    const { org_id, focus_area_id, job_id } = await focusAreaAndJob();
    await db.query(`SELECT set_config('request.jwt.claims', $1::text, true)`, [
      JSON.stringify({ role: "authenticated", sub: "8af6f242-c060-4920-a7db-91b4cb66fd26" }),
    ]);
    for (const call of [
      [
        `SELECT public.replace_coverage_requirements($1, $2, $3, NULL, '[]')`,
        [org_id, focus_area_id, job_id],
      ],
      [`SELECT public.archive_focus_area($1, $2)`, [org_id, focus_area_id]],
      [`SELECT public.save_named_settings('certifications', $1, '{}', '{}', '[]', '[]')`, [org_id]],
      [`SELECT public.save_job_definition($1, $2, '{}', '{}', '{}', NULL)`, [org_id, job_id]],
    ] as const) {
      expect(await errorOf(call[0], [...call[1]])).toMatch(/server only/);
    }
  });

  it("grants the functions to the server alone", async () => {
    const { rows } = await db.query<{ proname: string; anyone: boolean }>(
      `SELECT p.proname,
              has_function_privilege('authenticated', p.oid, 'execute')
                OR has_function_privilege('anon', p.oid, 'execute') AS anyone
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN ('replace_coverage_requirements', 'archive_focus_area',
                            'save_job_definition', 'save_named_settings')`,
    );
    expect(rows).toHaveLength(4);
    expect(rows.filter((row) => row.anyone)).toEqual([]);
  });

  it("replaces an option's requirements, and keeps the old ones when a new row is refused", async () => {
    const { org_id, focus_area_id, job_id } = await focusAreaAndJob();
    await asServer();
    await db.query(
      `SELECT public.replace_coverage_requirements($1, $2, $3, NULL,
         '[{"day_of_week": null, "min_staff": 2, "max_staff": null}]')`,
      [org_id, focus_area_id, job_id],
    );
    expect(await coverageRows(org_id, focus_area_id, job_id)).toEqual([2]);

    const refused = await errorOf(
      `SELECT public.replace_coverage_requirements($1, $2, $3, NULL,
         '[{"day_of_week": 1, "min_staff": 4, "max_staff": null},
           {"day_of_week": 2, "min_staff": 4, "max_staff": 1}]')`,
      [org_id, focus_area_id, job_id],
    );
    expect(refused).toMatch(/coverage_req_max_check/);
    expect(await coverageRows(org_id, focus_area_id, job_id)).toEqual([2]);
  });

  it("archives a focus area, its shifts and everyone's assignment to it together", async () => {
    const { org_id, focus_area_id } = await focusAreaAndJob();
    await db.query(
      `UPDATE public.employees SET focus_area_ids = array_append(focus_area_ids, $2)
        WHERE id = (SELECT id FROM public.employees WHERE org_id = $1 LIMIT 1)
          AND NOT (focus_area_ids @> ARRAY[$2]::bigint[])`,
      [org_id, focus_area_id],
    );
    await asServer();
    await db.query(`SELECT public.archive_focus_area($1, $2)`, [org_id, focus_area_id]);

    const { rows } = await db.query<{ area: string | null; shifts: number; people: number }>(
      `SELECT (SELECT archived_at::text FROM public.focus_areas WHERE id = $2) AS area,
              (SELECT count(*)::int FROM public.shift_categories
                WHERE focus_area_id = $2 AND archived_at IS NULL) AS shifts,
              (SELECT count(*)::int FROM public.employees
                WHERE org_id = $1 AND focus_area_ids @> ARRAY[$2]::bigint[]) AS people`,
      [org_id, focus_area_id],
    );
    expect(rows[0]!.area).not.toBeNull();
    expect(rows[0]).toMatchObject({ shifts: 0, people: 0 });
  });

  it("creates no job when its overrides are refused", async () => {
    const { org_id } = await focusAreaAndJob();
    const { rows: foreign } = await db.query<{ id: number }>(
      `SELECT id FROM public.shift_categories WHERE org_id <> $1 AND archived_at IS NULL LIMIT 1`,
      [org_id],
    );
    if (!foreign[0]) throw new Error("The seed needs a shift in another organization");
    const count = async () =>
      (
        await db.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM public.jobs WHERE org_id = $1 AND name = 'Atomic job'`,
          [org_id],
        )
      ).rows[0]!.n;
    // Saving a job needs a Super Admin, so the refusal can only come from the shift.
    const { rows: members } = await db.query<{ user_id: string }>(
      `SELECT user_id FROM public.organization_memberships
        WHERE org_id = $1 AND org_role = 'super_admin' AND archived_at IS NULL
        ORDER BY user_id LIMIT 1`,
      [org_id],
    );
    if (!members[0]) throw new Error("The seed needs a Super Admin in the organization");
    const actor = members[0]!.user_id;
    await asServer();

    const refused = await errorOf(`SELECT public.save_job_definition($1, NULL, $2, $3, '{}', $4)`, [
      org_id,
      jobRow("Atomic job"),
      JSON.stringify({ [String(foreign[0].id)]: { start: "07:00", end: "15:00" } }),
      actor,
    ]);
    expect(refused).toMatch(/shift/i);
    expect(refused).not.toMatch(/actor/);
    expect(await count()).toBe(0);

    await db.query(`SELECT public.save_job_definition($1, NULL, $2, '{}', '{}', $3)`, [
      org_id,
      jobRow("Atomic job"),
      actor,
    ]);
    expect(await count()).toBe(1);
  });

  it("saves a list whole: archives, restores by name, updates and inserts, or none of it", async () => {
    const { org_id } = await focusAreaAndJob();
    const { rows: seeded } = await db.query<{ id: number }>(
      `INSERT INTO public.certifications (org_id, name, abbr, sort_order)
       VALUES ($1, 'Atomic A', 'AA', 0), ($1, 'Atomic B', 'AB', 1) RETURNING id`,
      [org_id],
    );
    const [a, b] = seeded.map((row) => row.id) as [number, number];
    const names = async () =>
      (
        await db.query<{ name: string; archived: boolean }>(
          `SELECT name, archived_at IS NOT NULL AS archived FROM public.certifications
            WHERE org_id = $1 AND name LIKE 'Atomic%' ORDER BY name, id`,
          [org_id],
        )
      ).rows;
    await asServer();

    const refused = await errorOf(
      `SELECT public.save_named_settings('certifications', $1, '{}', $2, $3, $4)`,
      [
        org_id,
        [b],
        JSON.stringify([{ id: a, row: certification("Atomic A2", 0) }]),
        JSON.stringify([certification("Atomic C", 1), certification("Atomic C", 2)]),
      ],
    );
    expect(refused).toMatch(/certifications_org_name_active_unique/);
    expect(await names()).toEqual([
      { name: "Atomic A", archived: false },
      { name: "Atomic B", archived: false },
    ]);

    const { rows } = await db.query<{ result: { created: number; updated: number } }>(
      `SELECT public.save_named_settings('certifications', $1, '{}', $2, $3, $4) AS result`,
      [
        org_id,
        [b],
        JSON.stringify([{ id: a, row: certification("Atomic A2", 0) }]),
        JSON.stringify([certification("Atomic B", 1)]),
      ],
    );
    expect(rows[0]!.result).toEqual({ created: 1, updated: 1 });
    expect(await names()).toEqual([
      { name: "Atomic A2", archived: false },
      { name: "Atomic B", archived: false },
    ]);
    const { rows: restored } = await db.query<{ id: number }>(
      `SELECT id FROM public.certifications WHERE org_id = $1 AND name = 'Atomic B'`,
      [org_id],
    );
    expect(restored.map((row) => row.id)).toEqual([b]);
  });

  it("refuses a table that isn't a settings list", async () => {
    const { org_id } = await focusAreaAndJob();
    await asServer();
    expect(
      await errorOf(`SELECT public.save_named_settings('employees', $1, '{}', '{}', '[]', '[]')`, [
        org_id,
      ]),
    ).toMatch(/Not a settings list/);
  });
});
