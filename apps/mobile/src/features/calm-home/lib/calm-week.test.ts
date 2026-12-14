import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn, type Holiday } from "@dubgrid/domain";
import { describe, expect, it, vi } from "vitest";
import { buildCalmWeek } from "./calm-home";
import { calmWeekHeadline, classifyCalmWeek, weekHoliday, weekTense } from "./calm-week";

vi.mock("@dubgrid/domain", async (actual) => ({
  ...(await actual<typeof import("@dubgrid/domain")>()),
  holidaysOn: vi.fn(() => []),
}));

const TODAY = "2026-12-12"; // a Saturday, in the week Dec 6 - 12
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const LAST_WEEK = { startDate: "2026-11-29", endDate: "2026-12-05" };
const LONG_AGO = { startDate: "2026-11-01", endDate: "2026-11-07" };
const NEXT_WEEK = { startDate: "2026-12-13", endDate: "2026-12-19" };
const LATER = { startDate: "2026-12-20", endDate: "2026-12-26" };

const shift = (date: string) =>
  ({
    employeeId: "me",
    date,
    change: null,
    state: { kind: "worked", segments: [], absenceTypeId: null },
    presentation: {
      label: "D",
      shiftName: "Day",
      startTime: "07:00:00",
      endTime: "15:00:00",
      segments: [{ shiftId: 1, jobId: 1, shiftName: "Day", startTime: "07:00", endTime: "15:00" }],
      restOfDayAbsence: null,
    },
  }) as unknown as MobileScheduleEntry;

const absence = (date: string, name: string, extra: Partial<MobileScheduleEntry> = {}) =>
  ({
    employeeId: "me",
    date,
    change: null,
    state: { kind: "absence", segments: [], absenceTypeId: 9 },
    presentation: { label: "X", shiftName: name, startTime: null, endTime: null, segments: [] },
    ...extra,
  }) as unknown as MobileScheduleEntry;

const days = (start: string, count: number, name: string) =>
  Array.from({ length: count }, (_, index) => {
    const date = new Date(`${start}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return absence(date.toISOString().slice(0, 10), name);
  });

const week = (
  range: { startDate: string; endDate: string },
  weekEntries: MobileScheduleEntry[],
  aheadEntries: MobileScheduleEntry[] = [],
) =>
  buildCalmWeek({
    todayDate: TODAY,
    currentTime: "10:00",
    week: range,
    weekEntries,
    aheadEntries,
  });

describe("classifyCalmWeek", () => {
  it("is free with nothing scheduled, removed days aside", () => {
    expect(classifyCalmWeek([])).toEqual({ kind: "free" });
    expect(
      classifyCalmWeek([{ ...shift("2026-11-02"), change: { kind: "deleted" } } as never]),
    ).toEqual({ kind: "free" });
  });

  it("is no calm week once any day holds a shift", () => {
    expect(classifyCalmWeek([...days("2026-11-01", 6, "Vacation"), shift("2026-11-07")])).toBe(
      null,
    );
  });

  it("names the absence on the most days first, unscheduled days not counting", () => {
    expect(
      classifyCalmWeek([
        absence("2026-11-01", "Day Off"),
        ...days("2026-11-02", 3, "Vacation"),
        absence("2026-11-07", "Day Off"),
      ]),
    ).toMatchObject({ kind: "absent", names: ["Vacation", "Day Off"], calledOff: false });
  });

  it("notices a call-off", () => {
    const called = absence("2026-11-02", "Sick", {
      departedShifts: [{ role: "called_off" }],
    } as never);
    expect(classifyCalmWeek([called])).toMatchObject({ calledOff: true });
  });
});

describe("weekTense", () => {
  it("places the week against today", () => {
    expect(weekTense(LAST_WEEK, TODAY)).toBe("past");
    expect(weekTense(NEXT_WEEK, TODAY)).toBe("ahead");
    expect(weekTense({ startDate: "2026-12-06", endDate: "2026-12-12" }, TODAY)).toBe("current");
  });
});

describe("calmWeekHeadline", () => {
  /** Each name on its own run of days from the week's Monday, in order. */
  const absent = (names: string[], startDate: string, calledOff = false) => {
    const datesByName: Record<string, string[]> = {};
    let day = 1;
    for (const name of names) {
      datesByName[name] = [addDays(startDate, day), addDays(startDate, day + 1)];
      day += 2;
    }
    return { kind: "absent" as const, names, datesByName, calledOff };
  };
  const say = (
    names: string[],
    tense: "past" | "ahead",
    startDate = tense === "past" ? LONG_AGO.startDate : LATER.startDate,
  ) => calmWeekHeadline({ week: absent(names, startDate), tense, startDate, todayDate: TODAY });

  it("looks back on a past week, never with Enjoy", () => {
    expect(say(["Vacation"], "past")).toMatchObject({
      headline: "You were on vacation that week",
      headlines: expect.arrayContaining([
        "Hope your vacation was a good one",
        "Hope the time away did you good",
      ]),
      line: "Vacation · Nov 2 - 3",
      lines: expect.arrayContaining(["Vacation · Nov 2 - 3"]),
      scene: "vacation",
    });
    expect(say(["Sick"], "past").headline).toBe("You were out that week");
    expect(say(["Bereavement"], "past").headline).toBe("You were off that week");
    expect(say(["Day Off"], "past", LAST_WEEK.startDate)).toMatchObject({
      headline: "You had last week off",
      scene: "off",
    });
    expect(say(["FMLA"], "past").headline).toBe("You were on leave that week");
  });

  it("looks ahead to a happy week, counting the days, and only a happy one", () => {
    expect(say(["Vacation"], "ahead").headlines).toEqual([
      "Enjoy your vacation!",
      "Vacation starts Dec\u00a021",
      "Your vacation begins on Dec\u00a021",
      "9 days until your vacation",
      "Vacation countdown: 9 days",
      "You'll be on vacation that week",
      "Vacation is on the horizon",
      "Time to find your sunglasses",
      "Start practicing your out-of-office",
    ]);
    expect(say(["Day Off"], "ahead").headline).toBe("Enjoy your days off!");
    expect(say(["Sick"], "ahead").headlines).toEqual([
      "You're out that week",
      "No shifts that week",
      "You're off that week",
    ]);
    expect(say(["Vacation", "Sick"], "ahead")).toMatchObject({
      headline: "No shifts that week",
      line: "Vacation · Dec 21 - 22, Sick · Dec 23 - 24",
    });
    expect(say(["Suspension"], "ahead", NEXT_WEEK.startDate).headline).toBe("No shifts next week");
  });

  it("gives no dates for an absence that fills the week, whose range already says them", () => {
    const startDate = LATER.startDate;
    const wholeWeek = {
      kind: "absent" as const,
      names: ["Vacation"],
      datesByName: { Vacation: Array.from({ length: 7 }, (_, day) => addDays(startDate, day)) },
      calledOff: false,
    };
    const said = calmWeekHeadline({ week: wholeWeek, tense: "ahead", startDate, todayDate: TODAY });
    expect((said.lines ?? []).every((line) => line === "Vacation")).toBe(true);
  });

  it("calls a Friday or Monday off a long weekend", () => {
    const friday = {
      kind: "absent" as const,
      names: ["Day Off"],
      datesByName: { "Day Off": ["2026-12-18"] },
      calledOff: false,
    };
    expect(
      calmWeekHeadline({
        week: friday,
        tense: "ahead",
        startDate: NEXT_WEEK.startDate,
        todayDate: TODAY,
      }).headlines,
    ).toContain("Coming up: a long weekend");
  });

  it("names each absence and its days under the sentence", () => {
    expect(say(["Vacation", "Day Off"], "ahead")).toMatchObject({
      headline: "Enjoy your vacation!",
      line: "Vacation · Dec 21 - 22, Day Off · Dec 23 - 24",
    });
    expect(say(["Day Off", "Vacation"], "ahead").line).toBe(
      "Day Off · Dec 21 - 22, Vacation · Dec 23 - 24",
    );
  });

  it("keeps a call-off quiet", () => {
    expect(
      calmWeekHeadline({
        week: absent(["Vacation"], NEXT_WEEK.startDate, true),
        tense: "ahead",
        startDate: NEXT_WEEK.startDate,
        todayDate: TODAY,
      }),
    ).toMatchObject({
      headline: "No shifts next week",
      line: "Vacation · Dec 14 - 15 · Called off",
    });
  });

  it("says a holiday in a happy or free week still to come", () => {
    const christmas = { enjoy: "Enjoy a merry little Christmas!", gentle: "this Christmas" };
    const ahead = (week: Parameters<typeof calmWeekHeadline>[0]["week"]) =>
      calmWeekHeadline({
        week,
        tense: "ahead",
        startDate: LATER.startDate,
        todayDate: TODAY,
        holiday: christmas,
      }).headline;
    expect(ahead({ kind: "free" })).toBe("Nothing scheduled that week yet");
    expect(ahead(absent(["Vacation"], LATER.startDate))).toBe("Enjoy a merry little Christmas!");
    expect(ahead(absent(["Sick"], LATER.startDate))).toBe("You're out that week");
    expect(ahead(absent(["Jury Duty"], LATER.startDate))).toBe("You have jury duty that week");
  });

  it("never says back, an em dash, or a cheer for a hard week", () => {
    const names = ["Vacation", "Sick", "Bereavement", "FMLA", "PTO", "Jury Duty", "Training"];
    for (const tense of ["past", "ahead"] as const) {
      for (const name of names) {
        for (const headline of say([name], tense).headlines) {
          expect(headline).not.toMatch(/\bback\b|—/i);
          if (name === "Sick" || name === "Bereavement") expect(headline).not.toMatch(/Enjoy|!/);
        }
      }
    }
  });
});

describe("weekHoliday", () => {
  it("looks from today on, and not at all in a past week", () => {
    const christmas = { id: "christmas", enjoy: "Enjoy a merry little Christmas!" } as Holiday;
    vi.mocked(holidaysOn).mockImplementation((date) => (date === "2026-12-25" ? [christmas] : []));
    expect(weekHoliday(LATER, TODAY)).toBe(christmas);
    expect(weekHoliday(LAST_WEEK, TODAY)).toBe(null);
    vi.mocked(holidaysOn).mockImplementation(() => []);
  });

  it("lets a bigger day win over the first day of winter and Christmas Eve", () => {
    const named = (id: string) => ({ id, enjoy: id }) as Holiday;
    vi.mocked(holidaysOn).mockImplementation((date) =>
      date === "2026-12-21"
        ? [named("winter")]
        : date === "2026-12-24"
          ? [named("christmas_eve")]
          : date === "2026-12-25"
            ? [named("christmas")]
            : [],
    );
    expect(weekHoliday(LATER, TODAY)?.id).toBe("christmas");
    expect(weekHoliday({ startDate: "2026-12-20", endDate: "2026-12-22" }, TODAY)?.id).toBe(
      "winter",
    );
    vi.mocked(holidaysOn).mockImplementation(() => []);
  });
});

describe("buildCalmWeek", () => {
  it("is the owner's past empty week: free, in the past tense", () => {
    expect(week(LONG_AGO, [], [shift("2026-12-14")])).toEqual({
      headline: "You had that week free",
      headlines: expect.arrayContaining([
        "You had that week free",
        "You had that week to yourself",
        "Nothing was on your schedule that week",
        "Hope the free time did you good",
      ]),
      line: "Unscheduled",
      lines: expect.any(Array),
      scene: "other",
      next: { label: "Next shift", when: "Monday, 7:00 AM", date: "2026-12-14" },
      isWeekEmpty: true,
      isWeek: true,
      seasonDate: "2026-11-04",
    });
    // Every sentence, however it puts it, has the week named under it.
    const said = week(LONG_AGO, [], [shift("2026-12-14")])!;
    expect(new Set(said.lines)).toEqual(new Set(["Unscheduled"]));
  });

  it("promises nothing of an empty week ahead until a later shift shows it is published", () => {
    expect(week(NEXT_WEEK, [])).toMatchObject({
      headline: "No shifts yet",
      headlines: expect.arrayContaining(["Your schedule is still cooking"]),
      line: "Your shifts show here once they're published.",
      next: null,
      isUnpublished: true,
    });
    expect(week(NEXT_WEEK, [], [shift("2026-12-21")])).toMatchObject({
      headline: "Nothing scheduled next week yet",
      line: "Unscheduled",
    });
    expect(week(NEXT_WEEK, [], [shift("2026-12-21")])?.isUnpublished).toBeUndefined();
  });

  it("speaks of a week away on one absence by its name", () => {
    expect(week(LONG_AGO, days("2026-11-02", 5, "Vacation"))).toMatchObject({
      headline: "You were on vacation that week",
      isWeekEmpty: false,
      scene: "vacation",
    });
    expect(week(LATER, days("2026-12-20", 7, "Vacation"))).toMatchObject({
      headline: "Enjoy your vacation!",
    });
  });

  it("leaves a week with work in it, and today's own week, to the usual Home", () => {
    expect(week(LONG_AGO, [shift("2026-11-03")])).toBe(null);
    expect(week({ startDate: "2026-12-06", endDate: "2026-12-12" }, [])).toBe(null);
  });
});
