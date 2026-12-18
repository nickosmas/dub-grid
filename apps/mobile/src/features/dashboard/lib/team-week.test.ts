import { describe, expect, it } from "vitest";
import type { MobileDashboardResponse } from "@dubgrid/contracts";
import {
  describeHoursNote,
  describeHoursRow,
  hoursSquares,
  hoursWeekHeads,
  describeRequestMeta,
  describeRequestTitle,
  describeUnpublished,
  busiestThisWeek,
  describeShortShift,
  describeShortShiftMeta,
  formatLastPublished,
  formatShortHours,
  formatShiftTimes,
  isPastWeekLimit,
  relativeDayWord,
  sortShortShifts,
  titleForWeek,
} from "./team-week";

type OpenShift = MobileDashboardResponse["openShifts"][number];

const shift = (date: string, needed: number, start: string, end: string): OpenShift =>
  ({
    id: `${date}-${start}`,
    date,
    focusAreaId: 1,
    focusAreaName: "Skilled Nursing",
    needed,
    urgency: null,
    state: { kind: "empty" },
    presentation: {
      label: "D",
      shiftName: "Day Shift",
      startTime: start,
      endTime: end,
      segments: [],
    },
    canVolunteer: true,
    volunteerBlockReason: null,
  }) as unknown as OpenShift;

const range = { startDate: "2026-12-13", endDate: "2026-12-19" };

describe("titleForWeek", () => {
  it("names only the week on screen", () => {
    expect(titleForWeek("Short", "This week")).toBe("Short this week");
    expect(titleForWeek("Hours", "Next week")).toBe("Hours next week");
    expect(titleForWeek("Short", "2 weeks ago")).toBe("Short 2 weeks ago");
  });
});

describe("formatShiftTimes", () => {
  it("names both days when a shift crosses midnight", () => {
    expect(formatShiftTimes("2026-12-15", "23:00:00", "07:00:00")).toBe(
      "Tue 11:00 PM - Wed 7:00 AM",
    );
    expect(formatShiftTimes("2026-12-19", "23:00", "07:00")).toBe("Sat 11:00 PM - Sun 7:00 AM");
  });
  it("keeps a same-day shift short", () => {
    expect(formatShiftTimes("2026-12-17", "07:00", "15:00")).toBe("7:00 AM - 3:00 PM");
    expect(formatShiftTimes("2026-12-17", null, "15:00")).toBeNull();
  });
});

describe("short shifts", () => {
  it("sorts by day, then start time, and describes time and area", () => {
    const sorted = sortShortShifts([
      shift("2026-12-17", 1, "15:00", "23:00"),
      shift("2026-12-15", 1, "23:00", "07:00"),
      shift("2026-12-17", 2, "07:00", "15:00"),
    ]);
    expect(sorted.map((s) => s.id)).toEqual([
      "2026-12-15-23:00",
      "2026-12-17-07:00",
      "2026-12-17-15:00",
    ]);
    expect(describeShortShiftMeta(sorted[0])).toBe("Tue 11:00 PM - Wed 7:00 AM · Skilled Nursing");
  });
  it("spells the shift and job out, never their codes", () => {
    const named = {
      presentation: {
        label: "D · S",
        shiftName: null,
        segments: [{ shiftName: "Day Shift", jobName: "Skilled Nurse", label: "D · S" }],
      },
    } as unknown as OpenShift;
    expect(describeShortShift(named)).toBe("Day Shift · Skilled Nurse");
    const jobOnly = {
      presentation: { label: "S", segments: [{ shiftName: null, jobName: "Skilled Nurse" }] },
    } as unknown as OpenShift;
    expect(describeShortShift(jobOnly)).toBe("Skilled Nurse");
  });
  it("calls only tomorrow by name", () => {
    expect(relativeDayWord("2026-12-15", "2026-12-14")).toBe("Tomorrow");
    expect(relativeDayWord("2026-12-16", "2026-12-14")).toBeNull();
  });
});

describe("week hours", () => {
  it("flags past 40 hours or past 5 days in the week", () => {
    expect(isPastWeekLimit({ totalHours: 42, daysWorked: 5 })).toBe(true);
    expect(isPastWeekLimit({ totalHours: 36, daysWorked: 6 })).toBe(true);
    expect(isPastWeekLimit({ totalHours: 40, daysWorked: 5 })).toBe(false);
  });
  it("keeps the five busiest with any hours", () => {
    const entry = (n: number) => ({
      employeeId: `e${n}`,
      employeeName: `P${n}`,
      totalHours: 50 - n,
      daysWorked: 5,
      dailyHours: [],
      dailyWorked: [],
    });
    const list = [1, 2, 3, 4, 5, 6].map(entry);
    expect(busiestThisWeek(list).map((e) => e.employeeId)).toEqual(["e1", "e2", "e3", "e4", "e5"]);
    expect(busiestThisWeek([{ ...entry(1), totalHours: 0 }])).toEqual([]);
  });
});

describe("formatLastPublished", () => {
  it("says when and by whom, in the organization's time zone", () => {
    expect(
      formatLastPublished(
        { publishedAt: "2026-12-12T00:12:00.000Z", publisherName: "Sam Lee" },
        "America/Los_Angeles",
      ),
    ).toBe("Published Fri, Dec 11 at 4:12 PM by Sam Lee");
  });
  it("leaves the publisher out where hidden, and says nothing with no publish", () => {
    expect(
      formatLastPublished({ publishedAt: "2026-12-12T00:12:00.000Z", publisherName: null }, "UTC"),
    ).toBe("Published Sat, Dec 12 at 12:12 AM");
    expect(formatLastPublished(null, "UTC")).toBeNull();
  });
});

describe("Needs you rows", () => {
  const request = (type: "swap" | "calloff" | "pickup", targetName: string | null) =>
    ({
      type,
      requesterName: "Aisha Patel",
      targetName,
      requesterShiftDate: "2026-12-16",
      requesterPresentation: {
        label: "D",
        shiftName: "Day Shift",
        focusAreaName: "Skilled Nursing",
        startTime: null,
        endTime: null,
        segments: [],
      },
    }) as unknown as Parameters<typeof describeRequestTitle>[0];

  it("leads with the type, then who", () => {
    expect(describeRequestTitle(request("swap", "Dana Brooks"))).toBe(
      "Swap · Aisha Patel and Dana Brooks",
    );
    expect(describeRequestTitle(request("calloff", null))).toBe("Call-off · Aisha Patel");
    expect(describeRequestTitle(request("pickup", "Dana Brooks"))).toBe("Pickup · Aisha Patel");
  });
  it("puts the day first, then the shift and area", () => {
    expect(describeRequestMeta(request("swap", null))).toBe(
      "Wed, Dec 16 · Day Shift · Skilled Nursing",
    );
  });
  it("counts unpublished changes, and says nothing at zero", () => {
    expect(describeUnpublished(6)).toBe("6 changes not published");
    expect(describeUnpublished(1)).toBe("1 change not published");
    expect(describeUnpublished(0)).toBeNull();
    expect(describeUnpublished(null)).toBeNull();
  });
});

describe("hours card note", () => {
  const row = (totalHours: number, daysWorked: number) => ({ totalHours, daysWorked });

  it("counts who went past a limit, and says nothing when nobody did", () => {
    expect(describeHoursNote([row(57, 6), row(38, 6), row(40, 5)])).toBe(
      "2 people went past 40 hours or 5 days this week.",
    );
    expect(describeHoursNote([row(41, 4)])).toBe(
      "1 person went past 40 hours or 5 days this week.",
    );
    expect(describeHoursNote([row(40, 5)])).toBeNull();
  });

  it("writes hours short", () => {
    expect(formatShortHours(57)).toBe("57h");
    expect(formatShortHours(37.54)).toBe("37.5h");
  });
});

describe("hours squares", () => {
  it("heads each day with its letter and date, today marked", () => {
    const heads = hoursWeekHeads("2026-12-13", "2026-12-15");
    expect(heads.map((head) => `${head.letter}${head.day}`)).toEqual([
      "S13",
      "M14",
      "T15",
      "W16",
      "T17",
      "F18",
      "S19",
    ]);
    expect(heads.filter((head) => head.isToday).map((head) => head.date)).toEqual(["2026-12-15"]);
  });

  it("shades each day by its length and reds from the day a limit breaks", () => {
    const squares = hoursSquares({ dailyHours: [12, 12, 0, 12, 8, 4, 0] }, "2026-12-13");
    expect(squares.map((square) => square.shade)).toEqual([4, 4, null, 4, 2, 1, null]);
    expect(squares.map((square) => square.limit)).toEqual([
      null,
      null,
      null,
      null,
      "passes-hours",
      "past-hours",
      null,
    ]);
    expect(squares[4].date).toBe("2026-12-17");
  });

  it("draws a shiftless day as worked and counts it toward the days limit", () => {
    const squares = hoursSquares(
      {
        dailyHours: [0, 0, 8, 8, 0, 0, 8],
        dailyWorked: [true, true, true, true, true, true, true],
      },
      "2026-12-13",
    );
    expect(squares.map((square) => square.worked)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(squares.map((square) => square.shade)).toEqual([1, 1, 2, 2, 1, 1, 2]);
    expect(squares.map((square) => square.limit)).toEqual([
      null,
      null,
      null,
      null,
      null,
      "extra-day",
      "extra-day",
    ]);
  });

  it("reads a day with no hours as off when the server sends no days worked", () => {
    const squares = hoursSquares({ dailyHours: [0, 8, 0, 0, 0, 0, 0] }, "2026-12-13");
    expect(squares.map((square) => square.worked)).toEqual([
      false,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("has no squares from a server that sends no days", () => {
    expect(hoursSquares({ dailyHours: [] }, "2026-12-13")).toEqual([]);
  });

  it("reads a row's week aloud, naming each day worked and the limit it broke", () => {
    const row = {
      employeeId: "e1",
      employeeName: "Chris Hall",
      totalHours: 44,
      daysWorked: 5,
      dailyHours: [0, 12, 12, 12, 0, 8, 0],
      dailyWorked: [],
    };
    expect(describeHoursRow(row, hoursSquares(row, "2026-12-13"))).toBe(
      "Chris Hall, 44 hours, 5 days, past a limit, Mon 12 hours, Tue 12 hours, Wed 12 hours, Fri 8 hours, passes 40 hours",
    );
  });

  it("reads a shiftless day aloud as a day with no set hours", () => {
    const row = {
      employeeId: "e1",
      employeeName: "Beverly Rogers",
      totalHours: 24,
      daysWorked: 4,
      dailyHours: [0, 8, 8, 0, 0, 0, 8],
      dailyWorked: [true, true, true, false, false, false, true],
    };
    expect(describeHoursRow(row, hoursSquares(row, "2026-12-13"))).toBe(
      "Beverly Rogers, 24 hours, 4 days, Sun no set hours, Mon 8 hours, Tue 8 hours, Sat 8 hours",
    );
  });
});
