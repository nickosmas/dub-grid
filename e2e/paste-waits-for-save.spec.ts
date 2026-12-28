import { expect, test } from "@playwright/test";

import { loginAsQaSuperAdmin } from "./helpers/auth";

// A paste used to say "Entry pasted" before its save finished, and a refused
// one stayed on the grid. The save is held, then refused, so nothing is written.
test("a paste says it worked only once it has saved", async ({ page }) => {
  await loginAsQaSuperAdmin(page);
  await page.getByRole("link", { name: "Schedule", exact: true }).click();
  await expect(page).toHaveURL(/\/schedule/, { timeout: 30_000 });
  await expect(page.locator('[role="gridcell"][data-holds-shift]').first()).toBeVisible({
    timeout: 30_000,
  });

  // One person's own shift, copied to another of their days with nothing on it.
  const pair = await page.evaluate(() => {
    const open = '[role="gridcell"][data-interactive="true"]:not([data-past])';
    for (const from of document.querySelectorAll<HTMLElement>(
      `${open}[data-holds-shift]:not([data-holds-partial-absence])`,
    )) {
      const { empId, sectionId } = from.dataset;
      const to = document.querySelector<HTMLElement>(
        `${open}[data-empty="true"][data-emp-id="${empId}"][data-section-id="${sectionId}"]`,
      );
      if (to) return { empId, sectionId, from: from.dataset.dateKey, to: to.dataset.dateKey };
    }
    return null;
  });
  if (!pair) throw new Error("No one on screen has both a shift and an empty day");
  const cell = (dateKey: string | undefined) =>
    page.locator(
      `[role="gridcell"][data-emp-id="${pair.empId}"][data-section-id="${pair.sectionId}"][data-date-key="${dateKey}"]`,
    );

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

  await cell(pair.from).hover();
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.getByText("Entry copied")).toBeVisible();
  await cell(pair.to).hover();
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
  await expect(cell(pair.to)).toHaveAttribute("data-empty", "false");
  expect(await claimedSuccess).toBe(false);

  refuse();
  await expect(page.getByText(/Couldn't save that shift/)).toBeVisible();
  await expect(cell(pair.to)).toHaveAttribute("data-empty", "true", { timeout: 15_000 });
  expect(await page.getByText("Entry pasted").count()).toBe(0);
});
