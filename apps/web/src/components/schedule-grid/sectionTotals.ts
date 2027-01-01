import type {
  AssignmentDefinition,
  CoverageRequirement,
  Employee,
  FocusArea,
  ShiftCategory,
} from "@/types";
import {
  computeDailyTallies,
  resolveRequirementByAssignment,
  resolveRequirementByJobShift,
} from "@/lib/schedule-logic";
import { shiftDisplayName } from "@dubgrid/domain";

export interface SectionTotalRow {
  categoryId: number;
  label: string;
  counts: number[];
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
}: {
  dates: readonly Date[];
  employees: Employee[];
  assignmentIdsForKey?: (empId: string, date: Date) => number[];
  assignmentById: Map<number, AssignmentDefinition>;
  countableCodeIds: Set<number>;
  shiftCategories: ShiftCategory[];
  focusAreas: readonly FocusArea[];
  sectionAreaId: number | undefined;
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
