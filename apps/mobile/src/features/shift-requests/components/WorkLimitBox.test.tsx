import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

const { WorkLimitBox } = await import("./WorkLimitBox");

const jane = {
  employeeId: "emp-jane",
  name: "Jane Morgan",
  breaks: [{ limit: "hours" as const, hours: 48, start: "2026-11-22", end: "2026-11-28" }],
  days: [
    { dateKey: "2026-11-22", hours: null },
    { dateKey: "2026-11-23", hours: 8 },
  ],
};

describe("WorkLimitBox", () => {
  it("names the person and opens to their hours for each day", () => {
    render(<WorkLimitBox people={[jane]} />);
    expect(screen.getByText("One person to check")).toBeTruthy();
    const row = screen.getByRole("button");
    expect(row.textContent).toContain("Jane Morgan goes into overtime.");
    expect(row.textContent).toContain("48 hours the week of Sun, Nov 22.");
    expect(screen.queryByText("8 h")).toBeNull();
    fireEvent.click(row);
    expect(screen.getByText("8 h")).toBeTruthy();
    expect(screen.getByText("Off")).toBeTruthy();
  });

  it("draws nothing when nobody goes past a limit", () => {
    render(<WorkLimitBox people={[]} />);
    expect(screen.queryByText(/to check/)).toBeNull();
  });
});
