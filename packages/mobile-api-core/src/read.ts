import type {
  MobileAbsenceType,
  MobileBootstrapResponse,
  MobileDepartment,
  MobileFocusArea,
  MobileIndicatorType,
  MobileNamedItem,
  MobileBootstrapRole,
  MobileNotification,
  MobileNotificationPriority,
  MobileNotificationsCursor,
  MobileNotificationsQuery,
  MobilePerson,
  MobileScheduleEntry,
  MobileScheduleIndicator,
  MobileScheduleRange,
} from "@dubgrid/contracts";
import { COLLEAGUE_STATUS_BLANKS, hasAcceptedCurrentTerms } from "@dubgrid/domain";
import {
  canSeeDraftScheduleNotes,
  scheduleNotesForViewer,
  type ScheduleNoteStatus,
} from "@dubgrid/schedule-core";
import type { Organization, PlatformRole } from "@dubgrid/domain";
import { scheduleViewerVisibility } from "@dubgrid/authz";
import type { SupabaseClient } from "@supabase/supabase-js";

export class MobileApiAuthorizationError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "MobileApiAuthorizationError";
  }
}

type MobileLinkedEmployee = NonNullable<MobileBootstrapResponse["linkedEmployee"]>;

type MobileUserLike = {
  id: string;
  email?: string | null;
  user_metadata?: {
    first_name?: unknown;
    last_name?: unknown;
  } | null;
};

type MobileMembershipLike = {
  orgId: string;
  orgName: string;
  orgSlug: string | null;
  orgRole: string;
  platformRole: PlatformRole;
};

// `canManageManagementAccess` and `canEditScheduleIndicators` are omitted
// deliberately: neither is an admin permission the auth context carries. The
// payload built below derives them from `canManageUsers` and `canEditNotes`.
type MobilePermissionsLike = Omit<
  MobileBootstrapResponse["permissions"],
  "canManageManagementAccess" | "canEditScheduleIndicators"
> & {
  role: string;
  level: number;
  canEditShifts: boolean;
  canApproveShiftRequests: boolean;
  canManageEmployees: boolean;
  canViewStaff: boolean;
  /** authz derives this as super_admin-or-gridmaster, which is the same gate. */
  canManageUsers: boolean;
};

type MobileServiceContext = {
  currentOrg: Pick<Organization, "id">;
  serviceClient: SupabaseClient;
};

type MobileNotificationContext = {
  userClient: SupabaseClient;
};

export type MobileBootstrapContext = MobileServiceContext &
  MobileNotificationContext & {
    currentOrg: Organization;
    memberships: MobileMembershipLike[];
    permissions: MobilePermissionsLike;
    user: MobileUserLike;
  };

type MobilePublisherViewerPermissions = Pick<
  MobilePermissionsLike,
  "canPublishSchedule" | "canEditShifts" | "level"
>;

type MobileScheduleViewerOrg = Pick<
  Organization,
  "id" | "staffSeeShiftChanges" | "staffSeePublisher"
>;

type MobileNoteViewerPermissions = Pick<MobilePermissionsLike, "canEditShifts" | "canEditNotes">;

export type MobileMeScheduleContext = MobileServiceContext & {
  currentOrg: MobileScheduleViewerOrg;
  user: Pick<MobileUserLike, "id">;
  permissions: MobilePublisherViewerPermissions & MobileNoteViewerPermissions;
};

export type MobileOrgScheduleContext = MobileServiceContext & {
  currentOrg: MobileScheduleViewerOrg;
  permissions: Pick<
    MobilePermissionsLike,
    "canViewSchedule" | "canEditShifts" | "canApproveShiftRequests" | "canManageEmployees"
  > &
    MobilePublisherViewerPermissions &
    MobileNoteViewerPermissions;
};

/** A schedule note as the schedule loaders receive it, before the viewer's rule. */
export type MobileScheduleNoteRecord = {
  employeeId: string;
  date: string;
  indicatorTypeId: number;
  focusAreaId: number | null;
  shiftId: number | null;
  jobId: number | null;
  status: ScheduleNoteStatus;
  name: string;
  color: string;
};

const INDICATOR_STATE: Record<ScheduleNoteStatus, MobileScheduleIndicator["state"]> = {
  published: "published",
  draft: "draft_added",
  draft_deleted: "draft_removed",
};

type NoteBearingState = {
  kind: string;
  segments: readonly { shiftId: number | null; jobId: number }[];
} | null;

/**
 * Whether the day as shown has the shift a note belongs to. Mobile shows the
 * published day, so an editor's draft note on a shift only the draft has
 * (Readings on a draft Evening, over a published Off) would otherwise land on
 * the wrong day. An absence or a removed shift carries no notes; a note no
 * shift claims stays on a worked day.
 */
function noteFitsDay(
  note: { shiftId?: number | null; jobId?: number | null },
  state: NoteBearingState | undefined,
): boolean {
  if (!state) return true;
  if (state.kind !== "worked") return false;
  if (note.jobId == null) return true;
  return state.segments.some(
    (segment) =>
      segment.jobId === note.jobId && (segment.shiftId ?? null) === (note.shiftId ?? null),
  );
}

/**
 * Each entry's indicators, as this viewer may see them (42b). The notes were
 * read past the row policy, so the shared rule is what keeps drafts from
 * viewers; a note on a date with no entry has nothing to ride on and is left
 * out, as mobile shows no draft-only shifts.
 */
export function withScheduleIndicators<
  TEntry extends { employeeId: string; date: string; state?: NoteBearingState },
>(
  entries: TEntry[],
  notes: MobileScheduleNoteRecord[],
  permissions: MobileNoteViewerPermissions,
): (TEntry & { indicators: MobileScheduleIndicator[] })[] {
  const byCell = new Map<string, MobileScheduleIndicator[]>();
  for (const note of scheduleNotesForViewer(notes, canSeeDraftScheduleNotes(permissions))) {
    const key = `${note.employeeId}_${note.date}`;
    const list = byCell.get(key) ?? [];
    list.push({
      indicatorTypeId: note.indicatorTypeId,
      focusAreaId: note.focusAreaId,
      shiftId: note.shiftId,
      jobId: note.jobId,
      name: note.name,
      color: note.color,
      state: INDICATOR_STATE[note.status],
    });
    byCell.set(key, list);
  }
  return entries.map((entry) => ({
    ...entry,
    indicators: (byCell.get(`${entry.employeeId}_${entry.date}`) ?? []).filter((note) =>
      noteFitsDay(note, entry.state),
    ),
  }));
}

type ScheduleVisibleEntry = {
  publishedByName: string | null;
  change: {
    kind: string;
    previousPresentation: unknown;
    shiftChange?: unknown;
    fields?: unknown;
    publishedByName?: string | null;
  } | null;
};

/**
 * Withholds what a viewer may not see about a publish (item 46f): who
 * published, and what each shift changed from. The publish time stays for
 * everyone, since it says whether the schedule is current.
 */
export function applyScheduleVisibility<TEntry extends ScheduleVisibleEntry>(
  entries: TEntry[],
  { showChangeDetails, showPublisher }: { showChangeDetails: boolean; showPublisher: boolean },
): TEntry[] {
  if (showChangeDetails && showPublisher) return entries;
  return (
    entries
      // A removed shift's entry is the removed shift itself, so it goes.
      .filter((entry) => showChangeDetails || entry.change?.kind !== "deleted")
      .map((entry) => ({
        ...entry,
        publishedByName: showPublisher ? entry.publishedByName : null,
        change: !entry.change
          ? entry.change
          : {
              ...entry.change,
              ...(showChangeDetails
                ? {}
                : { previousPresentation: null, shiftChange: null, fields: null }),
              ...(showPublisher ? {} : { publishedByName: null }),
            },
      }))
  );
}

/** The same rule for a mobile viewer, from their permissions. The web routes apply it too. */
export function withScheduleVisibility<TEntry extends ScheduleVisibleEntry>(
  entries: TEntry[],
  permissions: MobilePublisherViewerPermissions,
  org: MobileScheduleViewerOrg,
): TEntry[] {
  return applyScheduleVisibility(
    entries,
    scheduleViewerVisibility(
      {
        canEditShifts: permissions.canEditShifts,
        canPublishSchedule: permissions.canPublishSchedule,
        isSuperAdmin: permissions.level >= 3,
        isGridmaster: false,
      },
      org,
    ),
  );
}

export type MobilePeopleContext = MobileServiceContext & {
  permissions: Pick<
    MobilePermissionsLike,
    "canManageEmployees" | "canViewStaff" | "canViewEmployeeDetails"
  >;
  user: Pick<MobileUserLike, "id">;
};

export type MobileNotificationsContext = MobileNotificationContext;

type MobilePersonSource = {
  id: string;
  employeeNumber: number;
  firstName: string;
  lastName: string;
  avatarColor?: number | null;
  employmentType: NonNullable<MobilePerson["employmentType"]>;
  phone: string;
  email: string;
  status: MobilePerson["status"];
  orgRole: MobilePerson["orgRole"];
  certificationId: number | null;
  roleIds: number[];
  seniority: number;
  focusAreaIds: number[];
  departmentIds: number[];
  deptAdminIds: number[];
  managementDepartmentIds: number[];
  managementDeptAdminIds: number[];
  contactNotes: string;
  statusChangedAt: string | null;
  statusNote: string;
  userId: string | null;
  version: number;
  pendingInvitation: MobilePerson["pendingInvitation"];
};

type FetchLinkedEmployeeForUser = (
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string,
) => Promise<MobileLinkedEmployee | null>;

type FetchMobileUnreadNotificationCount = (userClient: SupabaseClient) => Promise<number>;

type FetchTermsAcceptedVersion = (userId: string) => Promise<string | null>;
type FetchMfaReenrollRequired = (userId: string) => Promise<boolean>;

type FetchMobileAbsenceTypes = (
  serviceClient: SupabaseClient,
  orgId: string,
) => Promise<MobileAbsenceType[]>;

type FetchMobileFocusAreas = (
  serviceClient: SupabaseClient,
  orgId: string,
) => Promise<MobileFocusArea[]>;

type FetchMobileNamedItems = (
  serviceClient: SupabaseClient,
  orgId: string,
) => Promise<MobileNamedItem[]>;

type FetchMobileRoles = (
  serviceClient: SupabaseClient,
  orgId: string,
) => Promise<MobileBootstrapRole[]>;

type FetchMobileDepartments = (
  serviceClient: SupabaseClient,
  orgId: string,
) => Promise<MobileDepartment[]>;

type FetchMobileIndicatorTypes = (
  serviceClient: SupabaseClient,
  orgId: string,
) => Promise<MobileIndicatorType[]>;

type FetchMobileScheduleEntries = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    startDate: string;
    endDate: string;
    employeeId?: string;
  },
) => Promise<MobileScheduleEntry[]>;

type FetchMobileScheduleNotes = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    startDate: string;
    endDate: string;
    employeeId?: string;
  },
) => Promise<MobileScheduleNoteRecord[]>;

type FetchMobilePeople = (
  serviceClient: SupabaseClient,
  orgId: string,
  options: { includeOffboarded: boolean },
) => Promise<MobilePersonSource[]>;

export type FetchMobileNotificationsInput = {
  id?: string;
  limit: number;
  cursor?: MobileNotificationsCursor | null;
  category?: string;
  type?: string;
  priority?: MobileNotificationPriority;
  read?: "read" | "unread";
  search?: string;
  archived?: "inbox" | "archived" | "any";
  sort?: "asc" | "desc";
};

export type FetchMobileNotificationsResult = {
  unreadCount: number;
  notifications: MobileNotification[];
  nextCursor: MobileNotificationsCursor | null;
};

type FetchMobileNotifications = (
  userClient: SupabaseClient,
  input: FetchMobileNotificationsInput,
) => Promise<FetchMobileNotificationsResult>;

type MapOrganizationToMobileConfig = (org: Organization) => MobileBootstrapResponse["currentOrg"];

type MapEmployeeToMobilePerson = (person: MobilePersonSource) => MobilePerson;

type MobileMeScheduleResponse = {
  employee: MobileLinkedEmployee | null;
  range: MobileScheduleRange;
  entries: MobileScheduleEntry[];
};

type MobileOrgScheduleResponse = {
  range: MobileScheduleRange;
  entries: MobileScheduleEntry[];
};

type MobilePeopleResponse = {
  people: MobilePerson[];
};

type MobileNotificationsResponse = FetchMobileNotificationsResult;

export function getEffectiveMobileRole(role: string): "super_admin" | "admin" | "user" {
  return role === "super_admin" || role === "admin" ? role : "user";
}

export function canViewMobileOrgSchedule(input: {
  canViewSchedule: boolean;
  canEditShifts: boolean;
  canApproveShiftRequests: boolean;
  canManageEmployees: boolean;
}): boolean {
  return (
    input.canViewSchedule ||
    input.canEditShifts ||
    input.canApproveShiftRequests ||
    input.canManageEmployees
  );
}

export async function loadMobileBootstrapPayload(
  auth: MobileBootstrapContext,
  deps: {
    fetchLinkedEmployeeForUser: FetchLinkedEmployeeForUser;
    fetchMobileUnreadNotificationCount: FetchMobileUnreadNotificationCount;
    fetchMobileAbsenceTypes: FetchMobileAbsenceTypes;
    fetchMobileFocusAreas: FetchMobileFocusAreas;
    fetchMobileRoles: FetchMobileRoles;
    fetchMobileCertifications: FetchMobileNamedItems;
    fetchMobileDepartments: FetchMobileDepartments;
    fetchMobileIndicatorTypes: FetchMobileIndicatorTypes;
    fetchTermsAcceptedVersion: FetchTermsAcceptedVersion;
    fetchMfaReenrollRequired: FetchMfaReenrollRequired;
    mapOrganizationToMobileConfig: MapOrganizationToMobileConfig;
  },
): Promise<MobileBootstrapResponse> {
  const [
    linkedEmployee,
    unreadNotificationCount,
    absenceTypes,
    focusAreas,
    roles,
    certifications,
    departments,
    indicatorTypes,
    termsAcceptedVersion,
    mfaReenrollRequired,
  ] = await Promise.all([
    deps.fetchLinkedEmployeeForUser(auth.serviceClient, auth.currentOrg.id, auth.user.id),
    deps.fetchMobileUnreadNotificationCount(auth.userClient),
    deps.fetchMobileAbsenceTypes(auth.serviceClient, auth.currentOrg.id),
    deps.fetchMobileFocusAreas(auth.serviceClient, auth.currentOrg.id),
    deps.fetchMobileRoles(auth.serviceClient, auth.currentOrg.id),
    deps.fetchMobileCertifications(auth.serviceClient, auth.currentOrg.id),
    deps.fetchMobileDepartments(auth.serviceClient, auth.currentOrg.id),
    // Every member sees indicators, so their types carry no permission gate.
    deps.fetchMobileIndicatorTypes(auth.serviceClient, auth.currentOrg.id),
    deps.fetchTermsAcceptedVersion(auth.user.id),
    deps.fetchMfaReenrollRequired(auth.user.id),
  ]);

  return {
    user: {
      id: auth.user.id,
      email: auth.user.email ?? null,
      firstName: (auth.user.user_metadata?.first_name as string | undefined) ?? null,
      lastName: (auth.user.user_metadata?.last_name as string | undefined) ?? null,
    },
    currentOrg: deps.mapOrganizationToMobileConfig(auth.currentOrg),
    memberships: auth.memberships.map((membership) => ({
      id: membership.orgId,
      name: membership.orgName,
      slug: membership.orgSlug,
      orgRole: getEffectiveMobileRole(membership.orgRole),
      platformRole: membership.platformRole,
      isCurrent: membership.orgId === auth.currentOrg.id,
    })),
    effectiveRole: getEffectiveMobileRole(auth.permissions.role),
    permissions: {
      ...auth.permissions,
      // Not an admin permission on either platform: granting management access
      // and setting org roles is super_admin-or-gridmaster, which authz already
      // derives as canManageUsers. Spelled out here because the response schema
      // strips keys it doesn't name, so it would otherwise fall to its default.
      canManageManagementAccess: auth.permissions.canManageUsers,
      canEditScheduleIndicators: auth.permissions.canEditNotes,
    },
    linkedEmployee: linkedEmployee
      ? {
          id: linkedEmployee.id,
          firstName: linkedEmployee.firstName,
          lastName: linkedEmployee.lastName,
          status: linkedEmployee.status,
          focusAreaIds: linkedEmployee.focusAreaIds,
          departmentIds: linkedEmployee.departmentIds,
          avatarColor: linkedEmployee.avatarColor ?? null,
        }
      : null,
    absenceTypes,
    focusAreas,
    roles,
    certifications,
    departments,
    unreadNotificationCount,
    acceptedCurrentTerms: hasAcceptedCurrentTerms(termsAcceptedVersion),
    mfaReenrollRequired,
    indicatorTypes,
  };
}

export async function loadMobileMeSchedulePayload(
  auth: MobileMeScheduleContext,
  range: MobileScheduleRange,
  deps: {
    fetchLinkedEmployeeForUser: FetchLinkedEmployeeForUser;
    fetchMobileScheduleEntries: FetchMobileScheduleEntries;
    fetchMobileScheduleNotes: FetchMobileScheduleNotes;
  },
): Promise<MobileMeScheduleResponse> {
  const linkedEmployee = await deps.fetchLinkedEmployeeForUser(
    auth.serviceClient,
    auth.currentOrg.id,
    auth.user.id,
  );

  if (!linkedEmployee) {
    return {
      employee: null,
      range,
      entries: [],
    };
  }

  const scope = { orgId: auth.currentOrg.id, employeeId: linkedEmployee.id, ...range };
  const [entries, notes] = await Promise.all([
    deps.fetchMobileScheduleEntries(auth.serviceClient, scope),
    deps.fetchMobileScheduleNotes(auth.serviceClient, scope),
  ]);

  return {
    employee: {
      id: linkedEmployee.id,
      firstName: linkedEmployee.firstName,
      lastName: linkedEmployee.lastName,
      status: linkedEmployee.status,
      focusAreaIds: linkedEmployee.focusAreaIds,
      departmentIds: linkedEmployee.departmentIds,
      avatarColor: linkedEmployee.avatarColor ?? null,
    },
    range,
    entries: withScheduleVisibility(
      withScheduleIndicators(entries, notes, auth.permissions),
      auth.permissions,
      auth.currentOrg,
    ),
  };
}

export async function loadMobileOrgSchedulePayload(
  auth: MobileOrgScheduleContext,
  range: MobileScheduleRange,
  deps: {
    fetchMobileScheduleEntries: FetchMobileScheduleEntries;
    fetchMobileScheduleNotes: FetchMobileScheduleNotes;
  },
): Promise<MobileOrgScheduleResponse> {
  if (
    !canViewMobileOrgSchedule({
      canViewSchedule: auth.permissions.canViewSchedule,
      canEditShifts: auth.permissions.canEditShifts,
      canApproveShiftRequests: auth.permissions.canApproveShiftRequests,
      canManageEmployees: auth.permissions.canManageEmployees,
    })
  ) {
    throw new MobileApiAuthorizationError();
  }

  const scope = { orgId: auth.currentOrg.id, ...range };
  const [entries, notes] = await Promise.all([
    deps.fetchMobileScheduleEntries(auth.serviceClient, scope),
    deps.fetchMobileScheduleNotes(auth.serviceClient, scope),
  ]);
  // Nobody schedules in the app, so a removed shift on someone's team row is
  // only history; they read as not scheduled that day. The person's own week
  // (`/me/schedule`) keeps it, since that's how they learn not to come in.
  const scheduled = entries.filter((entry) => entry.change?.kind !== "deleted");

  return {
    range,
    entries: withScheduleVisibility(
      withScheduleIndicators(scheduled, notes, auth.permissions),
      auth.permissions,
      auth.currentOrg,
    ),
  };
}

export async function loadMobilePeoplePayload(
  auth: MobilePeopleContext,
  deps: {
    fetchMobilePeople: FetchMobilePeople;
    mapEmployeeToMobilePerson: MapEmployeeToMobilePerson;
  },
): Promise<MobilePeopleResponse> {
  if (!auth.permissions.canViewStaff) {
    throw new MobileApiAuthorizationError();
  }

  // Only staff managers see the Offboarded, so nobody else's read fetches them.
  const people = await deps.fetchMobilePeople(auth.serviceClient, auth.currentOrg.id, {
    includeOffboarded: auth.permissions.canManageEmployees,
  });
  const visiblePeople = auth.permissions.canManageEmployees
    ? people
    : // Someone Away is still a colleague; only the Offboarded leave the list.
      people.filter((person) => person.status !== "removed" && person.userId !== auth.user.id);

  return {
    people: visiblePeople.map((person) => {
      const mobilePerson = deps.mapEmployeeToMobilePerson(person);

      // Contact details follow canViewEmployeeDetails, which authz derives from
      // canManageEmployees, so every staff manager still qualifies. The looser
      // gate also lets a view-only admin see on mobile what the web People table
      // already shows them, instead of blanks.
      if (auth.permissions.canViewEmployeeDetails) {
        return mobilePerson;
      }

      return toColleagueMobilePerson(mobilePerson);
    }),
  };
}

/**
 * A colleague as a regular member sees them, in the People list and on their
 * profile: the roster facts the web directory shows them, not an account,
 * contact, HR or status export. Every field is named, so a new one has to be
 * decided here. Someone Away reads as Active, as `withoutColleagueStatus` says.
 * Employee number and employment type are for staff managers only, so they are
 * left out (owner, 2026-11-14); seniority stays because it sets the roster order.
 */
export function toColleagueMobilePerson(person: MobilePerson): MobilePerson {
  return {
    id: person.id,
    firstName: person.firstName,
    lastName: person.lastName,
    // Colleagues see each other's avatars in their colors.
    avatarColor: person.avatarColor,
    status: person.status === "inactive" ? "active" : person.status,
    orgRole: person.orgRole,
    certificationId: person.certificationId,
    roleIds: person.roleIds,
    seniority: person.seniority,
    focusAreaIds: person.focusAreaIds,
    departmentIds: person.departmentIds,
    managementDepartmentIds: person.managementDepartmentIds,
    version: person.version,
    ...COLLEAGUE_STATUS_BLANKS,
    phone: "",
    email: "",
    contactNotes: "",
    statusNote: "",
    deptAdminIds: [],
    managementDeptAdminIds: [],
    userId: null,
    membershipUpdatedAt: null,
    adminPermissions: null,
    adminPermissionCount: null,
    pendingInvitation: null,
  };
}

export async function loadMobileNotificationsPayload(
  auth: MobileNotificationsContext,
  input: MobileNotificationsQuery,
  deps: {
    fetchMobileNotifications: FetchMobileNotifications;
  },
): Promise<MobileNotificationsResponse> {
  const cursor =
    input.cursorCreatedAt && input.cursorId
      ? { createdAt: input.cursorCreatedAt, id: input.cursorId }
      : null;

  return deps.fetchMobileNotifications(auth.userClient, {
    id: input.id,
    limit: input.limit ?? 25,
    cursor,
    category: input.category,
    type: input.type,
    priority: input.priority,
    read: input.read,
    search: input.search,
    archived: input.archived,
    sort: input.sort,
  });
}
