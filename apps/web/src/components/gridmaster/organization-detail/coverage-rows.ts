import type { CoverageRequirement } from "@/types";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface CoverageRow {
  key: string;
  focusAreaId: number;
  shiftId: number | null;
  jobId: number | null;
  days: string;
  staff: string;
}

/** One row per area, shift, job and head count, with the days that share it together. */
export function coverageRows(requirements: CoverageRequirement[]): CoverageRow[] {
  const groups = new Map<string, { first: CoverageRequirement; days: Set<number> | null }>();
  for (const requirement of requirements) {
    const max = requirement.maxStaff ?? null;
    const key = [
      requirement.focusAreaId,
      requirement.preferredShiftId ?? "",
      requirement.jobId ?? "",
      requirement.minStaff,
      max ?? "",
    ].join(":");
    const group = groups.get(key) ?? { first: requirement, days: new Set<number>() };
    if (requirement.dayOfWeek === null) group.days = null;
    else group.days?.add(requirement.dayOfWeek);
    groups.set(key, group);
  }
  return [...groups].map(([key, { first, days }]) => ({
    key,
    focusAreaId: first.focusAreaId,
    shiftId: first.preferredShiftId ?? null,
    jobId: first.jobId ?? null,
    days:
      days === null || days.size === 7
        ? "Every day"
        : [...days]
            .sort((left, right) => left - right)
            .map((day) => DAYS[day])
            .join(", "),
    staff:
      first.maxStaff == null
        ? first.minStaff === 0
          ? "No minimum"
          : `At least ${first.minStaff}`
        : first.maxStaff === first.minStaff
          ? String(first.minStaff)
          : `${first.minStaff} to ${first.maxStaff}`,
  }));
}
