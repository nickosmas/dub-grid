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
    noteMarks: [],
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
    render(
      <HomeMonthGrid
        title="December"
        year="2026"
        weeks={weeks}
        indicatorTypes={[]}
        isDark={false}
        onPickDay={() => {}}
      />,
    );
    expect(screen.getAllByText("Day Shift")).toHaveLength(3);
    expect(screen.queryByText("New")).not.toBeInTheDocument();
    expect(screen.queryByText("Changed")).not.toBeInTheDocument();
  });

  it("marks a shift's notes with dots, as the schedule's Month does", () => {
    const weeks: HomeMonthWeek[] = [
      {
        key: "w1",
        cells: [
          {
            kind: "day",
            key: "a",
            span: 1,
            days: [
              {
                dateKey: "2026-12-01",
                label: "1",
                inMonth: true,
                isToday: false,
                isWeekend: false,
              },
            ],
            cards: [
              {
                ...card("a"),
                noteMarks: [
                  { indicatorTypeId: 1, state: "published" },
                  { indicatorTypeId: 2, state: "published" },
                ],
              },
            ],
          },
        ],
      },
    ];
    render(
      <HomeMonthGrid
        title="December"
        year="2026"
        weeks={weeks}
        indicatorTypes={[
          { id: 1, orgId: "org", name: "Shower", color: "#378ADD", sortOrder: 0 },
          { id: 2, orgId: "org", name: "Training", color: "#D85A30", sortOrder: 1 },
        ]}
        isDark={false}
        onPickDay={() => {}}
      />,
    );
    expect(screen.getByRole("img", { name: "2 notes: Shower, Training" })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-note-mark]")).toHaveLength(2);
  });
});
