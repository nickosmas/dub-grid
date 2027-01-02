import { describe, expect, it } from "vitest";
import type { FocusArea, JobDefinition, ShiftCategory } from "@/types";
import { placementWarnings } from "./placement-warnings";

const lookups = {
  shiftCategories: [
    { id: 1, name: "Day Shift", focusAreaId: 1 },
    { id: 2, name: "Evening Shift", focusAreaId: 1 },
  ] as ShiftCategory[],
  focusAreas: [{ id: 1, name: "North Wing" }] as FocusArea[],
  jobs: [] as JobDefinition[],
};
const overtime = {
  limit: "hours" as const,
  start: "2026-12-27",
  end: "2027-01-02",
  days: 5,
  hours: 44,
};
const day = { shiftId: 1, jobId: null };

describe("placementWarnings", () => {
  it("says an Only preference is broken, then the work limit", () => {
    const warnings = placementWarnings(
      { firstName: "Vincent", shift: { mode: "only", shiftIds: [2] } },
      [day, day],
      [overtime],
      lookups,
    );
    expect(warnings).toEqual([
      {
        lead: "Day Shift is outside Vincent's preference.",
        detail: "Shift preference: Only Evening Shift",
      },
      { lead: "Vincent goes into overtime.", detail: "44 hours the week of Sun, Dec 27." },
    ]);
  });

  it("stays quiet for a preference that isn't Only", () => {
    expect(
      placementWarnings(
        { firstName: "Vincent", shift: { mode: "prefers", shiftIds: [2] } },
        [day],
        [],
        lookups,
      ),
    ).toEqual([]);
  });

  it("speaks to the viewer as you", () => {
    expect(
      placementWarnings({ firstName: "Vincent", isSelf: true }, [day], [overtime], lookups)[0]!
        .lead,
    ).toBe("You go into overtime.");
  });
});
