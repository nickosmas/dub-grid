// The requests involving one person (the staff page's Requests tab, item
// 55f): their pickups, swaps and call-offs, and their profile change requests.

import {
  describeShiftRequestWaitingOn,
  formatShiftRequestStatusLabel,
  isRequestNeedingYou,
} from "@dubgrid/domain";
import { formatScheduleDateLabel } from "@dubgrid/schedule-core";
import { formatShiftRequestTypeLabel } from "@/lib/client-facing";
import type { ProfileChangeRequest } from "@/features/account/client/api";
import type { ShiftJobSegment, ShiftRequest } from "@/types";

export type RequestTone = "warning" | "info" | "success" | "danger" | "neutral";

export interface PersonRequestRow {
  key: string;
  type: string;
  /** "Sat, Nov 8 · Evening Shift" */
  details: string;
  /** "with Margaret Sullivan", the changes asked for, or null. */
  secondary: string | null;
  /** ISO day the request was sent. */
  sentDate: string;
  state: string;
  tone: RequestTone;
  /** Who approved or declined it, when known. */
  decidedBy: string | null;
  /** Not decided yet, whoever it waits on. */
  waiting: boolean;
  /** Waits on the viewer's own answer. */
  needsViewer: boolean;
  /** Where the viewer answers it. */
  reviewHref: string;
}

function shiftNames(
  segments: ShiftJobSegment[] | null | undefined,
  fallback: string | null,
  shiftLabelById: ReadonlyMap<number, string> | undefined,
) {
  const names = (segments ?? [])
    .map(
      (segment) =>
        (segment.shiftId != null ? shiftLabelById?.get(segment.shiftId) : undefined) ??
        segment.shiftName,
    )
    .filter((name): name is string => Boolean(name));
  return names.length > 0 ? names.join(", ") : fallback;
}

const SHIFT_TONES: Record<string, RequestTone> = {
  pending_approval: "warning",
  open: "info",
  approved: "success",
  rejected: "danger",
};

const CHANGE_LABELS: Record<string, string> = {
  firstName: "First name",
  lastName: "Last name",
  employmentType: "Employment",
  certificationId: "Certification",
  focusAreaIds: "Schedule areas",
  roleIds: "Roles",
  departmentIds: "Departments",
};

const PROFILE_STATES: Record<ProfileChangeRequest["status"], { label: string; tone: RequestTone }> =
  {
    pending: { label: "Awaiting approval", tone: "warning" },
    approved: { label: "Approved", tone: "success" },
    rejected: { label: "Declined", tone: "danger" },
    cancelled: { label: "Canceled", tone: "neutral" },
  };

/**
 * One list, newest first. `nameOfUser` turns a manager's user id into their
 * name; a decision by someone it can't name shows no decider.
 */
export function buildPersonRequestRows(
  employeeId: string,
  shiftRequests: readonly ShiftRequest[],
  profileRequests: readonly ProfileChangeRequest[],
  nameOfUser: (userId: string) => string | null,
  labels: {
    focusAreaLabel?: string;
    /** Shift names with their focus area where another area shares the name. */
    shiftLabelById?: ReadonlyMap<number, string>;
    /** The viewer's own employee, named "you" as the other side of a request. */
    viewerEmpId?: string | null;
    /** Today in the organization: a shift more than 6 months away shows its year. */
    todayDate?: string | null;
    viewerCanApproveShifts?: boolean;
    viewerCanManageEmployees?: boolean;
  } = {},
): PersonRequestRow[] {
  const rows: PersonRequestRow[] = [];

  for (const request of shiftRequests) {
    const isTarget = request.targetEmpId === employeeId && request.requesterEmpId !== employeeId;
    const ownDate = isTarget ? request.targetShiftDate : request.requesterShiftDate;
    const ownShift = isTarget
      ? shiftNames(request.targetSegments, request.targetShiftLabel, labels.shiftLabelById)
      : shiftNames(request.requesterSegments, request.requesterShiftLabel, labels.shiftLabelById);
    const otherEmpId = isTarget ? request.requesterEmpId : request.targetEmpId;
    const other =
      otherEmpId && otherEmpId === labels.viewerEmpId
        ? "you"
        : isTarget
          ? request.requesterName
          : request.targetName;
    rows.push({
      key: `shift-${request.id}`,
      type: formatShiftRequestTypeLabel(request.type),
      details: [ownDate ? formatScheduleDateLabel(ownDate, labels.todayDate) : null, ownShift]
        .filter(Boolean)
        .join(" · "),
      secondary: other ? (isTarget ? `from ${other}` : `with ${other}`) : null,
      sentDate: request.createdAt.slice(0, 10),
      state:
        request.status === "open"
          ? describeShiftRequestWaitingOn(request)
          : formatShiftRequestStatusLabel(request.status),
      tone: SHIFT_TONES[request.status] ?? "neutral",
      decidedBy:
        request.adminUserId && (request.status === "approved" || request.status === "rejected")
          ? nameOfUser(request.adminUserId)
          : null,
      waiting: request.status === "pending_approval" || request.status === "open",
      needsViewer: isRequestNeedingYou(request, {
        employeeId: labels.viewerEmpId ?? null,
        canApprove: labels.viewerCanApproveShifts === true,
      }),
      reviewHref: `/schedule?requests=approval&requestId=${request.id}`,
    });
  }

  for (const request of profileRequests) {
    if (request.requesterEmployeeId !== employeeId) continue;
    const changed = Object.keys(request.requestedChanges ?? {})
      .map((key) =>
        key === "focusAreaIds" && labels.focusAreaLabel
          ? labels.focusAreaLabel
          : CHANGE_LABELS[key],
      )
      .filter(Boolean);
    rows.push({
      key: `profile-${request.id}`,
      type: request.type === "account_deletion" ? "Account deletion" : "Profile change",
      details:
        request.type === "account_deletion"
          ? "Delete their account"
          : changed.join(", ") || "Profile",
      secondary: request.requestNote || null,
      sentDate: request.createdAt.slice(0, 10),
      state: PROFILE_STATES[request.status].label,
      tone: PROFILE_STATES[request.status].tone,
      decidedBy:
        request.resolverUserId && (request.status === "approved" || request.status === "rejected")
          ? nameOfUser(request.resolverUserId)
          : null,
      waiting: request.status === "pending",
      needsViewer: request.status === "pending" && labels.viewerCanManageEmployees === true,
      reviewHref: "/people",
    });
  }

  return rows.sort((a, b) => b.sentDate.localeCompare(a.sentDate) || a.key.localeCompare(b.key));
}

/** Rows sent inside a period. */
export function requestRowsInRange(
  rows: readonly PersonRequestRow[],
  range: { startDate: string; endDate: string },
): PersonRequestRow[] {
  return rows.filter((row) => row.sentDate >= range.startDate && row.sentDate <= range.endDate);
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
      nearest === null || distance(row.sentDate) < distance(nearest) ? row.sentDate : nearest,
    null,
  );
}
