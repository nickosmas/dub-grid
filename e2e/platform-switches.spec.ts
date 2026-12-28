import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

import {
  gridmasterMenu,
  loginAsQaGridmaster,
  loginAsQaSuperAdmin,
  QA_CALM_HAVEN_ORIGIN,
  QA_GRIDMASTER_ORIGIN,
  QA_SUPER_ADMIN_EMAIL,
} from "./helpers/auth";

// Turns the real platform switches off and on from the Gridmaster page and
// reads what customers get each time. A switch covers the whole database, so
// every test puts back what it changed, whatever happened in between.

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const ORG_SLUG = "calmhaven";
const LOADED = { timeout: 20_000 };
const DAY_MS = 86_400_000;

async function query<Row extends Record<string, unknown>>(sql: string, values: unknown[] = []) {
  const db = new Client({ connectionString: DB_URL });
  await db.connect();
  try {
    return (await db.query<Row>(sql, values)).rows;
  } finally {
    await db.end();
  }
}

async function openSwitches(page: Page): Promise<void> {
  await loginAsQaGridmaster(page);
  await page.goto(`${QA_GRIDMASTER_ORIGIN}/gridmaster`);
  await gridmasterMenu(page)
    .getByRole("button", { name: "Features and jobs", exact: true })
    .click();
  await expect(switchFor(page, "Mobile App")).toBeVisible(LOADED);
}

function switchFor(page: Page, label: string): Locator {
  return page.getByRole("switch", { name: new RegExp(`^${label}\\. `) });
}

async function turn(page: Page, label: string, to: "off" | "on"): Promise<void> {
  const control = switchFor(page, label);
  const wanted = String(to === "on");
  // Parallel CI jobs share this account's request limit, so a flip can be refused.
  await expect(async () => {
    if ((await control.getAttribute("aria-checked")) !== wanted) {
      await control.click();
      const dialog = page.getByRole("alertdialog");
      await dialog
        .getByRole("button", { name: to === "off" ? "Turn it off" : "Turn it on" })
        .click();
      await expect(dialog).toBeHidden(LOADED);
    }
    await expect(control).toHaveAttribute("aria-checked", wanted);
  }).toPass({ timeout: 45_000 });
}

/** What a customer finds while one switch is off, and only then. */
interface Outage {
  label: string;
  path: string;
  shows: (page: Page) => Locator;
  disables?: (page: Page) => Locator;
}

const OUTAGES: Outage[] = [
  {
    label: "Billing & Checkout",
    path: "/dashboard",
    shows: (page) => page.getByText("Billing is unavailable right now"),
  },
  {
    label: "Outbound Email",
    path: "/people",
    shows: (page) => page.getByText("Email isn't sending right now"),
  },
  {
    label: "Reports",
    path: "/reports",
    shows: (page) => page.getByText("Reports are unavailable right now", { exact: true }),
  },
  {
    label: "Employee CSV Import",
    path: "/people",
    shows: (page) => page.getByText("Importing staff is unavailable right now"),
    disables: (page) => page.getByRole("button", { name: "Import", exact: true }),
  },
  {
    label: "CSV Export",
    path: "/people",
    shows: (page) => page.getByRole("button", { name: "Export", exact: true, disabled: true }),
    disables: (page) => page.getByRole("button", { name: "Export", exact: true }),
  },
];

test.describe("platform switches", () => {
  test.afterEach(async () => {
    await query("UPDATE public.platform_feature_flags SET enabled = true WHERE NOT enabled");
  });

  test("each switch reaches customers when it goes off, and clears when it comes back", async ({
    browser,
    page,
  }) => {
    test.setTimeout(240_000);
    const customerContext = await browser.newContext();
    const customer = await customerContext.newPage();
    await loginAsQaSuperAdmin(customer, QA_CALM_HAVEN_ORIGIN);
    await openSwitches(page);

    for (const outage of OUTAGES) {
      await test.step(outage.label, async () => {
        await turn(page, outage.label, "off");
        await customer.goto(`${QA_CALM_HAVEN_ORIGIN}${outage.path}`);
        await expect(outage.shows(customer).first()).toBeVisible(LOADED);
        if (outage.disables) await expect(outage.disables(customer)).toBeDisabled();

        await turn(page, outage.label, "on");
        await customer.goto(`${QA_CALM_HAVEN_ORIGIN}${outage.path}`);
        await expect(customer.getByRole("link", { name: "Dashboard" })).toBeVisible(LOADED);
        if (outage.disables) await expect(outage.disables(customer)).toBeEnabled(LOADED);
        await expect(outage.shows(customer)).toHaveCount(0);
      });
    }

    await test.step("Schedule Printing", async () => {
      const flags = async () =>
        (await customer.request.get(`${QA_CALM_HAVEN_ORIGIN}/api/feature-flags`)).json();
      await turn(page, "Schedule Printing", "off");
      expect(await flags()).toMatchObject({ printing: false });
      await turn(page, "Schedule Printing", "on");
      expect(await flags()).toMatchObject({ printing: true });
    });

    await test.step("Mobile App", async () => {
      const askPhoneServer = () =>
        customer.request.get(`${QA_CALM_HAVEN_ORIGIN}/api/mobile/v1/org-status`);
      await turn(page, "Mobile App", "off");
      const off = await askPhoneServer();
      expect(off.status()).toBe(503);
      expect(await off.json()).toMatchObject({ code: "app_unavailable" });
      await turn(page, "Mobile App", "on");
      expect((await askPhoneServer()).status()).not.toBe(503);
    });

    await customerContext.close();
  });

  test("a trial that runs out while payments are off gets a week when they return", async ({
    browser,
    page,
  }) => {
    test.setTimeout(180_000);
    const [before] = await query<{
      id: string;
      subscription_status: string | null;
      trial_started_at: Date | null;
      trial_ends_at: Date | null;
      trial_grace_days_override: number | null;
    }>(
      `SELECT id, subscription_status, trial_started_at, trial_ends_at, trial_grace_days_override
         FROM public.organizations WHERE slug = $1`,
      [ORG_SLUG],
    );
    const startedAt = new Date();
    const customerContext = await browser.newContext();

    try {
      const customer = await customerContext.newPage();
      // Being on a trial for the first time opens the trial welcome over the page.
      // It can open as the last check passes, so the page may close mid-click. One
      // left open still fails whichever check it covers.
      await customer.addLocatorHandler(
        customer.getByRole("button", { name: "Maybe later" }),
        (maybeLater) => maybeLater.click().catch(() => undefined),
      );
      await loginAsQaSuperAdmin(customer, QA_CALM_HAVEN_ORIGIN);
      await openSwitches(page);
      await turn(page, "Billing & Checkout", "off");

      // The trial's three extra days end two seconds from now, with payments off.
      const deadline = Date.now() + 2_000;
      await query(
        `UPDATE public.organizations
            SET subscription_status = 'trialing', trial_started_at = $2::timestamptz - interval '14 days',
                trial_ends_at = $2, trial_grace_days_override = 3
          WHERE id = $1`,
        [before!.id, new Date(deadline - 3 * DAY_MS)],
      );
      await page.waitForTimeout(Math.max(0, deadline - Date.now()) + 500);

      const turnedOnAt = Date.now();
      await turn(page, "Billing & Checkout", "on");

      const [after] = await query<{ trial_ends_at: Date }>(
        "SELECT trial_ends_at FROM public.organizations WHERE id = $1",
        [before!.id],
      );
      const locksAt = after!.trial_ends_at.getTime() + 3 * DAY_MS;
      expect(locksAt).toBeGreaterThanOrEqual(turnedOnAt + 7 * DAY_MS);
      expect(locksAt).toBeLessThan(turnedOnAt + 7 * DAY_MS + 60_000);

      // A server remembers the switch for up to a minute, longer than this whole
      // outage, so it can still answer from before payments went off.
      await expect(async () => {
        await customer.goto(`${QA_CALM_HAVEN_ORIGIN}/dashboard`);
        await expect(customer.getByRole("link", { name: "Dashboard" })).toBeVisible();
        expect(customer.url()).toContain("/dashboard");
      }).toPass({ timeout: 75_000 });

      await expect
        .poll(
          () =>
            query(
              `SELECT n.title FROM public.notifications n JOIN auth.users u ON u.id = n.user_id
                WHERE n.org_id = $1 AND u.email = $2 AND n.created_at >= $3
                  AND n.title = 'Billing is working again'`,
              [before!.id, QA_SUPER_ADMIN_EMAIL, startedAt],
            ),
          LOADED,
        )
        .toHaveLength(1);
      await customer.goto(`${QA_CALM_HAVEN_ORIGIN}/alerts`);
      await expect(customer.getByText(/You can pay again\. Add a payment method by/)).toBeVisible(
        LOADED,
      );
    } finally {
      await customerContext.close();
      await query(
        `UPDATE public.organizations
            SET subscription_status = $2, trial_started_at = $3, trial_ends_at = $4,
                trial_grace_days_override = $5
          WHERE id = $1`,
        [
          before!.id,
          before!.subscription_status,
          before!.trial_started_at,
          before!.trial_ends_at,
          before!.trial_grace_days_override,
        ],
      );
      await query(
        `DELETE FROM public.notifications
          WHERE org_id = $1 AND created_at >= $2 AND title = 'Billing is working again'`,
        [before!.id, startedAt],
      );
    }
  });
});
