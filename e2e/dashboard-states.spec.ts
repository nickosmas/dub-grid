import { expect, test } from "@playwright/test";
import {
  loginAsQaSuperAdmin,
  waitForClientHydration,
  QA_CALM_HAVEN_ORIGIN,
  QA_SUPER_ADMIN_EMAIL,
  QA_SUPER_ADMIN_PASSWORD,
} from "./helpers/auth";
import { holdRequests } from "./helpers/held-requests";

const BOOTSTRAP_PATH = "/api/organization/bootstrap";

test.describe("dashboard states", () => {
  test("shows the workspace splash while the organization bootstrap is in flight", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    const releaseBootstrap = await holdRequests(page, `**${BOOTSTRAP_PATH}`);

    const navigation = loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);

    // Until the bootstrap lands, sign-in and SetupGuard both show the branded
    // splash. The progress bar this used to wait for belongs to the data the
    // dashboard loads afterwards, which a held bootstrap never lets it reach.
    await expect(page.getByRole("heading", { name: "Getting things ready" })).toBeVisible({
      timeout: 15_000,
    });
    releaseBootstrap();

    await navigation;

    await expect(page.locator("[data-progress-bar]")).toHaveCount(0, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("says coverage isn't set up when there are no coverage requirements", async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.waitForLoadState("networkidle");

    // Coverage by area and the Short card both derive from
    // coverageRequirements, so zeroing it out of a real bootstrap response
    // exercises the empty coverage state without inventing a response shape.
    await page.route(`**${BOOTSTRAP_PATH}`, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.coverageRequirements = [];
      await route.fulfill({ response, json: body });
    });

    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/dashboard`);

    // Without coverage nothing can be short: Coverage by area offers the
    // setup and the Short card stays away.
    await expect(page.getByText("Coverage isn't set up")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("team-short")).toHaveCount(0);
  });

  test("shows the trial welcome overlay and dismisses it", async ({ page }) => {
    test.setTimeout(60_000);

    let shouldShowWelcome = true;
    await page.route("**/api/trial-welcome", async (route) => {
      if (route.request().method() === "POST") {
        shouldShowWelcome = false;
        await route.fulfill({ json: { success: true } });
        return;
      }
      await route.fulfill({
        json: {
          shouldShowWelcome,
          trialEndsAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
        },
      });
    });

    // loginAsQaSuperAdmin's own overlay-clearing step dismisses any open
    // Modal (including this one) via its generic "Close modal" button before
    // this test could assert on it, so this logs in directly instead - the
    // seeded qa-super-admin account is already past the one-time terms and
    // setup-wizard gates that helper also handles, in every environment this
    // suite runs in.
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/login`);
    await waitForClientHydration(page);
    await page.getByLabel("Email").fill(QA_SUPER_ADMIN_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(QA_SUPER_ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });

    await expect(page.getByText("Your trial has started!")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/days left|Your trial is active/)).toBeVisible();

    await page.getByRole("button", { name: "Maybe later" }).click();

    await expect(page.getByText("Your trial has started!")).toBeHidden();
  });
});
