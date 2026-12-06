import { describe, expect, it } from "vitest";
import { getMineEmptyState } from "./mine-empty-state";

describe("getMineEmptyState", () => {
  it("sends someone who can see the Schedule tab there", () => {
    expect(getMineEmptyState({ canViewScheduleTab: true, hasOwnShifts: true })).toEqual({
      title: "Nothing needs you",
      body: "Open shifts you can pick up show here. To drop or swap a shift, open it in Schedule.",
      action: { label: "Go to Schedule", href: "/(tabs)/team" },
    });
  });

  it("sends someone without the Schedule tab to Home, where their shifts are", () => {
    expect(getMineEmptyState({ canViewScheduleTab: false, hasOwnShifts: true })).toMatchObject({
      body: "Open shifts you can pick up show here. To drop or swap a shift, open it on Home.",
      action: { label: "Go to Home", href: "/(tabs)/home" },
    });
  });

  it("offers no shortcut to someone on no schedule", () => {
    const state = getMineEmptyState({ canViewScheduleTab: true, hasOwnShifts: false });

    expect(state.action).toBeNull();
    expect(state.body).toBe("Open shifts you can pick up show here.");
  });
});
