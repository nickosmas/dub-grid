import type { MobileScheduleEntry, MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { getSwapSummaryText } from "./shiftDetailHelpers";

const segment = (extra: Partial<MobileScheduleEntrySegment>) =>
  ({ displayFocusAreaName: "Skilled Nursing", ...extra }) as MobileScheduleEntrySegment;

const entry = (segments: MobileScheduleEntrySegment[]) =>
  ({ employeeId: "e-1", date: "2026-12-09", segments }) as unknown as MobileScheduleEntry;

describe("getSwapSummaryText", () => {
  it("gives an overnight shift's hours once, naming both days (F-268)", () => {
    const evening = entry([
      segment({ shiftName: "Evening Shift", startTime: "15:30", endTime: "00:00" }),
    ]);

    expect(getSwapSummaryText(evening, 0)).toEqual({
      title: "Evening Shift",
      meta: "Skilled Nursing · Wed 3:30 PM - Thu 12:00 AM",
    });
    expect(getSwapSummaryText(evening).meta).toBe("Skilled Nursing · Wed 3:30 PM - Thu 12:00 AM");
  });

  it("names the picked shift of a split day, with its own hours", () => {
    const split = entry([
      segment({ shiftName: "Day Shift", startTime: "07:00", endTime: "11:00" }),
      segment({ shiftName: "Evening Shift", startTime: "15:00", endTime: "20:00" }),
    ]);

    expect(getSwapSummaryText(split, 1)).toEqual({
      title: "Evening Shift",
      meta: "Skilled Nursing · 3:00 PM - 8:00 PM",
    });
  });
});
