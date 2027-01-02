/**
 * The single vocabulary for audit-log activity.
 *
 * Before this existed there were four partial, disagreeing tables: a
 * `describeAction` switch, an `ACTION_LABELS` map, a `RESOURCE_TYPE_LABELS`
 * map, and an `ACTIVITY_CATEGORIES` prefix list. Anything missing from one of
 * them fell through to title-casing the raw action key, which printed database
 * identifiers back at the customer ("Gridmaster Account Promoted", "Org Role
 * Restored"). Every view now reads from here instead, and
 * `audit-registry.test.ts` fails when an action is written without an entry.
 *
 * Adding a new audited action means adding a spec here in the same change.
 */

import { MESSAGE_AUDIENCES, type MessageAudience } from "@/features/gridmaster/messages";
import {
  AuditDetails,
  type DetailItem,
  fieldChange,
  formatDateRange,
  formatMinorUnits,
  formatScalar,
  formatShortDate,
  formatValue,
  friendlyLabel,
  pluralize,
  titleCase,
} from "./details";
import { formatBillingStatusLabel } from "@/lib/client-facing";
import { diffPermissions, permissionLabel } from "@/lib/permission-labels";
import { correctionReasonLabel, type Audience } from "@dubgrid/domain";

// ── Categories ───────────────────────────────────────────────────────────────

export const AUDIT_CATEGORY_LABELS = {
  people: "People",
  schedule: "Schedule",
  requests: "Shift requests",
  access: "Access & roles",
  invitations: "Invitations",
  setup: "Setup",
  recurring: "Recurring shifts",
  organization: "Organization",
  impersonation: "Impersonation",
  dubgrid_access: "DubGrid access",
  billing: "Billing",
  data: "Data & privacy",
  security: "Security",
  platform: "Platform",
} as const;

export type AuditCategory = keyof typeof AUDIT_CATEGORY_LABELS;

/** Drives the severity dot / badge tint. Unchanged from the previous behavior. */
export type ActionSeverity = "create" | "update" | "delete" | "warning";

// ── Spec shape ───────────────────────────────────────────────────────────────

/**
 * What the view knows about an entry beyond its details blob. The API resolves
 * `targetLabel` from the real record (employee, invitation, organization), so a
 * headline can name a person without the spec touching an id.
 */
export interface AuditContext {
  targetLabel: string | null;
  targetEmail: string | null;
  orgName: string | null;
  resourceId: string | null;
  resourceType: string;
  /**
   * Who the row's person is to the reader: the page they are reading
   * (their own staff page), the reader themself, or neither.
   */
  subject?: "page" | "viewer" | null;
  /** When the row was written, so dates in that year can drop the year. */
  createdAt?: string | null;
  /** A schedule note's type and the shift it sits on, resolved server side. */
  noteLabel?: { note: string | null; shift: string | null } | null;
  /** A schedule edit's recorded sides, so the headline can say what happened. */
  shiftChange?: {
    before: { items: Array<{ kind: string }> };
    after: { items: Array<{ kind: string }> };
  } | null;
}

export interface AuditActionSpec {
  category: AuditCategory;
  severity: ActionSeverity;
  /** Plain-English sentence. Never contains an id, enum token, or column name. */
  headline: (d: AuditDetails, ctx: AuditContext) => string;
  /**
   * Detail rows for the table and the modal. Omit anything the headline already
   * says. When absent, the generic safe flattener renders the blob instead —
   * which is the right answer whenever the payload is plain key/values.
   */
  details?: (d: AuditDetails, ctx: AuditContext) => DetailItem[];
  /**
   * Where the change lives, named above its Setting | Before | After table
   * and as the table row's short line ("Settings › Schedule Display").
   */
  section?: (d: AuditDetails, ctx: AuditContext) => string | null;
  /**
   * Detail keys the headline already spells out, so the flattener doesn't
   * repeat them underneath. Only consulted when `details` is absent — a spec
   * that renders its own rows is already deciding what to show.
   */
  suppressKeys?: readonly string[];
  /**
   * Who may read the row. Omitted means `org`: the organization's own admins
   * see it, and so do gridmasters. `platform` keeps tooling (impersonation,
   * feature flags, sign-in evidence, gridmaster billing operations) out of the
   * organization's own log.
   */
  audience?: Audience;
}

/**
 * Identity keys every entry may carry. The Who and Target columns already show
 * this, so no detail row ever needs to repeat it.
 */
export const ALWAYS_SUPPRESSED_DETAIL_KEYS: ReadonlySet<string> = new Set([
  "email",
  "firstName",
  "first_name",
  "initiated_by",
  "lastName",
  "last_name",
  "name",
  "targetEmail",
  "targetName",
  "target_email",
  "target_first_name",
  "target_last_name",
  "targetFirstName",
  "targetLastName",
]);

const EMPTY_CONTEXT: AuditContext = {
  targetLabel: null,
  targetEmail: null,
  orgName: null,
  resourceId: null,
  resourceType: "",
};

// ── Shared phrase helpers ────────────────────────────────────────────────────

/**
 * "Sarah Chen" when we resolved a name, otherwise a neutral noun. On the
 * person's own page the page already names them, so the name is left out
 * (or `pageForm` stands in); the reader is "you".
 */
function who(d: AuditDetails, ctx: AuditContext, fallback: string, pageForm = ""): string {
  if (ctx.subject === "page") return pageForm;
  if (ctx.subject === "viewer") return "you";
  return d.personName() ?? ctx.targetLabel ?? ctx.targetEmail ?? fallback;
}

/** "Sarah Chen's ", "your ", or `pageForm` on their own page. */
function whose(d: AuditDetails, ctx: AuditContext, fallback: string, pageForm = ""): string {
  if (ctx.subject === "page") return pageForm;
  if (ctx.subject === "viewer") return "your ";
  return `${who(d, ctx, fallback)}'s `;
}

/** Who or what a private note is about. */
function noteSubject(d: AuditDetails, ctx: AuditContext): string {
  return d.text("organizationName") ?? who(d, ctx, "someone", "them");
}

/** The log doesn't name a teammate a hold is about, since they could read it. */
function holdSubject(d: AuditDetails, ctx: AuditContext): string {
  if (d.bool("onTeam")) return "someone on the DubGrid team";
  return who(d, ctx, "an organization", "them");
}

function dataRequested(d: AuditDetails): string {
  return d.text("kind") === "erase" ? "deletion of their data" : "a copy of their data";
}

/** The person a view followed, or the access role it was shown as. */
function visitedAs(d: AuditDetails, ctx: AuditContext): string {
  if (d.has("targetUserId")) return who(d, ctx, "a member");
  const role = d.label("role") ?? "User";
  return `${role === "Admin" ? "an" : "a"} ${role}`;
}

/** " for Dec 15", or " for Dec 15 and Dec 17" for a swap's two days. */
function requestDate(d: AuditDetails, ctx: AuditContext): string {
  const year = ctx.createdAt?.slice(0, 4);
  const inYear = (date: string | null) => (date && year ? date.replace(`, ${year}`, "") : date);
  const first = inYear(d.date("shift_date"));
  const second = inYear(d.date("target_shift_date"));
  if (!first) return "";
  return second && second !== first ? ` for ${first} and ${second}` : ` for ${first}`;
}

const REQUEST_NOUNS: Record<string, string> = {
  swap: "swap",
  calloff: "call-off",
  pickup: "pickup",
};

/** "Maria Garcia's swap for Dec 15": the request, named by who asked. */
function requestSubject(d: AuditDetails, ctx: AuditContext): string {
  const noun = REQUEST_NOUNS[d.text("type") ?? ""] ?? "shift";
  return `${whose(d, ctx, "a team member")}${noun} request${requestDate(d, ctx)}`;
}

/**
 * Tidies a headline built from optional parts: one space between words, none
 * before punctuation, and a capital first letter once a leading name drops.
 */
/** A period in a headline, without the year when it is the year it happened. */
function headlineRange(ctx: AuditContext, start: string, end: string): string {
  const range = formatDateRange(start, end);
  const year = ctx.createdAt?.slice(0, 4);
  return year && start.startsWith(year) && end.startsWith(year)
    ? range.replace(`, ${year}`, "")
    : range;
}

export function tidyHeadline(text: string): string {
  const tidy = text
    .replace(/\s+/g, " ")
    .replace(/ ([,.:;])/g, "$1")
    .trim();
  // An email address keeps its own case.
  if (/^\S+@/.test(tidy)) return tidy;
  return tidy.charAt(0).toUpperCase() + tidy.slice(1);
}

/** The name a config record was saved under, quoted, or a neutral noun. */
function named(d: AuditDetails, noun: string): string {
  const name = d.text("name", "label");
  // Shifts carry their focus area: two areas can share a shift's name.
  const area = d.text("focusAreaName");
  if (!name) return `a ${noun}`;
  return area ? `${noun} "${name}" in ${area}` : `${noun} "${name}"`;
}

/**
 * Schedule cells are stored as numeric ids (shift, job, absence type) with no
 * names attached, so the audit row genuinely cannot say "Day shift". Describe
 * the shape truthfully rather than inventing a label or dumping the snapshot.
 */
function describeScheduleCell(d: AuditDetails): string | null {
  const input = d.record("input");
  if (!input) return null;
  const kind = typeof input.kind === "string" ? input.kind : null;

  if (kind === "deleted") return "Nothing";
  if (kind === "absence") return "An absence";
  if (kind !== "worked") return null;

  const segments = Array.isArray(input.segments) ? input.segments : [];
  const start = typeof input.customStartTime === "string" ? input.customStartTime : null;
  const end = typeof input.customEndTime === "string" ? input.customEndTime : null;

  const parts: string[] = [];
  parts.push(pluralize(Math.max(segments.length, 1), "shift"));
  if (start && end) parts.push(`${formatClockTime(start)} - ${formatClockTime(end)}`);
  // A worked cell's absence type is the absence beside its shifts (items 45
  // and 50), with the time it covers once that is stored.
  if (typeof input.absenceTypeId === "number") {
    const absenceStart = typeof input.absenceStartTime === "string" ? input.absenceStartTime : null;
    const absenceEnd = typeof input.absenceEndTime === "string" ? input.absenceEndTime : null;
    parts.push(
      absenceStart && absenceEnd
        ? `with an absence, ${formatClockTime(absenceStart)} - ${formatClockTime(absenceEnd)}`
        : "then an absence for part of the day",
    );
  }
  return parts.join(", ");
}

/** "07:00:00" / "07:00" → "7:00 AM". Leaves anything unparseable alone. */
function formatClockTime(value: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return value;
  const hours = Number(match[1]);
  const minutes = match[2];
  if (!Number.isFinite(hours) || hours > 23) return value;
  const period = hours < 12 ? "AM" : "PM";
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${minutes} ${period}`;
}

/** The date half of a "<empId>:<date>" or "<empId>_<date>" resource id. */
function dateFromResourceId(
  ctx: AuditContext,
  value: string | null = ctx.resourceId,
): string | null {
  if (!value) return null;
  const match = /(\d{4}-\d{2}-\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(`${match[1]}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  // A date in the year the row was written in needs no year.
  const sameYear = ctx.createdAt?.startsWith(match[1].slice(0, 4)) ?? false;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** An added open shift's area, shift and job, as the Day popup named them. */
function openShiftRows(d: AuditDetails): Array<{ label: string; value: string }> {
  return [
    { label: "Area", value: d.text("focusAreaName") },
    { label: "Shift", value: d.text("shiftName") },
    { label: "Job", value: d.text("jobName") },
  ].filter((row): row is { label: string; value: string } => Boolean(row.value));
}

function onDate(ctx: AuditContext): string {
  const date = dateFromResourceId(ctx);
  return date ? ` on ${date}` : "";
}

/** Label and value rows, skipping any value that is empty. */
export function factRows(pairs: Array<[string, string | null | undefined]>): DetailItem[] {
  return pairs
    .filter(
      (pair): pair is [string, string] => typeof pair[1] === "string" && pair[1].trim() !== "",
    )
    .map(([label, value]) => ({ label, value }));
}

const IMPERSONATION_END: Record<string, string> = {
  manual: "By the Gridmaster",
  navigation: "By leaving the organization",
  expired: "When the session timed out",
  escape: "By pressing Escape",
};

type CellRecord = Record<string, unknown> | null;

/** "shift", "shifts" or "absence", by what a stored cell held. */
function cellNoun(cell: CellRecord): string {
  if (!cell) return "shift";
  if (cell.kind === "absence") return "absence";
  const segments = Array.isArray(cell.segments) ? cell.segments.length : 0;
  return segments > 1 ? "shifts" : "shift";
}

function sideNoun(items: Array<{ kind: string }>): string {
  if (items.length > 1) return "shifts";
  return items[0]?.kind === "absence" ? "absence" : "shift";
}

/**
 * A schedule edit reads as what happened to the day: Added when it had
 * nothing, Removed when nothing is left, Changed otherwise. The action name
 * is only the fallback for rows saved before the earlier version was kept.
 */
function shiftHeadline(d: AuditDetails, ctx: AuditContext, fallbackVerb: string): string {
  const change = ctx.shiftChange;
  let verb = fallbackVerb;
  let noun: string;
  if (change && (change.before.items.length || change.after.items.length)) {
    const before = change.before.items;
    const after = change.after.items;
    verb = before.length === 0 ? "Added" : after.length === 0 ? "Removed" : "Changed";
    noun =
      verb === "Changed"
        ? before.length > 1 || after.length > 1
          ? "shifts"
          : "shift"
        : sideNoun(verb === "Added" ? after : before);
  } else {
    noun = cellNoun(fallbackVerb === "Removed" ? d.record("before") : d.record("input"));
  }
  const pageForm =
    noun === "shifts" ? "" : verb === "Added" ? (noun === "absence" ? "an " : "a ") : "the ";
  return `${verb} ${whose(d, ctx, "a team member", pageForm)}${noun}${onDate(ctx)}`;
}

function noteRows(d: AuditDetails, ctx: AuditContext): DetailItem[] {
  const status = d.text("status", "existingStatus");
  return factRows([
    ["Note", ctx.noteLabel?.note],
    ["Shift", ctx.noteLabel?.shift],
    [
      "Staff see it",
      status === "draft" ? "After the next publish" : status === "published" ? "Now" : null,
    ],
  ]);
}

/**
 * `saveNamedEntities` records `{ created, updated, archived, deleted }` as counts. The
 * old renderer showed "Created: 3 · Archived: 1" with no subject; say what was
 * counted and skip the zeroes.
 */
function summarizeSaveCounts(d: AuditDetails, noun: string): string {
  const created = d.count("created");
  const updated = d.count("updated");
  const archived = d.count("archived");
  const deleted = d.count("deleted");

  const parts: string[] = [];
  if (created) parts.push(`${created} added`);
  if (updated) parts.push(`${updated} changed`);
  if (archived) parts.push(`${archived} removed`);
  if (deleted) parts.push(`${deleted} deleted`);

  if (parts.length === 0) return `Reviewed ${noun} without making changes`;
  return `Updated ${noun}: ${parts.join(", ")}`;
}

/** The `{ from, to }` record pair written by the settings + identity routes. */
function fieldDiffRows(d: AuditDetails): DetailItem[] {
  // These are lookup keys for `from`/`to`, so they must remain raw (for
  // example `focusAreas`) until after the corresponding values are read.
  const rawChangedFields = d.rawValue("changedFields");
  const changedFields = Array.isArray(rawChangedFields)
    ? rawChangedFields.filter(
        (field): field is string => typeof field === "string" && field.trim().length > 0,
      )
    : [];
  if (changedFields.length === 0) return [];

  const from = d.record("from") ?? {};
  const to = d.record("to") ?? {};

  // Employee reference fields are deliberately stored as readable lists
  // (roles, departments, focus areas), not scalar ids.
  return changedFields.flatMap((field) =>
    fieldChange(
      friendlyLabel(field),
      formatValue(field, from[field]),
      formatValue(field, to[field]),
    ),
  );
}

/** Rows from the `{ field, label, from, to }` change array. */
function changeRows(d: AuditDetails): DetailItem[] {
  return d.changes().flatMap((change) => {
    const label = change.label?.trim() || friendlyLabel(change.field);
    const permissionRows = permissionChangeRows(label, change.from, change.to);
    if (permissionRows) return permissionRows;
    return fieldChange(
      label,
      formatScalar(change.field, change.from),
      formatScalar(change.field, change.to),
    );
  });
}

/** A retired key shares its successor's label, so a pre-061 row can name one twice. */
function joinLabels(labels: string[]): string {
  return [...new Set(labels)].join(", ");
}

/**
 * A change whose sides are permission maps reads as the flags that flipped.
 * "Updated" is the one thing an access audit row must never say, and a first
 * grant (no previous map) lists only what it allowed.
 */
function permissionChangeRows(label: string, from: unknown, to: unknown): DetailItem[] | null {
  const fromMap = permissionMap(from);
  const toMap = permissionMap(to);
  if (fromMap === undefined || toMap === undefined) return null;
  if (!fromMap && !toMap) return null;

  const diff = diffPermissions(fromMap, toMap);
  const allowed = Object.keys(diff)
    .filter((key) => diff[key])
    .map(permissionLabel);
  const revoked = Object.keys(diff)
    .filter((key) => !diff[key])
    .map(permissionLabel);
  const rows: DetailItem[] = [];
  if (allowed.length) rows.push({ label: "Allowed", value: joinLabels(allowed) });
  if (revoked.length) rows.push({ label: "Not allowed", value: joinLabels(revoked) });
  return rows.length ? rows : [{ label, value: "No effective change" }];
}

/** A boolean-valued record, `null` for an absent side, `undefined` for anything else. */
function permissionMap(value: unknown): Record<string, boolean> | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0 || !entries.every(([, v]) => typeof v === "boolean")) return undefined;
  return value as Record<string, boolean>;
}

/** Draft breakdown counts recorded on publish and discard. */
function draftSummaryRows(d: AuditDetails, key = "summary"): DetailItem[] {
  const summary = d.record(key);
  if (!summary) return [];
  const rows: DetailItem[] = [];
  const add = (field: string, label: string) => {
    const value = summary[field];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      rows.push({ label, value: String(value) });
    }
  };
  add("newShifts", "New shifts");
  add("newAbsences", "New absences");
  add("modifiedShifts", "Changed shifts");
  add("deletedShifts", "Removed shifts");
  add("newNotes", "New notes");
  add("deletedNotes", "Removed notes");
  return rows;
}

// ── Detail helpers for status, dates and plans ──────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  inactive: "Away",
  removed: "Offboarded",
  suspended: "Suspended",
};

function statusName(value: string | null): string | null {
  return value ? (STATUS_LABELS[value] ?? null) : null;
}

/** Status Before and After, from the `fromStatus`/`toStatus` pair. */
function statusFields(d: AuditDetails, fallbackTo?: string): DetailItem[] {
  return fieldChange(
    "Status",
    statusName(d.text("fromStatus")),
    statusName(d.text("toStatus")) ?? fallbackTo,
  );
}

/** A dated field that went from one date (or none) to another. */
function dateChange(
  d: AuditDetails,
  label: string,
  fromKey: string | null,
  toKey: string | null,
  empty = "None",
): DetailItem[] {
  return fieldChange(label, fromKey ? d.date(fromKey) : null, toKey ? d.date(toKey) : null, empty);
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function weekdayName(day: number | null): string | null {
  return day !== null && day >= 0 && day < 7 ? `Every ${WEEKDAYS[day]}` : null;
}

function coverageRequirementRows(d: AuditDetails): DetailItem[] {
  const requirements = d.rawValue("requirements");
  if (!Array.isArray(requirements)) return [];
  return requirements.flatMap((entry: unknown) => {
    const { dayOfWeek, minStaff, maxStaff } = (entry ?? {}) as Record<string, unknown>;
    if (typeof minStaff !== "number") return [];
    const people =
      typeof maxStaff === "number" && maxStaff !== minStaff
        ? `${minStaff} to ${maxStaff} people`
        : pluralize(minStaff, "person", "people");
    const day = typeof dayOfWeek === "number" ? weekdayName(dayOfWeek) : "Every day";
    return day ? [{ label: day, value: people }] : [];
  });
}

function recordEmail(value: Record<string, unknown> | null): string | null {
  return typeof value?.email === "string" ? value.email : null;
}

function billingLeftOpen(d: AuditDetails): string | null {
  return d.rawValue("billingCancelFailed") === true ? "Couldn't be canceled in Stripe" : null;
}

const PREFERENCE_MODES: Record<string, string> = {
  only: "Only these",
  prefer: "Preferred",
  preferred: "Preferred",
  avoid: "Avoid these",
};

type SettingFormat = "text" | "onOff" | "shown" | "date" | "displayMode" | "openShifts";

/** Each organization setting by its Settings page, name and value words. */
const ORG_SETTINGS: Record<
  string,
  { section: string | null; label: string; format: SettingFormat }
> = {
  name: { section: "Organization Details", label: "Organization name", format: "text" },
  phone: { section: "Organization Details", label: "Phone", format: "text" },
  addressLine1: { section: "Organization Details", label: "Address line 1", format: "text" },
  addressLine2: { section: "Organization Details", label: "Address line 2", format: "text" },
  addressCity: { section: "Organization Details", label: "City", format: "text" },
  addressState: { section: "Organization Details", label: "State / province", format: "text" },
  addressPostalCode: { section: "Organization Details", label: "Postal code", format: "text" },
  addressCountry: { section: "Organization Details", label: "Country", format: "text" },
  timezone: { section: "Organization Details", label: "Time zone", format: "text" },
  focusAreaLabel: { section: "Labels", label: "Schedule areas label", format: "text" },
  certificationLabel: { section: "Labels", label: "Certifications label", format: "text" },
  roleLabel: { section: "Labels", label: "Roles label", format: "text" },
  departmentLabel: { section: "Labels", label: "Departments label", format: "text" },
  shiftDisplayMode: { section: "Schedule Display", label: "Shift names", format: "displayMode" },
  showShiftDetailHoverCards: {
    section: "Schedule Display",
    label: "Shift detail hover cards",
    format: "onOff",
  },
  useCompactRoleCertificationLabels: {
    section: "Schedule Display",
    label: "Compact role and certification labels",
    format: "onOff",
  },
  staffSeeShiftChanges: {
    section: "Schedule Display",
    label: "Staff see what changed",
    format: "shown",
  },
  staffSeePublisher: {
    section: "Schedule Display",
    label: "Staff see who published",
    format: "shown",
  },
  staffSeeAbsenceNames: {
    section: "Schedule Display",
    label: "Staff see absence names",
    format: "shown",
  },
  requestsNeedApproval: {
    section: "Schedule Rules",
    label: "Approval for pickups and swaps",
    format: "onOff",
  },
  enforceConflictPrevention: {
    section: "Schedule Rules",
    label: "Block overlapping shifts",
    format: "onOff",
  },
  openShiftVisibility: {
    section: "Schedule Rules",
    label: "Open shifts shown to staff",
    format: "openShifts",
  },
  payPeriodStartDate: { section: "Schedule Rules", label: "Pay period start date", format: "date" },
  defaultShiftEnabled: { section: "Jobs", label: "Shift-only assignments", format: "onOff" },
  dataRetentionDays: { section: null, label: "Data retention", format: "text" },
};

const COVERAGE_RULES: Record<string, (value: unknown) => string | null> = {
  overtimeThresholdHours: (value) => (typeof value === "number" ? pluralize(value, "hour") : null),
  mentoredCoverageCreditPercent: (value) => (typeof value === "number" ? `${value}%` : null),
};
const COVERAGE_RULE_LABELS: Record<string, string> = {
  overtimeThresholdHours: "Overtime after",
  mentoredCoverageCreditPercent: "Mentored staff count as",
  dayOffAbsenceTypeId: "Day off absence",
};

function settingValue(format: SettingFormat, value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  switch (format) {
    case "onOff":
      return value ? "On" : "Off";
    case "shown":
      return value ? "Shown" : "Hidden";
    case "date":
      return typeof value === "string" ? formatShortDate(value) : null;
    case "displayMode":
      return value === "code" ? "Short codes" : value === "name" ? "Full names" : null;
    case "openShifts":
      return value === "hidden"
        ? "Never"
        : value === "matched"
          ? "When it fits their availability"
          : value === "always"
            ? "Always"
            : null;
    default:
      return typeof value === "string" || typeof value === "number" ? String(value) : null;
  }
}

/** Each changed setting as Setting | Before | After, coverage rules one per rule. */
function settingRows(d: AuditDetails): DetailItem[] {
  return d.changes().flatMap((change) => {
    if (change.field === "coverageRuleConfig") {
      const from = (change.from ?? {}) as Record<string, unknown>;
      const to = (change.to ?? {}) as Record<string, unknown>;
      return [...new Set([...Object.keys(from), ...Object.keys(to)])].flatMap((key) => {
        const label = COVERAGE_RULE_LABELS[key];
        if (!label) return [];
        if (key === "dayOffAbsenceTypeId") {
          const set = (value: unknown) => (value == null ? "None" : "Chosen");
          return from[key] === to[key] ? [] : fieldChange(label, set(from[key]), set(to[key]));
        }
        return fieldChange(label, COVERAGE_RULES[key](from[key]), COVERAGE_RULES[key](to[key]));
      });
    }
    const setting = ORG_SETTINGS[change.field];
    if (!setting) {
      return fieldChange(
        change.label?.trim() || friendlyLabel(change.field),
        formatScalar(change.field, change.from),
        formatScalar(change.field, change.to),
      );
    }
    return fieldChange(
      setting.label,
      settingValue(setting.format, change.from),
      settingValue(setting.format, change.to),
      "Not set",
    );
  });
}

function settingSections(d: AuditDetails): string[] {
  return [
    ...new Set(
      d
        .changes()
        .map((change) =>
          change.field === "coverageRuleConfig"
            ? "Schedule Rules"
            : (ORG_SETTINGS[change.field]?.section ?? null),
        )
        .filter((section): section is string => Boolean(section)),
    ),
  ];
}

function settingsHeadline(d: AuditDetails): string {
  const rows = settingRows(d);
  const sections = settingSections(d);
  if (rows.length === 1) {
    const [row] = rows;
    const label = row.label.charAt(0).toLowerCase() + row.label.slice(1);
    if (row.after === "On") return `Turned on ${label}`;
    if (row.after === "Off") return `Turned off ${label}`;
    return `Changed ${label}`;
  }
  if (sections.length === 1)
    return `Changed ${pluralize(rows.length, "setting")} in ${sections[0]}`;
  return "Updated the organization settings";
}

const ACCOUNT_DELETION_REASONS: Record<string, string> = {
  super_admin_deleted: "A Super Admin deleted it",
  self_deleted: "They deleted it themselves",
  user_requested: "They asked for it to be deleted",
  gridmaster_deleted: "DubGrid support deleted it",
  unused: "Nobody could use it",
};

const EMPLOYEE_SOURCES: Record<string, string> = {
  import: "A spreadsheet import",
  csv: "A spreadsheet import",
  manual: "Added by hand",
  invitation: "An invitation",
};

// ── Config-record specs ──────────────────────────────────────────────────────

/**
 * Every configurable list (focus areas, shifts, jobs, absence types, indicators)
 * is audited with the same four verbs against the same payload, so the specs are
 * generated rather than written out five times.
 */
function configRecordSpecs(
  prefix: string,
  noun: string,
  overrides: { category?: AuditCategory } = {},
): Record<string, AuditActionSpec> {
  const category = overrides.category ?? "setup";
  return {
    [`${prefix}.upserted`]: {
      category,
      severity: "update",
      headline: (d) => `Saved ${named(d, noun)}`,
      details: (d) => changeRows(d),
    },
    [`${prefix}.archived`]: {
      category,
      severity: "delete",
      headline: (d) => `Removed ${named(d, noun)}`,
      details: () => [],
    },
    [`${prefix}.deleted`]: {
      category,
      severity: "delete",
      headline: (d) => `Deleted ${named(d, noun)}`,
      details: () => [],
    },
    [`${prefix}.restored`]: {
      category,
      severity: "create",
      headline: (d) => `Restored ${named(d, noun)}`,
      details: () => [],
    },
  };
}

// ── The registry ─────────────────────────────────────────────────────────────

const SECURITY_REJECTION_REASONS: Record<string, string> = {
  invalid_credentials: "wrong password",
  policy_denied: "not allowed",
  rate_limited: "too many attempts",
  service_unavailable: "service unavailable",
  organization_unavailable: "organization unavailable",
  organization_access_denied: "no access to this organization",
  gridmaster_portal_required: "Gridmaster accounts sign in through the platform portal",
  account_disabled: "the account is disabled",
};

/** Sign-in style events read as outcome first; a rejection names why. */
function securityHeadline(d: AuditDetails, succeeded: string, noun: string): string {
  const outcome = d.text("outcome");
  const surface = d.text("surface") === "mobile" ? " from the mobile app" : "";
  if (outcome === "succeeded") return `${succeeded}${surface}`;
  const reason = d.text("reason");
  if (outcome === "challenged") {
    const awaiting = reason === "email_unconfirmed" ? "email confirmation" : "two-factor code";
    return `${noun} awaiting ${awaiting}${surface}`;
  }
  // Own keys only: audit rows can be written by any signed-in user, so a
  // reason such as "constructor" must not reach the prototype.
  const why =
    reason && Object.hasOwn(SECURITY_REJECTION_REASONS, reason)
      ? SECURITY_REJECTION_REASONS[reason]
      : null;
  const verb = outcome === "throttled" ? "throttled" : outcome === "failed" ? "failed" : "rejected";
  return `${noun} ${verb}${surface}${why ? `: ${why}` : ""}`;
}

/** Seats and status for a subscription row; a change reads "previous -> new". */
function subscriptionRows(d: AuditDetails): DetailItem[] {
  const rows: DetailItem[] = [];
  const seats = d.number("quantity");
  const previousSeats = d.number("previous_quantity");
  if (seats !== null) {
    rows.push(
      ...(previousSeats !== null && previousSeats !== seats
        ? fieldChange("Seats", String(previousSeats), String(seats))
        : [{ label: "Seats", value: String(seats) }]),
    );
  }
  const status = d.text("status");
  const previousStatus = d.text("previous_status");
  if (status) {
    rows.push(
      ...(previousStatus && previousStatus !== status
        ? fieldChange(
            "Status",
            formatBillingStatusLabel(previousStatus),
            formatBillingStatusLabel(status),
          )
        : [{ label: "Status", value: formatBillingStatusLabel(status) }]),
    );
  }
  const renewsOn = d.text("current_period_end");
  if (renewsOn) rows.push({ label: "Current period ends", value: formatShortDate(renewsOn) });
  return rows;
}

/** The invoice amount in the customer's currency; Stripe records minor units. */
function amountRows(d: AuditDetails, key: string): DetailItem[] {
  const amount = d.number(key);
  const currency = d.text("currency");
  if (amount === null || !currency) return [];
  return [{ label: "Amount", value: formatMinorUnits(amount, currency) }];
}

function trialEndRows(d: AuditDetails): DetailItem[] {
  const before = d.text("previous_trial_ends_at");
  const after = d.text("trial_ends_at");
  return fieldChange(
    "Trial ends",
    before ? formatShortDate(before) : null,
    after ? formatShortDate(after) : null,
  );
}

const POLICY_LABELS: Record<string, string> = {
  trialDays: "Trial length",
  trialGraceDays: "Grace after the trial",
  trialReminderDays: "Trial reminder",
  paymentGraceDays: "Payment grace",
};

function policyValue(value: unknown): string {
  return typeof value === "number" ? pluralize(value, "day") : "Platform default";
}

function policyRows(previous: unknown, next: unknown): DetailItem[] {
  if (!next || typeof next !== "object") return [];
  const before = (previous ?? {}) as Record<string, unknown>;
  return Object.entries(next as Record<string, unknown>)
    .filter(([key, value]) => before[key] !== value)
    .flatMap(([key, value]) =>
      fieldChange(
        POLICY_LABELS[key] ?? friendlyLabel(key),
        policyValue(before[key]),
        policyValue(value),
      ),
    );
}

export const AUDIT_ACTIONS: Record<string, AuditActionSpec> = {
  // ── People ─────────────────────────────────────────────────────────────────
  "employee.created": {
    category: "people",
    severity: "create",
    headline: (d, ctx) => `Added ${who(d, ctx, "a new team member", "to the team")}`,
    details: (d) =>
      factRows([
        ["First day", d.date("firstDay")],
        ["Added from", EMPLOYEE_SOURCES[d.text("source") ?? ""] ?? null],
      ]),
  },
  "employee.updated": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => `Updated ${whose(d, ctx, "a team member")}details`,
    details: (d) => fieldDiffRows(d),
  },
  "employee.deactivated": {
    category: "people",
    severity: "delete",
    headline: (d, ctx) => {
      const until = d.date("awayUntil");
      return `Marked ${who(d, ctx, "a team member")} away${until ? ` until ${until}` : ""}`;
    },
    details: (d) => [
      ...statusFields(d, "Away"),
      ...dateChange(d, "Back on", null, "awayUntil", "No return date"),
      ...factRows([
        ["Starting", d.date("plannedFrom")],
        ["Reason", d.text("note")],
      ]),
    ],
  },
  "employee.return_date_changed": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const until = d.date("toAwayUntil");
      if (until && until === d.date("fromAwayUntil")) {
        return `Changed the absence on ${whose(d, ctx, "a team member")}away days`;
      }
      return until
        ? `Set ${who(d, ctx, "a team member")} to return ${until}`
        : `Cleared ${whose(d, ctx, "a team member")}return date`;
    },
    details: (d) => dateChange(d, "Back on", "fromAwayUntil", "toAwayUntil", "No return date"),
  },
  "employee.activated": {
    category: "people",
    severity: "create",
    headline: (d, ctx) => {
      if (d.text("fromStatus") === "removed") {
        // The daily job restores someone on their planned return day (51l), with no actor.
        const returned = d.date("returnDate");
        return returned
          ? `${who(d, ctx, "A team member")} was restored on their return date, ${returned}`
          : `Restored ${who(d, ctx, "a team member")}`;
      }
      // The return-from-away job writes the date they came back on, and no actor.
      const back = d.date("awayUntil");
      return back
        ? `${who(d, ctx, "A team member")} came back from away on ${back}`
        : `Marked ${who(d, ctx, "a team member")} active`;
    },
    details: (d) => [...statusFields(d, "Active"), ...factRows([["Reason", d.text("note")]])],
  },
  "employee.restore_planned": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const returnDate = d.date("returnDate");
      const name = who(d, ctx, "a team member");
      return returnDate
        ? `Planned ${whose(d, ctx, "a team member")}return on ${returnDate}`
        : `Planned ${whose(d, ctx, "a team member")}return`;
    },
    details: (d) => dateChange(d, "Returns on", null, "returnDate"),
  },
  "employee.restore_plan_changed": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const returnDate = d.date("returnDate");
      const name = who(d, ctx, "a team member");
      return returnDate
        ? `Moved ${whose(d, ctx, "a team member")}return to ${returnDate}`
        : `Changed ${whose(d, ctx, "a team member")}planned return`;
    },
    details: (d) => dateChange(d, "Returns on", "fromReturnDate", "returnDate"),
  },
  "employee.restore_plan_cancelled": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => `Canceled ${whose(d, ctx, "a team member")}planned return`,
    details: (d) => dateChange(d, "Returns on", "returnDate", null),
  },
  "employee.away_planned": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const from = d.date("plannedFrom");
      const until = d.date("plannedUntil");
      const name = who(d, ctx, "a team member");
      if (!from) return `Planned time away for ${name || "them"}`;
      return until
        ? `Planned ${name} away ${from} to ${until}`
        : `Planned ${name} away from ${from}`;
    },
    details: (d) => [
      ...dateChange(d, "Away from", null, "plannedFrom"),
      ...dateChange(d, "Back on", null, "plannedUntil", "No return date"),
    ],
  },
  "employee.away_plan_changed": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => `Changed ${whose(d, ctx, "a team member")}planned time away`,
    details: (d) => [
      ...dateChange(d, "Away from", "fromPlannedFrom", "plannedFrom"),
      ...dateChange(d, "Back on", "fromPlannedUntil", "plannedUntil", "No return date"),
    ],
  },
  "employee.away_plan_cancelled": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => `Canceled ${whose(d, ctx, "a team member")}planned time away`,
    details: (d) => [
      ...dateChange(d, "Away from", "plannedFrom", null),
      ...dateChange(d, "Back on", "plannedUntil", null),
    ],
  },
  "employee.last_day_set": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const lastDay = d.date("lastDay");
      const name = who(d, ctx, "a team member");
      return lastDay
        ? `Set ${whose(d, ctx, "a team member")}last day to ${lastDay}`
        : `Set ${whose(d, ctx, "a team member")}last day`;
    },
    details: (d) => dateChange(d, "Last day", null, "lastDay"),
  },
  "employee.last_day_changed": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const lastDay = d.date("lastDay");
      const name = who(d, ctx, "a team member");
      return lastDay
        ? `Moved ${whose(d, ctx, "a team member")}last day to ${lastDay}`
        : `Changed ${whose(d, ctx, "a team member")}last day`;
    },
    details: (d) => dateChange(d, "Last day", "fromLastDay", "lastDay"),
  },
  "employee.focus_area_shifts_cleared": {
    category: "people",
    severity: "delete",
    headline: (d, ctx) => {
      const count = d.number("count");
      const shifts = count ? pluralize(count, "upcoming shift") : "upcoming shifts";
      const areas = d.list("focusAreas");
      const where =
        areas.length > 1
          ? ` in ${areas.slice(0, -1).join(", ")} and ${areas[areas.length - 1]}`
          : areas.length === 1
            ? ` in ${areas[0]}`
            : "";
      return `Cleared ${shifts} for ${who(d, ctx, "a team member", "them")}${where}`;
    },
    details: (d) =>
      factRows([
        ["Upcoming shifts cleared", d.number("count")?.toString()],
        ["Where", d.list("focusAreas").join(", ")],
      ]),
  },
  "employee.last_day_cancelled": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => `Canceled ${whose(d, ctx, "a team member")}last day`,
    details: (d) => dateChange(d, "Last day", "lastDay", null),
  },
  "employee.suspended": {
    category: "people",
    severity: "delete",
    headline: (d, ctx) => {
      // The daily job starts a planned suspension (51g3) with no actor.
      const name = who(d, ctx, "a team member");
      const until = d.date("suspendedUntil");
      const reason = "";
      if (d.date("plannedFrom")) {
        return until
          ? `${whose(d, ctx, "A team member")}planned suspension started, until ${until}${reason}`
          : `${whose(d, ctx, "A team member")}planned suspension started${reason}`;
      }
      return until
        ? `Suspended ${whose(d, ctx, "a team member")}access until ${until}${reason}`
        : `Suspended ${whose(d, ctx, "a team member")}access${reason}`;
    },
    details: (d) => [
      ...fieldChange("Access", "Allowed", "Suspended"),
      ...dateChange(d, "Suspended until", null, "suspendedUntil", "No end date"),
      ...factRows([
        ["Starting", d.date("plannedFrom")],
        ["Reason", d.text("note")],
      ]),
    ],
  },
  "employee.reinstated": {
    category: "people",
    severity: "create",
    headline: (d, ctx) => {
      // The daily job reinstates someone on their suspension's end date, with no actor.
      const until = d.date("suspendedUntil");
      return until
        ? `${whose(d, ctx, "A team member")}suspension ended on ${until}`
        : `Reinstated ${whose(d, ctx, "a team member")}access`;
    },
    details: () => fieldChange("Access", "Suspended", "Allowed"),
  },
  "employee.suspension_end_changed": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const until = d.date("toSuspendedUntil");
      const name = who(d, ctx, "a team member");
      return until
        ? `Set ${whose(d, ctx, "a team member")}suspension to end ${until}`
        : `Cleared the end date of ${whose(d, ctx, "a team member")}suspension`;
    },
    details: (d) =>
      dateChange(d, "Suspended until", "fromSuspendedUntil", "toSuspendedUntil", "No end date"),
  },
  "employee.suspension_planned": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => {
      const from = d.date("plannedFrom");
      const until = d.date("plannedUntil");
      const name = who(d, ctx, "a team member");
      if (!from) return `Planned a suspension for ${name || "them"}`;
      return until
        ? `Planned ${whose(d, ctx, "a team member")}suspension ${from} to ${until}`
        : `Planned ${whose(d, ctx, "a team member")}suspension from ${from}`;
    },
    details: (d) => [
      ...dateChange(d, "Suspended from", null, "plannedFrom"),
      ...dateChange(d, "Until", null, "plannedUntil", "No end date"),
    ],
  },
  "employee.suspension_plan_changed": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => `Changed ${whose(d, ctx, "a team member")}planned suspension`,
    details: (d) => [
      ...dateChange(d, "Suspended from", "fromPlannedFrom", "plannedFrom"),
      ...dateChange(d, "Until", "fromPlannedUntil", "plannedUntil", "No end date"),
    ],
  },
  "employee.suspension_plan_cancelled": {
    category: "people",
    severity: "update",
    headline: (d, ctx) => `Canceled ${whose(d, ctx, "a team member")}planned suspension`,
    details: (d) => [
      ...dateChange(d, "Suspended from", "plannedFrom", null),
      ...dateChange(d, "Until", "plannedUntil", null),
    ],
  },
  "employee.moved_to_new_email": {
    category: "people",
    severity: "warning",
    headline: (d, ctx) => `Moved ${who(d, ctx, "a staff member")} to a new email`,
    details: (d) =>
      fieldChange("Email", recordEmail(d.record("from")), recordEmail(d.record("to"))),
  },
  "employee.moved_back_to_old_email": {
    category: "people",
    severity: "warning",
    headline: (d, ctx) => `Moved ${who(d, ctx, "a staff member")} back to their old email`,
    details: (d) => fieldChange("Email", d.text("from"), d.text("to")),
  },
  "employee.email_synced": {
    category: "people",
    severity: "update",
    // Written by the daily job, which has no actor.
    headline: (d, ctx) => `${whose(d, ctx, "A staff member")}email now matches their sign-in email`,
    details: (d) => fieldChange("Email", d.text("previousEmail"), d.text("email")),
  },
  "employee.email_sync_blocked": {
    category: "people",
    severity: "warning",
    headline: (d, ctx) =>
      `${whose(d, ctx, "A staff member")}email couldn't be updated: another staff record uses their sign-in email`,
    details: (d) =>
      factRows([
        ["Sign-in email", d.text("email")],
        ["Why", "Another staff record already uses it"],
      ]),
  },
  "employee.account_deleted": {
    category: "people",
    severity: "warning",
    headline: (d, ctx) => `Deleted ${whose(d, ctx, "a staff member", "the ")}account`,
    details: () => [],
  },
  "employee.removed": {
    category: "people",
    severity: "delete",
    headline: (d, ctx) => {
      // The daily job offboards someone the day after their last day, with no actor.
      const lastDay = d.date("lastDay");
      return lastDay
        ? `${who(d, ctx, "A team member")} was offboarded after their last day, ${lastDay}`
        : `Offboarded ${who(d, ctx, "a team member")}`;
    },
    details: (d) => [
      ...statusFields(d, "Offboarded"),
      ...factRows([
        ["Last day", d.date("lastDay")],
        ["Reason", d.text("note")],
      ]),
    ],
  },
  // Historical keys from before the bench→deactivate / terminate→remove rename.
  // Old rows still carry them, so they render with the current copy.
  "employee.benched": {
    category: "people",
    severity: "delete",
    headline: (d, ctx) => `Marked ${who(d, ctx, "a team member")} away`,
    details: (d) => factRows([["Reason", d.text("note")]]),
  },
  "employee.archived": {
    category: "people",
    severity: "delete",
    headline: (d, ctx) => `Offboarded ${who(d, ctx, "a team member")}`,
    details: () => [],
  },

  // ── Schedule ───────────────────────────────────────────────────────────────
  "shift.created": {
    category: "schedule",
    severity: "create",
    headline: (d, ctx) => shiftHeadline(d, ctx, "Added"),
    details: (d) => {
      const cell = describeScheduleCell(d);
      return cell ? [{ label: "Shift", value: cell }] : [];
    },
  },
  "shift.updated": {
    category: "schedule",
    severity: "update",
    headline: (d, ctx) => shiftHeadline(d, ctx, "Changed"),
    details: (d) => {
      const cell = describeScheduleCell(d);
      return cell ? [{ label: "Shift", value: cell }] : [];
    },
  },
  "shift.deleted": {
    category: "schedule",
    severity: "delete",
    headline: (d, ctx) => shiftHeadline(d, ctx, "Removed"),
    // The removed shift is the recorded earlier state, which the log draws as
    // Before and After rather than as raw fields.
    details: () => [],
  },
  "shift.moved": {
    category: "schedule",
    severity: "update",
    headline: (d, ctx) => {
      const from = dateFromResourceId(ctx);
      const target = dateFromResourceId(ctx, d.text("targetDate"));
      const verb = d.text("dragMode") === "copy" ? "Copied" : "Moved";
      return `${verb} ${whose(d, ctx, "a team member", "the ")}${cellNoun(d.record("before"))}${from ? ` from ${from}` : ""}${target ? ` to ${target}` : ""}`;
    },
    details: (d) => {
      const cell = describeScheduleCell(d);
      return cell ? [{ label: "Shift", value: cell }] : [];
    },
  },
  "shift.corrected": {
    category: "schedule",
    severity: "update",
    headline: (d, ctx) => {
      const named = ctx.subject || d.personName() || ctx.targetLabel;
      const owner = named ? whose(d, ctx, "a team member", "a ") : "a ";
      return `Corrected ${owner}past day${onDate(ctx)}`;
    },
    // The day itself is drawn as Before and After; the typed reason, when
    // given, says why.
    details: (d) => {
      const reason = d.text("reason");
      return reason ? [{ label: "Reason", value: correctionReasonLabel(reason) }] : [];
    },
  },
  "open_shifts.added": {
    category: "schedule",
    severity: "create",
    headline: (d, ctx) => {
      const count = d.count("count");
      return `Added ${count === 1 ? "an open shift" : `${count} open shifts`}${onDate(ctx)}`;
    },
    details: (d) => openShiftRows(d),
  },
  "open_shifts.removed": {
    category: "schedule",
    severity: "delete",
    headline: (d, ctx) => {
      const count = d.count("count");
      return `Removed ${count === 1 ? "an open shift" : `${count} open shifts`}${onDate(ctx)}`;
    },
    details: (d) => openShiftRows(d),
  },
  "schedule.published": {
    category: "schedule",
    severity: "create",
    headline: (d, ctx) => {
      const start = d.isoDate("startDate");
      const end = d.isoDate("endDate");
      return start && end
        ? `Published the schedule for ${headlineRange(ctx, start, end)}`
        : "Published the schedule";
    },
    details: (d) => draftSummaryRows(d),
  },
  "schedule.imported": {
    category: "schedule",
    severity: "create",
    headline: (d, ctx) => {
      const start = d.isoDate("startDate");
      const end = d.isoDate("endDate");
      return start && end
        ? `Imported the previous schedule into ${headlineRange(ctx, start, end)}`
        : "Imported the previous schedule";
    },
    details: (d) => {
      const start = d.isoDate("sourceStartDate");
      const end = d.isoDate("sourceEndDate");
      return factRows([
        ["Copied from", start && end ? formatDateRange(start, end) : null],
        ["Shifts added", d.number("importedCount")?.toString()],
      ]);
    },
  },
  "schedule.drafts_discarded": {
    category: "schedule",
    severity: "delete",
    headline: (d, ctx) => {
      const start = d.isoDate("startDate");
      const end = d.isoDate("endDate");
      const span = start && end ? ` for ${headlineRange(ctx, start, end)}` : "";
      return d.text("scope") === "mine"
        ? `Discarded draft changes${span}`
        : `Discarded every editor's draft changes${span}`;
    },
    details: (d) => draftSummaryRows(d),
  },
  "schedule_note.upserted": {
    category: "schedule",
    severity: "update",
    headline: (d, ctx) => {
      const note = ctx.noteLabel?.note;
      const shift = ctx.noteLabel?.shift;
      const what = note ? `a ${note} note` : "a schedule note";
      const where = shift
        ? `${whose(d, ctx, "a team member", "the ")}${shift}`
        : `${whose(d, ctx, "a team member", "the ")}shift`;
      // Saved as published only when a removal nobody had seen was taken back.
      return d.text("status") === "published"
        ? `Kept ${what} on ${where}${onDate(ctx)}`
        : `Added ${what} to ${where}${onDate(ctx)}`;
    },
    details: (d, ctx) => noteRows(d, ctx),
  },
  "schedule_note.deleted": {
    category: "schedule",
    severity: "delete",
    headline: (d, ctx) => {
      const note = ctx.noteLabel?.note;
      return `Removed ${whose(d, ctx, "a team member", "the ")}${note ? `${note} note` : "schedule note"}${onDate(ctx)}`;
    },
    details: (d, ctx) => noteRows(d, ctx),
  },

  // ── Shift requests ─────────────────────────────────────────────────────────
  // Written by the request's own trigger (migration 175), named after the one
  // who asked: "Approved Maria Garcia's swap for Dec 15".
  "shift_request.created": {
    category: "requests",
    severity: "create",
    headline: (d, ctx) => {
      const date = requestDate(d, ctx);
      const target = d.text("target_name");
      switch (d.text("type")) {
        case "swap":
          return `Asked to swap shifts${target ? ` with ${target}` : ""}${date}`;
        case "calloff":
          return `Asked to call off a shift${date}`;
        default:
          if (d.bool("open_shift")) return `Asked to pick up an open shift${date}`;
          if (d.bool("cover") && target) return `Asked ${target} to cover a shift${date}`;
          return `Offered a shift for pickup${date}`;
      }
    },
    details: (d) => factRows([["Note", d.text("note")]]),
  },
  "shift_request.claimed": {
    category: "requests",
    severity: "update",
    headline: (d, ctx) => `Claimed ${whose(d, ctx, "a team member")}shift${requestDate(d, ctx)}`,
    details: () => [],
  },
  "shift_request.responded": {
    category: "requests",
    severity: "update",
    headline: (d, ctx) => {
      const accepted = d.bool("accept");
      const verb = accepted === null ? "Answered" : accepted ? "Accepted" : "Declined";
      return `${verb} ${requestSubject(d, ctx)}`;
    },
    details: (d) => factRows([["Note", d.text("note")]]),
  },
  "shift_request.resolved": {
    category: "requests",
    severity: "update",
    headline: (d, ctx) => {
      const approved = d.bool("approved");
      if (approved && d.bool("automatic")) {
        return tidyHeadline(`${requestSubject(d, ctx)} was approved automatically`);
      }
      if (approved === null) return `Decided ${requestSubject(d, ctx)}`;
      // A no to a claim leaves the shift offered (migration 177).
      if (!approved && d.bool("claim")) {
        const claimer = d.text("target_name");
        return `Declined ${claimer ? `${claimer}'s` : "a"} claim on ${whose(d, ctx, "a team member", "this person's ")}shift${requestDate(d, ctx)}`;
      }
      return `${approved ? "Approved" : "Declined"} ${requestSubject(d, ctx)}`;
    },
    details: (d) =>
      factRows([
        ["Note", d.text("note", "managerNote")],
        ["Reason", d.text("reason")],
      ]),
  },
  "shift_request.canceled": {
    category: "requests",
    severity: "delete",
    headline: (d, ctx) =>
      d.has("reason")
        ? tidyHeadline(`${requestSubject(d, ctx)} was canceled automatically`)
        : `Canceled ${requestSubject(d, ctx)}`,
    details: (d) => factRows([["Reason", d.text("reason")]]),
  },
  "shift_request.expired": {
    category: "requests",
    severity: "update",
    headline: (d, ctx) => tidyHeadline(`${requestSubject(d, ctx)} expired before it was decided`),
    details: () => [],
  },

  // ── Access & roles ─────────────────────────────────────────────────────────
  "role.changed": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => {
      const target = whose(d, ctx, "a team member");
      const to = d.label("toRole", "to_role", "newRole", "new_role");
      return to ? `Changed ${target}role to ${to}` : `Changed ${target}role`;
    },
    details: (d) => {
      const from = d.label("fromRole", "from_role");
      const to = d.label("toRole", "to_role", "newRole", "new_role");
      return fieldChange("Access role", from, to);
    },
  },
  "role.assigned": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => {
      const target = who(d, ctx, "a team member", "them");
      const role = d.label("role", "toRole", "to_role", "newRole", "new_role", "orgRole");
      return role ? `Gave ${target} the ${role} role` : `Assigned ${target} a role`;
    },
    details: (d) =>
      fieldChange(
        "Access role",
        null,
        d.label("role", "toRole", "to_role", "newRole", "new_role", "orgRole"),
      ),
  },
  "permissions.updated": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Changed what ${who(d, ctx, "a team member", "they")} can do`,
    details: (d) => {
      const permissions = d.record("permissions");
      if (!permissions) return [];
      const enabled: string[] = [];
      const disabled: string[] = [];
      for (const [key, value] of Object.entries(permissions)) {
        if (typeof value !== "boolean") continue;
        (value ? enabled : disabled).push(permissionLabel(key));
      }
      const rows: DetailItem[] = [];
      if (enabled.length) rows.push({ label: "Allowed", value: joinLabels(enabled) });
      if (disabled.length) rows.push({ label: "Not allowed", value: joinLabels(disabled) });
      return rows;
    },
  },
  "organization_access.updated": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Updated ${whose(d, ctx, "a team member")}access`,
    details: (d) => changeRows(d),
  },
  "membership.updated": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Updated ${whose(d, ctx, "a team member")}access`,
    details: (d) => changeRows(d),
  },
  "department_permissions.updated": {
    category: "access",
    severity: "warning",
    headline: () => "Changed what a department can do",
    details: (d) => changeRows(d),
  },
  "user.removed_from_org": {
    category: "access",
    severity: "delete",
    headline: (d, ctx) => `Removed ${who(d, ctx, "a team member")} from the organization`,
    details: () => [],
  },
  "user.deactivated": {
    category: "access",
    severity: "delete",
    headline: (d, ctx) => `Deactivated ${who(d, ctx, "an account")}`,
    details: () => [],
  },
  "user.reactivated": {
    category: "access",
    severity: "create",
    headline: (d, ctx) => `Reactivated ${who(d, ctx, "an account")}`,
    details: () => [],
  },
  "user.terminated": {
    category: "access",
    severity: "delete",
    headline: (d, ctx) => `Terminated ${who(d, ctx, "an account")} platform-wide`,
    details: (d) =>
      factRows([
        ["Reason", d.text("reason")],
        ["Sessions ended", d.number("sessionsEnded")?.toString()],
      ]),
  },
  "user.reinstated": {
    category: "access",
    severity: "create",
    headline: (d, ctx) => `Reinstated ${who(d, ctx, "an account")}`,
    details: () => [],
  },
  "user.force_logout": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Signed ${who(d, ctx, "a team member")} out of every device`,
    details: () => [],
  },
  "user.name_changed": {
    category: "access",
    severity: "update",
    headline: (d, ctx) => `Changed ${whose(d, ctx, "an account", "the ")}account name`,
    details: (d) => fieldChange("Name", d.text("previous"), d.text("next")),
  },
  "user.email_changed": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Changed ${whose(d, ctx, "an account", "the ")}sign-in email`,
    details: (d) => fieldChange("Sign-in email", d.text("previous", "from"), d.text("next", "to")),
  },
  "user.session_ended": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Signed ${who(d, ctx, "a team member")} out of one session`,
    details: () => [],
  },
  "user.device_forgotten": {
    category: "access",
    severity: "update",
    headline: (d, ctx) => `Forgot ${whose(d, ctx, "a team member", "a ")}known device`,
    details: () => [],
  },
  "user.push_device_disabled": {
    category: "access",
    severity: "update",
    headline: (d, ctx) =>
      `Turned off push notifications to ${whose(d, ctx, "a team member", "a ")}device`,
    details: () => [],
  },
  "user.calendar_feed_revoked": {
    category: "access",
    severity: "update",
    headline: (d, ctx) => `Revoked ${whose(d, ctx, "a team member", "a ")}calendar feed`,
    details: () => [],
  },
  "user.login_lock_cleared": {
    category: "access",
    severity: "update",
    headline: (d, ctx) => `Cleared ${whose(d, ctx, "an account", "the ")}sign-in lock`,
    details: () => [],
  },
  "user.mfa_reset": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Reset ${whose(d, ctx, "a team member")}two-factor sign-in`,
    details: (d) =>
      factRows([
        ["Methods removed", d.number("factorsRemoved")?.toString()],
        ["Reason", d.text("reason")],
      ]),
  },
  "user.marked_internal": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Marked ${who(d, ctx, "an account")} as internal`,
    details: (d) => [
      ...fieldChange("Account", "Client", "Internal"),
      ...factRows([["Reason", d.text("reason")]]),
    ],
  },
  "user.marked_client": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Made ${who(d, ctx, "an account")} a client account again`,
    details: (d) => [
      ...fieldChange("Account", "Internal", "Client"),
      ...factRows([["Reason", d.text("reason")]]),
    ],
  },
  "user.password_reset_sent": {
    category: "access",
    severity: "warning",
    headline: (d, ctx) => `Sent ${who(d, ctx, "a team member")} a password reset email`,
    details: () => [],
  },

  // ── Invitations ────────────────────────────────────────────────────────────
  "invitation.sent": {
    category: "invitations",
    severity: "create",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      const role = d.label("role", "roleToAssign");
      const suffix = role ? ` as ${role}` : "";
      return target ? `Invited ${target}${suffix}` : `Sent an invitation${suffix}`;
    },
    details: (d) => factRows([["Access role", d.label("role", "roleToAssign")]]),
  },
  "invitation.created": {
    category: "invitations",
    severity: "create",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      return target ? `Invited ${target}` : "Sent an invitation";
    },
    details: (d) => [
      ...factRows([["Access role", d.label("roleToAssign", "role")]]),
      ...(permissionChangeRows("Permissions", null, d.rawValue("adminPermissions")) ?? []),
      ...changeRows(d),
    ],
  },
  "invitation.updated": {
    category: "invitations",
    severity: "update",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      return target ? `Edited the invitation for ${target}` : "Edited an invitation";
    },
    details: (d) => changeRows(d),
  },
  "invitation.access_replaced": {
    category: "invitations",
    severity: "update",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      return target
        ? `Changed invitation access for ${target} and sent a replacement`
        : "Changed invitation access and sent a replacement";
    },
    details: (d) => changeRows(d),
  },
  "invitation.accepted": {
    category: "invitations",
    severity: "create",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      return target ? `${target} accepted their invitation` : "An invitation was accepted";
    },
    details: (d) => factRows([["Access role", d.label("role")]]),
  },
  "invitation.revoked": {
    category: "invitations",
    severity: "delete",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      return target ? `Canceled the invitation for ${target}` : "Canceled an invitation";
    },
    details: (d) =>
      factRows([["Management access removed", d.bool("managementAccessRemoved") ? "Yes" : null]]),
  },
  "invitation.resent": {
    category: "invitations",
    severity: "update",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      return target ? `Resent the invitation to ${target}` : "Resent an invitation";
    },
    details: (d) => factRows([["Access role", d.label("role")]]),
  },

  "invitation.access_denied": {
    category: "invitations",
    severity: "warning",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      const role = d.text("requestedRole");
      const tier = role === "super_admin" ? "super admin" : role;
      if (!tier) return "Was refused an invitation change";
      return target
        ? `Was refused ${tier} access for ${target}`
        : `Was refused ${tier} access on an invitation`;
    },
    details: (d) => [
      ...fieldChange("Access role", d.label("currentRole"), d.label("requestedRole")),
      ...factRows([["Why", "Only a Super Admin can give that access"]]),
    ],
  },

  "invitation.auto_revoked": {
    category: "invitations",
    severity: "warning",
    headline: (d) => {
      const email = d.text("invitation_email");
      return email
        ? `Withdrew the pending invitation for ${email} because the team member's email changed`
        : "Withdrew a pending invitation because the team member's email changed";
    },
    // The row carries the old and new email; the headline says what happened.
    details: () => [],
  },

  "invitation.expired": {
    category: "invitations",
    severity: "warning",
    headline: (d, ctx) => {
      const target = d.text("email") ?? ctx.targetEmail ?? ctx.targetLabel;
      return target ? `The invitation for ${target} expired` : "An invitation expired";
    },
    details: () => [],
  },

  // ── Setup: single records ──────────────────────────────────────────────────
  ...configRecordSpecs("focus_area", "schedule area"),
  ...configRecordSpecs("assignment", "schedule option"),
  ...configRecordSpecs("absence_type", "absence type"),
  ...configRecordSpecs("shift_category", "shift"),
  ...configRecordSpecs("job", "job"),
  ...configRecordSpecs("indicator_type", "schedule note"),

  // ── Setup: saved lists ─────────────────────────────────────────────────────
  "departments.saved": {
    category: "setup",
    severity: "update",
    headline: (d) => summarizeSaveCounts(d, "departments"),
    details: (d) => changeRows(d),
  },
  "department.restored": {
    category: "setup",
    severity: "create",
    headline: (d) => `Restored ${named(d, "department")}`,
    details: () => [],
  },
  "certifications.saved": {
    category: "setup",
    severity: "update",
    headline: (d) => summarizeSaveCounts(d, "certifications"),
    details: (d) => changeRows(d),
  },
  "certification.restored": {
    category: "setup",
    severity: "create",
    headline: (d) => `Restored ${named(d, "certification")}`,
    details: () => [],
  },
  "org_roles.saved": {
    category: "setup",
    severity: "update",
    headline: (d) => summarizeSaveCounts(d, "roles"),
    details: (d) => changeRows(d),
  },
  "org_role.restored": {
    category: "setup",
    severity: "create",
    headline: (d) => `Restored ${named(d, "role")}`,
    details: () => [],
  },
  "coverage_requirements.saved": {
    category: "setup",
    severity: "update",
    // `count` is how many rows were saved, one a day, never how many people.
    headline: (d) =>
      d.number("count") === 0 ? "Cleared a coverage requirement" : "Updated a coverage requirement",
    details: (d) => coverageRequirementRows(d),
  },
  "coverage_rule_config.saved": {
    category: "setup",
    severity: "update",
    headline: () => "Updated the coverage rules",
    details: (d) => changeRows(d),
  },

  // ── Recurring shifts ───────────────────────────────────────────────────────
  "recurring_shift.upserted": {
    category: "recurring",
    severity: "update",
    headline: (d) => {
      const changed = d.number("changed");
      if (changed === null) return "Saved a recurring shift";
      const cleared = d.number("cleared") ?? 0;
      const saved = changed - cleared;
      if (saved === 0) return `Removed ${pluralize(cleared, "recurring shift")}`;
      const savedText = `Saved ${pluralize(saved, "recurring shift")}`;
      return cleared === 0 ? savedText : `${savedText} and removed ${cleared}`;
    },
    details: (d) => {
      const cell = describeScheduleCell(d);
      return factRows([
        ["Day", weekdayName(d.number("dayOfWeek"))],
        ["Shift", cell],
        ["Starting", d.date("effectiveFrom")],
      ]);
    },
  },
  "recurring_shift.deleted": {
    category: "recurring",
    severity: "delete",
    headline: () => "Removed a recurring shift",
    details: (d) => factRows([["Day", weekdayName(d.number("dayOfWeek"))]]),
  },
  "recurring_schedule.applied": {
    category: "recurring",
    severity: "create",
    headline: () => "Applied the recurring schedule",
    details: (d) => {
      const start = d.isoDate("startDate");
      const end = d.isoDate("endDate");
      return factRows([
        ["Dates", start && end ? formatDateRange(start, end) : null],
        ["Shifts added", d.number("generatedCount")?.toString()],
      ]);
    },
  },
  "job_preference.saved": {
    category: "recurring",
    severity: "update",
    headline: (d) =>
      d.rawValue("cleared") === true ? "Cleared a job preference" : "Saved a job preference",
    details: (d) =>
      factRows([
        ["Preference", PREFERENCE_MODES[d.text("mode") ?? ""] ?? null],
        ["Jobs", d.number("jobs")?.toString()],
      ]),
  },
  "shift_preference.saved": {
    category: "recurring",
    severity: "update",
    headline: (d) =>
      d.rawValue("cleared") === true ? "Cleared a shift preference" : "Saved a shift preference",
    details: (d) =>
      factRows([
        ["Preference", PREFERENCE_MODES[d.text("mode") ?? ""] ?? null],
        ["Shifts", d.number("shifts")?.toString()],
      ]),
  },
  "shift_series.created": {
    category: "recurring",
    severity: "create",
    headline: (d) => {
      const occurrences = d.number("occurrences");
      const start = d.isoDate("startDate");
      const end = d.isoDate("endDate");
      const span = start && end ? ` for ${formatDateRange(start, end)}` : "";
      return occurrences === null
        ? `Created a repeating shift${span}`
        : `Created a repeating shift${span}: ${pluralize(occurrences, "shift")}`;
    },
    details: (d) => {
      const rows: DetailItem[] = [];
      const cell = describeScheduleCell(d);
      if (cell) rows.push({ label: "Shift", value: cell });
      const frequency = d.label("frequency");
      if (frequency) rows.push({ label: "Repeats", value: frequency });
      return rows;
    },
  },
  "shift_series.updated": {
    category: "recurring",
    severity: "update",
    headline: (d) =>
      d.record("input")
        ? "Changed shifts in a repeating series"
        : "Changed when a repeating shift repeats",
    details: (d) => {
      const removed = d.number("shiftsRemoved");
      return factRows([
        ["Changed to", describeScheduleCell(d)],
        ["From", d.date("fromDate", "startDate")],
        ["Through", d.date("toDate", "endDate")],
        ["Shifts removed", removed ? String(removed) : null],
      ]);
    },
  },
  "shift_series.archived": {
    category: "recurring",
    severity: "delete",
    headline: (d) => {
      const affected = d.number("shiftsAffected");
      return affected === null
        ? "Removed a repeating shift"
        : `Removed a repeating shift: ${pluralize(affected, "shift")} cleared`;
    },
    details: (d) => {
      const start = d.isoDate("fromDate");
      const end = d.isoDate("toDate");
      return factRows([
        ["Dates", start && end ? formatDateRange(start, end) : null],
        ["Shifts cleared", d.number("shiftsAffected")?.toString()],
      ]);
    },
  },

  // ── Organization ───────────────────────────────────────────────────────────
  "org.created": {
    category: "organization",
    severity: "create",
    headline: (d, ctx) => {
      const name = d.text("name") ?? ctx.orgName;
      return name ? `Created the organization ${name}` : "Created a new organization";
    },
    details: () => [],
  },
  "org.updated": {
    category: "organization",
    severity: "update",
    headline: (d) => settingsHeadline(d),
    details: (d) => settingRows(d),
    section: (d) => {
      const sections = settingSections(d);
      return sections.length === 1 ? `Settings › ${sections[0]}` : "Settings";
    },
  },
  "org.archived": {
    category: "organization",
    severity: "delete",
    headline: () => "Archived the organization",
    details: (d) =>
      factRows([
        ["Restorable until", "90 days after it was archived"],
        ["Subscription", billingLeftOpen(d)],
      ]),
  },
  "org.restored": {
    category: "organization",
    severity: "create",
    headline: () => "Restored the organization",
    details: () => [],
  },
  "org.exported": {
    category: "organization",
    severity: "warning",
    headline: () => "DubGrid support downloaded the organization's data",
    details: () => [],
  },
  "org.purged": {
    category: "organization",
    severity: "delete",
    headline: () => "Deleted the organization for good, 90 days after it was deleted",
    details: () => [],
  },
  "org.suspended": {
    category: "organization",
    severity: "delete",
    headline: (d) => {
      return "Suspended the organization";
    },
    details: (d) => factRows([["Reason", d.text("reason")]]),
  },
  "org.unsuspended": {
    category: "organization",
    severity: "create",
    headline: () => "Lifted the suspension on the organization",
    details: () => [],
  },
  "org.deleted": {
    category: "organization",
    severity: "delete",
    headline: (d, ctx) => {
      const name = d.text("name") ?? ctx.orgName;
      return name ? `Deleted the organization ${name}` : "Deleted the organization";
    },
    details: () => [],
  },
  // The delete route writes this spelling; older rows use "org.deleted".
  "organization.deleted": {
    category: "organization",
    severity: "delete",
    headline: (d, ctx) => {
      const name = d.text("name") ?? ctx.orgName;
      return name ? `Deleted the organization ${name}` : "Deleted the organization";
    },
    details: (d) => factRows([["Subscription", billingLeftOpen(d)]]),
  },
  "feature_flags.updated": {
    audience: "platform",
    category: "organization",
    severity: "warning",
    headline: () => "Changed which features are turned on",
    details: (d) => {
      const from = d.record("from") ?? {};
      const to = d.record("to") ?? {};
      const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])];
      return keys
        .filter((key) => from[key] !== to[key])
        .flatMap((key) =>
          fieldChange(titleCase(key), from[key] ? "On" : "Off", to[key] ? "On" : "Off"),
        );
    },
  },

  // ── Impersonation ──────────────────────────────────────────────────────────
  "impersonation.started": {
    audience: "platform",
    category: "impersonation",
    severity: "warning",
    headline: (d, ctx) => {
      const target = who(d, ctx, "a team member", "this person");
      return ctx.orgName
        ? `Started viewing ${ctx.orgName} as ${target}`
        : `Started viewing the app as ${target}`;
    },
    details: (d) => factRows([["Reason", d.text("justification")]]),
  },
  // Read-time rows for the Gridmaster person history (43e): one per session
  // from impersonation_sessions, carrying what the started and ended rows say.
  "impersonation.session": {
    audience: "platform",
    category: "impersonation",
    severity: "warning",
    headline: (d, ctx) => {
      const target = who(d, ctx, "this person", "this person");
      const minutes = d.number("durationMinutes");
      const length = minutes === null ? " (still going)" : ` for ${pluralize(minutes, "minute")}`;
      return `Viewed the app as ${target}${length}`;
    },
    details: (d) => factRows([["Reason", d.text("justification")]]),
  },
  "schedule.editor_session_ended": {
    category: "schedule",
    severity: "update",
    headline: (d, ctx) =>
      `Another editor ended ${whose(d, ctx, "this person")}schedule editing session`,
    details: () => [],
  },
  "impersonation.ended": {
    audience: "platform",
    category: "impersonation",
    severity: "update",
    headline: (d, ctx) =>
      ctx.orgName
        ? `Stopped viewing ${ctx.orgName} as another person`
        : "Stopped viewing the app as another person",
    details: (d) => factRows([["Ended", IMPERSONATION_END[d.text("reason") ?? ""] ?? null]]),
  },

  "impersonation.view_started": {
    audience: "platform",
    category: "impersonation",
    severity: "warning",
    headline: (d, ctx) => {
      const place = ctx.orgName ?? "an organization";
      return d.has("targetUserId")
        ? `Started a view-only session in ${place} as ${who(d, ctx, "a team member", "this person")}`
        : `Started a view-only session in ${place} as ${d.label("role") ?? "User"}`;
    },
    details: (d) => factRows([["Reason", d.text("reason")]]),
  },
  "impersonation.view_ended": {
    audience: "platform",
    category: "impersonation",
    severity: "update",
    headline: (_d, ctx) => `Ended the view-only session in ${ctx.orgName ?? "an organization"}`,
    details: () => [],
  },

  // What an organization reads for the two rows above (support-access.ts):
  // never written to the log, and never holding who looked or why.
  "support_access.viewed": {
    category: "dubgrid_access",
    severity: "update",
    headline: (d, ctx) => `Viewed your organization as ${visitedAs(d, ctx)}`,
    details: () => factRows([["Access", "View only"]]),
  },
  "support_access.account_used": {
    category: "dubgrid_access",
    severity: "warning",
    headline: (d, ctx) => `Used ${whose(d, ctx, "a member")}account`,
    details: () => factRows([["Access", "Can make changes"]]),
  },

  // ── Billing ────────────────────────────────────────────────────────────────
  "billing.subscription_created": {
    category: "billing",
    severity: "create",
    headline: () => "Started the subscription",
    details: (d) => subscriptionRows(d),
  },
  "billing.subscription_updated": {
    category: "billing",
    severity: "update",
    headline: () => "Updated the subscription",
    details: (d) => subscriptionRows(d),
  },
  "billing.subscription_cancel_scheduled": {
    category: "billing",
    severity: "warning",
    headline: () => "Scheduled the subscription to end",
    details: (d) => {
      const endsOn = d.text("cancel_at");
      return endsOn ? [{ label: "Ends on", value: formatShortDate(endsOn) }] : [];
    },
  },
  "billing.subscription_canceled": {
    category: "billing",
    severity: "delete",
    headline: () => "Canceled the subscription",
    details: () => [],
  },
  "billing.trial_extended": {
    audience: "platform",
    category: "billing",
    severity: "update",
    headline: () => "Extended the trial",
    details: (d) => trialEndRows(d),
  },
  "billing.trial_changed": {
    category: "billing",
    severity: "update",
    headline: () => "Changed the trial end date",
    details: (d) => trialEndRows(d),
  },
  "billing.payment_deadline_changed": {
    category: "billing",
    severity: "update",
    headline: () => "Gave more time to pay",
    details: (d) => {
      const before = d.text("previous_deadline");
      const after = d.text("deadline");
      return fieldChange(
        "Pay by",
        before ? formatShortDate(before) : null,
        after ? formatShortDate(after) : null,
      );
    },
  },
  "billing.trial_ended": {
    category: "billing",
    severity: "warning",
    headline: () => "Ended the trial early",
    details: (d) => trialEndRows(d),
  },
  "billing.trial_expired": {
    category: "billing",
    severity: "delete",
    headline: () => "Expired the trial",
    details: (d) => trialEndRows(d),
  },
  "billing.payment_failed": {
    category: "billing",
    severity: "delete",
    headline: () => "A payment didn't go through",
    details: (d) => amountRows(d, "amount_due"),
  },
  "billing.payment_succeeded": {
    category: "billing",
    severity: "create",
    headline: () => "A payment went through",
    details: (d) => amountRows(d, "amount_paid"),
  },
  "billing.payment_method_updated": {
    category: "billing",
    severity: "update",
    headline: (d) =>
      d.text("stripe_event_type") === "payment_method.detached"
        ? "Removed a payment method"
        : "Updated the payment method",
    details: (d) => {
      const type = d.text("payment_method_type");
      return type ? [{ label: "Payment method", value: titleCase(type) }] : [];
    },
  },
  "billing.billing_details_updated": {
    category: "billing",
    severity: "update",
    headline: () => "Updated the billing details",
    details: () => [],
  },
  "billing.portal_opened": {
    audience: "platform",
    category: "billing",
    severity: "update",
    headline: () => "Opened the billing portal",
    details: () => [],
  },
  "billing.seats_synced": {
    audience: "platform",
    category: "billing",
    severity: "update",
    headline: (d) => {
      const seats = d.number("seats", "quantity");
      return seats === null
        ? "Updated the billed seat count"
        : `Updated the billed seat count to ${pluralize(seats, "seat")}`;
    },
    details: () => [],
  },
  "billing.policy_updated": {
    audience: "platform",
    category: "billing",
    severity: "warning",
    headline: () => "Changed the platform billing policy",
    details: (d) => policyRows(d.rawValue("previous"), d.rawValue("next")),
  },
  "billing.policy_overridden": {
    audience: "platform",
    category: "billing",
    severity: "warning",
    headline: () => "Changed this organization's billing policy",
    details: (d) => {
      const changes = d.rawValue("changes");
      if (!changes || typeof changes !== "object") return [];
      return Object.entries(changes as Record<string, { from: unknown; to: unknown }>).flatMap(
        ([key, change]) =>
          fieldChange(
            POLICY_LABELS[key] ?? friendlyLabel(key),
            policyValue(change?.from),
            policyValue(change?.to),
          ),
      );
    },
  },
  "billing.platform_off": {
    audience: "platform",
    category: "billing",
    severity: "warning",
    headline: () => "Turned billing off for every organization",
    details: (d) => {
      const reason = d.text("reason");
      return reason ? [{ label: "Reason", value: reason }] : [];
    },
  },
  "billing.platform_on": {
    audience: "platform",
    category: "billing",
    severity: "warning",
    headline: () => "Turned billing back on for every organization",
    details: (d) => {
      const reason = d.text("reason");
      const extended = d.rawValue("trialsExtended");
      return [
        ...(reason ? [{ label: "Reason", value: reason }] : []),
        ...(typeof extended === "number"
          ? [{ label: "Trials given back the time off", value: String(extended) }]
          : []),
      ];
    },
  },
  "billing.paused": {
    audience: "platform",
    category: "billing",
    severity: "warning",
    headline: () => "Paused billing",
    details: (d) => {
      const reason = d.text("reason");
      return reason ? [{ label: "Reason", value: reason }] : [];
    },
  },
  "billing.resumed": {
    audience: "platform",
    category: "billing",
    severity: "update",
    headline: () => "Resumed billing",
    details: (d) => {
      const rows: DetailItem[] = [];
      const pausedAt = d.text("paused_at");
      if (pausedAt) rows.push({ label: "Paused since", value: formatShortDate(pausedAt) });
      return [...rows, ...trialEndRows(d)];
    },
  },
  "billing.grace_extended": {
    audience: "platform",
    category: "billing",
    severity: "warning",
    headline: () => "Extended the trial grace period",
    details: (d) => {
      const rows: DetailItem[] = [];
      const before = d.rawValue("previous_grace_days");
      const after = d.rawValue("grace_days");
      const reason = d.text("reason");
      if (typeof before === "number" && typeof after === "number") {
        rows.push(...fieldChange("Grace after the trial", policyValue(before), policyValue(after)));
      }
      if (reason) rows.push({ label: "Reason", value: reason });
      return rows;
    },
  },
  "billing.status_overridden": {
    audience: "platform",
    category: "billing",
    severity: "warning",
    headline: () => "Overrode the billing status",
    details: (d) => {
      const rows: DetailItem[] = [];
      const before = d.text("previous_status");
      const after = d.text("new_status");
      const reason = d.text("reason");
      rows.push(
        ...fieldChange(
          "Billing status",
          before ? formatBillingStatusLabel(before) : null,
          after ? formatBillingStatusLabel(after) : null,
        ),
      );
      if (reason) rows.push({ label: "Reason", value: reason });
      return rows;
    },
  },
  "billing.synced": {
    audience: "platform",
    category: "billing",
    severity: "update",
    headline: () => "Refreshed the billing details",
    details: () => [],
  },

  // ── Data & privacy ─────────────────────────────────────────────────────────
  "data.exported": {
    category: "data",
    severity: "warning",
    headline: (d) => {
      if (d.text("type") === "organization_archive") return "Downloaded the organization's data";
      const type = d.label("type");
      return type ? `Exported ${type.toLowerCase()} data` : "Exported data";
    },
    details: (d) => {
      const start = d.isoDate("startDate");
      const end = d.isoDate("endDate");
      return factRows([
        ["Dates", start && end ? formatDateRange(start, end) : null],
        ["Format", d.text("format")?.toUpperCase()],
      ]);
    },
  },
  "data.portability_exported": {
    category: "data",
    severity: "warning",
    headline: () => "Downloaded a copy of their personal data",
    details: () => [],
  },
  "audit.exported": {
    audience: "platform",
    category: "data",
    severity: "warning",
    headline: (d) => {
      const rows = d.number("rowCount");
      return rows === null
        ? "Exported the activity log"
        : `Exported the activity log: ${pluralize(rows, "record")}`;
    },
    // The `filters` blob is the raw query, not something a reader needs.
    details: () => [],
  },
  "account.deleted": {
    category: "data",
    severity: "delete",
    headline: (d, ctx) => `Deleted ${whose(d, ctx, "a team member", "the ")}account`,
    details: (d) =>
      factRows([
        ["Why", ACCOUNT_DELETION_REASONS[d.text("reason") ?? ""] ?? null],
        ["Explanation", d.text("explanation")],
      ]),
  },
  "gdpr.erased": {
    category: "data",
    severity: "delete",
    headline: (d, ctx) => `Erased ${whose(d, ctx, "a team member")}personal data`,
    details: () => [],
  },
  "gdpr.request_opened": {
    audience: "platform",
    category: "data",
    severity: "update",
    headline: (d, ctx) => `Recorded ${whose(d, ctx, "someone")}request for ${dataRequested(d)}`,
    details: (d) => factRows([["Due", d.date("dueOn")]]),
  },
  "gdpr.request_closed": {
    audience: "platform",
    category: "data",
    severity: "update",
    headline: (d, ctx) =>
      `${d.text("status") === "refused" ? "Turned down" : "Finished"} ${whose(d, ctx, "someone")}request for ${dataRequested(d)}`,
    details: (d) => factRows([["Explanation", d.text("explanation")]]),
  },
  "gdpr.copy_downloaded": {
    audience: "platform",
    category: "data",
    severity: "warning",
    headline: (d, ctx) => `Downloaded a copy of ${whose(d, ctx, "someone", "their ")}data`,
    details: () => [],
  },
  "legal_hold.started": {
    audience: "platform",
    category: "data",
    severity: "warning",
    headline: (d, ctx) => `Started a legal hold on ${holdSubject(d, ctx)}`,
    details: () => [],
  },
  "legal_hold.ended": {
    audience: "platform",
    category: "data",
    severity: "warning",
    headline: (d, ctx) => `Ended the legal hold on ${holdSubject(d, ctx)}`,
    details: () => [],
  },
  "legal_hold.downloaded": {
    audience: "platform",
    category: "data",
    severity: "warning",
    headline: (d, ctx) => `Downloaded the records on legal hold for ${holdSubject(d, ctx)}`,
    details: () => [],
  },
  "account.deletion_started": {
    audience: "platform",
    category: "data",
    severity: "delete",
    headline: () => "Started deleting their own account",
    details: () => [],
  },
  "gdpr.erasure_started": {
    audience: "platform",
    category: "data",
    severity: "delete",
    headline: () => "Started erasing their own personal data",
    details: () => [],
  },

  // ── Security (platform-only evidence) ──────────────────────────────────────
  "security.auth.login": {
    audience: "platform",
    category: "security",
    severity: "update",
    headline: (d) => securityHeadline(d, "Signed in", "Sign-in"),
    details: () => [],
  },
  "security.auth.recovery": {
    audience: "platform",
    category: "security",
    severity: "warning",
    headline: (d) =>
      securityHeadline(
        d,
        d.text("reason") === "accepted" ? "Asked for a password reset" : "Reset their password",
        "Password reset",
      ),
    details: () => [],
  },
  "security.auth.mfa": {
    audience: "platform",
    category: "security",
    severity: "warning",
    headline: (d) => {
      const reason = d.text("reason");
      if (reason === "factor_enrollment_started")
        return "Started setting up two-factor authentication";
      if (reason === "factor_enrollment_cancelled")
        return "Cancelled setting up two-factor authentication";
      if (reason === "factor_removed") return "Turned off two-factor authentication";
      if (reason === "reauthenticated") return "Confirmed their identity again";
      return securityHeadline(d, "Passed a two-factor check", "Two-factor check");
    },
    details: () => [],
  },
  // Written by the database whenever Auth stores a new password (074), so it
  // stands on its own rather than on what a client said (F-05).
  "security.auth.password": {
    audience: "platform",
    category: "security",
    severity: "warning",
    headline: () => "Changed their password",
    details: () => [],
  },
  "security.auth.session": {
    audience: "platform",
    category: "security",
    severity: "warning",
    headline: (d) => {
      const scope = d.text("scope");
      // The reason is the client's word; the change itself has its own row.
      if (d.text("reason") === "password_changed") {
        return "Signed out everywhere after a password change";
      }
      if (scope === "others") return "Signed out their other devices";
      if (scope === "global") return "Signed out everywhere";
      if (scope === "device") return "Signed out one of their devices";
      return "Signed out";
    },
    details: () => [],
  },

  // ── Platform (gridmaster) ──────────────────────────────────────────────────
  "gridmaster_account.promoted": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) => `Made ${who(d, ctx, "an account")} an Owner`,
    details: () => [],
  },
  "gridmaster_account.demoted": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) => `Removed Owner access from ${who(d, ctx, "an account", "this account")}`,
    details: () => [],
  },
  "gridmaster_account.deactivated": {
    audience: "platform",
    category: "platform",
    severity: "delete",
    headline: (d, ctx) => `Deactivated ${whose(d, ctx, "a teammate", "the ")}Owner account`,
    details: () => [],
  },
  "gridmaster_account.reactivated": {
    audience: "platform",
    category: "platform",
    severity: "create",
    headline: (d, ctx) => `Reactivated ${whose(d, ctx, "a teammate", "the ")}Owner account`,
    details: () => [],
  },
  "gridmaster_team.added": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) => {
      const role = d.text("toRole");
      return `Added ${who(d, ctx, "an account")} to the team${role ? ` as ${titleCase(role)}` : ""}`;
    },
    details: () => [],
  },
  "gridmaster_team.invited": {
    audience: "platform",
    category: "platform",
    severity: "update",
    headline: (d, ctx) => `Sent ${who(d, ctx, "a teammate")} another invitation to the team`,
    details: () => [],
  },
  "gridmaster_team.joined": {
    audience: "platform",
    category: "platform",
    severity: "create",
    headline: () => "Set a password and joined the team",
    details: () => [],
  },
  "gridmaster_team.role_changed": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) => `Changed ${whose(d, ctx, "a teammate", "the ")}team role`,
    details: (d) => {
      const before = d.text("fromRole");
      const after = d.text("toRole");
      return before && after ? fieldChange("Role", titleCase(before), titleCase(after)) : [];
    },
  },
  "gridmaster_team.deactivated": {
    audience: "platform",
    category: "platform",
    severity: "delete",
    headline: (d, ctx) => `Deactivated ${whose(d, ctx, "a teammate", "the ")}team account`,
    details: () => [],
  },
  "gridmaster_team.reactivated": {
    audience: "platform",
    category: "platform",
    severity: "create",
    headline: (d, ctx) => `Reactivated ${whose(d, ctx, "a teammate", "the ")}team account`,
    details: () => [],
  },
  "gridmaster_team.removed": {
    audience: "platform",
    category: "platform",
    severity: "delete",
    headline: (d, ctx) => `Removed ${who(d, ctx, "an account", "this account")} from the team`,
    details: () => [],
  },
  "gridmaster_team.limit_reached": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: () => "Reached the hourly limit for high-impact changes",
    details: () => [],
  },
  "gridmaster_succession.named": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) => `Named ${who(d, ctx, "a teammate")} as the successor`,
    details: () => [],
  },
  "gridmaster_succession.cleared": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) => `Removed ${who(d, ctx, "a teammate")} as the successor`,
    details: () => [],
  },
  "gridmaster_succession.requested": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: () => "Asked to become an Owner",
    details: () => [],
  },
  "gridmaster_succession.withdrawn": {
    audience: "platform",
    category: "platform",
    severity: "update",
    headline: () => "Withdrew their request to become an Owner",
    details: () => [],
  },
  "gridmaster_succession.refused": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) =>
      `Refused ${whose(d, ctx, "a teammate", "the ")}request to become an Owner`,
    details: () => [],
  },
  "gridmaster_succession.completed": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: () => "Became an Owner as the successor",
    details: () => [],
  },
  "platform_note.added": {
    audience: "platform",
    category: "platform",
    severity: "create",
    headline: (d, ctx) => `Added a private note on ${noteSubject(d, ctx)}`,
    details: () => [],
  },
  "platform_note.changed": {
    audience: "platform",
    category: "platform",
    severity: "update",
    headline: (d, ctx) => `Changed a private note on ${noteSubject(d, ctx)}`,
    details: () => [],
  },
  "platform_note.finished": {
    audience: "platform",
    category: "platform",
    severity: "update",
    headline: (d, ctx) => `Finished a follow-up on ${noteSubject(d, ctx)}`,
    details: () => [],
  },
  "platform_note.deleted": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d, ctx) => `Deleted a private note on ${noteSubject(d, ctx)}`,
    details: () => [],
  },
  "platform_message.sent": {
    audience: "platform",
    category: "platform",
    severity: "create",
    headline: (d) => {
      const organizations = d.list("organizations");
      if (organizations.length === 0) return "Sent a message to every organization";
      return organizations.length === 1
        ? `Sent a message to ${organizations[0]}`
        : `Sent a message to ${organizations.length} organizations`;
    },
    details: (d) =>
      factRows([
        ["Message", d.text("body")],
        ["Organizations", d.list("organizations").join(", ")],
        ["Who sees it", MESSAGE_AUDIENCES[d.text("audience") as MessageAudience] ?? null],
        ["Ends", d.date("endsAt")],
      ]),
  },
  "platform_message.stopped": {
    audience: "platform",
    category: "platform",
    severity: "update",
    headline: () => "Stopped showing a message to organizations",
    details: (d) => factRows([["Message", d.text("body")]]),
  },
  "platform_feature_flags.created": {
    audience: "platform",
    category: "platform",
    severity: "create",
    headline: (d) => {
      const key = d.text("key", "flagName");
      return key
        ? `Added the platform-wide control "${titleCase(key)}"`
        : "Added a platform-wide control";
    },
    details: () => [],
  },
  "platform_feature_flags.updated": {
    audience: "platform",
    category: "platform",
    severity: "warning",
    headline: (d) => {
      const key = d.text("key", "flagName");
      return key
        ? `Changed the platform-wide control "${titleCase(key)}"`
        : "Changed a platform-wide control";
    },
    details: (d) => {
      const before = d.bool("previousEnabled", "fromEnabled");
      const after = d.bool("enabled", "toEnabled");
      const moved = d.rawValue("deadlinesMoved");
      return [
        ...(before === null || after === null
          ? []
          : fieldChange("Turned on", before ? "Yes" : "No", after ? "Yes" : "No")),
        ...(typeof moved === "number"
          ? [{ label: "Organizations given more time to pay", value: String(moved) }]
          : []),
      ];
    },
  },
};

// ── Lookups ──────────────────────────────────────────────────────────────────

export function getAuditActionSpec(action: string): AuditActionSpec | null {
  return AUDIT_ACTIONS[action] ?? null;
}

/**
 * Copy for an action we have no spec for. Reachable only for rows written by a
 * version of the app newer than this client, or by a call site that skipped the
 * registry (which `audit-registry.test.ts` is there to prevent).
 */
export function describeUnknownAction(action: string): string {
  const [, verb] = action.split(".");
  const subject = titleCase(action.split(".")[0] ?? action);
  if (!verb) return `${subject} activity`;
  return `${titleCase(verb)}: ${subject.toLowerCase()}`;
}

export function getAuditCategory(action: string): AuditCategory | null {
  return getAuditActionSpec(action)?.category ?? null;
}

export function getAuditCategoryLabel(action: string): string {
  const category = getAuditCategory(action);
  return category ? AUDIT_CATEGORY_LABELS[category] : "Other";
}

export function getAuditSeverity(action: string): ActionSeverity {
  return getAuditActionSpec(action)?.severity ?? "update";
}

export function describeAuditAction(
  action: string,
  details: Record<string, unknown>,
  context: Partial<AuditContext> = {},
): string {
  const spec = getAuditActionSpec(action);
  if (!spec) return describeUnknownAction(action);
  return spec.headline(new AuditDetails(details), { ...EMPTY_CONTEXT, ...context });
}

// ── Category options, derived ────────────────────────────────────────────────

export interface AuditCategoryOption {
  value: string;
  label: string;
  /**
   * Action prefixes belonging to this category. The activity log pushes the
   * filter to the server when a category maps to exactly one prefix; deriving
   * these means a new action can never land in a category nothing filters on.
   */
  prefixes: string[];
}

function buildCategoryOptions(): AuditCategoryOption[] {
  const prefixesByCategory = new Map<AuditCategory, Set<string>>();

  for (const [action, spec] of Object.entries(AUDIT_ACTIONS)) {
    const prefix = `${action.split(".")[0]}.`;
    const existing = prefixesByCategory.get(spec.category);
    if (existing) existing.add(prefix);
    else prefixesByCategory.set(spec.category, new Set([prefix]));
  }

  const options: AuditCategoryOption[] = [{ value: "all", label: "All activity", prefixes: [] }];
  for (const [value, label] of Object.entries(AUDIT_CATEGORY_LABELS)) {
    options.push({
      value,
      label,
      prefixes: [...(prefixesByCategory.get(value as AuditCategory) ?? [])].sort(),
    });
  }
  return options;
}

export const AUDIT_CATEGORY_OPTIONS: AuditCategoryOption[] = buildCategoryOptions();

/**
 * The categories a view can actually return, so its filter never offers an
 * option that can only ever come back empty.
 */
export function getAuditCategoryOptions(
  categories: readonly AuditCategory[],
): AuditCategoryOption[] {
  const allowed = new Set<string>(categories);
  return AUDIT_CATEGORY_OPTIONS.filter(
    (option) => option.value === "all" || allowed.has(option.value),
  );
}

/**
 * A person's activity holds only what happened to them. The employee activity
 * route filters its query to these same categories, so importing this rather
 * than repeating the list keeps the filter and the data in step.
 */
export const PERSON_ACTIVITY_CATEGORIES: readonly AuditCategory[] = [
  "people",
  "access",
  "invitations",
];

/**
 * Everything an organization's log can hold. Platform rows (gridmaster
 * accounts, platform feature flags) are written without an org id, so they
 * never reach an org-scoped query. Impersonation does carry the org it entered,
 * so it stays.
 */
export const ORG_ACTIVITY_CATEGORIES: readonly AuditCategory[] = (
  Object.keys(AUDIT_CATEGORY_LABELS) as AuditCategory[]
).filter((category) => category !== "platform" && category !== "dubgrid_access");

/** Every category the Gridmaster logs can hold; DubGrid access is the organization's own wording. */
export const PLATFORM_ACTIVITY_CATEGORIES: readonly AuditCategory[] = (
  Object.keys(AUDIT_CATEGORY_LABELS) as AuditCategory[]
).filter((category) => category !== "dubgrid_access");

/**
 * Whether a row may be shown to an audience. An unregistered action has no
 * spec, so it is platform-only: the organization's log never shows copy the
 * registry did not write.
 */
export function isVisibleToAudience(action: string, audience: Audience): boolean {
  if (audience === "platform") return true;
  const spec = AUDIT_ACTIONS[action];
  return spec !== undefined && (spec.audience ?? "org") === "org";
}

/** Every action an organization's own admins may read, sorted for stable queries. */
export const ORG_AUDIENCE_ACTIONS: readonly string[] = Object.entries(AUDIT_ACTIONS)
  .filter(([, spec]) => (spec.audience ?? "org") === "org")
  .map(([action]) => action)
  .sort();

/** The categories with at least one org-visible action, in label order. */
export const ORG_AUDIENCE_CATEGORIES: readonly AuditCategory[] = (
  Object.keys(AUDIT_CATEGORY_LABELS) as AuditCategory[]
).filter((category) =>
  ORG_AUDIENCE_ACTIONS.some((action) => AUDIT_ACTIONS[action]?.category === category),
);

export function matchesAuditCategory(action: string, categoryValue: string): boolean {
  if (categoryValue === "all") return true;
  return getAuditCategory(action) === categoryValue;
}

// ── Resource types ───────────────────────────────────────────────────────────

const RESOURCE_TYPE_LABELS: Record<string, string> = {
  absence_type: "Absence type",
  assignment: "Schedule option",
  audit_log: "Activity log",
  billing: "Billing",
  certification: "Certification",
  coverage_requirement: "Coverage requirement",
  coverage_rule_config: "Coverage rules",
  data_export: "Data export",
  department: "Department",
  employee: "Team member",
  focus_area: "Schedule area",
  impersonation_session: "Viewing session",
  support_access: "DubGrid access",
  indicator_type: "Schedule note",
  invitation: "Invitation",
  job: "Job",
  org_role: "Role",
  organization: "Organization",
  organization_membership: "Organization access",
  permissions: "Permissions",
  recurring_shift: "Recurring shift",
  role: "Role",
  schedule: "Schedule",
  schedule_note: "Schedule note",
  shift: "Shift",
  shift_category: "Shift",
  shift_request: "Shift request",
  shift_series: "Repeating shift",
  user: "Account",
};

export function getResourceTypeLabel(resourceType: string): string {
  if (!resourceType) return "Record";
  return RESOURCE_TYPE_LABELS[resourceType] ?? titleCase(resourceType);
}

export const AUDIT_RESOURCE_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Every record type" },
  ...Object.entries(RESOURCE_TYPE_LABELS)
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label)),
];
