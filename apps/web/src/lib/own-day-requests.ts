import { isOpenShiftVolunteer, isOwnShiftRequest } from "@dubgrid/domain";
import type { ShiftJobSegment, ShiftRequest } from "@/types";

type RequestedShift = Pick<ShiftJobSegment, "shiftId" | "jobId">;

/** Whether a request is about this shift: the same shift and job. */
export function isRequestOnShift(
  request: Pick<ShiftRequest, "requesterState">,
  shift: RequestedShift,
): boolean {
  return request.requesterState.segments.some(
    (asked) => (asked.shiftId ?? null) === (shift.shiftId ?? null) && asked.jobId === shift.jobId,
  );
}

export interface OwnDayRequests {
  /** The person's own waiting requests about shifts they hold that day. */
  own: ShiftRequest[];
  /** What View request opens: one of their own, else the one a teammate asked them. */
  viewable: ShiftRequest | null;
  /** Another shift that day can still be offered or swapped. */
  canAsk: boolean;
  /** It can also be called off, or a teammate asked to cover it. */
  canAskAbsence: boolean;
}

/**
 * What someone has asked on one of their days, and what they may still ask, as
 * the database decides it: one request per shift, except that an absence, or
 * being asked by a teammate, takes the whole day.
 */
export function ownDayRequests(
  requests: readonly ShiftRequest[],
  employeeId: string,
  dateKey: string,
  shifts: readonly RequestedShift[],
): OwnDayRequests {
  const waiting = requests.filter(
    (request) => request.status === "open" || request.status === "pending_approval",
  );
  const asked = waiting.filter(
    (request) => isOwnShiftRequest(request, employeeId) && request.requesterShiftDate === dateKey,
  );
  // A shift they volunteered for isn't one they hold.
  const own = asked.filter(
    (request) =>
      !isOpenShiftVolunteer(request) && shifts.some((shift) => isRequestOnShift(request, shift)),
  );
  const askedOfThem = waiting.find(
    (request) =>
      request.targetEmpId === employeeId &&
      (request.targetShiftDate ?? request.requesterShiftDate) === dateKey,
  );
  const canAsk =
    askedOfThem === undefined && !asked.some((request) => request.absenceTypeId != null);
  return {
    own,
    viewable: own[0] ?? askedOfThem ?? null,
    canAsk,
    canAskAbsence: canAsk && asked.length === 0,
  };
}
