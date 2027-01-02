"use client";

import { cn } from "@/lib/utils";
import { changeFailedMessage } from "@/lib/organization-view-cookie";
import { YouLabel } from "@/components/ui/you-label";
import type {
  BulkStatusChangeHandler,
  PlannedChange,
  SuspensionDates,
} from "@/features/employees/client";
import {
  canOffboardAtTier,
  EMPLOYMENT_STATUS_LABELS,
  ORG_ROLE_LABELS,
  capitalizeFirst,
  describeBulkStatusAction,
  describeEmploymentStatus,
  type BulkStatusPlan,
  DEFAULT_ORGANIZATION_LABELS,
  ADMINISTRATIVE_TEAM_LABELS,
} from "@dubgrid/domain";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { getEmployeeProfileHref, isCurrentUsersEmployee } from "@/lib/profile-links";
import { savePeopleOrder } from "@/lib/people-order";
import { getPersonAccountState } from "@/lib/person-account-state";
import { Button } from "@/components/Button";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Search, SlidersHorizontal, User } from "lucide-react";
import { toast } from "sonner";
import { queryKeys } from "@/lib/query-keys";
import {
  fetchOrganizationInvitations,
  replaceOrganizationInvitationAccessGuarded,
  resendInvitation,
  revokeInvitation,
  updateAppOnlyUser,
  updatePendingInvitation,
} from "@/features/organization/client";
import { updateEmployeeIdentity } from "@/features/employees/client";
import { isSelfAction } from "@dubgrid/domain";
import { getAvatarTypography, getAvatarTone } from "@dubgrid/design-tokens";
import { useAuth } from "@/components/AuthProvider";
import * as Sentry from "@/lib/sentry";
import {
  applyManagementDirectoryUpdate,
  mergeEmployeeIntoDirectoryPerson,
  upsertEmployeeInList,
} from "@/lib/staff-directory";
import { MoveEmailDialog, canOfferMoveToNewEmail } from "@/components/staff-detail/MoveEmailDialog";
import type {
  AbsenceType,
  AdminPermissions,
  Department,
  DirectoryPerson,
  Employee,
  FocusArea,
  Invitation,
  NamedItem,
  OrganizationRole,
  OrganizationUser,
} from "@/types";
import {
  inviteRoleOptions,
  type InviteOnSaveChoice,
} from "@/features/employees/client/invite-on-save";
import { useClientFeatureFlags, useDirectory, useMediaQuery, MOBILE } from "@/hooks";
import { formatClientErrorMessage } from "@/lib/client-facing";
import InviteEmployeeModal from "@/components/InviteEmployeeModal";
import Modal from "@/components/Modal";
import CustomSelect from "@/components/CustomSelect";
import {
  SEARCH_CLEAR_PADDING,
  SearchClearButton,
  clearSearchOnEscape,
} from "@/components/ui/search-clear";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { Menu, MenuContent, MenuItem } from "@/components/ui/menu";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { EmptyState } from "@/components/EmptyState";
import { ClearFiltersButton } from "@/components/ClearFiltersButton";
import { StatusPill, type StatusPillTone } from "@/components/ui/status-pill";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import {
  getAvatarInitials,
  getDirectoryPersonAvatarSeed,
  getEmployeeDisplayName,
  getCertAbbr,
  getRoleAbbrs,
} from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow as UITableRow,
} from "@/components/ui/table";
import { BulkImportModal } from "./BulkImportModal";
import { TableSkeleton } from "@/components/LoadingSkeletons";
import { ScheduleStatCards, TeamStatCards } from "./DirectoryStatCards";
import { FilterChips, type FilterChip } from "./FilterChips";
import { summarizeSchedule, summarizeTeams } from "./directory-stats";
import {
  STAFF_ACCOUNT_STATE_LABELS,
  getDirectoryAccountState,
  type StaffAccountState,
} from "./staff-account-state";
import { EmployeeManagementAccessEditor } from "./EmployeeManagementAccessModal";
import { ManagementStaffPanel } from "./ManagementStaffPanel";
import { hasSavedScheduleAssignment } from "./capability-state";
import { getRosterLayout } from "./roster-columns";
import { InlineRoleSelect } from "./InlineRoleSelect";
import { JoinedText } from "./JoinedText";
import { OneLineNames } from "./OneLineNames";
import { updateOrganizationMembershipGuarded } from "@/features/organization/client/access";
import { useStepUpAction, type StepUpRun } from "@/hooks/useStepUpAction";
import { AddManagementUserToScheduleModal } from "./AddManagementUserToScheduleModal";
import { SortIcon } from "@/components/ui/sort-icon";
import { StaffContextBar } from "./StaffContextBar";
import {
  BulkStatusDialog,
  describeBulkStatusFailures,
  type BulkStatusDialogState,
} from "./BulkStatusDialog";
import { StaffDetailPanel } from "./StaffDetailPanel";
import { StaffReadOnlyDetailPanel } from "./StaffReadOnlyDetailPanel";
import { AccessInsignia } from "./AccessInsignia";
import { StaffEmptyState } from "./StaffEmptyState";
import { StaffFilterPopover } from "./StaffFilterPopover";
import { ManagementFilterPopover } from "./ManagementFilterPopover";
import { MANAGEMENT_SORT_OPTIONS, useManagementFilters } from "./useManagementFilters";
import { StaffPagination } from "./StaffPagination";
import { StaffReorderListRow, StaffTableRow } from "./StaffTableRow";
import {
  STAFF_SORT_OPTIONS,
  useStaffFilters,
  type EmployeeTab,
  type CertificationChoice,
  type EmploymentType,
  type OrgRoleFilter,
} from "./useStaffFilters";
import { useStaffReorder } from "./useStaffReorder";
import { useSmoothReorder } from "@/hooks/useSmoothReorder";
import { useStaffSelection } from "./useStaffSelection";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import ScrollableTabs from "@/components/ScrollableTabs";
import { lockPageScroll } from "@/lib/page-scroll-lock";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { OUTAGE_REASONS } from "@/lib/feature-outage";

const REORDER_SETTLE_MS = 220;
const DIRECTORY_TABS_ID = "people-directory";

/** A list filter with one choice ticked or unticked, leaving any others alone. */
function toggled<T>(values: readonly T[], choice: T): T[] {
  return values.includes(choice) ? values.filter((value) => value !== choice) : [...values, choice];
}

/** A table heading that sorts by its column, and turns the order around when clicked again. */
function SortHeading({
  label,
  isActive,
  dir,
  onSort,
  "aria-label": ariaLabel,
  "data-tour": dataTour,
}: {
  label: string;
  isActive: boolean;
  dir: "asc" | "desc";
  onSort: () => void;
  "aria-label": string;
  "data-tour"?: string;
}) {
  return (
    <Button
      type="button"
      className="dg-people-sort"
      aria-label={ariaLabel}
      data-tour={dataTour}
      onClick={onSort}
    >
      {label}
      <SortIcon active={isActive} dir={dir} />
    </Button>
  );
}

const ariaSort = (isActive: boolean, dir: "asc" | "desc") =>
  isActive ? (dir === "asc" ? "ascending" : "descending") : undefined;

const getEmployeeId = (employee: Employee) => employee.id;

/** What the pill bar is given when this viewer can't see the Access column. */
const NO_ORG_ROLES: OrgRoleFilter = [];

function isExpiredInvitation(invitation: Invitation): boolean {
  return (
    !invitation.acceptedAt && !invitation.revokedAt && new Date(invitation.expiresAt) <= new Date()
  );
}

export interface MembersSectionProps {
  employees: Employee[];
  inactiveEmployees: Employee[];
  removedEmployees: Employee[];
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  roles: NamedItem[];
  useCompactRoleCertificationLabels?: boolean;
  onSave: (emp: Employee) => boolean | Promise<boolean>;
  /** Saves a new seniority order in one request. */
  onSaveOrder: (order: Employee[]) => boolean | Promise<boolean>;
  /** Called instead of `onSave` when the admin confirms changing an
   *  on-schedule employee's email while a pending invitation exists — see
   *  EditEmployeePanel. */
  onSaveAndInvite?: (
    updatedEmployee: Employee,
    invite: InviteOnSaveChoice,
    runStepUp: StepUpRun,
  ) => boolean | Promise<boolean>;
  onRemove: (empId: string, note?: string, lastDay?: string) => void | Promise<boolean>;
  onDeactivate: (
    empId: string,
    note?: string,
    returnDate?: string | null,
    absenceTypeId?: number | null,
    startDate?: string | null,
  ) => void | Promise<boolean>;
  /** Sets, moves or clears (null) an Away person's return date and the absence their days hold. */
  onSetReturnDate?: (
    empId: string,
    returnDate: string | null,
    absenceTypeId?: number | null,
  ) => void | Promise<unknown>;
  /** Live absence types, offered for an Away person's days. */
  absenceTypes?: readonly AbsenceType[];
  statusStepUpOpen?: boolean;
  /** Restores or marks them active now, or with `startDate` (51l) restores them on that day. */
  onActivate: (empId: string, startDate?: string) => void | Promise<unknown>;
  /** Gives a suspended person their access back (51c). */
  onReinstate?: (empId: string) => void | Promise<unknown>;
  /** Suspends someone's access (51c). */
  onSuspend?: (empId: string, dates?: SuspensionDates) => void | Promise<unknown>;
  /** Sets, moves or clears (null) a suspended person's end date (51g3). */
  onSetSuspendedUntil?: (empId: string, until: string | null) => void | Promise<unknown>;
  /** Moves or changes a planned Away, or cancels it (null) (51g1). */
  onSetPlannedChange?: (empId: string, plan: PlannedChange | null) => void | Promise<unknown>;
  /** The bulk bar's status changes (51h); absent, the bar offers none. */
  onBulkStatusChange?: BulkStatusChangeHandler;
  onAdd: () => void;
  canViewEmployeeDetails: boolean;
  canManageEmployees: boolean;
  focusAreaLabel: string;
  certificationLabel: string;
  roleLabel: string;
  orgId?: string;
  /** Named in the move to a new email, as the place the old one stops opening. */
  orgName?: string;
  /** The organization's timezone, whose today the status dialogs use. */
  timeZone?: string | null;
  isSuperAdmin?: boolean;
  isGridmaster?: boolean;
  departments?: Department[];
  departmentLabel?: string;
  managementDepartmentLabel?: string;
  /** Sits across from the page title. */
  headerAction?: ReactNode;
}

export function MembersSection({
  employees: suppliedEmployees,
  inactiveEmployees: suppliedInactiveEmployees,
  removedEmployees: suppliedRemovedEmployees,
  focusAreas,
  certifications,
  roles,
  useCompactRoleCertificationLabels = false,
  onSave,
  onSaveOrder,
  onSaveAndInvite,
  onRemove,
  onDeactivate,
  onSetReturnDate,
  absenceTypes,
  statusStepUpOpen = false,
  onActivate,
  onReinstate,
  onSuspend,
  onSetSuspendedUntil,
  onSetPlannedChange,
  onBulkStatusChange,
  onAdd,
  canViewEmployeeDetails,
  canManageEmployees,
  focusAreaLabel,
  certificationLabel,
  roleLabel,
  orgId,
  orgName,
  timeZone = null,
  isSuperAdmin,
  isGridmaster,
  departments: departmentItems = [],
  departmentLabel = DEFAULT_ORGANIZATION_LABELS.department,
  managementDepartmentLabel = ADMINISTRATIVE_TEAM_LABELS.plural,
  headerAction,
}: MembersSectionProps) {
  const isMobile = useMediaQuery(MOBILE);
  const featureFlags = useClientFeatureFlags();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const { resolvedTheme } = useTheme();
  const stepUp = useStepUpAction();
  const isDarkTheme = resolvedTheme === "dark";
  const currentUserId = currentUser?.id ?? null;
  const regularUserMode = !canManageEmployees;
  const employees = useMemo(
    () =>
      regularUserMode
        ? suppliedEmployees.filter(
            (employee) => !isCurrentUsersEmployee(employee.userId, currentUserId),
          )
        : suppliedEmployees,
    [currentUserId, regularUserMode, suppliedEmployees],
  );
  const inactiveEmployees = useMemo(
    () =>
      regularUserMode
        ? suppliedInactiveEmployees.filter(
            (employee) => !isCurrentUsersEmployee(employee.userId, currentUserId),
          )
        : suppliedInactiveEmployees,
    [currentUserId, regularUserMode, suppliedInactiveEmployees],
  );
  const removedEmployees = useMemo(
    () =>
      regularUserMode
        ? suppliedRemovedEmployees.filter(
            (employee) => !isCurrentUsersEmployee(employee.userId, currentUserId),
          )
        : suppliedRemovedEmployees,
    [currentUserId, regularUserMode, suppliedRemovedEmployees],
  );
  // The directory rows carry the status alone; an Away person's return date is on their record.
  const awayUntilByEmployeeId = useMemo(
    () => new Map(inactiveEmployees.map((employee) => [employee.id, employee.awayUntil ?? null])),
    [inactiveEmployees],
  );
  // A suspended person (51c) is stored active, so the directory row's status alone misses it.
  const suspendedAtByEmployeeId = useMemo(
    () =>
      new Map(
        employees
          .filter((employee) => employee.suspendedAt)
          .map((employee) => [employee.id, employee.suspendedAt ?? null]),
      ),
    [employees],
  );
  const suspendedUntilByEmployeeId = useMemo(
    () =>
      new Map(
        employees
          .filter((employee) => employee.suspendedAt && employee.suspendedUntil)
          .map((employee) => [employee.id, employee.suspendedUntil ?? null]),
      ),
    [employees],
  );
  const canManageManagementAccess = !!isSuperAdmin || !!isGridmaster;
  const canViewManagementUsers = canManageEmployees || canManageManagementAccess;
  // Broader, view-only gate: everyone who can see the directory sees the
  // administrative teams and opens an Admin's basic (read-only) profile,
  // without any of the edit affordances that stay on canViewManagementUsers.
  // The directory API masks the list for them as it does staff records.
  const canSeeManagementUsers = true;
  const directoryOrgId = canSeeManagementUsers ? (orgId ?? null) : null;
  // Access is admin-only information, and the tier map behind it only loads for
  // viewers who can read the directory. Without both, the access filter and the
  // access sort would be acting on a column this viewer never sees.
  const showAccessControls = !regularUserMode && canViewEmployeeDetails && canSeeManagementUsers;
  // Of everyone, not only who the filters leave, so filtering never moves a column.
  const rosterNames = useMemo(
    () => ({
      certification: suppliedEmployees.map((employee) =>
        getCertAbbr(employee.certificationId, certifications, useCompactRoleCertificationLabels),
      ),
      roles: suppliedEmployees.map((employee) =>
        getRoleAbbrs(employee.roleIds, roles, useCompactRoleCertificationLabels).join(", "),
      ),
    }),
    [suppliedEmployees, certifications, roles, useCompactRoleCertificationLabels],
  );
  const areaColumns = ["areas", "certification", "roles"] as const;
  const detailColumns = ["id", "name", "employment", ...areaColumns, "access", "joined"] as const;
  const rosterLayout = getRosterLayout(
    canViewEmployeeDetails
      ? [...(canManageEmployees ? (["select"] as const) : []), ...detailColumns]
      : ["name", ...areaColumns],
    rosterNames,
  );
  // Reordering has no checkboxes.
  const reorderLayout = getRosterLayout(detailColumns, rosterNames);
  const teamsLayout = getRosterLayout(
    [
      ...(canViewEmployeeDetails ? (["id"] as const) : []),
      "name",
      ...(regularUserMode ? [] : (["status"] as const)),
      "teams",
      "areas",
      "roles",
      "access",
      ...(showAccessControls ? (["joined"] as const) : []),
    ],
    rosterNames,
  );
  const [expandedEmpId, setExpandedEmpId] = useState<string | null>(null);
  const [lockedEmailEmpId, setLockedEmailEmpId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  // Under the key realtime refreshes, so an invitation sent, resent, revoked or
  // accepted anywhere shows here.
  const invitationsQuery = useQuery({
    queryKey: queryKeys.org.invitations(orgId ?? ""),
    queryFn: () => fetchOrganizationInvitations(orgId!),
    enabled: Boolean(orgId) && !regularUserMode,
  });
  const invitations = regularUserMode ? undefined : invitationsQuery.data;
  const pendingInvitations = useMemo(
    () =>
      (invitations ?? []).filter(
        (inv) => !inv.acceptedAt && !inv.revokedAt && new Date(inv.expiresAt) > new Date(),
      ),
    [invitations],
  );
  // Kept apart from the pending ones, which drive the list; the slideover's invite card names them.
  const expiredInvitations = useMemo(
    () => (invitations ?? []).filter(isExpiredInvitation),
    [invitations],
  );
  const invitationStateReady = regularUserMode || !orgId || !invitationsQuery.isPending;

  // Re-derive against "now" on a slow tick so invitations that cross their
  // 72h expiry while the page is open stop rendering as "Pending". Without
  // this, refreshInvitations() only runs after revoke/resend/create and the
  // UI happily shows expired invites with stale CTAs (audit H4).
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const pendingInviteByEmployeeId = useMemo(() => {
    const map = new Map<string, Invitation>();
    for (const inv of regularUserMode ? [] : pendingInvitations) {
      if (new Date(inv.expiresAt).getTime() <= nowMs) continue;
      if (inv.employeeId) {
        map.set(inv.employeeId, inv);
      }
    }
    return map;
  }, [pendingInvitations, nowMs, regularUserMode]);

  const {
    directory,
    loading: directoryLoading,
    hasMore: directoryHasMore,
    loadingMore: directoryLoadingMore,
    loadMore: loadMoreDirectory,
  } = useDirectory(directoryOrgId);
  // Access role (org_role) per linked employee, sourced from the directory.
  // Only populated when the viewer can load directory data; staff with no
  // linked login simply resolve to null and render an em dash.
  const orgRoleByEmployeeId = useMemo(() => {
    const map = new Map<string, NonNullable<DirectoryPerson["orgRole"]>>();
    for (const person of directory) {
      if (person.employeeId && person.orgRole) {
        map.set(person.employeeId, person.orgRole);
      }
    }
    return map;
  }, [directory]);
  // Full directory person per linked employee, for inline role editing.
  const directoryByEmployeeId = useMemo(() => {
    const map = new Map<string, DirectoryPerson>();
    for (const person of directory) {
      if (person.employeeId) map.set(person.employeeId, person);
    }
    return map;
  }, [directory]);
  // What the Access column actually prints: a live membership, else the tier a
  // pending invitation would grant. The filter and the sort read this same map,
  // so a control can never disagree with the column it acts on.
  const effectiveOrgRoleByEmployeeId = useMemo(() => {
    const map = new Map<string, OrganizationRole>(orgRoleByEmployeeId);
    for (const [employeeId, invitation] of pendingInviteByEmployeeId) {
      if (!map.has(employeeId) && invitation.roleToAssign) {
        map.set(employeeId, invitation.roleToAssign);
      }
    }
    return map;
  }, [orgRoleByEmployeeId, pendingInviteByEmployeeId]);

  const filters = useStaffFilters({
    employees,
    inactiveEmployees,
    removedEmployees,
    focusAreas,
    certifications,
    roles,
    regularUserMode,
    orgRoleByEmployeeId: effectiveOrgRoleByEmployeeId,
    pendingInviteEmployeeIds: pendingInviteByEmployeeId,
  });
  const {
    activeTab,
    setActiveTab,
    tabCounts,
    searchQuery,
    setSearchQuery,
    sortConfig,
    handleSort,
    setSortKey,
    filterEmploymentType,
    setFilterEmploymentType,
    filterDepartment,
    setFilterDepartment,
    filterFocusArea,
    setFilterFocusArea,
    filterCertification,
    setFilterCertification,
    filterRole,
    setFilterRole,
    filterAccount,
    setFilterAccount,
    filterOrgRole,
    setFilterOrgRole,
    filterPhonePresence,
    setFilterPhonePresence,
    hasActiveFilters,
    activeFilterCount,
    clearFilters: clearFiltersBase,
    rawList,
    sorted,
    paginatedList: filterPaginatedList,
    page,
    setPage,
    totalPages,
    totalCount,
    pageSize: pageSize,
  } = filters;
  const clearFilters = useCallback(() => {
    clearFiltersBase();
  }, [clearFiltersBase]);

  useEffect(() => {
    if (!filterOpen) return;
    return lockPageScroll();
  }, [filterOpen]);

  const { selectedIds, toggleSelect, toggleSelectAll, clearSelection, selectOnly } =
    useStaffSelection();
  const reorder = useStaffReorder({ sorted, onSaveOrder });
  // A person's page steps through this list in this order (item 55b).
  useEffect(() => {
    if (orgId) savePeopleOrder(orgId, sorted.map(getEmployeeId));
  }, [orgId, sorted]);
  const {
    isReordering,
    isDirty,
    enterReorder: handleEnterReorder,
    saveOrder: handleSaveOrder,
    discardReorder: handleDiscardReorder,
    cancelReorder: handleCancelReorder,
    moveEmployee,
    displayList,
  } = reorder;

  const paginatedList = useMemo(
    () => (isReordering ? displayList : filterPaginatedList),
    [displayList, filterPaginatedList, isReordering],
  );
  const rowReorder = useSmoothReorder({
    items: displayList,
    enabled: isReordering,
    getId: getEmployeeId,
    onReorder: moveEmployee,
    offsetProperty: "--dg-staff-reorder-offset",
    settleMs: REORDER_SETTLE_MS,
  });

  useEffect(() => {
    clearSelection();
    setExpandedEmpId(null);
  }, [
    activeTab,
    clearSelection,
    filterAccount,
    filterCertification,
    filterDepartment,
    filterEmploymentType,
    filterFocusArea,
    filterOrgRole,
    filterPhonePresence,
    filterRole,
    searchQuery,
    sortConfig,
  ]);

  const [inviteEmployee, setInviteEmployee] = useState<Employee | null>(null);
  const [inviteQueue, setInviteQueue] = useState<Employee[]>([]);
  const [, setRevokingId] = useState<string | null>(null);
  const [bulkStatus, setBulkStatus] = useState<BulkStatusDialogState | null>(null);
  const [bulkStatusRunning, setBulkStatusRunning] = useState(false);
  const [exporting, setExporting] = useState(false);

  const replacePendingInvitationRole = (
    pendingInvitation: Invitation | null | undefined,
  ): ((newRole: OrganizationRole, accessToken?: string) => Promise<void>) | undefined => {
    if (!canManageManagementAccess || !orgId || !pendingInvitation?.updatedAt) return undefined;
    const expectedUpdatedAt = pendingInvitation.updatedAt;
    return async (newRole, accessToken) => {
      const replacement = await replaceOrganizationInvitationAccessGuarded(
        {
          orgId,
          invitationId: pendingInvitation.id,
          expectedUpdatedAt,
          roleToAssign: newRole,
        },
        accessToken,
      );
      queryClient.setQueryData<Invitation[]>(queryKeys.org.invitations(orgId), (current) => [
        replacement.invitation,
        ...(current ?? []).filter((invitation) => invitation.id !== pendingInvitation.id),
      ]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.org.invitations(orgId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.org.directory(orgId) }),
      ]);
    };
  };

  // Returns an inline role-change handler when the viewer may manage access and
  // the person has an editable login or pending invitation.
  const roleChangeHandlerFor = (
    employeeId: string,
    userId: string | null | undefined,
    membershipUpdatedAt: string | null | undefined,
  ): ((newRole: OrganizationRole, accessToken?: string) => Promise<void>) | undefined => {
    // Never provide a role-change handler for the current user: you can't
    // change your own role (also blocked at the API/DB boundary).
    if (
      !canManageManagementAccess ||
      !orgId ||
      (userId ? isSelfAction(currentUserId, userId) : false)
    ) {
      return undefined;
    }
    const pendingInvitation = pendingInviteByEmployeeId.get(employeeId);
    if (!userId) {
      return replacePendingInvitationRole(pendingInvitation);
    }
    if (!membershipUpdatedAt) return undefined;
    const oid = orgId;
    const uid = userId;
    const expectedUpdatedAt = membershipUpdatedAt;
    return async (newRole, accessToken) => {
      await updateOrganizationMembershipGuarded(
        {
          orgId: oid,
          userId: uid,
          expectedUpdatedAt,
          orgRole: newRole,
        },
        accessToken,
      );
      await queryClient.invalidateQueries({
        queryKey: queryKeys.org.directory(oid),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.org.users(oid),
      });
    };
  };
  const departmentUsers = useMemo(
    () => directory.filter((person) => person.managementDepartmentIds.length > 0),
    [directory],
  );
  const [showManagement, setShowManagement] = useState(false);
  const [expandedPersonId, setExpandedPersonId] = useState<string | null>(null);
  const [managementAccessEmployee, setManagementAccessEmployee] = useState<Employee | null>(null);
  const [managementAccessDirty, setManagementAccessDirty] = useState(false);
  const closeManagementAccessPopup = useCallback(() => {
    setManagementAccessDirty(false);
    setManagementAccessEmployee(null);
  }, []);
  const openManagementAccessPopup = useCallback((employee: Employee) => {
    setManagementAccessDirty(false);
    setManagementAccessEmployee(employee);
  }, []);
  const {
    requestClose: requestManagementAccessClose,
    unsavedChangesDialog: managementAccessUnsavedChangesDialog,
  } = useUnsavedChangesPrompt({
    hasUnsavedChanges: managementAccessDirty,
    onDiscard: closeManagementAccessPopup,
  });
  const [managementSchedulePerson, setManagementSchedulePerson] = useState<DirectoryPerson | null>(
    null,
  );

  // The roster filters on its own attributes (department, access role,
  // invitation) rather than the staff panel's, which its rows can't answer.
  const managementFilters = useManagementFilters({
    managementUsers: departmentUsers,
    searchQuery,
    searchEnabled: showManagement,
  });
  const {
    deptFilterId,
    setDeptFilterId,
    filteredUsers: filteredDeptUsers,
    hasActiveFilters: managementHasActiveFilters,
    activeFilterCount: managementActiveFilterCount,
  } = managementFilters;
  const deptCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const user of departmentUsers) {
      for (const departmentId of user.managementDepartmentIds) {
        counts.set(departmentId, (counts.get(departmentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [departmentUsers]);

  const managementDepts = useMemo(
    () => departmentItems.filter((department) => department.type === "management"),
    [departmentItems],
  );

  const scheduledDepts = useMemo(
    () => departmentItems.filter((department) => department.type === "scheduled"),
    [departmentItems],
  );

  const canAddScheduled = canManageEmployees;
  const canAddManagement = canManageManagementAccess && managementDepts.length > 0;

  const clearManagementFilters = managementFilters.clearFilters;
  useEffect(() => {
    if (!showManagement) {
      clearManagementFilters();
      setExpandedPersonId(null);
    }
  }, [showManagement]);

  useEffect(() => {
    if (!canSeeManagementUsers && showManagement) {
      setShowManagement(false);
    }
  }, [canSeeManagementUsers, showManagement]);

  const [showManagementInvite, setShowManagementInvite] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addBtnRef = useRef<HTMLButtonElement>(null);

  async function handleExport() {
    if (!orgId || exporting) return;
    setExporting(true);
    try {
      const res = await fetch(`/api/export?type=staff&orgId=${orgId}`);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(
          formatClientErrorMessage(data?.error, "Couldn't export the staff directory. Try again."),
        );
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") ?? "";
      const filenameMatch = disposition.match(/filename="([^"]+)"/);
      const filename = filenameMatch?.[1] ?? "staff-export.csv";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Staff data exported");
    } catch {
      toast.error(changeFailedMessage("Couldn't export the staff directory. Try again."));
    } finally {
      setExporting(false);
    }
  }

  function openBulkStatus(plan: BulkStatusPlan<Employee>) {
    setBulkStatus({
      action: plan.action,
      eligible: plan.eligible.map((employee) => ({
        ...employee,
        name: getEmployeeDisplayName(employee),
      })),
      skipped: plan.skipped.map(({ person, reason }) => ({
        id: person.id,
        name: getEmployeeDisplayName(person),
        reason,
      })),
      note: "",
      returnDate: "",
      result: null,
    });
  }

  async function handleConfirmBulkStatus() {
    if (!bulkStatus || bulkStatusRunning || !onBulkStatusChange) return;
    const { action, eligible, note, returnDate } = bulkStatus;
    setBulkStatusRunning(true);
    try {
      const outcomes = await onBulkStatusChange(
        action,
        eligible.map((person) => person.id),
        {
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(action === "markAway" && returnDate ? { returnDate } : {}),
        },
      );
      // Cancelled or refused as a whole (already reported): stay open to retry.
      if (!outcomes) return;
      const notChanged = describeBulkStatusFailures(outcomes, eligible);
      if (notChanged.length === 0) {
        toast.success(describeBulkStatusAction(action, eligible).done);
        setBulkStatus(null);
        clearSelection();
        return;
      }
      // Only the people still to deal with stay selected.
      selectOnly(notChanged.map((person) => person.id));
      setBulkStatus({
        ...bulkStatus,
        result: { changed: eligible.length - notChanged.length, notChanged },
      });
    } finally {
      setBulkStatusRunning(false);
    }
  }

  function refreshInvitations() {
    if (!orgId || regularUserMode) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.org.invitations(orgId) });
  }

  // The slideover's editor offers an invite beside the email, as the staff page does.
  const detailsInviteOnSave = onSaveAndInvite
    ? {
        canInvite: canManageEmployees,
        roleOptions: inviteRoleOptions(!!isSuperAdmin || !!isGridmaster),
        canSetAdminPermissions: !!isSuperAdmin || !!isGridmaster,
        onSaveAndInvite: async (
          updatedEmployee: Employee,
          invite: InviteOnSaveChoice,
          runStepUp: StepUpRun,
        ) => {
          const saved = await onSaveAndInvite(updatedEmployee, invite, runStepUp);
          refreshInvitations();
          return saved;
        },
      }
    : undefined;

  // Not wrapped in a confirmation: its only caller is the pending-invitation
  // banner, which asks first, and the banner's reinvite calls it again inside
  // an already-confirmed flow. Asking here produced two dialogs for one click.
  async function handleRevokeInvitation(invitationId: string): Promise<boolean> {
    if (!orgId) return false;
    setRevokingId(invitationId);

    try {
      await revokeInvitation(invitationId, orgId);
      refreshInvitations();
      toast.success("Invitation revoked");
      return true;
    } catch {
      toast.error(changeFailedMessage("Couldn't cancel that invitation. Try again."));
      return false;
    } finally {
      setRevokingId(null);
    }
  }

  // Unconfirmed for the same reason as revoke: the banner asks first. It
  // rotates the token on the same invitation rather than minting a new one.
  async function handleResendInvitation(invitationId: string): Promise<boolean> {
    if (!orgId) return false;
    try {
      await resendInvitation(invitationId, orgId);
      refreshInvitations();
      toast.success("Invitation resent");
      return true;
    } catch (err) {
      toast.error(formatClientErrorMessage(err, "Couldn't resend that invitation. Try again."));
      return false;
    }
  }

  const handleSave = useCallback((employee: Employee) => onSave(employee), [onSave]);

  const hasExportableStaffRows = employees.length > 0;
  const canShowReorder =
    activeTab === "active" &&
    sortConfig.key === "seniority" &&
    sortConfig.dir === "asc" &&
    !searchQuery &&
    // Reordering writes seniority across the whole roster, so it must never run
    // against a list with rows filtered out of view.
    [
      filterEmploymentType,
      filterDepartment,
      filterFocusArea,
      filterCertification,
      filterRole,
      filterAccount,
      filterOrgRole,
      filterPhonePresence,
    ].every((filter) => filter.length === 0) &&
    canManageEmployees &&
    !showManagement;
  const hasReorderableStaffRows = sorted.length >= 2;
  const canReorder = canShowReorder && hasReorderableStaffRows;

  const scheduleStats = useMemo(
    () =>
      summarizeSchedule({
        employees,
        awayEmployees: inactiveEmployees,
        certifications,
        hasPendingInvite: (employeeId) => pendingInviteByEmployeeId.has(employeeId),
      }),
    [certifications, employees, inactiveEmployees, pendingInviteByEmployeeId],
  );
  const teamStats = useMemo(
    () => summarizeTeams(departmentUsers, managementDepts),
    [departmentUsers, managementDepts],
  );

  const selectStatus = (status: EmployeeTab) => {
    setActiveTab(status);
    setExpandedEmpId(null);
    if (isReordering) handleCancelReorder();
  };
  // The cards count active staff, so one reads as chosen, and narrows the
  // list, only while the list is showing them.
  const isCardPressed = <T,>(filter: readonly T[], choice: T) =>
    activeTab === "active" && filter.includes(choice);
  const toggleCard = <T,>(filter: readonly T[], setFilter: (value: T[]) => void, choice: T) => {
    if (isCardPressed(filter, choice)) {
      setFilter(toggled(filter, choice));
      return;
    }
    if (activeTab !== "active") selectStatus("active");
    if (!filter.includes(choice)) setFilter([...filter, choice]);
  };

  const managementChips: FilterChip[] = [
    ...(managementFilters.filterRole.length > 0
      ? [
          {
            label: `Access role: ${managementFilters.filterRole
              .map((role) => ORG_ROLE_LABELS[role])
              .join(", ")}`,
            onClear: () => managementFilters.setFilterRole([]),
          },
        ]
      : []),
    ...(managementFilters.filterAccount.length > 0
      ? [
          {
            label: `Account: ${managementFilters.filterAccount
              .map((state) => STAFF_ACCOUNT_STATE_LABELS[state])
              .join(", ")}`,
            onClear: () => managementFilters.setFilterAccount([]),
          },
        ]
      : []),
  ];
  const visibleFilterCount = showManagement ? managementActiveFilterCount : activeFilterCount;
  const hasDirectoryTabs = canSeeManagementUsers && managementDepts.length > 0;
  const managementTabLabel = capitalizeFirst(managementDepartmentLabel.toLowerCase());

  const tabs: {
    key: EmployeeTab;
    label: string;
    count: number;
  }[] = canManageEmployees
    ? [
        {
          key: "all",
          label: "All",
          count: employees.length + inactiveEmployees.length + removedEmployees.length,
        },
        { key: "active", label: "Active", count: employees.length },
        {
          key: "inactive",
          label: EMPLOYMENT_STATUS_LABELS.inactive,
          count: inactiveEmployees.length,
        },
        ...(tabCounts.suspended > 0
          ? [{ key: "suspended" as const, label: "Suspended", count: tabCounts.suspended }]
          : []),
        { key: "removed", label: EMPLOYMENT_STATUS_LABELS.removed, count: removedEmployees.length },
      ]
    : [{ key: "active", label: "Active", count: employees.length }];

  const selectedEmployee = expandedEmpId
    ? ([...employees, ...inactiveEmployees, ...removedEmployees].find(
        (employee) => employee.id === expandedEmpId,
      ) ?? null)
    : null;
  const selectedAccountState = selectedEmployee
    ? getPersonAccountState(
        selectedEmployee,
        [...pendingInvitations, ...expiredInvitations].filter(
          (invitation) => invitation.employeeId === selectedEmployee.id,
        ),
        nowMs,
      )
    : null;
  const canMoveSelectedToNewEmail =
    !!selectedEmployee &&
    canOfferMoveToNewEmail({
      employee: selectedEmployee,
      orgRole: effectiveOrgRoleByEmployeeId.get(selectedEmployee.id) ?? null,
      currentUserId,
      canGrantElevatedRoles: canManageManagementAccess,
    });
  const selectedEmployeeDirectoryPerson = selectedEmployee
    ? (directory.find((person) => person.employeeId === selectedEmployee.id) ?? null)
    : null;
  const selectedEmployeeHasPendingManagementInvite =
    !!selectedEmployeeDirectoryPerson &&
    selectedEmployeeDirectoryPerson.managementDepartmentIds.length > 0 &&
    selectedEmployeeDirectoryPerson.invitationStatus !== null &&
    !selectedEmployeeDirectoryPerson.hasAppAccess;
  const selectedPerson = expandedPersonId
    ? (departmentUsers.find((user) => user.personId === expandedPersonId) ?? null)
    : null;

  const syncDirectoryPersonInCaches = useCallback(
    (updatedPerson?: DirectoryPerson | null) => {
      if (!orgId || !updatedPerson) return;

      queryClient.setQueryData(
        queryKeys.org.directory(orgId),
        (current: DirectoryPerson[] | undefined) =>
          current?.map((person) =>
            person.personId === updatedPerson.personId ? updatedPerson : person,
          ) ?? current,
      );
      setManagementSchedulePerson((current) =>
        current?.personId === updatedPerson.personId ? updatedPerson : current,
      );
    },
    [orgId, queryClient],
  );

  const syncMembershipInCaches = useCallback(
    (membership: OrganizationUser) => {
      if (!orgId) return;
      queryClient.setQueryData(
        queryKeys.org.directory(orgId),
        (current: DirectoryPerson[] | undefined) =>
          current?.map((person) =>
            person.userId === membership.id
              ? {
                  ...person,
                  orgRole: membership.orgRole,
                  adminPermissions: membership.adminPermissions,
                  membershipUpdatedAt: membership.updatedAt,
                }
              : person,
          ),
      );
    },
    [orgId, queryClient],
  );

  const syncExistingEmployeeInCaches = useCallback(
    (updatedEmployee?: Employee | null) => {
      if (!orgId || !updatedEmployee) return;

      // Invalidate instead of manually patching the cache. The manual patch
      // had a race: if the directory query refetched between an admin's edit
      // and the patch, the patch could clobber fresher fields written by a
      // concurrent admin. Invalidate-and-refetch is slightly slower but
      // correct under concurrent edits. (audit M3)
      queryClient.invalidateQueries({
        queryKey: queryKeys.employees.all(orgId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.org.directory(orgId),
      });
      setManagementAccessEmployee((current) =>
        current?.id === updatedEmployee.id ? updatedEmployee : current,
      );
    },
    [orgId, queryClient],
  );

  const syncManagementScheduleEmployeeInCaches = useCallback(
    (person: DirectoryPerson, employee: Employee) => {
      if (!orgId) return;
      syncExistingEmployeeInCaches(employee);
      syncDirectoryPersonInCaches(mergeEmployeeIntoDirectoryPerson(person, employee));
    },
    [orgId, syncDirectoryPersonInCaches, syncExistingEmployeeInCaches],
  );

  const patchSelectedMembership = async (
    patch: {
      orgRole?: OrganizationRole;
      adminPermissions?: AdminPermissions;
    },
    accessToken?: string,
  ) => {
    const person = selectedEmployeeDirectoryPerson;
    if (!orgId || !person?.userId || !person.membershipUpdatedAt) return;
    const membership = await updateOrganizationMembershipGuarded(
      {
        orgId,
        userId: person.userId,
        expectedUpdatedAt: person.membershipUpdatedAt,
        ...patch,
      },
      accessToken,
    );
    syncMembershipInCaches(membership);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.org.directory(orgId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.org.users(orgId) }),
    ]);
  };

  const canWriteSelectedMembership = Boolean(
    canManageManagementAccess &&
    orgId &&
    selectedEmployeeDirectoryPerson?.userId &&
    selectedEmployeeDirectoryPerson.membershipUpdatedAt,
  );

  // Access writes for whoever's detail panel is open: the slide-over's header
  // role select and its on-panel permissions launcher. The management-access
  // popup gets neither, since it edits departments and nothing else. Someone
  // with no login yet holds their access on the pending invitation, so that
  // branch replaces the invite rather than patching a membership.
  const selectedEmployeeRoleChange = !canManageManagementAccess
    ? undefined
    : canWriteSelectedMembership
      ? (newRole: OrganizationRole, accessToken?: string) =>
          patchSelectedMembership({ orgRole: newRole }, accessToken)
      : selectedEmployee
        ? roleChangeHandlerFor(selectedEmployee.id, null, null)
        : undefined;

  const selectedEmployeePermissionsChange = canWriteSelectedMembership
    ? (permissions: AdminPermissions, accessToken?: string) =>
        patchSelectedMembership({ adminPermissions: permissions }, accessToken)
    : undefined;

  // The `employees` prop is the on-schedule list (parent filters out rows with
  // no focus areas). Management-only members have an employees row but no
  // focus areas, so they're absent from `employees`/`inactiveEmployees`/
  // `removedEmployees`. Read the unfiltered list from the React Query cache
  // (populated by useEmployees) so lookups by id still find them.
  const findEmployeeById = useCallback(
    (id: string | null): Employee | null => {
      if (!id) return null;
      if (orgId) {
        const cached = queryClient.getQueryData<Employee[]>(queryKeys.employees.all(orgId));
        const hit = cached?.find((employee) => employee.id === id);
        if (hit) return hit;
      }
      return (
        [...employees, ...inactiveEmployees, ...removedEmployees].find(
          (employee) => employee.id === id,
        ) ?? null
      );
    },
    [employees, inactiveEmployees, orgId, queryClient, removedEmployees],
  );

  return (
    <>
      <div className="px-[var(--dg-page-gutter)] py-4 md:py-6 lg:py-8">
        <div className="flex min-h-[38px] items-center justify-between gap-3">
          <h1 className="text-[length:var(--dg-type-page-title-size)] font-bold tracking-tight text-[var(--dg-color-text-primary)]">
            Directory
          </h1>
          {headerAction}
        </div>
        {hasDirectoryTabs ? (
          <UnderlineTabs
            className="dg-people-group mt-2 mb-4"
            aria-label="Directory lists"
            idPrefix={DIRECTORY_TABS_ID}
            items={[
              {
                value: "schedule",
                label: "On the schedule",
                count: employees.length,
                countLabel: `${employees.length} people`,
              },
              {
                value: "teams",
                label: managementTabLabel,
                ...(directoryLoading
                  ? {}
                  : {
                      count: departmentUsers.length,
                      countLabel: `${departmentUsers.length} people`,
                    }),
              },
            ]}
            value={showManagement ? "teams" : "schedule"}
            onChange={(value) => {
              setShowManagement(value === "teams");
              setFilterOpen(false);
            }}
          />
        ) : (
          <div className="h-4" />
        )}
        <div
          className="space-y-4"
          {...(hasDirectoryTabs
            ? underlineTabPanelProps(DIRECTORY_TABS_ID, showManagement ? "teams" : "schedule")
            : {})}
        >
          {directoryHasMore && (
            <div
              className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-[13px]"
              style={{
                borderColor: "var(--dg-color-border-light)",
                background: "var(--color-muted)",
                color: "var(--dg-color-text-muted)",
              }}
            >
              <span>Not everyone is shown yet. Use search or filters to find specific people.</span>
              <Button
                type="button"
                className="dg-btn dg-btn-secondary"
                onClick={loadMoreDirectory}
                disabled={directoryLoadingMore}
              >
                <ButtonLoading loading={directoryLoadingMore}>Load more</ButtonLoading>
              </Button>
            </div>
          )}

          {/* Headcount and credential totals are management reading; a
              regular user's directory is the list itself. */}
          {!regularUserMode && !showManagement && (
            <ScheduleStatCards
              stats={scheduleStats}
              certifications={certifications}
              certificationLabel={certificationLabel}
              showAccess={showAccessControls}
              isAccessReady={invitationStateReady}
              isEmploymentPressed={(type: EmploymentType) =>
                isCardPressed(filterEmploymentType, type)
              }
              onToggleEmployment={(type: EmploymentType) =>
                toggleCard(filterEmploymentType, setFilterEmploymentType, type)
              }
              isCertificationPressed={(choice: CertificationChoice) =>
                isCardPressed(filterCertification, choice)
              }
              onToggleCertification={(choice: CertificationChoice) =>
                toggleCard(filterCertification, setFilterCertification, choice)
              }
              isAccessPressed={(state: StaffAccountState) => isCardPressed(filterAccount, state)}
              onToggleAccess={(state: StaffAccountState) =>
                toggleCard(filterAccount, setFilterAccount, state)
              }
              isAwayPressed={activeTab === "inactive"}
              onToggleAway={() => selectStatus(activeTab === "inactive" ? "active" : "inactive")}
              onOpenPerson={setExpandedEmpId}
              onShowFilters={() => setFilterOpen(true)}
            />
          )}
          {!regularUserMode && showManagement && !directoryLoading && (
            <TeamStatCards
              stats={teamStats}
              title={managementTabLabel}
              showAccess={showAccessControls}
              selectedTeamId={deptFilterId}
              onToggleTeam={(id) => setDeptFilterId(deptFilterId === id ? null : id)}
              isRolePressed={(role) => managementFilters.filterRole.includes(role)}
              onToggleRole={(role) =>
                managementFilters.setFilterRole(toggled(managementFilters.filterRole, role))
              }
              isAccessPressed={(state) => managementFilters.filterAccount.includes(state)}
              onToggleAccess={(state) =>
                managementFilters.setFilterAccount(toggled(managementFilters.filterAccount, state))
              }
            />
          )}

          <div
            data-testid="people-toolbar"
            className="dg-toolbar-type dg-field-raised flex flex-wrap items-center gap-2"
          >
            <div
              data-testid="people-search"
              data-tour="people-search"
              className={cn(
                "relative min-w-0 flex-[1_1_160px] max-md:basis-full",
                // Beside every button there's no room for it on a laptop.
                !showManagement && tabs.length > 1 && "max-[1359px]:basis-full",
              )}
            >
              <Search
                size={14}
                strokeWidth={2.5}
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-[var(--dg-color-text-faint)]"
                style={{ left: 12 }}
              />
              <input
                id="people-search-input"
                name="people-search"
                type="search"
                autoComplete="off"
                aria-label="Search people"
                className="dg-input w-full"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={clearSearchOnEscape(() => setSearchQuery(""))}
                placeholder={
                  regularUserMode
                    ? "Search by name or qualification"
                    : "Search by name, email or phone"
                }
                style={{
                  paddingLeft: 32,
                  paddingRight: searchQuery ? SEARCH_CLEAR_PADDING : 12,
                }}
              />
              {searchQuery && <SearchClearButton onClear={() => setSearchQuery("")} />}
            </div>
            {/* A computer sorts by the table's headings. Without staff details
                there is no ID heading to get back to the usual order with. */}
            {(isMobile || !canViewEmployeeDetails) && !showManagement && (
              <CustomSelect
                ariaLabel="Sort staff by"
                value={sortConfig.key}
                options={STAFF_SORT_OPTIONS.filter(
                  ({ value }) =>
                    (value !== "access" || showAccessControls) &&
                    (value !== "joined" || canViewEmployeeDetails),
                )}
                onChange={setSortKey}
                fontSize="var(--dg-fs-navigation-item)"
                fontWeight="var(--dg-type-control-weight)"
                activeFontWeight="var(--dg-type-control-weight)"
                letterSpacing="normal"
              />
            )}

            {isMobile && showManagement && (
              <CustomSelect
                ariaLabel="Sort people by"
                value={managementFilters.sortKey}
                options={MANAGEMENT_SORT_OPTIONS}
                onChange={managementFilters.setSortKey}
                fontSize="var(--dg-fs-navigation-item)"
                fontWeight="var(--dg-type-control-weight)"
                activeFontWeight="var(--dg-type-control-weight)"
                letterSpacing="normal"
              />
            )}

            <MaybeHint
              content={
                !isMobile
                  ? null
                  : visibleFilterCount > 0
                    ? `Filter (${visibleFilterCount} on)`
                    : "Filter"
              }
            >
              {/* Counts the tab you're looking at, so it never reports
                  filters the visible list isn't being narrowed by. */}
              <Button
                ref={filterBtnRef}
                data-tour="people-filter"
                onClick={() => setFilterOpen((current) => !current)}
                aria-label={
                  isMobile && visibleFilterCount > 0 ? `Filter (${visibleFilterCount})` : undefined
                }
                aria-expanded={filterOpen}
                aria-haspopup="dialog"
                className="dg-btn dg-btn-secondary dg-tabular-nums relative"
              >
                {isMobile ? (
                  <>
                    <SlidersHorizontal size={14} strokeWidth={2.25} aria-hidden="true" />
                    <span className="sr-only">Filter</span>
                    <NumericBadge
                      count={visibleFilterCount}
                      size="sm"
                      tone="brand"
                      className="absolute -top-1.5 -right-1.5"
                    />
                  </>
                ) : visibleFilterCount > 0 ? (
                  `Filter (${visibleFilterCount})`
                ) : (
                  "Filter"
                )}
              </Button>
            </MaybeHint>

            {/* A strip with one tab is a label wearing a control's clothes:
                it invites a choice the viewer does not have. Viewers who
                can't manage employees only ever get "Active". */}
            {!showManagement && tabs.length > 1 && (
              <ScrollableTabs
                data-tour="people-tabs"
                className="dg-span-tabs dg-span-tabs--light max-w-full max-md:order-last max-md:basis-full md:flex-none"
              >
                {tabs.map((tab) => {
                  const active = activeTab === tab.key;

                  return (
                    <span key={tab.key} style={{ display: "contents" }}>
                      <Button
                        onClick={() => selectStatus(tab.key)}
                        className={`dg-span-tab${active ? " active" : ""}`}
                      >
                        {tab.label}
                        <NumericBadge
                          count={tab.count}
                          tone="label"
                          className="dg-span-tab-count"
                        />
                      </Button>
                    </span>
                  );
                })}
              </ScrollableTabs>
            )}

            {showManagement && managementDepts.length > 0 && (
              <ScrollableTabs className="dg-span-tabs dg-span-tabs--light max-w-full max-md:order-last max-md:basis-full md:flex-none">
                <Button
                  onClick={() => setDeptFilterId(null)}
                  className={`dg-span-tab${deptFilterId === null ? " active" : ""}`}
                >
                  All
                  <NumericBadge
                    count={departmentUsers.length}
                    tone="label"
                    className="dg-span-tab-count"
                  />
                </Button>
                {managementDepts
                  .filter((department) => deptCounts.has(department.id))
                  .map((department) => {
                    const active = deptFilterId === department.id;

                    return (
                      <span key={department.id} style={{ display: "contents" }}>
                        <Button
                          onClick={() => setDeptFilterId(active ? null : department.id)}
                          className={`dg-span-tab${active ? " active" : ""}`}
                        >
                          {department.name}
                          <NumericBadge
                            count={deptCounts.get(department.id) ?? 0}
                            tone="label"
                            className="dg-span-tab-count"
                          />
                        </Button>
                      </span>
                    );
                  })}
              </ScrollableTabs>
            )}

            {canShowReorder && (
              <MaybeHint
                content={
                  !hasReorderableStaffRows
                    ? "Needs at least 2 staff in the list"
                    : isMobile
                      ? "Reorder staff"
                      : null
                }
              >
                <Button
                  onClick={() => {
                    if (!hasReorderableStaffRows) return;
                    handleEnterReorder();
                    setExpandedEmpId(null);
                    setPage(1);
                  }}
                  className="dg-btn dg-btn-secondary"
                  aria-label="Reorder"
                  disabled={!hasReorderableStaffRows}
                >
                  {isMobile ? (
                    <svg
                      aria-hidden="true"
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="currentColor"
                    >
                      <rect x="3" y="2" width="2" height="2" rx="1" />
                      <rect x="9" y="2" width="2" height="2" rx="1" />
                      <rect x="3" y="6" width="2" height="2" rx="1" />
                      <rect x="9" y="6" width="2" height="2" rx="1" />
                      <rect x="3" y="10" width="2" height="2" rx="1" />
                      <rect x="9" y="10" width="2" height="2" rx="1" />
                    </svg>
                  ) : (
                    "Reorder"
                  )}
                </Button>
              </MaybeHint>
            )}

            {!showManagement && canManageEmployees && orgId && !isMobile && (
              <MaybeHint content={!featureFlags.csvImport ? OUTAGE_REASONS.import : null}>
                <Button
                  onClick={() => setShowImport(true)}
                  data-tour="people-import"
                  className="dg-btn dg-btn-secondary"
                  disabled={!featureFlags.csvImport}
                >
                  Import
                </Button>
              </MaybeHint>
            )}

            {!showManagement && canViewEmployeeDetails && orgId && !isMobile && (
              <MaybeHint
                content={
                  !featureFlags.csvExport
                    ? OUTAGE_REASONS.export
                    : !hasExportableStaffRows
                      ? "No staff to export"
                      : null
                }
              >
                <Button
                  data-tour="people-export"
                  onClick={() => handleExport()}
                  loading={exporting}
                  className="dg-btn dg-btn-secondary"
                  disabled={!hasExportableStaffRows || !featureFlags.csvExport}
                >
                  Export
                </Button>
              </MaybeHint>
            )}

            {canAddScheduled && canAddManagement && (
              <>
                <Button
                  ref={addBtnRef}
                  data-tour="people-add"
                  onClick={() => setAddMenuOpen((open) => !open)}
                  aria-expanded={addMenuOpen}
                  aria-haspopup="menu"
                  className="dg-btn dg-btn-primary"
                >
                  Add
                  <ChevronDown size={14} />
                </Button>
                {addMenuOpen && (
                  <Menu
                    open
                    onOpenChange={(nextOpen) => {
                      if (!nextOpen) setAddMenuOpen(false);
                    }}
                  >
                    <MenuContent
                      anchor={addBtnRef}
                      side="bottom"
                      align="end"
                      sideOffset={6}
                      positionMethod="fixed"
                      collisionPadding={8}
                      finalFocus={addBtnRef}
                      style={{ minWidth: 180 }}
                    >
                      <MenuItem
                        data-tour="people-add-scheduled"
                        onClick={() => {
                          setAddMenuOpen(false);
                          onAdd();
                        }}
                      >
                        Scheduled staff
                      </MenuItem>
                      <MenuItem
                        onClick={() => {
                          setAddMenuOpen(false);
                          setShowManagementInvite(true);
                        }}
                      >
                        Administrative team
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                )}
              </>
            )}

            {canAddScheduled && !canAddManagement && (
              <Button data-tour="people-add" onClick={onAdd} className="dg-btn dg-btn-primary">
                Add
              </Button>
            )}

            {!canAddScheduled && canAddManagement && (
              <Button
                onClick={() => setShowManagementInvite(true)}
                className="dg-btn dg-btn-primary"
              >
                Add
              </Button>
            )}
          </div>

          {showManagement && (
            <FilterChips chips={managementChips} onClearAll={managementFilters.clearFilters} />
          )}

          {!showManagement && (
            <StaffContextBar
              filterEmploymentType={filterEmploymentType}
              filterDepartment={filterDepartment}
              filterFocusArea={filterFocusArea}
              filterCertification={filterCertification}
              filterRole={filterRole}
              filterAccount={filterAccount}
              filterOrgRole={showAccessControls ? filterOrgRole : NO_ORG_ROLES}
              filterPhonePresence={filterPhonePresence}
              hasActiveFilters={hasActiveFilters}
              onClearEmploymentType={() => setFilterEmploymentType([])}
              onClearDepartment={() => setFilterDepartment([])}
              onClearFocusArea={() => setFilterFocusArea([])}
              onClearCertification={() => setFilterCertification([])}
              onClearRole={() => setFilterRole([])}
              onClearAccount={() => setFilterAccount([])}
              onClearOrgRole={() => setFilterOrgRole([])}
              onClearPhonePresence={() => setFilterPhonePresence([])}
              onClearAll={clearFilters}
              focusAreas={focusAreas}
              certifications={certifications}
              roles={roles}
              departments={scheduledDepts}
              focusAreaLabel={focusAreaLabel}
              certificationLabel={certificationLabel}
              roleLabel={roleLabel}
              departmentLabel={departmentLabel}
              selectionCount={selectedIds.size}
              selectedIds={selectedIds}
              canManageEmployees={canManageEmployees}
              canManageManagementAccess={canManageManagementAccess}
              displayList={displayList}
              pendingInviteByEmployeeId={pendingInviteByEmployeeId}
              onBulkInvite={(employeesToInvite) => {
                setInviteEmployee(employeesToInvite[0]);
                setInviteQueue(employeesToInvite.slice(1));
              }}
              onBulkStatus={onBulkStatusChange ? openBulkStatus : undefined}
              canOffboard={(employee) =>
                canOffboardAtTier(
                  { isSuperAdmin: !!isSuperAdmin, isGridmaster: !!isGridmaster },
                  effectiveOrgRoleByEmployeeId.get(employee.id),
                )
              }
              currentUserId={currentUserId}
              onClearSelection={clearSelection}
              isReordering={isReordering}
              isDirty={isDirty}
              onSaveOrder={handleSaveOrder}
              onDiscardReorder={handleDiscardReorder}
              onCancelReorder={handleCancelReorder}
            />
          )}

          {!showManagement && (
            <StaffFilterPopover
              open={filterOpen}
              onClose={() => setFilterOpen(false)}
              anchorRef={filterBtnRef.current}
              filterEmploymentType={filterEmploymentType}
              onFilterEmploymentTypeChange={setFilterEmploymentType}
              filterDepartment={filterDepartment}
              onFilterDepartmentChange={setFilterDepartment}
              filterFocusArea={filterFocusArea}
              onFilterFocusAreaChange={setFilterFocusArea}
              filterCertification={filterCertification}
              onFilterCertificationChange={setFilterCertification}
              filterRole={filterRole}
              onFilterRoleChange={setFilterRole}
              focusAreas={focusAreas}
              certifications={certifications}
              roles={roles}
              departments={scheduledDepts}
              focusAreaLabel={focusAreaLabel}
              certificationLabel={certificationLabel}
              roleLabel={roleLabel}
              departmentLabel={departmentLabel}
              filterAccount={filterAccount}
              onFilterAccountChange={setFilterAccount}
              filterOrgRole={filterOrgRole}
              onFilterOrgRoleChange={setFilterOrgRole}
              showAccessControls={showAccessControls}
              filterPhonePresence={filterPhonePresence}
              onFilterPhonePresenceChange={setFilterPhonePresence}
              onClearAll={clearFilters}
              hasActiveFilters={hasActiveFilters}
              showAdministrativeFilters={!regularUserMode}
            />
          )}

          {showManagement && (
            <ManagementFilterPopover
              anchorRef={filterBtnRef.current}
              filterAccount={managementFilters.filterAccount}
              filterRole={managementFilters.filterRole}
              hasActiveFilters={managementHasActiveFilters}
              open={filterOpen}
              onClearAll={managementFilters.clearFilters}
              onClose={() => setFilterOpen(false)}
              onFilterAccountChange={managementFilters.setFilterAccount}
              onFilterRoleChange={managementFilters.setFilterRole}
              showAccountFilter={canViewEmployeeDetails || canManageEmployees}
            />
          )}

          {!showManagement &&
            (rawList.length > 0 ? (
              <>
                <div
                  data-tour="staff-table"
                  data-testid="staff-table"
                  className="@container overflow-x-auto rounded-[var(--dg-radius-md)] border border-[var(--dg-color-border-light)] bg-[var(--dg-color-surface)]"
                >
                  {isReordering ? (
                    <div
                      className="dg-staff-directory-table"
                      style={
                        {
                          minWidth: reorderLayout.minWidth,
                          "--dg-staff-columns": reorderLayout.gridTemplate,
                        } as CSSProperties
                      }
                    >
                      <div className="dg-staff-directory-header bg-[var(--dg-color-bg)]">
                        <div className="dg-staff-directory-head-cell flex">
                          <Hint content={hint("Seniority order")}>
                            <span className="inline-flex select-none items-center gap-1">
                              ID{" "}
                              <SortIcon
                                active={sortConfig.key === "seniority"}
                                dir={sortConfig.dir}
                              />
                            </span>
                          </Hint>
                        </div>
                        <div className="dg-staff-directory-head-cell flex">
                          <span className="inline-flex items-center gap-1">
                            Name{" "}
                            <SortIcon active={sortConfig.key === "name"} dir={sortConfig.dir} />
                          </span>
                        </div>
                        <div className="dg-staff-directory-head-cell flex">Employment</div>
                        <div className="dg-staff-directory-head-cell flex">{focusAreaLabel}</div>
                        <div className="dg-staff-directory-head-cell flex">
                          {certificationLabel}
                        </div>
                        <div className="dg-staff-directory-head-cell flex">{roleLabel}</div>
                        <div className="dg-staff-directory-head-cell flex">Access role</div>
                        <div className="dg-staff-directory-head-cell flex">Joined</div>
                      </div>
                      <div className="dg-staff-directory-body">
                        {paginatedList.map((employee, index) => {
                          const motion = rowReorder.getItemMotion(employee);

                          return (
                            <StaffReorderListRow
                              key={employee.id}
                              emp={employee}
                              globalIndex={index}
                              isExpanded={false}
                              isReordering
                              isDragging={motion.isDragging}
                              isMoving={motion.isMoving}
                              dragPhase={motion.dragPhase ?? undefined}
                              canManageEmployees={canManageEmployees}
                              canViewEmployeeDetails={canViewEmployeeDetails}
                              showStatus={false}
                              canNavigateToDetailsPage={canManageEmployees}
                              isSelected={selectedIds.has(employee.id)}
                              focusAreas={focusAreas}
                              certifications={certifications}
                              roles={roles}
                              useCompactRoleCertificationLabels={useCompactRoleCertificationLabels}
                              orgRole={effectiveOrgRoleByEmployeeId.get(employee.id) ?? null}
                              invitationStateReady={invitationStateReady}
                              directoryLoading={directoryLoading}
                              pendingInviteByEmployeeId={pendingInviteByEmployeeId}
                              onToggleSelect={toggleSelect}
                              onRowClick={() => undefined}
                              onRowRef={(node) => rowReorder.setItemNode(employee, node)}
                              dragOffsetY={motion.offsetY}
                              reorderHandleProps={rowReorder.getHandleProps(index)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <Table
                      className="table-fixed"
                      style={{ minWidth: rosterLayout.minWidth }}
                      showScrollCues
                      scrollLabel="People roster"
                    >
                      <TableHeader>
                        <UITableRow className="bg-[var(--dg-color-bg)] hover:bg-transparent">
                          {canViewEmployeeDetails && canManageEmployees && (
                            <TableHead
                              className="pl-4"
                              style={{ width: rosterLayout.width("select") }}
                            >
                              <input
                                type="checkbox"
                                aria-label="Select everyone on this page"
                                checked={
                                  paginatedList.length > 0 &&
                                  paginatedList.every((employee) => selectedIds.has(employee.id))
                                }
                                onChange={() => toggleSelectAll(paginatedList)}
                                className="dg-checkbox"
                              />
                            </TableHead>
                          )}
                          {canViewEmployeeDetails && (
                            <TableHead
                              style={{ width: rosterLayout.width("id") }}
                              aria-sort={ariaSort(sortConfig.key === "seniority", sortConfig.dir)}
                            >
                              <Hint content={hint("Sort by seniority")}>
                                <span>
                                  <SortHeading
                                    label="ID"
                                    aria-label="ID, sort by seniority"
                                    data-tour="people-sort"
                                    isActive={sortConfig.key === "seniority"}
                                    dir={sortConfig.dir}
                                    onSort={() => handleSort("seniority")}
                                  />
                                </span>
                              </Hint>
                            </TableHead>
                          )}
                          <TableHead
                            style={{ width: rosterLayout.width("name") }}
                            aria-sort={ariaSort(sortConfig.key === "name", sortConfig.dir)}
                          >
                            <SortHeading
                              label="Name"
                              aria-label="Name, sort by name"
                              isActive={sortConfig.key === "name"}
                              dir={sortConfig.dir}
                              onSort={() => handleSort("name")}
                            />
                          </TableHead>
                          {canViewEmployeeDetails && (
                            <TableHead style={{ width: rosterLayout.width("employment") }}>
                              Employment
                            </TableHead>
                          )}
                          <TableHead className="truncate">{focusAreaLabel}</TableHead>
                          <TableHead
                            className="truncate"
                            style={{ width: rosterLayout.width("certification") }}
                          >
                            {certificationLabel}
                          </TableHead>
                          <TableHead
                            className="truncate"
                            style={{ width: rosterLayout.width("roles") }}
                          >
                            {roleLabel}
                          </TableHead>
                          {canViewEmployeeDetails && (
                            <TableHead
                              style={{ width: rosterLayout.width("access") }}
                              aria-sort={ariaSort(sortConfig.key === "access", sortConfig.dir)}
                            >
                              {showAccessControls ? (
                                <SortHeading
                                  label="Access role"
                                  aria-label="Access role, sort by access role"
                                  isActive={sortConfig.key === "access"}
                                  dir={sortConfig.dir}
                                  onSort={() => handleSort("access")}
                                />
                              ) : (
                                "Access role"
                              )}
                            </TableHead>
                          )}
                          {canViewEmployeeDetails && (
                            <TableHead
                              className="pr-4"
                              style={{ width: rosterLayout.width("joined") }}
                              aria-sort={ariaSort(sortConfig.key === "joined", sortConfig.dir)}
                            >
                              <SortHeading
                                label="Joined"
                                aria-label="Joined, sort by date joined"
                                isActive={sortConfig.key === "joined"}
                                dir={sortConfig.dir}
                                onSort={() => handleSort("joined")}
                              />
                            </TableHead>
                          )}
                        </UITableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedList.map((employee, index) => {
                          const globalIndex = (page - 1) * pageSize + index;
                          const isExpanded = employee.id === expandedEmpId;

                          return (
                            <StaffTableRow
                              key={employee.id}
                              emp={employee}
                              globalIndex={globalIndex}
                              isExpanded={isExpanded}
                              isReordering={false}
                              isDragging={false}
                              canManageEmployees={canManageEmployees}
                              canViewEmployeeDetails={canViewEmployeeDetails}
                              showStatus={activeTab === "all"}
                              canNavigateToDetailsPage={canManageEmployees}
                              isSelected={selectedIds.has(employee.id)}
                              focusAreas={focusAreas}
                              certifications={certifications}
                              roles={roles}
                              useCompactRoleCertificationLabels={useCompactRoleCertificationLabels}
                              orgRole={effectiveOrgRoleByEmployeeId.get(employee.id) ?? null}
                              onRoleChange={roleChangeHandlerFor(
                                employee.id,
                                directoryByEmployeeId.get(employee.id)?.userId,
                                directoryByEmployeeId.get(employee.id)?.membershipUpdatedAt,
                              )}
                              invitationStateReady={invitationStateReady}
                              directoryLoading={directoryLoading}
                              pendingInviteByEmployeeId={pendingInviteByEmployeeId}
                              onToggleSelect={toggleSelect}
                              onRowClick={(employeeId) =>
                                setExpandedEmpId(isExpanded ? null : employeeId)
                              }
                            />
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </div>

                {!isReordering && (
                  <StaffPagination
                    page={page}
                    totalPages={totalPages}
                    totalCount={totalCount}
                    pageSize={pageSize}
                    onPageChange={setPage}
                  />
                )}
              </>
            ) : (
              <StaffEmptyState
                activeTab={activeTab}
                hasFilters={Boolean(searchQuery || hasActiveFilters)}
                activeFilterCount={activeFilterCount}
                onClearFilters={clearFilters}
              />
            ))}

          {canSeeManagementUsers &&
            showManagement &&
            (filteredDeptUsers.length > 0 ? (
              <div className="@container overflow-x-auto rounded-[var(--dg-radius-md)] border border-[var(--dg-color-border-light)] bg-[var(--dg-color-surface)]">
                <Table
                  className="table-fixed"
                  style={{ minWidth: teamsLayout.minWidth }}
                  showScrollCues
                  scrollLabel="People roster"
                >
                  <TableHeader>
                    <UITableRow className="bg-[var(--dg-color-bg)] hover:bg-transparent">
                      {canViewEmployeeDetails && (
                        <TableHead className="pl-4" style={{ width: teamsLayout.width("id") }}>
                          ID
                        </TableHead>
                      )}
                      <TableHead
                        className={canViewEmployeeDetails ? undefined : "pl-4"}
                        style={{ width: teamsLayout.width("name") }}
                        aria-sort={ariaSort(
                          managementFilters.sortKey === "name",
                          managementFilters.sortDir,
                        )}
                      >
                        <SortHeading
                          label="Name"
                          aria-label="Name, sort by name"
                          data-tour="people-sort"
                          isActive={managementFilters.sortKey === "name"}
                          dir={managementFilters.sortDir}
                          onSort={() => managementFilters.handleSort("name")}
                        />
                      </TableHead>
                      {!regularUserMode && (
                        <TableHead style={{ width: teamsLayout.width("status") }}>Status</TableHead>
                      )}
                      <TableHead style={{ width: teamsLayout.width("teams") }}>Teams</TableHead>
                      <TableHead className="truncate">{focusAreaLabel}</TableHead>
                      <TableHead className="truncate" style={{ width: teamsLayout.width("roles") }}>
                        {roleLabel}
                      </TableHead>
                      <TableHead
                        style={{ width: teamsLayout.width("access") }}
                        aria-sort={ariaSort(
                          managementFilters.sortKey === "access",
                          managementFilters.sortDir,
                        )}
                      >
                        <SortHeading
                          label="Access role"
                          aria-label="Access role, sort by access role"
                          isActive={managementFilters.sortKey === "access"}
                          dir={managementFilters.sortDir}
                          onSort={() => managementFilters.handleSort("access")}
                        />
                      </TableHead>
                      {showAccessControls && (
                        <TableHead className="pr-4" style={{ width: teamsLayout.width("joined") }}>
                          Joined
                        </TableHead>
                      )}
                    </UITableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDeptUsers.map((person) => {
                      const personDepts = person.managementDepartmentIds
                        .map((departmentId) =>
                          managementDepts.find((department) => department.id === departmentId),
                        )
                        .filter(
                          (department): department is NonNullable<typeof department> =>
                            department != null,
                        );
                      const isPending = person.invitationStatus !== null && !person.hasAppAccess;
                      // On-schedule members open the same StaffDetailPanel/
                      // StaffReadOnlyDetailPanel the People table uses (via
                      // expandedEmpId), so every field is editable from
                      // whichever list you opened them from. Management-only
                      // people and pending invites still use the lighter
                      // ManagementStaffPanel via expandedPersonId.
                      const isOnScheduleMember =
                        hasSavedScheduleAssignment(person) && person.employeeId;
                      const isExpanded = isOnScheduleMember
                        ? person.employeeId === expandedEmpId
                        : person.personId === expandedPersonId;
                      const statusLabel = isPending
                        ? person.invitationStatus === "expired"
                          ? "Expired"
                          : "Pending"
                        : describeEmploymentStatus(
                            person.employeeStatus,
                            person.employeeId ? awayUntilByEmployeeId.get(person.employeeId) : null,
                            person.employeeId
                              ? suspendedAtByEmployeeId.get(person.employeeId)
                              : null,
                            person.employeeId
                              ? suspendedUntilByEmployeeId.get(person.employeeId)
                              : null,
                          );
                      const isSuspended =
                        !!person.employeeId && suspendedAtByEmployeeId.has(person.employeeId);
                      const statusTone: StatusPillTone = isPending
                        ? "warning"
                        : person.employeeStatus === "removed" || isSuspended
                          ? "danger"
                          : person.employeeStatus === "inactive"
                            ? "warning"
                            : "success";
                      const displayName =
                        person.firstName || person.lastName
                          ? `${person.firstName} ${person.lastName}`.trim()
                          : // A pending invite carries no name, so the address is the only
                            // identity it has. Viewers without contact access get neither,
                            // and an unlabelled row is clearer than an empty one.
                            person.email || "Invited member";
                      const initials = getAvatarInitials(displayName);
                      const avatarTone = getAvatarTone(
                        getDirectoryPersonAvatarSeed(person),
                        isDarkTheme,
                        person.avatarColor,
                      );
                      const isYou = isSelfAction(currentUserId, person.userId);

                      return (
                        <UITableRow
                          key={person.personId}
                          className={`cursor-pointer transition-colors ${
                            isExpanded
                              ? "bg-[var(--dg-color-control-active-bg)]"
                              : "hover:bg-[var(--dg-color-bg)]"
                          }`}
                          onClick={() =>
                            isOnScheduleMember
                              ? setExpandedEmpId(isExpanded ? null : person.employeeId)
                              : setExpandedPersonId(isExpanded ? null : person.personId)
                          }
                          style={{ opacity: isPending ? 0.7 : 1 }}
                        >
                          {canViewEmployeeDetails && (
                            <TableCell className="py-2.5 pl-4">
                              <span className="dg-tabular-nums text-[length:var(--dg-fs-label)]">
                                {person.employeeNumber !== null ? `#${person.employeeNumber}` : "-"}
                              </span>
                            </TableCell>
                          )}

                          <TableCell className={canViewEmployeeDetails ? "py-2.5" : "py-2.5 pl-4"}>
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                                style={{
                                  ...getAvatarTypography(32),
                                  background: isPending
                                    ? "var(--dg-color-surface)"
                                    : avatarTone.background,
                                  color: isPending
                                    ? "var(--dg-color-text-muted)"
                                    : avatarTone.textColor,
                                  border: isPending
                                    ? "1px solid var(--dg-color-border-light)"
                                    : undefined,
                                }}
                              >
                                {initials}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  {/* Match the on-schedule roster: the name
                                      links to the full profile page only for
                                      staff managers (the /people/[id] page is
                                      manager-only for management users); the
                                      self link just goes to /profile. Stop
                                      row-click propagation so the link doesn't
                                      also toggle the expanded popover. */}
                                  {person.employeeId &&
                                  (canManageEmployees ||
                                    isCurrentUsersEmployee(person.userId, currentUserId)) ? (
                                    <TruncationHint content={displayName}>
                                      <Link
                                        href={getEmployeeProfileHref(
                                          person.employeeId,
                                          person.userId,
                                          currentUserId,
                                        )}
                                        onClick={(event) => event.stopPropagation()}
                                        className="truncate text-[length:var(--dg-fs-body-sm)] font-semibold text-[var(--dg-color-text-primary)] hover:underline"
                                      >
                                        {displayName}
                                      </Link>
                                    </TruncationHint>
                                  ) : (
                                    <TruncationHint content={displayName}>
                                      <span className="truncate text-[length:var(--dg-fs-body-sm)] font-semibold text-[var(--dg-color-text-primary)]">
                                        {displayName}
                                      </span>
                                    </TruncationHint>
                                  )}
                                  {isYou ? <YouLabel /> : null}
                                  {/* A pending invite is badged too: the row
                                      says the account isn't live yet, the star
                                      says which tier it will land on. */}
                                  <AccessInsignia orgRole={person.orgRole} />
                                </div>
                                {person.email && (
                                  <TruncationHint content={person.email}>
                                    <div className="mt-0.5 truncate text-[12px] text-[var(--dg-color-text-muted)]">
                                      {person.email}
                                    </div>
                                  </TruncationHint>
                                )}
                              </div>
                            </div>
                          </TableCell>

                          {/* A colleague's status is for the people who act on it. */}
                          {!regularUserMode && (
                            <TableCell className="py-2.5">
                              <TruncationHint content={statusLabel}>
                                <div className="truncate">
                                  <StatusPill tone={statusTone}>{statusLabel}</StatusPill>
                                </div>
                              </TruncationHint>
                            </TableCell>
                          )}
                          {[
                            personDepts.map((department) => department.name),
                            focusAreas
                              .filter((area) => person.focusAreaIds.includes(area.id))
                              .map((area) => area.name),
                            getRoleAbbrs(person.roleIds, roles, useCompactRoleCertificationLabels),
                          ].map((names, column) => (
                            <TableCell key={column} className="py-2.5">
                              <OneLineNames names={names} />
                            </TableCell>
                          ))}

                          <TableCell className="py-2.5">
                            <InlineRoleSelect
                              orgRole={person.orgRole}
                              onChange={
                                person.userId
                                  ? roleChangeHandlerFor(
                                      person.employeeId ?? "",
                                      person.userId,
                                      person.membershipUpdatedAt,
                                    )
                                  : replacePendingInvitationRole(
                                      pendingInvitations.find(
                                        (invitation) =>
                                          invitation.id === person.personId.replace("inv:", ""),
                                      ),
                                    )
                              }
                              isSelf={isSelfAction(currentUserId, person.userId)}
                              pendingInvitationEmail={person.userId ? undefined : person.email}
                            />
                          </TableCell>
                          {showAccessControls && (
                            <TableCell className="py-2.5 pr-4">
                              <JoinedText
                                accountState={getDirectoryAccountState(person)}
                                stateLabel={
                                  isPending && person.invitationStatus === "expired"
                                    ? "Invite expired"
                                    : undefined
                                }
                                joinedAt={findEmployeeById(person.employeeId)?.joinedAt}
                              />
                            </TableCell>
                          )}
                        </UITableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : directoryLoading ? (
              <TableSkeleton rows={6} label={`Loading ${managementTabLabel.toLowerCase()}`} />
            ) : (
              <EmptyState
                size="compact"
                title={
                  searchQuery || managementHasActiveFilters
                    ? "No one matches your search or filters"
                    : "Nobody on an administrative team yet"
                }
                action={
                  managementActiveFilterCount > 0 ? (
                    <ClearFiltersButton
                      activeFilterCount={managementActiveFilterCount}
                      onClear={clearManagementFilters}
                    />
                  ) : undefined
                }
              />
            ))}
        </div>
      </div>

      {showImport && orgId && (
        <BulkImportModal
          orgId={orgId}
          focusAreas={focusAreas}
          focusAreaLabel={focusAreaLabel}
          certificationLabel={certificationLabel}
          roleLabel={roleLabel}
          certifications={certifications}
          roles={roles}
          canGrantElevatedRoles={!!isSuperAdmin || !!isGridmaster}
          onClose={() => setShowImport(false)}
          onImported={() => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.employees.all(orgId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.org.employeeCount(orgId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.org.directory(orgId) });
          }}
        />
      )}

      {inviteEmployee && orgId && (
        <InviteEmployeeModal
          employee={inviteEmployee}
          orgId={orgId}
          pendingInvitation={pendingInviteByEmployeeId.get(inviteEmployee.id)}
          onClose={() => {
            setInviteEmployee(null);
            setInviteQueue([]);
          }}
          onInvited={(updatedEmployee) => {
            syncExistingEmployeeInCaches(updatedEmployee);
            refreshInvitations();
            if (orgId) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.org.directory(orgId),
              });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.employees.all(orgId),
              });
            }
            if (inviteQueue.length > 0) {
              setInviteEmployee(inviteQueue[0]);
              setInviteQueue((queue) => queue.slice(1));
            } else {
              setInviteEmployee(null);
            }
          }}
        />
      )}

      {showManagementInvite && canViewManagementUsers && orgId && (
        <InviteEmployeeModal
          employee={null}
          orgId={orgId}
          departments={departmentItems}
          onClose={() => setShowManagementInvite(false)}
          onInvited={() => {
            setShowManagementInvite(false);
            if (orgId) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.org.directory(orgId),
              });
            }
          }}
        />
      )}

      {selectedEmployee && !canManageEmployees && selectedEmployee.status === "active" && (
        <StaffReadOnlyDetailPanel
          canViewEmployeeDetails={canViewEmployeeDetails}
          employee={selectedEmployee}
          orgRole={effectiveOrgRoleByEmployeeId.get(selectedEmployee.id) ?? null}
          focusAreas={focusAreas}
          certifications={certifications}
          roles={roles}
          roleLabel={roleLabel}
          focusAreaLabel={focusAreaLabel}
          certificationLabel={certificationLabel}
          departments={departmentItems}
          departmentLabel={departmentLabel}
          onClose={() => setExpandedEmpId(null)}
        />
      )}

      {selectedEmployee && canManageEmployees && (
        <StaffDetailPanel
          administrativeTeamIds={selectedEmployeeDirectoryPerson?.managementDepartmentIds}
          employee={selectedEmployee}
          timeZone={timeZone}
          focusAreas={focusAreas}
          certifications={certifications}
          roles={roles}
          roleLabel={roleLabel}
          focusAreaLabel={focusAreaLabel}
          certificationLabel={certificationLabel}
          departments={departmentItems}
          departmentLabel={departmentLabel}
          canManageEmployees={canManageEmployees}
          orgId={orgId}
          pendingInviteByEmployeeId={pendingInviteByEmployeeId}
          accountState={selectedAccountState}
          onSave={handleSave}
          inviteOnSave={detailsInviteOnSave}
          onRemove={onRemove}
          onDeactivate={onDeactivate}
          onSetReturnDate={onSetReturnDate}
          absenceTypes={absenceTypes}
          onActivate={(employeeId, startDate) => onActivate(employeeId, startDate)}
          onReinstate={onReinstate}
          onSuspend={onSuspend}
          onSetSuspendedUntil={onSetSuspendedUntil}
          onSetPlannedChange={onSetPlannedChange}
          statusStepUpOpen={statusStepUpOpen}
          onClose={() => setExpandedEmpId(null)}
          onInvite={
            canManageManagementAccess ? (employee) => setInviteEmployee(employee) : undefined
          }
          orgRole={effectiveOrgRoleByEmployeeId.get(selectedEmployee.id) ?? null}
          onRoleChange={selectedEmployeeRoleChange}
          adminPermissions={selectedEmployeeDirectoryPerson?.adminPermissions}
          onPermissionsChange={selectedEmployeePermissionsChange}
          canManageManagementAccess={canManageManagementAccess}
          hasManagementAccess={selectedEmployeeDirectoryPerson?.isManagementUser ?? false}
          hasPendingManagementInvite={selectedEmployeeHasPendingManagementInvite}
          onManageManagementAccess={
            canManageManagementAccess ? openManagementAccessPopup : undefined
          }
          onRevoke={handleRevokeInvitation}
          onResend={handleResendInvitation}
          onLockedEmailPress={() => setLockedEmailEmpId(selectedEmployee.id)}
        />
      )}

      {selectedEmployee && lockedEmailEmpId === selectedEmployee.id && orgId && (
        <MoveEmailDialog
          employee={selectedEmployee}
          orgId={orgId}
          orgName={orgName}
          canMove={canMoveSelectedToNewEmail}
          onMoved={(moved) => {
            queryClient.setQueryData(
              queryKeys.employees.all(orgId),
              (current: Employee[] | undefined) =>
                current ? upsertEmployeeInList(current, moved) : current,
            );
            void queryClient.invalidateQueries({ queryKey: queryKeys.employees.all(orgId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.org.directory(orgId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.org.users(orgId) });
            void queryClient.invalidateQueries({ queryKey: queryKeys.org.invitations(orgId) });
          }}
          onClose={() => setLockedEmailEmpId(null)}
        />
      )}

      {managementAccessEmployee && selectedEmployee && orgId && (
        <EmployeeManagementAccessEditor
          employee={managementAccessEmployee}
          orgId={orgId}
          managementDepartments={managementDepts}
          directoryPerson={selectedEmployeeDirectoryPerson}
          isSelf={isCurrentUsersEmployee(managementAccessEmployee.userId, currentUserId)}
          pendingInvitation={pendingInviteByEmployeeId.get(managementAccessEmployee.id)}
          onDirtyChange={setManagementAccessDirty}
          onClose={closeManagementAccessPopup}
          requestClose={requestManagementAccessClose}
          onCompleted={async (updatedEmployee) => {
            syncExistingEmployeeInCaches(updatedEmployee);
            await refreshInvitations();
            await Promise.all([
              queryClient.invalidateQueries({
                queryKey: queryKeys.org.directory(orgId),
              }),
              queryClient.invalidateQueries({
                queryKey: queryKeys.org.users(orgId),
              }),
              queryClient.invalidateQueries({
                queryKey: queryKeys.employees.all(orgId),
              }),
            ]);
          }}
          frame={(fields, actions) => (
            <Modal
              title={
                selectedEmployeeDirectoryPerson?.isManagementUser ||
                selectedEmployeeHasPendingManagementInvite
                  ? "Edit administrative teams"
                  : "Add to an administrative team"
              }
              onClose={closeManagementAccessPopup}
              onRequestClose={requestManagementAccessClose}
              className="dg-modal--tight-header"
              style={{ maxWidth: 560, width: "100%" }}
              footer={actions}
            >
              {fields}
            </Modal>
          )}
        />
      )}
      {managementAccessUnsavedChangesDialog}
      {stepUp.dialog}

      {selectedPerson && canSeeManagementUsers && (
        <ManagementStaffPanel
          person={selectedPerson}
          contactEmail={findEmployeeById(selectedPerson.employeeId)?.email || null}
          departments={managementDepts}
          departmentLabel={managementDepartmentLabel}
          canManageScheduleEmployees={canManageEmployees}
          canManageManagementAccess={canManageManagementAccess}
          isSelf={isSelfAction(currentUserId, selectedPerson.userId)}
          onRoleChange={
            !canManageManagementAccess
              ? undefined
              : selectedPerson.userId && selectedPerson.membershipUpdatedAt
                ? async (newRole, accessToken) => {
                    const userId = selectedPerson.userId;
                    const expectedUpdatedAt = selectedPerson.membershipUpdatedAt;
                    if (!orgId || !userId || !expectedUpdatedAt) return;
                    await updateOrganizationMembershipGuarded(
                      {
                        orgId,
                        userId,
                        expectedUpdatedAt,
                        orgRole: newRole,
                      },
                      accessToken,
                    );
                    await queryClient.invalidateQueries({
                      queryKey: queryKeys.org.directory(orgId),
                    });
                    await queryClient.invalidateQueries({
                      queryKey: queryKeys.org.users(orgId),
                    });
                  }
                : selectedPerson.employeeId
                  ? roleChangeHandlerFor(selectedPerson.employeeId, null, null)
                  : replacePendingInvitationRole(
                      pendingInvitations.find(
                        (item) => item.id === selectedPerson.personId.replace("inv:", ""),
                      ),
                    )
          }
          onPermissionsChange={
            canManageManagementAccess && selectedPerson.userId && selectedPerson.membershipUpdatedAt
              ? async (perms, accessToken) => {
                  const userId = selectedPerson.userId;
                  const expectedUpdatedAt = selectedPerson.membershipUpdatedAt;
                  if (!orgId || !userId || !expectedUpdatedAt) return;
                  await updateOrganizationMembershipGuarded(
                    {
                      orgId,
                      userId,
                      expectedUpdatedAt,
                      adminPermissions: perms,
                    },
                    accessToken,
                  );
                  await queryClient.invalidateQueries({
                    queryKey: queryKeys.org.directory(orgId),
                  });
                  await queryClient.invalidateQueries({
                    queryKey: queryKeys.org.users(orgId),
                  });
                }
              : undefined
          }
          onClose={() => setExpandedPersonId(null)}
          onSave={async (data) => {
            if (!orgId) return false;

            try {
              let updatedEmployee: Employee | null = null;
              let revokedInvitationEmail: string | null = null;

              if (selectedPerson.source === "employee" && selectedPerson.employeeId) {
                const currentEmployee = findEmployeeById(selectedPerson.employeeId);
                if (!currentEmployee) {
                  toast.error("Couldn't load their latest details. Refresh and try again.");
                  return false;
                }
                // Compared as the save writes it: a stored "Jane@X.com" left
                // alone is not a new address.
                const emailChanged =
                  (currentEmployee.email || "").trim().toLowerCase() !==
                  (data.email || "").trim().toLowerCase();
                const pendingInvitation = pendingInviteByEmployeeId.get(selectedPerson.employeeId);
                // Grants first: they may prompt a Gridmaster, and a cancelled
                // prompt should save nothing rather than the details alone.
                if (selectedPerson.userId) {
                  const userId = selectedPerson.userId;
                  const completed = await stepUp.run((accessToken) =>
                    updateAppOnlyUser(
                      userId,
                      orgId,
                      { departmentIds: data.managementDepartmentIds },
                      accessToken,
                    ),
                  );
                  if (!completed) return false;
                } else if (pendingInvitation && !emailChanged) {
                  const completed = await stepUp.run((accessToken) =>
                    updatePendingInvitation(
                      pendingInvitation.id,
                      orgId,
                      {
                        firstName: data.firstName,
                        lastName: data.lastName,
                        phone: data.phone,
                        departmentIds: data.managementDepartmentIds,
                      },
                      accessToken,
                    ),
                  );
                  if (!completed) return false;
                }

                const identityResult = await updateEmployeeIdentity({
                  employeeId: selectedPerson.employeeId,
                  orgId,
                  firstName: data.firstName,
                  lastName: data.lastName,
                  email: data.email,
                  phone: data.phone,
                  expectedVersion: currentEmployee.version,
                });
                if (!selectedPerson.userId && pendingInvitation && emailChanged) {
                  // employees.email is the single source of truth for the
                  // invitation's own target address now (the field is
                  // read-only in the panel whenever a contact email is
                  // already on file), so a real change here just backfilled
                  // it for the first time. If that value doesn't exactly
                  // match what the invitation was already sent to, the
                  // trg_revoke_invitation_on_email_change trigger has
                  // already revoked it as a side effect of the identity
                  // update above — patching its now-dead fields would only
                  // silently rewrite a corpse, so skip it and surface the
                  // revocation instead.
                  revokedInvitationEmail = pendingInvitation.email;
                }

                updatedEmployee = identityResult.employee;
              } else if (selectedPerson.source === "pending_invite") {
                const invitationId = selectedPerson.personId.replace("inv:", "");
                const completed = await stepUp.run((accessToken) =>
                  updatePendingInvitation(
                    invitationId,
                    orgId,
                    {
                      firstName: data.firstName,
                      lastName: data.lastName,
                      email: data.email || undefined,
                      phone: data.phone,
                      departmentIds: data.managementDepartmentIds,
                    },
                    accessToken,
                  ),
                );
                if (!completed) return false;
              } else if (selectedPerson.userId) {
                const userId = selectedPerson.userId;
                const completed = await stepUp.run((accessToken) =>
                  updateAppOnlyUser(
                    userId,
                    orgId,
                    {
                      firstName: data.firstName,
                      lastName: data.lastName,
                      phone: data.phone,
                      departmentIds: data.managementDepartmentIds,
                    },
                    accessToken,
                  ),
                );
                if (!completed) return false;
              }

              if (updatedEmployee) {
                syncExistingEmployeeInCaches(updatedEmployee);
              }

              syncDirectoryPersonInCaches(applyManagementDirectoryUpdate(selectedPerson, data));
              refreshInvitations();
              void queryClient.invalidateQueries({
                queryKey: queryKeys.org.directory(orgId),
              });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.employees.all(orgId),
              });
              toast.success(
                revokedInvitationEmail
                  ? `Changes saved. Their pending invitation to ${revokedInvitationEmail} was revoked.`
                  : "Changes saved",
              );
              return true;
            } catch (err) {
              // A grant may have saved before the failure, so show what is stored.
              void queryClient.invalidateQueries({
                queryKey: queryKeys.org.directory(orgId),
              });
              toast.error(formatClientErrorMessage(err, "Couldn't save those changes."));
              return false;
            }
          }}
          onRevokeInvitation={
            canManageManagementAccess && orgId
              ? async (invitationId) => {
                  await revokeInvitation(invitationId, orgId);
                  void queryClient.invalidateQueries({
                    queryKey: queryKeys.org.directory(orgId),
                  });
                  toast.success("Invitation revoked");
                  return true;
                }
              : undefined
          }
          onResendInvitation={
            canManageManagementAccess && orgId
              ? async (invitationId) => {
                  await resendInvitation(invitationId, orgId);
                  void queryClient.invalidateQueries({
                    queryKey: queryKeys.org.directory(orgId),
                  });
                  toast.success("Invitation resent");
                }
              : undefined
          }
          onAddToSchedule={
            canManageEmployees
              ? (person) => {
                  setManagementSchedulePerson(person);
                }
              : undefined
          }
        />
      )}

      {managementSchedulePerson &&
        orgId &&
        (() => {
          const existingEmployee = findEmployeeById(managementSchedulePerson.employeeId);
          if (!existingEmployee) return null;
          return (
            <AddManagementUserToScheduleModal
              orgId={orgId}
              person={managementSchedulePerson}
              employee={existingEmployee}
              isSelf={isCurrentUsersEmployee(existingEmployee.userId, currentUserId)}
              focusAreas={focusAreas}
              certifications={certifications}
              roles={roles}
              focusAreaLabel={focusAreaLabel}
              certificationLabel={certificationLabel}
              roleLabel={roleLabel}
              onClose={() => setManagementSchedulePerson(null)}
              onAdded={(employee) => {
                syncManagementScheduleEmployeeInCaches(managementSchedulePerson, employee);
                setManagementSchedulePerson(null);
                void queryClient.invalidateQueries({
                  queryKey: queryKeys.org.directory(orgId),
                });
                void queryClient.invalidateQueries({
                  queryKey: queryKeys.employees.all(orgId),
                });
              }}
            />
          );
        })()}

      {bulkStatus && !statusStepUpOpen ? (
        <BulkStatusDialog
          state={bulkStatus}
          timeZone={timeZone}
          onChange={setBulkStatus}
          onConfirm={handleConfirmBulkStatus}
          running={bulkStatusRunning}
          onClose={() => {
            if (!bulkStatusRunning) setBulkStatus(null);
          }}
        />
      ) : null}
    </>
  );
}
