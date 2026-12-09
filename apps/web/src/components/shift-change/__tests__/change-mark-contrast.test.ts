import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");
const appCss = readFileSync(join(__dirname, "../../../app/app-ui.css"), "utf8");

function tokens(block: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const match of block.matchAll(/--dg-color-([\w-]+):\s*(#[0-9a-f]{6});/gi)) {
    values[match[1]] ??= match[2];
  }
  return values;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const darkStart = css.indexOf("--dg-color-brand-bg: #152238");
const markStart = appCss.indexOf("--dg-color-change-after-bg");
const markDark = appCss.indexOf(".dark {", markStart);
const light = { ...tokens(css.slice(0, darkStart)), ...tokens(appCss.slice(markStart, markDark)) };
const dark = {
  ...tokens(css.slice(css.lastIndexOf("{", darkStart))),
  ...tokens(appCss.slice(markDark, appCss.indexOf("}", markDark))),
};

describe("the After mark in Before and After", () => {
  it.each([
    ["light", light, 1.1],
    ["dark", dark, 1.2],
  ] as const)("stays visible on the card in %s, with AA text", (_theme, theme, fill) => {
    expect(contrast(theme["change-after-bg"], theme.surface)).toBeGreaterThanOrEqual(fill);
    expect(contrast(theme["change-after-text"], theme["change-after-bg"])).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});
