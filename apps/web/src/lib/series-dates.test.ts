import { describe, expect, it } from "vitest";
import { describeSeriesCut, generateSeriesDates, seriesScopeRange } from "./series-dates";

describe("describeSeriesCut", () => {
  function cut(endDate: string | null, maxOccurrences: number | null, days: number[]) {
    const total = generateSeriesDates("weekly", days, "2026-08-03", endDate, maxOccurrences).length;
    return describeSeriesCut({ total, endDate, maxOccurrences, noun: "shift" });
  }

  it("says nothing about a series that holds what was asked for", () => {
    expect(cut(null, null, [1])).toBeNull();
    expect(cut(null, 5, [1])).toBeNull();
    expect(cut("2026-12-31", null, [1, 2, 3, 4, 5])).toBeNull();
  });

  it("names the most shifts a series can hold", () => {
    expect(cut("2028-01-01", null, [1, 2, 3, 4, 5])).toBe(
      "A series can hold 183 shifts, so this one stops there.",
    );
  });

  it("names the 7 months a count can't run past", () => {
    expect(cut(null, 100, [1])).toBe(
      "A series with no end date runs 7 months, so this one stops there.",
    );
  });
});

describe("seriesScopeRange", () => {
  it("reaches back, forward or across the whole series from the occurrence's date, from today on", () => {
    expect(seriesScopeRange("previous", "2026-08-10", "2026-08-03")).toEqual({
      fromDate: "2026-08-03",
      toDate: "2026-08-10",
    });
    expect(seriesScopeRange("following", "2026-08-10", "2026-08-03")).toEqual({
      fromDate: "2026-08-10",
    });
    expect(seriesScopeRange("all", "2026-08-10", "2026-08-03")).toEqual({
      fromDate: "2026-08-03",
    });
  });

  it("never starts before today", () => {
    expect(seriesScopeRange("following", "2026-08-01", "2026-08-03")).toEqual({
      fromDate: "2026-08-03",
    });
  });
});
