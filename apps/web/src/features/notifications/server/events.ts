import { orgDb } from "@/lib/db/org-db";
import {
  describeEmploymentStatus,
  orderFocusAreasByDepartment,
  resolveOrganizationLabel,
  managerNoteOf,
} from "@dubgrid/domain";
import { getServiceClient } from "@/lib/supabase-service";
import { isTransientDbError, withDeliveryRetries } from "@/lib/delivery-retry";
import { listPermissionChanges, summarizePermissionChanges } from "@/lib/permission-labels";
import { formatOrganizationRoleLabel } from "@/lib/client-facing";
import logger from "@/lib/logger";
import { TRIAL_GRACE_DAYS } from "@dubgrid/domain";
import {
  BILLING_POLICY_OVERRIDE_SELECT,
  evaluateOrgBillingAccess,
  getOrgBillingPolicy,
} from "@/lib/billing-policy";
import { fetchShiftChangeResolvers } from "@/lib/server/schedule-context";
import { requestEmailDetails, type RequestEmailFacts } from "./request-email";
import {
  approvalReasonSuffix,
  autoCanceledAlerts,
  autoCanceledReason,
  automaticApprovalAlert,
  expiredAlerts,
  targetDecisionIntro,
} from "./request-outcome";
import { chunkIds } from "./contact-eligibility";
import { sendNotification } from "./sender";
import type { NotificationType } from "@/types";
import type { NotificationEmailDetail } from "@/emails/NotificationEmail";
import { formatEmailDate, formatEmailDateTime, resolveEmailTimeZone } from "@/emails/email-time";

// Quotes a manager's own words only; a reason the database recorded is not theirs.
function managerNoteSuffix(adminNote: string | undefined): string {
  const note = managerNoteOf(adminNote);
  return note ? ` Manager's note: ${note}` : "";
}

/** Why a request came to a manager in an organization that doesn't require approval. */
type ApprovalReason = "work_limits" | "unpublished_changes";

export type NotificationEvent =
  | {
      action: "shift_request_created" | "shift_request_claimed";
      orgId: string;
      requestId: string;
      requestType: "pickup" | "swap" | "calloff";
      approvalReason?: ApprovalReason;
    }
  | {
      action: "shift_request_responded";
      orgId: string;
      requestId: string;
      requestType: "pickup" | "swap" | "calloff";
      accepted: boolean;
      approvalReason?: ApprovalReason;
    }
  | {
      action: "shift_request_cancelled";
      orgId: string;
      requestId: string;
      adminNote?: string;
    }
  | {
      action: "shift_request_resolved";
      orgId: string;
      requestId: string;
      requestType: "pickup" | "swap" | "calloff";
      approved: boolean;
      adminNote?: string;
      /**
       * Approved on the spot because an approver was party to the request, or
       * because the organization doesn't require approval. The actor may be
       * the other party rather than the approver.
       */
      autoApproved?: boolean;
      /**
       * The claimant's employee id as it stood before the resolve RPC ran.
       * Rejecting a claimed pickup clears target_emp_id on the row, so this
       * is the only way to still notify them once the RPC has run.
       */
      previousTargetEmpId?: string | null;
    }
  | {
      action: "role_changed";
      orgId: string;
      targetUserId: string;
      fromRole: string;
      toRole: string;
    }
  // ── Membership lifecycle ────────────────────────────────────────────────
  | {
      action: "invitation_created";
      orgId: string;
      invitationId: string;
      inviteeEmail: string;
    }
  | {
      action: "invitation_accepted";
      orgId: string;
      acceptedUserId: string;
      invitationId?: string | null;
    }
  | {
      action: "invitation_revoked";
      orgId: string;
      invitationId: string;
      inviteeEmail: string;
    }
  | {
      action: "invitation_resent";
      orgId: string;
      invitationId: string;
      inviteeEmail: string;
    }
  | {
      action: "membership_removed";
      orgId: string;
      removedUserId: string;
    }
  | {
      action: "member_deleted_account";
      orgId: string;
      /** Read before the deletion: nothing can look it up afterwards. */
      name: string;
      stillActiveStaff: boolean;
    }
  | {
      action: "admin_permissions_changed";
      orgId: string;
      targetUserId: string;
      before: Record<string, boolean> | null;
      after: Record<string, boolean> | null;
    }
  // ── Employee ────────────────────────────────────────────────────────────
  | {
      action: "employee_created";
      orgId: string;
      empId: string;
    }
  | {
      /** Several people added at once, told as one alert. */
      action: "employees_created";
      orgId: string;
      empIds: string[];
    }
  | {
      action: "employee_status_changed";
      orgId: string;
      empId: string;
      fromStatus: string;
      toStatus: string;
    }
  | {
      action: "employee_suspended";
      orgId: string;
      empId: string;
    }
  | {
      action: "employee_email_blocked";
      orgId: string;
      empId: string;
      signInEmail: string;
      /** The staff record already holding the address, when it could be found. */
      holderEmpId: string | null;
    }
  | {
      action: "employee_profile_changed";
      orgId: string;
      empId: string;
      fields: string[];
    }
  // ── Security (account-level) ────────────────────────────────────────────
  | {
      action: "security_new_device";
      orgId: string | null;
      targetUserId: string;
      /** The authenticated Supabase session this sign-in opened. */
      supabaseSessionId: string;
      platform: "web" | "ios" | "android";
      deviceLabel: string | null;
      ipAddress: string | null;
      browserName?: string | null;
      locationCity?: string | null;
      locationCountry?: string | null;
      /** ISO timestamp of the sign-in, stated explicitly in the alert. */
      occurredAt: string;
    }
  | {
      action: "security_mfa_changed";
      orgId: string | null;
      targetUserId: string;
      enabled: boolean;
    }
  | {
      action: "security_session_revoked";
      orgId: string | null;
      targetUserId: string;
      /** Who initiated the revocation. 'self' = user revoked from own settings; 'gridmaster' = platform admin force-logout. */
      initiatedBy: "self" | "gridmaster";
      deviceLabel?: string | null;
    }
  // ── Billing (super_admin-targeted) ──────────────────────────────────────
  | {
      action: "billing_payment_failed";
      orgId: string;
      /** Stripe invoice id — used as the idempotency key in metadata.stripeEventId. */
      stripeInvoiceId: string;
      amountDue?: number | null;
      currency?: string | null;
    }
  | {
      action: "billing_trial_ending_soon";
      orgId: string;
      trialEndsAt: string;
      /** Period bucket (e.g. '3d') used to dedupe repeated cron runs. */
      periodKey: string;
    }
  | {
      action: "billing_trial_expired";
      orgId: string;
      trialEndsAt: string;
    }
  | {
      action: "billing_access_locked";
      orgId: string;
      /** What ran out: the trial's grace, an overdue payment's, or an ended subscription's. */
      reason: "trial" | "payment" | "subscription";
      /** When access locked; dedupes repeated cron runs. */
      lockedAt: string;
    }
  | {
      action: "billing_payments_returned";
      orgId: string;
      /** What asks for the payment: a trial's end, an overdue one, or an ended subscription. */
      reason: "trial" | "payment" | "subscription";
      /** When the organization locks unless it pays. */
      deadline: string;
    }
  // ── Expiry sweepers (cron-driven) ───────────────────────────────────────
  | {
      action: "shift_request_expired";
      orgId: string;
      requestId: string;
      requestType: "pickup" | "swap" | "calloff";
    }
  | {
      action: "invitation_expired";
      orgId: string;
      invitationId: string;
      inviteeEmail: string;
    }
  // ── Membership change ───────────────────────────────────────────────────
  | {
      action: "member_dept_changed";
      orgId: string;
      targetUserId: string;
      addedDepartmentNames: string[];
      removedDepartmentNames: string[];
    };

/**
 * A read that decides who is told. It fails the alert rather than answering
 * nobody, so the failure is logged and a scheduled job can send it later.
 */
async function readForAlert<T>(
  query: () => PromiseLike<{ data: T; error?: { code?: string | null } | null }>,
): Promise<T> {
  const { data, error } = await withDeliveryRetries(
    async () => await query(),
    ({ value, error }) => error !== undefined || isTransientDbError(value?.error),
  );
  if (error) throw error;
  return data;
}

async function getAdminsWithPermission(orgId: string, permission: string): Promise<string[]> {
  const db = getServiceClient();

  const [superAdmins, admins] = await Promise.all([
    readForAlert(() =>
      orgDb(db, orgId)
        .query("organization_memberships", (rows) => rows.select("user_id"))
        .eq("org_role", "super_admin")
        .is("archived_at", null),
    ),
    readForAlert(() =>
      orgDb(db, orgId)
        .query("organization_memberships", (rows) => rows.select("user_id, admin_permissions"))
        .eq("org_role", "admin")
        .is("archived_at", null),
    ),
  ]);

  const ids = new Set<string>();
  for (const row of superAdmins ?? []) {
    ids.add(row.user_id);
  }
  for (const row of admins ?? []) {
    const perms = row.admin_permissions as Record<string, boolean> | null;
    if (perms?.[permission]) {
      ids.add(row.user_id);
    }
  }
  return [...ids];
}

async function getRequestInfo(
  orgId: string,
  requestId: string,
): Promise<{
  requesterUserId: string | null;
  requesterName: string;
  targetUserId: string | null;
  targetName: string;
  /** Someone is named on it, with or without an account. */
  hasTarget: boolean;
  requestType: "pickup" | "swap" | "calloff" | null;
  status: string | null;
  /** Set on the open pickup a call-off leaves; its requester is the absent person. */
  parentRequestId: string | null;
  requesterDate: string | null;
  requesterState: unknown;
  targetDate: string | null;
  targetState: unknown;
  absenceTypeId: number | null;
  expiresAt: string | null;
}> {
  const data = await readForAlert(() =>
    orgDb(getServiceClient(), orgId)
      .query("shift_requests", (rows) =>
        rows.select(
          `status,
       type,
       parent_request_id,
       requester_shift_date,
       requester_state,
       target_shift_date,
       target_state,
       absence_type_id,
       expires_at,
       requester:employees!shift_requests_requester_emp_id_fkey(user_id, first_name, last_name),
       target:employees!shift_requests_target_emp_id_fkey(user_id, first_name, last_name)`,
        ),
      )
      .eq("id", requestId)
      .maybeSingle(),
  );

  const requester = normalizeEmployeeRelation(data?.requester);
  const target = normalizeEmployeeRelation(data?.target);

  return {
    requesterUserId: requester?.user_id ?? null,
    requesterName: requester ? `${requester.first_name} ${requester.last_name}` : "An employee",
    targetUserId: target?.user_id ?? null,
    targetName: target ? `${target.first_name} ${target.last_name}` : "An employee",
    hasTarget: target != null,
    requestType:
      data?.type === "pickup" || data?.type === "swap" || data?.type === "calloff"
        ? data.type
        : null,
    status: (data?.status as string | null | undefined) ?? null,
    parentRequestId: (data?.parent_request_id as string | null | undefined) ?? null,
    requesterDate: (data?.requester_shift_date as string | null | undefined) ?? null,
    requesterState: data?.requester_state ?? null,
    targetDate: (data?.target_shift_date as string | null | undefined) ?? null,
    targetState: data?.target_state ?? null,
    absenceTypeId: (data?.absence_type_id as number | null | undefined) ?? null,
    expiresAt: (data?.expires_at as string | null | undefined) ?? null,
  };
}

type RequestInfo = Awaited<ReturnType<typeof getRequestInfo>>;

/** A pickup with nobody named goes straight to a manager only when it asks for an open shift. */
const VOLUNTEER_STATUSES = new Set(["pending_approval", "approved", "rejected"]);

/**
 * Everything a request's email shows. Never throws: without the organization's
 * names the email still gives the dates, and the alert still goes out.
 */
async function getRequestEmailFacts(
  orgId: string,
  info: RequestInfo,
  requestType: RequestEmailFacts["type"],
): Promise<RequestEmailFacts> {
  const [timeZone, resolvers] = await Promise.all([
    getOrgTimeZone(orgId),
    fetchShiftChangeResolvers(getServiceClient(), orgId).catch((error: unknown) => {
      logger.error({ error, orgId }, "Failed to read shift names for a request email");
      return null;
    }),
  ]);
  return {
    type: requestType,
    requesterName: info.requesterName,
    requesterUserId: info.requesterUserId,
    targetName: info.hasTarget ? info.targetName : null,
    targetUserId: info.targetUserId,
    openShift:
      requestType === "pickup" &&
      (info.parentRequestId != null ||
        (!info.hasTarget && info.status != null && VOLUNTEER_STATUSES.has(info.status))),
    requesterDate: info.requesterDate,
    requesterState: info.requesterState,
    targetDate: info.targetDate,
    targetState: info.targetState,
    absenceName:
      info.absenceTypeId != null
        ? (resolvers?.absenceType(info.absenceTypeId)?.name ?? null)
        : null,
    expiresAt: info.expiresAt,
    timeZone,
    resolvers,
  };
}

function normalizeEmployeeRelation(
  value: unknown,
): { user_id: string | null; first_name: string; last_name: string } | null {
  if (!value) return null;
  if (Array.isArray(value)) {
    return normalizeEmployeeRelation(value[0]);
  }
  if (typeof value !== "object") return null;

  const row = value as {
    user_id?: unknown;
    first_name?: unknown;
    last_name?: unknown;
  };
  if (typeof row.first_name !== "string" || typeof row.last_name !== "string") {
    return null;
  }

  return {
    user_id: typeof row.user_id === "string" ? row.user_id : null,
    first_name: row.first_name,
    last_name: row.last_name,
  };
}

function getShiftRequestTypeLabel(type: "pickup" | "swap" | "calloff"): string {
  if (type === "calloff") return "call-off";
  if (type === "swap") return "swap";
  return "pickup";
}

function capitalize(value: string): string {
  return value.length > 0 ? `${value.slice(0, 1).toUpperCase()}${value.slice(1)}` : value;
}

export const SUSPENDED_ALERT_BODY = "They can't sign in. Their shifts stay on the schedule.";

async function getOrgSuperAdmins(orgId: string): Promise<string[]> {
  const data = await readForAlert(() =>
    orgDb(getServiceClient(), orgId)
      .query("organization_memberships", (rows) => rows.select("user_id"))
      .eq("org_role", "super_admin")
      .is("archived_at", null),
  );
  return (data ?? []).map((row) => row.user_id as string).filter(Boolean);
}

async function getEmployeeUserId(orgId: string, empId: string): Promise<string | null> {
  const data = await readForAlert(() =>
    orgDb(getServiceClient(), orgId)
      .query("employees", (rows) => rows.select("user_id"))
      .eq("id", empId)
      .maybeSingle(),
  );
  return (data?.user_id as string | null) ?? null;
}

async function getEmployeeName(orgId: string, empId: string): Promise<string> {
  const { data } = await orgDb(getServiceClient(), orgId)
    .query("employees", (rows) => rows.select("first_name, last_name"))
    .eq("id", empId)
    .maybeSingle();
  if (!data) return "An employee";
  return `${data.first_name ?? ""} ${data.last_name ?? ""}`.trim() || "An employee";
}

async function getInvitation(
  orgId: string,
  invitationId: string,
): Promise<{
  invitedBy: string | null;
  email: string | null;
  orgId: string | null;
  roleToAssign: string | null;
  expiresAt: string | null;
} | null> {
  const { data } = await orgDb(getServiceClient(), orgId)
    .query("invitations", (rows) =>
      rows.select("invited_by, email, org_id, role_to_assign, expires_at"),
    )
    .eq("id", invitationId)
    .maybeSingle();
  if (!data) return null;
  return {
    invitedBy: (data.invited_by as string | null) ?? null,
    email: (data.email as string | null) ?? null,
    orgId: (data.org_id as string | null) ?? null,
    roleToAssign: (data.role_to_assign as string | null) ?? null,
    expiresAt: (data.expires_at as string | null) ?? null,
  };
}

/** Never throws: a failed lookup leaves the email with fewer facts, not undelivered. */
async function getEmployeeEmailDetails(
  orgId: string,
  empId: string,
): Promise<{
  contact: NotificationEmailDetail[];
  placement: NotificationEmailDetail[];
  awayUntil: string | null;
  suspendedUntil: string | null;
}> {
  const empty = { contact: [], placement: [], awayUntil: null, suspendedUntil: null };
  try {
    const db = getServiceClient();
    const [{ data: employee }, labels] = await Promise.all([
      orgDb(db, orgId)
        .query("employees", (rows) =>
          rows.select(
            "email, phone, employment_type, first_day, focus_area_ids, certification_id, away_until, suspended_until",
          ),
        )
        .eq("id", empId)
        .maybeSingle(),
      getOrgCopyLabels(orgId),
    ]);
    if (!employee) return empty;
    const focusAreaIds = (employee.focus_area_ids as number[] | null) ?? [];
    const [{ data: focusAreas }, { data: departments }, { data: certification }] =
      await Promise.all([
        focusAreaIds.length > 0
          ? orgDb(db, orgId)
              .query("focus_areas", (rows) => rows.select("name, department_id, sort_order"))
              .in("id", focusAreaIds)
          : Promise.resolve({
              data: [] as { name: string; department_id: number | null; sort_order: number }[],
            }),
        focusAreaIds.length > 0
          ? orgDb(db, orgId).query("departments", (rows) => rows.select("id, type, sort_order"))
          : Promise.resolve({ data: [] as { id: number; type: string; sort_order: number }[] }),
        employee.certification_id != null
          ? orgDb(db, orgId)
              .query("certifications", (rows) => rows.select("name"))
              .eq("id", employee.certification_id)
              .maybeSingle()
          : Promise.resolve({ data: null as { name: string } | null }),
      ]);
    const focusAreaNames = orderFocusAreasByDepartment(
      (focusAreas ?? []).map((row) => ({
        name: row.name as string,
        departmentId: row.department_id as number | null,
        sortOrder: row.sort_order as number,
      })),
      (departments ?? []).map((department) => ({
        id: department.id as number,
        type: department.type as string,
        sortOrder: department.sort_order as number,
      })),
    ).map((row) => row.name);
    const line = (label: string, value: unknown): NotificationEmailDetail[] =>
      typeof value === "string" && value.trim() ? [{ label, value: value.trim() }] : [];
    return {
      contact: [...line("Email", employee.email), ...line("Phone", employee.phone)],
      placement: [
        ...line("Employment", EMPLOYMENT_LABELS[employee.employment_type as string]),
        ...line(labels.focusAreaLabel, focusAreaNames.join(", ")),
        ...line(labels.certificationLabel, certification?.name),
        ...line(
          "First day",
          employee.first_day ? formatNotificationDate(employee.first_day as string) : null,
        ),
      ],
      awayUntil: (employee.away_until as string | null) ?? null,
      suspendedUntil: (employee.suspended_until as string | null) ?? null,
    };
  } catch (error) {
    logger.error({ error, orgId, empId }, "Failed to read staff details for an email");
    return empty;
  }
}

const EMPLOYMENT_LABELS: Record<string, string> = {
  full_time: "Full time",
  part_time: "Part time",
};

/** Never throws: the note's name is a nicety on an alert that must still go out. */
/** "$49.00", from Stripe's amount in the currency's smallest unit. */
function formatInvoiceAmount(amountDue: number, currency: string | null | undefined): string {
  const code = (currency ?? "usd").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(
      amountDue / 100,
    );
  } catch {
    return `${(amountDue / 100).toFixed(2)} ${code}`;
  }
}

/** When an overdue payment locks the organization. Null once unknown; never throws. */
async function getPaymentDeadline(orgId: string): Promise<string | null> {
  try {
    const db = getServiceClient();
    const { data } = await db
      .from("organizations")
      .select(
        `subscription_status, trial_ends_at, suspended_at, billing_paused_at, payment_grace_started_at, ${BILLING_POLICY_OVERRIDE_SELECT}`,
      )
      .eq("id", orgId)
      .maybeSingle();
    const access = await evaluateOrgBillingAccess(db, data as Record<string, unknown> | null);
    return access.paymentGraceEndsAt ?? null;
  } catch (error) {
    logger.error({ error, orgId }, "Failed to read the payment deadline for an email");
    return null;
  }
}

/**
 * The person who took the action, for alerts that would otherwise say "a
 * member" or use the passive voice. An alert that doesn't name who did
 * something forces the reader into the activity log to find out.
 */
async function getUserName(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const db = getServiceClient();
  const { data } = await db
    .from("profiles")
    .select("first_name, last_name")
    .eq("id", userId)
    .maybeSingle();
  if (!data) return null;
  const name = `${data.first_name ?? ""} ${data.last_name ?? ""}`.trim();
  return name || null;
}

/** Actor name with a neutral fallback, so copy always has a subject. */
async function getActorName(userId: string): Promise<string> {
  return (await getUserName(userId)) ?? "An administrator";
}

/**
 * "2026-05-04" → "May 4, 2026". Alerts show a raw date only because nothing
 * formatted it; the reader shouldn't have to parse an ISO string.
 */
function formatNotificationDate(value: string): string {
  const date = new Date(value.includes("T") ? value : `${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** Never throws: a failed lookup must not cost a security or billing alert its delivery. */
async function getOrgTimeZone(orgId: string): Promise<string> {
  try {
    const db = getServiceClient();
    const { data } = await db
      .from("organizations")
      .select("timezone")
      .eq("id", orgId)
      .maybeSingle();
    return resolveEmailTimeZone(data?.timezone as string | null | undefined);
  } catch (error) {
    logger.error({ error, orgId }, "Failed to read organization time zone; using UTC");
    return "UTC";
  }
}

/** The org's time zone and its effective trial grace period, for trial alerts. */
async function getOrgTrialContext(
  orgId: string,
): Promise<{ timeZone: string; trialGraceDays: number }> {
  const db = getServiceClient();
  const { data } = await db
    .from("organizations")
    .select(`timezone, ${BILLING_POLICY_OVERRIDE_SELECT}`)
    .eq("id", orgId)
    .maybeSingle();
  const row = (data ?? null) as Record<string, unknown> | null;
  const { values } = await getOrgBillingPolicy(db, row);
  return {
    timeZone: resolveEmailTimeZone(row?.timezone as string | null | undefined),
    trialGraceDays: values.trialGraceDays,
  };
}

async function getOrgName(orgId: string): Promise<string> {
  const db = getServiceClient();
  const { data } = await db.from("organizations").select("name").eq("id", orgId).maybeSingle();
  return (data?.name as string | null) ?? "your organization";
}

type OrgCopyLabels = {
  focusAreaLabel: string;
  certificationLabel: string;
  roleLabel: string;
};

async function getOrgCopyLabels(orgId: string): Promise<OrgCopyLabels> {
  const db = getServiceClient();
  const { data } = await db
    .from("organizations")
    .select("focus_area_label, certification_label, role_label")
    .eq("id", orgId)
    .maybeSingle();
  return {
    focusAreaLabel: resolveOrganizationLabel("focusArea", data?.focus_area_label as string | null),
    certificationLabel: resolveOrganizationLabel(
      "certification",
      data?.certification_label as string | null,
    ),
    roleLabel: resolveOrganizationLabel("role", data?.role_label as string | null),
  };
}

function titleCaseWords(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function friendlyProfileFieldLabel(key: string, labels: OrgCopyLabels): string {
  switch (key) {
    case "firstName":
      return "first name";
    case "lastName":
      return "last name";
    case "email":
      return "email";
    case "phone":
      return "phone number";
    case "contactNotes":
      return "contact notes";
    case "employmentType":
      return "employment type";
    case "certification":
      return labels.certificationLabel.toLowerCase();
    case "seniority":
      return "seniority";
    case "roles":
      return labels.roleLabel.toLowerCase();
    case "focusAreas":
      return labels.focusAreaLabel.toLowerCase();
    case "departments":
      return "departments";
    case "departmentAdmin":
      return "department admin assignments";
    default:
      return titleCaseWords(key).toLowerCase();
  }
}

function joinWithAnd(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

const MAX_LISTED_NAMES = 3;

/** Names at most three; a longer list counts the rest, so one alert stays one line. */
function joinBriefly(items: string[]): string {
  if (items.length <= MAX_LISTED_NAMES) return joinWithAnd(items);
  const more = items.length - MAX_LISTED_NAMES;
  return `${items.slice(0, MAX_LISTED_NAMES).join(", ")}, and ${more} more`;
}

function capitalizeFirst(value: string): string {
  return value.length > 0 ? `${value.charAt(0).toUpperCase()}${value.slice(1)}` : value;
}

const OWN_PROFILE = { label: "Open profile", href: "/profile" };

const INVITE_AGAIN = "Send a new invitation from People if they still need access.";

function invitationEmailDetails(
  invitation: Awaited<ReturnType<typeof getInvitation>>,
): NotificationEmailDetail[] {
  return [
    ...(invitation?.email ? [{ label: "Email", value: invitation.email }] : []),
    ...(invitation?.roleToAssign
      ? [{ label: "Role", value: formatOrganizationRoleLabel(invitation.roleToAssign) }]
      : []),
  ];
}

async function notifyShiftRequestApprovers(input: {
  actorUserId: string;
  orgId: string;
  requestId: string;
  requestType: "pickup" | "swap" | "calloff";
  title: string;
  message: string;
  /** The alert and email as the requester reads them, when they can approve too. */
  requesterIntro?: string;
  /** Someone's own request is not theirs to decide; the open shift a call-off left is. */
  requesterDecides: boolean;
  facts: RequestEmailFacts;
}) {
  const adminIds = await getAdminsWithPermission(input.orgId, "canApproveShiftRequests");

  await Promise.all(
    adminIds
      .filter(
        (id) =>
          id !== input.actorUserId &&
          (input.requesterDecides || id !== input.facts.requesterUserId),
      )
      .map((adminId) =>
        sendNotification(
          adminId,
          input.orgId,
          "shift_request_new" as NotificationType,
          input.title,
          (adminId === input.facts.requesterUserId && input.requesterIntro) || input.message,
          {
            requestId: input.requestId,
            requestType: input.requestType,
            action: "approve_request",
            tab: "approval",
          },
          {
            email: {
              intro: adminId === input.facts.requesterUserId ? input.requesterIntro : undefined,
              details: requestEmailDetails(input.facts, {
                viewer: "approver",
                readerUserId: adminId,
                waiting: true,
              }),
              closing: "Go to the app to approve or decline it.",
            },
          },
        ),
      ),
  );
}

/**
 * Tells everyone who approves requests that one went on the schedule without
 * them. The people on it already have an alert of their own.
 */
async function notifyApproversOfAutomaticApproval(input: {
  actorUserId: string;
  orgId: string;
  requestId: string;
  requestType: "pickup" | "swap" | "calloff";
  requestInfo: RequestInfo;
  facts: RequestEmailFacts;
}): Promise<void> {
  const { requestInfo, requestType } = input;
  const alert = automaticApprovalAlert({
    ...requestInfo,
    requestType,
    targetName: requestInfo.hasTarget ? requestInfo.targetName : null,
  });
  const told = new Set([input.actorUserId, requestInfo.requesterUserId, requestInfo.targetUserId]);
  const approverIds = await getAdminsWithPermission(input.orgId, "canApproveShiftRequests");
  await Promise.all(
    approverIds
      .filter((id) => !told.has(id))
      .map((approverId) =>
        sendNotification(
          approverId,
          input.orgId,
          "shift_request_approved",
          alert.title,
          alert.message,
          {
            requestId: input.requestId,
            requestType,
            approved: true,
            action: "view_request",
          },
          {
            email: {
              details: requestEmailDetails(input.facts, {
                viewer: "approver",
                readerUserId: approverId,
              }),
            },
          },
        ),
      ),
  );
}

/**
 * Tells the people whose requests an approval canceled. The database closes
 * them in the approval's own transaction, so they share its answered time.
 */
async function notifyAutoCanceledRequests(
  actorUserId: string,
  orgId: string,
  approvedRequestId: string,
): Promise<void> {
  const requestRows = () => orgDb(getServiceClient(), orgId);
  const { data: approved } = await requestRows()
    .query("shift_requests", (rows) => rows.select("resolved_at"))
    .eq("id", approvedRequestId)
    .maybeSingle();
  if (!approved?.resolved_at) return;
  const { data: canceled, error } = await requestRows()
    .query("shift_requests", (rows) => rows.select("id, admin_note"))
    .eq("status", "cancelled")
    .eq("resolved_at", approved.resolved_at);
  if (error) {
    logger.error({ error, orgId }, "Failed to read the requests an approval canceled");
    return;
  }

  for (const row of canceled ?? []) {
    const reason = autoCanceledReason((row.admin_note as string | null) ?? null);
    if (!reason) continue;
    const requestId = row.id as string;
    const info = await getRequestInfo(orgId, requestId);
    const requestType = info.requestType ?? "pickup";
    const alerts = autoCanceledAlerts({ ...info, requestType }, reason);
    const facts = await getRequestEmailFacts(orgId, info, requestType);
    const metadata = { requestId, requestType, action: "view_request", tab: "mine" } as const;
    const { requesterUserId, targetUserId } = info;
    // Whoever called off never asked for the open shift it left.
    if (requesterUserId && requesterUserId !== actorUserId && info.parentRequestId == null) {
      await sendNotification(
        requesterUserId,
        orgId,
        "shift_request_rejected",
        alerts.requester.title,
        alerts.requester.message,
        metadata,
        { email: { details: requestEmailDetails(facts, { viewer: "requester" }) } },
      );
    }
    if (targetUserId && targetUserId !== requesterUserId && targetUserId !== actorUserId) {
      await sendNotification(
        targetUserId,
        orgId,
        "shift_request_rejected",
        alerts.target.title,
        alerts.target.message,
        metadata,
        { email: { details: requestEmailDetails(facts, { viewer: "target" }) } },
      );
    }
  }
}

export type NotificationDispatchResult = { success: true } | { success: false; error: string };

/**
 * Dispatches a notification event and returns a structured result. Errors
 * are caught and surfaced as `{ success: false }` so callers can decide
 * whether to fail their HTTP response. Previously this swallowed errors
 * unconditionally and the caller had no signal of failure.
 */
export async function dispatchNotificationEvent(
  actorUserId: string,
  event: NotificationEvent,
): Promise<NotificationDispatchResult> {
  try {
    await dispatchNotificationEventInternal(actorUserId, event);
    return { success: true };
  } catch (error) {
    logger.error(
      { error, action: event.action, orgId: event.orgId },
      "Failed to dispatch notification event",
    );
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function dispatchNotificationEventInternal(
  actorUserId: string,
  event: NotificationEvent,
): Promise<void> {
  switch (event.action) {
    case "shift_request_created": {
      const requestInfo = await getRequestInfo(event.orgId, event.requestId);
      const requestType = requestInfo.requestType ?? event.requestType;
      const typeLabel = getShiftRequestTypeLabel(requestType);
      const facts = await getRequestEmailFacts(event.orgId, requestInfo, requestType);

      if (
        requestInfo.status === "open" &&
        requestInfo.targetUserId &&
        requestInfo.targetUserId !== actorUserId
      ) {
        await sendNotification(
          requestInfo.targetUserId,
          event.orgId,
          "shift_request_new" as NotificationType,
          `${capitalize(typeLabel)} request for you`,
          `${requestInfo.requesterName} sent you a ${typeLabel} request.`,
          {
            requestId: event.requestId,
            requestType,
            action: "respond_to_request",
            tab: "mine",
          },
          {
            email: {
              details: requestEmailDetails(facts, { viewer: "target", waiting: true }),
              closing: "Go to the app to accept or decline it.",
            },
          },
        );
        return;
      }

      if (requestInfo.status === "pending_approval") {
        await notifyShiftRequestApprovers({
          actorUserId,
          orgId: event.orgId,
          requestId: event.requestId,
          requestType,
          title: `${capitalize(typeLabel)} request to approve`,
          message: `${requestInfo.requesterName} sent a ${typeLabel} request.${approvalReasonSuffix(event.approvalReason)}`,
          requesterDecides: false,
          facts,
        });
      }
      return;
    }

    case "shift_request_claimed": {
      const requestInfo = await getRequestInfo(event.orgId, event.requestId);
      const { requesterName, targetName, status } = requestInfo;
      // Settled on the spot by an approver party: nothing waits on the queue.
      if (status !== "pending_approval") return;
      await notifyShiftRequestApprovers({
        actorUserId,
        orgId: event.orgId,
        requestId: event.requestId,
        requestType: "pickup",
        title: "Pickup request to approve",
        message: `${targetName} offered to pick up ${requesterName}'s shift.${approvalReasonSuffix(event.approvalReason)}`,
        requesterIntro: `${targetName} offered to pick up the shift you called off.`,
        requesterDecides: requestInfo.parentRequestId != null,
        facts: await getRequestEmailFacts(event.orgId, requestInfo, "pickup"),
      });
      return;
    }

    case "shift_request_responded": {
      const requestInfo = await getRequestInfo(event.orgId, event.requestId);
      const requestType = requestInfo.requestType ?? event.requestType;
      const typeLabel = getShiftRequestTypeLabel(requestType);
      const facts = await getRequestEmailFacts(event.orgId, requestInfo, requestType);

      if (event.accepted) {
        if (requestInfo.status !== "pending_approval") return;
        await notifyShiftRequestApprovers({
          actorUserId,
          orgId: event.orgId,
          requestId: event.requestId,
          requestType,
          title: `${capitalize(typeLabel)} request to approve`,
          message: `${requestInfo.targetName} accepted ${requestInfo.requesterName}'s ${typeLabel} request.${approvalReasonSuffix(event.approvalReason)}`,
          requesterDecides: false,
          facts,
        });
        return;
      }

      if (requestInfo.requesterUserId && requestInfo.requesterUserId !== actorUserId) {
        await sendNotification(
          requestInfo.requesterUserId,
          event.orgId,
          "shift_request_rejected" as NotificationType,
          "Request declined",
          `${requestInfo.targetName} declined your ${typeLabel} request.`,
          {
            requestId: event.requestId,
            requestType,
            approved: false,
            action: "view_request",
            tab: "mine",
          },
          { email: { details: requestEmailDetails(facts, { viewer: "requester" }) } },
        );
      }
      return;
    }

    // Withdrawing a request tells whoever did not do the withdrawing: the
    // requester when a manager cancelled over their head, and the person it
    // was aimed at, whose answer is no longer wanted. The note rides along.
    case "shift_request_cancelled": {
      const requestInfo = await getRequestInfo(event.orgId, event.requestId);
      const typeLabel = getShiftRequestTypeLabel(requestInfo.requestType ?? "swap");
      const noteText = managerNoteSuffix(event.adminNote);
      const facts = await getRequestEmailFacts(
        event.orgId,
        requestInfo,
        requestInfo.requestType ?? "swap",
      );
      const note = managerNoteOf(event.adminNote) ?? undefined;
      const metadata = {
        requestId: event.requestId,
        requestType: requestInfo.requestType ?? "swap",
        action: "view_request",
        tab: "mine",
      } as const;
      const { requesterUserId, targetUserId } = requestInfo;
      if (requesterUserId && requesterUserId !== actorUserId) {
        await sendNotification(
          requesterUserId,
          event.orgId,
          "shift_request_rejected",
          "Request canceled",
          `A manager canceled your ${typeLabel} request.${noteText}`,
          metadata,
          {
            email: {
              intro: `A manager canceled your ${typeLabel} request.`,
              details: requestEmailDetails(facts, { viewer: "requester", note }),
            },
          },
        );
      }
      if (targetUserId && targetUserId !== requesterUserId && targetUserId !== actorUserId) {
        await sendNotification(
          targetUserId,
          event.orgId,
          "shift_request_rejected",
          `${capitalize(typeLabel)} canceled`,
          `${requestInfo.requesterName}'s ${typeLabel} request was canceled.${noteText}`,
          metadata,
          {
            email: {
              intro: `${requestInfo.requesterName}'s ${typeLabel} request was canceled.`,
              details: requestEmailDetails(facts, { viewer: "target", note }),
            },
          },
        );
      }
      return;
    }

    case "shift_request_resolved": {
      const requestInfo = await getRequestInfo(event.orgId, event.requestId);
      const requestType = requestInfo.requestType ?? event.requestType;
      const typeLabel = getShiftRequestTypeLabel(requestType);
      const { requesterUserId } = requestInfo;
      const isCalloffShift = requestInfo.parentRequestId != null;
      // A declined claim puts the shift back up for the next person.
      const reopened = !event.approved && requestInfo.status === "open";
      const facts = await getRequestEmailFacts(event.orgId, requestInfo, requestType);
      const note = managerNoteOf(event.adminNote) ?? undefined;
      // Whoever called off hears only that someone took the shift they left.
      if (
        requesterUserId &&
        requesterUserId !== actorUserId &&
        !(isCalloffShift && !event.approved)
      ) {
        const status = event.approved ? "approved" : "declined";
        const type: NotificationType = event.approved
          ? "shift_request_approved"
          : "shift_request_rejected";
        const noteText = isCalloffShift ? "" : managerNoteSuffix(event.adminNote);
        // An auto-approved request reaches its requester only when the
        // other party's acceptance settled it, so say that rather than
        // quoting the requester their own name from the note.
        const intro = isCalloffShift
          ? `${requestInfo.targetName} picked up the shift you called off.`
          : event.autoApproved
            ? `${requestInfo.targetName} accepted your ${typeLabel} request. It's approved and on the schedule.`
            : event.approved
              ? "The schedule now shows the change."
              : reopened
                ? "A manager declined the claim on your shift. It's open for pickup again."
                : "Your schedule stays as it was.";
        const message = event.autoApproved ? intro : `${intro}${noteText}`;

        await sendNotification(
          requesterUserId,
          event.orgId,
          type,
          isCalloffShift
            ? "Your shift was picked up"
            : reopened
              ? "Claim on your shift declined"
              : `${capitalize(typeLabel)} request ${status}`,
          message,
          {
            requestId: event.requestId,
            requestType,
            approved: event.approved,
            action: "view_request",
            tab: "mine",
          },
          {
            email: {
              intro,
              details: requestEmailDetails(facts, {
                viewer: "requester",
                note: event.autoApproved || isCalloffShift ? undefined : note,
              }),
            },
          },
        );
      }

      // The other party is affected just as directly as the requester: a swap
      // partner's schedule changes on approval and their agreed swap falls
      // through on rejection, and an approved pickup's claimant now holds the
      // shift. They already hear about the earlier "awaiting approval" step,
      // so silence at the final one was a gap, not a boundary (build plan 34).
      const { targetUserId } = requestInfo;
      if (targetUserId && targetUserId !== requesterUserId && targetUserId !== actorUserId) {
        const status = event.approved ? "approved" : "declined";
        const noteText = managerNoteSuffix(event.adminNote);
        const intro = targetDecisionIntro({ ...requestInfo, requestType }, event.approved);
        await sendNotification(
          targetUserId,
          event.orgId,
          event.approved
            ? "shift_request_approved"
            : ("shift_request_rejected" as NotificationType),
          `${capitalize(typeLabel)} ${status}`,
          `${intro}${noteText}`,
          {
            requestId: event.requestId,
            requestType,
            approved: event.approved,
            action: "view_request",
            tab: "mine",
          },
          { email: { intro, details: requestEmailDetails(facts, { viewer: "target", note }) } },
        );
      }

      // Rejecting a claimed pickup reopens it and clears target_emp_id, so
      // requestInfo's target is already gone by the time this runs. The
      // requester notification above tells the original poster nothing
      // changed for them; this tells the claimant their claim was declined.
      if (!event.approved && !requestInfo.targetUserId && event.previousTargetEmpId) {
        const claimantUserId = await getEmployeeUserId(event.orgId, event.previousTargetEmpId);
        if (claimantUserId && claimantUserId !== actorUserId) {
          const noteText = managerNoteSuffix(event.adminNote);
          await sendNotification(
            claimantUserId,
            event.orgId,
            "shift_request_rejected" as NotificationType,
            "Claim declined",
            `The shift is open again.${noteText}`,
            {
              requestId: event.requestId,
              requestType,
              approved: false,
              action: "view_request",
              tab: "mine",
            },
            {
              email: {
                intro: "Your claim was declined. The shift is open again.",
                details: requestEmailDetails(facts, { viewer: "target", note }),
              },
            },
          );
        }
      }
      if (event.approved && event.autoApproved) {
        await notifyApproversOfAutomaticApproval({
          actorUserId,
          orgId: event.orgId,
          requestId: event.requestId,
          requestType,
          requestInfo,
          facts,
        });
      }
      if (event.approved) {
        await notifyAutoCanceledRequests(actorUserId, event.orgId, event.requestId);
      }
      return;
    }

    case "role_changed": {
      if (event.targetUserId !== actorUserId) {
        await sendNotification(
          event.targetUserId,
          event.orgId,
          "system" as NotificationType,
          "Your role changed",
          `${await getActorName(actorUserId)} changed your role from ${formatOrganizationRoleLabel(
            event.fromRole,
          )} to ${formatOrganizationRoleLabel(event.toRole)}.`,
          {
            fromRole: event.fromRole,
            toRole: event.toRole,
          },
          {
            email: {
              intro: `${await getActorName(actorUserId)} changed your role.`,
              details: [
                { label: "Before", value: formatOrganizationRoleLabel(event.fromRole) },
                { label: "After", value: formatOrganizationRoleLabel(event.toRole) },
              ],
            },
          },
        );
      }
      return;
    }

    // ── Membership lifecycle ────────────────────────────────────────────

    case "invitation_created": {
      // The send_invitation RPC already triggers an email to the invitee.
      // We skip in-app notification because the invitee typically has no
      // user account yet. If one exists, the email is still the canonical
      // delivery channel.
      return;
    }

    case "invitation_accepted": {
      const orgName = await getOrgName(event.orgId);
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const invitation = event.invitationId
        ? await getInvitation(event.orgId, event.invitationId)
        : null;
      const inviter = invitation?.invitedBy ?? null;
      // Name the person and the role they came in on — "a new member joined"
      // sends the reader to the activity log to find out who and as what.
      const joinerName =
        (await getUserName(event.acceptedUserId)) ?? invitation?.email ?? "Someone";
      const joinedAs = invitation?.roleToAssign
        ? ` as ${formatOrganizationRoleLabel(invitation.roleToAssign)}`
        : "";
      const inviteDetails = invitationEmailDetails(invitation);
      const recipients = new Set<string>(superAdmins);
      if (inviter) recipients.add(inviter);
      recipients.delete(actorUserId);
      await Promise.all(
        [...recipients].map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "invitation_accepted" as NotificationType,
            "Invitation accepted",
            `${joinerName} accepted their invitation and joined ${orgName}${joinedAs}.`,
            {
              acceptedUserId: event.acceptedUserId,
              invitationId: event.invitationId ?? null,
            },
            { email: { details: inviteDetails } },
          ),
        ),
      );
      return;
    }

    case "invitation_revoked": {
      const orgName = await getOrgName(event.orgId);
      const revokedByName = await getActorName(actorUserId);
      const inv = await getInvitation(event.orgId, event.invitationId);
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const recipients = new Set<string>(superAdmins);
      if (inv?.invitedBy) recipients.add(inv.invitedBy);
      recipients.delete(actorUserId);
      await Promise.all(
        [...recipients].map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "invitation_revoked" as NotificationType,
            "Invitation revoked",
            `${revokedByName} canceled the invitation to ${event.inviteeEmail} for ${orgName}.`,
            {
              invitationId: event.invitationId,
              inviteeEmail: event.inviteeEmail,
            },
            { email: { closing: INVITE_AGAIN } },
          ),
        ),
      );
      return;
    }

    case "invitation_resent": {
      // Like invitation_created — the resend itself sends a new email.
      // No in-app row needed (invitee usually has no user yet).
      return;
    }

    case "membership_removed": {
      const orgName = await getOrgName(event.orgId);
      const removedName = (await getUserName(event.removedUserId)) ?? "A member";
      const removedByName = await getActorName(actorUserId);
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      // The removed person can no longer sign in here, so they get nothing (51j).
      const recipients = new Set<string>(superAdmins);
      recipients.delete(event.removedUserId);
      recipients.delete(actorUserId);
      await Promise.all(
        [...recipients].map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "membership_removed" as NotificationType,
            "Member removed",
            `${removedByName} removed ${removedName} from ${orgName}.`,
            { removedUserId: event.removedUserId },
            { email: { closing: `They can no longer sign in to ${orgName}.` } },
          ),
        ),
      );
      return;
    }

    // Sent as `membership_removed`: installed apps accept a closed list of types.
    case "member_deleted_account": {
      const [orgName, superAdmins] = await Promise.all([
        getOrgName(event.orgId),
        getOrgSuperAdmins(event.orgId),
      ]);
      const body = `${event.name} deleted their account and can no longer sign in to ${orgName}.`;
      const next = "Their staff record is still active. Offboard them if they've left.";
      await Promise.all(
        superAdmins
          .filter((userId) => userId !== actorUserId)
          .map((userId) =>
            sendNotification(
              userId,
              event.orgId,
              "membership_removed" as NotificationType,
              "Account deleted",
              event.stillActiveStaff ? `${body} ${next}` : body,
              { removedUserId: actorUserId },
            ),
          ),
      );
      return;
    }

    case "admin_permissions_changed": {
      if (event.targetUserId === actorUserId) return;
      // Spell out what moved. "Your permissions were updated" tells the reader
      // nothing they can act on, and they can't see the before/after anywhere.
      const permissionChanges = summarizePermissionChanges(event.before, event.after);
      const changedByName = await getActorName(actorUserId);
      const { granted, revoked } = listPermissionChanges(event.before, event.after);
      await sendNotification(
        event.targetUserId,
        event.orgId,
        "admin_permissions_changed" as NotificationType,
        "Your permissions changed",
        permissionChanges
          ? `${changedByName} ${permissionChanges}.`
          : `${changedByName} updated your permissions for this organization.`,
        {
          before: event.before,
          after: event.after,
        },
        {
          email: {
            intro: `${changedByName} changed your permissions for this organization.`,
            details: [
              ...(granted.length > 0 ? [{ label: "Added", value: granted.join(", ") }] : []),
              ...(revoked.length > 0 ? [{ label: "Removed", value: revoked.join(", ") }] : []),
            ],
          },
        },
      );
      return;
    }

    // ── Employee ────────────────────────────────────────────────────────

    case "employee_created": {
      const orgName = await getOrgName(event.orgId);
      const addedByName = await getActorName(actorUserId);
      const empUserId = await getEmployeeUserId(event.orgId, event.empId);
      const empName = await getEmployeeName(event.orgId, event.empId);
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const recipients = new Set<string>(superAdmins);
      if (empUserId) recipients.add(empUserId);
      recipients.delete(actorUserId);
      const { contact, placement } = await getEmployeeEmailDetails(event.orgId, event.empId);
      await Promise.all(
        [...recipients].map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "employee_created" as NotificationType,
            userId === empUserId ? "You were added to an organization" : "Staff member added",
            userId === empUserId
              ? `${addedByName} added you to ${orgName}.`
              : `${addedByName} added ${empName} to ${orgName}.`,
            { empId: event.empId },
            {
              email:
                userId === empUserId
                  ? { details: placement, action: OWN_PROFILE }
                  : { details: [...contact, ...placement] },
            },
          ),
        ),
      );
      return;
    }

    case "employees_created": {
      const { orgId, empIds } = event;
      if (empIds.length === 1) {
        await dispatchNotificationEventInternal(actorUserId, {
          action: "employee_created",
          orgId,
          empId: empIds[0],
        });
        return;
      }
      const [orgName, addedByName, superAdmins, pages] = await Promise.all([
        getOrgName(orgId),
        getActorName(actorUserId),
        getOrgSuperAdmins(orgId),
        Promise.all(
          chunkIds(empIds).map((ids) =>
            readForAlert(() =>
              orgDb(getServiceClient(), orgId)
                .query("employees", (rows) => rows.select("id, user_id, first_name, last_name"))
                .in("id", ids)
                .order("seniority"),
            ),
          ),
        ),
      ]);
      const people = pages.flatMap((page) => page ?? []);
      const names = people.map((row) => `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim());
      await Promise.all([
        ...superAdmins
          .filter((userId) => userId !== actorUserId)
          .map((userId) =>
            sendNotification(
              userId,
              orgId,
              "employee_created",
              "Staff members added",
              `${addedByName} added ${joinBriefly(names)} to ${orgName}.`,
              { count: people.length },
              { email: { details: [{ label: "Added", value: names.join(", ") }] } },
            ),
          ),
        ...people
          .filter((row) => row.user_id && row.user_id !== actorUserId)
          .map((row) =>
            sendNotification(
              row.user_id as string,
              orgId,
              "employee_created",
              "You were added to an organization",
              `${addedByName} added you to ${orgName}.`,
              { empId: row.id },
              { email: { action: OWN_PROFILE } },
            ),
          ),
      ]);
      return;
    }

    case "employee_status_changed": {
      const empUserId = await getEmployeeUserId(event.orgId, event.empId);
      const statusEmpName = await getEmployeeName(event.orgId, event.empId);
      const statusActorName = await getActorName(actorUserId);
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const recipients = new Set<string>(superAdmins);
      if (empUserId) recipients.add(empUserId);
      recipients.delete(actorUserId);
      const transition = `${describeEmploymentStatus(event.fromStatus)} to ${describeEmploymentStatus(event.toStatus)}`;
      const { awayUntil } = await getEmployeeEmailDetails(event.orgId, event.empId);
      const statusDetails: NotificationEmailDetail[] = [
        { label: "Before", value: describeEmploymentStatus(event.fromStatus) },
        { label: "After", value: describeEmploymentStatus(event.toStatus) },
        ...(event.toStatus === "inactive" && awayUntil
          ? [{ label: "Returns", value: formatNotificationDate(awayUntil) }]
          : []),
      ];
      await Promise.all(
        [...recipients].map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "employee_status_changed" as NotificationType,
            userId === empUserId ? "Your status changed" : "Staff status changed",
            userId === empUserId
              ? `${statusActorName} changed your status from ${transition}.`
              : `${statusActorName} changed ${statusEmpName}'s status from ${transition}.`,
            {
              empId: event.empId,
              fromStatus: event.fromStatus,
              toStatus: event.toStatus,
            },
            {
              email: {
                intro:
                  userId === empUserId
                    ? `${statusActorName} changed your status.`
                    : `${statusActorName} changed ${statusEmpName}'s status.`,
                details: statusDetails,
                action: userId === empUserId ? OWN_PROFILE : undefined,
              },
            },
          ),
        ),
      );
      return;
    }

    // The suspended person can't sign in to read an alert, so they get an
    // email instead (suspension-notice.ts); the other Super Admins get this.
    case "employee_suspended": {
      const [empUserId, empName, superAdmins] = await Promise.all([
        getEmployeeUserId(event.orgId, event.empId),
        getEmployeeName(event.orgId, event.empId),
        getOrgSuperAdmins(event.orgId),
      ]);
      const recipients = superAdmins.filter(
        (userId) => userId !== actorUserId && userId !== empUserId,
      );
      const { suspendedUntil } = await getEmployeeEmailDetails(event.orgId, event.empId);
      await Promise.all(
        recipients.map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "employee_status_changed" as NotificationType,
            `${empName} is suspended`,
            SUSPENDED_ALERT_BODY,
            { empId: event.empId, toStatus: "suspended" },
            {
              email: {
                details: suspendedUntil
                  ? [{ label: "Suspended until", value: formatNotificationDate(suspendedUntil) }]
                  : [],
              },
            },
          ),
        ),
      );
      return;
    }

    case "employee_profile_changed": {
      const empUserId = await getEmployeeUserId(event.orgId, event.empId);
      if (!empUserId || empUserId === actorUserId) return;

      const labels = await getOrgCopyLabels(event.orgId);
      const friendly = event.fields.map((f) => friendlyProfileFieldLabel(f, labels));
      let body: string;
      if (event.fields.length === 0) {
        body = "Open your profile to see what changed.";
      } else {
        const verb = friendly.length === 1 ? "was" : "were";
        body = `${capitalizeFirst(joinBriefly(friendly))} ${verb} updated.`;
      }

      await sendNotification(
        empUserId,
        event.orgId,
        "employee_profile_changed" as NotificationType,
        "Your profile was updated",
        body,
        { empId: event.empId, fields: event.fields },
        {
          email:
            friendly.length > 0
              ? {
                  intro: "These details on your profile changed.",
                  details: [{ label: "Updated", value: capitalizeFirst(friendly.join(", ")) }],
                  action: OWN_PROFILE,
                }
              : { action: OWN_PROFILE },
        },
      );
      return;
    }

    // ── Security (account-level) ────────────────────────────────────────
    // Actor-initiated events (new sign-in, MFA toggle) skip the in-app row —
    // a "you just signed in" alert on the app you just signed into is noise.
    // Email + push (which reach out-of-band channels) still fire.

    case "security_new_device": {
      const timeZone = event.orgId ? await getOrgTimeZone(event.orgId) : "UTC";
      const occurredAt = formatEmailDateTime(event.occurredAt, timeZone);
      const platformLabel = formatPlatformLabel(event.platform);
      const device = event.deviceLabel ? `${event.deviceLabel} (${platformLabel})` : platformLabel;
      const browser = event.browserName ? `, using ${event.browserName}` : "";
      const place = [event.locationCity, event.locationCountry].filter(Boolean).join(", ");
      const near = place ? `, near ${place}` : "";
      await sendNotification(
        event.targetUserId,
        event.orgId,
        "security_new_device" as NotificationType,
        "New sign-in to your DubGrid account",
        `There was a new sign-in to your DubGrid account on ${device}${browser}${near}, on ${occurredAt}. If this wasn't you, change your password, review your active sessions, and contact support@dubgrid.com.`,
        {
          platform: event.platform,
          deviceLabel: event.deviceLabel,
          ipAddress: event.ipAddress,
          browserName: event.browserName ?? null,
          locationCity: event.locationCity ?? null,
          locationCountry: event.locationCountry ?? null,
          occurredAt: event.occurredAt,
        },
        {
          writeInApp: false,
          dedupeKey: `security_new_device:${event.supabaseSessionId}`,
          email: {
            intro: "We noticed a new sign-in to your DubGrid account. Here are the details:",
            details: newSignInDetails(event, occurredAt),
            closing:
              "If it was you, you don't need to do anything. If it wasn't you, change your password, sign out any sessions you don't recognize from your profile, and email support@dubgrid.com so we can help.",
          },
        },
      );
      return;
    }

    case "security_mfa_changed": {
      const timeZone = event.orgId ? await getOrgTimeZone(event.orgId) : "UTC";
      await sendNotification(
        event.targetUserId,
        event.orgId,
        "security_mfa_changed" as NotificationType,
        event.enabled ? "Two-factor authentication enabled" : "Two-factor authentication disabled",
        event.enabled
          ? // A reset would ask for the new authenticator, which may be someone
            // else's, so the owner's only useful step is support.
            "Two-factor authentication was turned on for your DubGrid account. If this wasn't you, contact support@dubgrid.com right away."
          : "Two-factor authentication was turned off for your DubGrid account. If this wasn't you, change your password, turn it back on, review your active sessions, and contact support@dubgrid.com.",
        { enabled: event.enabled },
        // Still emailed although Supabase's own factor notices are on (F-08):
        // until production is seen sending those, a duplicate beats silence.
        {
          writeInApp: false,
          email: {
            intro: event.enabled
              ? "Two-factor authentication was turned on for your DubGrid account."
              : "Two-factor authentication was turned off for your DubGrid account.",
            details: [
              { label: "Time", value: formatEmailDateTime(new Date().toISOString(), timeZone) },
            ],
            closing: event.enabled
              ? "If it was you, you don't need to do anything. If it wasn't you, contact support@dubgrid.com right away."
              : "If it was you, you don't need to do anything. If it wasn't you, change your password, turn it back on, review your active sessions, and contact support@dubgrid.com.",
          },
        },
      );
      return;
    }

    // ── Billing (super_admin-targeted) ─────────────────────────────────

    case "billing_payment_failed": {
      const orgName = await getOrgName(event.orgId);
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      // Dedupe on stripeInvoiceId — Stripe retries webhooks, and we don't
      // want one failed invoice to produce N alerts per super_admin. Nothing
      // sends this one later, so an unread guard lets it go out.
      const alreadySent = await hasExistingNotification(event.orgId, {
        type: "billing_payment_failed",
        metadataKey: "stripeInvoiceId",
        metadataValue: event.stripeInvoiceId,
      }).catch((error: unknown) => {
        logger.error({ error, orgId: event.orgId }, "Couldn't check for an earlier payment alert");
        return false;
      });
      if (alreadySent) return;
      const [timeZone, paymentDeadline] = await Promise.all([
        getOrgTimeZone(event.orgId),
        getPaymentDeadline(event.orgId),
      ]);
      const paymentDetails: NotificationEmailDetail[] = [
        ...(event.amountDue != null
          ? [{ label: "Amount due", value: formatInvoiceAmount(event.amountDue, event.currency) }]
          : []),
        ...(paymentDeadline
          ? [{ label: "Pay by", value: formatEmailDate(paymentDeadline, timeZone) }]
          : []),
      ];
      await Promise.all(
        superAdmins.map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "billing_payment_failed" as NotificationType,
            "Payment failed",
            `A payment for ${orgName} failed. Update your payment method to avoid losing access.`,
            {
              stripeInvoiceId: event.stripeInvoiceId,
              amountDue: event.amountDue ?? null,
              currency: event.currency ?? null,
            },
            { email: { details: paymentDetails } },
          ),
        ),
      );
      return;
    }

    case "billing_trial_ending_soon": {
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const alreadySent = await hasExistingNotification(event.orgId, {
        type: "billing_trial_ending_soon",
        metadataKey: "periodKey",
        metadataValue: event.periodKey,
      });
      if (alreadySent) return;
      const timeZone = await getOrgTimeZone(event.orgId);
      await Promise.all(
        superAdmins.map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "billing_trial_ending_soon" as NotificationType,
            "Your trial ends soon",
            `Your free trial ends on ${formatEmailDate(event.trialEndsAt, timeZone)}. Add a payment method to keep your organization open.`,
            {
              trialEndsAt: event.trialEndsAt,
              periodKey: event.periodKey,
            },
          ),
        ),
      );
      return;
    }

    case "billing_trial_expired": {
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const alreadySent = await hasExistingNotification(event.orgId, {
        type: "billing_trial_expired",
        metadataKey: "trialEndsAt",
        metadataValue: event.trialEndsAt,
      });
      if (alreadySent) return;
      const { timeZone, trialGraceDays } = await getOrgTrialContext(event.orgId);
      const body = trialExpiredBody(event.trialEndsAt, timeZone, new Date(), trialGraceDays);
      await Promise.all(
        superAdmins.map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "billing_trial_expired" as NotificationType,
            "Your trial has ended",
            body,
            { trialEndsAt: event.trialEndsAt },
          ),
        ),
      );
      return;
    }

    case "employee_email_blocked": {
      const [superAdmins, empName, empUserId, holderName] = await Promise.all([
        getOrgSuperAdmins(event.orgId),
        getEmployeeName(event.orgId, event.empId),
        getEmployeeUserId(event.orgId, event.empId),
        event.holderEmpId ? getEmployeeName(event.orgId, event.holderEmpId) : null,
      ]);
      await Promise.all(
        superAdmins.map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "employee_profile_changed" as NotificationType,
            userId === empUserId ? "Your email needs a fix" : `${empName}'s email needs a fix`,
            emailBlockedBody(event.signInEmail, holderName, { self: userId === empUserId }),
            { empId: event.empId, signInEmail: event.signInEmail },
            event.holderEmpId
              ? {
                  email: {
                    action: { label: "Open staff record", href: `/people/${event.holderEmpId}` },
                  },
                }
              : {},
          ),
        ),
      );
      return;
    }
    case "billing_access_locked": {
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const alreadySent = await hasExistingNotification(event.orgId, {
        type: "billing_access_locked",
        metadataKey: "lockedAt",
        metadataValue: event.lockedAt,
      });
      if (alreadySent) return;
      await Promise.all(
        superAdmins.map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "billing_access_locked" as NotificationType,
            "Your organization is on hold",
            accessLockedBody(event.reason),
            { reason: event.reason, lockedAt: event.lockedAt },
          ),
        ),
      );
      return;
    }

    case "billing_payments_returned": {
      const [superAdmins, timeZone] = await Promise.all([
        getOrgSuperAdmins(event.orgId),
        getOrgTimeZone(event.orgId),
      ]);
      await Promise.all(
        superAdmins.map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            (event.reason === "trial"
              ? "billing_trial_ending_soon"
              : "billing_payment_failed") as NotificationType,
            "Billing is working again",
            paymentsReturnedBody(event.reason, event.deadline, timeZone),
            { reason: event.reason, deadline: event.deadline },
          ),
        ),
      );
      return;
    }

    // ── Expiry sweepers (cron-driven) ──────────────────────────────────

    case "shift_request_expired": {
      const requestInfo = await getRequestInfo(event.orgId, event.requestId);
      const { requesterUserId, targetUserId, targetName, hasTarget } = requestInfo;
      // The sweeper names a recently expired request on several runs, so an
      // alert that failed goes out on the next one.
      const needsTelling = async (userId: string | null): Promise<boolean> =>
        userId !== null &&
        !(await hasExistingNotification(event.orgId, {
          type: "shift_request_expired",
          metadataKey: "requestId",
          metadataValue: event.requestId,
          userId,
        }));
      const [tellRequester, tellTarget] = await Promise.all([
        needsTelling(requesterUserId),
        needsTelling(targetUserId),
      ]);
      if (!tellRequester && !tellTarget) return;
      const alerts = expiredAlerts({
        ...requestInfo,
        requestType: event.requestType,
        targetName: hasTarget ? targetName : null,
      });
      const facts = await getRequestEmailFacts(event.orgId, requestInfo, event.requestType);
      const metadata = {
        requestId: event.requestId,
        requestType: event.requestType,
        action: "view_request",
        tab: "mine",
      } as const;
      if (requesterUserId && tellRequester) {
        await sendNotification(
          requesterUserId,
          event.orgId,
          "shift_request_expired" as NotificationType,
          alerts.requester.title,
          alerts.requester.message,
          metadata,
          { email: { details: requestEmailDetails(facts, { viewer: "requester" }) } },
        );
      }
      if (alerts.target && targetUserId && tellTarget && targetUserId !== requesterUserId) {
        await sendNotification(
          targetUserId,
          event.orgId,
          "shift_request_expired" as NotificationType,
          alerts.target.title,
          alerts.target.message,
          metadata,
          { email: { details: requestEmailDetails(facts, { viewer: "target" }) } },
        );
      }
      return;
    }

    case "invitation_expired": {
      const inv = await getInvitation(event.orgId, event.invitationId);
      const inviter = inv?.invitedBy ?? null;
      const superAdmins = await getOrgSuperAdmins(event.orgId);
      const orgName = await getOrgName(event.orgId);
      const alreadySent = await hasExistingNotification(event.orgId, {
        type: "invitation_expired",
        metadataKey: "invitationId",
        metadataValue: event.invitationId,
      });
      if (alreadySent) return;
      const recipients = new Set<string>(superAdmins);
      if (inviter) recipients.add(inviter);
      const timeZone = await getOrgTimeZone(event.orgId);
      const expiredDetails: NotificationEmailDetail[] = [
        ...invitationEmailDetails(inv),
        ...(inv?.expiresAt
          ? [{ label: "Expired", value: formatEmailDateTime(inv.expiresAt, timeZone) }]
          : []),
      ];
      await Promise.all(
        [...recipients].map((userId) =>
          sendNotification(
            userId,
            event.orgId,
            "invitation_expired" as NotificationType,
            "Invitation expired",
            `An invitation to ${event.inviteeEmail} for ${orgName} expired before it was accepted.`,
            {
              invitationId: event.invitationId,
              inviteeEmail: event.inviteeEmail,
            },
            { email: { details: expiredDetails, closing: INVITE_AGAIN } },
          ),
        ),
      );
      return;
    }

    // ── Membership change ──────────────────────────────────────────────

    case "member_dept_changed": {
      if (event.targetUserId === actorUserId) return;
      const added = event.addedDepartmentNames;
      const removed = event.removedDepartmentNames;
      if (added.length === 0 && removed.length === 0) return;
      const parts: string[] = [];
      if (added.length > 0) parts.push(`added to ${joinBriefly(added)}`);
      if (removed.length > 0) parts.push(`removed from ${joinBriefly(removed)}`);
      const message = `You were ${parts.join(" and ")}.`;
      await sendNotification(
        event.targetUserId,
        event.orgId,
        "member_dept_changed" as NotificationType,
        "Your departments changed",
        message,
        {
          added,
          removed,
        },
      );
      return;
    }

    case "security_session_revoked": {
      // Self-revoke: user clicked the button. No alert at all — they know.
      if (event.initiatedBy === "self") return;
      const timeZone = event.orgId ? await getOrgTimeZone(event.orgId) : "UTC";
      const where = event.deviceLabel ? ` on ${event.deviceLabel}` : "";
      await sendNotification(
        event.targetUserId,
        event.orgId,
        "security_session_revoked" as NotificationType,
        "We signed you out",
        `We ended your sessions${where}. Sign in again to continue. If you weren't expecting this, contact support@dubgrid.com.`,
        {
          initiatedBy: event.initiatedBy,
          deviceLabel: event.deviceLabel ?? null,
        },
        {
          email: {
            intro: "We ended your sessions.",
            details: [
              ...(event.deviceLabel ? [{ label: "Device", value: event.deviceLabel }] : []),
              { label: "Time", value: formatEmailDateTime(new Date().toISOString(), timeZone) },
            ],
            closing:
              "Sign in again to continue. If you weren't expecting this, contact support@dubgrid.com.",
          },
        },
      );
      return;
    }
  }
}

function formatPlatformLabel(platform: "web" | "ios" | "android"): string {
  if (platform === "ios") return "iOS device";
  if (platform === "android") return "Android device";
  return "browser";
}

const SIGN_IN_APP_LABELS = { web: "Web", ios: "iOS", android: "Android" } as const;

function newSignInDetails(
  event: Extract<NotificationEvent, { action: "security_new_device" }>,
  occurredAt: string,
): NotificationEmailDetail[] {
  const place = [event.locationCity, event.locationCountry].filter(Boolean).join(", ");
  const device =
    event.platform === "web"
      ? [event.browserName, event.deviceLabel].filter(Boolean).join(" on ")
      : (event.deviceLabel ?? formatPlatformLabel(event.platform));
  return [
    { label: "App", value: SIGN_IN_APP_LABELS[event.platform] },
    { label: "Time", value: occurredAt },
    ...(place ? [{ label: "Approximate location", value: place }] : []),
    ...(device ? [{ label: "Device", value: device }] : []),
  ];
}

/** Grace still running: say until when. Already past it: say how to reopen. */
export function trialExpiredBody(
  trialEndsAt: string,
  timeZone: string,
  now: Date,
  trialGraceDays: number = TRIAL_GRACE_DAYS,
): string {
  const endedOn = formatEmailDate(trialEndsAt, timeZone);
  const graceEndsAt = new Date(Date.parse(trialEndsAt) + trialGraceDays * 86_400_000);
  if (graceEndsAt.getTime() > now.getTime()) {
    return `Your free trial ended on ${endedOn}. Add a payment method by ${formatEmailDate(graceEndsAt.toISOString(), timeZone)} to keep your organization open.`;
  }
  return `Your free trial ended on ${endedOn}, so your organization is on hold. Add a payment method to reopen it.`;
}

export function emailBlockedBody(
  signInEmail: string,
  holderName: string | null,
  { self = false } = {},
): string {
  const holder = holderName ? `${holderName}'s staff record` : "another staff record";
  return `${self ? "You" : "They"} now sign in with ${signInEmail}, but ${holder} already uses it. Change that record's email and ${self ? "yours" : "theirs"} will update within a day.`;
}

export function paymentsReturnedBody(
  reason: "trial" | "payment" | "subscription",
  deadline: string,
  timeZone: string,
): string {
  const action = {
    trial: "Add a payment method",
    payment: "Update your payment method",
    subscription: "Start a new subscription",
  }[reason];
  return `You can pay again. ${action} by ${formatEmailDate(deadline, timeZone)} to keep your organization open.`;
}

export function accessLockedBody(reason: "trial" | "payment" | "subscription"): string {
  if (reason === "subscription") {
    return "Your subscription has ended, so your organization is on hold. Start a new subscription to reopen it.";
  }
  return reason === "trial"
    ? "Your free trial and its extra days are over, so your organization is on hold. Add a payment method to reopen it."
    : "A payment is overdue, so your organization is on hold. Update your payment details to reopen it.";
}

/**
 * Alert types whose earlier row stops the same alert going out again. The
 * trial cron re-dispatches daily, so alert retention must never delete them.
 */
export const REPEAT_GUARD_NOTIFICATION_TYPES = [
  "billing_payment_failed",
  "billing_trial_ending_soon",
  "billing_trial_expired",
  "billing_access_locked",
  "shift_request_expired",
  "invitation_expired",
] as const;

async function hasExistingNotification(
  orgId: string,
  input: {
    type: (typeof REPEAT_GUARD_NOTIFICATION_TYPES)[number];
    metadataKey: string;
    metadataValue: string;
    /** Only this person's; one of two people told doesn't stop the other's. */
    userId?: string;
  },
): Promise<boolean> {
  const data = await readForAlert(() => {
    const sent = getServiceClient()
      .from("notifications")
      .select("id")
      .eq("org_id", orgId)
      .eq("type", input.type)
      .eq(`metadata->>${input.metadataKey}`, input.metadataValue);
    return (input.userId ? sent.eq("user_id", input.userId) : sent).limit(1);
  });
  return (data ?? []).length > 0;
}
