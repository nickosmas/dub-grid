import path from "node:path";

import { verifyAndSave } from "../replay.mjs";
import { snapshot } from "../snapshot.mjs";
import { servePhones } from "./server.mjs";

const TRADES = ["asked", "waiting", "done"];
const CLAIMS = ["open", "waiting", "done"];
const STATES = TRADES.flatMap((trade) => CLAIMS.map((claim) => `${trade}-${claim}`));
/** The Requests page as each phone shows it in every state. */
export const STAFF_PAGES = STATES.map((state) => `staff-${state}`);
export const MANAGER_PAGES = STATES.map((state) => `manager-${state}`);
const CARDS = [
  "card-trade",
  "card-claim",
  "card-mine-trade",
  "card-mine-traded",
  "card-mine-claim",
  "card-mine-claimed",
];
/** How many past requests each phone lists; each opens its receipt. */
export const RECEIPTS = { staff: 3, manager: 5 };
const PAST = Object.entries(RECEIPTS).flatMap(([phone, count]) => [
  `${phone}-past`,
  ...Array.from({ length: count }, (_, index) => `${phone}-receipt-${index + 1}`),
]);

/** The buttons that work on the page, by where they are and how their words start. */
const ACTIONS = [
  [/^staff-asked-\w+$/, { "Chloe Park": "openMyTrade" }],
  [/^staff-waiting-(waiting|done)$/, { "Swap with Chloe Park": "openMyTrade" }],
  [/^staff-(waiting|done)-open$/, { "Evening Shift": "openMyClaim" }],
  [/^staff-(waiting|done)-waiting$/, { "Open shift pickup": "openMyClaim" }],
  [/^card-mine-trade$/, { Accept: "tradeAccept", Decline: "tradeDecline" }],
  [/^card-mine-claim$/, { Claim: "claim" }],
  ["card-mine-claimed", { "Cancel request": "claimCancel" }],
  [/^manager-waiting-/, { "Chloe Park": "openTrade" }],
  [/^manager-\w+-waiting$/, { "Ava Nguyen": "openClaim" }],
  [/^staff-\w+-(open|waiting|done)$/, { "Past requests": "openPast-staff" }],
  [/^manager-\w+-(open|waiting|done)$/, { "Past requests": "openPast-manager" }],
  ["staff-past", { "Back to Requests": "closePast-staff" }],
  ["manager-past", { "Back to Requests": "closePast-manager" }],
  ["card-trade", { Approve: "tradeApprove", Decline: "tradeReject" }],
  ["card-claim", { Approve: "claimApprove", Decline: "claimReject" }],
];
const actionsOn = (name) =>
  Object.assign(
    {},
    ...ACTIONS.filter(([where]) =>
      typeof where === "string" ? name.startsWith(where) : where.test(name),
    ).map(([, labels]) => labels),
  );

function markActions([id, labels]) {
  const buttons = [...document.querySelectorAll(`#${id} [role=button]`)];
  for (const [label, action] of Object.entries(labels)) {
    const marked = buttons.filter((button) =>
      (button.getAttribute("aria-label") ?? button.textContent).trim().startsWith(label),
    );
    if (!marked.length) throw new Error(`${id} has no ${label} button`);
    for (const button of marked) button.dataset.captureAction = action;
  }
}

/** Past requests' rows open their receipts in the order they are listed. */
function markReceipts([phone, count]) {
  const id = `${phone}-past`;
  const rows = [...document.querySelectorAll(`#${id} [role=button]`)].slice(1);
  if (rows.length !== count) throw new Error(`${id} lists ${rows.length} requests, not ${count}`);
  rows.forEach((row, index) => (row.dataset.captureAction = `openReceipt-${phone}-${index + 1}`));
}

/** Captures the mobile app's components in both themes. */
export async function capturePhones(browser, workDirectory) {
  const server = await servePhones(workDirectory);
  try {
    // One theme at a time: the first run also bundles the app's packages.
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width: 440, height: 9000 },
        timezoneId: "America/Los_Angeles",
      });
      const page = await context.newPage();
      // The app reads the clock itself; this is main.jsx's own moment.
      await page.clock.setFixedTime(new Date("2027-01-12T17:41:00Z"));
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${server.url}?theme=${theme}`);
      await page
        .locator("#changes")
        .waitFor({ timeout: 45_000 })
        .catch(() => {
          throw new Error(`The phones didn't render. ${errors[0] ?? ""}`);
        });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1_000);
      const names = ["staff", "manager", ...STAFF_PAGES, ...MANAGER_PAGES, ...CARDS, ...PAST];
      for (const name of names) await page.evaluate(markActions, [name, actionsOn(name)]);
      for (const [phone, count] of Object.entries(RECEIPTS)) {
        await page.evaluate(markReceipts, [phone, count]);
      }
      // The bar grows in when Home opens; the picture shows it settled.
      await page.evaluate(() => {
        const bar = document.querySelector("[data-testid=shift-progress-bar]").firstChild;
        bar.style.transform = "none";
      });

      const replay = await browser.newPage();
      for (const name of [...names, "home", "changes"]) {
        const capture = await snapshot(page, `#${name}`);
        const screenshot = await page.locator(`#${name}`).screenshot();
        capture.width = Math.round(capture.width);
        capture.height = Math.round(capture.height);
        const directory = path.join(workDirectory, theme);
        await verifyAndSave(replay, { name, capture, screenshot, directory });
      }
      await context.close();
      await replay.close();
    }
  } finally {
    await server.close();
  }
}
