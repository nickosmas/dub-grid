import { accountScene, directoryScene, ownerScene, setupScene } from "./help-scenes.mjs";
import { NEXT_WEEK, PERSON, staffScene } from "./scenes.mjs";
import { asRegularUser, boxOf, chooseView, panelCrop } from "./screens.mjs";

/** Narrow, so the words read in a small picture. */
const WIDTH = 860;
const HEIGHT = 1000;
/** As narrow as a week and its preferences still fit. */
const RECURRING_WIDTH = 980;
/** Clear space around what a picture shows. */
const MARGIN = 20;

/** From a heading down to the end of what follows it, or as far as `height`. */
async function takeBelow(page, take, name, { from, to, height = Infinity }) {
  const [left, top, width] = await boxOf(page, from);
  const [, lastTop, lastWidth, lastHeight] = await page
    .locator(to)
    .last()
    .boundingBox()
    .then((box) => [box.x, box.y, box.width, box.height]);
  await take(name, {
    crop: [
      left - MARGIN,
      top - MARGIN,
      Math.max(width, lastWidth) + MARGIN * 2,
      Math.min(height, lastTop + lastHeight - top + MARGIN * 2),
    ].map(Math.round),
  });
}

/** The window that is open, or as much of it as `height` holds. */
async function takeWindow(page, take, name, height = Infinity) {
  // Whichever window was taken before may still be behind this one.
  await page.locator("[data-capture-dialog]").evaluateAll((windows) => {
    for (const window of windows) delete window.dataset.captureDialog;
  });
  const { root } = await panelCrop(page);
  const [x, y, width, whole] = await boxOf(page, root);
  await take(name, { crop: [x, y, width, Math.min(whole, height)], root });
}

/** A section of Settings without the sidebar beside it. */
async function takeSetting(page, origin, take, name, section, height) {
  await page.goto(`${origin}/settings?section=${section}`, { waitUntil: "domcontentloaded" });
  await page.locator(TITLE).waitFor();
  await page.waitForTimeout(1_500);
  await takeBelow(page, take, name, { from: TITLE, to: `${TITLE} ~ div`, height });
}
const TITLE = '[data-tour="settings-title"]';

async function openProfile(page, origin, tab) {
  await page.goto(`${origin}/profile?tab=${tab}`, { waitUntil: "domcontentloaded" });
  await page.locator(CARD).first().waitFor();
  await page.waitForTimeout(1_500);
}
const CARD = '[role="tabpanel"] .dg-card';

/** The screens only the Help page shows, by the scene they share. */
export const HELP_SCREENS = {
  account: {
    scene: accountScene,
    size: [WIDTH, HEIGHT],
    async run({ page, origin, take }) {
      await asRegularUser(page);
      await page.goto(`${origin}/alerts`, { waitUntil: "domcontentloaded" });
      await page.getByText("Your pickup was approved").waitFor();
      await page.waitForTimeout(800);
      const [left, top, width] = await boxOf(page, "h1:visible");
      const [, end, , last] = await boxOf(page, 'button:has-text("Your pickup was approved")');
      await take("alerts", {
        crop: [
          left - MARGIN,
          top - MARGIN,
          Math.max(width, WIDTH - left * 2) + MARGIN * 2,
          end + last - top + MARGIN * 2,
        ],
      });
      await openProfile(page, origin, "alerts");
      await takeBelow(page, take, "alertSettings", { from: CARD, to: CARD });
      await openProfile(page, origin, "security");
      await takeBelow(page, take, "security", { from: CARD, to: CARD, height: 480 });
      await openProfile(page, origin, "schedule");
      const calendar = '[role="tabpanel"] .dg-card:has-text("Calendar subscription")';
      await takeBelow(page, take, "calendar", { from: calendar, to: calendar });
    },
  },
  member: {
    scene: staffScene,
    size: [960, HEIGHT],
    async run({ page, origin, take }) {
      await asRegularUser(page);
      await page.goto(`${origin}/schedule?date=${NEXT_WEEK}`, { waitUntil: "domcontentloaded" });
      await page.getByText("Diane Patterson").first().waitFor();
      await page.waitForTimeout(1_200);
      await chooseView(page, "Day");
      const [, top] = await boxOf(page, '[data-tour="schedule-period"]');
      await take("memberDay", { crop: [0, top + 108, 960, 312] });
    },
  },
  directory: {
    scene: directoryScene,
    size: [960, HEIGHT],
    async run({ page, origin, take }) {
      await page.goto(`${origin}/people/${PERSON.id}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Change access" }).click();
      await takeWindow(page, take, "access");
      await page.getByRole("button", { name: "Edit admin access" }).click();
      await takeWindow(page, take, "permissions", 520);
      await asRegularUser(page);
      await page.goto(`${origin}/people`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-tour="staff-table"]').waitFor();
      await page.waitForTimeout(1_500);
      const [left, top] = await boxOf(page, "main h1");
      await take("memberPeople", { crop: [left - MARGIN, top - MARGIN, 960, 480] });
    },
  },
  setup: {
    scene: setupScene,
    size: [RECURRING_WIDTH, HEIGHT],
    async run({ page, origin, take }) {
      await page.goto(`${origin}/people?section=recurring-schedule`, {
        waitUntil: "domcontentloaded",
      });
      await page.getByText("Diane Patterson").first().waitFor();
      await page.waitForTimeout(1_200);
      const [left, top] = await boxOf(page, "main h1");
      await take("recurring", {
        crop: [left - MARGIN, top - MARGIN, RECURRING_WIDTH - left + MARGIN, 460],
      });
      await page.setViewportSize({ width: WIDTH, height: HEIGHT });
      for (const [name, section, height] of [
        ["labels", "org-labels"],
        ["departments", "staff-departments"],
        ["roles", "staff-roles"],
        ["certifications", "staff-certifications"],
        ["display", "org-display", 400],
        ["rules", "schedule-rules", 480],
        ["shifts", "schedule-shifts", 460],
        ["jobs", "schedule-jobs", 460],
        ["absences", "schedule-absence-types", 460],
        ["coverage", "schedule-coverage", 520],
        ["notes", "staff-indicators"],
      ]) {
        await takeSetting(page, origin, take, name, section, height);
      }
    },
  },
  owner: {
    scene: ownerScene,
    size: [WIDTH, HEIGHT],
    async run({ page, origin, take }) {
      await takeSetting(page, origin, take, "billing", "org-billing", 500);
      await takeSetting(page, origin, take, "activity", "org-activity", 560);
    },
  },
};
