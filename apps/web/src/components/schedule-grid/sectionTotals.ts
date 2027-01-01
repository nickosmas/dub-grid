import type {
  AssignmentDefinition,
  CoverageRequirement,
  Employee,
  FocusArea,
  GridOpenShift,
  ShiftCategory,
} from "@/types";
import {
  computeDailyTallies,
  resolveRequirementByAssignment,
  resolveRequirementByJobShift,
} from "@/lib/schedule-logic";
import { formatDateKey } from "@/lib/utils";
import { shiftDisplayName } from "@dubgrid/domain";

export interface SectionTotalRow {
  categoryId: number;
  label: string;
  counts: number[];
}

type OpenShiftLike = Pick<GridOpenShift, "assignmentIds" | "date" | "needed" | "shiftIds">;

/** How many people the area's open shifts still ask for, by day and then shift. */
function openByDay(
  dates: readonly Date[],
  openShifts: readonly OpenShiftLike[],
  assignmentById: Map<number, AssignmentDefinition>,
): Map<number, number>[] {
  return dates.map((date) => {
    const dateKey = formatDateKey(date);
    const open = new Map<number, number>();
    for (const openShift of openShifts) {
      if (openShift.date !== dateKey) continue;
      const categoryId =
        assignmentById.get(openShift.assignmentIds[0])?.categoryId ?? openShift.shiftIds?.[0];
      if (categoryId == null) continue;
      open.set(categoryId, (open.get(categoryId) ?? 0) + (openShift.needed ?? 1));
    }
    return open;
  });
}

/** One row per shift, each day's count of people on it: the totals under an area, on screen and on paper. */
export function buildSectionTotalRows({
  dates,
  employees,
  assignmentIdsForKey = () => [],
  assignmentById,
  countableCodeIds,
  shiftCategories,
  focusAreas,
  sectionAreaId,
  openShifts = [],
}: {
  dates: readonly Date[];
  employees: Employee[];
  assignmentIdsForKey?: (empId: string, date: Date) => number[];
  assignmentById: Map<number, AssignmentDefinition>;
  countableCodeIds: Set<number>;
  shiftCategories: ShiftCategory[];
  focusAreas: readonly FocusArea[];
  sectionAreaId: number | undefined;
  /** The area's own; a shift nobody works yet still gets its row, in an area with staff. */
  openShifts?: readonly OpenShiftLike[];
}): SectionTotalRow[] {
  const categoryById = new Map(shiftCategories.map((category) => [category.id, category]));
  const countsByCategory = new Map<number, number[]>();
  dates.forEach((date, dayIndex) => {
    const tallies = computeDailyTallies(
      employees,
      date,
      assignmentIdsForKey,
      assignmentById,
      countableCodeIds,
    );
    for (const [key, byLabel] of Object.entries(tallies)) {
      const categoryId = Number(key);
      const counts = countsByCategory.get(categoryId) ?? dates.map(() => 0);
      counts[dayIndex] = Object.values(byLabel).reduce((sum, count) => sum + count, 0);
      countsByCategory.set(categoryId, counts);
    }
  });

  for (const open of employees.length ? openByDay(dates, openShifts, assignmentById) : []) {
    for (const categoryId of open.keys()) {
      if (!countsByCategory.has(categoryId)) {
        countsByCategory.set(
          categoryId,
          dates.map(() => 0),
        );
      }
    }
  }

  const orderOf = (id: number) => categoryById.get(id)?.sortOrder ?? Number.MAX_SAFE_INTEGER;
  const nameOf = (id: number) => categoryById.get(id)?.name ?? `Category ${id}`;
  return Array.from(countsByCategory, ([categoryId, counts]) => {
    const category = categoryById.get(categoryId);
    return {
      categoryId,
      // The section's heading already names its own area; only a guest's
      // shift from another area that shares a name needs its area.
      label: !category
        ? nameOf(categoryId)
        : category.focusAreaId != null && category.focusAreaId === sectionAreaId
          ? category.name
          : shiftDisplayName(
              category,
              shiftCategories,
              (id) => focusAreas.find((area) => area.id === id)?.name,
            ),
      counts,
    };
  }).sort(
    (left, right) =>
      orderOf(left.categoryId) - orderOf(right.categoryId) ||
      nameOf(left.categoryId).localeCompare(nameOf(right.categoryId)),
  );
}

/** How many people each shift needs on each day, by shift; a shift with no requirement is absent. */
export function buildSectionRequirements({
  dates,
  coverageRequirements,
  sectionAreaId,
  countable,
}: {
  dates: readonly Date[];
  coverageRequirements: CoverageRequirement[] | undefined;
  sectionAreaId: number | undefined;
  countable: readonly AssignmentDefinition[];
}): Record<number, number>[] {
  if (!coverageRequirements?.length || sectionAreaId === undefined) return dates.map(() => ({}));
  return dates.map((date) => {
    const dayOfWeek = date.getDay();
    const needed: Record<number, number> = {};
    for (const code of countable) {
      if (code.categoryId == null) continue;
      const byJob =
        code.jobId != null
          ? resolveRequirementByJobShift(
              coverageRequirements,
              sectionAreaId,
              code.jobId,
              code.shiftId ?? code.categoryId,
              dayOfWeek,
            )
          : null;
      const resolved =
        byJob ??
        resolveRequirementByAssignment(coverageRequirements, sectionAreaId, code.id, dayOfWeek);
      if (!resolved || resolved.minStaff <= 0) continue;
      needed[code.categoryId] = (needed[code.categoryId] ?? 0) + resolved.minStaff;
    }
    return needed;
  });
}

/**
 * Raises each day's need to who is there plus who is still missing. A need is for
 * one job, so a supervisor on the shift doesn't hide a nurse it is short of, and
 * the totals ask for exactly what the Open Shifts row does.
 */
export function withOpenShiftNeeds({
  requirements,
  totalRows,
  dates,
  openShifts,
  assignmentById,
}: {
  requirements: Record<number, number>[];
  totalRows: readonly SectionTotalRow[];
  dates: readonly Date[];
  openShifts: readonly OpenShiftLike[] | undefined;
  assignmentById: Map<number, AssignmentDefinition>;
}): Record<number, number>[] {
  if (!openShifts?.length) return requirements;
  const countsByCategory = new Map(totalRows.map((row) => [row.categoryId, row.counts]));
  return openByDay(dates, openShifts, assignmentById).map((open, dayIndex) => {
    const needed = { ...requirements[dayIndex] };
    for (const [categoryId, missing] of open) {
      const count = countsByCategory.get(categoryId)?.[dayIndex] ?? 0;
      needed[categoryId] = Math.max(needed[categoryId] ?? 0, count + missing);
    }
    return needed;
  });
}
