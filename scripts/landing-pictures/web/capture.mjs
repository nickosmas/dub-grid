import path from "node:path";

import { verifyAndSave } from "../replay.mjs";
import { snapshot } from "../snapshot.mjs";
import { SCENES } from "./scenes.mjs";
import { openScene, signIn, tidy, VIEWER } from "./session.mjs";

const ATTEMPTS = 3;

function markActions(actions) {
  for (const [label, action] of Object.entries(actions)) {
    for (const button of document.querySelectorAll("button")) {
      const name = button.textContent.trim() || button.getAttribute("aria-label") || "";
      if (name.startsWith(label) && button.getBoundingClientRect().width) {
        button.dataset.captureAction = action;
      }
    }
  }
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
  const { stage, top = 0, height, marked = false, actions = {} } = options;
  await tidy(page);
  await page.evaluate(markActions, actions);
  const root = marked ? "[data-capture-root]" : "body";
  if (marked) await page.locator(root).evaluate(alignToPixels);
  await page.waitForTimeout(250);
  const box = await page.locator(root).evaluate((element) => {
    const { left, top: elementTop, width, height: elementHeight } = element.getBoundingClientRect();
    return { left, top: elementTop, width, height: elementHeight };
  });
  const full = marked ? box.height : page.viewportSize().height;
  const offset = top ? top - box.top : 0;
  const shown = Math.min(height ?? Infinity, full - offset);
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
  const scene = definition.data();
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

/** Captures the web app's screens in both themes and at both widths. */
export async function captureWeb(browser, { origin, workDirectory, only }) {
  const session = await signIn(browser, origin);
  const names = Object.keys(SCENES).filter((name) => !only.length || only.includes(name));
  await Promise.all(
    ["light", "dark"].map((theme) =>
      captureTheme(browser, { names, theme, origin, session, workDirectory }),
    ),
  );
}
