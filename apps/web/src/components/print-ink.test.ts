import { describe, expect, it } from "vitest";

import { printInkOn } from "./print-ink";

describe("printInkOn", () => {
  it("keeps an ink that already reads", () => {
    expect(printInkOn("#035963", "#A5F3FC")).toBe("#035963");
    expect(printInkOn("#171717", "transparent")).toBe("#171717");
  });

  it("darkens a faint ink on a light fill, and lightens one on a dark fill", () => {
    expect(printInkOn("#FDE68A", "#FFFFFF")).toMatch(/^rgb\((\d{1,2}|1[0-4]\d), /);
    expect(printInkOn("#1E3A8A", "#172554")).toMatch(/^rgb\((1[3-9]\d|2\d\d), /);
  });

  it("reads on both stripes of an absence", () => {
    const stripes = "repeating-linear-gradient(135deg, #FFFFFF 0 4px, #9CA3AF 4px 8px)";
    expect(printInkOn("#6B7280", "#FFFFFF")).toBe("#6B7280");
    expect(printInkOn("#6B7280", stripes)).not.toBe("#6B7280");
  });

  it("falls back to the page's own ink for a color it can't read", () => {
    expect(printInkOn("", "#FFFFFF")).toBe("#262626");
  });
});
