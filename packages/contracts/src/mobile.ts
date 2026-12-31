import { z } from "zod";
import {
  resolvedSchedulePresentationSchema,
  resolvedSchedulePresentationSegmentSchema,
  scheduleCellStateSchema,
  shiftRequestResultSchema,
  departedShiftSchema,
} from "./schedule";
import {
  optionalStaffEmailSchema,
  optionalUsPhoneSchema,
  staffNameSchema,
  staffNotesSchema,
} from "./staff";

/**
 * How long the mobile app waits for one HTTP request before giving up.
 *
 * It lives here because the sign-in route has to know it: a login that outruns
 * this leaves the phone with no tokens while the server finishes and creates a
 * session anyway, which then shows as an extra signed-in device nobody can
 * account for (F-78).
 */
export const MOBILE_REQUEST_TIMEOUT_MS = 15_000;

/**
 * When the sign-in route stops and discards the session it created rather than
 * answering with tokens the phone has already stopped waiting for. Held below
 * the client timeout so the decision is made while the phone is still
 * listening, and the margin absorbs the response's own flight time.
 */
export const MOBILE_LOGIN_SERVER_DEADLINE_MS = MOBILE_REQUEST_TIMEOUT_MS - 1_000;

export const mobilePlatformSchema = z.enum(["ios", "android"]);
export const mobileRoleSchema = z.enum(["super_admin", "admin", "user"]);
export const mobileOrgSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);
export const mobileShiftRequestTypeSchema = z.enum(["pickup", "swap", "calloff"]);
export const mobileShiftRequestStatusSchema = z.enum([
  "open",
  "pending_approval",
  "approved",
  "rejected",
  "cancelled",
  "expired",
]);

export const mobileUserSchema = z.object({
  id: z.guid(),
  email: z.string().email().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
});

export const mobileOrganizationSchema = z.object({
  id: z.guid(),
  name: z.string(),
  slug: mobileOrgSlugSchema,
});

export const mobileOrganizationLookupResponseSchema = z.object({
  organization: mobileOrganizationSchema,
});

/** `GET /api/invitations/lookup`, which answers only for a live invitation. */
export const invitationLookupResponseSchema = z.object({
  firstName: z.string().nullable().optional(),
  orgName: z.string().nullable(),
  orgSlug: z.string().nullable(),
  expiresAt: z.string().nullable(),
});

export const mobileAuthSessionSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresIn: z.number().int().positive(),
  tokenType: z.string().min(1),
});

export const mobileAuthLoginBodySchema = z.object({
  orgSlug: mobileOrgSlugSchema,
  email: z.string().email(),
  password: z.string().min(1),
});

export const mobileAuthLoginResponseSchema = z.object({
  session: mobileAuthSessionSchema,
  organization: mobileOrganizationSchema,
  user: mobileUserSchema,
  mfaRequired: z.boolean().default(false),
  mfa: z
    .object({
      factorId: z.string().min(1),
      friendlyName: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  /**
   * What `GET /bootstrap` would answer for this session, when the server could
   * build it in time; absent with a second factor still to answer. Older
   * builds ignore it and ask for the bootstrap themselves.
   */
  bootstrap: z.lazy(() => mobileBootstrapResponseSchema).optional(),
});

export const mobileOrganizationSummarySchema = z.object({
  id: z.guid(),
  name: z.string(),
  slug: z.string().nullable(),
  orgRole: z.enum(["super_admin", "admin", "user"]).nullable(),
  platformRole: z.enum(["gridmaster", "none"]),
  isCurrent: z.boolean(),
});

export const mobilePermissionsSchema = z.object({
  canViewSchedule: z.boolean(),
  canEditShifts: z.boolean(),
  canPublishSchedule: z.boolean(),
  canApplyRecurringSchedule: z.boolean(),
  canEditNotes: z.boolean(),
  // Retired into canEditNotes (migration 061). Installed builds still require
  // it, so the server keeps sending it with canEditNotes' value.
  canEditScheduleIndicators: z.boolean(),
  canViewRecurringShifts: z.boolean(),
  canManageRecurringShifts: z.boolean(),
  canManageShiftSeries: z.boolean(),
  canViewStaff: z.boolean(),
  canViewEmployeeDetails: z.boolean(),
  canManageEmployees: z.boolean(),
  canViewFocusAreas: z.boolean(),
  canManageFocusAreas: z.boolean(),
  canViewScheduleDefinitions: z.boolean(),
  canManageScheduleDefinitions: z.boolean(),
  canViewIndicatorTypes: z.boolean(),
  canManageIndicatorTypes: z.boolean(),
  canManageOrgSettings: z.boolean(),
  canViewOrgLabels: z.boolean(),
  canManageOrgLabels: z.boolean(),
  canViewCoverageRequirements: z.boolean(),
  canManageCoverageRequirements: z.boolean(),
  canApproveShiftRequests: z.boolean(),
  canViewDashboardAnalytics: z.boolean(),
  // Reports are web-only, so mobile never reads this. It defaults so a newer
  // client still parses a bootstrap from a server that predates the key.
  canViewReports: z.boolean().default(false),
  /**
   * Grant/revoke management access and set org roles — web gates this on
   * super_admin or gridmaster rather than on an admin permission. Defaults to
   * false so a newer client talking to an older server parses and simply
   * doesn't offer the affordance, rather than failing the whole bootstrap.
   */
  canManageManagementAccess: z.boolean().default(false),
});

export const mobileOrgConfigSchema = z.object({
  id: z.guid(),
  name: z.string(),
  slug: z.string().nullable(),
  timezone: z.string().nullable(),
  // Anchors the "2 weeks" dashboard period to the org's actual pay-period
  // boundary (see @dubgrid/schedule-core's getDashboardPeriodStartIso) —
  // null falls back to a plain Sunday-aligned window.
  payPeriodStartDate: z.string().nullable().default(null),
  shiftDisplayMode: z.enum(["code", "name"]),
  useCompactRoleCertificationLabels: z.boolean().default(false),
  labels: z.object({
    focusArea: z.string(),
    certification: z.string(),
    role: z.string(),
    department: z.string(),
  }),
  openShiftVisibility: z
    .object({
      coverageGap: z.enum(["hidden", "matched", "always"]),
      calloff: z.enum(["hidden", "matched", "always"]),
    })
    .default({ coverageGap: "matched", calloff: "matched" }),
  /** False where pickups and swaps go on the schedule without a manager approving them. */
  requestsNeedApproval: z.boolean().default(true),
  featureFlags: z.record(z.string(), z.boolean()),
});

export const mobileLinkedEmployeeSchema = z
  .object({
    id: z.guid(),
    firstName: z.string(),
    lastName: z.string(),
    status: z.enum(["active", "inactive", "removed"]),
    focusAreaIds: z.array(z.number().int()).default([]),
    departmentIds: z.array(z.number().int()).default([]),
    /** Their avatar color in this organization (155); absent from an older server. */
    avatarColor: z.number().int().nullable().optional(),
  })
  .nullable();

export const mobileProfileLinkedEmployeeSchema = mobileLinkedEmployeeSchema
  .unwrap()
  .extend({
    employmentType: z.enum(["full_time", "part_time"]).default("full_time"),
    phone: z.string().default(""),
    email: z.string().default(""),
    certificationId: z.number().int().nullable().default(null),
    roleIds: z.array(z.number().int()).default([]),
    contactNotes: z.string().default(""),
    version: z.number().int().nonnegative().default(0),
    /**
     * The staff number web prints beside the name on a staff profile. Nullable
     * rather than defaulted to 0, so a client talking to an older server that
     * doesn't send it shows nothing instead of claiming employee #0.
     */
    employeeNumber: z.number().int().nullable().default(null),
    /** An Away person's first day back (YYYY-MM-DD), or null. */
    awayUntil: z.string().date().nullable().default(null),
  })
  .nullable();

export const mobileAbsenceTypeSchema = z.object({
  id: z.number().int(),
  label: z.string(),
  name: z.string().optional(),
  color: z.string().nullable().optional(),
  borderColor: z.string().nullable().optional(),
  textColor: z.string().nullable().optional(),
});

/** An organization's active indicator type, for legends and pickers. */
export const mobileIndicatorTypeSchema = z.object({
  id: z.number().int(),
  name: z.string().min(1),
  // Free text in the database, so no stricter format than present.
  color: z.string().min(1),
  sortOrder: z.number().int(),
});

export const mobileFocusAreaSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  departmentId: z.number().int().nullable().optional(),
});

export const mobileNamedItemSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  abbr: z.string(),
});

export const mobileBootstrapRoleSchema = mobileNamedItemSchema.extend({
  requiredCertificationIds: z.array(z.number().int()).default([]),
});

export const mobileDepartmentSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  abbr: z.string(),
  type: z.enum(["scheduled", "management"]),
});

export const mobileBootstrapResponseSchema = z.object({
  user: mobileUserSchema,
  currentOrg: mobileOrgConfigSchema,
  memberships: z.array(mobileOrganizationSummarySchema),
  effectiveRole: mobileRoleSchema,
  permissions: mobilePermissionsSchema,
  linkedEmployee: mobileLinkedEmployeeSchema,
  absenceTypes: z.array(mobileAbsenceTypeSchema),
  focusAreas: z.array(mobileFocusAreaSchema),
  roles: z.array(mobileBootstrapRoleSchema).default([]),
  certifications: z.array(mobileNamedItemSchema).default([]),
  departments: z.array(mobileDepartmentSchema).default([]),
  unreadNotificationCount: z.number().int().nonnegative(),
  // Defaults to true so a client talking to an older server that doesn't send
  // this field stays usable rather than being locked out of the app.
  acceptedCurrentTerms: z.boolean().default(true),
  // After a Gridmaster's two-factor reset, until they enroll again. Defaults to
  // false so an older server never holds anyone on the enrollment screen.
  mfaReenrollRequired: z.boolean().default(false),
  // False while a Gridmaster has Error Reporting off; absent counts as on.
  errorReportingEnabled: z.boolean().optional(),
  // Defaults to empty so a client talking to an older server shows no legend
  // rather than failing to parse.
  indicatorTypes: z.array(mobileIndicatorTypeSchema).default([]),
});

export const mobileTermsAcceptanceResponseSchema = z.object({
  acceptedCurrentTerms: z.literal(true),
});

export const mobileProfileUserSchema = mobileUserSchema.extend({
  createdAt: z.string().nullable(),
  lastSignInAt: z.string().nullable(),
  mfaEnabled: z.boolean(),
});

export const mobileProfileResponseSchema = z.object({
  user: mobileProfileUserSchema,
  currentOrg: mobileOrgConfigSchema,
  currentMembership: mobileOrganizationSummarySchema,
  effectiveRole: mobileRoleSchema,
  linkedEmployee: mobileProfileLinkedEmployeeSchema,
  focusAreas: z.array(mobileFocusAreaSchema),
  /**
   * The management departments this account's own membership carries. Non-empty
   * is exactly what makes someone a management user — the roster query filters
   * memberships on the same field — so the profile screen reads this rather
   * than inferring management from an org role, which any staff member can
   * hold without managing anything.
   */
  managementDepartmentIds: z.array(z.number().int()).default([]),
  /**
   * The same membership row's `updated_at`, the optimistic-concurrency guard
   * the management-access write path takes, so the profile can edit its own
   * management departments with the same sheet a manager uses on a teammate.
   */
  membershipUpdatedAt: z.string().nullable().default(null),
  /**
   * When this account joined the current organization, which for an invited
   * person is the day they accepted. Not `user.createdAt`, the account's own
   * age, which predates a second organization. Null with no membership.
   */
  joinedAt: z.string().nullable().default(null),
  pendingProfileChangeRequest: z.boolean().default(false),
  pendingAccountDeletionRequest: z.boolean().default(false),
});

export const mobileProfileAccountUpdateBodySchema = z.object({
  firstName: z.string().trim().min(1).max(80).nullable(),
  lastName: z.string().trim().min(1).max(80).nullable(),
});

export const mobileProfileAccountUpdateResponseSchema = z.object({
  user: mobileProfileUserSchema,
  linkedEmployee: mobileProfileLinkedEmployeeSchema,
});

export const mobileProfilePhoneUpdateBodySchema = z.object({
  phone: optionalUsPhoneSchema,
  expectedVersion: z.number().int().nonnegative().optional(),
});

export const mobileProfilePhoneUpdateResponseSchema = z.object({
  linkedEmployee: mobileProfileLinkedEmployeeSchema,
});

export const mobileProfileMfaStatusUpdateBodySchema = z.object({
  // Accepted for older clients; the server derives status from live Auth factors.
  enabled: z.boolean().optional(),
});

export const mobileProfileMfaStatusUpdateResponseSchema = z.object({
  user: mobileProfileUserSchema,
});

export const mobileProfileChangeRequestTypeSchema = z.enum(["profile_update", "account_deletion"]);

export const mobileProfileChangeRequestStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "cancelled",
]);

export const mobileProfileRequestedChangesSchema = z
  .object({
    firstName: staffNameSchema.optional(),
    lastName: staffNameSchema.optional(),
    employmentType: z.enum(["full_time", "part_time"]).optional(),
    certificationId: z.number().int().nullable().optional(),
    focusAreaIds: z.array(z.number().int()).min(1).optional(),
    roleIds: z.array(z.number().int()).optional(),
    departmentIds: z.array(z.number().int()).optional(),
  })
  .strict();

export const mobileProfileChangeRequestSchema = z.object({
  id: z.guid(),
  orgId: z.guid(),
  requesterUserId: z.guid().nullable(),
  requesterEmployeeId: z.guid().nullable(),
  requesterName: z.string(),
  requesterEmail: z.string().nullable(),
  type: mobileProfileChangeRequestTypeSchema,
  status: mobileProfileChangeRequestStatusSchema,
  requestedChanges: mobileProfileRequestedChangesSchema,
  currentValues: z.record(z.string(), z.unknown()),
  requestNote: z.string(),
  resolverUserId: z.guid().nullable(),
  /** Who answered it, as the organization names them; absent from older servers. */
  resolverName: z.string().nullable().optional(),
  resolverNote: z.string(),
  resolvedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  version: z.number().int().nonnegative(),
});

export const mobileProfileChangeRequestsResponseSchema = z.object({
  requests: z.array(mobileProfileChangeRequestSchema),
});

export const mobileProfileChangeRequestCreateBodySchema = z
  .object({
    type: mobileProfileChangeRequestTypeSchema,
    requestedChanges: mobileProfileRequestedChangesSchema.optional(),
    requestNote: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type === "profile_update" && Object.keys(value.requestedChanges ?? {}).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Profile update requests must include at least one change",
        path: ["requestedChanges"],
      });
    }
  });

export const mobileProfileChangeRequestCreateResponseSchema = z.object({
  request: mobileProfileChangeRequestSchema,
});

export const mobileProfileChangeRequestActionBodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel") }),
  z.object({
    action: z.literal("approve"),
    resolverNote: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("reject"),
    resolverNote: z.string().trim().max(1000).optional(),
  }),
]);

export const mobileProfileChangeRequestActionResponseSchema = z.object({
  success: z.literal(true),
  request: mobileProfileChangeRequestSchema,
});

export const mobileNotificationCategorySchema = z.enum(["schedule", "shift_requests", "system"]);

export const mobileNotificationPreferenceChannelsSchema = z.object({
  in_app: z.boolean(),
  email: z.boolean(),
});

export const mobileNotificationPreferencesSchema = z.object({
  schedule: mobileNotificationPreferenceChannelsSchema,
  shift_requests: mobileNotificationPreferenceChannelsSchema,
  system: mobileNotificationPreferenceChannelsSchema,
});

export const mobileNotificationPreferencesResponseSchema = z.object({
  prefs: mobileNotificationPreferencesSchema,
});

export const mobileNotificationPreferencesUpdateBodySchema = z.object({
  prefs: mobileNotificationPreferencesSchema,
});

/**
 * Web shows three more categories than mobile. Security is absent on purpose:
 * security alerts are always on, so a stored preference for them means nothing.
 * `system` is only sent by a page open since before its row was removed.
 */
export const webNotificationPreferencesUpdateBodySchema = z.object({
  prefs: mobileNotificationPreferencesSchema.extend({
    system: mobileNotificationPreferenceChannelsSchema.optional(),
    membership: mobileNotificationPreferenceChannelsSchema.optional(),
    account: mobileNotificationPreferenceChannelsSchema.optional(),
    billing: mobileNotificationPreferenceChannelsSchema.optional(),
  }),
});

export const mobileProfileSessionSchema = z.object({
  id: z.guid(),
  platform: z.enum(["web", "ios", "android"]).nullable(),
  appVersion: z.string().nullable(),
  deviceLabel: z.string().nullable(),
  browserName: z.string().nullable(),
  browserVersion: z.string().nullable(),
  ipAddress: z.string().nullable(),
  locationCity: z.string().nullable(),
  locationCountry: z.string().nullable(),
  lastActiveAt: z.string(),
  createdAt: z.string(),
  refreshTokenHash: z.string().min(1),
  isCurrent: z.boolean(),
});

export const mobileProfileSessionsResponseSchema = z.object({
  active: z.array(mobileProfileSessionSchema),
  stale: z.array(mobileProfileSessionSchema),
});

export const mobileProfileSessionRevokeBodySchema = z.object({
  refreshTokenHash: z.string().min(1),
});

export const mobileProfileSessionRevokeResponseSchema = z.object({
  success: z.literal(true),
});

export const mobileCalendarSubscriptionStatusSchema = z.object({
  active: z.boolean(),
  issuedAt: z.string().nullable(),
});

export const mobileCalendarSubscriptionIssuedSchema = z.object({
  active: z.literal(true),
  issuedAt: z.string().nullable(),
  feedUrl: z.string().url(),
});

export type MobileCalendarSubscriptionStatus = z.infer<
  typeof mobileCalendarSubscriptionStatusSchema
>;
export type MobileCalendarSubscriptionIssued = z.infer<
  typeof mobileCalendarSubscriptionIssuedSchema
>;

export const MAX_MOBILE_SCHEDULE_RANGE_DAYS = 31;
const MS_PER_DAY = 86_400_000;

function parseMobileIsoDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function countInclusiveMobileRangeDays(startDate: string, endDate: string): number {
  return (
    Math.floor(
      (parseMobileIsoDate(endDate).getTime() - parseMobileIsoDate(startDate).getTime()) /
        MS_PER_DAY,
    ) + 1
  );
}

export const mobileScheduleQuerySchema = z
  .object({
    startDate: z.string().date().optional(),
    endDate: z.string().date().optional(),
  })
  .superRefine((query, ctx) => {
    if (!query.startDate || !query.endDate) {
      return;
    }

    const dayCount = countInclusiveMobileRangeDays(query.startDate, query.endDate);
    if (dayCount <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "startDate must be on or before endDate",
        path: ["endDate"],
      });
      return;
    }

    if (dayCount > MAX_MOBILE_SCHEDULE_RANGE_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Date range cannot exceed ${MAX_MOBILE_SCHEDULE_RANGE_DAYS} days`,
        path: ["endDate"],
      });
    }
  });

export type MobileScheduleQuery = z.infer<typeof mobileScheduleQuerySchema>;

export function normalizeMobileScheduleRange(input?: MobileScheduleQuery): {
  startDate: string;
  endDate: string;
} {
  const today = new Date();
  const start = input?.startDate
    ? parseMobileIsoDate(input.startDate)
    : new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const end = input?.endDate
    ? parseMobileIsoDate(input.endDate)
    : new Date(start.getTime() + 13 * MS_PER_DAY);
  const range = {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
  const dayCount = countInclusiveMobileRangeDays(range.startDate, range.endDate);

  if (dayCount <= 0) {
    throw new RangeError("startDate must be on or before endDate");
  }
  if (dayCount > MAX_MOBILE_SCHEDULE_RANGE_DAYS) {
    throw new RangeError(`Date range cannot exceed ${MAX_MOBILE_SCHEDULE_RANGE_DAYS} days`);
  }

  return range;
}

export const mobileScheduleEntrySegmentSchema = resolvedSchedulePresentationSegmentSchema;

export const mobileScheduleEntryChangeKindSchema = z.enum(["new", "modified", "deleted"]);

const shiftChangeTextPartSchema = z.object({
  text: z.string(),
  changed: z.boolean().optional(),
});

const shiftChangeItemSchema = z.object({
  kind: z.enum(["shift", "absence"]),
  label: z.enum(["shift1", "shift2", "absence"]).nullable(),
  status: z.enum(["same", "changed", "added", "removed"]),
  title: z.array(shiftChangeTextPartSchema),
  detail: z.array(shiftChangeTextPartSchema),
  plain: z.string(),
  minutes: z.number().nullable(),
  breakBefore: z.object({ minutes: z.number(), start: z.string(), end: z.string() }).nullable(),
  bar: z.object({ from: z.number(), to: z.number() }).nullable(),
});

const shiftChangeSideSchema = z.object({
  items: z.array(shiftChangeItemSchema),
  totalMinutes: z.number().nullable(),
});

/** The shared Before and After of a day (`ShiftChange` in @dubgrid/schedule-core). */
export const shiftChangeSchema = z.object({
  kind: z.enum(["none", "single", "multi"]),
  date: z.string(),
  before: shiftChangeSideSchema,
  after: shiftChangeSideSchema,
  barScale: z.object({ start: z.string(), end: z.string(), minutes: z.number() }).nullable(),
});

/** What each field of a changed day was (item 62). */
export const shiftChangeFieldsSchema = z.object({
  fields: z.array(
    z.object({
      key: z.enum(["shift", "job", "time", "focusArea"]),
      now: z.string(),
      was: z.string(),
    }),
  ),
  wasSummary: z.string().nullable(),
});

export const mobileScheduleEntryChangeSchema = z.object({
  kind: mobileScheduleEntryChangeKindSchema,
  // A raw `new` record is only user-facing when it was added after the date
  // had already been published. Initial period publication stays quiet.
  isNewAddition: z.boolean().optional(),
  previousPresentation: resolvedSchedulePresentationSchema.nullable(),
  // The whole day Before and After, against the earliest publish in the
  // window (item 46d). Absent from an older server; null when the
  // organization hides what changed from this viewer (item 46f).
  shiftChange: shiftChangeSchema.nullable().optional(),
  // When the day's newest change was published and by whom, and what each
  // field was (item 62). Null when hidden from this viewer (item 46f).
  publishedAt: z.string().nullable().optional(),
  publishedByName: z.string().nullable().optional(),
  fields: shiftChangeFieldsSchema.nullable().optional(),
});

/**
 * An indicator a viewer may see on a schedule entry. It carries its own name
 * and colour, since a note can point at an archived indicator type that the
 * organization's active list no longer holds. Drafts reach editors only.
 */
export const mobileScheduleIndicatorSchema = z.object({
  indicatorTypeId: z.number().int(),
  focusAreaId: z.number().int().nullable(),
  // The shift the note belongs to; both null when no shift claims it, and
  // absent from a server that predates 063.
  shiftId: z.number().int().nullable().optional(),
  jobId: z.number().int().nullable().optional(),
  name: z.string().min(1),
  color: z.string().min(1),
  // A state an older build does not know reads as published, so a new server
  // value cannot fail that build's whole schedule response.
  state: z.enum(["published", "draft_added", "draft_removed"]).catch("published"),
});

/** A departed shift with its name resolved, since the app holds no shift catalog. */
export const mobileDepartedShiftSchema = departedShiftSchema.extend({
  display: z.object({
    label: z.string(),
    jobName: z.string().nullable(),
    focusAreaName: z.string().nullable(),
    timeLabel: z.string().nullable(),
  }),
});

export type MobileDepartedShift = z.infer<typeof mobileDepartedShiftSchema>;

export const mobileScheduleEntrySchema = z.object({
  employeeId: z.guid(),
  employeeName: z.string(),
  employeeSeniority: z.number().int().nullable().optional(),
  /** The person's avatar color in this organization (155); absent from an older server. */
  employeeAvatarColor: z.number().int().nullable().optional(),
  employeeFocusAreaIds: z.array(z.number().int()).default([]),
  date: z.string().date(),
  state: scheduleCellStateSchema,
  presentation: resolvedSchedulePresentationSchema,
  change: mobileScheduleEntryChangeSchema.nullable().default(null),
  publishedAt: z.string().nullable(),
  publishedByName: z.string().nullable(),
  // Defaults to empty so a client talking to an older server still parses. Only
  // the schedule endpoints fill it; others (shift requests, swap options) send
  // an empty list, which there means "not looked up", not "none".
  indicators: z.array(mobileScheduleIndicatorSchema).default([]),
  // How a shift on this day came to its person through an approved request.
  // Only the schedule endpoints fill it; an older server sends none.
  requestResults: z.array(shiftRequestResultSchema).optional(),
  // Shifts this day lost through an approved request: given away or called
  // off. Its own field, so an older build that doesn't know it ignores it.
  departedShifts: z.array(mobileDepartedShiftSchema).optional(),
});

/**
 * Your days from today on whose change was published since you last looked
 * (item 62): what "Your schedule changed" counts and What changed lists.
 */
/** How much work waits on you, for the Home tab badge (item 63d). */
export const needsYouResponseSchema = z.object({
  count: z.number().int().min(0),
});

export type NeedsYouResponse = z.infer<typeof needsYouResponseSchema>;

export const scheduleChangesResponseSchema = z.object({
  seenAt: z.string(),
  entries: z.array(mobileScheduleEntrySchema),
});

export const mobileMeScheduleResponseSchema = z.object({
  employee: mobileLinkedEmployeeSchema,
  range: z.object({
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  entries: z.array(mobileScheduleEntrySchema),
});

export const mobileOrgScheduleResponseSchema = z.object({
  range: z.object({
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  entries: z.array(mobileScheduleEntrySchema),
});

export const mobileShiftSwapOptionsQuerySchema = z.object({
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
  requesterEmpId: z.guid(),
  requesterShiftDate: z.string().date(),
});

export const mobileShiftSwapOptionsResponseSchema = z.object({
  range: z.object({
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  entries: z.array(mobileScheduleEntrySchema),
  /**
   * The jobs each person qualifies for by role and certification, so the app
   * offers no swap or cover the database refuses. Teammates list only the
   * requester's own jobs that day, the requester only those in `entries`.
   */
  qualifiedJobIds: z.record(z.string(), z.array(z.number().int())).optional(),
  /** Of the requester's jobs that day, those each teammate could also cover beside their own shifts. */
  coverableJobIds: z.record(z.string(), z.array(z.number().int())).optional(),
});

/** One step a request took (175): who took it, by their part in it, and when. */
export const mobileShiftRequestEventSchema = z.object({
  kind: z.enum([
    "asked",
    "accepted",
    "declined",
    "claim_declined",
    "approved",
    "rejected",
    "canceled",
    "expired",
  ]),
  at: z.string(),
  /** Null when nobody acted, as when it expired. */
  by: z.enum(["requester", "target", "manager"]).nullable(),
  /** A manager's name, where the reader may see it. */
  name: z.string().nullable(),
  /** The teammate it named at that step (177); absent from older servers. */
  teammate: z.object({ empId: z.guid(), name: z.string().nullable() }).nullable().optional(),
});
export type MobileShiftRequestEvent = z.infer<typeof mobileShiftRequestEventSchema>;

export const mobileShiftRequestSchema = z.object({
  id: z.guid(),
  orgId: z.guid(),
  type: mobileShiftRequestTypeSchema,
  status: mobileShiftRequestStatusSchema,
  requesterEmpId: z.guid(),
  requesterName: z.string(),
  // Each person's stored avatar color; absent from older servers.
  requesterAvatarColor: z.number().int().nullable().optional(),
  requesterShiftDate: z.string().date(),
  requesterState: scheduleCellStateSchema,
  requesterPresentation: resolvedSchedulePresentationSchema,
  targetEmpId: z.guid().nullable(),
  targetName: z.string().nullable(),
  targetAvatarColor: z.number().int().nullable().optional(),
  targetShiftDate: z.string().date().nullable(),
  targetState: scheduleCellStateSchema.nullable().optional(),
  targetPresentation: resolvedSchedulePresentationSchema.nullable().optional(),
  absenceTypeId: z.number().int().nullable(),
  parentRequestId: z.guid().nullable(),
  // Whether it asked for an open shift (177); absent from older servers.
  volunteered: z.boolean().optional(),
  adminUserId: z.guid().nullable(),
  adminNote: z.string().nullable(),
  // Who decided it, on History where the reader may see it; absent elsewhere and from older servers.
  adminName: z.string().nullable().optional(),
  // Each step it took, oldest first, on History; absent elsewhere and from older servers.
  history: z.array(mobileShiftRequestEventSchema).optional(),
  expiresAt: z.string(),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /**
   * For an approver, on a request awaiting approval: the days it would
   * publish whose draft differs from what is published. Absent when not
   * checked (not an approver, or not awaiting approval); null when the check
   * failed, which must still warn.
   */
  draftCells: z
    .array(
      z.object({
        empId: z.guid(),
        date: z.string().date(),
        // Which kind of unpublished change the day holds (119); absent from older servers.
        hasShiftChanges: z.boolean().optional(),
        hasNoteChanges: z.boolean().optional(),
      }),
    )
    .nullable()
    .optional(),
  /**
   * For an approver, on a request awaiting approval: who approving it would
   * put over a work limit (60c). Absent when not checked; null when the
   * check failed, which warns about nothing.
   */
  workLimits: z
    .array(
      z.object({
        employeeId: z.guid(),
        name: z.string(),
        avatarColor: z.number().int().nullable().optional(),
        // The weeks involved, day by day; an older server sends none.
        days: z
          .array(z.object({ dateKey: z.string().date(), hours: z.number().nullable() }))
          .default([]),
        breaks: z.array(
          z.discriminatedUnion("limit", [
            z.object({
              limit: z.literal("row"),
              days: z.number().int(),
              start: z.string().date(),
              end: z.string().date(),
            }),
            z.object({
              limit: z.literal("week"),
              days: z.number().int(),
              start: z.string().date(),
              end: z.string().date(),
            }),
            z.object({
              limit: z.literal("hours"),
              hours: z.number(),
              start: z.string().date(),
              end: z.string().date(),
            }),
          ]),
        ),
      }),
    )
    .nullable()
    .optional(),
});

// Same thresholds as web's computeOpenShifts (apps/web/src/lib/
// dashboard-stats.ts, via @dubgrid/schedule-core's classifyOpenShiftUrgency):
// "high" -> today/tomorrow, "medium" -> within 3 days, else "low". Nullable/
// defaulted so this stays additive against an older shipped mobile client
// during a staged rollout.
export const mobileOpenShiftUrgencySchema = z.enum(["high", "medium", "low"]);

export const mobileOpenShiftSchema = z.object({
  id: z.string(),
  date: z.string().date(),
  focusAreaId: z.number().int(),
  focusAreaName: z.string().nullable(),
  needed: z.number().int().positive(),
  urgency: mobileOpenShiftUrgencySchema.nullable().default(null),
  state: scheduleCellStateSchema,
  presentation: resolvedSchedulePresentationSchema,
  canVolunteer: z.boolean().default(true),
  volunteerBlockReason: z.string().nullable().default(null),
});

export const mobileShiftRequestsResponseSchema = z.object({
  requests: z.array(mobileShiftRequestSchema),
  openShifts: z.array(mobileOpenShiftSchema).default([]),
});

export const mobileShiftRequestHistoryCursorSchema = z.object({
  createdAt: z.string().datetime({ offset: true }),
  id: z.guid(),
});

export const mobileShiftRequestHistoryQuerySchema = z
  .object({
    limit: z.coerce.number().int().positive().max(100).optional(),
    cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
    cursorId: z.guid().optional(),
    /** Anything about a request: a person, a day, a kind, a shift. */
    search: z.string().trim().max(100).optional(),
    /** Only approved requests, or only those that weren't. */
    outcome: z.enum(["approved", "not_approved"]).optional(),
    /** Just this request, for an alert or a link that names one. */
    requestId: z.guid().optional(),
  })
  .refine((query) => Boolean(query.cursorCreatedAt) === Boolean(query.cursorId), {
    message: "Both cursor fields are required",
    path: ["cursorCreatedAt"],
  });

export const mobileShiftRequestHistoryResponseSchema = z.object({
  requests: z.array(mobileShiftRequestSchema),
  nextCursor: mobileShiftRequestHistoryCursorSchema.nullable(),
  /** On a first page: how many match the search, in all and approved, whatever the outcome. */
  counts: z
    .object({ all: z.number().int().nonnegative(), approved: z.number().int().nonnegative() })
    .nullable()
    .optional(),
});

// ── Admin/super_admin dashboard (mobile home view) ──────────────────────────
// Mirrors web's SuperAdminDashboard/AdminDashboard metrics: per-section
// coverage with its daily required-vs-filled grid, the same four activity
// event types, staff hours, the action queue, and (for schedule editors) the
// draft summary. See dashboard-stats.ts on web for the reference math.

export const mobileDashboardCoverageDaySchema = z.object({
  dateKey: z.string().date(),
  filledCount: z.number().int().nonnegative(),
  requiredCount: z.number().int().nonnegative(),
  status: z.enum(["green", "amber", "red", "none"]),
});

export const mobileDashboardCoverageSectionSchema = z.object({
  focusAreaId: z.number().int(),
  focusAreaName: z.string(),
  requiredTotal: z.number().int(),
  filledTotal: z.number().int(),
  pct: z.number().int(),
  openSlots: z.number().int(),
  // One entry per day of the range, the same required-vs-filled grid web's
  // expanded coverage panel shows. Defaulted so an older payload still parses.
  daily: z.array(mobileDashboardCoverageDaySchema).default([]),
});

// Same 4 event types as web's dashboard activity feed (apps/web/src/lib/
// dashboard-stats.ts's buildActivityFeed) — powers the mobile expanded
// activity screen's type filter.
export const mobileDashboardActivityTypeSchema = z.enum([
  "publish",
  "shift_change",
  "request",
  "user_signup",
]);

export const mobileDashboardActivityItemSchema = z.object({
  id: z.string(),
  type: mobileDashboardActivityTypeSchema,
  description: z.string(),
  timestamp: z.string(),
});

export const mobileDashboardStaffHoursEntrySchema = z.object({
  employeeId: z.guid(),
  employeeName: z.string(),
  totalHours: z.number(),
  overtimeHours: z.number(),
  // The focus area the employee logged the most hours in this period —
  // powers the mobile expanded "Overtime watch" screen's focus-area filter,
  // matching web's ExpandedStaffHours.tsx.
  focusAreaId: z.number().int().nullable().default(null),
  focusAreaName: z.string().nullable().default(null),
});

// Everyone scheduled in the week, busiest first: the Team view's Hours card
// sets each against the 40-hour mark, with the days they work.
export const mobileDashboardTeamHoursEntrySchema = z.object({
  employeeId: z.guid(),
  employeeName: z.string(),
  employeeAvatarColor: z.number().int().nullable().optional(),
  totalHours: z.number(),
  daysWorked: z.number().int().nonnegative(),
  // Each day's hours from the range's first day on, 0 for a day off. Older
  // servers send none.
  dailyHours: z.array(z.number().nonnegative()).default([]),
  // Each day, whether they work it: a shiftless job carries no hours but is a
  // day worked. Older servers send none; then a day with hours is worked.
  dailyWorked: z.array(z.boolean()).default([]),
});

// The latest publish that touched the week. The name is null where the
// organization hides the publisher from this viewer.
export const mobileDashboardLastPublishedSchema = z.object({
  publishedAt: z.string(),
  publisherName: z.string().nullable(),
});

// Simplified port of web's DashboardHero: a headline/description summary plus
// a handful of top-line metrics. Coverage and open gaps use the shared
// coverage-engine path; draft information stays separate because it is only
// visible to members authorized to edit schedule drafts.
export const mobileDashboardHeroSummarySchema = z.object({
  statusLabel: z.string(),
  title: z.string(),
  description: z.string(),
});

export const mobileDashboardDraftSummarySchema = z
  .object({
    newCount: z.number().int().nonnegative(),
    modifiedCount: z.number().int().nonnegative(),
    deletedCount: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  })
  .refine(
    (summary) => summary.total === summary.newCount + summary.modifiedCount + summary.deletedCount,
    {
      message: "Draft summary total must equal the sum of its classifications",
      path: ["total"],
    },
  );

// How much of the period is published. Coverage is measured on published
// dates only, so an unpublished period has nothing to measure.
export const mobileCoverageWindowSchema = z.enum(["published", "partial", "unpublished"]);

export const mobileDashboardMetricsSchema = z.object({
  // Null when there is nothing to measure: no coverage requirements, or no
  // published date in the period (coverageWindow says which).
  coveragePct: z.number().int().nullable(),
  // Optional so a client keeps parsing a server that predates it; absent
  // reads as "published".
  coverageWindow: mobileCoverageWindowSchema.optional(),
  openGapCount: z.number().int(),
  pendingApprovalsCount: z.number().int(),
  // Null is intentional redaction for members without schedule-edit access.
  // A zero total is an authorized, observable absence of draft changes.
  draftSummary: mobileDashboardDraftSummarySchema.nullable(),
});

export const mobileDashboardResponseSchema = z.object({
  range: z.object({
    startDate: z.string().date(),
    endDate: z.string().date(),
  }),
  overtimeThresholdHours: z.number().int().positive(),
  heroSummary: mobileDashboardHeroSummarySchema,
  metrics: mobileDashboardMetricsSchema,
  coverageBySection: z.array(mobileDashboardCoverageSectionSchema),
  openShifts: z.array(mobileOpenShiftSchema),
  activity: z.array(mobileDashboardActivityItemSchema),
  staffHours: z.array(mobileDashboardStaffHoursEntrySchema),
  // Defaulted so an app keeps parsing a server that predates them.
  teamHours: z.array(mobileDashboardTeamHoursEntrySchema).default([]),
  lastPublished: mobileDashboardLastPublishedSchema.nullable().default(null),
  actionQueue: z.array(mobileShiftRequestSchema),
});

export const mobileCreateShiftRequestBodySchema = z
  .object({
    type: mobileShiftRequestTypeSchema,
    requesterEmpId: z.guid(),
    requesterShiftDate: z.string().date(),
    requesterSegmentIndex: z.number().int().nonnegative().optional(),
    targetEmpId: z.guid().optional(),
    targetShiftDate: z.string().date().optional(),
    targetSegmentIndex: z.number().int().nonnegative().optional(),
    absenceTypeId: z.number().int().optional(),
  })
  .superRefine((value, ctx) => {
    const isTargetedPickup = value.type === "pickup" && value.targetEmpId && value.targetShiftDate;
    const hasTargetedPickupField =
      value.type === "pickup" &&
      (value.targetEmpId != null || value.targetShiftDate != null || value.absenceTypeId != null);

    if (value.absenceTypeId != null && value.type !== "calloff" && value.type !== "pickup") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only calloff and targeted pickup requests can include an absence type",
        path: ["absenceTypeId"],
      });
    }

    if (hasTargetedPickupField && !isTargetedPickup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Targeted pickup requests require a target employee, target shift date, and absence type",
        path: ["targetEmpId"],
      });
    }

    if (isTargetedPickup && value.absenceTypeId == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Targeted pickup requests require an absence type",
        path: ["absenceTypeId"],
      });
    }

    if (isTargetedPickup && value.targetShiftDate !== value.requesterShiftDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Targeted pickup requests must target the requester shift date",
        path: ["targetShiftDate"],
      });
    }
  });

/** Why a request waits for a manager where approval isn't required; unknown reasons read as none. */
const shiftRequestWaitReasonSchema = z.enum(["work_limits"]).nullable().catch(null).default(null);

export const mobileCreateShiftRequestResponseSchema = z.object({
  requestId: z.guid(),
  // Settled on the spot because an approver was party to it. Defaulted so
  // an older server's response still parses as "pending".
  autoApproved: z.boolean().default(false),
  waitingBecause: shiftRequestWaitReasonSchema,
});

export const mobileUpdateShiftRequestBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("claim"),
    claimerEmpId: z.guid(),
  }),
  z.object({
    action: z.literal("respond"),
    empId: z.guid(),
    accept: z.boolean(),
  }),
  z.object({
    action: z.literal("resolve"),
    approved: z.boolean(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("cancel"),
    empId: z.guid(),
    note: z.string().trim().max(1000).optional(),
  }),
  z.object({
    action: z.literal("volunteer_open_shift"),
    empId: z.guid(),
    shiftDate: z.string().date(),
    focusAreaId: z.number().int(),
    state: scheduleCellStateSchema,
  }),
]);

export const mobileUpdateShiftRequestResponseSchema = z.object({
  success: z.literal(true),
  autoApproved: z.boolean().default(false),
  waitingBecause: shiftRequestWaitReasonSchema,
});

export const mobilePersonSchema = z.object({
  id: z.guid(),
  /**
   * This and `employmentType` are HR facts for staff managers: a colleague's
   * record leaves both out for anyone else (owner, 2026-11-14), so neither
   * takes a default the app would show as theirs.
   */
  employeeNumber: z.number().int().optional(),
  firstName: z.string(),
  lastName: z.string(),
  /** Their avatar color in this organization (155); absent from an older server. */
  avatarColor: z.number().int().nullable().optional(),
  employmentType: z.enum(["full_time", "part_time"]).optional(),
  phone: z.string(),
  email: z.string(),
  status: z.enum(["active", "inactive", "removed"]),
  orgRole: z.enum(["super_admin", "admin", "user"]).nullable().default(null),
  certificationId: z.number().int().nullable().default(null),
  roleIds: z.array(z.number().int()).default([]),
  seniority: z.number().int().default(0),
  focusAreaIds: z.array(z.number().int()),
  departmentIds: z.array(z.number().int()).default([]),
  deptAdminIds: z.array(z.number().int()).default([]),
  managementDepartmentIds: z.array(z.number().int()).default([]),
  managementDeptAdminIds: z.array(z.number().int()).default([]),
  contactNotes: z.string().default(""),
  statusChangedAt: z.string().nullable().default(null),
  statusNote: z.string().default(""),
  /** An Away person's first day back (YYYY-MM-DD), or null. */
  awayUntil: z.string().date().nullable().default(null),
  /** The absence their away days hold, or null. */
  awayAbsenceTypeId: z.number().int().nullable().default(null),
  /** When their access was suspended, or null. */
  suspendedAt: z.string().nullable().default(null),
  /** A suspended person's first day with access again (YYYY-MM-DD, 51g3), or null. */
  suspendedUntil: z.string().date().nullable().default(null),
  /** A status change planned for a later date (51g), or null. */
  plannedStatus: z.enum(["away", "removed", "suspended", "active"]).nullable().default(null),
  /** The planned change's first day (YYYY-MM-DD); for a last day, the day after it. */
  plannedFrom: z.string().date().nullable().default(null),
  /** The first day back from a planned Away or suspension (YYYY-MM-DD), or null. */
  plannedUntil: z.string().date().nullable().default(null),
  /** The absence a planned Away's days hold, or null. */
  plannedAbsenceTypeId: z.number().int().nullable().default(null),
  /** Their first day (YYYY-MM-DD, 51g4): no day before it can be scheduled; null when not set. */
  firstDay: z.string().date().nullable().default(null),
  userId: z.guid().nullable().default(null),
  version: z.number().int().nonnegative().default(0),
  /**
   * The linked membership row's `updated_at`, for optimistic concurrency on the
   * management-access write path. `version` covers the employees row only, and
   * management access lives on the membership, so the two need separate guards.
   */
  membershipUpdatedAt: z.string().nullable().default(null),
  /** An Admin's stored permissions, for the Permissions screen; null for any other tier. */
  adminPermissions: z.record(z.string(), z.boolean()).nullable().default(null),
  /** An Admin's permissions, as granted of total; null for any other tier. */
  adminPermissionCount: z
    .object({ granted: z.number().int().nonnegative(), total: z.number().int().nonnegative() })
    .nullable()
    .default(null),
  pendingInvitation: z
    .object({
      id: z.guid(),
      email: z.string().email(),
      expiresAt: z.string(),
      updatedAt: z.string().nullable(),
      /** The org role this invite grants once accepted. */
      roleToAssign: mobileRoleSchema.nullable().default(null),
    })
    .nullable()
    .default(null),
});

export const mobilePeopleResponseSchema = z.object({
  people: z.array(mobilePersonSchema),
});

export const mobilePersonResponseSchema = z.object({
  person: mobilePersonSchema,
});

export const mobilePersonUpdateBodySchema = z.object({
  expectedVersion: z.number().int().nonnegative(),
  firstName: staffNameSchema,
  lastName: staffNameSchema,
  phone: optionalUsPhoneSchema,
  email: optionalStaffEmailSchema,
  contactNotes: staffNotesSchema,
  employmentType: z.enum(["full_time", "part_time"]).optional(),
  certificationId: z.number().int().nullable(),
  // No .min(1) here: someone who also holds management access can come off
  // the schedule entirely. The server enforces "at least one, unless they
  // have management access to fall back on" via requireFocusArea.
  focusAreaIds: z.array(z.number().int()),
  roleIds: z.array(z.number().int()),
  departmentIds: z.array(z.number().int()),
  /** What to do with their upcoming shifts in focus areas they come off (51i). */
  focusAreaShifts: z.enum(["clear", "keep"]).optional(),
});

export const mobilePersonUpdateResponseSchema = z.object({
  success: z.literal(true),
  person: mobilePersonSchema,
  /** Set when the save went through but clearing their shifts didn't. */
  focusAreaShiftsNotCleared: z.string().optional(),
});

export const mobilePersonCreateBodySchema = z.object({
  firstName: staffNameSchema,
  lastName: staffNameSchema,
  employmentType: z.enum(["full_time", "part_time"]).default("full_time"),
  certificationId: z.number().int().nullable(),
  focusAreaIds: z.array(z.number().int()).min(1),
  email: optionalStaffEmailSchema,
  /** Their first day (YYYY-MM-DD, 51g4); no day before it can be scheduled. */
  firstDay: z.string().date().nullable().optional(),
});

export const mobilePersonCreateResponseSchema = z.object({
  success: z.literal(true),
  person: mobilePersonSchema,
});

export const mobileBillingAccessStateSchema = z.enum([
  "active",
  "trial_pending",
  "trialing",
  "trial_ending_soon",
  "trial_grace",
  "payment_attention_required",
  "locked",
  "suspended",
  "paused",
]);

export const mobileOrgStatusStateSchema = z.union([
  mobileBillingAccessStateSchema,
  z.literal("unavailable"),
]);

export const mobileOrgStatusResponseSchema = z.object({
  state: mobileOrgStatusStateSchema,
  isLocked: z.boolean(),
  trialGraceEndsAt: z.string().nullable(),
  orgRole: mobileRoleSchema,
});

export const mobilePersonStatusUpdateBodySchema = z.object({
  action: z.enum([
    "deactivate",
    "activate",
    "remove",
    "setReturnDate",
    "suspend",
    "reinstate",
    "setSuspendedUntil",
    "setPlannedChange",
    "cancelPlannedChange",
  ]),
  expectedVersion: z.number().int().nonnegative(),
  note: z.string().trim().max(500).optional(),
  /**
   * Mark away: an optional first day back. setReturnDate: the new one, or null
   * to clear it. Suspend, setSuspendedUntil and a planned suspension's
   * setPlannedChange: the first day with access again (51g3), or null for none.
   */
  returnDate: z.string().date().nullable().optional(),
  /** The absence their away days hold, or null; left out of setReturnDate, it stays. */
  absenceTypeId: z.number().int().positive().nullable().optional(),
  /**
   * Mark away, Suspend, Restore (`activate` for someone Offboarded) and
   * setPlannedChange: the first day. A day after today plans the change
   * (51g1, 51g3, 51l); today or left out starts it now.
   */
  startDate: z.string().date().nullable().optional(),
  /**
   * Offboard and setPlannedChange on a planned last day: their last day
   * (51g2). From today on, it offboards them the day after instead of now.
   */
  lastDay: z.string().date().nullable().optional(),
});

export const mobilePersonStatusUpdateResponseSchema = z.object({
  success: z.literal(true),
  person: mobilePersonSchema,
});

export const mobilePersonInvitationCreateBodySchema = z.object({
  email: z.string().trim().email(),
  /** The access role the invite grants; Super Admin only from a Super Admin. */
  orgRole: mobileRoleSchema.default("user"),
  /** An Admin invite's permissions, set by a Super Admin before it goes out. */
  adminPermissions: z.record(z.string(), z.boolean()).optional(),
  linkExistingAccount: z.boolean().optional(),
  reconcileName: z.boolean().optional(),
});

export const mobilePersonInvitationActionBodySchema = z.object({
  invitationId: z.guid(),
  expectedUpdatedAt: z.string().nullable(),
});

export const mobilePersonInvitationResponseSchema = z.object({
  success: z.literal(true),
  result: z
    .enum(["invitation_sent", "invitation_resent", "invitation_revoked", "account_linked"])
    .optional(),
  person: mobilePersonSchema,
});

/**
 * Management access for someone who already has a staff profile. Which branch
 * the server takes is decided server-side by whether the staff row is linked to
 * an account: a linked person gets their membership updated, an unlinked one
 * gets an invitation carrying the role and departments.
 */
export const mobileManagementAccessBodySchema = z.object({
  orgRole: mobileRoleSchema,
  managementDepartmentIds: z.array(z.number().int()).min(1),
  /** Only read on the invitation branch; a linked account uses its own email. */
  email: z.string().trim().email().optional(),
  expectedMembershipUpdatedAt: z.string().nullable().default(null),
  expectedInvitationUpdatedAt: z.string().nullable().default(null),
});

export const mobileManagementAccessRemoveBodySchema = z.object({
  expectedMembershipUpdatedAt: z.string().nullable().default(null),
  expectedInvitationUpdatedAt: z.string().nullable().default(null),
});

export const mobileManagementAccessResponseSchema = z.object({
  success: z.literal(true),
  result: z.enum(["membership_updated", "invitation_sent", "access_removed"]),
  person: mobilePersonSchema,
});

/**
 * The org role on its own, with no departments attached. Management access is a
 * separate fact about a person, so a role change must not be able to alter it:
 * the body carries no department ids at all, and the server keeps whatever the
 * membership or invitation already had.
 */
export const mobilePersonOrgRoleBodySchema = z.object({
  orgRole: mobileRoleSchema,
  expectedMembershipUpdatedAt: z.string().nullable().default(null),
  expectedInvitationUpdatedAt: z.string().nullable().default(null),
});

export const mobilePersonOrgRoleResponseSchema = z.object({
  success: z.literal(true),
  result: z.enum(["membership_updated", "invitation_replaced", "unchanged"]),
  person: mobilePersonSchema,
});

/**
 * Move to a new email: for a joined person who lost their mailbox. The record
 * leaves its sign-in and an invite goes to the new address at the same role.
 */
export const mobilePersonMoveEmailBodySchema = z.object({
  email: z.string().trim().min(1),
  expectedVersion: z.number().int().nonnegative(),
});

export const mobilePersonMoveEmailResponseSchema = z.object({
  success: z.literal(true),
  person: mobilePersonSchema,
  /** False when the move stood but the invite email didn't send. */
  invited: z.boolean(),
});

/** The email a moved person can go back to; null when there is none or the caller can't do it. */
export const mobilePersonMoveBackStateSchema = z.object({ email: z.string().nullable() });

export const mobilePersonMoveBackBodySchema = z.object({
  expectedVersion: z.number().int().nonnegative(),
});

export const mobilePersonMoveBackResponseSchema = z.object({
  success: z.literal(true),
  person: mobilePersonSchema,
});

/** An Admin's permissions, set from the app's Permissions screen. */
export const mobilePersonPermissionsBodySchema = z.object({
  adminPermissions: z.record(z.string(), z.boolean()),
  expectedMembershipUpdatedAt: z.string().nullable(),
});

export const mobilePersonPermissionsResponseSchema = z.object({
  success: z.literal(true),
  person: mobilePersonSchema,
});

/**
 * Someone on the management roster. Deliberately not a `MobilePerson`: a
 * management user may have no staff profile at all (and a pending one has no
 * account either), so there is no employee UUID to key them by. `id` is a
 * composite the server understands — `u:<userId>` for a member, `inv:<id>` for
 * a pending invitation — mirroring the directory RPC's own person_id.
 */
export const mobileManagementUserSchema = z.object({
  id: z.string().min(1),
  source: z.enum(["member", "pending_invite"]),
  userId: z.guid().nullable().default(null),
  /** Set when they also have a staff profile, so the app can link across. */
  employeeId: z.guid().nullable().default(null),
  employeeStatus: z.enum(["active", "inactive", "removed"]).nullable().default(null),
  /** Their staff profile's avatar color (155); null without one. */
  avatarColor: z.number().int().nullable().optional(),
  firstName: z.string().default(""),
  lastName: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  orgRole: mobileRoleSchema.nullable().default(null),
  managementDepartmentIds: z.array(z.number().int()).default([]),
  managementDeptAdminIds: z.array(z.number().int()).default([]),
  /** Optimistic-concurrency guard for whichever row backs this person. */
  updatedAt: z.string().nullable().default(null),
  invitationId: z.guid().nullable().default(null),
  invitationExpiresAt: z.string().nullable().default(null),
});

export const mobileManagementUsersResponseSchema = z.object({
  managementUsers: z.array(mobileManagementUserSchema),
});

export const mobileManagementUserUpdateBodySchema = z.object({
  orgRole: mobileRoleSchema,
  managementDepartmentIds: z.array(z.number().int()).min(1),
  expectedUpdatedAt: z.string().nullable().default(null),
});

export const mobileManagementUserRemoveBodySchema = z.object({
  expectedUpdatedAt: z.string().nullable().default(null),
});

/** Invite someone straight into management, with no staff profile behind it. */
export const mobileManagementUserInviteBodySchema = z.object({
  email: z.string().trim().email(),
  firstName: staffNameSchema,
  lastName: staffNameSchema,
  phone: optionalUsPhoneSchema.default(""),
  orgRole: mobileRoleSchema,
  adminPermissions: z.record(z.string(), z.boolean()).optional(),
  managementDepartmentIds: z.array(z.number().int()).min(1),
});

export const mobileManagementUserInvitationActionBodySchema = z.object({
  action: z.enum(["resend", "revoke"]),
  expectedUpdatedAt: z.string().nullable().default(null),
});

export const mobileManagementUserResponseSchema = z.object({
  success: z.literal(true),
  result: z.enum([
    "membership_updated",
    "invitation_sent",
    "invitation_resent",
    "invitation_revoked",
    "access_removed",
  ]),
  managementUser: mobileManagementUserSchema.nullable().default(null),
});

export const mobileNotificationPrioritySchema = z.enum(["low", "normal", "high", "critical"]);

export const mobileNotificationSchema = z.object({
  id: z.guid(),
  type: z.enum([
    "impersonation_start",
    "impersonation_end",
    "system",
    "shift_change",
    "schedule_published",
    "shift_request_new",
    "shift_request_approved",
    "shift_request_rejected",
    "shift_request_expired",
    // schedule (non-publish flows)
    "recurring_shift_updated",
    "shift_series_updated",
    "schedule_note_published",
    "recurring_schedules_applied",
    // membership lifecycle
    "invitation_received",
    "invitation_accepted",
    "invitation_revoked",
    "invitation_resent",
    "invitation_expired",
    "membership_removed",
    "admin_permissions_changed",
    "member_dept_changed",
    // employee + org account
    "employee_created",
    "employee_status_changed",
    "employee_profile_changed",
    "org_settings_changed",
    "org_suspended",
    "org_unsuspended",
    // billing
    "billing_subscription_changed",
    "billing_payment_failed",
    "billing_payment_succeeded",
    "billing_trial_ending_soon",
    "billing_trial_expired",
    "billing_access_locked",
    // security
    "security_email_changed",
    "security_password_changed",
    "security_mfa_changed",
    "security_new_device",
    "security_session_revoked",
    "security_team_changed",
    "platform_weekly_summary",
    "platform_job_problem",
    // platform / gridmaster (org lifecycle events, org_id = NULL; mobile has
    // no gridmaster role today, kept for schema parity with web)
    "org_created",
    "org_trial_started",
    "org_archived",
    "org_restored",
    "org_subscription_converted",
    "org_subscription_canceled",
    "org_payment_failed",
  ]),
  channel: z.enum(["in_app", "email"]),
  category: z.string().nullable(),
  priority: mobileNotificationPrioritySchema,
  title: z.string(),
  message: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  readAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const mobileNotificationsCursorSchema = z.object({
  createdAt: z.string(),
  id: z.guid(),
});

export const mobileNotificationsQuerySchema = z.object({
  /** One alert by id, for a deep link whose target may sit far past the first page. */
  id: z.guid().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  cursorCreatedAt: z.string().optional(),
  cursorId: z.guid().optional(),
  category: z.string().min(1).max(64).optional(),
  type: z.string().min(1).max(64).optional(),
  priority: mobileNotificationPrioritySchema.optional(),
  read: z.enum(["read", "unread"]).optional(),
  search: z.string().min(1).max(200).optional(),
  archived: z.enum(["inbox", "archived", "any"]).optional(),
  sort: z.enum(["asc", "desc"]).optional(),
});

export const mobileNotificationsResponseSchema = z.object({
  unreadCount: z.number().int().nonnegative(),
  notifications: z.array(mobileNotificationSchema),
  nextCursor: mobileNotificationsCursorSchema.nullable(),
});

export const mobileNotificationReadResponseSchema = z.object({
  success: z.literal(true),
  unreadCount: z.number().int().nonnegative(),
});

export const mobileNotificationBulkActionSchema = z.enum([
  "read",
  "unread",
  "archive",
  "unarchive",
]);

export const mobileNotificationBulkBodySchema = z.object({
  ids: z.array(z.guid()).min(1).max(200),
  action: mobileNotificationBulkActionSchema,
});

export const mobileNotificationBulkResponseSchema = z.object({
  success: z.literal(true),
  unreadCount: z.number().int().nonnegative(),
  updatedCount: z.number().int().nonnegative(),
});

export const mobileNotificationFacetsSchema = z.object({
  totalInbox: z.number().int().nonnegative(),
  totalUnread: z.number().int().nonnegative(),
  totalArchived: z.number().int().nonnegative(),
  byCategory: z.record(z.string(), z.number().int().nonnegative()),
  byPriority: z.record(z.string(), z.number().int().nonnegative()),
});

export const mobilePushTokenBodySchema = z.object({
  platform: mobilePlatformSchema,
  expoPushToken: z.string().min(8),
  disabled: z.boolean().optional(),
});

export const mobilePushTokenResponseSchema = z.object({
  success: z.literal(true),
});

export type MobileBootstrapResponse = z.infer<typeof mobileBootstrapResponseSchema>;
export type MobileTermsAcceptanceResponse = z.infer<typeof mobileTermsAcceptanceResponseSchema>;
export type MobileProfileResponse = z.infer<typeof mobileProfileResponseSchema>;
export type MobileProfileAccountUpdateBody = z.infer<typeof mobileProfileAccountUpdateBodySchema>;
export type MobileProfilePhoneUpdateBody = z.infer<typeof mobileProfilePhoneUpdateBodySchema>;
export type MobileProfileMfaStatusUpdateBody = z.infer<
  typeof mobileProfileMfaStatusUpdateBodySchema
>;
export type MobilePersonCreateBody = z.infer<typeof mobilePersonCreateBodySchema>;
export type MobileOrgStatusResponse = z.infer<typeof mobileOrgStatusResponseSchema>;
export type MobileProfileChangeRequest = z.infer<typeof mobileProfileChangeRequestSchema>;
export type MobileProfileChangeRequestCreateBody = z.infer<
  typeof mobileProfileChangeRequestCreateBodySchema
>;
export type MobileProfileChangeRequestActionBody = z.infer<
  typeof mobileProfileChangeRequestActionBodySchema
>;
export type MobileNotificationPreferences = z.infer<typeof mobileNotificationPreferencesSchema>;
export type MobileProfileSession = z.infer<typeof mobileProfileSessionSchema>;
export type MobileAuthSession = z.infer<typeof mobileAuthSessionSchema>;
export type MobileAuthLoginResponse = z.infer<typeof mobileAuthLoginResponseSchema>;
export type MobileAuthLoginBody = z.infer<typeof mobileAuthLoginBodySchema>;
export type MobileAbsenceType = z.infer<typeof mobileAbsenceTypeSchema>;
export type MobileFocusArea = z.infer<typeof mobileFocusAreaSchema>;
export type MobileNamedItem = z.infer<typeof mobileNamedItemSchema>;
export type MobileBootstrapRole = z.infer<typeof mobileBootstrapRoleSchema>;
export type MobileDepartment = z.infer<typeof mobileDepartmentSchema>;
export type MobileScheduleRange = z.infer<typeof mobileMeScheduleResponseSchema>["range"];
export type MobileScheduleEntrySegment = z.infer<typeof mobileScheduleEntrySegmentSchema>;
export type MobileScheduleEntry = z.infer<typeof mobileScheduleEntrySchema>;
export type ScheduleChangesResponse = z.infer<typeof scheduleChangesResponseSchema>;
export type ShiftChangeFieldsPayload = z.infer<typeof shiftChangeFieldsSchema>;
export type MobileScheduleIndicator = z.infer<typeof mobileScheduleIndicatorSchema>;
export type MobileIndicatorType = z.infer<typeof mobileIndicatorTypeSchema>;
export type MobileShiftRequest = z.infer<typeof mobileShiftRequestSchema>;
export type MobileShiftRequestHistoryCursor = z.infer<typeof mobileShiftRequestHistoryCursorSchema>;
export type MobileShiftRequestHistoryQuery = z.infer<typeof mobileShiftRequestHistoryQuerySchema>;
export type MobileShiftRequestHistoryResponse = z.infer<
  typeof mobileShiftRequestHistoryResponseSchema
>;
export type MobileOpenShift = z.infer<typeof mobileOpenShiftSchema>;
export type MobileDashboardResponse = z.infer<typeof mobileDashboardResponseSchema>;
export type MobileCoverageWindow = z.infer<typeof mobileCoverageWindowSchema>;
export type MobileNotification = z.infer<typeof mobileNotificationSchema>;
export type MobileNotificationPriority = z.infer<typeof mobileNotificationPrioritySchema>;
export type MobileNotificationsQuery = z.infer<typeof mobileNotificationsQuerySchema>;
export type MobileNotificationsCursor = z.infer<typeof mobileNotificationsCursorSchema>;
export type MobileNotificationsResponse = z.infer<typeof mobileNotificationsResponseSchema>;
export type MobileNotificationBulkAction = z.infer<typeof mobileNotificationBulkActionSchema>;
export type MobileNotificationBulkBody = z.infer<typeof mobileNotificationBulkBodySchema>;
export type MobileNotificationBulkResponse = z.infer<typeof mobileNotificationBulkResponseSchema>;
export type MobileNotificationFacets = z.infer<typeof mobileNotificationFacetsSchema>;
export type MobilePerson = z.infer<typeof mobilePersonSchema>;
export type MobilePersonUpdateBody = z.infer<typeof mobilePersonUpdateBodySchema>;
export type MobileCreateShiftRequestBody = z.infer<typeof mobileCreateShiftRequestBodySchema>;
export type MobileUpdateShiftRequestBody = z.infer<typeof mobileUpdateShiftRequestBodySchema>;
export type MobilePersonStatusUpdateBody = z.infer<typeof mobilePersonStatusUpdateBodySchema>;
export type MobilePersonInvitationCreateBody = z.input<
  typeof mobilePersonInvitationCreateBodySchema
>;
export type MobilePersonInvitationActionBody = z.infer<
  typeof mobilePersonInvitationActionBodySchema
>;
export type MobileManagementAccessBody = z.infer<typeof mobileManagementAccessBodySchema>;
export type MobileManagementAccessRemoveBody = z.infer<
  typeof mobileManagementAccessRemoveBodySchema
>;
export type MobileManagementAccessResponse = z.infer<typeof mobileManagementAccessResponseSchema>;
export type MobilePersonOrgRoleBody = z.infer<typeof mobilePersonOrgRoleBodySchema>;
export type MobilePersonOrgRoleResponse = z.infer<typeof mobilePersonOrgRoleResponseSchema>;
export type MobilePersonMoveEmailBody = z.infer<typeof mobilePersonMoveEmailBodySchema>;
export type MobilePersonMoveBackBody = z.infer<typeof mobilePersonMoveBackBodySchema>;
export type MobilePersonMoveEmailResponse = z.infer<typeof mobilePersonMoveEmailResponseSchema>;
export type MobilePersonPermissionsBody = z.infer<typeof mobilePersonPermissionsBodySchema>;
export type MobileManagementUser = z.infer<typeof mobileManagementUserSchema>;
export type MobileManagementUsersResponse = z.infer<typeof mobileManagementUsersResponseSchema>;
export type MobileManagementUserUpdateBody = z.infer<typeof mobileManagementUserUpdateBodySchema>;
export type MobileManagementUserRemoveBody = z.infer<typeof mobileManagementUserRemoveBodySchema>;
export type MobileManagementUserInviteBody = z.infer<typeof mobileManagementUserInviteBodySchema>;
export type MobileManagementUserInvitationActionBody = z.infer<
  typeof mobileManagementUserInvitationActionBodySchema
>;
export type MobileManagementUserResponse = z.infer<typeof mobileManagementUserResponseSchema>;
