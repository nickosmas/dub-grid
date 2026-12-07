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

function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

/**
 * Volunteering for an open shift files a pickup with no one asked and goes
 * straight to a manager, so it never waits open; an offered shift waits open
 * until a teammate claims it, and a claimed one names them.
 */
export function isOpenShiftVolunteer(
  request: Pick<ShiftRequestCopyInput, "type" | "status" | "targetEmpId" | "parentRequestId">,
): boolean {
  return (
    request.type === "pickup" &&
    request.targetEmpId == null &&
    request.parentRequestId == null &&
    (request.status === "pending_approval" ||
      request.status === "approved" ||
      request.status === "rejected")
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
  const target = targetIsViewer ? "you" : request.targetName;

  const requesterShiftLabel = requesterIsViewer ? "Your shift" : `${possessive(requester)} shift`;
  const targetShiftLabel =
    target == null ? null : targetIsViewer ? "Your shift" : `${possessive(target)} shift`;

  let subtitle: string;
  if (request.type === "swap") {
    subtitle = target ? `Asked ${target} to swap shifts` : "Asked to swap shifts";
  } else if (request.type === "calloff") {
    subtitle = "Asked to call off this shift";
  } else if (request.parentRequestId != null) {
    subtitle = target
      ? `Called off this shift, and ${target} claimed it`
      : "Called off this shift, so it's open for pickup";
  } else if (target && request.absenceTypeId === null) {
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
  rejected: "Rejected",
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
 * Who reads a manager's note: the requester, and on a swap or claimed pickup
 * the other person too. First names only, so it fits a field placeholder.
 */
export function describeShiftRequestNoteRecipients(
  request: Pick<ShiftRequestCopyInput, "requesterName" | "targetName">,
): string {
  const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;
  return request.targetName
    ? `${first(request.requesterName)} and ${first(request.targetName)}`
    : first(request.requesterName);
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
  return `${who} hasn't responded to this ${kind} yet. Cancelling withdraws it for both people and the schedule stays as it is.`;
}

export type ShiftRequestQueueGroupKey = "pending_approval" | "pickups" | "awaiting_recipient";

export type ShiftRequestQueueGroup<T extends ShiftRequestQueueInput> = {
  key: ShiftRequestQueueGroupKey;
  label: string;
  requests: T[];
};

const QUEUE_GROUP_LABEL: Record<ShiftRequestQueueGroupKey, string> = {
  pending_approval: "Pending approval",
  pickups: "Pickups",
  awaiting_recipient: "Waiting on a teammate",
};

function queueGroupKey(request: ShiftRequestQueueInput): ShiftRequestQueueGroupKey | null {
  if (request.status === "pending_approval") return "pending_approval";
  if (request.status !== "open") return null;
  return isAwaitingRecipient(request) ? "awaiting_recipient" : "pickups";
}

/**
 * The manager's queue split by what each request is waiting on: the
 * manager, a claimant, or the person it was aimed at. Order within a group
 * is the caller's; empty groups are dropped.
 */
export function groupManagerQueue<T extends ShiftRequestQueueInput>(
  requests: readonly T[],
): ShiftRequestQueueGroup<T>[] {
  const buckets: Record<ShiftRequestQueueGroupKey, T[]> = {
    pending_approval: [],
    pickups: [],
    awaiting_recipient: [],
  };
  for (const request of requests) {
    const key = queueGroupKey(request);
    if (key) buckets[key].push(request);
  }
  return (Object.keys(buckets) as ShiftRequestQueueGroupKey[])
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, label: QUEUE_GROUP_LABEL[key], requests: buckets[key] }));
}

export type ShiftRequestSubmission =
  | { action: "created"; type: ShiftRequestType; targeted: boolean }
  | { action: "claimed" }
  | { action: "accepted"; type: "swap" | "pickup" | null };

export type ShiftRequestSubmittedCopy = {
  title: string;
  message: string;
};

/**
 * The toast after a request is sent, claimed or accepted. `autoApproved`
 * means an approver was party to it, so the schedule already changed and
 * nothing waits on a manager. `viewerCanApprove` covers the requests that
 * still wait on their recipient: once they accept, the approval is theirs.
 */
export function describeShiftRequestSubmitted(
  submission: ShiftRequestSubmission,
  options: { autoApproved: boolean; viewerCanApprove?: boolean },
): ShiftRequestSubmittedCopy {
  if (options.autoApproved) {
    return describeAutoApproved(submission);
  }

  switch (submission.action) {
    case "created":
      if (submission.type === "calloff") {
        return { title: "Request sent", message: "Call-off request sent." };
      }
      if (submission.type === "swap" || submission.targeted) {
        const kind = submission.type === "swap" ? "Swap" : "Pickup";
        return options.viewerCanApprove
          ? { title: `${kind} request sent`, message: "It's approved once they accept." }
          : { title: "Request sent", message: `${kind} request sent.` };
      }
      return options.viewerCanApprove
        ? { title: "Shift posted for pickup", message: "A claim on it is approved right away." }
        : { title: "Request sent", message: "Your shift is posted for pickup." };
    case "claimed":
      return { title: "Claim request sent", message: "Your shift is pending approval." };
    case "accepted":
      return { title: "Request accepted", message: "Your response was sent." };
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
}): string {
  if (input.impersonating) return "It's sent for approval.";
  if (input.viewerCanApprove) {
    return "You can approve requests, so it goes on the schedule right away.";
  }
  if (input.posterApprovalCounts) {
    return "It goes on the schedule once it's approved, right away if whoever posted it can approve requests.";
  }
  return "It's sent for approval.";
}
