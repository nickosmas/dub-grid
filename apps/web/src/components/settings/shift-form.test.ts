import { describe, expect, it } from "vitest";
import {
  automaticShiftCode,
  isSameShiftDraft,
  shiftHoursProblem,
  toShiftDraft,
} from "./shift-form";

describe("automaticShiftCode", () => {
  it("takes each word's first letter and leaves out the word shift", () => {
    expect(automaticShiftCode("Day Shift")).toBe("D");
    expect(automaticShiftCode("Visiting Nursing")).toBe("VN");
    expect(automaticShiftCode("Shift")).toBe("");
  });
});

describe("shiftHoursProblem", () => {
  const hours = (startTime: string | null, endTime: string | null, breakMinutes = 0) =>
    shiftHoursProblem({ startTime, endTime, breakMinutes });

  it("lets a shift have no hours, or both", () => {
    expect(hours(null, null, 30)).toBeNull();
    expect(hours("07:00", "15:30", 30)).toBeNull();
  });

  it("refuses one without the other", () => {
    expect(hours("07:00", null)).toBe("Choose both a start and an end time.");
    expect(hours(null, "07:00")).toBe("Choose both a start and an end time.");
  });

  it("refuses a break as long as the shift, past midnight too", () => {
    expect(hours("23:00", "01:00", 119)).toBeNull();
    expect(hours("23:00", "01:00", 120)).toBe("The break must be shorter than the shift.");
  });
});

describe("a shift's draft", () => {
  const shift = {
    id: 1,
    orgId: "org-1",
    name: "Day Shift",
    abbr: "D",
    color: "#E2E8F0",
    startTime: "07:00",
    endTime: "15:30",
    sortOrder: 0,
    focusAreaId: 1,
  };

  it("leaves an automatic code empty, so it follows a rename", () => {
    expect(toShiftDraft(shift, "#FFF").code).toBe("");
    expect(toShiftDraft({ ...shift, abbr: "DAY" }, "#FFF").code).toBe("DAY");
  });

  it("is unchanged when the automatic code is typed out", () => {
    const draft = toShiftDraft(shift, "#FFF");
    expect(isSameShiftDraft(draft, { ...draft, code: "d" })).toBe(true);
    expect(isSameShiftDraft(draft, { ...draft, breakMinutes: 30 })).toBe(false);
  });
});
