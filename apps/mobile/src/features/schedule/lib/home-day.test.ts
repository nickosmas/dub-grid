import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import {
  hasOwnWeekShift,
  offersTeamView,
  showsWeekCard,
  workingThatDay,
  workingThatWeek,
} from "./home-day";

const entry = (employeeId: string, date: string, extra: Partial<MobileScheduleEntry> = {}) =>
  ({ employeeId, date, ...extra }) as MobileScheduleEntry;

describe("workingThatDay", () => {
  it("lists everyone on that day but the viewer, once each", () => {
    const team = [
      entry("me", "2026-11-03"),
      entry("ana", "2026-11-03"),
      entry("ana", "2026-11-03"),
      entry("ben", "2026-11-04"),
    ];
    expect(workingThatDay(team, "2026-11-03", "me").map((e) => e.employeeId)).toEqual(["ana"]);
  });
});

describe("hasOwnWeekShift", () => {
  it("counts shifts, never a whole-day absence or a removed shift", () => {
    expect(hasOwnWeekShift([])).toBe(false);
    expect(
      hasOwnWeekShift([
        entry("me", "2026-12-21", { absenceTypeId: 4 } as Partial<MobileScheduleEntry>),
      ]),
    ).toBe(false);
    expect(
      hasOwnWeekShift([
        entry("me", "2026-12-21", { change: { kind: "deleted" } } as Partial<MobileScheduleEntry>),
      ]),
    ).toBe(false);
    expect(hasOwnWeekShift([entry("me", "2026-12-22")])).toBe(true);
  });
});

describe("workingThatWeek", () => {
  it("counts each person once and leaves out the viewer, absences and removals", () => {
    const team = [
      entry("me", "2026-11-10"),
      entry("ana", "2026-11-10"),
      entry("ana", "2026-11-11"),
      entry("ben", "2026-11-12", { absenceTypeId: 4 } as Partial<MobileScheduleEntry>),
    ];
    expect(workingThatWeek(team, "me").map((person) => person.employeeId)).toEqual(["ana"]);
  });
});

describe("showsWeekCard", () => {
  const TODAY = "2026-12-10";
  const item = (absenceTypeId: number | null) =>
    ({
      entry: { state: { kind: absenceTypeId ? "absence" : "worked", absenceTypeId } },
    }) as unknown as NonNullable<Parameters<typeof showsWeekCard>[0]["featured"]>;
  const shows = (
    startDate: string,
    endDate: string,
    absenceTypeId: number | null,
    hasItems = true,
  ) =>
    showsWeekCard({
      range: { startDate, endDate },
      todayDate: TODAY,
      featured: hasItems ? item(absenceTypeId) : null,
      hasItems,
    });

  it("leaves a past week to its days", () => {
    expect(shows("2026-11-29", "2026-12-05", null)).toBe(false);
    expect(shows("2026-11-29", "2026-12-05", 4)).toBe(false);
  });

  it("leads a week ahead with a shift, never an absence", () => {
    expect(shows("2026-12-13", "2026-12-19", null)).toBe(true);
    expect(shows("2026-12-13", "2026-12-19", 4)).toBe(false);
  });

  it("keeps this week's card, and any empty week's", () => {
    expect(shows("2026-12-06", "2026-12-12", 4)).toBe(true);
    expect(shows("2026-11-29", "2026-12-05", null, false)).toBe(true);
  });
});

describe("offersTeamView", () => {
  const absent = (id: string) =>
    entry(id, "2026-11-10", { absenceTypeId: 4 } as Partial<MobileScheduleEntry>);
  it("offers Team while anyone, you included, works that week", () => {
    expect(
      offersTeamView({ entries: [], teamEntries: [entry("ana", "2026-11-10")], known: true }),
    ).toBe(true);
    expect(
      offersTeamView({ entries: [entry("me", "2026-11-10")], teamEntries: [], known: true }),
    ).toBe(true);
  });
  it("hides it when nobody works, absences alone included", () => {
    expect(offersTeamView({ entries: [], teamEntries: [], known: true })).toBe(false);
    expect(
      offersTeamView({ entries: [absent("me")], teamEntries: [absent("ana")], known: true }),
    ).toBe(false);
  });
  it("keeps it until the week is known", () => {
    expect(offersTeamView({ entries: [], teamEntries: [], known: false })).toBe(true);
  });
});
