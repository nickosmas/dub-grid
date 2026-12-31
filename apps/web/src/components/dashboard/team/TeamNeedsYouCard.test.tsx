import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ShiftRequest } from "@/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  resolvePeopleProfileChangeRequest,
  type ProfileChangeRequest,
} from "@/features/account/client";
import TeamNeedsYouCard from "./TeamNeedsYouCard";

vi.mock("@/features/account/client", () => ({
  cancelOwnProfileChangeRequest: vi.fn(),
  requireCredentialAssurance: vi.fn(),
  resolvePeopleProfileChangeRequest: vi.fn(async () => ({ success: true })),
}));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: vi.fn(), dialog: null }),
}));

vi.mock("@/components/shift-requests/approval-draft-warning", () => ({
  ApprovalDraftWarning: () => null,
  hasApprovalWarning: () => false,
  NO_APPROVAL_WARNING: { drafts: [], workLimits: [] },
  loadApprovalDraftWarning: async () => ({ drafts: [], workLimits: [] }),
}));

const swap = {
  id: "req-1",
  type: "swap",
  status: "pending_approval",
  requesterEmpId: "emp-1",
  requesterName: "Jennifer Davis",
  requesterShiftDate: "2026-12-22",
  targetEmpId: "emp-2",
  targetName: "Martha Harris",
  targetShiftDate: "2026-12-24",
} as unknown as ShiftRequest;

function renderCard(
  onResolve: (id: string, approved: boolean, note?: string) => Promise<boolean>,
  { request = swap, currentEmpId = null as string | null } = {},
) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TeamNeedsYouCard
        requests={[request]}
        draftTotal={0}
        orgId="org-1"
        currentEmpId={currentEmpId}
        requestMetaOf={() => "Fri, Dec 18 · Day Shift"}
        personOf={(id) => ({ id })}
        onResolve={onResolve}
      />
    </QueryClientProvider>,
  );
}

const nameChange = {
  id: "people-1",
  type: "profile_update",
  status: "pending",
  requesterUserId: "priya",
  requesterEmployeeId: "emp-9",
  requesterName: "Priya Nair",
  requestedChanges: { lastName: "Raman" },
  currentValues: { firstName: "Priya", lastName: "Nair" },
  requestNote: "",
  createdAt: "2025-12-26T18:00:00Z",
} as unknown as ProfileChangeRequest;

function renderPeople(peopleRequests: ProfileChangeRequest[]) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TeamNeedsYouCard
        requests={[]}
        peopleRequests={peopleRequests}
        timeZone="America/Los_Angeles"
        draftTotal={0}
        orgId="org-1"
        currentEmpId={null}
        requestMetaOf={() => ""}
        personOf={(id) => ({ id })}
      />
    </QueryClientProvider>,
  );
}

describe("account requests in Needs you", () => {
  it("answers a name change with an optional note", async () => {
    renderPeople([nameChange]);
    expect(screen.getByText("Change name to Priya Raman · Asked Dec 26, 2025")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Approve Priya Nair/ }));
    fireEvent.change(screen.getByLabelText("Note to Priya (optional)"), {
      target: { value: "Congratulations" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(resolvePeopleProfileChangeRequest).toHaveBeenCalledWith({
        orgId: "org-1",
        requestId: "people-1",
        action: "approve",
        resolverNote: "Congratulations",
      }),
    );
  });

  it.each([
    ["an account deletion", { type: "account_deletion" as const, requestedChanges: {} }],
    ["a new certification", { requestedChanges: { certificationId: 3 } }],
  ])("sends %s to its page to be read first", (_what, change) => {
    renderPeople([{ ...nameChange, ...change }]);
    expect(screen.queryByRole("button", { name: /Approve|Decline/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Review Priya Nair's request" })).toHaveAttribute(
      "href",
      "/people?section=requests&requestId=people-1",
    );
  });
});

describe("TeamNeedsYouCard", () => {
  it("sends the optional note with the decision", async () => {
    const onResolve = vi.fn(async () => true);
    renderCard(onResolve);
    fireEvent.click(screen.getByRole("button", { name: /^Decline / }));
    const note = await screen.findByLabelText("Note to Jennifer and Martha (optional)");
    fireEvent.change(note, { target: { value: "  We're short that day  " } });
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() =>
      expect(onResolve).toHaveBeenCalledWith("req-1", false, "We're short that day"),
    );
  });

  it("sends no note when none was typed", async () => {
    const onResolve = vi.fn(async () => true);
    renderCard(onResolve);
    fireEvent.click(screen.getByRole("button", { name: /^Approve / }));
    await screen.findByLabelText("Note to Jennifer and Martha (optional)");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(onResolve).toHaveBeenCalledWith("req-1", true, undefined));
  });

  it("keeps the note when the answer fails", async () => {
    const onResolve = vi.fn(async () => false);
    renderCard(onResolve);
    fireEvent.click(screen.getByRole("button", { name: /^Decline / }));
    const note = await screen.findByLabelText("Note to Jennifer and Martha (optional)");
    fireEvent.change(note, { target: { value: "We're short that day" } });
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(onResolve).toHaveBeenCalled());
    expect(screen.getByLabelText("Note to Jennifer and Martha (optional)")).toHaveValue(
      "We're short that day",
    );
  });

  it("lets a manager who accepted approve it, never decline it", () => {
    renderCard(async () => true, { currentEmpId: "emp-2" });
    expect(
      screen.getByRole("button", { name: "Approve Swap · Jennifer Davis and you" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Decline / })).not.toBeInTheDocument();
  });

  it("names whoever claimed a called-off shift, and writes the note to them", async () => {
    const claim = { ...swap, type: "pickup", parentRequestId: "call-off" } as ShiftRequest;
    renderCard(async () => true, { request: claim, currentEmpId: "emp-1" });
    fireEvent.click(screen.getByRole("button", { name: "Decline Pickup · Martha Harris" }));
    expect(await screen.findByLabelText("Note to Martha (optional)")).toBeInTheDocument();
  });
});
