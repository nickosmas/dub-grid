import { describe, expect, it } from "vitest";
import { applyRangeDisabledHint, clearDisabledHint, outOfRangeDayHint } from "./date-picker-hints";

describe("outOfRangeDayHint", () => {
  it("allows a day inside the bounds, or with none", () => {
    expect(outOfRangeDayHint("2026-12-10", "2026-12-01", "2026-12-31")).toBeNull();
    expect(outOfRangeDayHint("2026-12-10", null, null)).toBeNull();
    expect(outOfRangeDayHint("2026-12-01", "2026-12-01", "2026-12-01")).toBeNull();
  });

  it("names the first or last allowed date", () => {
    expect(outOfRangeDayHint("2026-11-30", "2026-12-01", null)).toBe(
      "Can't pick a date before Dec 1, 2026",
    );
    expect(outOfRangeDayHint("2027-01-01", null, "2026-12-31")).toBe(
      "Can't pick a date after Dec 31, 2026",
    );
  });
});

describe("clearDisabledHint", () => {
  it("is null when there is something to clear", () => {
    expect(clearDisabledHint({ allowClear: true, hasSelection: true, range: false })).toBeNull();
  });

  it("says a required date can't be emptied", () => {
    expect(clearDisabledHint({ allowClear: false, hasSelection: true, range: false })).toBe(
      "A date is required here",
    );
    expect(clearDisabledHint({ allowClear: false, hasSelection: false, range: true })).toBe(
      "These dates can't be left empty",
    );
  });

  it("says when nothing is picked", () => {
    expect(clearDisabledHint({ allowClear: true, hasSelection: false, range: false })).toBe(
      "No date to clear",
    );
    expect(clearDisabledHint({ allowClear: true, hasSelection: false, range: true })).toBe(
      "No dates to clear",
    );
  });
});

describe("applyRangeDisabledHint", () => {
  it("asks for the dates still missing", () => {
    expect(applyRangeDisabledHint({ hasStart: false, hasEnd: false, changed: true })).toBe(
      "Pick both dates",
    );
    expect(applyRangeDisabledHint({ hasStart: true, hasEnd: false, changed: true })).toBe(
      "Pick an end date",
    );
  });

  it("says an unchanged range is already applied", () => {
    expect(applyRangeDisabledHint({ hasStart: true, hasEnd: true, changed: false })).toBe(
      "These dates are already applied",
    );
  });

  it("is null for a new, complete range", () => {
    expect(applyRangeDisabledHint({ hasStart: true, hasEnd: true, changed: true })).toBeNull();
  });
});
