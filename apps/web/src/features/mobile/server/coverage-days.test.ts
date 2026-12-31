import { describe, expect, it } from "vitest";
import type { Employee } from "@/types";
import { countsTowardCoverageOn, isCountedInCoverage } from "./coverage-days";

const person = (fields: Partial<Employee>) =>
  ({ id: "ana", status: "active", ...fields }) as Employee;

describe("isCountedInCoverage", () => {
  it("counts everyone active and anyone away with a return date", () => {
    expect(isCountedInCoverage(person({}))).toBe(true);
    expect(isCountedInCoverage(person({ status: "inactive", awayUntil: "2026-12-20" }))).toBe(true);
    expect(isCountedInCoverage(person({ status: "inactive", awayUntil: null }))).toBe(false);
    expect(isCountedInCoverage(person({ status: "removed" }))).toBe(false);
  });
});

describe("countsTowardCoverageOn", () => {
  const away = person({
    status: "inactive",
    awayUntil: "2026-12-20",
    statusChangedAt: "2026-12-10T06:00:00.000Z",
  });

  it("counts someone before they went away and from the day they're back", () => {
    // 6 AM UTC on the 10th is still the 9th in Los Angeles.
    expect(countsTowardCoverageOn(away, "2026-12-08", "America/Los_Angeles")).toBe(true);
    expect(countsTowardCoverageOn(away, "2026-12-09", "America/Los_Angeles")).toBe(false);
    expect(countsTowardCoverageOn(away, "2026-12-19", "America/Los_Angeles")).toBe(false);
    expect(countsTowardCoverageOn(away, "2026-12-20", "America/Los_Angeles")).toBe(true);
  });

  it("leaves out a planned Away's days", () => {
    const planned = person({
      plannedStatus: "away",
      plannedFrom: "2026-12-12",
      plannedUntil: "2026-12-15",
    });
    expect(countsTowardCoverageOn(planned, "2026-12-11")).toBe(true);
    expect(countsTowardCoverageOn(planned, "2026-12-12")).toBe(false);
    expect(countsTowardCoverageOn(planned, "2026-12-15")).toBe(true);
  });
});
