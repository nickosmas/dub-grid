import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN, QA_SUPER_ADMIN_EMAIL } from "./helpers/auth";

// An open page follows a change made anywhere, with no reload. Each change is
// written straight to the database, so only the database's own announcement can
// carry it: no other browser is there to pass it on.

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    return (await db.query(sql, params)).rows as T[];
  } finally {
    await db.end();
  }
}

/** Marks the page, so a reload during the test can't pass for a live update. */
const mark = (page: Page) =>
  page.evaluate(() => document.documentElement.setAttribute("data-same-page", "yes"));
const expectSamePage = (page: Page) =>
  expect(page.locator("html")).toHaveAttribute("data-same-page", "yes");

test.describe("live updates", () => {
  const lastName = () => `Livewire${test.info().project.name}${test.info().workerIndex}`;

  async function removeFixtures() {
    await query("DELETE FROM public.invitations WHERE last_name = $1", [lastName()]);
    await query(
      `DELETE FROM public.schedule_cells WHERE emp_id IN
         (SELECT id FROM public.employees WHERE last_name = $1)`,
      [lastName()],
    );
    await query("DELETE FROM public.employees WHERE last_name = $1", [lastName()]);
  }
  test.beforeEach(removeFixtures);
  test.afterEach(removeFixtures);

  test("the open Schedule shows a shift published elsewhere", async ({ page }) => {
    test.setTimeout(120_000);
    const [pair] = await query<{
      org: string;
      day: string;
      area: number;
      shift: number;
      job: number;
    }>(
      `SELECT o.id AS org, s.focus_area_id AS area, s.id AS shift, j.id AS job,
              to_char((now() AT TIME ZONE COALESCE(o.timezone, 'America/Los_Angeles'))::DATE + 1,
                'YYYY-MM-DD') AS day
         FROM public.organizations o
         JOIN public.shift_categories s ON s.org_id = o.id AND s.archived_at IS NULL
         JOIN public.jobs j ON j.org_id = o.id AND j.archived_at IS NULL
          AND j.assignment_mode = 'with_shift' AND s.id = ANY(j.applicable_shift_ids)
        WHERE o.slug = 'calmhaven' AND s.focus_area_id IS NOT NULL AND s.start_time IS NOT NULL
        ORDER BY s.focus_area_id, s.start_time, j.id LIMIT 1`,
    );
    const [person] = await query<{ id: string }>(
      `INSERT INTO public.employees
         (org_id, employee_number, first_name, last_name, seniority, status, employment_type,
          focus_area_ids, role_ids)
       SELECT $1, max(employee_number) + 1, 'Lee', $2, 999, 'active', 'full_time',
              ARRAY[$3]::BIGINT[], '{}'::BIGINT[]
         FROM public.employees WHERE org_id = $1
       RETURNING id`,
      [pair!.org, lastName(), pair!.area],
    );

    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule?date=${pair!.day}`);
    const cell = page
      .locator(`[data-emp-id="${person!.id}"][data-date-key="${pair!.day}"]`)
      .first();
    await expect(cell).toBeVisible({ timeout: 30_000 });
    await expect(cell.locator("[data-shift-pill]")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await mark(page);

    await query(
      `SELECT public.write_schedule_cell_snapshot_internal(
         $1, $2, $3::DATE, 'published', 'worked', $4::BIGINT[], $5::BIGINT[])`,
      [pair!.org, person!.id, pair!.day, [pair!.shift], [pair!.job]],
    );
    await expect(cell.locator("[data-shift-pill]")).toHaveCount(1, { timeout: 15_000 });

    await query("DELETE FROM public.schedule_cells WHERE emp_id = $1", [person!.id]);
    await expect(cell.locator("[data-shift-pill]")).toHaveCount(0, { timeout: 15_000 });
    await expectSamePage(page);
  });

  test("the open People page shows someone invited elsewhere", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/people`);
    await page.getByRole("button", { name: /^On Schedule/ }).click({ timeout: 60_000 });
    await page.getByRole("option", { name: /^Administrative Teams/ }).click();
    await expect(page.getByRole("row").nth(1)).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    await mark(page);

    const sent = await query(
      `SELECT public.send_invitation(
         lower($1) || '@dubgrid.test', 'user', o.id, NULL, 'Lee', $1, NULL, m.department_ids,
         '{}'::bigint[], (SELECT id FROM auth.users WHERE email = $2))
         FROM public.organizations o
         JOIN public.organization_memberships m ON m.org_id = o.id
         JOIN auth.users u ON u.id = m.user_id
        WHERE o.slug = 'calmhaven' AND u.email = 'qa-management@dubgrid.test'`,
      [lastName(), QA_SUPER_ADMIN_EMAIL],
    );
    expect(sent).toHaveLength(1);
    await expect(page.getByRole("row").filter({ hasText: lastName() })).toBeVisible({
      timeout: 15_000,
    });
    await expectSamePage(page);
  });
});
