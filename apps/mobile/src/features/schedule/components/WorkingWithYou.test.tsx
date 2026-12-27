import { render, screen } from "@testing-library/react";
import { beforeAll, expect, it, vi } from "vitest";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));

let WorkingWithYou: (typeof import("./WorkingWithYou"))["WorkingWithYou"];

beforeAll(async () => {
  ({ WorkingWithYou } = await import("./WorkingWithYou"));
});

const coworker = (id: string, employeeName: string, jobName: string | null) =>
  ({
    employeeId: id,
    employeeName,
    date: "2026-12-18",
    indicators: [],
    segments: [
      {
        shiftId: 1,
        jobId: 1,
        shiftName: "Day Shift",
        jobName,
        startTime: "07:00",
        endTime: "15:30",
      },
    ],
  }) as unknown as MobileScheduleEntry;

it("names a coworker's job, and never the shift they share (owner, 2026-12-27)", () => {
  render(
    <WorkingWithYou
      people={[coworker("a", "Chloe Park", "Supervisor"), coworker("b", "Ava Nguyen", null)]}
    />,
  );
  expect(screen.getByText("Supervisor")).toBeInTheDocument();
  expect(screen.getByText("Ava Nguyen")).toBeInTheDocument();
  expect(screen.queryByText("Day Shift")).not.toBeInTheDocument();
});
