import type { UnusedAccount } from "@/features/gridmaster/deleted-accounts";
import type {
  ResolvedSchedulePresentation as ContractResolvedSchedulePresentation,
  ScheduleCellSegment as ContractScheduleCellSegment,
  ScheduleCellState as ContractScheduleCellState,
} from "@dubgrid/contracts";
import type {
  AdminPermissions,
  AssignableOrganizationRole,
  BillingAccessResult,
  Employee,
  EmployeeEmploymentType,
  EmployeeStatus,
  Organization,
  OrganizationRole,
  PlatformRole,
  ShiftDisplayMode,
  ShiftRequestEventInput,
  ShiftRequestStatus,
  ShiftRequestType,
  ResolvedBillingPolicy,
} from "@dubgrid/domain";
import type { ShiftChange, ShiftChangeRecord } from "@dubgrid/schedule-core";
import type { AuditShiftCell } from "@/lib/audit/day-changes";
import type { PublishDays } from "@/lib/audit/publish-days";
export type {
  AdminPermissions,
  AssignableOrganizationRole,
  BillingAccessResult,
  Employee,
  EmployeeEmploymentType,
  EmployeeStatus,
  Organization,
  OrganizationRole,
  PlatformRole,
  ShiftDisplayMode,
  ShiftRequestStatus,
  ShiftRequestType,
} from "@dubgrid/domain";

// ── App Domain Types ──────────────────────────────────────────────────────────

/** A named entity with a full name and abbreviation (certifications & roles). */
export interface NamedItem {
  id: number;
  orgId: string;
  name: string;
  abbr: string;
  /** When true, jobs may use this role for eligibility gating. */
  isScheduleRole?: boolean;
  sortOrder: number;
  /**
   * Roles only: certifications that qualify someone for this role. Empty means
   * no requirement, so the role stays assignable to anyone. An employee holds
   * one certification, so satisfying this is a membership test.
   */
  requiredCertificationIds?: number[];
  /** Non-null when the item has been archived (soft-deleted). */
  archivedAt?: string | null;
}

export type DepartmentType = "scheduled" | "management";

export interface Department {
  id: number;
  orgId: string;
  name: string;
  abbr: string;
  type: DepartmentType;
  sortOrder: number;
  archivedAt?: string | null;
  /** Permission template for management departments. Null for scheduled departments. */
  permissions?: AdminPermissions | null;
}

export interface FocusArea {
  id: number;
  orgId: string;
  /** Parent scheduled department. Null if not yet assigned. */
  departmentId: number | null;
  name: string;
  /** Legacy focus-area color retained for existing records. */
  color?: string | null;
  sortOrder: number;
  /** Non-null when the focus area has been archived (soft-deleted). */
  archivedAt?: string | null;
}

export interface ShiftCategory {
  id: number;
  orgId: string;
  name: string;
  /** Short label used when the grid is in code mode, e.g. "D" or "N". */
  abbr?: string | null;
  /** Optional time window start, e.g. "07:00" */
  startTime?: string | null;
  /** Optional time window end, e.g. "15:30" */
  endTime?: string | null;
  /** Preset color inherited by scheduled jobs unless they override this shift. */
  color?: string | null;
  sortOrder: number;
  /** FK to focus_areas.id. NULL = global category (for general and absence codes). */
  focusAreaId?: number | null;
  /** Break duration in minutes. Overrides focus area default. NULL = inherit from focus area. */
  breakMinutes?: number | null;
  /** Non-null when the category has been archived (soft-deleted). */
  archivedAt?: string | null;
}

/**
 * Minimum staffing requirement for a focus area + assignment pair + day of week.
 * When dayOfWeek is null, the requirement applies to all 7 days ("every day" mode).
 */
export interface CoverageRequirement {
  id: number;
  orgId: string;
  focusAreaId: number;
  jobId?: number | null;
  /** Preferred shift for this requirement. Null for shiftless jobs like Office/Admin work. */
  preferredShiftId?: number | null;
  /** Legacy compatibility field while older helpers/tests still refer to requirement assignments. */
  assignmentId?: number | null;
  /** 0=Sun..6=Sat. Null = applies to every day. */
  dayOfWeek: number | null;
  /** Minimum headcount required. */
  minStaff: number;
  /** The most staff Auto-build and suggestions fill it to; null for no limit. */
  maxStaff?: number | null;
}

// Coverage status/gap types now live in @dubgrid/schedule-core alongside the
// engine that produces them (see packages/schedule-core/src/coverage.ts).
export type { CoverageStatus, CoverageShortageDetail, CoverageGap } from "@dubgrid/schedule-core";

/** In-memory schedule option projected from canonical shift + job definitions. */
export interface AssignmentDefinition {
  id: number;
  orgId: string;
  label: string;
  name: string;
  color: string;
  border: string; // mapped from border_color
  text: string; // mapped from text_color
  /** FK to shift_categories.id — determines which tally bucket this option counts toward. */
  categoryId?: number | null;
  /** Canonical worked shift for this option. */
  shiftId?: number | null;
  /** Canonical worked job for this option. */
  jobId?: number | null;
  isGeneral?: boolean;
  /** Focus area this code belongs to. null = global (no focus area association). */
  focusAreaId?: number | null;
  sortOrder: number;
  /** Certification IDs eligible for this shift. Empty array = no restriction. */
  requiredCertificationIds?: number[];
  /** Default start time for this shift code, e.g. "07:00" */
  defaultStartTime?: string | null;
  /** Default end time for this shift code, e.g. "15:30" */
  defaultEndTime?: string | null;
  /** Default duration hours (used when no fixed start/end times, e.g. general codes). */
  defaultDurationHours?: number | null;
  /** Default duration minutes (0-59, combined with hours for total duration). */
  defaultDurationMinutes?: number | null;
  /** Non-null when the shift code has been archived (soft-deleted). */
  archivedAt?: string | null;
}

export type JobAssignmentMode = "with_shift" | "shiftless" | "both";
export type JobEligibilityMode = "and" | "or";

export interface JobShiftTimeOverride {
  startTime: string | null;
  endTime: string | null;
}

export interface JobDefinition {
  id: number;
  orgId: string;
  name: string;
  abbr: string;
  /** Legacy visibility flag retained for compatibility with existing data. */
  showOnGrid: boolean;
  assignmentMode?: JobAssignmentMode;
  eligibilityMode?: JobEligibilityMode;
  /** Legacy convenience field derived from the first saved focus area, when present. */
  focusAreaId?: number | null;
  /** Direct focus areas where this scheduled job may be used. */
  focusAreaIds?: number[];
  /** Scheduled departments whose focus areas this job may be used in. */
  departmentIds?: number[];
  /** Subset of shifts inside the job's effective placement scope. Empty = all shifts in scope. */
  applicableShiftIds?: number[];
  eligibleRoleIds: number[];
  requiredCertificationIds: number[];
  color: string;
  border: string;
  text: string;
  /** Optional per-shift time overrides for scheduled jobs, keyed by shift id. */
  shiftTimeOverrides?: Record<string, JobShiftTimeOverride>;
  /** Optional per-shift color preset overrides for scheduled jobs, keyed by shift id. */
  shiftColorOverrides?: Record<string, string>;
  defaultStartTime?: string | null;
  defaultEndTime?: string | null;
  defaultDurationHours?: number | null;
  defaultDurationMinutes?: number | null;
  sortOrder: number;
  systemKey?: string | null;
  archivedAt?: string | null;
}

export interface AssignableShiftOption {
  /** Stable UI id for the option. */
  id: string;
  /** Stable numeric UI id retained for older picker/coverage components. */
  assignmentId: number;
  shiftId: number | null;
  jobId: number;
  focusAreaId: number | null;
  focusAreaName: string | null;
  shiftName: string | null;
  shiftAbbr: string | null;
  jobName: string;
  jobAbbr: string;
  showJobOnGrid: boolean;
  isShiftless: boolean;
  isShiftOnly: boolean;
  primaryLabel: string;
  secondaryLabel: string | null;
  groupLabel: string;
  groupSortOrder: number;
  sortOrder: number;
  qualificationRank: number | null;
  color: string;
  border: string;
  text: string;
  startTime: string | null;
  endTime: string | null;
}

export interface ShiftDisplayParts {
  primaryLabel: string;
  secondaryLabel: string | null;
  showJobOnGrid: boolean;
  isShiftless: boolean;
  isShiftOnly: boolean;
}

export interface ShiftJobSegment {
  shiftId: number | null;
  jobId: number;
  position?: number;
  /**
   * UI metadata for label/time helpers. Never authoritative schedule identity.
   */
  assignmentId?: number | null;
  label: string;
  shiftName?: string | null;
  shiftAbbr?: string | null;
  jobName?: string | null;
  jobAbbr?: string | null;
  focusAreaId?: number | null;
  showJobOnGrid?: boolean;
  isShiftless?: boolean;
  isShiftOnly?: boolean;
  isMentored?: boolean;
  /** The shift's lasting key (item 65a): which shift this is, across edits and publish. */
  shiftKey?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

export type ScheduleCellKind = "worked" | "absence" | "deleted";

export type ScheduleCellSegmentInput = ContractScheduleCellSegment;

export type ScheduleCellState = ContractScheduleCellState;

export interface ScheduleCellSegmentSnapshot extends ShiftJobSegment {
  position: number;
}

export type ScheduleCellInput = ScheduleCellState;

export type ResolvedSchedulePresentation = ContractResolvedSchedulePresentation;

export interface ScheduleCellSnapshot extends ScheduleCellInput {
  label: string;
  /**
   * UI option IDs for helpers that still need numeric schedule-option metadata.
   * Never persisted as authoritative schedule state.
   */
  assignmentIds: number[];
  segments: ScheduleCellSegmentSnapshot[];
  /**
   * The absence a worked cell carries for the rest of the day (item 45).
   * `absenceTypeId` stays a whole-day absence only, so readers that test it
   * without the kind never mistake D/Bereavement for a whole-day absence.
   */
  restOfDayAbsenceTypeId?: number | null;
  /** The time that absence covers (item 50b); null when untimed. */
  restOfDayAbsenceStartTime?: string | null;
  restOfDayAbsenceEndTime?: string | null;
}

export type RecurringScheduleDraft = Record<string, Record<number, ScheduleCellInput | null>>;

/**
 * An absence type: Off, Sick, Vacation and the like.
 * Separate from worked assignments — an absence is the absence of a shift, not a type of shift.
 */
export interface AbsenceType {
  id: number;
  orgId: string;
  label: string; // "X", "V", "S"
  name: string; // "Off", "Vacation", "Sick"
  color: string;
  border: string;
  text: string;
  sortOrder: number;
  archivedAt?: string | null;
}

export type DraftKind = "new" | "modified" | "deleted" | null;

/** The approved shift request a change came from (item 57c), as Highlight changes names it. */
export interface ApprovedRequestChange {
  requestId: string;
  type: "pickup" | "swap" | "calloff";
  requesterEmpId: string;
  targetEmpId: string | null;
  /** A claim on the open shift a call-off left, not a pickup the requester offered. */
  fromCallOff: boolean;
}

/** What an approved request did to one day (57c): the chip, its color and the card's title. */
export interface ApprovedRequestOutcome {
  label: "Picked up" | "Given away" | "Swapped" | "Called off";
  /** The chip's color: green gained a shift, amber changed, red lost its shift. */
  kind: "new" | "modified" | "deleted";
  title: string;
}

export interface PublishChange {
  empId: string;
  date: string;
  kind: "new" | "modified" | "deleted";
  /** Set when an approved request made this change rather than a publish. */
  approvedRequest?: ApprovedRequestChange | null;
  /** The same change per shift and absence (item 65b); absent where not read. */
  shiftChanges?: ShiftChangeRecord[];
  /** True when this `new` change was added after an earlier publication covered its date. */
  isNewAddition?: boolean;
  /**
   * The organization hides what changed from this viewer (item 46f): every
   * "from" field is null and the kind is already folded across the window,
   * so show a plain mark and nothing about the earlier shift.
   */
  detailsHidden?: boolean;
  from?: number[];
  to?: number[];
  fromState?: ScheduleCellState | null;
  toState?: ScheduleCellState | null;
  fromSegments?: ShiftJobSegment[];
  toSegments?: ShiftJobSegment[];
  /** A whole-day absence only; a worked cell's absence is in the rest-of-day fields. */
  fromAbsenceTypeId?: number | null;
  toAbsenceTypeId?: number | null;
  /** The absence a worked cell carries for the rest of the day (item 45). */
  fromRestOfDayAbsenceTypeId?: number | null;
  toRestOfDayAbsenceTypeId?: number | null;
  updatedBy?: string | null;
  fromCustomStart?: string | null;
  fromCustomEnd?: string | null;
  toCustomStart?: string | null;
  toCustomEnd?: string | null;
}

/**
 * A note added or removed by one publication. Carries the indicator's name and
 * colour because a removed note has no `schedule_notes` row left to read them
 * from.
 */
export interface NotePublishChange {
  empId: string;
  date: string;
  kind: "new" | "deleted";
  /** False when this note rode along on the date's first publication. */
  isNewAddition?: boolean;
  indicatorTypeId: number;
  focusAreaId: number | null;
  indicatorName: string;
  indicatorColor: string;
  updatedBy?: string | null;
}

/** A change as Highlight changes shows it: when, by whom, and what an approval did. */
export interface HighlightedPublishChange extends PublishChange {
  publishedAt: string;
  publishedBy: string | null;
  approvalOutcome?: ApprovedRequestOutcome | null;
}

export interface PublishHistoryEntry {
  id: string;
  /** Null for a viewer the organization hides the publisher from; see `scheduleViewerVisibility`. */
  publishedBy: string | null;
  startDate: string;
  endDate: string;
  changeCount: number;
  changes: PublishChange[];
  noteChanges?: NotePublishChange[];
  publishedAt: string;
  /**
   * Set when the entry is an approved shift request rather than a publish
   * (item 57b): `publishedAt` is when it was approved and `publishedBy` the
   * approver.
   */
  requestId?: string | null;
}

export interface PublishHistoryEntryWithName extends PublishHistoryEntry {
  /** Null when the organization hides who published from this viewer (item 46f). */
  publishedByName: string | null;
}

export interface ScheduleCellStateEntry {
  draft?: ScheduleCellSnapshot | null;
  published?: ScheduleCellSnapshot | null;
  effective?: ScheduleCellSnapshot | null;
  label: string;
  segments?: ShiftJobSegment[];
  assignmentIds: number[];
  isDraft: boolean;
  isDelete?: boolean;
  /** Classification of the draft change type. null = no draft. */
  draftKind: DraftKind;
  /** Published shift code IDs (empty array if never published). */
  publishedAssignmentDefinitionIds: number[];
  publishedSegments?: ShiftJobSegment[];
  /** Resolved label of published version (empty if never published). */
  publishedLabel: string;
  seriesId?: string | null;
  fromRecurring?: boolean;
  /** Effective custom start time (draft for schedulers, published for staff). */
  customStartTime?: string | null;
  /** Effective custom end time (draft for schedulers, published for staff). */
  customEndTime?: string | null;
  /** Published custom start time (used for diff display). */
  publishedCustomStartTime?: string | null;
  /** Published custom end time (used for diff display). */
  publishedCustomEndTime?: string | null;
  /** Draft absence type ID (mutually exclusive with assignmentIds). */
  absenceTypeId?: number | null;
  /** Published absence type ID. */
  publishedAbsenceTypeId?: number | null;
  /**
   * The absence a worked cell carries for the rest of the day (item 45), such
   * as the Sick in D/E/Sick. Separate from `absenceTypeId`, which is whole-day.
   */
  restOfDayAbsenceTypeId?: number | null;
  /** Published rest-of-day absence type ID. */
  publishedRestOfDayAbsenceTypeId?: number | null;
  /** The time the rest-of-day absence covers (item 50b), draft and published. */
  restOfDayAbsenceStartTime?: string | null;
  restOfDayAbsenceEndTime?: string | null;
  publishedRestOfDayAbsenceStartTime?: string | null;
  publishedRestOfDayAbsenceEndTime?: string | null;
  /** Optimistic lock version. undefined for new (not-yet-persisted) shifts. */
  version?: number;
  /** UUID of the user who created this shift. */
  createdBy?: string | null;
  /** UUID of the user who last updated this shift. */
  updatedBy?: string | null;
  /** Timestamp when the shift was created. */
  createdAt?: string | null;
  /** Timestamp when the shift was last updated. */
  updatedAt?: string | null;
}

export type ShiftMap = Record<string, ScheduleCellStateEntry>;

export type SeriesFrequency = "daily" | "weekly" | "biweekly";
/** Which occurrences of a repeating shift an edit or removal reaches. */
export type SeriesScope = "this" | "previous" | "following" | "all";

export interface RecurringShift {
  id: string;
  empId: string;
  orgId: string;
  /** 0 = Sunday, 1 = Monday … 6 = Saturday */
  dayOfWeek: number;
  state?: ScheduleCellState;
  presentation?: ResolvedSchedulePresentation | null;
  input: ScheduleCellInput;
  /** FK to absence_types. Null when this is a worked recurring template. */
  absenceTypeId: number | null;
  /** Resolved display label from canonical state. */
  shiftLabel: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  createdAt: string;
  updatedAt: string;
  /** Non-null when the recurring shift has been archived (soft-deleted). */
  archivedAt?: string | null;
}

export interface ShiftSeries {
  id: string;
  empId: string;
  orgId: string;
  state?: ScheduleCellState;
  presentation?: ResolvedSchedulePresentation | null;
  input: ScheduleCellInput;
  /** FK to absence_types. Null when this is a worked series. */
  absenceTypeId: number | null;
  shiftLabel: string;
  frequency: SeriesFrequency;
  /** Day-of-week numbers for weekly/biweekly. Null means every day. */
  daysOfWeek: number[] | null;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
  createdAt: string;
  updatedAt: string;
  /** Non-null when the shift series has been archived (soft-deleted). */
  archivedAt?: string | null;
}

/** A series' repeat pattern and the dates it currently holds, for editing the pattern. */
export interface ShiftSeriesPattern {
  id: string;
  frequency: SeriesFrequency;
  daysOfWeek: number[] | null;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
  occurrenceDates: string[];
  /** Days whose shift or absence no longer matches the series'. */
  changedDates: string[];
  /** The shift or absence every day of the series is written with. */
  state: ScheduleCellState;
}

/** A new repeat pattern for an existing series. */
export interface ShiftSeriesReschedule {
  frequency: SeriesFrequency;
  daysOfWeek: number[] | null;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
  /** Skip joining dates that already hold a shift or absence. */
  keepExisting: boolean;
  /** Rewrite dates already in the series from the series' shift, dropping their own changes. */
  resetOccurrences: boolean;
}

export interface EditModalState {
  empId: string;
  empName: string;
  date: Date;
  empFocusAreaIds: number[];
  empCertificationId: number | null;
  empRoleIds: number[];
  /** The focus area section the cell was clicked in */
  activeFocusAreaId?: number | null;
  /** When set, panel opens directly into the selected shift-request flow. */
  requestMode?: "coverage" | "swap";
}

export interface GridCellId {
  empId: string;
  dateKey: string;
  sectionId: number;
}

export interface GridColumnMeta {
  columnIndex: number;
  date: Date;
  dateKey: string;
  isToday: boolean;
  isWeekSplitStart: boolean;
}

export interface IndicatorType {
  id: number;
  orgId: string;
  name: string;
  color: string;
  sortOrder: number;
  /** Non-null when the indicator type has been archived (soft-deleted). */
  archivedAt?: string | null;
}

/** The shift a schedule note belongs to: its segment's shift code and job. */
export interface ScheduleNoteShift {
  shiftId: number | null;
  jobId: number;
}

export interface ScheduleNote {
  id: number;
  orgId: string;
  empId: string;
  date: string;
  /** FK to indicator_types.id — consistent with how schedule cells reference related config by ID */
  indicatorTypeId: number;
  focusAreaId: number | null;
  /** The shift the note belongs to; a note always has one (065). */
  shiftId: number | null;
  jobId: number;
  status: "published" | "draft" | "draft_deleted";
  createdBy: string | null;
  /** Last editor, used to attribute unpublished notes in the publish dialog. */
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Profile {
  id: string;
  orgId: string;
  firstName: string | null;
  lastName: string | null;
  platformRole: PlatformRole;
  version: number;
  roleLocked: boolean;
  mfaEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Subscription {
  id: number;
  orgId: string;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
  status: string;
  priceId: string | null;
  quantity: number;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  canceledAt: string | null;
  trialEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

export type BillingSubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "unpaid"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "paused"
  | string;

export interface BillingOperationSummary {
  id: string;
  action: string;
  label: string;
  actorLabel: string;
  resourceType: string;
  resourceId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

/** Who takes a seat and who doesn't, line by line. `total` is the billed count. */
export interface SeatBreakdown {
  /** Active and able to sign in; suspended staff are counted apart. */
  activeStaff: number;
  /** Suspended staff: they can't sign in but always take a seat. */
  suspended: number;
  /** Away staff whose live membership can still manage (Admin or Super Admin). */
  awayManaging: number;
  /** Live members linked to no staff record. */
  managementOnly: number;
  /** Not billed. */
  awayNotBilled: number;
  /** Not billed. */
  archived: number;
  total: number;
}

/** One month of seat history: what was paid for and, when counted, what was in use. */
export interface SeatHistoryMonth {
  /** `YYYY-MM` in the organization's time zone. */
  month: string;
  /** Seats on the subscription at the month's end, or now for the current month. */
  paidSeats: number | null;
  /** People who took a seat; null when they weren't counted that month. */
  seatsInUse: number | null;
  /** Paid invoices that month, in the smallest currency unit. */
  paidCents: number;
  currency: string | null;
  isCurrent: boolean;
}

export interface BillingPaymentSummary {
  kind: "paid" | "failed";
  amountCents: number;
  currency: string;
  occurredAt: string;
}

export interface OrganizationBillingSummary {
  orgId: string;
  orgName: string;
  orgSlug: string | null;
  status: BillingSubscriptionStatus | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  currentPeriodStart?: string | null;
  cancelAt: string | null;
  canceledAt: string | null;
  subscriptionSeats: number | null;
  appUserCount: number;
  /** Who takes a seat and who doesn't; its total is `appUserCount`. */
  seatBreakdown?: SeatBreakdown;
  seatDelta: number | null;
  hasStripeCustomer: boolean;
  hasStripeSubscription: boolean;
  stripeConfigured: boolean;
  canManageBilling: boolean;
  billingAccess: BillingAccessResult;
  recentOperations?: BillingOperationSummary[];
  trialStartedAt?: string | null;
  billingPausedAt?: string | null;
  paymentGraceStartedAt?: string | null;
  /** The organization's effective trial and grace lengths, in days. */
  billingPolicy?: { trialDays: number; trialGraceDays: number; paymentGraceDays: number };
  /** Oldest month first; empty until the subscription has history. */
  seatHistory?: SeatHistoryMonth[];
  lastPayment?: BillingPaymentSummary | null;
  /** The latest failed payment, when it came after the latest paid one. */
  outstandingPayment?: BillingPaymentSummary | null;
}

/** An organization user record for the user management panel. */
export interface OrganizationUser {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  orgRole: OrganizationRole;
  platformRole: PlatformRole;
  adminPermissions: AdminPermissions | null;
  createdAt: string;
  lastSignInAt: string | null;
  updatedAt: string | null;
  departmentIds: number[];
  deptAdminIds: number[];
}

export interface NameMismatchDetails {
  employeeId: string | null;
  userId: string;
  employeeFirstName: string;
  employeeLastName: string;
  accountFirstName: string;
  accountLastName: string;
}

export interface NameMismatchResponseBody {
  code: "NAME_MISMATCH";
  error: string;
  details: NameMismatchDetails;
}

/** A unified person record for the People Directory (union of employees + management staff + pending invites). */
export interface DirectoryPerson {
  personId: string;
  source: "employee" | "user_only" | "pending_invite";
  employeeId: string | null;
  /** Per-org employee ID badge. Null for app-only members without an employee
   *  row yet (user_only / pending_invite). */
  employeeNumber: number | null;
  /** The staff row's stored avatar color; null without one, where the avatar hashes its seed. */
  avatarColor?: number | null;
  userId: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  employeeStatus: EmployeeStatus | null;
  orgRole: OrganizationRole | null;
  hasAppAccess: boolean;
  focusAreaIds: number[];
  certificationId: number | null;
  roleIds: number[];
  seniority: number | null;
  lastSignInAt: string | null;
  invitationStatus: "pending" | "expired" | null;
  /** Scheduled department IDs from the employee record. */
  scheduledDepartmentIds: number[];
  /** Subset of scheduledDepartmentIds where this employee is a dept admin. */
  scheduledDeptAdminIds: number[];
  /** Management department IDs from org membership or pending invitation. */
  managementDepartmentIds: number[];
  /** Subset of managementDepartmentIds where this person is a dept admin. */
  managementDeptAdminIds: number[];
  /** Back-compat alias for managementDepartmentIds. */
  departmentIds: number[];
  /** Back-compat alias for managementDeptAdminIds. */
  deptAdminIds: number[];
  /** True when the person is an active org member with at least one management department. */
  isManagementUser: boolean;
  /** updated_at of the person's org membership, for optimistic-concurrency on
   *  role/permission edits. Null/undefined for pending invites or unlinked staff. */
  membershipUpdatedAt?: string | null;
  /** The member's stored admin_permissions, for the in-directory permission
   *  matrix. Null for super_admin/user roles or pending invites. */
  adminPermissions?: AdminPermissions | null;
}

export interface UserSession {
  id: string;
  userId: string;
  orgId: string | null;
  supabaseSessionId: string | null;
  platform: "web" | "ios" | "android" | null;
  appVersion: string | null;
  deviceLabel: string | null;
  browserName: string | null;
  browserVersion: string | null;
  ipAddress: string | null;
  locationCity: string | null;
  locationCountry: string | null;
  lastActiveAt: string;
  createdAt: string;
  refreshTokenHash: string;
}

export interface GridmasterUserSessionOrg {
  orgId: string;
  orgName: string;
  orgSlug: string | null;
  orgRole: OrganizationRole | null;
}

export interface GridmasterUserSession {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  userPlatformRole: PlatformRole | null;
  org: GridmasterUserSessionOrg | null;
  supabaseSessionId: string | null;
  platform: "web" | "ios" | "android" | null;
  appVersion: string | null;
  deviceLabel: string | null;
  ipAddress: string | null;
  lastActiveAt: string;
  createdAt: string;
  status: "active" | "recent" | "stale";
}

export interface ImpersonationSession {
  sessionId: string;
  gridmasterId: string;
  targetUserId: string;
  targetOrgId: string;
  /** Mandatory reason for why the impersonation was started. */
  justification: string;
  /** IP address of the gridmaster at session start. */
  ipAddress: string | null;
  /** User agent of the gridmaster at session start. */
  userAgent: string | null;
  expiresAt: string;
  createdAt: string;
  endedAt: string | null;
  endReason: string | null;
}

export interface ImpersonationHistoryEntry {
  sessionId: string;
  gridmasterId: string;
  gridmasterEmail: string;
  targetUserId: string;
  targetEmail: string;
  targetOrgId: string;
  targetOrgName: string | null;
  /** Mandatory reason for why the impersonation was started. */
  justification: string;
  /** IP address of the gridmaster at session start. */
  ipAddress: string | null;
  /** User agent of the gridmaster at session start. */
  userAgent: string | null;
  createdAt: string;
  endedAt: string | null;
  endReason: string | null;
  expiresAt: string;
}

export type NotificationType =
  | "impersonation_start"
  | "impersonation_end"
  | "system"
  | "shift_change"
  | "schedule_published"
  | "shift_request_new"
  | "shift_request_approved"
  | "shift_request_rejected"
  | "shift_request_expired"
  // schedule (non-publish flows)
  | "recurring_shift_updated"
  | "shift_series_updated"
  | "schedule_note_published"
  | "recurring_schedules_applied"
  // membership lifecycle
  | "invitation_received"
  | "invitation_accepted"
  | "invitation_revoked"
  | "invitation_resent"
  | "invitation_expired"
  | "membership_removed"
  | "admin_permissions_changed"
  | "member_dept_changed"
  // employee + org account
  | "employee_created"
  | "employee_status_changed"
  | "employee_profile_changed"
  | "org_settings_changed"
  | "org_suspended"
  | "org_unsuspended"
  // billing
  | "billing_subscription_changed"
  | "billing_payment_failed"
  | "billing_payment_succeeded"
  | "billing_trial_ending_soon"
  | "billing_trial_expired"
  | "billing_access_locked"
  // security
  | "security_email_changed"
  | "security_password_changed"
  | "security_mfa_changed"
  | "security_new_device"
  | "security_session_revoked"
  | "security_team_changed"
  | "platform_weekly_summary"
  | "platform_job_problem"
  // platform / gridmaster (org lifecycle events, org_id = NULL)
  | "org_created"
  | "org_trial_started"
  | "org_archived"
  | "org_restored"
  | "org_subscription_converted"
  | "org_subscription_canceled"
  | "org_payment_failed";

export type NotificationPriority = "low" | "normal" | "high" | "critical";

export interface Notification {
  id: string;
  type: NotificationType;
  channel: "in_app" | "email";
  category: string | null;
  priority: NotificationPriority;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  readAt: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface NotificationFacets {
  totalInbox: number;
  totalUnread: number;
  totalArchived: number;
  byCategory: Record<string, number>;
  byPriority: Record<NotificationPriority, number>;
}

export interface NotificationPreferences {
  /** Per-category toggles: { "shift_change": { in_app: true, email: true }, ... } */
  [category: string]: { in_app: boolean; email: boolean };
}

export interface Invitation {
  id: string;
  orgId: string;
  invitedBy: string | null;
  email: string;
  roleToAssign: AssignableOrganizationRole;
  /** Only present when creating an invitation — never returned by list queries. */
  token?: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
  /** Employee record this invitation is for. Null if not linked to an employee. */
  employeeId: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  departmentIds?: number[];
  deptAdminIds?: number[];
}

export interface UserClaims {
  userId: string;
  email: string | null;
  orgId: string | null;
  orgSlug: string | null;
}

// ── Staff Detail / Report Types ──────────────────────────────────────────────

/** Weekly hours summary for a single week in the hours history chart. */
export interface WeeklyHoursSummary {
  weekStart: string;
  weekLabel: string;
  totalHours: number;
  shiftCount: number;
  overtimeHours: number;
  isOvertime: boolean;
}

/** Distribution of worked assignments for a single employee. */
export interface ShiftDistributionEntry {
  assignmentId: number;
  label: string;
  name: string;
  count: number;
  percentage: number;
  color: string;
}

/** Day-of-week work pattern entry. */
export interface DayPatternEntry {
  day: string;
  dayIndex: number;
  count: number;
  percentage: number;
}

/** Focus area time distribution entry. */
export interface FocusAreaDistributionEntry {
  focusAreaId: number;
  name: string;
  shiftCount: number;
  percentage: number;
}

// ── Gridmaster Portal Types ──────────────────────────────────────────────────

/** One organization an account belongs to, and its access role there. */
export interface PlatformUserMembership {
  orgId: string;
  orgName: string;
  orgRole: OrganizationRole;
}

/** One organization an account used to belong to, and the access role it had there. */
export interface PlatformUserPastMembership extends PlatformUserMembership {
  leftAt: string;
}

/** A platform-wide user view for the gridmaster all-users table. */
export interface PlatformUser {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  platformRole: PlatformRole;
  orgRole: OrganizationRole | null;
  orgId: string | null;
  orgName: string | null;
  orgSlug: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  deactivatedAt: string | null;
  membershipCount?: number;
  /** Every organization they can sign in to, by name. */
  memberships?: PlatformUserMembership[];
  /** Every organization they used to belong to, the latest left first. */
  pastMemberships?: PlatformUserPastMembership[];
  /** Used to be on the DubGrid team. Known only for an account that never joined an organization. */
  formerTeam?: boolean;
  /** Who invited an account that never joined an organization. */
  invitedTo?: { orgId: string; orgName: string } | null;
  /** Set when nobody can use the account, so it may be deleted. */
  unused?: UnusedAccount | null;
  activeSessionCount?: number;
  mobileDeviceCount?: number;
  lastForceLogoutAt?: string | null;
  /** Set by a gridmaster termination; only a gridmaster can clear it. */
  terminatedAt?: string | null;
  terminatedReason?: string | null;
}

/** A platform-only gridmaster account view. */
export interface GridmasterAccount {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  deactivatedAt: string | null;
  deactivatedBy: string | null;
}

export interface GridmasterAuditEventSummary {
  id: number;
  orgId: string | null;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface GridmasterActivityCategorySummary {
  category: string;
  count: number;
}

export interface GridmasterOrgActivitySignal {
  orgId: string;
  orgName: string;
  actionCount: number;
  operationalActionCount: number;
  highRiskActionCount: number;
  latestAt: string | null;
  dominantCategory: string | null;
  classification: "normal_operation" | "review_recommended";
  reason: string;
}

export interface GridmasterPlatformActivitySummary {
  last24hCount: number;
  last7dCount: number;
  topCategories: GridmasterActivityCategorySummary[];
  busiestOrganizations: GridmasterOrgActivitySignal[];
  reviewRecommendedOrganizations: GridmasterOrgActivitySignal[];
}

export interface GridmasterImpersonationSummary {
  sessionId: string;
  gridmasterId: string;
  targetUserId: string;
  /** Filled by the security route; other summaries leave it out. */
  targetUserEmail?: string | null;
  targetOrgId: string;
  justification: string;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: string;
  createdAt: string;
  endedAt: string | null;
  endReason: string | null;
}

export interface GridmasterOrgHealthSummary {
  orgId: string;
  orgName: string;
  orgSlug: string | null;
  status: "active" | "suspended" | "archived";
  oversightScore: number;
  riskFlags: Array<
    | "suspended"
    | "archived"
    | "setup_incomplete"
    | "no_recent_login"
    | "pending_invites"
    | "open_requests"
    | "billing_risk"
  >;
  setup: {
    isComplete: boolean;
    missing: Array<"focusAreas" | "scheduleDefinitions" | "certifications" | "orgRoles">;
    /** The step it is on up to its first published schedule, or null once it is running. */
    progress: import("@/features/gridmaster/setup-progress").SetupProgress | null;
  };
  supportSnapshot: {
    userCount: number;
    employeeCount: number;
    activeUsers30d: number;
    activeSessions: number;
    mobileDevices: number;
    pendingInvitations: number;
    openShiftRequests: number;
    scheduleCellsCreated30d: number;
    lastLoginAt: string | null;
    lastSchedulePublishAt: string | null;
    recentSettingsChangeAt: string | null;
  };
  billing: {
    subscriptionStatus: string | null;
    trialStartedAt: string | null;
    trialEndsAt: string | null;
    subscriptionSeats: number | null;
    stripeCustomerId: string | null;
    /** The organization's effective grace after its trial, in days. */
    trialGraceDays: number;
  };
  featureOverrides: Record<string, boolean>;
}

export interface GridmasterOverview {
  generatedAt: string;
  platformHealth: {
    db: { status: "ok" | "error"; checkedAt: string };
    redis: { configured: boolean; productionReady: boolean; message: string | null };
    activeSessionCount: number;
    staleSessionCount: number;
    activeMobileTokenCount: number;
  };
  orgRisk: {
    suspendedCount: number;
    archivedCount: number;
    noLoginCount: number;
    pendingSetupCount: number;
    pendingInvitationCount: number;
    openShiftRequestCount: number;
    riskiestOrganizations: GridmasterOrgHealthSummary[];
  };
  businessHealth: {
    trialEndingCount: number;
    trialsNotStartedCount: number;
    billingRiskCount: number;
    missingStripeCount: number;
    seatMismatchCount: number;
  };
  complianceAlerts: {
    activeImpersonationCount: number;
    expiredUnendedImpersonationCount: number;
    highRiskAuditCount: number;
    dataRetentionRiskCount: number;
    gdprEventCount: number;
  };
  activitySummary: GridmasterPlatformActivitySummary;
  recentHighRiskEvents: GridmasterAuditEventSummary[];
}

export interface GridmasterSecuritySummary {
  generatedAt: string;
  sessionSummary: {
    active24h: number;
    stale30d: number;
    web: number;
    ios: number;
    android: number;
  };
  mobileDeviceSummary: {
    active: number;
    disabled: number;
  };
  impersonation: {
    activeCount: number;
    expiredUnendedCount: number;
    recent: GridmasterImpersonationSummary[];
  };
  forceLogoutEvents: GridmasterAuditEventSummary[];
  highRiskAuditEvents: GridmasterAuditEventSummary[];
}

export interface PlatformFeatureFlag {
  key: string;
  enabled: boolean;
  description: string;
  updatedBy: string | null;
  updatedAt: string;
}

export interface GridmasterBillingOrgSummary {
  orgId: string;
  orgName: string;
  orgSlug: string | null;
  status: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  canceledAt: string | null;
  seats: number | null;
  appUsers: number;
  employeeCount: number;
  seatDelta: number | null;
  updatedAt: string | null;
  /** The organization's effective billing policy and where each value comes from. */
  policy: ResolvedBillingPolicy;
  suspendedAt: string | null;
  /** Set while a Gridmaster has paused this organization's billing. */
  billingHold: { pausedAt: string; reason: string | null } | null;
  /** When payment attention began; its grace runs from here. */
  paymentGraceStartedAt: string | null;
}

export interface GridmasterBillingSummary {
  generatedAt: string;
  organizations: GridmasterBillingOrgSummary[];
  trialEndingSoon: GridmasterBillingOrgSummary[];
  /** Trialing orgs whose clock has not started (no super_admin has signed in). */
  trialsNotStarted: GridmasterBillingOrgSummary[];
  riskOrganizations: GridmasterBillingOrgSummary[];
  missingStripeCustomer: GridmasterBillingOrgSummary[];
  seatMismatches: GridmasterBillingOrgSummary[];
  /** Which Stripe dashboard links open; set by the billing route. */
  stripeMode?: "test" | "live" | null;
}

export interface GridmasterComplianceSummary {
  generatedAt: string;
  termsAcceptanceCount: number;
  cookieConsentCount: number;
  pendingProfileChangeRequestCount: number;
  dataRetentionRisk: Array<{
    orgId: string;
    orgName: string;
    dataRetentionDays: number;
  }>;
  gdprEvents: GridmasterAuditEventSummary[];
  accountDeletionEvents: GridmasterAuditEventSummary[];
  impersonationEvidence: GridmasterImpersonationSummary[];
  orgRetention: Array<{
    orgId: string;
    orgName: string;
    dataRetentionDays: number;
  }>;
}

export interface GridmasterAuditExportResult {
  exportedAt: string;
  rowCount: number;
  entries: FullAuditLogEntry[];
}

/** An audit log entry from the role_change_log table, denormalized with user emails. */
export interface AuditLogEntry {
  id: string;
  /** Null once the target auth user has been deleted; the row stays as history. */
  targetUserId: string | null;
  targetEmail: string | null;
  changedById: string;
  changedByEmail: string | null;
  fromRole: string;
  toRole: string;
  /** `role_change` or `permission_change`; a permission change keeps the role. */
  changeType: string;
  createdAt: string;
  orgId: string | null;
  orgName: string | null;
}

/** A comprehensive audit log entry from the audit_log table. */
export interface FullAuditLogEntry {
  id: number;
  orgId: string | null;
  orgName: string | null;
  actorId: string | null;
  actorEmail: string | null;
  actorName: string | null;
  /** The actor's stored avatar color in the row's organization. */
  actorAvatarColor?: number | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  targetLabel: string | null;
  targetEmail: string | null;
  /** The account the row is about, so the reader's own rows can say "you". */
  targetUserId?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  /** A schedule note's type and the shift it sits on. */
  noteLabel?: { note: string | null; shift: string | null } | null;
  /** A schedule edit's Before and After, when the edit recorded them (item 46h). */
  shiftChange?: ShiftChange | null;
  /** Every cell the edit touched, so a run of edits reads as days. */
  shiftCells?: AuditShiftCell[];
  /** A publish's changed days, the people they belong to, and the notes it added. */
  publishDays?: PublishDays;
  /** The DubGrid team did this, inside a member's account included. */
  byDubGrid?: boolean;
  /** Where it came from. Gridmaster's logs only; an organization's own never carries it. */
  origin?: AuditOrigin;
}

export interface AuditOrigin {
  ipAddress: string | null;
  userAgent: string | null;
  /** Set when a Gridmaster did it while signed in as someone else. */
  impersonation: {
    sessionId: string;
    reason: string | null;
    startedAt: string | null;
    targetName: string | null;
  } | null;
}

/**
 * One row of a person's activity timeline. Ids are strings because the
 * timeline merges audit rows with synthesized ledger and invitation events.
 */
export type EmployeeActivityEntry = Omit<FullAuditLogEntry, "id"> & { id: string };

/** An organization membership row with denormalized user info for display. */
export interface OrganizationMembership {
  id: number;
  userId: string;
  orgId: string;
  orgRole: OrganizationRole;
  adminPermissions: AdminPermissions | null;
  joinedAt: string;
  updatedAt: string | null;
  onboardingCompletedAt: string | null;
  tooltipToursCompleted: Record<string, string>;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
}

/** Org activity metrics for gridmaster dashboard. */
export interface OrgActivityMetrics {
  orgId: string;
  lastLoginAt: string | null;
  activeUsers30d: number;
  shiftsCreated30d: number;
  invitationsPending: number;
  invitationsAccepted30d: number;
}

/** Feature flag override per org. */
export interface FeatureOverride {
  id: string;
  orgId: string;
  flagName: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShiftRequest {
  id: string;
  orgId: string;
  type: ShiftRequestType;
  status: ShiftRequestStatus;
  requesterEmpId: string;
  requesterName: string;
  requesterShiftDate: string;
  requesterState: ScheduleCellState;
  requesterPresentation?: ResolvedSchedulePresentation | null;
  requesterShiftIds?: Array<number | null>;
  requesterJobIds?: number[];
  requesterSegments?: ShiftJobSegment[];
  /** UI option metadata for display/time helpers only. */
  requesterAssignmentDefinitionIds: number[];
  requesterShiftLabel: string;
  requesterFocusAreaId: number | null;
  requesterCustomStartTime: string | null;
  requesterCustomEndTime: string | null;
  targetEmpId: string | null;
  targetName: string | null;
  targetShiftDate: string | null;
  targetState?: ScheduleCellState | null;
  targetPresentation?: ResolvedSchedulePresentation | null;
  targetShiftIds?: Array<number | null> | null;
  targetJobIds?: number[] | null;
  targetSegments?: ShiftJobSegment[] | null;
  /** UI option metadata for display/time helpers only. */
  targetAssignmentDefinitionIds: number[] | null;
  targetShiftLabel: string | null;
  targetFocusAreaId: number | null;
  targetCustomStartTime: string | null;
  targetCustomEndTime: string | null;
  absenceTypeId: number | null;
  parentRequestId: string | null;
  /** Whether it asked for an open shift (migration 177). */
  volunteered?: boolean;
  adminUserId: string | null;
  adminNote: string | null;
  /** Who decided it, where History says and the reader may see it. */
  adminName?: string | null;
  /** Each recorded step (migration 175), on History's requests. */
  history?: ShiftRequestEventInput[];
  expiresAt: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Who acts next on a waiting request: a teammate, or a manager. */
export type RequestWaitingOn = "teammate" | "manager";

/**
 * The waiting requests on one day of the grid: enough to color its corner
 * fold and to list each request in the hover card, without handing the grid
 * the requests themselves.
 */
export interface ActiveShiftRequestSummary {
  /** A manager's turn colors the fold when any request on the day waits for one. */
  waitingOn: RequestWaitingOn;
  /** Each request on the day, a manager's turn first. */
  requests: Array<{
    requestId: string;
    waitingOn: RequestWaitingOn;
    status: string;
    body: string | null;
    asked: string;
    /** "Call-off", "Swap" or "Pickup", for the chip on the shift it touches. */
    kind: string;
    /** The day's shifts this request is about, by index; the first when none match. */
    affectedSegmentIndexes: number[];
  }>;
  /** Every shift on the day a waiting request is about, by index, for the fold. */
  affectedSegmentIndexes: number[];
  /**
   * The assignments a claimer or volunteer would get, for the dashed outline
   * on an empty day; empty when nobody here would gain a shift.
   */
  wouldGetAssignmentIds?: number[];
}

// ── Grid Open Shifts ────────────────────────────────────────────────────────

export interface GridOpenShift {
  id: string;
  source: "calloff" | "coverage_gap";
  date: string;
  focusAreaId: number;
  requirementAssignmentDefinitionId?: number;
  shiftIds?: Array<number | null>;
  jobIds?: number[];
  segments?: ShiftJobSegment[];
  assignmentIds: number[];
  eligibleAssignmentDefinitionIds?: number[];
  preferredOpenAssignmentDefinitionId?: number;
  ruleLabel?: string;
  assignmentLabel: string;
  /** Full (never abbreviated) name, for modals and confirmation dialogs outside the grid. */
  assignmentFullName?: string;
  customStartTime: string | null;
  customEndTime: string | null;
  calledOffBy?: string;
  /** The call-off that left this open shift. */
  parentRequestId?: string;
  /** Set while Highlight changes shows the call-off approval that opened it (57c). */
  changeHighlight?: { tooltip: string } | null;
  /** Who claimed a call-off's open shift, while that claim waits for a manager. */
  claimedBy?: string;
  requestId?: string;
  /** Number of staff still needed for this open shift. */
  needed?: number;
  /** For schedulers: how many of `needed` a scheduler added, so Remove can take them back. */
  addedCount?: number;
  /**
   * Whether the viewer is personally qualified (focus area + role + cert) to
   * claim this shift for themselves. Computed per-viewer when the grid's
   * open-shifts list is built; absent means "not yet computed."
   */
  viewerEligible?: boolean;
  /** The action this viewer will enter when they activate the opening. */
  viewerAction?: "assign" | "volunteer" | "details";
}
