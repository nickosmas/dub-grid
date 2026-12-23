import path from "node:path";

import { verifyAndSave } from "../replay.mjs";
import { snapshot } from "../snapshot.mjs";
import { servePhones } from "./server.mjs";

const SCREENS = ["staff", "manager", "home", "changes"];
const CARDS = [
  "staff-swap",
  "staff-swap-accepted",
  "staff-swap-declined",
  "staff-claim",
  "staff-claim-waiting",
  "staff-claim-approved",
  "staff-claim-rejected",
  "manager-swap",
  "manager-swap-approved",
  "manager-swap-rejected",
  "manager-claim",
  "manager-claim-approved",
  "manager-claim-rejected",
  "manager-call-off",
  "manager-call-off-approved",
  "manager-call-off-rejected",
];

/** The buttons that work on the page, by the card they're on. */
const ACTIONS = {
  "staff-swap": { Accept: "swapAccept", Decline: "swapDecline" },
  "staff-claim": { Claim: "claim" },
  "staff-claim-waiting": { "Cancel request": "claimCancel" },
  "manager-swap": { Approve: "swapApprove", Reject: "swapReject" },
  "manager-claim": { Approve: "claimApprove", Reject: "claimReject" },
  "manager-call-off": { Approve: "callOffApprove", Reject: "callOffReject" },
};

function markActions(actions) {
  for (const [id, labels] of Object.entries(actions)) {
    const buttons = [...document.querySelectorAll(`#${id} :is([role=button], button)`)];
    for (const [label, action] of Object.entries(labels)) {
      const button = buttons.find((candidate) => candidate.textContent.trim().startsWith(label));
      if (!button) throw new Error(`${id} has no ${label} button`);
      button.dataset.captureAction = action;
    }
  }
}

/** Captures the mobile app's components in both themes. */
export async function capturePhones(browser, workDirectory) {
  const server = await servePhones(workDirectory);
  try {
    // One theme at a time: the first run also bundles the app's packages.
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width: 440, height: 7000 } });
      const page = await context.newPage();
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
      await page.evaluate(markActions, ACTIONS);
      // The bar grows in when Home opens; the picture shows it settled.
      await page.evaluate(() => {
        const bar = document.querySelector("[data-testid=shift-progress-bar]").firstChild;
        bar.style.transform = "none";
      });

      const replay = await browser.newPage();
      for (const name of [...SCREENS, ...CARDS]) {
        // The tab bar floats over whatever card is lowest.
        if (name === CARDS[0]) await page.addStyleTag({ content: "[data-tab-bar]{display:none}" });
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
