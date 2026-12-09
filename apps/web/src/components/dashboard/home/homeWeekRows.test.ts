import { describe, expect, it } from "vitest";
import {
  buildHomeWeekRows,
  formatHomeShiftTime,
  type HomeWeekItem,
  type HomeWeekRowsInput,
} from "./homeWeekRows";

// Sun Nov 29 to Sat Dec 5, 2026; today is Tue Dec 1.
const WEEK = [
  "2026-11-29",
  "2026-11-30",
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
  "2026-12-04",
  "2026-12-05",
];
const NEXT_WEEK = [
  "2026-12-06",
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
];
const TODAY = "2026-12-01";
const SICK = 1;
const VACATION = 2;
const DAY_OFF = 3;
const PERSONAL = 4;
const NAMES = new Map([
  [SICK, "Sick"],
  [VACATION, "Vacation"],
  [DAY_OFF, "Day off"],
  [PERSONAL, "Personal"],
]);

function shift(
  dateKey: string,
  title: string,
  start: string,
  end: string,
  extra: Partial<HomeWeekItem> = {},
): HomeWeekItem {
  return {
    dateKey,
    isAbsence: false,
    absenceTypeId: null,
    title,
    startTime: start,
    endTime: end,
    sortTime: start,
    isDeletedHistory: false,
    changeKind: null,
    hasNotes: false,
    ...extra,
  };
}

function absence(dateKey: string, id: number, times?: [string, string]): HomeWeekItem {
  return {
    dateKey,
    isAbsence: true,
    absenceTypeId: times ? null : id,
    title: NAMES.get(id)!,
    startTime: times?.[0] ?? null,
    endTime: times?.[1] ?? null,
    sortTime: times ? `${times[0]}:00` : "99:99:99",
    isDeletedHistory: false,
    changeKind: null,
    hasNotes: false,
  };
}

function rows(items: HomeWeekItem[], extra: Partial<HomeWeekRowsInput> = {}) {
  return buildHomeWeekRows({
    dateKeys: WEEK,
    todayKey: TODAY,
    items,
    absenceNameById: NAMES,
    dayOffAbsenceTypeId: DAY_OFF,
    ...extra,
  });
}

describe("formatHomeShiftTime", () => {
  it("reads 12-hour times", () => {
    expect(formatHomeShiftTime("2026-12-01", "07:00", "15:00")).toBe("7:00 AM - 3:00 PM");
  });

  it("names both days when the shift crosses midnight", () => {
    expect(formatHomeShiftTime("2026-12-03", "23:00:00", "07:00:00")).toBe(
      "Thu 11:00 PM - Fri 7:00 AM",
    );
  });
});

describe("buildHomeWeekRows: shifts, absences and today", () => {
  it("names the month under the day only outside this week", () => {
    expect(rows([]).every((row) => row.month === null)).toBe(true);
    const later = rows([], { todayKey: "2026-11-20" });
    expect(later.map((row) => [row.dateKeys[0], row.month])).toEqual(
      WEEK.map((dateKey) => [dateKey, dateKey < "2026-12-01" ? "NOV" : "DEC"]),
    );
  });

  it("gives every day a row, past days and today marked", () => {
    const result = rows([shift("2026-11-29", "Day Shift", "07:00", "15:00")]);
    expect(result.map((row) => row.head)).toEqual([
      "SUN 29",
      "MON 30",
      "TUE 1",
      "WED 2",
      "THU 3",
      "FRI 4",
      "SAT 5",
    ]);
    expect(result[0]).toMatchObject({
      isPast: true,
      isToday: false,
      lines: [{ kind: "shift", title: "Day Shift", time: "7:00 AM - 3:00 PM", struck: false }],
    });
    expect(result[1].lines).toEqual([{ kind: "empty", title: "No shift" }]);
    expect(result[2]).toMatchObject({ isPast: false, isToday: true });
  });

  it("puts two shifts in one row in time order", () => {
    const result = rows([
      shift(TODAY, "Evening Shift", "15:00", "23:00"),
      shift(TODAY, "Day Shift", "07:00", "15:00"),
    ]);
    expect(result[2].lines.map((line) => line.title)).toEqual(["Day Shift", "Evening Shift"]);
  });

  it("names each shift's job and focus area, but not a General shift's job twice", () => {
    const result = rows([
      shift(TODAY, "Day Shift", "07:00", "15:00", {
        jobName: "Caregiver",
        focusAreaName: "Memory Care",
      }),
      shift(TODAY, "Office", "15:00", "17:00", { jobName: "Office" }),
      shift("2026-12-02", "Day Shift", "07:00", "15:00", { jobName: null, focusAreaName: null }),
    ]);
    const detail = (index: number) =>
      result[index].lines.map((line) => (line.kind === "shift" ? line.detail : undefined));
    expect(detail(2)).toEqual(["Caregiver · Memory Care", null]);
    expect(detail(3)).toEqual([null]);
  });

  it("shows an absence beside a shift with its time, after when they left early", () => {
    const result = rows([
      shift("2026-11-30", "Day Shift", "07:00", "11:00"),
      absence("2026-11-30", SICK, ["11:00", "15:00"]),
    ]);
    expect(result[1].lines).toEqual([
      {
        kind: "shift",
        title: "Day Shift",
        time: "7:00 AM - 11:00 AM",
        detail: null,
        struck: false,
      },
      { kind: "absence", title: "Sick", time: "11:00 AM - 3:00 PM" },
    ]);
  });

  it("puts the absence first when they arrived late", () => {
    const result = rows([
      shift(TODAY, "Day Shift", "09:00", "15:00"),
      absence(TODAY, PERSONAL, ["07:00", "09:00"]),
    ]);
    expect(result[2].lines.map((line) => line.title)).toEqual(["Personal", "Day Shift"]);
  });

  it("reads a whole-day absence as all day, and the day off by its name", () => {
    const result = rows([absence("2026-12-04", SICK), absence("2026-11-29", DAY_OFF)]);
    expect(result[5].lines).toEqual([{ kind: "absence", title: "Sick", time: "All day" }]);
    expect(result[0].lines).toEqual([{ kind: "empty", title: "Day off" }]);
  });

  it("tags no published change and leaves a removed shift off the week (item 62)", () => {
    const result = rows([
      shift("2026-12-04", "Evening Shift", "15:00", "23:00", { changeKind: "modified" }),
      shift("2026-12-05", "Day Shift", "07:00", "15:00", { changeKind: "new" }),
      shift("2026-12-02", "Day Shift", "07:00", "15:00", {
        isDeletedHistory: true,
        changeKind: "deleted",
      }),
    ]);
    expect(result[5].tags).toEqual([]);
    expect(result[6].tags).toEqual([]);
    expect(result[3]).toMatchObject({ lines: [{ kind: "empty", title: "No shift" }], tags: [] });
  });

  it("says nothing of a removal the organization hides the details of", () => {
    const result = rows([
      shift("2026-12-02", "Day Shift", "07:00", "15:00", {
        isDeletedHistory: true,
        removalHidden: true,
        changeKind: "deleted",
      }),
    ]);
    expect(result[3].lines).toEqual([{ kind: "empty", title: "No shift" }]);
    expect(result[3].tags).toEqual([]);
  });

  it("marks a day with a schedule note", () => {
    const result = rows([shift(TODAY, "Day Shift", "07:00", "15:00", { hasNotes: true })]);
    expect(result[2].hasNote).toBe(true);
    expect(result[1].hasNote).toBe(false);
  });

  it("gives each shift line its own notes", () => {
    const result = rows([
      shift(TODAY, "Day Shift", "07:00", "15:00", {
        hasNotes: true,
        noteMarks: [{ indicatorTypeId: 1, state: "published" }],
      }),
      shift(TODAY, "Evening Shift", "15:00", "23:00", {
        hasNotes: true,
        noteMarks: [{ indicatorTypeId: 2, state: "published" }],
      }),
    ]);
    const lines = result[2].lines.filter((line) => line.kind === "shift");
    expect(lines.map((line) => line.kind === "shift" && line.noteMarks)).toEqual([
      [{ indicatorTypeId: 1, state: "published" }],
      [{ indicatorTypeId: 2, state: "published" }],
    ]);
  });

  it("counts a double shift's notes together", () => {
    const result = rows([
      shift(TODAY, "Day Shift", "07:00", "15:00", { hasNotes: true, noteCount: 1 }),
      shift(TODAY, "Evening Shift", "15:00", "23:00", { hasNotes: true, noteCount: 2 }),
    ]);
    expect(result[2].noteCount).toBe(3);
    expect(result[1].noteCount).toBe(0);
  });
});

describe("buildHomeWeekRows: one row per day", () => {
  it("gives each day of an absence in a row its own row, by the absence's name", () => {
    const result = rows([
      absence("2026-12-02", VACATION),
      absence("2026-12-03", VACATION),
      absence("2026-12-04", VACATION),
    ]);
    expect(result.map((row) => row.head)).toEqual([
      "SUN 29",
      "MON 30",
      "TUE 1",
      "WED 2",
      "THU 3",
      "FRI 4",
      "SAT 5",
    ]);
    expect(result[3]).toMatchObject({
      weekday: "WED",
      day: "2",
      dateKeys: ["2026-12-02"],
      lines: [{ kind: "absence", title: "Vacation", time: "All day" }],
    });
  });

  it("reads each day off plainly, by its name", () => {
    const result = rows([absence("2026-12-02", DAY_OFF), absence("2026-12-03", DAY_OFF)]);
    expect(result[3].lines).toEqual([{ kind: "empty", title: NAMES.get(DAY_OFF) }]);
    expect(result[4].lines).toEqual([{ kind: "empty", title: NAMES.get(DAY_OFF) }]);
  });

  it("reads Away on each day until the return day", () => {
    const result = rows([], {
      person: { status: "inactive", awayUntil: "2026-12-14" },
    });
    expect(result).toHaveLength(7);
    expect(result[2]).toMatchObject({
      head: "TUE 1",
      isToday: true,
      lines: [{ kind: "absence", title: "Away", time: "Until Mon, Dec 14" }],
    });
  });

  it("reads Away with no return date without a time", () => {
    const result = rows([shift("2026-11-29", "Day Shift", "07:00", "15:00")], {
      person: { status: "active", plannedStatus: "away", plannedFrom: "2026-12-02" },
    });
    expect(result.map((row) => row.head)).toHaveLength(7);
    expect(result[3].lines).toEqual([{ kind: "absence", title: "Away", time: null }]);
    expect(result[6].lines).toEqual([{ kind: "absence", title: "Away", time: null }]);
  });

  it("keeps the days before a first day quiet, then tags the first day", () => {
    const result = rows([shift("2026-12-03", "Day Shift", "07:00", "15:00")], {
      person: { status: "active", firstDay: "2026-12-03" },
    });
    expect(result[0]).toMatchObject({
      head: "SUN 29",
      lines: [{ kind: "empty", title: "Before your first day" }],
    });
    expect(result[4]).toMatchObject({
      head: "THU 3",
      tags: [{ label: "First day", tone: "white" }],
    });
  });
});

describe("buildHomeWeekRows: requests and corrections", () => {
  it("shows no change on a day that has passed, only that it was corrected", () => {
    const result = rows(
      [
        shift("2026-11-29", "Day Shift", "07:00", "15:00", { changeKind: "new" }),
        shift("2026-11-30", "Evening Shift", "15:00", "23:00", { changeKind: "modified" }),
        shift("2026-11-30", "Day Shift", "07:00", "15:00", {
          isDeletedHistory: true,
          changeKind: "deleted",
        }),
      ],
      {
        approvedByDate: new Map([["2026-11-29", { label: "Picked up", kind: "new" as const }]]),
        correctedDates: new Set(["2026-11-30"]),
      },
    );
    expect(result[0].tags).toEqual([]);
    expect(result[1].tags).toEqual([{ label: "Corrected", tone: "white" }]);
    expect(result[1].lines).toEqual([
      expect.objectContaining({ kind: "shift", title: "Evening Shift", struck: false }),
    ]);
  });

  it("tags no published change on a past day, for a manager either", () => {
    const result = rows(
      [
        shift("2026-11-29", "Day Shift", "07:00", "15:00", { changeKind: "new" }),
        shift("2026-11-30", "Evening Shift", "15:00", "23:00", { changeKind: "modified" }),
        shift("2026-11-30", "Day Shift", "07:00", "15:00", {
          isDeletedHistory: true,
          changeKind: "deleted",
        }),
      ],
      {
        approvedByDate: new Map([["2026-11-29", { label: "Picked up", kind: "new" as const }]]),
        showPastChanges: true,
      },
    );
    expect(result[0].tags).toEqual([]);
    expect(result[1].tags).toEqual([]);
    expect(result[1].lines).toEqual([
      expect.objectContaining({ kind: "shift", title: "Evening Shift", struck: false }),
    ]);
  });

  it("names what an approved request did, coloured by what the day gained or lost", () => {
    const result = rows(
      [
        shift("2026-12-02", "Night Shift", "23:00", "07:00", { changeKind: "new" }),
        shift("2026-12-03", "Day Shift", "07:00", "15:00", {
          isDeletedHistory: true,
          changeKind: "deleted",
        }),
        shift("2026-12-04", "Evening Shift", "15:00", "23:00", { changeKind: "modified" }),
      ],
      {
        approvedByDate: new Map([
          ["2026-12-02", { label: "Picked up", kind: "new" as const }],
          ["2026-12-03", { label: "Called off", kind: "deleted" as const }],
          ["2026-12-04", { label: "Swapped", kind: "modified" as const }],
        ]),
      },
    );
    expect(result[3].tags).toEqual([{ label: "Picked up", tone: "green" }]);
    expect(result[4].tags).toEqual([{ label: "Called off", tone: "red" }]);
    expect(result[4].lines[0]).toMatchObject({ struck: true });
    expect(result[5].tags).toEqual([{ label: "Swapped", tone: "amber" }]);
  });

  it("strikes a shift given away", () => {
    const result = rows([shift("2026-12-03", "Evening Shift", "15:00", "23:00")], {
      approvedByDate: new Map([["2026-12-03", { label: "Given away", kind: "deleted" as const }]]),
    });
    expect(result[4]).toMatchObject({
      lines: [{ kind: "shift", struck: true }],
      tags: [{ label: "Given away", tone: "red" }],
    });
  });

  it("tells a request's result under the shift it moved, not as a tag", () => {
    const result = rows(
      [
        shift("2026-12-03", "Day Shift", "07:00", "15:00", { shiftKey: "kept" }),
        shift("2026-12-03", "Evening Shift", "15:00", "23:00", { shiftKey: "picked" }),
      ],
      {
        approvedByDate: new Map([["2026-12-03", { label: "Picked up", kind: "new" as const }]]),
        resultForShift: (_date, shiftKey) =>
          shiftKey === "picked"
            ? { kind: "open_shift", title: "Picked up as an open shift", approvedLine: "Approved" }
            : null,
      },
    );
    expect(result[4].tags).toEqual([]);
    expect(result[4].lines[0]).not.toHaveProperty("result");
    expect(result[4].lines[1]).toMatchObject({
      result: { kind: "open_shift", title: "Picked up as an open shift" },
    });
  });

  it("tells who picked up a shift given away, on the crossed-out shift", () => {
    const result = rows(
      [
        shift("2026-12-03", "Evening Shift", "15:00", "23:00", {
          shiftKey: "gone",
          isDeletedHistory: true,
          changeKind: "deleted",
        }),
      ],
      {
        approvedByDate: new Map([
          ["2026-12-03", { label: "Given away", kind: "deleted" as const }],
        ]),
        departedResultFor: (_date, shiftKey) =>
          shiftKey === "gone"
            ? { kind: "given", title: "Picked up by Aisha Khan", approvedLine: "Approved" }
            : null,
      },
    );
    expect(result[4]).toMatchObject({
      lines: [{ kind: "shift", struck: true, result: { kind: "given" } }],
      tags: [],
    });
  });

  it("marks waiting requests by who acts next", () => {
    const result = rows(
      [
        shift(TODAY, "Day Shift", "07:00", "15:00"),
        shift("2026-12-05", "Day Shift", "07:00", "15:00"),
      ],
      {
        waitingByDate: new Map([
          [
            TODAY,
            [{ type: "swap" as const, role: "asker" as const, waitingOn: "manager" as const }],
          ],
          [
            "2026-12-05",
            [{ type: "swap" as const, role: "asker" as const, waitingOn: "teammate" as const }],
          ],
          [
            "2026-11-30",
            [{ type: "calloff" as const, role: "asker" as const, waitingOn: "manager" as const }],
          ],
        ]),
      },
    );
    expect(result[2].tags).toEqual([{ label: "Swap waiting", tone: "amber" }]);
    expect(result[6].tags).toEqual([{ label: "Swap asked", tone: "slate" }]);
    expect(result[1].tags).toEqual([{ label: "Call-off waiting", tone: "amber" }]);
  });

  it("outlines a pickup claim with the shift it would give", () => {
    const result = rows([], {
      waitingByDate: new Map([
        [
          "2026-12-02",
          [
            {
              type: "pickup" as const,
              role: "claimer" as const,
              waitingOn: "manager" as const,
              wouldGet: { title: "Night Shift", startTime: "23:00", endTime: "07:00" },
            },
          ],
        ],
      ]),
    });
    expect(result[3]).toMatchObject({
      claimOutline: true,
      lines: [{ kind: "shift", title: "Night Shift", time: "Wed 11:00 PM - Thu 7:00 AM" }],
      tags: [{ label: "Pickup waiting", tone: "amber" }],
    });
  });

  it("names a pickup offered or asked of the viewer", () => {
    const result = rows([], {
      waitingByDate: new Map([
        [
          "2026-12-02",
          [{ type: "pickup" as const, role: "asker" as const, waitingOn: "teammate" as const }],
        ],
        [
          "2026-12-03",
          [{ type: "pickup" as const, role: "partner" as const, waitingOn: "teammate" as const }],
        ],
      ]),
    });
    expect(result[3].tags).toEqual([{ label: "Offered", tone: "slate" }]);
    expect(result[4].tags).toEqual([{ label: "Pickup asked", tone: "slate" }]);
  });

  it("tags a corrected past day", () => {
    const result = rows([shift("2026-11-30", "Day Shift", "07:00", "13:00")], {
      correctedDates: new Set(["2026-11-30"]),
    });
    expect(result[1].tags).toEqual([{ label: "Corrected", tone: "white" }]);
  });

  it("keeps a marked absence day out of a run", () => {
    const result = rows([absence("2026-12-02", VACATION), absence("2026-12-03", VACATION)], {
      correctedDates: new Set(["2026-12-02"]),
    });
    expect(result).toHaveLength(7);
  });
});
