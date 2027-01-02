import { useMemo, useState } from "react";
import {
  ORG_ROLE_PRIVILEGE_ORDER,
  getEffectiveOrgRole,
  getOrgRolePrivilegeRank,
} from "@dubgrid/domain";
import type { DirectoryPerson, OrganizationRole } from "@/types";
import { getDirectoryAccountState, type StaffAccountState } from "./staff-account-state";

/** Access tiers to keep; none ticked keeps everyone. */
export type ManagementRoleFilter = readonly OrganizationRole[];
export type ManagementAccountFilter = readonly StaffAccountState[];
export type ManagementSortKey = "name" | "access";

/** What a phone's sort dropdown offers, matching the staff half's. */
export const MANAGEMENT_SORT_OPTIONS: { value: ManagementSortKey; label: string }[] = [
  { value: "name", label: "Sort: Name" },
  { value: "access", label: "Sort: Access role" },
];

/** Offered in the same order the access sort ranks them. */
export const MANAGEMENT_ROLE_FILTERS: readonly OrganizationRole[] = ORG_ROLE_PRIVILEGE_ORDER;

function getFullName(person: DirectoryPerson): string {
  return `${person.firstName} ${person.lastName}`.trim() || person.email;
}

/**
 * The management roster's own filters, the counterpart to `useStaffFilters`.
 *
 * The two halves of the directory are different populations: a staff row has
 * a focus area, a certification and an employment type, a roster row has a
 * management department, an access role and an invitation. Neither set says
 * anything about the other list, so each half filters on its own.
 */
export function useManagementFilters({
  managementUsers,
  searchQuery,
  searchEnabled,
}: {
  managementUsers: DirectoryPerson[];
  searchQuery: string;
  /** The search box is shared, so it only applies while this half is showing. */
  searchEnabled: boolean;
}) {
  const [deptFilterId, setDeptFilterId] = useState<number | null>(null);
  const [filterRole, setFilterRole] = useState<ManagementRoleFilter>([]);
  const [filterAccount, setFilterAccount] = useState<ManagementAccountFilter>([]);
  const [sortConfig, setSortConfig] = useState<{ key: ManagementSortKey; dir: "asc" | "desc" }>({
    key: "name",
    dir: "asc",
  });
  const { key: sortKey, dir: sortDir } = sortConfig;
  /** Picking from the dropdown, which always lands ascending. */
  const setSortKey = (key: ManagementSortKey) => setSortConfig({ key, dir: "asc" });
  /** Clicking a heading, where a second click turns the order around. */
  const handleSort = (key: ManagementSortKey) =>
    setSortConfig((current) => ({
      key,
      dir: current.key === key && current.dir === "asc" ? "desc" : "asc",
    }));

  const activeFilterCount = [
    deptFilterId !== null,
    filterRole.length > 0,
    filterAccount.length > 0,
  ].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0;

  function clearFilters() {
    setDeptFilterId(null);
    setFilterRole([]);
    setFilterAccount([]);
  }

  const filteredUsers = useMemo(() => {
    const query = searchEnabled ? searchQuery.trim().toLowerCase() : "";

    return managementUsers
      .filter((person) => {
        if (deptFilterId === -1) {
          if (person.managementDepartmentIds.length > 0) return false;
        } else if (deptFilterId !== null) {
          if (!person.managementDepartmentIds.includes(deptFilterId)) return false;
        }

        // A roster row with no role set counts as a User, the same rule the
        // staff half applies, so the two halves cannot disagree on a tier.
        if (filterRole.length > 0 && !filterRole.includes(getEffectiveOrgRole(person.orgRole)))
          return false;

        if (filterAccount.length > 0 && !filterAccount.includes(getDirectoryAccountState(person)))
          return false;

        if (!query) return true;
        return (
          getFullName(person).toLowerCase().includes(query) ||
          person.email.toLowerCase().includes(query) ||
          (person.phone ? person.phone.includes(query) : false)
        );
      })
      .sort((left, right) => {
        const direction = sortDir === "asc" ? 1 : -1;
        if (sortKey === "access") {
          const rankComparison =
            getOrgRolePrivilegeRank(left.orgRole) - getOrgRolePrivilegeRank(right.orgRole);
          if (rankComparison !== 0) return rankComparison * direction;
        }

        return getFullName(left).localeCompare(getFullName(right)) * direction;
      });
  }, [
    deptFilterId,
    filterAccount,
    filterRole,
    managementUsers,
    searchEnabled,
    searchQuery,
    sortDir,
    sortKey,
  ]);

  return {
    deptFilterId,
    setDeptFilterId,
    filterRole,
    setFilterRole,
    filterAccount,
    setFilterAccount,
    sortKey,
    sortDir,
    setSortKey,
    handleSort,
    filteredUsers,
    hasActiveFilters,
    activeFilterCount,
    clearFilters,
  };
}
