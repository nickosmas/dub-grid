import type {
  MobileShiftRequest,
  ResolvedSchedulePresentation,
  ScheduleCellState,
} from "@dubgrid/contracts";
import { shiftRequestAsker } from "@dubgrid/domain";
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
  | "requesterAvatarColor"
  | "requesterShiftDate"
  | "requesterState"
  | "requesterPresentation"
  | "targetEmpId"
  | "targetName"
  | "targetAvatarColor"
  | "targetShiftDate"
  | "targetState"
  | "targetPresentation"
  | "absenceTypeId"
  | "parentRequestId"
>;

/** A request's person on one day's roster. */
export type RequestParty = DayRosterParty & { date: string };

/** Whose face stands for a request: whoever is really asking. */
export function requestAskerFace(
  request: Pick<
    PartyRequest,
    | "requesterEmpId"
    | "requesterName"
    | "requesterAvatarColor"
    | "targetEmpId"
    | "targetName"
    | "targetAvatarColor"
    | "parentRequestId"
  >,
) {
  const { employeeId, name } = shiftRequestAsker(request);
  return {
    id: employeeId,
    name,
    avatarColor:
      employeeId === request.requesterEmpId
        ? request.requesterAvatarColor
        : request.targetAvatarColor,
  };
}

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
 * The people a request involves who work the shift it touches: the asker on
 * their own shift, and a swap partner on theirs. Whoever would cover, claim or
 * volunteer isn't working it, and someone whose call-off left it open no
 * longer is, so neither is listed. The reader is "You".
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
  // A volunteer asks for an open shift, and a call-off's open shift is one
  // its asker has left: neither works the shift.
  const askerWorksIt = request.parentRequestId == null && roles.requester !== "Volunteering";
  if (askerShift && askerWorksIt) {
    parties.push({
      date: request.requesterShiftDate,
      employeeId: request.requesterEmpId,
      name: named(request.requesterEmpId, request.requesterName),
      faceName: request.requesterName,
      avatarColor: request.requesterAvatarColor ?? null,
      role: roles.requester,
      ...askerShift,
    });
  }

  if (request.type !== "swap" || request.targetEmpId == null || roles.target == null) {
    return parties;
  }
  const targetName = named(request.targetEmpId, request.targetName ?? "A teammate");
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
      faceName: request.targetName ?? targetName,
      avatarColor: request.targetAvatarColor ?? null,
      role: roles.target,
      ...partnerShift,
    });
  }
  return parties;
}

/**
 * Each day the request touches and the shift on it the request is about: the
 * asker's on their date, the other person's on theirs (both when it's one day).
 */
export function requestDays(
  request: MobileShiftRequest,
): { date: string; shifts: ReadonlySet<string> }[] {
  const days = new Map<string, Set<string>>();
  const add = (
    date: string | null,
    state: MobileShiftRequest["requesterState"] | null | undefined,
    presentation: MobileShiftRequest["requesterPresentation"] | null | undefined,
  ) => {
    if (!date || !state || !presentation) return;
    const shifts = days.get(date) ?? new Set<string>();
    days.set(date, shifts);
    const key = shiftRosterKey(state, presentation);
    if (key) shifts.add(key);
  };
  add(request.requesterShiftDate, request.requesterState, request.requesterPresentation);
  add(request.targetShiftDate, request.targetState, request.targetPresentation);
  return [...days].map(([date, shifts]) => ({ date, shifts }));
}
