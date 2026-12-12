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
    ).toEqual({ kind: "absent", names: ["Vacation", "Day Off"], calledOff: false });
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
  const say = (
    names: string[],
    tense: "past" | "ahead",
    startDate = tense === "past" ? LONG_AGO.startDate : LATER.startDate,
  ) =>
    calmWeekHeadline({
      week: { kind: "absent", names, calledOff: false },
      tense,
      startDate,
      todayDate: TODAY,
    });

  it("tells a past week in the past tense, never with Enjoy", () => {
    expect(say(["Vacation"], "past")).toMatchObject({
      headline: "You were on vacation that week",
      line: null,
      scene: "vacation",
    });
    expect(say(["Sick"], "past").headline).toBe("You were out sick that week");
    expect(say(["Bereavement"], "past").headline).toBe("You took the time you needed");
    expect(say(["Day Off"], "past", LAST_WEEK.startDate)).toMatchObject({
      headline: "You had last week off",
      scene: "off",
    });
    expect(say(["FMLA"], "past").headline).toBe("You were on leave that week");
  });

  it("enjoys a happy week ahead, and only a happy one", () => {
    expect(say(["Vacation"], "ahead").headline).toBe("Enjoy your vacation!");
    expect(say(["Day Off"], "ahead").headline).toBe("Enjoy your days off!");
    expect(say(["Sick"], "ahead").headline).toBe("Take care");
    expect(say(["Vacation", "Sick"], "ahead")).toMatchObject({
      headline: "No shifts that week",
      line: "Vacation, Sick",
    });
    expect(say(["Suspension"], "ahead", NEXT_WEEK.startDate).headline).toBe("No shifts next week");
  });

  it("names the other absences the sentence leaves out", () => {
    expect(say(["Vacation", "Day Off"], "ahead")).toMatchObject({
      headline: "Enjoy your vacation!",
      line: "Day Off",
    });
    expect(say(["Day Off", "Vacation"], "ahead")).toMatchObject({
      headline: "Enjoy your days off!",
      line: "Vacation",
    });
  });

  it("keeps a call-off quiet", () => {
    expect(
      calmWeekHeadline({
        week: { kind: "absent", names: ["Vacation"], calledOff: true },
        tense: "ahead",
        startDate: NEXT_WEEK.startDate,
        todayDate: TODAY,
      }),
    ).toMatchObject({
      headline: "No shifts next week",
      line: "Vacation. Your call-off was approved.",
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
    expect(ahead({ kind: "free" })).toBe("Enjoy a merry little Christmas!");
    expect(ahead({ kind: "absent", names: ["Vacation"], calledOff: false })).toBe(
      "Enjoy a merry little Christmas!",
    );
    expect(ahead({ kind: "absent", names: ["Sick"], calledOff: false })).toBe(
      "Take care this Christmas",
    );
    expect(ahead({ kind: "absent", names: ["Jury Duty"], calledOff: false })).toBe(
      "You have jury duty that week",
    );
  });

  it("never says back or an em dash", () => {
    const names = ["Vacation", "Sick", "Bereavement", "FMLA", "PTO", "Jury Duty", "Training"];
    for (const tense of ["past", "ahead"] as const) {
      for (const name of names) {
        const { headline } = say([name], tense);
        expect(headline).not.toMatch(/\bback\b|—/i);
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
      headline: "You were free that week",
      line: null,
      scene: "other",
      next: { label: "Next shift", when: "Monday, 7:00 AM", date: "2026-12-14" },
      isWeekEmpty: true,
      isWeek: true,
    });
  });

  it("says a free week ahead may not be published, unless a later shift shows it is", () => {
    expect(week(NEXT_WEEK, [])).toMatchObject({
      headline: "You're free next week",
      line: "Your shifts show here once they're published.",
      next: null,
    });
    expect(week(NEXT_WEEK, [], [shift("2026-12-21")])).toMatchObject({ line: null });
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
