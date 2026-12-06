import type { MobileShiftRequest } from "@dubgrid/contracts";

type PendingRequestFields = Pick<
  MobileShiftRequest,
  | "type"
  | "status"
  | "requesterEmpId"
  | "requesterShiftDate"
  | "targetEmpId"
  | "targetShiftDate"
  | "parentRequestId"
>;

const WAITING = new Set(["open", "pending_approval"]);

/** The key a person's day goes by. */
export function pendingRequestDayKey(employeeId: string, date: string): string {
  return `${employeeId}_${date}`;
}

/**
 * The days whose shift has a waiting request on it: a shift someone offered,
 * asked a teammate to pick up or called off, and both shifts of a swap. A
 * shift someone would only gain (a claim, a volunteer, a call-off's open
 * shift) isn't theirs yet, so it marks nothing. The details live on the
 * Requests page.
 */
export function pendingRequestDays(requests: readonly PendingRequestFields[]): Set<string> {
  const days = new Set<string>();
  for (const request of requests) {
    if (!WAITING.has(request.status)) continue;
    if (request.parentRequestId != null) continue;
    const volunteer =
      request.type === "pickup" &&
      request.targetEmpId == null &&
      request.status === "pending_approval";
    if (volunteer) continue;
    days.add(pendingRequestDayKey(request.requesterEmpId, request.requesterShiftDate));
    if (request.type === "swap" && request.targetEmpId) {
      days.add(
        pendingRequestDayKey(
          request.targetEmpId,
          request.targetShiftDate ?? request.requesterShiftDate,
        ),
      );
    }
  }
  return days;
}
