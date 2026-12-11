import { describe, expect, it } from "vitest";
import { draftDatedNeeds, publishedDatedNeeds, type DayStaffingNeed } from "./day-staffing-needs";

const need = (overrides: Partial<DayStaffingNeed>): DayStaffingNeed => ({
  focusAreaId: 1,
  shiftId: 2,
  jobId: 3,
  date: "2026-12-08",
  needed: null,
  draftNeeded: null,
  ...overrides,
});

describe("day staffing needs", () => {
  it("shows staff only what they can see", () => {
    expect(
      publishedDatedNeeds([need({ draftNeeded: 2 }), need({ date: "2026-12-09", needed: 1 })]),
    ).toEqual([{ focusAreaId: 1, shiftId: 2, jobId: 3, date: "2026-12-09", needed: 1 }]);
  });

  it("counts the people in an editor's drafts", () => {
    expect(
      draftDatedNeeds([
        need({ needed: 1, draftNeeded: 3 }),
        need({ date: "2026-12-09", needed: 2 }),
      ]),
    ).toMatchObject([{ needed: 3 }, { needed: 2 }]);
    expect(draftDatedNeeds([need({ needed: 2, draftNeeded: 0 })])).toMatchObject([{ needed: 0 }]);
  });
});
