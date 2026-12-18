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

let OpenShiftsExpandedScreen: (typeof import("../../app/(tabs)/home/open-shifts"))["default"];

beforeAll(async () => {
  OpenShiftsExpandedScreen = (await import("../../app/(tabs)/home/open-shifts")).default;
});

function makeShift(overrides: Record<string, unknown> = {}) {
  return {
    id: "shift-1",
    date: "2026-05-12",
    focusAreaId: 1,
    focusAreaName: "ICU",
    needed: 1,
    urgency: "high",
    state: { kind: "open", segments: [] },
    presentation: {
      label: "D · N",
      segments: [{ shiftName: "Day Shift", jobName: "Nurse", startTime: null, endTime: null }],
      startTime: "07:00:00",
      endTime: "15:00:00",
    },
    canVolunteer: true,
    volunteerBlockReason: null,
    ...overrides,
  };
}

describe("OpenShiftsExpandedScreen", () => {
  beforeEach(() => {
    useExpandedDashboardQuery.mockReset();
  });

  it("shows a loading state while the dashboard query is loading", async () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: { isLoading: true, isError: false, data: undefined },
      bootstrapQuery: { isLoading: true, data: undefined },
    });

    render(<OpenShiftsExpandedScreen />);

    // Gated now, so nothing paints for the first beat and a warm cache
    // never flashes a skeleton it immediately replaces.
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();
    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    expect(screen.queryByText("Loading open shifts")).not.toBeInTheDocument();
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

    render(<OpenShiftsExpandedScreen />);

    expect(screen.getByText("Couldn't load short shifts")).toBeInTheDocument();
  });

  it("shows the empty state when there are no open shifts", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: false,
        data: { openShifts: [], metrics: { coverageWindow: "published" } },
      },
      bootstrapQuery: { isLoading: false, data: {} },
    });

    render(<OpenShiftsExpandedScreen />);

    // No filter is set, so the empty list is not the filter's doing.
    expect(screen.getByText("No open shifts right now")).toBeInTheDocument();
  });

  it("says an unpublished period is not published yet", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: false,
        data: { openShifts: [], metrics: { coverageWindow: "unpublished" } },
      },
      bootstrapQuery: { isLoading: false, data: {} },
    });

    render(<OpenShiftsExpandedScreen />);

    expect(screen.getByText("Not published yet")).toBeInTheDocument();
  });

  it("lists the week's short shifts by day, with how many each needs", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: false,
        data: {
          openShifts: [
            makeShift({ id: "shift-2", date: "2026-05-14", focusAreaName: "Med-Surg", needed: 2 }),
            makeShift({ id: "shift-1", date: "2026-05-12", focusAreaName: "ICU" }),
          ],
          metrics: { coverageWindow: "published" },
        },
      },
      bootstrapQuery: { isLoading: false, data: {} },
    });

    render(<OpenShiftsExpandedScreen />);

    expect(
      screen.getByText("3 staff needed · May 10 - 16. Tap a shift to offer it to someone."),
    ).toBeInTheDocument();
    const rows = screen.getAllByRole("button").map((row) => row.getAttribute("aria-label"));
    expect(rows).toEqual([
      "Tue 12, Day Shift · Nurse, 7:00 AM - 3:00 PM · ICU, 1 needed",
      "Thu 14, Day Shift · Nurse, 7:00 AM - 3:00 PM · Med-Surg, 2 needed",
    ]);
  });
});
