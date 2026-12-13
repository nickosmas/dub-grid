import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { absenceDay, absenceRun, freeDay } from "./calm-day";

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
  absenceRun(entries, date, read);

describe("absenceRun", () => {
  const vacation = ["02", "03", "04"].map((day) => absence(`2026-12-${day}`, "Vacation"));

  it("names the whole run from any day in it", () => {
    const run = { first: "2026-12-02", last: "2026-12-04" };
    expect(runOf(vacation, "2026-12-03")).toEqual(run);
    expect(runOf(vacation, "2026-12-04")).toEqual(run);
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
  const day = (name: string, date: string, more: Partial<Parameters<typeof absenceDay>[0]> = {}) =>
    absenceDay({ name, date, todayDate: TODAY, run: null, calledOff: false, ...more });

  it("never leads with the raw name, which reads quietly under the sentence", () => {
    // The owner's Oct 26: a day off, opened from Your week weeks later.
    expect(day("Off", "2026-10-26", { run: { first: "2026-10-26", last: "2026-10-27" } })).toEqual({
      headline: "You had the day to yourself",
      headlines: expect.arrayContaining([
        "You had the day to yourself",
        "Hope the rest did you good",
        "That day was all yours",
        "Hope the day off treated you well",
      ]),
      line: "Off · Oct 26 - 27",
      lines: expect.arrayContaining(["Off · Oct 26 - 27", "Oct 26 - 27"]),
      scene: "off",
    });
  });

  it("speaks in the moment today, and looks ahead to a day to come", () => {
    expect(day("Vacation", TODAY).headline).toBe("Enjoy your vacation!");
    expect(day("Vacation", "2026-12-14").headlines.slice(0, 4)).toEqual([
      "Vacation starts Monday",
      "Coming up: a long weekend",
      "4 days until your vacation",
      "Your vacation begins on Monday",
    ]);
    expect(
      day("Vacation", "2026-12-15", { run: { first: "2026-12-14", last: "2026-12-16" } }).headlines,
    ).toEqual([
      "Day 2 of your vacation",
      "You'll be on vacation on Tuesday",
      "Still on vacation on Tuesday",
      "Still in vacation mode on Tuesday",
    ]);
    expect(day("Sick", "2026-12-11").headline).toBe("Time set aside tomorrow");
  });

  it("stays gentle for sick and bereavement days, whenever they fall", () => {
    for (const date of ["2026-12-01", TODAY, "2026-12-14"]) {
      for (const name of ["Sick", "Bereavement"]) {
        for (const headline of day(name, date).headlines) {
          expect(headline).not.toMatch(/Enjoy|!/);
        }
      }
    }
    expect(day("Bereavement", "2026-12-01").scene).toBe("bereave");
  });

  it("stays quiet after a call-off, and says so under it", () => {
    expect(day("Vacation", "2026-12-01", { calledOff: true })).toMatchObject({
      headline: "No shift that day",
      line: "Vacation · Called off",
      scene: "other",
    });
  });
});

describe("freeDay", () => {
  const free = (date: string, more: Partial<Parameters<typeof freeDay>[0]> = {}) =>
    freeDay({ date, todayDate: TODAY, isPublished: true, away: null, ...more }).headline;

  it("says you're free, whichever side of today", () => {
    expect(free("2026-12-09")).toBe("You had a whole day free");
    expect(free(TODAY)).toBe("You have the whole day free");
    expect(free("2026-12-12")).toBe("You have the day free on Saturday");
  });

  it("doesn't call a day free before its schedule is out", () => {
    expect(free("2026-12-12", { isPublished: false })).toBe("No shift yet");
    expect(free("2026-12-01", { isPublished: false })).toBe("You had a whole day free");
  });

  it("says you're away until you're back", () => {
    const away = { returnDate: "2026-12-14" };
    expect(free("2026-12-12", { away })).toBe("You're away");
    expect(free("2026-12-14", { away })).toBe("You have the day free on Monday");
    expect(free("2026-12-09", { away })).toBe("You had a whole day free");
  });
});
