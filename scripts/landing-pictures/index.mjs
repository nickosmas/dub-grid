// Refreshes the app screens on the landing page. How it works and when to run
// it: apps/web/src/components/landing/captures/README.md
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";

import { compose } from "./compose.mjs";
import { capturePhones } from "./phones/capture.mjs";
import { captureWeb } from "./web/capture.mjs";
import { BROWSER } from "./shared.mjs";
import { SCENES } from "./web/scenes.mjs";

const OUTPUT = path.resolve(import.meta.dirname, "../../apps/web/src/components/landing/captures");
// Kept between runs, so --only can reuse the other pictures.
const WORK = path.join(os.tmpdir(), "dubgrid-landing-pictures");
const CHOICES = [...Object.keys(SCENES), "phones"];

const { values } = parseArgs({ options: { only: { type: "string", multiple: true } } });
const only = (values.only ?? []).flatMap((names) => names.split(","));
const unknown = only.filter((name) => !CHOICES.includes(name));
if (unknown.length) {
  console.error(`No picture is named ${unknown.join(", ")}. Choose from ${CHOICES.join(", ")}.`);
  process.exit(1);
}

const origin = `http://calmhaven.localhost:${process.env.PORT || 3000}`;
const webOnly = only.filter((name) => name !== "phones");

fs.mkdirSync(WORK, { recursive: true });
const browser = await chromium.launch(BROWSER);
try {
  console.log(`Capturing in ${WORK}`);
  if (!only.length || only.includes("phones")) await capturePhones(browser, WORK);
  if (!only.length || webOnly.length) {
    await captureWeb(browser, { origin, workDirectory: WORK, only: webOnly });
  }
  compose(WORK, OUTPUT);
  console.log(`Wrote the pictures to ${path.relative(process.cwd(), OUTPUT)}`);
} catch (error) {
  console.error(`\n${error.message}\nThe landing page's pictures were left as they were.`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
