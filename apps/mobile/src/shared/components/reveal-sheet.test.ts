import { describe, expect, it } from "vitest";
import { revealProgress, revealSheetDetents } from "./reveal-sheet";
import { IOS_GRABBER_SPACE } from "./sheet-open-size";

const detents = (sizes: { header: number; body: number; footer: number }) =>
  revealSheetDetents({ sizes, topInset: 60, bottomInset: 34, windowHeight: 850 });
const rest = IOS_GRABBER_SPACE + 200 + 80;

describe("revealSheetDetents", () => {
  it("rests at its header and footer, and opens to all of a short body", () => {
    expect(detents({ header: 200, body: 150, footer: 80 })).toEqual({
      snapPoints: [rest, rest + 150],
      bodyHeight: 150,
      rise: 150,
    });
  });

  it("opens a long body to full height, scrolling in the room that leaves", () => {
    const { snapPoints, bodyHeight } = detents({ header: 200, body: 3000, footer: 80 });
    expect(snapPoints).toEqual([rest, "full"]);
    expect(bodyHeight).toBeGreaterThan(200);
    expect(rest + bodyHeight).toBeLessThan(850 - 60 - 34);
  });

  it("has nothing to pull up to without a body", () => {
    expect(detents({ header: 200, body: 0, footer: 80 }).snapPoints).toEqual([rest]);
  });

  it("goes straight to full when the header leaves no lower rest", () => {
    expect(detents({ header: 900, body: 150, footer: 80 }).snapPoints).toEqual(["full"]);
  });
});

describe("revealProgress", () => {
  it("turns all the way once it has risen as far as the detents allow", () => {
    const { rise } = detents({ header: 200, body: 3000, footer: 80 });
    // The room at full height counts the home indicator's strip; the rise doesn't.
    expect(rise).toBe(850 - 60 - 10 - 34 - rest);
    expect(revealProgress({ pulled: rise, rise })).toBe(1);
    expect(revealProgress({ pulled: rise - 4, rise })).toBe(1);
    expect(revealProgress({ pulled: rise + 20, rise })).toBe(1);
  });

  it("is at rest at nothing, and halfway at half", () => {
    expect(revealProgress({ pulled: 0, rise: 300 })).toBe(0);
    expect(revealProgress({ pulled: -3, rise: 300 })).toBe(0);
    expect(revealProgress({ pulled: 147, rise: 300 })).toBeCloseTo(0.5, 2);
  });

  it("has no turn with nothing to pull up to", () => {
    expect(revealProgress({ pulled: 40, rise: 0 })).toBe(0);
  });
});
