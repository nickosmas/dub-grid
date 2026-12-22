import type { MobileShiftRequest } from "@dubgrid/contracts";
import type { RequestGlyph } from "@dubgrid/design-tokens";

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
 * `hasPendingRequestOn`; `findPendingRequestOn` gives the request itself.
 */
export function pendingRequestDays(requests: readonly PendingRequestFields[]): Set<string> {
  const keys = new Set<string>();
  for (const request of requests) {
    for (const { dayKey, shift } of waitingShifts(request)) {
      keys.add(namesShift(shift) ? shiftKey(dayKey, shift) : dayKey);
    }
  }
  return keys;
}

/** The shifts a waiting request is on, by day: none once it is decided. */
function waitingShifts(
  request: PendingRequestFields,
): Array<{ dayKey: string; shift: RequestShift | null | undefined }> {
  if (!WAITING.has(request.status)) return [];
  if (request.parentRequestId != null) return [];
  const volunteer =
    request.type === "pickup" &&
    request.targetEmpId == null &&
    request.status === "pending_approval";
  if (volunteer) return [];
  const shifts = [
    {
      dayKey: pendingRequestDayKey(request.requesterEmpId, request.requesterShiftDate),
      shift: request.requesterPresentation?.segments?.[0],
    },
  ];
  if (request.type === "swap" && request.targetEmpId) {
    shifts.push({
      dayKey: pendingRequestDayKey(
        request.targetEmpId,
        request.targetShiftDate ?? request.requesterShiftDate,
      ),
      shift: request.targetPresentation?.segments?.[0],
    });
  }
  return shifts;
}

/**
 * The waiting request on a person's shift that day, by the same rules as
 * `pendingRequestDays`: with no shift given, any on the day.
 */
export function findPendingRequestOn<T extends PendingRequestFields>(
  requests: readonly T[],
  employeeId: string,
  date: string,
  shift?: RequestShift | null,
): T | null {
  const dayKey = pendingRequestDayKey(employeeId, date);
  return (
    requests.find((request) =>
      waitingShifts(request).some(
        (marked) =>
          marked.dayKey === dayKey &&
          (!namesShift(marked.shift) || !namesShift(shift) || isRequestShift(marked.shift, shift)),
      ),
    ) ?? null
  );
}

export type PendingRequestBannerTone = "teammate" | "manager";

export interface PendingRequestBanner {
  tone: PendingRequestBannerTone;
  glyph: RequestGlyph;
  title: string;
  line: string;
}

type BannerRequest = Pick<
  MobileShiftRequest,
  "type" | "status" | "requesterEmpId" | "requesterName" | "targetEmpId" | "targetName"
>;

/** A waiting request as a shift card's banner needs it. */
export type PendingBannerRequest = BannerRequest & Pick<MobileShiftRequest, "id">;

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/**
 * A waiting request on its own shift, drawn as an approved one is (owner,
 * 2026-12-16): the title says what it is, the line who it waits on. Slate
 * while a teammate must answer, amber while a manager must, as on web.
 */
export function describePendingRequestBanner(
  request: BannerRequest,
  viewerEmployeeId: string | null,
): PendingRequestBanner {
  const viewerIsTarget = viewerEmployeeId != null && viewerEmployeeId === request.targetEmpId;
  const other = viewerIsTarget ? request.requesterName : request.targetName;
  // A call-off waits only on a manager.
  const tone: PendingRequestBannerTone =
    request.status === "open" && request.type !== "calloff" ? "teammate" : "manager";

  const title =
    request.type === "calloff"
      ? "Call-off"
      : request.type === "swap"
        ? other
          ? `Swap with ${other}`
          : "Swap"
        : request.targetName
          ? `Offered to ${request.targetName}`
          : "Offered for pickup";
  const glyph: RequestGlyph =
    request.type === "swap" ? "arrows" : request.type === "calloff" ? "arrow_down" : "arrow_out";

  let line: string;
  if (tone === "teammate") {
    line = viewerIsTarget
      ? "Waiting for your answer"
      : request.targetName
        ? `Waiting for ${firstName(request.targetName)}`
        : "Waiting for someone to pick it up";
  } else if (request.type === "calloff" || !request.targetName) {
    line = "Waiting for a manager";
  } else {
    const who = viewerIsTarget ? "You" : firstName(request.targetName);
    line = `${who} accepted, waiting for a manager`;
  }
  return { tone, glyph, title, line };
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
