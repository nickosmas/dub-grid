import { formatCompactScheduleDate } from "../../schedule/lib/schedule";

/** A shift request someone just sent that now waits on someone else. */
export type SentShiftRequest = {
  kind: "claim" | "pickup" | "swap" | "calloff";
  /** The shift's day, when the screen that sent it knows it. */
  date: string | null;
  /** Sent to one teammate, who answers first. */
  targeted: boolean;
};

const listeners = new Set<(request: SentShiftRequest) => void>();

/** Called where a request is sent, so the one re-ask can follow it. */
export function announceShiftRequestSent(request: SentShiftRequest): void {
  listeners.forEach((listener) => listener(request));
}

export function subscribeShiftRequestSent(
  listener: (request: SentShiftRequest) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * A claim on an open shift or a teammate's, as Requests and Home send it.
 * Nothing waits when the claim was approved on the spot.
 */
export function sentRequestFromAction(
  body: { action: string; shiftDate?: string },
  result: { autoApproved?: boolean } | undefined,
  requestDate: string | null | undefined,
): SentShiftRequest | null {
  if (result?.autoApproved) return null;
  if (body.action === "volunteer_open_shift") {
    return { kind: "claim", date: body.shiftDate ?? null, targeted: false };
  }
  if (body.action === "claim") {
    return { kind: "claim", date: requestDate ?? null, targeted: false };
  }
  return null;
}

/** The re-ask's line about the request it follows. */
export function describeWaitingRequest(request: SentShiftRequest): string {
  const on = request.date ? ` on ${formatCompactScheduleDate(request.date)}` : "";
  const ask = "Turn on notifications to hear back the moment they decide.";
  switch (request.kind) {
    case "claim":
      return `Your claim${on} is waiting for a manager. ${ask}`;
    case "calloff":
      return `Your call-off${on} is waiting for a manager. ${ask}`;
    case "swap":
      return `Your swap${on} is waiting for your teammate. ${ask}`;
    case "pickup":
      return request.targeted
        ? `Your pickup request${on} is waiting for your teammate. ${ask}`
        : `Your shift${on} is posted for pickup. Turn on notifications to hear back the moment it's covered.`;
  }
}
