import { type AssignmentContext, fetchAssignmentContext } from "@/lib/server/schedule-context";
import { buildCellTimeRanges } from "@/lib/schedule-cell-times";
import {
  createAssignmentDefinitionIdByPairMap,
  createShiftJobCompatibilityMaps,
  type SegmentCompatibilityMaps,
} from "@/lib/shift-job-segments";
import type { getServiceClient } from "@/lib/supabase-service";

export async function fetchAssignmentIdByPairMap(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
): Promise<Map<string, number>> {
  const { assignments } = await fetchAssignmentContext(serviceClient, orgId);

  return createAssignmentDefinitionIdByPairMap(assignments);
}

export async function fetchAssignmentLabelMap(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
): Promise<Map<number, string>> {
  const { assignments } = await fetchAssignmentContext(serviceClient, orgId);

  return new Map(
    assignments.map((assignment) => [assignment.id, assignment.label || assignment.name]),
  );
}

/** Both maps from one read, for a path that needs the ids and the labels, with each cell's hours. */
export async function fetchAssignmentIdAndLabelMaps(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
): Promise<{
  assignmentIdByPair: Map<string, number>;
  assignmentLabelMap: Map<number, string>;
  timeRangesOf: ReturnType<typeof buildCellTimeRanges>;
}> {
  const { assignments, shiftCategories } = await fetchAssignmentContext(serviceClient, orgId);

  return {
    assignmentIdByPair: createAssignmentDefinitionIdByPairMap(assignments),
    assignmentLabelMap: new Map(
      assignments.map((assignment) => [assignment.id, assignment.label || assignment.name]),
    ),
    timeRangesOf: buildCellTimeRanges(assignments, shiftCategories),
  };
}

/**
 * Pair map plus the compatibility maps that spell shift/job names onto a
 * stored cell's segments. Read paths that only need assignment IDs can stay on
 * {@link fetchAssignmentIdByPairMap}; anything rendering segment names needs
 * this, or every segment comes back nameless.
 */
export async function fetchSegmentResolutionMaps(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
): Promise<{
  assignmentIdByPair: Map<string, number>;
  segmentCompatibility: SegmentCompatibilityMaps;
}> {
  return segmentResolutionMapsFrom(await fetchAssignmentContext(serviceClient, orgId));
}

/** {@link fetchSegmentResolutionMaps} from a context already read. */
export function segmentResolutionMapsFrom({
  assignments,
  shiftCategories,
  jobs,
}: AssignmentContext): {
  assignmentIdByPair: Map<string, number>;
  segmentCompatibility: SegmentCompatibilityMaps;
} {
  return {
    assignmentIdByPair: createAssignmentDefinitionIdByPairMap(assignments),
    segmentCompatibility: createShiftJobCompatibilityMaps({
      assignments,
      shiftCategories,
      jobs,
      shiftDisplayMode: "code",
    }),
  };
}

export { fetchShiftChangeResolvers } from "@/lib/server/schedule-context";

/** Assignment id to label, from a context already read. */
export function assignmentLabelMapFrom({ assignments }: AssignmentContext): Map<number, string> {
  return new Map(
    assignments.map((assignment) => [assignment.id, assignment.label || assignment.name]),
  );
}
