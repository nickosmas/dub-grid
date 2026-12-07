import { describe, expect, it } from "vitest";
import {
  draftDatedNeeds,
  hasUnpublishedNeeds,
  openShiftDraftCounts,
  publishedDatedNeeds,
  type DayStaffingNeed,
} from "./day-staffing-needs";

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
  it("shows staff only published counts", () => {
    expect(
      publishedDatedNeeds([need({ draftNeeded: 2 }), need({ date: "2026-12-09", needed: 1 })]),
    ).toEqual([{ focusAreaId: 1, shiftId: 2, jobId: 3, date: "2026-12-09", needed: 1 }]);
  });

  it("gives the draft an editor's change over what was published", () => {
    expect(
      draftDatedNeeds([
        need({ needed: 1, draftNeeded: 3 }),
        need({ date: "2026-12-09", needed: 2 }),
      ]),
    ).toMatchObject([{ needed: 3 }, { needed: 2 }]);
    expect(draftDatedNeeds([need({ needed: 2, draftNeeded: 0 })])).toMatchObject([{ needed: 0 }]);
  });

  it("knows when a change is waiting to be published", () => {
    expect(hasUnpublishedNeeds([need({ needed: 2 })])).toBe(false);
    expect(hasUnpublishedNeeds([need({ needed: 2, draftNeeded: 2 })])).toBe(false);
    expect(hasUnpublishedNeeds([need({ draftNeeded: 0 })])).toBe(false);
    expect(hasUnpublishedNeeds([need({ draftNeeded: 1 })])).toBe(true);
    expect(hasUnpublishedNeeds([need({ needed: 2, draftNeeded: 0 })])).toBe(true);
  });

  it("counts the open shifts a publish would add and remove in its window", () => {
    const window = { startDateKey: "2026-12-07", endDateKey: "2026-12-13" };
    expect(
      openShiftDraftCounts(
        [
          need({ draftNeeded: 2 }),
          need({ jobId: 4, needed: 3, draftNeeded: 1 }),
          need({ jobId: 5, needed: 1 }),
          need({ jobId: 6, needed: 1, draftNeeded: 1 }),
          need({ date: "2026-12-20", draftNeeded: 4 }),
        ],
        window,
      ),
    ).toEqual({ added: 2, removed: 2, changes: 2 });
  });
});
