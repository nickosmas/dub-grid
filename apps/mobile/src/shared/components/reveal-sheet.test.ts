import { describe, expect, it } from "vitest";
import { revealSheetDetents } from "./reveal-sheet";
import { IOS_GRABBER_SPACE } from "./sheet-open-size";

const detents = (sizes: { header: number; body: number; footer: number }) =>
  revealSheetDetents({ sizes, topInset: 60, bottomInset: 34, windowHeight: 850 });
const rest = IOS_GRABBER_SPACE + 200 + 80;

describe("revealSheetDetents", () => {
  it("rests at its header and footer, and opens to all of a short body", () => {
    expect(detents({ header: 200, body: 150, footer: 80 })).toEqual({
      snapPoints: [rest, rest + 150],
      bodyHeight: 150,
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
