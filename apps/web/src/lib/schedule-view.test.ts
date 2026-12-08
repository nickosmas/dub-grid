import { describe, expect, it } from "vitest";
import { getViewPeriodStart } from "@/lib/schedule-view";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

describe("getViewPeriodStart", () => {
  it("steps a 2-week grid 14 days from where it stands when there's no pay period (F-257)", () => {
    const currentStart = day(2026, 11, 22);
    expect(getViewPeriodStart({ date: day(2026, 11, 3), span: 2, currentStart })).toEqual(
      day(2026, 10, 25),
    );
    expect(getViewPeriodStart({ date: day(2026, 11, 8), span: 2, currentStart })).toEqual(
      day(2026, 11, 8),
    );
  });

  it("keeps the organization's pay period when it has one", () => {
    expect(
      getViewPeriodStart({
        date: day(2026, 11, 3),
        span: 2,
        payPeriodStartDate: "2026-01-11",
        currentStart: day(2026, 11, 22),
      }),
    ).toEqual(day(2026, 11, 1));
  });

  it("uses the week or the month for the other views", () => {
    const currentStart = day(2026, 11, 22);
    expect(getViewPeriodStart({ date: day(2026, 11, 4), span: 1, currentStart })).toEqual(
      day(2026, 11, 1),
    );
    expect(getViewPeriodStart({ date: day(2026, 11, 4), span: "month", currentStart })).toEqual(
      day(2026, 11, 1),
    );
  });
});
