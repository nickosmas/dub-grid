import { expect, test } from "@playwright/test";
import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN } from "./helpers/auth";
import { holdRequests } from "./helpers/held-requests";

const BOOTSTRAP_PATH = "/api/organization/bootstrap";

test.describe("settings states", () => {
  test("shows the settings skeleton while the organization bootstrap is in flight", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.waitForLoadState("networkidle");

    const releaseBootstrap = await holdRequests(page, `**${BOOTSTRAP_PATH}`);

    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/settings`);

    // settings/page.tsx renders SettingsPageSkeleton (aria-busy, labelled
    // "Loading settings") plus the top progress bar until the bootstrap lands.
    const skeleton = page.getByLabel("Loading settings");
    await expect(skeleton).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-progress-bar]")).toBeVisible();
    releaseBootstrap();

    await expect(skeleton).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator("[data-progress-bar]")).toHaveCount(0, { timeout: 15_000 });
  });

  test("shows the bootstrap recovery screen when the organization fails to load", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.waitForLoadState("networkidle");

    await page.route(`**${BOOTSTRAP_PATH}`, async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Temporary test failure" }),
      });
    });

    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/settings`);

    // settings/page.tsx: `loadError && !org` renders OrganizationBootstrapRecovery.
    await expect(page.getByRole("heading", { name: "Getting things ready" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
    await expect(page.getByLabel("Loading settings")).toHaveCount(0);
  });

  test("opens and cancels an absence type's archive confirm dialog", async ({ page }) => {
    test.setTimeout(60_000);
    await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/settings?section=schedule-absence-types`);
    await page.waitForLoadState("networkidle");

    // AbsenceTypes.tsx: each row's Edit button opens an editor in its place;
    // its Archive action checks dependencies, then opens a ConfirmDialog
    // (archive when referenced, delete when not). Cancelling mutates nothing
    // and leaves the editor open.
    const firstRow = page.locator("[data-row-id]").first();
    const editRow = firstRow.getByRole("button", { name: /^Edit / });
    await expect(editRow).toBeVisible({ timeout: 15_000 });
    const typeName = ((await editRow.getAttribute("aria-label")) ?? "").replace(/^Edit /, "");
    expect(typeName).not.toBe("");
    await editRow.click();
    await expect(editRow).toHaveCount(0);

    await page.getByRole("button", { name: "Archive", exact: true }).click();

    // ConfirmDialog title: `Archive "<name>"?` (or `Delete "<name>"?` when
    // nothing references the type).
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(dialog).toContainText(/(Archive|Delete) ".+"\?/);
    await expect(dialog).toContainText(`"${typeName}"?`);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(firstRow.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
      typeName,
    );
    await firstRow.getByRole("button", { name: "Close", exact: true }).click();
    await expect(firstRow.getByRole("button", { name: `Edit ${typeName}` })).toBeVisible();
  });
});
