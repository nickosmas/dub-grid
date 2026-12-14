import { render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReactNativeModule,
  createSafeAreaContextModule,
  createNativeStackMock,
} from "../test/native";

const useExpandedDashboardQuery = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
// The rows navigate on press now, so the screen pulls in the router.
vi.mock("expo-router", async () => ({
  router: { push: vi.fn() },
  Stack: createNativeStackMock(await import("react")),
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));

vi.mock("react-native-safe-area-context", async () =>
  createSafeAreaContextModule(await import("react")),
);

vi.mock("../features/dashboard/hooks/useExpandedDashboardQuery", () => ({
  useExpandedDashboardQuery: () => ({
    heading: { title: "This week", dates: "May 10 - 16", isThisWeek: true },
    todayDate: "2026-05-11",
    range: { startDate: "2026-05-10", endDate: "2026-05-16" },
    timeZone: null,
    ...useExpandedDashboardQuery(),
  }),
}));

let StaffHoursExpandedScreen: (typeof import("../../app/(tabs)/home/staff-hours"))["default"];

beforeAll(async () => {
  StaffHoursExpandedScreen = (await import("../../app/(tabs)/home/staff-hours")).default;
});

function makeEntry(overrides: Record<string, unknown> = {}) {
  return {
    employeeId: "emp-1",
    employeeName: "Alex Rivera",
    totalHours: 48,
    daysWorked: 6,
    ...overrides,
  };
}

describe("StaffHoursExpandedScreen", () => {
  beforeEach(() => {
    useExpandedDashboardQuery.mockReset();
  });

  it("shows a loading state while the dashboard query is loading", async () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: { isLoading: true, isError: false, data: undefined },
      bootstrapQuery: { isLoading: true, data: undefined },
    });

    render(<StaffHoursExpandedScreen />);

    // Gated now, so nothing paints for the first beat and a warm cache
    // never flashes a skeleton it immediately replaces.
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();
    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    expect(screen.queryByText("Loading overtime watch")).not.toBeInTheDocument();
  });

  it("shows a retry state when the dashboard query fails", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: true,
        error: new Error("network down"),
        data: undefined,
        refetch: vi.fn(),
      },
      bootstrapQuery: { isLoading: false, data: {} },
    });

    render(<StaffHoursExpandedScreen />);

    expect(screen.getByText("Couldn't load hours")).toBeInTheDocument();
  });

  it("says nobody is scheduled when the week has no hours", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: { isLoading: false, isError: false, data: { teamHours: [] } },
      bootstrapQuery: { isLoading: false, data: {} },
    });

    render(<StaffHoursExpandedScreen />);

    expect(screen.getByText("Nobody scheduled")).toBeInTheDocument();
  });

  it("lists everyone busiest first against the 40-hour mark", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: false,
        data: {
          teamHours: [
            makeEntry({
              employeeId: "emp-1",
              employeeName: "Zoe Adams",
              totalHours: 44,
              daysWorked: 5,
            }),
            makeEntry({
              employeeId: "emp-2",
              employeeName: "Alex Rivera",
              totalHours: 24,
              daysWorked: 3,
            }),
          ],
        },
      },
      bootstrapQuery: { isLoading: false, data: {} },
    });

    render(<StaffHoursExpandedScreen />);

    expect(screen.getByText("May 10 - 16 · the line marks 40 hours")).toBeInTheDocument();
    const rows = screen.getAllByRole("button").map((row) => row.getAttribute("aria-label"));
    expect(rows).toEqual([
      "Zoe Adams, 44 hours, 5 days, past a limit",
      "Alex Rivera, 24 hours, 3 days",
    ]);
  });
});
