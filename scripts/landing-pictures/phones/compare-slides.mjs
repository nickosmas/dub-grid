// Checks the app's first run slides against the app. A slide draws the app's
// own cards, but where they stand is written by hand, so a page that changed
// can leave its slide behind. This draws each slide and the real page with the
// same sample data and compares every word and symbol.
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium } from "@playwright/test";

import { BROWSER } from "../shared.mjs";
import { servePhones } from "./server.mjs";

const DEVICES = {
  phone: { width: 402, height: 874 },
  duo: { width: 951, height: 669 },
};
/** The open Duo's side column, whose buttons iOS draws. */
const SIDE_COLUMN = 84;
const DUO_LIST_WIDTH = 360;
/** How far a word may stand from its place, in points, for the frame's rounding. */
const NEAR = 1.5;

/**
 * What each slide shows, and where the comparing starts: iOS draws the bars
 * above a page, so everything is measured from the first thing both draw, on
 * the open Duo in each half. `native` is what iOS draws in the app, `dealt`
 * what the app words anew at each visit, `foot` what stands on the screen's foot
 * and is measured from there, and `press` opens the page in the app.
 */
const SLIDES = {
  home: {
    start: { phone: ["This week"], duo: ["This week", "On duty"] },
    dealt: /^(Good|Hello|Morning|Afternoon|Evening|Happy)\b/,
  },
  shift: {
    start: { phone: ["On duty"], duo: ["This week", "On duty"] },
    native: /^(Shift|chevron\.backward)$/,
    dealt: /^(Good|Hello|Morning|Afternoon|Evening|Happy)\b/,
    press: { duo: "On duty" },
  },
  requests: {
    start: { phone: ["Needs you"], duo: ["Needs you", "Chloe Park"] },
    native: /^Requests$/,
    foot: /^(Past requests|clock\.arrow\.circlepath|chevron\.forward|Decline|Accept)$/,
  },
};

/** Every word and symbol on the page, at the size its screen draws it. */
function readScreen() {
  const root = document.getElementById("shown");
  // A slide is a screen set back to fit its frame; the app's page is the screen itself.
  const framed = [...root.querySelectorAll("*")].find((element) =>
    getComputedStyle(element).transform.startsWith("matrix(0."),
  );
  const screen = (framed ?? root).getBoundingClientRect();
  const scale = screen.width / (framed ?? root).offsetWidth;
  const items = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const isText = node.nodeType === Node.TEXT_NODE;
    const symbol = !isText && node.dataset.symbol;
    const words = isText && node.data.trim();
    if (!symbol && !words) continue;
    const element = isText ? node.parentElement : node;
    if (element.closest("[data-testid^=preview-status-bar]")) continue;
    const style = getComputedStyle(element);
    let box;
    if (isText) {
      const range = document.createRange();
      range.selectNodeContents(node);
      box = range.getBoundingClientRect();
    } else {
      box = element.getBoundingClientRect();
    }
    if (!box.width || style.visibility === "hidden") continue;
    let hidden = false;
    for (let up = element; up !== root; up = up.parentElement) {
      hidden ||= getComputedStyle(up).opacity === "0";
    }
    if (hidden) continue;
    items.push({
      what: symbol || words,
      x: (box.x - screen.x) / scale,
      y: (box.y - screen.y) / scale,
      width: box.width / scale,
      looks: symbol
        ? style.color
        : [style.fontSize, style.fontWeight, style.fontFamily, style.color].join(" "),
    });
  }
  return items;
}

async function open(browser, address, { slide, side, device, theme }) {
  const context = await browser.newContext({
    viewport: DEVICES[device],
    timezoneId: "America/Los_Angeles",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://landing.example.com/**", (route) => route.abort());
  await page.clock.setFixedTime(new Date("2027-01-12T17:41:00Z"));
  await page.goto(`${address}slides.html?${new URLSearchParams({ slide, side, device, theme })}`);
  await page
    .waitForFunction(() => document.getElementById("shown")?.innerText.length > 40, null, {
      timeout: 45_000,
    })
    .catch(() => {
      throw new Error(`The ${slide} ${side} didn't render on the ${device}. ${errors[0] ?? ""}`);
    });
  const press = side === "app" && SLIDES[slide].press?.[device];
  if (press) await page.getByText(press).click();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return page;
}

/** The items from a start on, measured from it. */
function measuredFrom(items, start, where, foot) {
  const first = items.find((item) => item.what.toLowerCase() === start.toLowerCase());
  if (!first) throw new Error(`${where} doesn't show "${start}".`);
  return items.map((item) => ({
    ...item,
    x: item.x - first.x,
    y: foot?.test(item.what) ? item.y : item.y - first.y,
  }));
}

function differences(slide, app, { native, dealt }, name) {
  const left = [...app];
  const wrong = [];
  for (const item of slide) {
    if (native?.test(item.what) || dealt?.test(item.what)) continue;
    const same = left.filter((other) => other.what === item.what);
    if (!same.length) {
      wrong.push(`${name}: the slide shows "${item.what}", and the app doesn't.`);
      continue;
    }
    const far = (other) => Math.hypot(other.x - item.x, other.y - item.y);
    const match = same.reduce((best, other) => (far(other) < far(best) ? other : best));
    left.splice(left.indexOf(match), 1);
    if (far(match) > NEAR || Math.abs(match.width - item.width) > NEAR) {
      const by = `${(item.x - match.x).toFixed(1)}, ${(item.y - match.y).toFixed(1)}`;
      wrong.push(`${name}: "${item.what}" stands ${by} points from its place in the app.`);
    }
    if (match.looks !== item.looks) {
      wrong.push(
        `${name}: "${item.what}" is ${item.looks} on the slide, ${match.looks} in the app.`,
      );
    }
  }
  // The slide's foot may end before the app's page does.
  const foot = Math.max(...slide.map((item) => item.y));
  for (const item of left) {
    if (item.y > foot || dealt?.test(item.what) || native?.test(item.what)) continue;
    wrong.push(`${name}: the app shows "${item.what}", and the slide doesn't.`);
  }
  return wrong;
}

/** The page in halves on the open Duo, the side column left out, or whole on a phone. */
function halvesOf(items, device) {
  if (device === "phone") return [items];
  const { width } = DEVICES.duo;
  return [
    items.filter((item) => item.x < DUO_LIST_WIDTH),
    items.filter((item) => item.x >= DUO_LIST_WIDTH && item.x < width - SIDE_COLUMN),
  ];
}

async function compare(browser, address, folder, { slide, device, theme }) {
  const name = `${slide} on the ${device}, ${theme}`;
  const [shown, app] = await Promise.all(
    ["slide", "app"].map(async (side) => {
      const page = await open(browser, address, { slide, side, device, theme });
      await page.screenshot({ path: path.join(folder, `${device}-${slide}-${theme}-${side}.png`) });
      const items = await page.evaluate(readScreen);
      await page.context().close();
      return halvesOf(items, device);
    }),
  );
  const rules = SLIDES[slide];
  return rules.start[device].flatMap((start, half) =>
    differences(
      measuredFrom(shown[half], start, `The slide of ${name}`, rules.foot),
      measuredFrom(app[half], start, `The app's page of ${name}`, rules.foot),
      rules,
      name,
    ),
  );
}

/** Compares each slide with the app on a phone and the open iPhone Duo, in both themes. */
async function compareSlides(browser, workDirectory) {
  const folder = path.join(workDirectory, "slides");
  await mkdir(folder, { recursive: true });
  const server = await servePhones(workDirectory);
  const slides = Object.keys(SLIDES);
  try {
    const wrong = [];
    // One device at a time: the first also bundles the app's packages.
    for (const theme of ["light", "dark"]) {
      for (const device of Object.keys(DEVICES)) {
        const found = await Promise.all(
          slides.map((slide) => compare(browser, server.url, folder, { slide, device, theme })),
        );
        wrong.push(...found.flat());
      }
    }
    return { folder, wrong };
  } finally {
    await server.close();
  }
}

const workDirectory = process.argv[2] ?? path.join(tmpdir(), "dubgrid-first-run-slides");
const browser = await chromium.launch(BROWSER);
try {
  const { folder, wrong } = await compareSlides(browser, workDirectory);
  if (wrong.length) {
    console.error(`The first run's slides no longer match the app:\n\n${wrong.join("\n")}\n`);
    console.error(`Fix them in apps/mobile/src/features/onboarding/components/previews.`);
    console.error(`Each slide and its page are in ${folder}`);
    process.exitCode = 1;
  } else {
    console.log("The first run's slides match the app.");
  }
} finally {
  await browser.close();
}
