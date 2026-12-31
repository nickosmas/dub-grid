// The requests involving one person (the staff page's Requests tab, item
// 55f): their pickups, swaps and call-offs, and their account requests.

import {
  canAnswerPeopleRequest,
  describeFinishedShiftRequest,
  describeOwnShiftRequest,
  describePastPeopleRequest,
  describePeopleRequestAsk,
  describeShiftRequestHistory,
  describeShiftRequestWaitingOn,
  isRequestNeedingYou,
  PEOPLE_REQUEST_OUTCOMES,
  peopleRequestDay,
  peopleRequestSettledAt,
  readShiftRequestNote,
  shiftRequestEventsFromRequest,
  type ShiftRequestStep,
} from "@dubgrid/domain";
import { formatScheduleDateLabel } from "@dubgrid/schedule-core";
import { describeSwapShifts } from "@/lib/shift-request-rows";
import type { ProfileChangeRequest } from "@/features/account/client/api";
import type { ShiftJobSegment, ShiftRequest } from "@/types";

export interface PersonRequestRow {
  key: string;
  /** "Swap with Owen Lee", "Sick call-off", "Change name to Ana Ruiz". */
  title: string;
  /** The shifts it is about; null for an account request. */
  detail: string | null;
  /** When it was asked, or answered once it has been, as a moment. */
  at: string;
  /** The organization's day of `at`. */
  day: string;
  /** Not decided yet, whoever it waits on. */
  waiting: boolean;
  /** Waits on the viewer's own answer. */
  needsViewer: boolean;
  /** Who a waiting request waits on. */
  waitingOn: string | null;
  /** "Approved", "Declined", once it isn't waiting. */
  outcome: string | null;
  approved: boolean;
  steps: ShiftRequestStep[];
  reason: string | null;
  /** The manager's note on a shift request. */
  note: { from: string | null; text: string } | null;
  /** Where a shift request is answered; an account request is answered in place. */
  reviewHref: string | null;
  /** The account request itself. */
  request: ProfileChangeRequest | null;
}

export interface PersonRequestContext {
  /** Shift names with their focus area where another area shares the name. */
  shiftLabelById?: ReadonlyMap<number, string>;
  absenceNameOf?: (absenceTypeId: number) => string | null;
  /** The viewer's own employee, named "you" as the other side of a request. */
  viewerEmpId?: string | null;
  viewerUserId?: string | null;
  timeZone?: string | null;
  /** Today in the organization: a shift more than 6 months away shows its year. */
  todayDate?: string | null;
  viewerCanApproveShifts?: boolean;
  viewerCanManageEmployees?: boolean;
  viewerIsSuperAdmin?: boolean;
}

const SHIFT_OUTCOMES: Partial<Record<ShiftRequest["status"], string>> = {
  approved: "Approved",
  rejected: "Declined",
  cancelled: "Canceled",
  expired: "Expired",
};

function shiftNames(
  segments: ShiftJobSegment[] | null | undefined,
  fallback: string | null,
  shiftLabelById: ReadonlyMap<number, string> | undefined,
): string {
  const names = (segments ?? [])
    .map(
      (segment) =>
        (segment.shiftId != null ? shiftLabelById?.get(segment.shiftId) : undefined) ??
        segment.shiftName,
    )
    .filter((name): name is string => Boolean(name));
  return names.length > 0 ? names.join(", ") : (fallback ?? "");
}

function shiftRow(
  employeeId: string,
  request: ShiftRequest,
  nameOfUser: (userId: string) => string | null,
  context: PersonRequestContext,
): PersonRequestRow {
  const isTarget = request.targetEmpId === employeeId && request.requesterEmpId !== employeeId;
  const asker = {
    shift: shiftNames(
      request.requesterSegments,
      request.requesterShiftLabel,
      context.shiftLabelById,
    ),
    date: request.requesterShiftDate,
  };
  const asked = {
    shift: shiftNames(request.targetSegments, request.targetShiftLabel, context.shiftLabelById),
    date: request.targetShiftDate,
  };
  const [own, other] = isTarget ? [asked, asker] : [asker, asked];
  // A pickup is about one shift, filed under whoever gives it up.
  const about = own.date ? own : other;
  const today = context.todayDate ?? null;
  const detail =
    request.type === "swap" && own.date && other.date
      ? describeSwapShifts(
          { ...own, date: own.date },
          { ...other, date: other.date },
          today ?? own.date,
        )
      : [about.shift, about.date ? formatScheduleDateLabel(about.date, today) : null]
          .filter(Boolean)
          .join(", ");

  const youAs = (empId: string | null, name: string | null) =>
    empId !== null && empId === context.viewerEmpId ? "you" : name;
  const waiting = request.status === "pending_approval" || request.status === "open";
  const adminName =
    request.adminName ?? (request.adminUserId ? nameOfUser(request.adminUserId) : null);
  const events = request.history?.length
    ? request.history
    : shiftRequestEventsFromRequest({ ...request, adminName });
  const viewerEmpId = context.viewerEmpId ?? null;
  const story = waiting
    ? {
        steps: describeShiftRequestHistory(request, events, viewerEmpId, context.timeZone),
        reason: null,
      }
    : describeFinishedShiftRequest(request, events, viewerEmpId, context.timeZone);
  const note = readShiftRequestNote(request.adminNote);
  const needsViewer = isRequestNeedingYou(request, {
    employeeId: viewerEmpId,
    canApprove: context.viewerCanApproveShifts === true,
  });
  const at = waiting ? request.createdAt : (request.resolvedAt ?? request.updatedAt);

  return {
    key: `shift-${request.id}`,
    title: describeOwnShiftRequest(
      {
        ...request,
        requesterName: youAs(request.requesterEmpId, request.requesterName) ?? "",
        targetName: youAs(request.targetEmpId, request.targetName),
      },
      employeeId,
      request.absenceTypeId == null
        ? null
        : (context.absenceNameOf?.(request.absenceTypeId) ?? null),
    ),
    detail: detail || null,
    at,
    day: peopleRequestDay(at, context.timeZone),
    waiting,
    needsViewer,
    waitingOn: !waiting
      ? null
      : needsViewer
        ? "Waiting on you"
        : request.status === "open"
          ? describeShiftRequestWaitingOn(request)
          : "Waiting for approval",
    outcome: SHIFT_OUTCOMES[request.status] ?? null,
    approved: request.status === "approved",
    steps: story.steps,
    reason: story.reason,
    note: note?.kind === "manager" ? { from: adminName, text: note.text } : null,
    reviewHref: needsViewer ? `/schedule?requests=approval&requestId=${request.id}` : null,
    request: null,
  };
}

function peopleRow(request: ProfileChangeRequest, context: PersonRequestContext): PersonRequestRow {
  const waiting = request.status === "pending";
  const needsViewer = canAnswerPeopleRequest(request, {
    userId: context.viewerUserId ?? null,
    canManageEmployees: context.viewerCanManageEmployees === true,
    isSuperAdmin: context.viewerIsSuperAdmin === true,
  });
  const at = peopleRequestSettledAt(request);
  return {
    key: `people-${request.id}`,
    title: waiting ? describePeopleRequestAsk(request) : describePastPeopleRequest(request),
    detail: null,
    at,
    day: peopleRequestDay(at, context.timeZone),
    waiting,
    needsViewer,
    waitingOn: !waiting ? null : needsViewer ? "Waiting on you" : "Waiting for approval",
    outcome: waiting ? null : PEOPLE_REQUEST_OUTCOMES[request.status],
    approved: request.status === "approved",
    steps: [],
    reason: null,
    note: null,
    reviewHref: null,
    request,
  };
}

/**
 * What waits first, the longest waiting on top, then what was answered, the
 * latest on top. `nameOfUser` turns a manager's user id into their name; a
 * decision by someone it can't name shows no decider.
 */
export function buildPersonRequestRows(
  employeeId: string,
  shiftRequests: readonly ShiftRequest[],
  peopleRequests: readonly ProfileChangeRequest[],
  nameOfUser: (userId: string) => string | null,
  context: PersonRequestContext = {},
): { waiting: PersonRequestRow[]; past: PersonRequestRow[] } {
  const rows = [
    ...shiftRequests.map((request) => shiftRow(employeeId, request, nameOfUser, context)),
    ...peopleRequests
      .filter((request) => request.requesterEmployeeId === employeeId)
      .map((request) => peopleRow(request, context)),
  ];
  const oldestFirst = (a: PersonRequestRow, b: PersonRequestRow) =>
    Date.parse(a.at) - Date.parse(b.at) || a.key.localeCompare(b.key);
  return {
    waiting: rows.filter((row) => row.waiting).sort(oldestFirst),
    past: rows.filter((row) => !row.waiting).sort((a, b) => oldestFirst(b, a)),
  };
}

/** Rows answered inside a period. */
export function requestRowsInRange(
  rows: readonly PersonRequestRow[],
  range: { startDate: string; endDate: string },
): PersonRequestRow[] {
  return rows.filter((row) => row.day >= range.startDate && row.day <= range.endDate);
}

/** The day of the request closest to a period it isn't in, for a way out of an empty one. */
export function nearestRequestDate(
  rows: readonly PersonRequestRow[],
  range: { startDate: string; endDate: string },
): string | null {
  const distance = (date: string) =>
    Math.abs(
      Date.parse(date) - Date.parse(date < range.startDate ? range.startDate : range.endDate),
    );
  return rows.reduce<string | null>(
    (nearest, row) =>
      nearest === null || distance(row.day) < distance(nearest) ? row.day : nearest,
    null,
  );
}
