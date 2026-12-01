import { describe, expect, it } from "vitest";
import { getHeroStatus, heroStatusLabel } from "./hero-status";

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
