import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("../lib/useMyNextShift", () => ({ useMyNextShift: () => undefined }));
vi.mock("../../../shared/components/Screen", () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("./FreeDayPage", () => ({
  FreeDayPage: ({ date, footOnly }: { date: string; footOnly?: unknown }) => (
    <div data-testid="free-day">{`${date} ${footOnly ? "foot only" : "whole page"}`}</div>
  ),
}));
vi.mock("./AbsenceDayPage", () => ({
  AbsenceDayPage: ({ entry, footOnly }: { entry: MobileScheduleEntry; footOnly?: unknown }) => (
    <div data-testid="absence-day">{`${entry.date} ${footOnly ? "foot only" : "whole page"}`}</div>
  ),
}));

let HomeDayPane: (typeof import("./HomeDayPane"))["HomeDayPane"];

beforeAll(async () => {
  ({ HomeDayPane } = await import("./HomeDayPane"));
});

const vacation = (date: string) =>
  ({
    employeeId: "emp-1",
    employeeName: "Nic Kosmas",
    date,
    absenceTypeId: 4,
    absenceTypeName: "Vacation",
    segments: [],
  }) as unknown as MobileScheduleEntry;

const tone = { primary: "#fff", secondary: "#eee" } as never;

function show(date: string, entries: MobileScheduleEntry[], calmTone: unknown = tone) {
  render(
    <HomeDayPane
      calmTone={calmTone as never}
      currentTime="09:00"
      date={date}
      entries={entries}
      requests={[]}
      teamEntries={[]}
      timeZone="America/Los_Angeles"
      todayDate="2026-12-16"
      viewerId="emp-1"
      onOpenEntry={vi.fn()}
    />,
  );
}

describe("a day with no shift of yours beside Home's week", () => {
  it("keeps only the free day's foot, since Home wears its picture and words (owner, 2026-12-22)", () => {
    show("2026-12-18", []);
    expect(screen.getByTestId("free-day")).toHaveTextContent("2026-12-18 foot only");
    expect(screen.queryByText(/Nothing scheduled/)).not.toBeInTheDocument();
  });

  it("keeps only the absence's foot", () => {
    show("2026-12-18", [vacation("2026-12-18")]);
    expect(screen.getByTestId("absence-day")).toHaveTextContent("2026-12-18 foot only");
  });

  it("draws nothing of its own until Home wears the day", () => {
    show("2026-12-18", [], null);
    expect(screen.queryByTestId("free-day")).not.toBeInTheDocument();
    expect(screen.queryByText(/Nothing scheduled/)).not.toBeInTheDocument();
  });
});

describe("a day with two shifts beside Home's week", () => {
  it("draws each shift once, on a card of its own", () => {
    const segment = (shiftId: number, shiftName: string, startTime: string, endTime: string) => ({
      shiftId,
      jobId: 1,
      shiftName,
      jobName: "Nurse",
      startTime,
      endTime,
    });
    show("2026-12-18", [
      {
        employeeId: "emp-1",
        employeeName: "Nic Kosmas",
        date: "2026-12-18",
        indicators: [],
        segments: [
          segment(1, "Day Shift", "07:00", "11:00"),
          segment(2, "Evening Shift", "15:00", "19:00"),
        ],
      } as unknown as MobileScheduleEntry,
    ]);
    expect(screen.getAllByTestId("me-hero-card")).toHaveLength(2);
    expect(screen.getAllByText("Day Shift")).toHaveLength(1);
    expect(screen.getAllByText("Evening Shift")).toHaveLength(1);
    expect(screen.queryByText("2 shifts")).not.toBeInTheDocument();
  });
});
