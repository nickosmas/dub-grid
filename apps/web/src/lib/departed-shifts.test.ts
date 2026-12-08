import { describe, expect, it } from "vitest";
import { departedShiftsToShow, describeDepartedShiftView } from "./departed-shifts";

const lines = {
  kind: "given" as const,
  title: "Picked up by Aisha Khan",
  approvedLine: "Approved Dec 6, 9:54 PM",
};
const resolvers = {
  segment: (shiftId: number | null, jobId: number) =>
    shiftId === 1 && jobId === 2
      ? {
          shiftName: "Evening Shift",
          jobName: "Charge Nurse",
          focusAreaId: 9,
          defaultStart: "15:30",
          defaultEnd: "00:00",
        }
      : null,
  focusArea: (id: number) => (id === 9 ? "Sheltered Care" : null),
};

describe("departed shifts", () => {
  it("names a departed shift as the shift it was, at its own hours", () => {
    expect(
      describeDepartedShiftView(
        { shiftKey: "k", shift: { shiftId: 1, jobId: 2, start: null, end: null }, lines },
        resolvers,
      ),
    ).toEqual({
      shiftKey: "k",
      label: "Evening Shift",
      jobName: "Charge Nurse",
      focusAreaName: "Sheltered Care",
      timeLabel: "3:30 PM - 12:00 AM",
      lines,
    });
  });

  it("uses a custom time and copes with a shift it can't name", () => {
    const view = describeDepartedShiftView(
      { shiftKey: "k", shift: { shiftId: 5, jobId: 6, start: "08:00", end: "12:00" }, lines },
      resolvers,
    );
    expect(view).toMatchObject({ label: "Shift", jobName: null, timeLabel: "8:00 AM - 12:00 PM" });
  });

  it("leaves out a shift the cell holds again", () => {
    const entry = { shiftKey: "k", shift: { shiftId: 1, jobId: 2, start: null, end: null }, lines };
    expect(departedShiftsToShow([entry], ["k"])).toEqual([]);
    expect(departedShiftsToShow([entry], ["other", null])).toEqual([entry]);
  });
});
