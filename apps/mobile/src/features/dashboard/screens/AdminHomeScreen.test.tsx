import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createSafeAreaContextModule } from "../../../test/native";
import type { ReactNode } from "react";
import type { CalmHome } from "../../calm-home/lib/calm-home";

const useSessionState = vi.fn();
const useBootstrap = vi.fn();
const useAdminDashboard = vi.fn();
const useMyHomeSections = vi.fn();
const invalidateQueries = vi.fn();
let capturedOnRefresh: (() => Promise<unknown>) | undefined;

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("react-native-safe-area-context", async () =>
  createSafeAreaContextModule(await import("react")),
);

const routerPush = vi.fn();

vi.mock("expo-router", () => ({
  router: { push: routerPush },
  useIsFocused: () => true,
  useNavigation: () => ({
    isFocused: () => true,
    getParent: () => undefined,
    addListener: () => () => {},
  }),
  // The split's bar, which holds only the alerts bell in the side column.
  Stack: Object.assign(() => null, {
    Screen: () => null,
    Toolbar: Object.assign(() => null, { Button: () => null, Icon: () => null, Badge: () => null }),
  }),
}));

// The split's panes only render on an open iPhone Duo.
vi.mock("../../schedule/screens/ShiftDetailScreen", () => ({ default: () => null }));
vi.mock("../../schedule/components/DayOverview", () => ({ DayOverview: () => null }));
vi.mock("../../schedule/components/HomeDayPane", () => ({ HomeDayPane: () => null }));
vi.mock("../../schedule/components/ScheduleChanges", () => ({ ScheduleChangesLine: () => null }));

let splitLayout: { listWidth: number; tall: boolean } | null = null;
vi.mock("../../../shared/layout/SplitView", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../shared/layout/SplitView")>()),
  useSplitLayout: () => splitLayout,
}));

vi.mock("../../../shared/providers/AuthSessionProvider", () => ({
  useSessionState,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../hooks/useAdminDashboard", () => ({
  useAdminDashboard,
}));

// The calm page has its own tests; these are for a day with work in it, but for
// the switch a week nobody has published leaves out.
let calmHome: CalmHome | null = null;
let calmDeciding = false;
vi.mock("../../calm-home/hooks/useCalmHome", () => ({
  useCalmHome: () => ({ calm: calmHome, deciding: calmDeciding }),
}));

// The day picked beside the week on the open iPhone Duo, when it holds no shift of yours.
let homeDayCalm: CalmHome | null = null;
vi.mock("../../schedule/components/useHomeDayCalm", () => ({
  useHomeDayCalm: ({ enabled }: { enabled: boolean }) => (enabled ? homeDayCalm : null),
}));

vi.mock("../hooks/useMyHomeSections", () => ({
  useMyHomeSections,
}));

const usePrefetchAdjacentHomeWeeks = vi.fn();

vi.mock("../hooks/usePrefetchAdjacentHomeWeeks", () => ({
  usePrefetchAdjacentHomeWeeks,
}));

// The sections have their own tests; here only whether and where they show,
// and for which period.
vi.mock("../components/MyHomeSections", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../components/MyHomeSections")>()),
  MyHomeSections: ({
    range,
    calm,
  }: {
    range: { startDate: string; endDate: string };
    calm?: {
      chrome: { onOpenWeek: (date: string | null) => void };
      team?: ReactNode;
    } | null;
  }) => (
    <div>
      my-home-sections
      {calm ? (
        <button onClick={() => calm.chrome.onOpenWeek(null)} type="button">
          open-my-week
        </button>
      ) : null}
      {calm?.team}
      <span data-testid="my-home-range">{`${range.startDate}..${range.endDate}`}</span>
    </div>
  ),
}));

// useManualRefresh is exercised by its own unit tests — here we only need
// to capture the callback AdminHomeScreen builds, to prove the refresh
// wiring (dashboard, bootstrap and You group refetch, plus the dashboard
// cache-prefix invalidation) is correct.
vi.mock("../../../shared/hooks/useManualRefresh", () => ({
  useManualRefresh: (onRefresh: () => Promise<unknown>) => {
    capturedOnRefresh = onRefresh;
    return { isRefreshing: false, refresh: onRefresh };
  },
}));

const setQueryData = vi.fn();

vi.mock("../../../shared/lib/query-client", () => ({
  queryClient: { invalidateQueries, setQueryData },
}));

let AdminHomeScreen: (typeof import("./AdminHomeScreen"))["AdminHomeScreen"];

// The screen's import graph is large; on a loaded machine it outlasts the default hook timeout.
beforeAll(async () => {
  AdminHomeScreen = (await import("./AdminHomeScreen")).AdminHomeScreen;
}, 60_000);

const EMPTY_DASHBOARD_DATA = {
  range: { startDate: "2026-05-11", endDate: "2026-05-17" },
  overtimeThresholdHours: 40,
  heroSummary: {
    statusLabel: "Healthy",
    title: "Nothing needs attention",
    description: "No open gaps or pending requests right now.",
  },
  metrics: {
    coveragePct: 96,
    openGapCount: 0,
    pendingApprovalsCount: 1,
    draftSummary: { newCount: 3, modifiedCount: 0, deletedCount: 0, total: 3 },
  },
  coverageBySection: [],
  openShifts: [],
  activity: [],
  staffHours: [],
  teamHours: [],
  lastPublished: null,
  actionQueue: [
    {
      id: "req-1",
      orgId: "org-1",
      type: "pickup",
      status: "pending_approval",
      requesterEmpId: "emp-1",
      requesterName: "Casey Lee",
      requesterShiftDate: "2026-05-12",
      requesterState: { kind: "worked", segments: [] },
      requesterPresentation: { label: "D", segments: [] },
      targetEmpId: null,
      targetName: null,
      targetShiftDate: null,
      absenceTypeId: null,
      parentRequestId: null,
      adminUserId: null,
      adminNote: null,
      expiresAt: "2026-05-12T00:00:00.000Z",
      resolvedAt: null,
      createdAt: "2026-05-10T00:00:00.000Z",
      updatedAt: "2026-05-10T00:00:00.000Z",
    },
  ],
};

function makeBootstrapData(overrides: {
  effectiveRole: string;
  focusAreaIds: number[];
  departmentIds: number[];
  canApproveShiftRequests?: boolean;
}) {
  return {
    effectiveRole: overrides.effectiveRole,
    permissions: { canApproveShiftRequests: overrides.canApproveShiftRequests ?? true },
    user: { firstName: "Jordan" },
    currentOrg: { name: "Acme Care", timezone: "America/Los_Angeles" },
    linkedEmployee: {
      focusAreaIds: overrides.focusAreaIds,
      departmentIds: overrides.departmentIds,
    },
  };
}

const refetchMine = vi.fn();

function makeMine(overrides: Record<string, unknown> = {}) {
  return {
    accessToken: "token-1",
    isOn: true,
    isResolved: true,
    isLoading: false,
    isSwitchingWeek: false,
    canViewTeam: true,
    linkedEmployeeId: "emp-me",
    timeZone: "America/Los_Angeles",
    entries: [{ id: "shift-1", employeeId: "emp-me", date: "2026-05-12" }],
    scheduleError: null,
    teamEntries: [],
    requests: [],
    openShifts: [],
    requestsError: null,
    scheduleResponse: undefined,
    refetch: refetchMine,
    ...overrides,
  };
}

// Off whenever the screen asks for it off, as the real hook is for a
// management-only admin.
function setMine(overrides: Record<string, unknown> = {}) {
  const mine = makeMine(overrides);
  useMyHomeSections.mockImplementation(({ enabled }: { enabled: boolean }) => ({
    ...mine,
    isOn: enabled && mine.isOn,
  }));
}

// The chosen view outlives a render, as it does in the app, so each test
// picks the one it needs.
function showView(label: "My schedule" | "Team") {
  fireEvent.click(screen.getByRole("button", { name: label }));
}

describe("AdminHomeScreen", () => {
  beforeEach(() => {
    useSessionState.mockReset();
    useBootstrap.mockReset();
    useAdminDashboard.mockReset();
    useMyHomeSections.mockReset();
    refetchMine.mockReset();
    setMine();
    invalidateQueries.mockReset();
    setQueryData.mockReset();
    routerPush.mockReset();
    capturedOnRefresh = undefined;
    calmHome = null;
    calmDeciding = false;
    splitLayout = null;
    useSessionState.mockReturnValue({ accessToken: "token-1" });
  });

  it("moves Team to My schedule on a week nobody has published, which offers no switch", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });
    const view = render(<AdminHomeScreen />);
    showView("Team");

    calmHome = {
      headline: "No shifts yet",
      headlines: ["No shifts yet"],
      line: "Your shifts show here once they're published.",
      scene: "other",
      next: null,
      isWeekEmpty: true,
      isWeek: true,
      isUnpublished: true,
    };
    view.rerender(<AdminHomeScreen />);

    // My schedule draws the calm page, where the switch is left out.
    expect(screen.getByText("my-home-sections")).toBeInTheDocument();
    expect(screen.queryByText("3 changes not published")).not.toBeInTheDocument();
  });

  it("says their shifts couldn't load, never that there are none (F-347)", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    const refetchDashboard = vi.fn();
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
      refetch: refetchDashboard,
    });
    const view = render(<AdminHomeScreen />);
    showView("My schedule");

    setMine({ entries: [], scheduleError: new Error("failed") });
    view.rerender(<AdminHomeScreen />);

    expect(screen.getByText("Couldn't load your schedule")).toBeInTheDocument();
    expect(screen.queryByText("my-home-sections")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetchMine).toHaveBeenCalled();
    // The week's arrows and Team stay in reach while it can't load.
    showView("Team");
    expect(screen.queryByText("Couldn't load your schedule")).not.toBeInTheDocument();
  });

  it("keeps one sentence and one picture whichever view is on, the opened week included", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });
    const view = render(<AdminHomeScreen />);
    showView("My schedule");
    calmHome = {
      headline: "You're free today",
      headlines: ["You're free today"],
      line: null,
      scene: "off",
      next: null,
      isWeekEmpty: false,
      isWeek: false,
      isUnpublished: false,
    } as CalmHome;
    // The calm page's own top, its switch included, is mocked away here.
    view.rerender(<AdminHomeScreen />);
    expect(screen.getByTestId("calm-picture")).toBeInTheDocument();
    expect(screen.queryByTestId("calm-veil")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("open-my-week"));
    expect(screen.getByText("You're free today")).toBeInTheDocument();
    expect(screen.getByTestId("calm-picture")).toBeInTheDocument();

    showView("Team");
    expect(screen.getByText("3 changes not published")).toBeInTheDocument();
    expect(screen.getByText("You're free today")).toBeInTheDocument();
    expect(screen.getByTestId("calm-picture")).toBeInTheDocument();
    expect(screen.getByTestId("calm-veil")).toBeInTheDocument();
    expect(screen.queryByText(/^(Good|Morning|Hello|Evening|Happy)/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Hide your week"));
    expect(screen.getByText("open-my-week")).toBeInTheDocument();
    expect(screen.queryByText("3 changes not published")).not.toBeInTheDocument();
  });

  describe("open on the iPhone Duo", () => {
    const EMPTY_WEEK = {
      headline: "Nothing scheduled this week",
      headlines: ["Nothing scheduled this week"],
      line: "Unscheduled",
      scene: "off",
      next: null,
      isWeekEmpty: true,
      isWeek: true,
      isUnpublished: false,
    } as CalmHome;

    beforeEach(() => {
      splitLayout = { listWidth: 360, tall: false };
      calmHome = EMPTY_WEEK;
      useBootstrap.mockReturnValue({
        isLoading: false,
        data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
      });
      useAdminDashboard.mockReturnValue({
        isLoading: false,
        isError: false,
        data: EMPTY_DASHBOARD_DATA,
      });
    });

    it("is one calm page for a week with none of your shifts, on Team as well", () => {
      setMine({
        entries: [],
        teamEntries: [
          { id: "shift-2", employeeId: "emp-2", date: "2026-05-12", shiftIds: [1], segments: [] },
        ],
      });
      render(<AdminHomeScreen />);
      showView("My schedule");
      expect(screen.getByText("Nothing scheduled this week")).toBeInTheDocument();
      expect(screen.getByTestId("calm-picture")).toBeInTheDocument();
      expect(screen.queryByTestId("calm-veil")).not.toBeInTheDocument();
      expect(screen.queryByText("my-home-sections")).not.toBeInTheDocument();

      showView("Team");
      expect(screen.getByText("Nothing scheduled this week")).toBeInTheDocument();
      expect(screen.getByText("3 changes not published")).toBeInTheDocument();
      expect(screen.getByTestId("calm-veil")).toBeInTheDocument();
      showView("My schedule");
    });

    it("keeps the week beside its day, with the day's own top, on a day you work", () => {
      homeDayCalm = null;
      render(<AdminHomeScreen />);
      showView("My schedule");
      expect(screen.queryByTestId("calm-picture")).not.toBeInTheDocument();
      expect(screen.getByText("my-home-sections")).toBeInTheDocument();
    });

    it("wears a picked day off across the whole screen, the week still beside it (owner, 2026-12-22)", () => {
      homeDayCalm = {
        ...EMPTY_WEEK,
        headline: "No shift on Monday so far",
        headlines: ["No shift on Monday so far"],
        line: "Unscheduled",
        isWeekEmpty: false,
        isWeek: false,
        seasonDate: "2026-05-11",
      };
      render(<AdminHomeScreen />);
      showView("My schedule");
      expect(screen.getByText("No shift on Monday so far")).toBeInTheDocument();
      expect(screen.getByTestId("calm-picture")).toBeInTheDocument();
      expect(screen.getByText("my-home-sections")).toBeInTheDocument();
      homeDayCalm = null;
    });
  });

  it("draws neither top while it isn't known which one the day has", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });
    calmDeciding = true;
    const view = render(<AdminHomeScreen />);
    expect(screen.getByTestId("home-top-skeleton")).toBeInTheDocument();
    expect(screen.queryByLabelText("Open alerts")).not.toBeInTheDocument();

    calmDeciding = false;
    view.rerender(<AdminHomeScreen />);
    expect(screen.queryByTestId("home-top-skeleton")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Open alerts")).toBeInTheDocument();
  });

  it("shows skeleton placeholders while either query is loading", async () => {
    useBootstrap.mockReturnValue({ isLoading: true, data: undefined });
    useAdminDashboard.mockReturnValue({ isLoading: true, isError: false, data: undefined });

    render(<AdminHomeScreen />);

    // Nothing is painted for the first beat, so a fast response never flashes a
    // skeleton it then immediately replaces.
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();

    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    expect(screen.getAllByTestId("skeleton")).toHaveLength(1);
  });

  // Painted after the page skeleton cleared, the You group would push every
  // card below it down. One gate, one skeleton, one swap.
  it("keeps the one skeleton up until the You group's data resolves too", async () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [1] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });
    setMine({ isLoading: true, isResolved: false });

    render(<AdminHomeScreen />);

    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    expect(screen.getAllByTestId("skeleton")).toHaveLength(1);
    expect(screen.queryByText("my-home-sections")).not.toBeInTheDocument();
  });

  it("shows a retry state when the dashboard query fails", () => {
    useBootstrap.mockReturnValue({ isLoading: false, data: { effectiveRole: "admin" } });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: true,
      error: new Error("network down"),
      data: undefined,
      refetch: vi.fn(),
    });

    render(<AdminHomeScreen />);

    expect(screen.getByText("Couldn't load page")).toBeInTheDocument();
  });

  it("opens on My schedule and switches to the team's cards", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);
    showView("My schedule");

    expect(screen.getByText("my-home-sections")).toBeInTheDocument();
    expect(screen.queryByText("3 changes not published")).not.toBeInTheDocument();

    showView("Team");

    expect(screen.getByText("3 changes not published")).toBeInTheDocument();
    expect(screen.queryByText("my-home-sections")).not.toBeInTheDocument();
    expect(screen.queryByText("Your team")).not.toBeInTheDocument();
    // The request waiting on them is on the Requests tab, not here.
    expect(screen.queryByText("Needs you")).not.toBeInTheDocument();
    expect(screen.queryByText(/Casey Lee/)).not.toBeInTheDocument();
    expect(screen.queryByText("Open shifts")).not.toBeInTheDocument();

    showView("My schedule");

    expect(screen.getByText("my-home-sections")).toBeInTheDocument();
  });

  it("adds no card when nothing is short and everything is published", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...EMPTY_DASHBOARD_DATA,
        metrics: { ...EMPTY_DASHBOARD_DATA.metrics, draftSummary: null },
      },
    });

    render(<AdminHomeScreen />);
    showView("Team");

    expect(screen.queryByText("3 changes not published")).not.toBeInTheDocument();
    expect(screen.queryByText("All set")).not.toBeInTheDocument();
    expect(screen.queryByText("Needs you")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Short /)).not.toBeInTheDocument();
  });

  it("shows coverage as its own section, named with the organization's word for areas", () => {
    const bootstrap = makeBootstrapData({
      effectiveRole: "admin",
      focusAreaIds: [1],
      departmentIds: [],
    });
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: {
        ...bootstrap,
        currentOrg: { ...bootstrap.currentOrg, labels: { focusArea: "Wings" } },
      },
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...EMPTY_DASHBOARD_DATA,
        coverageBySection: [
          {
            focusAreaId: 1,
            focusAreaName: "Skilled Nursing",
            requiredTotal: 56,
            filledTotal: 47,
            pct: 84,
            openSlots: 9,
            daily: [],
          },
        ],
      },
    });

    render(<AdminHomeScreen />);
    showView("Team");

    expect(screen.getByText("Coverage by wing")).toBeInTheDocument();
    expect(screen.getByText("Skilled Nursing")).toBeInTheDocument();
    expect(screen.getByText("9 short")).toBeInTheDocument();
  });

  // Drafts are published on the web, so the row opens nothing.
  it("counts changes not published", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...EMPTY_DASHBOARD_DATA,
        metrics: {
          ...EMPTY_DASHBOARD_DATA.metrics,
          draftSummary: { newCount: 1, modifiedCount: 0, deletedCount: 1, total: 2 },
        },
      },
    });

    render(<AdminHomeScreen />);
    showView("Team");

    expect(screen.getByText("2 changes not published")).toBeInTheDocument();
    expect(screen.queryByText("All set")).not.toBeInTheDocument();
  });

  it("gives a management-only admin the team alone, with no switch", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [], departmentIds: [9] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);

    expect(screen.queryByRole("button", { name: "My schedule" })).not.toBeInTheDocument();
    expect(screen.queryByText("my-home-sections")).not.toBeInTheDocument();
    expect(screen.getByText("3 changes not published")).toBeInTheDocument();
  });

  it("gives the team alone to an admin with no staff profile", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });
    setMine({ isOn: false });

    render(<AdminHomeScreen />);

    expect(screen.queryByRole("button", { name: "Team" })).not.toBeInTheDocument();
    expect(screen.getByText("3 changes not published")).toBeInTheDocument();
  });

  it("keeps My schedule for a management admin who is also scheduled", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [9] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);
    showView("My schedule");

    expect(screen.getByText("my-home-sections")).toBeInTheDocument();
  });

  it("keeps the chosen view when the week changes", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);
    showView("Team");
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));

    expect(screen.getByRole("button", { name: "Team" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("3 changes not published")).toBeInTheDocument();
  });

  it("warms every read of My schedule for the weeks either side of the one shown", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isPlaceholderData: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
      dataUpdatedAt: 1700,
    });

    render(<AdminHomeScreen />);
    showView("My schedule");

    const range = useAdminDashboard.mock.calls.at(-1)?.[1];
    expect(usePrefetchAdjacentHomeWeeks).toHaveBeenLastCalledWith(
      expect.objectContaining({
        range,
        reads: { mySchedule: true, teamSchedule: true, requests: true },
        ready: true,
        currentLoaded: true,
      }),
    );

    showView("Team");
    expect(usePrefetchAdjacentHomeWeeks).toHaveBeenLastCalledWith(
      expect.objectContaining({ reads: { dashboard: true }, currentLoaded: true }),
    );
    showView("My schedule");
  });

  it("gives the You group the same week as the rest of the page", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);
    showView("My schedule");
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));

    const dashboardRange = useAdminDashboard.mock.calls.at(-1)?.[1] as {
      startDate: string;
      endDate: string;
    };
    expect(useMyHomeSections).toHaveBeenLastCalledWith(
      expect.objectContaining({ range: dashboardRange }),
    );
    expect(screen.getByTestId("my-home-range")).toHaveTextContent(
      `${dashboardRange.startDate}..${dashboardRange.endDate}`,
    );
  });

  it("shows nothing of the week before while My schedule's next week is still fetching", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isPlaceholderData: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });
    useMyHomeSections.mockReturnValue(makeMine({ isSwitchingWeek: true }));

    render(<AdminHomeScreen />);
    showView("My schedule");

    expect(screen.getByTestId("period-loading")).toBeInTheDocument();
    expect(screen.getByLabelText("Loading week")).toBeInTheDocument();
    // The week before's shifts and hours are gone, not left under this week's dates.
    expect(screen.queryByText("my-home-sections")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/hours scheduled/)).not.toBeInTheDocument();
    // The stepper still works while it loads.
    expect(screen.getByLabelText("Next week")).toBeEnabled();
  });

  it("shows nothing of the week before while Team's next week is still fetching", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isPlaceholderData: true,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);
    showView("Team");

    expect(screen.getByTestId("period-loading")).toBeInTheDocument();
    expect(screen.queryByText("3 changes not published")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Coverage/)).not.toBeInTheDocument();
    showView("My schedule");
  });

  it("drops the spinner once the period has landed", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isPlaceholderData: false,
      // A background refetch of the period already on screen is not a period
      // change, so it gets no spinner.
      isFetching: true,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);

    expect(screen.queryByTestId("period-loading")).not.toBeInTheDocument();
  });

  it("steps the whole page a week at a time from the header, and Today comes back", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: EMPTY_DASHBOARD_DATA,
    });

    render(<AdminHomeScreen />);

    const rangeNow = () =>
      useAdminDashboard.mock.calls.at(-1)?.[1] as { startDate: string; endDate: string };
    const thisWeek = rangeNow();
    const days = (from: string, to: string) =>
      (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) /
      (24 * 60 * 60 * 1000);
    expect(new Date(`${thisWeek.startDate}T00:00:00Z`).getUTCDay()).toBe(0);
    expect(days(thisWeek.startDate, thisWeek.endDate)).toBe(6);
    expect(screen.getByText("This week")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Today" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(days(thisWeek.startDate, rangeNow().startDate)).toBe(7);
    expect(
      within(screen.getByRole("button", { name: "Today" })).getByTestId("icon-backToToday"),
    ).toBeInTheDocument();
    expect(screen.getByText("Next week")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    expect(days(thisWeek.startDate, rangeNow().startDate)).toBe(-7);
    expect(
      within(screen.getByRole("button", { name: "Today" })).getByTestId("icon-aheadToToday"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(rangeNow()).toEqual(thisWeek);
  });

  it("opens a card's detail on the week shown", () => {
    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...EMPTY_DASHBOARD_DATA,
        openShifts: [12, 13, 14, 15].map((day) => ({
          id: `open-${day}`,
          date: `2026-05-${day}`,
          focusAreaId: 1,
          focusAreaName: "ICU",
          needed: 1,
          urgency: null,
          state: { kind: "open", segments: [] },
          presentation: { label: "D", segments: [], startTime: "07:00", endTime: "15:00" },
          canVolunteer: true,
          volunteerBlockReason: null,
        })),
      },
    });

    render(<AdminHomeScreen />);
    showView("Team");
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    const range = useAdminDashboard.mock.calls.at(-1)?.[1] as { startDate: string };
    // The card names the week on screen, and only that week.
    fireEvent.click(screen.getByRole("button", { name: "See all: Upcoming short shifts" }));

    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/(tabs)/home/open-shifts",
      params: { weekOf: range.startDate },
    });
  });

  it("pull-to-refresh refetches the dashboard, bootstrap and You group and invalidates the shared dashboard cache prefix", async () => {
    const dashboardRefetch = vi.fn().mockResolvedValue(undefined);
    const bootstrapRefetch = vi.fn().mockResolvedValue(undefined);
    invalidateQueries.mockResolvedValue(undefined);

    useBootstrap.mockReturnValue({
      isLoading: false,
      data: makeBootstrapData({ effectiveRole: "admin", focusAreaIds: [1], departmentIds: [] }),
      refetch: bootstrapRefetch,
    });
    useAdminDashboard.mockReturnValue({
      isLoading: false,
      isError: false,
      isFetching: false,
      data: EMPTY_DASHBOARD_DATA,
      refetch: dashboardRefetch,
    });

    render(<AdminHomeScreen />);

    expect(capturedOnRefresh).toBeDefined();
    await capturedOnRefresh?.();

    expect(dashboardRefetch).toHaveBeenCalledTimes(1);
    expect(bootstrapRefetch).toHaveBeenCalledTimes(1);
    expect(refetchMine).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["mobile", "dashboard"] });
  });
});
