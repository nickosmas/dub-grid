import fs from "node:fs";
import path from "node:path";

import { verifyAndSave } from "../replay.mjs";
import { snapshot } from "../snapshot.mjs";
import { SCENES } from "./scenes.mjs";
import { openScene, signIn, tidy, VIEWER } from "./session.mjs";

const ATTEMPTS = 3;

/** Marks what works on the landing page, and says whether every button was there. */
function markActions(actions) {
  for (const marked of document.querySelectorAll("[data-capture-action]")) {
    delete marked.dataset.captureAction;
  }
  // Behind a question the app asks, nothing can be pressed.
  const reachable = document.querySelector("[role=alertdialog]") ?? document;
  return Object.entries(actions).every(([label, action]) => {
    let isFound = false;
    for (const button of reachable.querySelectorAll("button")) {
      const name = button.textContent.trim() || button.getAttribute("aria-label") || "";
      if (name.startsWith(label) && button.getBoundingClientRect().width) {
        button.dataset.captureAction = action;
        isFound = true;
      }
    }
    return isFound;
  });
}

/** A slow page may still be drawing its buttons, or draw them again once it settles. */
async function settleActions(page, actions) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const isMarked = await page.evaluate(markActions, actions);
    await page.waitForTimeout(250);
    const kept = await page.evaluate(
      (all) => all.every((action) => document.querySelector(`[data-capture-action="${action}"]`)),
      Object.values(actions),
    );
    if (isMarked && kept) return;
  }
  throw new Error(`A button is missing. Expected ${Object.keys(actions).join(", ")}.`);
}

/** A card that starts between two pixels would blur its screenshot. */
function alignToPixels(element) {
  if (getComputedStyle(element).position !== "static") return;
  const { left, top } = element.getBoundingClientRect();
  Object.assign(element.style, {
    position: "relative",
    left: `${Math.round(left) - left}px`,
    top: `${Math.round(top) - top}px`,
  });
}

/**
 * Captures the page as it stands, or the part marked `data-capture-root`.
 * `actions` names the buttons that work on the landing page.
 */
async function take({ page, replay, picture, directory }, options) {
  const { stage, top = 0, height, marked = false, actions, keepsToast } = options;
  await tidy(page, { keepsToast });
  if (actions) await settleActions(page, actions);
  const root = marked ? "[data-capture-root]" : "body";
  if (marked) await page.locator(root).evaluate(alignToPixels);
  await page.waitForTimeout(250);
  const box = await page.locator(root).evaluate((element) => {
    const { left, top: elementTop, width, height: elementHeight } = element.getBoundingClientRect();
    return { left, top: elementTop, width, height: elementHeight };
  });
  // A page is pictured from what is on screen, however far it has scrolled.
  const offset = marked ? 0 : top - box.top;
  const shown = Math.min(
    height ?? Infinity,
    marked ? box.height : page.viewportSize().height - top,
  );
  const screenshot = await page.screenshot({
    clip: { x: box.left, y: box.top + offset, width: box.width, height: shown },
  });
  const capture = await snapshot(page, root, {
    top: offset || undefined,
    bottom: offset + shown,
  });
  Object.assign(capture, { offset, width: box.width, height: shown });
  const name = stage ? `${picture}-${stage}` : picture;
  await verifyAndSave(replay, { name, capture, screenshot, directory });
}

async function captureScene(browser, { name, size, theme, origin, session, workDirectory }) {
  const definition = SCENES[name];
  const isNarrow = size === "narrow";
  const [width, height] = definition.widths[size];
  const scene = definition.data({ viewerId: session.userId });
  const { context, page } = await openScene(browser, {
    theme,
    width,
    height,
    session,
    scene,
  });
  const replay = await browser.newPage({ viewport: { width, height } });
  const directory = path.join(workDirectory, theme);
  const picture = isNarrow ? `${name}-m` : name;
  try {
    await page.goto(`${origin}${definition.path}`, { waitUntil: "domcontentloaded" });
    await page.getByText(definition.waitFor).first().waitFor({ timeout: 90_000 });
    // The header fills in the viewer's name last.
    if (!isNarrow) {
      const account = page.getByRole("button", { name: "Account menu" });
      await account.filter({ hasText: VIEWER }).waitFor({ timeout: 15_000 });
    }
    await page.waitForTimeout(1_200);
    await definition.run({
      page,
      isNarrow,
      scene,
      take: (options) => take({ page, replay, picture, directory }, options),
    });
  } catch (error) {
    await page.screenshot({ path: path.join(directory, `${picture}.failed.png`) }).catch(() => {});
    throw error;
  } finally {
    await context.close();
    await replay.close();
  }
}

async function captureTheme(browser, { names, theme, origin, session, workDirectory }) {
  for (const name of names) {
    for (const size of ["wide", "narrow"]) {
      // A development server compiles pages as they're first asked for, so a
      // slow first answer gets another try.
      for (let attempt = 1; ; attempt++) {
        try {
          await captureScene(browser, { name, size, theme, origin, session, workDirectory });
          break;
        } catch (error) {
          if (attempt === ATTEMPTS) throw error;
          console.log(
            `  ${theme} ${name} (${size}) didn't finish, trying again: ${error.message.split("\n")[0]}`,
          );
        }
      }
    }
  }
}

/** The last run may have planned in more frames than this one will. */
function forgetPlanning(workDirectory) {
  for (const theme of ["light", "dark"]) {
    const directory = path.join(workDirectory, theme);
    if (!fs.existsSync(directory)) continue;
    for (const file of fs.readdirSync(directory)) {
      if (file.startsWith("build-plan-")) fs.rmSync(path.join(directory, file));
    }
  }
}

/** Captures the web app's screens in both themes and at both widths. */
export async function captureWeb(browser, { origin, workDirectory, only }) {
  const session = await signIn(browser, origin);
  if (!only.length || only.includes("build")) forgetPlanning(workDirectory);
  const names = Object.keys(SCENES).filter((name) => !only.length || only.includes(name));
  await Promise.all(
    ["light", "dark"].map((theme) =>
      captureTheme(browser, { names, theme, origin, session, workDirectory }),
    ),
  );
}
