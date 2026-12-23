import { managerScene } from "./scenes.mjs";

const FIRST_NAME = "Diane Patterson";
const EMPTY_DAY = '[aria-label^="Thomas Crawford, Mon 28"]';
const PAGE_WIDTH = 1024;
const TOOLBAR_GAP = 14;

const boxOf = async (page, selector) => {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`Nothing on the page matches ${selector}`);
  return [box.x, box.y, box.width, box.height];
};

async function openNextWeek(page) {
  await page.getByText(FIRST_NAME).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_000);
  await page.getByRole("button", { name: "Go to next period" }).click();
  await page.waitForTimeout(1_200);
}

/** Names each row, and each day in it, so a preview can move them apart. */
const nameRows = (page) =>
  page.evaluate(() => {
    const open = document.querySelector('[data-tour="schedule-open-shifts"]');
    const grid = document.querySelector('[data-tour="schedule-row"]').closest('[role="grid"]');
    const openRow = open ?? grid.querySelector('[data-tour="schedule-open-shifts-row"]');
    if (openRow) openRow.dataset.piece = "open";
    grid.querySelectorAll('[data-tour="schedule-row"]').forEach((row, index) => {
      row.dataset.piece = `row-${index}`;
      row.querySelectorAll('[role="gridcell"]').forEach((day, column) => {
        day.dataset.piece = `day-${index}-${column}`;
      });
    });
  });

async function takeSchedule(page, take, name) {
  await nameRows(page);
  const [, top] = await boxOf(page, '[data-tour="schedule-period"]');
  const marks = {
    period: await boxOf(page, '[data-tour="schedule-period"]'),
    requests: await boxOf(page, '[data-tour="schedule-requests"]'),
    row: await boxOf(page, '[data-piece="row-0"]'),
    emptyDay: await boxOf(page, EMPTY_DAY),
  };
  if (await page.locator('[data-tour="schedule-open-shifts"]').count()) {
    marks.openShifts = await boxOf(page, '[data-tour="schedule-open-shifts"]');
  }
  await take(name, { crop: [0, top - TOOLBAR_GAP, PAGE_WIDTH, 700], marks });
}

const DIALOG = '[data-capture-dialog=""]';
const nameDialog = (page) =>
  page
    .getByRole("dialog")
    .last()
    .evaluate((dialog) => {
      dialog.dataset.captureDialog = "";
    });

async function takeRequests(page, take) {
  await page
    .getByRole("button", { name: /shift requests/i })
    .first()
    .click();
  await page.getByText("Needs you").waitFor();
  await page.waitForTimeout(800);
  await nameDialog(page);
  await page.evaluate(() => {
    document.querySelectorAll('[role="dialog"] button').forEach((button) => {
      if (button.textContent.trim() !== "Approve") return;
      let row = button.parentElement;
      while (row.getBoundingClientRect().width < 600) row = row.parentElement;
      const index = document.querySelectorAll("[data-request-row]").length;
      row.dataset.requestRow = "";
      row.dataset.piece = `request-${index}`;
      button.dataset.piece = `approve-${index}`;
    });
  });
  const [x, , width] = await boxOf(page, DIALOG);
  const [, top] = await boxOf(page, '[data-piece="request-0"]');
  await take("requests", {
    crop: [x, top - 44, width, 330],
    root: DIALOG,
    marks: {
      approve: await boxOf(page, '[data-piece="approve-0"]'),
      first: await boxOf(page, '[data-piece="request-0"]'),
      second: await boxOf(page, '[data-piece="request-1"]'),
    },
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
}

async function takeDay(page, take) {
  await page.locator(EMPTY_DAY).first().click();
  await page.getByText("Absences").first().waitFor();
  await page.waitForTimeout(800);
  await nameDialog(page);
  const [x, y, width] = await boxOf(page, DIALOG);
  await take("day", { crop: [x, y, width, 640], root: DIALOG });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
}

async function takeBuilt(page, take) {
  await page
    .getByRole("button", { name: /Schedule Builder/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: /^Build schedule/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Apply" }).click();
  await page.waitForTimeout(1_200);
  await page.reload({ waitUntil: "domcontentloaded" });
  await openNextWeek(page);
  await takeSchedule(page, take, "built");
}

/** The screens to capture, by the scene they share. */
export const SCREENS = {
  manager: {
    scene: managerScene,
    size: [PAGE_WIDTH, 900],
    async run({ page, origin, take }) {
      await page.goto(`${origin}/schedule`, { waitUntil: "domcontentloaded" });
      await openNextWeek(page);
      await takeSchedule(page, take, "schedule");
      await takeRequests(page, take);
      await takeDay(page, take);
      await takeBuilt(page, take);
    },
  },
};
