import { describe, expect, it } from "vitest";
import { daysAgo, timeOf } from "./labels";
import { chartTop } from "./PortalFigures";

describe("daysAgo", () => {
  const now = new Date(2026, 11, 27, 9);
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();

  it("counts calendar days, not 24-hour spans", () => {
    expect(daysAgo(at(27, 1), now)).toBe("Today");
    expect(daysAgo(at(26, 23), now)).toBe("Yesterday");
    expect(daysAgo(at(20, 23), now)).toBe("7 days ago");
    expect(daysAgo(null, now)).toBe("Never");
  });

  it("gives nothing to sort by when there is no date", () => {
    expect(timeOf(null)).toBeNull();
    expect(timeOf("1970-01-01T00:00:01Z")).toBe(1000);
  });
});

describe("chartTop", () => {
  it("ends the scale on a round number that holds every bar", () => {
    expect(chartTop([])).toBe(4);
    expect(chartTop([1, 3])).toBe(4);
    expect(chartTop([7])).toBe(8);
    expect(chartTop([41, 12])).toBe(50);
    expect(chartTop([100])).toBe(100);
    expect(chartTop([1250])).toBe(2000);
  });
});
