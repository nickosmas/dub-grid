import { describe, expect, it } from "vitest";

import { ARROW_HEIGHT, cardOutlinePath } from "@/components/ui/card-surface";

const points = (path: string) =>
  [...path.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));

describe("ui/card-surface cardOutlinePath", () => {
  it("is one closed outline, a plain rounded card when there is no pointer", () => {
    const path = cardOutlinePath({ width: 300, height: 120, radius: 8, pointer: null });
    expect(path.startsWith("M")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
    expect(path.match(/M/g)).toHaveLength(1);
    expect(path).not.toContain("Q");
    expect(path.match(/A/g)).toHaveLength(4);
  });

  it("draws the line half a pixel in, where a 1px border sits", () => {
    const path = cardOutlinePath({ width: 300, height: 120, radius: 8, pointer: null });
    expect(path.startsWith("M8 0.5")).toBe(true);
    expect(path).toContain("L292 0.5A7.5 7.5 0 0 1 299.5 8");
    expect(path).toContain("L299.5 112A7.5 7.5 0 0 1 292 119.5");
  });

  it.each([
    ["bottom", { min: 0.5 - ARROW_HEIGHT, axis: "y" }],
    ["top", { max: 119.5 + ARROW_HEIGHT, axis: "y" }],
    ["right", { min: 0.5 - ARROW_HEIGHT, axis: "x" }],
    ["left", { max: 299.5 + ARROW_HEIGHT, axis: "x" }],
  ] as const)("puts the pointer's tip outside the edge facing the anchor (%s)", (side, tip) => {
    const center = side === "left" || side === "right" ? 60 : 150;
    const path = cardOutlinePath({
      width: 300,
      height: 120,
      radius: 8,
      pointer: { side, center },
    });
    // The tip is the control point of the middle of the pointer's three curves.
    const tipCurve = path.split("Q")[2]!;
    const [x, y] = points(tipCurve);
    const value = tip.axis === "x" ? x! : y!;
    if ("min" in tip) expect(value).toBeCloseTo(tip.min);
    if ("max" in tip) expect(value).toBeCloseTo(tip.max);
    expect(tip.axis === "x" ? y : x).toBeCloseTo(center);
  });

  it("keeps the pointer clear of the rounded corners", () => {
    const path = cardOutlinePath({
      width: 300,
      height: 120,
      radius: 8,
      pointer: { side: "bottom", center: 2 },
    });
    const [tipX] = points(path.split("Q")[2]!);
    expect(tipX).toBeGreaterThanOrEqual(8 + 9);
  });

  it("narrows the pointer on a short edge and leaves it off one too short for it", () => {
    const short = cardOutlinePath({
      width: 120,
      height: 30,
      radius: 6,
      pointer: { side: "right", center: 15 },
    });
    expect(short.match(/Q/g)).toHaveLength(3);
    const tooShort = cardOutlinePath({
      width: 120,
      height: 20,
      radius: 6,
      pointer: { side: "right", center: 10 },
    });
    expect(tooShort).not.toContain("Q");
  });
});
