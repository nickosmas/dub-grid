import { describe, expect, it } from "vitest";
import {
  describeAcceptApproval,
  describeAwaitingRecipient,
  describeClaimApproval,
  describeShiftRequestDeclined,
  describeCancelAwaitingRecipientCaution,
  isAwaitingRecipient,
  describeOwnShiftRequest,
  describeShiftRequest,
  shiftRequestAsker,
  shiftRequestDecisions,
  shiftRequestViewerName,
  describeShiftRequestWaitingOn,
  canCancelShiftRequest,
  describeShiftRequestNoteRecipients,
  describeShiftRequestPill,
  describeShiftRequestSubmitted,
  type ShiftRequestCopyInput,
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

  it("never says claimed while the request still waits on the person it names", () => {
    const waiting = {
      ...swap,
      type: "pickup" as const,
      absenceTypeId: null,
      status: "open" as const,
    };
    expect(describeShiftRequest(waiting, null).subtitle).toBe(
      "Asked Jane Morgan to cover their shift",
    );
    expect(describeShiftRequest({ ...waiting, status: "pending_approval" }, null).subtitle).toBe(
      "Offered this shift for pickup, and Jane Morgan claimed it",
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
    const claimed = { ...open, targetEmpId: "emp-2", targetName: "Jane Morgan" };
    expect(describeShiftRequest(claimed, "emp-2")).toMatchObject({
      title: "You",
      subtitle: "Asked to pick up the shift Laura Marshall called off",
    });
    expect(describeShiftRequest(claimed, claimed.requesterEmpId)).toMatchObject({
      title: "Jane Morgan",
      subtitle: "Asked to pick up the shift you called off",
      requesterShiftLabel: "Open shift",
    });
    expect(describeShiftRequest({ ...claimed, status: "approved" }, null).subtitle).toBe(
      "Picked up the shift Laura Marshall called off",
    );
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
    expect(describeShiftRequestNoteRecipients(swap, null)).toBe("Laura and Jane");
    expect(describeShiftRequestNoteRecipients(swap, "manager-1")).toBe("Laura and Jane");
    expect(describeShiftRequestNoteRecipients({ ...swap, targetName: null }, null)).toBe("Laura");
  });

  it("never names the manager writing the note", () => {
    expect(describeShiftRequestNoteRecipients(swap, swap.targetEmpId)).toBe("Laura");
    expect(describeShiftRequestNoteRecipients(swap, swap.requesterEmpId)).toBe("Jane");
  });
});

describe("a claim on a called-off shift", () => {
  const claim = { ...swap, type: "pickup" as const, parentRequestId: "call-off" };

  it("belongs to whoever claimed it, not whoever called off", () => {
    expect(shiftRequestAsker(claim)).toEqual({ employeeId: "emp-2", name: "Jane Morgan" });
    expect(shiftRequestAsker(swap)).toEqual({ employeeId: "emp-1", name: "Laura Marshall" });
    expect(shiftRequestAsker({ ...claim, targetEmpId: null, targetName: null }).employeeId).toBe(
      "emp-1",
    );
  });

  it("sends a manager's note only to the claimer", () => {
    expect(describeShiftRequestNoteRecipients(claim, "emp-9")).toBe("Jane");
  });
});

describe("shiftRequestDecisions", () => {
  const waiting = { ...swap, status: "pending_approval" as const };
  const manager = (employeeId: string | null) => ({ employeeId, canApprove: true });

  it("gives a manager both answers on someone else's request", () => {
    expect(shiftRequestDecisions(waiting, manager("emp-9"))).toEqual({
      approve: true,
      decline: true,
    });
    expect(shiftRequestDecisions(waiting, manager(null))).toEqual({ approve: true, decline: true });
  });

  it("gives nobody an answer to their own", () => {
    expect(shiftRequestDecisions(waiting, manager("emp-1"))).toEqual({
      approve: false,
      decline: false,
    });
  });

  it("holds a manager who accepted to their yes", () => {
    expect(shiftRequestDecisions(waiting, manager("emp-2"))).toEqual({
      approve: true,
      decline: false,
    });
  });

  it("lets a manager who called off decide a claim on that shift", () => {
    expect(
      shiftRequestDecisions({ ...waiting, parentRequestId: "call-off" }, manager("emp-1")),
    ).toEqual({ approve: true, decline: true });
  });

  it("gives no answers to staff, or before the teammate has answered", () => {
    const none = { approve: false, decline: false };
    expect(shiftRequestDecisions(waiting, { employeeId: "emp-9", canApprove: false })).toEqual(
      none,
    );
    expect(shiftRequestDecisions({ ...waiting, status: "open" }, manager("emp-9"))).toEqual(none);
  });
});

describe("canCancelShiftRequest", () => {
  const waiting = { ...swap, status: "open" as const };
  const pending = { ...swap, status: "pending_approval" as const };
  const viewer = (employeeId: string | null, canApprove: boolean) => ({ employeeId, canApprove });

  it("lets whoever asked withdraw it until it is decided", () => {
    expect(canCancelShiftRequest(waiting, viewer(swap.requesterEmpId, false))).toBe(true);
    expect(canCancelShiftRequest(pending, viewer(swap.requesterEmpId, true))).toBe(true);
    expect(
      canCancelShiftRequest({ ...swap, status: "approved" }, viewer(swap.requesterEmpId, true)),
    ).toBe(false);
  });

  it("lets a manager withdraw one a teammate hasn't answered", () => {
    expect(canCancelShiftRequest(waiting, viewer("manager-1", true))).toBe(true);
    expect(canCancelShiftRequest(waiting, viewer(null, true))).toBe(true);
    expect(canCancelShiftRequest(pending, viewer("manager-1", true))).toBe(false);
    expect(canCancelShiftRequest(waiting, viewer("emp-9", false))).toBe(false);
  });

  it("leaves the person asked to answer it, a manager included", () => {
    expect(canCancelShiftRequest(waiting, viewer(swap.targetEmpId, true))).toBe(false);
    expect(canCancelShiftRequest(waiting, viewer(swap.targetEmpId, false))).toBe(false);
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
    ).toBe("Jane hasn't answered this swap yet. The schedule stays as it is.");
    expect(describeCancelAwaitingRecipientCaution({ type: "pickup", targetName: null })).toMatch(
      /^The other person hasn't answered this pickup yet/,
    );
  });
});

describe("describeShiftRequestSubmitted", () => {
  it("keeps the pending copy when a manager still has to decide", () => {
    expect(
      describeShiftRequestSubmitted(
        { action: "created", type: "calloff", targeted: false },
        { autoApproved: false },
      ),
    ).toEqual({ title: "Call-off request sent", message: "A manager decides next." });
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
    ).toEqual({ title: "Request accepted", message: "A manager decides next." });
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
      "It goes on the schedule right away.",
    );
    expect(describeClaimApproval({ viewerCanApprove: false, posterApprovalCounts: false })).toBe(
      "It's sent for approval.",
    );
  });

  it("allows for a poster who can approve an ordinary pickup", () => {
    expect(describeClaimApproval({ viewerCanApprove: false, posterApprovalCounts: true })).toBe(
      "It goes on the schedule once it's approved.",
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

describe("describeOwnShiftRequest", () => {
  const base = {
    type: "pickup" as const,
    status: "open" as const,
    requesterEmpId: "me",
    requesterName: "Jane Morgan",
    targetEmpId: null,
    targetName: null,
  };
  const owen = { targetEmpId: "emp-owen", targetName: "Owen Lee" };
  const own = (overrides: Partial<ShiftRequestCopyInput>, absence?: string) =>
    describeOwnShiftRequest({ ...base, ...overrides }, "me", absence);

  it("leads with what the reader asked and names only the other person", () => {
    expect(own({})).toBe("Pickup");
    expect(own(owen)).toBe("Pickup by Owen Lee");
    expect(own({ ...owen, type: "swap" })).toBe("Swap with Owen Lee");
    expect(own({ type: "calloff" })).toBe("Call-off");
    expect(own({ type: "calloff" }, "Sick")).toBe("Sick call-off");
  });

  it("tells an open shift the reader asked for from a shift they offered", () => {
    expect(own({ status: "pending_approval" })).toBe("Open shift pickup");
    // Once canceled or expired, only the recorded mark tells them apart.
    expect(own({ status: "expired", volunteered: true })).toBe("Open shift pickup");
    expect(own({ status: "expired", volunteered: false })).toBe("Pickup");
  });

  it("names who asked when the reader is the one who took it", () => {
    const asked = {
      requesterEmpId: "emp-owen",
      requesterName: "Owen Lee",
      targetEmpId: "me",
      targetName: "Jane Morgan",
      status: "pending_approval" as const,
    };
    expect(own(asked)).toBe("Pickup from Owen Lee");
    expect(own({ ...asked, type: "swap" })).toBe("Swap with Owen Lee");
    expect(own({ ...asked, parentRequestId: "calloff" })).toBe("Open shift pickup");
  });
});

describe("where approval isn't required", () => {
  const free = { viewerCanApprove: false, approvalRequired: false };

  it("says claiming and accepting change the schedule right away, and when they don't", () => {
    expect(describeClaimApproval({ ...free, posterApprovalCounts: true })).toBe(
      "It goes on your schedule right away, unless a manager needs to approve it.",
    );
    expect(describeAcceptApproval(free)).toBe(
      "It goes on the schedule right away, unless a manager needs to approve it.",
    );
    expect(describeAcceptApproval({ ...free, impersonating: true })).toBe(
      "If approval is needed, a manager decides next.",
    );
    expect(describeAcceptApproval({ viewerCanApprove: false })).toBe(
      "If approval is needed, a manager decides next.",
    );
  });

  it("says why a claim or an answer still waits", () => {
    const waits = { autoApproved: false, waitingBecause: "work_limits" as const };
    expect(describeShiftRequestSubmitted({ action: "claimed" }, waits).message).toBe(
      "It takes you past 5 days or 40 hours of work, so a manager decides next.",
    );
    expect(describeShiftRequestSubmitted({ action: "accepted", type: "swap" }, waits).message).toBe(
      "It takes one of you past 5 days or 40 hours of work, so a manager decides next.",
    );
  });
});
