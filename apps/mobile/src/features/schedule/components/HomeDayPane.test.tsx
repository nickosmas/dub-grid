import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("../lib/useMyNextShift", () => ({ useMyNextShift: () => undefined }));
vi.mock("../../../shared/components/Screen", () => ({
  Screen: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

let HomeDayPane: (typeof import("./HomeDayPane"))["HomeDayPane"];

beforeAll(async () => {
  ({ HomeDayPane } = await import("./HomeDayPane"));
});

const colleague = (date: string) =>
  ({
    employeeId: "emp-2",
    employeeName: "Sarah Jenkins",
    date,
    segments: [],
  }) as unknown as MobileScheduleEntry;

function show(date: string, teamEntries: MobileScheduleEntry[]) {
  render(
    <HomeDayPane
      currentTime="09:00"
      date={date}
      entries={[]}
      requests={[]}
      teamEntries={teamEntries}
      todayDate="2026-12-16"
      viewerId="emp-1"
      onOpenEntry={vi.fn()}
    />,
  );
}

describe("a day with nothing of yours beside Home's week", () => {
  it("says so, with who works it, and never that nothing needs you", () => {
    show("2026-12-16", [colleague("2026-12-16")]);

    expect(screen.getByText("Nothing scheduled today")).toBeInTheDocument();
    expect(screen.getByLabelText("Who's working today, 1 person")).toBeInTheDocument();
    expect(screen.queryByText(/needs you/)).not.toBeInTheDocument();
  });

  it("promises nothing of a day ahead", () => {
    show("2026-12-18", [colleague("2026-12-16")]);
    expect(screen.getByText("Nothing scheduled Friday yet")).toBeInTheDocument();
    expect(screen.queryByText(/once they're published/)).not.toBeInTheDocument();
  });

  it("says shifts are still to come in a week nobody has published", () => {
    show("2026-12-18", []);
    expect(screen.getByText("Your shifts show here once they're published.")).toBeInTheDocument();
  });

  it("looks back at a day that has passed", () => {
    show("2026-12-14", [colleague("2026-12-14")]);
    expect(screen.getByText("Nothing scheduled Monday")).toBeInTheDocument();
    expect(screen.getByLabelText("Who worked Monday, 1 person")).toBeInTheDocument();
  });
});
