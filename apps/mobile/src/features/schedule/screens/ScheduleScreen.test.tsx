import { act, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReactNativeModule,
  createSafeAreaContextModule,
  createScreenModule,
} from "../../../test/native";
import { capturedPanGestures } from "../../../test/gesture-handler-stub";
import { NEXT_SHIFT_LABELS } from "../../calm-home/lib/pill-words";

const useMutation = vi.fn();
const useQuery = vi.fn();
const useQueryClient = vi.fn();
const useQueries = vi.fn(
  ({ combine }: { combine?: (results: unknown[]) => unknown }) => combine?.([]) ?? [],
);
const useAccessToken = vi.fn();
const useBootstrap = vi.fn();
const routerPush = vi.fn();
const pushToast = vi.fn();

function confirmDialog(label: string) {
  fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: label }));
}

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("react-native-safe-area-context", async () =>
  createSafeAreaContextModule(await import("react")),
);

vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: () => null,
}));

vi.mock("@tanstack/react-query", () => ({
  onlineManager: {
    isOnline: () => true,
  },
  keepPreviousData: (previousData: unknown) => previousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
}));

vi.mock("../../dashboard/hooks/usePrefetchAdjacentHomeWeeks", () => ({
  usePrefetchAdjacentHomeWeeks: vi.fn(),
}));

const useLocalSearchParams = vi.fn(() => ({}));

vi.mock("expo-router", () => ({
  router: {
    push: routerPush,
    setParams: vi.fn(),
  },
  useIsFocused: () => true,
  useNavigation: () => ({
    isFocused: () => true,
    getParent: () => undefined,
    addListener: () => () => {},
  }),
  useLocalSearchParams: () => useLocalSearchParams(),
  // The split's bar, which holds only the alerts bell in the side column.
  Stack: Object.assign(() => null, {
    Screen: () => null,
    Toolbar: Object.assign(() => null, { Button: () => null, Icon: () => null, Badge: () => null }),
  }),
}));

// The shift page and day overview only render in an iPhone Duo split view.
vi.mock("./ShiftDetailScreen", () => ({ default: () => null }));
vi.mock("../components/DayOverview", () => ({ DayOverview: () => null }));

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

let HomeScheduleScreen: any;
let TeamScheduleScreen: any;

type QueryResult = {
  data: unknown;
  error: Error | null;
  isFetching: boolean;
  isLoading: boolean;
  refetch: any;
};

function createQueryResult(data: unknown): QueryResult {
  return {
    data,
    error: null,
    isFetching: false,
    isLoading: false,
    refetch: vi.fn(),
  };
}

function createScheduleEntry(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    employeeId: "emp-1",
    employeeName: "Alex Kim",
    date: "2026-04-16",
    shiftIds: [1],
    jobIds: [10],
    shiftLabel: "D",
    assignmentLabel: "D",
    shiftName: "Day Shift",
    absenceTypeId: null,
    focusAreaId: 2,
    focusAreaName: "Skilled Nursing",
    displayFocusAreaName: "Skilled Nursing",
    startTime: "07:00:00",
    endTime: "15:00:00",
    customStartTime: null,
    customEndTime: null,
    segments: [
      {
        shiftId: 1,
        jobId: 10,
        shiftName: "Day Shift",
        jobName: "Mentor",
        jobColor: "#FFFBEB",
        jobBorderColor: "#FDE68A",
        jobTextColor: "#B45309",
        shiftStartTime: "07:00:00",
        shiftEndTime: "15:00:00",
        startTime: "07:00:00",
        endTime: "15:00:00",
        displayFocusAreaName: "Skilled Nursing",
      },
    ],
    indicators: [],
    publishedAt: "2026-04-15T18:30:00.000Z",
    publishedByName: "Mina Diaz",
    ...overrides,
  };
}

function createShiftRequest(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "request-1",
    orgId: "org-1",
    type: "pickup",
    status: "open",
    requesterEmpId: "emp-2",
    requesterName: "Sarah Jenkins",
    requesterShiftDate: "2026-04-17",
    requesterShiftIds: [2],
    requesterJobIds: [20],
    requesterSegments: [
      {
        shiftId: 2,
        jobId: 20,
        shiftName: "Evening Shift",
        jobName: "Nurse",
        startTime: "15:00:00",
        endTime: "23:30:00",
        displayFocusAreaName: "Skilled Nursing",
      },
    ],
    requesterShiftLabel: "Evening Shift",
    requesterFocusAreaId: 2,
    requesterCustomStartTime: null,
    requesterCustomEndTime: null,
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    targetShiftIds: null,
    targetJobIds: null,
    targetSegments: null,
    targetShiftLabel: null,
    targetFocusAreaId: null,
    targetCustomStartTime: null,
    targetCustomEndTime: null,
    absenceTypeId: null,
    parentRequestId: null,
    adminUserId: null,
    adminNote: null,
    expiresAt: "2026-04-18T00:00:00.000Z",
    resolvedAt: null,
    createdAt: "2026-04-15T12:00:00.000Z",
    updatedAt: "2026-04-15T12:00:00.000Z",
    ...overrides,
  };
}

function createOpenShift(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "coverage-gap-1",
    date: "2026-04-19",
    focusAreaId: 2,
    focusAreaName: "Skilled Nursing",
    needed: 1,
    state: {
      kind: "worked",
      segments: [{ shiftId: 1, jobId: 20, position: 0 }],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    },
    presentation: {
      label: "Day Shift",
      focusAreaId: 2,
      focusAreaName: "Skilled Nursing",
      displayFocusAreaName: "Skilled Nursing",
      startTime: "07:00:00",
      endTime: "15:00:00",
      segments: [
        {
          shiftId: 1,
          jobId: 20,
          shiftName: "Day Shift",
          jobName: "Nurse",
          startTime: "07:00:00",
          endTime: "15:00:00",
          displayFocusAreaName: "Skilled Nursing",
        },
      ],
    },
    ...overrides,
  };
}

beforeAll(async () => {
  const module = await import("./ScheduleScreen");
  HomeScheduleScreen = module.HomeScheduleScreen;
  TeamScheduleScreen = module.TeamScheduleScreen;
});

// A worked cell with an absence for the rest of the day (item 45), in the
// payload's presentation shape, since that is where the absence travels.
function withRestOfDaySick(entry: ReturnType<typeof createScheduleEntry>) {
  return {
    ...entry,
    presentation: {
      label: entry.shiftLabel,
      shiftName: entry.shiftName,
      focusAreaId: entry.focusAreaId,
      focusAreaName: entry.focusAreaName,
      displayFocusAreaName: entry.displayFocusAreaName,
      startTime: entry.startTime,
      endTime: entry.endTime,
      segments: entry.segments,
      restOfDayAbsence: {
        absenceTypeId: 8,
        label: "S",
        name: "Sick",
        color: "#FEE2E2",
        borderColor: "#FCA5A5",
        textColor: "#991B1B",
      },
    },
  };
}

/** The next-shift pill, whichever label Home dealt it this time. */
function nextShiftPill(detail = ".+"): RegExp {
  return new RegExp(`^(${NEXT_SHIFT_LABELS.join("|")}), ${detail}$`);
}

// The sentence is dealt each time Home opens; any of these says the day is free.
// A week with nothing published promises nothing: its schedule is still cooking.
const UNPUBLISHED_WEEK =
  /^(No shifts yet|Your schedule is still cooking|This schedule is still in the oven|Shifts are still simmering|The schedule is still brewing)$/;
const FREE_TODAY =
  /^(You have the whole day free|Today is all yours|Nothing on your schedule today|Today is wide open|Your day, your way|Your time is your own today|Today's agenda: whatever you like|Plot twist: no shifts today)$/;

describe("ScheduleScreen", () => {
  let mutationSpy: any;
  let invalidateQueriesSpy: any;
  let meScheduleEntries: any[];
  let teamScheduleEntries: any[];
  let shiftRequests: any[];
  let openShifts: any[];

  beforeEach(() => {
    useLocalSearchParams.mockReset();
    useLocalSearchParams.mockReturnValue({});
    vi.setSystemTime(new Date("2026-04-16T12:00:00.000Z"));

    mutationSpy = vi.fn();
    invalidateQueriesSpy = vi.fn().mockResolvedValue(undefined);
    meScheduleEntries = [
      createScheduleEntry(),
      createScheduleEntry({
        date: "2026-04-17",
        shiftIds: [2],
        jobIds: [20],
        shiftLabel: "E",
        assignmentLabel: "E",
        shiftName: "Evening Shift",
        focusAreaId: 3,
        focusAreaName: "Telemetry",
        displayFocusAreaName: "Telemetry",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 2,
            jobId: 20,
            shiftName: "Evening Shift",
            jobName: "Nurse",
            shiftStartTime: "15:00:00",
            shiftEndTime: "23:00:00",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Telemetry",
          },
        ],
      }),
      createScheduleEntry({
        date: "2026-04-18",
        shiftIds: [3],
        jobIds: [21],
        shiftLabel: "D",
        assignmentLabel: "D",
        shiftName: "Day Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        segments: [
          {
            shiftId: 3,
            jobId: 21,
            shiftName: "Day Shift",
            jobName: "Nurse",
            shiftStartTime: "07:00:00",
            shiftEndTime: "15:00:00",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createScheduleEntry({
        date: "2026-04-18",
        shiftIds: [],
        jobIds: [],
        shiftLabel: "PTO",
        assignmentLabel: null,
        shiftName: "Paid Time Off",
        absenceTypeId: 1,
        focusAreaId: null,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: null,
        endTime: null,
        segments: [],
      }),
    ];
    teamScheduleEntries = [
      createScheduleEntry({
        customStartTime: "08:00:00",
        customEndTime: "16:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Mentor",
            jobColor: "#FFFBEB",
            jobBorderColor: "#FDE68A",
            jobTextColor: "#B45309",
            shiftStartTime: "07:00:00",
            shiftEndTime: "15:00:00",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
            isMentored: true,
          },
        ],
      }),
      createScheduleEntry({
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        jobIds: [11],
        segments: [
          {
            shiftId: 1,
            jobId: 11,
            shiftName: "Day Shift Supervisor",
            jobName: "Supervisor",
            shiftStartTime: "07:00:00",
            shiftEndTime: "15:00:00",
            startTime: "06:15:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createScheduleEntry({
        employeeId: "emp-3",
        employeeName: "Chris Hall",
        shiftIds: [4],
        jobIds: [22],
        shiftLabel: "E",
        assignmentLabel: "E",
        shiftName: "Evening Shift",
        focusAreaId: 1,
        focusAreaName: "Emergency",
        displayFocusAreaName: "Emergency",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 4,
            jobId: 22,
            shiftName: "Evening Shift",
            jobName: "Nurse",
            shiftStartTime: "15:00:00",
            shiftEndTime: "23:00:00",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Emergency",
          },
        ],
      }),
    ];
    shiftRequests = [
      createShiftRequest({
        id: "request-open-1",
      }),
      createShiftRequest({
        id: "request-cover-1",
        type: "swap",
        targetEmpId: "emp-1",
        targetName: "Alex Kim",
        targetShiftDate: "2026-04-18",
        targetShiftIds: [3],
        targetJobIds: [21],
        targetSegments: [
          {
            shiftId: 3,
            jobId: 21,
            shiftName: "Day Shift",
            jobName: "Mentor",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
        targetShiftLabel: "Day Shift",
      }),
    ];
    openShifts = [createOpenShift()];

    useQuery.mockReset();
    useMutation.mockReset();
    useQueryClient.mockReset();
    useAccessToken.mockReset();
    useBootstrap.mockReset();
    routerPush.mockReset();
    pushToast.mockReset();

    useAccessToken.mockReturnValue("token-123");
    useBootstrap.mockReturnValue({
      data: {
        linkedEmployee: {
          id: "emp-1",
          firstName: "Alex",
          lastName: "Kim",
          status: "active",
          focusAreaIds: [2],
        },
        currentOrg: {
          timezone: null,
          shiftDisplayMode: "code",
          labels: {
            focusArea: "Focus Areas",
          },
        },
        focusAreas: [
          {
            id: 1,
            name: "Emergency",
          },
          {
            id: 2,
            name: "Skilled Nursing",
          },
          {
            id: 3,
            name: "Telemetry",
          },
        ],
        unreadNotificationCount: 2,
        effectiveRole: "admin",
        permissions: {
          canViewSchedule: true,
          canApproveShiftRequests: true,
          canManageEmployees: true,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);

    useQueryClient.mockReturnValue({
      invalidateQueries: invalidateQueriesSpy,
    });
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: mutationSpy,
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return createQueryResult({
          openShifts,
          requests: shiftRequests,
        });
      }

      if (queryKey[2] === "team") {
        return createQueryResult({
          entries: teamScheduleEntries,
          range: {
            startDate: "2026-04-12",
            endDate: "2026-04-18",
          },
        });
      }

      return createQueryResult({
        employee: {
          id: "emp-1",
        },
        entries: meScheduleEntries,
        range: {
          startDate: "2026-04-12",
          endDate: "2026-04-18",
        },
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Skeletons stand in for the content that's coming; a "Loading schedule"
  // headline on top of them says the same thing twice, in a heavier voice.
  it("shows skeletons alone while the schedule loads", async () => {
    useQuery.mockImplementation(() => ({
      data: undefined,
      error: null,
      isFetching: true,
      isLoading: true,
      refetch: vi.fn(),
    }));

    render(<HomeScheduleScreen />);

    // Held back briefly so a fast response never flashes a skeleton.
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();

    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    // Exactly one: the page-level skeleton now covers the request sections
    // that used to paint a second wave of their own after it cleared.
    expect(screen.getAllByTestId("skeleton")).toHaveLength(1);
    expect(screen.queryByText("Loading schedule")).not.toBeInTheDocument();
    expect(screen.queryByText(/Getting the latest/)).not.toBeInTheDocument();
  });

  it("renders the redesigned Home page with current shift, upcoming shifts, open shifts, cover requests, and hours", () => {
    render(<HomeScheduleScreen />);

    expect(screen.getByText("On duty")).toBeInTheDocument();
    expect(screen.getByText("Working with")).toBeInTheDocument();
    expect(screen.getByText("BS")).toBeInTheDocument();
    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Mentor").length).toBeGreaterThan(0);
    expect(screen.getAllByText("7:00 AM - 3:00 PM").length).toBeGreaterThan(0);

    // The ask leads Home; the shift on duty follows under its own heading.
    const needs = screen.getByText("Needs your response");
    const onNow = screen.getByText("On now");
    expect(needs.compareDocumentPosition(onNow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      onNow.compareDocumentPosition(screen.getByTestId("me-hero-card")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText(/asked you to cover a shift/)).toHaveTextContent(
      "Sarah Jenkins asked you to cover a shift",
    );
    expect(screen.getByText("Accept")).toBeInTheDocument();
    expect(screen.getByText("Decline")).toBeInTheDocument();
    // The whole card opens the request, not only its top line.
    const askCard = screen
      .getByText(/asked you to cover a shift/)
      .closest("[data-testid=home-ticket-card]") as HTMLElement;
    fireEvent.click(within(askCard).getByLabelText(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+$/));
    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/(tabs)/requests/[id]",
      params: { id: "request-cover-1" },
    });

    expect(screen.getByText("Open shifts")).toBeInTheDocument();
    // Each ticket carries its own day; no date sits above the cards.
    expect(screen.getAllByLabelText("Sun, Apr 19").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sun, Apr 19")).not.toBeInTheDocument();
    // One word for taking an open shift, whether it is a coverage gap or a
    // posted pickup.
    expect(screen.getAllByRole("button", { name: "Claim" })).toHaveLength(2);
    const openShiftCarouselText = screen.getByLabelText("Open shifts carousel").textContent ?? "";
    // Shift, job, then focus area.
    expect(openShiftCarouselText.indexOf("Nurse")).toBeLessThan(
      openShiftCarouselText.indexOf("Skilled Nursing"),
    );

    // No "Your week" heading: the glass header names the week, with its hours
    // as the big figure and the shifts and dates under them.
    expect(screen.getByLabelText("Your week")).toBeInTheDocument();
    expect(screen.getByText("THIS WEEK")).toBeInTheDocument();
    expect(screen.getByLabelText("24 hours scheduled")).toBeInTheDocument();
    expect(screen.getByText(/^\d+ SHIFTS? · APR 12 - 18$/)).toBeInTheDocument();
    expect(screen.getByTestId("upcoming-today-date-2026-04-16")).toBeInTheDocument();
    expect(screen.getByTestId("upcoming-today-row-2026-04-16")).toBeInTheDocument();
    // Your week's Friday, and the cover request's ticket on the same day.
    expect(screen.getAllByText("FRI").length).toBeGreaterThan(0);
    expect(screen.getAllByText("17").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Evening Shift").length).toBeGreaterThan(0);
    expect(screen.getByText("Telemetry")).toBeInTheDocument();
    expect(screen.getAllByText("Paid Time Off")).toHaveLength(1);
    expect(screen.getAllByText("Absence").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Absence Paid Time Off").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Absence Paid Time Off")[0]).toHaveTextContent("Paid Time Off");
    expect(screen.getAllByLabelText("Absence Paid Time Off")[0]).not.toHaveTextContent("Absence");
    expect(screen.queryByText("This Week's Hours")).not.toBeInTheDocument();
  });

  it("spells out schedule notes on the hero and in Your Week", () => {
    meScheduleEntries = [
      createScheduleEntry({
        indicators: [
          {
            indicatorTypeId: 1,
            focusAreaId: null,
            name: "Training",
            color: "#378ADD",
            state: "published",
          },
        ],
      }),
      createScheduleEntry({
        date: "2026-04-17",
        indicators: [
          {
            indicatorTypeId: 3,
            focusAreaId: null,
            name: "New hire",
            color: "#1D9E75",
            state: "draft_added",
          },
        ],
      }),
    ];

    render(<HomeScheduleScreen />);

    expect(
      within(screen.getByTestId("me-hero-card")).getByLabelText("Schedule notes: Training"),
    ).toHaveTextContent("Training");
    expect(
      screen.getByLabelText("Schedule notes: New hire, added, not published"),
    ).toHaveTextContent("New hire (added, not published)");
    expect(screen.queryByText(/Indicators/)).not.toBeInTheDocument();
  });

  it("shows no schedule notes on a removed shift", () => {
    meScheduleEntries = [
      createScheduleEntry({
        date: "2026-04-17",
        indicators: [
          {
            indicatorTypeId: 2,
            focusAreaId: null,
            name: "Float",
            color: "#E24B4A",
            state: "published",
          },
        ],
        change: {
          kind: "deleted",
          previousPresentation: {
            label: "D",
            shiftName: "Day Shift",
            focusAreaId: 2,
            focusAreaName: "Skilled Nursing",
            displayFocusAreaName: "Skilled Nursing",
            startTime: "07:00:00",
            endTime: "15:00:00",
            segments: [],
          },
        },
      }),
      createScheduleEntry(),
    ];

    render(<HomeScheduleScreen />);

    expect(screen.queryByLabelText("Float")).toBeNull();
  });

  it("shows the calm page with no week when nothing is scheduled this week", () => {
    meScheduleEntries = [];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    expect(screen.getByText(UNPUBLISHED_WEEK)).toBeInTheDocument();
    expect(screen.getByText("Your shifts show here once they're published.")).toBeInTheDocument();
    expect(screen.queryByTestId("me-hero-card")).not.toBeInTheDocument();
    expect(screen.queryByText("Needs your response")).not.toBeInTheDocument();
    expect(screen.queryByText("Your week")).not.toBeInTheDocument();
    expect(screen.queryByText("Unscheduled")).not.toBeInTheDocument();
  });

  it("opens the next shift and the week under the calm page's sentence, and closes again", () => {
    meScheduleEntries = [createScheduleEntry({ date: "2026-04-18" })];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    expect(screen.getByText(FREE_TODAY)).toBeInTheDocument();
    expect(screen.queryByTestId("me-hero-card")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Your week")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(nextShiftPill("Saturday, 7:00 AM")));

    expect(screen.getByText(FREE_TODAY)).toBeInTheDocument();
    expect(screen.getByTestId("me-hero-card")).toBeInTheDocument();
    expect(screen.getByLabelText("8 hours scheduled")).toBeInTheDocument();
    // The card shows Saturday, so the list leaves it out.
    expect(screen.getByTestId("upcoming-unscheduled-row-2026-04-12")).toBeInTheDocument();
    expect(screen.queryByTestId("upcoming-unscheduled-row-2026-04-18")).not.toBeInTheDocument();

    // Another week changes the list alone.
    fireEvent.click(screen.getByLabelText("Next week"));
    expect(screen.getByText(FREE_TODAY)).toBeInTheDocument();
    expect(screen.getByTestId("me-hero-card")).toBeInTheDocument();
    expect(screen.getByText("NEXT WEEK")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Hide your week"));
    expect(screen.queryByTestId("me-hero-card")).not.toBeInTheDocument();
    expect(screen.getByLabelText(nextShiftPill("Saturday, 7:00 AM"))).toBeInTheDocument();
  });

  it("shows another week with none of your work in it as a calm page about that week", () => {
    openShifts = [];
    shiftRequests = [];
    const { rerender } = render(<HomeScheduleScreen />);
    expect(screen.getByText("On duty")).toBeInTheDocument();

    meScheduleEntries = [];
    fireEvent.click(screen.getAllByLabelText("Previous week")[0]!);
    rerender(<HomeScheduleScreen />);

    expect(
      screen.getByText(
        /^(You had last week free|You had last week to yourself|Nothing was on your schedule last week)/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("LAST WEEK")).toBeInTheDocument();
    expect(screen.queryByTestId("me-empty-schedule-state")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Previous week")).toBeInTheDocument();
  });

  it("promises nothing of an empty week nobody has published, with no empty card or zero hours", () => {
    meScheduleEntries = [createScheduleEntry({ date: "2026-04-18" })];
    openShifts = [];
    shiftRequests = [];
    const { rerender } = render(<HomeScheduleScreen />);
    fireEvent.click(screen.getByLabelText(nextShiftPill("Saturday, 7:00 AM")));
    expect(screen.queryByTestId("me-empty-schedule-state")).not.toBeInTheDocument();

    meScheduleEntries = [];
    fireEvent.click(screen.getByLabelText("Next week"));
    rerender(<HomeScheduleScreen />);

    expect(screen.getByText(UNPUBLISHED_WEEK)).toBeInTheDocument();
    expect(screen.queryByTestId("me-empty-schedule-state")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("0 hours scheduled")).not.toBeInTheDocument();
    // Nothing there to open, so the page closes over its picture, not a bare sky.
    expect(screen.queryByLabelText("Hide your week")).not.toBeInTheDocument();
    expect(screen.getByTestId("calm-picture")).toBeInTheDocument();
    expect(screen.queryByTestId("calm-sky")).not.toBeInTheDocument();
  });

  it("decides the calm page before drawing Home, never the usual page first", () => {
    // Sunday: Saturday night's shift may run into today, so the days ahead decide.
    vi.setSystemTime(new Date("2026-04-19T16:00:00.000Z"));
    meScheduleEntries = [];
    openShifts = [];
    shiftRequests = [];
    const base = useQuery.getMockImplementation()!;
    let aheadLoaded = false;
    useQuery.mockImplementation((options: { queryKey: unknown[] }) => {
      const { queryKey } = options;
      const isDaysAhead =
        queryKey[2] === "mine" && typeof queryKey[5] === "string" && queryKey[5] > "2026-05-01";
      if (isDaysAhead && !aheadLoaded) {
        return {
          data: undefined,
          error: null,
          isFetching: true,
          isLoading: true,
          refetch: vi.fn(),
        };
      }
      return base(options);
    });

    const { rerender } = render(<HomeScheduleScreen />);
    expect(screen.queryByTestId("me-empty-schedule-state")).not.toBeInTheDocument();
    expect(screen.queryByText(UNPUBLISHED_WEEK)).not.toBeInTheDocument();
    expect(screen.queryByTestId("calm-picture")).not.toBeInTheDocument();

    aheadLoaded = true;
    rerender(<HomeScheduleScreen />);
    expect(screen.getByText(UNPUBLISHED_WEEK)).toBeInTheDocument();
    expect(screen.queryByTestId("me-empty-schedule-state")).not.toBeInTheDocument();
  });

  it("steps weeks from one card at the foot, holding the next shift, whatever the week", () => {
    openShifts = [];
    shiftRequests = [];

    // Free today with a shift ahead: one card, the next shift inside it.
    meScheduleEntries = [createScheduleEntry({ date: "2026-04-18" })];
    const { unmount } = render(<HomeScheduleScreen />);
    let card = screen.getByTestId("calm-week-card");
    expect(within(card).getByLabelText(nextShiftPill("Saturday, 7:00 AM"))).toBeInTheDocument();
    expect(within(card).getByLabelText("Previous week")).toBeInTheDocument();
    expect(within(card).getByLabelText("Next week")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Next week")).toHaveLength(1);
    unmount();

    // Nothing this week, nothing ahead: the same card, no arrows of their own.
    meScheduleEntries = [];
    const { rerender } = render(<HomeScheduleScreen />);
    card = screen.getByTestId("calm-week-card");
    expect(within(card).getByLabelText("Next week")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Next week")).toHaveLength(1);
    // Who's working this empty week is a line in that card, never a card of its own.
    expect(within(card).getByText("Who's working this week")).toBeInTheDocument();
    expect(screen.getAllByText("Who's working this week")).toHaveLength(1);

    // Another week: still that card, with the way back to this week.
    fireEvent.click(within(card).getByLabelText("Next week"));
    rerender(<HomeScheduleScreen />);
    card = screen.getByTestId("calm-week-card");
    expect(within(card).getByText("NEXT WEEK")).toBeInTheDocument();
    expect(within(card).getByLabelText("Previous week")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Previous week")).toHaveLength(1);
  });

  it("shows the calm page with no week when the week holds nothing but a removed shift", () => {
    meScheduleEntries = [
      createScheduleEntry({
        change: {
          kind: "deleted",
          previousPresentation: {
            label: "D",
            shiftName: "Day Shift",
            focusAreaId: 2,
            focusAreaName: "Skilled Nursing",
            displayFocusAreaName: "Skilled Nursing",
            startTime: "07:00:00",
            endTime: "15:00:00",
            segments: [],
          },
        },
      }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    expect(screen.getByText(UNPUBLISHED_WEEK)).toBeInTheDocument();
    expect(screen.queryByText("Your week")).not.toBeInTheDocument();
    expect(screen.queryByText("Unscheduled")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Previous shift:/)).toBeNull();
  });

  it("shows a success toast after a schedule request action completes", async () => {
    render(<HomeScheduleScreen />);

    const mutationConfig = useMutation.mock.calls[0][0] as {
      onSuccess: (
        result: unknown,
        variables: { requestId: string; body: { action: string } },
      ) => Promise<void>;
    };

    await act(async () => {
      await mutationConfig.onSuccess(
        { success: true, autoApproved: false },
        {
          requestId: "request-open-1",
          body: { action: "claim" },
        },
      );
    });

    // Leaves the screen's own requests refresh running rather than cancelling
    // and resending it (F-152).
    expect(invalidateQueriesSpy).toHaveBeenCalledWith(
      { queryKey: ["mobile", "requests"] },
      { cancelRefetch: false },
    );
    expect(pushToast).toHaveBeenCalledWith({
      tone: "success",
      title: "Claim request sent",
      message: "Your shift is pending approval.",
    });

    await act(async () => {
      await mutationConfig.onSuccess(
        { success: true, autoApproved: true },
        {
          requestId: "request-open-2",
          body: { action: "claim" },
        },
      );
    });

    expect(pushToast).toHaveBeenLastCalledWith({
      tone: "success",
      title: "Shift is yours",
      message: "The claim was approved and is on the schedule.",
    });
  });

  it("makes multiple shifts visible in the Me hero and Your Week rows", () => {
    meScheduleEntries = [
      createScheduleEntry({
        shiftName: "Day Shift / Evening Shift",
        startTime: "07:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 2,
            jobId: 11,
            shiftName: "Evening Shift",
            jobName: "Lead",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Visiting Nursing",
            isMentored: true,
          },
        ],
      }),
      createScheduleEntry({
        date: "2026-04-17",
        shiftName: "Morning Shift / Desk Shift",
        startTime: "06:00:00",
        endTime: "14:00:00",
        segments: [
          {
            shiftId: 3,
            jobId: 12,
            shiftName: "Morning Shift",
            jobName: "Nurse",
            startTime: "06:00:00",
            endTime: "10:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 4,
            jobId: 13,
            shiftName: "Desk Shift",
            jobName: "Coordinator",
            startTime: "10:00:00",
            endTime: "14:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];
    teamScheduleEntries = [
      createScheduleEntry({
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
        shiftIds: [1],
        jobIds: [10],
        shiftName: "Day Shift",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createScheduleEntry({
        employeeId: "emp-3",
        employeeName: "Eli Park",
        shiftIds: [2],
        jobIds: [11],
        shiftName: "Evening Shift",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 2,
            jobId: 11,
            shiftName: "Evening Shift",
            jobName: "Lead",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    const heroCard = screen.getByTestId("me-hero-card");

    expect(within(heroCard).getByText("2 shifts")).toBeInTheDocument();
    // Each shift shows by its own name, never "Shift 1" or "Shift 2".
    expect(screen.queryByText(/^Shift \d$/)).toBeNull();
    expect(screen.queryByLabelText(/^Shift \d/)).toBeNull();
    expect(heroCard).toHaveTextContent("Starting in 3h");
    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Evening Shift").length).toBeGreaterThan(0);
    expect(within(heroCard).getByLabelText("Job Lead mentored assignment")).toBeInTheDocument();
    expect(within(heroCard).getByText("Skilled Nursing")).toBeInTheDocument();
    expect(within(heroCard).getByText("Visiting Nursing")).toBeInTheDocument();
    const heroText = heroCard.textContent ?? "";
    expect(heroText.indexOf("Day Shift")).toBeLessThan(heroText.indexOf("Nurse"));
    expect(heroText.indexOf("Nurse")).toBeLessThan(heroText.indexOf("Skilled Nursing"));
    expect(heroText.indexOf("Evening Shift")).toBeLessThan(heroText.indexOf("Lead"));
    // Each status sits on the shift it's about, not over the whole day.
    expect(within(heroCard).getAllByText("On duty")).toHaveLength(1);
    expect(within(heroCard).getAllByText("Upcoming")).toHaveLength(1);
    expect(heroText.indexOf("2 shifts")).toBeLessThan(heroText.indexOf("On duty"));
    expect(heroText.indexOf("On duty")).toBeLessThan(heroText.indexOf("Day Shift"));
    expect(heroText.indexOf("Day Shift")).toBeLessThan(heroText.indexOf("Upcoming"));
    expect(heroText.indexOf("Upcoming")).toBeLessThan(heroText.indexOf("Evening Shift"));
    expect(screen.getByText("Morning Shift")).toBeInTheDocument();
    expect(screen.getByText("Desk Shift")).toBeInTheDocument();
    expect(heroCard).toHaveTextContent("Working with");
    expect(heroCard).toHaveTextContent("BS");
    expect(heroCard).not.toHaveTextContent("EP");
    expect(heroCard.textContent?.indexOf("Working with") ?? Number.MAX_SAFE_INTEGER).toBeLessThan(
      heroCard.textContent?.indexOf("Evening Shift") ?? Number.MAX_SAFE_INTEGER,
    );
    expect(screen.getAllByTestId("split-shift-dashed-divider").length).toBeGreaterThan(0);
    expect(screen.getAllByTestId("upcoming-shift-divider").length).toBeGreaterThan(0);
    expect(screen.getAllByText("FRI")).toHaveLength(1);
    expect(screen.getAllByText("17")).toHaveLength(1);
  });

  it("drops completed split-shift segments from the Me hero", () => {
    vi.setSystemTime(new Date("2026-04-16T15:30:00.000Z"));
    meScheduleEntries = [
      createScheduleEntry({
        shiftName: "Day Shift / Evening Shift",
        startTime: "07:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 2,
            jobId: 11,
            shiftName: "Evening Shift",
            jobName: "Lead",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];
    teamScheduleEntries = [];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    const heroCard = screen.getByTestId("me-hero-card");

    expect(within(heroCard).queryByLabelText("Shift 2")).not.toBeInTheDocument();
    expect(within(heroCard).getByText("Evening Shift")).toBeInTheDocument();
    expect(within(heroCard).getByText("Lead")).toBeInTheDocument();
    expect(within(heroCard).queryByLabelText("Shift 1")).not.toBeInTheDocument();
    expect(within(heroCard).queryByText("Day Shift")).not.toBeInTheDocument();
    expect(within(heroCard).queryByText("Nurse")).not.toBeInTheDocument();
    // With one shift left the card is that shift's, not "2 shifts" over one.
    expect(within(heroCard).queryByText("2 shifts")).not.toBeInTheDocument();
  });

  it("places split-shift staff inside each shift card with an also cue", () => {
    teamScheduleEntries = [
      createScheduleEntry({
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
        shiftName: "Day Shift / Evening Shift",
        startTime: "07:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 2,
            jobId: 11,
            shiftName: "Evening Shift",
            jobName: "Lead",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];

    render(<TeamScheduleScreen />);

    expect(screen.getAllByText("Bri Shaw")).toHaveLength(2);
    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Evening Shift").length).toBeGreaterThan(0);
    expect(screen.queryByText("Day Shift / Evening Shift")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Multiple shifts, 2 shifts")).not.toBeInTheDocument();
    expect(screen.queryByText("Shift 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Shift 2")).not.toBeInTheDocument();
    expect(screen.getByText("Also working Evening Shift")).toBeInTheDocument();
    expect(screen.getByText("Also working Day Shift")).toBeInTheDocument();
    expect(screen.getAllByText("7:00 AM - 3:00 PM").length).toBeGreaterThan(0);
    expect(screen.getAllByText("3:00 PM - 11:00 PM").length).toBeGreaterThan(0);
    expect(screen.getByText("Nurse")).toBeInTheDocument();
    expect(screen.getByText("Lead")).toBeInTheDocument();
  });

  // 42c: schedule notes are spelled out on team rows, per half of a double shift.
  it("lists a person's schedule notes on their team row", () => {
    teamScheduleEntries = [
      createScheduleEntry({
        indicators: [
          {
            indicatorTypeId: 7,
            focusAreaId: null,
            name: "Float",
            color: "#E24B4A",
            state: "published",
          },
        ],
      }),
    ];

    render(<TeamScheduleScreen />);

    expect(screen.getByLabelText("Schedule notes: Float")).toHaveTextContent("Float");
  });

  it("marks only the shift of a double that has the waiting request", () => {
    teamScheduleEntries = [
      createScheduleEntry({
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
        shiftName: "Day Shift / Evening Shift",
        startTime: "07:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            focusAreaId: 2,
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 2,
            jobId: 10,
            shiftName: "Evening Shift",
            jobName: "Nurse",
            startTime: "15:00:00",
            endTime: "23:00:00",
            focusAreaId: 2,
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];
    shiftRequests = [
      {
        id: "request-evening",
        type: "pickup",
        status: "open",
        requesterEmpId: "emp-2",
        requesterShiftDate: teamScheduleEntries[0].date,
        requesterPresentation: {
          segments: [{ shiftId: 2, jobId: 10, startTime: "15:00:00", endTime: "23:00:00" }],
        },
        targetEmpId: null,
        targetShiftDate: null,
        parentRequestId: null,
      },
    ];

    render(<TeamScheduleScreen />);

    const rows = screen.getAllByText("Bri Shaw").map((name) => name.closest("[role=button]"));
    const withNote = rows.filter((row) => row?.textContent?.includes("Request pending"));
    expect(rows).toHaveLength(2);
    expect(withNote).toHaveLength(1);
    expect(withNote[0]).toHaveTextContent("Also working Day Shift");
  });

  it("gives each half of a double shift its own shift's notes, each under its own area", () => {
    teamScheduleEntries = [
      createScheduleEntry({
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
        shiftName: "Day Shift / Evening Shift",
        startTime: "07:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            focusAreaId: 2,
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 2,
            jobId: 11,
            shiftName: "Evening Shift",
            jobName: "Lead",
            startTime: "15:00:00",
            endTime: "23:00:00",
            focusAreaId: 3,
            displayFocusAreaName: "Telemetry",
          },
        ],
        indicators: [
          {
            indicatorTypeId: 7,
            focusAreaId: 2,
            shiftId: 1,
            jobId: 10,
            name: "Float",
            color: "#E24B4A",
            state: "published",
          },
          {
            indicatorTypeId: 8,
            focusAreaId: 3,
            shiftId: 2,
            jobId: 11,
            name: "Training",
            color: "#378ADD",
            state: "published",
          },
          {
            indicatorTypeId: 9,
            focusAreaId: 2,
            shiftId: 1,
            jobId: 10,
            name: "New hire",
            color: "#1D9E75",
            state: "published",
          },
        ],
      }),
    ];

    render(<TeamScheduleScreen />);

    const dayHalf = screen
      .getByLabelText("Schedule notes: Float; New hire")
      .closest("[role=button]");
    expect(dayHalf).toHaveTextContent("Nurse");
    expect(dayHalf).toHaveTextContent("Also working Evening Shift in Telemetry");
    expect(screen.queryByLabelText("Schedule notes: Training")).not.toBeInTheDocument();
    expect(screen.getAllByText(/New hire/)).toHaveLength(1);

    fireEvent.click(screen.getByRole("tab", { name: "Telemetry" }));
    const eveningHalf = screen.getByLabelText("Schedule notes: Training").closest("[role=button]");
    expect(eveningHalf).toHaveTextContent("Lead");
    expect(eveningHalf).toHaveTextContent("Also working Day Shift in Skilled Nursing");
    expect(screen.queryByLabelText("Schedule notes: Float; New hire")).not.toBeInTheDocument();
  });

  it("shows mentored assignments with a full label on Home", () => {
    meScheduleEntries = [
      createScheduleEntry({
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Nurse",
            jobColor: "#ECFEFF",
            jobBorderColor: "#A5F3FC",
            jobTextColor: "#0E7490",
            shiftStartTime: "07:00:00",
            shiftEndTime: "15:00:00",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
            isMentored: true,
          },
        ],
      }),
    ];
    shiftRequests = [];
    openShifts = [];

    render(<HomeScheduleScreen />);

    expect(screen.getAllByText("(Mentored)").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Job Nurse mentored assignment").length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Mentored assignment")).not.toBeInTheDocument();
  });

  it("shows the next shift state when nothing is currently active", () => {
    vi.setSystemTime(new Date("2026-04-16T05:00:00.000Z"));

    render(<HomeScheduleScreen />);

    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    expect(screen.getByText("Starting in 2h")).toBeInTheDocument();
    expect(screen.getByLabelText("Thu, Apr 16")).toBeInTheDocument();
    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.queryByText("On duty")).not.toBeInTheDocument();
  });

  it("names a general shift in plain text, with no label or pill", () => {
    meScheduleEntries = [
      createScheduleEntry({
        shiftIds: [null],
        jobIds: [30],
        shiftLabel: "ADM",
        assignmentLabel: "ADM",
        shiftName: "Admin",
        focusAreaId: null,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "09:00:00",
        endTime: "17:00:00",
        segments: [
          {
            shiftId: null,
            jobId: 30,
            label: "ADM",
            shiftName: "Admin",
            jobName: "Admin",
            shiftStartTime: null,
            shiftEndTime: null,
            startTime: "09:00:00",
            endTime: "17:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];
    teamScheduleEntries = [
      createScheduleEntry({
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
        shiftIds: [null],
        jobIds: [30],
        shiftLabel: "ADM",
        assignmentLabel: "ADM",
        shiftName: "Admin",
        focusAreaId: null,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "09:00:00",
        endTime: "17:00:00",
        segments: [
          {
            shiftId: null,
            jobId: 30,
            label: "ADM",
            shiftName: "Admin",
            jobName: "Admin",
            shiftStartTime: null,
            shiftEndTime: null,
            startTime: "09:00:00",
            endTime: "17:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];

    render(<HomeScheduleScreen />);

    expect(screen.getAllByText("Admin")).toHaveLength(2);
    expect(screen.queryByText("General shift")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Job Admin")).not.toBeInTheDocument();
    expect(screen.queryByText("Working with")).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("me-hero-card")).queryByText("Skilled Nursing"),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("upcoming-today-row-2026-04-16")).queryByText("Skilled Nursing"),
    ).not.toBeInTheDocument();
  });

  it("keeps prior values off the Home hero and the schedule cards", () => {
    const change = {
      kind: "modified",
      previousPresentation: {
        label: "D",
        shiftName: "Day Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "15:00:00",
        segments: [],
      },
    };
    meScheduleEntries = [
      createScheduleEntry({
        change,
        shiftName: "Evening Shift",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 2,
            jobId: 10,
            shiftName: "Evening Shift",
            jobName: "Nurse",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];
    teamScheduleEntries = [createScheduleEntry({ employeeId: "emp-2", change })];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    const heroCard = screen.getByTestId("me-hero-card");
    expect(within(heroCard).queryByLabelText("Shift changed")).toBeNull();
    expect(
      within(screen.getByTestId("upcoming-today-row-2026-04-16")).queryByLabelText("Shift changed"),
    ).toBeNull();
    expect(within(heroCard).queryByLabelText(/Previous shift:/)).toBeNull();
    expect(screen.queryAllByLabelText("Shift changed")).toHaveLength(0);
    expect(screen.queryAllByLabelText(/Previous shift: Day Shift/)).toHaveLength(0);
  });

  it("shows no change pill on a double shift on Home", () => {
    const change = {
      kind: "modified",
      previousPresentation: {
        label: "D / E",
        shiftName: "Day Shift / Evening Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            jobName: "Mentor",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 2,
            jobId: 20,
            shiftName: "Evening Shift",
            jobName: "Supervisor",
            startTime: "14:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      },
    };
    const doubleShift = createScheduleEntry({
      shiftIds: [1, 2],
      jobIds: [10, 20],
      shiftLabel: "D / E",
      assignmentLabel: "D / E",
      shiftName: "Day Shift / Evening Shift",
      startTime: "07:00:00",
      endTime: "23:00:00",
      change,
      segments: [
        {
          shiftId: 1,
          jobId: 10,
          shiftName: "Day Shift",
          jobName: "Mentor",
          startTime: "07:00:00",
          endTime: "15:00:00",
          displayFocusAreaName: "Skilled Nursing",
        },
        {
          shiftId: 2,
          jobId: 20,
          shiftName: "Evening Shift",
          jobName: "Supervisor",
          startTime: "15:00:00",
          endTime: "23:00:00",
          displayFocusAreaName: "Skilled Nursing",
        },
      ],
    });
    meScheduleEntries = [doubleShift];
    teamScheduleEntries = [
      {
        ...doubleShift,
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
      },
    ];
    openShifts = [];
    shiftRequests = [];

    const personal = render(<HomeScheduleScreen />);

    const heroCard = within(screen.getByTestId("me-hero-card"));
    const todayRow = within(screen.getByTestId("upcoming-today-row-2026-04-16"));

    // The edited evening leads the card, so "Changed" sits beside its own name.
    expect(heroCard.queryByLabelText(/^Shift \d/)).toBeNull();
    expect(heroCard.queryByLabelText(/Multiple shifts/)).toBeNull();
    expect(heroCard.queryAllByLabelText(/changed/i)).toHaveLength(0);
    expect(heroCard.queryByLabelText(/Previous shift:/)).toBeNull();
    expect(todayRow.queryByLabelText(/^Shift \d/)).toBeNull();
    expect(todayRow.queryAllByLabelText(/changed/i)).toHaveLength(0);
    expect(
      todayRow.queryByLabelText(
        "Previous shift: Evening Shift · Skilled Nursing · 2:00 PM - 11:00 PM",
      ),
    ).toBeNull();
    expect(todayRow.queryByLabelText(/Previous shift: Day Shift/)).toBeNull();

    personal.unmount();
    render(<TeamScheduleScreen />);

    // The team rows name no change: what changed belongs to the shift's page.
    expect(screen.getByText("Also working Day Shift")).toBeInTheDocument();
    expect(screen.getByText("Also working Evening Shift")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Changed/)).toBeNull();
    expect(screen.queryByLabelText("Shift changed")).toBeNull();
  });

  it("shows no New pill on a second shift added on Home", () => {
    const daySegment = {
      shiftId: 1,
      jobId: 10,
      shiftName: "Day Shift",
      jobName: "Mentor",
      startTime: "07:00:00",
      endTime: "15:00:00",
      displayFocusAreaName: "Skilled Nursing",
    };
    const eveningSegment = {
      shiftId: 2,
      jobId: 20,
      shiftName: "Evening Shift",
      jobName: "Supervisor",
      startTime: "15:00:00",
      endTime: "23:00:00",
      displayFocusAreaName: "Skilled Nursing",
    };
    const doubleShift = createScheduleEntry({
      shiftIds: [1, 2],
      jobIds: [10, 20],
      shiftLabel: "D / E",
      assignmentLabel: "D / E",
      shiftName: "Day Shift / Evening Shift",
      startTime: "07:00:00",
      endTime: "23:00:00",
      change: {
        kind: "modified",
        previousPresentation: {
          label: "D",
          shiftName: "Day Shift",
          focusAreaId: 2,
          focusAreaName: "Skilled Nursing",
          displayFocusAreaName: "Skilled Nursing",
          startTime: "07:00:00",
          endTime: "15:00:00",
          segments: [daySegment],
        },
      },
      segments: [daySegment, eveningSegment],
    });
    meScheduleEntries = [doubleShift];
    teamScheduleEntries = [{ ...doubleShift, employeeId: "emp-2", employeeName: "Bri Shaw" }];
    openShifts = [];
    shiftRequests = [];

    const personal = render(<HomeScheduleScreen />);

    const todayRow = within(screen.getByTestId("upcoming-today-row-2026-04-16"));
    expect(todayRow.queryByLabelText(/^Shift \d/)).toBeNull();
    expect(todayRow.queryAllByLabelText(/new/i)).toHaveLength(0);
    expect(todayRow.queryByLabelText(/edited/i)).toBeNull();
    expect(todayRow.queryByLabelText(/Previous shift:/)).toBeNull();

    personal.unmount();
    render(<TeamScheduleScreen />);

    expect(screen.getByText("Also working Day Shift")).toBeInTheDocument();
    expect(screen.getByText("Also working Evening Shift")).toBeInTheDocument();
    expect(screen.queryByLabelText(/New/)).toBeNull();
    expect(screen.queryByLabelText("Shift new")).toBeNull();
    expect(screen.queryByLabelText(/Edited/)).toBeNull();
    expect(screen.queryByText(/^Was /)).toBeNull();
  });

  it("shows no New pill on Home, today or later", () => {
    const change = { kind: "new", isNewAddition: true };
    meScheduleEntries = [
      createScheduleEntry({ date: "2026-04-14", change }),
      createScheduleEntry({ date: "2026-04-15" }),
      createScheduleEntry({ date: "2026-04-17", change }),
    ];
    teamScheduleEntries = [];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    // Thursday the 16th is today: Tuesday's shift is done, Friday's is ahead
    // (on its row and as the next shift in the hero).
    expect(screen.queryAllByLabelText("Shift new")).toHaveLength(0);
    expect(
      screen.getByRole("button", { name: nextShiftPill("(Tomorrow, )?7:00 AM") }),
    ).toBeInTheDocument();
  });

  it("keeps the team schedule free of Was lines", () => {
    const changed = createScheduleEntry({
      shiftIds: [2],
      shiftLabel: "E",
      assignmentLabel: "E",
      shiftName: "Evening Shift",
      startTime: "15:00:00",
      endTime: "23:00:00",
      change: {
        kind: "modified",
        previousSegment: {
          shiftId: 1,
          jobId: 10,
          shiftName: "Day Shift",
          jobName: "Mentor",
          startTime: "07:00:00",
          endTime: "15:00:00",
          displayFocusAreaName: "Skilled Nursing",
        },
        previousPresentation: {
          label: "D",
          shiftName: "Day Shift",
          focusAreaId: 2,
          focusAreaName: "Skilled Nursing",
          displayFocusAreaName: "Skilled Nursing",
          startTime: "07:00:00",
          endTime: "15:00:00",
          segments: [
            {
              shiftId: 1,
              jobId: 10,
              shiftName: "Day Shift",
              jobName: "Mentor",
              startTime: "07:00:00",
              endTime: "15:00:00",
              displayFocusAreaName: "Skilled Nursing",
            },
          ],
        },
      },
      segments: [
        {
          shiftId: 2,
          jobId: 20,
          shiftName: "Evening Shift",
          jobName: "Supervisor",
          startTime: "15:00:00",
          endTime: "23:00:00",
          displayFocusAreaName: "Skilled Nursing",
        },
      ],
    });
    meScheduleEntries = [];
    teamScheduleEntries = [{ ...changed, employeeId: "emp-2", employeeName: "Bri Shaw" }];
    openShifts = [];
    shiftRequests = [];

    render(<TeamScheduleScreen />);
    expect(screen.getByText("Bri Shaw")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Previous shift:/)).toBeNull();
  });

  it("leaves a removed general shift out of Your Week", () => {
    const change = {
      kind: "deleted",
      previousPresentation: {
        label: "ADM",
        shiftName: "Admin",
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: "09:00:00",
        endTime: "17:00:00",
        segments: [],
      },
    };
    meScheduleEntries = [
      createScheduleEntry({
        shiftIds: [null],
        jobIds: [30],
        shiftLabel: "ADM",
        assignmentLabel: "ADM",
        shiftName: "Admin",
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: "09:00:00",
        endTime: "17:00:00",
        change,
        segments: [
          {
            shiftId: null,
            jobId: 30,
            shiftName: "Admin",
            jobName: "Admin",
            startTime: "09:00:00",
            endTime: "17:00:00",
            displayFocusAreaName: null,
          },
        ],
      }),
      // A scheduled sibling day keeps Your Week on the page; a removed shift
      // alone would show only the empty state.
      createScheduleEntry({ date: "2026-04-18" }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);
    fireEvent.click(screen.getByLabelText(nextShiftPill()));

    expect(screen.getByText(FREE_TODAY)).toBeInTheDocument();
    expect(screen.queryByTestId("me-empty-schedule-state")).toBeNull();
    const todayRow = screen.getByTestId("upcoming-today-row-2026-04-16");
    expect(within(todayRow).getByText("Unscheduled")).toBeInTheDocument();
    expect(within(todayRow).queryByLabelText("Shift removed")).toBeNull();
    expect(
      within(screen.getByTestId("upcoming-today-row-2026-04-16")).queryByLabelText(
        "Previous shift: Admin · 9:00 AM - 5:00 PM",
      ),
    ).toBeNull();
  });

  it("leaves a removed shift out of a day with nothing else", () => {
    const change = {
      kind: "deleted",
      previousPresentation: {
        label: "D",
        shiftName: "Day Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "15:00:00",
        segments: [],
      },
    };
    meScheduleEntries = [
      createScheduleEntry({
        shiftIds: [],
        jobIds: [],
        shiftLabel: "",
        assignmentLabel: null,
        shiftName: "",
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: null,
        endTime: null,
        segments: [],
        change,
      }),
      // A scheduled sibling day keeps Your Week on the page; a removed shift
      // alone would show only the empty state.
      createScheduleEntry({ date: "2026-04-18" }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);
    fireEvent.click(screen.getByLabelText(nextShiftPill()));

    const todayRow = screen.getByTestId("upcoming-today-row-2026-04-16");
    expect(within(todayRow).getByText("Unscheduled")).toBeInTheDocument();
    expect(within(todayRow).queryByLabelText("Shift removed")).toBeNull();
    expect(
      within(todayRow).queryByLabelText(
        "Previous shift: Day Shift · Skilled Nursing · 7:00 AM - 3:00 PM",
      ),
    ).toBeNull();
  });

  it("leaves a removed shift out beside a shift that stays", () => {
    const deletedChange = {
      kind: "deleted",
      previousPresentation: {
        label: "E",
        shiftName: "Evening Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [],
      },
    };
    meScheduleEntries = [
      createScheduleEntry(),
      createScheduleEntry({
        shiftIds: [],
        jobIds: [],
        shiftLabel: "",
        assignmentLabel: null,
        shiftName: "",
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: null,
        endTime: null,
        segments: [],
        change: deletedChange,
      }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    const todayRow = within(screen.getByTestId("upcoming-today-row-2026-04-16"));
    expect(todayRow.getByText("Day Shift")).toBeInTheDocument();
    expect(
      todayRow.queryByLabelText(
        "Previous shift: Evening Shift · Skilled Nursing · 3:00 PM - 11:00 PM",
      ),
    ).toBeNull();
    expect(todayRow.queryByLabelText("Shift removed")).toBeNull();
  });

  it("leaves a removed absence out of an unscheduled day", () => {
    const change = {
      kind: "deleted",
      previousPresentation: {
        label: "PTO",
        shiftName: "Paid Time Off",
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: null,
        endTime: null,
        segments: [],
      },
    };
    meScheduleEntries = [
      createScheduleEntry({
        shiftIds: [],
        jobIds: [],
        shiftLabel: "",
        assignmentLabel: null,
        shiftName: "",
        absenceTypeId: null,
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: null,
        endTime: null,
        segments: [],
        change,
      }),
      // A scheduled sibling day keeps Your Week on the page; a removed shift
      // alone would show only the empty state.
      createScheduleEntry({ date: "2026-04-18" }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);
    fireEvent.click(screen.getByLabelText(nextShiftPill()));

    const todayRow = screen.getByTestId("upcoming-today-row-2026-04-16");
    expect(within(todayRow).getByText("Unscheduled")).toBeInTheDocument();
    expect(within(todayRow).queryByLabelText("Shift removed")).toBeNull();
    expect(within(todayRow).queryByLabelText("Previous shift: Paid Time Off")).toBeNull();
  });

  it("leaves a removed double shift out of its day", () => {
    const change = {
      kind: "deleted",
      previousPresentation: {
        label: "D / E",
        shiftName: "Day Shift / Evening Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 10,
            shiftName: "Day Shift",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
          {
            shiftId: 2,
            jobId: 20,
            shiftName: "Evening Shift",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      },
    };
    meScheduleEntries = [
      createScheduleEntry({
        shiftIds: [],
        jobIds: [],
        shiftLabel: "",
        assignmentLabel: null,
        shiftName: "",
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: null,
        endTime: null,
        segments: [],
        change,
      }),
      // A scheduled sibling day keeps Your Week on the page; a removed shift
      // alone would show only the empty state.
      createScheduleEntry({ date: "2026-04-18" }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);
    fireEvent.click(screen.getByLabelText(nextShiftPill()));

    const todayRow = within(screen.getByTestId("upcoming-today-row-2026-04-16"));
    expect(todayRow.queryAllByLabelText(/Previous shift:/)).toHaveLength(0);
    expect(
      todayRow.queryByLabelText(
        "Previous shift: Day Shift · Skilled Nursing · 7:00 AM - 3:00 PM; Evening Shift · Skilled Nursing · 3:00 PM - 11:00 PM",
      ),
    ).toBeNull();
  });

  it("keeps unscheduled dates in Your Week, with no change pills or removed shifts", () => {
    const editedChange = {
      kind: "modified",
      previousPresentation: {
        label: "D",
        shiftName: "Day Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "07:00:00",
        endTime: "15:00:00",
        segments: [],
      },
    };
    const deletedChange = {
      kind: "deleted",
      previousPresentation: {
        label: "E",
        shiftName: "Evening Shift",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [],
      },
    };
    meScheduleEntries = [
      createScheduleEntry({ change: editedChange }),
      createScheduleEntry({
        date: "2026-04-18",
        change: deletedChange,
        shiftIds: [2],
        shiftLabel: "E",
        assignmentLabel: "E",
        shiftName: "Evening Shift",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 2,
            jobId: 10,
            shiftName: "Evening Shift",
            jobName: "Mentor",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];
    openShifts = [];
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    // Every free day is a row of its own, even several in a row.
    ["2026-04-12", "2026-04-13", "2026-04-14", "2026-04-15", "2026-04-17"].forEach((date) => {
      expect(screen.getByTestId(`upcoming-unscheduled-row-${date}`)).toHaveTextContent(
        "Unscheduled",
      );
    });
    expect(screen.queryByLabelText(/^Unscheduled .* to /)).toBeNull();
    expect(screen.queryByText("No shift scheduled")).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("upcoming-today-row-2026-04-16")).queryByLabelText("Shift changed"),
    ).toBeNull();
    const deletedDay = screen.getByTestId("upcoming-unscheduled-row-2026-04-18");
    expect(within(deletedDay).getByText("Unscheduled")).toBeInTheDocument();
    expect(within(deletedDay).queryByLabelText("Shift removed")).toBeNull();
    expect(
      within(deletedDay).queryByLabelText(
        "Previous shift: Evening Shift · Skilled Nursing · 3:00 PM - 11:00 PM",
      ),
    ).toBeNull();
  });

  it("shows the first shift in the week on the top card after next-week navigation", () => {
    const nextWeekEntries = [
      createScheduleEntry({
        date: "2026-04-19",
        shiftIds: [],
        jobIds: [],
        shiftLabel: "PTO",
        assignmentLabel: null,
        shiftName: "Paid Time Off",
        absenceTypeId: 1,
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: null,
        endTime: null,
        segments: [],
      }),
      createScheduleEntry({
        date: "2026-04-20",
        shiftName: "Monday First Shift",
        shiftLabel: "M",
        assignmentLabel: "M",
        startTime: "07:00:00",
        endTime: "15:00:00",
        segments: [
          {
            shiftId: 1,
            jobId: 20,
            shiftName: "Monday First Shift",
            jobName: "Nurse",
            shiftStartTime: "07:00:00",
            shiftEndTime: "15:00:00",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createScheduleEntry({
        date: "2026-04-23",
        shiftName: "Thursday Later Shift",
        shiftLabel: "T",
        assignmentLabel: "T",
        startTime: "15:00:00",
        endTime: "23:00:00",
        segments: [
          {
            shiftId: 2,
            jobId: 10,
            shiftName: "Thursday Later Shift",
            jobName: "Mentor",
            shiftStartTime: "15:00:00",
            shiftEndTime: "23:00:00",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Telemetry",
          },
        ],
      }),
    ];

    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return createQueryResult({
          openShifts,
          requests: shiftRequests,
        });
      }

      return createQueryResult({
        employee: {
          id: "emp-1",
        },
        entries: queryKey[4] === "2026-04-19" ? nextWeekEntries : meScheduleEntries,
        range: {
          startDate: queryKey[4] === "2026-04-19" ? "2026-04-19" : "2026-04-12",
          endDate: queryKey[4] === "2026-04-19" ? "2026-04-25" : "2026-04-18",
        },
      });
    });

    render(<HomeScheduleScreen />);

    fireEvent.click(screen.getByRole("button", { name: "Next week" }));

    expect(screen.getByLabelText("Mon, Apr 20")).toBeInTheDocument();
    expect(screen.getAllByText("Monday First Shift").length).toBeGreaterThan(1);
  });

  it("shows nothing of the week before until every read of the next week lands", () => {
    // The person's own week and the requests have landed for the next week;
    // the team's, which names who they work with, still holds the week before.
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      const nextWeek = queryKey.includes("2026-04-19");
      if (queryKey[1] === "requests") {
        return createQueryResult({ openShifts, requests: shiftRequests });
      }
      if (queryKey[2] === "team") {
        return {
          ...createQueryResult({
            entries: teamScheduleEntries,
            range: { startDate: "2026-04-12", endDate: "2026-04-18" },
          }),
          isPlaceholderData: nextWeek,
        };
      }
      return createQueryResult({
        employee: { id: "emp-1" },
        entries: nextWeek ? [] : meScheduleEntries,
        range: nextWeek
          ? { startDate: "2026-04-19", endDate: "2026-04-25" }
          : { startDate: "2026-04-12", endDate: "2026-04-18" },
      });
    });

    render(<HomeScheduleScreen />);
    expect(screen.getByLabelText("24 hours scheduled")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next week" }));

    // No empty state, no week list and no hours until the week is whole.
    expect(screen.queryByTestId("me-empty-schedule-state")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/hours scheduled/)).not.toBeInTheDocument();
    expect(screen.getAllByLabelText("Loading week").length).toBeGreaterThan(0);
  });

  it("updates the active shift remaining time as the clock advances", () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-16T12:00:00.000Z"));

    render(<HomeScheduleScreen />);

    expect(screen.getByText("3h left")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(screen.getByText("2h 59m left")).toBeInTheDocument();
  });

  it("does not poll schedule content on a foreground timer", () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-16T12:00:00.000Z"));
    const bootstrapRefetch = vi.fn().mockResolvedValue(undefined);
    const scheduleRefetch = vi.fn().mockResolvedValue(undefined);
    const requestsRefetch = vi.fn().mockResolvedValue(undefined);

    useBootstrap.mockReturnValue({
      data: {
        linkedEmployee: {
          id: "emp-1",
          firstName: "Alex",
          lastName: "Kim",
          status: "active",
          focusAreaIds: [2],
        },
        currentOrg: {
          timezone: null,
          shiftDisplayMode: "code",
          labels: {
            focusArea: "Focus Areas",
          },
        },
        focusAreas: [
          {
            id: 2,
            name: "Skilled Nursing",
          },
        ],
        unreadNotificationCount: 2,
        effectiveRole: "admin",
        permissions: {
          canViewSchedule: true,
          canApproveShiftRequests: true,
          canManageEmployees: true,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: bootstrapRefetch,
    } as never);
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return {
          ...createQueryResult({
            openShifts,
            requests: shiftRequests,
          }),
          refetch: requestsRefetch,
        };
      }

      return {
        ...createQueryResult({
          employee: {
            id: "emp-1",
          },
          entries: meScheduleEntries,
          range: {
            startDate: "2026-04-12",
            endDate: "2026-04-18",
          },
        }),
        refetch: scheduleRefetch,
      };
    });

    render(<HomeScheduleScreen />);

    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    expect(bootstrapRefetch).not.toHaveBeenCalled();
    expect(scheduleRefetch).not.toHaveBeenCalled();
    expect(requestsRefetch).not.toHaveBeenCalled();
  });

  it("routes to the requests tab and claims an open shift from Home", () => {
    render(<HomeScheduleScreen />);

    fireEvent.click(screen.getByRole("button", { name: "See all: Open shifts" }));
    expect(routerPush).toHaveBeenCalledWith("/(tabs)/requests");

    // The posted pickup leads the carousel; the coverage gap follows it.
    fireEvent.click(screen.getAllByRole("button", { name: "Claim" })[0]!);
    expect(screen.getByText("Claim this shift?")).toBeInTheDocument();
    expect(mutationSpy).not.toHaveBeenCalled();
    confirmDialog("Claim");
    expect(mutationSpy).toHaveBeenCalledWith(
      {
        requestId: "request-open-1",
        body: {
          action: "claim",
          claimerEmpId: "emp-1",
        },
        requestType: "pickup",
      },
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
  });

  it("shows Me open-shift opportunities as one ticket per day in a carousel", () => {
    openShifts = [
      createOpenShift({
        id: "open-sunday",
        date: "2026-04-19",
        needed: 3,
        presentation: {
          label: "Sunday Open",
          focusAreaId: 2,
          focusAreaName: "Skilled Nursing",
          displayFocusAreaName: "Skilled Nursing",
          startTime: "15:00:00",
          endTime: "23:00:00",
          segments: [
            {
              shiftId: 1,
              jobId: 20,
              shiftName: "Sunday Open",
              jobName: "Nurse",
              startTime: "15:00:00",
              endTime: "23:00:00",
              displayFocusAreaName: "Skilled Nursing",
            },
          ],
        },
      }),
    ];
    shiftRequests = [
      createShiftRequest({
        id: "request-saturday-early",
        requesterName: "Mina Diaz",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 3,
            jobId: 21,
            shiftName: "Saturday Pickup Early",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createShiftRequest({
        id: "request-saturday-late",
        requesterName: "Ivy Stone",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 4,
            jobId: 22,
            shiftName: "Saturday Pickup Late",
            jobName: "Nurse",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];

    render(<HomeScheduleScreen />);

    expect(screen.getByLabelText("Open shifts carousel")).toBeInTheDocument();
    // One ticket per day, its day on the tile; a second Saturday shift is
    // counted on the first and opens with it.
    expect(screen.getByLabelText("Show all open shifts for Sat, Apr 18")).toHaveTextContent(
      "1 more this day",
    );
    expect(screen.getByLabelText("Sat, Apr 18")).toBeInTheDocument();
    expect(screen.getByLabelText("Sun, Apr 19")).toBeInTheDocument();
    expect(screen.getByText(/3 needed$/)).toBeInTheDocument();
    expect(screen.queryByText("Saturday Pickup Late")).not.toBeInTheDocument();

    const content = document.body.textContent ?? "";
    expect(content.indexOf("SAT18")).toBeLessThan(content.indexOf("Saturday Pickup Early"));
    // Sunday is next week, so its tile names the month.
    expect(content.indexOf("Saturday Pickup Early")).toBeLessThan(content.indexOf("APR19"));
  });

  it("opens a stacked Me open-shift day in a sheet instead of growing the deck", () => {
    openShifts = [];
    shiftRequests = [
      createShiftRequest({
        id: "request-saturday-1",
        requesterName: "Mina Diaz",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 3,
            jobId: 21,
            shiftName: "Saturday Pickup Early",
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createShiftRequest({
        id: "request-saturday-2",
        requesterName: "Ivy Stone",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 4,
            jobId: 22,
            shiftName: "Saturday Pickup Mid",
            jobName: "Nurse",
            startTime: "09:00:00",
            endTime: "17:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createShiftRequest({
        id: "request-saturday-3",
        requesterName: "Noah Wynn",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 5,
            jobId: 23,
            shiftName: "Saturday Pickup Late",
            jobName: "Nurse",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createShiftRequest({
        id: "request-saturday-4",
        requesterName: "Tara Cole",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 6,
            jobId: 24,
            shiftName: "Saturday Pickup Overnight",
            jobName: "Nurse",
            startTime: "19:00:00",
            endTime: "03:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createShiftRequest({
        id: "request-saturday-5",
        requesterName: "Elle Ray",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 7,
            jobId: 25,
            shiftName: "Saturday Pickup Extra",
            jobName: "Nurse",
            startTime: "23:00:00",
            endTime: "07:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];

    render(<HomeScheduleScreen />);

    expect(screen.getByText("4 more this day")).toBeInTheDocument();
    expect(screen.queryByText("Saturday Pickup Extra")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Show all open shifts for Sat, Apr 18"));

    // The day opens in a sheet; the carousel deck itself does not grow.
    expect(screen.getByText("5 open shifts")).toBeInTheDocument();
    expect(screen.getByText("Saturday Pickup Extra")).toBeInTheDocument();
    expect(screen.getByLabelText("Show all open shifts for Sat, Apr 18")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Collapse open shifts/)).toBeNull();

    fireEvent.click(screen.getByLabelText("Dismiss open shifts"));

    expect(screen.queryByText("Saturday Pickup Extra")).not.toBeInTheDocument();
  });

  it("closes the day sheet before a claim taken inside it asks for confirmation", () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-16T12:00:00.000Z"));
    openShifts = [];
    shiftRequests = ["Early", "Mid", "Late"].map((name, index) =>
      createShiftRequest({
        id: `request-saturday-${index + 1}`,
        requesterName: "Mina Diaz",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 3 + index,
            jobId: 21,
            shiftName: `Saturday Pickup ${name}`,
            jobName: "Nurse",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    );

    render(<HomeScheduleScreen />);

    fireEvent.click(screen.getByLabelText("Show all open shifts for Sat, Apr 18"));
    expect(screen.getByText("Saturday Pickup Late")).toBeInTheDocument();

    const claimButtons = screen.getAllByRole("button", { name: "Claim" });
    fireEvent.click(claimButtons[claimButtons.length - 1]!);

    // The sheet leaves first; the confirmation is its own Modal and waits for it.
    expect(screen.queryByText("Saturday Pickup Late")).not.toBeInTheDocument();
    expect(screen.queryByText("Claim this shift?")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.getByText("Claim this shift?")).toBeInTheDocument();
  });

  it("does not repeat absence and general-shift names in the day sheet", () => {
    meScheduleEntries = [createScheduleEntry()];
    teamScheduleEntries = [];
    openShifts = [];
    shiftRequests = [
      createShiftRequest({
        id: "request-absence",
        requesterName: "Mina Diaz",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [],
        requesterState: {
          kind: "absence",
          segments: [],
          absenceTypeId: 1,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        },
        requesterPresentation: {
          label: "Paid Time Off",
          shiftName: "Paid Time Off",
          focusAreaId: null,
          focusAreaName: null,
          displayFocusAreaName: null,
          startTime: null,
          endTime: null,
          segments: [],
        },
        absenceTypeId: 1,
      }),
      createShiftRequest({
        id: "request-absence-normal",
        requesterName: "Ivy Stone",
        requesterShiftDate: "2026-04-18",
        requesterSegments: [
          {
            shiftId: 4,
            jobId: 22,
            shiftName: "Saturday Pickup Mid",
            jobName: "Nurse",
            startTime: "09:00:00",
            endTime: "17:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
      createShiftRequest({
        id: "request-general",
        requesterName: "Noah Wynn",
        requesterShiftDate: "2026-04-19",
        requesterSegments: [],
        requesterState: {
          kind: "worked",
          segments: [{ shiftId: null, jobId: 30, position: 0 }],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        },
        requesterPresentation: {
          label: "Admin",
          shiftName: "Admin",
          focusAreaId: null,
          focusAreaName: null,
          displayFocusAreaName: null,
          startTime: "09:00:00",
          endTime: "17:00:00",
          segments: [
            {
              shiftId: null,
              jobId: 30,
              shiftName: "Admin",
              jobName: "Admin",
              startTime: "09:00:00",
              endTime: "17:00:00",
              displayFocusAreaName: null,
            },
          ],
        },
      }),
      createShiftRequest({
        id: "request-general-normal",
        requesterName: "Tara Cole",
        requesterShiftDate: "2026-04-19",
        requesterSegments: [
          {
            shiftId: 5,
            jobId: 23,
            shiftName: "Sunday Pickup Late",
            jobName: "Nurse",
            startTime: "15:00:00",
            endTime: "23:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];

    render(<HomeScheduleScreen />);

    // The deck's lead card stays on the page while its day is open in the
    // sheet, so each name gains exactly one more copy: the sheet's card, with
    // the absence or general-shift name as the title and not again as a pill.
    const paidTimeOffOnDeck = screen.queryAllByText("Paid Time Off").length;
    fireEvent.click(screen.getByLabelText("Show all open shifts for Sat, Apr 18"));

    expect(screen.getAllByText("Paid Time Off")).toHaveLength(paidTimeOffOnDeck + 1);
    expect(screen.getAllByText("Absence").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByLabelText("Dismiss open shifts"));
    const adminOnDeck = screen.queryAllByText("Admin").length;
    fireEvent.click(screen.getByLabelText("Show all open shifts for Sun, Apr 19"));

    expect(screen.getAllByText("Admin")).toHaveLength(adminOnDeck + 1);
    expect(screen.queryByText("General shift")).not.toBeInTheDocument();
  });

  it("volunteers for a coverage-gap open shift from Home", () => {
    shiftRequests = [];
    render(<HomeScheduleScreen />);

    fireEvent.click(screen.getAllByRole("button", { name: "Claim" })[0]);
    expect(screen.getByText("Claim this shift?")).toBeInTheDocument();
    expect(mutationSpy).not.toHaveBeenCalled();
    confirmDialog("Claim");

    expect(mutationSpy).toHaveBeenCalledWith(
      {
        requestId: "coverage-gap-1",
        body: {
          action: "volunteer_open_shift",
          empId: "emp-1",
          shiftDate: "2026-04-19",
          focusAreaId: 2,
          state: openShifts[0].state,
        },
        requestType: null,
      },
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
  });

  it("renders split coverage-gap open shifts with the same segment job pills", () => {
    shiftRequests = [];
    openShifts = [
      createOpenShift({
        id: "split-coverage-gap",
        state: {
          kind: "worked",
          segments: [
            { shiftId: 1, jobId: 20, position: 0 },
            { shiftId: 2, jobId: 21, position: 1 },
          ],
          absenceTypeId: null,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: false,
        },
        presentation: {
          label: "Day Shift / Evening Shift",
          focusAreaId: 2,
          focusAreaName: "Skilled Nursing",
          displayFocusAreaName: "Skilled Nursing",
          startTime: "07:00:00",
          endTime: "23:00:00",
          segments: [
            {
              shiftId: 1,
              jobId: 20,
              shiftName: "Day Shift",
              jobName: "Nurse",
              startTime: "07:00:00",
              endTime: "15:00:00",
              displayFocusAreaName: "Skilled Nursing",
            },
            {
              shiftId: 2,
              jobId: 21,
              shiftName: "Evening Shift",
              jobName: "Lead",
              startTime: "15:00:00",
              endTime: "23:00:00",
              displayFocusAreaName: "Skilled Nursing",
            },
          ],
        },
      }),
    ];

    render(<HomeScheduleScreen />);

    // Both shifts show by name; no count badge.
    expect(screen.queryByLabelText("Multiple shifts, 2 shifts")).toBeNull();
    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Evening Shift").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Job Nurse").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Job Lead")).toBeInTheDocument();
  });

  // Home is not the dashboard: a section with nothing to act on is left out
  // rather than shown as an empty state.
  it("leaves the open shifts section off Home when there are no open items", () => {
    shiftRequests = shiftRequests.filter((request) => request.type !== "pickup");
    openShifts = [];

    render(<HomeScheduleScreen />);

    expect(screen.queryByText("Open shifts")).not.toBeInTheDocument();
    expect(screen.queryByText("No open shifts")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Claim" })).not.toBeInTheDocument();
  });

  it("leaves the cover requests section off Home when nothing needs a response", () => {
    shiftRequests = [];

    render(<HomeScheduleScreen />);

    expect(screen.queryByText("Needs your response")).not.toBeInTheDocument();
    expect(screen.queryByText("All caught up")).not.toBeInTheDocument();
  });

  it("accepts and declines shift cover requests from Home", async () => {
    render(<HomeScheduleScreen />);

    fireEvent.click(screen.getByText("Accept"));
    expect(screen.getByText("Accept request?")).toBeInTheDocument();
    confirmDialog("Accept");
    expect(mutationSpy).toHaveBeenCalledWith(
      {
        requestId: "request-cover-1",
        body: {
          action: "respond",
          empId: "emp-1",
          accept: true,
        },
        requestType: "swap",
      },
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
    // Awaited so the confirm sheet's busy latch reopens: it clears on a
    // microtask after `onSettled` resolves, and a synchronous `act` would let
    // the Decline below be dropped as a double-press of the Accept.
    await act(async () => {
      mutationSpy.mock.calls[0][1].onSettled();
    });

    fireEvent.click(screen.getByText("Decline"));
    expect(screen.getByText("Decline request?")).toBeInTheDocument();
    confirmDialog("Decline");
    expect(mutationSpy).toHaveBeenCalledWith(
      {
        requestId: "request-cover-1",
        body: {
          action: "respond",
          empId: "emp-1",
          accept: false,
        },
        requestType: "swap",
      },
      expect.objectContaining({ onSettled: expect.any(Function) }),
    );
  });

  it("lists the absence for the rest of the day after the shift in Your Week and the hero", () => {
    meScheduleEntries = [withRestOfDaySick(createScheduleEntry())];

    render(<HomeScheduleScreen />);

    const row = screen.getByTestId("upcoming-rest-of-day-row-2026-04-16");
    expect(row).toHaveTextContent("Sick");
    expect(row).toHaveTextContent("Part of the day");
    const hero = screen.getByTestId("me-hero-card");
    expect(within(hero).getByText("Sick")).toBeInTheDocument();
    expect(hero.textContent!.indexOf("Sick")).toBeGreaterThan(hero.textContent!.indexOf("Mentor"));
  });

  it("lists an arrived-late absence before the shift in Your Week, with its time (item 50)", () => {
    const entry = withRestOfDaySick(createScheduleEntry());
    meScheduleEntries = [
      {
        ...entry,
        presentation: {
          ...entry.presentation,
          restOfDayAbsence: {
            ...entry.presentation.restOfDayAbsence!,
            startTime: "07:00",
            endTime: "09:00",
            arrivedLate: true,
          },
        },
      },
    ];

    render(<HomeScheduleScreen />);

    const row = screen.getByTestId("upcoming-rest-of-day-row-2026-04-16");
    expect(row).toHaveTextContent("7:00 AM - 9:00 AM");
    expect(row).not.toHaveTextContent("Part of the day");
    const list = row.closest("[data-testid]")?.parentElement?.parentElement ?? document.body;
    expect(list.textContent!.indexOf("7:00 AM - 9:00 AM")).toBeLessThan(
      list.textContent!.lastIndexOf("Day Shift"),
    );
  });

  it("puts the absence for the rest of the day after the shift on a team row", () => {
    teamScheduleEntries = teamScheduleEntries.map((entry, index) =>
      index === 0 ? withRestOfDaySick(entry) : entry,
    );

    render(<TeamScheduleScreen />);

    const sickPill = screen.getByLabelText("Absence Sick");
    const row = sickPill.closest("[data-testid], div")!.parentElement!;
    expect(row.textContent!.indexOf("Sick")).toBeGreaterThan(row.textContent!.indexOf("Mentor"));
  });

  it("shows job-focused team rows and opens shift detail from the Schedule tab", () => {
    render(<TeamScheduleScreen />);

    // The header names the month, its year only outside the current one.
    expect(screen.getByText("April")).toBeInTheDocument();
    // Today is Home's arrow, shown only away from today.
    expect(screen.queryByRole("button", { name: "Today" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("today-date-dot-2026-04-16")).not.toBeInTheDocument();
    // Focus areas are a shared ScrollableTabStrip now, so they carry role="tab"
    // and their bare label, matching the Requests strip.
    expect(screen.getByRole("tab", { name: "Skilled Nursing" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const headerControlLabels = [...screen.getAllByRole("button"), ...screen.getAllByRole("tab")]
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map((control) => control.getAttribute("aria-label") ?? control.textContent);
    expect(headerControlLabels.indexOf("Select Sat, Apr 18")).toBeLessThan(
      headerControlLabels.indexOf("Emergency"),
    );
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.queryByText("Alex Kim")).not.toBeInTheDocument();
    expect(screen.getByText("Bri Shaw")).toBeInTheDocument();
    const mentoredJobPill = screen.getByLabelText("Job Mentor mentored assignment");
    expect(mentoredJobPill).toHaveTextContent("Mentor");
    expect(mentoredJobPill).toHaveTextContent("(Mentored)");
    expect(mentoredJobPill).not.toHaveTextContent("(MENTORED)");
    expect(screen.getByText("Supervisor")).toBeInTheDocument();
    expect(screen.getAllByText("Day Shift")).toHaveLength(1);
    expect(screen.queryByText("Day Shift Supervisor")).not.toBeInTheDocument();
    expect(screen.getAllByText("7:00 AM - 3:00 PM").length).toBeGreaterThan(0);
    expect(screen.getByText("8:00 AM - 4:00 PM")).toBeInTheDocument();
    expect(screen.queryByText("6:15 AM - 3:00 PM")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("You"));

    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/shift/[employeeId]/[date]",
      params: {
        employeeId: "emp-1",
        date: "2026-04-16",
        rangeStart: "2026-04-12",
        rangeEnd: "2026-04-18",
        source: "team",
        fromSplit: "1",
      },
    });
  });

  it("navigates the team week strip with horizontal swipes", async () => {
    const { Animated } = await import("react-native");
    const springSpy = vi.spyOn(Animated, "spring").mockImplementation(
      () =>
        ({
          start: vi.fn(),
          stop: vi.fn(),
        }) as never,
    );
    const nextWeekEntries = [
      createScheduleEntry({
        employeeName: "Next Week Nurse",
        date: "2026-04-23",
        focusAreaId: 2,
        focusAreaName: "Skilled Nursing",
        displayFocusAreaName: "Skilled Nursing",
        shiftName: "Next Thursday Shift",
        shiftLabel: "N",
        assignmentLabel: "N",
        segments: [
          {
            shiftId: 1,
            jobId: 20,
            shiftName: "Next Thursday Shift",
            jobName: "Nurse",
            shiftStartTime: "07:00:00",
            shiftEndTime: "15:00:00",
            startTime: "07:00:00",
            endTime: "15:00:00",
            displayFocusAreaName: "Skilled Nursing",
          },
        ],
      }),
    ];

    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      if (queryKey[1] === "requests") {
        return createQueryResult({
          openShifts,
          requests: shiftRequests,
        });
      }

      if (queryKey[2] === "team") {
        return createQueryResult({
          entries: queryKey[4] === "2026-04-19" ? nextWeekEntries : teamScheduleEntries,
          range: {
            startDate: queryKey[4] === "2026-04-19" ? "2026-04-19" : "2026-04-12",
            endDate: queryKey[4] === "2026-04-19" ? "2026-04-25" : "2026-04-18",
          },
        });
      }

      return createQueryResult({
        employee: {
          id: "emp-1",
        },
        entries: meScheduleEntries,
        range: {
          startDate: "2026-04-12",
          endDate: "2026-04-18",
        },
      });
    });

    render(<TeamScheduleScreen />);

    function fireQuickWeekSwipe(index: number) {
      const weekStrip = screen.getByLabelText("Schedule week strip");
      const baseTimestamp = 1000 + index * 100;
      const quickStart = createEvent.touchStart(weekStrip, {
        changedTouches: [{ pageX: 280 }],
        touches: [{ pageX: 280 }],
      });
      Object.defineProperty(quickStart, "timeStamp", {
        configurable: true,
        value: baseTimestamp,
      });
      fireEvent(weekStrip, quickStart);

      const quickMove = createEvent.touchMove(weekStrip, {
        changedTouches: [{ pageX: 230 }],
        touches: [{ pageX: 230 }],
      });
      Object.defineProperty(quickMove, "timeStamp", {
        configurable: true,
        value: baseTimestamp + 40,
      });
      fireEvent(weekStrip, quickMove);

      const quickEnd = createEvent.touchEnd(weekStrip, {
        changedTouches: [{ pageX: 230 }],
      });
      Object.defineProperty(quickEnd, "timeStamp", {
        configurable: true,
        value: baseTimestamp + 80,
      });
      fireEvent(weekStrip, quickEnd);
    }

    const initialWeekStrip = screen.getByLabelText("Schedule week strip");
    fireEvent.touchStart(initialWeekStrip, {
      changedTouches: [{ pageX: 280 }],
      touches: [{ pageX: 280 }],
    });
    fireEvent.touchMove(initialWeekStrip, {
      changedTouches: [{ pageX: 250 }],
      touches: [{ pageX: 250 }],
    });
    fireEvent.touchEnd(initialWeekStrip, {
      changedTouches: [{ pageX: 250 }],
    });

    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.queryByText("Next Week Nurse")).not.toBeInTheDocument();

    fireQuickWeekSwipe(0);

    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.queryByText("Next Week Nurse")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select Thu, Apr 23" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    for (let index = 1; index < 10; index += 1) {
      fireQuickWeekSwipe(index);
    }

    expect(screen.getByRole("button", { name: "Select Thu, Jun 25" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(useQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          "mobile",
          "schedule",
          "team",
          ["unreadable", null, null],
          "2026-06-21",
          "2026-06-27",
        ],
      }),
    );
    springSpy.mockRestore();
  });

  it("opens on the focus area a dashboard coverage row asked for", () => {
    // Emergency is not the linked employee's home focus area, so the default
    // tab would be Skilled Nursing; the param has to win.
    useLocalSearchParams.mockReturnValue({ focusAreaId: "1" });

    render(<TeamScheduleScreen />);

    expect(screen.getByRole("tab", { name: "Emergency" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the Schedule tab pill flow working with focus-area filtering", () => {
    render(<TeamScheduleScreen />);

    fireEvent.click(screen.getByRole("tab", { name: "Emergency" }));

    expect(screen.queryByLabelText("Focus area filter popup")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Emergency" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Chris Hall")).toBeInTheDocument();
    expect(screen.getByText("Nurse")).toBeInTheDocument();
    expect(screen.queryByText("You")).not.toBeInTheDocument();
    expect(screen.queryByText("Alex Kim")).not.toBeInTheDocument();
  });

  it("shows a General shifts tab that excludes focus-area and absence entries", () => {
    teamScheduleEntries = [
      createScheduleEntry({
        employeeId: "emp-4",
        employeeName: "Jordan Lee",
        shiftIds: [null],
        jobIds: [30],
        shiftLabel: "ADM",
        assignmentLabel: "ADM",
        shiftName: "Admin",
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        startTime: "09:00:00",
        endTime: "17:00:00",
        segments: [
          {
            shiftId: null,
            jobId: 30,
            label: "ADM",
            shiftName: "Admin",
            jobName: "Admin",
            startTime: "09:00:00",
            endTime: "17:00:00",
            displayFocusAreaName: null,
          },
        ],
      }),
      createScheduleEntry({
        employeeId: "emp-2",
        employeeName: "Bri Shaw",
      }),
      createScheduleEntry({
        employeeId: "emp-3",
        employeeName: "Casey Reed",
        absenceTypeId: 1,
        focusAreaId: null,
        focusAreaName: null,
        displayFocusAreaName: null,
        shiftIds: [],
        jobIds: [],
        shiftName: "Paid Time Off",
        segments: [],
        startTime: null,
        endTime: null,
      }),
    ];

    render(<TeamScheduleScreen />);

    expect(screen.getByRole("tab", { name: "General shifts" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "General shifts" }));

    expect(screen.getByText("Jordan Lee")).toBeInTheDocument();
    // The group names the General shift once; its members carry no pill.
    expect(screen.getAllByText("Admin")).toHaveLength(1);
    expect(screen.queryByLabelText("Job Admin")).not.toBeInTheDocument();
    expect(screen.queryByText("Bri Shaw")).not.toBeInTheDocument();
    expect(screen.queryByText("Casey Reed")).not.toBeInTheDocument();
  });

  it("renders the month calendar drag handle collapsed by default", () => {
    render(<TeamScheduleScreen />);

    expect(screen.getByLabelText("Open month calendar")).toBeInTheDocument();
    expect(screen.queryByLabelText("Collapse month calendar")).not.toBeInTheDocument();
  });

  function dragCalendarHandle(shouldOpen: boolean) {
    const gesture = capturedPanGestures.at(-1);
    act(() => {
      gesture?.__handlers.onStart?.({});
      gesture?.__handlers.onEnd?.({ velocityY: shouldOpen ? 700 : -700 });
    });
  }

  it("expands the month calendar via the drag handle and collapses back to a populated week strip", () => {
    render(<TeamScheduleScreen />);

    expect(screen.getByRole("button", { name: "Select Today, Apr 16" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    dragCalendarHandle(true);

    expect(screen.getByLabelText("Collapse month calendar")).toBeInTheDocument();

    dragCalendarHandle(false);

    expect(screen.getByLabelText("Open month calendar")).toBeInTheDocument();
    // Regression: closing used to leave calendarMonthAnchor pointed at
    // whatever month was last browsed, which could make the collapsed
    // week strip render nothing at all.
    expect(screen.getByRole("button", { name: "Select Today, Apr 16" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("selects a date when swiping the month grid to a different month", () => {
    render(<TeamScheduleScreen />);

    dragCalendarHandle(true);

    function fireQuickMonthSwipe(direction: "next" | "previous") {
      const monthGrid = screen.getByLabelText("Schedule month grid");
      const [startX, endX] = direction === "next" ? [280, 230] : [230, 280];
      const quickStart = createEvent.touchStart(monthGrid, {
        changedTouches: [{ pageX: startX }],
        touches: [{ pageX: startX }],
      });
      Object.defineProperty(quickStart, "timeStamp", {
        configurable: true,
        value: 1000,
      });
      fireEvent(monthGrid, quickStart);

      const quickMove = createEvent.touchMove(monthGrid, {
        changedTouches: [{ pageX: endX }],
        touches: [{ pageX: endX }],
      });
      Object.defineProperty(quickMove, "timeStamp", {
        configurable: true,
        value: 1040,
      });
      fireEvent(monthGrid, quickMove);

      const quickEnd = createEvent.touchEnd(monthGrid, {
        changedTouches: [{ pageX: endX }],
      });
      Object.defineProperty(quickEnd, "timeStamp", {
        configurable: true,
        value: 1080,
      });
      fireEvent(monthGrid, quickEnd);
    }

    // Swiping into May (not the current month) selects its 1st.
    fireQuickMonthSwipe("next");
    expect(screen.getByRole("button", { name: "Select Fri, May 1" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    // Swiping back into April (the current month) selects today instead
    // of the 1st. getByRole also implicitly asserts there's exactly one
    // accessible match — the off-screen adjacent-month preview cells are
    // correctly excluded from the accessibility tree.
    fireQuickMonthSwipe("previous");
    expect(screen.getByRole("button", { name: "Select Today, Apr 16" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
