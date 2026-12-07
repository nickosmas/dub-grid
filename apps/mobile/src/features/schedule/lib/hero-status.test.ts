import { describe, expect, it } from "vitest";
import {
  getHeroStatus,
  getMeHeroHeading,
  getSegmentHeroStatuses,
  heroStatusLabel,
  showsHeroStatus,
} from "./hero-status";

const base = {
  isAbsence: false,
  date: "2026-12-01",
  start: "07:00",
  end: "15:30",
  todayDate: "2026-12-01",
};

describe("getHeroStatus", () => {
  it("reads an absence as away on any day", () => {
    expect(getHeroStatus({ ...base, isAbsence: true, now: "10:00" })).toBe("away");
  });

  it("reads other days by the date", () => {
    expect(getHeroStatus({ ...base, date: "2026-12-02", now: "10:00" })).toBe("upcoming");
    expect(getHeroStatus({ ...base, date: "2026-11-30", now: "10:00" })).toBe("scheduled");
  });

  it("reads today by the clock", () => {
    expect(getHeroStatus({ ...base, now: "06:30" })).toBe("upcoming");
    expect(getHeroStatus({ ...base, now: "10:00" })).toBe("active");
    expect(getHeroStatus({ ...base, now: "16:00" })).toBe("scheduled");
  });

  it("keeps an overnight shift live after its start", () => {
    expect(getHeroStatus({ ...base, start: "23:00", end: "07:00", now: "23:30" })).toBe("active");
  });
});

describe("heroStatusLabel", () => {
  it("names each status", () => {
    expect(heroStatusLabel("active")).toBe("On duty");
    expect(heroStatusLabel("upcoming")).toBe("Upcoming");
    expect(heroStatusLabel("scheduled")).toBe("Scheduled");
    expect(heroStatusLabel("away")).toBe("Away");
  });
});

describe("showsHeroStatus", () => {
  it("shows only Upcoming, On duty and Away", () => {
    expect(showsHeroStatus("upcoming")).toBe(true);
    expect(showsHeroStatus("active")).toBe(true);
    expect(showsHeroStatus("away")).toBe(true);
    expect(showsHeroStatus("scheduled")).toBe(false);
  });
});

describe("getHeroStatus and the next shift", () => {
  const next = { date: "2026-12-03", time: "07:00" };
  const shift = (date: string, start = "07:00") => ({
    ...base,
    date,
    start,
    end: "15:00",
    todayDate: "2026-12-01",
    now: "09:00",
  });

  it("calls only the next shift Upcoming", () => {
    expect(getHeroStatus({ ...shift("2026-12-03"), nextShift: next })).toBe("upcoming");
    expect(getHeroStatus({ ...shift("2026-12-20"), nextShift: next })).toBe("scheduled");
    expect(getHeroStatus({ ...shift("2026-12-20"), nextShift: null })).toBe("scheduled");
  });

  it("says Upcoming while the next shift isn't known yet", () => {
    expect(getHeroStatus(shift("2026-12-20"))).toBe("upcoming");
  });
});

describe("getSegmentHeroStatuses", () => {
  const day = { date: "2026-12-01", todayDate: "2026-12-01" };
  const double = [
    { start: "07:00", end: "15:30" },
    { start: "15:30", end: "00:00" },
  ];

  it("puts On duty on the running shift and Upcoming on the next", () => {
    expect(getSegmentHeroStatuses({ ...day, segments: double, now: "10:00" })).toEqual([
      "active",
      "upcoming",
    ]);
    expect(getSegmentHeroStatuses({ ...day, segments: double, now: "18:00" })).toEqual([
      "scheduled",
      "active",
    ]);
  });

  it("reads a break between the shifts as on duty for neither", () => {
    const split = [
      { start: "07:00", end: "11:00" },
      { start: "15:00", end: "19:00" },
    ];
    expect(getSegmentHeroStatuses({ ...day, segments: split, now: "12:00" })).toEqual([
      "scheduled",
      "upcoming",
    ]);
  });

  it("gives Upcoming to one shift only", () => {
    expect(getSegmentHeroStatuses({ ...day, segments: double, now: "06:00" })).toEqual([
      "upcoming",
      "scheduled",
    ]);
    expect(
      getSegmentHeroStatuses({ ...day, date: "2026-12-03", segments: double, now: "10:00" }),
    ).toEqual(["upcoming", "scheduled"]);
  });
});

describe("getMeHeroHeading", () => {
  it("names the shift card only while a request waits above it", () => {
    expect(getMeHeroHeading("upcoming", false)).toBeNull();
    expect(getMeHeroHeading("active", false)).toBeNull();
    expect(getMeHeroHeading("upcoming", true)).toBe("Up next");
    expect(getMeHeroHeading("active", true)).toBe("On now");
  });

  it("says neither next nor now for a later shift or an absence", () => {
    expect(getMeHeroHeading("scheduled", true)).toBe("Your schedule");
    expect(getMeHeroHeading("away", true)).toBe("Your schedule");
  });

  it("leaves the empty state without a heading", () => {
    expect(getMeHeroHeading("empty", true)).toBeNull();
  });
});
