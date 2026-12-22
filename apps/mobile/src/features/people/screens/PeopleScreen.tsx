import {
  capitalizeFirst,
  pluralLabelNoun,
  singularLabelNoun,
  DEFAULT_ORGANIZATION_LABELS,
  ADMINISTRATIVE_TEAM_LABELS,
} from "@dubgrid/domain";
import { splitSelectedRowStyle } from "../../../shared/layout/splitSelection";
import { useFoldEntering } from "../../../shared/layout/FoldFade";
import { ActionButtons } from "../../../shared/components/ActionButtons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Stack, router, useIsFocused } from "expo-router";
import { createSplitTopLevelStackOptions } from "../../../shared/navigation/top-level-stack";
import { PaneSearch } from "../../../shared/layout/PaneSearch";
import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  MobileDepartment,
  MobileManagementUser,
  MobileManagementUserInviteBody,
  MobilePerson,
  MobileProfileChangeRequest,
} from "@dubgrid/contracts";
import {
  EMPLOYMENT_STATUS_LABELS,
  ORG_ROLE_PRIVILEGE_ORDER,
  describeUpcomingStatus,
  getEffectiveOrgRole,
  type EmployeeStatus,
  getOrgRolePrivilegeRank,
} from "@dubgrid/domain";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { PUSHED_BY_FOLD_PARAM, shouldPushPickOnClose } from "../../../shared/layout/fold-rule";
import { DISCARD_CONFIRM } from "../../../shared/navigation/EditBarActions";
import { SplitView, useSplitLayout } from "../../../shared/layout/SplitView";
import PersonDetailScreen from "./PersonDetailScreen";
import {
  FilterSheet,
  SelectionRow,
  SelectionSection,
} from "../../../shared/components/FilterSheet";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Screen } from "../../../shared/components/Screen";
import { getScreenGutter } from "../../../shared/components/screen-layout";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { useModalHandoff } from "../../../shared/hooks/useModalHandoff";
import { SegmentedSwitch } from "../../../shared/components/SegmentedSwitch";
import {
  getAdminProfileChangeRequests,
  getManagementUsers,
  getPeople,
  inviteMobileManagementUser,
  updateProfileChangeRequest,
} from "../../../shared/lib/api";
import { getAvatarTone, resolveAvatarSeed } from "../../../shared/lib/avatar-tone";
import { getDepartmentNames } from "../../../shared/lib/departments";
import { matchesAnyChoice, toggleFilterChoice } from "../../../shared/lib/filter-choices";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import {
  getClientFriendlyErrorMessage,
  pushClientFriendlyErrorToast,
} from "../../../shared/lib/errors";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import {
  useIsDarkMode,
  useMobileColors,
  useThemeMode,
} from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  mobileAvatarText,
  mobileElevation,
  mobileRadii,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileSpace,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useOrgToday } from "../../auth/hooks/useOrgToday";
import { AddPersonKindSheet, type AddPersonKind } from "../components/AddPersonKindSheet";
import { AddPersonSheet } from "../components/AddPersonSheet";
import { PeopleHeaderActions } from "../components/PeopleHeaderActions";
import { ScreenSearch } from "../../../shared/components/ScreenSearch";
import { ManagementUserActionsSheet } from "../components/ManagementUserActionsSheet";
import { ManagementUserInviteSheet } from "../components/ManagementUserInviteSheet";
import { PersonListSkeleton } from "../components/PersonListSkeleton";
import { AccessInsignia } from "../../../shared/components/AccessInsignia";
import { ORG_ROLE_LABELS } from "../lib/orgRoleBadges";
import { getMobileStatusPill } from "../lib/statusPill";
import { statusForViewer } from "../lib/statusForViewer";
import { StatusMarkIcon } from "../components/StatusMark";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { ProfileList, ProfileSection } from "../../profile/components/ProfilePrimitives";
import { AvatarFill } from "../../../shared/components/AvatarFill";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";

const EMPLOYEE_STATUSES: readonly EmployeeStatus[] = ["active", "inactive", "removed"];

type StatusFilter = EmployeeStatus;
/** Which half of the directory the list is showing, mirroring web's toggle. */
type RosterTab = "schedule" | "management";
type SortMode = "seniority" | "alphabetical" | "access";
type MobileOrgRole = "super_admin" | "admin" | "user" | null;
/** The three access states a staff row's hint prints, as a filter value. */
type PersonAppAccess = "has_access" | "invited" | "none";
type ManagementSortMode = "alphabetical" | "access";

/**
 * The two halves of the directory are different populations, so each carries
 * its own filters. Staff rows have focus areas, a certification, an employment
 * type and an active/inactive status; management rows have management
 * departments, an access role and an invitation that may still be pending.
 * Neither set says anything about the other list, so the sheet swaps with the
 * tab rather than offering filters the visible roster can't answer.
 */
type EmploymentType = NonNullable<MobilePerson["employmentType"]>;
type OrgRole = NonNullable<MobileOrgRole>;
type InvitationState = MobileManagementUser["source"];

/**
 * Every filter takes several choices and is off while none is ticked; a person
 * matches a filter when they match any choice ticked in it. Status and sort
 * pick one: status switches which list you're looking at.
 */
type StaffFilters = {
  focusAreaIds: readonly number[];
  certificationIds: readonly number[];
  roleIds: readonly number[];
  employmentTypes: readonly EmploymentType[];
  appAccess: readonly PersonAppAccess[];
  orgRoles: readonly OrgRole[];
  status: StatusFilter;
  sort: SortMode;
};

type ManagementFilters = {
  departmentIds: readonly number[];
  orgRoles: readonly OrgRole[];
  invitations: readonly InvitationState[];
  sort: ManagementSortMode;
};

type StaffChoiceKey = Exclude<keyof StaffFilters, "status" | "sort">;
type ManagementChoiceKey = Exclude<keyof ManagementFilters, "sort">;

const STAFF_FILTER_DEFAULTS: StaffFilters = {
  focusAreaIds: [],
  certificationIds: [],
  roleIds: [],
  employmentTypes: [],
  appAccess: [],
  orgRoles: [],
  status: "active",
  sort: "seniority",
};

const MANAGEMENT_FILTER_DEFAULTS: ManagementFilters = {
  departmentIds: [],
  orgRoles: [],
  invitations: [],
  sort: "alphabetical",
};

const EMPLOYMENT_TYPE_CHOICES: readonly { value: EmploymentType; label: string }[] = [
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
];
const APP_ACCESS_CHOICES: readonly { value: PersonAppAccess; label: string }[] = [
  { value: "has_access", label: "Has app access" },
  { value: "invited", label: "Invitation pending" },
  { value: "none", label: "Not invited yet" },
];
const INVITATION_CHOICES: readonly { value: InvitationState; label: string }[] = [
  { value: "member", label: "Has access" },
  { value: "pending_invite", label: "Invitation pending" },
];
const EMPLOYMENT_TYPE_ORDER = EMPLOYMENT_TYPE_CHOICES.map((choice) => choice.value);
const APP_ACCESS_ORDER = APP_ACCESS_CHOICES.map((choice) => choice.value);
const INVITATION_ORDER = INVITATION_CHOICES.map((choice) => choice.value);

/**
 * How many of a tab's filters are on, for the badge: a list with anything
 * ticked, or a single choice away from its default.
 */
function countActiveFilters<Filters extends object>(filters: Filters, defaults: Filters): number {
  return (Object.keys(defaults) as (keyof Filters)[]).filter((key) => {
    const value = filters[key];
    return Array.isArray(value) ? value.length > 0 : value !== defaults[key];
  }).length;
}
type ProfileRequestConfirmation = {
  request: MobileProfileChangeRequest;
  action: "approve" | "reject";
} | null;

function getFullName(person: MobilePerson): string {
  return `${person.firstName} ${person.lastName}`.trim() || person.email || "Unnamed person";
}

function getManagementUserName(managementUser: MobileManagementUser): string {
  return (
    `${managementUser.firstName} ${managementUser.lastName}`.trim() ||
    managementUser.email ||
    "Unnamed person"
  );
}

/** The same three states a staff row's access hint prints. */
function getPersonAppAccess(person: MobilePerson): PersonAppAccess {
  if (person.pendingInvitation) return "invited";
  return person.userId ? "has_access" : "none";
}

function countManagementUsersWithRole(
  managementUsers: MobileManagementUser[],
  role: NonNullable<MobileOrgRole>,
): number {
  return managementUsers.filter(
    (managementUser) => getEffectiveOrgRole(managementUser.orgRole) === role,
  ).length;
}

function countPeopleWithRole(people: MobilePerson[], role: NonNullable<MobileOrgRole>): number {
  return people.filter((person) => getEffectiveOrgRole(person.orgRole) === role).length;
}

type RosterItem =
  { kind: "management"; user: MobileManagementUser } | { kind: "person"; person: MobilePerson };

export default function PeopleScreen() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const bootstrapQuery = useBootstrap(accessToken);
  const [searchValue, setSearchValue] = useState("");
  const [staffFilters, setStaffFilters] = useState<StaffFilters>(STAFF_FILTER_DEFAULTS);
  const [managementFilters, setManagementFilters] = useState<ManagementFilters>(
    MANAGEMENT_FILTER_DEFAULTS,
  );
  const [isFilterModalVisible, setIsFilterModalVisible] = useState(false);
  const [rosterTab, setRosterTab] = useState<RosterTab>("schedule");
  const [showAddPersonKind, setShowAddPersonKind] = useState(false);
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [showInviteManagementUser, setShowInviteManagementUser] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const handoff = useModalHandoff();
  /** The roster row whose actions sheet is open, for rows with no staff profile. */
  const [managementUserActions, setManagementUserActions] = useState<MobileManagementUser | null>(
    null,
  );
  const [profileRequestConfirmation, setProfileRequestConfirmation] =
    useState<ProfileRequestConfirmation>(null);
  const canManageEmployees = Boolean(bootstrapQuery.data?.permissions.canManageEmployees);
  const regularUserMode = !canManageEmployees;
  const canManageManagementAccess = Boolean(
    bootstrapQuery.data?.permissions.canManageManagementAccess,
  );
  const peopleQuery = useQuery({
    queryKey: mobileQueryKeys.people(accessToken),
    queryFn: ({ signal }) => getPeople(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  // The roster is a different union from the staff directory: it includes
  // people with no `employees` row at all, who the people endpoint can't see.
  const managementUsersQuery = useQuery({
    queryKey: mobileQueryKeys.managementUsers(accessToken),
    queryFn: ({ signal }) => getManagementUsers(accessToken!, signal),
    enabled: Boolean(accessToken) && (canManageManagementAccess || canManageEmployees),
  });
  const profileRequestsQuery = useQuery({
    queryKey: mobileQueryKeys.adminProfileChangeRequests(accessToken),
    queryFn: ({ signal }) => getAdminProfileChangeRequests(accessToken!, signal),
    enabled: Boolean(accessToken) && canManageEmployees,
  });
  const resolveRequestMutation = useMutation({
    mutationFn: ({ requestId, action }: { requestId: string; action: "approve" | "reject" }) =>
      updateProfileChangeRequest(accessToken!, requestId, { action }),
    onSuccess: async (_, variables) => {
      await Promise.all([profileRequestsQuery.refetch(), peopleQuery.refetch()]);
      pushToast({
        tone: "success",
        title: variables.action === "approve" ? "Request approved" : "Request rejected",
        message: "The profile request was updated.",
      });
    },
    onError: (error) => {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't update request",
        fallbackMessage: "We couldn't update that profile request right now.",
      });
    },
  });
  const inviteManagementUserMutation = useMutation({
    mutationFn: (body: MobileManagementUserInviteBody) =>
      inviteMobileManagementUser(accessToken!, body),
    onSuccess: async () => {
      setShowInviteManagementUser(false);
      await managementUsersQuery.refetch();
      pushToast({
        tone: "success",
        title: "Invitation sent",
        message: "They'll join their administrative teams once they accept.",
      });
    },
    // Inline: the invite sheet stays open on failure, and it is a `<Modal>` —
    // its own native window — so a toast renders behind it and is never seen.
    onMutate: () => setInviteError(null),
    onError: (error) => {
      setInviteError(
        getClientFriendlyErrorMessage(error, "We couldn't send that invitation right now."),
      );
    },
  });
  const manualRefresh = useManualRefresh(() =>
    Promise.all([
      peopleQuery.refetch(),
      bootstrapQuery.refetch(),
      profileRequestsQuery.refetch(),
      managementUsersQuery.refetch(),
    ]),
  );
  // A search names what it was looking for and keeps the field's own clear
  // control; filters alone get a Clear filters button, since nothing on
  // screen undoes them otherwise.
  function noMatchCopy(searchHint: string) {
    const query = searchValue.trim();
    if (query) {
      return {
        scene: "people-nomatch" as const,
        title: `No one matches \u201c${query}\u201d`,
        body: searchHint,
      };
    }
    return {
      scene: "people-nomatch" as const,
      title: "No one matches these filters",
      actionLabel: "Clear filters",
      onAction: clearFilters,
    };
  }

  /** Clears the half you're looking at; the other keeps its own filters. */
  function clearFilters() {
    if (isManagementTab) {
      setManagementFilters(MANAGEMENT_FILTER_DEFAULTS);
      return;
    }
    setStaffFilters(STAFF_FILTER_DEFAULTS);
  }

  function setStaffFilter<Key extends keyof StaffFilters>(key: Key, value: StaffFilters[Key]) {
    setStaffFilters((current) => ({ ...current, [key]: value }));
  }

  function toggleStaffChoice<Key extends StaffChoiceKey>(
    key: Key,
    choice: StaffFilters[Key][number],
    order: readonly StaffFilters[Key][number][],
  ) {
    setStaffFilters((current) => ({
      ...current,
      [key]: toggleFilterChoice<StaffFilters[Key][number]>(current[key], choice, order),
    }));
  }

  function toggleManagementChoice<Key extends ManagementChoiceKey>(
    key: Key,
    choice: ManagementFilters[Key][number],
    order: readonly ManagementFilters[Key][number][],
  ) {
    setManagementFilters((current) => ({
      ...current,
      [key]: toggleFilterChoice<ManagementFilters[Key][number]>(current[key], choice, order),
    }));
  }

  function setManagementFilter<Key extends keyof ManagementFilters>(
    key: Key,
    value: ManagementFilters[Key],
  ) {
    setManagementFilters((current) => ({ ...current, [key]: value }));
  }

  function confirmProfileRequestAction(): Promise<void> | undefined {
    if (!profileRequestConfirmation) return;

    const input = {
      requestId: profileRequestConfirmation.request.id,
      action: profileRequestConfirmation.action,
    };
    setProfileRequestConfirmation(null);
    return new Promise<void>((resolve) => {
      resolveRequestMutation.mutate(input, { onSettled: () => resolve() });
    });
  }

  const focusAreaMap = useMemo(
    () =>
      new Map(
        (bootstrapQuery.data?.focusAreas ?? []).map((focusArea) => [focusArea.id, focusArea.name]),
      ),
    [bootstrapQuery.data?.focusAreas],
  );
  const certificationSearchTextById = useMemo(
    () =>
      new Map(
        (bootstrapQuery.data?.certifications ?? []).map((certification) => [
          certification.id,
          `${certification.name} ${certification.abbr}`.toLowerCase(),
        ]),
      ),
    [bootstrapQuery.data?.certifications],
  );
  const roleSearchTextById = useMemo(
    () =>
      new Map(
        (bootstrapQuery.data?.roles ?? []).map((role) => [
          role.id,
          `${role.name} ${role.abbr}`.toLowerCase(),
        ]),
      ),
    [bootstrapQuery.data?.roles],
  );
  const people = peopleQuery.data?.people ?? [];
  const profileRequests = profileRequestsQuery.data?.requests ?? [];
  const focusAreas = bootstrapQuery.data?.focusAreas ?? [];
  const certifications = bootstrapQuery.data?.certifications ?? [];
  // A row names a certification by its short form (owner, 2026-12-20).
  const certificationAbbrById = useMemo(
    () =>
      new Map(
        (bootstrapQuery.data?.certifications ?? []).map((certification) => [
          certification.id,
          certification.abbr || certification.name,
        ]),
      ),
    [bootstrapQuery.data?.certifications],
  );
  const roles = bootstrapQuery.data?.roles ?? [];
  const certificationLabel =
    bootstrapQuery.data?.currentOrg.labels.certification ?? "Certifications";
  const roleLabel = bootstrapQuery.data?.currentOrg.labels.role ?? "Roles";
  const focusAreaLabel =
    bootstrapQuery.data?.currentOrg.labels.focusArea ?? DEFAULT_ORGANIZATION_LABELS.focusArea;
  const useCompactRoleCertificationLabels =
    bootstrapQuery.data?.currentOrg?.useCompactRoleCertificationLabels ?? false;
  const managementDepartments = useMemo(
    () =>
      (bootstrapQuery.data?.departments ?? []).filter(
        (department) => department.type === "management",
      ),
    [bootstrapQuery.data?.departments],
  );
  // The order each filter lists its choices in, which ticked choices keep.
  const focusAreaIds = focusAreas.map((focusArea) => focusArea.id);
  const certificationIds = certifications.map((certification) => certification.id);
  const roleIds = roles.map((role) => role.id);
  const managementDepartmentIds = managementDepartments.map((department) => department.id);
  // The toggle only appears where there is a second half to switch to: web
  // hides it for orgs with no management departments for the same reason.
  const canSeeManagementRoster =
    (canManageManagementAccess || canManageEmployees) && managementDepartments.length > 0;
  // Mirrors web's Add menu: both kinds ask which, one kind goes straight there.
  const canAddScheduled = canManageEmployees;
  const canAddManagement = canManageManagementAccess && managementDepartments.length > 0;
  const canGrantElevatedRoles = bootstrapQuery.data?.effectiveRole === "super_admin";

  function openAddPersonKind(kind: AddPersonKind) {
    if (kind === "scheduled") setShowAddPerson(true);
    else setShowInviteManagementUser(true);
  }

  function openAddPerson() {
    if (canAddScheduled && canAddManagement) setShowAddPersonKind(true);
    else openAddPersonKind(canAddScheduled ? "scheduled" : "management");
  }
  const managementUsers = managementUsersQuery.data?.managementUsers ?? [];
  /** The color their row in the list below has. */
  const requesterFace = (request: MobileProfileChangeRequest) => {
    const { requesterEmployeeId: id, requesterUserId: userId } = request;
    const person =
      people.find((row) => row.id === id || (userId != null && row.userId === userId)) ??
      managementUsers.find((row) => userId != null && row.userId === userId);
    return {
      id: person ? resolveAvatarSeed(person) : (userId ?? id ?? request.id),
      avatarColor: person?.avatarColor,
    };
  };
  const isManagementTab = rosterTab === "management" && canSeeManagementRoster;
  const currentUserId = bootstrapQuery.data?.user?.id ?? null;
  const currentEmployeeId = bootstrapQuery.data?.linkedEmployee?.id ?? null;
  const visiblePeople = useMemo(
    () =>
      people.filter((person) => {
        if (!canManageEmployees && person.status !== "active") return false;
        if (!regularUserMode) return true;
        return !(
          (currentEmployeeId !== null && person.id === currentEmployeeId) ||
          (currentUserId !== null && person.userId === currentUserId)
        );
      }),
    [canManageEmployees, currentEmployeeId, currentUserId, people, regularUserMode],
  );
  const filteredPeople = useMemo(() => {
    const normalizedSearch = searchValue.trim().toLowerCase();

    return visiblePeople
      .filter((person) => {
        const fullName = getFullName(person).toLowerCase();
        const visibleDirectoryText = [
          fullName,
          ...person.focusAreaIds.map((id) => focusAreaMap.get(id) ?? ""),
          person.certificationId == null
            ? ""
            : (certificationSearchTextById.get(person.certificationId) ?? ""),
          ...person.roleIds.map((id) => roleSearchTextById.get(id) ?? ""),
        ]
          .join(" ")
          .toLowerCase();
        const matchesSearch = regularUserMode
          ? !normalizedSearch || visibleDirectoryText.includes(normalizedSearch)
          : !normalizedSearch ||
            fullName.includes(normalizedSearch) ||
            person.email.toLowerCase().includes(normalizedSearch) ||
            person.phone.toLowerCase().includes(normalizedSearch);

        const matchesStatus = !canManageEmployees ? true : person.status === staffFilters.status;

        const matchesFocus = matchesAnyChoice(staffFilters.focusAreaIds, person.focusAreaIds);
        const matchesCertification = matchesAnyChoice(
          staffFilters.certificationIds,
          person.certificationId == null ? [] : [person.certificationId],
        );
        const matchesRole = matchesAnyChoice(staffFilters.roleIds, person.roleIds);
        const matchesEmploymentType =
          regularUserMode ||
          matchesAnyChoice(
            staffFilters.employmentTypes,
            person.employmentType ? [person.employmentType] : [],
          );
        // App access is an admin-only column on the row, and an admin-only
        // filter with it: nobody else is shown the hint it filters on.
        const matchesAppAccess =
          !canManageEmployees ||
          matchesAnyChoice(staffFilters.appAccess, [getPersonAppAccess(person)]);
        // Access role is admin-only for the same reason as app access above:
        // the tier it narrows on is never printed on a regular user's rows.
        // Staff with no account count as Users, so ticking that tier returns
        // everyone but the admins.
        const matchesOrgRole =
          !canManageEmployees ||
          matchesAnyChoice(staffFilters.orgRoles, [getEffectiveOrgRole(person.orgRole)]);

        return (
          matchesSearch &&
          matchesStatus &&
          matchesFocus &&
          matchesCertification &&
          matchesRole &&
          matchesEmploymentType &&
          matchesAppAccess &&
          matchesOrgRole
        );
      })
      .sort((left, right) => {
        if (staffFilters.sort === "alphabetical") {
          return getFullName(left).localeCompare(getFullName(right));
        }

        if (staffFilters.sort === "access") {
          const rankComparison =
            getOrgRolePrivilegeRank(left.orgRole) - getOrgRolePrivilegeRank(right.orgRole);
          if (rankComparison !== 0) {
            return rankComparison;
          }

          return getFullName(left).localeCompare(getFullName(right));
        }

        const seniorityComparison = left.seniority - right.seniority;
        if (seniorityComparison !== 0) {
          return seniorityComparison;
        }

        return getFullName(left).localeCompare(getFullName(right));
      });
  }, [
    canManageEmployees,
    certificationSearchTextById,
    focusAreaMap,
    regularUserMode,
    roleSearchTextById,
    searchValue,
    staffFilters,
    visiblePeople,
  ]);
  const countWithStatus = (status: EmployeeStatus) =>
    visiblePeople.filter((person) => person.status === status).length;
  const peopleError = peopleQuery.error ?? bootstrapQuery.error;
  const filteredManagementUsers = useMemo(() => {
    const normalizedSearch = searchValue.trim().toLowerCase();
    return managementUsers
      .filter((managementUser) => {
        const fullName = getManagementUserName(managementUser).toLowerCase();
        const matchesSearch =
          !normalizedSearch ||
          fullName.includes(normalizedSearch) ||
          managementUser.email.toLowerCase().includes(normalizedSearch) ||
          managementUser.phone.toLowerCase().includes(normalizedSearch);
        const matchesDepartment = matchesAnyChoice(
          managementFilters.departmentIds,
          managementUser.managementDepartmentIds,
        );
        const matchesOrgRole = matchesAnyChoice(managementFilters.orgRoles, [
          getEffectiveOrgRole(managementUser.orgRole),
        ]);
        const matchesInvitation = matchesAnyChoice(managementFilters.invitations, [
          managementUser.source,
        ]);
        return matchesSearch && matchesDepartment && matchesOrgRole && matchesInvitation;
      })
      .sort((left, right) => {
        if (managementFilters.sort === "access") {
          const rankComparison =
            getOrgRolePrivilegeRank(left.orgRole) - getOrgRolePrivilegeRank(right.orgRole);
          if (rankComparison !== 0) {
            return rankComparison;
          }
        }

        return getManagementUserName(left).localeCompare(getManagementUserName(right));
      });
  }, [managementFilters, managementUsers, searchValue]);
  // The badge counts the filters the sheet is currently showing, so it never
  // reports a count against a list those filters aren't touching.
  const activeFilterCount = isManagementTab
    ? countActiveFilters(managementFilters, MANAGEMENT_FILTER_DEFAULTS)
    : regularUserMode
      ? [
          staffFilters.focusAreaIds.length > 0,
          staffFilters.certificationIds.length > 0,
          staffFilters.roleIds.length > 0,
          staffFilters.sort !== STAFF_FILTER_DEFAULTS.sort,
        ].filter(Boolean).length
      : countActiveFilters(staffFilters, STAFF_FILTER_DEFAULTS);
  const contentState = useMobileContentState({
    // Bootstrap is in both halves. `canManageEmployees` decides which people
    // are visible at all, so clearing the skeleton on the people query alone
    // shows a list that then rewrites itself when bootstrap lands.
    //
    // The roster is folded in the same way, but only once bootstrap says the
    // viewer can see it — naming a disabled query here unconditionally would
    // pin `hasData` false forever, since a disabled query never resolves.
    hasData:
      peopleQuery.data !== undefined &&
      bootstrapQuery.data !== undefined &&
      (!canSeeManagementRoster || managementUsersQuery.data !== undefined),
    isLoading: peopleQuery.isLoading || bootstrapQuery.isLoading || managementUsersQuery.isLoading,
    error: peopleError,
  });

  // The roster is virtualized (F-04): rows mount only near the viewport
  // instead of the whole organization at once. Both tabs share one list;
  // the search, filters, tab strip and requests stay as the list header.
  const rosterItems = useMemo<RosterItem[]>(() => {
    if (contentState.kind !== "ready") return [];
    return isManagementTab
      ? filteredManagementUsers.map((user) => ({ kind: "management" as const, user }))
      : filteredPeople.map((person) => ({ kind: "person" as const, person }));
  }, [contentState.kind, filteredManagementUsers, filteredPeople, isManagementTab]);

  // Open on the iPhone Duo, the list sits beside a person's page. Before a
  // pick it shows the first person in the list other than you, since your
  // own page is the Profile tab.
  const split = useSplitLayout();
  const peopleStackOptions = useMemo(
    () => createSplitTopLevelStackOptions(mobileColors, "People", split !== null),
    [mobileColors, split],
  );
  const foldEntering = useFoldEntering(split !== null);
  const [pickedPersonId, setPickedPersonId] = useState<string | null>(null);
  const firstPersonId = useMemo(() => {
    for (const item of rosterItems) {
      const employeeId = item.kind === "person" ? item.person.id : item.user.employeeId;
      const userId = item.kind === "person" ? item.person.userId : item.user.userId;
      if (!employeeId) continue;
      if (currentEmployeeId !== null && employeeId === currentEmployeeId) continue;
      if (currentUserId !== null && userId !== null && userId === currentUserId) continue;
      return employeeId;
    }
    return null;
  }, [rosterItems, currentEmployeeId, currentUserId]);
  const shownPersonId = pickedPersonId ?? firstPersonId;
  const searchPlaceholder = isManagementTab ? "Search administrative teams" : "Search people";
  // Folding closed turns a picked person into their pushed page, marked so
  // it goes back into the split when the Duo opens again; a default gives way
  // to the list. Only on screen: a hidden People tab never pushes.
  const isFocused = useIsFocused();
  const wasSplitRef = useRef(split !== null);
  useEffect(() => {
    const wasSplit = wasSplitRef.current;
    wasSplitRef.current = split !== null;
    if (!isFocused) return;
    if (shouldPushPickOnClose({ wasSplit, isSplit: split !== null, pickedId: pickedPersonId })) {
      router.push({
        pathname: "/person/[id]",
        params: { id: pickedPersonId as string, [PUSHED_BY_FOLD_PARAM]: "1" },
      });
    }
  }, [split, isFocused, pickedPersonId]);
  // Swapping the person beside the list isn't navigation, so the editor's
  // own discard guard can't catch it: ask here before dropping their edits.
  const detailUnsavedRef = useRef(false);
  const handleDetailUnsavedChange = useCallback((unsaved: boolean) => {
    detailUnsavedRef.current = unsaved;
  }, []);
  const [detailEditing, setDetailEditing] = useState(false);
  const openPerson = (id: string) => {
    if (split) {
      if (!detailUnsavedRef.current || id === shownPersonId) {
        setPickedPersonId(id);
        return;
      }
      Alert.alert(DISCARD_CONFIRM.title, undefined, [
        { text: DISCARD_CONFIRM.keepLabel, style: "cancel" },
        {
          text: DISCARD_CONFIRM.label,
          style: "destructive",
          onPress: () => {
            detailUnsavedRef.current = false;
            setPickedPersonId(id);
          },
        },
      ]);
      return;
    }
    router.push({ pathname: "/person/[id]", params: { id } });
  };

  const renderRosterItem = (item: RosterItem, index: number) => {
    const isLast = index === rosterItems.length - 1;
    if (item.kind === "management") {
      const managementUser = item.user;
      const isSelf = Boolean(
        currentUserId && managementUser.userId && managementUser.userId === currentUserId,
      );
      const departmentNames = getDepartmentNames(
        managementUser.managementDepartmentIds,
        managementDepartments,
      );
      return (
        <View style={styles.rosterRow}>
          <PersonRow
            id={managementUser.id}
            avatarSeed={resolveAvatarSeed({
              userId: managementUser.userId,
              id: managementUser.id,
            })}
            avatarColor={managementUser.avatarColor}
            isLast={isLast}
            name={getManagementUserName(managementUser)}
            isSelf={isSelf}
            navigable
            orgRole={managementUser.orgRole}
            selected={split ? managementUser.employeeId === shownPersonId : undefined}
            onPress={() => {
              // Every row opens the one profile page there is. Your own goes
              // to the profile tab, which owns the only page that can edit
              // you; everyone else's opens their staff profile, which carries
              // their management access along with the rest of their record.
              if (isSelf) {
                router.push("/(tabs)/profile");
                return;
              }
              if (managementUser.employeeId) {
                openPerson(managementUser.employeeId);
                return;
              }
              // No staff profile to open: a management-only invitation has no
              // `employees` row until it is accepted. Its actions come up here.
              setManagementUserActions(managementUser);
            }}
            subtitle={
              departmentNames.join(", ") || managementUser.email || "No administrative teams"
            }
          />
        </View>
      );
    }
    const person = item.person;
    // The map holds the organization's focus areas in Settings order.
    const focusAreasForPerson = [...focusAreaMap]
      .filter(([focusAreaId, name]) => person.focusAreaIds.includes(focusAreaId) && Boolean(name))
      .map(([, name]) => name);
    // A line that tells people apart: their certification, then their
    // first focus area and how many more (owner, 2026-12-20), rather than
    // every area, which most rows share.
    const areaSummary =
      focusAreasForPerson.length > 0
        ? `${focusAreasForPerson[0]}${focusAreasForPerson.length > 1 ? ` +${focusAreasForPerson.length - 1}` : ""}`
        : null;
    const certificationAbbr =
      person.certificationId === null ? null : certificationAbbrById.get(person.certificationId);
    const subtitle =
      [certificationAbbr, areaSummary].filter(Boolean).join(" · ") ||
      (canManageEmployees
        ? person.email || person.phone || "No contact on file"
        : `No ${singularLabelNoun(focusAreaLabel)}`);
    const isSelf =
      (currentEmployeeId !== null && person.id === currentEmployeeId) ||
      (currentUserId !== null && person.userId !== null && person.userId === currentUserId);
    return (
      <View style={styles.rosterRow}>
        <PersonRow
          id={person.id}
          avatarSeed={resolveAvatarSeed(person)}
          avatarColor={person.avatarColor}
          isLast={isLast}
          name={getFullName(person)}
          isSelf={isSelf}
          navigable
          orgRole={person.orgRole}
          staffStatus={statusForViewer(person, canManageEmployees) ?? undefined}
          selected={split ? person.id === shownPersonId : undefined}
          onPress={() => {
            if (isSelf) {
              router.push("/(tabs)/profile");
              return;
            }
            openPerson(person.id);
          }}
          subtitle={subtitle}
        />
      </View>
    );
  };

  const listScreen = (
    <Screen
      // The only field here is the search bar at the top, which the keyboard
      // never covers. Insetting for it just collapses the large title and
      // jumps the page open.
      adjustsForKeyboard={false}
      bottomPaddingMode="tabbed"
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
      // A skeleton is a placeholder, not content: it must not scroll. Empty and
      // error states stay scrollable so the large title can still collapse and
      // pull-to-refresh keeps working.
      scrollEnabled={contentState.kind !== "loading"}
      list={{
        data: rosterItems,
        keyExtractor: (item) => (item.kind === "management" ? `m-${item.user.id}` : item.person.id),
        renderItem: renderRosterItem,
        // Under the search field the list starts close by; a People requests
        // section above it keeps the full section gap.
        headerGap: canManageEmployees && profileRequests.length > 0 ? undefined : 0,
      }}
    >
      <FilterSheet
        clearDisabled={activeFilterCount === 0}
        title={isManagementTab ? "Filter administrative teams" : "Filter staff"}
        onClearAll={clearFilters}
        onDismiss={() => setIsFilterModalVisible(false)}
        onDone={() => setIsFilterModalVisible(false)}
        visible={isFilterModalVisible}
      >
        {canSeeManagementRoster ? (
          <SegmentedSwitch
            accessibilityLabel="Directory section"
            options={[
              { value: "schedule", label: "On Schedule" },
              { value: "management", label: ADMINISTRATIVE_TEAM_LABELS.plural },
            ]}
            value={rosterTab}
            onChange={setRosterTab}
          />
        ) : null}
        {isManagementTab ? (
          <>
            <SelectionSection label="Administrative team">
              {managementDepartments.map((department) => (
                <SelectionRow
                  key={department.id}
                  detail={`${countManagementUsersInDepartment(managementUsers, department.id)} people`}
                  label={department.name}
                  multiple
                  onPress={() =>
                    toggleManagementChoice("departmentIds", department.id, managementDepartmentIds)
                  }
                  selected={managementFilters.departmentIds.includes(department.id)}
                />
              ))}
            </SelectionSection>

            <SelectionSection label="Access role">
              {ORG_ROLE_PRIVILEGE_ORDER.map((role) => (
                <SelectionRow
                  key={role}
                  detail={`${countManagementUsersWithRole(managementUsers, role)} people`}
                  label={ORG_ROLE_LABELS[role]}
                  multiple
                  onPress={() => toggleManagementChoice("orgRoles", role, ORG_ROLE_PRIVILEGE_ORDER)}
                  selected={managementFilters.orgRoles.includes(role)}
                />
              ))}
            </SelectionSection>

            <SelectionSection label="Invitation">
              {INVITATION_CHOICES.map((choice) => (
                <SelectionRow
                  key={choice.value}
                  label={choice.label}
                  multiple
                  onPress={() =>
                    toggleManagementChoice("invitations", choice.value, INVITATION_ORDER)
                  }
                  selected={managementFilters.invitations.includes(choice.value)}
                />
              ))}
            </SelectionSection>

            <SelectionSection label="Sort by">
              <SelectionRow
                label="Alphabetical"
                onPress={() => setManagementFilter("sort", "alphabetical")}
                selected={managementFilters.sort === "alphabetical"}
              />
              <SelectionRow
                label="Access role"
                onPress={() => setManagementFilter("sort", "access")}
                selected={managementFilters.sort === "access"}
              />
            </SelectionSection>
          </>
        ) : (
          <>
            <SelectionSection label={capitalizeFirst(singularLabelNoun(focusAreaLabel))}>
              {focusAreas.map((focusArea) => (
                <SelectionRow
                  key={focusArea.id}
                  label={focusArea.name}
                  multiple
                  onPress={() => toggleStaffChoice("focusAreaIds", focusArea.id, focusAreaIds)}
                  selected={staffFilters.focusAreaIds.includes(focusArea.id)}
                />
              ))}
            </SelectionSection>

            {certifications.length > 0 ? (
              <SelectionSection label={certificationLabel}>
                {certifications.map((certification) => (
                  <SelectionRow
                    key={certification.id}
                    label={
                      useCompactRoleCertificationLabels
                        ? certification.abbr || certification.name
                        : certification.name
                    }
                    multiple
                    onPress={() =>
                      toggleStaffChoice("certificationIds", certification.id, certificationIds)
                    }
                    selected={staffFilters.certificationIds.includes(certification.id)}
                  />
                ))}
              </SelectionSection>
            ) : null}

            {roles.length > 0 ? (
              <SelectionSection label={roleLabel}>
                {roles.map((role) => (
                  <SelectionRow
                    key={role.id}
                    label={useCompactRoleCertificationLabels ? role.abbr || role.name : role.name}
                    multiple
                    onPress={() => toggleStaffChoice("roleIds", role.id, roleIds)}
                    selected={staffFilters.roleIds.includes(role.id)}
                  />
                ))}
              </SelectionSection>
            ) : null}

            {canManageEmployees ? (
              <SelectionSection label="Employment type">
                {EMPLOYMENT_TYPE_CHOICES.map((choice) => (
                  <SelectionRow
                    key={choice.value}
                    label={choice.label}
                    multiple
                    onPress={() =>
                      toggleStaffChoice("employmentTypes", choice.value, EMPLOYMENT_TYPE_ORDER)
                    }
                    selected={staffFilters.employmentTypes.includes(choice.value)}
                  />
                ))}
              </SelectionSection>
            ) : null}

            {canManageEmployees ? (
              <SelectionSection label="App access">
                {APP_ACCESS_CHOICES.map((choice) => (
                  <SelectionRow
                    key={choice.value}
                    label={choice.label}
                    multiple
                    onPress={() => toggleStaffChoice("appAccess", choice.value, APP_ACCESS_ORDER)}
                    selected={staffFilters.appAccess.includes(choice.value)}
                  />
                ))}
              </SelectionSection>
            ) : null}

            {canManageEmployees ? (
              <SelectionSection label="Access role">
                {ORG_ROLE_PRIVILEGE_ORDER.map((role) => (
                  <SelectionRow
                    key={role}
                    detail={`${countPeopleWithRole(visiblePeople, role)} people`}
                    label={ORG_ROLE_LABELS[role]}
                    multiple
                    onPress={() => toggleStaffChoice("orgRoles", role, ORG_ROLE_PRIVILEGE_ORDER)}
                    selected={staffFilters.orgRoles.includes(role)}
                  />
                ))}
              </SelectionSection>
            ) : null}

            {canManageEmployees ? (
              <SelectionSection label="Status">
                {EMPLOYEE_STATUSES.map((status) => (
                  <SelectionRow
                    detail={`${countWithStatus(status)} people`}
                    key={status}
                    label={EMPLOYMENT_STATUS_LABELS[status]}
                    onPress={() => setStaffFilter("status", status)}
                    selected={staffFilters.status === status}
                  />
                ))}
              </SelectionSection>
            ) : null}

            <SelectionSection label="Sort by">
              <SelectionRow
                label="Seniority"
                onPress={() => setStaffFilter("sort", "seniority")}
                selected={staffFilters.sort === "seniority"}
              />
              <SelectionRow
                label="Alphabetical"
                onPress={() => setStaffFilter("sort", "alphabetical")}
                selected={staffFilters.sort === "alphabetical"}
              />
              {canManageEmployees ? (
                <SelectionRow
                  label="Access role"
                  onPress={() => setStaffFilter("sort", "access")}
                  selected={staffFilters.sort === "access"}
                />
              ) : null}
            </SelectionSection>
          </>
        )}
      </FilterSheet>

      {/* The page's own large title and bar buttons in every pose; split, iOS
          stands the buttons in the side column, and the search sits above the
          list, since the bar's own search would span both panes. */}
      <Stack.Screen options={peopleStackOptions} />
      {/* While the person beside the list is being edited, the bar is the
          editor's X and checkmark alone, as on the phone. */}
      {split && detailEditing ? null : (
        <PeopleHeaderActions
          activeFilterCount={activeFilterCount}
          onAddPerson={canAddScheduled || canAddManagement ? openAddPerson : undefined}
          onOpenFilters={() => setIsFilterModalVisible(true)}
          split={split !== null}
        />
      )}
      {split ? (
        <View style={styles.paneSearch}>
          <PaneSearch placeholder={searchPlaceholder} onChange={setSearchValue} />
        </View>
      ) : (
        <ScreenSearch placeholder={searchPlaceholder} onSearchChange={setSearchValue} />
      )}

      {canManageEmployees && profileRequests.length > 0 ? (
        // One grouped section on the phones: each request a row, with Reject
        // and Approve compact at its end, as Mail answers an invitation.
        <ProfileSection title="People requests">
          <ProfileList>
            {profileRequests.map((request: MobileProfileChangeRequest, index: number) => (
              <View
                key={request.id}
                style={[
                  styles.requestRow,
                  IS_NATIVE_LIST && styles.requestRowNative,
                  index < profileRequests.length - 1 && !IS_NATIVE_LIST && styles.rowDivider,
                ]}
              >
                <View style={[styles.requestWho, IS_NATIVE_LIST && styles.requestWhoNative]}>
                  <PersonAvatar
                    {...requesterFace(request)}
                    name={request.requesterName}
                    size={REQUEST_FACE_SIZE}
                  />
                  <View style={styles.requestCopy}>
                    <Text style={styles.personName}>{request.requesterName}</Text>
                    <Text style={styles.personSubtitle}>
                      {request.type === "account_deletion" ? "Account deletion" : "Name change"}
                    </Text>
                  </View>
                </View>
                {IS_NATIVE_LIST ? (
                  <View style={styles.requestActions}>
                    <Button
                      compact
                      disabled={resolveRequestMutation.isPending}
                      label="Reject"
                      onPress={() => {
                        setProfileRequestConfirmation({ request, action: "reject" });
                      }}
                      tone="neutral"
                    />
                    <Button
                      compact
                      disabled={resolveRequestMutation.isPending}
                      label="Approve"
                      tone={request.type === "account_deletion" ? "danger" : "primary"}
                      onPress={() => {
                        setProfileRequestConfirmation({ request, action: "approve" });
                      }}
                    />
                  </View>
                ) : (
                  <ActionButtons
                    primaryAction={
                      <Button
                        compact
                        disabled={resolveRequestMutation.isPending}
                        label="Approve"
                        tone={request.type === "account_deletion" ? "danger" : "primary"}
                        onPress={() => {
                          setProfileRequestConfirmation({
                            request,
                            action: "approve",
                          });
                        }}
                      />
                    }
                    style={styles.requestActions}
                  >
                    <Button
                      compact
                      disabled={resolveRequestMutation.isPending}
                      label="Reject"
                      onPress={() => {
                        setProfileRequestConfirmation({
                          request,
                          action: "reject",
                        });
                      }}
                      tone="neutral"
                    />
                  </ActionButtons>
                )}
                {index < profileRequests.length - 1 && IS_NATIVE_LIST ? (
                  <View style={styles.requestDivider} />
                ) : null}
              </View>
            ))}
          </ProfileList>
        </ProfileSection>
      ) : null}

      {contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <PersonListSkeleton />
        ) : null
      ) : contentState.kind === "error" && contentState.reason === "unauthorized" ? (
        <StatusBanner
          body="Your access role doesn't include the staff directory. Ask an Admin if you need it."
          fillScreen
          scene="team-locked"
          tone="warning"
          title="Directory unavailable"
          variant="centered"
        />
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load people"
          variant="centered"
          onAction={() => {
            void peopleQuery.refetch();
          }}
        />
      ) : isManagementTab ? (
        managementUsers.length === 0 ? (
          <EmptyStateCard
            fillScreen
            body="Add someone from their staff profile."
            scene="admin-team-none"
            title="Nobody on an administrative team yet"
          />
        ) : filteredManagementUsers.length === 0 ? (
          <EmptyStateCard
            fillScreen
            {...noMatchCopy("Check the spelling, or search by email or access role.")}
          />
        ) : null
      ) : visiblePeople.length === 0 ? (
        <EmptyStateCard fillScreen scene="teammates-none" title="No teammates yet" />
      ) : filteredPeople.length === 0 ? (
        <EmptyStateCard
          fillScreen
          {...noMatchCopy(
            regularUserMode
              ? `Check the spelling, or search by ${singularLabelNoun(focusAreaLabel)}, ${singularLabelNoun(certificationLabel)} or ${singularLabelNoun(roleLabel)}.`
              : `Check the spelling, or search by email, phone, ${singularLabelNoun(focusAreaLabel)} or ${singularLabelNoun(roleLabel)}.`,
          )}
        />
      ) : null}
      <ManagementUserActionsSheet
        managementDepartments={managementDepartments}
        managementUser={managementUserActions}
        onDismiss={() => setManagementUserActions(null)}
      />

      <AddPersonKindSheet
        onDismiss={() => setShowAddPersonKind(false)}
        onSelect={(kind) => {
          // One sheet at a time: the chooser leaves first, then the form.
          setShowAddPersonKind(false);
          handoff(() => openAddPersonKind(kind));
        }}
        visible={showAddPersonKind}
      />
      <AddPersonSheet onDismiss={() => setShowAddPerson(false)} visible={showAddPerson} />
      <ManagementUserInviteSheet
        canGrantElevatedRoles={canGrantElevatedRoles}
        permissionLabels={{ focusAreaLabel, certificationLabel, roleLabel }}
        error={inviteError}
        isPending={inviteManagementUserMutation.isPending}
        managementDepartments={managementDepartments}
        onDismiss={() => {
          setInviteError(null);
          setShowInviteManagementUser(false);
        }}
        onSubmit={(body) =>
          new Promise<void>((resolve) => {
            inviteManagementUserMutation.mutate(body, { onSettled: () => resolve() });
          })
        }
        visible={showInviteManagementUser}
      />
      <ConfirmationModal
        body={
          profileRequestConfirmation?.request.type === "account_deletion" &&
          profileRequestConfirmation.action === "approve"
            ? "Their account is deleted and they're removed from your organization. This can't be undone."
            : profileRequestConfirmation?.action === "approve"
              ? "Their profile changes right away."
              : "Their profile stays as it is."
        }
        confirmLabel={profileRequestConfirmation?.action === "approve" ? "Approve" : "Reject"}
        confirmTone={
          profileRequestConfirmation?.request.type === "account_deletion" &&
          profileRequestConfirmation.action === "approve"
            ? "danger"
            : profileRequestConfirmation?.action === "reject"
              ? "danger"
              : "primary"
        }
        loading={resolveRequestMutation.isPending}
        onCancel={() => setProfileRequestConfirmation(null)}
        onConfirm={confirmProfileRequestAction}
        title={
          profileRequestConfirmation?.action === "approve" ? "Approve request?" : "Reject request?"
        }
        visible={profileRequestConfirmation != null}
      />
    </Screen>
  );

  if (!split) return listScreen;

  return (
    <SplitView
      detailBar
      entering={foldEntering}
      layout={split}
      listTitle="People"
      list={listScreen}
      detail={
        shownPersonId ? (
          <PersonDetailScreen
            key={shownPersonId}
            embedded
            onEditingChange={setDetailEditing}
            onUnsavedChange={handleDetailUnsavedChange}
            personId={shownPersonId}
          />
        ) : (
          <EmptyStateCard
            body="Pick someone in the list to see their page."
            fillScreen
            scene="people-nomatch"
            title="No one to show"
          />
        )
      }
    />
  );
}

function countManagementUsersInDepartment(
  managementUsers: MobileManagementUser[],
  departmentId: MobileDepartment["id"],
): number {
  return managementUsers.filter((managementUser) =>
    managementUser.managementDepartmentIds.includes(departmentId),
  ).length;
}

const PERSON_ROW_INSET = mobileSpace.sm;
const PERSON_AVATAR_SIZE = 44;
const REQUEST_FACE_SIZE = 40;
const PERSON_ROW_GAP = mobileSpace.md;

function PersonRow({
  id,
  avatarSeed,
  avatarColor,
  name,
  isSelf = false,
  navigable,
  orgRole,
  staffStatus,
  subtitle,
  isLast,
  selected,
  onPress,
}: {
  id: string;
  /** Prefers the linked account id, so a person keeps one color across apps. */
  avatarSeed: string;
  /** Their stored color in this organization; the seed picks one without it. */
  avatarColor?: number | null;
  name: string;
  /** Your own row reads "Name (You)", as the web's lists do. */
  isSelf?: boolean;
  navigable: boolean;
  orgRole: MobileOrgRole;
  /** A staff record's status; a pill names it unless they're Active. */
  staffStatus?: Pick<
    MobilePerson,
    | "status"
    | "awayUntil"
    | "suspendedAt"
    | "suspendedUntil"
    | "plannedStatus"
    | "plannedFrom"
    | "plannedUntil"
    | "firstDay"
  >;
  subtitle: string;
  isLast: boolean;
  /**
   * Set only in a split view, true for the person shown beside the list. A
   * split row picks rather than opens, so it has no chevron.
   */
  selected?: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const { resolvedTheme } = useThemeMode();
  const avatarTone = getAvatarTone(avatarSeed, resolvedTheme === "dark", avatarColor);
  const statusPill = staffStatus ? getMobileStatusPill(mobileColors, staffStatus) : null;
  // A change planned for later (51g) or a first day still ahead (51g4) leaves
  // them Active, and a planned return (51l) leaves them Offboarded, so it
  // reads beside the name.
  const today = useOrgToday();
  const plannedLabel = staffStatus ? describeUpcomingStatus(staffStatus, today) : null;
  const initials =
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?";

  return (
    <View>
      <PressableRow
        accessibilityLabel={isSelf ? `${name} (You)` : name}
        selected={selected}
        disabled={!navigable}
        onPress={onPress}
        style={[styles.personRow, selected === true && splitSelectedRowStyle(mobileColors)]}
      >
        <View style={styles.personAvatar}>
          <AvatarFill size={44} tone={avatarTone} />
          <Text fit="fixed" style={[styles.personAvatarText, { color: avatarTone.textColor }]}>
            {initials}
          </Text>
        </View>
        <View style={styles.personCopy}>
          {/* A status that doesn't fit beside the name takes the next line,
              so neither is cut short. */}
          <View style={styles.personNameRow}>
            <View style={styles.personNameGroup}>
              <View style={styles.personNameText}>
                <Text numberOfLines={2} style={styles.personName}>
                  {name}
                </Text>
                {/* Never truncated, so it stays when the name doesn't fit. */}
                {isSelf ? <Text style={styles.personYou}>(You)</Text> : null}
              </View>
              {/* The star alone names an Admin or Super Admin, leaving the row's
                  room for their status (owner, 2026-10-31). */}
              <AccessInsignia orgRole={orgRole} />
              {staffStatus ? <StatusMarkIcon person={staffStatus} /> : null}
            </View>
            {statusPill ? (
              <View style={statusPill.containerStyle}>
                <Text fit="compact" style={statusPill.textStyle}>
                  {statusPill.label}
                </Text>
              </View>
            ) : null}
            {plannedLabel ? (
              <Text fit="compact" numberOfLines={2} style={styles.personPlanned}>
                {plannedLabel}
              </Text>
            ) : null}
          </View>
          <Text style={styles.personSubtitle}>{subtitle}</Text>
        </View>
      </PressableRow>
      {/* Starts under the name, so the faces stand in one clean column. */}
      {isLast ? null : <View style={styles.personRowDivider} />}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    section: {
      gap: mobileSpace.md,
    },
    // The directory sits straight on the page background: no card surface,
    // rows aligned with the screen gutters (list items sit outside the
    // header's padded content, so each row pads itself).
    rosterRow: {
      paddingHorizontal: getScreenGutter(),
    },
    // The highlight bleeds past the content on both sides and rounds off,
    // rather than sitting as a square block flush with the text. The inset
    // is given back as padding so the row stays on the gutter line, and
    // `overflow: hidden` is what clips the Android ripple to the radius.
    personRow: {
      alignItems: "center",
      borderRadius: mobileRadii.control,
      flexDirection: "row",
      gap: PERSON_ROW_GAP,
      marginHorizontal: -PERSON_ROW_INSET,
      minHeight: 76,
      overflow: "hidden",
      paddingHorizontal: PERSON_ROW_INSET,
      paddingVertical: 12,
    },
    // On the wrapper, so the rounded row does not clip the hairline.
    personRowDivider: {
      backgroundColor: mobileColors.borderSubtle,
      height: StyleSheet.hairlineWidth,
      marginLeft: PERSON_AVATAR_SIZE + PERSON_ROW_GAP,
    },
    rowDivider: {
      borderBottomColor: mobileColors.borderSubtle,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    requestRow: {
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: mobileSpace.md,
    },
    requestRowNative: {
      alignItems: "center",
      flexDirection: "row",
    },
    requestWho: {
      alignItems: "center",
      flexDirection: "row",
      gap: PERSON_ROW_GAP,
    },
    requestWhoNative: {
      flex: 1,
      minWidth: 0,
    },
    requestCopy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    // Inset to the text, between rows only.
    requestDivider: {
      backgroundColor: mobileColors.borderSubtle,
      bottom: 0,
      height: StyleSheet.hairlineWidth,
      left: 16 + REQUEST_FACE_SIZE + PERSON_ROW_GAP,
      position: "absolute",
      right: 0,
    },
    requestActions: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    personAvatar: {
      alignItems: "center",
      borderRadius: 22,
      height: 44,
      justifyContent: "center",
      width: 44,
    },
    personAvatarText: {
      ...mobileAvatarText(44),
    },
    personCopy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    personNameRow: {
      alignItems: "center",
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: 8,
      rowGap: mobileSpace.xs,
      minWidth: 0,
    },
    personNameGroup: {
      alignItems: "center",
      flexDirection: "row",
      flexShrink: 1,
      gap: 8,
      minWidth: 0,
    },
    // Split, the list's search under the native title, with a row's room
    // before the first person.
    paneSearch: {
      paddingBottom: mobileSpace.md,
    },
    personName: {
      ...mobileTextWeighted("cardTitle", "medium"),
      color: mobileColors.textPrimary,
      flexShrink: 1,
    },
    personNameText: {
      alignItems: "center",
      flexDirection: "row",
      flexShrink: 1,
      gap: 4,
      minWidth: 0,
    },
    personYou: {
      ...mobileTextWeighted("cardTitle", "medium"),
      color: mobileColors.textSecondary,
      flexShrink: 0,
    },
    personSubtitle: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    personPlanned: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      flexShrink: 1,
    },
  });
