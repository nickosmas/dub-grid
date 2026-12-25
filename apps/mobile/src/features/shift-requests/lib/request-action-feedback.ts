import {
  describeApprovalDraftWarning,
  describeClaimApproval,
  describeShiftRequestBackOut,
  describeShiftRequestDeclined,
  describeShiftRequestSubmitted,
  isAwaitingRecipient,
  SHIFT_REQUEST_DECLINE_MESSAGE,
  type ShiftRequestDraftCell,
} from "@dubgrid/domain";
import type { NamedRequestWorkLimitPerson } from "@dubgrid/schedule-core";

export type MobileRequestActionBody = {
  action: string;
  accept?: boolean;
  approved?: boolean;
};

/** What the cancel confirmation needs to know about the request itself. */
export type MobileRequestActionSubject = {
  type: "pickup" | "swap" | "calloff";
  status: "open" | "pending_approval" | "approved" | "rejected" | "cancelled" | "expired";
  targetEmpId: string | null;
  targetName: string | null;
  requesterEmpId?: string;
  requesterName?: string;
  requesterShiftDate?: string;
  /** Set on the open pickup a call-off leaves behind. */
  parentRequestId?: string | null;
  absenceTypeId?: number | null;
  /** The teammate's side of a swap or a cover; a claim has none. */
  targetState?: unknown;
  /** Absent when not checked; null when the check failed. */
  draftCells?: ShiftRequestDraftCell[] | null;
  /** Who approving would put over a work limit (60c); absent or null warns about nothing. */
  workLimits?: NamedRequestWorkLimitPerson[] | null;
};

/**
 * Someone's claim on a shift offered to everyone. Declining it closes only the
 * claim: the shift opens again for another person.
 */
export function isShiftClaim(request: MobileRequestActionSubject | null | undefined): boolean {
  return (
    request?.type === "pickup" &&
    request.targetEmpId != null &&
    request.targetState == null &&
    request.absenceTypeId == null
  );
}

export type MobileRequestActionFeedback = {
  confirmLabel: string;
  /** The way back out, when "Cancel" would read as the action itself. */
  dismissLabel?: string;
  confirmStyle?: "default" | "destructive";
  key: string;
  /** One to three sentences under the title: what confirming does. */
  message?: string;
  title: string;
  /** What approving would replace: shown before an approval, never after. */
  warning?: string[];
  /** Who approving leaves past a work limit; the viewer is "You". */
  workLimits?: NamedRequestWorkLimitPerson[];
};

function approvalWarning(request: MobileRequestActionSubject | undefined): string[] {
  if (!request?.requesterEmpId || request.draftCells === undefined) return [];
  return describeApprovalDraftWarning(
    {
      requesterEmpId: request.requesterEmpId,
      requesterName: request.requesterName ?? "",
      targetEmpId: request.targetEmpId,
      targetName: request.targetName,
    },
    request.draftCells,
  );
}

function firstNameOf(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}

function backOutFacts(request: MobileRequestActionSubject | undefined) {
  return {
    type: request?.type ?? ("pickup" as const),
    requesterName: request?.requesterName ?? "your teammate",
    absenceTypeId: request?.absenceTypeId ?? null,
    parentRequestId: request?.parentRequestId ?? null,
  };
}

function cancelMessage(request: MobileRequestActionSubject | undefined): string {
  if (request && isAwaitingRecipient(request)) {
    return `The other person hasn't responded to this ${request.type === "swap" ? "swap" : "pickup"} yet. Canceling withdraws it for both people and the schedule stays as it is.`;
  }
  // Someone already said yes, so they lose it too.
  if (request?.status === "pending_approval" && request.targetEmpId != null) {
    const who = firstNameOf(request.targetName) ?? "Your teammate";
    return `${who} already ${isShiftClaim(request) ? "claimed it" : "accepted"}. Canceling withdraws it for both of you, and the schedule stays as it is.`;
  }
  return "It will no longer be available for review.";
}

export type MobileRequestActionSuccessToast = {
  message: string;
  title: string;
};

function getActionVariant(body: MobileRequestActionBody): string {
  if (body.action === "respond") {
    return body.accept === false ? "decline" : "accept";
  }

  if (body.action === "resolve") {
    return body.approved === false ? "reject" : "approve";
  }

  return body.action;
}

export function getMobileRequestActionKey(
  requestId: string,
  body: MobileRequestActionBody,
): string {
  return `${requestId}:${getActionVariant(body)}`;
}

export function getMobileRequestActionFeedback({
  requestId,
  body,
  request,
  viewerCanApprove = false,
  viewerEmpId = null,
}: {
  requestId: string;
  body: MobileRequestActionBody;
  request?: MobileRequestActionSubject;
  /** An approver's own claim is approved on the spot, so the confirm says so. */
  viewerCanApprove?: boolean;
  /** The viewer's own employee, who reads "you" in an approval's warning. */
  viewerEmpId?: string | null;
}): MobileRequestActionFeedback {
  const key = getMobileRequestActionKey(requestId, body);

  switch (getActionVariant(body)) {
    case "volunteer_open_shift":
      return {
        confirmLabel: "Claim",
        key,
        // The volunteer posts a coverage gap's request themselves.
        message: describeClaimApproval({ viewerCanApprove, posterApprovalCounts: false }),
        title: "Claim this shift?",
      };
    case "claim":
      return {
        confirmLabel: "Claim",
        key,
        message: describeClaimApproval({
          viewerCanApprove,
          posterApprovalCounts: request?.parentRequestId == null,
        }),
        title: "Claim this shift?",
      };
    case "accept":
      return {
        confirmLabel: "Accept",
        key,
        message: "If approval is needed, a manager decides next.",
        title: "Accept request?",
      };
    case "decline":
      return {
        confirmLabel: "Decline",
        key,
        message: SHIFT_REQUEST_DECLINE_MESSAGE,
        title: "Decline request?",
      };
    case "approve":
      return {
        confirmLabel: "Approve",
        key,
        message:
          request?.type === "calloff"
            ? `${firstNameOf(request.requesterName) ?? "They"} will come off the shift, and it will open for someone else.`
            : "It goes on the schedule right away.",
        title: "Approve request?",
        warning: approvalWarning(request),
        workLimits: (request?.workLimits ?? []).map((person) =>
          person.employeeId === viewerEmpId ? { ...person, name: "You" } : person,
        ),
      };
    case "reject":
      return {
        confirmLabel: "Decline",
        key,
        message: isShiftClaim(request)
          ? "The shift will open again for someone else."
          : "The original schedule will stay in place.",
        title: isShiftClaim(request) ? "Decline claim?" : "Decline request?",
      };
    case "withdraw": {
      const copy = describeShiftRequestBackOut(backOutFacts(request));
      return { confirmLabel: "Back out", key, message: copy.message, title: copy.title };
    }
    case "cancel":
      return {
        confirmLabel: "Cancel request",
        dismissLabel: "Keep request",
        key,
        message: cancelMessage(request),
        title: "Cancel request?",
      };
    default:
      return {
        confirmLabel: "Confirm",
        key,
        title: "Confirm action?",
      };
  }
}

/**
 * `requestType` is the answered request's type, when the caller knows it, and
 * `isClaim` whether it was a claim on an offered shift (`isShiftClaim`).
 */
export function getMobileRequestActionSuccessToast(
  body: MobileRequestActionBody,
  result?: { autoApproved?: boolean },
  requestType?: MobileRequestActionSubject["type"] | null,
  isClaim = false,
  request?: MobileRequestActionSubject,
): MobileRequestActionSuccessToast {
  const autoApproved = result?.autoApproved === true;
  const answeredType = requestType === "swap" || requestType === "pickup" ? requestType : null;
  switch (getActionVariant(body)) {
    case "volunteer_open_shift":
    case "claim":
      return describeShiftRequestSubmitted({ action: "claimed" }, { autoApproved });
    case "accept":
      return describeShiftRequestSubmitted(
        { action: "accepted", type: answeredType },
        { autoApproved },
      );
    case "decline":
      return describeShiftRequestDeclined(answeredType);
    case "approve":
      return requestType === "calloff"
        ? {
            title: "Call-off approved",
            message: "They're off the shift, and it's open for someone else.",
          }
        : {
            title: "Request approved",
            message: "It's on the schedule.",
          };
    case "reject":
      return isClaim
        ? {
            title: "Claim declined",
            message: "The shift is open again.",
          }
        : {
            title: "Request declined",
            message: "The schedule stays as it was.",
          };
    case "withdraw":
      return describeShiftRequestBackOut(backOutFacts(request)).done;
    case "cancel":
      return {
        title: "Request canceled",
        message: "Nobody can respond to it now.",
      };
    default:
      return {
        title: "Request updated",
        message: "Your change is saved.",
      };
  }
}
