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

let CoverageExpandedScreen: (typeof import("../../app/(tabs)/home/coverage"))["default"];

beforeAll(async () => {
  CoverageExpandedScreen = (await import("../../app/(tabs)/home/coverage")).default;
});

function makeSection(overrides: Record<string, unknown> = {}) {
  return {
    focusAreaId: 1,
    focusAreaName: "ICU",
    requiredTotal: 10,
    filledTotal: 8,
    pct: 80,
    openSlots: 2,
    ...overrides,
  };
}

describe("CoverageExpandedScreen", () => {
  beforeEach(() => {
    useExpandedDashboardQuery.mockReset();
  });

  it("shows a loading state while the dashboard query is loading", async () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: { isLoading: true, isError: false, data: undefined },
      bootstrapQuery: { isLoading: true, data: undefined },
    });

    render(<CoverageExpandedScreen />);

    // Gated now, so nothing paints for the first beat and a warm cache
    // never flashes a skeleton it immediately replaces.
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();
    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    expect(screen.queryByText("Loading coverage")).not.toBeInTheDocument();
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

    render(<CoverageExpandedScreen />);

    expect(screen.getByText("Couldn't load coverage")).toBeInTheDocument();
  });

  it("shows the empty state when there are no coverage sections", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: false,
        data: { coverageBySection: [], metrics: { coverageWindow: "published" } },
      },
      bootstrapQuery: { isLoading: false, data: { currentOrg: { labels: {} } } },
    });

    render(<CoverageExpandedScreen />);

    expect(screen.getByText("No coverage to track yet")).toBeInTheDocument();
  });

  it("says an unpublished period is not published yet", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: false,
        data: { coverageBySection: [], metrics: { coverageWindow: "unpublished" } },
      },
      bootstrapQuery: { isLoading: false, data: { currentOrg: { labels: {} } } },
    });

    render(<CoverageExpandedScreen />);

    expect(screen.getByText("Not published yet")).toBeInTheDocument();
    expect(screen.queryByText("No coverage to track yet")).not.toBeInTheDocument();
  });

  it("lists each area worst first, with the week's staffing above", () => {
    useExpandedDashboardQuery.mockReturnValue({
      dashboardQuery: {
        isLoading: false,
        isError: false,
        data: {
          coverageBySection: [
            makeSection({
              focusAreaId: 1,
              focusAreaName: "ICU",
              openSlots: 0,
              filledTotal: 10,
              pct: 100,
            }),
            makeSection({
              focusAreaId: 2,
              focusAreaName: "Med-Surg",
              openSlots: 3,
              filledTotal: 7,
              pct: 70,
            }),
          ],
          metrics: { coverageWindow: "published" },
        },
      },
      bootstrapQuery: { isLoading: false, data: { currentOrg: { labels: {} } } },
    });

    render(<CoverageExpandedScreen />);

    expect(screen.getByText("May 10 - 16 · 17 of 20 shifts staffed")).toBeInTheDocument();
    const areas = screen.getAllByRole("button").map((row) => row.getAttribute("aria-label"));
    expect(areas).toEqual(["Med-Surg, 3 short", "ICU, Fully staffed"]);
  });
});
