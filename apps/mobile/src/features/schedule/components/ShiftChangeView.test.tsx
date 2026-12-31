import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { describeShiftChange, type ShiftChangeShiftInput } from "@dubgrid/schedule-core";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

let ShiftChangeCard: (typeof import("./ShiftChangeView"))["ShiftChangeCard"];

beforeAll(async () => {
  ({ ShiftChangeCard } = await import("./ShiftChangeView"));
});

function shift(overrides: Partial<ShiftChangeShiftInput> = {}): ShiftChangeShiftInput {
  return {
    kind: "shift",
    key: "1:10",
    shiftName: "Day Shift",
    jobName: "Registered Nurse",
    focusAreaName: "Skilled Nursing",
    start: "07:00",
    end: "15:00",
    ...overrides,
  };
}

const evening = shift({ key: "2:10", shiftName: "Evening Shift", start: "15:00", end: "23:00" });

describe("ShiftChangeCard (46d)", () => {
  it("shows Before and After with every field and marks what changed", () => {
    const change = describeShiftChange(
      { items: [shift(), evening] },
      { items: [shift({ end: "11:00" })] },
      { date: "2026-10-22" },
    );
    render(<ShiftChangeCard change={change} />);

    expect(screen.getByText("Before · 16 hrs")).toBeInTheDocument();
    expect(screen.getByText("After · 4 hrs")).toBeInTheDocument();
    expect(screen.getByText("Shift 2")).toBeInTheDocument();
    expect(screen.getByText("Removed")).toBeInTheDocument();
    expect(
      screen.getByLabelText(
        /^Before: Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 3:00 PM \(8 hrs\); Evening Shift .*After: Day Shift · Registered Nurse · Skilled Nursing · 7:00 AM - 11:00 AM \(4 hrs\)/,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("7:00 AM").length).toBeGreaterThan(0);
  });

  it("shows a day with nothing left as Removed, on one side", () => {
    const change = describeShiftChange({ items: [shift()] }, { items: [] }, { date: "2026-10-22" });
    render(<ShiftChangeCard change={change} />);

    expect(screen.getByText("Removed")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Removed: Day Shift · Registered Nurse/)).toBeInTheDocument();
    for (const absent of ["Before", "After", "No shift"]) {
      expect(screen.queryByText(absent)).not.toBeInTheDocument();
    }
  });

  it("shows a day that had nothing as New, without Before and After", () => {
    const change = describeShiftChange({ items: [] }, { items: [shift()] }, { date: "2026-10-22" });
    render(<ShiftChangeCard change={change} />);

    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.queryByText("Before")).not.toBeInTheDocument();
    expect(screen.queryByText("No shift")).not.toBeInTheDocument();
    expect(screen.queryByText("Added")).not.toBeInTheDocument();
  });
});
