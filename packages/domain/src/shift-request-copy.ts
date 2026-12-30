import type { ShiftRequestStatus, ShiftRequestType } from "./requests";

// Shared by the web request board and the mobile Requests tab, which both
// render the same card and must say the same thing about it.
export type ShiftRequestCopyInput = {
  type: ShiftRequestType;
  requesterEmpId: string;
  requesterName: string;
  targetEmpId: string | null;
  targetName: string | null;
  /** On a pickup with a target: set when it was offered to that teammate,
   *  null when they claimed it from the open board. */
  absenceTypeId?: number | null;
  /** Set on the open pickup a call-off leaves behind. */
  parentRequestId?: string | null;
  /** Tells an open-shift volunteer from an offered shift nobody claimed. */
  status?: ShiftRequestStatus;
  /** Whether it asked for an open shift (migration 177); absent from older servers. */
  volunteered?: boolean;
};

export type ShiftRequestCopy = {
  /** Who asked: their name, or "You" when the viewer did. */
  title: string;
  /** What they asked, as one sentence under the title. */
  subtitle: string;
  /** Labels for the requester's and the target's shift panels. */
  requesterShiftLabel: string;
  targetShiftLabel: string | null;
};

export function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

/**
 * Volunteering for an open shift files a pickup with no one asked and goes
 * straight to a manager, so it never waits open; an offered shift waits open
 * until a teammate claims it, and a claimed one names them. Once canceled or
 * expired the two look alike, so the database records which it was.
 */
export function isOpenShiftVolunteer(
  request: Pick<
    ShiftRequestCopyInput,
    "type" | "status" | "targetEmpId" | "parentRequestId" | "volunteered"
  >,
): boolean {
  if (request.volunteered != null) return request.volunteered;
  return (
    request.type === "pickup" &&
    request.targetEmpId == null &&
    request.parentRequestId == null &&
    (request.status === "pending_approval" ||
      request.status === "approved" ||
      request.status === "rejected")
  );
}

/**
 * The open shift an approved call-off leaves is filed under whoever called
 * off, but it is nobody's own request: they never asked for it, so they can't
 * withdraw it, and an approver among them may decide a claim on it.
 */
export function isOwnShiftRequest(
  request: { requesterEmpId: string; parentRequestId?: string | null },
  employeeId: string | null | undefined,
): boolean {
  return (
    employeeId != null && request.requesterEmpId === employeeId && request.parentRequestId == null
  );
}

/** The reader's own name on a request, when they asked or were asked. */
export function shiftRequestViewerName(
  request: Pick<
    ShiftRequestCopyInput,
    "requesterEmpId" | "requesterName" | "targetEmpId" | "targetName"
  >,
  viewerEmpId: string | null,
): string | null {
  if (viewerEmpId == null) return null;
  if (request.requesterEmpId === viewerEmpId) return request.requesterName;
  if (request.targetEmpId === viewerEmpId) return request.targetName;
  return null;
}

/**
 * The card used to lead with the requester's name and nothing else, so who
 * asked whom was implied by which name came first. This spells it out, and
 * says "you" wherever the viewer is one of the two people.
 */
export function describeShiftRequest(
  request: ShiftRequestCopyInput,
  viewerEmpId: string | null,
): ShiftRequestCopy {
  const requesterIsViewer = viewerEmpId != null && request.requesterEmpId === viewerEmpId;
  const targetIsViewer = viewerEmpId != null && request.targetEmpId === viewerEmpId;
  const requester = requesterIsViewer ? "You" : request.requesterName;

  if (request.parentRequestId != null && request.targetEmpId != null && request.targetName) {
    return {
      title: targetIsViewer ? "You" : request.targetName,
      subtitle: `${request.status === "approved" ? "Picked up" : "Asked to pick up"} the shift ${
        requesterIsViewer ? "you" : request.requesterName
      } called off`,
      requesterShiftLabel: "Open shift",
      targetShiftLabel: null,
    };
  }

  const target = targetIsViewer ? "you" : request.targetName;

  // A volunteer asked for an open shift, which was nobody's.
  const requesterShiftLabel = isOpenShiftVolunteer(request)
    ? "Open shift"
    : requesterIsViewer
      ? "Your shift"
      : `${possessive(requester)} shift`;
  const targetShiftLabel =
    target == null ? null : targetIsViewer ? "Your shift" : `${possessive(target)} shift`;

  let subtitle: string;
  if (request.type === "swap") {
    subtitle = target ? `Asked ${target} to swap shifts` : "Asked to swap shifts";
  } else if (request.type === "calloff") {
    subtitle = "Asked to call off this shift";
  } else if (request.parentRequestId != null) {
    const closed = request.status === "cancelled" || request.status === "expired";
    subtitle = closed
      ? "Called off this shift, and nobody picked it up"
      : "Called off this shift, so it's open for pickup";
  } else if (target && request.absenceTypeId === null && request.status !== "open") {
    // A claim moves the request on to a manager, so one still open waits on
    // the person it names and reads as an ask, as its status line says.
    subtitle = `Offered this shift for pickup, and ${target} claimed it`;
  } else if (target) {
    // A targeted pickup hands the requester's shift to a teammate who is off
    // that day, and the requester takes the absence.
    subtitle = `Asked ${target} to cover ${requesterIsViewer ? "your" : "their"} shift`;
  } else if (isOpenShiftVolunteer(request)) {
    subtitle =
      request.status === "approved"
        ? "Picked up this open shift"
        : "Asked to pick up this open shift";
  } else {
    subtitle = "Offered this shift for pickup";
  }

  return { title: requester, subtitle, requesterShiftLabel, targetShiftLabel };
}

/**
 * A request in the reader's own list. The list already says whose it is, so
 * it leads with what was asked and names only the other person.
 */
export function describeOwnShiftRequest(
  request: ShiftRequestCopyInput,
  viewerEmpId: string | null,
  /** A call-off's absence in the organization's word. */
  absenceName: string | null = null,
): string {
  const isAsker = viewerEmpId != null && request.requesterEmpId === viewerEmpId;
  const other = isAsker ? request.targetName : request.requesterName;
  if (request.type === "swap") return other ? `Swap with ${other}` : KIND_LABEL.swap;
  if (request.type === "calloff") {
    const absence = absenceName?.trim();
    return absence ? `${absence} call-off` : KIND_LABEL.calloff;
  }
  const isOpenShift = request.parentRequestId != null || isOpenShiftVolunteer(request);
  const pickup = isOpenShift ? "Open shift pickup" : KIND_LABEL.pickup;
  if (!other) return pickup;
  if (isAsker) return `${pickup} by ${other}`;
  return isOpenShift ? pickup : `${pickup} from ${other}`;
}

export type ShiftRequestPillTone = "kind" | "pending" | "approved" | "closed";

export type ShiftRequestPill = {
  label: string;
  /** `kind` while open; otherwise the status decides the colour. */
  tone: ShiftRequestPillTone;
};

const KIND_LABEL: Record<ShiftRequestCopyInput["type"], string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

const STATUS_LABEL: Record<Exclude<ShiftRequestStatus, "open">, string> = {
  pending_approval: "Pending approval",
  approved: "Approved",
  rejected: "Declined",
  cancelled: "Canceled",
  expired: "Expired",
};

/**
 * The one pill a request card carries. While open it names the kind, beside
 * the open-shift card's "Open shift"; once the request is waiting or decided
 * it says both, so the status is never a second pill.
 */
export function describeShiftRequestPill(
  type: ShiftRequestCopyInput["type"],
  status: ShiftRequestStatus,
): ShiftRequestPill {
  if (status === "open") {
    return { label: `${KIND_LABEL[type]} request`, tone: "kind" };
  }

  const tone: ShiftRequestPillTone =
    status === "pending_approval" ? "pending" : status === "approved" ? "approved" : "closed";

  return { label: `${KIND_LABEL[type]} · ${STATUS_LABEL[status]}`, tone };
}

/**
 * Whoever is really asking: a claim on the open shift a call-off left is the
 * claimer's, though it is filed under the person who called off.
 */
export function shiftRequestAsker(
  request: Pick<
    ShiftRequestCopyInput,
    "requesterEmpId" | "requesterName" | "targetEmpId" | "targetName" | "parentRequestId"
  >,
): { employeeId: string; name: string } {
  return request.parentRequestId != null && request.targetEmpId != null && request.targetName
    ? { employeeId: request.targetEmpId, name: request.targetName }
    : { employeeId: request.requesterEmpId, name: request.requesterName };
}

/**
 * Who reads a manager's note: the requester, and on a swap or claimed pickup
 * the other person too, but never the manager writing it. Whoever called a
 * shift off hears nothing of a claim on it. First names only, so it fits a
 * field placeholder.
 */
export function describeShiftRequestNoteRecipients(
  request: Pick<
    ShiftRequestCopyInput,
    "requesterEmpId" | "requesterName" | "targetEmpId" | "targetName" | "parentRequestId"
  >,
  viewerEmpId: string | null,
): string {
  const { requesterEmpId, requesterName, targetEmpId, targetName } = request;
  if (!targetName) return firstName(requesterName);
  if (request.parentRequestId != null) return firstName(targetName);
  if (viewerEmpId != null && viewerEmpId === targetEmpId) return firstName(requesterName);
  if (viewerEmpId != null && viewerEmpId === requesterEmpId) return firstName(targetName);
  return `${firstName(requesterName)} and ${firstName(targetName)}`;
}

export type ShiftRequestQueueInput = Pick<ShiftRequestCopyInput, "type" | "targetEmpId"> & {
  status: ShiftRequestStatus;
};

/**
 * An open request aimed at one person (a swap, or a pickup offered to cover
 * someone's shift) waits on that person before a manager can decide it.
 */
export function isAwaitingRecipient(request: ShiftRequestQueueInput): boolean {
  return request.status === "open" && request.targetEmpId != null;
}

/**
 * Whoever asked can withdraw their request. A manager can withdraw one still
 * waiting on a teammate, but not on themself: they answer it.
 */
export function canCancelShiftRequest(
  request: ShiftRequestQueueInput & { requesterEmpId: string; parentRequestId?: string | null },
  viewer: { employeeId: string | null; canApprove: boolean },
): boolean {
  if (isOwnShiftRequest(request, viewer.employeeId)) {
    return request.status === "open" || request.status === "pending_approval";
  }
  return (
    viewer.canApprove && isAwaitingRecipient(request) && request.targetEmpId !== viewer.employeeId
  );
}

/**
 * Which answers a manager may give a request waiting on one. Nobody decides
 * their own, and a yes is final: whoever accepted or claimed it can still
 * approve it, but not decline it.
 */
export function shiftRequestDecisions(
  request: ShiftRequestQueueInput & { requesterEmpId: string; parentRequestId?: string | null },
  viewer: { employeeId: string | null; canApprove: boolean },
): { approve: boolean; decline: boolean } {
  const approve =
    viewer.canApprove &&
    request.status === "pending_approval" &&
    !isOwnShiftRequest(request, viewer.employeeId);
  return {
    approve,
    decline: approve && (viewer.employeeId == null || request.targetEmpId !== viewer.employeeId),
  };
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function describeAwaitingRecipient(targetName: string): string {
  return `Waiting for ${firstName(targetName)} to respond`;
}

/**
 * Who a waiting request is waiting on, from its asker's side: the teammate it
 * asks, anyone who can pick it up, or a manager.
 */
export function describeShiftRequestWaitingOn(
  request: Pick<ShiftRequestCopyInput, "targetName"> & ShiftRequestQueueInput,
): string {
  if (request.status === "pending_approval") return "Waiting for a manager";
  if (isAwaitingRecipient(request) && request.targetName) {
    return describeAwaitingRecipient(request.targetName);
  }
  return "Waiting for someone to pick it up";
}

/** The confirm-dialog warning for cancelling a request the recipient has not answered. */
export function describeCancelAwaitingRecipientCaution(
  request: Pick<ShiftRequestCopyInput, "type" | "targetName">,
): string {
  const who = request.targetName ? firstName(request.targetName) : "The other person";
  const kind = request.type === "swap" ? "swap" : "pickup";
  return `${who} hasn't answered this ${kind} yet. The schedule stays as it is.`;
}

export type ShiftRequestSubmission =
  | { action: "created"; type: ShiftRequestType; targeted: boolean }
  | { action: "claimed" }
  | { action: "accepted"; type: "swap" | "pickup" | null };

export type ShiftRequestSubmittedCopy = {
  title: string;
  message: string;
};

/** Why a request still waits for a manager where approval isn't required. */
export type ShiftRequestWaitReason = "work_limits";

/** What still sends a pickup or swap to a manager where approval isn't required. */
const UNLESS_APPROVAL = "unless a manager needs to approve it";

/**
 * The toast after a request is sent, claimed or accepted. `autoApproved`
 * means the schedule already changed and nothing waits on a manager.
 * `viewerCanApprove` covers the requests that still wait on their recipient:
 * once they accept, the approval is theirs. `approvalRequired` is the
 * organization's own rule for pickups and swaps.
 */
export function describeShiftRequestSubmitted(
  submission: ShiftRequestSubmission,
  options: {
    autoApproved: boolean;
    viewerCanApprove?: boolean;
    approvalRequired?: boolean;
    waitingBecause?: ShiftRequestWaitReason | null;
  },
): ShiftRequestSubmittedCopy {
  if (options.autoApproved) {
    return describeAutoApproved(submission);
  }

  switch (submission.action) {
    case "created":
      if (submission.type === "calloff") {
        return { title: "Call-off request sent", message: "A manager decides next." };
      }
      if (submission.type === "swap" || submission.targeted) {
        const kind = submission.type === "swap" ? "Swap" : "Pickup";
        return {
          title: `${kind} request sent`,
          message: options.viewerCanApprove
            ? "It's approved once they accept."
            : options.approvalRequired === false
              ? `If they accept, it goes on the schedule right away, ${UNLESS_APPROVAL}.`
              : "If they accept, a manager decides next.",
        };
      }
      return options.viewerCanApprove
        ? { title: "Shift posted for pickup", message: "A claim on it is approved right away." }
        : { title: "Request sent", message: "Your shift is posted for pickup." };
    case "claimed":
      return {
        title: "Claim request sent",
        message:
          options.waitingBecause === "work_limits"
            ? "It takes you past 5 days or 40 hours of work, so a manager decides next."
            : "Your shift is pending approval.",
      };
    case "accepted":
      return {
        title: "Request accepted",
        message:
          options.waitingBecause === "work_limits"
            ? "It takes one of you past 5 days or 40 hours of work, so a manager decides next."
            : "A manager decides next.",
      };
  }
}

function describeAutoApproved(submission: ShiftRequestSubmission): ShiftRequestSubmittedCopy {
  switch (submission.action) {
    case "created":
      return submission.type === "calloff"
        ? {
            title: "Call-off approved",
            message: "Your absence is on the schedule.",
          }
        : { title: "Request approved", message: "The schedule is updated." };
    case "claimed":
      return { title: "Shift is yours", message: "The claim was approved and is on the schedule." };
    case "accepted":
      if (submission.type === "swap") {
        return { title: "Swap approved", message: "Both schedules are updated." };
      }
      if (submission.type === "pickup") {
        return { title: "Pickup approved", message: "The shift is on your schedule." };
      }
      return { title: "Request approved", message: "The schedule is updated." };
  }
}

/** The toast after the recipient declines; `null` when the type is not known. */
export function describeShiftRequestDeclined(
  type: "swap" | "pickup" | null,
): ShiftRequestSubmittedCopy {
  const kind = type === "swap" ? "Swap" : type === "pickup" ? "Pickup" : "Request";
  return { title: `${kind} declined`, message: "They'll see your answer." };
}

/** What declining does, said before the recipient confirms. */
export const SHIFT_REQUEST_DECLINE_MESSAGE =
  "The request closes and the requester keeps their shift.";

/**
 * What a claim confirmation says happens next. A claim is approved on the
 * spot when the claimer can approve requests, or, for an ordinary pickup,
 * when whoever posted it can. The open shift a call-off leaves and a
 * coverage gap count only the claimer, and nothing is approved on the spot
 * while a Gridmaster impersonates.
 */
export function describeClaimApproval(input: {
  viewerCanApprove: boolean;
  /** True for an ordinary pickup, whose poster's approval also counts. */
  posterApprovalCounts: boolean;
  impersonating?: boolean;
  /** False where the organization lets pickups go on the schedule by themselves. */
  approvalRequired?: boolean;
}): string {
  if (input.impersonating) return "It's sent for approval.";
  if (input.viewerCanApprove) {
    return "It goes on the schedule right away.";
  }
  if (input.approvalRequired === false) {
    return `It goes on your schedule right away, ${UNLESS_APPROVAL}.`;
  }
  if (input.posterApprovalCounts) {
    return "It goes on the schedule once it's approved.";
  }
  return "It's sent for approval.";
}

/** What accepting a swap or a cover does, said before the recipient confirms. */
export function describeAcceptApproval(input: {
  viewerCanApprove: boolean;
  impersonating?: boolean;
  approvalRequired?: boolean;
}): string {
  if (!input.impersonating) {
    if (input.viewerCanApprove) {
      return "It goes on the schedule right away.";
    }
    if (input.approvalRequired === false) {
      return `It goes on the schedule right away, ${UNLESS_APPROVAL}.`;
    }
  }
  return "If approval is needed, a manager decides next.";
}
