import { describe, expect, it } from "vitest";
import { describeShiftChange, type ShiftChangeDayInput } from "./shift-change";
import {
  describeScheduleChangesLine,
  describeShiftChangeFields,
  formatChangedSummary,
  scheduleChangeKind,
  selectScheduleChangesSince,
} from "./shift-change-fields";

const shift = (overrides: Partial<Record<string, string | null>> = {}) => ({
  kind: "shift" as const,
  key: overrides.key ?? "35:19",
  shiftName: overrides.shiftName === undefined ? "Evening Shift" : overrides.shiftName,
  jobName: overrides.jobName ?? "Supervisor",
  focusAreaName:
    overrides.focusAreaName === undefined ? "Skilled Nursing" : overrides.focusAreaName,
  start: overrides.start === undefined ? "15:00" : overrides.start,
  end: overrides.end === undefined ? "23:00" : overrides.end,
});

const day = (...items: ReturnType<typeof shift>[]): ShiftChangeDayInput => ({ items });
const fieldsFor = (before: ShiftChangeDayInput, after: ShiftChangeDayInput) =>
  describeShiftChangeFields(
    before,
    after,
    describeShiftChange(before, after, { date: "2026-12-05" }),
  );

describe("describeShiftChangeFields", () => {
  it("names each field that moved on a one-shift day", () => {
    expect(
      fieldsFor(
        day(shift({ key: "a", jobName: "Caregiver" })),
        day(shift({ start: "14:30", end: "00:00" })),
      ),
    ).toEqual({
      fields: [
        { key: "job", now: "Supervisor", was: "Caregiver" },
        { key: "time", now: "2:30 PM - 12:00 AM", was: "3:00 PM - 11:00 PM" },
      ],
      wasSummary: null,
    });
  });

  it("names a job worked without a shift by its job, once", () => {
    expect(
      fieldsFor(
        day(shift({ key: "a", shiftName: null, jobName: "Caregiver", focusAreaName: null })),
        day(shift()),
      )?.fields.map((field) => [field.key, field.was]),
    ).toEqual([
      ["shift", "Caregiver"],
      ["focusArea", "no focus area"],
    ]);
  });

  it("reads a removed shift or a two-shift day as one line of what it was", () => {
    const removed = fieldsFor(day(shift()), day());
    expect(removed?.fields).toEqual([]);
    expect(removed?.wasSummary).toMatch(/^Evening Shift/);
    const two = fieldsFor(
      day(shift()),
      day(shift({ key: "b", shiftName: "Day Shift", start: "07:00", end: "15:00" }), shift()),
    );
    expect(two?.fields).toEqual([]);
    expect(two?.wasSummary).toMatch(/^Evening Shift/);
  });

  it("has nothing to say for a day that had nothing", () => {
    expect(fieldsFor(day(), day(shift()))).toBeNull();
  });
});

describe("scheduleChangeKind", () => {
  const change = (before: ShiftChangeDayInput, after: ShiftChangeDayInput) =>
    describeShiftChange(before, after, { date: "2026-12-05" });

  it("leaves a period's first publication out", () => {
    expect(scheduleChangeKind({ kind: "new", isNewAddition: false })).toBeNull();
    expect(scheduleChangeKind({ kind: "new" })).toBeNull();
  });

  it("reads added, changed and removed from the whole day", () => {
    expect(scheduleChangeKind({ kind: "new", isNewAddition: true })).toBe("added");
    expect(scheduleChangeKind({ kind: "modified", shiftChange: change(day(shift()), day()) })).toBe(
      "removed",
    );
    expect(
      scheduleChangeKind({
        kind: "modified",
        shiftChange: change(day(shift()), day(shift({ start: "14:30" }))),
      }),
    ).toBe("changed");
    expect(scheduleChangeKind({ kind: "deleted", shiftChange: null })).toBe("removed");
  });
});

describe("selectScheduleChangesSince", () => {
  const entry = (
    date: string,
    publishedAt: string | null,
    kind: "new" | "modified" = "modified",
  ) => ({
    date,
    change: { kind, isNewAddition: kind === "new" ? true : undefined, publishedAt },
  });

  it("keeps today on, published after the person looked, in date order", () => {
    const picked = selectScheduleChangesSince(
      [
        entry("2026-12-09", "2026-12-04T17:44:00Z"),
        entry("2026-12-04", "2026-12-04T17:44:00Z"),
        entry("2026-12-05", "2026-12-04T17:44:00Z", "new"),
        entry("2026-12-06", "2026-12-01T09:00:00Z"),
        entry("2026-12-07", null),
      ],
      { since: "2026-12-02T00:00:00.000+00:00", today: "2026-12-05" },
    );
    expect(picked.map((item) => item.date)).toEqual(["2026-12-05", "2026-12-09"]);
  });
});

describe("describeScheduleChangesLine", () => {
  const entry = (publishedAt: string, publishedByName: string | null) => ({
    change: { kind: "modified" as const, publishedAt, publishedByName },
  });

  it("counts days and names the newest publish", () => {
    expect(
      describeScheduleChangesLine(
        [
          entry("2026-12-03T18:30:00Z", "Ana Ruiz"),
          entry("2026-12-05T01:44:00Z", "you"),
          entry("2026-12-03T18:30:00Z", "Ana Ruiz"),
        ],
        "America/Los_Angeles",
      ),
    ).toBe("3 days · Published by you, Dec 4");
  });

  it("leaves a hidden publisher out, and says nothing with no changes", () => {
    expect(describeScheduleChangesLine([entry("2026-12-04T18:00:00Z", null)], "UTC")).toBe(
      "1 day · Published Dec 4",
    );
    expect(describeScheduleChangesLine([], "UTC")).toBeNull();
  });
});

describe("formatChangedSummary", () => {
  it("says when and by whom a shift changed", () => {
    expect(formatChangedSummary("you", "Dec 4, 2026, 5:44 PM")).toBe(
      "Changed Dec 4, 2026, 5:44 PM by you",
    );
    expect(formatChangedSummary(null, "Dec 4, 2026, 5:44 PM")).toBe("Changed Dec 4, 2026, 5:44 PM");
    expect(formatChangedSummary("you", null)).toBeNull();
  });
});
