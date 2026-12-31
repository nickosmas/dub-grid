import type { MobileScheduleEntry, MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { findShiftmates, getSwapSummaryText } from "./shiftDetailHelpers";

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
      where: "Skilled Nursing",
      time: "Wed 3:30 PM - Thu 12:00 AM",
    });
    expect(getSwapSummaryText(evening).time).toBe("Wed 3:30 PM - Thu 12:00 AM");
  });

  it("names the picked shift of a split day, with its own hours", () => {
    const split = entry([
      segment({ shiftName: "Day Shift", startTime: "07:00", endTime: "11:00" }),
      segment({ shiftName: "Evening Shift", startTime: "15:00", endTime: "20:00" }),
    ]);

    expect(getSwapSummaryText(split, 1)).toEqual({
      title: "Evening Shift",
      where: "Skilled Nursing",
      time: "3:00 PM - 8:00 PM",
    });
  });

  it("names the job in text beside its area, but never a general shift's job twice", () => {
    const day = { shiftId: 1, shiftName: "Day Shift", jobName: "Supervisor" };
    expect(getSwapSummaryText(entry([segment(day)]), 0).where).toBe("Supervisor · Skilled Nursing");
    expect(getSwapSummaryText(entry([segment({ ...day, isMentored: true })]), 0).where).toBe(
      "Supervisor (Mentored) · Skilled Nursing",
    );
    const office = entry([
      segment({
        shiftId: null,
        shiftName: "Office",
        jobName: "Office",
        displayFocusAreaName: null,
      }),
    ]);
    expect(getSwapSummaryText(office, 0).where).toBeNull();
  });
});

describe("findShiftmates", () => {
  const shift = (shiftId: number, shiftName: string, jobName: string, jobSortOrder: number) =>
    segment({ shiftId, shiftName, jobName, jobSortOrder, focusAreaId: 1 });
  const person = (employeeId: string, segments: MobileScheduleEntrySegment[]) =>
    ({ ...entry(segments), employeeId, employeeName: employeeId }) as MobileScheduleEntry;

  it("keeps a teammate with a second shift, named by the job on the shared one", () => {
    const mine = shift(1, "Day Shift", "Nurse", 2);
    const mates = findShiftmates(person("me", [mine]), mine, [
      person("me", [mine]),
      person("one-shift", [shift(1, "Day Shift", "Nurse", 2)]),
      person("two-shifts", [
        shift(2, "Evening Shift", "Nurse", 2),
        shift(1, "Day Shift", "Supervisor", 1),
      ]),
      person("other-shift", [shift(2, "Evening Shift", "Nurse", 2)]),
    ]);
    expect(mates.map((mate) => [mate.entry.employeeId, mate.segment.jobName])).toEqual([
      ["two-shifts", "Supervisor"],
      ["one-shift", "Nurse"],
    ]);
  });
});
