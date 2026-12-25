import type { ShiftRequestStatus, ShiftRequestType } from "./requests";
import { isAwaitingRecipient, isOwnShiftRequest } from "./shift-request-copy";

/**
 * The Requests view on web and mobile (owner, 2026-12-08): one page of
 * sections, most urgent first, each a list in soonest-shift order. A
 * section's See all is the same list, filtered, by day and paged.
 */
export type RequestSectionKey = "needs-you" | "yours" | "open-shifts" | "team";

export const REQUEST_SECTION_ORDER: readonly RequestSectionKey[] = [
  "needs-you",
  "yours",
  "open-shifts",
  "team",
];

export const REQUEST_SECTION_TITLES: Record<RequestSectionKey, string> = {
  "needs-you": "Needs you",
  yours: "Your requests",
  "open-shifts": "Open shifts",
  team: "Team requests",
};

/**
 * How many of each section the page shows before See all. Every count reads
 * the same way, a single request included (owner, 2026-12-23).
 */
export const REQUEST_SECTION_PREVIEW: Record<RequestSectionKey, number> = {
  "needs-you": 5,
  yours: 5,
  "open-shifts": 3,
  team: 3,
};

/** How many a See all page adds each time. */
export const REQUEST_PAGE_SIZE = 25;

interface ShiftTimes {
  startTime?: string | null;
  segments?: ReadonlyArray<{ startTime?: string | null }> | null;
}

export interface SectionableRequest {
  id: string;
  type: ShiftRequestType;
  status: ShiftRequestStatus;
  requesterEmpId: string;
  requesterName: string;
  requesterShiftDate: string;
  targetEmpId: string | null;
  targetName: string | null;
  targetShiftDate: string | null;
  /** Set on the open shift an approved call-off leaves. */
  parentRequestId?: string | null;
  /** They offered to work an open shift, rather than giving up one of theirs. */
  volunteered?: boolean;
  createdAt: string;
  requesterPresentation?: ShiftTimes | null;
  targetPresentation?: ShiftTimes | null;
}

export interface RequestViewer {
  /** The viewer's employee record, or null when they are on nobody's schedule. */
  employeeId: string | null;
  canApprove: boolean;
}

const isActive = (request: SectionableRequest) =>
  request.status === "open" || request.status === "pending_approval";

/**
 * Waits on the viewer's answer: a teammate's ask aimed at them, or a request
 * they approve. Nobody decides their own request.
 */
export function isRequestNeedingYou(request: SectionableRequest, viewer: RequestViewer): boolean {
  if (!isActive(request)) return false;
  const asked = viewer.employeeId != null && request.targetEmpId === viewer.employeeId;
  if (asked && isAwaitingRecipient(request)) return true;
  return (
    viewer.canApprove &&
    request.status === "pending_approval" &&
    !isOwnShiftRequest(request, viewer.employeeId)
  );
}

/** The earlier of the request's shifts: the day it becomes urgent. */
export function soonestShiftDate(request: SectionableRequest): string {
  const target = request.targetShiftDate;
  return target != null && target < request.requesterShiftDate
    ? target
    : request.requesterShiftDate;
}

/** When that soonest shift starts, "15:00:00"; null with no set hours. */
export function soonestShiftStart(request: SectionableRequest): string | null {
  const shift =
    soonestShiftDate(request) === request.requesterShiftDate
      ? request.requesterPresentation
      : request.targetPresentation;
  const segment = shift?.segments?.find(({ startTime }) => startTime);
  return segment?.startTime ?? shift?.startTime ?? null;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
// No set hours sorts after every clock time.
const startOrder = (request: SectionableRequest) => soonestShiftStart(request) ?? "~";

/** Soonest shift first, by day then start, then the oldest ask, then a stable tie-break. */
export function compareBySoonestShift(a: SectionableRequest, b: SectionableRequest): number {
  return (
    soonestShiftDate(a).localeCompare(soonestShiftDate(b)) ||
    compareText(startOrder(a), startOrder(b)) ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

export interface RequestSectionsInput<T extends SectionableRequest> {
  /** Every active request the viewer can see. */
  visible: readonly T[];
  /** Requests the viewer asked for. */
  mine: readonly T[];
  /** Shifts the viewer could claim. */
  openShifts: readonly T[];
  /** Whether the viewer sees everyone's requests, and so Team requests. */
  canSeeTeam: boolean;
}

/**
 * Each active request lands in exactly one section: what needs the viewer
 * first, then their own, then what they could claim, then the team's.
 */
export function splitRequestSections<T extends SectionableRequest>(
  input: RequestSectionsInput<T>,
  viewer: RequestViewer,
): Record<RequestSectionKey, T[]> {
  const placed = new Set<string>();
  const take = (rows: readonly T[], keep: (request: T) => boolean) => {
    const out: T[] = [];
    for (const request of rows) {
      if (placed.has(request.id) || !isActive(request) || !keep(request)) continue;
      placed.add(request.id);
      out.push(request);
    }
    return out.sort(compareBySoonestShift);
  };
  const involvesViewer = (request: T) =>
    viewer.employeeId != null &&
    (isOwnShiftRequest(request, viewer.employeeId) || request.targetEmpId === viewer.employeeId);
  // They called this shift off, so it's neither theirs nor one they can claim.
  const calledOffByViewer = (request: T) =>
    viewer.employeeId != null &&
    request.requesterEmpId === viewer.employeeId &&
    request.parentRequestId != null;

  const needsYou = take([...input.mine, ...input.visible, ...input.openShifts], (request) =>
    isRequestNeedingYou(request, viewer),
  );
  const yours = take(input.mine, (request) => !calledOffByViewer(request));
  const openShifts = take(
    input.openShifts,
    (request) => !involvesViewer(request) && !calledOffByViewer(request),
  );
  const team = input.canSeeTeam ? take(input.visible, (request) => !involvesViewer(request)) : [];
  return { "needs-you": needsYou, yours, "open-shifts": openShifts, team };
}

export interface RequestFilters {
  types?: readonly ShiftRequestType[];
  focusAreaIds?: readonly number[];
  /** People on either side of the request. */
  people?: readonly string[];
}

/**
 * Narrows a section's list. Each filter is off while empty; a request matches
 * a filter when it matches any choice in it, and must match every filter on.
 */
export function filterRequests<T extends SectionableRequest>(
  rows: readonly T[],
  filters: RequestFilters,
  focusAreasOf: (request: T) => ReadonlyArray<number | null>,
): T[] {
  return rows.filter((request) => {
    if (filters.types?.length && !filters.types.includes(request.type)) return false;
    if (
      filters.people?.length &&
      !filters.people.includes(request.requesterEmpId) &&
      !(request.targetEmpId != null && filters.people.includes(request.targetEmpId))
    ) {
      return false;
    }
    if (
      filters.focusAreaIds?.length &&
      !focusAreasOf(request).some((id) => id != null && filters.focusAreaIds!.includes(id))
    ) {
      return false;
    }
    return true;
  });
}

/** How many requests carry each key; a request counts once per key. */
export function countRequestsBy<T, K>(
  rows: readonly T[],
  keysOf: (request: T) => ReadonlyArray<K | null | undefined>,
): Map<K, number> {
  const counts = new Map<K, number>();
  for (const request of rows) {
    for (const key of new Set(keysOf(request))) {
      if (key == null) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}
