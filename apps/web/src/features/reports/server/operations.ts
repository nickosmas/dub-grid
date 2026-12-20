import { orgDb } from "@/lib/db/org-db";
import {
  describeEmploymentStatus,
  orderFocusAreasByDepartment,
  singularLabelNoun,
  shiftDisplayName,
  DEFAULT_ORGANIZATION_LABELS,
  readShiftRequestNote,
} from "@dubgrid/domain";
import {
  absenceSideOf,
  formatLocalDateKey,
  getShiftRangeMinutes,
  normalizeCoverageRuleConfig,
  resolveDayOffAbsenceType,
  WEEKLY_OVERTIME_HOURS,
  type CoverageCategorySnapshot,
  type ShiftDay,
} from "@dubgrid/schedule-core";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { hiddenStaffFilter, withoutHiddenStaff } from "@dubgrid/data-access";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScheduleCellState } from "@dubgrid/contracts";
import { formatScheduleTimeRange, formatScheduleTimeValue } from "@dubgrid/schedule-core";
import {
  fetchPublishedShiftRows,
  resolvePublishedScheduleEntry,
  type PublishedScheduleSegment,
  type PublishedShiftRow,
} from "@/lib/published-shifts";
import { JOB_COLS, SHIFT_CATEGORY_COLS, fetchAllRows } from "@/lib/db/shared";
import { rowToJobDefinition, rowToShiftCategory } from "@/lib/db/mappers";
import type { DbJobDefinition, DbShiftCategory } from "@/lib/db/types";
import { formatShiftRequestStatusLabel, formatShiftRequestTypeLabel } from "@/lib/client-facing";
import { getBrandSymbolLockupLayout } from "@dubgrid/design-tokens";
import { pdfBrandMarkCommands } from "./pdf-brand-mark";
import { fetchPublishedCoverageSnapshots } from "@/features/mobile/server";
import {
  buildOperationsReportMetrics,
  buildOperationsReportPreviewTable,
  formatReportDateForDisplay,
  formatReportCellForDisplay,
  isSortableReportColumn,
  sortReportRows,
  type OperationsReportCell,
  type OperationsReportSort,
} from "@/features/reports/shared/table";

export const OPERATIONS_REPORT_TYPES = [
  "employee-directory",
  "staff-hours",
  "staff-activity",
  "mentoring-hours",
  "mentoring-detail",
  "coverage",
  "shift-period-summary",
  "shift-requests",
  "absences-calloffs",
  "roster-status",
  "certification-role-matrix",
  "account-access",
  "schedule-matrix",
  "shift-notes",
] as const;

export type OperationsReportType = (typeof OPERATIONS_REPORT_TYPES)[number];

export function isOperationsReportType(value: string): value is OperationsReportType {
  return OPERATIONS_REPORT_TYPES.includes(value as OperationsReportType);
}

const REPORTS_WITHOUT_DATE_HEADER = new Set<OperationsReportType>([
  "employee-directory",
  "roster-status",
  "certification-role-matrix",
  "account-access",
]);
const REPORT_PDF_STRIPED_ROW_GRAY = 0.945;

export interface OperationsReportRange {
  startDate: string;
  endDate: string;
}

export interface ReportMetric {
  label: string;
  value: string;
}

export interface StaffHoursReportRow {
  employeeId: string;
  employeeName: string;
  status: string;
  focusAreas: string;
  scheduledHours: number;
  shiftCount: number;
  workedDays: number;
  absenceCount: number;
  overtimeHours: number;
  overtime: boolean;
  shiftBreakdown: string;
  jobBreakdown: string;
  indicatorBreakdown: string;
}

export interface StaffActivitySummaryReportRow {
  employeeId: string;
  employeeName: string;
  scheduledHours: number;
  shiftCount: number;
  workedDays: number;
  shiftBreakdown: string;
  jobBreakdown: string;
  indicatorBreakdown: string;
  publishedAbsenceDays: number;
  absenceBreakdown: string;
  unscheduledDays: number;
  approvedImpactCount: number;
  allRequestCount: number;
  initiatedRequestCount: number;
  receivedRequestCount: number;
  requestBreakdown: string;
}

export interface StaffActivityEventReportRow {
  employeeId: string;
  employeeName: string;
  date: string;
  shiftCategories: string;
  requestType: string;
  status: string;
  participation: "initiated" | "received";
  counterpart: string;
  resolvedAt: string;
}

export interface MentoringHoursReportRow {
  employeeId: string;
  employeeName: string;
  mentoringHours: number;
  mentoredAssignmentCount: number;
  mentoredDays: number;
}

export interface MentoringDetailReportRow {
  employeeId: string;
  employeeName: string;
  date: string;
  focusArea: string;
  shift: string;
  job: string;
  startTime: string;
  endTime: string;
  mentoringHours: number;
}

export interface EmployeeDirectoryReportRow {
  employeeId: string;
  employeeNumber: number | null;
  employeeName: string;
  /** As the People page shows it: "Suspended", "Away until Jun 1". */
  status: string;
  /** Whether they're stored active (a suspended person is), for counting. */
  active: boolean;
  employmentType: string;
  email: string;
  phone: string;
  focusAreas: string;
  roles: string;
  certification: string;
  departments: string;
}

export interface CoverageReportRow {
  date: string;
  focusArea: string;
  shift: string;
  job: string;
  required: number;
  scheduled: number;
  openSlots: number;
  coveragePct: number | null;
}

/** One area, shift, job and day's staffing, as the Staffing check counts it. */
export interface ReportCoverageCell {
  date: string;
  focusAreaId: number;
  shift: string;
  job: string;
  required: number;
  /** People counted, a mentored one at the organization's mentored credit. */
  scheduled: number;
}

export interface ShiftPeriodSummaryReport {
  startDate: string;
  endDate: string;
  dayCount: number;
  activeStaffCount: number;
  scheduledStaffCount: number;
  totalScheduledHours: number;
  totalShifts: number;
  totalAbsences: number;
  overtimeAlertCount: number;
  openSlotCount: number;
  coveragePct: number | null;
  requestCount: number;
}

export interface ShiftRequestReportRow {
  id: string;
  type: string;
  status: string;
  requester: string;
  requesterShiftDate: string;
  /** Shift names on the requester's day, joined; the schedule's own labels. */
  requesterShift: string;
  requesterJobs: string;
  requesterFocusArea: string;
  requesterTime: string;
  target: string;
  targetShiftDate: string;
  targetShift: string;
  targetJobs: string;
  targetFocusArea: string;
  targetTime: string;
  /** The reason on a call-off; empty otherwise. */
  absenceType: string;
  createdAt: string;
  resolvedAt: string;
  resolutionHours: number | null;
  /** Who decided it, when the deciding account is on the staff list. */
  decidedBy: string;
  note: string;
}

export interface AbsenceCalloffReportRow {
  kind: "absence" | "calloff";
  employeeName: string;
  date: string;
  absenceType: string;
  status: string;
  /** The shift given up, as the schedule names it; empty on a published absence. */
  droppedShift: string;
  droppedShiftFocusArea: string;
  droppedShiftTime: string;
  /** When the call-off was submitted; empty on a published absence. */
  submittedAt: string;
  /** Hours between submitting and the shift's start; negative once it had begun. */
  noticeHours: number | null;
  decidedAt: string;
  decidedBy: string;
  note: string;
}

export interface RosterStatusReportRow {
  employeeId: string;
  employeeNumber: number | null;
  employeeName: string;
  status: string;
  employmentType: string;
  focusAreas: string;
  roles: string;
  certification: string;
  departments: string;
  linkedAccount: boolean;
  pendingInvitation: string;
}

export interface CertificationRoleMatrixReportRow {
  employeeId: string;
  employeeNumber: number | null;
  employeeName: string;
  status: string;
  certification: string;
  roles: string;
  focusAreas: string;
  departments: string;
  missingCertification: boolean;
  missingRole: boolean;
}

export interface AccountAccessReportRow {
  employeeId: string;
  employeeNumber: number | null;
  employeeName: string;
  status: string;
  email: string;
  linkedAccount: boolean;
  pendingInvitation: string;
  accountAccessStatus: string;
}

export interface ScheduleMatrixReportRow {
  employeeId: string;
  employeeName: string;
  focusAreas: string;
  cells: Record<string, string>;
}

export interface ShiftNotesReportRow {
  employeeId: string;
  employeeName: string;
  date: string;
  indicator: string;
  focusArea: string;
}

export interface OperationsReportFilters {
  employeeIds?: string[];
  focusAreaIds?: number[];
  shiftCategoryIds?: number[];
  jobIds?: number[];
  indicatorTypeIds?: number[];
  dates?: string[];
}

export interface OperationsReportFilterOption {
  id: string;
  label: string;
}

export interface OperationsReportShiftFilterOption extends OperationsReportFilterOption {
  /** The shift's focus area, so the filter can list shifts under it; absent for an org-wide shift. */
  focusArea?: string;
}

export interface OperationsReportEmployeeFilterOption extends OperationsReportFilterOption {
  status: string;
  focusAreaIds: number[];
}

export interface OperationsReportPayload {
  orgId: string;
  orgName: string;
  orgTimezone: string | null;
  /** Absent on payloads saved before reports named the organization's labels. */
  labels?: OperationsReportLabels;
  /** True when the viewer can't see contact details, so no email or phone column shows. */
  contactDetailsHidden?: boolean;
  generatedAt: string;
  range: OperationsReportRange;
  payPeriodStartDate: string | null;
  filters: {
    employeeIds: string[];
    focusAreaIds: number[];
    shiftCategoryIds: number[];
    jobIds: number[];
    indicatorTypeIds: number[];
    dates: string[];
  };
  filterOptions: {
    employees: OperationsReportEmployeeFilterOption[];
    focusAreas: OperationsReportFilterOption[];
    shiftCategories: OperationsReportShiftFilterOption[];
    jobs: OperationsReportFilterOption[];
    indicators: OperationsReportFilterOption[];
    dates: string[];
  };
  reports: {
    employeeDirectory: EmployeeDirectoryReportRow[];
    staffHours: StaffHoursReportRow[];
    staffActivity: {
      summaries: StaffActivitySummaryReportRow[];
      events: StaffActivityEventReportRow[];
    };
    mentoringHours: MentoringHoursReportRow[];
    mentoringDetail: MentoringDetailReportRow[];
    coverage: CoverageReportRow[];
    shiftPeriodSummary: ShiftPeriodSummaryReport;
    shiftRequests: ShiftRequestReportRow[];
    absencesCalloffs: AbsenceCalloffReportRow[];
    rosterStatus: RosterStatusReportRow[];
    certificationRoleMatrix: CertificationRoleMatrixReportRow[];
    accountAccess: AccountAccessReportRow[];
    scheduleMatrix: {
      dates: string[];
      rows: ScheduleMatrixReportRow[];
    };
    shiftNotes: ShiftNotesReportRow[];
  };
}

type NamedRow = {
  id: number;
  name?: string | null;
  label?: string | null;
  abbr?: string | null;
  archived_at?: string | null;
};

type FocusAreaRow = NamedRow & {
  department_id?: number | null;
};

type OrganizationRow = {
  id: string;
  name: string;
  timezone: string | null;
  pay_period_start_date: string | null;
  /** Names the organization's day off absence, which reports don't count as an absence. */
  coverage_rule_config?: unknown;
  focus_area_label?: string | null;
  certification_label?: string | null;
  role_label?: string | null;
};

/** The organization's own names for focus areas, certifications and roles. */
export interface OperationsReportLabels {
  focusArea: string;
  certification: string;
  role: string;
}

export function reportLabelsFor(
  org: Pick<OrganizationRow, "focus_area_label" | "certification_label" | "role_label">,
): OperationsReportLabels {
  return {
    focusArea: org.focus_area_label?.trim() || DEFAULT_ORGANIZATION_LABELS.focusArea,
    certification: org.certification_label?.trim() || "Certifications",
    role: org.role_label?.trim() || "Roles",
  };
}

type EmployeeReportRow = {
  id: string;
  employee_number: number | null;
  first_name: string | null;
  last_name: string | null;
  employment_type?: string | null;
  email: string | null;
  phone: string | null;
  status: string | null;
  away_until?: string | null;
  suspended_at?: string | null;
  suspended_until?: string | null;
  seniority: number | null;
  focus_area_ids: number[] | null;
  certification_id: number | null;
  role_ids: number[] | null;
  department_ids: number[] | null;
  user_id: string | null;
};

type ShiftCategoryRow = {
  id: number;
  name: string;
  focus_area_id: number | null;
  archived_at?: string | null;
  start_time?: string | null;
  end_time?: string | null;
};

type ShiftRequestRow = {
  id: string;
  type: string;
  status: string;
  requester_emp_id: string;
  target_emp_id: string | null;
  requester_shift_date: string;
  requester_state?: ScheduleCellState | null;
  target_shift_date: string | null;
  target_state?: ScheduleCellState | null;
  absence_type_id: number | null;
  created_at: string;
  resolved_at: string | null;
  updated_at: string;
  admin_user_id?: string | null;
  admin_note?: string | null;
};

type InvitationRow = {
  employee_id: string | null;
  email: string | null;
  expires_at: string;
};

type IndicatorTypeRow = {
  id: number;
  name: string;
  archived_at?: string | null;
};

type ScheduleNoteRow = {
  emp_id: string;
  date: string;
  indicator_type_id: number;
  focus_area_id: number | null;
  status: string;
};

type PublishedShiftReportRow = PublishedShiftRow & {
  focus_area_id?: number | null;
};

type ResolvedEntry = {
  entry: NonNullable<ReturnType<typeof resolvePublishedScheduleEntry>>;
  source: PublishedShiftReportRow;
};

export interface OperationsReportSourceData {
  org: OrganizationRow;
  /** Current roster only: active and inactive employees, never removed rows. */
  employees: EmployeeReportRow[];
  /** Removed employees retained solely to attribute historical records. */
  historicalEmployees: EmployeeReportRow[];
  focusAreas: FocusAreaRow[];
  roles: NamedRow[];
  certifications: NamedRow[];
  departments: NamedRow[];
  absenceTypes: NamedRow[];
  /** Published staffing per area, shift, job and day, from the shared coverage engine. */
  coverage: ReportCoverageCell[];
  shiftCategories: ShiftCategoryRow[];
  jobs: NamedRow[];
  shiftRequests: ShiftRequestRow[];
  invitations: InvitationRow[];
  indicatorTypes: IndicatorTypeRow[];
  /** Published notes only: draft rows are unpublished schedule state. */
  scheduleNotes: ScheduleNoteRow[];
  publishedRows: PublishedShiftReportRow[];
  generatedAt?: string;
}

const MS_PER_DAY = 86_400_000;

function parseIsoDateUtc(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function countRangeDays(range: OperationsReportRange): number {
  return (
    Math.floor(
      (parseIsoDateUtc(range.endDate).getTime() - parseIsoDateUtc(range.startDate).getTime()) /
        MS_PER_DAY,
    ) + 1
  );
}

export function getDatesInReportRange(range: OperationsReportRange): string[] {
  const dayCount = countRangeDays(range);
  return Array.from({ length: Math.max(0, dayCount) }, (_, index) =>
    toIsoDate(addDays(parseIsoDateUtc(range.startDate), index)),
  );
}

/** The Sunday-to-Saturday weeks a range touches, start to end: overtime is per week. */
export function getReportWeeksWindow(range: OperationsReportRange): OperationsReportRange {
  const start = parseIsoDateUtc(range.startDate);
  const end = parseIsoDateUtc(range.endDate);
  return {
    startDate: toIsoDate(addDays(start, -start.getUTCDay())),
    endDate: toIsoDate(addDays(end, 6 - end.getUTCDay())),
  };
}

function weekStartOf(date: string): string {
  const day = parseIsoDateUtc(date);
  return toIsoDate(addDays(day, -day.getUTCDay()));
}

/**
 * Hours past 40 in each Sunday-to-Saturday week, as a person's own dates
 * worked them: a week's hours are summed day by day, and a day carries the
 * hours that took the week past the limit. Only days in `countedDates` add to
 * the total, so a range that starts mid-week counts the overtime on its days.
 */
export function overtimeHoursOnDates(
  hoursByDate: ReadonlyMap<string, number>,
  countedDates: ReadonlySet<string>,
): number {
  const dates = [...hoursByDate.keys()].sort();
  const weekHours = new Map<string, number>();
  let overtime = 0;
  for (const date of dates) {
    const week = weekStartOf(date);
    const before = weekHours.get(week) ?? 0;
    const after = before + (hoursByDate.get(date) ?? 0);
    weekHours.set(week, after);
    if (countedDates.has(date)) {
      overtime +=
        Math.max(0, after - WEEKLY_OVERTIME_HOURS) - Math.max(0, before - WEEKLY_OVERTIME_HOURS);
    }
  }
  return overtime;
}

/**
 * The instant a wall-clock date and time fall on in a time zone. Read a guess
 * back through the zone's clock and correct by the difference, twice: one
 * pass lands an hour out on the day the clocks change.
 */
function zonedDateTimeToInstant(date: string, time: string, timeZone: string | null): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const wanted = Date.UTC(year, (month || 1) - 1, day || 1, hour, minute);
  if (!timeZone) return new Date(wanted);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const asSeen = (instant: number) => {
    const parts = formatter.formatToParts(new Date(instant));
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"));
  };
  let guess = wanted;
  for (let pass = 0; pass < 2; pass += 1) {
    const drift = asSeen(guess) - wanted;
    if (drift === 0) break;
    guess -= drift;
  }
  return new Date(guess);
}

/** Status as the People page shows it: Suspended, or Away with the day they're back. */
function reportStatus(employee: EmployeeReportRow): string {
  if (!employee.status) return "unknown";
  return describeEmploymentStatus(
    employee.status,
    employee.away_until,
    employee.suspended_at,
    employee.suspended_until,
  );
}

function formatName(row: { first_name?: string | null; last_name?: string | null }): string {
  const first = row.first_name?.trim() ?? "";
  const last = row.last_name?.trim() ?? "";
  return [first, last].filter(Boolean).join(" ") || "Unknown";
}

function formatList(
  ids: number[] | null | undefined,
  map: Map<number, string>,
  fallbackLabel: string,
): string {
  // The map holds its rows in Settings order, so names follow it rather than
  // the order the ids were saved in.
  const rank = new Map([...map.keys()].map((id, index) => [id, index]));
  const rankOf = (id: number) => rank.get(id) ?? Number.MAX_SAFE_INTEGER;
  return [...(ids ?? [])]
    .sort((left, right) => rankOf(left) - rankOf(right))
    .map((id) => map.get(id) ?? fallbackLabel)
    .filter(Boolean)
    .join("; ");
}

function resolveEmployeeDepartmentIds(
  employee: EmployeeReportRow,
  focusAreaDepartmentIdById: Map<number, number>,
): number[] {
  // department_ids can carry a department-admin permission grant unrelated to where an
  // employee actually works (e.g. a nurse also granted admin access to Administration),
  // so the scheduled department (where they're actually assigned to work) takes priority.
  // Fall back to department_ids only for management-only staff with no focus area at all.
  const scheduledDepartmentIds = new Set<number>();
  for (const focusAreaId of employee.focus_area_ids ?? []) {
    const departmentId = focusAreaDepartmentIdById.get(focusAreaId);
    if (departmentId != null) scheduledDepartmentIds.add(departmentId);
  }
  if (scheduledDepartmentIds.size > 0) {
    return Array.from(scheduledDepartmentIds);
  }
  return employee.department_ids ?? [];
}

function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

function percent(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function getNamedValue(row: NamedRow): string {
  return row.name ?? row.label ?? row.abbr ?? "Unnamed item";
}

function buildMap(rows: NamedRow[]): Map<number, string> {
  return new Map(rows.map((row) => [row.id, getNamedValue(row)]));
}

function resolveEntries(
  rows: PublishedShiftReportRow[],
  absenceTypeById: Map<number, string>,
  timeZone: string | null,
): ResolvedEntry[] {
  return rows
    .map((source) => {
      const entry = resolvePublishedScheduleEntry(source, new Map(), absenceTypeById, timeZone);
      return entry ? { entry, source } : null;
    })
    .filter((item): item is ResolvedEntry => item != null);
}

function getEntryFocusAreaIds(
  item: ResolvedEntry,
  shiftById: Map<number, ShiftCategoryRow>,
): number[] {
  const ids = new Set<number>();
  if (item.source.focus_area_id != null) {
    ids.add(item.source.focus_area_id);
  }
  for (const segment of item.entry.segments ?? []) {
    if (segment.shiftId == null) continue;
    const focusAreaId = shiftById.get(segment.shiftId)?.focus_area_id;
    if (focusAreaId != null) ids.add(focusAreaId);
  }
  return [...ids];
}

/** Each requested segment's times, its own custom times first (a double shift stores them pipe-separated). */
function requestSegmentTimes(
  state: ScheduleCellState | null | undefined,
  shiftById: Map<number, ShiftCategoryRow>,
): Array<{ start: string | null; end: string | null }> {
  const customStarts = state?.customStartTime?.split("|").map((part) => part.trim()) ?? [];
  const customEnds = state?.customEndTime?.split("|").map((part) => part.trim()) ?? [];
  return (state?.segments ?? []).map((segment, index) => {
    const shift = segment.shiftId == null ? null : shiftById.get(segment.shiftId);
    return {
      start: customStarts[index] || shift?.start_time || null,
      end: customEnds[index] || shift?.end_time || null,
    };
  });
}

function getSegmentFocusAreaId(
  segment: PublishedScheduleSegment,
  row: PublishedShiftReportRow,
  shiftById: Map<number, ShiftCategoryRow>,
): number | null {
  // An org-wide shift belongs to no area, so it counts where the cell was worked.
  const shiftFocusAreaId =
    segment.shiftId == null ? null : shiftById.get(segment.shiftId)?.focus_area_id;
  return shiftFocusAreaId ?? row.focus_area_id ?? null;
}

function segmentMatchesFocusAreas(
  segment: PublishedScheduleSegment,
  row: PublishedShiftReportRow,
  shiftById: Map<number, ShiftCategoryRow>,
  focusAreaIdSet: Set<number>,
): boolean {
  if (focusAreaIdSet.size === 0) return true;
  const focusAreaId = getSegmentFocusAreaId(segment, row, shiftById);
  return focusAreaId != null && focusAreaIdSet.has(focusAreaId);
}

function segmentMatchesShiftCategories(
  segment: PublishedScheduleSegment,
  shiftCategoryIdSet: Set<number>,
): boolean {
  return (
    shiftCategoryIdSet.size === 0 ||
    (segment.shiftId != null && shiftCategoryIdSet.has(segment.shiftId))
  );
}

function segmentMatchesJobs(segment: PublishedScheduleSegment, jobIdSet: Set<number>): boolean {
  return jobIdSet.size === 0 || jobIdSet.has(segment.jobId);
}

/** The shifts a worked day holds that the filters keep: a Day plus Evening day is two. */
function countReportShifts(
  item: ResolvedEntry,
  shiftById: Map<number, ShiftCategoryRow>,
  focusAreaIdSet: Set<number>,
  shiftCategoryIdSet: Set<number>,
  jobIdSet: Set<number>,
): number {
  const segments = item.entry.segments ?? [];
  if (segments.length === 0) return 1;
  return segments.filter(
    (segment) =>
      segmentMatchesFocusAreas(segment, item.source, shiftById, focusAreaIdSet) &&
      segmentMatchesShiftCategories(segment, shiftCategoryIdSet) &&
      segmentMatchesJobs(segment, jobIdSet),
  ).length;
}

function getSegmentDurationHours(segment: PublishedScheduleSegment, day: ShiftDay): number {
  if (!segment.startTime || !segment.endTime) return segment.durationHours ?? 0;
  const clockMinutes = getShiftRangeMinutes(segment.startTime, segment.endTime);
  const elapsedMinutes = getShiftRangeMinutes(segment.startTime, segment.endTime, day);
  // Only the clock change is added to a stored duration, so a day without one
  // reads exactly as it always has.
  if (segment.durationHours != null) {
    return Math.max(0, segment.durationHours + (elapsedMinutes - clockMinutes) / 60);
  }
  return Math.max(0, (elapsedMinutes - (segment.breakMinutes ?? 0)) / 60);
}

function getReportEntryDurationHours(
  item: ResolvedEntry,
  shiftById: Map<number, ShiftCategoryRow>,
  focusAreaIdSet: Set<number>,
  shiftCategoryIdSet: Set<number>,
  jobIdSet: Set<number>,
  timeZone: string | null,
): number {
  if (
    (focusAreaIdSet.size === 0 && shiftCategoryIdSet.size === 0 && jobIdSet.size === 0) ||
    item.entry.kind !== "shift"
  ) {
    return item.entry.durationHours;
  }
  const segments = item.entry.segments ?? [];
  if (segments.length === 0) {
    return (focusAreaIdSet.size === 0 ||
      getEntryFocusAreaIds(item, shiftById).some((id) => focusAreaIdSet.has(id))) &&
      shiftCategoryIdSet.size === 0 &&
      jobIdSet.size === 0
      ? item.entry.durationHours
      : 0;
  }
  return segments
    .filter(
      (segment) =>
        segmentMatchesFocusAreas(segment, item.source, shiftById, focusAreaIdSet) &&
        segmentMatchesShiftCategories(segment, shiftCategoryIdSet) &&
        segmentMatchesJobs(segment, jobIdSet),
    )
    .reduce(
      (sum, segment) => sum + getSegmentDurationHours(segment, { date: item.entry.date, timeZone }),
      0,
    );
}

/** Items grouped by a key once, so a per-person loop never rescans every item. */
function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function hasAnyNumber(values: number[] | null | undefined, selected: Set<number>): boolean {
  if (selected.size === 0) return true;
  return (values ?? []).some((value) => selected.has(value));
}

/** Ids of archived focus areas. */
function archivedFocusAreaIds(focusAreas: readonly FocusAreaRow[]): Set<number> {
  return new Set(focusAreas.filter((area) => area.archived_at).map((area) => area.id));
}

/** A shift is out of use once it or its area is archived, as the schedule treats it. */
function isRetiredShift(shift: ShiftCategoryRow, archivedAreaIds: ReadonlySet<number>): boolean {
  return (
    Boolean(shift.archived_at) ||
    (shift.focus_area_id != null && archivedAreaIds.has(shift.focus_area_id))
  );
}

/** Org-wide shifts first, then each focus area's shifts in the focus areas' order. */
function shiftFilterOptions(
  source: OperationsReportFilterOptionSource,
): OperationsReportShiftFilterOption[] {
  const areaRank = new Map(source.focusAreas.map((focusArea, index) => [focusArea.id, index]));
  const areaName = buildMap(source.focusAreas);
  const archivedAreaIds = archivedFocusAreaIds(source.focusAreas);
  const rank = (shift: ShiftCategoryRow) =>
    shift.focus_area_id == null ? -1 : (areaRank.get(shift.focus_area_id) ?? areaRank.size);
  return source.shiftCategories
    .filter((shift) => !isRetiredShift(shift, archivedAreaIds))
    .map((shift, index) => ({ shift, index }))
    .sort((a, b) => rank(a.shift) - rank(b.shift) || a.index - b.index)
    .map(({ shift }) => {
      const focusArea = shift.focus_area_id == null ? undefined : areaName.get(shift.focus_area_id);
      return { id: String(shift.id), label: shift.name, ...(focusArea ? { focusArea } : {}) };
    });
}

function addToBreakdown(
  values: Map<string, { label: string; count: number; hours: number }>,
  key: string,
  label: string,
  hours: number,
) {
  const current = values.get(key) ?? { label, count: 0, hours: 0 };
  current.count += 1;
  current.hours += hours;
  values.set(key, current);
}

/** Values are keyed by label unless they carry their own, as the id-keyed shift and job breakdowns do. */
function formatBreakdown(
  values: Map<string, { label?: string; count: number; hours?: number }>,
): string {
  return Array.from(values.entries())
    .map(([key, value]) => ({ ...value, label: value.label ?? key }))
    .sort((left, right) => left.label.localeCompare(right.label))
    .map((value) =>
      value.hours == null
        ? `${value.label} (${value.count})`
        : `${value.label} (${value.count}, ${roundHours(value.hours)}h)`,
    )
    .join("; ");
}

function getRequestStateShiftCategoryIds(state: ScheduleCellState | null | undefined): number[] {
  return (state?.segments ?? [])
    .map((segment) => segment.shiftId)
    .filter((shiftId): shiftId is number => shiftId != null);
}

function requestStateMatchesJobs(
  state: ScheduleCellState | null | undefined,
  jobIdSet: Set<number>,
): boolean {
  return (
    jobIdSet.size === 0 || (state?.segments ?? []).some((segment) => jobIdSet.has(segment.jobId))
  );
}

function requestStateMatchesShiftCategories(
  state: ScheduleCellState | null | undefined,
  shiftCategoryIdSet: Set<number>,
): boolean {
  return (
    shiftCategoryIdSet.size === 0 ||
    getRequestStateShiftCategoryIds(state).some((shiftId) => shiftCategoryIdSet.has(shiftId))
  );
}

/** The areas a request's shift was in: its own, or its shifts' areas. */
function requestStateFocusAreaIds(
  state: ScheduleCellState | null | undefined,
  shiftById: Map<number, ShiftCategoryRow>,
): number[] {
  const ids = new Set<number>();
  if (state?.focusAreaId != null) ids.add(state.focusAreaId);
  for (const shiftId of getRequestStateShiftCategoryIds(state)) {
    const focusAreaId = shiftById.get(shiftId)?.focus_area_id;
    if (focusAreaId != null) ids.add(focusAreaId);
  }
  return [...ids];
}

/** The slice of the source the filter dropdowns are built from. */
export type OperationsReportFilterOptionSource = Pick<
  OperationsReportSourceData,
  "employees" | "focusAreas" | "shiftCategories" | "jobs" | "indicatorTypes"
>;

export type OperationsReportFilterOptionsPayload = Pick<OperationsReportPayload, "filterOptions">;

/**
 * Filter-option lists for the report page's dropdowns. Range-scoped, never
 * filter-scoped: an applied employee or job filter must not shrink the
 * choices offered for the next report. Shared by the full payload and the
 * options-only loader so the two can never drift.
 */
export function buildOperationsReportFilterOptions(
  source: OperationsReportFilterOptionSource,
  rangeDates: string[],
): OperationsReportPayload["filterOptions"] {
  return {
    employees: source.employees.map((employee) => ({
      id: employee.id,
      label: formatName(employee),
      status: employee.status ?? "unknown",
      focusAreaIds: employee.focus_area_ids ?? [],
    })),
    focusAreas: source.focusAreas
      .filter((focusArea) => !focusArea.archived_at)
      .map((focusArea) => ({
        id: String(focusArea.id),
        label: getNamedValue(focusArea),
      })),
    shiftCategories: shiftFilterOptions(source),
    jobs: source.jobs
      .filter((job) => !job.archived_at)
      .map((job) => ({ id: String(job.id), label: getNamedValue(job) })),
    indicators: source.indicatorTypes
      .filter((indicator) => !indicator.archived_at)
      .map((indicator) => ({
        id: String(indicator.id),
        label: indicator.name,
      })),
    dates: rangeDates,
  };
}

export function buildOperationsReportPayload(
  source: OperationsReportSourceData,
  range: OperationsReportRange,
  filters: OperationsReportFilters = {},
): OperationsReportPayload {
  const rangeDates = getDatesInReportRange(range);
  const rangeDateSet = new Set(rangeDates);
  const dates = Array.from(new Set(filters.dates ?? []))
    .filter((date) => rangeDateSet.has(date))
    .sort();
  const reportDates = dates.length > 0 ? dates : rangeDates;
  const reportDateSet = new Set(reportDates);
  const employeeIdSet = new Set(filters.employeeIds ?? []);
  const focusAreaIdSet = new Set(filters.focusAreaIds ?? []);
  const shiftCategoryIdSet = new Set(filters.shiftCategoryIds ?? []);
  const jobIdSet = new Set(filters.jobIds ?? []);
  const indicatorTypeIdSet = new Set(filters.indicatorTypeIds ?? []);
  const historicalEmployeeDirectory = [...source.employees, ...source.historicalEmployees];
  const employeeById = new Map(historicalEmployeeDirectory.map((row) => [row.id, row]));
  const employeeNameById = new Map(
    historicalEmployeeDirectory.map((row) => [row.id, formatName(row)]),
  );
  const focusAreaById = buildMap(source.focusAreas);
  const labels = reportLabelsFor(source.org);
  const unknownFocusArea = `Unknown ${singularLabelNoun(labels.focusArea)}`;
  const unknownCertification = `Unknown ${singularLabelNoun(labels.certification)}`;
  const unknownRole = `Unknown ${singularLabelNoun(labels.role)}`;
  const roleById = buildMap(source.roles);
  const certificationById = buildMap(source.certifications);
  const departmentById = buildMap(source.departments);
  const focusAreaDepartmentIdById = new Map(
    source.focusAreas
      .filter((row) => row.department_id != null)
      .map((row) => [row.id, row.department_id as number]),
  );
  const absenceTypeById = buildMap(source.absenceTypes);
  const jobById = buildMap(source.jobs);
  const indicatorById = new Map(source.indicatorTypes.map((row) => [row.id, row.name]));
  const shiftById = new Map(source.shiftCategories.map((row) => [row.id, row]));
  const shiftNameById = new Map(source.shiftCategories.map((row) => [row.id, row.name]));
  // The load reaches the whole weeks the range touches, for overtime; every
  // other report reads only the range.
  const weekPublishedEntries = resolveEntries(
    source.publishedRows,
    absenceTypeById,
    source.org.timezone,
  );
  // Where no focus area column sits beside it, a shared name carries its area.
  // A name is compared with every shift the report can show: those in use, and
  // any retired one its published days or requests name, so two retired shifts
  // with one name still read apart.
  const shownShiftIds = new Set<number>();
  for (const item of weekPublishedEntries) {
    for (const segment of item.entry.segments ?? []) {
      if (segment.shiftId != null) shownShiftIds.add(segment.shiftId);
    }
  }
  for (const request of source.shiftRequests) {
    for (const state of [request.requester_state, request.target_state]) {
      for (const shiftId of getRequestStateShiftCategoryIds(state)) shownShiftIds.add(shiftId);
    }
  }
  const archivedAreaIds = archivedFocusAreaIds(source.focusAreas);
  const shiftLabelPeers = source.shiftCategories
    .filter((shift) => !isRetiredShift(shift, archivedAreaIds) || shownShiftIds.has(shift.id))
    .map((shift) => ({ id: shift.id, name: shift.name, focusAreaId: shift.focus_area_id }));
  const shiftLabelById = new Map(
    source.shiftCategories.map((row) => [
      row.id,
      shiftDisplayName(
        { id: row.id, name: row.name, focusAreaId: row.focus_area_id },
        shiftLabelPeers,
        (id) => focusAreaById.get(id),
      ),
    ]),
  );
  const historicalPublishedEntries = weekPublishedEntries.filter((item) =>
    reportDateSet.has(item.entry.date),
  );
  // An area's report holds its own people and anyone whose published work in
  // range was there, so a shift worked outside someone's home area still counts.
  const employeeIdsWorkingInFilteredAreas = new Set(
    focusAreaIdSet.size === 0
      ? []
      : historicalPublishedEntries
          .filter(
            (item) =>
              item.entry.kind === "shift" &&
              getEntryFocusAreaIds(item, shiftById).some((id) => focusAreaIdSet.has(id)),
          )
          .map((item) => item.entry.empId),
  );
  const isInFilteredAreas = (employee: EmployeeReportRow) =>
    hasAnyNumber(employee.focus_area_ids, focusAreaIdSet) ||
    employeeIdsWorkingInFilteredAreas.has(employee.id);
  const currentReportEmployees = source.employees.filter((employee) => {
    if (employeeIdSet.size > 0 && !employeeIdSet.has(employee.id)) return false;
    return isInFilteredAreas(employee);
  });
  const currentEmployeeIdSet = new Set(source.employees.map((employee) => employee.id));
  // A removed employee appears only beside records in the requested historical
  // range. They remain excluded from current-roster lists and filter options.
  const employeeIdsWithEntries = new Set(
    historicalPublishedEntries.map((item) => item.entry.empId),
  );
  const removedEmployeesWithHistoricalEntries = source.historicalEmployees.filter((employee) => {
    if (currentEmployeeIdSet.has(employee.id) || employeeIdSet.size > 0) return false;
    if (!isInFilteredAreas(employee)) return false;
    return employeeIdsWithEntries.has(employee.id);
  });
  const reportEmployees = [...currentReportEmployees, ...removedEmployeesWithHistoricalEntries];
  const reportEmployeeIdSet = new Set(reportEmployees.map((employee) => employee.id));
  const rosterEmployees = source.employees.filter((employee) => {
    if (employeeIdSet.size > 0 && !employeeIdSet.has(employee.id)) return false;
    const focusAreaIds = employee.focus_area_ids ?? [];
    if (focusAreaIds.length === 0) return true;
    return hasAnyNumber(focusAreaIds, focusAreaIdSet);
  });
  const allReportEntries = historicalPublishedEntries.filter((item) => {
    if (!reportDateSet.has(item.entry.date)) return false;
    if (!reportEmployeeIdSet.has(item.entry.empId)) return false;
    return true;
  });
  const entries = allReportEntries.filter((item) => {
    if (item.entry.kind === "absence") return true;
    if (
      focusAreaIdSet.size > 0 &&
      !getEntryFocusAreaIds(item, shiftById).some((id) => focusAreaIdSet.has(id))
    ) {
      return false;
    }
    return (item.entry.segments ?? []).some(
      (segment) =>
        segmentMatchesShiftCategories(segment, shiftCategoryIdSet) &&
        segmentMatchesJobs(segment, jobIdSet),
    );
  });
  const shiftEntries = entries.filter((item) => item.entry.kind === "shift");
  const entriesByEmployee = groupBy(entries, (item) => item.entry.empId);
  const entriesByEmployeeDate = groupBy(
    entries,
    (item) => `${item.entry.empId}_${item.entry.date}`,
  );
  const allEntriesByEmployee = groupBy(allReportEntries, (item) => item.entry.empId);
  // A worked cell's absence for the rest of the day (item 45) counts as an
  // absence at no hours. Like a whole-day absence it ignores the shift
  // filters, so it is read from every report entry, not the filtered ones.
  // Its time (item 50) reads in the schedule matrix, first when they arrived late.
  const absenceMatrixText = new Map<string, { text: string; first: boolean }>();
  const restOfDayAbsenceEntries: ResolvedEntry[] = allReportEntries.flatMap((item) => {
    const absenceTypeId = item.entry.kind === "shift" ? item.entry.restOfDayAbsenceTypeId : null;
    if (absenceTypeId == null) return [];
    const name = absenceTypeById.get(absenceTypeId) ?? "";
    const { restOfDayAbsenceStartTime: start, restOfDayAbsenceEndTime: end } = item.entry;
    const span = start && end ? { start: start.slice(0, 5), end: end.slice(0, 5) } : null;
    const work =
      item.entry.startTime && item.entry.endTime
        ? { start: item.entry.startTime.slice(0, 5), end: item.entry.endTime.slice(0, 5) }
        : null;
    absenceMatrixText.set(`${item.entry.empId}_${item.entry.date}`, {
      text: span
        ? `${name} ${formatScheduleTimeValue(span.start)} - ${formatScheduleTimeValue(span.end)}`
        : name,
      first: !!span && absenceSideOf(span, work) === "arrived-late",
    });
    return [
      {
        source: item.source,
        entry: {
          ...item.entry,
          kind: "absence" as const,
          label: absenceTypeById.get(absenceTypeId) ?? "",
          assignmentIds: [],
          absenceTypeId,
          restOfDayAbsenceTypeId: null,
          startTime: null,
          endTime: null,
          durationHours: 0,
          segments: [],
        },
      },
    ];
  });
  // The organization's regular day off is the schedule's shape, not time
  // missed, so no absence count or list includes it; the matrix still shows it.
  const dayOffAbsenceTypeId =
    resolveDayOffAbsenceType(
      normalizeCoverageRuleConfig(source.org.coverage_rule_config),
      source.absenceTypes.map((row) => ({
        id: row.id,
        name: row.name ?? "",
        label: row.label ?? "",
        archivedAt: row.archived_at ?? null,
      })),
    )?.absenceType.id ?? null;
  const homeAreaEmployeeIdSet = new Set(
    reportEmployees
      .filter((employee) => hasAnyNumber(employee.focus_area_ids, focusAreaIdSet))
      .map((employee) => employee.id),
  );
  const absenceEntries = [
    ...entries.filter((item) => item.entry.kind === "absence"),
    ...restOfDayAbsenceEntries,
  ].filter(
    (item) =>
      item.entry.absenceTypeId !== dayOffAbsenceTypeId &&
      // A whole-day absence belongs to the person's own areas; one beside a
      // shift belongs to the shift's area too.
      (homeAreaEmployeeIdSet.has(item.entry.empId) ||
        getEntryFocusAreaIds(item, shiftById).some((id) => focusAreaIdSet.has(id))),
  );
  const absenceEntriesByEmployee = groupBy(absenceEntries, (item) => item.entry.empId);
  const activeEmployees = reportEmployees.filter((employee) => employee.status === "active");
  const weekHoursByEmployee = new Map<string, Map<string, number>>();
  for (const item of weekPublishedEntries) {
    if (item.entry.kind !== "shift") continue;
    const byDate = weekHoursByEmployee.get(item.entry.empId) ?? new Map<string, number>();
    byDate.set(item.entry.date, (byDate.get(item.entry.date) ?? 0) + item.entry.durationHours);
    weekHoursByEmployee.set(item.entry.empId, byDate);
  }
  const pendingInvitationByEmployeeId = new Map(
    source.invitations
      .filter((row) => row.employee_id)
      .map((row) => [row.employee_id!, row.email ?? "Pending"]),
  );
  const filterOptions = buildOperationsReportFilterOptions(source, rangeDates);

  const reportNotes = source.scheduleNotes.filter((note) => {
    // Unpublished additions never belong in a published view, whatever the
    // caller loaded. draft_deleted stays: it is published until the next publish.
    if (note.status === "draft") return false;
    if (!reportDateSet.has(note.date)) return false;
    if (!reportEmployeeIdSet.has(note.emp_id)) return false;
    if (indicatorTypeIdSet.size > 0 && !indicatorTypeIdSet.has(note.indicator_type_id))
      return false;
    if (focusAreaIdSet.size > 0) {
      return note.focus_area_id != null && focusAreaIdSet.has(note.focus_area_id);
    }
    return true;
  });

  const shiftNotes: ShiftNotesReportRow[] = reportNotes
    .map((note) => ({
      employeeId: note.emp_id,
      employeeName: employeeNameById.get(note.emp_id) ?? "Unknown employee",
      date: note.date,
      indicator: indicatorById.get(note.indicator_type_id) ?? "Unknown schedule note",
      focusArea:
        note.focus_area_id == null
          ? ""
          : (focusAreaById.get(note.focus_area_id) ?? unknownFocusArea),
    }))
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        left.employeeName.localeCompare(right.employeeName) ||
        left.indicator.localeCompare(right.indicator),
    );

  const indicatorBreakdownByEmployeeId = new Map<string, Map<string, { count: number }>>();
  const noteLabelsByEmployeeDate = new Map<string, string[]>();
  for (const note of shiftNotes) {
    const breakdown = indicatorBreakdownByEmployeeId.get(note.employeeId) ?? new Map();
    const current = breakdown.get(note.indicator) ?? { count: 0 };
    current.count += 1;
    breakdown.set(note.indicator, current);
    indicatorBreakdownByEmployeeId.set(note.employeeId, breakdown);

    const cellKey = `${note.employeeId}_${note.date}`;
    const labels = noteLabelsByEmployeeDate.get(cellKey) ?? [];
    labels.push(note.indicator);
    noteLabelsByEmployeeDate.set(cellKey, labels);
  }
  const formatIndicatorBreakdown = (employeeId: string): string => {
    const breakdown = indicatorBreakdownByEmployeeId.get(employeeId);
    return breakdown ? formatBreakdown(breakdown) : "";
  };

  const employeeDirectory = rosterEmployees.map((employee) => ({
    employeeId: employee.id,
    employeeNumber: employee.employee_number,
    employeeName: formatName(employee),
    status: reportStatus(employee),
    active: employee.status === "active",
    employmentType: employee.employment_type ?? "full_time",
    email: employee.email ?? "",
    phone: employee.phone ?? "",
    focusAreas: formatList(employee.focus_area_ids, focusAreaById, unknownFocusArea),
    roles: formatList(employee.role_ids, roleById, unknownRole),
    certification:
      employee.certification_id == null
        ? ""
        : (certificationById.get(employee.certification_id) ?? unknownCertification),
    departments: formatList(
      resolveEmployeeDepartmentIds(employee, focusAreaDepartmentIdById),
      departmentById,
      "Unknown department",
    ),
  }));

  const staffHours = reportEmployees.map((employee) => {
    const employeeEntries = entriesByEmployee.get(employee.id) ?? [];
    const workedEntries = employeeEntries.filter((item) => item.entry.kind === "shift");
    const absenceCount = absenceEntriesByEmployee.get(employee.id)?.length ?? 0;
    const scheduledHours = roundHours(
      workedEntries.reduce(
        (sum, item) =>
          sum +
          getReportEntryDurationHours(
            item,
            shiftById,
            focusAreaIdSet,
            shiftCategoryIdSet,
            jobIdSet,
            source.org.timezone,
          ),
        0,
      ),
    );
    const shiftBreakdownValues = new Map<string, { label: string; count: number; hours: number }>();
    const jobBreakdownValues = new Map<string, { label: string; count: number; hours: number }>();
    for (const item of workedEntries) {
      for (const segment of item.entry.segments ?? []) {
        if (
          !segmentMatchesFocusAreas(segment, item.source, shiftById, focusAreaIdSet) ||
          !segmentMatchesShiftCategories(segment, shiftCategoryIdSet) ||
          !segmentMatchesJobs(segment, jobIdSet)
        ) {
          continue;
        }
        const hours = getSegmentDurationHours(segment, {
          date: item.entry.date,
          timeZone: source.org.timezone,
        });
        addToBreakdown(
          shiftBreakdownValues,
          segment.shiftId == null ? "general" : `shift:${segment.shiftId}`,
          segment.shiftId == null
            ? "General shift"
            : (shiftLabelById.get(segment.shiftId) ?? "Unknown shift"),
          hours,
        );
        addToBreakdown(
          jobBreakdownValues,
          `job:${segment.jobId}`,
          jobById.get(segment.jobId) ?? "Unknown job",
          hours,
        );
      }
    }
    const workedDays = new Set(workedEntries.map((item) => item.entry.date)).size;
    // Overtime is the person's, from all their work in each week, whatever
    // the shift and job filters leave in the hours beside it.
    const overtimeHours = roundHours(
      overtimeHoursOnDates(weekHoursByEmployee.get(employee.id) ?? new Map(), reportDateSet),
    );

    return {
      employeeId: employee.id,
      employeeName: formatName(employee),
      status: reportStatus(employee),
      focusAreas: formatList(employee.focus_area_ids, focusAreaById, unknownFocusArea),
      scheduledHours,
      shiftCount: workedEntries.reduce(
        (sum, item) =>
          sum + countReportShifts(item, shiftById, focusAreaIdSet, shiftCategoryIdSet, jobIdSet),
        0,
      ),
      workedDays,
      absenceCount,
      overtimeHours,
      overtime: overtimeHours > 0,
      shiftBreakdown: formatBreakdown(shiftBreakdownValues),
      jobBreakdown: formatBreakdown(jobBreakdownValues),
      indicatorBreakdown: formatIndicatorBreakdown(employee.id),
    };
  });

  const mentoringDetail: MentoringDetailReportRow[] = shiftEntries
    .flatMap(({ entry, source: row }) =>
      (entry.segments ?? []).flatMap((segment) => {
        if (
          segment.isMentored !== true ||
          !segmentMatchesFocusAreas(segment, row, shiftById, focusAreaIdSet)
        ) {
          return [];
        }

        const focusAreaId = getSegmentFocusAreaId(segment, row, shiftById);
        return [
          {
            employeeId: entry.empId,
            employeeName: employeeNameById.get(entry.empId) ?? "Unknown employee",
            date: entry.date,
            focusArea:
              focusAreaId == null
                ? `No ${singularLabelNoun(labels.focusArea)}`
                : (focusAreaById.get(focusAreaId) ?? unknownFocusArea),
            shift:
              segment.shiftId == null
                ? "No shift"
                : (shiftNameById.get(segment.shiftId) ?? "Unknown shift"),
            job: jobById.get(segment.jobId) ?? "Unknown job",
            startTime: segment.startTime ? formatScheduleTimeValue(segment.startTime) : "",
            endTime: segment.endTime ? formatScheduleTimeValue(segment.endTime) : "",
            mentoringHours: roundHours(
              getSegmentDurationHours(segment, { date: entry.date, timeZone: source.org.timezone }),
            ),
          },
        ];
      }),
    )
    .sort(
      (left, right) =>
        left.employeeName.localeCompare(right.employeeName) ||
        left.date.localeCompare(right.date) ||
        left.shift.localeCompare(right.shift) ||
        left.job.localeCompare(right.job),
    );
  const mentoringDetailsByEmployeeId = new Map<string, MentoringDetailReportRow[]>();
  for (const detail of mentoringDetail) {
    const current = mentoringDetailsByEmployeeId.get(detail.employeeId) ?? [];
    current.push(detail);
    mentoringDetailsByEmployeeId.set(detail.employeeId, current);
  }
  const mentoringHours = Array.from(mentoringDetailsByEmployeeId.entries())
    .map(([employeeId, details]) => ({
      employeeId,
      employeeName: details[0]?.employeeName ?? "Unknown employee",
      mentoringHours: roundHours(details.reduce((sum, detail) => sum + detail.mentoringHours, 0)),
      mentoredAssignmentCount: details.length,
      mentoredDays: new Set(details.map((detail) => detail.date)).size,
    }))
    .sort((left, right) => left.employeeName.localeCompare(right.employeeName));

  // Staffing is the Staffing check's own count (`coverageCellsFromSnapshots`),
  // ordered by area as Settings lists them.
  const focusAreaRank = new Map([...focusAreaById.keys()].map((id, index) => [id, index]));
  const coverage: CoverageReportRow[] = source.coverage
    .map((cell, index) => ({ cell, index }))
    .filter(
      ({ cell }) =>
        reportDateSet.has(cell.date) &&
        (focusAreaIdSet.size === 0 || focusAreaIdSet.has(cell.focusAreaId)),
    )
    .sort(
      (left, right) =>
        (focusAreaRank.get(left.cell.focusAreaId) ?? Number.MAX_SAFE_INTEGER) -
          (focusAreaRank.get(right.cell.focusAreaId) ?? Number.MAX_SAFE_INTEGER) ||
        left.index - right.index,
    )
    .map(({ cell }) => ({
      date: cell.date,
      focusArea: focusAreaById.get(cell.focusAreaId) ?? unknownFocusArea,
      shift: cell.shift,
      job: cell.job,
      required: cell.required,
      scheduled: cell.scheduled,
      openSlots: roundHours(Math.max(0, cell.required - cell.scheduled)),
      coveragePct: percent(Math.min(cell.scheduled, cell.required), cell.required),
    }));

  const totalRequired = coverage.reduce((sum, row) => sum + row.required, 0);
  const totalScheduledForCoverage = coverage.reduce(
    (sum, row) => sum + Math.min(row.scheduled, row.required),
    0,
  );
  const totalOpenSlots = coverage.reduce((sum, row) => sum + row.openSlots, 0);
  const coveragePct = percent(totalScheduledForCoverage, totalRequired);
  const scheduledStaffCount = new Set(shiftEntries.map((item) => item.entry.empId)).size;

  const matchingShiftRequests = source.shiftRequests.filter((request) => {
    const requestDates = [request.requester_shift_date, request.target_shift_date ?? ""].filter(
      Boolean,
    );
    if (!requestDates.some((date) => reportDateSet.has(date))) return false;
    // A hidden person is on no list, so their requests leave with them.
    if (!employeeById.has(request.requester_emp_id)) return false;
    if (request.target_emp_id && !employeeById.has(request.target_emp_id)) return false;
    if (employeeIdSet.size > 0) {
      const requestEmployeeIds = [request.requester_emp_id, request.target_emp_id ?? ""].filter(
        Boolean,
      );
      if (!requestEmployeeIds.some((id) => employeeIdSet.has(id))) return false;
    }
    if (focusAreaIdSet.size > 0) {
      const requestEmployees = [
        employeeById.get(request.requester_emp_id),
        request.target_emp_id ? employeeById.get(request.target_emp_id) : null,
      ].filter((employee): employee is EmployeeReportRow => employee != null);
      const shiftAreaIds = [
        ...requestStateFocusAreaIds(request.requester_state, shiftById),
        ...requestStateFocusAreaIds(request.target_state, shiftById),
      ];
      if (
        !requestEmployees.some((employee) =>
          hasAnyNumber(employee.focus_area_ids, focusAreaIdSet),
        ) &&
        !shiftAreaIds.some((id) => focusAreaIdSet.has(id))
      ) {
        return false;
      }
    }
    if (
      !requestStateMatchesShiftCategories(request.requester_state, shiftCategoryIdSet) &&
      !requestStateMatchesShiftCategories(request.target_state, shiftCategoryIdSet)
    ) {
      return false;
    }
    if (
      !requestStateMatchesJobs(request.requester_state, jobIdSet) &&
      !requestStateMatchesJobs(request.target_state, jobIdSet)
    ) {
      return false;
    }
    return true;
  });
  const employeeNameByUserId = new Map(
    historicalEmployeeDirectory
      .filter((row) => row.user_id)
      .map((row) => [row.user_id as string, formatName(row)]),
  );
  // Everything a manager reads off the request card, flattened: the shifts
  // by name, job, focus area and time on each side, the call-off reason, who
  // decided and what they wrote.
  const describeRequestShift = (
    state: ScheduleCellState | null | undefined,
    date: string | null,
  ) => {
    const segments = state?.segments ?? [];
    const shifts = segments
      .map((segment) => (segment.shiftId == null ? null : shiftById.get(segment.shiftId)))
      .filter((shift): shift is ShiftCategoryRow => shift != null);
    const times = requestSegmentTimes(state, shiftById).map(({ start, end }) =>
      formatScheduleTimeRange(start, end, date),
    );
    const focusAreaIds = new Set<number>();
    if (state?.focusAreaId != null) focusAreaIds.add(state.focusAreaId);
    for (const shift of shifts) {
      if (shift.focus_area_id != null) focusAreaIds.add(shift.focus_area_id);
    }
    return {
      shift: shifts.map((shift) => shift.name).join("; "),
      jobs: segments
        .map((segment) => jobById.get(segment.jobId))
        .filter((job): job is string => Boolean(job))
        .join("; "),
      focusArea: [...focusAreaIds]
        .map((id) => focusAreaById.get(id))
        .filter((name): name is string => Boolean(name))
        .join("; "),
      time: times.filter((time): time is string => Boolean(time)).join("; "),
    };
  };
  const shiftRequests: ShiftRequestReportRow[] = matchingShiftRequests.map((request) => {
    const resolvedAt = request.resolved_at ?? "";
    const resolutionHours = request.resolved_at
      ? roundHours(
          (new Date(request.resolved_at).getTime() - new Date(request.created_at).getTime()) /
            3_600_000,
        )
      : null;
    const requesterShift = describeRequestShift(
      request.requester_state,
      request.requester_shift_date,
    );
    const targetShift = describeRequestShift(request.target_state, request.target_shift_date);

    return {
      id: request.id,
      type: request.type,
      status: request.status,
      requester: employeeNameById.get(request.requester_emp_id) ?? "Unknown employee",
      requesterShiftDate: request.requester_shift_date,
      requesterShift: requesterShift.shift,
      requesterJobs: requesterShift.jobs,
      requesterFocusArea: requesterShift.focusArea,
      requesterTime: requesterShift.time,
      target: request.target_emp_id
        ? (employeeNameById.get(request.target_emp_id) ?? "Unknown employee")
        : "",
      targetShiftDate: request.target_shift_date ?? "",
      targetShift: targetShift.shift,
      targetJobs: targetShift.jobs,
      targetFocusArea: targetShift.focusArea,
      targetTime: targetShift.time,
      absenceType:
        request.absence_type_id == null ? "" : (absenceTypeById.get(request.absence_type_id) ?? ""),
      createdAt: request.created_at,
      resolvedAt,
      resolutionHours,
      decidedBy: request.admin_user_id
        ? (employeeNameByUserId.get(request.admin_user_id) ?? "Manager")
        : "",
      note: readShiftRequestNote(request.admin_note)?.text ?? "",
    };
  });

  const staffActivityEvents: StaffActivityEventReportRow[] = matchingShiftRequests.flatMap(
    (request) => {
      const participants: Array<{
        employeeId: string;
        counterpartId: string | null;
        date: string;
        state: ScheduleCellState | null;
        participation: "initiated" | "received";
      }> = [
        {
          employeeId: request.requester_emp_id,
          counterpartId: request.target_emp_id,
          date: request.requester_shift_date,
          state: request.requester_state ?? null,
          participation: "initiated",
        },
      ];
      if (request.target_emp_id && request.target_shift_date) {
        participants.push({
          employeeId: request.target_emp_id,
          counterpartId: request.requester_emp_id,
          date: request.target_shift_date,
          state: request.target_state ?? null,
          participation: "received",
        });
      }
      return participants
        .filter(
          (participant) =>
            reportEmployeeIdSet.has(participant.employeeId) &&
            reportDateSet.has(participant.date) &&
            requestStateMatchesShiftCategories(participant.state, shiftCategoryIdSet) &&
            requestStateMatchesJobs(participant.state, jobIdSet),
        )
        .map((participant) => ({
          employeeId: participant.employeeId,
          employeeName: employeeNameById.get(participant.employeeId) ?? "Unknown employee",
          date: participant.date,
          shiftCategories: getRequestStateShiftCategoryIds(participant.state)
            .map((shiftId) => shiftLabelById.get(shiftId) ?? "Unknown shift")
            .join("; "),
          requestType: request.type,
          status: request.status,
          participation: participant.participation,
          counterpart: participant.counterpartId
            ? (employeeNameById.get(participant.counterpartId) ?? "Unknown employee")
            : "",
          resolvedAt: request.resolved_at ?? "",
        }));
    },
  );

  const staffHoursById = new Map(staffHours.map((row) => [row.employeeId, row]));
  const eventsByEmployee = groupBy(staffActivityEvents, (event) => event.employeeId);
  const staffActivitySummaries: StaffActivitySummaryReportRow[] = reportEmployees.map(
    (employee) => {
      const staffHoursRow = staffHoursById.get(employee.id)!;
      const employeeAbsences = absenceEntriesByEmployee.get(employee.id) ?? [];
      const absenceBreakdownValues = new Map<string, { count: number }>();
      for (const item of employeeAbsences) {
        const label = item.entry.label || "Unlabeled absence";
        const current = absenceBreakdownValues.get(label) ?? { count: 0 };
        current.count += 1;
        absenceBreakdownValues.set(label, current);
      }
      const occupiedDates = new Set(
        (allEntriesByEmployee.get(employee.id) ?? []).map((item) => item.entry.date),
      );
      const employeeEvents = eventsByEmployee.get(employee.id) ?? [];
      const requestBreakdownValues = new Map<string, { count: number }>();
      for (const event of employeeEvents) {
        const label = `${event.participation === "initiated" ? "Sent" : "Received"} ${formatShiftRequestTypeLabel(event.requestType).toLowerCase()} (${formatShiftRequestStatusLabel(event.status).toLowerCase()})`;
        const current = requestBreakdownValues.get(label) ?? { count: 0 };
        current.count += 1;
        requestBreakdownValues.set(label, current);
      }
      return {
        employeeId: employee.id,
        employeeName: formatName(employee),
        scheduledHours: staffHoursRow.scheduledHours,
        shiftCount: staffHoursRow.shiftCount,
        workedDays: staffHoursRow.workedDays,
        shiftBreakdown: staffHoursRow.shiftBreakdown,
        jobBreakdown: staffHoursRow.jobBreakdown,
        indicatorBreakdown: staffHoursRow.indicatorBreakdown,
        publishedAbsenceDays: employeeAbsences.length,
        absenceBreakdown: formatBreakdown(absenceBreakdownValues),
        unscheduledDays: reportDates.filter((date) => !occupiedDates.has(date)).length,
        approvedImpactCount: employeeEvents.filter((event) => event.status === "approved").length,
        allRequestCount: employeeEvents.length,
        initiatedRequestCount: employeeEvents.filter((event) => event.participation === "initiated")
          .length,
        receivedRequestCount: employeeEvents.filter((event) => event.participation === "received")
          .length,
        requestBreakdown: formatBreakdown(requestBreakdownValues),
      };
    },
  );

  // Approving a whole-day call-off writes its absence onto the day, so the
  // call-off row below already stands for it.
  const approvedCalloffDays = new Set(
    source.shiftRequests
      .filter((request) => request.type === "calloff" && request.status === "approved")
      .map((request) => `${request.requester_emp_id}:${request.requester_shift_date}`),
  );
  const absenceRows: AbsenceCalloffReportRow[] = absenceEntries
    .filter(({ entry }) => !approvedCalloffDays.has(`${entry.empId}:${entry.date}`))
    .map(({ entry }) => ({
      kind: "absence",
      employeeName: employeeNameById.get(entry.empId) ?? "Unknown employee",
      date: entry.date,
      absenceType: entry.label,
      status: "published",
      droppedShift: "",
      droppedShiftFocusArea: "",
      droppedShiftTime: "",
      submittedAt: "",
      noticeHours: null,
      decidedAt: "",
      decidedBy: "",
      note: "",
    }));
  // Every call-off in the range, whatever became of it: a manager reading
  // this wants to know who called off, when, and with how much notice, and a
  // rejected or withdrawn call-off is still a call-off.
  const calloffRows: AbsenceCalloffReportRow[] = source.shiftRequests
    .filter((request) => {
      if (request.type !== "calloff") {
        return false;
      }
      if (!reportDateSet.has(request.requester_shift_date)) return false;
      if (employeeIdSet.size > 0 && !employeeIdSet.has(request.requester_emp_id)) return false;
      const requester = employeeById.get(request.requester_emp_id);
      if (!requester) return false;
      return (
        hasAnyNumber(requester.focus_area_ids, focusAreaIdSet) ||
        requestStateFocusAreaIds(request.requester_state, shiftById).some((id) =>
          focusAreaIdSet.has(id),
        )
      );
    })
    .map((request) => {
      const dropped = describeRequestShift(request.requester_state, request.requester_shift_date);
      const earliestStart = requestSegmentTimes(request.requester_state, shiftById)
        .map(({ start }) => start)
        .filter((value): value is string => Boolean(value))
        .sort()[0];
      const shiftStart = earliestStart
        ? zonedDateTimeToInstant(request.requester_shift_date, earliestStart, source.org.timezone)
        : null;
      return {
        kind: "calloff" as const,
        employeeName: employeeNameById.get(request.requester_emp_id) ?? "Unknown employee",
        date: request.requester_shift_date,
        absenceType:
          request.absence_type_id == null
            ? ""
            : (absenceTypeById.get(request.absence_type_id) ?? "Unknown absence type"),
        status: request.status,
        droppedShift: dropped.shift,
        droppedShiftFocusArea: dropped.focusArea,
        droppedShiftTime: dropped.time,
        submittedAt: request.created_at,
        noticeHours: shiftStart
          ? roundHours((shiftStart.getTime() - new Date(request.created_at).getTime()) / 3_600_000)
          : null,
        decidedAt: request.resolved_at ?? "",
        decidedBy: request.admin_user_id
          ? (employeeNameByUserId.get(request.admin_user_id) ?? "Manager")
          : "",
        note: readShiftRequestNote(request.admin_note)?.text ?? "",
      };
    });

  const rosterStatus = rosterEmployees.map((employee) => ({
    employeeId: employee.id,
    employeeNumber: employee.employee_number,
    employeeName: formatName(employee),
    status: reportStatus(employee),
    employmentType: employee.employment_type ?? "full_time",
    focusAreas: formatList(employee.focus_area_ids, focusAreaById, unknownFocusArea),
    roles: formatList(employee.role_ids, roleById, unknownRole),
    certification:
      employee.certification_id == null
        ? ""
        : (certificationById.get(employee.certification_id) ?? unknownCertification),
    departments: formatList(
      resolveEmployeeDepartmentIds(employee, focusAreaDepartmentIdById),
      departmentById,
      "Unknown department",
    ),
    linkedAccount: Boolean(employee.user_id),
    pendingInvitation: pendingInvitationByEmployeeId.get(employee.id) ?? "",
  }));
  const certificationRoleMatrix = rosterEmployees.map((employee) => ({
    employeeId: employee.id,
    employeeNumber: employee.employee_number,
    employeeName: formatName(employee),
    status: reportStatus(employee),
    certification:
      employee.certification_id == null
        ? ""
        : (certificationById.get(employee.certification_id) ?? unknownCertification),
    roles: formatList(employee.role_ids, roleById, unknownRole),
    focusAreas: formatList(employee.focus_area_ids, focusAreaById, unknownFocusArea),
    departments: formatList(
      resolveEmployeeDepartmentIds(employee, focusAreaDepartmentIdById),
      departmentById,
      "Unknown department",
    ),
    missingCertification: employee.certification_id == null,
    missingRole: (employee.role_ids ?? []).length === 0,
  }));
  const accountAccess = rosterEmployees.map((employee) => {
    const pendingInvitation = pendingInvitationByEmployeeId.get(employee.id) ?? "";
    const linkedAccount = Boolean(employee.user_id);
    return {
      employeeId: employee.id,
      employeeNumber: employee.employee_number,
      employeeName: formatName(employee),
      status: reportStatus(employee),
      email: employee.email ?? "",
      linkedAccount,
      pendingInvitation,
      accountAccessStatus: linkedAccount
        ? "Linked"
        : pendingInvitation
          ? "Invitation pending"
          : "Not invited",
    };
  });

  // A cell names the focus area only for work outside the person's own, as
  // the grid does, since the row alone says where their shifts usually are.
  const matrixShiftLabel = (item: ResolvedEntry, ownFocusAreaIds: readonly number[]) => {
    const otherAreas = getEntryFocusAreaIds(item, shiftById)
      .filter((id) => !ownFocusAreaIds.includes(id))
      .map((id) => focusAreaById.get(id))
      .filter((name): name is string => Boolean(name));
    return otherAreas.length > 0
      ? `${item.entry.label} · ${otherAreas.join(", ")}`
      : item.entry.label;
  };

  const scheduleMatrix = {
    dates: reportDates,
    rows: reportEmployees.map((employee) => {
      const cells: Record<string, string> = {};
      for (const date of reportDates) {
        const shiftLabels = (entriesByEmployeeDate.get(`${employee.id}_${date}`) ?? []).map(
          (item) => matrixShiftLabel(item, employee.focus_area_ids ?? []),
        );
        const absence = absenceMatrixText.get(`${employee.id}_${date}`);
        const labels = absence
          ? absence.first
            ? [absence.text, ...shiftLabels]
            : [...shiftLabels, absence.text]
          : shiftLabels;
        // Shift labels lead so a cell stays readable when it carries no notes.
        const noteLabels = noteLabelsByEmployeeDate.get(`${employee.id}_${date}`) ?? [];
        cells[date] = [...labels, ...noteLabels].join(" / ");
      }
      return {
        employeeId: employee.id,
        employeeName: formatName(employee),
        focusAreas: formatList(employee.focus_area_ids, focusAreaById, unknownFocusArea),
        cells,
      };
    }),
  };

  const totalScheduledHours = roundHours(
    staffHours.reduce((sum, row) => sum + row.scheduledHours, 0),
  );
  const shiftPeriodSummary: ShiftPeriodSummaryReport = {
    startDate: range.startDate,
    endDate: range.endDate,
    dayCount: reportDates.length,
    activeStaffCount: activeEmployees.length,
    scheduledStaffCount,
    totalScheduledHours,
    totalShifts: shiftEntries.reduce(
      (sum, item) =>
        sum + countReportShifts(item, shiftById, focusAreaIdSet, shiftCategoryIdSet, jobIdSet),
      0,
    ),
    totalAbsences: absenceEntries.length,
    // Only people the Staff hours table shows, so every alert has its row.
    overtimeAlertCount: staffHours.filter(
      (row) => row.overtime && (row.shiftCount > 0 || row.absenceCount > 0),
    ).length,
    openSlotCount: totalOpenSlots,
    coveragePct,
    requestCount: shiftRequests.length,
  };

  return {
    orgId: source.org.id,
    orgName: source.org.name,
    orgTimezone: source.org.timezone,
    labels: reportLabelsFor(source.org),
    generatedAt: source.generatedAt ?? new Date().toISOString(),
    range,
    payPeriodStartDate: source.org.pay_period_start_date,
    filters: {
      employeeIds: [...employeeIdSet],
      focusAreaIds: [...focusAreaIdSet],
      shiftCategoryIds: [...shiftCategoryIdSet],
      jobIds: [...jobIdSet],
      indicatorTypeIds: [...indicatorTypeIdSet],
      dates: dates.length > 0 ? dates : [],
    },
    filterOptions,
    reports: {
      employeeDirectory,
      staffHours,
      staffActivity: {
        summaries: staffActivitySummaries,
        events: staffActivityEvents.sort(
          (left, right) =>
            left.date.localeCompare(right.date) ||
            left.employeeName.localeCompare(right.employeeName),
        ),
      },
      mentoringHours,
      mentoringDetail,
      coverage,
      shiftPeriodSummary,
      shiftRequests,
      absencesCalloffs: [...absenceRows, ...calloffRows].sort((left, right) =>
        left.date.localeCompare(right.date),
      ),
      rosterStatus,
      certificationRoleMatrix,
      accountAccess,
      scheduleMatrix,
      shiftNotes,
    },
  };
}

const PLAIN_NUMBER = /^-?\d[\d,]*(\.\d+)?%?$/;

function escapeCsvField(value: string | number | boolean | null | undefined): string {
  if (value == null) return "";
  // A cell a spreadsheet would run as a formula starts with a quote, which it
  // shows as text (OWASP CSV injection); a negative number and the empty
  // cell's "-" stay as they are.
  const raw = String(value);
  const normalized =
    /^[=+\-@\t\r]/.test(raw) && raw !== "-" && !PLAIN_NUMBER.test(raw) ? `'${raw}` : raw;
  if (
    normalized.includes(",") ||
    normalized.includes('"') ||
    normalized.includes("\n") ||
    normalized.includes("\r")
  ) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

// The byte order mark tells Excel the file is UTF-8, so accented names open intact.
function buildCsv(headers: string[], rows: OperationsReportCell[][]): string {
  return (
    "\uFEFF" +
    [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvField(formatReportCellForDisplay(cell))).join(","))
      .join("\r\n")
  );
}

export interface OperationsReportTable {
  title: string;
  headers: string[];
  rows: OperationsReportCell[][];
}

/** The report's table, in the order the person sorted it on screen when `sort` is given. */
export function buildOperationsReportTable(
  payload: OperationsReportPayload,
  report: OperationsReportType,
  sort?: OperationsReportSort,
): OperationsReportTable {
  const preview = buildOperationsReportPreviewTable(payload, report);
  return {
    title: preview.title,
    headers: preview.columns.map((column) => column.label),
    rows:
      sort && isSortableReportColumn(preview.columns, sort.column)
        ? sortReportRows(preview.rows, sort.column, sort.dir)
        : preview.rows,
  };
}

export function buildOperationsReportCsv(
  payload: OperationsReportPayload,
  report: OperationsReportType,
  sort?: OperationsReportSort,
): string {
  const table = buildOperationsReportTable(payload, report, sort);
  return buildCsv(table.headers, table.rows);
}

function normalizePdfText(value: OperationsReportCell): string {
  return formatReportCellForDisplay(value)
    .replace(/\u00A0/g, " ")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...");
}

function wrapPdfCell(value: OperationsReportCell, width: number, fontSize: number): string[] {
  const text = normalizePdfText(value).replace(/\s+/g, " ").trim();
  const maxChars = Math.max(4, Math.floor(width / (fontSize * 0.56)));
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const parts =
      word.length > maxChars
        ? Array.from({ length: Math.ceil(word.length / maxChars) }, (_, index) =>
            word.slice(index * maxChars, (index + 1) * maxChars),
          )
        : [word];
    for (const part of parts) {
      const next = current ? `${current} ${part}` : part;
      if (next.length > maxChars && current) {
        lines.push(current);
        current = part;
      } else {
        current = next;
      }
    }
  }

  if (current) lines.push(current);
  if (lines.length === 0) return ["-"];
  return lines;
}

function pdfTextCommand(
  x: number,
  y: number,
  size: number,
  value: string,
  color?: [number, number, number],
  font = "F1",
): string {
  const command = `BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm <${encodeWinAnsiHex(value)}> Tj ET`;
  if (!color) return command;
  const [red, green, blue] = color.map((channel) => channel.toFixed(3));
  return `q ${red} ${green} ${blue} rg ${command} Q`;
}

function pdfFillRectCommand(
  x: number,
  y: number,
  width: number,
  height: number,
  gray: number,
): string {
  const shade = gray.toFixed(3);
  return `q ${shade} ${shade} ${shade} rg ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f Q`;
}

function pdfFillRgbRectCommand(
  x: number,
  y: number,
  width: number,
  height: number,
  color: [number, number, number],
): string {
  const [red, green, blue] = color.map((channel) => channel.toFixed(3));
  return `q ${red} ${green} ${blue} rg ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f Q`;
}

function estimatePdfTextWidth(value: string, size: number): number {
  return value.length * size * 0.56;
}

function pdfImageCommand(
  name: string,
  x: number,
  top: number,
  width: number,
  height: number,
): string {
  return `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${(top - height).toFixed(2)} cm /${name} Do Q`;
}

type PdfPngImage = {
  width: number;
  height: number;
  rgb: Uint8Array;
  alpha: Uint8Array | null;
};

let cachedReportLockup: PdfPngImage | null | undefined;
// public/lockup.png is a 16 px wordmark rendered at 8x.
const LOCKUP_SOURCE_FONT_PX = 128;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function paethPredictor(left: number, up: number, upperLeft: number): number {
  const estimate = left + up - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upperLeftDistance = Math.abs(estimate - upperLeft);

  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) return left;
  if (upDistance <= upperLeftDistance) return up;
  return upperLeft;
}

function parseRgbaPng(buffer: Buffer, tintColor?: [number, number, number]): PdfPngImage {
  const signature = "89504e470d0a1a0a";
  if (buffer.subarray(0, 8).toString("hex") !== signature) {
    throw new Error("Report logo must be a PNG image.");
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlaceMethod = 0;
  const idatChunks: Buffer[] = [];

  while (offset < buffer.byteLength) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const data = buffer.subarray(dataStart, dataEnd);

    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
      interlaceMethod = data[12] ?? 0;
    } else if (type === "IDAT") {
      idatChunks.push(Buffer.from(data));
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8 || colorType !== 6 || interlaceMethod !== 0) {
    throw new Error("Report logo PNG must be non-interlaced 8-bit RGBA.");
  }

  const compressed = Buffer.concat(idatChunks);
  const inflated = inflateSync(compressed);
  const bytesPerPixel = 4;
  const rowLength = width * bytesPerPixel;
  const raw = new Uint8Array(width * height * bytesPerPixel);
  let sourceOffset = 0;

  for (let row = 0; row < height; row += 1) {
    const filter = inflated[sourceOffset] ?? 0;
    sourceOffset += 1;
    const rowOffset = row * rowLength;

    for (let column = 0; column < rowLength; column += 1) {
      const encoded = inflated[sourceOffset + column] ?? 0;
      const left = column >= bytesPerPixel ? (raw[rowOffset + column - bytesPerPixel] ?? 0) : 0;
      const up = row > 0 ? (raw[rowOffset - rowLength + column] ?? 0) : 0;
      const upperLeft =
        row > 0 && column >= bytesPerPixel
          ? (raw[rowOffset - rowLength + column - bytesPerPixel] ?? 0)
          : 0;
      let decoded = encoded;

      if (filter === 1) {
        decoded = encoded + left;
      } else if (filter === 2) {
        decoded = encoded + up;
      } else if (filter === 3) {
        decoded = encoded + Math.floor((left + up) / 2);
      } else if (filter === 4) {
        decoded = encoded + paethPredictor(left, up, upperLeft);
      } else if (filter !== 0) {
        throw new Error("Report logo PNG uses an unsupported filter.");
      }

      raw[rowOffset + column] = decoded & 0xff;
    }

    sourceOffset += rowLength;
  }

  const pixelCount = width * height;
  const rgb = new Uint8Array(pixelCount * 3);
  const alpha = new Uint8Array(pixelCount);
  let hasAlpha = false;

  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const rawOffset = pixel * 4;
    const rgbOffset = pixel * 3;
    alpha[pixel] = raw[rawOffset + 3] ?? 255;
    if (tintColor && alpha[pixel] > 0) {
      rgb[rgbOffset] = Math.round(tintColor[0] * 255);
      rgb[rgbOffset + 1] = Math.round(tintColor[1] * 255);
      rgb[rgbOffset + 2] = Math.round(tintColor[2] * 255);
    } else {
      rgb[rgbOffset] = raw[rawOffset] ?? 0;
      rgb[rgbOffset + 1] = raw[rawOffset + 1] ?? 0;
      rgb[rgbOffset + 2] = raw[rawOffset + 2] ?? 0;
    }
    if (alpha[pixel] !== 255) {
      hasAlpha = true;
    }
  }

  return {
    width,
    height,
    rgb: deflateSync(rgb),
    alpha: hasAlpha ? deflateSync(alpha) : null,
  };
}

/**
 * Reads the app's own brand lockup PNG for the PDF export.
 *
 * Each readFileSync takes a fully literal path, and the two locations are
 * spelled out rather than looped over, because Turbopack resolves that argument
 * statically to decide what to trace. Handing it a loop variable made it give
 * up and trace the *whole project* into the server output — every source file
 * and the entire public folder, on every serverless function — which is dead
 * weight on each cold start.
 *
 * Two locations because cwd differs depending on whether the app was started
 * from the monorepo root or from apps/web. A miss returns null rather than
 * throwing, so a PDF still renders (without the artwork) in an environment that
 * does not expose public assets.
 */
function readReportLockup(): Buffer | null {
  try {
    return readFileSync(join(process.cwd(), "public", "lockup.png"));
  } catch {
    /* fall through to the monorepo-root location */
  }
  try {
    return readFileSync(join(process.cwd(), "apps", "web", "public", "lockup.png"));
  } catch {
    return null;
  }
}

function getReportLockup(): PdfPngImage | null {
  if (cachedReportLockup !== undefined) return cachedReportLockup;

  const bytes = readReportLockup();
  cachedReportLockup = bytes ? parseRgbaPng(bytes) : null;
  return cachedReportLockup;
}

function formatPdfDateRangeLabel(range: OperationsReportRange): string {
  return `${formatReportDateForDisplay(range.startDate)} to ${formatReportDateForDisplay(range.endDate)}`;
}

function formatPdfPrintedDate(value: string, timeZone: string | null): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
  };

  try {
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: timeZone ?? "UTC",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: "UTC",
    }).format(date);
  }
}

function addOperationsPdfHeader(
  commands: string[],
  payload: OperationsReportPayload,
  report: OperationsReportType,
  table: OperationsReportTable,
  margin: number,
  top: number,
  contentWidth: number,
  lockup: PdfPngImage | null,
): number {
  const brandSize = 17;
  const brandRowHeight = 24;
  const ink: [number, number, number] = [0.059, 0.09, 0.141];
  const orgText: [number, number, number] = [0.29, 0.376, 0.502];
  const muted: [number, number, number] = [0.29, 0.376, 0.502];
  const divider: [number, number, number] = [0.059, 0.09, 0.141];
  const orgSize = 11;
  const separatorHeight = 16;
  const separatorPadding = 7;
  const separatorVisualWidth = 2.4;
  const separatorStrokeWidth = 0.8;
  const printedSize = 8;
  const titleSize = 9;
  const wordmark = "dubgrid";
  const lineCenterY = top - brandRowHeight / 2;
  const textCenterOffset = 0.26;
  const orgTextCenterOffset = 0.35;
  const brandBaseline = lineCenterY - brandSize * textCenterOffset;
  let brandRight: number;

  if (lockup) {
    const height = (brandSize * lockup.height) / LOCKUP_SOURCE_FONT_PX;
    const width = (height * lockup.width) / lockup.height;
    commands.push(pdfImageCommand("Lockup", margin, lineCenterY + height / 2, width, height));
    brandRight = margin + width;
  } else {
    const symbol = getBrandSymbolLockupLayout(brandSize);
    const inkTop = brandBaseline - symbol.belowBaseline + symbol.height;
    const wordmarkX = margin + symbol.width + symbol.marginRight;
    commands.push(...pdfBrandMarkCommands(margin, inkTop, symbol.width));
    commands.push(pdfTextCommand(wordmarkX, brandBaseline, brandSize, wordmark, ink, "F2"));
    brandRight = wordmarkX + estimatePdfTextWidth(wordmark, brandSize);
  }

  const separatorX = brandRight + separatorPadding;
  const separatorStrokeX = separatorX + (separatorVisualWidth - separatorStrokeWidth) / 2;
  const separatorY = lineCenterY - separatorHeight / 2;
  const orgX = separatorX + separatorVisualWidth + separatorPadding;
  const orgBaseline = lineCenterY - orgSize * orgTextCenterOffset;
  const printedY = top - 38;
  const dividerY = top - 48;
  const titleLabel = REPORTS_WITHOUT_DATE_HEADER.has(report)
    ? table.title
    : `${table.title} - ${formatPdfDateRangeLabel(payload.range)}`;
  const printedLabel = `Printed ${formatPdfPrintedDate(payload.generatedAt, payload.orgTimezone)}`;
  const printedX = margin + contentWidth - estimatePdfTextWidth(printedLabel, printedSize);

  commands.push(
    pdfFillRgbRectCommand(
      separatorStrokeX,
      separatorY,
      separatorStrokeWidth,
      separatorHeight,
      [0.58, 0.639, 0.722],
    ),
  );
  commands.push(pdfTextCommand(orgX, orgBaseline, orgSize, payload.orgName, orgText));
  commands.push(pdfTextCommand(margin, printedY, titleSize, titleLabel, muted));
  commands.push(pdfTextCommand(printedX, printedY, printedSize, printedLabel, muted));
  commands.push(pdfFillRgbRectCommand(margin, dividerY, contentWidth, 1.4, divider));

  return dividerY - 16;
}

/** WinAnsi's bytes for characters outside Latin-1 (PDF 32000, Annex D). */
const WIN_ANSI_EXTRA_BYTES = new Map<number, number>([
  [0x20ac, 0x80],
  [0x201a, 0x82],
  [0x0192, 0x83],
  [0x201e, 0x84],
  [0x2026, 0x85],
  [0x2020, 0x86],
  [0x2021, 0x87],
  [0x02c6, 0x88],
  [0x2030, 0x89],
  [0x0160, 0x8a],
  [0x2039, 0x8b],
  [0x0152, 0x8c],
  [0x017d, 0x8e],
  [0x2018, 0x91],
  [0x2019, 0x92],
  [0x201c, 0x93],
  [0x201d, 0x94],
  [0x2022, 0x95],
  [0x2013, 0x96],
  [0x2014, 0x97],
  [0x02dc, 0x98],
  [0x2122, 0x99],
  [0x0161, 0x9a],
  [0x203a, 0x9b],
  [0x0153, 0x9c],
  [0x017e, 0x9e],
  [0x0178, 0x9f],
  [0x2027, 0xb7],
]);

function winAnsiByte(codePoint: number): number | null {
  if ((codePoint >= 0x20 && codePoint <= 0x7e) || (codePoint >= 0xa0 && codePoint <= 0xff)) {
    return codePoint;
  }
  return WIN_ANSI_EXTRA_BYTES.get(codePoint) ?? null;
}

/**
 * Text as the WinAnsi bytes the report fonts declare. A letter WinAnsi lacks
 * (the ễ in Nguyễn) drops its accents first, so a name stays readable; only
 * a character with nothing left in WinAnsi prints as "?".
 */
function encodeWinAnsiHex(value: string): string {
  const bytes: number[] = [];
  // NFC first: a name typed on a Mac can store "é" as "e" plus a combining
  // accent, which has a byte only once composed.
  for (const char of value.normalize("NFC")) {
    const direct = winAnsiByte(char.codePointAt(0) ?? 0x3f);
    if (direct != null) {
      bytes.push(direct);
      continue;
    }
    if (/^\p{M}+$/u.test(char)) continue;
    const base = [...char.normalize("NFD")]
      .map((part) => winAnsiByte(part.codePointAt(0) ?? 0x3f))
      .filter((byte): byte is number => byte != null);
    bytes.push(...(base.length > 0 ? base : [0x3f]));
  }
  return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function pdfImageObject(
  image: PdfPngImage,
  channel: "rgb" | "alpha",
  smaskObjectId: number | null = null,
): string {
  const data = channel === "rgb" ? image.rgb : image.alpha;
  if (!data) {
    throw new Error("Missing PDF image channel.");
  }

  const stream = `${bytesToHex(data)}>`;
  const colorSpace = channel === "rgb" ? "/DeviceRGB" : "/DeviceGray";
  const smask = smaskObjectId == null ? "" : ` /SMask ${smaskObjectId} 0 R`;

  return `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode]${smask} /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
}

function buildPdfDocument(pageStreams: string[], lockup: PdfPngImage | null): ArrayBuffer {
  const encoder = new TextEncoder();
  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  const fontObjectId = 3;
  const boldFontObjectId = 4;
  let lockupObjectId: number | null = null;

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  // Without an encoding a standard font reads StandardEncoding, where
  // Latin-1's accented letters sit at other bytes.
  objects[fontObjectId] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[boldFontObjectId] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

  if (lockup) {
    let smaskObjectId: number | null = null;
    if (lockup.alpha) {
      smaskObjectId = objects.length;
      objects[smaskObjectId] = pdfImageObject(lockup, "alpha");
    }
    lockupObjectId = objects.length;
    objects[lockupObjectId] = pdfImageObject(lockup, "rgb", smaskObjectId);
  }

  for (const stream of pageStreams) {
    const contentId = objects.length;
    objects[contentId] =
      `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`;
    const pageId = objects.length;
    const xObjectResources =
      lockupObjectId == null ? "" : ` /XObject << /Lockup ${lockupObjectId} 0 R >>`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 ${fontObjectId} 0 R /F2 ${boldFontObjectId} 0 R >>${xObjectResources} >> /Contents ${contentId} 0 R >>`;
    pageObjectIds.push(pageId);
  }

  objects[2] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjectIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = encoder.encode(pdf).length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += "0000000000 65535 f \n";
  for (let id = 1; id < objects.length; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return toArrayBuffer(encoder.encode(pdf));
}

export function buildOperationsReportPdf(
  payload: OperationsReportPayload,
  report: OperationsReportType,
  sort?: OperationsReportSort,
): ArrayBuffer {
  const table = buildOperationsReportTable(payload, report, sort);
  const pageStreams: string[] = [];
  const lockup = getReportLockup();
  const margin = 32;
  const pageHeight = 612;
  const contentWidth = 792 - margin * 2;
  const bodyFontSize = table.headers.length > 8 ? 6 : 7;
  const headerFontSize = table.headers.length > 8 ? 6 : 7;
  const baseLineHeight = table.headers.length > 8 ? 8 : 9;
  let commands: string[] = [];
  let y = pageHeight - margin;
  let bodyRowIndex = 0;

  const startPage = () => {
    if (commands.length > 0) {
      pageStreams.push(commands.join("\n"));
    }
    commands = [];
    y = pageHeight - margin;
  };

  const addLine = (value: string, size = 9, gap = 12) => {
    if (y < margin + gap) startPage();
    commands.push(pdfTextCommand(margin, y, size, value));
    y -= gap;
  };

  y = addOperationsPdfHeader(commands, payload, report, table, margin, y, contentWidth, lockup);

  const details = buildOperationsReportMetrics(payload, report);
  if (details.length > 0) {
    addLine(details.map((metric) => `${metric.label}: ${metric.value}`).join(" | "), 8, 16);
  }

  const firstColumnWidth = Math.min(128, Math.max(82, contentWidth * 0.18));
  const remainingWidth = contentWidth - firstColumnWidth;
  const otherColumnCount = Math.max(1, table.headers.length - 1);
  const widths = table.headers.map((_, index) =>
    index === 0 ? firstColumnWidth : remainingWidth / otherColumnCount,
  );

  const addTableRow = (cells: OperationsReportCell[], isHeader = false) => {
    const fontSize = isHeader ? headerFontSize : bodyFontSize;
    const verticalPadding = isHeader ? 5 : 6;
    const wrapped = cells.map((cell, index) => wrapPdfCell(cell, widths[index] ?? 48, fontSize));
    const lineCount = Math.max(...wrapped.map((cellLines) => cellLines.length));
    const rowHeight = verticalPadding * 2 + fontSize + Math.max(0, lineCount - 1) * baseLineHeight;

    if (y - rowHeight < margin) {
      startPage();
      addTableRow(table.headers, true);
    }

    if (!isHeader && bodyRowIndex % 2 === 1) {
      commands.push(
        pdfFillRectCommand(
          margin - 4,
          y - rowHeight,
          contentWidth + 8,
          rowHeight,
          REPORT_PDF_STRIPED_ROW_GRAY,
        ),
      );
    }

    let x = margin;
    const firstBaseline = y - verticalPadding - fontSize;
    for (let columnIndex = 0; columnIndex < wrapped.length; columnIndex += 1) {
      const cellLines = wrapped[columnIndex] ?? ["-"];
      for (let lineIndex = 0; lineIndex < cellLines.length; lineIndex += 1) {
        commands.push(
          pdfTextCommand(
            x,
            firstBaseline - lineIndex * baseLineHeight,
            fontSize,
            cellLines[lineIndex],
          ),
        );
      }
      x += widths[columnIndex] ?? 48;
    }
    y -= rowHeight;
    if (!isHeader) {
      bodyRowIndex += 1;
    }
  };

  addTableRow(table.headers, true);
  if (table.rows.length === 0) {
    addLine("No rows for this report.", 8, 10);
  } else {
    for (const row of table.rows) {
      addTableRow(row);
    }
  }

  if (commands.length > 0) {
    pageStreams.push(commands.join("\n"));
  }

  return buildPdfDocument(pageStreams, lockup);
}

/**
 * Coverage engine snapshots as report cells. A snapshot's key is
 * `area:job:shift` (or `area:category` for an older requirement), where job 0
 * and shift `null` mean any.
 */
type OperationsReports = OperationsReportPayload["reports"];

/** The payload rows each report reads; the two mentoring reports total each other's. */
const REPORT_ROWS_KEYS: Record<OperationsReportType, readonly (keyof OperationsReports)[]> = {
  "employee-directory": ["employeeDirectory"],
  "staff-hours": ["staffHours"],
  "staff-activity": ["staffActivity"],
  "mentoring-hours": ["mentoringHours", "mentoringDetail"],
  "mentoring-detail": ["mentoringHours", "mentoringDetail"],
  coverage: ["coverage"],
  "shift-period-summary": ["shiftPeriodSummary"],
  "shift-requests": ["shiftRequests"],
  "absences-calloffs": ["absencesCalloffs"],
  "roster-status": ["rosterStatus"],
  "certification-role-matrix": ["certificationRoleMatrix"],
  "account-access": ["accountAccess"],
  "schedule-matrix": ["scheduleMatrix"],
  "shift-notes": ["shiftNotes"],
};

const PEOPLE_ONLY_REPORTS: ReadonlySet<OperationsReportType> = new Set([
  "employee-directory",
  "roster-status",
  "certification-role-matrix",
  "account-access",
]);

/** Reports that read the published schedule, requests or notes; the rest list people only. */
export function reportNeedsSchedule(report: OperationsReportType): boolean {
  return !PEOPLE_ONLY_REPORTS.has(report);
}

/** Reports whose numbers include staffing coverage, the costliest part to load. */
export function reportNeedsCoverage(report: OperationsReportType): boolean {
  return report === "coverage" || report === "shift-period-summary";
}

/**
 * The payload with only one report's rows, plus the period summary every
 * report's figures read. The page shows one report at a time, so nothing
 * else (everyone's contact details included) needs to leave the server.
 */
export function scopeReportPayload(
  payload: OperationsReportPayload,
  report: OperationsReportType,
): OperationsReportPayload {
  const empty: OperationsReports = {
    employeeDirectory: [],
    staffHours: [],
    staffActivity: { summaries: [], events: [] },
    mentoringHours: [],
    mentoringDetail: [],
    coverage: [],
    shiftPeriodSummary: payload.reports.shiftPeriodSummary,
    shiftRequests: [],
    absencesCalloffs: [],
    rosterStatus: [],
    certificationRoleMatrix: [],
    accountAccess: [],
    scheduleMatrix: { dates: payload.reports.scheduleMatrix.dates, rows: [] },
    shiftNotes: [],
  };
  const kept = Object.fromEntries(
    REPORT_ROWS_KEYS[report].map((key) => [key, payload.reports[key]]),
  ) as Partial<OperationsReports>;
  // The page reads its filter lists from their own request, so a report carries none.
  const filterOptions: OperationsReportPayload["filterOptions"] = {
    employees: [],
    focusAreas: [],
    shiftCategories: [],
    jobs: [],
    indicators: [],
    dates: [],
  };
  return { ...payload, filterOptions, reports: { ...empty, ...kept } };
}

/**
 * Strips email, phone and invitation addresses for a viewer without
 * contact-details access, the same permission the People page and staff
 * export require. An invitation still reads as pending.
 */
export function withoutContactDetails(payload: OperationsReportPayload): OperationsReportPayload {
  return {
    ...payload,
    contactDetailsHidden: true,
    reports: {
      ...payload.reports,
      employeeDirectory: payload.reports.employeeDirectory.map((row) => ({
        ...row,
        email: "",
        phone: "",
      })),
      accountAccess: payload.reports.accountAccess.map((row) => ({
        ...row,
        email: "",
        pendingInvitation: row.pendingInvitation ? "Pending" : "",
      })),
    },
  };
}

export function coverageCellsFromSnapshots(
  snapshots: ReadonlyArray<CoverageCategorySnapshot>,
  jobNameById: ReadonlyMap<number, string>,
): ReportCoverageCell[] {
  return snapshots
    .filter((snapshot) => snapshot.status.required > 0)
    .map((snapshot) => {
      const [, jobKey, shiftKey] = snapshot.rowKey.split(":");
      const jobId = shiftKey === undefined ? 0 : Number(jobKey);
      return {
        date: formatLocalDateKey(snapshot.date),
        focusAreaId: snapshot.focusAreaId,
        shift: shiftKey === "null" ? "Any shift" : snapshot.shiftCategoryName,
        job: jobId > 0 ? (jobNameById.get(jobId) ?? "Unknown job") : "Any job",
        required: snapshot.status.required,
        scheduled: snapshot.status.actual,
      };
    });
}

/**
 * Every row a report query matches, not the first thousand.
 *
 * PostgREST caps a response at `db.max_rows` (1,000 here) for every role,
 * the service role included, and this used to await one request and return
 * whatever came back: an organization past the cap got a report, a CSV and a
 * PDF that were quietly short, with no error anywhere. Takes a page builder
 * rather than a promise so each caller can range, and leans on the same
 * `fetchAllRows` the schedule reads use. Every caller ends its ordering with
 * `id`: without a unique tiebreaker two pages of equal-ranked rows can
 * overlap and drop rows between them.
 */
async function fetchTableRows<T>(
  buildPage: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  return fetchAllRows<T>(
    (from, to) =>
      buildPage(from, to) as PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  );
}

const EMPLOYEE_REPORT_COLUMNS =
  "id, employee_number, first_name, last_name, employment_type, email, phone, status, away_until, suspended_at, suspended_until, seniority, focus_area_ids, certification_id, role_ids, department_ids, user_id";

/**
 * Focus areas in the order Settings lists them: a focus area's own order only
 * counts inside its department.
 */
async function fetchFocusAreasInDepartmentOrder(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<FocusAreaRow[]> {
  const [focusAreas, departments] = await Promise.all([
    fetchTableRows<FocusAreaRow & { sort_order: number }>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("focus_areas", (rows) =>
          rows.select("id, name, department_id, sort_order, archived_at"),
        )
        .order("id", { ascending: true })
        .range(from, to),
    ),
    fetchTableRows<{ id: number; type: string; sort_order: number }>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("departments", (rows) => rows.select("id, type, sort_order"))
        .is("archived_at", null)
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);
  return orderFocusAreasByDepartment(
    focusAreas.map((row) => ({
      row,
      departmentId: row.department_id ?? null,
      sortOrder: row.sort_order,
    })),
    departments.map((department) => ({
      id: department.id,
      type: department.type,
      sortOrder: department.sort_order,
    })),
  ).map(({ row }) => ({
    id: row.id,
    name: row.name,
    department_id: row.department_id,
    archived_at: row.archived_at ?? null,
  }));
}

/**
 * The five lookups the filter dropdowns need. One definition, used by both
 * the full report load and the options-only load, so the dropdowns can never
 * be built from a different query than the report itself.
 */
function fetchFilterOptionSource(
  serviceClient: SupabaseClient,
  orgId: string,
  hiddenUserIds: readonly string[],
) {
  return {
    employees: fetchTableRows<EmployeeReportRow>((from, to) =>
      withoutHiddenStaff(
        orgDb(serviceClient, orgId)
          .query("employees", (rows) => rows.select(EMPLOYEE_REPORT_COLUMNS))
          .is("archived_at", null),
        hiddenUserIds,
      )
        .order("seniority", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    focusAreas: fetchFocusAreasInDepartmentOrder(serviceClient, orgId),
    // Every column the published schedule read resolves segments with, so
    // the report hands these over rather than that read loading them again.
    shiftCategories: fetchTableRows<DbShiftCategory>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("shift_categories", (rows) => rows.select(SHIFT_CATEGORY_COLS))
        .order("id", { ascending: true })
        .range(from, to),
    ),
    // Archived jobs too, so shifts that still hold one are named; the Job
    // filter offers only active ones.
    jobs: fetchTableRows<DbJobDefinition>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("jobs", (rows) => rows.select(JOB_COLS))
        .order("id", { ascending: true })
        .range(from, to),
    ),
    indicatorTypes: fetchTableRows<IndicatorTypeRow>((from, to) =>
      orgDb(serviceClient, orgId)
        .query("indicator_types", (rows) => rows.select("id, name, archived_at"))
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
  };
}

/**
 * Just the dropdown lists for a range. The report page asked for the whole
 * report (every row of every report type) to populate five dropdowns, and did
 * so again for each filtered generate; this answers that request with five
 * small lookups and no report computation (build plan item 30).
 */
export async function loadOperationsReportFilterOptions(
  serviceClient: SupabaseClient,
  input: { orgId: string; range: OperationsReportRange; hiddenUserIds: readonly string[] },
): Promise<OperationsReportFilterOptionsPayload> {
  const queries = fetchFilterOptionSource(serviceClient, input.orgId, input.hiddenUserIds);
  const [employees, focusAreas, shiftCategories, jobs, indicatorTypes] = await Promise.all([
    queries.employees,
    queries.focusAreas,
    queries.shiftCategories,
    queries.jobs,
    queries.indicatorTypes,
  ]);
  return {
    filterOptions: buildOperationsReportFilterOptions(
      { employees, focusAreas, shiftCategories, jobs, indicatorTypes },
      getDatesInReportRange(input.range),
    ),
  };
}

export async function loadOperationsReport(
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    range: OperationsReportRange;
    filters?: OperationsReportFilters;
    /** People the viewer must not be shown (internal accounts). */
    hiddenUserIds: readonly string[];
    /** The one report asked for; its rows alone come back. */
    report: OperationsReportType;
    /** Whether the viewer may see staff email and phone. */
    includeContactDetails: boolean;
  },
): Promise<OperationsReportPayload> {
  const now = new Date().toISOString();
  const needsSchedule = reportNeedsSchedule(input.report);
  const optionSource = fetchFilterOptionSource(serviceClient, input.orgId, input.hiddenUserIds);
  const [
    orgRows,
    employees,
    historicalEmployees,
    focusAreas,
    roles,
    certifications,
    departments,
    absenceTypes,
    coverageSnapshots,
    shiftCategories,
    jobs,
    shiftRequests,
    invitations,
    publishedRows,
    indicatorTypes,
    scheduleNotes,
  ] = await Promise.all([
    fetchTableRows<OrganizationRow>((from, to) =>
      serviceClient
        .from("organizations")
        .select(
          "id, name, timezone, pay_period_start_date, coverage_rule_config, focus_area_label, certification_label, role_label",
        )
        .eq("id", input.orgId)
        .limit(1)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    optionSource.employees,
    fetchTableRows<EmployeeReportRow>((from, to) => {
      // Filtered in place: inferring this builder through withoutHiddenStaff's
      // generic passed the compiler's depth limit (supabase-js 2.119).
      const query = orgDb(serviceClient, input.orgId)
        .query("employees", (rows) => rows.select(EMPLOYEE_REPORT_COLUMNS))
        .not("archived_at", "is", null);
      const hidden = hiddenStaffFilter(input.hiddenUserIds);
      return (hidden ? query.or(hidden) : query)
        .order("seniority", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
    }),
    optionSource.focusAreas,
    fetchTableRows<NamedRow>((from, to) =>
      orgDb(serviceClient, input.orgId)
        .query("organization_roles", (rows) => rows.select("id, name, abbr, archived_at"))
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    fetchTableRows<NamedRow>((from, to) =>
      orgDb(serviceClient, input.orgId)
        .query("certifications", (rows) => rows.select("id, name, abbr, archived_at"))
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    fetchTableRows<NamedRow>((from, to) =>
      orgDb(serviceClient, input.orgId)
        .query("departments", (rows) => rows.select("id, name, abbr, archived_at"))
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    fetchTableRows<NamedRow>((from, to) =>
      orgDb(serviceClient, input.orgId)
        .query("absence_types", (rows) => rows.select("id, label, name, archived_at"))
        .order("id", { ascending: true })
        .range(from, to),
    ),
    reportNeedsCoverage(input.report)
      ? fetchPublishedCoverageSnapshots(serviceClient, {
          orgId: input.orgId,
          startDate: input.range.startDate,
          endDate: input.range.endDate,
          hiddenUserIds: input.hiddenUserIds,
        })
      : Promise.resolve([]),
    optionSource.shiftCategories,
    optionSource.jobs,
    !needsSchedule
      ? Promise.resolve([] as ShiftRequestRow[])
      : fetchTableRows<ShiftRequestRow>((from, to) =>
          orgDb(serviceClient, input.orgId)
            .query("shift_requests", (rows) =>
              rows.select(
                "id, type, status, requester_emp_id, target_emp_id, requester_shift_date, target_shift_date, requester_state, target_state, absence_type_id, created_at, resolved_at, updated_at, admin_user_id, admin_note",
              ),
            )
            .or(
              [
                `and(requester_shift_date.gte.${input.range.startDate},requester_shift_date.lte.${input.range.endDate})`,
                `and(target_shift_date.gte.${input.range.startDate},target_shift_date.lte.${input.range.endDate})`,
              ].join(","),
            )
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to),
        ),
    fetchTableRows<InvitationRow>((from, to) =>
      orgDb(serviceClient, input.orgId)
        .query("invitations", (rows) => rows.select("employee_id, email, expires_at"))
        .is("accepted_at", null)
        .is("revoked_at", null)
        .gte("expires_at", now)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    !needsSchedule
      ? Promise.resolve([] as PublishedShiftReportRow[])
      : (fetchPublishedShiftRows(serviceClient, {
          orgId: input.orgId,
          ...getReportWeeksWindow(input.range),
          orderAscending: true,
          segmentLookups: Promise.all([optionSource.shiftCategories, optionSource.jobs]).then(
            ([shiftRows, jobRows]) => ({
              shiftCategories: shiftRows.map(rowToShiftCategory),
              jobs: jobRows.map(rowToJobDefinition),
            }),
          ),
        }) as Promise<PublishedShiftReportRow[]>),
    optionSource.indicatorTypes,
    // draft_deleted notes are still published until the next publish runs, so
    // they belong in a published view of the schedule; plain drafts do not.
    !needsSchedule
      ? Promise.resolve([] as ScheduleNoteRow[])
      : fetchTableRows<ScheduleNoteRow>((from, to) =>
          orgDb(serviceClient, input.orgId)
            .query("schedule_notes", (rows) =>
              rows.select("emp_id, date, indicator_type_id, focus_area_id, status"),
            )
            .gte("date", input.range.startDate)
            .lte("date", input.range.endDate)
            .in("status", ["published", "draft_deleted"])
            .order("id", { ascending: true })
            .range(from, to),
        ),
  ]);

  const org = orgRows[0];
  if (!org) {
    throw new Error("Organization not found");
  }

  const payload = buildOperationsReportPayload(
    {
      org,
      employees,
      historicalEmployees,
      focusAreas,
      roles,
      certifications,
      departments,
      absenceTypes,
      coverage: coverageCellsFromSnapshots(coverageSnapshots, buildMap(jobs)),
      shiftCategories,
      jobs,
      shiftRequests,
      invitations,
      indicatorTypes,
      scheduleNotes,
      publishedRows,
    },
    input.range,
    input.filters,
  );
  const scoped = scopeReportPayload(payload, input.report);
  return input.includeContactDetails ? scoped : withoutContactDetails(scoped);
}
