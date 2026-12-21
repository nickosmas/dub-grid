import { getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({ useNavigation: () => ({}) }));
vi.mock("react-native", () => ({ BackHandler: { addEventListener: vi.fn() } }));

const { calmReveal, isRevealedWeek } = await import("./useCalmOpen");

const TODAY = "2026-12-14";

describe("calmReveal", () => {
  it("opens the week holding a later next shift, marking no day", () => {
    expect(calmReveal("2026-12-22", TODAY)).toEqual({
      weekStart: getScheduleRangeForDate("2026-12-22").startDate,
    });
  });

  it("opens this week when there is no next shift", () => {
    const reveal = calmReveal(null, TODAY);
    expect(isRevealedWeek(reveal, getScheduleRangeForDate(TODAY).startDate)).toBe(true);
  });
});
