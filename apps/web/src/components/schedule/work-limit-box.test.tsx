import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { WorkLimitPerson } from "@dubgrid/schedule-core";
import { WorkLimitBox, workLimitTitle } from "./work-limit-box";

const person = (employeeId: string): WorkLimitPerson => ({
  employeeId,
  breaks: [
    { limit: "row", days: 6, start: "2026-12-28", end: "2027-01-02" },
    { limit: "hours", hours: 42.5, start: "2026-12-27", end: "2027-01-02" },
  ],
  days: [
    { dateKey: "2026-12-27", hours: null },
    { dateKey: "2026-12-28", hours: 8.5 },
    { dateKey: "2026-12-29", hours: 0 },
  ],
});
const words = { personName: (id: string) => (id === "me" ? "You" : id) };

describe("WorkLimitBox", () => {
  it("counts people in words", () => {
    expect(workLimitTitle(1)).toBe("One person to check");
    expect(workLimitTitle(2)).toBe("Two people to check");
    expect(workLimitTitle(12)).toBe("12 people to check");
  });

  it("names a person once and speaks to the viewer", () => {
    const { rerender } = render(<WorkLimitBox people={[person("Laura")]} words={words} />);
    expect(screen.getByRole("button")).toHaveTextContent(
      "Laura works six days in a row.Mon, Dec 28 to Sat, Jan 2.They go into overtime.42.5 hours the week of Sun, Dec 27.",
    );
    rerender(<WorkLimitBox people={[person("me")]} words={words} />);
    expect(screen.getByRole("button")).toHaveTextContent("You work six days in a row.");
    expect(screen.getByRole("button")).toHaveTextContent("You go into overtime.");
  });

  it("opens the person's days on request", () => {
    render(<WorkLimitBox people={[person("Laura")]} words={words} />);
    expect(screen.queryByRole("list", { name: "Laura's days" })).toBeNull();
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("Sunday, December 27: off")).toBeInTheDocument();
    expect(screen.getByText("Monday, December 28: 8.5 hours")).toBeInTheDocument();
    expect(screen.getByText("Tuesday, December 29: working")).toBeInTheDocument();
  });

  it("shows five people, then everyone", () => {
    render(<WorkLimitBox people={["a", "b", "c", "d", "e", "f"].map(person)} words={words} />);
    expect(screen.queryByText("f")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all 6" }));
    expect(screen.getByText("f")).toBeInTheDocument();
  });
});
