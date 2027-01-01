import { expect, test } from "@playwright/test";
import { clearBlockingOverlays, loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN } from "./helpers/auth";

test("settings layouts stay contained as the desktop viewport narrows", async ({ page }) => {
  test.setTimeout(90_000);
  await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);

  for (const width of [1280, 900, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/settings?section=org-display`);
    await clearBlockingOverlays(page);
    await expect(page.getByText("Choose a display mode")).toBeVisible();

    const displayLayout = await page.evaluate(() => {
      const grid = document.querySelector<HTMLElement>("[data-display-mode-options]");
      const cards = Array.from(
        document.querySelectorAll<HTMLElement>("[data-display-mode-options] > button"),
      );
      const gridRect = grid?.getBoundingClientRect();
      return {
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        rootWidth: document.documentElement.clientWidth,
        rootScrollWidth: document.documentElement.scrollWidth,
        cardCount: cards.length,
        cardsContained: cards.every((card) => {
          const rect = card.getBoundingClientRect();
          return !!gridRect && rect.left >= gridRect.left - 1 && rect.right <= gridRect.right + 1;
        }),
      };
    });
    expect(displayLayout.pageOverflow, `display page overflow at ${width}px`).toBe(false);
    expect(displayLayout.cardCount).toBe(2);
    expect(displayLayout.cardsContained).toBe(true);

    await page.goto(`${QA_CALM_HAVEN_ORIGIN}/settings?section=staff-roles`);
    await expect(page.getByText("Can limit jobs", { exact: true })).toBeVisible();
    const rolesLayout = await page.evaluate(() => {
      const list = document.querySelector<HTMLElement>(".dg-edit-list");
      const heading = document.querySelector<HTMLElement>("h1");
      const columnStarts = (row: Element) =>
        Array.from(row.querySelectorAll<HTMLElement>(":scope > span[class*='dg-edit-list-']"))
          .filter((column) => !/-(handle|action)-space/.test(column.className))
          .map((column) => column.getBoundingClientRect().left);
      const headings = list?.querySelector(".dg-edit-list-headings");
      const headingStarts = headings ? columnStarts(headings) : [];
      const rows = Array.from(list?.querySelectorAll(".dg-edit-list-row") ?? [], columnStarts);
      const names = Array.from(
        list?.querySelectorAll<HTMLElement>(".dg-edit-list-row .dg-edit-list-name") ?? [],
      );
      const listRect = list?.getBoundingClientRect();
      const headingRect = heading?.getBoundingClientRect();
      return {
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        width: listRect?.width ?? 0,
        rolePills: document.querySelectorAll(".dg-role-name-view-pill").length,
        plainNames: names.length,
        namesFullyVisible: names.every((name) => name.scrollWidth <= name.clientWidth + 1),
        leftEdgesAligned:
          !!listRect && !!headingRect && Math.abs(listRect.left - headingRect.left) <= 1,
        rightEdgesAligned:
          !!listRect && !!headingRect && Math.abs(listRect.right - headingRect.right) <= 1,
        columnCount: headingStarts.length,
        // The Edit button's width is its label's, so columns may sit a hair apart.
        columnsAligned: rows.every(
          (starts) =>
            starts.length === headingStarts.length &&
            starts.every((start, index) => Math.abs(start - headingStarts[index]) <= 3),
        ),
      };
    });
    expect(rolesLayout.pageOverflow).toBe(false);
    expect(rolesLayout.width).toBeGreaterThan(0);
    expect(rolesLayout.width).toBeLessThanOrEqual(1120);
    expect(rolesLayout.rolePills).toBe(0);
    expect(rolesLayout.plainNames).toBeGreaterThan(0);
    expect(rolesLayout.namesFullyVisible).toBe(true);
    expect(rolesLayout.leftEdgesAligned).toBe(true);
    expect(rolesLayout.rightEdgesAligned).toBe(true);
    expect(rolesLayout.columnCount).toBeGreaterThanOrEqual(3);
    expect(rolesLayout.columnsAligned, `role columns at ${width}px`).toBe(true);

    const editButtons = page.locator(".dg-edit-list").getByRole("button", { name: /^Edit / });
    await expect(editButtons.first()).toBeVisible();
    const longNames = (
      await editButtons.evaluateAll((buttons) =>
        buttons.map((button) => (button.getAttribute("aria-label") ?? "").replace(/^Edit /, "")),
      )
    ).filter((name) => name.length > 30);
    expect(longNames.length).toBeGreaterThan(0);

    for (const name of longNames) {
      await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
      const nameField = page.getByRole("textbox", { name: "Name", exact: true });
      await expect(nameField).toHaveValue(name);
      const editLayout = await nameField.evaluate((field) => ({
        width: document.querySelector(".dg-edit-list")?.getBoundingClientRect().width ?? 0,
        pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        clientWidth: field.clientWidth,
        scrollWidth: field.scrollWidth,
      }));
      // Opening a row never changes the list's width, so nothing jumps.
      expect(Math.abs(editLayout.width - rolesLayout.width)).toBeLessThanOrEqual(1);
      expect(editLayout.pageOverflow).toBe(false);
      expect(
        editLayout.scrollWidth,
        JSON.stringify({ name, viewport: width, ...editLayout }),
      ).toBeLessThanOrEqual(editLayout.clientWidth + 1);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await expect(nameField).toHaveCount(0);
    }
  }
});
