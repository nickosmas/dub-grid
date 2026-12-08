import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN, QA_SUPER_ADMIN_EMAIL } from "./helpers/auth";

// Item 65: someone who already works an Evening Shift picks up a teammate's
// Day Shift the same day, and a manager approves it. Home tags the Day Shift
// "Picked up" and leaves the Evening Shift alone, and the Schedule's hover card
// says how the Day Shift was got, with Highlight changes off. The request runs through the
// real SQL functions, signed in as each person, on tomorrow in the
// organization's own time zone.

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";

interface Fixture {
  orgId: string;
  day: string;
  viewer: { userId: string; empId: string };
  asker: { userId: string; empId: string };
  approverUserId: string;
  dayShift: { shiftId: number; jobId: number };
  eveningShift: { shiftId: number; jobId: number };
  original: { focus_area_ids: number[]; role_ids: number[]; certification_id: number | null };
}

let fx: Fixture | null = null;
let requestId: string | null = null;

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
    [fixture.orgId, fixture.day, fixture.asker.empId],
  );
  await db.query(
    `DELETE FROM public.schedule_cells WHERE org_id = $1 AND date = $2 AND emp_id = ANY($3)`,
    [fixture.orgId, fixture.day, [fixture.viewer.empId, fixture.asker.empId]],
  );
}

async function loadFixture(db: Client): Promise<Fixture> {
  const org = await one<{ id: string; day: string }>(
    db,
    `SELECT id, to_char((now() AT TIME ZONE COALESCE(timezone, 'America/Los_Angeles'))::DATE + 1,
              'YYYY-MM-DD') AS day
       FROM public.organizations WHERE slug = 'calmhaven'`,
  );
  // Two shifts in one focus area that don't overlap, each with a job on it.
  const pairs = await one<{
    fa: number;
    day_shift: number;
    day_job: number;
    eve_shift: number;
    eve_job: number;
  }>(
    db,
    `WITH pairs AS (
       SELECT s.id AS shift_id, s.focus_area_id AS fa, s.start_time, s.end_time,
              min(j.id) AS job_id
         FROM public.shift_categories s
         JOIN public.jobs j
           ON j.org_id = s.org_id AND j.archived_at IS NULL
          AND j.assignment_mode = 'with_shift' AND s.id = ANY(j.applicable_shift_ids)
        WHERE s.org_id = $1 AND s.archived_at IS NULL AND s.focus_area_id IS NOT NULL
          AND s.start_time IS NOT NULL AND s.end_time IS NOT NULL
        GROUP BY s.id
     )
     SELECT d.fa, d.shift_id AS day_shift, d.job_id AS day_job,
            e.shift_id AS eve_shift, e.job_id AS eve_job
       FROM pairs d
       JOIN pairs e ON e.fa = d.fa AND d.start_time < d.end_time AND e.start_time >= d.end_time
      ORDER BY d.fa, d.start_time, e.start_time LIMIT 1`,
    [org.id],
  );
  const viewer = await one<{ userId: string; empId: string } & Fixture["original"]>(
    db,
    `SELECT u.id AS "userId", e.id AS "empId", e.focus_area_ids, e.role_ids, e.certification_id
       FROM auth.users u
       JOIN public.employees e ON e.user_id = u.id AND e.org_id = $1
      WHERE u.email = $2`,
    [org.id, QA_SUPER_ADMIN_EMAIL],
  );
  const asker = await one<{ userId: string; empId: string }>(
    db,
    `SELECT e.user_id AS "userId", e.id AS "empId"
       FROM public.employees e
       JOIN public.organization_memberships cm
         ON cm.user_id = e.user_id AND cm.org_id = e.org_id AND cm.archived_at IS NULL
      WHERE e.org_id = $1 AND e.status = 'active' AND e.archived_at IS NULL
        AND e.user_id IS NOT NULL AND e.id <> $2 AND $3 = ANY(e.focus_area_ids)
      ORDER BY e.seniority LIMIT 1`,
    [org.id, viewer.empId, pairs.fa],
  );
  const approver = await one<{ userId: string }>(
    db,
    `SELECT cm.user_id AS "userId"
       FROM public.organization_memberships cm
       JOIN public.employees e ON e.user_id = cm.user_id AND e.org_id = cm.org_id
      WHERE cm.org_id = $1 AND cm.org_role = 'super_admin' AND cm.archived_at IS NULL
        AND e.status = 'active' AND cm.user_id NOT IN ($2, $3)
      ORDER BY e.seniority LIMIT 1`,
    [org.id, viewer.userId, asker.userId],
  );
  return {
    orgId: org.id,
    day: org.day,
    viewer: { userId: viewer.userId, empId: viewer.empId },
    asker,
    approverUserId: approver.userId,
    dayShift: { shiftId: Number(pairs.day_shift), jobId: Number(pairs.day_job) },
    eveningShift: { shiftId: Number(pairs.eve_shift), jobId: Number(pairs.eve_job) },
    original: {
      focus_area_ids: viewer.focus_area_ids,
      role_ids: viewer.role_ids,
      certification_id: viewer.certification_id,
    },
  };
}

test.describe("home: an approved pickup beside a shift you already have", () => {
  test.beforeAll(async ({ browserName }) => {
    // One browser sets up the shared seed day; the others would race it.
    if (browserName !== "chromium") return;
    await withDatabase(async (db) => {
      const fixture = await loadFixture(db);
      fx = fixture;
      await clearDay(db, fixture);
      // The viewer can work the Day Shift's job in its focus area.
      await db.query(
        `UPDATE public.employees e
            SET focus_area_ids = (SELECT array_agg(DISTINCT x) FROM unnest(e.focus_area_ids || s.focus_area_id) x),
                role_ids = COALESCE(j.eligible_role_ids, '{}'::BIGINT[]),
                certification_id = j.required_certification_ids[1]
           FROM public.jobs j, public.shift_categories s
          WHERE e.id = $1 AND j.id = $2 AND s.id = $3`,
        [fixture.viewer.empId, fixture.dayShift.jobId, fixture.dayShift.shiftId],
      );
      for (const [empId, pair] of [
        [fixture.viewer.empId, fixture.eveningShift],
        [fixture.asker.empId, fixture.dayShift],
      ] as const) {
        await db.query(
          `SELECT public.write_schedule_cell_snapshot_internal(
             $1, $2, $3::DATE, 'published', 'worked', $4::BIGINT[], $5::BIGINT[])`,
          [fixture.orgId, empId, fixture.day, [pair.shiftId], [pair.jobId]],
        );
      }
      const created = await asUser<{ id: string }>(
        db,
        fixture,
        fixture.asker.userId,
        `SELECT public.create_shift_request($1, 'pickup', $2, $3::DATE) AS id`,
        [fixture.orgId, fixture.asker.empId, fixture.day],
      );
      requestId = created.id;
      await asUser(
        db,
        fixture,
        fixture.viewer.userId,
        `SELECT public.claim_shift_request($1, $2)`,
        [requestId, fixture.viewer.empId],
      );
      await asUser(
        db,
        fixture,
        fixture.approverUserId,
        `SELECT public.resolve_shift_request($1, TRUE)`,
        [requestId],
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
          fixture.viewer.empId,
          fixture.original.focus_area_ids,
          fixture.original.role_ids,
          fixture.original.certification_id,
        ],
      );
    });
  });

  test("tags only the picked-up shift", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "The seeded day is set up once, for chromium.");
    expect(fx).not.toBeNull();
    test.setTimeout(90_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/dashboard`);

    // Other specs can give this account a shift today, so the card may open
    // there: open tomorrow's day from the week list, a period on if needed.
    const dayLabel = new Date(`${fx!.day}T00:00:00Z`).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    });
    const sideCard = page.getByTestId("home-side-card");
    const dayRow = sideCard.getByRole("button", { name: new RegExp(`^${dayLabel}\\b`) });
    await expect(sideCard).toBeVisible({ timeout: 30_000 });
    if ((await dayRow.count()) === 0) {
      await sideCard.getByRole("button", { name: "Go to next period" }).click();
    }
    await dayRow.first().click();

    const sections = page.getByTestId("home-shift-card").getByTestId("home-shift-card-section");
    await expect(sections).toHaveCount(2, { timeout: 30_000 });

    const daySection = sections.filter({ hasText: "Day Shift" });
    const eveningSection = sections.filter({ hasText: "Evening Shift" });
    // What the request did is told on its own shift, in the result banner.
    await expect(daySection.getByTestId("home-shift-card-result")).toContainText("Picked up");
    await expect(daySection.getByTestId("home-shift-card-change")).toHaveCount(0);
    await expect(eveningSection.getByTestId("home-shift-card-result")).toHaveCount(0);
    await expect(eveningSection.getByTestId("home-shift-card-change")).toHaveCount(0);
  });

  test("the Schedule says how the picked-up shift was got", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "The seeded day is set up once, for chromium.");
    expect(fx).not.toBeNull();
    test.setTimeout(90_000);
    const askerName = await withDatabase(async (db) =>
      one<{ name: string }>(
        db,
        `SELECT trim(first_name || ' ' || last_name) AS name FROM public.employees WHERE id = $1`,
        [fx!.asker.empId],
      ),
    );
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule?date=${fx!.day}`);

    const cell = page
      .locator(`[data-emp-id="${fx!.viewer.empId}"][data-date-key="${fx!.day}"]`)
      .first();
    await expect(cell).toBeVisible({ timeout: 30_000 });
    await cell.locator("[data-shift-pill]").first().hover();

    const entries = page.locator("[data-shift-detail-entry]");
    await expect(entries).toHaveCount(2, { timeout: 15_000 });
    const dayEntry = entries.filter({ hasText: "Day Shift" });
    const eveningEntry = entries.filter({ hasText: "Evening Shift" });
    await expect(dayEntry.locator("[data-shift-request-result]")).toContainText(
      `Picked up from ${askerName.name}`,
    );
    await expect(dayEntry.locator("[data-shift-request-result]")).toContainText("Approved by");
    await expect(eveningEntry.locator("[data-shift-request-result]")).toHaveCount(0);
    await page.screenshot({ path: "test-results/schedule-picked-up-hover.png" });
  });
});
