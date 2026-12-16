import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { formatShiftmateNames, getHeroTiming } from "./scheduleScreenHelpers";

const entry = (date: string) => ({ date }) as unknown as MobileScheduleEntry;

describe("getHeroTiming", () => {
  it("counts down to a shift later today", () => {
    expect(
      getHeroTiming(entry("2026-12-16"), "07:00", "15:30", "upcoming", "2026-12-16", "00:55"),
    ).toEqual({ kind: "startsIn", value: "6h 5m", label: "Starts in 6h 5m", progress: null });
  });

  it("counts minutes in the last hour", () => {
    expect(
      getHeroTiming(entry("2026-12-16"), "07:00", "15:30", "upcoming", "2026-12-16", "06:35")
        ?.value,
    ).toBe("25m");
  });

  it("counts across midnight to tonight's overnight shift", () => {
    expect(
      getHeroTiming(entry("2026-12-16"), "23:00", "07:00", "upcoming", "2026-12-16", "00:55")
        ?.label,
    ).toBe("Starts in 22h 5m");
  });

  it("counts days and hours to a shift days away", () => {
    expect(
      getHeroTiming(entry("2026-12-18"), "07:00", "15:30", "upcoming", "2026-12-16", "00:55")
        ?.value,
    ).toBe("2d 6h");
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
    expect(timing?.kind).toBe("left");
    expect(timing?.label).toBe("3h 10m left");
    expect(timing?.progress).toBeCloseTo(320 / 510);
  });

  it("never says no time left while the shift still runs", () => {
    expect(
      getHeroTiming(entry("2026-12-16"), "07:00", "15:30", "active", "2026-12-16", "15:29")?.value,
    ).toBe("1m");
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
