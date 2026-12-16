import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import {
  formatShiftmateNames,
  formatStartsIn,
  formatTimeLeft,
  getHeroTiming,
} from "./scheduleScreenHelpers";

const entry = (date: string) => ({ date }) as unknown as MobileScheduleEntry;

describe("formatStartsIn", () => {
  it("says hours and minutes within a day", () => {
    expect(formatStartsIn(365, 0)).toBe("in 6h 5m");
    expect(formatStartsIn(360, 0)).toBe("in 6h");
  });

  it("says minutes in the last hour, then starting now", () => {
    expect(formatStartsIn(25, 0)).toBe("in 25 min");
    expect(formatStartsIn(4, 0)).toBe("Starting now");
  });

  it("says Tomorrow a day or more out, and nothing two days out", () => {
    expect(formatStartsIn(30 * 60, 1)).toBe("Tomorrow");
    expect(formatStartsIn(54 * 60, 2)).toBe(null);
  });
});

describe("formatTimeLeft", () => {
  it("says hours and minutes, then minutes in the last hour", () => {
    expect(formatTimeLeft(190)).toBe("3h 10m left");
    expect(formatTimeLeft(45)).toBe("45 min left");
    expect(formatTimeLeft(0)).toBe("1 min left");
  });
});

describe("getHeroTiming", () => {
  it("counts down to a shift later today", () => {
    expect(
      getHeroTiming(entry("2026-12-16"), "07:00", "15:30", "upcoming", "2026-12-16", "00:55"),
    ).toEqual({ label: "in 6h 5m", progress: null });
  });

  it("counts across midnight to tonight's overnight shift", () => {
    expect(
      getHeroTiming(entry("2026-12-16"), "23:00", "07:00", "upcoming", "2026-12-16", "00:55")
        ?.label,
    ).toBe("in 22h 5m");
  });

  it("says Tomorrow for a shift a day or more away", () => {
    expect(
      getHeroTiming(entry("2026-12-17"), "07:00", "15:30", "upcoming", "2026-12-16", "00:55")
        ?.label,
    ).toBe("Tomorrow");
  });

  it("gives no countdown two or more days out", () => {
    expect(
      getHeroTiming(entry("2026-12-18"), "07:00", "15:30", "upcoming", "2026-12-16", "00:55"),
    ).toBe(null);
  });

  it("gives the time left and how far through while on duty", () => {
    const timing = getHeroTiming(
      entry("2026-12-16"),
      "07:00",
      "15:30",
      "active",
      "2026-12-16",
      "12:20",
    );
    expect(timing?.label).toBe("3h 10m left");
    expect(timing?.progress).toBeCloseTo(320 / 510);
  });

  it("keeps counting an overnight shift after midnight", () => {
    expect(
      getHeroTiming(entry("2026-12-16"), "23:00", "07:00", "active", "2026-12-17", "01:20")?.label,
    ).toBe("5h 40m left");
  });
});

describe("formatShiftmateNames", () => {
  it("names up to three by first name", () => {
    expect(formatShiftmateNames(["Kevin Donovan"])).toBe("Kevin");
    expect(formatShiftmateNames(["Kevin Donovan", "Margaret Sullivan"])).toBe("Kevin and Margaret");
    expect(formatShiftmateNames(["Kevin D", "Margaret S", "Diane P"])).toBe(
      "Kevin, Margaret and Diane",
    );
  });

  it("names two and counts the rest past three", () => {
    expect(
      formatShiftmateNames(["Kevin D", "Margaret S", "Diane P", "Nathan R", "Ana L", "Joe K"]),
    ).toBe("Kevin, Margaret and 4 more");
  });
});
