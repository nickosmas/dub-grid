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
> &
  Partial<Pick<MobileShiftRequest, "requesterPresentation" | "targetPresentation">>;

/** A shift of a cell, as far as matching a request to it needs. */
export type RequestShift = { shiftId?: number | null; jobId?: number | null };

const WAITING = new Set(["open", "pending_approval"]);

/** The key a person's day goes by. */
export function pendingRequestDayKey(employeeId: string, date: string): string {
  return `${employeeId}_${date}`;
}

function shiftKey(dayKey: string, shift: RequestShift): string {
  return `${dayKey}|${shift.shiftId ?? ""}|${shift.jobId ?? ""}`;
}

function namesShift(shift: RequestShift | null | undefined): shift is RequestShift {
  return shift != null && (shift.shiftId != null || shift.jobId != null);
}

/**
 * The shifts that have a waiting request on them: a shift someone offered,
 * asked a teammate to pick up or called off, and both shifts of a swap. A
 * shift someone would only gain (a claim, a volunteer, a call-off's open
 * shift) isn't theirs yet, so it marks nothing. A request holds just the one
 * shift it asks about, so on a day with two shifts only that one is marked;
 * one that names no shift marks the whole day. Read it with
 * `hasPendingRequestOn`. The details live on the Requests page.
 */
export function pendingRequestDays(requests: readonly PendingRequestFields[]): Set<string> {
  const keys = new Set<string>();
  const mark = (dayKey: string, shift: RequestShift | null | undefined) => {
    keys.add(namesShift(shift) ? shiftKey(dayKey, shift) : dayKey);
  };
  for (const request of requests) {
    if (!WAITING.has(request.status)) continue;
    if (request.parentRequestId != null) continue;
    const volunteer =
      request.type === "pickup" &&
      request.targetEmpId == null &&
      request.status === "pending_approval";
    if (volunteer) continue;
    mark(
      pendingRequestDayKey(request.requesterEmpId, request.requesterShiftDate),
      request.requesterPresentation?.segments?.[0],
    );
    if (request.type === "swap" && request.targetEmpId) {
      mark(
        pendingRequestDayKey(
          request.targetEmpId,
          request.targetShiftDate ?? request.requesterShiftDate,
        ),
        request.targetPresentation?.segments?.[0],
      );
    }
  }
  return keys;
}

/** Whether a request on the day is on this shift: the same shift and job. */
export function isRequestShift(asked: RequestShift, shift: RequestShift): boolean {
  if (!namesShift(asked)) return true;
  return (
    (asked.shiftId ?? null) === (shift.shiftId ?? null) &&
    (asked.jobId ?? null) === (shift.jobId ?? null)
  );
}

/**
 * Whether a person's shift that day has a waiting request on it. With no
 * shift given, whether any shift of the day does.
 */
export function hasPendingRequestOn(
  keys: ReadonlySet<string>,
  employeeId: string,
  date: string,
  shift?: RequestShift | null,
): boolean {
  const dayKey = pendingRequestDayKey(employeeId, date);
  if (keys.has(dayKey)) return true;
  if (namesShift(shift)) return keys.has(shiftKey(dayKey, shift));
  for (const key of keys) {
    if (key.startsWith(`${dayKey}|`)) return true;
  }
  return false;
}
