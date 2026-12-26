// Pin to UTC (production runtime) so split-shift/time-of-day rendering is
// deterministic regardless of the dev machine's timezone.
// Set in vi.hoisted, which runs before the imports: a plain assignment runs
// after them, and a module that builds a date formatter on load keeps the
// machine's timezone.
vi.hoisted(() => {
  process.env.TZ = "UTC";
});

import { fireEvent, render as renderUi, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { buildPerms } from "@dubgrid/authz";
import UserDashboard from "@/components/dashboard/UserDashboard";

vi.mock("@/features/schedule/client", () => ({
  fetchMyCorrectedDates: async () => [],
}));

// The card asks for the viewer's corrected days (item 61a), so every render
// needs a query client.
function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderUi(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
import type { DashboardContentProps } from "@/components/dashboard/DashboardContentProps";
import {
  getDashboardOvertimeThreshold,
  getDashboardPeriodLabel,
  getDashboardRoleVariant,
  hasDashboardAdminCapability,
} from "@/components/dashboard/DashboardView";
import { getDatesInRange, type EmployeeHours, type OpenShift } from "@/lib/dashboard-stats";
import { formatDateKey } from "@/lib/utils";
import type {
  AssignmentDefinition,
  Employee,
  FocusArea,
  IndicatorType,
  Organization,
  ScheduleNote,
  ShiftCategory,
  ShiftMap,
  ShiftRequest,
} from "@/types";

const focusArea: FocusArea = {
  id: 1,
  orgId: "org-1",
  departmentId: null,
  name: "Memory Care",
  sortOrder: 1,
};

const shiftCategory: ShiftCategory = {
  id: 10,
  orgId: "org-1",
  name: "Day shift",
  abbr: "D",
  color: "#dbeafe",
  focusAreaId: 1,
  sortOrder: 1,
  startTime: "00:00",
  endTime: "23:59",
};

const assignment: AssignmentDefinition = {
  id: 101,
  orgId: "org-1",
  label: "Care",
  name: "Day shift Care",
  color: "#dbeafe",
  border: "#93c5fd",
  text: "#1e3a8a",
  categoryId: 10,
  shiftId: 10,
  jobId: 7,
  focusAreaId: 1,
  sortOrder: 1,
  defaultStartTime: "00:00",
  defaultEndTime: "23:59",
  requiredCertificationIds: [],
};

const employee: Employee = {
  id: "emp-1",
  employeeNumber: 1001,
  userId: "user-1",
  firstName: "Avery",
  lastName: "Stone",
  employmentType: "full_time",
  email: "avery@example.com",
  phone: "",
  status: "active",
  statusChangedAt: null,
  statusNote: "",
  focusAreaIds: [1],
  certificationId: null,
  roleIds: [],
  departmentIds: [],
  deptAdminIds: [],
  seniority: 1,
  contactNotes: "",
  version: 1,
  createdAt: null,
};

const coworker: Employee = {
  ...employee,
  id: "emp-2",
  userId: "user-2",
  firstName: "Jordan",
  lastName: "Lee",
  email: "jordan@example.com",
};

const teammate: Employee = {
  ...employee,
  id: "emp-4",
  userId: "user-4",
  firstName: '"Mina',
  lastName: "Rao",
  email: "mina@example.com",
};

const org: Organization = {
  id: "org-1",
  name: "Arden Wood",
  slug: "arden-wood",
  address: "",
  addressLine1: "",
  addressLine2: "",
  addressCity: "",
  addressState: "",
  addressPostalCode: "",
  addressCountry: "US",
  phone: "",
  employeeCount: null,
  focusAreaLabel: "focus area",
  certificationLabel: "certification",
  roleLabel: "role",
  departmentLabel: "department",
  shiftDisplayMode: "code",
  // Default to UTC so "today"/"now" line up with the UTC-pinned browser clock
  // and the browser-keyed fixtures, keeping time-of-day-agnostic tests
  // deterministic. Tests that need a real timezone offset set it explicitly.
  timezone: "UTC",
  payPeriodStartDate: null,
  enforceConflictPrevention: true,
  defaultShiftEnabled: true,
  openShiftVisibility: { coverageGap: "matched", calloff: "matched" },
  coverageRuleConfig: { mentoredCoverageCreditPercent: 50 },
  dataRetentionDays: 365,
  featureOverrides: {},
  workspaceKind: "real",
  sandboxOwnerUserId: null,
  sandboxSourceOrgId: null,
};

function makeShiftMap(todayKey: string): ShiftMap {
  return {
    [`emp-1_${todayKey}`]: {
      assignmentIds: [101],
      customEndTime: null,
      customStartTime: null,
      draftKind: null,
      isDraft: false,
      label: "Care",
      publishedAssignmentDefinitionIds: [101],
      publishedLabel: "Care",
      segments: [
        {
          assignmentId: 101,
          focusAreaId: 1,
          isMentored: true,
          jobId: 7,
          jobName: "Care",
          label: "Care",
          position: 0,
          shiftId: 10,
          shiftName: "Day shift",
          startTime: "00:00",
          endTime: "23:59",
        },
      ],
    },
    [`emp-2_${todayKey}`]: {
      assignmentIds: [101],
      customEndTime: null,
      customStartTime: null,
      draftKind: null,
      isDraft: false,
      label: "Care",
      publishedAssignmentDefinitionIds: [101],
      publishedLabel: "Care",
      segments: [
        {
          assignmentId: 101,
          focusAreaId: 1,
          jobId: 7,
          jobName: "Care",
          label: "Care",
          position: 0,
          shiftId: 10,
          shiftName: "Day shift",
          startTime: "00:00",
          endTime: "23:59",
        },
      ],
    },
  };
}

function makeShiftRequest(overrides: Partial<ShiftRequest> = {}): ShiftRequest {
  return {
    id: "request-1",
    orgId: "org-1",
    type: "swap",
    status: "open",
    requesterEmpId: "emp-2",
    requesterName: "Jordan Lee",
    requesterShiftDate: formatDateKey(new Date()),
    requesterState: {
      absenceTypeId: null,
      customEndTime: null,
      customStartTime: null,
      focusAreaId: 1,
      fromRecurring: false,
      kind: "worked",
      segments: [{ shiftId: 10, jobId: 7, position: 0 }],
      seriesId: null,
    },
    requesterAssignmentDefinitionIds: [101],
    requesterShiftLabel: "Day shift",
    requesterFocusAreaId: 1,
    requesterCustomStartTime: "09:00",
    requesterCustomEndTime: "17:00",
    targetEmpId: "emp-1",
    targetName: "Avery Stone",
    targetShiftDate: formatDateKey(new Date()),
    targetState: null,
    targetAssignmentDefinitionIds: null,
    targetShiftLabel: null,
    targetFocusAreaId: null,
    targetCustomStartTime: null,
    targetCustomEndTime: null,
    absenceTypeId: null,
    parentRequestId: null,
    adminUserId: null,
    adminNote: null,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    resolvedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeProps(overrides: Partial<DashboardContentProps> = {}): DashboardContentProps {
  const today = new Date();
  const todayKey = formatDateKey(today);
  const periodStart = today;
  const periodDates = getDatesInRange(periodStart, 7);
  const alternateOpenDate =
    periodDates.find((date) => formatDateKey(date) > todayKey) ?? periodDates[0] ?? today;
  const assignmentById = new Map([[assignment.id, assignment]]);
  const respond = vi.fn().mockResolvedValue(true);
  const claim = vi.fn().mockResolvedValue(true);
  const volunteer = vi.fn().mockResolvedValue(true);
  const coverRequest = makeShiftRequest({
    id: "cover-request",
    targetShiftLabel: "Night shift",
  });
  const pickupRequest = makeShiftRequest({
    id: "pickup-request",
    requesterShiftDate: formatDateKey(alternateOpenDate),
    requesterEmpId: "emp-3",
    requesterName: "Taylor Reed",
    targetEmpId: null,
    type: "pickup",
  });
  const openShift: OpenShift = {
    id: "gap-1",
    assignmentLabel: "Day shift",
    date: alternateOpenDate,
    dayOfMonth: alternateOpenDate.getDate(),
    dayOfWeek: "MON",
    eligibleAssignmentDefinitionIds: [101],
    focusAreaId: 1,
    focusAreaName: "Memory Care",
    needed: 1,
    preferredOpenAssignmentDefinitionId: 101,
    requirementAssignmentDefinitionId: 101,
    ruleLabel: "Day shift",
    timeRange: "9:00 AM - 5:00 PM",
    urgency: "low",
    scheduled: 0,
    required: 1,
  };

  const baseProps: DashboardContentProps = {
    activeEmployees: [employee, coworker],
    allShifts: makeShiftMap(todayKey),
    assignmentById,
    assignmentLabelMap: new Map([[assignment.id, assignment.label]]),
    assignmentNameMap: new Map([[assignment.id, assignment.name]]),
    assignments: [assignment],
    coverageRequirements: [],
    hasCoverageRequirements: false,
    currentEmpId: employee.id,
    currentEmployee: employee,
    currentHours: [
      {
        dailyHours: {},
        empId: employee.id,
        isOvertime: false,
        overtimeHours: 0,
        totalHours: 40,
      } satisfies EmployeeHours,
    ],
    currentPeriodShifts: makeShiftMap(todayKey),
    recentPublishedChanges: new Map(),
    draftDeletedCount: 0,
    draftModifiedCount: 0,
    draftNewCount: 0,
    employees: [employee, coworker],
    focusAreas: [focusArea],
    isMobile: false,
    isTablet: false,
    jobs: [],
    openShifts: [openShift],
    org,
    otAlerts: [],
    periodDates,
    periodEnd: periodDates[6] ?? today,
    periodLabel: "this week",
    periodStart,
    periodStats: {
      coverage: { delta: 0, openSlots: 0, pct: 100, prevPct: 100 },
      otAlerts: { count: 0, delta: 0, prevCount: 0 },
      staffScheduled: { delta: 0, prevScheduled: 0, scheduled: 1, total: 2 },
      totalShifts: { delta: 0, prevValue: 0, value: 1 },
    },
    permissions: {
      ...buildPerms("user", "org-1", false),
      isOnSchedule: true,
      isManagementUser: false,
    },
    prevHours: [],
    prevPeriodLabel: "last week",
    publishHistory: null,
    publishedWindowState: "published",
    overtimeThreshold: 40,
    sectionCoverage: [],
    shiftCategories: [shiftCategory],
    shiftRequests: {
      allRequests: [],
      badgeCount: 1,
      cancel: vi.fn().mockResolvedValue(true),
      claim,
      create: vi.fn().mockResolvedValue("created-request"),
      error: null,
      loading: false,
      myRequests: [coverRequest],
      openPickups: [pickupRequest],
      pendingApproval: [],
      refetch: vi.fn().mockResolvedValue(undefined),
      requests: [coverRequest, pickupRequest],
      resolve: vi.fn().mockResolvedValue(true),
      respond,
      volunteer,
    },
    viewMode: "week",
    absenceTypeById: new Map(),
    scheduleNotes: [],
    indicatorTypes: [],
  };

  return { ...baseProps, ...overrides };
}

async function confirmClaim() {
  const dialog = await screen.findByRole("alertdialog", { name: /^Claim / });
  fireEvent.click(within(dialog).getByRole("button", { name: "Claim" }));
}

describe("dashboard user mode selection", () => {
  it("forces admins and super admins into the user dashboard when user view is active", () => {
    const admin = buildPerms("admin", "org-1", false);
    const superAdmin = buildPerms("super_admin", "org-1", false);

    expect(hasDashboardAdminCapability(admin)).toBe(true);
    expect(getDashboardRoleVariant(admin)).toBe("admin");
    expect(getDashboardRoleVariant(superAdmin)).toBe("super-admin");
    expect(getDashboardRoleVariant({ ...admin, isUserViewActive: true })).toBe("user");
    expect(getDashboardRoleVariant({ ...superAdmin, isUserViewActive: true })).toBe("user");
  });

  it("labels admin dashboard periods and overtime thresholds from the selected range", () => {
    const range = { startDate: "2026-11-01", endDate: "2026-11-07" };
    expect(getDashboardPeriodLabel("week", range, "2026-11-04")).toBe("this week");
    expect(getDashboardPeriodLabel("2weeks", range, "2026-11-04")).toBe("these 2 weeks");
    expect(getDashboardPeriodLabel("week", range, "2026-11-20")).toBe("Nov 1 - Nov 7");
    expect(getDashboardOvertimeThreshold(1)).toBe(40);
    expect(getDashboardOvertimeThreshold(7)).toBe(40);
    expect(getDashboardOvertimeThreshold(14)).toBe(40);
  });
});

describe("UserDashboard", () => {
  it("renders the Home with the shift card beside the floating card and uses existing actions", async () => {
    // The same day wherever the run and the organization are: near midnight
    // UTC the runner's date ran a day ahead of the organization's.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-05-08T16:00:00.000Z"));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const todayKey = formatDateKey(new Date());
    const shiftMap = makeShiftMap(todayKey);
    shiftMap[`emp-4_${todayKey}`] = {
      ...shiftMap[`emp-2_${todayKey}`],
    };
    const props = makeProps({
      activeEmployees: [employee, coworker, teammate],
      allShifts: shiftMap,
      currentPeriodShifts: shiftMap,
      employees: [employee, coworker, teammate],
    });

    render(<UserDashboard {...props} />);

    expect(screen.getByTestId("user-dashboard-me-layout")).toBeInTheDocument();
    // Only a list with rows shows, and one alone takes the width (owner, 2026-12-08).
    expect(screen.getByTestId("home-staff-lists")).toHaveStyle({
      gridTemplateColumns: "minmax(0, 1fr)",
    });
    expect(screen.queryByTestId("home-your-requests")).not.toBeInTheDocument();
    const shiftCard = screen.getByTestId("home-shift-card");
    expect(within(shiftCard).getByText("On duty")).toBeInTheDocument();
    expect(within(shiftCard).queryByText("Avery Stone")).not.toBeInTheDocument();
    expect(within(shiftCard).getByRole("heading", { name: "Day shift" })).toBeInTheDocument();
    expect(within(shiftCard).getByText("Mentored")).toBeInTheDocument();
    expect(within(shiftCard).getByText("Working with")).toBeInTheDocument();
    expect(within(shiftCard).getByText("Jordan Lee")).toBeInTheDocument();
    const openShifts = screen.getByTestId("home-open-shifts");
    // What a teammate asks of you opens the page, before your own week.
    const needsYou = screen.getByTestId("home-needs-you");
    expect(within(needsYou).getByText("Jordan Lee asks to swap")).toBeInTheDocument();
    expect(
      Boolean(needsYou.compareDocumentPosition(shiftCard) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(within(openShifts).getByText("Open shifts for you")).toBeInTheDocument();
    const card = screen.getByTestId("home-side-card");
    expect(within(card).getAllByRole("listitem")).toHaveLength(7);
    const todayRow = within(card).getByTestId("home-week-row-today");
    expect(todayRow).toHaveAttribute("aria-current", "date");
    // On the blue card today's red number sits on a white circle (owner, 2026-12-22).
    expect(within(todayRow).getByText(String(Number(todayKey.slice(8))))).toHaveClass(
      "dg-today-mark--on-brand",
    );
    expect(screen.queryByText("Quick Actions")).not.toBeInTheDocument();

    // The swap is asked once, in Needs you, and not again on the shift card.
    expect(within(shiftCard).queryByTestId("home-shift-card-ask")).not.toBeInTheDocument();
    fireEvent.click(within(needsYou).getByRole("button", { name: "Decline" }));
    await waitFor(() => {
      expect(props.shiftRequests.respond).toHaveBeenCalledWith("cover-request", "emp-1", false);
    });

    // Accepting asks first, naming both shifts.
    fireEvent.click(within(needsYou).getByRole("button", { name: "Accept" }));
    expect(props.shiftRequests.respond).toHaveBeenCalledTimes(1);
    const accept = screen.getByRole("alertdialog", { name: "Accept the swap with Jordan Lee?" });
    expect(accept).toHaveTextContent(/Day shift, 9:00 AM - 5:00 PM on .+ for your Night shift on /);
    fireEvent.click(within(accept).getByRole("button", { name: "Accept" }));
    await waitFor(() => {
      expect(props.shiftRequests.respond).toHaveBeenCalledWith("cover-request", "emp-1", true);
    });

    // A posted pickup and a coverage gap share the one Claim label, in date
    // and time order: the coverage gap, then the pickup.
    const claimButtons = within(openShifts).getAllByRole("button", { name: "Claim" });
    fireEvent.click(claimButtons[1]!);
    expect(props.shiftRequests.claim).not.toHaveBeenCalled();
    await confirmClaim();
    await waitFor(() => {
      expect(props.shiftRequests.claim).toHaveBeenCalledWith("pickup-request", "emp-1");
    });

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    fireEvent.click(claimButtons[0]!);
    await confirmClaim();
    await waitFor(() => {
      expect(props.shiftRequests.volunteer).toHaveBeenCalledWith(
        "emp-1",
        expect.any(String),
        expect.objectContaining({
          kind: "worked",
          segments: [
            expect.objectContaining({
              jobId: 7,
              shiftId: 10,
            }),
          ],
        }),
        1,
      );
    });
  });

  it("stacks the lists at tablet width, matching the stacked shell", () => {
    const todayKey = formatDateKey(new Date());
    const shiftMap = makeShiftMap(todayKey);
    const props = makeProps({
      activeEmployees: [employee, coworker, teammate],
      allShifts: shiftMap,
      currentPeriodShifts: shiftMap,
      employees: [employee, coworker, teammate],
      isTablet: true,
    });

    render(<UserDashboard {...props} />);

    expect(screen.getByTestId("home-staff-lists")).toHaveStyle({
      gridTemplateColumns: "minmax(0, 1fr)",
    });
    expect(screen.getByTestId("home-shift-card")).toBeInTheDocument();
  });

  it("tags no recently published change on the card or its row (item 62)", () => {
    const todayKey = formatDateKey(new Date());
    render(
      <UserDashboard
        {...makeProps({
          recentPublishedChanges: new Map([
            [
              `emp-1_${todayKey}`,
              // The publication dropped the shift's custom time.
              {
                empId: "emp-1",
                date: todayKey,
                kind: "modified" as const,
                from: [101],
                to: [101],
                fromCustomStart: "08:00",
                fromCustomEnd: "16:00",
              },
            ],
          ]),
        })}
      />,
    );

    const shiftCard = screen.getByTestId("home-shift-card");
    // A publish's change is news at the top of Home, never a tag on the card or
    // its row (item 62).
    expect(within(shiftCard).queryByText("Changed")).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId("home-side-card")).queryByText("Changed"),
    ).not.toBeInTheDocument();
    expect(within(shiftCard).queryByTestId("home-shift-card-change")).not.toBeInTheDocument();
    expect(
      within(shiftCard).queryByRole("button", { name: "See what changed" }),
    ).not.toBeInTheDocument();
  });

  it("shows the day picked in the floating card's rows", () => {
    const props = makeProps();
    const todayKey = formatDateKey(new Date());
    const otherDay = props.periodDates.find((date) => formatDateKey(date) !== todayKey)!;
    render(<UserDashboard {...props} />);

    const rows = within(screen.getByTestId("home-side-card")).getAllByRole("button", {
      pressed: false,
    });
    const dayName = `${otherDay.toLocaleDateString("en-US", { month: "long" })} ${otherDay.getDate()}`;
    const target = rows.find((row) => row.getAttribute("aria-label")?.includes(`, ${dayName},`))!;
    fireEvent.click(target);

    expect(target).toHaveAttribute("aria-pressed", "true");
    // A day with nothing of yours reads as an empty state, not a card.
    expect(screen.queryByTestId("home-shift-card")).not.toBeInTheDocument();
    const weekday = otherDay.toLocaleDateString("en-US", { weekday: "long" });
    expect(screen.getByTestId("home-day-empty")).toHaveTextContent(`Nothing scheduled ${weekday}`);
  });

  it("leaves Drop shift and Swap to the Schedule, and shows the request already made", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-05-08T10:00:00.000Z"));
    try {
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      const tomorrowKey = formatDateKey(tomorrow);
      const shiftMap = makeShiftMap(tomorrowKey);
      const base = makeProps({
        allShifts: shiftMap,
        currentPeriodShifts: shiftMap,
        periodDates: [today, tomorrow],
        periodEnd: tomorrow,
        periodStart: today,
        publishedDateRanges: [
          {
            startDate: tomorrowKey,
            endDate: tomorrowKey,
            publishedAt: "2026-05-01T22:30:00.000Z",
            publishedBy: null,
          },
        ],
      });

      const { unmount } = render(<UserDashboard {...base} />);
      let shiftCard = screen.getByTestId("home-shift-card");
      expect(within(shiftCard).queryByRole("link", { name: "Drop shift" })).not.toBeInTheDocument();
      expect(within(shiftCard).queryByRole("link", { name: "Swap" })).not.toBeInTheDocument();
      expect(within(shiftCard).getByTestId("home-shift-card-published")).toHaveTextContent(
        /^Published May 1 at/,
      );
      unmount();

      const props = {
        ...base,
        shiftRequests: {
          ...base.shiftRequests,
          myRequests: [
            makeShiftRequest({
              id: "my-swap",
              requesterEmpId: "emp-1",
              requesterShiftDate: tomorrowKey,
              targetEmpId: "emp-2",
              targetName: "Jordan Lee",
            }),
          ],
        },
      };
      render(<UserDashboard {...props} />);
      shiftCard = screen.getByTestId("home-shift-card");
      expect(within(shiftCard).queryByRole("link", { name: "Drop shift" })).not.toBeInTheDocument();
      const request = within(shiftCard).getByTestId("home-shift-card-request");
      expect(request).toHaveTextContent(
        /You asked Jordan Lee to swap this shift for their shift on .+\./,
      );
      expect(request).toHaveTextContent("Waiting for Jordan Lee");
      // Answered here: no trip to the Requests page.
      expect(within(request).queryByRole("link")).toBeNull();
      fireEvent.click(within(request).getByRole("button", { name: "Cancel request" }));
      await waitFor(() => {
        expect(props.shiftRequests.cancel).toHaveBeenCalledWith("my-swap", "emp-1");
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("says when requests couldn't be loaded, and tries again", () => {
    const props = makeProps();
    const shiftRequests = { ...props.shiftRequests, requests: [], error: "Failed" };
    render(<UserDashboard {...props} shiftRequests={shiftRequests} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load the shift requests.");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(shiftRequests.refetch).toHaveBeenCalled();
  });

  it("hides only the open shifts call-offs leave when they're set to Hidden", () => {
    const base = makeProps({ openShifts: [] });
    const [offered] = base.shiftRequests.openPickups;
    render(
      <UserDashboard
        {...base}
        org={{ ...org, openShiftVisibility: { coverageGap: "matched", calloff: "hidden" } }}
        shiftRequests={{
          ...base.shiftRequests,
          openPickups: [offered, { ...offered, id: "left", parentRequestId: "call-off" }],
        }}
      />,
    );
    const openShifts = screen.getByTestId("home-open-shifts");
    expect(within(openShifts).getAllByRole("button", { name: "Claim" })).toHaveLength(1);
  });

  it("offers no pickup the viewer already works through, and says so under Always", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-05-08T16:00:00.000Z"));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const base = makeProps({ openShifts: [] });
    const [offered] = base.shiftRequests.openPickups;
    // Later today, and inside the viewer's own shift.
    const clash = {
      ...offered,
      parentRequestId: "call-off",
      requesterShiftDate: formatDateKey(new Date()),
      requesterCustomStartTime: "23:58",
      requesterCustomEndTime: "23:59",
    };
    const shiftRequests = { ...base.shiftRequests, openPickups: [clash] };
    const { unmount } = render(<UserDashboard {...base} shiftRequests={shiftRequests} />);
    expect(screen.queryByRole("button", { name: "Claim" })).toBeNull();
    unmount();

    render(
      <UserDashboard
        {...base}
        org={{ ...org, openShiftVisibility: { coverageGap: "matched", calloff: "always" } }}
        shiftRequests={shiftRequests}
      />,
    );
    expect(screen.getByRole("button", { name: "Claim" })).toHaveAttribute("aria-disabled", "true");
  });

  it("draws the card as a band of day tiles on narrow widths that still pick the day (61e)", () => {
    const props = makeProps({ isMobile: true });
    const todayKey = formatDateKey(new Date());
    const otherDay = props.periodDates.find((date) => formatDateKey(date) !== todayKey)!;
    render(<UserDashboard {...props} />);

    const band = screen.getByTestId("home-side-card");
    expect(band.tagName).toBe("SECTION");
    const tiles = within(within(band).getByRole("list", { name: "Days" })).getAllByRole("button");
    expect(tiles).toHaveLength(props.periodDates.length);
    const dayName = `${otherDay.toLocaleDateString("en-US", { month: "long" })} ${otherDay.getDate()}`;
    const target = tiles.find((tile) =>
      tile.getAttribute("aria-label")?.includes(`, ${dayName},`),
    )!;
    fireEvent.click(target);
    expect(target).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("home-day-empty")).toHaveTextContent(
      `Nothing scheduled ${otherDay.toLocaleDateString("en-US", { weekday: "long" })}`,
    );
  });

  it("switches between 1 Week, 2 Weeks and Month on the card", () => {
    const onViewModeChange = vi.fn();
    render(
      <UserDashboard {...makeProps({ viewMode: "2weeks" })} onViewModeChange={onViewModeChange} />,
    );
    const card = screen.getByTestId("home-side-card");
    expect(within(card).getByRole("radio", { name: "2 Weeks" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(within(card).getByRole("radio", { name: "Month" }));
    expect(onViewModeChange).toHaveBeenCalledWith("month");
    fireEvent.click(within(card).getByRole("radio", { name: "1 Week" }));
    expect(onViewModeChange).toHaveBeenCalledWith("week");
  });

  it("shows the month as a grid with the legend on the card, and a day opens its shift card (61f)", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-05-08T10:00:00.000Z"));
    try {
      const monthDates = Array.from({ length: 31 }, (_, i) => new Date(2026, 4, i + 1));
      const shiftDay = formatDateKey(monthDates[11]!);
      const shiftMap = makeShiftMap(shiftDay);
      render(
        <UserDashboard
          {...makeProps({
            allShifts: shiftMap,
            currentPeriodShifts: shiftMap,
            periodDates: monthDates,
            periodStart: monthDates[0],
            periodEnd: monthDates[30],
            viewMode: "month",
          })}
          onViewModeChange={vi.fn()}
        />,
      );

      const grid = screen.getByTestId("home-month-grid");
      expect(within(grid).getByRole("heading", { name: "May 2026" })).toBeInTheDocument();
      expect(screen.queryByTestId("home-shift-card")).not.toBeInTheDocument();
      expect(
        within(screen.getByTestId("home-month-legend")).getByText("In May"),
      ).toBeInTheDocument();
      const day = within(grid)
        .getAllByRole("button")
        .find((cell) => cell.getAttribute("aria-label")?.startsWith(`${shiftDay},`))!;
      expect(day).toHaveTextContent("Day shift");
      fireEvent.click(day);
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByTestId("home-shift-card")).toBeInTheDocument();
      expect(within(dialog).getByRole("heading", { name: "Day shift" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves a removed shift out of Your Week (item 62)", () => {
    const props = makeProps();
    const deletedDate = formatDateKey(props.periodDates[1]!);
    render(
      <UserDashboard
        {...{
          ...props,
          recentPublishedChanges: new Map([
            [
              `emp-1_${deletedDate}`,
              {
                empId: "emp-1",
                date: deletedDate,
                kind: "deleted" as const,
                from: [101],
              },
            ],
          ]),
        }}
      />,
    );

    const card = screen.getByTestId("home-side-card");
    expect(within(card).getAllByText("No shift")).not.toHaveLength(0);
    // A removed shift is told in What changed, not drawn (item 62).
    expect(within(card).queryByText("Removed")).not.toBeInTheDocument();
    expect(within(card).queryByText("Removed:")).not.toBeInTheDocument();
  });

  it("tags no hidden edit and says nothing of what the shift was (46f, 62)", () => {
    const todayKey = formatDateKey(new Date());
    render(
      <UserDashboard
        {...makeProps({
          recentPublishedChanges: new Map([
            [
              `emp-1_${todayKey}`,
              {
                empId: "emp-1",
                date: todayKey,
                kind: "modified" as const,
                detailsHidden: true,
                fromState: null,
              },
            ],
          ]),
        })}
      />,
    );

    const shiftCard = screen.getByTestId("home-shift-card");
    expect(within(shiftCard).queryByText("Changed")).not.toBeInTheDocument();
    expect(within(shiftCard).queryByRole("button", { name: "See before" })).not.toBeInTheDocument();
    expect(within(shiftCard).queryByText(/^Was/)).not.toBeInTheDocument();
  });

  it("says nothing of a removal whose details are hidden (46f, 62)", () => {
    const props = makeProps();
    const deletedDate = formatDateKey(props.periodDates[1]!);
    render(
      <UserDashboard
        {...{
          ...props,
          recentPublishedChanges: new Map([
            [
              `emp-1_${deletedDate}`,
              {
                empId: "emp-1",
                date: deletedDate,
                kind: "deleted" as const,
                detailsHidden: true,
                fromState: null,
                toState: null,
              },
            ],
          ]),
        }}
      />,
    );

    const card = screen.getByTestId("home-side-card");
    expect(within(card).queryByText("Removed")).not.toBeInTheDocument();
    expect(within(card).queryByText("Removed:")).not.toBeInTheDocument();
  });

  it("leaves a removed shift with a stored state out of Your Week (62)", () => {
    const props = makeProps();
    const deletedDate = formatDateKey(props.periodDates[1]!);
    render(
      <UserDashboard
        {...{
          ...props,
          recentPublishedChanges: new Map([
            [
              `emp-1_${deletedDate}`,
              {
                empId: "emp-1",
                date: deletedDate,
                kind: "deleted" as const,
                fromState: {
                  kind: "worked" as const,
                  segments: [{ shiftId: 10, jobId: 7, position: 0 }],
                  absenceTypeId: null,
                  customStartTime: null,
                  customEndTime: "12:00",
                  seriesId: null,
                  fromRecurring: false,
                },
                toState: null,
              },
            ],
          ]),
        }}
      />,
    );

    const card = screen.getByTestId("home-side-card");
    expect(within(card).queryByText("Removed")).not.toBeInTheDocument();
    expect(within(card).queryByText("Removed:")).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent("Removed: Day shift");
  });

  it("boxes each shift of a two-shift day with its own Working with", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T10:00:00.000Z"));

    try {
      const today = new Date();
      const todayKey = formatDateKey(today);
      const eveningShiftCategory: ShiftCategory = {
        ...shiftCategory,
        abbr: "E",
        id: 11,
        name: "Evening shift",
      };
      const splitShiftMap: ShiftMap = {
        [`emp-1_${todayKey}`]: {
          assignmentIds: [],
          customEndTime: null,
          customStartTime: null,
          draftKind: null,
          isDraft: false,
          label: "D + E",
          publishedAssignmentDefinitionIds: [],
          publishedLabel: "D + E",
          segments: [
            {
              assignmentId: null,
              endTime: "12:00",
              focusAreaId: 1,
              isMentored: false,
              jobId: 7,
              label: "D",
              position: 0,
              shiftId: 10,
              shiftName: "Day shift",
              startTime: "09:00",
            },
            {
              assignmentId: null,
              endTime: "17:00",
              focusAreaId: 1,
              isMentored: false,
              jobId: 7,
              label: "E",
              position: 1,
              shiftId: 11,
              shiftName: "Evening shift",
              startTime: "13:00",
            },
          ],
        },
        [`emp-2_${todayKey}`]: {
          assignmentIds: [],
          customEndTime: null,
          customStartTime: null,
          draftKind: null,
          isDraft: false,
          label: "D",
          publishedAssignmentDefinitionIds: [],
          publishedLabel: "D",
          segments: [
            {
              assignmentId: null,
              endTime: "12:00",
              focusAreaId: 1,
              isMentored: false,
              jobId: 7,
              label: "D",
              position: 0,
              shiftId: 10,
              shiftName: "Day shift",
              startTime: "09:00",
            },
          ],
        },
      };

      render(
        <UserDashboard
          {...makeProps({
            activeEmployees: [employee, coworker],
            allShifts: splitShiftMap,
            currentPeriodShifts: splitShiftMap,
            employees: [employee, coworker],
            openShifts: [],
            periodDates: [today],
            periodEnd: today,
            periodStart: today,
            shiftCategories: [shiftCategory, eveningShiftCategory],
            shiftRequests: {
              ...makeProps().shiftRequests,
              badgeCount: 0,
              myRequests: [],
              openPickups: [],
              requests: [],
            },
          })}
        />,
      );

      const boxes = screen.getAllByTestId("home-shift-card-shift");
      expect(boxes).toHaveLength(2);
      expect(screen.queryByText(/Shift \d of \d/)).not.toBeInTheDocument();
      expect(within(boxes[1]!).getByText("Evening shift")).toBeInTheDocument();
      expect(within(boxes[1]!).getByText("1:00 PM - 5:00 PM")).toBeInTheDocument();
      // The day says how many shifts; each shift has its own Working with beside it.
      expect(screen.getByRole("heading", { name: "2 shifts" })).toBeInTheDocument();
      const mates = screen.getAllByTestId("home-shift-card-working-with");
      expect(mates).toHaveLength(1);
      expect(mates[0]).toHaveAccessibleName("Working with on Day shift");
      expect(within(mates[0]!).getByText("Jordan Lee")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the lists to upcoming open shifts and requests", () => {
    const today = new Date();
    const todayKey = formatDateKey(today);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const yesterdayKey = formatDateKey(yesterday);
    const tomorrowKey = formatDateKey(tomorrow);
    const props = makeProps();
    const baseOpenShift = props.openShifts[0]!;
    const pastOpenShift: OpenShift = {
      ...baseOpenShift,
      assignmentLabel: "Past gap",
      date: yesterday,
      dayOfMonth: yesterday.getDate(),
      id: "past-gap",
    };
    const futureOpenShift: OpenShift = {
      ...baseOpenShift,
      assignmentLabel: "Future gap",
      date: tomorrow,
      dayOfMonth: tomorrow.getDate(),
      id: "future-gap",
    };
    const pastCoverRequest = makeShiftRequest({
      id: "past-cover",
      requesterShiftDate: yesterdayKey,
      requesterShiftLabel: "Past request",
      targetShiftDate: yesterdayKey,
    });
    const futureCoverRequest = makeShiftRequest({
      id: "future-cover",
      requesterShiftDate: tomorrowKey,
      requesterShiftLabel: "Future request",
      targetShiftDate: tomorrowKey,
    });
    const pastPickup = makeShiftRequest({
      id: "past-pickup",
      requesterShiftDate: yesterdayKey,
      requesterShiftLabel: "Past pickup",
      targetEmpId: null,
      type: "pickup",
    });
    const futurePickup = makeShiftRequest({
      id: "future-pickup",
      requesterShiftDate: tomorrowKey,
      requesterShiftLabel: "Future pickup",
      targetEmpId: null,
      type: "pickup",
    });

    render(
      <UserDashboard
        {...props}
        openShifts={[pastOpenShift, futureOpenShift]}
        periodDates={[yesterday, today, tomorrow]}
        periodEnd={tomorrow}
        periodStart={yesterday}
        shiftRequests={{
          ...props.shiftRequests,
          myRequests: [pastCoverRequest, futureCoverRequest],
          openPickups: [pastPickup, futurePickup],
          requests: [pastCoverRequest, futureCoverRequest, pastPickup, futurePickup],
        }}
      />,
    );

    const lists = screen.getByTestId("home-staff-lists");
    const needsYou = screen.getByTestId("home-needs-you");

    expect(within(needsYou).queryByText(/Past request/)).not.toBeInTheDocument();
    expect(within(lists).queryByText(/Past request/)).not.toBeInTheDocument();
    expect(within(lists).queryByText(/Past pickup/)).not.toBeInTheDocument();
    expect(within(lists).queryByText(/Past gap/)).not.toBeInTheDocument();
    expect(within(needsYou).getAllByText(/Future request/).length).toBeGreaterThan(0);
    expect(within(lists).getAllByText(/Future pickup/).length).toBeGreaterThan(0);
    expect(within(lists).getAllByText(/Future gap/).length).toBeGreaterThan(0);
  });

  // Coverage is required per shift and job, so two gaps on one shift arrive
  // as two open shifts. Named by shift alone they were indistinguishable;
  // each now carries its job, and volunteering asks for that job's slot.
  it("names each open shift by its shift and job", async () => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const nurseAssignment: AssignmentDefinition = {
      ...assignment,
      id: 303,
      jobId: 8,
      label: "N",
      name: "Day shift Nurse",
    };
    const baseOpenShift = makeProps().openShifts[0]!;
    const props = makeProps({
      assignmentById: new Map([
        [assignment.id, assignment],
        [nurseAssignment.id, nurseAssignment],
      ]),
      assignments: [assignment, nurseAssignment],
      jobs: [
        { id: 7, orgId: "org-1", name: "Care", abbr: "C", showOnGrid: true } as never,
        { id: 8, orgId: "org-1", name: "Nurse", abbr: "N", showOnGrid: true } as never,
      ],
      openShifts: [
        { ...baseOpenShift, date: tomorrow, dayOfMonth: tomorrow.getDate(), id: "gap-care" },
        {
          ...baseOpenShift,
          date: tomorrow,
          dayOfMonth: tomorrow.getDate(),
          eligibleAssignmentDefinitionIds: [nurseAssignment.id],
          id: "gap-nurse",
          needed: 2,
          preferredOpenAssignmentDefinitionId: nurseAssignment.id,
          requirementAssignmentDefinitionId: nurseAssignment.id,
        },
      ],
      periodDates: [today, tomorrow],
      periodEnd: tomorrow,
      periodStart: today,
    });

    render(<UserDashboard {...props} />);

    const rail = screen.getByTestId("home-open-shifts");
    expect(within(rail).getByText(/· Day shift · Care$/)).toBeInTheDocument();
    expect(within(rail).getByText(/· Day shift · Nurse$/)).toBeInTheDocument();
    expect(within(rail).getByText(/2 teammates needed/)).toBeInTheDocument();

    // Two coverage gaps and the posted pickup; all say Claim.
    const volunteerButtons = within(rail).getAllByRole("button", { name: "Claim" });
    expect(volunteerButtons).toHaveLength(3);
    fireEvent.click(volunteerButtons[1]!);
    await confirmClaim();
    await waitFor(() => {
      expect(props.shiftRequests.volunteer).toHaveBeenCalledWith(
        "emp-1",
        expect.any(String),
        expect.objectContaining({
          segments: [expect.objectContaining({ jobId: 8, shiftId: 10 })],
        }),
        1,
      );
    });
  });

  it("hides available open shifts and pickups after their start time today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T18:00:00.000Z"));

    try {
      const today = new Date();
      const todayKey = formatDateKey(today);
      const shiftMap = makeShiftMap(todayKey);
      for (const entry of Object.values(shiftMap)) {
        entry.segments = entry.segments?.map((segment) => ({
          ...segment,
          endTime: "15:00",
          startTime: "07:00",
        }));
      }
      const lateAssignment: AssignmentDefinition = {
        ...assignment,
        id: 202,
        defaultStartTime: "15:00",
        defaultEndTime: "23:00",
        label: "Late",
        name: "Late shift",
      };
      const baseProps = makeProps({
        allShifts: shiftMap,
        assignmentById: new Map([
          [assignment.id, assignment],
          [lateAssignment.id, lateAssignment],
        ]),
        assignments: [assignment, lateAssignment],
        currentPeriodShifts: shiftMap,
        // 18:00 UTC is 11:00 in this zone, so the 15:00 shifts read as not-yet-
        // started while the early ones have started.
        org: { ...org, timezone: "America/Los_Angeles" },
        openShifts: [
          {
            ...makeProps().openShifts[0]!,
            assignmentLabel: "Started gap",
            date: today,
            dayOfMonth: today.getDate(),
            id: "started-gap",
            preferredOpenAssignmentDefinitionId: assignment.id,
            requirementAssignmentDefinitionId: assignment.id,
            ruleLabel: "Started gap",
          },
          {
            ...makeProps().openShifts[0]!,
            assignmentLabel: "Later gap",
            date: today,
            dayOfMonth: today.getDate(),
            id: "later-gap",
            preferredOpenAssignmentDefinitionId: lateAssignment.id,
            requirementAssignmentDefinitionId: lateAssignment.id,
            ruleLabel: "Later gap",
          },
        ],
        periodDates: [today],
        periodEnd: today,
        periodStart: today,
      });

      render(
        <UserDashboard
          {...baseProps}
          shiftRequests={{
            ...baseProps.shiftRequests,
            openPickups: [
              makeShiftRequest({
                id: "started-pickup",
                requesterCustomEndTime: "15:00",
                requesterCustomStartTime: "07:00",
                requesterShiftDate: todayKey,
                requesterShiftLabel: "Started pickup",
                targetEmpId: null,
                type: "pickup",
              }),
              makeShiftRequest({
                id: "later-pickup",
                requesterCustomEndTime: "23:00",
                requesterCustomStartTime: "15:00",
                requesterShiftDate: todayKey,
                requesterShiftLabel: "Later pickup",
                targetEmpId: null,
                type: "pickup",
              }),
            ],
          }}
        />,
      );

      const carousel = screen.getByTestId("home-staff-lists");

      expect(within(carousel).queryByText(/Started gap/)).not.toBeInTheDocument();
      expect(within(carousel).queryByText(/Started pickup/)).not.toBeInTheDocument();
      expect(within(carousel).getAllByText(/Later gap/).length).toBeGreaterThan(0);
      expect(within(carousel).getAllByText(/Later pickup/).length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows today with nothing scheduled when a browsed past week has nothing upcoming", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T18:00:00.000Z"));

    try {
      const pastDate = new Date("2026-05-11T12:00:00.000Z");
      const shiftMap = makeShiftMap(formatDateKey(pastDate));

      render(
        <UserDashboard
          {...makeProps({
            allShifts: {},
            currentPeriodShifts: shiftMap,
            periodDates: [pastDate],
            periodEnd: pastDate,
            periodStart: pastDate,
          })}
        />,
      );

      const day = screen.getByTestId("home-day-empty");
      expect(day).toHaveTextContent("Nothing scheduled today");
      expect(day).toHaveTextContent("No shifts ahead yet");
      // No empty lists under it.
      expect(screen.queryByTestId("home-staff-lists")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens the shift card on the first future worked shift, not a future absence", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T18:00:00.000Z"));

    try {
      const absenceDate = new Date("2026-05-10T12:00:00.000Z");
      const shiftDate = new Date("2026-05-11T12:00:00.000Z");
      const absenceDateKey = formatDateKey(absenceDate);
      const shiftDateKey = formatDateKey(shiftDate);
      const shiftMap = makeShiftMap(shiftDateKey);
      shiftMap[`emp-1_${absenceDateKey}`] = {
        absenceTypeId: 5,
        assignmentIds: [],
        customEndTime: null,
        customStartTime: null,
        draftKind: null,
        isDraft: false,
        label: "PTO",
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "PTO",
        segments: [],
      };

      render(
        <UserDashboard
          {...makeProps({
            absenceTypeById: new Map([
              [
                5,
                {
                  id: 5,
                  orgId: "org-1",
                  label: "PTO",
                  name: "Paid time off",
                  color: "#eef2ff",
                  border: "#c7d2fe",
                  text: "#3730a3",
                  sortOrder: 1,
                  archivedAt: null,
                },
              ],
            ]),
            allShifts: shiftMap,
            currentPeriodShifts: shiftMap,
            periodDates: [absenceDate, shiftDate],
            periodEnd: shiftDate,
            periodStart: absenceDate,
          })}
        />,
      );

      const shiftCard = screen.getByTestId("home-shift-card");

      expect(within(shiftCard).getByRole("heading", { name: "Day shift" })).toBeInTheDocument();
      expect(within(shiftCard).queryByText("Paid time off")).not.toBeInTheDocument();
      expect(within(shiftCard).queryByText("Away")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("features the next upcoming shift in a later week, not an earlier completed one", () => {
    vi.useFakeTimers();
    // Wednesday afternoon: this week's only shift is already finished, and the
    // next real shift is next week — outside the browsed period.
    vi.setSystemTime(new Date("2026-05-13T18:00:00.000Z"));

    try {
      const periodStart = new Date("2026-05-10T00:00:00.000Z"); // Sunday
      const periodDates = getDatesInRange(periodStart, 7);
      const periodEnd = periodDates[6] ?? periodStart;
      const makeWorked = (startTime: string, endTime: string): ShiftMap[string] => ({
        assignmentIds: [101],
        customEndTime: endTime,
        customStartTime: startTime,
        draftKind: null,
        isDraft: false,
        label: "Care",
        publishedAssignmentDefinitionIds: [101],
        publishedLabel: "Care",
        segments: [
          {
            assignmentId: 101,
            endTime,
            focusAreaId: 1,
            isMentored: false,
            jobId: 7,
            jobName: "Care",
            label: "Care",
            position: 0,
            shiftId: 10,
            shiftName: "Day shift",
            startTime,
          },
        ],
      });
      const completedThisWeek: ShiftMap = {
        "emp-1_2026-05-11": makeWorked("09:00", "15:00"),
      };
      const upcomingNextWeek: ShiftMap = {
        "emp-1_2026-05-20": makeWorked("09:00", "17:00"),
      };

      render(
        <UserDashboard
          {...makeProps({
            // allShifts spans today → look-ahead (incl. next week); the browsed
            // period only holds this week's already-finished shift.
            allShifts: { ...completedThisWeek, ...upcomingNextWeek },
            currentPeriodShifts: completedThisWeek,
            openShifts: [],
            periodDates,
            periodEnd,
            periodStart,
            shiftRequests: {
              ...makeProps().shiftRequests,
              badgeCount: 0,
              myRequests: [],
              openPickups: [],
              requests: [],
            },
          })}
        />,
      );

      const shiftCard = screen.getByTestId("home-shift-card");

      // The earlier, already-finished shift must never be the card's day.
      expect(within(shiftCard).queryByText("Done")).not.toBeInTheDocument();
      expect(within(shiftCard).queryByText(/^Ended at/)).not.toBeInTheDocument();
      expect(within(shiftCard).getByTestId("home-shift-card-status")).toHaveTextContent(
        /Upcoming|Tomorrow/,
      );
      // The countdown sits beside the time, worded as on the phone.
      expect(within(shiftCard).getByText(/^Starting in \d+d/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("evaluates the active shift in the org timezone, not the browser timezone", () => {
    vi.useFakeTimers();
    // 20:00 UTC. The org is America/Los_Angeles (UTC-7) → 1:00 PM local, so a
    // 9-5 shift is in progress. Read in the browser's UTC clock it would look
    // already finished (20:00 > 17:00); the hero must use the org timezone.
    vi.setSystemTime(new Date("2026-05-13T20:00:00.000Z"));

    try {
      const shiftMap: ShiftMap = {
        "emp-1_2026-05-13": {
          assignmentIds: [101],
          customEndTime: "17:00",
          customStartTime: "09:00",
          draftKind: null,
          isDraft: false,
          label: "Care",
          publishedAssignmentDefinitionIds: [101],
          publishedLabel: "Care",
          segments: [
            {
              assignmentId: 101,
              endTime: "17:00",
              focusAreaId: 1,
              isMentored: false,
              jobId: 7,
              jobName: "Care",
              label: "Care",
              position: 0,
              shiftId: 10,
              shiftName: "Day shift",
              startTime: "09:00",
            },
          ],
        },
      };
      const day = new Date("2026-05-13T00:00:00.000Z");

      render(
        <UserDashboard
          {...makeProps({
            allShifts: shiftMap,
            currentPeriodShifts: shiftMap,
            openShifts: [],
            org: { ...org, timezone: "America/Los_Angeles" },
            periodDates: [day],
            periodEnd: day,
            periodStart: day,
            shiftRequests: {
              ...makeProps().shiftRequests,
              badgeCount: 0,
              myRequests: [],
              openPickups: [],
              requests: [],
            },
          })}
        />,
      );

      const shiftCard = screen.getByTestId("home-shift-card");

      // Org-local 1:00 PM → mid-shift. Browser-UTC math would mark it finished.
      expect(within(shiftCard).getByText("On duty")).toBeInTheDocument();
      expect(within(shiftCard).getByText(/ left$/)).toBeInTheDocument();
      expect(within(shiftCard).queryByText("Done")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not repeat a general shift label or show Working with in the shift card", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T14:00:00.000Z"));

    try {
      const today = new Date();
      const todayKey = formatDateKey(today);
      const currentPeriodShifts: ShiftMap = {
        [`emp-1_${todayKey}`]: {
          assignmentIds: [],
          customEndTime: null,
          customStartTime: null,
          draftKind: null,
          isDraft: false,
          label: "General shift",
          publishedAssignmentDefinitionIds: [],
          publishedLabel: "General shift",
          segments: [
            {
              assignmentId: null,
              endTime: "17:00",
              focusAreaId: null,
              isMentored: false,
              jobId: 7,
              label: "General shift",
              position: 0,
              shiftId: null,
              startTime: "09:00",
            },
          ],
        },
        [`emp-2_${todayKey}`]: {
          assignmentIds: [],
          customEndTime: null,
          customStartTime: null,
          draftKind: null,
          isDraft: false,
          label: "General shift",
          publishedAssignmentDefinitionIds: [],
          publishedLabel: "General shift",
          segments: [
            {
              assignmentId: null,
              endTime: "17:00",
              focusAreaId: null,
              isMentored: false,
              jobId: 7,
              label: "General shift",
              position: 0,
              shiftId: null,
              startTime: "09:00",
            },
          ],
        },
      };

      render(
        <UserDashboard
          {...makeProps({
            allShifts: currentPeriodShifts,
            currentPeriodShifts,
            openShifts: [],
            periodDates: [today],
            periodEnd: today,
            periodStart: today,
            shiftRequests: {
              ...makeProps().shiftRequests,
              badgeCount: 0,
              myRequests: [],
              openPickups: [],
              requests: [],
            },
          })}
        />,
      );

      const shiftCard = screen.getByTestId("home-shift-card");

      expect(within(shiftCard).getAllByText("General shift")).toHaveLength(1);
      expect(within(shiftCard).queryByText("Working with")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("spells out code-only shift labels in the shift card", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T14:00:00.000Z"));

    try {
      const today = new Date();
      const todayKey = formatDateKey(today);
      const currentPeriodShifts: ShiftMap = {
        [`emp-1_${todayKey}`]: {
          assignmentIds: [],
          customEndTime: null,
          customStartTime: null,
          draftKind: null,
          isDraft: false,
          label: "D",
          publishedAssignmentDefinitionIds: [],
          publishedLabel: "D",
          segments: [
            {
              assignmentId: null,
              endTime: "17:00",
              focusAreaId: 1,
              isMentored: false,
              jobId: 7,
              label: "D",
              position: 0,
              shiftAbbr: "D",
              shiftId: null,
              startTime: "09:00",
            },
          ],
        },
      };

      render(
        <UserDashboard
          {...makeProps({
            allShifts: currentPeriodShifts,
            currentPeriodShifts,
            openShifts: [],
            periodDates: [today],
            periodEnd: today,
            periodStart: today,
            shiftRequests: {
              ...makeProps().shiftRequests,
              badgeCount: 0,
              myRequests: [],
              openPickups: [],
              requests: [],
            },
          })}
        />,
      );

      const shiftCard = screen.getByTestId("home-shift-card");

      expect(within(shiftCard).getByRole("heading", { name: "Day shift" })).toBeInTheDocument();
      expect(within(shiftCard).queryByText(/^D$/)).not.toBeInTheDocument();
      expect(within(shiftCard).queryByText("General shift")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("spells out shift names instead of showing short shift codes", () => {
    const today = new Date();
    const todayKey = formatDateKey(today);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const tomorrowKey = formatDateKey(tomorrow);
    const shortCodeShiftMap = makeShiftMap(todayKey);
    shortCodeShiftMap[`emp-1_${todayKey}`] = {
      ...shortCodeShiftMap[`emp-1_${todayKey}`],
      label: "D",
      segments: [
        {
          assignmentId: 101,
          focusAreaId: 1,
          isMentored: false,
          jobId: 7,
          label: "D",
          position: 0,
          shiftAbbr: "D",
          shiftId: 10,
          shiftName: "Day shift",
          startTime: "00:00",
          endTime: "23:59",
        },
      ],
    };
    const props = makeProps({
      allShifts: shortCodeShiftMap,
      currentPeriodShifts: shortCodeShiftMap,
      openShifts: [
        {
          ...makeProps().openShifts[0]!,
          assignmentLabel: "D",
          date: tomorrow,
          dayOfMonth: tomorrow.getDate(),
          id: "short-code-gap",
          ruleLabel: "D",
        },
      ],
      periodDates: [today, tomorrow],
      periodEnd: tomorrow,
      periodStart: today,
      shiftRequests: {
        ...makeProps().shiftRequests,
        myRequests: [
          makeShiftRequest({
            id: "short-code-request",
            requesterShiftDate: tomorrowKey,
            requesterShiftLabel: "D",
            targetShiftDate: tomorrowKey,
          }),
        ],
        openPickups: [
          makeShiftRequest({
            id: "short-code-pickup",
            requesterShiftDate: tomorrowKey,
            requesterShiftLabel: "D",
            targetEmpId: null,
            type: "pickup",
          }),
        ],
      },
    });

    render(<UserDashboard {...props} />);

    expect(screen.getAllByText("Day shift").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^D$/)).not.toBeInTheDocument();
  });

  it("does not repeat general or absence labels in Your Week rows", () => {
    const { periodDates } = makeProps();
    const generalDate = formatDateKey(periodDates[0] ?? new Date());
    const absenceDate = formatDateKey(periodDates[1] ?? periodDates[0] ?? new Date());
    const currentPeriodShifts: ShiftMap = {
      [`emp-1_${generalDate}`]: {
        assignmentIds: [],
        customEndTime: null,
        customStartTime: null,
        draftKind: null,
        isDraft: false,
        label: "General shift",
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "General shift",
        segments: [
          {
            assignmentId: null,
            focusAreaId: null,
            isMentored: false,
            jobId: 7,
            label: "General shift",
            position: 0,
            shiftId: null,
          },
        ],
      },
      [`emp-1_${absenceDate}`]: {
        absenceTypeId: 5,
        assignmentIds: [],
        customEndTime: null,
        customStartTime: null,
        draftKind: null,
        isDraft: false,
        label: "Off",
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "Off",
        segments: [],
      },
    };

    render(
      <UserDashboard
        {...makeProps({
          absenceTypeById: new Map([
            [
              5,
              {
                id: 5,
                orgId: "org-1",
                label: "OFF",
                name: "Off",
                color: "#eef2ff",
                border: "#c7d2fe",
                text: "#3730a3",
                sortOrder: 1,
                archivedAt: null,
              },
            ],
          ]),
          allShifts: currentPeriodShifts,
          currentPeriodShifts,
          openShifts: [],
          shiftRequests: {
            ...makeProps().shiftRequests,
            badgeCount: 0,
            myRequests: [],
            openPickups: [],
            requests: [],
          },
        })}
      />,
    );

    const card = screen.getByTestId("home-side-card");

    expect(within(card).getAllByText("General shift")).toHaveLength(1);
    // "Off" is detected as the day off absence, so it reads as a quiet day.
    expect(within(card).getAllByText("Off")).toHaveLength(1);
    expect(within(card).queryByText("All day")).not.toBeInTheDocument();
  });

  it("lists the absence for the rest of the day after the shift, in the card's shift box too", () => {
    const sick = {
      id: 5,
      orgId: "org-1",
      label: "S",
      name: "Sick",
      color: "#fee2e2",
      border: "#fca5a5",
      text: "#991b1b",
      sortOrder: 1,
      archivedAt: null,
    };
    const todayKey = formatDateKey(new Date());
    const shiftMap = makeShiftMap(todayKey);
    shiftMap[`emp-1_${todayKey}`] = {
      ...shiftMap[`emp-1_${todayKey}`]!,
      restOfDayAbsenceTypeId: sick.id,
      publishedRestOfDayAbsenceTypeId: sick.id,
    };

    render(
      <UserDashboard
        {...makeProps({
          absenceTypeById: new Map([[sick.id, sick]]),
          allShifts: shiftMap,
          currentPeriodShifts: shiftMap,
        })}
      />,
    );

    const card = screen.getByTestId("home-side-card");
    const weekText = card.textContent ?? "";
    expect(weekText.indexOf("Sick")).toBeGreaterThan(weekText.indexOf("Day shift"));
    expect(within(card).getAllByText("Sick")).toHaveLength(1);
    const shiftCard = screen.getByTestId("home-shift-card");
    expect(within(shiftCard).getByRole("heading", { name: "Day shift" })).toBeInTheDocument();
    expect(within(shiftCard).getAllByText("Sick")).toHaveLength(1);
  });

  it("leaves a removed absence out of Your Week (62)", () => {
    const props = makeProps({
      absenceTypeById: new Map([
        [
          5,
          {
            id: 5,
            orgId: "org-1",
            label: "S",
            name: "Sick",
            color: "#fee2e2",
            border: "#fca5a5",
            text: "#991b1b",
            sortOrder: 1,
            archivedAt: null,
          },
        ],
      ]),
    });
    const deletedDate = formatDateKey(props.periodDates[1]!);
    render(
      <UserDashboard
        {...{
          ...props,
          recentPublishedChanges: new Map([
            [
              `emp-1_${deletedDate}`,
              {
                empId: "emp-1",
                date: deletedDate,
                kind: "deleted" as const,
                from: [101],
                fromRestOfDayAbsenceTypeId: 5,
              },
            ],
          ]),
        }}
      />,
    );

    const card = screen.getByTestId("home-side-card");
    expect(within(card).queryByText("Removed")).not.toBeInTheDocument();
    expect(within(card).queryByText("Sick")).not.toBeInTheDocument();
  });

  it("shows only the empty state in a brand-new published week", () => {
    const props = makeProps();

    render(
      <UserDashboard
        {...props}
        allShifts={{}}
        currentHours={[]}
        currentPeriodShifts={{}}
        openShifts={[]}
        shiftRequests={{
          ...props.shiftRequests,
          badgeCount: 0,
          myRequests: [],
          openPickups: [],
          requests: [],
        }}
      />,
    );

    const emptyState = screen.getByTestId("user-dashboard-empty-schedule");

    expect(emptyState).toHaveTextContent("You're not scheduled this week");
    expect(emptyState.style.border).toBe("1px dashed var(--dg-color-border)");
    expect(emptyState).toHaveStyle({
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
    });
    expect(screen.queryByTestId("home-shift-card")).not.toBeInTheDocument();
    // Empty lists never show (owner, 2026-12-08, replacing 2026-12-02).
    expect(screen.queryByTestId("home-staff-lists")).not.toBeInTheDocument();
    expect(emptyState).not.toHaveTextContent("No Shift");
    expect(emptyState).not.toHaveTextContent("No shift scheduled");
    expect(emptyState).not.toHaveTextContent("Published shifts for this week will appear here.");
    expect(screen.queryByTestId("user-dashboard-my-week")).not.toBeInTheDocument();
    // Nothing scheduled at all: no blue card.
    expect(screen.queryByTestId("home-side-card")).not.toBeInTheDocument();
    expect(screen.queryByText("Unscheduled")).not.toBeInTheDocument();
    expect(screen.queryByText("No shifts this week")).not.toBeInTheDocument();
    expect(screen.queryByText("Published shifts will appear here.")).not.toBeInTheDocument();
  });

  it("keeps the card on an empty period stepped to, so its arrows stay", () => {
    const props = makeProps();
    const later = new Date();
    later.setDate(later.getDate() + 14);
    const laterDates = getDatesInRange(later, 7);

    render(
      <UserDashboard
        {...props}
        allShifts={{}}
        currentHours={[]}
        currentPeriodShifts={{}}
        periodDates={laterDates}
        periodStart={later}
        periodEnd={laterDates[6]}
        periodLabel="Dec 13 - Dec 19"
      />,
    );

    expect(screen.queryByTestId("user-dashboard-empty-schedule")).not.toBeInTheDocument();
    expect(screen.getByTestId("home-side-card")).toBeInTheDocument();
  });

  it("shows a manager's team beside their own week, with team coverage on the card (61d)", () => {
    const todayKey = formatDateKey(new Date());
    const shiftMap = makeShiftMap(todayKey);
    render(
      <UserDashboard
        {...makeProps({ allShifts: shiftMap, currentPeriodShifts: shiftMap })}
        team={<section data-testid="team-sections">Team</section>}
        teamFigure={{
          value: "94",
          caption: "47 of 50 staff scheduled",
          short: "3 short",
          setupHref: null,
          label: "Team coverage 94 percent",
        }}
      />,
    );

    expect(screen.getByTestId("home-shift-card")).toBeInTheDocument();
    expect(screen.getByTestId("team-sections")).toBeInTheDocument();
    expect(screen.queryByTestId("home-staff-lists")).not.toBeInTheDocument();
    const figures = within(screen.getByTestId("home-side-card")).getByTestId(
      "home-side-card-figures",
    );
    expect(within(figures).getByText("Your hours")).toBeInTheDocument();
    expect(within(figures).getByLabelText("Team coverage 94 percent")).toBeInTheDocument();
    expect(within(figures).getByText("47 of 50 staff scheduled")).toBeInTheDocument();
    expect(within(figures).getByRole("link", { name: "3 short" })).toHaveAttribute(
      "href",
      "#team-short",
    );
    expect(screen.getByTestId("user-dashboard-team-heading")).toHaveTextContent("Your team");
  });

  it("shows only the team to a manager with nothing scheduled or no staff profile (61d)", () => {
    const team = <section data-testid="team-sections">Team</section>;
    const { unmount } = render(
      <UserDashboard {...makeProps({ allShifts: {}, currentPeriodShifts: {} })} team={team} />,
    );
    expect(screen.getByTestId("team-sections")).toBeInTheDocument();
    expect(screen.queryByTestId("home-side-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("user-dashboard-empty-schedule")).not.toBeInTheDocument();
    unmount();

    render(
      <UserDashboard
        {...makeProps({ currentEmpId: null, currentEmployee: undefined })}
        team={team}
      />,
    );
    expect(screen.getByTestId("team-sections")).toBeInTheDocument();
    expect(screen.queryByTestId("user-dashboard-unlinked")).not.toBeInTheDocument();
  });

  it("renders the unlinked staff state", () => {
    render(<UserDashboard {...makeProps({ currentEmpId: null, currentEmployee: undefined })} />);

    expect(screen.getByTestId("user-dashboard-unlinked")).toBeInTheDocument();
    expect(screen.getByText("Your account isn't linked to a staff profile")).toBeInTheDocument();
  });
});

describe("UserDashboard schedule notes", () => {
  const indicatorTypes = [
    { id: 1, name: "Float" },
    { id: 2, name: "Training" },
  ] as IndicatorType[];

  function note(
    indicatorTypeId: number,
    dateKey: string,
    overrides: Partial<ScheduleNote> = {},
  ): ScheduleNote {
    return {
      id: indicatorTypeId,
      orgId: "org-1",
      empId: "emp-1",
      date: dateKey,
      indicatorTypeId,
      focusAreaId: null,
      shiftId: 10,
      jobId: 7,
      status: "published",
      createdBy: null,
      updatedBy: null,
      createdAt: "2026-05-01T00:00:00Z",
      updatedAt: "2026-05-01T00:00:00Z",
      ...overrides,
    };
  }

  function doubleShift(todayKey: string): ShiftMap {
    const half = (position: number, focusAreaId: number, startTime: string, endTime: string) => ({
      assignmentId: null,
      endTime,
      focusAreaId,
      isMentored: false,
      jobId: 7,
      label: position === 0 ? "D" : "E",
      position,
      shiftId: position === 0 ? 10 : 11,
      shiftName: position === 0 ? "Day shift" : "Evening shift",
      startTime,
    });
    return {
      [`emp-1_${todayKey}`]: {
        assignmentIds: [],
        customEndTime: null,
        customStartTime: null,
        draftKind: null,
        isDraft: false,
        label: "D + E",
        publishedAssignmentDefinitionIds: [],
        publishedLabel: "D + E",
        segments: [half(0, 1, "09:00", "12:00"), half(1, 2, "13:00", "17:00")],
      },
    };
  }

  function renderDashboard(notes: ScheduleNote[], overrides: Partial<DashboardContentProps> = {}) {
    const today = new Date();
    const todayKey = formatDateKey(today);
    const shifts = doubleShift(todayKey);
    const base = makeProps();
    return render(
      <UserDashboard
        {...makeProps({
          allShifts: shifts,
          currentPeriodShifts: shifts,
          focusAreas: [focusArea, { ...focusArea, id: 2, name: "Skilled Nursing" }],
          indicatorTypes,
          openShifts: [],
          periodDates: [today],
          periodEnd: today,
          periodStart: today,
          scheduleNotes: notes.map((entry) => ({ ...entry, date: todayKey })),
          shiftCategories: [
            shiftCategory,
            { ...shiftCategory, abbr: "E", id: 11, name: "Evening shift" },
          ],
          shiftRequests: {
            ...base.shiftRequests,
            badgeCount: 0,
            myRequests: [],
            openPickups: [],
            requests: [],
          },
          ...overrides,
        })}
      />,
    );
  }

  it("lists each shift's notes in its own box and splits a double shift's week rows", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T10:00:00.000Z"));
    try {
      renderDashboard([note(1, "", { shiftId: 11 }), note(2, "")]);

      const noteLines = screen.getAllByTestId("home-shift-card-notes");
      expect(noteLines.map((line) => line.textContent).join(" ")).toMatch(/Training/);
      expect(noteLines.map((line) => line.textContent).join(" ")).toMatch(/Float/);
      // The week row names each shift's notes under that shift.
      const rowNotes = within(screen.getByTestId("home-side-card"))
        .getAllByText(/^Schedule notes?: /)
        .map((line) => line.textContent);
      expect(rowNotes).toHaveLength(2);
      expect(rowNotes.filter((line) => /Training/.test(line ?? ""))).toHaveLength(1);
      expect(rowNotes.filter((line) => /Float/.test(line ?? ""))).toHaveLength(1);
      // Spelled out: no icon and no dots, which stay on the schedule grid.
      const marks = noteLines.flatMap((line) => [...line.querySelectorAll("[data-note-mark]")]);
      expect(marks).toHaveLength(0);
      expect(noteLines.some((line) => line.querySelector("svg"))).toBe(false);
      expect(noteLines.every((line) => /^Schedule note:/.test(line.textContent ?? ""))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("words an editor's drafts and shows a viewer only published notes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T10:00:00.000Z"));
    try {
      const notes = [note(1, "", { status: "draft" }), note(2, "")];
      const base = makeProps();

      const { unmount } = renderDashboard(notes, {
        permissions: { ...base.permissions, canEditNotes: true },
      });
      expect(screen.getByTestId("home-shift-card-notes")).toHaveTextContent(
        "Schedule notes: Float (added, not published), Training",
      );
      unmount();

      renderDashboard(notes);
      expect(screen.getByTestId("home-shift-card-notes")).toHaveTextContent(
        "Schedule note: Training",
      );
      expect(screen.getByTestId("home-shift-card-notes")).not.toHaveTextContent("Float");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows no notes line without notes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T10:00:00.000Z"));
    try {
      renderDashboard([]);

      expect(screen.queryByTestId("home-shift-card-notes")).toBeNull();
      expect(screen.queryByTestId("user-dashboard-week-notes")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
