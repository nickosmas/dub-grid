import {
  describeAcceptApproval,
  describeApprovalDraftWarning,
  describeClaimApproval,
  describeShiftRequestDeclined,
  describeShiftRequestSubmitted,
  isAwaitingRecipient,
  SHIFT_REQUEST_DECLINE_MESSAGE,
  type ShiftRequestDraftCell,
  type ShiftRequestWaitReason,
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
  workLimits?: WorkLimitRow[];
};

/** Someone past a work limit. `fullName` gives the initials when `name` is "You". */
export type WorkLimitRow = NamedRequestWorkLimitPerson & { fullName?: string };

function approvalWarning(
  request: MobileRequestActionSubject | undefined,
  viewerEmpId: string | null,
): string[] {
  if (!request?.requesterEmpId || request.draftCells === undefined) return [];
  return describeApprovalDraftWarning(
    {
      requesterEmpId: request.requesterEmpId,
      requesterName: request.requesterName ?? "",
      targetEmpId: request.targetEmpId,
      targetName: request.targetName,
    },
    request.draftCells,
    viewerEmpId,
  );
}

function firstNameOf(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}

function cancelMessage(request: MobileRequestActionSubject | undefined): string {
  if (request && isAwaitingRecipient(request)) {
    return "They haven't answered yet. The schedule stays as it is.";
  }
  // Someone already said yes, so they lose it too.
  if (request?.status === "pending_approval" && request.targetEmpId != null) {
    const who = firstNameOf(request.targetName) ?? "Your teammate";
    return `${who} already ${isShiftClaim(request) ? "claimed it" : "accepted"}. Canceling withdraws it for both of you.`;
  }
  if (!request) return "The schedule stays as it is.";
  return request.type === "pickup"
    ? "Nobody will be able to claim it, and the schedule stays as it is."
    : "Your manager won't see it, and the schedule stays as it is.";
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
  approvalRequired = true,
  viewerEmpId = null,
}: {
  requestId: string;
  body: MobileRequestActionBody;
  request?: MobileRequestActionSubject;
  /** An approver's own claim is approved on the spot, so the confirm says so. */
  viewerCanApprove?: boolean;
  /** False where the organization lets pickups and swaps go on the schedule by themselves. */
  approvalRequired?: boolean;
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
        message: describeClaimApproval({
          viewerCanApprove,
          posterApprovalCounts: false,
          approvalRequired,
        }),
        title: "Claim this shift?",
      };
    case "claim":
      return {
        confirmLabel: "Claim",
        key,
        message: describeClaimApproval({
          viewerCanApprove,
          posterApprovalCounts: request?.parentRequestId == null,
          approvalRequired,
        }),
        title: "Claim this shift?",
      };
    case "accept":
      return {
        confirmLabel: "Accept",
        key,
        message: describeAcceptApproval({ viewerCanApprove, approvalRequired }),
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
        warning: approvalWarning(request, viewerEmpId ?? null),
        workLimits: (request?.workLimits ?? []).map((person) =>
          person.employeeId === viewerEmpId
            ? { ...person, name: "You", fullName: person.name }
            : person,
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
  result?: { autoApproved?: boolean; waitingBecause?: ShiftRequestWaitReason | null },
  requestType?: MobileRequestActionSubject["type"] | null,
  isClaim = false,
): MobileRequestActionSuccessToast {
  const outcome = {
    autoApproved: result?.autoApproved === true,
    waitingBecause: result?.waitingBecause,
  };
  const answeredType = requestType === "swap" || requestType === "pickup" ? requestType : null;
  switch (getActionVariant(body)) {
    case "volunteer_open_shift":
    case "claim":
      return describeShiftRequestSubmitted({ action: "claimed" }, outcome);
    case "accept":
      return describeShiftRequestSubmitted({ action: "accepted", type: answeredType }, outcome);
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
