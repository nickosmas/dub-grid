import {
  accountScene,
  directoryScene,
  invitedScene,
  invitationScene,
  ownerScene,
  schedulingScene,
  setupScene,
} from "./help-scenes.mjs";
import { takeSchedulingWindows } from "./help-schedule-windows.mjs";
import { MARK_SCREENS } from "./help-marks.mjs";
import { MARGIN, takeBelow, takeWindow } from "./help-takes.mjs";
import { NEXT_WEEK, PERSON, staffScene } from "./scenes.mjs";
import { asRegularUser, boxOf, chooseView } from "./screens.mjs";

/** Narrow, so the words read in a small picture. */
const WIDTH = 860;
const HEIGHT = 1000;
/** As narrow as a week and its preferences still fit. */
const RECURRING_WIDTH = 980;
/** A phone's width, where the sign-in pages are their form and little else. */
const SIGN_IN_WIDTH = 560;
const INVITED = "jamie@willowcreek.example";
/** A section of Settings without the sidebar beside it. */
async function takeSetting(
  page,
  origin,
  take,
  name,
  section,
  { height, open, ready, window } = {},
) {
  await page.goto(`${origin}/settings?section=${section}`, { waitUntil: "domcontentloaded" });
  await page.locator(TITLE).waitFor();
  await page.waitForTimeout(1_500);
  if (ready) await page.getByText(ready).first().waitFor();
  if (open) {
    const content = page.locator('[data-tour~="settings-content"]');
    await content.getByRole("button", { name: open }).first().click();
    await page.waitForTimeout(700);
  }
  if (window) return takeWindow(page, take, name);
  await takeBelow(page, take, name, { from: TITLE, to: `${TITLE} ~ div`, height });
}
const TITLE = '[data-tour="settings-title"]';

async function openProfile(page, origin, tab) {
  await page.goto(`${origin}/profile?tab=${tab}`, { waitUntil: "domcontentloaded" });
  await page.locator(CARD).first().waitFor();
  await page.waitForTimeout(1_500);
}
const CARD = '[role="tabpanel"] .dg-card';
const ALERT_LINK = ':is(button, a):has-text("on the schedule")';

/** The screens only the Help page shows, by the scene they share. */
export const HELP_SCREENS = {
  ...MARK_SCREENS,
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
      await page.locator('button:has-text("Your shifts changed")').click();
      await page.waitForTimeout(600);
      await takeBelow(page, take, "alertOpen", { from: "h1:visible", to: ALERT_LINK });
      await openProfile(page, origin, "alerts");
      await takeBelow(page, take, "alertSettings", { from: CARD, to: CARD });
      await openProfile(page, origin, "security");
      await takeBelow(page, take, "security", { from: CARD, to: CARD });
      await openProfile(page, origin, "schedule");
      const calendar = '[role="tabpanel"] .dg-card:has-text("Calendar subscription")';
      await takeBelow(page, take, "calendar", { from: calendar, to: calendar });
      await page.getByRole("button", { name: "Create private link" }).click();
      await page.getByText("Apple Calendar").waitFor();
      await takeBelow(page, take, "calendarLinks", { from: calendar, to: calendar });
      await openProfile(page, origin, "privacy");
      await takeBelow(page, take, "privacy", { from: CARD, to: CARD });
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
      await page.getByRole("button", { name: "Edit permissions" }).click();
      await takeWindow(page, take, "permissions", 520);
      await page.goto(`${origin}/people`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-tour~="people-import"]').first().click();
      await takeWindow(page, take, "importStaff");
      await asRegularUser(page);
      await page.goto(`${origin}/people`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-tour="staff-table"]').waitFor();
      await page.waitForTimeout(1_500);
      const [left, top] = await boxOf(page, "main h1");
      await take("memberPeople", { crop: [left - MARGIN, top - MARGIN, 960, 480] });
    },
  },
  invited: {
    scene: invitedScene,
    size: [960, HEIGHT],
    async run({ page, origin, take }) {
      await page.goto(`${origin}/people/${PERSON.id}`, { waitUntil: "domcontentloaded" });
      const card = '[data-tour="person-invitation"]';
      await page.locator(card).waitFor();
      await page.waitForTimeout(1_500);
      await takeBelow(page, take, "invited", { from: card, to: card });
    },
  },
  scheduling: {
    scene: schedulingScene,
    size: [960, HEIGHT],
    run: takeSchedulingWindows,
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
      // Its window closes when the page changes size, so the page is tall enough before it opens.
      await page.setViewportSize({ width: RECURRING_WIDTH, height: 1_800 });
      await page.waitForTimeout(800);
      const days = page.locator('[role="gridcell"], td button, [role="button"]');
      await days.filter({ hasText: /^X$/ }).first().click();
      await takeWindow(page, take, "recurringDay");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      await page.getByText("No preference").first().click();
      await page.getByRole("button", { name: /^Shifts/ }).click();
      await takeWindow(page, take, "preferences");
      await page.setViewportSize({ width: WIDTH, height: 1_800 });
      for (const [name, section, options] of [
        ["labels", "org-labels"],
        ["departments", "staff-departments", { open: "Edit" }],
        ["roles", "staff-roles", { open: "Edit", height: 900 }],
        ["certifications", "staff-certifications"],
        ["display", "org-display"],
        ["rules", "schedule-rules"],
        ["shifts", "schedule-shifts", { open: "Edit", height: 1100 }],
        ["jobs", "schedule-jobs", { open: /^Edit Supervisor$/, height: 1600 }],
        ["absences", "schedule-absence-types", { open: /Vacation/, height: 900 }],
        [
          "coverage",
          "schedule-coverage",
          { open: "Days and max, Shift only, Day Shift", window: true },
        ],
        ["notes", "staff-indicators", { open: /Training/ }],
      ]) {
        await takeSetting(page, origin, take, name, section, options);
      }
    },
  },
  owner: {
    scene: ownerScene,
    size: [WIDTH, 1_400],
    async run({ page, origin, take }) {
      await takeSetting(page, origin, take, "billing", "org-billing", {
        height: 1_100,
        ready: "Seats in use",
      });
      await takeSetting(page, origin, take, "deleteOrganization", "org-danger");
      await takeSetting(page, origin, take, "activity", "org-activity", { height: 560 });
      await page.getByText("Changed Janet Morrison").click();
      await takeWindow(page, take, "activityEntry");
    },
  },
  signedOut: {
    scene: invitationScene,
    size: [SIGN_IN_WIDTH, HEIGHT],
    isSignedOut: true,
    async run({ page, origin, take }) {
      const name = "Willow Creek";
      const form = ".dg-auth-card";
      await page.goto(`${origin}/accept-invite?token=picture&email=${INVITED}`, {
        waitUntil: "domcontentloaded",
      });
      await page.locator("#invite-password").waitFor();
      await takeBelow(page, take, "acceptInvitation", { from: form, to: form });
      await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded" });
      await page.locator('[data-hydrated="true"] #auth-email').waitFor();
      // The server names the organization the pictures borrow an address from.
      await page.locator("h1:visible").evaluate((heading, organization) => {
        heading.textContent = organization;
      }, name);
      await takeBelow(page, take, "login", { from: form, to: form });
      await page.getByText("Forgot password?").click({ noWaitAfter: true });
      await page.getByRole("button", { name: "Send reset link" }).waitFor();
      await takeBelow(page, take, "forgotPassword", { from: form, to: form });
    },
  },
};
