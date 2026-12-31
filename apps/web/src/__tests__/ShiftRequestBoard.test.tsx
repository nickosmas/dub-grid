import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ShiftRequestHistoryPage } from "@/features/schedule/client/api";
import type { ShiftRequestDraftCell } from "@dubgrid/domain";
import type { NamedRequestWorkLimitPerson } from "@dubgrid/schedule-core";
import ShiftRequestBoard from "@/components/ShiftRequestBoard";
import type { AbsenceType, ShiftRequest } from "@/types";

const fetchShiftRequestDraftCells = vi.fn(
  async (..._args: unknown[]): Promise<ShiftRequestDraftCell[] | null> => [],
);
const fetchShiftRequestWorkLimits = vi.fn(
  async (..._args: unknown[]): Promise<NamedRequestWorkLimitPerson[] | null> => [],
);
const emptyHistoryPage = (): ShiftRequestHistoryPage => ({
  requests: [],
  nextCursor: null,
  counts: { all: 0, approved: 0, rejected: 0, cancelled: 0, expired: 0 },
  monthCounts: {},
});
const fetchShiftRequestHistory = vi.fn(
  async (..._args: unknown[]): Promise<ShiftRequestHistoryPage> => emptyHistoryPage(),
);
vi.mock("@/features/schedule/client/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/schedule/client/api")>()),
  fetchShiftRequestDraftCells: (...args: unknown[]) => fetchShiftRequestDraftCells(...args),
  fetchShiftRequestWorkLimits: (...args: unknown[]) => fetchShiftRequestWorkLimits(...args),
  fetchShiftRequestHistory: (...args: unknown[]) => fetchShiftRequestHistory(...args),
}));

function makeRequest(overrides: Partial<ShiftRequest> = {}): ShiftRequest {
  return {
    id: "req-1",
    orgId: "org-1",
    type: "pickup",
    status: "open",
    requesterEmpId: "emp-1",
    requesterName: "Alice Smith",
    requesterShiftDate: "2026-04-16",
    requesterState: {
      kind: "worked",
      segments: [{ shiftId: 1, jobId: 1, position: 0 }],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: false,
    },
    requesterAssignmentDefinitionIds: [1],
    requesterShiftLabel: "Day",
    requesterFocusAreaId: 10,
    requesterCustomStartTime: null,
    requesterCustomEndTime: null,
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    targetAssignmentDefinitionIds: null,
    targetShiftLabel: null,
    targetFocusAreaId: null,
    targetCustomStartTime: null,
    targetCustomEndTime: null,
    absenceTypeId: null,
    parentRequestId: null,
    adminUserId: null,
    adminNote: null,
    expiresAt: "2099-04-17T12:00:00.000Z",
    resolvedAt: null,
    createdAt: "2026-04-16T08:00:00.000Z",
    updatedAt: "2026-04-16T08:00:00.000Z",
    ...overrides,
  };
}

function renderBoard({
  openPickups = [],
  myRequests = [],
  pendingApproval = [],
  approvalQueue,
  currentEmpId = "emp-2",
  canApprove = false,
  canViewAllRequests = false,
  isImpersonating = false,
  focusRequestId,
  initialTab,
  absenceTypeMap,
  loading = false,
  error = null,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  canClaimRequest,
}: {
  openPickups?: ShiftRequest[];
  myRequests?: ShiftRequest[];
  pendingApproval?: ShiftRequest[];
  approvalQueue?: ShiftRequest[];
  currentEmpId?: string | null;
  canApprove?: boolean;
  canViewAllRequests?: boolean;
  isImpersonating?: boolean;
  focusRequestId?: string;
  initialTab?: "available" | "mine" | "approval" | "history";
  absenceTypeMap?: Map<number, AbsenceType>;
  loading?: boolean;
  error?: string | null;
  timeZone?: string;
  canClaimRequest?: (request: ShiftRequest) => boolean;
} = {}) {
  const onClaim = vi.fn();
  const onRespond = vi.fn();
  const onResolve = vi.fn();
  const onCancel = vi.fn();
  const onRetry = vi.fn(async () => undefined);

  render(
    <ShiftRequestBoard
      orgId="org-1"
      openPickups={openPickups}
      myRequests={myRequests}
      pendingApproval={pendingApproval}
      approvalQueue={approvalQueue}
      canViewAllRequests={canViewAllRequests}
      loading={loading}
      error={error}
      onRetry={onRetry}
      timeZone={timeZone}
      canClaimRequest={canClaimRequest}
      currentEmpId={currentEmpId}
      canApprove={canApprove}
      isImpersonating={isImpersonating}
      onClaim={onClaim}
      onRespond={onRespond}
      onResolve={onResolve}
      onCancel={onCancel}
      onClose={vi.fn()}
      assignmentNameMap={new Map()}
      focusRequestId={focusRequestId}
      initialTab={initialTab}
      absenceTypeMap={absenceTypeMap}
    />,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          {children}
        </QueryClientProvider>
      ),
    },
  );

  return { onClaim, onRespond, onResolve, onCancel, onRetry };
}

function whatHappens() {
  return within(screen.getByRole("region", { name: "Keep in mind" }));
}

async function openDetails(user: ReturnType<typeof userEvent.setup>, index = 0) {
  await user.click(screen.getAllByRole("button", { name: /^Show details: / })[index]);
}

function details() {
  return within(document.querySelector<HTMLElement>('[id^="request-details-"]')!);
}

function section(name: string) {
  return within(screen.getByRole("region", { name }));
}

async function confirmDialogAction(user: ReturnType<typeof userEvent.setup>, label: string) {
  const buttons = screen.getAllByRole("button", { name: label });
  await user.click(buttons[buttons.length - 1]);
}

describe("ShiftRequestBoard", () => {
  it("spells out shift and job names from segments instead of the grid abbreviation", async () => {
    const user = userEvent.setup();
    const request = makeRequest({
      requesterShiftLabel: "D RN",
      requesterSegments: [
        {
          shiftId: 1,
          jobId: 1,
          label: "D RN",
          shiftName: "Day Shift",
          jobName: "Registered Nurse",
          showJobOnGrid: true,
        },
      ],
    });
    renderBoard({ openPickups: [request] });
    await openDetails(user);

    // The panel names the shift, with each job as its own pill, never the
    // grid abbreviation.
    expect(details().getByText("Day Shift")).toBeInTheDocument();
    expect(screen.getByLabelText("Job Registered Nurse")).toHaveTextContent("Registered Nurse");
    // The job sits on the shift name's own row, never on a line under it.
    expect(details().getByText("Day Shift").parentElement).toContainElement(
      screen.getByLabelText("Job Registered Nurse"),
    );
    expect(screen.queryByText(/D RN/)).not.toBeInTheDocument();
  });

  it("falls back to the abbreviated label when a request has no resolvable segments", async () => {
    const user = userEvent.setup();
    const request = makeRequest({ requesterShiftLabel: "Day", requesterSegments: [] });
    renderBoard({ openPickups: [request] });
    await openDetails(user);

    expect(details().getByText("Day")).toBeInTheDocument();
  });

  it("falls back to the abbreviated label when segments came back without names", async () => {
    const user = userEvent.setup();
    const request = makeRequest({
      requesterShiftLabel: "D · M",
      requesterSegments: [
        {
          shiftId: 34,
          jobId: 20,
          label: "",
          shiftName: null,
          jobName: null,
          showJobOnGrid: true,
        },
      ],
    });
    renderBoard({ openPickups: [request] });
    await openDetails(user);

    expect(details().getByText("D · M")).toBeInTheDocument();
    expect(screen.queryByText("?")).not.toBeInTheDocument();
  });

  it("claims an available open pickup", async () => {
    const user = userEvent.setup();
    const request = makeRequest();
    const { onClaim } = renderBoard({ openPickups: [request] });

    await user.click(screen.getByRole("button", { name: /^Claim / }));
    expect(onClaim).not.toHaveBeenCalled();
    expect(
      screen.getByRole("alertdialog", { name: /^Claim .* on Apr 16, 2026\?$/ }),
    ).toBeInTheDocument();
    await confirmDialogAction(user, "Claim");

    expect(onClaim).toHaveBeenCalledWith("req-1");
  });

  it("allows for a poster who can approve an ordinary pickup", async () => {
    const user = userEvent.setup();
    renderBoard({ openPickups: [makeRequest()] });

    await user.click(screen.getByRole("button", { name: /^Claim / }));
    expect(screen.getByText("It goes on the schedule once it's approved.")).toBeInTheDocument();
  });

  it("tells a claimant a call-off's open shift goes for approval", async () => {
    const user = userEvent.setup();
    renderBoard({ openPickups: [makeRequest({ parentRequestId: "calloff-1" })] });

    await user.click(screen.getByRole("button", { name: /^Claim / }));
    expect(screen.getByText("It's sent for approval.")).toBeInTheDocument();
  });

  it("tells an approver their claim goes straight on the schedule", async () => {
    const user = userEvent.setup();
    renderBoard({ openPickups: [makeRequest()], canApprove: true });

    await user.click(screen.getByRole("button", { name: /^Claim / }));
    expect(screen.getByText("It goes on the schedule right away.")).toBeInTheDocument();
  });

  it("never promises right away while a Gridmaster impersonates", async () => {
    const user = userEvent.setup();
    renderBoard({ openPickups: [makeRequest()], canApprove: true, isImpersonating: true });

    await user.click(screen.getByRole("button", { name: /^Claim / }));
    expect(screen.getByText("It's sent for approval.")).toBeInTheDocument();
    expect(screen.queryByText(/right away/)).not.toBeInTheDocument();
  });

  it("lets the targeted employee accept or decline a swap request", async () => {
    const user = userEvent.setup();
    const request = makeRequest({
      id: "swap-1",
      type: "swap",
      requesterEmpId: "emp-1",
      requesterName: "Alice Smith",
      targetEmpId: "emp-2",
      targetName: "Bob Jones",
      targetShiftDate: "2026-04-17",
      targetAssignmentDefinitionIds: [2],
      targetShiftLabel: "Night",
      status: "open",
    });
    const { onRespond } = renderBoard({
      myRequests: [request],
      currentEmpId: "emp-2",
    });

    // A swap aimed at you waits on your answer, so it leads, answerable
    // from its row.
    expect(
      section("Needs you").getByRole("button", { name: /Alice Smith swaps with You,/ }),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button")
        .map((button) => button.textContent)
        .filter((label) => label === "Accept" || label === "Decline"),
    ).toEqual(["Decline", "Accept"]);
    await user.click(screen.getByRole("button", { name: /^Accept / }));
    await confirmDialogAction(user, "Accept");
    await user.click(screen.getByRole("button", { name: /^Decline / }));
    expect(
      screen.getByText("The request closes and the requester keeps their shift."),
    ).toBeInTheDocument();
    await confirmDialogAction(user, "Decline");

    expect(onRespond).toHaveBeenNthCalledWith(1, "swap-1", true);
    expect(onRespond).toHaveBeenNthCalledWith(2, "swap-1", false);
  });

  it("leads a call-off's row with its absence: Sick call-off", () => {
    renderBoard({
      pendingApproval: [
        makeRequest({
          id: "sick-1",
          type: "calloff",
          status: "pending_approval",
          absenceTypeId: 7,
        }),
      ],
      canApprove: true,
      currentEmpId: "manager-1",
      absenceTypeMap: new Map([[7, { id: 7, name: "Sick" } as AbsenceType]]),
    });

    expect(screen.getByText(/^Sick call-off · Day/)).toBeInTheDocument();
    expect(screen.queryByText(/ · Sick$/)).toBeNull();
  });

  it("lets approvers approve or decline pending requests with a note", async () => {
    const user = userEvent.setup();
    const request = makeRequest({
      id: "approve-1",
      type: "calloff",
      status: "pending_approval",
    });
    const { onResolve } = renderBoard({
      pendingApproval: [request],
      canApprove: true,
      currentEmpId: "manager-1",
    });

    expect(
      screen
        .getAllByRole("button")
        .map((button) => button.textContent)
        .filter((label) => label === "Approve" || label === "Decline"),
    ).toEqual(["Decline", "Approve"]);
    // The note waits in the row's details; typed once, it rides along with
    // whichever button on the row is pressed, and clears after the decision.
    await openDetails(user);
    await user.type(screen.getByPlaceholderText(/^Note to .* \(optional\)$/), "Thanks for asking");
    await user.click(screen.getByRole("button", { name: /^Approve / }));
    await confirmDialogAction(user, "Approve");
    await user.type(screen.getByPlaceholderText(/^Note to .* \(optional\)$/), "Need more coverage");
    await user.click(screen.getByRole("button", { name: /^Decline / }));
    await confirmDialogAction(user, "Decline");

    expect(onResolve).toHaveBeenNthCalledWith(1, "approve-1", true, "Thanks for asking");
    expect(onResolve).toHaveBeenNthCalledWith(2, "approve-1", false, "Need more coverage");
  });

  describe("approving over unpublished changes", () => {
    const pending = makeRequest({ id: "approve-2", type: "pickup", status: "pending_approval" });

    async function openApprove() {
      const user = userEvent.setup();
      const handlers = renderBoard({
        pendingApproval: [pending],
        canApprove: true,
        currentEmpId: "manager-1",
      });
      await user.click(screen.getByRole("button", { name: /^Approve / }));
      return { user, ...handlers };
    }

    it("names each changed day before approving, and approves only on confirm", async () => {
      fetchShiftRequestDraftCells.mockResolvedValueOnce([{ empId: "emp-1", date: "2026-04-16" }]);
      const { user, onResolve } = await openApprove();

      expect(fetchShiftRequestDraftCells).toHaveBeenCalledWith("approve-2", "org-1");
      const note = screen.getByRole("note");
      expect(note).toHaveTextContent("Alice Smith has unpublished changes on Thu, Apr 16.");
      expect(note).toHaveTextContent("Approving publishes this request now and replaces them.");
      expect(onResolve).not.toHaveBeenCalled();

      await confirmDialogAction(user, "Approve");
      expect(onResolve).toHaveBeenCalledWith("approve-2", true, undefined);
    });

    it("names a work limit the approval crosses, and still approves on confirm (60c)", async () => {
      fetchShiftRequestDraftCells.mockResolvedValueOnce([]);
      fetchShiftRequestWorkLimits.mockResolvedValueOnce([
        {
          employeeId: "emp-2",
          name: "Bob Jones",
          breaks: [{ limit: "row", days: 6, start: "2026-04-11", end: "2026-04-16" }],
          days: [{ dateKey: "2026-04-11", hours: 8 }],
        },
      ]);
      const { user, onResolve } = await openApprove();

      expect(fetchShiftRequestWorkLimits).toHaveBeenCalledWith("approve-2", "org-1");
      const box = within(screen.getByRole("region", { name: "Work limits" }));
      expect(box.getByText("One person to check")).toBeInTheDocument();
      await user.click(box.getByRole("button", { name: /Bob Jones works six days in a row\./ }));
      expect(box.getByText("Saturday, April 11: 8 hours")).toBeInTheDocument();
      await confirmDialogAction(user, "Approve");
      expect(onResolve).toHaveBeenCalledWith("approve-2", true, undefined);
    });

    it("still warns when the check failed", async () => {
      fetchShiftRequestDraftCells.mockResolvedValueOnce(null);
      await openApprove();

      expect(screen.getByRole("note")).toHaveTextContent(
        "These days couldn't be checked for unpublished changes or notes.",
      );
    });

    it("shows no warning when approving replaces nothing", async () => {
      fetchShiftRequestDraftCells.mockResolvedValueOnce([]);
      await openApprove();

      expect(screen.queryByRole("region", { name: "Keep in mind" })).not.toBeInTheDocument();
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });

    it("changes nothing when cancelled", async () => {
      fetchShiftRequestDraftCells.mockResolvedValueOnce([{ empId: "emp-1", date: "2026-04-16" }]);
      const { user, onResolve } = await openApprove();

      await user.click(screen.getByRole("button", { name: "Cancel" }));

      expect(onResolve).not.toHaveBeenCalled();
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });
  });

  it("lists what waits on a teammate under Team requests for approvers", () => {
    const request = makeRequest({
      id: "swap-open-1",
      type: "swap",
      status: "open",
      targetEmpId: "emp-9",
      targetName: "Bob Jones",
      targetShiftDate: "2026-04-17",
      targetAssignmentDefinitionIds: [2],
      targetShiftLabel: "Night",
    });

    renderBoard({
      approvalQueue: [request],
      canApprove: true,
      currentEmpId: "manager-1",
    });

    const team = section("Team requests");
    expect(
      team.getByRole("button", { name: /Alice Smith swaps with Bob Jones,/ }),
    ).toBeInTheDocument();
    expect(team.getByRole("img", { name: "swaps with" })).toBeInTheDocument();
    expect(team.getByText("Waiting for Bob to respond")).toBeInTheDocument();
    // Alice's face wears the swap's arrows, gray while it waits.
    expect(
      document.querySelector('[data-request-face="arrows"] [data-request-mark="none"]'),
    ).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("puts what waits on a manager first and their own requests next", () => {
    const own = makeRequest({
      id: "own-cover",
      type: "pickup",
      status: "open",
      requesterEmpId: "manager-1",
      requesterName: "Max Manager",
      targetEmpId: "emp-9",
      targetName: "Bob Jones",
    });
    const asked = makeRequest({
      id: "asked-of-me",
      type: "swap",
      status: "open",
      requesterEmpId: "emp-5",
      requesterName: "Cara Lee",
      targetEmpId: "manager-1",
      targetName: "Max Manager",
      targetShiftDate: "2026-04-15",
    });
    const teammates = makeRequest({ id: "teammates", status: "pending_approval" });

    renderBoard({
      approvalQueue: [own, asked, teammates],
      myRequests: [own, asked],
      canApprove: true,
      currentEmpId: "manager-1",
    });

    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Needs you", "Your requests"]);
    // Soonest shift first: the swap's earlier shift is Apr 15.
    const needsYou = section("Needs you").getAllByRole("listitem");
    expect(needsYou.map((item) => item.getAttribute("data-request-id"))).toEqual([
      "asked-of-me",
      "teammates",
    ]);
    expect(section("Your requests").getByText("Pickup by Bob Jones")).toBeInTheDocument();
    expect(section("Your requests").queryByText(/^You\b/)).not.toBeInTheDocument();
  });

  it("never offers an approver Approve on their own request", () => {
    const own = makeRequest({
      id: "own-calloff",
      type: "calloff",
      status: "pending_approval",
      requesterEmpId: "manager-1",
      requesterName: "Max Manager",
    });

    renderBoard({
      approvalQueue: [own],
      myRequests: [own],
      canApprove: true,
      currentEmpId: "manager-1",
    });

    expect(section("Your requests").getByText("Waiting for a manager")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Needs you" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("shows the team's requests to schedule editors without approval permission", () => {
    const request = makeRequest({
      id: "swap-open-2",
      type: "swap",
      status: "pending_approval",
      targetEmpId: "emp-9",
      targetName: "Bob Jones",
      targetShiftDate: "2026-04-17",
      targetAssignmentDefinitionIds: [2],
      targetShiftLabel: "Night",
    });

    renderBoard({
      approvalQueue: [request],
      canApprove: false,
      canViewAllRequests: true,
      currentEmpId: "editor-1",
    });

    expect(section("Team requests").getByText("Waiting for a manager")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("never shows Team requests to staff", () => {
    renderBoard({
      pendingApproval: [makeRequest({ id: "other", status: "pending_approval" })],
      currentEmpId: "emp-2",
    });

    expect(screen.queryByRole("region", { name: "Team requests" })).not.toBeInTheDocument();
  });

  it("tells someone with no requests how to start one", () => {
    renderBoard({ currentEmpId: "emp-2" });

    expect(screen.getByRole("tab", { name: "Requests" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("No active requests")).toBeInTheDocument();
    expect(
      screen.getByText("Open one of your shifts on the schedule to offer, swap or call it off."),
    ).toBeInTheDocument();
  });

  it("gives staff a page of their decided requests that opens to the outcome and note", async () => {
    const user = userEvent.setup();
    fetchShiftRequestHistory.mockResolvedValueOnce({
      requests: [
        makeRequest({
          id: "mine-rejected",
          type: "calloff",
          status: "rejected",
          requesterEmpId: "emp-2",
          requesterName: "Me Myself",
          adminNote: "We're short that day",
          createdAt: "2026-04-14T16:00:00.000Z",
          resolvedAt: "2026-04-15T09:00:00.000Z",
        }),
      ],
      nextCursor: null,
      counts: { all: 1, approved: 0, rejected: 1, cancelled: 0, expired: 0 },
      monthCounts: { "2026-04": 1 },
    });
    renderBoard({ currentEmpId: "emp-2" });

    await user.click(screen.getByRole("tab", { name: /history/i }));

    const row = await screen.findByRole("button", { name: /Call-off · Declined/ });
    expect(screen.getByRole("heading", { name: /^April/ })).toBeInTheDocument();
    // Everything is on screen, so nothing counts it.
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();
    expect(screen.queryByText("We're short that day")).not.toBeInTheDocument();

    await user.click(row);

    expect(row).toHaveAttribute("aria-expanded", "true");
    // A call-off that changed nothing wears its arrow down in gray.
    expect(
      row.querySelector('[data-request-face="arrow_down"] [data-request-mark="none"]'),
    ).not.toBeNull();
    // The row says what came of it, so no banner repeats it; the open request
    // is a card of its own, clear of the band above.
    expect(screen.queryByText("Nothing changed")).not.toBeInTheDocument();
    expect(document.querySelector("[data-request-banner]")).toBeNull();
    expect(row.closest("li")?.style.border).toContain("var(--dg-color-border)");
    const shiftCard = document.querySelector<HTMLElement>("[data-request-shift-card]");
    expect(shiftCard?.style.border).toContain("var(--dg-color-border)");
    expect(screen.getByText("Manager note")).toBeInTheDocument();
    expect(screen.getByText("We're short that day")).toBeInTheDocument();
    const steps = within(screen.getByRole("list", { name: "What happened" })).getAllByRole(
      "listitem",
    );
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringMatching(/^You asked/),
      expect.stringMatching(/^Declined/),
    ]);
    expect(screen.queryByText(/^Asked [A-Z][a-z]{2} \d+(, \d{4})? at /)).not.toBeInTheDocument();
    // Only a reviewer can look up other people; the server scopes staff.
    expect(screen.queryByRole("button", { name: "Staff" })).not.toBeInTheDocument();
    expect(fetchShiftRequestHistory).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      { timeZone: expect.any(String), sort: "newest" },
      null,
    );
  });

  it("tells an automatic approval once, as its reason, with no step repeating the row's time", async () => {
    const user = userEvent.setup();
    fetchShiftRequestHistory.mockResolvedValueOnce({
      requests: [
        makeRequest({
          id: "mine-auto",
          type: "pickup",
          status: "approved",
          requesterEmpId: "emp-2",
          requesterName: "Me Myself",
          adminNote: "Auto-approved: Me Myself can approve shift requests",
          createdAt: "2026-04-15T09:00:00.000Z",
          resolvedAt: "2026-04-15T09:00:00.000Z",
        }),
      ],
      nextCursor: null,
      counts: { all: 1, approved: 1, rejected: 0, cancelled: 0, expired: 0 },
      monthCounts: { "2026-04": 1 },
    });
    renderBoard({ currentEmpId: "emp-2" });

    await user.click(screen.getByRole("tab", { name: /history/i }));
    await user.click(await screen.findByRole("button", { name: /Pickup · Approved/ }));

    expect(screen.getAllByText(/approved automatically/i)).toEqual([
      screen.getByText("Approved automatically because you can approve requests."),
    ]);
    expect(screen.queryByText("Automatically approved")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "What happened" })).not.toBeInTheDocument();
    expect(document.querySelector("[data-request-banner]")).toBeNull();
    // The row leads with the asker's face, badged with the open shift coming in.
    const face = document.querySelector('[data-request-face="arrow_in"]');
    expect(face).toHaveTextContent("MM");
    expect(face?.querySelector('[data-request-mark="gained"]')).not.toBeNull();
  });

  it("asks the server for the oldest decisions first when sorted that way", async () => {
    const user = userEvent.setup();
    renderBoard({ canApprove: true });

    await user.click(screen.getByRole("tab", { name: /history/i }));
    await user.click(await screen.findByRole("button", { name: "Sort" }));
    await user.click(await screen.findByRole("option", { name: "Oldest decision first" }));

    expect(fetchShiftRequestHistory).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      expect.objectContaining({ sort: "oldest" }),
      null,
    );
  });

  it("asks the server for the outcome picked and keeps History's tab without a count", async () => {
    const user = userEvent.setup();
    fetchShiftRequestHistory.mockResolvedValue({
      ...emptyHistoryPage(),
      counts: { all: 1284, approved: 912, rejected: 118, cancelled: 97, expired: 157 },
    });
    renderBoard({ canApprove: true });

    await user.click(screen.getByRole("tab", { name: /history/i }));
    await user.click(await screen.findByRole("button", { name: /^Declined/ }));

    expect(screen.getByRole("tab", { name: "History" })).toBeInTheDocument();
    expect(fetchShiftRequestHistory).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      expect.objectContaining({ outcome: "rejected" }),
      null,
    );
    expect(screen.getByRole("button", { name: /^All/ })).toHaveTextContent("1284");
    fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
  });

  it("keeps the person filter on a reviewer's history", async () => {
    const user = userEvent.setup();
    renderBoard({ canApprove: true });

    await user.click(screen.getByRole("tab", { name: /history/i }));

    expect(screen.getByRole("button", { name: "Staff" })).toBeInTheDocument();
  });

  it("lets a requester cancel their own open request from its row", async () => {
    const user = userEvent.setup();
    const request = makeRequest({
      id: "mine-1",
      requesterEmpId: "emp-2",
    });
    const { onCancel } = renderBoard({
      myRequests: [request],
      currentEmpId: "emp-2",
    });

    expect(
      section("Your requests").getByText("Waiting for someone to pick it up"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Cancel / }));
    await confirmDialogAction(user, "Cancel request");

    expect(onCancel).toHaveBeenCalledWith("mine-1", "emp-2", undefined);
  });

  it("opens a section's whole list under its period, narrows it by type, and shows more", async () => {
    const user = userEvent.setup();
    const pending = Array.from({ length: 30 }, (_, index) =>
      makeRequest({
        id: `p-${String(index).padStart(2, "0")}`,
        type: index % 3 === 0 ? "calloff" : "pickup",
        status: "pending_approval",
        requesterShiftDate: index < 20 ? "2026-04-16" : "2026-04-17",
      }),
    );
    renderBoard({ approvalQueue: pending, canApprove: true, currentEmpId: "m-1" });

    // The overview shows five of them and offers the rest.
    expect(section("Needs you").getAllByRole("listitem")).toHaveLength(5);
    await user.click(screen.getByRole("button", { name: "See all needs you" }));

    expect(screen.getByRole("heading", { level: 3, name: /Needs you/ })).toHaveTextContent("30");
    expect(screen.getByRole("heading", { level: 4, name: /^April/ })).toBeInTheDocument();
    expect(screen.getByText("Showing 25 of 30")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getByText("Showing 30 of 30")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Call-offs/ }));
    expect(screen.queryByText(/^Showing/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Requests" }));
    expect(screen.getByRole("button", { name: "See all needs you" })).toBeInTheDocument();
  });

  const today = new Date().toLocaleDateString("en-CA");
  const manyWaiting = () => [
    ...Array.from({ length: 9 }, (_, index) =>
      makeRequest({
        id: `swap-${index}`,
        type: "swap",
        status: "pending_approval",
        requesterEmpId: "emp-7",
        requesterName: "Dee Diaz",
        requesterShiftDate: today,
        targetEmpId: "emp-9",
        targetName: "Bob Jones",
        targetShiftDate: today,
        targetShiftLabel: "Night",
      }),
    ),
    makeRequest({
      id: "cole",
      type: "calloff",
      status: "pending_approval",
      requesterEmpId: "emp-8",
      requesterName: "Cy Cole",
      requesterShiftDate: today,
    }),
  ];
  const decidedPage = (count: number) => ({
    requests: Array.from({ length: count }, (_, index) =>
      makeRequest({
        id: `past-${index}`,
        type: "calloff",
        status: "approved",
        requesterName: "Cy Cole",
        requesterShiftDate: "2025-04-16",
        resolvedAt: "2025-04-15T09:00:00.000Z",
      }),
    ),
    nextCursor: null,
    counts: { all: count, approved: count, rejected: 0, cancelled: 0, expired: 0 },
    monthCounts: {},
  });
  const searchIn = (args: unknown[]) => (args[2] as { search?: string }).search;
  const searchField = () => screen.getByRole("textbox", { name: "Search requests" });

  it("finds waiting and past requests together, and returns to the overview", async () => {
    const user = userEvent.setup();
    fetchShiftRequestHistory.mockImplementation(async (...args) =>
      searchIn(args) ? decidedPage(7) : emptyHistoryPage(),
    );
    const { onResolve } = renderBoard({
      approvalQueue: manyWaiting(),
      canApprove: true,
      currentEmpId: "m-1",
    });

    await user.type(searchField(), "cole call-off");

    await waitFor(() => expect(section("Past").getAllByRole("listitem")).toHaveLength(5));
    expect(section("Waiting").getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("tab", { name: "History" })).not.toBeInTheDocument();
    expect(fetchShiftRequestHistory).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      { timeZone: expect.any(String), sort: "newest", search: "cole call-off" },
      null,
    );
    // A past one says what came of it, and its year; a waiting one is answered here.
    expect(section("Past").getAllByText("Call-off \u00b7 Approved")).toHaveLength(5);
    expect(section("Past").getAllByText("2025")).toHaveLength(5);
    await user.click(section("Past").getByRole("button", { name: "Show more past requests" }));
    expect(section("Past").getAllByRole("listitem")).toHaveLength(7);
    await user.click(section("Waiting").getByRole("button", { name: /^Approve / }));
    await confirmDialogAction(user, "Approve");
    expect(onResolve).toHaveBeenCalledWith("cole", true, undefined);

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(section("Needs you").getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByRole("tab", { name: "History" })).toBeInTheDocument();
    fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
  });

  it("offers what would find something before anything is typed", async () => {
    const user = userEvent.setup();
    renderBoard({ approvalQueue: manyWaiting(), canApprove: true, currentEmpId: "m-1" });

    await user.click(searchField());
    const offers = within(screen.getByRole("group", { name: "Search suggestions" }));
    expect(offers.getByRole("button", { name: "Today" })).toBeInTheDocument();
    expect(offers.queryByRole("button", { name: "Tomorrow" })).not.toBeInTheDocument();
    expect(offers.queryByRole("button", { name: "Pickups" })).not.toBeInTheDocument();
    expect(offers.getByRole("button", { name: /Dee Diaz.*9 waiting on you/ })).toBeInTheDocument();

    await user.click(offers.getByRole("button", { name: "Swaps" }));
    expect(searchField()).toHaveValue("Swaps");
    expect(section("Waiting").getAllByRole("listitem")).toHaveLength(8);
    await user.click(screen.getByRole("button", { name: "See all waiting" }));
    expect(section("Waiting").getAllByRole("listitem")).toHaveLength(9);
  });

  it("offers the name a misspelled search meant", async () => {
    const user = userEvent.setup();
    renderBoard({ approvalQueue: manyWaiting(), canApprove: true, currentEmpId: "m-1" });

    await user.type(searchField(), "joness");
    await user.click(await screen.findByRole("button", { name: "Did you mean Jones?" }));
    expect(searchField()).toHaveValue("Jones");
    expect(section("Waiting").getAllByRole("listitem")).toHaveLength(8);
  });

  it("says so when past requests can't be searched, rather than that none match", async () => {
    const user = userEvent.setup();
    fetchShiftRequestHistory.mockImplementation(async (...args) => {
      if (searchIn(args)) throw new Error("offline");
      return emptyHistoryPage();
    });
    renderBoard({ approvalQueue: manyWaiting(), canApprove: true, currentEmpId: "m-1" });

    await user.type(searchField(), "zzzz");
    expect(await screen.findByText("Past requests couldn't be searched")).toBeInTheDocument();
    expect(screen.queryByText(/No requests match/)).not.toBeInTheDocument();
    fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
  });

  it("shows one request the same way as many: with the search, and no count or See all while it all fits", async () => {
    renderBoard({
      approvalQueue: [makeRequest({ status: "pending_approval" })],
      canApprove: true,
      currentEmpId: "m-1",
    });
    await waitFor(() => expect(fetchShiftRequestHistory).toHaveBeenCalled());

    expect(screen.getByRole("region", { name: "Needs you" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Needs you" }).parentElement).toHaveTextContent(
      /^Needs you$/,
    );
    expect(screen.getByRole("textbox", { name: "Search requests" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /See all/ })).not.toBeInTheDocument();
  });

  it("cuts a section to its first few at any count, with its count and See all", async () => {
    renderBoard({
      approvalQueue: Array.from({ length: 4 }, (_, index) =>
        makeRequest({ id: `team-${index}`, status: "open", targetEmpId: "e-9" }),
      ),
      canApprove: true,
      currentEmpId: "m-1",
    });
    await waitFor(() => expect(fetchShiftRequestHistory).toHaveBeenCalled());

    expect(screen.getByRole("button", { name: "See all team requests" })).toBeInTheDocument();
  });

  it("gives both shifts of a swap, each with its own date, waiting or decided", async () => {
    const user = userEvent.setup();
    const swap = makeRequest({
      id: "swap-days",
      type: "swap",
      status: "pending_approval",
      requesterShiftLabel: "Night",
      requesterShiftDate: "2026-12-05",
      requesterCustomStartTime: "23:00",
      requesterCustomEndTime: "07:00",
      targetEmpId: "emp-3",
      targetName: "Bob Jones",
      targetShiftDate: "2026-12-03",
      targetShiftLabel: "Day",
    });
    fetchShiftRequestHistory.mockResolvedValue({
      ...emptyHistoryPage(),
      requests: [{ ...swap, id: "swap-done", status: "approved", resolvedAt: swap.createdAt }],
    });
    renderBoard({ approvalQueue: [swap], canApprove: true, currentEmpId: "m-1" });

    const both = /Night, .+ on Sat, Dec 5.* for Day on Thu, Dec 3/;
    expect(section("Needs you").getByText(both)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "History" }));
    expect(await screen.findByText(both)).toBeInTheDocument();
    fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
  });

  it("lets an approver decide a claim on the shift their own call-off left", () => {
    renderBoard({
      approvalQueue: [
        makeRequest({
          id: "claimed",
          status: "pending_approval",
          parentRequestId: "call-off",
          requesterEmpId: "m-1",
          targetEmpId: "emp-3",
          targetName: "Bob Jones",
        }),
      ],
      canApprove: true,
      currentEmpId: "m-1",
    });

    expect(section("Needs you").getByRole("button", { name: /^Approve / })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancel / })).toBeNull();
  });

  it("offers Claim only to someone who could work the shift and didn't call it off", () => {
    const leftover = makeRequest({ parentRequestId: "call-off" });
    renderBoard({
      openPickups: [leftover, makeRequest({ id: "other" })],
      approvalQueue: [leftover],
      canViewAllRequests: true,
      canClaimRequest: (request) => request.id !== "other",
    });
    expect(screen.getAllByRole("button", { name: /^Claim / })).toHaveLength(1);
  });

  it("names the person and the shift on a row's buttons", () => {
    renderBoard({
      approvalQueue: [makeRequest({ status: "pending_approval", type: "calloff" })],
      canApprove: true,
      currentEmpId: "m-1",
    });
    expect(
      screen.getByRole("button", {
        name: "Approve Alice Smith's request for Day on Apr 16, 2026",
      }),
    ).toBeInTheDocument();
  });

  it("never takes a manager with no staff record for the person asked", () => {
    renderBoard({
      openPickups: [makeRequest({ id: "open", type: "pickup", status: "open" })],
      approvalQueue: [makeRequest({ id: "off", status: "pending_approval", type: "calloff" })],
      canApprove: true,
      currentEmpId: null,
    });
    expect(screen.getAllByText("Alice Smith").length).toBeGreaterThan(0);
    expect(screen.queryByText(/You$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Accept / })).toBeNull();
  });

  it("limits a note to what the server stores", async () => {
    const user = userEvent.setup();
    renderBoard({
      approvalQueue: [makeRequest({ status: "pending_approval" })],
      canApprove: true,
      currentEmpId: "m-1",
    });
    await openDetails(user);
    expect(screen.getByRole("textbox", { name: /^Note to / })).toHaveAttribute("maxlength", "1000");
  });

  describe("when requests can't be loaded", () => {
    it("says so instead of that there are none, and tries again", async () => {
      const user = userEvent.setup();
      const { onRetry } = renderBoard({ error: "boom" });

      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the shift requests.");
      expect(screen.queryByText("No active requests")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Try again" }));
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it("keeps what an earlier load found, and says it may be old", () => {
      renderBoard({ error: "boom", openPickups: [makeRequest()] });

      expect(screen.getByRole("alert")).toHaveTextContent("What you see may be out of date.");
      expect(section("Open shifts").getByRole("listitem")).toBeInTheDocument();
    });

    it("says so in History, and tries again", async () => {
      const user = userEvent.setup();
      fetchShiftRequestHistory.mockRejectedValue(new Error("down"));
      renderBoard({ initialTab: "history" });

      expect(await screen.findByText("Past requests couldn't be loaded")).toBeInTheDocument();
      fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
      await user.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByText("No past requests yet")).toBeInTheDocument();
    });

    it("says so when older requests don't come, keeping the ones shown", async () => {
      const user = userEvent.setup();
      const decided = makeRequest({ status: "approved", resolvedAt: "2026-04-16T09:00:00Z" });
      fetchShiftRequestHistory.mockImplementation(async (...args) => {
        if (args[3]) throw new Error("down");
        return {
          ...emptyHistoryPage(),
          requests: [decided],
          nextCursor: { resolvedAt: decided.resolvedAt, id: decided.id },
        };
      });
      renderBoard({ initialTab: "history" });

      await user.click(await screen.findByRole("button", { name: "Show older" }));
      expect(await screen.findByText("Couldn't load more requests.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
      expect(screen.getByText(/Picked up this open shift/)).toBeInTheDocument();
      fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
    });
  });

  it("shows a section loading, then plainly empty, never as a filter that found nothing", () => {
    renderBoard({ initialTab: "approval", loading: true, canApprove: true });
    expect(screen.queryByText("No requests match")).toBeNull();
    cleanup();

    renderBoard({ initialTab: "approval", canApprove: true });
    expect(screen.getByText("Nothing needs you right now")).toBeInTheDocument();
  });

  it("offers to clear an outcome that found nothing", async () => {
    const user = userEvent.setup();
    renderBoard({ initialTab: "history" });
    await user.click(await screen.findByRole("button", { name: /^Declined/ }));

    expect(await screen.findByText("No past requests match")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(await screen.findByText("No past requests yet")).toBeInTheDocument();
  });

  it("dates when a request was asked where the organization is", async () => {
    const user = userEvent.setup();
    renderBoard({
      openPickups: [makeRequest({ createdAt: "2026-04-16T04:10:00.000Z" })],
      timeZone: "America/Los_Angeles",
    });
    await openDetails(user);
    expect(screen.getByText(/^Asked Apr 15(, \d{4})? at 9:10 PM$/)).toBeInTheDocument();
  });

  describe("opening the request an alert names", () => {
    const decided = makeRequest({
      id: "decided-1",
      status: "approved",
      resolvedAt: "2026-04-16T09:00:00Z",
    });
    const props = {
      orgId: "org-1",
      openPickups: [],
      pendingApproval: [],
      loading: false,
      timeZone: "UTC",
      currentEmpId: "emp-2",
      canApprove: false,
      onClaim: vi.fn(),
      onRespond: vi.fn(),
      onResolve: vi.fn(),
      onCancel: vi.fn(),
      onClose: vi.fn(),
      assignmentNameMap: new Map<number, string>(),
    };

    it("shows a decided one alone in History, opened, with the way to the rest", async () => {
      const user = userEvent.setup();
      fetchShiftRequestHistory.mockImplementation(async (...args) => {
        const filters = args[2] as { requestId?: string };
        return filters.requestId
          ? { ...emptyHistoryPage(), requests: [decided] }
          : emptyHistoryPage();
      });
      renderBoard({ initialTab: "mine", focusRequestId: "decided-1" });

      expect(await screen.findByRole("button", { expanded: true })).toHaveTextContent(
        "Alice Smith",
      );
      expect(fetchShiftRequestHistory.mock.calls.at(-1)?.[2]).toMatchObject({
        requestId: "decided-1",
      });
      await user.click(screen.getByRole("button", { name: "All past requests" }));
      expect(await screen.findByText("No past requests yet")).toBeInTheDocument();
      fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
    });

    it("moves to a second alert's request while it is open", () => {
      const first = makeRequest({ id: "first", requesterEmpId: "emp-2" });
      const second = makeRequest({ id: "second", requesterEmpId: "emp-2" });
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const board = (focusRequestId: string, visit: number) => (
        <QueryClientProvider client={client}>
          <ShiftRequestBoard
            {...props}
            myRequests={[first, second]}
            initialTab="mine"
            focusRequestId={focusRequestId}
            visit={visit}
          />
        </QueryClientProvider>
      );
      const { rerender } = render(board("first", 1));
      const marked = () =>
        document.querySelector('[aria-current="true"]')?.getAttribute("data-request-id");
      expect(marked()).toBe("first");
      rerender(board("second", 2));
      expect(marked()).toBe("second");
      expect(document.querySelector('[id^="request-details-"][id$="-second"]')).not.toBeNull();
      expect(document.querySelector('[id^="request-details-"][id$="-first"]')).toBeNull();
    });
  });

  it("offers no search with nothing waiting and nothing past", async () => {
    renderBoard();
    await waitFor(() => expect(fetchShiftRequestHistory).toHaveBeenCalled());

    expect(screen.queryByRole("textbox", { name: "Search requests" })).not.toBeInTheDocument();
  });

  it("offers the search when only the past holds requests", async () => {
    fetchShiftRequestHistory.mockImplementation(async () => ({
      ...decidedPage(25),
      nextCursor: { resolvedAt: "2025-04-15T09:00:00.000Z", id: "past-24" },
    }));
    renderBoard();

    expect(await screen.findByRole("textbox", { name: "Search requests" })).toBeInTheDocument();
    fetchShiftRequestHistory.mockImplementation(async () => emptyHistoryPage());
  });

  it("lands an old To approve link on Needs you's whole list", () => {
    renderBoard({
      approvalQueue: [makeRequest({ status: "pending_approval" })],
      canApprove: true,
      currentEmpId: "m-1",
      initialTab: "approval",
    });

    expect(screen.getByRole("button", { name: "Requests" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /Needs you/ })).toBeInTheDocument();
  });

  it("lets a manager withdraw a swap its recipient has not answered, with a caution", async () => {
    const user = userEvent.setup();
    const swap = makeRequest({
      id: "sw-2",
      type: "swap",
      status: "open",
      targetEmpId: "emp-9",
      targetName: "Bob Jones",
      targetShiftDate: "2026-04-17",
      targetAssignmentDefinitionIds: [2],
      targetShiftLabel: "Night",
    });
    const { onCancel } = renderBoard({
      approvalQueue: [swap],
      canApprove: true,
      currentEmpId: "manager-1",
    });

    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    await openDetails(user);
    // The note goes to both people; it is optional and travels with the cancel.
    await user.type(
      screen.getByLabelText("Note to Alice and Bob (optional)"),
      "Covered another way",
    );
    await user.click(screen.getByRole("button", { name: /^Cancel request / }));

    expect(
      screen.getByText("The other person hasn't responded to this swap yet."),
    ).toBeInTheDocument();
    expect(
      whatHappens().getByText("The request is withdrawn for both people."),
    ).toBeInTheDocument();
    expect(whatHappens().getByText("Nothing on the schedule changes.")).toBeInTheDocument();
    await confirmDialogAction(user, "Cancel request");

    expect(onCancel).toHaveBeenCalledWith("sw-2", "emp-1", "Covered another way");
  });

  it("asks a manager to answer a swap aimed at them, never to cancel it", async () => {
    const user = userEvent.setup();
    const swap = makeRequest({
      type: "swap",
      status: "open",
      targetEmpId: "manager-1",
      targetName: "Mina Diaz",
      targetShiftDate: "2026-04-17",
      targetAssignmentDefinitionIds: [2],
      targetShiftLabel: "Night",
    });
    renderBoard({ approvalQueue: [swap], canApprove: true, currentEmpId: "manager-1" });

    await openDetails(user);
    expect(screen.getByText("Waiting for your answer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Accept / })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Decline / })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancel request / })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /^Note to / })).not.toBeInTheDocument();
  });

  it("addresses a manager's note to the other person when they are on the request", async () => {
    const user = userEvent.setup();
    const swap = makeRequest({
      type: "swap",
      status: "pending_approval",
      targetEmpId: "manager-1",
      targetName: "Mina Diaz",
      targetShiftDate: "2026-04-17",
      targetAssignmentDefinitionIds: [2],
      targetShiftLabel: "Night",
    });
    renderBoard({ approvalQueue: [swap], canApprove: true, currentEmpId: "manager-1" });

    await openDetails(user);
    expect(screen.getByLabelText("Note to Alice (optional)")).toBeInTheDocument();
  });

  it("opens with the request from a shift marked and its details open", () => {
    const shown = makeRequest({ id: "mine-1", requesterEmpId: "emp-2" });
    const other = makeRequest({ id: "mine-2", requesterEmpId: "emp-2" });
    renderBoard({
      myRequests: [shown, other],
      openPickups: [makeRequest({ id: "open-1" })],
      currentEmpId: "emp-2",
      focusRequestId: "mine-1",
    });

    expect(screen.getByRole("tab", { name: "Requests" })).toHaveAttribute("aria-selected", "true");
    const marked = document.querySelectorAll('[aria-current="true"]');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveAttribute("data-request-id", "mine-1");
    expect(
      within(marked[0] as HTMLElement).getAllByRole("button", { name: /^Hide details: / }),
    ).toHaveLength(1);
  });

  it("opens a marked request in its section's whole list when the overview cuts it off", () => {
    const open = Array.from({ length: 6 }, (_, index) =>
      makeRequest({ id: `open-${index}`, requesterShiftDate: `2026-04-1${index}` }),
    );
    renderBoard({ openPickups: open, currentEmpId: "emp-2", focusRequestId: "open-5" });

    expect(screen.getByRole("heading", { level: 3, name: /Open shifts/ })).toBeInTheDocument();
    expect(document.querySelector('[aria-current="true"]')).toHaveAttribute(
      "data-request-id",
      "open-5",
    );
  });
});
