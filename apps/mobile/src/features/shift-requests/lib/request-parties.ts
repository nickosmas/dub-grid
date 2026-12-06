import type {
  MobileShiftRequest,
  ResolvedSchedulePresentation,
  ScheduleCellState,
} from "@dubgrid/contracts";
import {
  getScheduleEntryAbsenceTypeId,
  getScheduleEntryCategoryKey,
  getScheduleEntryCategoryTitle,
  getScheduleEntryTimeRange,
} from "@dubgrid/schedule-core";
import type { DayRosterParty } from "./day-roster";

type PartyRequest = Pick<
  MobileShiftRequest,
  | "type"
  | "status"
  | "requesterEmpId"
  | "requesterName"
  | "requesterShiftDate"
  | "requesterState"
  | "requesterPresentation"
  | "targetEmpId"
  | "targetName"
  | "targetShiftDate"
  | "targetState"
  | "targetPresentation"
  | "absenceTypeId"
  | "parentRequestId"
>;

/** A request's person on one day's roster. */
export type RequestParty = DayRosterParty & { date: string };

/** What each side of a request is doing, as a short tag beside their name. */
export function requestPartyRoles(request: PartyRequest): {
  requester: string;
  target: string | null;
} {
  if (request.type === "swap") return { requester: "Swapping", target: "Swapping" };
  if (request.type === "calloff") return { requester: "Calling off", target: null };
  if (request.parentRequestId != null) return { requester: "Called off", target: "Claiming" };
  if (request.targetEmpId != null) {
    return request.absenceTypeId == null
      ? { requester: "Giving away", target: "Claiming" }
      : { requester: "Needs cover", target: "Covering" };
  }
  return { requester: request.status === "open" ? "Offering" : "Volunteering", target: null };
}

/** A schedule cell's shift, as the day's roster groups it; null for an absence. */
export function shiftRosterKey(
  state: ScheduleCellState,
  presentation: ResolvedSchedulePresentation,
): string | null {
  const cell = { state, presentation } as Parameters<typeof getScheduleEntryCategoryKey>[0];
  return getScheduleEntryAbsenceTypeId(cell) == null ? getScheduleEntryCategoryKey(cell) : null;
}

function shiftOf(
  employeeId: string,
  name: string,
  date: string,
  state: ScheduleCellState | null | undefined,
  presentation: ResolvedSchedulePresentation | null | undefined,
) {
  if (!state || !presentation) return null;
  const key = shiftRosterKey(state, presentation);
  if (!key) return null;
  const entry = { employeeId, employeeName: name, date, state, presentation };
  return {
    shiftKey: key,
    title: getScheduleEntryCategoryTitle(entry),
    time: getScheduleEntryTimeRange(entry, { namesDays: true }),
  };
}

/**
 * Everyone a request involves, on the day and shift it touches for them: the
 * asker on their shift, a swap partner on theirs, and whoever would cover,
 * claim or volunteer on the asker's shift. The reader is "You".
 */
export function requestParties(request: PartyRequest, viewerEmpId: string | null): RequestParty[] {
  const roles = requestPartyRoles(request);
  const named = (employeeId: string, name: string) =>
    viewerEmpId != null && employeeId === viewerEmpId ? "You" : name;
  const parties: RequestParty[] = [];

  const askerShift = shiftOf(
    request.requesterEmpId,
    request.requesterName,
    request.requesterShiftDate,
    request.requesterState,
    request.requesterPresentation,
  );
  if (askerShift) {
    parties.push({
      date: request.requesterShiftDate,
      employeeId: request.requesterEmpId,
      name: named(request.requesterEmpId, request.requesterName),
      role: roles.requester,
      ...askerShift,
    });
  }

  if (request.targetEmpId == null || roles.target == null) return parties;
  const targetName = named(request.targetEmpId, request.targetName ?? "A teammate");
  if (request.type === "swap") {
    const date = request.targetShiftDate ?? request.requesterShiftDate;
    const partnerShift = shiftOf(
      request.targetEmpId,
      targetName,
      date,
      request.targetState,
      request.targetPresentation,
    );
    if (partnerShift) {
      parties.push({
        date,
        employeeId: request.targetEmpId,
        name: targetName,
        role: roles.target,
        ...partnerShift,
      });
    }
  } else if (askerShift) {
    parties.push({
      date: request.requesterShiftDate,
      employeeId: request.targetEmpId,
      name: targetName,
      role: roles.target,
      ...askerShift,
    });
  }
  return parties;
}
