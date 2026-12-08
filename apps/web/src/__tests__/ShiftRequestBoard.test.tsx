import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ShiftRequestHistoryPage } from "@/features/schedule/client/api";
import type { ShiftRequestDraftCell } from "@dubgrid/domain";
import type { NamedRequestWorkLimitPerson } from "@dubgrid/schedule-core";
import ShiftRequestBoard from "@/components/ShiftRequestBoard";
import type { ShiftRequest } from "@/types";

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
} = {}) {
  const onClaim = vi.fn();
  const onRespond = vi.fn();
  const onResolve = vi.fn();
  const onCancel = vi.fn();

  render(
    <ShiftRequestBoard
      orgId="org-1"
      openPickups={openPickups}
      myRequests={myRequests}
      pendingApproval={pendingApproval}
      approvalQueue={approvalQueue}
      canViewAllRequests={canViewAllRequests}
      loading={false}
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
    />,
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
      ),
    },
  );

  return { onClaim, onRespond, onResolve, onCancel };
}

function whatHappens() {
  return within(screen.getByRole("region", { name: "Keep in mind" }));
}

async function confirmDialogAction(user: ReturnType<typeof userEvent.setup>, label: string) {
  const buttons = screen.getAllByRole("button", { name: label });
  await user.click(buttons[buttons.length - 1]);
}

describe("ShiftRequestBoard", () => {
  it("spells out shift and job names from segments instead of the grid abbreviation", () => {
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

    // The panel names the shift, with each job as its own pill, never the
    // grid abbreviation.
    expect(screen.getByText("Day Shift")).toBeInTheDocument();
    expect(screen.getByLabelText("Job Registered Nurse")).toHaveTextContent("Registered Nurse");
    expect(screen.queryByText(/D RN/)).not.toBeInTheDocument();
  });

  it("falls back to the abbreviated label when a request has no resolvable segments", () => {
    const request = makeRequest({ requesterShiftLabel: "Day", requesterSegments: [] });
    renderBoard({ openPickups: [request] });

    expect(screen.getByText("Day")).toBeInTheDocument();
  });

  it("falls back to the abbreviated label when segments came back without names", () => {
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

    expect(screen.getByText("D · M")).toBeInTheDocument();
    expect(screen.queryByText("?")).not.toBeInTheDocument();
  });

  it("claims an available open pickup", async () => {
    const user = userEvent.setup();
    const request = makeRequest();
    const { onClaim } = renderBoard({ openPickups: [request] });

    await user.click(screen.getByRole("button", { name: "Claim" }));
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

    await user.click(screen.getByRole("button", { name: "Claim" }));
    expect(
      screen.getByText(
        "It goes on the schedule once it's approved, right away if whoever posted it can approve requests.",
      ),
    ).toBeInTheDocument();
  });

  it("tells a claimant a call-off's open shift goes for approval", async () => {
    const user = userEvent.setup();
    renderBoard({ openPickups: [makeRequest({ parentRequestId: "calloff-1" })] });

    await user.click(screen.getByRole("button", { name: "Claim" }));
    expect(screen.getByText("It's sent for approval.")).toBeInTheDocument();
  });

  it("tells an approver their claim goes straight on the schedule", async () => {
    const user = userEvent.setup();
    renderBoard({ openPickups: [makeRequest()], canApprove: true });

    await user.click(screen.getByRole("button", { name: "Claim" }));
    expect(
      screen.getByText("You can approve requests, so it goes on the schedule right away."),
    ).toBeInTheDocument();
  });

  it("never promises right away while a Gridmaster impersonates", async () => {
    const user = userEvent.setup();
    renderBoard({ openPickups: [makeRequest()], canApprove: true, isImpersonating: true });

    await user.click(screen.getByRole("button", { name: "Claim" }));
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

    await user.click(screen.getByRole("tab", { name: /my requests/i }));
    expect(
      screen
        .getAllByRole("button")
        .map((button) => button.textContent)
        .filter((label) => label === "Accept" || label === "Decline"),
    ).toEqual(["Decline", "Accept"]);
    await user.click(screen.getByRole("button", { name: "Accept" }));
    await confirmDialogAction(user, "Accept");
    await user.click(screen.getByRole("button", { name: "Decline" }));
    expect(
      screen.getByText("The request closes and the requester keeps their shift."),
    ).toBeInTheDocument();
    await confirmDialogAction(user, "Decline");

    expect(onRespond).toHaveBeenNthCalledWith(1, "swap-1", true);
    expect(onRespond).toHaveBeenNthCalledWith(2, "swap-1", false);
  });

  it("lets approvers approve or reject pending requests with a note", async () => {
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

    await user.click(screen.getByRole("tab", { name: /to approve/i }));
    expect(
      screen
        .getAllByRole("button")
        .map((button) => button.textContent)
        .filter((label) => label === "Approve" || label === "Reject"),
    ).toEqual(["Reject", "Approve"]);
    // The one note field serves both decisions: typed once, it rides along
    // with whichever button is pressed, and clears after the decision lands.
    await user.type(
      screen.getByPlaceholderText(/^Note to .*\? \(Optional\)$/),
      "Thanks for asking",
    );
    await user.click(screen.getByRole("button", { name: "Approve" }));
    await confirmDialogAction(user, "Approve");
    await user.type(
      screen.getByPlaceholderText(/^Note to .*\? \(Optional\)$/),
      "Need more coverage",
    );
    await user.click(screen.getByRole("button", { name: "Reject" }));
    await confirmDialogAction(user, "Reject");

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
      await user.click(screen.getByRole("tab", { name: /to approve/i }));
      await user.click(screen.getByRole("button", { name: "Approve" }));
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
        },
      ]);
      const { user, onResolve } = await openApprove();

      expect(fetchShiftRequestWorkLimits).toHaveBeenCalledWith("approve-2", "org-1");
      expect(screen.getByRole("note")).toHaveTextContent(
        "Approving gives Bob Jones 6 days in a row, Sat, Apr 11 to Thu, Apr 16.",
      );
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

  it("shows open requests in the approval queue for approvers", async () => {
    const user = userEvent.setup();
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

    await user.click(screen.getByRole("tab", { name: /to approve/i }));

    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.getByText("Swap request")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("leaves a manager's own requests out of To approve: they're in My requests", async () => {
    const user = userEvent.setup();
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
    });
    const teammates = makeRequest({ id: "teammates", status: "pending_approval" });

    renderBoard({
      approvalQueue: [own, asked, teammates],
      canApprove: true,
      currentEmpId: "manager-1",
    });

    await user.click(screen.getByRole("tab", { name: /to approve/i }));

    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.queryByText("Max Manager")).not.toBeInTheDocument();
    expect(screen.queryByText("Cara Lee")).not.toBeInTheDocument();
  });

  it("shows the full request queue for schedule editors without approval permission", async () => {
    const user = userEvent.setup();
    const request = makeRequest({
      id: "swap-open-2",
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
      canApprove: false,
      canViewAllRequests: true,
      currentEmpId: "editor-1",
    });

    await user.click(screen.getByRole("tab", { name: /all requests/i }));

    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.getByText("Swap request")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("tells someone with no requests how to start one", async () => {
    const user = userEvent.setup();
    renderBoard({ currentEmpId: "emp-2" });

    await user.click(screen.getByRole("tab", { name: /my requests/i }));

    expect(screen.getByText("No requests yet")).toBeInTheDocument();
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
          resolvedAt: "2026-04-15T09:00:00.000Z",
        }),
      ],
      nextCursor: null,
      counts: { all: 1, approved: 0, rejected: 1, cancelled: 0, expired: 0 },
      monthCounts: { "2026-04": 1 },
    });
    renderBoard({ currentEmpId: "emp-2" });

    await user.click(screen.getByRole("tab", { name: /history/i }));

    const row = await screen.findByRole("button", { name: /Call-off · Rejected/ });
    expect(screen.getByRole("heading", { name: "April 2026" })).toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 1")).toBeInTheDocument();
    expect(screen.getByText("That's everything for these filters.")).toBeInTheDocument();
    expect(screen.queryByText("Manager note: We're short that day")).not.toBeInTheDocument();

    await user.click(row);

    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Manager note: We're short that day")).toBeInTheDocument();
    // Only a reviewer can look up other people; the server scopes staff.
    expect(screen.queryByRole("button", { name: "Staff" })).not.toBeInTheDocument();
    expect(fetchShiftRequestHistory).toHaveBeenLastCalledWith(
      "org-1",
      expect.any(Map),
      { timeZone: expect.any(String) },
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
    await user.click(await screen.findByRole("button", { name: /^Rejected/ }));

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

  it("lets a requester cancel their own open request", async () => {
    const user = userEvent.setup();
    const request = makeRequest({
      id: "mine-1",
      requesterEmpId: "emp-2",
    });
    const { onCancel } = renderBoard({
      myRequests: [request],
      currentEmpId: "emp-2",
    });

    await user.click(screen.getByRole("tab", { name: /my requests/i }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await confirmDialogAction(user, "Cancel request");

    expect(onCancel).toHaveBeenCalledWith("mine-1", "emp-2", undefined);
  });

  it("groups the approval queue by what each request waits on", async () => {
    const user = userEvent.setup();
    const calloff = makeRequest({ id: "co-1", type: "calloff", status: "pending_approval" });
    const pickup = makeRequest({ id: "pu-1", type: "pickup", status: "open" });
    const swap = makeRequest({
      id: "sw-1",
      type: "swap",
      status: "open",
      targetEmpId: "emp-9",
      targetName: "Bob Jones",
      targetShiftDate: "2026-04-17",
      targetAssignmentDefinitionIds: [2],
      targetShiftLabel: "Night",
    });

    renderBoard({ approvalQueue: [swap, pickup, calloff], canApprove: true, currentEmpId: "m-1" });
    await user.click(screen.getByRole("tab", { name: /to approve/i }));

    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Pending approval1", "Pickups1", "Waiting on a teammate1"]);
    const swapColumn = screen.getByRole("region", { name: /waiting on a teammate/i });
    expect(swapColumn).toHaveTextContent("Waiting for Bob to respond");
    expect(swapColumn).toHaveTextContent("Cancel request");
    expect(screen.getByRole("region", { name: /pending approval/i })).toHaveTextContent("Approve");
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

    await user.click(screen.getByRole("tab", { name: /to approve/i }));
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    // The note goes to both people; it is optional and travels with the cancel.
    await user.type(
      screen.getByLabelText("Note to Alice and Bob? (Optional)"),
      "Covered another way",
    );
    await user.click(screen.getByRole("button", { name: "Cancel request" }));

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

  it("opens on My requests with the request from a shift marked", () => {
    const shown = makeRequest({ id: "mine-1", requesterEmpId: "emp-2" });
    const other = makeRequest({ id: "mine-2", requesterEmpId: "emp-2" });
    renderBoard({
      myRequests: [shown, other],
      openPickups: [makeRequest({ id: "open-1" })],
      currentEmpId: "emp-2",
      focusRequestId: "mine-1",
    });

    expect(screen.getByRole("tab", { name: /my requests/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const marked = document.querySelectorAll('[aria-current="true"]');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveAttribute("data-request-id", "mine-1");
  });
});
