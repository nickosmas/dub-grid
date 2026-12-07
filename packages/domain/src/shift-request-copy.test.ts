import { describe, expect, it } from "vitest";
import {
  describeAwaitingRecipient,
  describeClaimApproval,
  describeShiftRequestDeclined,
  describeCancelAwaitingRecipientCaution,
  groupManagerQueue,
  isAwaitingRecipient,
  describeShiftRequest,
  shiftRequestViewerName,
  describeShiftRequestWaitingOn,
  describeShiftRequestNoteRecipients,
  describeShiftRequestPill,
  describeShiftRequestSubmitted,
} from "./shift-request-copy";

const swap = {
  type: "swap" as const,
  requesterEmpId: "emp-1",
  requesterName: "Laura Marshall",
  targetEmpId: "emp-2",
  targetName: "Jane Morgan",
};

describe("describeShiftRequest", () => {
  it("names who asked whom on a swap seen by a third person", () => {
    expect(describeShiftRequest(swap, "emp-9")).toEqual({
      title: "Laura Marshall",
      subtitle: "Asked Jane Morgan to swap shifts",
      requesterShiftLabel: "Laura Marshall's shift",
      targetShiftLabel: "Jane Morgan's shift",
    });
  });

  it("says you when the viewer is the target", () => {
    expect(describeShiftRequest(swap, "emp-2")).toMatchObject({
      title: "Laura Marshall",
      subtitle: "Asked you to swap shifts",
      targetShiftLabel: "Your shift",
    });
  });

  it("says You when the viewer made the request", () => {
    expect(describeShiftRequest(swap, "emp-1")).toMatchObject({
      title: "You",
      subtitle: "Asked Jane Morgan to swap shifts",
      requesterShiftLabel: "Your shift",
    });
  });

  it("tells picking up an open shift from offering one", () => {
    const volunteer = { ...swap, type: "pickup" as const, targetEmpId: null, targetName: null };
    expect(describeShiftRequest({ ...volunteer, status: "approved" }, "emp-1")).toMatchObject({
      title: "You",
      subtitle: "Picked up this open shift",
    });
    expect(describeShiftRequest({ ...volunteer, status: "pending_approval" }, null).subtitle).toBe(
      "Asked to pick up this open shift",
    );
    expect(describeShiftRequest({ ...volunteer, status: "open" }, null).subtitle).toBe(
      "Offered this shift for pickup",
    );
    expect(describeShiftRequest({ ...volunteer, status: "expired" }, null).subtitle).toBe(
      "Offered this shift for pickup",
    );
  });

  it("says who a waiting request waits on", () => {
    expect(describeShiftRequestWaitingOn({ ...swap, status: "open" })).toBe(
      "Waiting for Jane to respond",
    );
    expect(
      describeShiftRequestWaitingOn({
        ...swap,
        type: "pickup",
        status: "open",
        targetEmpId: null,
        targetName: null,
      }),
    ).toBe("Waiting for someone to pick it up");
    expect(describeShiftRequestWaitingOn({ ...swap, status: "pending_approval" })).toBe(
      "Waiting for a manager",
    );
  });

  it("names the reader on a request only when they are on it", () => {
    expect(shiftRequestViewerName(swap, "emp-1")).toBe(swap.requesterName);
    expect(shiftRequestViewerName(swap, "emp-2")).toBe("Jane Morgan");
    expect(shiftRequestViewerName(swap, "emp-9")).toBeNull();
  });

  it("describes pickups and time off", () => {
    expect(
      describeShiftRequest({ ...swap, type: "pickup", targetEmpId: null, targetName: null }, null),
    ).toMatchObject({ subtitle: "Offered this shift for pickup", targetShiftLabel: null });
    expect(describeShiftRequest({ ...swap, type: "pickup" }, "emp-2").subtitle).toBe(
      "Asked you to cover their shift",
    );
    expect(describeShiftRequest({ ...swap, type: "pickup" }, "emp-1").subtitle).toBe(
      "Asked Jane Morgan to cover your shift",
    );
    expect(describeShiftRequest({ ...swap, type: "calloff" }, null).subtitle).toBe(
      "Asked to call off this shift",
    );
  });

  it("says who claimed an open pickup", () => {
    const claimed = { ...swap, type: "pickup" as const, absenceTypeId: null };
    expect(describeShiftRequest(claimed, null).subtitle).toBe(
      "Offered this shift for pickup, and Jane Morgan claimed it",
    );
    expect(describeShiftRequest(claimed, "emp-2").subtitle).toBe(
      "Offered this shift for pickup, and you claimed it",
    );
    expect(describeShiftRequest({ ...claimed, absenceTypeId: 4 }, "emp-2").subtitle).toBe(
      "Asked you to cover their shift",
    );
  });

  it("describes the open shift a call-off leaves, before and after a claim", () => {
    const open = {
      ...swap,
      type: "pickup" as const,
      targetEmpId: null,
      targetName: null,
      absenceTypeId: null,
      parentRequestId: "calloff-1",
    };
    expect(describeShiftRequest(open, null).subtitle).toBe(
      "Called off this shift, so it's open for pickup",
    );
    expect(
      describeShiftRequest({ ...open, targetEmpId: "emp-2", targetName: "Jane Morgan" }, "emp-2")
        .subtitle,
    ).toBe("Called off this shift, and you claimed it");
  });

  it("keeps a trailing s possessive readable", () => {
    expect(
      describeShiftRequest({ ...swap, requesterName: "Thomas Andrews" }, null).requesterShiftLabel,
    ).toBe("Thomas Andrews' shift");
  });
});

describe("describeShiftRequestPill", () => {
  it("names the kind while open", () => {
    expect(describeShiftRequestPill("swap", "open")).toEqual({
      label: "Swap request",
      tone: "kind",
    });
    expect(describeShiftRequestPill("calloff", "open").label).toBe("Call-off request");
  });

  it("folds the status into the same pill once the request is not open", () => {
    expect(describeShiftRequestPill("swap", "pending_approval")).toEqual({
      label: "Swap · Pending approval",
      tone: "pending",
    });
    expect(describeShiftRequestPill("pickup", "approved")).toEqual({
      label: "Pickup · Approved",
      tone: "approved",
    });
    expect(describeShiftRequestPill("calloff", "rejected").tone).toBe("closed");
    expect(describeShiftRequestPill("swap", "expired").label).toBe("Swap · Expired");
  });
});

describe("describeShiftRequestNoteRecipients", () => {
  it("names both people on a swap and only the requester otherwise", () => {
    expect(describeShiftRequestNoteRecipients(swap)).toBe("Laura and Jane");
    expect(describeShiftRequestNoteRecipients({ ...swap, targetName: null })).toBe("Laura");
  });
});

describe("awaiting-recipient requests", () => {
  it("is an open request aimed at one person", () => {
    expect(isAwaitingRecipient({ type: "swap", status: "open", targetEmpId: "e2" })).toBe(true);
    expect(isAwaitingRecipient({ type: "pickup", status: "open", targetEmpId: "e2" })).toBe(true);
    expect(isAwaitingRecipient({ type: "pickup", status: "open", targetEmpId: null })).toBe(false);
    expect(
      isAwaitingRecipient({ type: "swap", status: "pending_approval", targetEmpId: "e2" }),
    ).toBe(false);
  });

  it("names the recipient by first name", () => {
    expect(describeAwaitingRecipient("Jane Morgan")).toBe("Waiting for Jane to respond");
    expect(
      describeCancelAwaitingRecipientCaution({ type: "swap", targetName: "Jane Morgan" }),
    ).toBe(
      "Jane hasn't responded to this swap yet. Cancelling withdraws it for both people and the schedule stays as it is.",
    );
    expect(describeCancelAwaitingRecipientCaution({ type: "pickup", targetName: null })).toMatch(
      /^The other person hasn't responded to this pickup yet/,
    );
  });
});

describe("groupManagerQueue", () => {
  it("splits the queue by what each request waits on and drops empty groups", () => {
    const groups = groupManagerQueue([
      { id: 1, type: "swap", status: "open", targetEmpId: "e2" },
      { id: 2, type: "pickup", status: "open", targetEmpId: null },
      { id: 3, type: "calloff", status: "pending_approval", targetEmpId: null },
      { id: 4, type: "swap", status: "pending_approval", targetEmpId: "e2" },
      { id: 5, type: "swap", status: "approved", targetEmpId: "e2" },
    ] as const);
    expect(
      groups.map((group) => [group.key, group.label, group.requests.map((r) => r.id)]),
    ).toEqual([
      ["pending_approval", "Pending approval", [3, 4]],
      ["pickups", "Pickups", [2]],
      ["awaiting_recipient", "Waiting on a teammate", [1]],
    ]);
    expect(groupManagerQueue([])).toEqual([]);
  });
});

describe("describeShiftRequestSubmitted", () => {
  it("keeps the pending copy when a manager still has to decide", () => {
    expect(
      describeShiftRequestSubmitted(
        { action: "created", type: "calloff", targeted: false },
        { autoApproved: false },
      ),
    ).toEqual({ title: "Request sent", message: "Call-off request sent." });
    expect(
      describeShiftRequestSubmitted(
        { action: "created", type: "pickup", targeted: false },
        { autoApproved: false },
      ).message,
    ).toBe("Your shift is posted for pickup.");
    expect(describeShiftRequestSubmitted({ action: "claimed" }, { autoApproved: false })).toEqual({
      title: "Claim request sent",
      message: "Your shift is pending approval.",
    });
    expect(
      describeShiftRequestSubmitted({ action: "accepted", type: "swap" }, { autoApproved: false }),
    ).toEqual({ title: "Request accepted", message: "Your response was sent." });
  });

  it("says the schedule already changed when an approver was party to it", () => {
    expect(
      describeShiftRequestSubmitted(
        { action: "created", type: "calloff", targeted: false },
        { autoApproved: true },
      ),
    ).toEqual({
      title: "Call-off approved",
      message: "Your absence is on the schedule.",
    });
    expect(describeShiftRequestSubmitted({ action: "claimed" }, { autoApproved: true })).toEqual({
      title: "Shift is yours",
      message: "The claim was approved and is on the schedule.",
    });
    expect(
      describeShiftRequestSubmitted({ action: "accepted", type: "swap" }, { autoApproved: true }),
    ).toEqual({ title: "Swap approved", message: "Both schedules are updated." });
    expect(
      describeShiftRequestSubmitted({ action: "accepted", type: "pickup" }, { autoApproved: true })
        .title,
    ).toBe("Pickup approved");
    expect(
      describeShiftRequestSubmitted({ action: "accepted", type: null }, { autoApproved: true }),
    ).toEqual({ title: "Request approved", message: "The schedule is updated." });
  });

  it("tells an approver the decision waits only on the recipient", () => {
    expect(
      describeShiftRequestSubmitted(
        { action: "created", type: "swap", targeted: true },
        { autoApproved: false, viewerCanApprove: true },
      ),
    ).toEqual({ title: "Swap request sent", message: "It's approved once they accept." });
    expect(
      describeShiftRequestSubmitted(
        { action: "created", type: "pickup", targeted: false },
        { autoApproved: false, viewerCanApprove: true },
      ),
    ).toEqual({
      title: "Shift posted for pickup",
      message: "A claim on it is approved right away.",
    });
  });
});

describe("describeShiftRequestDeclined", () => {
  it("names the kind of request that was declined", () => {
    expect(describeShiftRequestDeclined("swap").title).toBe("Swap declined");
    expect(describeShiftRequestDeclined("pickup").title).toBe("Pickup declined");
    expect(describeShiftRequestDeclined(null)).toEqual({
      title: "Request declined",
      message: "They'll see your answer.",
    });
  });
});

describe("describeClaimApproval", () => {
  it("promises right away only when the claimer can approve", () => {
    expect(describeClaimApproval({ viewerCanApprove: true, posterApprovalCounts: false })).toBe(
      "You can approve requests, so it goes on the schedule right away.",
    );
    expect(describeClaimApproval({ viewerCanApprove: false, posterApprovalCounts: false })).toBe(
      "It's sent for approval.",
    );
  });

  it("allows for a poster who can approve an ordinary pickup", () => {
    expect(describeClaimApproval({ viewerCanApprove: false, posterApprovalCounts: true })).toBe(
      "It goes on the schedule once it's approved, right away if whoever posted it can approve requests.",
    );
  });

  it("never promises right away while impersonating", () => {
    expect(
      describeClaimApproval({
        viewerCanApprove: true,
        posterApprovalCounts: true,
        impersonating: true,
      }),
    ).toBe("It's sent for approval.");
  });
});
