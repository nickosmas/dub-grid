"use client";

import { ORG_ROLE_LABELS } from "@dubgrid/domain";
import { CheckboxChoices, type CheckboxChoice } from "@/components/ui/checkbox-choices";
import type { OrganizationRole } from "@/types";
import { FilterField, FilterPanelShell } from "./FilterPanelShell";
import { MANAGEMENT_ROLE_FILTERS } from "./useManagementFilters";
import type { ManagementAccountFilter, ManagementRoleFilter } from "./useManagementFilters";
import { ACCOUNT_ITEMS, type StaffAccountState } from "./staff-account-state";

const ACCESS_ROLE_ITEMS: CheckboxChoice<OrganizationRole>[] = MANAGEMENT_ROLE_FILTERS.map(
  (role) => ({ value: role, label: ORG_ROLE_LABELS[role] }),
);

/**
 * The management roster's filters. Deliberately not the staff panel: focus
 * areas, certifications and employment types describe scheduled staff, and a
 * roster row answers none of them. Administrative Teams stay on the toolbar's
 * segmented control, and sorting is the table's headings.
 */
export function ManagementFilterPopover({
  open,
  onClose,
  anchorRef,
  filterRole,
  onFilterRoleChange,
  filterAccount,
  onFilterAccountChange,
  onClearAll,
  hasActiveFilters,
  showAccountFilter,
}: {
  open: boolean;
  onClose: () => void;
  anchorRef: HTMLElement | null;
  filterRole: ManagementRoleFilter;
  onFilterRoleChange: (value: OrganizationRole[]) => void;
  filterAccount: ManagementAccountFilter;
  onFilterAccountChange: (value: StaffAccountState[]) => void;
  onClearAll: () => void;
  hasActiveFilters: boolean;
  /** Only for viewers who are told whose account is whose. */
  showAccountFilter: boolean;
}) {
  return (
    <FilterPanelShell
      anchorRef={anchorRef}
      hasActiveFilters={hasActiveFilters}
      open={open}
      onClearAll={onClearAll}
      onClose={onClose}
    >
      <FilterField
        label="Access role"
        onClear={filterRole.length > 0 ? () => onFilterRoleChange([]) : undefined}
      >
        <CheckboxChoices
          aria-label="Access role"
          items={ACCESS_ROLE_ITEMS}
          value={filterRole}
          onChange={onFilterRoleChange}
        />
      </FilterField>
      {showAccountFilter ? (
        <FilterField
          label="Account"
          onClear={filterAccount.length > 0 ? () => onFilterAccountChange([]) : undefined}
        >
          <CheckboxChoices
            aria-label="Account"
            items={ACCOUNT_ITEMS}
            value={filterAccount}
            onChange={onFilterAccountChange}
          />
        </FilterField>
      ) : null}
    </FilterPanelShell>
  );
}
