// Refreshes the app screens in Learn DubGrid. How it works and when to run it:
// apps/web/src/features/guides/pictures/README.md
import fs from "node:fs";
import path from "node:path";

import { chromium } from "@playwright/test";
import * as prettier from "prettier";

import { openScene, signIn, tidy } from "../landing-pictures/web/session.mjs";
import { compose } from "./compose.mjs";
import { flatten } from "./flatten.mjs";
import { SCREENS } from "./screens.mjs";

const OUTPUT = path.resolve(import.meta.dirname, "../../apps/web/src/features/guides/pictures");
const [flag, folder] = process.argv.slice(2);
const shots = flag === "--shots" ? folder : null;
const THEMES = ["light", "dark"];
const origin = `http://calmhaven.localhost:${process.env.PORT || 3000}`;

async function captureTheme(browser, session, theme) {
  const pictures = {};
  for (const { scene, size, run } of Object.values(SCREENS)) {
    const [width, height] = size;
    const { context, page } = await openScene(browser, {
      theme,
      width,
      height,
      session,
      scene: scene(),
    });
    page.setDefaultTimeout(20_000);
    const take = async (name, { crop, root = "body", marks = {} }) => {
      await tidy(page);
      await page.waitForTimeout(250);
      const pieces = await page.evaluate(
        ([source, area, selector]) => new Function(`return ${source}`)()(area, selector),
        [flatten.toString(), crop, root],
      );
      if (shots) {
        const [x, y, w, h] = crop;
        await page.screenshot({
          path: path.join(shots, `${name}-${theme}.png`),
          clip: { x, y, width: w, height: Math.min(h, height - y) },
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
        pieces,
      };
    };
    try {
      await run({ page, origin, take });
    } catch (error) {
      if (shots) {
        await page.screenshot({ path: path.join(shots, `failed-${theme}.png`) });
      }
      throw error;
    } finally {
      await context.close();
    }
  }
  return pictures;
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  const session = await signIn(browser, origin);
  const [light, dark] = await Promise.all(
    THEMES.map((theme) => captureTheme(browser, session, theme)),
  );
  const { css, pictures } = compose(light, dark);
  const save = async (file, content, parser) =>
    fs.writeFileSync(
      path.join(OUTPUT, file),
      await prettier.format(content, { parser, printWidth: 100 }),
    );
  await save("pictures.json", JSON.stringify(pictures), "json");
  await save("pictures.css", css, "css");
  console.log(`Wrote the pictures to ${path.relative(process.cwd(), OUTPUT)}`);
} catch (error) {
  console.error(`\n${error.message}\nThe guides' pictures were left as they were.`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
