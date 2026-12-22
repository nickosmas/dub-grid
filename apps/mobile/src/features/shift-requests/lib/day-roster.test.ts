import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { buildDayRoster, buildWorkingShifts } from "./day-roster";

type Segment = MobileScheduleEntry["presentation"]["segments"][number];

function segment(shiftId: number, shiftName: string, startTime: string, endTime: string): Segment {
  return {
    shiftId,
    jobId: 1,
    shiftName,
    shiftStartTime: startTime,
    shiftEndTime: endTime,
    startTime,
    endTime,
    focusAreaId: 2,
    displayFocusAreaName: "ICU",
  };
}

const DAY = segment(1, "Day Shift", "07:00:00", "15:00:00");
const EVENING = segment(2, "Evening Shift", "15:00:00", "23:00:00");

function entry(
  employeeName: string,
  shift: Segment | null,
  date = "2026-11-19",
): MobileScheduleEntry {
  const segments = shift ? [shift] : [];
  return {
    employeeId: `emp-${employeeName}`,
    employeeName,
    employeeFocusAreaIds: [2],
    date,
    state: shift
      ? {
          kind: "worked",
          segments: [{ shiftId: shift.shiftId ?? null, jobId: 1, position: 0 }],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        }
      : { kind: "absence", absenceTypeId: 9, seriesId: null, fromRecurring: false },
    presentation: {
      label: shift ? "D" : "Sick",
      shiftName: shift?.shiftName ?? null,
      focusAreaId: 2,
      focusAreaName: "ICU",
      displayFocusAreaName: "ICU",
      startTime: shift?.startTime ?? null,
      endTime: shift?.endTime ?? null,
      segments,
    },
    change: null,
    publishedAt: "2026-11-15T18:30:00.000Z",
    publishedByName: "Mina Diaz",
    indicators: [],
  } as MobileScheduleEntry;
}

describe("buildDayRoster", () => {
  it("carries each person's stored avatar color, or null for their seed's", () => {
    const [shift] = buildDayRoster(
      [{ ...entry("Lena Novak", DAY), employeeAvatarColor: 9 }, entry("Priya Patel", DAY)],
      "2026-11-19",
    );
    expect(shift!.people.map((person) => person.avatarColor)).toEqual([9, null]);
  });

  it("groups the day's worked shifts with who works them, in shift order", () => {
    const roster = buildDayRoster(
      [
        entry("Grace Kim", EVENING),
        entry("Lena Novak", DAY),
        entry("Priya Patel", DAY),
        entry("Sam Rivera", DAY, "2026-11-20"),
      ],
      "2026-11-19",
    );
    expect(roster.map((shift) => [shift.title, shift.people.map((p) => p.name)])).toEqual([
      ["Day Shift", ["Lena Novak", "Priya Patel"]],
      ["Evening Shift", ["Grace Kim"]],
    ]);
    expect(roster[0]?.time).toBeTruthy();
    expect(roster.map((shift) => shift.focusArea)).toEqual([null, null]);
  });

  it("gives the shift the hours most people work and names anyone who works others", () => {
    const early = entry("Rae Lindqvist", EVENING);
    early.state = {
      ...early.state,
      customStartTime: "14:00",
      customEndTime: "23:00",
    } as typeof early.state;
    early.presentation = { ...early.presentation, startTime: "14:00", endTime: "23:00" };
    const roster = buildDayRoster(
      [entry("Grace Kim", EVENING), early, entry("Omar Haddad", EVENING)],
      "2026-11-19",
    );
    const [evening] = roster;
    const rae = evening?.people.find((person) => person.name === "Rae Lindqvist");
    expect(evening?.time).toMatch(/^3:00 PM/);
    expect(rae?.time).toMatch(/^2:00 PM/);
    expect(evening?.people.filter((person) => person.time == null)).toHaveLength(2);
  });

  it("names the focus area of shifts that share a name", () => {
    const rehab = entry("Ana Cruz", segment(3, "Day Shift", "07:00:00", "15:00:00"));
    rehab.presentation = { ...rehab.presentation, displayFocusAreaName: "Rehab" };
    const roster = buildDayRoster(
      [entry("Lena Novak", DAY), rehab, entry("Grace Kim", EVENING)],
      "2026-11-19",
    );
    expect(
      roster.map((shift) => [shift.title, shift.focusArea, shift.people.map((p) => p.name)]),
    ).toEqual([
      ["Day Shift", "Rehab", ["Ana Cruz"]],
      ["Day Shift", "ICU", ["Lena Novak"]],
      ["Evening Shift", null, ["Grace Kim"]],
    ]);
  });

  it("keeps only the request's shift, with everyone working it now", () => {
    const roster = buildDayRoster(
      [
        entry("Lena Novak", DAY),
        entry("Priya Patel", DAY),
        entry("Grace Kim", EVENING),
        entry("Grace Kim", DAY, "2026-11-20"),
      ],
      "2026-11-19",
      new Set(["shift:1"]),
    );
    expect(roster.map((shift) => [shift.title, shift.people.map((p) => p.name)])).toEqual([
      ["Day Shift", ["Lena Novak", "Priya Patel"]],
    ]);
  });

  it("leaves out absences and is empty for a day with no shifts", () => {
    expect(buildDayRoster([entry("Marcus Lee", null)], "2026-11-19")).toEqual([]);
    expect(buildDayRoster([], "2026-11-19")).toEqual([]);
  });
});

describe("buildWorkingShifts", () => {
  const date = "2026-11-19";
  const keyOf = (shift: Segment) => buildDayRoster([entry("Any", shift)], date)[0]!.key;
  const names = (shifts: ReturnType<typeof buildWorkingShifts>) =>
    shifts.map(({ title, people }) => [title, people.map(({ name }) => name)]);

  it("lists only the request's own shift, not the rest of the day", () => {
    const entries = [entry("Lena Novak", DAY), entry("Grace Kim", EVENING)];
    const shifts = buildWorkingShifts(entries, date, new Set([keyOf(EVENING)]), new Set());
    expect(names(shifts)).toEqual([["Evening Shift", ["Grace Kim"]]]);
  });

  it("lists the whole day when the request's shift can't be told", () => {
    const entries = [entry("Lena Novak", DAY), entry("Grace Kim", EVENING)];
    expect(names(buildWorkingShifts(entries, date, new Set(), new Set()))).toEqual([
      ["Day Shift", ["Lena Novak"]],
      ["Evening Shift", ["Grace Kim"]],
    ]);
  });

  it("leaves out the request's people, and a shift only they work", () => {
    const entries = [entry("Lena Novak", DAY), entry("Grace Kim", EVENING)];
    expect(names(buildWorkingShifts(entries, date, new Set(), new Set(["emp-Grace Kim"])))).toEqual(
      [["Day Shift", ["Lena Novak"]]],
    );
  });

  it("reads one shift kept per area as one, with each person's own area", () => {
    const otherArea = entry("Priya Patel", { ...DAY, shiftId: 7, focusAreaId: 3 });
    otherArea.presentation = {
      ...otherArea.presentation,
      focusAreaId: 3,
      focusAreaName: "West Wing",
      displayFocusAreaName: "West Wing",
    };
    const shifts = buildWorkingShifts(
      [entry("Lena Novak", DAY), otherArea],
      date,
      new Set(),
      new Set(),
    );
    expect(names(shifts)).toEqual([["Day Shift", ["Lena Novak", "Priya Patel"]]]);
    expect(shifts[0]!.people.map(({ focusArea }) => focusArea)).toEqual(["ICU", "West Wing"]);
  });

  it("leaves absences out", () => {
    expect(buildWorkingShifts([entry("Sam Rivera", null)], date, new Set(), new Set())).toEqual([]);
  });
});
