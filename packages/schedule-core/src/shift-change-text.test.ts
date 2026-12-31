import { describe, expect, it } from "vitest";
import { describeShiftChange, type ShiftChangeShiftInput } from "./shift-change";
import {
  formatShiftChangeCompact,
  formatShiftChangeCompactSides,
  formatShiftChangeSummary,
} from "./shift-change-text";
import { describeShiftChangeFields } from "./shift-change-fields";

function shift(overrides: Partial<ShiftChangeShiftInput> = {}): ShiftChangeShiftInput {
  return {
    kind: "shift",
    key: "1:10",
    shiftName: "Day Shift",
    jobName: "Registered Nurse",
    focusAreaName: "Skilled Nursing",
    start: "07:00",
    end: "15:00",
    ...overrides,
  };
}

const evening = shift({ key: "2:10", shiftName: "Evening Shift", start: "15:00", end: "23:00" });
const sick = {
  kind: "absence" as const,
  key: "absence:4",
  name: "Sick",
  scope: "restOfDay" as const,
};

const monday = describeShiftChange(
  { items: [shift()] },
  { items: [shift({ focusAreaName: "Memory Care" })] },
  { date: "2026-10-19" },
);

const thursday = describeShiftChange(
  { items: [shift(), evening] },
  { items: [shift({ end: "12:00" }), sick] },
  { date: "2026-10-22" },
);

describe("formatShiftChangeCompact", () => {
  it("writes a day that had nothing as New, and one with nothing left as Removed", () => {
    const text = "Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)";
    const date = { date: "2026-10-23" };
    const added = describeShiftChange({ items: [] }, { items: [shift()] }, date);
    const removed = describeShiftChange({ items: [shift()] }, { items: [] }, date);
    expect(formatShiftChangeCompact(added)).toBe(`New: ${text}`);
    expect(formatShiftChangeCompact(removed)).toBe(`Removed: ${text}`);
  });

  it("writes the push line with an arrow (Mon)", () => {
    expect(formatShiftChangeCompact(monday)).toBe(
      "Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs) → Day Shift · Registered Nurse · Memory Care · 7:00 AM - 3:00 PM (8 hrs)",
    );
  });

  it("joins a whole day's items (Thu)", () => {
    expect(formatShiftChangeCompact(thursday)).toBe(
      "Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs) + Evening Shift · Registered Nurse · Skilled Nursing · 3:00 PM - 11:00 PM (8 hrs) → Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 12:00 PM (5 hrs) + Sick (part of day)",
    );
  });
});

describe("formatShiftChangeCompactSides", () => {
  it("keeps Before and After apart (Mon)", () => {
    expect(formatShiftChangeCompactSides(monday)).toEqual({
      before: "Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)",
      after: "Day Shift · Registered Nurse · Memory Care · 7:00 AM - 3:00 PM (8 hrs)",
    });
  });

  it("has no Before for a day that had nothing", () => {
    const change = describeShiftChange({ items: [] }, { items: [shift()] }, { date: "2026-10-26" });
    expect(formatShiftChangeCompactSides(change)).toEqual({
      before: null,
      after: "Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)",
    });
  });
});

describe("formatShiftChangeSummary", () => {
  const summarize = (
    before: ShiftChangeShiftInput[],
    after: ShiftChangeShiftInput[],
    withFields = true,
  ) => {
    const change = describeShiftChange({ items: before }, { items: after }, { date: "2026-12-08" });
    const fields = withFields
      ? describeShiftChangeFields({ items: before }, { items: after }, change)
      : null;
    return formatShiftChangeSummary(change, fields);
  };

  it("names only the field that moved, now and then what it was, with no day or arrow", () => {
    const supervisor = shift({ jobName: "Supervisor", start: "07:00", end: "15:30" });
    expect(summarize([supervisor], [{ ...supervisor, start: "08:00" }])).toBe(
      "Now 8:00 AM - 3:30 PM, was 7:00 AM - 3:30 PM",
    );
  });

  it("joins each field that moved in the shared order", () => {
    expect(
      summarize(
        [shift()],
        [shift({ shiftName: "Evening Shift", start: "15:00", end: "23:00", focusAreaName: null })],
      ),
    ).toBe(
      "Now Evening Shift · 3:00 PM - 11:00 PM · no schedule area, was Day Shift · 7:00 AM - 3:00 PM · Skilled Nursing",
    );
  });

  it("reads the shift whole when its fields aren't given", () => {
    expect(summarize([shift()], [shift({ focusAreaName: "Memory Care" })], false)).toBe(
      "Now Day Shift · Registered Nurse · Memory Care · 7:00 AM - 3:00 PM (8 hrs), was Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)",
    );
  });

  it("tells a whole day only by the items that changed (Thu)", () => {
    expect(formatShiftChangeSummary(thursday)).toBe(
      "Now Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 12:00 PM (5 hrs) + Sick (part of day), was Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs) + Evening Shift · Registered Nurse · Skilled Nursing · 3:00 PM - 11:00 PM (8 hrs)",
    );
  });

  it("says New, Added or Removed when one side has nothing that changed", () => {
    expect(summarize([], [shift()])).toBe(
      "New: Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)",
    );
    expect(summarize([shift()], [])).toBe(
      "Removed: Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM (8 hrs)",
    );
    expect(summarize([shift(), evening], [shift()])).toBe(
      "Removed: Evening Shift · Registered Nurse · Skilled Nursing · 3:00 PM - 11:00 PM (8 hrs)",
    );
    expect(summarize([shift()], [shift(), evening])).toBe(
      "Added: Evening Shift · Registered Nurse · Skilled Nursing · 3:00 PM - 11:00 PM (8 hrs)",
    );
  });

  it("says nothing when nothing changed", () => {
    expect(summarize([shift()], [shift()])).toBe("");
  });
});
