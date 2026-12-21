import { describe, expect, it } from "vitest";
import { plainShiftHintLines } from "./plainShiftHint";

describe("plainShiftHintLines", () => {
  it("names the shift and its time, without hours", () => {
    expect(
      plainShiftHintLines([{ label: "Day Shift", timeLabel: "7:00 AM - 3:00 PM · 8h" }]),
    ).toEqual(["Day Shift, 7:00 AM - 3:00 PM"]);
  });

  it("names an absence alone when it has no time", () => {
    expect(plainShiftHintLines([{ label: "Vacation", timeLabel: null }])).toEqual(["Vacation"]);
  });

  it("explains the focus area wing and the overnight mark", () => {
    expect(
      plainShiftHintLines([
        {
          label: "Night Shift",
          timeLabel: "11:00 PM - 7:00 AM · 8h",
          crossFocusAreaName: "East Wing",
          endsNextDay: true,
        },
      ]),
    ).toEqual(["Night Shift, 11:00 PM - 7:00 AM", "Works in East Wing", "Ends the next day"]);
  });

  it("lists each shift of a day once and leaves out shifts that left", () => {
    expect(
      plainShiftHintLines([
        { label: "Day Shift", timeLabel: "7:00 AM - 3:00 PM", departed: true },
        { label: "Evening Shift", timeLabel: "3:00 PM - 11:00 PM" },
        { label: "Sick", timeLabel: "11:00 AM - 3:00 PM, not worked" },
        { label: "Evening Shift", timeLabel: "3:00 PM - 11:00 PM" },
      ]),
    ).toEqual(["Evening Shift, 3:00 PM - 11:00 PM", "Sick, 11:00 AM - 3:00 PM, not worked"]);
  });

  it("is empty with nothing on the day", () => {
    expect(plainShiftHintLines([])).toEqual([]);
  });
});
