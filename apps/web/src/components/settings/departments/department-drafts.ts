import { getLineTextError } from "@/lib/form-validation";
import type { Department, FocusArea } from "@/types";
import { activeAreasOf, nameRules } from "./save-section";

/** A schedule area in an open editor. An id below 0 is new. */
export interface AreaDraft {
  id: number;
  name: string;
}

export interface DepartmentDraft {
  name: string;
  /** Always empty for an administrative team, which has none. */
  areas: AreaDraft[];
  /** Schedule areas nothing uses, deleted rather than archived on save. */
  hardDeleteAreaIds: number[];
}

const tidy = (name: string) => name.trim().replace(/\s+/g, " ");
const sameName = (a: string, b: string) => tidy(a).toLowerCase() === tidy(b).toLowerCase();

export function toDepartmentDraft(
  department: Department,
  focusAreas: readonly FocusArea[],
): DepartmentDraft {
  return {
    name: department.name,
    areas:
      department.type === "scheduled"
        ? activeAreasOf(department.id, focusAreas).map(({ id, name }) => ({ id, name }))
        : [],
    hardDeleteAreaIds: [],
  };
}

/** The schedule areas a save would keep: a new one left blank is dropped. */
export function keptAreas(draft: DepartmentDraft): AreaDraft[] {
  // The only area a department has is the department itself, so it takes its name.
  if (draft.areas.length === 1 && !draft.areas[0].name.trim()) {
    return [{ ...draft.areas[0], name: draft.name }];
  }
  return draft.areas.filter((area) => area.id > 0 || area.name.trim());
}

export function isSameDepartmentDraft(a: DepartmentDraft, b: DepartmentDraft): boolean {
  const read = (draft: DepartmentDraft) =>
    JSON.stringify([
      tidy(draft.name),
      draft.areas
        .filter((area) => area.id > 0 || area.name.trim())
        .map(({ id, name }) => [id, tidy(name)]),
    ]);
  return read(a) === read(b);
}

/** Renames the department, and its schedule area with it while it has only one. */
export function renameDepartment(draft: DepartmentDraft, name: string): Partial<DepartmentDraft> {
  return {
    name,
    ...(draft.areas.length === 1 ? { areas: [{ ...draft.areas[0], name }] } : {}),
  };
}

export interface DepartmentDraftErrors {
  name: string | null;
  areas: Record<number, string | null>;
  isValid: boolean;
}

export function departmentDraftErrors({
  draft,
  id,
  siblings,
  focusAreas,
  departmentLabel,
  areaLabel,
}: {
  draft: DepartmentDraft;
  /** The department's own id, or null for a new one. */
  id: number | null;
  /** The section's departments. */
  siblings: readonly Pick<Department, "id" | "name">[];
  focusAreas: readonly Pick<FocusArea, "id" | "name" | "departmentId" | "archivedAt">[];
  /** One of each, as a heading writes it: "Department", "Wing". */
  departmentLabel: string;
  areaLabel: string;
}): DepartmentDraftErrors {
  const isNameTaken = siblings.some(
    (other) => other.id !== id && sameName(other.name, draft.name) && !!draft.name.trim(),
  );
  let name =
    (draft.name.trim() || id !== null
      ? getLineTextError(draft.name, nameRules(departmentLabel))
      : null) ??
    (isNameTaken ? `Another ${departmentLabel.toLowerCase()} already uses that name.` : null);

  // The database allows a name once in the organization, matched exactly;
  // inside one department capitals don't tell two apart either.
  const elsewhere = new Set(
    focusAreas
      .filter((area) => !area.archivedAt && (id === null || area.departmentId !== id))
      .map((area) => tidy(area.name)),
  );
  const taken = `Another ${areaLabel.toLowerCase()} already uses that name.`;
  const kept = keptAreas(draft);
  const areas: Record<number, string | null> = {};
  kept.forEach((area, index) => {
    const repeats = kept.some((other, at) => at < index && sameName(other.name, area.name));
    areas[area.id] =
      getLineTextError(area.name, nameRules(areaLabel)) ??
      (!!area.name.trim() && (repeats || elsewhere.has(tidy(area.name))) ? taken : null);
  });

  // With one schedule area there is no field for it, so the name shows its error.
  if (draft.areas.length === 1 && draft.name.trim()) {
    name ??= areas[draft.areas[0].id] ?? null;
  }
  return {
    name,
    areas,
    isValid: !!draft.name.trim() && !name && !Object.values(areas).some(Boolean),
  };
}
