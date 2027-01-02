import { expect, test, type Locator, type Page } from "@playwright/test";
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

const lastName = () => `Dragfit${test.info().project.name}${test.info().workerIndex}`;

async function removePeople() {
  const people = "(SELECT id FROM public.employees WHERE last_name = $1)";
  await query(`DELETE FROM public.schedule_cells WHERE emp_id IN ${people}`, [lastName()]);
  await query("DELETE FROM public.employees WHERE last_name = $1", [lastName()]);
}
test.beforeEach(removePeople);
test.afterEach(removePeople);

interface Fixture {
  day: string;
  jobName: string;
  shiftName: string;
  roleName: string;
  otherShiftName: string;
  holder: string;
  unqualified: string;
  onlyOther: string;
}

/**
 * Ada holds tomorrow's shift in a job that needs a role. Ben has no role, and
 * Cal has it but takes only another shift.
 */
async function addPeople(): Promise<Fixture> {
  const [found] = await query<{
    org: string;
    area: number;
    shift: number;
    shift_name: string;
    job: number;
    job_name: string;
    role: number;
    role_name: string;
    certification: number | null;
    other: number;
    other_name: string;
    day: string;
  }>(
    `SELECT o.id AS org, s.focus_area_id AS area, s.id AS shift, s.name AS shift_name,
            j.id AS job, j.name AS job_name, r.id AS role, r.name AS role_name,
            j.required_certification_ids[1] AS certification,
            other.id AS other, other.name AS other_name,
            to_char((now() AT TIME ZONE COALESCE(o.timezone, 'America/Los_Angeles'))::DATE + 1,
              'YYYY-MM-DD') AS day
       FROM public.organizations o
       JOIN public.jobs j ON j.org_id = o.id AND j.archived_at IS NULL AND j.name = 'Supervisor'
       JOIN public.organization_roles r ON r.id = j.eligible_role_ids[1]
       JOIN public.shift_categories s ON s.org_id = o.id AND s.archived_at IS NULL
        AND s.focus_area_id IS NOT NULL AND s.start_time IS NOT NULL
       JOIN public.shift_categories other ON other.org_id = o.id AND other.archived_at IS NULL
        AND other.focus_area_id = s.focus_area_id AND other.start_time > s.start_time
      WHERE o.slug = 'calmhaven'
      ORDER BY s.focus_area_id, s.start_time, other.start_time LIMIT 1`,
  );
  const add = async (firstName: string, seniority: number, qualified: boolean) => {
    const [person] = await query<{ id: string }>(
      `INSERT INTO public.employees
         (org_id, employee_number, first_name, last_name, seniority, status, employment_type,
          focus_area_ids, role_ids, certification_id)
       SELECT $1, max(employee_number) + 1, $2, $3, $4, 'active', 'full_time',
              ARRAY[$5]::BIGINT[], $6::BIGINT[], $7
         FROM public.employees WHERE org_id = $1
       RETURNING id`,
      [
        found!.org,
        firstName,
        lastName(),
        seniority,
        found!.area,
        qualified ? [found!.role] : [],
        qualified ? found!.certification : null,
      ],
    );
    return person!.id;
  };
  const holder = await add("Ada", 9001, true);
  const unqualified = await add("Ben", 9002, false);
  const onlyOther = await add("Cal", 9003, true);
  await query(
    `SELECT public.write_schedule_cell_snapshot_internal(
       $1, $2, $3::DATE, 'published', 'worked', $4::BIGINT[], $5::BIGINT[])`,
    [found!.org, holder, found!.day, [found!.shift], [found!.job]],
  );
  await query(
    `INSERT INTO public.employee_shift_preferences (employee_id, org_id, mode, shift_ids)
     VALUES ($1, $2, 'only', ARRAY[$3]::BIGINT[])`,
    [onlyOther, found!.org, found!.other],
  );
  return {
    day: found!.day,
    jobName: found!.job_name,
    shiftName: found!.shift_name,
    roleName: found!.role_name,
    otherShiftName: found!.other_name,
    holder,
    unqualified,
    onlyOther,
  };
}

const cellOf = (page: Page, empId: string, day: string) =>
  page.locator(`[role="gridcell"][data-emp-id="${empId}"][data-date-key="${day}"]`).first();

async function dragOnto(page: Page, from: Locator, to: Locator) {
  await to.scrollIntoViewIfNeeded();
  const start = (await from.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 20, start.y + start.height / 2, { steps: 4 });
  const end = (await to.boundingBox())!;
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
  await expect(to).toHaveAttribute("data-drop-target", "true");
}

test("dragging a shift shows who can take it, and says why someone can't", async ({ page }) => {
  const people = await addPeople();
  await loginAsQaSuperAdmin(page);
  await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule?date=${people.day}`);
  const from = cellOf(page, people.holder, people.day);
  const ben = cellOf(page, people.unqualified, people.day);
  const cal = cellOf(page, people.onlyOther, people.day);
  const rowOf = (cell: Locator) => cell.locator('xpath=ancestor::*[@role="row"][1]');
  await expect(from).toHaveAttribute("data-holds-shift", "true", { timeout: 30_000 });
  await expect(rowOf(ben)).not.toHaveAttribute("data-cannot-take", "true");

  await dragOnto(page, from, ben);
  await expect(rowOf(ben)).toHaveAttribute("data-cannot-take", "true");
  await expect(rowOf(cal)).not.toHaveAttribute("data-cannot-take", "true");
  await expect(page.getByText("Not qualified for this job")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText(`Ben isn't qualified for the ${people.jobName} job.`)).toBeVisible();
  await expect(page.getByText(`the role ${people.roleName}`)).toBeVisible();
  await expect(from).toHaveAttribute("data-empty", "false");
  await expect(ben).toHaveAttribute("data-empty", "true");
  await expect(rowOf(ben)).not.toHaveAttribute("data-cannot-take", "true");
  await expect(page.getByText("Not qualified for this job")).toHaveCount(0);

  await dragOnto(page, from, cal);
  await expect(page.getByText("Outside Cal's preference")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText(`${people.shiftName} is outside Cal's preference.`)).toBeVisible();
  await expect(page.getByText(`Only ${people.otherShiftName}`)).toBeVisible();
  await expect(cal).toHaveAttribute("data-empty", "false");
  await expect(from).toHaveAttribute("data-empty", "true");
});

test("copying a shift fades who can't take it until Escape", async ({ page }) => {
  const people = await addPeople();
  await loginAsQaSuperAdmin(page);
  await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule?date=${people.day}`);
  const from = cellOf(page, people.holder, people.day);
  const ben = cellOf(page, people.unqualified, people.day);
  const row = ben.locator('xpath=ancestor::*[@role="row"][1]');
  await expect(from).toHaveAttribute("data-holds-shift", "true", { timeout: 30_000 });

  await from.hover();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(row).toHaveAttribute("data-cannot-take", "true");
  await ben.hover();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.getByText(`Ben isn't qualified for the ${people.jobName} job.`)).toBeVisible();
  await expect(ben).toHaveAttribute("data-empty", "true");
  await page.keyboard.press("Escape");
  await expect(row).not.toHaveAttribute("data-cannot-take", "true");
});
