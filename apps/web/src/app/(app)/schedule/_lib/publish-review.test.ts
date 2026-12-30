import { describe, expect, it } from "vitest";
import type { ShiftMap } from "@/types";
import { changedDraftDays, draftMarks } from "./publish-review";

const range = { startDateKey: "2026-12-27", endDateKey: "2027-01-02" };

function draft(jobId: number, extra: Partial<ShiftMap[string]> = {}): ShiftMap[string] {
  return {
    draftKind: "new",
    segments: [{ shiftId: 1, jobId, position: 0 }],
    ...extra,
  } as ShiftMap[string];
}

describe("changedDraftDays", () => {
  it("names an edited, an added and a withdrawn draft by date, and nothing else", () => {
    const before = draftMarks(
      { "a_2026-12-28": draft(1), "b_2026-12-31": draft(1), "c_2026-12-27": draft(1) },
      {},
      range,
    );
    const after = draftMarks(
      {
        "a_2026-12-28": draft(1),
        "b_2026-12-31": draft(1, { customStartTime: "09:00", customEndTime: "17:00" }),
        "d_2026-12-29": draft(2),
      },
      {},
      range,
    );
    expect(changedDraftDays(before, after)).toEqual([
      "c_2026-12-27",
      "d_2026-12-29",
      "b_2026-12-31",
    ]);
  });

  it("counts a schedule note on the person's day", () => {
    const notes = (status: "draft" | "published") => ({
      "a_2026-12-28_7": [{ indicatorTypeId: 4, status }],
    });
    const shown = draftMarks({}, notes("published"), range);
    expect(changedDraftDays(shown, draftMarks({}, notes("draft"), range))).toEqual([
      "a_2026-12-28",
    ]);
  });

  it("ignores published days and days outside the period", () => {
    const shifts = {
      "a_2026-12-28": draft(1, { draftKind: null }),
      "a_2027-01-03": draft(1),
    };
    expect(draftMarks(shifts, {}, range).size).toBe(0);
  });
});
