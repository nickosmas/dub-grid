import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HomeMonthGrid from "./HomeMonthGrid";
import type { HomeMonthCard, HomeMonthWeek } from "./homeMonthModel";

function card(key: string, change: HomeMonthCard["change"]): HomeMonthCard {
  return {
    key,
    title: "Day Shift",
    time: "7 AM - 3:30 PM",
    detail: null,
    fill: "#fff",
    ink: "#000",
    change,
  };
}

describe("HomeMonthGrid", () => {
  it("marks a new or changed shift with a word, not a dot", () => {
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
          { kind: "day", key: "a", span: 1, days: [day("2026-12-01")], cards: [card("a", "new")] },
          {
            kind: "day",
            key: "b",
            span: 1,
            days: [day("2026-12-02")],
            cards: [card("b", "modified")],
          },
          { kind: "day", key: "c", span: 1, days: [day("2026-12-03")], cards: [card("c", null)] },
        ],
      },
    ];
    render(<HomeMonthGrid title="December" year="2026" weeks={weeks} onPickDay={() => {}} />);
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.getByText("Changed")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /New|Changed/ })).not.toBeInTheDocument();
  });
});
