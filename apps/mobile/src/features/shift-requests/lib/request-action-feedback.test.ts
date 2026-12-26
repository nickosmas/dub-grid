import { describe, expect, it } from "vitest";
import {
  getMobileRequestActionFeedback,
  getMobileRequestActionSuccessToast,
  type MobileRequestActionSubject,
} from "./request-action-feedback";

describe("getMobileRequestActionFeedback", () => {
  it("says a claim or an accepted request changes the schedule right away where approval isn't required", () => {
    const message = (body: { action: string; accept?: boolean }) =>
      getMobileRequestActionFeedback({ requestId: "r1", body, approvalRequired: false }).message;
    expect(message({ action: "claim" })).toContain("goes on your schedule right away");
    expect(message({ action: "respond", accept: true })).toContain(
      "goes on the schedule right away",
    );
    expect(
      getMobileRequestActionSuccessToast(
        { action: "claim" },
        { autoApproved: false, waitingBecause: "work_limits" },
      ).message,
    ).toBe("It takes you past 5 days or 40 hours of work, so a manager decides next.");
  });

  it("promises a queue to a member and the schedule to an approver", () => {
    const body = { action: "claim" };
    const calloffPickup = {
      type: "pickup" as const,
      status: "open" as const,
      targetEmpId: null,
      targetName: null,
      parentRequestId: "calloff-1",
    };
    expect(
      getMobileRequestActionFeedback({ requestId: "r1", body, request: calloffPickup }).message,
    ).toBe("It's sent for approval.");
    expect(
      getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "volunteer_open_shift" },
      }).message,
    ).toBe("It's sent for approval.");
    expect(
      getMobileRequestActionFeedback({ requestId: "r1", body, viewerCanApprove: true }).message,
    ).toBe("You can approve requests, so it goes on the schedule right away.");
    expect(
      getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "volunteer_open_shift" },
        viewerCanApprove: true,
      }).message,
    ).toBe("You can approve requests, so it goes on the schedule right away.");
  });

  it("allows for a poster who can approve an ordinary pickup", () => {
    const ordinaryPickup = {
      type: "pickup" as const,
      status: "open" as const,
      targetEmpId: null,
      targetName: null,
      parentRequestId: null,
    };
    const expected =
      "It goes on the schedule once it's approved, right away if whoever posted it can approve requests.";
    expect(
      getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "claim" },
        request: ordinaryPickup,
      }).message,
    ).toBe(expected);
    // Without the request in hand, the hedged sentence is the one that is always true.
    expect(
      getMobileRequestActionFeedback({ requestId: "r1", body: { action: "claim" } }).message,
    ).toBe(expected);
  });

  it("says a decline closes the request", () => {
    expect(
      getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "respond", accept: false },
      }).message,
    ).toBe("The request closes and the requester keeps their shift.");
  });

  it("cautions that the other person hasn't answered when a cancel goes over their head", () => {
    const feedback = getMobileRequestActionFeedback({
      requestId: "r1",
      body: { action: "cancel" },
      request: {
        type: "swap",
        status: "open",
        targetEmpId: "emp-2",
        targetName: "Laura Marshall",
      },
    });

    expect(feedback.message).toBe(
      "The other person hasn't responded to this swap yet. Canceling withdraws it for both people and the schedule stays as it is.",
    );
  });

  it("offers Keep request beside every cancel, never two buttons that say cancel", () => {
    const cancel = getMobileRequestActionFeedback({ requestId: "r1", body: { action: "cancel" } });
    expect(cancel).toMatchObject({ confirmLabel: "Cancel request", dismissLabel: "Keep request" });
    expect(
      getMobileRequestActionFeedback({ requestId: "r1", body: { action: "claim" } }).dismissLabel,
    ).toBeUndefined();
  });

  it("names the teammate who already said yes when a request is withdrawn", () => {
    const cancel = (request: Partial<MobileRequestActionSubject>) =>
      getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "cancel" },
        request: {
          type: "swap",
          status: "pending_approval",
          targetEmpId: "emp-2",
          targetName: "Laura Marshall",
          targetState: { kind: "worked" },
          ...request,
        },
      }).message;

    expect(cancel({})).toBe(
      "Laura already accepted. Canceling withdraws it for both of you, and the schedule stays as it is.",
    );
    expect(cancel({ type: "pickup", targetState: null })).toBe(
      "Laura already claimed it. Canceling withdraws it for both of you, and the schedule stays as it is.",
    );
    expect(cancel({ type: "calloff", targetEmpId: null, targetName: null })).toBe(
      "Your manager won't see it, and the schedule stays as it is.",
    );
    expect(cancel({ type: "pickup", status: "open", targetEmpId: null, targetName: null })).toBe(
      "Nobody will be able to claim it, and the schedule stays as it is.",
    );
  });

  it("says approving a call-off takes the person off the shift and opens it", () => {
    expect(
      getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "resolve", approved: true },
        request: {
          type: "calloff",
          status: "pending_approval",
          targetEmpId: null,
          targetName: null,
          requesterName: "Jane Morgan",
        },
      }).message,
    ).toBe("Jane will come off the shift, and it will open for someone else.");
  });

  it("says declining a claim opens the shift again, and leaves a cover's words alone", () => {
    const reject = (request: Partial<MobileRequestActionSubject>) =>
      getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "resolve", approved: false },
        request: {
          type: "pickup",
          status: "pending_approval",
          targetEmpId: "emp-2",
          targetName: "Laura Marshall",
          ...request,
        },
      });

    expect(reject({})).toMatchObject({
      confirmLabel: "Decline",
      title: "Decline claim?",
      message: "The shift will open again for someone else.",
    });
    expect(reject({ absenceTypeId: 1, targetState: { kind: "absence" } })).toMatchObject({
      title: "Decline request?",
      message: "The original schedule will stay in place.",
    });
  });

  describe("approving over unpublished changes", () => {
    const approve = { action: "resolve", approved: true };
    const pickup = {
      type: "pickup" as const,
      status: "pending_approval" as const,
      requesterEmpId: "emp-1",
      requesterName: "Laura Marshall",
      targetEmpId: "emp-2",
      targetName: "Jane Morgan",
    };

    it("names each person's changed days before approving", () => {
      const feedback = getMobileRequestActionFeedback({
        requestId: "r1",
        body: approve,
        request: { ...pickup, draftCells: [{ empId: "emp-2", date: "2026-10-28" }] },
      });

      expect(feedback.warning).toEqual([
        "Jane Morgan has unpublished changes on Wed, Oct 28.",
        "Approving publishes this request now and replaces them.",
      ]);
    });

    it("still warns when the check failed", () => {
      const feedback = getMobileRequestActionFeedback({
        requestId: "r1",
        body: approve,
        request: { ...pickup, draftCells: null },
      });

      expect(feedback.warning?.[0]).toBe(
        "These days couldn't be checked for unpublished changes or notes. Approving publishes this request now and replaces any there are.",
      );
    });

    it("says nothing when nothing would be replaced, or nothing was checked", () => {
      for (const request of [{ ...pickup, draftCells: [] }, pickup]) {
        expect(
          getMobileRequestActionFeedback({ requestId: "r1", body: approve, request }).warning,
        ).toEqual([]);
      }
    });

    it("names who the approval leaves past a work limit, apart from the changed days (60c)", () => {
      const feedback = getMobileRequestActionFeedback({
        requestId: "r1",
        body: approve,
        request: {
          ...pickup,
          draftCells: [],
          workLimits: [
            {
              employeeId: "emp-2",
              name: "Jane Morgan",
              breaks: [{ limit: "row", days: 6, start: "2026-11-24", end: "2026-11-29" }],
              days: [],
            },
          ],
        },
      });

      expect(feedback.warning).toEqual([]);
      expect(feedback.workLimits?.map((person) => person.name)).toEqual(["Jane Morgan"]);
    });

    it("says you when the approval puts the viewer over a work limit", () => {
      const feedback = getMobileRequestActionFeedback({
        requestId: "r1",
        body: approve,
        viewerEmpId: "emp-2",
        request: {
          ...pickup,
          draftCells: [],
          workLimits: [
            {
              employeeId: "emp-2",
              name: "Jane Morgan",
              breaks: [{ limit: "row", days: 6, start: "2026-11-24", end: "2026-11-29" }],
              days: [],
            },
          ],
        },
      });

      expect(feedback.workLimits?.map((person) => person.name)).toEqual(["You"]);
    });

    it("never warns on a rejection", () => {
      const feedback = getMobileRequestActionFeedback({
        requestId: "r1",
        body: { action: "resolve", approved: false },
        request: { ...pickup, draftCells: [{ empId: "emp-2", date: "2026-10-28" }] },
      });

      expect(feedback.warning).toBeUndefined();
    });
  });
});

describe("getMobileRequestActionSuccessToast", () => {
  it("keeps the pending copy unless the server settled the request", () => {
    expect(getMobileRequestActionSuccessToast({ action: "claim" })).toEqual({
      title: "Claim request sent",
      message: "Your shift is pending approval.",
    });
    expect(getMobileRequestActionSuccessToast({ action: "claim" }, { autoApproved: true })).toEqual(
      { title: "Shift is yours", message: "The claim was approved and is on the schedule." },
    );
  });

  it("says what a decision did, by the kind of request", () => {
    const approve = { action: "resolve", approved: true };
    const reject = { action: "resolve", approved: false };
    expect(getMobileRequestActionSuccessToast(approve, undefined, "calloff")).toEqual({
      title: "Call-off approved",
      message: "They're off the shift, and it's open for someone else.",
    });
    expect(getMobileRequestActionSuccessToast(approve, undefined, "swap").title).toBe(
      "Request approved",
    );
    expect(getMobileRequestActionSuccessToast(reject, undefined, "pickup", true)).toEqual({
      title: "Claim declined",
      message: "The shift is open again.",
    });
    expect(getMobileRequestActionSuccessToast(reject, undefined, "swap")).toEqual({
      title: "Request declined",
      message: "The schedule stays as it was.",
    });
  });

  it("names the answered request's real type", () => {
    const accept = { action: "respond", accept: true };
    const decline = { action: "respond", accept: false };
    expect(getMobileRequestActionSuccessToast(accept, { autoApproved: true }, "swap")).toEqual({
      title: "Swap approved",
      message: "Both schedules are updated.",
    });
    expect(getMobileRequestActionSuccessToast(accept, { autoApproved: true }, "pickup")).toEqual({
      title: "Pickup approved",
      message: "The shift is on your schedule.",
    });
    expect(getMobileRequestActionSuccessToast(accept, { autoApproved: true })).toEqual({
      title: "Request approved",
      message: "The schedule is updated.",
    });
    expect(getMobileRequestActionSuccessToast(decline, undefined, "pickup")).toEqual({
      title: "Pickup declined",
      message: "They'll see your answer.",
    });
    expect(getMobileRequestActionSuccessToast(decline, undefined, "swap").title).toBe(
      "Swap declined",
    );
    expect(getMobileRequestActionSuccessToast(decline).title).toBe("Request declined");
  });
});
