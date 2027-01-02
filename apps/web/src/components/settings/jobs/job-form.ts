import type {
  FocusArea,
  JobDefinition,
  JobEligibilityMode,
  JobShiftTimeOverride,
  ShiftCategory,
  ShiftDisplayMode,
} from "@/types";
import { getPresetByBg, PREDEFINED_COLORS, TRANSPARENT_BORDER } from "@/lib/colors";
import {
  getStoredJobDepartmentIds,
  getStoredJobFocusAreaIds,
  normalizePlacementIds,
  normalizeShiftColorOverrides,
  normalizeShiftlessJobTiming,
  normalizeShiftTimeOverrides,
} from "@/lib/job-placement";
import { DEFAULT_SCHEDULED_JOB_STYLE, DEFAULT_SHIFT_JOB_SYSTEM_KEY } from "@/lib/system-jobs";
import { normalizeTimeCompare } from "../shared";

export type JobSection = "defaultShift" | "scheduled" | "shiftless";

/** A job as the page holds it: `isNew` until it has been saved once. */
export type JobRecord = JobDefinition & { isNew?: boolean };

export type JobFormState = {
  name: string;
  abbr: string;
  departmentIds: number[];
  focusAreaIds: number[];
  applicableShiftIds: number[];
  eligibleRoleIds: number[];
  requiredCertificationIds: number[];
  eligibilityMode: JobEligibilityMode;
  shiftTimeOverrides: Record<string, JobShiftTimeOverride>;
  shiftColorOverrides: Record<string, string>;
  color: string;
  border: string;
  text: string;
  defaultStartTime: string | null;
  defaultEndTime: string | null;
  defaultDurationHours: number | null;
  defaultDurationMinutes: number | null;
};

export const DEFAULT_JOB_PRESET_COLOR = DEFAULT_SCHEDULED_JOB_STYLE.color;
export const DEFAULT_JOB_PRESET_TEXT = DEFAULT_SCHEDULED_JOB_STYLE.text;
export const EMPTY_SCHEDULED_JOB_STYLE = {
  color: "",
  border: "",
  text: "",
} as const;
export const DEFAULT_SHIFT_JOB_NAME = "Default shift job";
export const DEFAULT_SHIFT_JOB_LABEL = "Shift only";
export const DEFAULT_SHIFT_JOB_ABBR = "SHIFT";

export function deriveJobAbbreviation(name: string): string {
  return name.trim().slice(0, 4).toUpperCase();
}

export function getJobSection(job: Pick<JobDefinition, "assignmentMode">): JobSection {
  return job.assignmentMode === "shiftless" ? "shiftless" : "scheduled";
}

export function sortByOrder<T extends { sortOrder: number; id: number }>(items: T[]): T[] {
  return [...items].sort((left, right) => left.sortOrder - right.sortOrder || left.id - right.id);
}

export function getShiftPreviewPrimaryLabel(args: {
  shiftName: string;
  shiftAbbr?: string | null;
  shiftDisplayMode: ShiftDisplayMode;
}): string {
  const { shiftName, shiftAbbr, shiftDisplayMode } = args;
  if (shiftDisplayMode === "name") return shiftName;

  const normalizedAbbr = shiftAbbr?.trim();
  if (normalizedAbbr) return normalizedAbbr;

  const initials = shiftName
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();

  return initials || shiftName;
}

export function getJobPreviewLabel(args: {
  jobName: string;
  jobAbbr: string;
  shiftDisplayMode: ShiftDisplayMode;
}): string {
  const { jobName, jobAbbr, shiftDisplayMode } = args;
  const normalizedName = jobName.trim();
  const normalizedAbbr = jobAbbr.trim();

  if (shiftDisplayMode === "name") {
    return normalizedName || normalizedAbbr || "Job";
  }

  return normalizedAbbr || normalizedName || "JOB";
}

export function buildJobFormState(
  job: JobDefinition,
  shiftCategories: ShiftCategory[],
  focusAreas: FocusArea[],
): JobFormState {
  const normalizedTiming = normalizeShiftlessJobTiming(job);
  const activeFocusAreas = focusAreas.filter((focusArea) => !focusArea.archivedAt);
  const activeShifts = shiftCategories.filter((shift) => !shift.archivedAt);
  const departmentIds = normalizePlacementIds(getStoredJobDepartmentIds(job));
  const explicitFocusAreaIds = normalizePlacementIds(getStoredJobFocusAreaIds(job));
  const focusAreasInSelectedDepartments = activeFocusAreas.filter(
    (focusArea) => focusArea.departmentId != null && departmentIds.includes(focusArea.departmentId),
  );
  const focusAreaIds =
    departmentIds.length > 0
      ? explicitFocusAreaIds.length > 0
        ? explicitFocusAreaIds.filter((focusAreaId) =>
            focusAreasInSelectedDepartments.some((focusArea) => focusArea.id === focusAreaId),
          )
        : focusAreasInSelectedDepartments.map((focusArea) => focusArea.id)
      : explicitFocusAreaIds;
  const applicableShiftPool = activeShifts.filter(
    (shift) => shift.focusAreaId != null && focusAreaIds.includes(shift.focusAreaId),
  );
  const explicitShiftIds = normalizePlacementIds(job.applicableShiftIds);
  const applicableShiftIds =
    job.assignmentMode === "shiftless"
      ? []
      : explicitShiftIds.length > 0
        ? explicitShiftIds.filter((shiftId) =>
            applicableShiftPool.some((shift) => shift.id === shiftId),
          )
        : applicableShiftPool.map((shift) => shift.id);

  const isShiftlessJob = job.assignmentMode === "shiftless";

  return {
    name: job.name,
    abbr: job.abbr,
    departmentIds,
    focusAreaIds,
    applicableShiftIds,
    eligibleRoleIds: [...job.eligibleRoleIds],
    requiredCertificationIds: [...job.requiredCertificationIds],
    eligibilityMode: job.eligibilityMode ?? "and",
    shiftTimeOverrides: normalizeShiftTimeOverrides(job.shiftTimeOverrides),
    shiftColorOverrides: normalizeShiftColorOverrides(job.shiftColorOverrides),
    color: isShiftlessJob
      ? job.color !== "transparent"
        ? job.color
        : DEFAULT_JOB_PRESET_COLOR
      : EMPTY_SCHEDULED_JOB_STYLE.color,
    border: isShiftlessJob
      ? job.border !== "transparent"
        ? job.border
        : TRANSPARENT_BORDER
      : EMPTY_SCHEDULED_JOB_STYLE.border,
    text: isShiftlessJob
      ? job.text !== "transparent"
        ? job.text
        : DEFAULT_JOB_PRESET_TEXT
      : EMPTY_SCHEDULED_JOB_STYLE.text,
    defaultStartTime: normalizedTiming.defaultStartTime,
    defaultEndTime: normalizedTiming.defaultEndTime,
    defaultDurationHours: normalizedTiming.defaultDurationHours,
    defaultDurationMinutes: normalizedTiming.defaultDurationMinutes,
  };
}

export function serializeJobFormState(form: JobFormState, section: JobSection): string {
  const normalizedTiming =
    section === "shiftless"
      ? normalizeShiftlessJobTiming({
          assignmentMode: "shiftless",
          defaultStartTime: form.defaultStartTime,
          defaultEndTime: form.defaultEndTime,
          defaultDurationHours: form.defaultDurationHours,
          defaultDurationMinutes: form.defaultDurationMinutes,
        })
      : {
          defaultStartTime: form.defaultStartTime ?? null,
          defaultEndTime: form.defaultEndTime ?? null,
          defaultDurationHours: form.defaultDurationHours ?? null,
          defaultDurationMinutes: form.defaultDurationMinutes ?? null,
        };

  return JSON.stringify({
    ...form,
    name: form.name.trim(),
    abbr: form.abbr.trim().toUpperCase(),
    color: section === "shiftless" ? form.color : EMPTY_SCHEDULED_JOB_STYLE.color,
    border: section === "shiftless" ? form.border : EMPTY_SCHEDULED_JOB_STYLE.border,
    text: section === "shiftless" ? form.text : EMPTY_SCHEDULED_JOB_STYLE.text,
    departmentIds: [...form.departmentIds].sort((left, right) => left - right),
    focusAreaIds: [...form.focusAreaIds].sort((left, right) => left - right),
    applicableShiftIds: [...form.applicableShiftIds].sort((left, right) => left - right),
    eligibleRoleIds: [...form.eligibleRoleIds].sort((left, right) => left - right),
    requiredCertificationIds: [...form.requiredCertificationIds].sort(
      (left, right) => left - right,
    ),
    shiftTimeOverrides: Object.fromEntries(
      Object.entries(normalizeShiftTimeOverrides(form.shiftTimeOverrides)).sort(
        ([leftId], [rightId]) => Number(leftId) - Number(rightId),
      ),
    ),
    shiftColorOverrides: Object.fromEntries(
      Object.entries(normalizeShiftColorOverrides(form.shiftColorOverrides)).sort(
        ([leftId], [rightId]) => Number(leftId) - Number(rightId),
      ),
    ),
    defaultStartTime: normalizedTiming.defaultStartTime,
    defaultEndTime: normalizedTiming.defaultEndTime,
    defaultDurationHours: normalizedTiming.defaultDurationHours,
    defaultDurationMinutes: normalizedTiming.defaultDurationMinutes,
  });
}

/** What the grid shows on the shift's own line, and what this job changes it to. */
export function shiftTimes(
  form: Pick<JobFormState, "shiftTimeOverrides">,
  shift: Pick<ShiftCategory, "id" | "startTime" | "endTime">,
): JobShiftTimeOverride {
  const own = normalizeShiftTimeOverrides(form.shiftTimeOverrides)[String(shift.id)];
  return own ?? { startTime: shift.startTime ?? null, endTime: shift.endTime ?? null };
}

/** Sets this job's own time on a shift. The shift's own time clears it, so the job follows the shift again. */
export function withShiftTime(
  form: JobFormState,
  shift: Pick<ShiftCategory, "id" | "startTime" | "endTime">,
  change: Partial<JobShiftTimeOverride> | null,
): JobFormState {
  const overrides = { ...normalizeShiftTimeOverrides(form.shiftTimeOverrides) };
  const next = { ...shiftTimes(form, shift), ...change };
  const isShiftTime =
    normalizeTimeCompare(next.startTime) === normalizeTimeCompare(shift.startTime) &&
    normalizeTimeCompare(next.endTime) === normalizeTimeCompare(shift.endTime);
  if (change === null || isShiftTime) delete overrides[String(shift.id)];
  else overrides[String(shift.id)] = next;
  return { ...form, shiftTimeOverrides: overrides };
}

/** As `withShiftTime`, for the color. */
export function withShiftColor(
  form: JobFormState,
  shift: Pick<ShiftCategory, "id" | "color">,
  color: string | null,
): JobFormState {
  const overrides = { ...normalizeShiftColorOverrides(form.shiftColorOverrides) };
  const shiftColor = shift.color ?? DEFAULT_JOB_PRESET_COLOR;
  if (color === null || getPresetByBg(color).id === getPresetByBg(shiftColor).id) {
    delete overrides[String(shift.id)];
  } else {
    overrides[String(shift.id)] = color;
  }
  return { ...form, shiftColorOverrides: overrides };
}

/** Sets the shifts a job is worked on, dropping the times and colors of any left out. */
export function withShifts(form: JobFormState, shiftIds: number[]): JobFormState {
  const kept = <T>(overrides: Record<string, T>) =>
    Object.fromEntries(
      Object.entries(overrides).filter(([shiftId]) => shiftIds.includes(Number(shiftId))),
    );
  return {
    ...form,
    applicableShiftIds: shiftIds,
    shiftTimeOverrides: kept(normalizeShiftTimeOverrides(form.shiftTimeOverrides)),
    shiftColorOverrides: kept(normalizeShiftColorOverrides(form.shiftColorOverrides)),
  };
}

/** Sets where a job is worked, dropping the areas and shifts that are no longer in reach. */
export function withPlacement(
  form: JobFormState,
  place: { departmentIds: number[]; focusAreaIds: number[] },
  focusAreas: readonly Pick<FocusArea, "id" | "departmentId">[],
  shifts: readonly Pick<ShiftCategory, "id" | "focusAreaId">[],
): JobFormState {
  const focusAreaIds = place.focusAreaIds.filter((id) =>
    focusAreas.some(
      (area) =>
        area.id === id &&
        area.departmentId != null &&
        place.departmentIds.includes(area.departmentId),
    ),
  );
  const shiftIds = form.applicableShiftIds.filter((id) =>
    shifts.some(
      (shift) =>
        shift.id === id && shift.focusAreaId != null && focusAreaIds.includes(shift.focusAreaId),
    ),
  );
  return withShifts({ ...form, departmentIds: place.departmentIds, focusAreaIds }, shiftIds);
}

export function toggleId(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

function blankJob(id: number, orgId: string, sortOrder: number): JobRecord {
  return {
    id,
    orgId,
    name: "",
    abbr: "",
    showOnGrid: true,
    assignmentMode: "with_shift",
    // Only jobs made from here on. A job saved without a mode still reads as "and".
    eligibilityMode: "or",
    focusAreaId: null,
    focusAreaIds: [],
    departmentIds: [],
    applicableShiftIds: [],
    eligibleRoleIds: [],
    requiredCertificationIds: [],
    color: EMPTY_SCHEDULED_JOB_STYLE.color,
    border: EMPTY_SCHEDULED_JOB_STYLE.border,
    text: EMPTY_SCHEDULED_JOB_STYLE.text,
    shiftTimeOverrides: {},
    shiftColorOverrides: {},
    defaultStartTime: null,
    defaultEndTime: null,
    defaultDurationHours: null,
    defaultDurationMinutes: null,
    sortOrder,
    systemKey: null,
    archivedAt: null,
    isNew: true,
  };
}

/** Starts with no placement: pre-selecting the first department and its shifts was saved as it was. */
export function newScheduledJob(id: number, orgId: string, sortOrder: number): JobRecord {
  return blankJob(id, orgId, sortOrder);
}

export function newGeneralJob(id: number, orgId: string, sortOrder: number): JobRecord {
  const preset = PREDEFINED_COLORS[0]!;
  return {
    ...blankJob(id, orgId, sortOrder),
    assignmentMode: "shiftless",
    color: preset.bg,
    border: TRANSPARENT_BORDER,
    text: preset.text,
    defaultDurationHours: 8,
    defaultDurationMinutes: 0,
  };
}

/** The Shift only row before anyone has saved it. */
export function unsavedDefaultShiftJob(
  orgId: string,
  place: Pick<JobDefinition, "departmentIds" | "focusAreaIds" | "applicableShiftIds">,
): JobRecord {
  return {
    ...blankJob(-999_001, orgId, -1000),
    ...place,
    name: DEFAULT_SHIFT_JOB_NAME,
    abbr: DEFAULT_SHIFT_JOB_ABBR,
    showOnGrid: false,
    systemKey: DEFAULT_SHIFT_JOB_SYSTEM_KEY,
  };
}
