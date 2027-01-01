import { orderFocusAreasByDepartment } from "@dubgrid/domain";
import type { Department, FocusArea } from "@/types";
import { saveDepartments, saveFocusAreas } from "@/features/settings/client";
import { normalizeCode, normalizeLineText } from "@/lib/form-validation";

export type DepartmentType = Department["type"];

/** The longest abbreviation the server takes. */
const ABBR_MAX = 20;

/** A department's abbreviation is its name, as far as one may run. */
export function departmentAbbr(name: string): string {
  return name.trim().slice(0, ABBR_MAX).trimEnd();
}

export function nameRules(label: string) {
  return { label: `${label} name`, maxLength: 80, required: true, disallowUrl: true } as const;
}

export function activeAreasOf(departmentId: number, areas: readonly FocusArea[]): FocusArea[] {
  return areas
    .filter((area) => area.departmentId === departmentId && !area.archivedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export interface SaveSectionInput {
  orgId: string;
  type: DepartmentType;
  /** Everything saved now, archived rows included. */
  departments: Department[];
  focusAreas: FocusArea[];
  /** The section as it should be, in order. An id below 0 is new; one left out is removed. */
  nextDepartments: Department[];
  /** Its schedule areas as they should be. One left out is removed. */
  nextFocusAreas: FocusArea[];
  /** Removed for good rather than archived, since nothing uses them. */
  hardDeleteDepartmentIds?: ReadonlySet<number>;
  hardDeleteAreaIds?: ReadonlySet<number>;
  departmentLabel: string;
  areaLabel: string;
}

export interface SaveSectionResult {
  departments: Department[];
  /** Null when the schedule areas weren't part of the save, or their request failed. */
  focusAreas: FocusArea[] | null;
  areaWrites: number;
  failedAreaWrites: number;
  /** Real ids of departments that were new. */
  departmentIds: Map<number, number>;
  /** Saved schedule areas by the id they were sent under. */
  savedAreas: Map<number, FocusArea>;
  /** Why the schedule area request failed, when it did. */
  areaError?: unknown;
}

function planAreas(
  input: SaveSectionInput,
  cleaned: Department[],
  departmentIds: Map<number, number>,
) {
  const { focusAreas, nextFocusAreas, areaLabel } = input;
  const hardDeleted = input.hardDeleteDepartmentIds ?? new Set<number>();
  const sectionIds = new Set(
    input.departments
      .filter((department) => department.type === input.type && !department.archivedAt)
      .map((department) => department.id),
  );
  const ownAreas = focusAreas.filter(
    (area) => area.departmentId != null && sectionIds.has(area.departmentId),
  );
  const keptIds = new Set(nextFocusAreas.map((area) => area.id));
  // The server deletes a deleted department's schedule areas with it.
  const removed = ownAreas.filter(
    (area) =>
      !keptIds.has(area.id) && !(area.departmentId != null && hardDeleted.has(area.departmentId)),
  );
  // Numbered in the order the departments now stand, so a schedule area's
  // stored order matches the schedule and print everywhere it is read.
  const planned = orderFocusAreasByDepartment(
    nextFocusAreas,
    cleaned.map(({ id, type }, sortOrder) => ({ id, type, sortOrder })),
  )
    .filter((area) => area.name.trim())
    .map((area, sortOrder) => {
      const name = normalizeLineText(area.name, nameRules(areaLabel)).trim();
      const departmentId =
        area.departmentId != null
          ? (departmentIds.get(area.departmentId) ?? area.departmentId)
          : area.departmentId;
      const saved = area.id < 0 ? undefined : ownAreas.find(({ id }) => id === area.id);
      const isChanged =
        area.id < 0 ||
        (saved != null &&
          (saved.name !== name ||
            saved.sortOrder !== sortOrder ||
            saved.departmentId !== departmentId));
      return { area: { ...area, name, departmentId }, sortOrder, saved, isChanged };
    });
  const others = focusAreas.filter(
    (area) => area.departmentId == null || !sectionIds.has(area.departmentId),
  );
  return { removed, planned, others };
}

/**
 * Saves one section's departments, then its schedule areas. They are two
 * requests and not one transaction, so a failed second one still returns the
 * departments that were saved. Throws only when the departments weren't.
 */
export async function saveDepartmentSection(input: SaveSectionInput): Promise<SaveSectionResult> {
  const { orgId, type, departmentLabel } = input;
  const rules = nameRules(departmentLabel);
  const cleaned = input.nextDepartments
    .filter((department) => department.name.trim())
    .map((department, sortOrder) => {
      const name = normalizeLineText(department.name, rules);
      const abbr = normalizeCode(department.abbr, {
        label: `${departmentLabel} abbreviation`,
        maxLength: ABBR_MAX,
      });
      return { ...department, name, abbr: abbr || departmentAbbr(name), sortOrder };
    });
  const others = input.departments.filter(
    (department) => department.type !== type || !!department.archivedAt,
  );
  const departments = await saveDepartments(orgId, [...others, ...cleaned], input.departments, [
    ...(input.hardDeleteDepartmentIds ?? []),
  ]);

  const departmentIds = new Map<number, number>();
  for (const department of cleaned.filter(({ id }) => id < 0)) {
    const real = departments.find(
      (saved) =>
        saved.type === type &&
        saved.name === department.name &&
        !others.some((other) => other.id === saved.id),
    );
    if (real) departmentIds.set(department.id, real.id);
  }

  const result: SaveSectionResult = {
    departments,
    focusAreas: null,
    areaWrites: 0,
    failedAreaWrites: 0,
    departmentIds,
    savedAreas: new Map(),
  };
  if (type !== "scheduled") return result;

  const { removed, planned, others: otherAreas } = planAreas(input, cleaned, departmentIds);
  const changed = planned.filter(({ isChanged }) => isChanged);
  result.areaWrites = changed.length + removed.length;
  try {
    const { upserts, deletes } =
      result.areaWrites > 0
        ? await saveFocusAreas(
            orgId,
            changed.map(({ area, sortOrder }) => ({
              ...(area.id < 0 ? {} : { id: area.id }),
              orgId,
              departmentId: area.departmentId,
              name: area.name,
              color: area.color ?? null,
              sortOrder,
            })),
            removed.map(({ id }) => ({
              itemId: id,
              hard: input.hardDeleteAreaIds?.has(id) ?? false,
            })),
          )
        : { upserts: [], deletes: [] };

    changed.forEach(({ area }, index) => {
      const outcome = upserts[index];
      if (outcome?.ok) result.savedAreas.set(area.id, outcome.item);
    });
    const removedIds = new Set(deletes.filter(({ ok }) => ok).map(({ itemId }) => itemId));
    result.failedAreaWrites = result.areaWrites - result.savedAreas.size - removedIds.size;
    // Only what the server kept: one that failed stays as it was, and a new
    // one that failed isn't shown as saved.
    result.focusAreas = [
      ...otherAreas,
      ...planned.flatMap(({ area, saved, isChanged }) => {
        if (!isChanged) return [area];
        const kept = result.savedAreas.get(area.id) ?? saved;
        return kept ? [kept] : [];
      }),
      ...removed.filter(({ id }) => !removedIds.has(id)),
    ];
  } catch (error) {
    result.failedAreaWrites = result.areaWrites;
    result.areaError = error;
  }
  return result;
}

/** "Departments saved, but 1 of 2 wings didn't update. Review and try again." */
export function areaFailureMessage(
  subject: string,
  areasNoun: string,
  { areaWrites, failedAreaWrites }: Pick<SaveSectionResult, "areaWrites" | "failedAreaWrites">,
): string {
  const what =
    failedAreaWrites >= areaWrites
      ? `the ${areasNoun}`
      : `${failedAreaWrites} of ${areaWrites} ${areasNoun}`;
  return `${subject} saved, but ${what} didn't update. Review and try again.`;
}
