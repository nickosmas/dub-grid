import { describe, expect, it } from "vitest";
import { recurringPillHintLines } from "./recurringPillHint";

describe("recurringPillHintLines", () => {
  it("names the shift, its job and its time in full", () => {
    expect(
      recurringPillHintLines({
        shift: { name: "Day Shift", jobName: "Charge Nurse", startTime: "07:00", endTime: "15:00" },
        absenceName: null,
        isDirty: false,
      }),
    ).toEqual(["Day Shift, Charge Nurse, 7:00 AM - 3:00 PM"]);
  });

  it("leaves out a job the shift already names and a missing time", () => {
    expect(
      recurringPillHintLines({
        shift: { name: "Driver", jobName: "Driver", startTime: null, endTime: null },
        absenceName: null,
        isDirty: false,
      }),
    ).toEqual(["Driver"]);
  });

  it("says an unsaved pill is not saved yet", () => {
    expect(recurringPillHintLines({ shift: null, absenceName: "Vacation", isDirty: true })).toEqual(
      ["Vacation", "Not saved yet"],
    );
  });

  it("says a cleared day is not saved yet, and an empty day says nothing", () => {
    expect(recurringPillHintLines({ shift: null, absenceName: null, isDirty: true })).toEqual([
      "Cleared, not saved yet",
    ]);
    expect(recurringPillHintLines({ shift: null, absenceName: null, isDirty: false })).toBeNull();
  });
});
