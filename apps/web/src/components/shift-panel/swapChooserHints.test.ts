import { describe, expect, it } from "vitest";

import { swapDayHint, swapWeekArrowHint } from "./swapChooserHints";

describe("swapWeekArrowHint", () => {
  it("says why an arrow has nowhere to go", () => {
    expect(swapWeekArrowHint(-1, "2026-12-20", null, null)).toBe(
      "No earlier week has a teammate to swap with",
    );
    expect(swapWeekArrowHint(1, "2026-12-20", null, null)).toBe(
      "No later week has a teammate to swap with",
    );
  });

  it("names the neighboring week plainly", () => {
    expect(swapWeekArrowHint(-1, "2026-12-20", "2026-12-13", "Dec 13 - 19")).toBe("Previous week");
    expect(swapWeekArrowHint(1, "2026-12-20", "2026-12-27", "Dec 27 - Jan 2")).toBe("Next week");
  });

  it("names where it lands when it skips weeks", () => {
    expect(swapWeekArrowHint(1, "2026-12-20", "2027-01-10", "Jan 10 - 16")).toBe(
      "Next week with a swap: Jan 10 - 16",
    );
    expect(swapWeekArrowHint(-1, "2027-03-14", "2027-02-28", "Feb 28 - Mar 6")).toBe(
      "Previous week with a swap: Feb 28 - Mar 6",
    );
  });
});

describe("swapDayHint", () => {
  it("says a past day has passed", () => {
    expect(swapDayHint("2026-12-18", "2026-12-19", 3, "Fri, Dec 18")).toBe("This day has passed");
  });

  it("counts the teammates who can swap", () => {
    expect(swapDayHint("2026-12-19", "2026-12-19", 0, "Sat, Dec 19")).toBe(
      "Nobody can swap with you on Sat, Dec 19",
    );
    expect(swapDayHint("2026-12-21", "2026-12-19", 1, "Mon, Dec 21")).toBe(
      "1 teammate can swap with you on Mon, Dec 21",
    );
    expect(swapDayHint("2026-12-21", "2026-12-19", 4, "Mon, Dec 21")).toBe(
      "4 teammates can swap with you on Mon, Dec 21",
    );
  });
});
