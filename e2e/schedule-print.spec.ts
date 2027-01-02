import { expect, test, type Page } from "@playwright/test";

import { loginAsQaSuperAdmin, QA_CALM_HAVEN_ORIGIN } from "./helpers/auth";

// Printing has no off switch, so a release that breaks it has to fail here.
// Only Chromium can save a PDF from a test; the other browsers check the same
// pages under print styles, drawn by the event their own Print menu sends.

const preview = (page: Page) => page.getByRole("dialog", { name: "Print preview" });

/** What would come out wrong on paper: nothing drawn, or text cut off. */
async function expectSoundPages(page: Page) {
  const sheets = page.locator(".dg-print-page");
  await expect(sheets.first()).toBeVisible();
  const faults = await sheets.evaluateAll((pages) =>
    pages.flatMap((sheet, index) => {
      const body = sheet.children[1]!;
      const cut = [...sheet.querySelectorAll("[data-print-fit]")].filter(
        (line) => line.scrollWidth > line.clientWidth + 1,
      );
      return [
        ...(body.scrollHeight > body.clientHeight + 1 ? [`page ${index + 1} overflows`] : []),
        ...cut.map((line) => `page ${index + 1} cuts off "${line.textContent}"`),
      ];
    }),
  );
  expect(faults).toEqual([]);
  expect(await page.locator(".dg-print-page [data-print-pill]").count()).toBeGreaterThan(0);
  await expect(page.locator(".dg-print-plain")).toHaveCount(0);
  return sheets.count();
}

test("the schedule prints from Ctrl+P, the preview and the browser's own menu", async ({
  page,
  browserName,
}) => {
  test.slow();
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printed = "yes";
    };
  });
  await loginAsQaSuperAdmin(page, QA_CALM_HAVEN_ORIGIN);
  await page.goto(`${QA_CALM_HAVEN_ORIGIN}/schedule`);
  await expect(page.locator(".dg-grid-cell").first()).toBeVisible({ timeout: 30_000 });

  // The browser's own Print takes its picture as soon as this event returns.
  await expect
    .poll(() =>
      page.evaluate(() => {
        window.dispatchEvent(new Event("beforeprint"));
        return document.querySelectorAll(".dg-print-page").length;
      }),
    )
    .toBeGreaterThan(0);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expectSoundPages(page);
  await preview(page).getByRole("button", { name: "Close print preview" }).click();
  await expect(preview(page)).toBeHidden();

  const choices = page.getByRole("dialog", { name: "Print schedule" });
  await expect(async () => {
    await page.keyboard.press("Control+p");
    await expect(choices).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await choices.getByText("Black and white", { exact: true }).click();
  await choices.getByRole("button", { name: "Preview" }).click();
  const count = await expectSoundPages(page);

  await preview(page).getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("html[data-printed]")).toHaveCount(1);

  // On paper only the pages are left, each at its full size.
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".dg-print-bar")).toBeHidden();
  await expect(page.locator(".dg-grid-cell").first()).toBeHidden();
  const box = (await page.locator(".dg-print-page").first().boundingBox())!;
  expect(Math.round(box.width)).toBe(11 * 96);
  expect(Math.round(box.height)).toBe(8.5 * 96);

  if (browserName === "chromium") {
    const pdf = await page.pdf({ preferCSSPageSize: true });
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)).toHaveLength(count);
  }
});
