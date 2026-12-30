import {
  askedScene,
  managedScene,
  managerScene,
  namesScene,
  NEXT_WEEK,
  ownScene,
  peopleScene,
  PERSON,
  staffScene,
} from "./scenes.mjs";

const FIRST_NAME = "Diane Patterson";
const EMPTY_DAY = '[aria-label^="Thomas Crawford, Mon 28"]';
const PAGE_WIDTH = 1024;
/** As narrow as the week still fits, so its shifts read in a small picture. */
const SCHEDULE_WIDTH = 960;
/** Wide enough for a whole week of full names, so its columns stay put once it is built. */
const NAMES_WIDTH = 1500;
/** Home stands its week beside the shift, and Settings its sidebar, only on a wider page. */
const WIDE_WIDTH = 1100;
const WIDE_HEIGHT = 730;
export const WEEK_WIDTH = { codes: SCHEDULE_WIDTH, names: NAMES_WIDTH };
const SHIFT_DAY = '[aria-label^="Diane Patterson, Mon 28"]';
const PAST_DAY = '[aria-label^="Diane Patterson, Mon 21"]';
const PAGE_MARGIN = 17;
const PAST_DAY_HEIGHT = 380;
const TOOLBAR_GAP = 14;

/** Where the first match on screen is, or the last. A page still arriving can hold a hidden one too. */
export const boxOf = async (page, selector, { last = false } = {}) => {
  const shown = page.locator(selector).filter({ visible: true });
  const box = await (last ? shown.last() : shown.first()).boundingBox();
  if (!box) throw new Error(`Nothing on the page matches ${selector}`);
  return [box.x, box.y, box.width, box.height];
};

export async function openNextWeek(page, firstName = FIRST_NAME) {
  await page.getByText(firstName).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_000);
  // A wide window opens on two weeks.
  await chooseView(page, "1 Week");
  await page.getByRole("button", { name: "Go to next period" }).click();
  await page.waitForTimeout(1_200);
}

/** Names each row, and each day in it, so a preview can move them apart. */
export const nameRows = (page) =>
  page.evaluate(() => {
    const open = document.querySelector('[data-tour="schedule-open-shifts"]');
    const grid = document.querySelector('[data-tour~="schedule-row"]').closest('[role="grid"]');
    const openRow = open ?? grid.querySelector('[data-tour="schedule-open-shifts-row"]');
    if (openRow) openRow.dataset.piece = "open";
    grid.querySelectorAll('[data-tour~="schedule-row"]').forEach((row, index) => {
      row.dataset.piece = `row-${index}`;
      row.querySelectorAll('[role="gridcell"]').forEach((day, column) => {
        day.dataset.piece = `day-${index}-${column}`;
      });
    });
  });

/** Down to the end of the first area's counts, whichever way its shifts are named. */
const SCHEDULE_HEIGHT = 745;

/** The schedule from its toolbar down, without what floats over it. */
export async function scheduleCrop(page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  // Full names make the days too wide for the page, which offers to scroll.
  await page.locator('button[aria-label^="Scroll "]').evaluateAll((buttons) => {
    for (const button of buttons) button.style.visibility = "hidden";
  });
  const [, top] = await boxOf(page, '[data-tour="schedule-period"]');
  return { crop: [0, top - TOOLBAR_GAP, SCHEDULE_WIDTH, SCHEDULE_HEIGHT] };
}

/** The toolbar where there is room for its buttons to say what they are. */
async function takeWideToolbar(page, take) {
  const [, top, , height] = await boxOf(page, '[data-tour="schedule-period"]');
  await take("toolbarWide", {
    crop: [0, top - TOOLBAR_GAP, NAMES_WIDTH, height + TOOLBAR_GAP * 2],
  });
}

async function takeSchedule(page, take, name) {
  // A reload can keep how far the page was scrolled.
  const { crop } = await scheduleCrop(page);
  await nameRows(page);
  const marks = {
    period: await boxOf(page, '[data-tour="schedule-period"]'),
    requests: await boxOf(page, '[data-tour="schedule-requests"]'),
    tools: await boxOf(page, '[data-tour="toolbar-tools-btn"]'),
    head: await boxOf(page, ".dg-grid-sticky-group"),
    row: await boxOf(page, '[data-piece="row-0"]'),
    emptyDay: await boxOf(page, EMPTY_DAY),
    day: await boxOf(page, '[data-piece="day-0-0"]'),
  };
  if (await page.locator('[data-tour="schedule-open-shifts"]').count()) {
    marks.openShifts = await boxOf(page, '[data-tour="schedule-open-shifts"]');
    marks.openShift = await boxOf(page, ".dg-open-shift-btn");
  }
  await take(name, { crop, marks });
}

const DIALOG = '[data-capture-dialog=""]';
const nameDialog = (page) =>
  page
    .locator('[role="dialog"], [role="alertdialog"]')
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

/** Tall enough for any window to show without scrolling. */
const TALL = 1_500;

/** The window that is open, from its title down to its buttons. */
async function takeWhole(page, take, name) {
  await page.waitForTimeout(600);
  await panelCrop(page);
  await take(name, { crop: await boxOf(page, DIALOG), root: DIALOG });
}

/** One thing on its own, such as a menu. */
async function takeAlone(page, take, name, element, marks = {}) {
  await element.evaluate((found) => {
    found.dataset.captureAlone = "";
  });
  const root = '[data-capture-alone=""]';
  await take(name, { crop: await boxOf(page, root), root, marks });
  await element.evaluate((found) => {
    delete found.dataset.captureAlone;
  });
}

/** What each schedule lesson opens: a shift, its menu, More tools and a past day. */
async function takeOpened(page, take) {
  await page.locator(SHIFT_DAY).first().click();
  await page.locator('[data-tour="add-absence"]').waitFor();
  await take("shiftDay", {
    ...(await panelCrop(page)),
    marks: { addAbsence: await boxOf(page, '[data-tour="add-absence"]') },
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);

  await page.locator(SHIFT_DAY).first().click({ button: "right" });
  await page.locator('[data-tour="shift-copy"]').waitFor();
  await page.waitForTimeout(400);
  await takeAlone(
    page,
    take,
    "shiftMenu",
    page.locator('[role="menu"]').filter({ has: page.locator('[data-tour="shift-copy"]') }),
    { copy: await boxOf(page, '[data-tour="shift-copy"]') },
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);

  await press(page, "toolbar-tools-btn");
  await page.waitForTimeout(400);
  const menu = page.locator(".dg-menu").filter({ hasText: "Import Previous Schedule" }).last();
  await takeAlone(page, take, "toolsMenu", menu, {
    import: await boxOf(page, '[data-tour="toolbar-import"]'),
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);

  await page.getByRole("button", { name: "Go to previous period" }).click();
  await page.waitForTimeout(1_200);
  await page.locator(PAST_DAY).first().click();
  await page.locator('[data-tour="correct-day"]').waitFor();
  // Its button stands at the foot, near the shift only when the window is short.
  await page.setViewportSize({ width: SCHEDULE_WIDTH, height: PAST_DAY_HEIGHT });
  const { crop, root } = await panelCrop(page);
  await take("pastDay", {
    crop: [...crop.slice(0, 3), PAST_DAY_HEIGHT],
    root,
    marks: { correct: await boxOf(page, '[data-tour="correct-day"]') },
  });
  await page.setViewportSize({ width: SCHEDULE_WIDTH, height: 900 });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Go to next period" }).click();
  await page.waitForTimeout(1_200);
}

async function takeBuilt(page, take, name = "built") {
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
  await takeSchedule(page, take, name);
}

export async function chooseView(page, name) {
  await page.locator(".dg-view-picker button").first().click();
  await page.getByRole("option", { name, exact: true }).click();
  await page.waitForTimeout(1_200);
}

/** The same days in the views that aren't a grid of rows. */
async function takeViews(page, take) {
  for (const [name, view] of [
    ["dayView", "Day"],
    ["monthView", "Month"],
  ]) {
    await chooseView(page, view);
    const [, top] = await boxOf(page, '[data-tour="schedule-period"]');
    await take(name, {
      crop: [0, top - TOOLBAR_GAP, SCHEDULE_WIDTH, view === "Month" ? 800 : 700],
    });
  }
}

export const panelCrop = async (page) => {
  await page.waitForTimeout(800);
  await nameDialog(page);
  const [x, y, width] = await boxOf(page, DIALOG);
  return { crop: [x, y, width, 640], root: DIALOG };
};

const press = (page, target) => page.locator(`[data-tour~="${target}"]`).first().click();

async function openOwnShift(page) {
  await press(page, "my-shift");
  await page.locator('[data-tour="edit-panel-swap-btn"]').waitFor();
}

/** A staff member's own shift: offered, traded, and one asked for. */
async function takeStaff(page, take) {
  await openOwnShift(page);
  await press(page, "edit-panel-coverage-btn");
  await press(page, "edit-panel-coverage-pickup-btn");
  await take("offer", await panelCrop(page));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);

  await openOwnShift(page);
  await press(page, "edit-panel-swap-btn");
  await press(page, "swap-teammate");
  await take("trade", await panelCrop(page));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);

  await openOwnShift(page);
  await press(page, "edit-panel-coverage-btn");
  await press(page, "edit-panel-coverage-calloff-btn");
  await take("callOff", await panelCrop(page));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);

  await press(page, "open-shift-claim");
  await page.waitForTimeout(800);
  await nameDialog(page);
  await take("claim", { crop: await boxOf(page, DIALOG), root: DIALOG });
}

/** How tall a picture at the top of a card is. */
const STEP_HEIGHT = 148;
const SAMPLE = { first: "Jamie", last: "Rivera", email: "jamie@willowcreek.example" };

/** The People list, and its window for adding someone, filled in for one person. */
async function takePeople(page, take) {
  await page.locator('[data-tour="staff-table"]').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_500);
  // As wide as its first columns, so none of them is cut.
  const [x, , width] = await boxOf(page, '[data-tour="staff-table"] th:has-text("Certifications")');
  const pageWidth = Math.round(x + width) + PAGE_MARGIN;
  await page.setViewportSize({ width: pageWidth, height: 900 });
  await page.waitForTimeout(800);
  const tabs = await boxOf(page, '[data-tour="people-tabs"]');
  await take("people", {
    // Without the sidebar beside it.
    crop: [49, tabs[1] - TOOLBAR_GAP, pageWidth - 49, 620],
    marks: {
      tabs,
      add: await boxOf(page, '[data-tour="people-add"]'),
      row: await boxOf(page, '[data-tour="staff-table"] tbody tr:nth-child(2)'),
    },
  });

  await page.setViewportSize({ width: PAGE_WIDTH, height: 900 });
  await page.waitForTimeout(600);
  await press(page, "people-add");
  await page.waitForTimeout(600);
  if (await page.locator('[data-tour="people-add-scheduled"]').count()) {
    await press(page, "people-add-scheduled");
  }
  await page.locator('[data-field="first-name"]').first().fill(SAMPLE.first);
  await page.locator('[data-field="last-name"]').first().fill(SAMPLE.last);
  await page.locator('[data-tour="add-staff-email"]').first().fill(SAMPLE.email);
  const { crop, root } = await panelCrop(page);
  await take("addStaff", {
    crop,
    root,
    marks: { email: await boxOf(page, '[data-tour="add-staff-email"]') },
  });

  // One person's row and nothing more, down to the button that adds them.
  for (const row of [3, 2]) {
    await page.getByRole("button", { name: `Remove staff member row ${row}` }).click();
  }
  await page.setViewportSize({ width: PAGE_WIDTH, height: TALL });
  await takeWhole(page, take, "addOne");

  // The invite box alone, as narrow as the card that shows it.
  await page.setViewportSize({ width: 432, height: 900 });
  await page.waitForTimeout(800);
  const invite = '[data-slot="invite-on-save"]';
  await page.locator(invite).evaluate((box) => box.scrollIntoView({ block: "center" }));
  const box = await boxOf(page, invite);
  const above = (STEP_HEIGHT - box[3]) / 2;
  await take("invite", {
    crop: [box[0] - 12, box[1] - above, box[2] + 24, STEP_HEIGHT],
    root: DIALOG,
    marks: { box },
  });
  await page.setViewportSize({ width: PAGE_WIDTH, height: 900 });
}

/** A person's page, and the question that changes their status. */
async function takePerson(page, take) {
  await page.locator('[data-tour="person-access"]').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_500);
  await take("person", {
    crop: [0, 57, PAGE_WIDTH, 620],
    marks: {
      status: await boxOf(page, '[data-tour="person-status"]'),
      tabs: await boxOf(page, '[data-tour="person-tabs"] [role="tablist"]'),
      pager: await boxOf(page, '[data-tour="person-pager"]'),
    },
  });
  await page.locator('[data-tour="person-status"] button').first().click();
  await page.locator('[data-choice="markAway"]').click();
  await take("status", await panelCrop(page));
  await page.setViewportSize({ width: PAGE_WIDTH, height: TALL });
  await takeWhole(page, take, "statusWindow");
}

/** Shows the page as a regular user sees it: the account is an administrator's. */
export const asRegularUser = (page) =>
  page.addInitScript(() => sessionStorage.setItem("dg_user_view", "1"));

/** A regular user's Home, and their profile. */
async function takeOwnPages(page, origin, take) {
  // Home draws one of its greetings, which has to be the same in both themes.
  // Never the same number twice: React tells its copies on a page apart by one.
  await page.addInitScript(() => {
    let drawn = 0;
    Math.random = () => 0.4 + ++drawn * 1e-9;
  });
  await page.goto(`${origin}/dashboard`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-tour="home-shift"]').first().waitFor({ timeout: 60_000 });
  const week = page.locator('[data-tour="home-week"]');
  await page.waitForTimeout(1_500);
  await week.getByText("1 Week", { exact: true }).click();
  await week.getByText("This week", { exact: true }).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1_500);
  // From the first day of the week, rather than from today.
  await page.locator('[data-tour="home-week"] *').evaluateAll((parts) => {
    for (const part of parts) part.scrollTop = 0;
  });
  await take("home", {
    crop: [0, 57, WIDE_WIDTH, WIDE_HEIGHT - 57],
    marks: {
      week: await boxOf(page, '[data-tour="home-week"]'),
      shift: await boxOf(page, '[data-tour="home-shift"]'),
    },
  });
  await page.setViewportSize({ width: PAGE_WIDTH, height: 1000 });
  await page.goto(`${origin}/profile`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-tour="profile-email"]').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_500);
  // The account behind the pictures has an address of its own.
  await page.locator('[data-tour="profile-email"] input').evaluate((field) => {
    field.value = "margaret@willowcreek.example";
  });
  await take("profile", {
    crop: [0, 57, PAGE_WIDTH, 900],
    marks: {
      tabs: await boxOf(page, '[role="tablist"]'),
      email: await boxOf(page, '[data-tour="profile-email"]'),
    },
  });
}

/** A generated report, and the first section of Settings beside its sidebar. */
async function takeManagedPages(page, origin, take) {
  await page.setViewportSize({ width: WIDE_WIDTH, height: 900 });
  await page.goto(`${origin}/reports`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-tour="reports-run"]').click({ timeout: 60_000 });
  await page.locator('[data-tour="reports-export"]:enabled').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_500);
  // As wide as its table, so no column is cut.
  const cut = await page
    .locator("table")
    .last()
    .evaluate((table) => {
      const box = table.parentElement;
      return box.scrollWidth - box.clientWidth;
    });
  const width = WIDE_WIDTH + cut;
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(800);
  await take("reports", {
    crop: [0, 57, width, 620],
    marks: {
      filters: await boxOf(page, '[data-testid="reports-filter-controls"]'),
      export: await boxOf(page, '[data-tour="reports-export"]'),
    },
  });
  await page.setViewportSize({ width: WIDE_WIDTH, height: 900 });
  await page.goto(`${origin}/settings?section=org-general`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-tour="settings-title"]').waitFor({ timeout: 60_000 });
  await page.locator('[data-tour="settings-sidebar"] button').last().dispatchEvent("click");
  await page.getByText("Managed in People").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1_500);
  await take("settings", {
    crop: [0, 57, WIDE_WIDTH, 620],
    marks: {
      sidebar: await boxOf(page, '[data-tour="settings-sidebar"]'),
      title: await boxOf(page, '[data-tour="settings-title"]'),
    },
  });
}

/** The screens to capture, by the scene they share. */
export const SCREENS = {
  people: {
    scene: peopleScene,
    size: [PAGE_WIDTH, 900],
    async run({ page, origin, take }) {
      await page.goto(`${origin}/people`, { waitUntil: "domcontentloaded" });
      await takePeople(page, take);
      await page.goto(`${origin}/people/${PERSON.id}`, { waitUntil: "domcontentloaded" });
      await takePerson(page, take);
    },
  },
  manager: {
    scene: managerScene,
    size: [SCHEDULE_WIDTH, 900],
    async run({ page, origin, take }) {
      await page.goto(`${origin}/schedule`, { waitUntil: "domcontentloaded" });
      await openNextWeek(page);
      await takeSchedule(page, take, "schedule");
      await takeRequests(page, take);
      await takeDay(page, take);
      await takeOpened(page, take);
      await takeBuilt(page, take);
      await takeAlone(page, take, "draftBanner", page.locator('[data-tour="draft-banner"]'), {
        publish: await boxOf(page, '[data-tour="draft-banner-publish"]'),
      });
      await takeViews(page, take);
    },
  },
  names: {
    scene: namesScene,
    size: [NAMES_WIDTH, 900],
    async run({ page, origin, take }) {
      await page.goto(`${origin}/schedule`, { waitUntil: "domcontentloaded" });
      await openNextWeek(page);
      await takeSchedule(page, take, "scheduleNames");
      await takeWideToolbar(page, take);
      await takeBuilt(page, take, "builtNames");
    },
  },
  staff: {
    scene: staffScene,
    size: [PAGE_WIDTH, 900],
    async run({ page, origin, take }) {
      await asRegularUser(page);
      await page.goto(`${origin}/schedule?date=${NEXT_WEEK}`, { waitUntil: "domcontentloaded" });
      await page.getByText(FIRST_NAME).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1_200);
      await takeStaff(page, take);
    },
  },
  asked: {
    scene: askedScene,
    size: [PAGE_WIDTH, 900],
    async run({ page, origin, take }) {
      await asRegularUser(page);
      await page.goto(`${origin}/schedule?date=${NEXT_WEEK}`, { waitUntil: "domcontentloaded" });
      await press(page, "schedule-requests");
      await page.locator('[data-tour="request-accept"]').waitFor({ timeout: 30_000 });
      const { crop, root } = await panelCrop(page);
      await take("asked", {
        crop,
        root,
        marks: { accept: await boxOf(page, '[data-tour="request-accept"]') },
      });
    },
  },
  managed: {
    scene: managedScene,
    size: [PAGE_WIDTH, 900],
    async run({ page, origin, take }) {
      await takeManagedPages(page, origin, take);
    },
  },
  own: {
    scene: ownScene,
    size: [WIDE_WIDTH, WIDE_HEIGHT],
    async run({ page, origin, take }) {
      await asRegularUser(page);
      await takeOwnPages(page, origin, take);
    },
  },
};
