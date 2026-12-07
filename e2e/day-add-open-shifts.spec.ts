import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN, QA_SUPER_ADMIN_EMAIL } from "./helpers/auth";

// Item 64b: a scheduler adds an open shift to an area's day in Day. It shows as
// a dashed "Not published" row, publishes with the period, a teammate offers
// to cover it, a manager approves, and the open shift closes. Publish, the
// offer and the approval run through the real SQL functions, on tomorrow in
// the organization's own time zone, for a shift and job no weekly requirement
// asks for, so the only open shift there is the one added.

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";

interface Fixture {
  orgId: string;
  day: string;
  areaId: number;
  areaName: string;
  shiftId: number;
  shiftName: string;
  jobId: number;
  jobName: string;
  managerUserId: string;
  volunteer: { userId: string; empId: string };
  original: { focus_area_ids: number[]; role_ids: number[]; certification_id: number | null };
}

let fx: Fixture | null = null;

async function withDatabase<T>(operation: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    return await operation(db);
  } finally {
    await db.end();
  }
}

async function one<T>(db: Client, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`No seed row for: ${sql}`);
  return rows[0] as T;
}

async function asUser<T>(
  db: Client,
  fixture: Fixture,
  userId: string,
  sql: string,
  params: unknown[],
) {
  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL ROLE authenticated");
    await db.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({
        sub: userId,
        role: "authenticated",
        org_id: fixture.orgId,
        mfa_enrolled: false,
      }),
    ]);
    const { rows } = await db.query(sql, params);
    await db.query("COMMIT");
    return rows[0] as T;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function clearDay(db: Client, fixture: Fixture) {
  await db.query(
    `DELETE FROM public.shift_requests
      WHERE org_id = $1 AND requester_shift_date = $2 AND requester_emp_id = $3`,
    [fixture.orgId, fixture.day, fixture.volunteer.empId],
  );
  await db.query(
    `DELETE FROM public.schedule_cells WHERE org_id = $1 AND date = $2 AND emp_id = $3`,
    [fixture.orgId, fixture.day, fixture.volunteer.empId],
  );
  await db.query(
    `DELETE FROM public.day_staffing_needs
      WHERE org_id = $1 AND date = $2 AND focus_area_id = $3`,
    [fixture.orgId, fixture.day, fixture.areaId],
  );
}

async function loadFixture(db: Client): Promise<Fixture> {
  const org = await one<{ id: string; day: string }>(
    db,
    `SELECT id, to_char((now() AT TIME ZONE COALESCE(timezone, 'America/Los_Angeles'))::DATE + 1,
              'YYYY-MM-DD') AS day
       FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  // A timed shift in an area with a job that goes on it, which no weekly
  // requirement asks staff for.
  const pair = await one<{
    area_id: number;
    area_name: string;
    shift_id: number;
    shift_name: string;
    job_id: number;
    job_name: string;
  }>(
    db,
    `SELECT a.id AS area_id, a.name AS area_name, s.id AS shift_id, s.name AS shift_name,
            j.id AS job_id, j.name AS job_name
       FROM public.focus_areas a
       JOIN public.shift_categories s
         ON s.org_id = a.org_id AND s.focus_area_id = a.id AND s.archived_at IS NULL
        AND s.start_time IS NOT NULL AND s.end_time IS NOT NULL
       JOIN public.jobs j
         ON j.org_id = a.org_id AND j.archived_at IS NULL AND j.assignment_mode = 'with_shift'
        AND j.system_key IS NULL AND s.id = ANY (j.applicable_shift_ids)
      WHERE a.org_id = $1 AND a.archived_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.coverage_requirements r
           WHERE r.org_id = a.org_id AND r.focus_area_id = a.id AND r.job_id = j.id
             AND r.preferred_shift_id = s.id AND r.min_staff > 0
        )
      ORDER BY a.sort_order, s.sort_order, j.sort_order
      LIMIT 1`,
    [org.id],
  );
  const manager = await one<{ userId: string }>(
    db,
    `SELECT id AS "userId" FROM auth.users WHERE email = $1`,
    [QA_SUPER_ADMIN_EMAIL],
  );
  const volunteer = await one<{ userId: string; empId: string } & Fixture["original"]>(
    db,
    `SELECT e.user_id AS "userId", e.id AS "empId", e.focus_area_ids, e.role_ids,
            e.certification_id
       FROM public.employees e
       JOIN public.organization_memberships cm
         ON cm.user_id = e.user_id AND cm.org_id = e.org_id AND cm.archived_at IS NULL
      WHERE e.org_id = $1 AND e.status = 'active' AND e.archived_at IS NULL
        AND e.suspended_at IS NULL AND e.user_id IS NOT NULL AND e.user_id <> $2
        AND cm.org_role = 'user'
      ORDER BY e.seniority LIMIT 1`,
    [org.id, manager.userId],
  );
  return {
    orgId: org.id,
    day: org.day,
    areaId: Number(pair.area_id),
    areaName: pair.area_name,
    shiftId: Number(pair.shift_id),
    shiftName: pair.shift_name,
    jobId: Number(pair.job_id),
    jobName: pair.job_name,
    managerUserId: manager.userId,
    volunteer: { userId: volunteer.userId, empId: volunteer.empId },
    original: {
      focus_area_ids: volunteer.focus_area_ids,
      role_ids: volunteer.role_ids,
      certification_id: volunteer.certification_id,
    },
  };
}

test.describe("Day: an added open shift publishes, is covered and closes", () => {
  test.beforeAll(async ({ browserName }) => {
    // One browser sets up the shared seed day; the others would race it.
    if (browserName !== "chromium") return;
    await withDatabase(async (db) => {
      const fixture = await loadFixture(db);
      fx = fixture;
      await clearDay(db, fixture);
      // The volunteer can work the job in the area.
      await db.query(
        `UPDATE public.employees e
            SET focus_area_ids = (SELECT array_agg(DISTINCT x) FROM unnest(e.focus_area_ids || $3::BIGINT) x),
                role_ids = COALESCE(j.eligible_role_ids, '{}'::BIGINT[]),
                certification_id = j.required_certification_ids[1]
           FROM public.jobs j
          WHERE e.id = $1 AND j.id = $2`,
        [fixture.volunteer.empId, fixture.jobId, fixture.areaId],
      );
    });
  });

  test.afterAll(async ({ browserName }) => {
    if (browserName !== "chromium" || !fx) return;
    const fixture = fx;
    await withDatabase(async (db) => {
      await clearDay(db, fixture);
      await db.query(
        `UPDATE public.employees
            SET focus_area_ids = $2, role_ids = $3, certification_id = $4
          WHERE id = $1`,
        [
          fixture.volunteer.empId,
          fixture.original.focus_area_ids,
          fixture.original.role_ids,
          fixture.original.certification_id,
        ],
      );
    });
  });

  test("adds, publishes, is covered and closes", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "The seeded day is set up once, for chromium.");
    expect(fx).not.toBeNull();
    const fixture = fx!;
    test.setTimeout(240_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    // The page tidies its address once open, so a reload would leave Day: go back each time.
    const openDay = async () => {
      await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule?view=day&date=${fixture.day}`);
      // A slow first load can time out; the page offers to try again.
      const timeline = page.getByTestId("day-timeline");
      const retry = page.getByRole("button", { name: "Try again" });
      for (let attempt = 0; attempt < 3; attempt++) {
        await expect(timeline.or(retry).first()).toBeVisible({ timeout: 90_000 });
        if (!(await retry.isVisible())) return;
        await retry.click();
      }
    };
    await openDay();

    const timeline = page.getByLabel("Day timeline");
    const openRows = timeline.locator("div.dg-tabular-nums", {
      hasText: new RegExp(`^Open ${fixture.shiftName}.*${fixture.jobName}`),
    });
    const areaToggle = page.getByTestId("day-timeline").getByRole("button", {
      name: new RegExp(`^${fixture.areaName}\\b`),
    });
    // The first load compiles the page on a dev server.
    await expect(areaToggle).toBeVisible({ timeout: 90_000 });
    await expect(openRows).toHaveCount(0);

    await areaToggle.locator("xpath=..").getByRole("button", { name: "Add open shift" }).click();
    const shiftChoice = page.getByRole("group", { name: "Shift" });
    if (await shiftChoice.count()) {
      await shiftChoice.getByRole("button", { name: fixture.shiftName }).click();
    }
    await page.getByRole("button", { name: "Job" }).click();
    await page.getByRole("option", { name: fixture.jobName }).click();
    await page.getByRole("button", { name: "Add open shift", exact: true }).last().click();

    await expect(openRows).toHaveCount(1, { timeout: 30_000 });
    await expect(openRows.first()).toContainText("Not published");

    await withDatabase(async (db) => {
      await db.query(`SELECT public.publish_schedule_unguarded($1, $2::DATE, $2::DATE, $3)`, [
        fixture.orgId,
        fixture.day,
        fixture.managerUserId,
      ]);
    });
    await openDay();
    await expect(openRows).toHaveCount(1, { timeout: 30_000 });
    await expect(openRows.first()).not.toContainText("Not published");

    await withDatabase(async (db) => {
      const offer = await asUser<{ id: string }>(
        db,
        fixture,
        fixture.volunteer.userId,
        `SELECT public.volunteer_for_open_shift($1, $2, $3::DATE, $4::BIGINT[], $5::BIGINT[], $6) AS id`,
        [
          fixture.orgId,
          fixture.volunteer.empId,
          fixture.day,
          [fixture.shiftId],
          [fixture.jobId],
          fixture.areaId,
        ],
      );
      await asUser(
        db,
        fixture,
        fixture.managerUserId,
        `SELECT public.resolve_shift_request($1, TRUE)`,
        [offer.id],
      );
    });
    await openDay();
    await expect(areaToggle).toBeVisible({ timeout: 30_000 });
    await expect(openRows).toHaveCount(0, { timeout: 30_000 });
  });
});
