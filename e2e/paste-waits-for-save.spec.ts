import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN } from "./helpers/auth";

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

const lastName = () => `Pastewait${test.info().project.name}${test.info().workerIndex}`;

async function removePerson() {
  await query(
    `DELETE FROM public.schedule_cells WHERE emp_id IN
       (SELECT id FROM public.employees WHERE last_name = $1)`,
    [lastName()],
  );
  await query("DELETE FROM public.employees WHERE last_name = $1", [lastName()]);
}
test.beforeEach(removePerson);
test.afterEach(removePerson);

/**
 * Someone whose only shift is tomorrow. The seeded schedule is nearly full, so
 * whether anyone in it has a day left with nothing on it depends on the date.
 */
async function addPersonWithOneShift(): Promise<{ empId: string; day: string }> {
  const [shift] = await query<{ org: string; area: number; id: number; job: number; day: string }>(
    `SELECT o.id AS org, s.focus_area_id AS area, s.id, j.id AS job,
            to_char((now() AT TIME ZONE COALESCE(o.timezone, 'America/Los_Angeles'))::DATE + 1,
              'YYYY-MM-DD') AS day
       FROM public.organizations o
       JOIN public.shift_categories s ON s.org_id = o.id AND s.archived_at IS NULL
       JOIN public.jobs j ON j.org_id = o.id AND j.archived_at IS NULL
        AND j.system_key = 'default_shift_job'
      WHERE o.slug = 'calmhaven' AND s.focus_area_id IS NOT NULL AND s.start_time IS NOT NULL
      ORDER BY s.focus_area_id, s.start_time LIMIT 1`,
  );
  const [person] = await query<{ id: string }>(
    `INSERT INTO public.employees
       (org_id, employee_number, first_name, last_name, seniority, status, employment_type,
        focus_area_ids, role_ids)
     SELECT $1, max(employee_number) + 1, 'Lee', $2, 999, 'active', 'full_time',
            ARRAY[$3]::BIGINT[], '{}'::BIGINT[]
       FROM public.employees WHERE org_id = $1
     RETURNING id`,
    [shift!.org, lastName(), shift!.area],
  );
  await query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::DATE, 'published', 'worked', $4::BIGINT[], $5::BIGINT[])`,
    [shift!.org, person!.id, shift!.day, [shift!.id], [shift!.job]],
  );
  return { empId: person!.id, day: shift!.day };
}

// A paste used to say "Entry pasted" before its save finished, and a refused
// one stayed on the grid. The save is held, then refused, so nothing is written.
test("a paste says it worked only once it has saved", async ({ page }) => {
  const person = await addPersonWithOneShift();
  await loginAsQaSuperAdmin(page);
  await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule?date=${person.day}`);

  const open = `[role="gridcell"][data-interactive="true"]:not([data-past])[data-emp-id="${person.empId}"]`;
  const from = page.locator(`${open}[data-holds-shift]`).first();
  await expect(from).toBeVisible({ timeout: 30_000 });
  const emptyDay = await page
    .locator(`${open}[data-empty="true"]`)
    .first()
    .getAttribute("data-date-key");
  const to = page.locator(`${open}[data-date-key="${emptyDay}"]`);

  let refuse = () => {};
  const held = new Promise<void>((resolve) => {
    refuse = resolve;
  });
  let saves = 0;
  await page.route("**/api/schedule/manage", async (route) => {
    if (route.request().postDataJSON()?.action !== "upsertShift") return route.fallback();
    saves += 1;
    await held;
    await route.fulfill({ status: 500, json: { error: "Something went wrong" } });
  });

  await from.hover();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.getByText("Entry copied")).toBeVisible();
  await to.hover();
  // Watched while the save is held: a count of zero would only wait out a toast.
  const claimedSuccess = page
    .getByText("Entry pasted")
    .waitFor({ timeout: 3_000 })
    .then(
      () => true,
      () => false,
    );
  await page.keyboard.press("ControlOrMeta+v");

  await expect.poll(() => saves).toBe(1);
  await expect(to).toHaveAttribute("data-empty", "false");
  expect(await claimedSuccess).toBe(false);

  refuse();
  await expect(page.getByText(/Couldn't save that shift/)).toBeVisible();
  await expect(to).toHaveAttribute("data-empty", "true", { timeout: 15_000 });
  expect(await page.getByText("Entry pasted").count()).toBe(0);
});
