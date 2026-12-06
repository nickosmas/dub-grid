import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomeMonthGrid from "./HomeMonthGrid";
import type { HomeMonthCard, HomeMonthWeek } from "./homeMonthModel";

function card(key: string): HomeMonthCard {
  return {
    key,
    title: "Day Shift",
    time: "7 AM - 3:30 PM",
    detail: null,
    fill: "#fff",
    ink: "#000",
  };
}

describe("HomeMonthGrid", () => {
  it("draws each day's shifts with no change tag (item 62)", () => {
    const day = (dateKey: string) => ({
      dateKey,
      label: dateKey.slice(-1),
      inMonth: true,
      isToday: false,
      isWeekend: false,
    });
    const weeks: HomeMonthWeek[] = [
      {
        key: "w1",
        cells: [
          { kind: "day", key: "a", span: 1, days: [day("2026-12-01")], cards: [card("a")] },
          {
            kind: "day",
            key: "b",
            span: 1,
            days: [day("2026-12-02")],
            cards: [card("b")],
          },
          { kind: "day", key: "c", span: 1, days: [day("2026-12-03")], cards: [card("c")] },
        ],
      },
    ];
    render(<HomeMonthGrid title="December" year="2026" weeks={weeks} onPickDay={() => {}} />);
    expect(screen.getAllByText("Day Shift")).toHaveLength(3);
    expect(screen.queryByText("New")).not.toBeInTheDocument();
    expect(screen.queryByText("Changed")).not.toBeInTheDocument();
  });
});
