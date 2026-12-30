import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const globals = read("src/app/globals.css");
const css = globals + read("src/app/app-ui.css");
const darkStart = globals.indexOf("\n.dark {");
const lightTokens = globals.slice(0, darkStart);
const darkTokens = globals.slice(darkStart, globals.indexOf("\n}", darkStart));

const token = (name: string, dark: boolean) => {
  const find = (source: string) =>
    source.match(new RegExp(`--dg-color-${name}: (#[0-9a-f]{6});`))?.[1];
  const hex = (dark ? find(darkTokens) : undefined) ?? find(lightTokens);
  if (!hex) throw new Error(`No color for ${name}`);
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
};
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const FADED = Number(globals.match(/--dg-btn-faded-fill: (\d+)%/)?.[1]) / 100;
const FILLED = [
  ["dg-btn-primary", "brand", "on-brand-text"],
  ["dg-btn-danger-filled", "danger-solid", "text-inverse"],
  ["dg-btn-success", "success-solid", "on-success-text"],
  ["dg-btn-warning-filled", "warning", "on-warning-text"],
] as const;

describe.each(FILLED)("a %s that can't be pressed", (name, fill, label) => {
  it("fades its fill and never its label", () => {
    const rule = css
      .match(
        new RegExp(`\\.${name}:disabled,\\s*\\.${name}\\[aria-disabled="true"\\] \\{([^}]*)\\}`),
      )?.[1]
      ?.replace(/\s+/g, " ");
    expect(rule).toContain("opacity: 1;");
    expect(rule).toContain(`var(--dg-color-${fill}) var(--dg-btn-faded-fill), transparent`);
  });

  it.each([
    ["light", false],
    ["dark", true],
  ])("reads, in %s", (_theme, dark) => {
    const solid = token(fill, dark);
    for (const ground of ["bg", "surface"]) {
      const under = token(ground, dark);
      const faded = solid.map((v, i) => v * FADED + under[i]! * (1 - FADED));
      expect(ratio(token(label, dark), faded)).toBeGreaterThanOrEqual(3);
      expect(ratio(faded, under)).toBeGreaterThanOrEqual(1.5);
      expect(ratio(faded, solid)).toBeGreaterThanOrEqual(1.2);
    }
  });
});
