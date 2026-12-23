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
  FreeDayPage: ({ date, embedded }: { date: string; embedded?: boolean }) => (
    <div data-testid="free-day">{`${date} ${embedded ? "in the pane" : "pushed"}`}</div>
  ),
}));
vi.mock("./AbsenceDayPage", () => ({
  AbsenceDayPage: ({ entry, embedded }: { entry: MobileScheduleEntry; embedded?: boolean }) => (
    <div data-testid="absence-day">{`${entry.date} ${embedded ? "in the pane" : "pushed"}`}</div>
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

function show(date: string, entries: MobileScheduleEntry[]) {
  render(
    <HomeDayPane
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
  it("is the calm page for a free day, in the pane (owner, 2026-12-22)", () => {
    show("2026-12-18", []);
    expect(screen.getByTestId("free-day")).toHaveTextContent("2026-12-18 in the pane");
    expect(screen.queryByText(/Nothing scheduled/)).not.toBeInTheDocument();
  });

  it("is the calm page for an absence, in the pane", () => {
    show("2026-12-18", [vacation("2026-12-18")]);
    expect(screen.getByTestId("absence-day")).toHaveTextContent("2026-12-18 in the pane");
  });
});
