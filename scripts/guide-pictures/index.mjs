// Refreshes the app screens in Learn DubGrid, or with "help" first the ones only
// the Help page shows. How it works and when to run it:
// apps/web/src/features/guides/pictures/README.md
import fs from "node:fs";
import path from "node:path";

import { chromium } from "@playwright/test";
import * as prettier from "prettier";

import { BROWSER } from "../landing-pictures/shared.mjs";
import { openScene, signIn, tidy } from "../landing-pictures/web/session.mjs";
import { compose } from "./compose.mjs";
import { cropScreen } from "./crop.mjs";
import { flatten } from "./flatten.mjs";
import { GUIDE_CROPS, HELP_CROPS } from "./help-crops.mjs";
import { HELP_SCREENS } from "./help-screens.mjs";
import { SCREENS } from "./screens.mjs";

const isHelp = process.argv[2] === "help";
const [screens, feature, prefix] = isHelp ? [HELP_SCREENS, "help", "h"] : [SCREENS, "guides", "p"];
const CROPS = isHelp ? HELP_CROPS : GUIDE_CROPS;
const OUTPUT = path.resolve(import.meta.dirname, `../../apps/web/src/features/${feature}/pictures`);
const [flag, folder, only] = process.argv.slice(isHelp ? 3 : 2);
// Naming a scene after the folder saves its shots without writing the pictures.
const shots = flag === "--shots" ? folder : null;
/** The browser of someone who hasn't signed in. */
const NOBODY = { cookies: [], origins: [] };
const THEMES = ["light", "dark"];
const origin = `http://calmhaven.localhost:${process.env.PORT || 3000}`;

/** Waits out whatever still opens or slides, so the words are measured where they stay. */
async function untilStill(page) {
  let last;
  for (let read = 0, same = 0; read < 30 && same < 3; read += 1) {
    const now = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .map((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return [x, y, width, height].map(Math.round).join();
        })
        .join(" "),
    );
    same = now === last ? same + 1 : 0;
    last = now;
    await page.waitForTimeout(100);
  }
}

async function captureTheme(browser, session, theme) {
  const pictures = {};
  // One after another: a dev server can't serve more than a page per theme at once.
  for (const [name, screen] of Object.entries(screens)) {
    if (only && name !== only) continue;
    Object.assign(
      pictures,
      // A page still compiling can time out, and is quick the second time.
      await captureScreens(browser, session, theme, screen).catch((error) => {
        console.warn(`  Trying ${screen.scene.name} again: ${error.message.split("\n")[0]}`);
        return captureScreens(browser, session, theme, screen);
      }),
    );
  }
  return pictures;
}

async function captureScreens(browser, session, theme, { scene, size, run, isSignedOut }) {
  const pictures = {};
  const [width, height] = size;
  const { context, page } = await openScene(browser, {
    theme,
    width,
    height,
    session: isSignedOut ? { ...session, storageState: NOBODY } : session,
    scene: scene(session.userId),
  });
  page.setDefaultTimeout(60_000);
  // The dev server compiles each page the first time it opens.
  page.setDefaultNavigationTimeout(180_000);
  const take = async (name, { crop, root = "body", marks = {}, pointAt }) => {
    await tidy(page);
    if (pointAt) await page.locator(pointAt).first().hover();
    // A preview shows the page itself, not a hint that happens to be open on it.
    await page.locator(".dg-coach").evaluateAll((hints) => {
      for (const hint of hints) hint.style.visibility = "hidden";
    });
    await page.waitForTimeout(250);
    await untilStill(page);
    const pieces = await page.evaluate(
      ([source, area, selector]) => new Function(`return ${source}`)()(area, selector),
      [flatten.toString(), crop, root],
    );
    const crops = await cropScreen(page, CROPS[name] ?? {}, { crop, root, pieces });
    if (shots) {
      const [x, y, w, h] = crop;
      fs.writeFileSync(path.join(shots, `${name}-${theme}.json`), JSON.stringify(crops));
      await page.screenshot({
        path: path.join(shots, `${name}-${theme}.png`),
        clip: { x, y, width: w, height: Math.min(h, page.viewportSize().height - y) },
      });
    }
    const [x, y, w, h] = crop;
    const offset = ([left, top, ...rest]) => [left - x, top - y, ...rest];
    pictures[name] = {
      width: w,
      height: h,
      marks: Object.fromEntries(
        Object.entries(marks).map(([mark, box]) => [mark, offset(box).map(Math.round)]),
      ),
      crops,
      pieces,
    };
  };
  try {
    await run({ page, origin, take });
  } catch (error) {
    if (shots) {
      await page.screenshot({ path: path.join(shots, `failed-${scene.name}-${theme}.png`) });
    }
    throw error;
  } finally {
    await context.close();
  }
  return pictures;
}

const browser = await chromium.launch(BROWSER);
try {
  const session = await signIn(browser, origin);
  const [light, dark] = await Promise.all(
    THEMES.map((theme) => captureTheme(browser, session, theme)),
  );
  if (only) {
    await browser.close();
    process.exit();
  }
  const crops = Object.fromEntries(
    Object.entries(light).map(([name, { crops: found }]) => [name, found]),
  );
  for (const picture of [...Object.values(light), ...Object.values(dark)]) delete picture.crops;
  const { css, pictures } = compose(light, dark, prefix);
  fs.mkdirSync(OUTPUT, { recursive: true });
  const save = async (file, content, parser) =>
    fs.writeFileSync(
      path.join(OUTPUT, file),
      await prettier.format(content, { parser, printWidth: 100 }),
    );
  await save("pictures.json", JSON.stringify(pictures), "json");
  await save("pictures.css", css, "css");
  await save("crops.json", JSON.stringify(crops), "json");
  console.log(`Wrote the pictures to ${path.relative(process.cwd(), OUTPUT)}`);
} catch (error) {
  console.error(`\n${error.message}\nThe pictures were left as they were.`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
