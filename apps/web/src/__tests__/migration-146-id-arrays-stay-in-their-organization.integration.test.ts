// @vitest-environment node

/**
 * Migration 146 (F-222): a write to an id array refuses an id it adds from
 * another organization, for jobs, roles and certifications, and leaves a row
 * that already holds one free to save other edits. Each case runs 146 from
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
    await probe.query("SELECT 1 FROM public.jobs LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();

const MIGRATION = readFileSync(
  migrationPath("146_id_arrays_stay_in_their_organization.sql"),
  "utf8",
);

interface OrgIds {
  orgId: string;
  focusAreaId: number;
  departmentId: number;
  certificationId: number;
  jobId: number;
  roleId: number;
}

let db: Client;
let home: OrgIds;
let foreign: OrgIds;

async function idOf(table: string, orgId: string): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.${table} WHERE org_id = $1 ORDER BY id LIMIT 1`,
    [orgId],
  );
  if (!rows[0]) throw new Error(`No ${table} row. Run npm run db:reset`);
  return Number(rows[0].id);
}

async function loadOrg(slug: string): Promise<OrgIds> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.organizations WHERE slug = $1`,
    [slug],
  );
  if (!rows[0]) throw new Error(`No ${slug} organization. Run npm run db:reset`);
  const orgId = rows[0].id;
  return {
    orgId,
    focusAreaId: await idOf("focus_areas", orgId),
    departmentId: await idOf("departments", orgId),
    certificationId: await idOf("certifications", orgId),
    jobId: await idOf("jobs", orgId),
    roleId: await idOf("organization_roles", orgId),
  };
}

async function refusal(sql: string, params: unknown[]): Promise<string | null> {
  await db.query("SAVEPOINT attempt");
  try {
    await db.query(sql, params);
    await db.query("RELEASE SAVEPOINT attempt");
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as Error).message;
  }
}

describe.skipIf(!reachable)("146 id arrays stay inside their organization", () => {
  beforeAll(async () => {
    db = new Client(DB_CONFIG);
    await db.connect();
    home = await loadOrg("calmhaven");
    foreign = await loadOrg("evergreen-care");
  });

  afterAll(async () => {
    await db?.end();
  });

  beforeEach(async () => {
    await db.query("BEGIN");
    await db.query(MIGRATION);
  });

  afterEach(async () => {
    await db.query("ROLLBACK");
  });

  it("refuses a job naming another organization's focus area, role or certification", async () => {
    for (const [column, id] of [
      ["focus_area_ids", foreign.focusAreaId],
      ["eligible_role_ids", foreign.roleId],
      ["required_certification_ids", foreign.certificationId],
      ["department_ids", foreign.departmentId],
    ] as const) {
      expect(
        await refusal(
          `UPDATE public.jobs SET ${column} = COALESCE(${column}, '{}') || $2::BIGINT WHERE id = $1`,
          [home.jobId, id],
        ),
      ).toMatch(new RegExp(`Invalid ${column}: ${id} is not in this organization`));
    }
  });

  it("accepts the organization's own ids", async () => {
    expect(
      await refusal(
        `UPDATE public.jobs
            SET focus_area_ids = ARRAY[$2::BIGINT], eligible_role_ids = ARRAY[$3::BIGINT]
          WHERE id = $1`,
        [home.jobId, home.focusAreaId, home.roleId],
      ),
    ).toBeNull();
  });

  it("refuses a role or certification naming another organization's department", async () => {
    expect(
      await refusal(
        `UPDATE public.organization_roles SET department_ids = ARRAY[$2::BIGINT] WHERE id = $1`,
        [home.roleId, foreign.departmentId],
      ),
    ).toMatch(/Invalid department_ids/);
    expect(
      await refusal(
        `UPDATE public.organization_roles SET required_certification_ids = ARRAY[$2::BIGINT]
          WHERE id = $1`,
        [home.roleId, foreign.certificationId],
      ),
    ).toMatch(/Invalid required_certification_ids/);
    expect(
      await refusal(
        `UPDATE public.certifications SET department_ids = ARRAY[$2::BIGINT] WHERE id = $1`,
        [home.certificationId, foreign.departmentId],
      ),
    ).toMatch(/Invalid department_ids/);
  });

  it("still saves a row that already holds a foreign id", async () => {
    await db.query("SET LOCAL session_replication_role = replica");
    await db.query(`UPDATE public.jobs SET focus_area_ids = ARRAY[$2::BIGINT] WHERE id = $1`, [
      home.jobId,
      foreign.focusAreaId,
    ]);
    await db.query("SET LOCAL session_replication_role = origin");

    expect(
      await refusal(`UPDATE public.jobs SET name = name WHERE id = $1`, [home.jobId]),
    ).toBeNull();
    expect(
      await refusal(
        `UPDATE public.jobs SET focus_area_ids = focus_area_ids || $2::BIGINT WHERE id = $1`,
        [home.jobId, home.focusAreaId],
      ),
    ).toBeNull();
  });
});
