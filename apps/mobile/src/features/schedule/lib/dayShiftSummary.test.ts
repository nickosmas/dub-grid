import type { MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { formatDayShiftSummary, formatShiftHours } from "./dayShiftSummary";

const shift = (startTime: string | null, endTime: string | null) =>
  ({ startTime, endTime }) as unknown as MobileScheduleEntrySegment;

describe("formatDayShiftSummary", () => {
  it("spans the day and adds up the hours, leaving out the break", () => {
    expect(
      formatDayShiftSummary("2026-12-05", [shift("07:00", "11:00"), shift("15:00", "20:00")]),
    ).toBe("7:00 AM - 8:00 PM · 9h");
  });

  it("names both days when the last shift ends at or past midnight", () => {
    expect(
      formatDayShiftSummary("2026-12-05", [shift("07:00", "15:30"), shift("15:30", "00:00")]),
    ).toBe("Sat 7:00 AM - Sun 12:00 AM · 17h");
  });

  it("shows a half hour", () => {
    expect(
      formatDayShiftSummary("2026-12-06", [shift("07:00", "14:30"), shift("14:30", "18:00")]),
    ).toBe("7:00 AM - 6:00 PM · 11h");
  });

  it("says nothing when a shift has no times", () => {
    expect(formatDayShiftSummary("2026-12-06", [shift("07:00", "14:30"), shift(null, null)])).toBe(
      null,
    );
  });
});

describe("formatShiftHours", () => {
  it("gives a shift's length in hours", () => {
    expect(formatShiftHours("07:00", "15:30")).toBe("8.5h");
    expect(formatShiftHours("15:30", "23:30")).toBe("8h");
  });

  it("counts an overnight shift across midnight", () => {
    expect(formatShiftHours("23:00", "07:00")).toBe("8h");
  });

  it("says nothing without both times", () => {
    expect(formatShiftHours("07:00", null)).toBe(null);
  });
});
