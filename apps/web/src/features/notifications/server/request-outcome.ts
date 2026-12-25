import { readShiftRequestNote } from "@dubgrid/domain";

type RequestType = "pickup" | "swap" | "calloff";

export interface RequestOutcomeFacts {
  requestType: RequestType;
  requesterName: string;
  /** Set on the open shift an approved call-off leaves; its requester is the absent person. */
  parentRequestId: string | null;
}

export interface OutcomeAlert {
  title: string;
  message: string;
}

const KIND: Record<RequestType, string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

/** What a manager's decision means for the teammate on the request, not the asker. */
export function targetDecisionIntro(facts: RequestOutcomeFacts, approved: boolean): string {
  const outcome = approved ? "approved" : "declined";
  if (facts.requestType === "swap") return `The swap with ${facts.requesterName} was ${outcome}.`;
  const shift =
    facts.parentRequestId != null ? "an open shift" : `${possessive(facts.requesterName)} shift`;
  return `Your pickup of ${shift} was ${outcome}.`;
}

/** The asker's and the teammate's alerts when time ran out. */
export function expiredAlerts(facts: RequestOutcomeFacts & { targetName: string | null }): {
  requester: OutcomeAlert;
  target: OutcomeAlert | null;
} {
  const title = `${KIND[facts.requestType]} request expired`;
  const { targetName, requesterName, parentRequestId } = facts;
  let message = "Nobody decided on it in time. Send a new one if you still need it.";
  if (facts.requestType === "pickup" && parentRequestId != null) {
    message = targetName
      ? `The shift you called off closed before ${targetName}'s pickup was approved.`
      : "Nobody picked up the shift you called off before it closed.";
  }
  const shift = parentRequestId != null ? "the open shift" : `${possessive(requesterName)} shift`;
  return {
    requester: { title, message },
    target: targetName
      ? {
          title,
          message:
            facts.requestType === "swap"
              ? `The swap with ${requesterName} wasn't decided in time. Your schedule stays as it was.`
              : `Your pickup of ${shift} wasn't decided in time. You don't have that shift.`,
        }
      : null,
  };
}

/**
 * The database cancels the requests an approval makes impossible. Null when a
 * person canceled it: that has its own alert.
 */
export function autoCanceledReason(note: string | null): string | null {
  const read = readShiftRequestNote(note);
  if (read?.kind !== "system") return null;
  const reason = read.text.replace(/^Canceled automatically: /, "");
  return reason === read.text ? null : reason.charAt(0).toUpperCase() + reason.slice(1);
}

export function autoCanceledAlerts(
  facts: RequestOutcomeFacts,
  reason: string,
): { requester: OutcomeAlert; target: OutcomeAlert } {
  const title = `${KIND[facts.requestType]} request canceled`;
  const message = `${reason} Your schedule stays as it was.`;
  return {
    requester: { title, message },
    target: {
      title,
      message: `${possessive(facts.requesterName)} ${KIND[facts.requestType].toLowerCase()} request was canceled. ${reason}`,
    },
  };
}

/** Added to an approver's alert where approval isn't usually required, so they know why this one is theirs. */
export function approvalReasonSuffix(
  reason: "work_limits" | "unpublished_changes" | undefined,
): string {
  if (reason === "work_limits") {
    return " It needs your approval because someone would pass 5 days or 40 hours of work.";
  }
  if (reason === "unpublished_changes") {
    return " It needs your approval because that day has changes you haven't published.";
  }
  return "";
}

/** What approvers read once a request went on the schedule without one of them approving it. */
export function automaticApprovalAlert(
  facts: RequestOutcomeFacts & { targetName: string | null },
): OutcomeAlert {
  const { requestType, requesterName, targetName, parentRequestId } = facts;
  let what = `${requesterName} called off a shift.`;
  if (requestType === "swap") {
    what = `${requesterName} and ${targetName ?? "a teammate"} swapped shifts.`;
  } else if (requestType === "pickup") {
    what =
      targetName == null
        ? `${requesterName} picked up an open shift.`
        : parentRequestId != null
          ? `${targetName} picked up an open shift.`
          : `${targetName} picked up ${possessive(requesterName)} shift.`;
  }
  return {
    title: `${KIND[requestType]} approved automatically`,
    message: `${what} It's on the schedule, so you don't need to do anything.`,
  };
}
