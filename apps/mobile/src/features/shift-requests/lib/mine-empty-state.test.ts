import { describe, expect, it } from "vitest";
import { getMineEmptyState } from "./mine-empty-state";

describe("getMineEmptyState", () => {
  it("points someone who can see the Schedule tab there", () => {
    expect(getMineEmptyState({ canViewScheduleTab: true, hasOwnShifts: true })).toEqual({
      title: "Nothing needs you",
      body: "Open shifts you can pick up show here. To drop or swap a shift, open it in Schedule.",
    });
  });

  it("points someone without the Schedule tab to Home, where their shifts are", () => {
    expect(getMineEmptyState({ canViewScheduleTab: false, hasOwnShifts: true }).body).toBe(
      "Open shifts you can pick up show here. To drop or swap a shift, open it on Home.",
    );
  });

  it("names no place to someone on no schedule", () => {
    expect(getMineEmptyState({ canViewScheduleTab: true, hasOwnShifts: false }).body).toBe(
      "Open shifts you can pick up show here.",
    );
  });
});
