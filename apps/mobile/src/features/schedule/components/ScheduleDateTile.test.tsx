import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { mobileColors } from "../../../shared/theme/tokens";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

// The test build drops text styles, so the color each text ends up with is kept as data.
vi.mock("../../../shared/components/Text", () => ({
  Text: ({ children, style }: { children?: ReactNode; style?: unknown }) => {
    const color = [style]
      .flat(Infinity)
      .reduce<string | undefined>(
        (last, entry) => (entry as { color?: string } | null)?.color ?? last,
        undefined,
      );
    return <span data-color={color}>{children}</span>;
  },
}));

const { ScheduleDateTile } = await import("./ScheduleDateTile");
const { WeekDayLabel } = await import("./WeekDayLabel");
const { MonthDayCell } = await import("./MonthDayCell");

const TODAY = "2026-12-22";
const colorOf = (text: string) => screen.getByText(text).getAttribute("data-color");
const todayCell = { date: TODAY, dayLabel: "22", isToday: true, isSelected: false };

describe("today in red", () => {
  it("reddens the date box's day and leaves its weekday gray", () => {
    render(<ScheduleDateTile date={TODAY} todayDate={TODAY} />);
    expect(colorOf("TUE")).toBe(mobileColors.textSubtle);
    expect(colorOf("22")).toBe(mobileColors.todayText);
  });

  it("leaves another day's box, which names its month, unmarked", () => {
    render(<ScheduleDateTile date="2027-01-15" todayDate={TODAY} />);
    expect(colorOf("JAN")).toBe(mobileColors.textSubtle);
    expect(colorOf("15")).toBe(mobileColors.textPrimary);
  });

  it("reddens the day on Home's week", () => {
    render(<WeekDayLabel date={TODAY} isToday />);
    expect(colorOf("TUE")).not.toBe(mobileColors.todayText);
    expect(colorOf("22")).toBe(mobileColors.todayText);
  });

  it("reddens the Schedule's date, white on the red circle once chosen", () => {
    const { rerender } = render(<MonthDayCell day={todayCell} dateLabel="" onPress={() => {}} />);
    expect(colorOf("22")).toBe(mobileColors.todayText);
    rerender(
      <MonthDayCell day={{ ...todayCell, isSelected: true }} dateLabel="" onPress={() => {}} />,
    );
    expect(colorOf("22")).toBe(mobileColors.textInverse);
  });
});
