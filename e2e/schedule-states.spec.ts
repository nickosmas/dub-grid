import { expect, test } from "@playwright/test";
import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN } from "./helpers/auth";

test.describe("schedule states", () => {
  test("keeps the page on screen, and marks the tab, while Schedule is on its way", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/reports`);
    const heading = page.getByRole("heading", { name: "Reports", exact: true });
    await expect(heading).toBeVisible({ timeout: 15_000 });

    // A client-side navigation waits on the route's own payload. Holding it
    // keeps the navigation pending for as long as the test needs.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === "/schedule" && url.searchParams.has("_rsc"),
      async (route) => {
        await held;
        await route.continue();
      },
    );

    const scheduleTab = page.getByRole("link", { name: "Schedule", exact: true });
    await scheduleTab.click();

    await expect(scheduleTab).toHaveAttribute("aria-current", "page");
    await expect(page.locator("[data-progress-bar]")).toBeVisible();
    await expect(heading).toBeVisible();

    release();
    await expect(page).toHaveURL(/\/schedule/, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "More tools" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("[data-progress-bar]")).toHaveCount(0, { timeout: 15_000 });
  });

  test("opens and closes the More tools menu's Print dialog", async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule`);
    await page.waitForLoadState("networkidle");

    const toolsButton = page.getByRole("button", { name: "More tools" });
    await expect(toolsButton).toBeVisible({ timeout: 15_000 });
    await toolsButton.click();
    await page.getByRole("menuitem", { name: "Print" }).click();

    await expect(page.getByRole("dialog", { name: /print/i })).toBeVisible({ timeout: 10_000 });

    await page.keyboard.press("Escape");

    await expect(page.getByRole("dialog", { name: /print/i })).toBeHidden();
  });
});
