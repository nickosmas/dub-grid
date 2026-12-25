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

/** The asker's alert when the teammate who said yes takes it back. */
export function backedOutAlert(facts: {
  name: string;
  requestType: RequestType;
  /** A claimed shift opens again for others; a swap or a cover closes. */
  reopened: boolean;
}): OutcomeAlert {
  const { name, requestType, reopened } = facts;
  if (requestType === "swap") {
    return {
      title: "Swap canceled",
      message: `${name} backed out of your swap. Your schedule stays as it was.`,
    };
  }
  return {
    title: reopened ? "Your shift is open again" : "Pickup canceled",
    message: reopened
      ? `${name} backed out of picking up your shift. Someone else can claim it.`
      : `${name} backed out of picking up your shift. You still have it.`,
  };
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
