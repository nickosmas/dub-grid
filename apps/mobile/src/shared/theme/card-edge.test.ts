import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const cwd = process.cwd();
const nested = path.resolve(cwd, "apps/mobile");
const sourceRoot = path.join(existsSync(nested) ? nested : cwd, "src");

const files = readdirSync(sourceRoot, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file),
);

/** The innermost style objects that draw a white card. */
function whiteCards(source: string): string[] {
  const flat = source.replace(/shadowOffset: \{[^{}]*\}/g, "shadowOffset: drawn");
  return (flat.match(/\{[^{}]*\}/g) ?? []).filter(
    (style) =>
      /backgroundColor:[^,]*mobileColors\.surface\b/.test(style) &&
      /borderRadius:[^,]*(mobileRadii\.card|HERO_CARD_RADIUS)\b/.test(style),
  );
}

describe("white cards on the white page", () => {
  it("each carry a shadow, the only thing that draws their edge in light mode", () => {
    const cards = files.flatMap((file) =>
      whiteCards(readFileSync(path.join(sourceRoot, file), "utf8")).map((style) => ({
        file,
        style,
      })),
    );
    expect(cards.length).toBeGreaterThan(10);

    const bare = cards.filter(({ style }) => !/mobileElevation\(|shadowOffset: drawn/.test(style));
    expect(bare).toEqual([]);
  });
});
