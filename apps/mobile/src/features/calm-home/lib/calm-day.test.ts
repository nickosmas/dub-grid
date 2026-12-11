import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { absenceDay, absenceRunDates, freeDay } from "./calm-day";

const absence = (date: string, name: string) =>
  ({
    employeeId: "me",
    date,
    change: null,
    state: { kind: "absence", absenceTypeId: 1 },
    presentation: { label: name, absenceTypeId: 1, name, segments: [] },
  }) as unknown as MobileScheduleEntry;
const READ = { startDate: "2026-11-18", endDate: "2026-12-18" };
const TODAY = "2026-12-10";
const runOf = (entries: MobileScheduleEntry[], date: string, read = READ) =>
  absenceRunDates(entries, date, read, TODAY);

describe("absenceRunDates", () => {
  const vacation = ["02", "03", "04"].map((day) => absence(`2026-12-${day}`, "Vacation"));

  it("names the whole run from any day in it", () => {
    expect(runOf(vacation, "2026-12-03")).toBe("Dec 2 - 4");
    expect(runOf(vacation, "2026-12-04")).toBe("Dec 2 - 4");
  });

  it("says nothing for one day, and stops at another absence", () => {
    expect(runOf([absence("2026-12-03", "Sick")], "2026-12-03")).toBeNull();
    expect(runOf([...vacation, absence("2026-12-05", "Sick")], "2026-12-05")).toBeNull();
  });

  it("claims no dates when the run may go on past what was read", () => {
    expect(
      runOf(vacation, "2026-12-03", { startDate: "2026-11-18", endDate: "2026-12-04" }),
    ).toBeNull();
  });
});

describe("absenceDay", () => {
  it("leads with the absence's own name over its picture", () => {
    expect(absenceDay({ name: "Vacation", dates: "Dec 2 - 4", calledOff: false })).toEqual({
      headline: "Vacation",
      line: "Dec 2 - 4",
      scene: "vacation",
    });
    expect(absenceDay({ name: "Bereavement", dates: null, calledOff: false }).scene).toBe(
      "bereave",
    );
  });

  it("stays quiet after a call-off", () => {
    expect(absenceDay({ name: "Vacation", dates: null, calledOff: true })).toEqual({
      headline: "Vacation",
      line: "Your call-off was approved.",
      scene: "other",
    });
  });
});

describe("freeDay", () => {
  const free = (date: string, more: Partial<Parameters<typeof freeDay>[0]> = {}) =>
    freeDay({ date, todayDate: TODAY, isPublished: true, away: null, ...more }).headline;

  it("says you're free, whichever side of today", () => {
    expect(free("2026-12-09")).toBe("You were free");
    expect(free(TODAY)).toBe("You're free today");
    expect(free("2026-12-12")).toBe("You're free");
  });

  it("doesn't call a day free before its schedule is out", () => {
    expect(free("2026-12-12", { isPublished: false })).toBe("No shift yet");
    expect(free("2026-12-01", { isPublished: false })).toBe("You were free");
  });

  it("says you're away until you're back", () => {
    const away = { returnDate: "2026-12-14" };
    expect(free("2026-12-12", { away })).toBe("You're away");
    expect(free("2026-12-14", { away })).toBe("You're free");
    expect(free("2026-12-09", { away })).toBe("You were free");
  });
});
