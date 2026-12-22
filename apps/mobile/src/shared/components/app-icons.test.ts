import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_ICONS, appIconSymbol, type AppIconName } from "./app-icons";

const MATERIAL_CODEPOINTS: Record<string, number> = JSON.parse(
  readFileSync("node_modules/expo-symbols/src/android/symbols.json", "utf8"),
);

// Everything Apple shipped before SF Symbols 5, which needs iOS 17.
const SYMBOLS_ON_OLDEST_IOS = new Set(
  readFileSync(
    "node_modules/expo-symbols/node_modules/sf-symbols-typescript/dist/index.d.ts",
    "utf8",
  )
    .split("export type SFSymbols5_0")[0]!
    .match(/(?<=')[a-z0-9.]+(?=')/g),
);

const names = Object.keys(APP_ICONS) as AppIconName[];

describe("app icons", () => {
  // A wrong code draws another icon, or an empty box, with no error.
  it("draws each Material Symbol by its own code", () => {
    const wrong = names.filter(
      (name) => MATERIAL_CODEPOINTS[APP_ICONS[name].android] !== APP_ICONS[name].codepoint,
    );
    expect(wrong).toEqual([]);
  });

  // The app runs on iOS 16.4, where a newer symbol is an empty space.
  it("uses only symbols the oldest supported iOS has", () => {
    const newer = names
      .flatMap((name) => [appIconSymbol(name).ios, appIconSymbol(name).iosFilled])
      .filter((symbol) => symbol != null && !SYMBOLS_ON_OLDEST_IOS.has(symbol));
    expect(newer).toEqual([]);
  });

  it("gives one glyph one meaning", () => {
    expect(new Set(names.map((name) => APP_ICONS[name].ios)).size).toBe(names.length);
    expect(new Set(names.map((name) => APP_ICONS[name].android)).size).toBe(names.length);
  });

  it("fills only with the same symbol, solid", () => {
    const other = names.filter((name) => {
      const { ios, iosFilled } = appIconSymbol(name);
      return iosFilled != null && iosFilled !== `${ios}.fill`;
    });
    expect(other).toEqual([]);
  });

  it("keeps every symbol's own proportions", () => {
    const odd = names.filter((name) => APP_ICONS[name].extent < 1 || APP_ICONS[name].extent > 1.7);
    expect(odd).toEqual([]);
  });
});
