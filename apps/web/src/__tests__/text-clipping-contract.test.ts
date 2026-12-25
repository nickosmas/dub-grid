// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.resolve(__dirname, "..");
const files = (readdirSync(src, { recursive: true }) as string[]).filter(
  (file) => /\.(tsx?|css)$/.test(file) && !/\.test\.|__tests__|^emails|captures/.test(file),
);

const ELLIPSIS = /(?:textOverflow|text-overflow): *"?ellipsis/;
const CUTS_BOTH_WAYS = /overflow: *"?hidden/;
const PADDED = /\bpadding/;
const FULL_HEIGHT = /\n\s*height:/;
/** `clip` keeps a flex item at its content's width, where `hidden` let it shrink. */
const SHRINKS = /min-?(?:w|W)idth|min-inline-size/;

describe("text that truncates", () => {
  // `overflow: hidden` cuts a "g" or an accent wherever the line height, often
  // inherited from a button or a cell, is less than the 1.21em Inter needs.
  it("clips sideways only unless its own padding or height leaves room", () => {
    const violations = files.flatMap((file) =>
      [...readFileSync(path.join(src, file), "utf8").matchAll(/\{[^{}]*\}/g)]
        .map(([block]) => block)
        .filter((block) => ELLIPSIS.test(block))
        .filter((block) =>
          CUTS_BOTH_WAYS.test(block)
            ? !PADDED.test(block) && !FULL_HEIGHT.test(block)
            : /overflow-?[xX]: *"?clip/.test(block) && !SHRINKS.test(block),
        )
        .map((block) => `${file}: ${block.replace(/\s+/g, " ")}`),
    );
    expect(violations).toEqual([]);
  });

  it("clips the shared labels sideways only, since their controls set the line height", () => {
    const css = ["app/app-ui.css", "app/globals.css"]
      .map((file) => readFileSync(path.join(src, file), "utf8"))
      .join("\n");
    for (const label of ["dg-span-tab-label", "dg-pill-action-label", "dg-menu-item-label"]) {
      const rule = css.match(new RegExp(`\\n\\.${label} \\{([^}]*)\\}`))?.[1];
      expect(rule, label).toContain("overflow-x: clip");
      expect(rule, label).not.toMatch(CUTS_BOTH_WAYS);
    }
  });
});
