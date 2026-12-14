import { getScheduleRangeForDate } from "@dubgrid/schedule-core";
import { describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({ useNavigation: () => ({}) }));
vi.mock("react-native", () => ({ BackHandler: { addEventListener: vi.fn() } }));

const { calmReveal, isRevealedWeek } = await import("./useCalmOpen");

const TODAY = "2026-12-14";

describe("calmReveal", () => {
  it("opens today's week without marking today, since its blue date marks it", () => {
    expect(calmReveal(TODAY, TODAY)).toEqual({
      weekStart: getScheduleRangeForDate(TODAY).startDate,
      markedDate: null,
    });
  });

  it("marks a later next-shift day in its own week", () => {
    expect(calmReveal("2026-12-22", TODAY)).toEqual({
      weekStart: getScheduleRangeForDate("2026-12-22").startDate,
      markedDate: "2026-12-22",
    });
  });

  it("opens this week with nothing marked when there is no next shift", () => {
    const reveal = calmReveal(null, TODAY);
    expect(reveal.markedDate).toBeNull();
    expect(isRevealedWeek(reveal, getScheduleRangeForDate(TODAY).startDate)).toBe(true);
  });
});
