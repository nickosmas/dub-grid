import { takeTall, takeWindow } from "./help-takes.mjs";
import { NEXT_WEEK } from "./scenes.mjs";
import { boxOf } from "./screens.mjs";

const WIDTH = 960;
const DAY = '[aria-label^="Diane Patterson, Mon 28"]';
const tour = (name) => `[data-tour~="${name}"]`;

async function openSchedule(page, origin) {
  await page.goto(`${origin}/schedule?date=${NEXT_WEEK}`, { waitUntil: "domcontentloaded" });
  await page.getByText("Diane Patterson").first().waitFor();
  await page.waitForTimeout(1_200);
}

async function close(page) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
}

/** A shift's notes, its repeats, and an absence beside it. */
async function takeShiftPanels(page, origin, take) {
  await page.locator(DAY).first().click();
  await page.locator(tour("add-absence")).waitFor();
  await page.getByText("Training", { exact: true }).waitFor();
  await takeWindow(page, take, "shiftNotes", 660);
  await page.getByRole("button", { name: "Make repeating" }).click();
  await page.getByText("Days of the week").waitFor();
  await takeWindow(page, take, "repeating");

  await openSchedule(page, origin);
  await page.locator(DAY).first().click();
  await page.locator(tour("add-absence")).first().click();
  await page.locator('[role="dialog"]').getByText("Sick", { exact: true }).first().click();
  for (const [part, value] of [
    ["hour", "1"],
    ["AM or PM", "PM"],
  ]) {
    await page.locator(`[aria-label="Left at ${part}"]`).click();
    await page.getByRole("option", { name: value, exact: true }).click();
  }
  await takeTall(page, take, "absenceBeside");
  await openSchedule(page, origin);
}

async function takeOpenShifts(page, take) {
  await page.locator(".dg-open-shift-btn").first().click();
  await page.getByText("Laura Marshall").last().click();
  await takeWindow(page, take, "assignOpen");
  await close(page);
  const add = page.getByRole("button", { name: /Add.*open shift/i });
  await add.first().click({ force: true });
  await takeWindow(page, take, "addOpen");
  await close(page);
}

async function chooseTool(page, name) {
  await page.locator(tour("toolbar-tools-btn")).first().click();
  await page.waitForTimeout(400);
  await page.locator(".dg-menu").getByText(name).last().click();
}

async function takeTools(page, origin, take) {
  await chooseTool(page, "Print");
  await takeWindow(page, take, "print");
  await openSchedule(page, origin);
  await chooseTool(page, "Bulk Delete");
  await page.getByText(/removable visible entries/).waitFor();
  for (const day of ["Margaret Sullivan, Tue 29", "Margaret Sullivan, Mon 28"]) {
    await page.locator(`[aria-label^="${day}"]`).first().click();
  }
  const [, top] = await boxOf(page, 'button:has-text("Review removal")');
  await take("bulkDelete", { crop: [0, top - 22, WIDTH, 560] });
  await openSchedule(page, origin);
}

/** The Schedule Builder before, with a day's suggestions, and with its plan; then the draft. */
async function takeBuilder(page, origin, take) {
  await page
    .getByRole("button", { name: /Schedule Builder/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Build schedule/ }).waitFor();
  await takeWindow(page, take, "builder", 720);
  await page
    .locator('[role="dialog"]')
    .getByRole("button", { name: /Dec 29|Tuesday/ })
    .first()
    .click();
  await takeWindow(page, take, "suggestions", 960);
  await page
    .getByRole("button", { name: /^Build schedule/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Apply", exact: true }).waitFor();
  await takeWindow(page, take, "plan", 660);
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await page.waitForTimeout(1_500);
  await openSchedule(page, origin);
  await page.locator(tour("draft-banner-publish")).click();
  await takeWindow(page, take, "publishWindow");
  await close(page);
  await page.locator(tour("draft-banner-discard")).click();
  await takeWindow(page, take, "discardWindow");
}

/** Everything the Schedule opens for someone who builds it. */
export async function takeSchedulingWindows({ page, origin, take }) {
  await openSchedule(page, origin);
  await takeShiftPanels(page, origin, take);
  await takeOpenShifts(page, take);
  await takeTools(page, origin, take);
  await takeBuilder(page, origin, take);
}
