import type {
  AssignableShiftOption,
  CoverageRequirement,
  FocusArea,
  JobDefinition,
  NamedItem,
  ShiftCategory,
  ShiftDisplayMode,
} from "@/types";
import { buildShiftDisplayParts, getQualificationSeniorityRank } from "@/lib/assignable-shifts";
import {
  getJobPlacementShiftPool,
  resolveJobColorsForShift,
  resolveJobTimesForShift,
} from "@/lib/job-placement";
import { isRegularStaffSystemJob } from "@/lib/system-jobs";

export type CoverageDraft = {
  everyDay: boolean;
  values: number[];
  /** The most Auto-build schedules on any day; null for no limit. */
  maxStaff: number | null;
};

export function largestMinimum(draft: CoverageDraft): number {
  return Math.max(0, ...draft.values);
}

/**
 * The maximum follows the minimum up, and goes when nothing is required,
 * so a draft never holds a maximum below its minimum or one nothing saves.
 */
export function withConsistentMaximum(draft: CoverageDraft): CoverageDraft {
  if (draft.maxStaff == null) return draft;
  const minimum = largestMinimum(draft);
  if (minimum <= 0) return { ...draft, maxStaff: null };
  return draft.maxStaff < minimum ? { ...draft, maxStaff: minimum } : draft;
}

/** Turns "Same every day" on or off. Going back to one number keeps Monday's. */
export function setSameEveryDay(draft: CoverageDraft, same: boolean): CoverageDraft {
  if (same === draft.everyDay) return draft;
  const values = same
    ? [draft.values[1] ?? draft.values[0] ?? 0]
    : Array.from({ length: 7 }, () => draft.values[0] ?? 0);
  return withConsistentMaximum({ ...draft, everyDay: same, values });
}

/** The days as a person reads a week, Monday first. `index` is the stored day. */
export const WEEK_DAYS = [
  { index: 1, name: "Monday", short: "Mon" },
  { index: 2, name: "Tuesday", short: "Tue" },
  { index: 3, name: "Wednesday", short: "Wed" },
  { index: 4, name: "Thursday", short: "Thu" },
  { index: 5, name: "Friday", short: "Fri" },
  { index: 6, name: "Saturday", short: "Sat" },
  { index: 0, name: "Sunday", short: "Sun" },
] as const;

/** Whether one number covers the whole week, so a cell can show just that. */
export function isSameAllWeek(draft: CoverageDraft): boolean {
  return draft.everyDay || draft.values.every((value) => value === draft.values[0]);
}

/** A week that varies, with equal days in a row joined: "Mon - Fri: 4", "Sat - Sun: 2". */
export function summarizeDays(values: number[]): string[] {
  const runs: { first: string; last: string; value: number }[] = [];
  for (const day of WEEK_DAYS) {
    const value = values[day.index] ?? 0;
    const run = runs.at(-1);
    if (run && run.value === value) run.last = day.short;
    else runs.push({ first: day.short, last: day.short, value });
  }
  return runs.map(
    ({ first, last, value }) => `${first === last ? first : `${first} - ${last}`}: ${value}`,
  );
}

export function requirementKey(
  focusAreaId: number,
  option: Pick<AssignableShiftOption, "jobId" | "shiftId">,
): string {
  return `${focusAreaId}:${option.jobId}:${option.shiftId ?? "null"}`;
}

export function requirementMatchesOption(
  requirement: CoverageRequirement,
  option: Pick<AssignableShiftOption, "jobId" | "shiftId">,
): boolean {
  return (
    requirement.jobId === option.jobId &&
    (requirement.preferredShiftId ?? null) === (option.shiftId ?? null)
  );
}

export function buildDraft(
  requirements: CoverageRequirement[],
  focusAreaId: number,
  option: Pick<AssignableShiftOption, "jobId" | "shiftId">,
): CoverageDraft {
  const matching = requirements.filter(
    (requirement) =>
      requirement.focusAreaId === focusAreaId && requirementMatchesOption(requirement, option),
  );

  if (matching.length === 0) {
    return {
      everyDay: true,
      values: [0],
      maxStaff: null,
    };
  }

  // Every row of a requirement carries the same maximum.
  const maxStaff = matching[0].maxStaff ?? null;
  const everyDay = matching.find((requirement) => requirement.dayOfWeek == null);
  if (everyDay) {
    return {
      everyDay: true,
      values: [everyDay.minStaff],
      maxStaff,
    };
  }

  return {
    everyDay: false,
    values: Array.from(
      { length: 7 },
      (_, index) => matching.find((requirement) => requirement.dayOfWeek === index)?.minStaff ?? 0,
    ),
    maxStaff,
  };
}

export function serializeDraft(draft: CoverageDraft): string {
  return JSON.stringify({
    everyDay: draft.everyDay,
    values: draft.values,
    maxStaff: draft.maxStaff,
  });
}

/** What a save sends for one job on one shift. */
export function draftRequirements(draft: CoverageDraft) {
  const { maxStaff } = draft;
  return draft.everyDay
    ? [{ dayOfWeek: null, minStaff: draft.values[0] ?? 0, maxStaff }]
    : draft.values.map((value, index) => ({ dayOfWeek: index, minStaff: value, maxStaff }));
}

export function isCoverageTargetOption(option: AssignableShiftOption): boolean {
  return !option.isShiftless && (option.showJobOnGrid || option.isShiftOnly);
}

export function buildCoverageOptions(args: {
  focusAreas: FocusArea[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  orgRoles: NamedItem[];
  certifications: NamedItem[];
  shiftDisplayMode: ShiftDisplayMode;
}): AssignableShiftOption[] {
  const { focusAreas, shiftCategories, jobs, orgRoles, certifications, shiftDisplayMode } = args;
  const activeFocusAreas = focusAreas.filter((focusArea) => !focusArea.archivedAt);
  const activeShifts = shiftCategories.filter((shift) => !shift.archivedAt);
  const activeJobs = jobs.filter((job) => !job.archivedAt && !isRegularStaffSystemJob(job));
  const focusAreaNameById = new Map(
    activeFocusAreas.map((focusArea) => [focusArea.id, focusArea.name]),
  );
  const options: AssignableShiftOption[] = [];

  for (const job of activeJobs) {
    const assignmentMode = job.assignmentMode ?? "with_shift";

    if (assignmentMode !== "shiftless") {
      for (const shift of getJobPlacementShiftPool(job, activeShifts, activeFocusAreas)) {
        const colors = resolveJobColorsForShift(job, shift);
        const times = resolveJobTimesForShift(job, shift);
        const displayParts = buildShiftDisplayParts({
          shift,
          job,
          shiftDisplayMode,
        });

        options.push({
          id: `assignment:${shift.id}:${job.id}`,
          assignmentId: 0,
          shiftId: shift.id,
          jobId: job.id,
          focusAreaId: shift.focusAreaId ?? null,
          focusAreaName:
            shift.focusAreaId != null ? (focusAreaNameById.get(shift.focusAreaId) ?? null) : null,
          shiftName: shift.name,
          shiftAbbr: shift.abbr ?? null,
          jobName: job.name,
          jobAbbr: job.abbr,
          showJobOnGrid: displayParts.showJobOnGrid,
          isShiftless: displayParts.isShiftless,
          isShiftOnly: displayParts.isShiftOnly,
          primaryLabel: displayParts.primaryLabel,
          secondaryLabel: displayParts.secondaryLabel,
          groupLabel: shift.name,
          groupSortOrder: shift.sortOrder,
          sortOrder: shift.sortOrder * 1000 + job.sortOrder,
          qualificationRank: getQualificationSeniorityRank({ job, orgRoles, certifications }),
          color: colors.color,
          border: colors.border,
          text: colors.text,
          startTime: times.startTime,
          endTime: times.endTime,
        });
      }
    }

    if (assignmentMode !== "with_shift") {
      const colors = resolveJobColorsForShift(job, null);
      const times = resolveJobTimesForShift(job, null);
      const displayParts = buildShiftDisplayParts({
        shift: null,
        job,
        shiftDisplayMode,
      });

      options.push({
        id: `assignment:shiftless:${job.id}`,
        assignmentId: 0,
        shiftId: null,
        jobId: job.id,
        focusAreaId: null,
        focusAreaName: null,
        shiftName: null,
        shiftAbbr: null,
        jobName: job.name,
        jobAbbr: job.abbr,
        showJobOnGrid: displayParts.showJobOnGrid,
        isShiftless: displayParts.isShiftless,
        isShiftOnly: displayParts.isShiftOnly,
        primaryLabel: displayParts.primaryLabel,
        secondaryLabel: displayParts.secondaryLabel,
        groupLabel: "General",
        groupSortOrder: 1_000_000,
        sortOrder: 1_000_000 + job.sortOrder,
        qualificationRank: getQualificationSeniorityRank({ job, orgRoles, certifications }),
        color: colors.color,
        border: colors.border,
        text: colors.text,
        startTime: times.startTime,
        endTime: times.endTime,
      });
    }
  }

  return options.sort((left, right) => {
    const leftFocusArea = left.focusAreaName ?? "";
    const rightFocusArea = right.focusAreaName ?? "";
    if (leftFocusArea !== rightFocusArea) {
      return leftFocusArea.localeCompare(rightFocusArea);
    }
    if (left.groupSortOrder !== right.groupSortOrder) {
      return left.groupSortOrder - right.groupSortOrder;
    }
    if (left.groupLabel !== right.groupLabel) {
      return left.groupLabel.localeCompare(right.groupLabel);
    }
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }
    return left.primaryLabel.localeCompare(right.primaryLabel);
  });
}

export function compareCoverageOptionsByQualificationSeniority(
  left: AssignableShiftOption,
  right: AssignableShiftOption,
): number {
  const leftRanked = left.qualificationRank != null;
  const rightRanked = right.qualificationRank != null;

  if (leftRanked !== rightRanked) {
    return leftRanked ? -1 : 1;
  }
  if (
    left.qualificationRank != null &&
    right.qualificationRank != null &&
    left.qualificationRank !== right.qualificationRank
  ) {
    return left.qualificationRank - right.qualificationRank;
  }
  if (left.sortOrder !== right.sortOrder) {
    return left.sortOrder - right.sortOrder;
  }
  return left.jobName.localeCompare(right.jobName);
}

export interface CoverageTable {
  shifts: { id: number; name: string }[];
  /** One per job, most senior first; the shift without a job is last. */
  rows: {
    jobId: number;
    name: string;
    isShiftOnly: boolean;
    /** By shift. A shift the job isn't worked on has none. */
    options: Map<number, AssignableShiftOption>;
  }[];
}

/** One schedule area's requirements as a table: a row per job, a column per shift. */
export function buildCoverageTable(options: AssignableShiftOption[]): CoverageTable {
  const shifts = new Map<number, { id: number; name: string; sortOrder: number }>();
  const rows = new Map<number, CoverageTable["rows"][number]>();
  const bySeniority = [...options].sort(
    (left, right) =>
      Number(left.isShiftOnly) - Number(right.isShiftOnly) ||
      compareCoverageOptionsByQualificationSeniority(left, right),
  );
  for (const option of bySeniority) {
    if (option.shiftId == null) continue;
    shifts.set(option.shiftId, {
      id: option.shiftId,
      name: option.shiftName ?? option.groupLabel,
      sortOrder: option.groupSortOrder,
    });
    const row = rows.get(option.jobId) ?? {
      jobId: option.jobId,
      name: option.isShiftOnly ? "Shift only" : option.jobName,
      isShiftOnly: option.isShiftOnly,
      options: new Map<number, AssignableShiftOption>(),
    };
    row.options.set(option.shiftId, option);
    rows.set(option.jobId, row);
  }
  return {
    shifts: [...shifts.values()]
      .sort(
        (left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
      )
      .map(({ id, name }) => ({ id, name })),
    rows: [...rows.values()],
  };
}
