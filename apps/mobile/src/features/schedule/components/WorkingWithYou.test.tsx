import { render, screen } from "@testing-library/react";
import { beforeAll, expect, it, vi } from "vitest";
import type { MobileScheduleEntry, MobileScheduleEntrySegment } from "@dubgrid/contracts";
import { createReactNativeModule } from "../../../test/native";
import { getScheduleEntrySegments } from "../lib/schedule";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));

let WorkingWithYou: (typeof import("./WorkingWithYou"))["WorkingWithYou"];

beforeAll(async () => {
  ({ WorkingWithYou } = await import("./WorkingWithYou"));
});

const coworker = (
  id: string,
  employeeName: string,
  jobName: string | null,
  earlier: MobileScheduleEntrySegment[] = [],
) =>
  ({
    employeeId: id,
    employeeName,
    date: "2026-12-18",
    indicators: [],
    segments: [
      ...earlier,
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

it("names someone with two shifts by their job on the one you share", () => {
  const mine = coworker("me", "Me", "Nurse");
  const both = coworker("a", "Chloe Park", "Supervisor", [
    {
      shiftId: 2,
      jobId: 2,
      shiftName: "Night Shift",
      jobName: "Lead",
      startTime: "00:00",
      endTime: "06:00",
    } as MobileScheduleEntrySegment,
  ]);
  render(
    <WorkingWithYou
      people={[both]}
      shift={{
        key: "me",
        date: mine.date,
        entry: mine,
        segment: getScheduleEntrySegments(mine)[0],
      }}
    />,
  );
  expect(screen.getByText("Supervisor")).toBeInTheDocument();
  expect(screen.queryByText("Lead")).not.toBeInTheDocument();
});
