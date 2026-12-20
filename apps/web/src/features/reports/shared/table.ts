import {
  EMPLOYMENT_STATUS_LABELS,
  capitalizeFirst,
  pluralLabelNoun,
  singularLabelNoun,
  DEFAULT_ORGANIZATION_LABELS,
} from "@dubgrid/domain";
import type {
  OperationsReportPayload,
  OperationsReportType,
  ReportMetric,
} from "@/features/reports/server/operations";

/** A cell whose text sorts wrongly as text, such as "#999" against "#1001". */
export interface OperationsReportKeyedCell {
  text: string;
  sortValue: string | number | null;
}

export type OperationsReportCell =
  string | number | boolean | OperationsReportKeyedCell | null | undefined;

export interface OperationsReportPreviewColumn {
  label: string;
  /** A table of labeled figures, not records, has no order worth choosing. */
  sortable?: false;
}

export type OperationsReportSortDirection = "asc" | "desc";

export interface OperationsReportSort {
  column: number;
  dir: OperationsReportSortDirection;
}

export interface OperationsReportPreviewTable {
  title: string;
  columns: OperationsReportPreviewColumn[];
  rows: OperationsReportCell[][];
  emptyText: string;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const REPORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const timestampFormatters = new Map<string, Intl.DateTimeFormat>();

/** Submitted, decided and called-off instants, where the organization is, with its zone. */
function reportTimestampFormatter(timeZone: string | null): Intl.DateTimeFormat {
  const zone = timeZone || "UTC";
  let formatter = timestampFormatters.get(zone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: zone,
        timeZoneName: "short",
      });
    } catch {
      return reportTimestampFormatter(null);
    }
    timestampFormatters.set(zone, formatter);
  }
  return formatter;
}

const REPORT_NUMBER_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

const REPORT_VALUE_LABELS: Record<string, string> = {
  active: "Active",
  approved: "Approved",
  absence: "Scheduled absence",
  inactive: EMPLOYMENT_STATUS_LABELS.inactive,
  // Historical key from the old enum — kept so reports against archived data
  // still render with the current label.
  benched: EMPLOYMENT_STATUS_LABELS.inactive,
  calloff: "Call-off",
  cancelled: "Canceled",
  expired: "Expired",
  full_time: "Full-time",
  "N/A": "Not available",
  open: "Open",
  part_time: "Part-time",
  pending_approval: "Awaiting approval",
  pickup: "Pickup",
  published: "Published",
  rejected: "Rejected",
  swap: "Swap",
  removed: EMPLOYMENT_STATUS_LABELS.removed,
  // Historical key from the old enum — kept so reports against archived data
  // still render with the current label.
  terminated: EMPLOYMENT_STATUS_LABELS.removed,
  unknown: "Unknown",
};

function formatReportNumber(value: number): string {
  return REPORT_NUMBER_FORMATTER.format(value);
}

export function formatReportDateForDisplay(value: string): string {
  if (!ISO_DATE_PATTERN.test(value)) return value;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return REPORT_DATE_FORMATTER.format(date);
}

function formatKnownReportValue(value: string): string {
  if (ISO_DATE_PATTERN.test(value)) return formatReportDateForDisplay(value);
  return REPORT_VALUE_LABELS[value] ?? value;
}

export function formatReportCellForDisplay(value: OperationsReportCell): string {
  if (value == null || value === "") return "-";
  if (typeof value === "object") return value.text;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return formatReportNumber(value);
  return formatKnownReportValue(value);
}

const CLOCK_TIME_PATTERN = /(\d{1,2}):(\d{2})\s*(AM|PM)/i;

/** A 12-hour time, or a range starting with one, that sorts by its first time of day. */
function clockTimeCell(value: string | null | undefined, emptyLabel: string): OperationsReportCell {
  const text = formatListValue(value, emptyLabel);
  const match = value ? CLOCK_TIME_PATTERN.exec(value) : null;
  if (!match) return { text, sortValue: null };
  const hour = (Number(match[1]) % 12) + (match[3].toUpperCase() === "PM" ? 12 : 0);
  return { text, sortValue: hour * 60 + Number(match[2]) };
}

function formatListValue(value: string | null | undefined, emptyLabel: string): string {
  return value?.trim() ? value : emptyLabel;
}

function formatContactValue(value: string, emptyLabel: string): string {
  return value.trim() ? value : emptyLabel;
}

function employeeIdCell(value: number | null): OperationsReportKeyedCell {
  return value == null ? { text: "-", sortValue: null } : { text: `#${value}`, sortValue: value };
}

function formatAccountLinked(value: boolean): string {
  return value ? "Linked" : "Not linked";
}

function formatInvitationStatus(value: string): string {
  if (!value.trim()) return "No pending invitation";
  return value === "Pending" ? "Pending invitation" : `Pending invitation (${value})`;
}

function formatMissingCertification(value: boolean, certification: string): string {
  return value ? `Missing ${certification}` : `${capitalizeFirst(certification)} recorded`;
}

function formatMissingRole(value: boolean, role: string): string {
  return value ? `Missing ${role}` : `${capitalizeFirst(role)} assigned`;
}

/** The organization's own terms, in the forms report headings and cells need. */
function reportTerms(payload: OperationsReportPayload) {
  const labels = payload.labels ?? {
    focusArea: DEFAULT_ORGANIZATION_LABELS.focusArea,
    certification: DEFAULT_ORGANIZATION_LABELS.certification,
    role: DEFAULT_ORGANIZATION_LABELS.role,
  };
  return {
    focusArea: singularLabelNoun(labels.focusArea),
    focusAreas: pluralLabelNoun(labels.focusArea),
    certification: singularLabelNoun(labels.certification),
    certifications: pluralLabelNoun(labels.certification),
    role: singularLabelNoun(labels.role),
    roles: pluralLabelNoun(labels.role),
  };
}

function formatReportTimestampForDisplay(value: string, timeZone: string | null): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return reportTimestampFormatter(timeZone).format(date);
}

function timestampCell(value: string, timeZone: string | null): OperationsReportKeyedCell {
  return { text: formatReportTimestampForDisplay(value, timeZone), sortValue: value };
}

function formatNoticeHours(value: number | null): string {
  if (value == null) return "-";
  if (value < 0) return `${formatReportNumber(Math.abs(value))} hours after start`;
  return `${formatReportNumber(value)} ${value === 1 ? "hour" : "hours"} before`;
}

function formatResolutionHours(value: number | null): string {
  if (value == null) return "Not resolved";
  return `${formatReportNumber(value)} ${value === 1 ? "hour" : "hours"}`;
}

function hoursCell(
  value: number | null,
  format: (hours: number | null) => string,
): OperationsReportKeyedCell {
  return { text: format(value), sortValue: value };
}

const CONTACT_COLUMN_LABELS = new Set(["Email", "Phone"]);

export function buildOperationsReportPreviewTable(
  payload: OperationsReportPayload,
  report: OperationsReportType,
): OperationsReportPreviewTable {
  const table = buildReportTable(payload, report);
  if (!payload.contactDetailsHidden) return table;
  const kept = table.columns
    .map((column, index) => (CONTACT_COLUMN_LABELS.has(column.label) ? -1 : index))
    .filter((index) => index >= 0);
  if (kept.length === table.columns.length) return table;
  return {
    ...table,
    columns: kept.map((index) => table.columns[index]),
    rows: table.rows.map((row) => kept.map((index) => row[index])),
  };
}

function buildReportTable(
  payload: OperationsReportPayload,
  report: OperationsReportType,
): OperationsReportPreviewTable {
  const terms = reportTerms(payload);
  switch (report) {
    case "employee-directory":
      return {
        title: "Employee directory",
        columns: [
          { label: "Employee ID" },
          { label: "Employee" },
          { label: "Staff status" },
          { label: "Employment type" },
          { label: "Email" },
          { label: "Phone" },
          { label: capitalizeFirst(terms.focusAreas) },
          { label: capitalizeFirst(terms.roles) },
          { label: capitalizeFirst(terms.certification) },
          { label: "Departments" },
        ],
        rows: payload.reports.employeeDirectory.map((row) => [
          employeeIdCell(row.employeeNumber),
          row.employeeName,
          formatKnownReportValue(row.status),
          formatKnownReportValue(row.employmentType),
          formatContactValue(row.email, "No email"),
          formatContactValue(row.phone, "No phone"),
          formatListValue(row.focusAreas, `No ${terms.focusAreas}`),
          formatListValue(row.roles, `No ${terms.roles}`),
          formatListValue(row.certification, `No ${terms.certification}`),
          formatListValue(row.departments, "No departments"),
        ]),
        emptyText: "No staff records found",
      };
    case "staff-hours":
      return {
        title: "Staff hours",
        columns: [
          { label: "Employee" },
          { label: "Scheduled hours" },
          { label: "Shifts worked" },
          { label: "Days worked" },
          { label: "Shift breakdown" },
          { label: "Job breakdown" },
          { label: "Schedule notes" },
          { label: "Absence days" },
          { label: "Overtime hours" },
        ],
        rows: payload.reports.staffHours
          .filter((row) => row.shiftCount > 0 || row.absenceCount > 0)
          .map((row) => [
            row.employeeName,
            row.scheduledHours,
            row.shiftCount,
            row.workedDays,
            formatListValue(row.shiftBreakdown, "No categorized shifts"),
            formatListValue(row.jobBreakdown, "No jobs"),
            formatListValue(row.indicatorBreakdown, "No schedule notes"),
            row.absenceCount,
            row.overtimeHours,
          ]),
        emptyText: "No published schedule for this range",
      };
    case "staff-activity":
      return {
        title: "Staff activity",
        columns: [
          { label: "Staff member" },
          { label: "Scheduled hours" },
          { label: "Shift assignments" },
          { label: "Work days" },
          { label: "Shift breakdown" },
          { label: "Job breakdown" },
          { label: "Schedule notes" },
          { label: "Published absences" },
          { label: "Unscheduled days" },
          { label: "Approved impact" },
          { label: "All request activity" },
          { label: "Request breakdown" },
        ],
        rows: payload.reports.staffActivity.summaries.map((row) => [
          row.employeeName,
          row.scheduledHours,
          row.shiftCount,
          row.workedDays,
          formatListValue(row.shiftBreakdown, "No categorized shifts"),
          formatListValue(row.jobBreakdown, "No jobs"),
          formatListValue(row.indicatorBreakdown, "No schedule notes"),
          row.publishedAbsenceDays,
          row.unscheduledDays,
          row.approvedImpactCount,
          row.allRequestCount,
          formatListValue(row.requestBreakdown, "No request activity"),
        ]),
        emptyText: "No staff activity for this range",
      };
    case "mentoring-hours":
      return {
        title: "Mentoring hours",
        columns: [
          { label: "Staff member" },
          { label: "Mentoring hours" },
          { label: "Mentored assignments" },
          { label: "Mentored days" },
        ],
        rows: payload.reports.mentoringHours.map((row) => [
          row.employeeName,
          row.mentoringHours,
          row.mentoredAssignmentCount,
          row.mentoredDays,
        ]),
        emptyText: "No published mentored assignments for this range",
      };
    case "mentoring-detail":
      return {
        title: "Mentoring detail",
        columns: [
          { label: "Staff member" },
          { label: "Date" },
          { label: "Shift" },
          { label: "Job" },
          { label: capitalizeFirst(terms.focusArea) },
          { label: "Start time" },
          { label: "End time" },
          { label: "Mentoring hours" },
        ],
        rows: payload.reports.mentoringDetail.map((row) => [
          row.employeeName,
          row.date,
          row.shift,
          row.job,
          row.focusArea,
          clockTimeCell(row.startTime, "Not set"),
          clockTimeCell(row.endTime, "Not set"),
          row.mentoringHours,
        ]),
        emptyText: "No published mentored assignments for this range",
      };
    case "coverage":
      return {
        title: "Coverage",
        columns: [
          { label: "Date" },
          { label: "Shift" },
          { label: "Job" },
          { label: capitalizeFirst(terms.focusArea) },
          { label: "Required" },
          { label: "Scheduled" },
          { label: "Open slots" },
        ],
        rows: payload.reports.coverage.map((row) => [
          row.date,
          row.shift,
          row.job,
          row.focusArea,
          row.required,
          row.scheduled,
          row.openSlots,
        ]),
        emptyText: "No coverage requirements for this range",
      };
    case "shift-period-summary": {
      const summary = payload.reports.shiftPeriodSummary;
      return {
        title: "Period summary",
        columns: [
          { label: "Metric", sortable: false },
          { label: "Value", sortable: false },
        ],
        rows: [
          ["Scheduled hours", summary.totalScheduledHours],
          ["Shifts", summary.totalShifts],
          ["Scheduled staff", summary.scheduledStaffCount],
          ["Active staff", summary.activeStaffCount],
          ["Absences", summary.totalAbsences],
          ["Open slots", summary.openSlotCount],
          ["Coverage", summary.coveragePct == null ? "Not available" : `${summary.coveragePct}%`],
          ["Requests", summary.requestCount],
        ],
        emptyText: "No period data for this range",
      };
    }
    case "shift-requests":
      return {
        title: "Shift requests",
        columns: [
          { label: "Request type" },
          { label: "Request status" },
          { label: "Requester" },
          { label: "Requester's shift date" },
          { label: "Requester's shift" },
          { label: "Requester's job" },
          { label: `Requester's ${terms.focusArea}` },
          { label: "Requester's time" },
          { label: "Teammate" },
          { label: "Teammate's shift date" },
          { label: "Teammate's shift" },
          { label: "Teammate's job" },
          { label: `Teammate's ${terms.focusArea}` },
          { label: "Teammate's time" },
          { label: "Absence type" },
          { label: "Submitted" },
          { label: "Decided" },
          { label: "Decided by" },
          { label: "Time to resolution" },
          { label: "Note" },
        ],
        rows: payload.reports.shiftRequests.map((row) => [
          formatKnownReportValue(row.type),
          formatKnownReportValue(row.status),
          row.requester,
          row.requesterShiftDate,
          formatListValue(row.requesterShift, "-"),
          formatListValue(row.requesterJobs, "-"),
          formatListValue(row.requesterFocusArea, "-"),
          clockTimeCell(row.requesterTime, "-"),
          formatListValue(row.target, "No teammate"),
          row.targetShiftDate || "-",
          formatListValue(row.targetShift, "-"),
          formatListValue(row.targetJobs, "-"),
          formatListValue(row.targetFocusArea, "-"),
          clockTimeCell(row.targetTime, "-"),
          formatListValue(row.absenceType, "-"),
          timestampCell(row.createdAt, payload.orgTimezone),
          row.resolvedAt ? timestampCell(row.resolvedAt, payload.orgTimezone) : "-",
          formatListValue(row.decidedBy, "-"),
          hoursCell(row.resolutionHours, formatResolutionHours),
          formatListValue(row.note, "-"),
        ]),
        emptyText: "No matching requests for this range",
      };
    case "absences-calloffs":
      return {
        title: "Absences and call-offs",
        columns: [
          { label: "Entry type" },
          { label: "Staff member" },
          { label: "Schedule date" },
          { label: "Absence type" },
          { label: "Status" },
          { label: "Dropped shift" },
          { label: capitalizeFirst(terms.focusArea) },
          { label: "Shift time" },
          { label: "Called off at" },
          { label: "Notice given" },
          { label: "Decided" },
          { label: "Decided by" },
          { label: "Note" },
        ],
        rows: payload.reports.absencesCalloffs.map((row) => [
          formatKnownReportValue(row.kind),
          row.employeeName,
          row.date,
          formatListValue(row.absenceType, "No absence type"),
          formatKnownReportValue(row.status),
          formatListValue(row.droppedShift, "-"),
          formatListValue(row.droppedShiftFocusArea, "-"),
          clockTimeCell(row.droppedShiftTime, "-"),
          row.submittedAt ? timestampCell(row.submittedAt, payload.orgTimezone) : "-",
          hoursCell(row.noticeHours, formatNoticeHours),
          row.decidedAt ? timestampCell(row.decidedAt, payload.orgTimezone) : "-",
          formatListValue(row.decidedBy, "-"),
          formatListValue(row.note, "-"),
        ]),
        emptyText: "No absences or call-offs for this range",
      };
    case "roster-status":
      return {
        title: "Roster status",
        columns: [
          { label: "Employee ID" },
          { label: "Employee" },
          { label: "Staff status" },
          { label: "Employment type" },
          { label: capitalizeFirst(terms.focusAreas) },
          { label: capitalizeFirst(terms.roles) },
          { label: "Account linked" },
          { label: "Invitation status" },
        ],
        rows: payload.reports.rosterStatus.map((row) => [
          employeeIdCell(row.employeeNumber),
          row.employeeName,
          formatKnownReportValue(row.status),
          formatKnownReportValue(row.employmentType),
          formatListValue(row.focusAreas, `No ${terms.focusAreas}`),
          formatListValue(row.roles, `No ${terms.roles}`),
          formatAccountLinked(row.linkedAccount),
          formatInvitationStatus(row.pendingInvitation),
        ]),
        emptyText: "No staff records found",
      };
    case "certification-role-matrix":
      return {
        title: `${capitalizeFirst(terms.certifications)} and ${terms.roles}`,
        columns: [
          { label: "Employee ID" },
          { label: "Employee" },
          { label: "Staff status" },
          { label: capitalizeFirst(terms.certification) },
          { label: capitalizeFirst(terms.roles) },
          { label: capitalizeFirst(terms.focusAreas) },
          { label: "Departments" },
          { label: `${capitalizeFirst(terms.certification)} status` },
          { label: `${capitalizeFirst(terms.role)} status` },
        ],
        rows: payload.reports.certificationRoleMatrix.map((row) => [
          employeeIdCell(row.employeeNumber),
          row.employeeName,
          formatKnownReportValue(row.status),
          formatListValue(row.certification, `No ${terms.certification}`),
          formatListValue(row.roles, `No ${terms.roles}`),
          formatListValue(row.focusAreas, `No ${terms.focusAreas}`),
          formatListValue(row.departments, "No departments"),
          formatMissingCertification(row.missingCertification, terms.certification),
          formatMissingRole(row.missingRole, terms.role),
        ]),
        emptyText: "No staff records found",
      };
    case "account-access":
      return {
        title: "Account access",
        columns: [
          { label: "Employee ID" },
          { label: "Employee" },
          { label: "Staff status" },
          { label: "Email" },
          { label: "Account linked" },
          { label: "Invitation status" },
          { label: "Access status" },
        ],
        rows: payload.reports.accountAccess.map((row) => [
          employeeIdCell(row.employeeNumber),
          row.employeeName,
          formatKnownReportValue(row.status),
          formatContactValue(row.email, "No email"),
          formatAccountLinked(row.linkedAccount),
          formatInvitationStatus(row.pendingInvitation),
          row.accountAccessStatus,
        ]),
        emptyText: "No staff records found",
      };
    case "schedule-matrix":
      return {
        title: "Schedule matrix",
        columns: [
          { label: "Employee" },
          { label: capitalizeFirst(terms.focusAreas) },
          ...payload.reports.scheduleMatrix.dates.map((date) => ({
            label: formatReportDateForDisplay(date),
          })),
        ],
        rows: payload.reports.scheduleMatrix.rows
          .filter((row) => payload.reports.scheduleMatrix.dates.some((date) => row.cells[date]))
          .map((row) => [
            row.employeeName,
            formatListValue(row.focusAreas, `No ${terms.focusAreas}`),
            ...payload.reports.scheduleMatrix.dates.map((date) => row.cells[date] ?? ""),
          ]),
        emptyText: "No published schedule for this range",
      };
    case "shift-notes":
      return {
        title: "Schedule notes",
        columns: [
          { label: "Date" },
          { label: "Employee" },
          { label: "Schedule note" },
          { label: capitalizeFirst(terms.focusArea) },
        ],
        rows: payload.reports.shiftNotes.map((row) => [
          row.date,
          row.employeeName,
          row.indicator,
          formatListValue(row.focusArea, `No ${terms.focusArea}`),
        ]),
        emptyText: "No published schedule notes for this range",
      };
  }
}

type ReportSortKey = string | number | null;

function reportCellSortKey(cell: OperationsReportCell): ReportSortKey {
  if (cell == null) return null;
  if (typeof cell === "object") return cell.sortValue === "" ? null : cell.sortValue;
  if (typeof cell === "boolean") return cell ? 1 : 0;
  if (typeof cell === "number") return Number.isNaN(cell) ? null : cell;
  return cell === "" || cell === "-" ? null : cell;
}

function compareReportSortKeys(
  a: ReportSortKey,
  b: ReportSortKey,
  dir: OperationsReportSortDirection,
): number {
  // Empty cells stay at the bottom whichever way the column runs.
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  const sign = dir === "asc" ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return sign * (a - b);
  if (typeof a === "string" && typeof b === "string") {
    return sign * a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  }
  return sign * (typeof a === "number" ? -1 : 1);
}

/** Whether a column index names a column a person can sort the table by. */
export function isSortableReportColumn(
  columns: OperationsReportPreviewColumn[],
  columnIndex: number,
): boolean {
  return (
    Number.isInteger(columnIndex) &&
    columnIndex >= 0 &&
    columnIndex < columns.length &&
    columns[columnIndex].sortable !== false
  );
}

/** The original indexes of `rows` in sorted order; ties keep the report's own order. */
export function reportRowSortOrder(
  rows: OperationsReportCell[][],
  columnIndex: number,
  dir: OperationsReportSortDirection,
): number[] {
  const keys = rows.map((row) => reportCellSortKey(row[columnIndex]));
  return rows
    .map((_, index) => index)
    .sort((a, b) => compareReportSortKeys(keys[a], keys[b], dir) || a - b);
}

export function sortReportRows(
  rows: OperationsReportCell[][],
  columnIndex: number,
  dir: OperationsReportSortDirection,
): OperationsReportCell[][] {
  return reportRowSortOrder(rows, columnIndex, dir).map((index) => rows[index]);
}

export function buildOperationsReportMetrics(
  payload: OperationsReportPayload,
  report: OperationsReportType,
): ReportMetric[] {
  const summary = payload.reports.shiftPeriodSummary;
  const terms = reportTerms(payload);

  switch (report) {
    case "employee-directory":
      return [
        { label: "Staff records", value: String(payload.reports.employeeDirectory.length) },
        {
          label: "Active staff",
          value: String(payload.reports.employeeDirectory.filter((row) => row.active).length),
        },
      ];
    case "staff-hours":
      return [
        { label: "Scheduled hours", value: String(summary.totalScheduledHours) },
        { label: "Shifts", value: String(summary.totalShifts) },
        { label: "Overtime alerts", value: String(summary.overtimeAlertCount) },
      ];
    case "staff-activity": {
      const summaries = payload.reports.staffActivity.summaries;
      return [
        { label: "Staff", value: String(summaries.length) },
        {
          label: "Scheduled hours",
          value: formatReportNumber(summaries.reduce((sum, row) => sum + row.scheduledHours, 0)),
        },
        {
          label: "Approved impact",
          value: String(summaries.reduce((sum, row) => sum + row.approvedImpactCount, 0)),
        },
        {
          label: "All request activity",
          value: String(summaries.reduce((sum, row) => sum + row.allRequestCount, 0)),
        },
      ];
    }
    case "mentoring-hours":
    case "mentoring-detail": {
      const totalMentoringHours = payload.reports.mentoringHours.reduce(
        (sum, row) => sum + row.mentoringHours,
        0,
      );
      const mentoredAssignmentCount = payload.reports.mentoringDetail.length;
      return [
        { label: "Mentoring hours", value: formatReportNumber(totalMentoringHours) },
        { label: "Staff mentored", value: String(payload.reports.mentoringHours.length) },
        { label: "Mentored assignments", value: String(mentoredAssignmentCount) },
      ];
    }
    case "coverage":
      return [
        {
          label: "Coverage",
          value: summary.coveragePct == null ? "Not available" : `${summary.coveragePct}%`,
        },
        { label: "Open slots", value: String(summary.openSlotCount) },
      ];
    case "shift-period-summary":
      return [
        { label: "Scheduled hours", value: String(summary.totalScheduledHours) },
        { label: "Shifts", value: String(summary.totalShifts) },
        {
          label: "Coverage",
          value: summary.coveragePct == null ? "Not available" : `${summary.coveragePct}%`,
        },
        { label: "Open slots", value: String(summary.openSlotCount) },
        { label: "Requests", value: String(summary.requestCount) },
        { label: "Overtime alerts", value: String(summary.overtimeAlertCount) },
      ];
    case "shift-requests": {
      const rows = payload.reports.shiftRequests;
      const count = (predicate: (row: (typeof rows)[number]) => boolean) =>
        String(rows.filter(predicate).length);
      const decided = rows.filter((row) => row.resolutionHours != null);
      const averageHours =
        decided.length === 0
          ? null
          : decided.reduce((total, row) => total + (row.resolutionHours ?? 0), 0) / decided.length;
      return [
        { label: "Requests", value: String(rows.length) },
        { label: "Approved", value: count((row) => row.status === "approved") },
        { label: "Rejected", value: count((row) => row.status === "rejected") },
        {
          label: "Canceled or expired",
          value: count((row) => row.status === "cancelled" || row.status === "expired"),
        },
        {
          label: "Still open",
          value: count((row) => row.status === "open" || row.status === "pending_approval"),
        },
        { label: "Pickups", value: count((row) => row.type === "pickup") },
        { label: "Swaps", value: count((row) => row.type === "swap") },
        { label: "Call-offs", value: count((row) => row.type === "calloff") },
        {
          label: "Average time to resolution",
          value:
            averageHours == null ? "-" : formatResolutionHours(Math.round(averageHours * 10) / 10),
        },
      ];
    }
    case "absences-calloffs": {
      const rows = payload.reports.absencesCalloffs;
      const calloffs = rows.filter((row) => row.kind === "calloff");
      const noticed = calloffs.filter((row) => row.noticeHours != null);
      const averageNotice =
        noticed.length === 0
          ? null
          : noticed.reduce((total, row) => total + (row.noticeHours ?? 0), 0) / noticed.length;
      return [
        { label: "Published absences", value: String(rows.length - calloffs.length) },
        { label: "Call-offs", value: String(calloffs.length) },
        {
          label: "Call-offs approved",
          value: String(calloffs.filter((row) => row.status === "approved").length),
        },
        {
          label: "Called off under 24h before",
          value: String(noticed.filter((row) => (row.noticeHours ?? 0) < 24).length),
        },
        {
          label: "Average notice",
          value:
            averageNotice == null ? "-" : formatNoticeHours(Math.round(averageNotice * 10) / 10),
        },
      ];
    }
    case "roster-status":
      return [
        { label: "Staff records", value: String(payload.reports.rosterStatus.length) },
        {
          label: "Pending invitations",
          value: String(payload.reports.rosterStatus.filter((row) => row.pendingInvitation).length),
        },
      ];
    case "certification-role-matrix":
      return [
        {
          label: `Missing ${terms.certifications}`,
          value: String(
            payload.reports.certificationRoleMatrix.filter((row) => row.missingCertification)
              .length,
          ),
        },
        {
          label: `Missing ${terms.roles}`,
          value: String(
            payload.reports.certificationRoleMatrix.filter((row) => row.missingRole).length,
          ),
        },
      ];
    case "account-access":
      return [
        {
          label: "Unlinked staff",
          value: String(payload.reports.accountAccess.filter((row) => !row.linkedAccount).length),
        },
        {
          label: "Pending invitations",
          value: String(
            payload.reports.accountAccess.filter((row) => row.pendingInvitation).length,
          ),
        },
      ];
    case "schedule-matrix":
      return [
        { label: "Scheduled staff", value: String(summary.scheduledStaffCount) },
        { label: "Schedule dates", value: String(payload.reports.scheduleMatrix.dates.length) },
      ];
    case "shift-notes": {
      const notes = payload.reports.shiftNotes;
      return [
        { label: "Schedule notes", value: String(notes.length) },
        {
          label: "Staff tagged",
          value: String(new Set(notes.map((row) => row.employeeId)).size),
        },
        {
          label: "Schedule note types used",
          value: String(new Set(notes.map((row) => row.indicator)).size),
        },
      ];
    }
  }
}
