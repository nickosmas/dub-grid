import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DateTile } from "./date-tile";

const TODAY = "2026-12-22";

describe("DateTile", () => {
  it("reddens today's number", () => {
    render(<DateTile date={TODAY} todayKey={TODAY} />);
    expect(screen.getByText("TUE")).not.toHaveClass("dg-today-number");
    expect(screen.getByText("22")).toHaveClass("dg-today-number");
  });

  it("names the month outside this week and leaves the number plain", () => {
    render(<DateTile date="2027-01-15" todayKey={TODAY} />);
    expect(screen.getByText("JAN")).toBeInTheDocument();
    expect(screen.getByText("15")).not.toHaveClass("dg-today-number");
  });

  it("keeps the weekday where the month is already named", () => {
    render(<DateTile date="2027-01-15" todayKey={TODAY} monthShown />);
    expect(screen.getByText("FRI")).toBeInTheDocument();
  });
});
