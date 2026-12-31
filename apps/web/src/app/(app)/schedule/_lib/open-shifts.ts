import type {
  AssignmentDefinition,
  CoverageGap,
  Employee,
  GridOpenShift,
  JobDefinition,
  NamedItem,
  ShiftCategory,
  ShiftRequest,
} from "@/types";
import { formatDateKey } from "@/lib/utils";
import { isEmployeeQualifiedForAssignmentDefinition } from "@/lib/assignable-shifts";

type EmployeeEligibilityInput = Pick<Employee, "certificationId" | "focusAreaIds" | "roleIds">;

interface IsEmployeeEligibleForOpenShiftContext {
  assignmentById: Map<number, AssignmentDefinition>;
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  orgRoles?: NamedItem[];
}

/**
 * Whether an employee is personally qualified (focus area + role + cert) for
 * at least one of the given assignment definitions. Used to gate both open
 * shift visibility (for plain staff) and claim-flow click routing (for
 * scheduler/admin viewers who see every open shift but may not be personally
 * eligible for a specific one).
 */
export function isEmployeeEligibleForOpenShift(
  candidateAssignmentIds: number[],
  employee: EmployeeEligibilityInput | null,
  context: IsEmployeeEligibleForOpenShiftContext,
): boolean {
  if (!employee) return false;

  return candidateAssignmentIds.some((assignmentId) => {
    const assignment = context.assignmentById.get(assignmentId);
    if (!assignment) return false;
    return isEmployeeQualifiedForAssignmentDefinition(employee, {
      assignment,
      shiftCategories: context.shiftCategories,
      jobs: context.jobs,
      orgRoles: context.orgRoles,
    });
  });
}

/**
 * Whether the board offers Claim on a pickup: qualified for the shift, as the
 * grid asks, and free while it runs. Asked by name, a teammate answers instead.
 */
export function canClaimPickup(
  request: Pick<
    ShiftRequest,
    | "requesterEmpId"
    | "targetEmpId"
    | "requesterAssignmentDefinitionIds"
    | "requesterShiftDate"
    | "requesterCustomStartTime"
    | "requesterCustomEndTime"
  >,
  employee: (EmployeeEligibilityInput & { id: string }) | null,
  context: IsEmployeeEligibleForOpenShiftContext & {
    hasConflict: (
      assignmentIds: number[],
      date: Date,
      customStartTime: string | null,
      customEndTime: string | null,
    ) => boolean;
  },
): boolean {
  if (!employee || request.requesterEmpId === employee.id || request.targetEmpId != null) {
    return false;
  }
  const assignmentIds = request.requesterAssignmentDefinitionIds;
  return (
    isEmployeeEligibleForOpenShift(assignmentIds, employee, context) &&
    !context.hasConflict(
      assignmentIds,
      new Date(`${request.requesterShiftDate}T00:00:00`),
      request.requesterCustomStartTime,
      request.requesterCustomEndTime,
    )
  );
}

interface SelectVisibleCoverageGapsInput {
  allCoverageGaps: CoverageGap[];
  publishedCoverageGaps: CoverageGap[];
  canEditShifts: boolean;
}

export function selectVisibleCoverageGaps({
  allCoverageGaps,
  publishedCoverageGaps,
  canEditShifts,
}: SelectVisibleCoverageGapsInput): CoverageGap[] {
  return canEditShifts ? allCoverageGaps : publishedCoverageGaps;
}

/** Where and when a gap is, which is all that matching a request to it needs. */
type GapPlace = Pick<CoverageGap, "date" | "focusAreaId" | "eligibleAssignmentDefinitionIds">;

interface CountPendingVolunteerRequestsForCoverageGapInput {
  gap: GapPlace;
  requests: ShiftRequest[];
  actionableAssignmentIds?: number[];
}

export function countPendingVolunteerRequestsForCoverageGap({
  gap,
  requests,
  actionableAssignmentIds = gap.eligibleAssignmentDefinitionIds,
}: CountPendingVolunteerRequestsForCoverageGapInput): number {
  const gapDate = formatDateKey(gap.date);
  const matchingRequestIds = new Set<string>();

  for (const request of requests) {
    if (
      request.type !== "pickup" ||
      request.status !== "pending_approval" ||
      request.targetEmpId != null ||
      request.parentRequestId != null ||
      request.requesterShiftDate !== gapDate ||
      request.requesterFocusAreaId !== gap.focusAreaId
    ) {
      continue;
    }

    if (
      request.requesterAssignmentDefinitionIds.some((assignmentId) =>
        actionableAssignmentIds.includes(assignmentId),
      )
    ) {
      matchingRequestIds.add(request.id);
    }
  }

  return matchingRequestIds.size;
}

/**
 * The places in a gap that a called-off shift already offers as an open shift
 * of its own, so one place is never listed, or filled, twice. A mentored one
 * counts as little as it does when worked.
 */
export function countCalledOffShiftsForCoverageGap({
  gap,
  calloffOpenShifts,
  mentoredCredit,
  actionableAssignmentIds = gap.eligibleAssignmentDefinitionIds,
}: {
  gap: GapPlace;
  calloffOpenShifts: readonly Pick<
    GridOpenShift,
    "date" | "focusAreaId" | "countedInAreaIds" | "assignmentIds" | "segments"
  >[];
  mentoredCredit: number;
  actionableAssignmentIds?: number[];
}): number {
  const gapDate = formatDateKey(gap.date);
  return calloffOpenShifts
    .filter(
      (openShift) =>
        openShift.date === gapDate &&
        (openShift.countedInAreaIds ?? [openShift.focusAreaId]).includes(gap.focusAreaId) &&
        openShift.assignmentIds.some((id) => actionableAssignmentIds.includes(id)),
    )
    .reduce(
      (sum, { segments }) =>
        sum + (segments?.every((s) => s.isMentored) && segments.length > 0 ? mentoredCredit : 1),
      0,
    );
}

interface HasPendingVolunteerRequestForCoverageGapInput extends CountPendingVolunteerRequestsForCoverageGapInput {
  employeeId: string | null;
}

export function hasPendingVolunteerRequestForCoverageGap({
  employeeId,
  gap,
  requests,
  actionableAssignmentIds = gap.eligibleAssignmentDefinitionIds,
}: HasPendingVolunteerRequestForCoverageGapInput): boolean {
  if (!employeeId) {
    return false;
  }

  const gapDate = formatDateKey(gap.date);

  return requests.some(
    (request) =>
      request.type === "pickup" &&
      request.status === "pending_approval" &&
      request.targetEmpId == null &&
      request.parentRequestId == null &&
      request.requesterEmpId === employeeId &&
      request.requesterShiftDate === gapDate &&
      request.requesterFocusAreaId === gap.focusAreaId &&
      request.requesterAssignmentDefinitionIds.some((assignmentId) =>
        actionableAssignmentIds.includes(assignmentId),
      ),
  );
}

interface BuildGridCalloffOpenShiftsFromRequestsInput {
  requests: ShiftRequest[];
  employees: Employee[];
  startDate: string;
  endDate: string;
  /** The viewer's own employee, named "you" as the caller or claimer. */
  viewerEmpId?: string | null;
}

export function buildGridCalloffOpenShiftsFromRequests({
  requests,
  employees,
  startDate,
  endDate,
  viewerEmpId = null,
}: BuildGridCalloffOpenShiftsFromRequestsInput): GridOpenShift[] {
  const areaIdsByEmployee = new Map(
    employees.map((employee) => [employee.id, employee.focusAreaIds]),
  );

  return requests.reduce<GridOpenShift[]>((openShifts, request) => {
    // A claimed one stays until a manager decides: it isn't filled yet.
    const claimed = request.status === "pending_approval" && request.targetEmpId != null;
    if (
      request.type !== "pickup" ||
      (request.status !== "open" && !claimed) ||
      request.parentRequestId == null ||
      request.requesterShiftDate < startDate ||
      request.requesterShiftDate > endDate
    ) {
      return openShifts;
    }

    // Work with no shift names no area: it's listed in the person's first one
    // and counts in each of them.
    const countedInAreaIds =
      request.requesterFocusAreaId == null
        ? areaIdsByEmployee.get(request.requesterEmpId)
        : undefined;
    const focusAreaId = request.requesterFocusAreaId ?? countedInAreaIds?.[0] ?? null;

    if (focusAreaId == null) {
      return openShifts;
    }

    openShifts.push({
      id: request.id,
      source: "calloff",
      date: request.requesterShiftDate,
      focusAreaId,
      countedInAreaIds,
      shiftIds: request.requesterShiftIds,
      jobIds: request.requesterJobIds,
      segments: request.requesterSegments,
      assignmentIds: request.requesterAssignmentDefinitionIds,
      assignmentLabel: request.requesterShiftLabel,
      customStartTime: request.requesterCustomStartTime,
      customEndTime: request.requesterCustomEndTime,
      calledOffBy:
        request.requesterEmpId === viewerEmpId ? "you" : request.requesterName || undefined,
      parentRequestId: request.parentRequestId,
      claimedBy: claimed
        ? request.targetEmpId === viewerEmpId
          ? "you"
          : request.targetName || "a teammate"
        : undefined,
      requestId: request.id,
      needed: 1,
    });

    return openShifts;
  }, []);
}

/**
 * Open shifts less the places a waiting volunteer or a called-off shift already
 * has, so Home counts each place once, as the Schedule does.
 */
export function withoutPlacesSpokenFor<T extends GapPlace & { needed: number }>(
  openShifts: T[],
  {
    requests,
    employees,
    mentoredCredit,
  }: { requests: ShiftRequest[]; employees: Employee[]; mentoredCredit: number },
): T[] {
  const calloffOpenShifts = buildGridCalloffOpenShiftsFromRequests({
    requests,
    employees,
    startDate: "0000-01-01",
    endDate: "9999-12-31",
  });
  return openShifts.flatMap((openShift) => {
    const needed =
      openShift.needed -
      countPendingVolunteerRequestsForCoverageGap({ gap: openShift, requests }) -
      countCalledOffShiftsForCoverageGap({ gap: openShift, calloffOpenShifts, mentoredCredit });
    return needed > 0 ? [{ ...openShift, needed }] : [];
  });
}

/**
 * Where an open shift comes from, so a scheduler can tell one a scheduler added,
 * which Remove takes back, from one their coverage requirements ask for.
 */
export function openShiftSourceText(
  openShift: Pick<GridOpenShift, "source" | "calledOffBy" | "needed">,
  added: number,
): string {
  if (openShift.source === "calloff") {
    return openShift.calledOffBy ? `Called off by ${openShift.calledOffBy}` : "From a call-off";
  }
  const needed = Math.max(1, openShift.needed ?? 1);
  if (added >= needed) return "Added by a scheduler";
  if (added > 0)
    return `${added} added by a scheduler, ${needed - added} from coverage requirements`;
  return "From coverage requirements";
}
